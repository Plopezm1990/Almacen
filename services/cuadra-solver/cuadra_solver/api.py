"""API autenticada para propuestas CP-SAT y autoservicio CUADRA PRO.

Las lecturas y escrituras usan RPC con el JWT de la sesión del usuario. Una
propuesta factible solo se registra si también se presenta el secreto privado
del servicio. Este proceso no publica cuadrantes ni usa una clave service-role.
"""
from __future__ import annotations

import asyncio
import os
import threading
from datetime import date, datetime, timezone
from typing import Annotated
from urllib.parse import urlparse

import httpx
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

from .candidate_builder import build_snapshot
from .engine import InputError, solve

_MODEL_SLOTS = threading.BoundedSemaphore(2)


def _run_limited(function, *args, **kwargs):
    if not _MODEL_SLOTS.acquire(blocking=False):
        raise HTTPException(429, "Hay dos propuestas calculándose. Espera un momento y vuelve a intentarlo.")
    try:
        return function(*args, **kwargs)
    finally:
        # The worker owns the slot. Cancelling its HTTP waiter cannot release
        # capacity while the native solver is still running in this thread.
        _MODEL_SLOTS.release()


class ProposalRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    empresa_id: str = Field(min_length=1, max_length=128)
    local_id: str = Field(min_length=1, max_length=128)
    fecha_inicio: date
    fecha_fin: date
    regenerar_desde: date | None = None
    regenerar_hasta: date | None = None
    regenerar_empleados: list[str] = Field(default_factory=list, max_length=500)
    solo_celdas_vacias: bool = False
    limite_segundos: float = Field(default=10, ge=0.1, le=30)


def _environment() -> tuple[str, str]:
    base = os.environ.get("SUPABASE_URL", "").rstrip("/")
    anon_key = os.environ.get("SUPABASE_ANON_KEY", "")
    parsed = urlparse(base)
    local_http = (os.environ.get("CUADRA_ALLOW_LOCAL_HTTP", "").lower() == "true"
                  and parsed.scheme == "http"
                  and parsed.hostname in {"localhost", "127.0.0.1", "::1"})
    if (parsed.scheme != "https" and not local_http) or not parsed.netloc or not anon_key:
        raise HTTPException(503, "La API de CUADRA PRO no está configurada con Supabase.")
    return base, anon_key


def _canonical_instant(value: str) -> str:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.utcoffset() is None:
        raise ValueError("El instante de Supabase debe incluir zona horaria.")
    return parsed.astimezone(timezone.utc).isoformat()


def _annotate_result(result: dict) -> dict:
    scope = result.setdefault("scope", {"validated": [], "pending": []})
    scope["pending"] = list(dict.fromkeys([*scope.get("pending", []),
        "la propuesta requiere aceptación; no es un cuadrante publicado ni válido para publicar",
        "no se ha contrastado aún contra contratos, ausencias, cualificaciones ni compromisos de otros locales",
        "las lecturas RPC son independientes; cualquier aceptación debe verificar de nuevo todas las revisiones en una transacción"]))
    result.setdefault("persistida", False)
    return result


def _assignments_for_storage(result: dict, snapshot: dict, current: dict) -> list[dict]:
    """Return the complete draft payload that the database will revalidate atomically."""
    candidates = {str(item.get("id")): item for item in snapshot.get("candidates", [])}
    locked = snapshot.get("locked", {})
    existing = {(str(item.get("empleadoId")), str(item.get("fecha"))[:10]): item
                for item in current.get("asignaciones", [])
                if item.get("empleadoId") and item.get("fecha")}
    protected_states = {"libre", "vacaciones", "ausencia", "baja", "formacion"}
    stored: dict[tuple[str, str], dict] = {}
    for selected in result.get("assignments", []):
        key = (str(selected.get("employeeId")), str(selected.get("date")))
        candidate = candidates.get(str(selected.get("candidateId")))
        if not candidate:
            raise HTTPException(502, "El solucionador devolvió una candidata que no pertenece a la propuesta.")
        old = existing.get(key, {})
        is_locked = locked.get(f"{key[0]}|{key[1]}") == candidate.get("id")
        if is_locked:
            # The solver only needs working-time facts for a locked candidate.
            # Persist the original database segments so fields outside the
            # solver model (paid break and zone) cannot be lost or defaulted.
            segments = [{
                "inicio": segment["inicio"], "fin": segment["fin"],
                "pausaMinutos": int(segment.get("pausaMinutos") or 0),
                "pausaRemunerada": bool(segment.get("pausaRemunerada", False)),
                "aportaCobertura": bool(segment.get("aportaCobertura", True)),
                "puestoId": segment.get("puestoId"), "zonaId": segment.get("zonaId"),
                "minutosEfectivos": int(segment.get("minutosEfectivos") or 0),
            } for segment in old.get("tramos", [])]
        else:
            segments = [{
                "inicio": segment["start"], "fin": segment["end"],
                "pausaMinutos": int(segment.get("breakMinutes", 0)),
                "pausaRemunerada": bool(segment.get("breakPaid", False)),
                "aportaCobertura": bool(segment.get("aportaCobertura", True)),
                "puestoId": segment.get("position"), "zonaId": segment.get("zone"),
            } for segment in candidate.get("segments", [])]
        stored[key] = {
            "empleadoId": key[0], "fecha": key[1], "estado": "asignado",
            # UI/solver templates currently live in local JSON, not in
            # cp_plantillas_turno. Persist exact segments and only preserve a
            # database template reference when it came from an existing lock.
            "plantillaId": old.get("plantillaId") if is_locked else None,
            # Solver fixedness includes cells temporarily held outside a
            # regeneration scope. Only persist the employee's explicit lock.
            "bloqueado": bool(old.get("bloqueado")),
            "comentario": old.get("comentario") or "",
            "tramos": segments,
        }
    for old in current.get("asignaciones", []):
        key = (str(old.get("empleadoId")), str(old.get("fecha"))[:10])
        if old.get("estado") in protected_states:
            stored.setdefault(key, {
                "empleadoId": key[0], "fecha": key[1], "estado": old["estado"],
                "plantillaId": old.get("plantillaId"), "bloqueado": bool(old.get("bloqueado")),
                "comentario": old.get("comentario") or "", "tramos": [],
            })
    return [stored[key] for key in sorted(stored)]


app = FastAPI(title="CUADRA PRO · propuestas", version="0.1.0", docs_url=None, redoc_url=None)
allowed_origins = [origin.strip() for origin in os.environ.get(
    "CUADRA_ALLOWED_ORIGINS", "http://localhost:8888,http://127.0.0.1:8888"
).split(",") if origin.strip()]
app.add_middleware(CORSMiddleware, allow_origins=allowed_origins, allow_credentials=False,
                   allow_methods=["POST", "GET"], allow_headers=["Authorization", "Content-Type"])


async def _rpc(client: httpx.AsyncClient, base: str, anon_key: str, token: str,
               name: str, params: dict) -> dict:
    response = await client.post(f"{base}/rest/v1/rpc/{name}", headers={
        "apikey": anon_key, "Authorization": f"Bearer {token}", "Content-Type": "application/json",
    }, json=params)
    if response.status_code in (401, 403):
        raise HTTPException(403, "La sesión no tiene permiso para leer este local.")
    if response.is_error:
        detail = response.text.lower()
        if response.status_code in (400, 409) and any(code in detail for code in (
                "cuadra_entradas_desactualizadas", "cuadra_revision_desactualizada")):
            raise HTTPException(409, "Los datos cambiaron mientras se calculaba la propuesta. Genera una nueva.")
        raise HTTPException(502, f"No se pudieron leer datos autorizados de CUADRA PRO ({name}).")
    try:
        result = response.json()
    except ValueError as exc:
        raise HTTPException(502, "Supabase devolvió una respuesta no válida.") from exc
    if not isinstance(result, dict):
        raise HTTPException(502, "Supabase devolvió una estructura no válida.")
    return result


async def _rpc_optional(client: httpx.AsyncClient, base: str, anon_key: str, token: str,
                        name: str, params: dict) -> dict | None:
    """Como `_rpc`, pero devuelve None si la función aún no existe en la base (404).

    Así el servicio sigue funcionando contra una base sin la fase 4: los
    descansos quedan pendientes en la propuesta. Cualquier otro error se propaga.
    """
    response = await client.post(f"{base}/rest/v1/rpc/{name}", headers={
        "apikey": anon_key, "Authorization": f"Bearer {token}", "Content-Type": "application/json",
    }, json=params)
    if response.status_code == 404:
        return None
    if response.status_code in (401, 403):
        raise HTTPException(403, "La sesión no tiene permiso para leer este local.")
    if response.is_error:
        raise HTTPException(502, f"No se pudieron leer datos autorizados de CUADRA PRO ({name}).")
    try:
        result = response.json()
    except ValueError as exc:
        raise HTTPException(502, "Supabase devolvió una respuesta no válida.") from exc
    if not isinstance(result, dict):
        raise HTTPException(502, "Supabase devolvió una estructura no válida.")
    return result


@app.get("/health")
async def health() -> dict[str, str]:
    return {"service": "cuadra-pro-proposals", "status": "ready"}


@app.get("/v1/mi-cuadrante")
async def my_published_schedule(
    fecha_inicio: date,
    fecha_fin: date,
    local_id: str | None = None,
    authorization: Annotated[str | None, Header()] = None,
) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Inicia sesión en La Suite para consultar tu cuadrante.")
    token = authorization[7:].strip()
    if len(token) < 20:
        raise HTTPException(401, "La sesión de La Suite no es válida.")
    if fecha_fin < fecha_inicio or (fecha_fin - fecha_inicio).days > 31:
        raise HTTPException(422, "El periodo debe durar entre uno y 32 días.")
    if local_id is not None and (not local_id.strip() or len(local_id) > 128):
        raise HTTPException(422, "El identificador de local no es válido.")
    base, anon_key = _environment()
    headers = {"apikey": anon_key, "Authorization": f"Bearer {token}"}
    async with httpx.AsyncClient(timeout=httpx.Timeout(20)) as client:
        user_response = await client.get(f"{base}/auth/v1/user", headers=headers)
        if user_response.status_code != 200:
            raise HTTPException(401, "La sesión de La Suite ha caducado o no es válida.")
        result = await _rpc(client, base, anon_key, token, "cp_leer_mi_cuadrante_publicado", {
            "p_fecha_inicio": fecha_inicio.isoformat(),
            "p_fecha_fin": fecha_fin.isoformat(),
            "p_local_id": local_id,
        })
    return result


@app.post("/v1/propuestas/generar")
async def generate_proposal(
    request: ProposalRequest,
    authorization: Annotated[str | None, Header()] = None,
) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Inicia sesión en La Suite para generar una propuesta.")
    token = authorization[7:].strip()
    if len(token) < 20:
        raise HTTPException(401, "La sesión de La Suite no es válida.")
    if request.fecha_fin < request.fecha_inicio or (request.fecha_fin - request.fecha_inicio).days > 30:
        raise HTTPException(422, "El periodo debe durar entre uno y 31 días.")
    if (request.regenerar_desde is None) != (request.regenerar_hasta is None):
        raise HTTPException(422, "Indica las dos fechas del alcance de regeneración.")
    if request.regenerar_desde is not None and (
            request.regenerar_desde < request.fecha_inicio
            or request.regenerar_hasta > request.fecha_fin
            or request.regenerar_hasta < request.regenerar_desde):
        raise HTTPException(422, "El alcance de regeneración debe quedar dentro del periodo solicitado.")
    if len(set(request.regenerar_empleados)) != len(request.regenerar_empleados):
        raise HTTPException(422, "La lista de trabajadores de regeneración contiene duplicados.")
    base, anon_key = _environment()
    headers = {"apikey": anon_key, "Authorization": f"Bearer {token}"}
    async with httpx.AsyncClient(timeout=httpx.Timeout(20)) as client:
        user_response = await client.get(f"{base}/auth/v1/user", headers=headers)
        if user_response.status_code != 200:
            raise HTTPException(401, "La sesión de La Suite ha caducado o no es válida.")
        args = {"p_empresa_id": request.empresa_id, "p_local_id": request.local_id,
                "p_fecha_inicio": request.fecha_inicio.isoformat(), "p_fecha_fin": request.fecha_fin.isoformat()}
        config_task = _rpc(client, base, anon_key, token, "cp_leer_config_local",
                           {"p_empresa_id": request.empresa_id, "p_local_id": request.local_id})
        team_task = _rpc(client, base, anon_key, token, "cp_leer_equipo_planificacion", args)
        rota_task = _rpc(client, base, anon_key, token, "cp_leer_cuadrante", args)
        rules_task = _rpc_optional(client, base, anon_key, token, "cp_leer_reglas_aplicables", {
            "p_empresa_id": request.empresa_id, "p_local_id": request.local_id,
            "p_desde": request.fecha_inicio.isoformat(), "p_hasta": request.fecha_fin.isoformat()})
        config_result, team_result, rota_result, rules_result = await asyncio.gather(
            config_task, team_task, rota_task, rules_task)

    employees = team_result.get("empleados")
    if not config_result.get("existe") or not isinstance(employees, list) or not employees:
        raise HTTPException(422, "Faltan horarios del local o trabajadores activos para ese periodo.")
    try:
        snapshot = await asyncio.to_thread(
            _run_limited, build_snapshot, fecha_inicio=request.fecha_inicio.isoformat(), fecha_fin=request.fecha_fin.isoformat(),
            zona_horaria=config_result.get("zonaHoraria", "Europe/Madrid"),
            configuracion=config_result.get("configuracion", {}), empleados=employees,
            reglas_laborales=rules_result,
        )
    except InputError as exc:
        raise HTTPException(422, str(exc)) from exc
    candidate_by_actual = {}
    for candidate in snapshot["candidates"]:
        actual = tuple((segment["start"], segment["end"]) for segment in candidate["segments"])
        candidate_by_actual[(candidate["employeeId"], candidate["date"], candidate["templateId"], actual)] = candidate
    incumbents: dict[str, str | None] = {}
    locked: dict[str, str | None] = {}
    eligible_employees = {str(person["id"]) for person in employees if person.get("id")}
    partial_scope = request.regenerar_desde is not None or bool(request.regenerar_empleados) or request.solo_celdas_vacias
    scope_start = request.regenerar_desde or request.fecha_inicio
    scope_end = request.regenerar_hasta or request.fecha_fin
    scope_employee_ids = set(request.regenerar_empleados)
    if scope_employee_ids - eligible_employees:
        raise HTTPException(422, "El alcance incluye personas que no pertenecen al equipo autorizado del periodo.")
    eligible_employee_days = {(candidate["employeeId"], candidate["date"]) for candidate in snapshot["candidates"]}
    blocked_outside_team = []
    for assignment in rota_result.get("asignaciones", []):
        employee_id, day = assignment.get("empleadoId"), str(assignment.get("fecha", ""))[:10]
        if not employee_id or not day:
            continue
        cell = f"{employee_id}|{day}"
        assignment_state = assignment.get("estado")
        in_scope = (scope_start <= date.fromisoformat(day) <= scope_end
                    and (not scope_employee_ids or employee_id in scope_employee_ids))
        preserve = assignment.get("bloqueado") or (partial_scope and (
        not in_scope or request.solo_celdas_vacias))
        if assignment.get("bloqueado") and employee_id not in eligible_employees:
            blocked_outside_team.append({"code": "bloqueo_empleado_fuera_del_equipo",
                "empleadoId": employee_id, "fecha": day,
                "texto": "Hay un turno bloqueado de una persona que ya no forma parte del equipo autorizado para este periodo."})
            continue
        if (assignment.get("bloqueado") and assignment_state == "asignado"
                and (employee_id, day) not in eligible_employee_days):
            blocked_outside_team.append({"code": "bloqueo_fuera_de_adscripcion",
                "empleadoId": employee_id, "fecha": day,
                "texto": "Hay un turno bloqueado fuera de la vigencia de adscripción de esa persona a este local."})
            continue
        template_id = str(assignment.get("plantillaId") or "")
        segments = assignment.get("tramos") or []
        try:
            actual = tuple((_canonical_instant(segment["inicio"]), _canonical_instant(segment["fin"]))
                           for segment in segments)
        except (KeyError, TypeError, ValueError):
            actual = ()
        candidate = candidate_by_actual.get((employee_id, day, template_id, actual))
        if preserve:
            if assignment_state in {"libre", "vacaciones", "ausencia", "baja", "formacion"}:
                locked[cell] = None
            elif actual:
                # Every blocked work shift is reconstructed from saved facts.
                # Hours alone do not prove that post, break or coverage matches.
                fixed_segments = [{
                    "start": _canonical_instant(segment["inicio"]),
                    "end": _canonical_instant(segment["fin"]),
                    "position": segment.get("puestoId") or None,
                    "breakMinutes": int(segment.get("pausaMinutos") or 0),
                    "effectiveMinutes": int(segment.get("minutosEfectivos") or 0),
                    "aportaCobertura": segment.get("aportaCobertura", True),
                } for segment in segments]
                fixed_id = f"locked|{employee_id}|{day}|{assignment.get('id') or len(snapshot['candidates'])}"
                candidate = {"id": fixed_id, "employeeId": employee_id, "date": day,
                             "templateId": template_id, "segments": fixed_segments}
                snapshot["candidates"].append(candidate)
                candidate_by_actual[(employee_id, day, template_id, actual)] = candidate
                locked[cell] = candidate["id"]
            else:
                locked[cell] = "__bloqueo_sin_candidata__"
        elif assignment_state == "asignado":
            incumbents[cell] = candidate["id"] if candidate else "__turno_anterior_distinto__"
        elif assignment_state == "libre":
            incumbents[cell] = None
        elif assignment_state in {"vacaciones", "ausencia", "baja", "formacion"}:
            locked[cell] = None
    if partial_scope:
        # Freeze every out-of-scope empty cell too, so the solver cannot fill it
        # merely to improve coverage while the user asked for a local change.
        for employee_id in eligible_employees:
            for offset in range((request.fecha_fin - request.fecha_inicio).days + 1):
                day = (request.fecha_inicio.fromordinal(request.fecha_inicio.toordinal() + offset)).isoformat()
                in_scope = (scope_start.isoformat() <= day <= scope_end.isoformat()
                            and (not scope_employee_ids or employee_id in scope_employee_ids))
                if not in_scope:
                    locked.setdefault(f"{employee_id}|{day}", None)
    snapshot["incumbent"] = incumbents
    snapshot["locked"] = locked
    if blocked_outside_team:
        result = {"applicationStatus": "INFEASIBLE", "solverStatus": "INFEASIBLE", "publishable": False,
                  "assignments": [], "propuestas": [], "diagnostics": blocked_outside_team,
                  "scope": {"validated": [], "pending": ["bloqueos de periodos anteriores"]}}
    else:
        try:
            result = await asyncio.to_thread(_run_limited, solve, snapshot,
                                             time_limit_seconds=request.limite_segundos)
        except InputError as exc:
            raise HTTPException(422, str(exc)) from exc
    by_id = {candidate["id"]: candidate for candidate in snapshot["candidates"]}
    result["propuestas"] = [{**by_id[item["candidateId"]], "employeeId": item["employeeId"], "date": item["date"]}
                            for item in result.get("assignments", [])]
    result["snapshotRevision"] = {"configLocal": config_result.get("revision"),
                                  "cuadrante": rota_result.get("revision"),
                                  "disponibilidades": team_result.get("revisionDisponibilidades", {})}
    result["periodo"] = {"fechaInicio": request.fecha_inicio.isoformat(),
                         "fechaFin": request.fecha_fin.isoformat()}
    result["regeneracion"] = {
        "activa": partial_scope,
        "desde": scope_start.isoformat(),
        "hasta": scope_end.isoformat(),
        "empleados": sorted(scope_employee_ids),
        "soloCeldasVacias": request.solo_celdas_vacias,
    }
    if result.get("solverStatus") in {"OPTIMAL", "FEASIBLE"} and not blocked_outside_team:
        solver_secret = os.environ.get("CUADRA_SOLVER_SHARED_SECRET", "")
        if len(solver_secret) < 48:
            raise HTTPException(503, "Falta configurar la credencial privada del servicio CP-SAT.")
        async with httpx.AsyncClient(timeout=httpx.Timeout(20)) as save_client:
            saved = await _rpc(save_client, base, anon_key, token, "cp_guardar_propuesta", {
                "p_empresa_id": request.empresa_id,
                "p_local_id": request.local_id,
                "p_fecha_inicio": request.fecha_inicio.isoformat(),
                "p_fecha_fin": request.fecha_fin.isoformat(),
                "p_cuadrante_id": rota_result.get("cuadranteId"),
                "p_revision_cuadrante": rota_result.get("revision", 0),
                "p_snapshot_revision": result["snapshotRevision"],
                "p_asignaciones": _assignments_for_storage(result, snapshot, rota_result),
                "p_solver_estado": result["solverStatus"],
                "p_solver_secret": solver_secret,
                "p_alcance": {
                    "desde": scope_start.isoformat(), "hasta": scope_end.isoformat(),
                    "empleados": sorted(scope_employee_ids),
                    "soloCeldasVacias": request.solo_celdas_vacias,
                    "regeneracionCompleta": not partial_scope,
                },
            })
        result["proposalId"] = saved.get("propuestaId")
        result["persistida"] = bool(result["proposalId"])
    return _annotate_result(result)

