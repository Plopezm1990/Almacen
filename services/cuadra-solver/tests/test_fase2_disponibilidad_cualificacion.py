"""Fase 2: el motor aplica la misma disponibilidad y cualificación que el validador del servidor."""
from cuadra_solver.candidate_builder import build_snapshot
from cuadra_solver.engine import solve

MANANA = [{"id": "m", "nombre": "Mañana", "duracionesMinutos": [480],
           "tramosHorarios": [{"inicio": "08:00", "fin": "16:00"}]}]
LUNES_MANANA = [{"diaSemana": 1, "desde": "08:00", "hasta": "16:00", "minimo": 1}]


def build(*, availability=None, employees=None, needs=None):
    return build_snapshot(
        fecha_inicio="2027-01-04", fecha_fin="2027-01-10", zona_horaria="Europe/Madrid",
        configuracion={"plantillas": MANANA, "necesidades": needs or LUNES_MANANA},
        empleados=employees or [{"id": "e1", "puesto": "Barra", "puestosCualificados": ["Barra"]}],
        disponibilidades=availability if availability is not None else {"e1": []},
    )


def candidate(snapshot, day, employee="e1"):
    return next(c for c in snapshot["candidates"] if c["employeeId"] == employee and c["date"] == day)


def test_date_rule_replaces_weekly_rule_of_same_type():
    snapshot = build(availability={"e1": [
        {"tipo": "obligatoria", "disponible": False, "diaSemana": 1},
        {"tipo": "obligatoria", "disponible": True, "fecha": "2027-01-04"},
    ]})
    assert snapshot["unavailable"] == []
    assert solve(snapshot)["solverStatus"] in ("OPTIMAL", "FEASIBLE")


def test_weekly_prohibition_still_applies_without_date_rule():
    snapshot = build(availability={"e1": [{"tipo": "obligatoria", "disponible": False, "diaSemana": 1}]})
    assert [u["employeeId"] for u in snapshot["unavailable"]] == ["e1"]
    assert solve(snapshot)["solverStatus"] == "INFEASIBLE"


def test_shift_outside_positive_window_is_not_proposed():
    snapshot = build(availability={"e1": [
        {"tipo": "obligatoria", "disponible": True, "diaSemana": 1, "minutoInicio": 540, "minutoFin": 840}]})
    monday = candidate(snapshot, "2027-01-04")
    assert monday["eligible"] is False and monday["ineligibleReason"] == "fuera_de_disponibilidad"
    assert candidate(snapshot, "2027-01-05").get("eligible") is not False
    assert solve(snapshot)["solverStatus"] == "INFEASIBLE"


def test_shift_inside_joined_positive_windows_is_allowed():
    snapshot = build(availability={"e1": [
        {"tipo": "obligatoria", "disponible": True, "diaSemana": 1, "minutoInicio": 420, "minutoFin": 720},
        {"tipo": "obligatoria", "disponible": True, "diaSemana": 1, "minutoInicio": 720, "minutoFin": 1020}]})
    assert candidate(snapshot, "2027-01-04").get("eligible") is not False


def test_full_day_positive_rule_does_not_limit_hours():
    snapshot = build(availability={"e1": [{"tipo": "obligatoria", "disponible": True, "diaSemana": 1}]})
    assert candidate(snapshot, "2027-01-04").get("eligible") is not False


def test_preferences_are_not_restrictions():
    snapshot = build(availability={"e1": [{"tipo": "preferencia", "disponible": False, "diaSemana": 1}]})
    assert snapshot["unavailable"] == []
    assert candidate(snapshot, "2027-01-04").get("eligible") is not False


def test_person_without_qualification_is_not_proposed_for_that_post():
    snapshot = build(employees=[{"id": "e1", "puesto": "Barra", "puestosCualificados": ["Cocina"]}])
    monday = candidate(snapshot, "2027-01-04")
    assert monday["eligible"] is False and monday["ineligibleReason"] == "sin_cualificacion"
    assert solve(snapshot)["solverStatus"] == "INFEASIBLE"


def test_qualification_pending_only_when_someone_has_no_posts():
    done = build()
    assert "cualificación" not in done["pending"]
    assert "disponibilidad positiva" not in done["pending"]
    assert "preferencias" in done["pending"]
    pending = build(employees=[{"id": "e1", "puesto": "Barra", "puestosCualificados": ["Barra"]},
                               {"id": "e2", "puesto": "Barra"}])
    assert "cualificación" in pending["pending"]
    assert candidate(pending, "2027-01-04", "e2").get("eligible") is not False
