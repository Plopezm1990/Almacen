"""Fase 3: el motor no propone trabajo en días con ausencia registrada en Personal."""
from cuadra_solver.candidate_builder import build_snapshot
from cuadra_solver.engine import solve

MANANA = [{"id": "m", "nombre": "Mañana", "duracionesMinutos": [480],
           "tramosHorarios": [{"inicio": "08:00", "fin": "16:00"}]}]
LUNES_MANANA = [{"diaSemana": 1, "desde": "08:00", "hasta": "16:00", "minimo": 1}]


def persona(emp_id="e1", **extra):
    return {"id": emp_id, "puesto": "Barra", "puestosCualificados": ["Barra"], "ausencias": [], **extra}


def build(employees):
    return build_snapshot(
        fecha_inicio="2027-01-04", fecha_fin="2027-01-10", zona_horaria="Europe/Madrid",
        configuracion={"plantillas": MANANA, "necesidades": LUNES_MANANA},
        empleados=employees, disponibilidades={p["id"]: [] for p in employees},
    )


def candidate(snapshot, day, employee="e1"):
    return next(c for c in snapshot["candidates"] if c["employeeId"] == employee and c["date"] == day)


def test_registered_absence_day_is_not_proposed():
    snapshot = build([persona(ausencias=[{"id": "a", "tipo": "Ausencia", "estadoCelda": "ausencia",
                                          "fechaInicio": "2027-01-04", "fechaFin": "2027-01-05"}])])
    assert candidate(snapshot, "2027-01-04")["ineligibleReason"] == "ausencia_registrada"
    assert candidate(snapshot, "2027-01-05")["eligible"] is False
    assert candidate(snapshot, "2027-01-06").get("eligible") is not False
    assert solve(snapshot)["solverStatus"] == "INFEASIBLE"


def test_another_person_covers_the_absence():
    snapshot = build([persona(ausencias=[{"id": "a", "fechaInicio": "2027-01-04", "fechaFin": "2027-01-04"}]),
                      persona("e2")])
    result = solve(snapshot)
    assert result["solverStatus"] in ("OPTIMAL", "FEASIBLE")
    monday = [a for a in result["assignments"] if a["date"] == "2027-01-04"]
    assert [a["employeeId"] for a in monday] == ["e2"]


def test_absence_wins_over_other_reasons():
    snapshot = build([persona(puestosCualificados=["Cocina"],
                              ausencias=[{"id": "a", "fechaInicio": "2027-01-04", "fechaFin": "2027-01-04"}])])
    assert candidate(snapshot, "2027-01-04")["ineligibleReason"] == "ausencia_registrada"


def test_pending_request_does_not_block_but_unreadable_absences_are_pending():
    snapshot = build([persona(solicitudesAusencia=[{"id": "s", "estado": "pendiente",
                                                    "fechaInicio": "2027-01-04", "fechaFin": "2027-01-04"}])])
    assert candidate(snapshot, "2027-01-04").get("eligible") is not False
    assert "ausencias de Personal" not in snapshot["pending"]
    unreadable = build([persona(ausenciasLegibles=False)])
    assert "ausencias de Personal" in unreadable["pending"]


def test_absences_not_received_are_pending():
    person = persona()
    del person["ausencias"]
    snapshot = build([person])
    assert "ausencias no recibidas" in snapshot["pending"]
    assert "ausencias no recibidas" not in build([persona()])["pending"]


def test_malformed_absence_dates_are_ignored_not_fatal():
    snapshot = build([persona(ausencias=[{"id": "a", "fechaInicio": "no-es-fecha", "fechaFin": None}])])
    assert candidate(snapshot, "2027-01-04").get("eligible") is not False
    assert "ausencias de Personal" in snapshot["pending"]
