import asyncio
import httpx

import cuadra_solver.api as api
from cuadra_solver.api import app


_HTTPX_CLIENT = httpx.AsyncClient


def request(method, path, **kwargs):
    async def send():
        async with _HTTPX_CLIENT(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            return await client.request(method, path, **kwargs)
    return asyncio.run(send())


def test_health_endpoint_is_available():
    response = request("GET", "/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ready"


def test_supabase_url_requires_https_except_explicit_loopback_development(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "http://supabase.example")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "anon-test-key")
    monkeypatch.delenv("CUADRA_ALLOW_LOCAL_HTTP", raising=False)
    try:
        api._environment()
        assert False, "remote HTTP must be rejected"
    except api.HTTPException as exc:
        assert exc.status_code == 503
    monkeypatch.setenv("CUADRA_ALLOW_LOCAL_HTTP", "true")
    try:
        api._environment()
        assert False, "loopback exception must not allow remote hosts"
    except api.HTTPException as exc:
        assert exc.status_code == 503
    monkeypatch.setenv("SUPABASE_URL", "http://127.0.0.1:54321")
    assert api._environment() == ("http://127.0.0.1:54321", "anon-test-key")


def test_proposal_requires_the_suite_session():
    response = request("POST", "/v1/propuestas/generar", json={
        "empresa_id": "empresa", "local_id": "local",
        "fecha_inicio": "2027-01-04", "fecha_fin": "2027-01-10",
    })
    assert response.status_code == 401


def test_proposal_rejects_period_over_31_days_before_database_access():
    response = request("POST", "/v1/propuestas/generar", headers={"Authorization": "Bearer " + "x" * 32}, json={
        "empresa_id": "empresa", "local_id": "local",
        "fecha_inicio": "2027-01-01", "fecha_fin": "2027-02-02",
    })
    assert response.status_code == 422
    assert "31 días" in response.json()["detail"]


def test_partial_regeneration_scope_must_fit_the_requested_period():
    response = request("POST", "/v1/propuestas/generar", headers={"Authorization": "Bearer " + "x" * 32}, json={
        "empresa_id": "empresa", "local_id": "local",
        "fecha_inicio": "2027-01-04", "fecha_fin": "2027-01-10",
        "regenerar_desde": "2027-01-11", "regenerar_hasta": "2027-01-11",
    })
    assert response.status_code == 422


def test_own_schedule_requires_session_and_rejects_long_period():
    response = request("GET", "/v1/mi-cuadrante?fecha_inicio=2027-01-01&fecha_fin=2027-02-02")
    assert response.status_code == 401
    response = request("GET", "/v1/mi-cuadrante?fecha_inicio=2027-01-01&fecha_fin=2027-02-02",
                       headers={"Authorization": "Bearer " + "x" * 32})
    assert response.status_code == 422


def test_own_schedule_uses_self_resolving_rpc_without_employee_id(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://supabase.example")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "anon-test-key")
    rpc_calls = []
    original_client = httpx.AsyncClient

    def handler(request):
        if request.url.path == "/auth/v1/user":
            return httpx.Response(200, json={"id": "user-1"})
        if request.url.path.endswith("/cp_leer_mi_cuadrante_publicado"):
            rpc_calls.append(request.content)
            return httpx.Response(200, json={"asignaciones": []})
        return httpx.Response(404)

    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(api.httpx, "AsyncClient", lambda **kwargs: original_client(transport=transport, **kwargs))
    response = request("GET", "/v1/mi-cuadrante?fecha_inicio=2027-01-04&fecha_fin=2027-01-10&local_id=local-1",
                       headers={"Authorization": "Bearer " + "x" * 32})
    assert response.status_code == 200
    assert response.json() == {"asignaciones": []}
    assert len(rpc_calls) == 1
    assert b"p_local_id" in rpc_calls[0]
    assert b"empleado" not in rpc_calls[0]


def test_non_feasible_status_keeps_diagnostics_without_assuming_scope_exists():
    result = api._annotate_result({"solverStatus": "INFEASIBLE", "diagnostics": [{"code": "cobertura_sin_candidatos"}]})
    assert result["diagnostics"][0]["code"] == "cobertura_sin_candidatos"
    assert result["scope"]["pending"]
    assert result["persistida"] is False


def test_temporarily_fixed_cell_keeps_original_lock_and_segment_metadata():
    api_result = {"assignments": [{"employeeId": "e1", "date": "2027-01-04", "candidateId": "held"}]}
    snapshot = {"candidates": [{"id": "held", "segments": [{
        "start": "2027-01-04T07:00:00+00:00", "end": "2027-01-04T15:00:00+00:00",
        "effectiveMinutes": 450, "breakMinutes": 30, "aportaCobertura": False, "position": "Barra",
    }]}], "locked": {"e1|2027-01-04": "held"}}
    current = {"asignaciones": [{"empleadoId": "e1", "fecha": "2027-01-04", "estado": "asignado",
        "bloqueado": False, "plantillaId": "p1", "comentario": "conservar", "tramos": [{
            "inicio": "2027-01-04T07:00:00+00:00", "fin": "2027-01-04T15:00:00+00:00",
            "minutosEfectivos": 450, "pausaMinutos": 30, "pausaRemunerada": True,
            "aportaCobertura": False, "puestoId": "Barra", "zonaId": "barra",
        }]}]}
    stored = api._assignments_for_storage(api_result, snapshot, current)[0]
    assert stored["bloqueado"] is False
    assert stored["plantillaId"] == "p1"
    assert stored["tramos"][0]["pausaRemunerada"] is True
    assert stored["tramos"][0]["zonaId"] == "barra"


def test_authenticated_proposal_is_stored_server_side_with_fixed_cells(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://supabase.example")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "anon-test-key")
    monkeypatch.setenv("CUADRA_SOLVER_SHARED_SECRET", "s" * 64)
    calls = []
    stored = []

    def handler(request):
        calls.append(request.url.path)
        if request.url.path == "/auth/v1/user":
            return httpx.Response(200, json={"id": "user-1"})
        if request.url.path.endswith("/cp_leer_config_local"):
            return httpx.Response(200, json={"existe": True, "revision": 4, "zonaHoraria": "Europe/Madrid",
                "configuracion": {"plantillas": [{"id": "m", "nombre": "Mañana", "duracionesMinutos": [480],
                    "tramosHorarios": [{"inicio": "08:00", "fin": "16:00"}]}],
                    "necesidades": [{"diaSemana": 7, "desde": "08:00", "hasta": "16:00", "minimo": 1}]}})
        if request.url.path.endswith("/cp_leer_equipo_planificacion"):
            return httpx.Response(200, json={"revisionDisponibilidades": {"e1": 0, "e2": 0}, "empleados": [
                {"id": "e1", "nombre": "Ana", "puesto": "Barra", "disponibilidades": []},
                {"id": "e2", "nombre": "Eva", "puesto": "Barra", "disponibilidades": []}]})
        if request.url.path.endswith("/cp_leer_cuadrante"):
            return httpx.Response(200, json={"cuadranteId": "q-1", "revision": 2, "asignaciones": [
                {"id": "off-1", "empleadoId": "e1", "fecha": "2027-01-04", "estado": "libre", "bloqueado": True, "tramos": []},
                {"id": "training-1", "empleadoId": "e2", "fecha": "2027-01-04", "estado": "formacion", "bloqueado": True, "tramos": []},
                {"id": "work-1", "empleadoId": "e1", "fecha": "2027-01-10", "estado": "asignado", "plantillaId": "m", "bloqueado": True,
                 "tramos": [{"inicio": "2027-01-10T07:00:00Z", "fin": "2027-01-10T15:00:00Z", "minutosEfectivos": 450,
                             "pausaMinutos": 30, "pausaRemunerada": True, "aportaCobertura": False,
                             "puestoId": "Cocina", "zonaId": "barra"}]}]})
        if request.url.path.endswith("/cp_guardar_propuesta"):
            stored.append(request.content.decode())
            return httpx.Response(200, json={"propuestaId": "proposal-1", "estado": "pendiente"})
        return httpx.Response(404)

    original_client = httpx.AsyncClient
    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(api.httpx, "AsyncClient", lambda **kwargs: original_client(transport=transport, **kwargs))
    snapshots = []
    actual_solve = api.solve
    def capture(snapshot, **kwargs):
        snapshots.append(snapshot)
        return actual_solve(snapshot, **kwargs)
    monkeypatch.setattr(api, "solve", capture)
    response = request("POST", "/v1/propuestas/generar", headers={"Authorization": "Bearer " + "x" * 32}, json={
        "empresa_id": "empresa", "local_id": "local",
        "fecha_inicio": "2027-01-04", "fecha_fin": "2027-01-10",
        "regenerar_desde": "2027-01-10", "regenerar_hasta": "2027-01-10",
        "regenerar_empleados": ["e1", "e2"],
    })
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["solverStatus"] in {"OPTIMAL", "FEASIBLE"}, (result, snapshots)
    assert result["persistida"] is True
    assert result["proposalId"] == "proposal-1"
    fixed = next(item for item in result["propuestas"] if item["employeeId"] == "e1")
    assigned = next(item for item in result["propuestas"] if item["employeeId"] == "e2")
    assert fixed["date"] == "2027-01-10"
    assert fixed["id"].startswith("locked|")
    assert fixed["segments"][0]["position"] == "Cocina"
    assert fixed["segments"][0]["aportaCobertura"] is False
    assert snapshots[0]["locked"]["e2|2027-01-04"] is None
    assert snapshots[0]["locked"]["e1|2027-01-04"] is None
    assert snapshots[0]["locked"]["e2|2027-01-09"] is None
    assert assigned["date"] == "2027-01-10"
    assert result["snapshotRevision"]["cuadrante"] == 2
    assert result["regeneracion"] == {"activa": True, "desde": "2027-01-10", "hasta": "2027-01-10",
                                       "empleados": ["e1", "e2"], "soloCeldasVacias": False}
    assert "/rest/v1/rpc/cp_leer_equipo_planificacion" in calls
    assert "/rest/v1/rpc/cp_guardar_propuesta" in calls
    saved = __import__("json").loads(stored[0])
    assert saved["p_solver_secret"] == "s" * 64
    assert saved["p_alcance"] == {"desde": "2027-01-10", "hasta": "2027-01-10",
                                  "empleados": ["e1", "e2"], "soloCeldasVacias": False,
                                  "regeneracionCompleta": False}
    assert saved["p_snapshot_revision"]["cuadrante"] == 2
    stored_by_cell = {(a["empleadoId"], a["fecha"]): a for a in saved["p_asignaciones"]}
    assert stored_by_cell[("e1", "2027-01-10")]["bloqueado"] is True
    assert stored_by_cell[("e1", "2027-01-10")]["tramos"][0]["puestoId"] == "Cocina"
    assert stored_by_cell[("e1", "2027-01-10")]["tramos"][0]["pausaRemunerada"] is True
    assert stored_by_cell[("e1", "2027-01-10")]["tramos"][0]["zonaId"] == "barra"
    assert stored_by_cell[("e1", "2027-01-04")]["estado"] == "libre"
    assert stored_by_cell[("e2", "2027-01-04")]["estado"] == "formacion"



def test_own_schedule_passes_unread_notices_through_unchanged(monkeypatch):
    """Fase 5: los avisos de publicación llegan a «Mi cuadrante» tal como los da el servidor.

    Marcarlos como leídos va directo a `cp_marcar_avisos_cuadrante_leidos` con la sesión
    de la persona (como las solicitudes de ausencia); la API no abre un segundo camino.
    """
    monkeypatch.setenv("SUPABASE_URL", "https://supabase.example")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "anon-test-key")
    original_client = httpx.AsyncClient
    avisos = [{"id": "00000000-0000-4000-8000-000000000001", "tipo": "modificado",
               "cuadranteId": "00000000-0000-4000-8000-000000000002", "fechaInicio": "2027-01-04",
               "fechaFin": "2027-01-10", "localId": "local-1", "localNombre": "Local de prueba",
               "versionPublicada": 2, "creadoAt": "2027-01-02T10:00:00+00:00"}]

    def handler(request):
        if request.url.path == "/auth/v1/user":
            return httpx.Response(200, json={"id": "user-1"})
        if request.url.path.endswith("/cp_leer_mi_cuadrante_publicado"):
            return httpx.Response(200, json={"asignaciones": [], "avisos": avisos})
        return httpx.Response(404)

    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(api.httpx, "AsyncClient", lambda **kwargs: original_client(transport=transport, **kwargs))
    response = request("GET", "/v1/mi-cuadrante?fecha_inicio=2027-01-04&fecha_fin=2027-01-10",
                       headers={"Authorization": "Bearer " + "x" * 32})
    assert response.status_code == 200
    assert response.json()["avisos"] == avisos
    assert not any(route.path.startswith("/v1/mi-cuadrante/avisos") for route in api.app.routes)
