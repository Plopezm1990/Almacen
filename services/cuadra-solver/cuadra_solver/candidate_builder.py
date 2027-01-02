"""Construye el dominio de jornadas desde configuración real del local.

No inventa horarios. Las plantillas deben tener entrada/salida por tramo y
duración declarada. Las horas DST ambiguas o inexistentes bloquean el periodo.
"""
from __future__ import annotations

import hashlib
import json
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from typing import Any

from .engine import InputError


def _iso_day(value: str) -> date:
    try:
        parsed = date.fromisoformat(value)
    except (TypeError, ValueError) as exc:
        raise InputError("El periodo debe usar fechas ISO AAAA-MM-DD.") from exc
    if parsed.isoformat() != value:
        raise InputError("El periodo debe usar fechas ISO AAAA-MM-DD.")
    return parsed


def _minutes(value: str) -> int:
    if not isinstance(value, str) or len(value) != 5 or value[2] != ":":
        raise InputError("Cada tramo de plantilla necesita horas HH:MM completas.")
    try:
        hour, minute = (int(piece) for piece in value.split(":"))
        time(hour, minute)
    except (ValueError, TypeError) as exc:
        raise InputError("La hora de una plantilla no es válida.") from exc
    return hour * 60 + minute


def _local_instant(day: date, minute_of_day: int, zone: ZoneInfo) -> datetime:
    local_day = day + timedelta(days=minute_of_day // 1440)
    minute = minute_of_day % 1440
    naive = datetime.combine(local_day, time(minute // 60, minute % 60))
    possibilities = []
    for fold in (0, 1):
        aware = naive.replace(tzinfo=zone, fold=fold)
        round_trip = aware.astimezone(timezone.utc).astimezone(zone).replace(tzinfo=None)
        if round_trip == naive:
            instant = aware.astimezone(timezone.utc)
            if instant not in possibilities:
                possibilities.append(instant)
    if not possibilities:
        raise InputError(f"HORA_LOCAL_INEXISTENTE: {naive:%d/%m/%Y %H:%M} no existe por el cambio horario.")
    if len(possibilities) > 1:
        raise InputError(f"HORA_LOCAL_AMBIGUA: {naive:%d/%m/%Y %H:%M} se repite por el cambio horario.")
    return possibilities[0]


def _active(rule: dict[str, Any], base_day: date) -> bool:
    start = rule.get("vigenteDesde")
    end = rule.get("vigenteHasta")
    if start and base_day < _iso_day(str(start)):
        return False
    if end and base_day > _iso_day(str(end)):
        return False
    if rule.get("fecha"):
        return _iso_day(str(rule["fecha"])) == base_day
    return rule.get("diaSemana") == base_day.isoweekday()


def _rules_for_day(rules: list[dict[str, Any]], kind: str, base_day: date) -> list[dict[str, Any]]:
    """Reglas vigentes de un tipo para un día, con la misma precedencia que el servidor.

    Si existe alguna regla de fecha concreta del mismo tipo, sustituye a todas
    las reglas semanales de ese tipo para ese día.
    """
    same_kind = [rule for rule in rules if isinstance(rule, dict) and rule.get("tipo") == kind]
    dated = [rule for rule in same_kind if rule.get("fecha") and _active(rule, base_day)]
    if dated:
        return dated
    return [rule for rule in same_kind if not rule.get("fecha") and _active(rule, base_day)]


def _full_day(rule: dict[str, Any]) -> bool:
    return (rule.get("minutoInicio") in (None, 0)) and (rule.get("minutoFin") is None or rule.get("minutoFin") >= 1440)


def _rule_interval(rule: dict[str, Any], base_day: date, zone: ZoneInfo) -> tuple[datetime, datetime]:
    start = rule.get("minutoInicio")
    end = rule.get("minutoFin")
    if start is None and end is None:
        start, end = 0, 1440
    if not isinstance(start, int) or not isinstance(end, int) or start < 0 or start > 1439 or end <= start or end > 2879:
        raise InputError("La disponibilidad contiene un intervalo de horas inválido.")
    return _local_instant(base_day, start, zone), _local_instant(base_day, end, zone)


def _qualified_posts(person: dict[str, Any]) -> list[str]:
    posts = person.get("puestosCualificados")
    if not isinstance(posts, list):
        return []
    return [str(post).strip() for post in posts if isinstance(post, str) and post.strip()]


def _absence_ranges(person: dict[str, Any]) -> tuple[list[tuple[date, date]], bool]:
    """Ausencias registradas en Personal (fechas válidas) y si todas se pudieron leer."""
    ranges: list[tuple[date, date]] = []
    readable = person.get("ausenciasLegibles") is not False
    absences = person.get("ausencias")
    if absences is None:
        return ranges, readable
    if not isinstance(absences, list):
        return ranges, False
    for absence in absences:
        try:
            begin = _iso_day(str(absence["fechaInicio"]))
            finish = _iso_day(str(absence["fechaFin"]))
        except (KeyError, TypeError, ValueError, InputError):
            readable = False
            continue
        if finish < begin:
            readable = False
            continue
        ranges.append((begin, finish))
    return ranges, readable


def _ineligible_reason(person: dict[str, Any], rules: list[dict[str, Any]], day: date,
                       segments: list[dict[str, Any]], zone: ZoneInfo) -> str | None:
    """Motivo por el que una jornada no se puede proponer, con las reglas del validador."""
    # Las solicitudes pendientes no bloquean; solo las ausencias ya registradas.
    if any(begin <= day <= finish for begin, finish in _absence_ranges(person)[0]):
        return "ausencia_registrada"
    windows = _rules_for_day(rules, "obligatoria", day)
    positive = [rule for rule in windows if rule.get("disponible") is True]
    if positive and not any(_full_day(rule) for rule in positive):
        intervals = sorted(_rule_interval(rule, day, zone) for rule in positive)
        merged: list[list[datetime]] = []
        for begin, finish in intervals:
            if merged and begin <= merged[-1][1]:
                merged[-1][1] = max(merged[-1][1], finish)
            else:
                merged.append([begin, finish])
        for segment in segments:
            seg_start = datetime.fromisoformat(segment["start"])
            seg_end = datetime.fromisoformat(segment["end"])
            if not any(begin <= seg_start and seg_end <= finish for begin, finish in merged):
                return "fuera_de_disponibilidad"
    posts = _qualified_posts(person)
    if posts:
        for segment in segments:
            position = segment.get("position")
            if position and str(position).strip() not in posts:
                return "sin_cualificacion"
    return None


LABOR_LABELS = {
    "descanso_entre_jornadas": "descanso entre jornadas",
    "jornada_diaria_maxima": "jornada diaria máxima",
    "pausa_jornada_continuada": "pausa en jornada continuada",
    "descanso_semanal": "descanso semanal",
}


def _labor_int(params: dict[str, Any], key: str, low: int, high: int) -> int:
    value = params.get(key) if isinstance(params, dict) else None
    if not isinstance(value, int) or isinstance(value, bool) or value < low or value > high:
        raise InputError("Una regla laboral confirmada tiene parámetros inválidos.")
    return value


def _labor_pieces(reglas: dict[str, Any] | None, code: str) -> list[dict[str, Any]]:
    """Tramos de fechas en que una regla confirmada se aplica, como los da el servidor."""
    if reglas is None:
        return []
    pieces = []
    for item in reglas.get("reglas") or []:
        if not isinstance(item, dict) or item.get("codigo") != code:
            continue
        pieces.append({**item, "_desde": _iso_day(str(item.get("desde"))), "_hasta": _iso_day(str(item.get("hasta"))),
                       "_vigente": _iso_day(str(item.get("vigenteDesde") or item.get("desde")))})
    return pieces


def _labor_rule(reglas: dict[str, Any] | None, code: str, day: date) -> dict[str, Any] | None:
    for piece in _labor_pieces(reglas, code):
        if piece["_desde"] <= day <= piece["_hasta"]:
            return piece.get("parametros") or {}
    return None


def _labor_reason(reglas: dict[str, Any] | None, day: date, segments: list[dict[str, Any]]) -> str | None:
    """Jornada diaria máxima y pausa en jornada continuada, igual que el validador del servidor."""
    maximum = _labor_rule(reglas, "jornada_diaria_maxima", day)
    if maximum is not None:
        limit = _labor_int(maximum, "minutosMaximos", 1, 1440)
        if sum(int(segment.get("effectiveMinutes", 0)) for segment in segments) > limit:
            return "supera_jornada_diaria"
    pause = _labor_rule(reglas, "pausa_jornada_continuada", day)
    if pause is not None:
        threshold = _labor_int(pause, "umbralMinutos", 1, 1440)
        minimum = _labor_int(pause, "pausaMinutos", 1, 240)
        ordered = sorted(((datetime.fromisoformat(s["start"]), datetime.fromisoformat(s["end"]),
                           int(s.get("breakMinutes", 0))) for s in segments), key=lambda item: item[0])
        blocks: list[list[Any]] = []
        for begin, finish, breaks in ordered:
            gap = (begin - blocks[-1][1]).total_seconds() / 60 if blocks else None
            if gap is not None and gap < minimum:
                blocks[-1][1] = max(blocks[-1][1], finish)
                blocks[-1][2] += breaks + max(gap, 0)
            else:
                blocks.append([begin, finish, breaks])
        for begin, finish, pauses in blocks:
            if (finish - begin).total_seconds() / 60 > threshold and pauses < minimum:
                return "sin_pausa_minima"
    return None


def _labor_rules_snapshot(reglas: dict[str, Any], start: date, end: date, zone: ZoneInfo) -> tuple[dict, list[str]]:
    """Reglas que el motor modela y lo que queda pendiente fuera de su alcance."""
    pending: list[str] = []
    for code in reglas.get("pendientes") or []:
        if code in LABOR_LABELS:
            pending.append(LABOR_LABELS[code])
        elif code == "marco":
            pending.append("marco laboral del local")
    rest_between = {}
    for piece in _labor_pieces(reglas, "descanso_entre_jornadas"):
        minutes = _labor_int(piece.get("parametros") or {}, "minutosMinimos", 1, 2880)
        day = max(piece["_desde"], start)
        while day <= min(piece["_hasta"], end):
            rest_between[day.isoformat()] = minutes
            day += timedelta(days=1)
    if rest_between:
        pending.append("descanso con los cuadrantes vecinos")
    weekly = []
    partial = False
    for piece in _labor_pieces(reglas, "descanso_semanal"):
        params = piece.get("parametros") or {}
        period = _labor_int(params, "periodoDias", 7, 14)
        if period not in (7, 14):
            raise InputError("Una regla laboral confirmada tiene parámetros inválidos.")
        free_days = _labor_int(params, "diasLibresMinimos", 0, period)
        continuous = _labor_int(params, "minutosContinuosMinimos", 0, period * 1440)
        cursor = piece["_vigente"] - timedelta(days=piece["_vigente"].isoweekday() - 1)
        while cursor <= end:
            last = cursor + timedelta(days=period - 1)
            if last >= start and cursor <= piece["_hasta"] and last >= piece["_desde"]:
                if start <= cursor and last <= end and piece["_desde"] <= cursor and last <= piece["_hasta"]:
                    weekly.append({"start": cursor.isoformat(), "days": period, "freeDaysMin": free_days,
                                   "continuousMinutesMin": continuous,
                                   "windowStart": _local_instant(cursor, 0, zone).isoformat(),
                                   "windowEnd": _local_instant(cursor + timedelta(days=period), 0, zone).isoformat()})
                else:
                    partial = True
            cursor += timedelta(days=period)
    if partial:
        pending.append("descanso semanal entre cuadrantes")
    applied = sorted({LABOR_LABELS[item.get("codigo")] for item in reglas.get("reglas") or []
                      if isinstance(item, dict) and item.get("codigo") in LABOR_LABELS})
    return {"restBetween": rest_between, "weeklyRest": weekly, "applied": applied}, pending


_NEED_ORIGINS = {3: "especial", 2: "temporada", 1: "general"}


def _need_date(value: Any) -> date:
    if not isinstance(value, str):
        raise InputError("Una fecha de una franja de cobertura no es válida.")
    try:
        parsed = date.fromisoformat(value)
    except ValueError as exc:
        raise InputError("Una fecha de una franja de cobertura no es válida.") from exc
    if parsed.isoformat() != value:
        raise InputError("Una fecha de una franja de cobertura no es válida.")
    return parsed


def _parse_need(need: Any) -> dict[str, Any]:
    """Valida una necesidad: general (diaSemana), de temporada (diaSemana con vigencia)
    o de día especial (fecha). Mismas reglas que el validador del servidor."""
    if not isinstance(need, dict):
        raise InputError("Hay una necesidad de cobertura mal configurada.")
    day = need.get("diaSemana")
    special = need.get("fecha")
    since, until = need.get("vigenteDesde"), need.get("vigenteHasta")
    minimum_raw = need.get("minimo")
    maximum_raw = need.get("maximo")
    label = need.get("etiqueta")
    if label is not None and (not isinstance(label, str) or len(label) > 60):
        raise InputError("El nombre de una franja de cobertura debe tener como máximo 60 caracteres.")
    if (not isinstance(minimum_raw, int) or isinstance(minimum_raw, bool)
            or (maximum_raw not in (None, "") and (not isinstance(maximum_raw, int) or isinstance(maximum_raw, bool)))):
        raise InputError("Una franja de cobertura tiene día o cantidad no entera.")
    if special not in (None, ""):
        if day not in (None, "") or since not in (None, "") or until not in (None, ""):
            raise InputError("Un día especial no lleva día de la semana ni temporada.")
        special_day, day_number, season, priority = _need_date(special), None, None, 3
    else:
        if not isinstance(day, int) or isinstance(day, bool):
            raise InputError("Una franja de cobertura tiene día o cantidad no entera.")
        if day < 1 or day > 7:
            raise InputError("El día de una franja debe estar entre lunes y domingo.")
        if (since in (None, "")) != (until in (None, "")):
            raise InputError("Una temporada necesita fecha de inicio y de fin.")
        season = None
        if since not in (None, ""):
            season = (_need_date(since), _need_date(until))
            if season[1] < season[0]:
                raise InputError("Una temporada no puede acabar antes de empezar.")
        special_day, day_number, priority = None, day, (2 if season else 1)
    minimum = minimum_raw
    maximum = None if maximum_raw in (None, "") else maximum_raw
    begin, finish = _minutes(need.get("desde")), _minutes(need.get("hasta"))
    if finish <= begin or minimum < 0 or (maximum is not None and maximum < minimum):
        raise InputError("Una franja de cobertura tiene horas o límites inválidos.")
    return {"special": special_day, "day": day_number, "season": season, "priority": priority,
            "origin": _NEED_ORIGINS[priority], "label": (label.strip() or None) if isinstance(label, str) else None,
            "begin": begin, "finish": finish, "minimum": minimum, "maximum": maximum,
            "position": need.get("puesto") or None}


def _need_applies(parsed: dict[str, Any], day: date) -> bool:
    if parsed["special"] is not None:
        return parsed["special"] == day
    if parsed["day"] != day.isoweekday():
        return False
    season = parsed["season"]
    return season is None or season[0] <= day <= season[1]


def build_snapshot(
    *,
    fecha_inicio: str,
    fecha_fin: str,
    zona_horaria: str,
    configuracion: dict[str, Any],
    empleados: list[dict[str, Any]],
    disponibilidades: dict[str, list[dict[str, Any]]] | None = None,
    locked: dict[str, str | None] | None = None,
    incumbent: dict[str, str] | None = None,
    change_weight: int = 50,
    reglas_laborales: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Construye candidates/needs para `engine.solve` a partir de datos RPC.

    El backend aún debe autorizar los datos y aportar los empleados mediante
    RPC. La disponibilidad sigue la misma precedencia que el validador del
    servidor (la regla de fecha sustituye a la semanal del mismo tipo) y las
    ventanas positivas obligatorias y los puestos cualificados descartan
    jornadas. Las preferencias no se usan como restricción.

    `reglas_laborales` es la respuesta de `cp_leer_reglas_aplicables`: solo
    reglas confirmadas por el local. Sin ella, los descansos quedan pendientes.
    """
    start, end = _iso_day(fecha_inicio), _iso_day(fecha_fin)
    if end < start or (end - start).days > 30:
        raise InputError("El periodo debe durar entre uno y 31 días.")
    try:
        zone = ZoneInfo(zona_horaria)
    except (ZoneInfoNotFoundError, TypeError) as exc:
        raise InputError("La zona horaria configurada no está disponible.") from exc
    if not isinstance(configuracion, dict) or not isinstance(empleados, list):
        raise InputError("Faltan configuración o equipo del local.")
    if reglas_laborales is not None and (not isinstance(reglas_laborales, dict)
                                         or not isinstance(reglas_laborales.get("reglas", []), list)):
        raise InputError("Las reglas laborales del local tienen un formato inválido.")
    templates = configuracion.get("plantillas")
    raw_needs = configuracion.get("necesidades")
    if not isinstance(templates, list) or not isinstance(raw_needs, list) or not raw_needs:
        raise InputError("DATOS_INCOMPLETOS: configura jornadas con horas exactas y necesidades de cobertura.")
    employees = {str(person.get("id")): person for person in empleados if isinstance(person, dict) and person.get("id")}
    if not employees:
        raise InputError("DATOS_INCOMPLETOS: no hay trabajadores autorizados para el periodo.")
    if len(employees) > 500 or len(templates) > 100 or len(raw_needs) > 200:
        raise InputError("El local supera el máximo de trabajadores, plantillas o necesidades admitido para este periodo.")

    candidates: list[dict[str, Any]] = []
    valid_templates = []
    for template in templates:
        if not isinstance(template, dict) or not template.get("id"):
            continue
        durations = template.get("duracionesMinutos")
        windows = template.get("tramosHorarios")
        if not isinstance(durations, list) or not isinstance(windows, list) or not durations or len(durations) != len(windows):
            continue
        parsed = []
        for duration, window in zip(durations, windows, strict=True):
            if not isinstance(duration, int) or isinstance(duration, bool) or duration <= 0 or not isinstance(window, dict):
                raise InputError(f"DATOS_INCOMPLETOS: la plantilla {template.get('nombre', template['id'])} tiene un tramo sin configurar.")
            start_day = window.get("inicioDia", 0)
            end_day = window.get("finDia")
            if not isinstance(start_day, int) or isinstance(start_day, bool) or start_day not in (0, 1, 2):
                raise InputError("El día de entrada de una plantilla debe ser el día base, el siguiente o el posterior.")
            if end_day is not None and (not isinstance(end_day, int) or isinstance(end_day, bool) or end_day not in (0, 1, 2)):
                raise InputError("El día de salida de una plantilla debe ser el día base, el siguiente o el posterior.")
            minute_start = start_day * 1440 + _minutes(window.get("inicio"))
            minute_end_clock = _minutes(window.get("fin"))
            minute_end = (end_day * 1440 + minute_end_clock) if end_day is not None else start_day * 1440 + minute_end_clock
            if end_day is None and minute_end <= minute_start:
                minute_end += 1440  # Backward compatibility with legacy overnight templates.
            if parsed and start_day == 0 and minute_start < parsed[-1][1] and window.get("inicioDia") is None:
                raise InputError("DATOS_INCOMPLETOS: indica explícitamente el día de inicio de un tramo partido después de medianoche.")
            if not parsed and start_day != 0:
                raise InputError("El primer tramo de una jornada debe comenzar en la fecha asignada.")
            if minute_end <= minute_start:
                raise InputError("La salida de un tramo debe ser posterior a su entrada.")
            if minute_end-minute_start > 1440:
                raise InputError("Un tramo candidato no puede superar 24 horas.")
            if minute_end - minute_start != duration:
                raise InputError(f"La plantilla {template.get('nombre', template['id'])} declara {duration} min, pero sus horas cubren {minute_end-minute_start} min.")
            parsed.append((minute_start, minute_end, duration))
        for previous, current in zip(parsed, parsed[1:]):
            if current[0] < previous[1]:
                raise InputError(f"Los tramos de la plantilla {template.get('nombre', template['id'])} se solapan o están desordenados.")
        valid_templates.append((template, parsed))
    if not valid_templates:
        raise InputError("DATOS_INCOMPLETOS: define horas de entrada y salida en al menos una plantilla.")
    candidate_count = (end - start).days + 1
    candidate_count *= len(valid_templates) * len(employees)
    if candidate_count > 20000:
        raise InputError("La generación supera 20.000 combinaciones de jornadas. Reduce plantillas, periodo o equipo.")

    needs: list[dict[str, Any]] = []
    parsed_needs = [_parse_need(need) for need in raw_needs]
    # Fase 6B: cada día vale solo la capa más concreta que tenga algo para ese día
    # (día especial > temporada > general), igual que el validador del servidor.
    for day in (start + timedelta(days=i) for i in range((end-start).days+1)):
        matching = [(index, parsed) for index, parsed in enumerate(parsed_needs) if _need_applies(parsed, day)]
        if not matching:
            continue
        top = max(parsed["priority"] for _, parsed in matching)
        for need_index, parsed in matching:
            if parsed["priority"] != top:
                continue
            need_start = _local_instant(day, parsed["begin"], zone)
            need_end = _local_instant(day, parsed["finish"], zone)
            needs.append({"id": f"need-{need_index}-{day.isoformat()}", "start": need_start.isoformat(),
                          "end": need_end.isoformat(), "position": parsed["position"],
                          "minimum": parsed["minimum"], "maximum": parsed["maximum"],
                          "origin": parsed["origin"], "label": parsed["label"]})
    if not needs:
        raise InputError("DATOS_INCOMPLETOS: las necesidades configuradas no coinciden con las fechas del periodo.")

    availability_received = disponibilidades is not None or all("disponibilidades" in person for person in employees.values())
    all_rules = disponibilidades if disponibilidades is not None else {
        employee_id: person.get("disponibilidades", []) for employee_id, person in employees.items()
    }
    unavailable: list[dict[str, str]] = []
    max_extension_days = max(((segment[1]-1)//1440 for _, parsed in valid_templates for segment in parsed), default=0)
    horizon_start = _local_instant(start, 0, zone)
    horizon_end = _local_instant(end + timedelta(days=max_extension_days+1), 0, zone)
    for employee_id, rules in all_rules.items():
        for base_day in (start + timedelta(days=i) for i in range(-1, (end-start).days+max_extension_days+1)):
            for rule in _rules_for_day(rules or [], "obligatoria", base_day):
                if rule.get("disponible") is not False:
                    continue
                interval_start, interval_end = _rule_interval(rule, base_day, zone)
                if interval_start < horizon_end and interval_end > horizon_start:
                    unavailable.append({"employeeId": str(employee_id), "start": interval_start.isoformat(), "end": interval_end.isoformat()})

    for day in (start + timedelta(days=i) for i in range((end-start).days+1)):
        for template, parsed in valid_templates:
            for employee_id, person in employees.items():
                if "adscripciones" in person:
                    adscripciones = person.get("adscripciones")
                    if not isinstance(adscripciones, list):
                        raise InputError("La adscripción de un trabajador tiene un formato inválido.")
                    active_here = False
                    for membership in adscripciones:
                        if not isinstance(membership, dict) or not membership.get("desde"):
                            raise InputError("La vigencia de una adscripción está incompleta.")
                        membership_start = _iso_day(str(membership["desde"]))
                        membership_end = _iso_day(str(membership["hasta"])) if membership.get("hasta") else None
                        if membership_start <= day and (membership_end is None or membership_end >= day):
                            active_here = True
                            break
                    if not active_here:
                        continue
                employee_position = person.get("puesto")
                template_position = template.get("puesto")
                position = template_position or employee_position
                segments = []
                for minute_start, minute_end, duration in parsed:
                    actual_start = _local_instant(day, minute_start, zone)
                    actual_end = _local_instant(day, minute_end, zone)
                    elapsed = int((actual_end - actual_start).total_seconds() // 60)
                    if elapsed != duration:
                        raise InputError(f"CAMBIO_HORARIO_DURACION: la plantilla {template.get('nombre', template['id'])} suma {duration} min, pero en {day:%d/%m/%Y} el tiempo real transcurrido es {elapsed} min.")
                    segments.append({"start": actual_start.isoformat(), "end": actual_end.isoformat(),
                                     "position": position, "breakMinutes": 0, "effectiveMinutes": duration})
                # The identity includes the resolved instants and job so a locked
                # or incumbent shift cannot silently inherit changed template hours.
                fingerprint = json.dumps(segments, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
                digest = hashlib.sha256(fingerprint.encode("utf-8")).hexdigest()[:16]
                proposal = {"id": f"{employee_id}|{day.isoformat()}|{template['id']}|{digest}",
                            "employeeId": employee_id, "date": day.isoformat(),
                            "templateId": str(template["id"]), "segments": segments}
                reason = (_ineligible_reason(person, all_rules.get(employee_id) or [], day, segments, zone)
                          or _labor_reason(reglas_laborales, day, segments))
                if reason:
                    proposal["eligible"] = False
                    proposal["ineligibleReason"] = reason
                candidates.append(proposal)

    qualification_pending = any(not _qualified_posts(person) for person in employees.values())
    absences_received = all("ausencias" in person for person in employees.values())
    absences_unreadable = any(not _absence_ranges(person)[1] for person in employees.values())
    labor_extra: dict[str, Any] = {}
    labor_pending = ["descansos aplicables"]
    if reglas_laborales is not None:
        labor_extra["laborRules"], labor_pending = _labor_rules_snapshot(reglas_laborales, start, end, zone)
    return {**labor_extra, "candidates": candidates, "needs": needs, "unavailable": unavailable,
            "locked": locked or {}, "incumbent": incumbent or {}, "changeWeight": change_weight,
            "source": {"zone": zona_horaria, "start": start.isoformat(), "end": end.isoformat(),
                       "templateCount": len(valid_templates), "employeeCount": len(employees)},
            "pending": [*(["disponibilidad no recibida"] if not availability_received else []),
                        *(["ausencias no recibidas"] if not absences_received else []),
                        *(["ausencias de Personal"] if absences_unreadable else []),
                        "preferencias", *labor_pending,
                        "cómputo contractual completo", *(["cualificación"] if qualification_pending else []),
                        "festivos", "equidad histórica", "autorización y vigencia de datos"]}

