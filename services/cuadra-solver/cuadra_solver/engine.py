"""Núcleo CP-SAT puro. Recibe una instantánea ya autorizada por el backend.

No consulta la base de datos ni decide la aplicabilidad de reglas laborales.
Solo modela cobertura, elegibilidad explícita, bloqueos y cambios frente a
una solución existente. Su resultado siempre requiere validación posterior.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any

from ortools.sat.python import cp_model


class InputError(ValueError):
    pass


def _instant(value: str) -> datetime:
    try:
        result = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (AttributeError, ValueError) as exc:
        raise InputError("Cada instante debe ser una fecha ISO 8601 válida.") from exc
    if result.utcoffset() is None:
        raise InputError("Los instantes deben incluir zona u offset explícito.")
    return result


def _normalise(snapshot: dict[str, Any]) -> tuple[list[dict], list[dict]]:
    candidates = snapshot.get("candidates")
    needs = snapshot.get("needs")
    if not isinstance(candidates, list) or not isinstance(needs, list):
        raise InputError("Faltan jornadas candidatas o necesidades de cobertura.")
    clean = []
    seen = set()
    for raw in candidates:
        if not isinstance(raw, dict) or not raw.get("id") or not raw.get("employeeId") or not raw.get("date"):
            raise InputError("Cada jornada debe tener id, empleado y fecha.")
        if raw["id"] in seen:
            raise InputError("Los identificadores de jornada deben ser únicos.")
        seen.add(raw["id"])
        segments = []
        for segment in raw.get("segments", []):
            start, end = _instant(segment.get("start")), _instant(segment.get("end"))
            if end <= start:
                raise InputError("La salida debe ser posterior a la entrada.")
            segments.append({**segment, "_start": start, "_end": end})
        if not segments:
            raise InputError("Cada jornada candidata necesita al menos un tramo.")
        segments.sort(key=lambda s: s["_start"])
        if any(segments[i]["_start"] < segments[i - 1]["_end"] for i in range(1, len(segments))):
            raise InputError("Los tramos de una jornada candidata se solapan.")
        clean.append({**raw, "_segments": segments})
    clean_needs = []
    for raw in needs:
        start, end = _instant(raw.get("start")), _instant(raw.get("end"))
        minimum = raw.get("minimum")
        maximum = raw.get("maximum")
        if (end <= start or not isinstance(minimum, int) or isinstance(minimum, bool)
                or minimum < 0):
            raise InputError("Necesidad de cobertura inválida.")
        if maximum is not None and (not isinstance(maximum, int) or isinstance(maximum, bool) or maximum < minimum):
            raise InputError("El máximo de cobertura debe ser igual o mayor que el mínimo.")
        clean_needs.append({**raw, "_start": start, "_end": end, "_minimum": minimum, "_maximum": maximum})
    if not clean or not clean_needs:
        raise InputError("DATOS_INCOMPLETOS: faltan jornadas con horas o cobertura configurada.")
    return clean, clean_needs


def _eligible(candidate: dict, snapshot: dict) -> bool:
    if candidate.get("eligible") is False:
        return False
    for restriction in snapshot.get("unavailable", []):
        if restriction.get("employeeId") != candidate["employeeId"]:
            continue
        start, end = _instant(restriction["start"]), _instant(restriction["end"])
        if any(s["_start"] < end and start < s["_end"] for s in candidate["_segments"]):
            return False
    return True


def _covers(candidate: dict, start: datetime, end: datetime, position: str | None) -> bool:
    return any(
        (position is None or s.get("position") == position)
        and s["_start"] <= start and s["_end"] >= end
        and s.get("breakMinutes", 0) == 0
        and s.get("aportaCobertura", True) is not False
        for s in candidate["_segments"]
    )


def _coverage_parts(need: dict, candidates: list[dict]) -> list[tuple[datetime, datetime, list[dict]]]:
    points = {need["_start"], need["_end"]}
    for candidate in candidates:
        for segment in candidate["_segments"]:
            if need["_start"] < segment["_start"] < need["_end"]:
                points.add(segment["_start"])
            if need["_start"] < segment["_end"] < need["_end"]:
                points.add(segment["_end"])
    ordered = sorted(points)
    return [(start, end, [candidate for candidate in candidates
                          if _covers(candidate, start, end, need.get("position"))])
            for start, end in zip(ordered, ordered[1:])]


def _longest_rest(pieces: list[tuple[datetime, datetime]], window_start: datetime, window_end: datetime) -> float:
    longest, cursor = 0.0, window_start
    for begin, finish in sorted(pieces):
        if finish <= window_start or begin >= window_end:
            continue
        longest = max(longest, (begin - cursor).total_seconds() / 60)
        cursor = max(cursor, min(finish, window_end))
    return max(longest, (window_end - cursor).total_seconds() / 60)


def _add_labor_constraints(model, labor: dict, eligible: list[dict], vars_by_id: dict,
                           locked: dict, by_employee: dict) -> None:
    """Descanso entre jornadas y descanso semanal confirmados para el local.

    La jornada diaria y la pausa ya descartaron candidatas al construirlas. Los
    turnos fijados por el usuario no se vuelven imposibles: si ya incumplen, el
    validador del servidor lo avisará al guardar.
    """
    fixed = {value for value in locked.values() if value}
    rest_between = labor.get("restBetween") or {}
    for choices in by_employee.values():
        ordered = sorted(choices, key=lambda c: c["_segments"][0]["_start"])
        for i, left in enumerate(ordered):
            left_end = max(s["_end"] for s in left["_segments"])
            for right in ordered[i + 1:]:
                if right["date"] == left["date"]:
                    continue
                gap = (right["_segments"][0]["_start"] - left_end).total_seconds() / 60
                if gap > 2880:
                    break
                minimum = rest_between.get(right["date"])
                if minimum is None or gap < 0 or gap >= minimum:
                    continue
                if left["id"] in fixed and right["id"] in fixed:
                    continue
                model.add(vars_by_id[left["id"]] + vars_by_id[right["id"]] <= 1)

    for period in labor.get("weeklyRest") or []:
        window_start, window_end = _instant(period["windowStart"]), _instant(period["windowEnd"])
        days = {(datetime.fromisoformat(period["start"]).date().toordinal() + k) for k in range(period["days"])}
        minutes = period["continuousMinutesMin"]
        for employee_id, choices in by_employee.items():
            inside = [c for c in choices if datetime.fromisoformat(c["date"]).date().toordinal() in days]
            touching = [c for c in choices if any(s["_start"] < window_end and s["_end"] > window_start
                                                   for s in c["_segments"])]
            fixed_here = [c for c in touching if c["id"] in fixed]
            fixed_days = {c["date"] for c in fixed_here if c in inside}
            fixed_pieces = [(s["_start"], s["_end"]) for c in fixed_here for s in c["_segments"]]
            if (period["days"] - len(fixed_days) < period["freeDaysMin"]
                    or _longest_rest(fixed_pieces, window_start, window_end) < minutes):
                continue  # Lo fijado ya incumple: lo avisa el validador.
            if inside:
                model.add(sum(vars_by_id[c["id"]] for c in inside) <= period["days"] - period["freeDaysMin"])
            if minutes <= 0 or not touching:
                continue
            points = {window_start} | {s["_end"] for c in touching for s in c["_segments"]
                                       if window_start < s["_end"] < window_end}
            options = []
            for point in sorted(points):
                rest_end = point + timedelta(minutes=minutes)
                if rest_end > window_end:
                    continue
                free = model.new_bool_var(f"rest_{employee_id}_{period['start']}_{len(options)}")
                for c in touching:
                    if any(s["_start"] < rest_end and s["_end"] > point for s in c["_segments"]):
                        model.add(free + vars_by_id[c["id"]] <= 1)
                options.append(free)
            model.add(sum(options) >= 1)  # window_start siempre es una opción.


def solve(snapshot: dict[str, Any], *, time_limit_seconds: float = 10.0) -> dict[str, Any]:
    """Solve constrained coverage and return a proposal, never a publishable rota."""
    candidates, needs = _normalise(snapshot)
    model = cp_model.CpModel()
    eligible = [c for c in candidates if _eligible(c, snapshot)]
    vars_by_id = {c["id"]: model.new_bool_var(f"candidate_{i}") for i, c in enumerate(eligible)}

    by_employee_day: dict[tuple[str, str], list] = defaultdict(list)
    for c in eligible:
        by_employee_day[(c["employeeId"], c["date"])].append(c)
    for choices in by_employee_day.values():
        model.add(sum(vars_by_id[c["id"]] for c in choices) <= 1)

    # Unavailable intervals are removed above. Prevent overlaps across candidate
    # days too, including overnight work, using UTC instants from the snapshot.
    by_employee: dict[str, list] = defaultdict(list)
    for c in eligible:
        by_employee[c["employeeId"]].append(c)
    for choices in by_employee.values():
        for i, left in enumerate(choices):
            for right in choices[i + 1:]:
                overlaps = any(a["_start"] < b["_end"] and b["_start"] < a["_end"]
                               for a in left["_segments"] for b in right["_segments"])
                if overlaps:
                    model.add(vars_by_id[left["id"]] + vars_by_id[right["id"]] <= 1)

    locked = snapshot.get("locked", {})
    if not isinstance(locked, dict):
        raise InputError("Los turnos bloqueados deben ser un objeto por persona y fecha.")
    candidate_by_id = {candidate["id"]: candidate for candidate in candidates}
    for key, candidate_id in locked.items():
        if not isinstance(key, str) or "|" not in key:
            raise InputError("Cada bloqueo debe identificar persona y fecha.")
        employee_id, date = key.split("|", 1)
        if candidate_id is not None:
            locked_candidate = candidate_by_id.get(candidate_id)
            if locked_candidate and (locked_candidate["employeeId"] != employee_id or locked_candidate["date"] != date):
                raise InputError("El id de un turno bloqueado pertenece a otra persona o fecha.")
        matching = [c for c in eligible if c["employeeId"] == employee_id and c["date"] == date]
        if candidate_id is None:
            for c in matching:
                model.add(vars_by_id[c["id"]] == 0)
        elif candidate_id in vars_by_id and any(c["id"] == candidate_id for c in matching):
            model.add(vars_by_id[candidate_id] == 1)
        else:
            return {"applicationStatus": "INFEASIBLE", "solverStatus": "INFEASIBLE", "publishable": False,
                    "assignments": [], "diagnostics": [{"code": "bloqueo_sin_candidata", "texto": f"El bloqueo {key} no tiene una jornada candidata elegible."}]}

    labor = snapshot.get("laborRules")
    if labor is not None:
        _add_labor_constraints(model, labor, eligible, vars_by_id, locked, by_employee)

    for need_index, need in enumerate(needs):
        for start, end, active in _coverage_parts(need, eligible):
            total = sum(vars_by_id[c["id"]] for c in active)
            model.add(total >= need["_minimum"])
            if need["_maximum"] is not None:
                model.add(total <= need["_maximum"])

    # Integer penalties: preserving the incumbent has a configurable cost;
    # preferences are only soft and cannot relax coverage or eligibility.
    costs = []
    incumbent = snapshot.get("incumbent", {})
    if not isinstance(incumbent, dict):
        raise InputError("Los turnos existentes deben ser un objeto por persona y fecha.")
    change_weight = max(0, min(100, int(snapshot.get("changeWeight", 50))))
    all_cells = set(by_employee_day)
    for key in incumbent:
        if not isinstance(key, str) or key.count("|") != 1:
            raise InputError("Cada turno existente debe identificar persona y fecha.")
        all_cells.add(tuple(key.split("|", 1)))
    for key in all_cells:
        choices = by_employee_day.get(key, [])
        employee_id, day = key
        incumbent_key = f"{employee_id}|{day}"
        incumbent_present = incumbent_key in incumbent
        old = incumbent.get(incumbent_key)
        old_var = vars_by_id.get(old) if old is not None else None
        old_candidate = candidate_by_id.get(old) if old is not None else None
        if old_candidate and (old_candidate["employeeId"] != employee_id or old_candidate["date"] != day):
            raise InputError("El id del turno existente pertenece a otra persona o fecha.")
        if incumbent_present and old is not None and old_var is not None:
            changed = model.new_bool_var(f"changed_{len(costs)}")
            model.add(changed + old_var == 1)
            costs.append(change_weight * changed)
        elif incumbent_present and old is not None:
            # The prior candidate is no longer in the domain, so any result is
            # necessarily a change. Keep that visible in the objective value.
            costs.append(change_weight)
        for candidate in choices:
            selected = vars_by_id[candidate["id"]]
            base_cost = 1  # Avoid assigning unnecessary people when weights tie.
            if incumbent_present and old is None:
                base_cost += change_weight
            costs.append(base_cost * selected)
            costs.append(max(0, int(candidate.get("preferencePenalty", 0))) * selected)
    if costs:
        model.minimize(sum(costs))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = max(0.1, min(float(time_limit_seconds), 30.0))
    status = solver.solve(model)
    status_name = solver.status_name(status)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        diagnostics = []
        if status == cp_model.INFEASIBLE:
            for need in needs:
                for start, end, qualified in _coverage_parts(need, eligible):
                    available_count = len({c["employeeId"] for c in qualified})
                    if available_count < need["_minimum"]:
                        diagnostics.append({"code": "cobertura_sin_candidatos", "texto": f"Necesitas {need['_minimum']} personas de {start.isoformat()} a {end.isoformat()}, pero solo hay {available_count} candidatos elegibles.", "necesidadId": need.get("id")})
            if not diagnostics:
                diagnostics.append({"code": "restricciones_incompatibles", "texto": (
                    "Las restricciones combinadas, incluidos los descansos y la jornada confirmados para el local, "
                    "no admiten una solución. Revisa bloqueos, solapamientos, cobertura y personas disponibles."
                    if labor is not None else
                    "Las restricciones combinadas no admiten una solución. Revisa bloqueos, solapamientos y cobertura.")})
        return {"applicationStatus": status_name, "solverStatus": status_name, "publishable": False, "assignments": [], "diagnostics": diagnostics}

    assignments = [{"candidateId": c["id"], "employeeId": c["employeeId"], "date": c["date"]}
                   for c in eligible if solver.value(vars_by_id[c["id"]])]
    pending = list(dict.fromkeys([*snapshot.get("pending", []),
                                  *(["descansos aplicables"] if labor is None else []),
                                  "cómputo contractual completo", "cualificación", "festivos",
                                  "equidad histórica", "autorización y vigencia de datos",
                                  "ausencias aprobadas", "compromisos de otros locales"]))
    return {"applicationStatus": "PROPUESTA_PARCIAL", "solverStatus": status_name, "publishable": False,
            "assignments": assignments, "diagnostics": [], "objectiveValue": solver.objective_value,
            "scope": {"validated": ["cobertura", "solapamientos", "bloqueos", "indisponibilidad explícita",
                                   *((labor or {}).get("applied") or [])],
                      "pending": pending}}

