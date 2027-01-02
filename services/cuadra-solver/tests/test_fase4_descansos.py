"""Fase 4: el motor aplica las reglas laborales confirmadas por el local.

Las reglas llegan tal como las devuelve `cp_leer_reglas_aplicables`: solo las
confirmadas, por tramos de fechas. Sin reglas, los descansos siguen pendientes.
"""
from datetime import datetime, timedelta

import httpx

import cuadra_solver.api as api
from cuadra_solver.candidate_builder import build_snapshot
from cuadra_solver.engine import solve
from tests.test_api import request

LUNES = "2027-01-04"
DOMINGO = "2027-01-10"


def plantilla(pid, *tramos):
    return {"id": pid, "nombre": pid, "duracionesMinutos": [_dur(a, b) for a, b in tramos],
            "tramosHorarios": [{"inicio": a, "fin": b} for a, b in tramos]}


def _dur(a, b):
    ha, ma = map(int, a.split(":"))
    hb, mb = map(int, b.split(":"))
    return (hb * 60 + mb) - (ha * 60 + ma)


def persona(emp_id="e1"):
    return {"id": emp_id, "puesto": "Barra", "puestosCualificados": ["Barra"], "ausencias": []}


def regla(codigo, parametros, desde=LUNES, hasta=DOMINGO, vigente=None):
    return {"reglaId": f"r-{codigo}", "codigo": codigo, "ambito": "legal", "parametros": parametros,
            "desde": desde, "hasta": hasta, "vigenteDesde": vigente or desde}


def reglas(*items, pendientes=(), marco=True, desde=LUNES, hasta=DOMINGO):
    return {"desde": desde, "hasta": hasta, "marcoCompleto": marco, "reglas": list(items),
            "noAplicables": [], "pendientes": list(pendientes)}


def build(plantillas, necesidades, empleados, reglas_laborales=None, inicio=LUNES, fin=DOMINGO):
    return build_snapshot(
        fecha_inicio=inicio, fecha_fin=fin, zona_horaria="Europe/Madrid",
        configuracion={"plantillas": plantillas, "necesidades": necesidades},
        empleados=empleados, disponibilidades={p["id"]: [] for p in empleados},
        reglas_laborales=reglas_laborales,
    )


def cand(snapshot, template, day=LUNES, employee="e1"):
    return next(c for c in snapshot["candidates"]
                if c["employeeId"] == employee and c["date"] == day and c["templateId"] == template)


def need(dia, desde, hasta, minimo=1):
    return {"diaSemana": dia, "desde": desde, "hasta": hasta, "minimo": minimo}


def dia(offset):
    return (datetime.fromisoformat(LUNES) + timedelta(days=offset)).date().isoformat()


# ---------------------------------------------------------------- sin reglas
def test_without_rules_rests_stay_pending():
    snapshot = build([plantilla("m", ("08:00", "16:00"))], [need(1, "08:00", "16:00")], [persona()])
    assert "descansos aplicables" in snapshot["pending"]
    assert "laborRules" not in snapshot
    assert "descansos aplicables" in solve(snapshot)["scope"]["pending"]


# ---------------------------------------------------------------- jornada diaria y pausa
def test_daily_maximum_discards_longer_shifts():
    snapshot = build([plantilla("largo", ("08:00", "18:00")), plantilla("m", ("08:00", "12:00"), ("13:00", "17:00"))],
                     [need(1, "08:00", "12:00")], [persona()],
                     reglas(regla("jornada_diaria_maxima", {"minutosMaximos": 540})))
    assert cand(snapshot, "largo")["ineligibleReason"] == "supera_jornada_diaria"
    assert cand(snapshot, "m").get("eligible") is not False
    assert "descansos aplicables" not in snapshot["pending"]
    result = solve(snapshot)
    assert result["solverStatus"] in ("OPTIMAL", "FEASIBLE")
    assert "descansos aplicables" not in result["scope"]["pending"]
    assert "jornada diaria máxima" in result["scope"]["validated"]


def test_continuous_block_without_pause_is_discarded():
    snapshot = build([plantilla("seguido", ("08:00", "16:00")),
                      plantilla("con_pausa", ("08:00", "12:00"), ("12:15", "16:15")),
                      plantilla("pausa_corta", ("08:00", "12:00"), ("12:10", "16:10")),
                      plantilla("partido", ("10:00", "14:00"), ("17:00", "21:00"))],
                     [need(1, "10:00", "12:00")], [persona()],
                     reglas(regla("pausa_jornada_continuada", {"umbralMinutos": 360, "pausaMinutos": 15})))
    assert cand(snapshot, "seguido")["ineligibleReason"] == "sin_pausa_minima"
    assert cand(snapshot, "pausa_corta")["ineligibleReason"] == "sin_pausa_minima"
    assert cand(snapshot, "con_pausa").get("eligible") is not False
    assert cand(snapshot, "partido").get("eligible") is not False


def test_rule_only_counts_on_the_days_it_covers():
    snapshot = build([plantilla("largo", ("08:00", "18:00"))], [need(1, "08:00", "12:00")], [persona()],
                     reglas(regla("jornada_diaria_maxima", {"minutosMaximos": 540}, desde=dia(2), hasta=DOMINGO),
                            pendientes=["jornada_diaria_maxima"]))
    assert cand(snapshot, "largo", LUNES).get("eligible") is not False
    assert cand(snapshot, "largo", dia(2))["ineligibleReason"] == "supera_jornada_diaria"
    assert "jornada diaria máxima" in snapshot["pending"]


# ---------------------------------------------------------------- descanso entre jornadas
def test_short_rest_between_two_days_is_not_proposed():
    plantillas = [plantilla("tarde", ("14:00", "22:00")), plantilla("manana", ("08:00", "16:00"))]
    necesidades = [need(1, "14:00", "22:00"), need(2, "08:00", "16:00")]
    rule = reglas(regla("descanso_entre_jornadas", {"minutosMinimos": 720}))
    alone = build(plantillas, necesidades, [persona()], rule)
    assert solve(alone)["solverStatus"] == "INFEASIBLE"
    two = solve(build(plantillas, necesidades, [persona(), persona("e2")], rule))
    assert two["solverStatus"] in ("OPTIMAL", "FEASIBLE")
    monday = {a["employeeId"] for a in two["assignments"] if a["date"] == LUNES}
    tuesday = {a["employeeId"] for a in two["assignments"] if a["date"] == dia(1)}
    assert monday and tuesday and not (monday & tuesday)
    # Sin la regla, una sola persona sí cubre las dos jornadas.
    assert solve(build(plantillas, necesidades, [persona()]))["solverStatus"] in ("OPTIMAL", "FEASIBLE")


def test_two_locked_shifts_are_not_made_impossible_by_the_rule():
    plantillas = [plantilla("tarde", ("14:00", "22:00")), plantilla("manana", ("08:00", "16:00"))]
    snapshot = build(plantillas, [need(1, "14:00", "22:00"), need(2, "08:00", "16:00")], [persona()],
                     reglas(regla("descanso_entre_jornadas", {"minutosMinimos": 720})))
    snapshot["locked"] = {f"e1|{LUNES}": cand(snapshot, "tarde")["id"],
                          f"e1|{dia(1)}": cand(snapshot, "manana", dia(1))["id"]}
    # El validador del servidor avisará; el motor no rechaza hechos que el usuario fijó.
    assert solve(snapshot)["solverStatus"] in ("OPTIMAL", "FEASIBLE")


# ---------------------------------------------------------------- descanso semanal
WEEK = [need(d, "08:00", "16:00") for d in range(1, 8)]
SEMANAL = regla("descanso_semanal", {"periodoDias": 7, "diasLibresMinimos": 2, "minutosContinuosMinimos": 2160})


def _worked(result, employee):
    return sorted(a["date"] for a in result["assignments"] if a["employeeId"] == employee)


def test_weekly_rest_needs_two_free_days():
    plantillas = [plantilla("m", ("08:00", "16:00"))]
    assert solve(build(plantillas, WEEK, [persona()], reglas(SEMANAL)))["solverStatus"] == "INFEASIBLE"
    result = solve(build(plantillas, WEEK, [persona(), persona("e2")], reglas(SEMANAL)))
    assert result["solverStatus"] in ("OPTIMAL", "FEASIBLE")
    assert len(_worked(result, "e1")) <= 5 and len(_worked(result, "e2")) <= 5
    assert "descanso semanal" in result["scope"]["validated"]


def _longest_rest(snapshot, result, employee):
    by_id = {c["id"]: c for c in snapshot["candidates"]}
    pieces = sorted((datetime.fromisoformat(s["start"]), datetime.fromisoformat(s["end"]))
                    for a in result["assignments"] if a["employeeId"] == employee
                    for s in by_id[a["candidateId"]]["segments"])
    window_start = datetime.fromisoformat(LUNES + "T00:00:00+01:00")
    window_end = window_start + timedelta(days=7)
    longest, cursor = 0, window_start
    for begin, finish in pieces:
        longest = max(longest, (begin - cursor).total_seconds() / 60)
        cursor = max(cursor, finish)
    return max(longest, (window_end - cursor).total_seconds() / 60)


def test_weekly_rest_needs_a_long_continuous_break():
    # Jornadas de 06:00 a 22:00: un día libre suelto solo deja 32 h seguidas.
    plantillas = [plantilla("largo", ("06:00", "22:00"))]
    necesidades = [need(d, "06:00", "22:00") for d in range(1, 8)]
    snapshot = build(plantillas, necesidades, [persona(), persona("e2")], reglas(SEMANAL))
    for candidate in snapshot["candidates"]:
        if candidate["employeeId"] == "e2":
            candidate["preferencePenalty"] = 40  # e2 solo trabaja si hace falta.
    snapshot["locked"] = {f"e1|{dia(2)}": None, f"e1|{dia(5)}": None}
    result = solve(snapshot)
    assert result["solverStatus"] in ("OPTIMAL", "FEASIBLE")
    assert _longest_rest(snapshot, result, "e1") >= 2160
    assert len(_worked(result, "e1")) <= 4


def test_partial_weekly_period_is_left_pending():
    plantillas = [plantilla("m", ("08:00", "16:00"))]
    snapshot = build(plantillas, [need(d, "08:00", "16:00") for d in range(3, 8)], [persona()],
                     reglas(SEMANAL, desde=dia(2), hasta=DOMINGO), inicio=dia(2), fin=DOMINGO)
    assert snapshot["laborRules"]["weeklyRest"] == []
    assert "descanso semanal entre cuadrantes" in snapshot["pending"]
    # Cinco días seguidos con una persona: no se bloquea porque la semana no está entera.
    assert solve(snapshot)["solverStatus"] in ("OPTIMAL", "FEASIBLE")


def test_fourteen_day_period_is_anchored_to_the_rule_start():
    plantillas = [plantilla("m", ("08:00", "16:00"))]
    catorce = regla("descanso_semanal", {"periodoDias": 14, "diasLibresMinimos": 3, "minutosContinuosMinimos": 2160},
                    desde=LUNES, hasta="2027-01-17", vigente="2026-12-30")
    snapshot = build(plantillas, [need(1, "08:00", "16:00")], [persona()],
                     reglas(catorce, desde=LUNES, hasta="2027-01-17"), inicio=LUNES, fin="2027-01-17")
    # La regla empieza el miércoles 30/12/2026: sus periodos van del lunes 28/12 al 10/01 y del 11/01 al 24/01.
    assert snapshot["laborRules"]["weeklyRest"] == []
    assert "descanso semanal entre cuadrantes" in snapshot["pending"]


# ---------------------------------------------------------------- pendientes
def test_pending_rules_and_framework_are_named():
    snapshot = build([plantilla("m", ("08:00", "16:00"))], [need(1, "08:00", "16:00")], [persona()],
                     reglas(regla("jornada_diaria_maxima", {"minutosMaximos": 540}),
                            pendientes=["pausa_jornada_continuada", "descanso_semanal", "computo_ausencias", "marco"],
                            marco=False))
    pending = solve(snapshot)["scope"]["pending"]
    assert "pausa en jornada continuada" in pending and "descanso semanal" in pending
    assert "marco laboral del local" in pending
    assert "descansos aplicables" not in pending
    assert "descanso entre jornadas" not in pending


# ---------------------------------------------------------------- API
def test_api_reads_the_confirmed_rules(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://supabase.example")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "anon-test-key")
    monkeypatch.setenv("CUADRA_SOLVER_SHARED_SECRET", "s" * 64)
    seen = {}

    def handler(req):
        if req.url.path == "/auth/v1/user":
            return httpx.Response(200, json={"id": "user-1"})
        if req.url.path.endswith("/cp_leer_config_local"):
            return httpx.Response(200, json={"existe": True, "revision": 1, "zonaHoraria": "Europe/Madrid",
                "configuracion": {"plantillas": [plantilla("largo", ("08:00", "18:00")), plantilla("m", ("08:00", "16:00"))],
                                  "necesidades": [need(1, "08:00", "16:00")]}})
        if req.url.path.endswith("/cp_leer_equipo_planificacion"):
            return httpx.Response(200, json={"revisionDisponibilidades": {"e1": 0},
                "empleados": [{**persona(), "disponibilidades": []}]})
        if req.url.path.endswith("/cp_leer_cuadrante"):
            return httpx.Response(200, json={"cuadranteId": None, "revision": 0, "asignaciones": []})
        if req.url.path.endswith("/cp_leer_reglas_aplicables"):
            seen["reglas"] = __import__("json").loads(req.content)
            return httpx.Response(200, json=reglas(regla("jornada_diaria_maxima", {"minutosMaximos": 540})))
        if req.url.path.endswith("/cp_guardar_propuesta"):
            return httpx.Response(200, json={"propuestaId": "p-1", "estado": "pendiente"})
        return httpx.Response(404)

    original_client = httpx.AsyncClient
    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(api.httpx, "AsyncClient", lambda **kwargs: original_client(transport=transport, **kwargs))
    snapshots = []
    actual_solve = api.solve
    monkeypatch.setattr(api, "solve", lambda snapshot, **kw: (snapshots.append(snapshot), actual_solve(snapshot, **kw))[1])
    response = request("POST", "/v1/propuestas/generar", headers={"Authorization": "Bearer " + "x" * 32}, json={
        "empresa_id": "empresa", "local_id": "local", "fecha_inicio": LUNES, "fecha_fin": DOMINGO})
    assert response.status_code == 200, response.text
    assert seen["reglas"] == {"p_empresa_id": "empresa", "p_local_id": "local", "p_desde": LUNES, "p_hasta": DOMINGO}
    assert cand(snapshots[0], "largo")["ineligibleReason"] == "supera_jornada_diaria"
    assert "descansos aplicables" not in response.json()["scope"]["pending"]
