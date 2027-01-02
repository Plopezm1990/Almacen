import pytest

from cuadra_solver.candidate_builder import build_snapshot
from cuadra_solver.engine import InputError, solve


def build(*, start="2027-01-04", end="2027-01-10", templates=None, needs=None, availability=None):
    return build_snapshot(
        fecha_inicio=start, fecha_fin=end, zona_horaria="Europe/Madrid",
        configuracion={
            "plantillas": templates or [{"id": "m", "nombre": "Mañana", "duracionesMinutos": [480],
                                        "tramosHorarios": [{"inicio": "08:00", "fin": "16:00"}]}],
            "necesidades": needs or [{"diaSemana": 7, "desde": "08:00", "hasta": "16:00", "minimo": 1}],
        },
        empleados=[{"id": "e1", "puesto": "Barra"}], disponibilidades=availability,
    )


def test_last_day_overnight_shift_is_blocked_by_next_day_availability():
    snapshot = build(end="2027-01-10", templates=[{"id": "n", "duracionesMinutos": [480],
        "tramosHorarios": [{"inicio": "22:00", "fin": "06:00"}]}], needs=[
        {"diaSemana": 7, "desde": "22:00", "hasta": "23:59", "minimo": 1}],
        availability={"e1": [{"tipo": "obligatoria", "disponible": False, "diaSemana": 1,
                               "minutoInicio": 0, "minutoFin": 480}]})
    result = solve(snapshot)
    assert result["solverStatus"] == "INFEASIBLE"


def test_split_shift_can_explicitly_resume_after_midnight():
    snapshot = build(templates=[{"id": "p", "duracionesMinutos": [120, 120], "tramosHorarios": [
        {"inicio": "22:00", "fin": "00:00", "inicioDia": 0, "finDia": 1},
        {"inicio": "02:00", "fin": "04:00", "inicioDia": 1, "finDia": 1},
    ]}])
    candidate = next(c for c in snapshot["candidates"] if c["employeeId"] == "e1" and c["date"] == "2027-01-10")
    assert len(candidate["segments"]) == 2
    assert candidate["segments"][1]["start"] == "2027-01-11T01:00:00+00:00"


def test_incumbent_identity_changes_when_template_hours_change():
    original = build(templates=[{"id": "m", "duracionesMinutos": [480],
                                "tramosHorarios": [{"inicio": "08:00", "fin": "16:00"}]}])
    edited = build(templates=[{"id": "m", "duracionesMinutos": [480],
                               "tramosHorarios": [{"inicio": "09:00", "fin": "17:00"}]}])
    old_id = next(c["id"] for c in original["candidates"] if c["date"] == "2027-01-10")
    new_id = next(c["id"] for c in edited["candidates"] if c["date"] == "2027-01-10")
    assert old_id != new_id


def test_unreceived_availability_is_reported_as_pending():
    snapshot = build()
    assert "disponibilidad no recibida" in snapshot["pending"]
    assert "disponibilidad no recibida" in solve(snapshot)["scope"]["pending"]


def test_candidate_builder_caps_input_size_before_expansion():
    with pytest.raises(InputError, match="máximo de trabajadores"):
        build_snapshot(fecha_inicio="2027-01-04", fecha_fin="2027-01-10", zona_horaria="Europe/Madrid",
            configuracion={"plantillas": [{"id": "m", "duracionesMinutos": [480],
                "tramosHorarios": [{"inicio": "08:00", "fin": "16:00"}]}],
                "necesidades": [{"diaSemana": 7, "desde": "08:00", "hasta": "16:00", "minimo": 1}]},
            empleados=[{"id": f"e{i}"} for i in range(501)])


def test_employee_candidates_stop_when_local_assignment_expires():
    snapshot = build_snapshot(fecha_inicio="2027-01-04", fecha_fin="2027-01-10", zona_horaria="Europe/Madrid",
        configuracion={"plantillas": [{"id": "m", "duracionesMinutos": [480],
            "tramosHorarios": [{"inicio": "08:00", "fin": "16:00"}]}],
            "necesidades": [{"diaSemana": 7, "desde": "08:00", "hasta": "16:00", "minimo": 1}]},
        empleados=[{"id": "e1", "adscripciones": [{"desde": "2027-01-04", "hasta": "2027-01-09"}]}])
    assert not any(candidate["date"] == "2027-01-10" for candidate in snapshot["candidates"])
    assert solve(snapshot)["solverStatus"] == "INFEASIBLE"


@pytest.mark.parametrize("minimum", [1.5, True, "2"])
def test_coverage_count_must_be_an_integer(minimum):
    with pytest.raises(InputError, match="no entera"):
        build(needs=[{"diaSemana": 7, "desde": "08:00", "hasta": "16:00", "minimo": minimum}])


def test_dst_elapsed_mismatch_is_rejected():
    with pytest.raises(InputError, match="CAMBIO_HORARIO_DURACION"):
        build(start="2027-03-22", end="2027-03-28", templates=[{"id": "dst", "duracionesMinutos": [240],
            "tramosHorarios": [{"inicio": "01:00", "fin": "05:00"}]}], needs=[
            {"diaSemana": 7, "desde": "01:00", "hasta": "05:00", "minimo": 1}])


def test_existing_replacement_has_single_change_cost():
    existing = {"id": "old", "employeeId": "e1", "date": "2027-01-04", "segments": [
        {"start": "2027-01-04T08:00:00+01:00", "end": "2027-01-04T12:00:00+01:00", "position": "Barra"}]}
    replacement = {**existing, "id": "new"}
    need = {"id": "n", "start": "2027-01-04T08:00:00+01:00", "end": "2027-01-04T12:00:00+01:00",
            "position": "Barra", "minimum": 1, "maximum": 1}
    existing["eligible"] = False
    result = solve({"candidates": [existing, replacement], "needs": [need], "incumbent": {"e1|2027-01-04": "old"}})
    assert result["assignments"][0]["candidateId"] == "new"
    assert result["objectiveValue"] == 51


def test_infeasibility_diagnostic_reports_partial_uncovered_segment():
    morning = {"id": "a", "employeeId": "e1", "date": "2027-01-04", "segments": [
        {"start": "2027-01-04T08:00:00+01:00", "end": "2027-01-04T12:00:00+01:00", "position": "Barra"}]}
    afternoon = {"id": "b", "employeeId": "e1", "date": "2027-01-04", "segments": [
        {"start": "2027-01-04T12:00:00+01:00", "end": "2027-01-04T16:00:00+01:00", "position": "Barra"}]}
    need = {"id": "n", "start": "2027-01-04T08:00:00+01:00", "end": "2027-01-04T16:00:00+01:00",
            "position": "Barra", "minimum": 1, "maximum": 1}
    result = solve({"candidates": [morning, afternoon], "needs": [need]})
    assert result["solverStatus"] == "INFEASIBLE"
    assert not any(d["code"] == "cobertura_sin_candidatos" for d in result["diagnostics"])

