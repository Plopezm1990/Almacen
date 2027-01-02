import pytest

from cuadra_solver.engine import InputError, solve


def candidate(identifier, employee):
    return {"id": identifier, "employeeId": employee, "date": "2027-01-04", "segments": [
        {"start": "2027-01-04T08:00:00+01:00", "end": "2027-01-04T12:00:00+01:00", "position": "Barra"}
    ]}


def need(minimum=1):
    return {"id": "n1", "start": "2027-01-04T08:00:00+01:00", "end": "2027-01-04T12:00:00+01:00", "position": "Barra", "minimum": minimum, "maximum": 2}


def test_selects_smallest_valid_coverage_and_never_publishable():
    result = solve({"candidates": [candidate("a", "e1"), candidate("b", "e2")], "needs": [need()]})
    assert result["solverStatus"] == "OPTIMAL"
    assert len(result["assignments"]) == 1
    assert result["publishable"] is False
    assert "descansos aplicables" in result["scope"]["pending"]


def test_infeasible_coverage_has_diagnostic_and_no_assignments():
    result = solve({"candidates": [candidate("a", "e1")], "needs": [need(2)]})
    assert result["solverStatus"] == "INFEASIBLE"
    assert result["assignments"] == []
    assert result["diagnostics"][0]["code"] == "cobertura_sin_candidatos"


def test_locked_day_off_is_preserved_and_can_make_model_infeasible():
    result = solve({"candidates": [candidate("a", "e1")], "needs": [need()], "locked": {"e1|2027-01-04": None}})
    assert result["solverStatus"] == "INFEASIBLE"
    assert result["assignments"] == []


def test_existing_assignment_is_preferred_over_an_unnecessary_replacement():
    candidates = [candidate("a", "e1"), candidate("b", "e2")]
    result = solve({"candidates": candidates, "needs": [need()], "incumbent": {"e1|2027-01-04": "a"}})
    assert result["solverStatus"] == "OPTIMAL"
    assert result["assignments"] == [{"candidateId": "a", "employeeId": "e1", "date": "2027-01-04"}]


def test_explicit_unavailability_removes_candidate():
    result = solve({"candidates": [candidate("a", "e1")], "needs": [need()], "unavailable": [
        {"employeeId": "e1", "start": "2027-01-04T09:00:00+01:00", "end": "2027-01-04T10:00:00+01:00"}
    ]})
    assert result["solverStatus"] == "INFEASIBLE"


def test_incomplete_candidates_are_not_reported_as_infeasible():
    with pytest.raises(InputError, match="DATOS_INCOMPLETOS"):
        solve({"candidates": [], "needs": []})


def test_naive_instants_are_rejected():
    data = {"candidates": [candidate("a", "e1")], "needs": [need()]}
    data["candidates"][0]["segments"][0]["start"] = "2027-01-04T08:00:00"
    with pytest.raises(InputError, match="zona u offset"):
        solve(data)


@pytest.mark.parametrize("minimum", [True, 1.5, "1"])
def test_engine_rejects_non_integer_coverage_count(minimum):
    with pytest.raises(InputError, match="Necesidad de cobertura inválida"):
        solve({"candidates": [candidate("a", "e1")], "needs": [need(minimum)]})


def test_split_shift_is_selected_as_one_complete_candidate():
    split = {"id": "partido", "employeeId": "e1", "date": "2027-01-04", "segments": [
        {"start": "2027-01-04T08:00:00+01:00", "end": "2027-01-04T12:00:00+01:00", "position": "Barra"},
        {"start": "2027-01-04T16:00:00+01:00", "end": "2027-01-04T20:00:00+01:00", "position": "Barra"}
    ]}
    needs = [need(), {"id": "n2", "start": "2027-01-04T16:00:00+01:00", "end": "2027-01-04T20:00:00+01:00", "position": "Barra", "minimum": 1, "maximum": 1}]
    result = solve({"candidates": [split], "needs": needs})
    assert result["solverStatus"] == "OPTIMAL"
    assert result["assignments"] == [{"candidateId": "partido", "employeeId": "e1", "date": "2027-01-04"}]


def test_overnight_candidate_cannot_overlap_next_day_candidate():
    night = {"id": "noche", "employeeId": "e1", "date": "2027-01-04", "segments": [
        {"start": "2027-01-04T22:00:00+01:00", "end": "2027-01-05T06:00:00+01:00", "position": "Barra"}
    ]}
    morning = {"id": "manana", "employeeId": "e1", "date": "2027-01-05", "segments": [
        {"start": "2027-01-05T05:00:00+01:00", "end": "2027-01-05T09:00:00+01:00", "position": "Barra"}
    ]}
    needs = [
        {"id": "night-need", "start": "2027-01-04T22:00:00+01:00", "end": "2027-01-05T06:00:00+01:00", "position": "Barra", "minimum": 1, "maximum": 1},
        {"id": "morning-need", "start": "2027-01-05T05:00:00+01:00", "end": "2027-01-05T09:00:00+01:00", "position": "Barra", "minimum": 1, "maximum": 1}
    ]
    result = solve({"candidates": [night, morning], "needs": needs})
    assert result["solverStatus"] == "INFEASIBLE"

