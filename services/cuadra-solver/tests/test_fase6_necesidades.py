"""Fase 6B: necesidades por día especial y temporada en el motor.

Misma precedencia que el validador del servidor: cada día vale solo la capa más
concreta que tenga algo para ese día (día especial > temporada > general).
"""
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from cuadra_solver.candidate_builder import build_snapshot
from cuadra_solver.engine import InputError

LUNES = "2027-06-07"
DOMINGO = "2027-06-13"


def plantilla():
    return {"id": "m", "nombre": "m", "duracionesMinutos": [240], "tramosHorarios": [{"inicio": "10:00", "fin": "14:00"}]}


def persona():
    return {"id": "e1", "puesto": "Barra", "puestosCualificados": ["Barra"], "ausencias": []}


def build(necesidades):
    return build_snapshot(
        fecha_inicio=LUNES, fecha_fin=DOMINGO, zona_horaria="Europe/Madrid",
        configuracion={"plantillas": [plantilla()], "necesidades": necesidades},
        empleados=[persona()], disponibilidades={"e1": []},
    )


MADRID = ZoneInfo("Europe/Madrid")


def local(instante):
    return datetime.fromisoformat(instante).astimezone(MADRID)


def resumen(snapshot, dia):
    return sorted((local(n["start"]).strftime("%H:%M"), local(n["end"]).strftime("%H:%M"), n["minimum"])
                  for n in snapshot["needs"] if local(n["start"]).date().isoformat() == dia)


BASE = [
    {"diaSemana": 1, "puesto": "Barra", "desde": "10:00", "hasta": "12:00", "minimo": 1},
    {"diaSemana": 2, "puesto": "Barra", "desde": "10:00", "hasta": "12:00", "minimo": 1},
    {"diaSemana": 3, "puesto": "Barra", "desde": "10:00", "hasta": "12:00", "minimo": 1},
    {"diaSemana": 2, "puesto": "Barra", "desde": "10:00", "hasta": "14:00", "minimo": 2,
     "vigenteDesde": "2027-06-01", "vigenteHasta": "2027-06-30", "etiqueta": "Verano"},
    {"diaSemana": 1, "puesto": "Barra", "desde": "10:00", "hasta": "12:00", "minimo": 3,
     "vigenteDesde": "2027-07-01", "vigenteHasta": "2027-08-31"},
    {"fecha": "2027-06-09", "puesto": "Barra", "desde": "18:00", "hasta": "20:00", "minimo": 1, "etiqueta": "Fiesta"},
]


def test_dia_sin_temporada_usa_la_general():
    assert resumen(build(BASE), "2027-06-07") == [("10:00", "12:00", 1)]


def test_la_temporada_sustituye_a_la_general_de_ese_dia():
    assert resumen(build(BASE), "2027-06-08") == [("10:00", "14:00", 2)]


def test_el_dia_especial_sustituye_a_todo_lo_demas():
    assert resumen(build(BASE), "2027-06-09") == [("18:00", "20:00", 1)]


def test_la_etiqueta_y_el_origen_viajan_con_la_necesidad():
    snap = build(BASE)
    especial = next(n for n in snap["needs"] if local(n["start"]).date().isoformat() == "2027-06-09")
    assert especial["label"] == "Fiesta" and especial["origin"] == "especial"
    general = next(n for n in snap["needs"] if local(n["start"]).date().isoformat() == "2027-06-07")
    assert general["origin"] == "general" and general.get("label") is None


def test_solo_un_dia_especial_fuera_del_periodo_deja_el_periodo_sin_necesidades():
    with pytest.raises(InputError, match="no coinciden con las fechas"):
        build([{"fecha": "2027-12-25", "puesto": "Barra", "desde": "10:00", "hasta": "12:00", "minimo": 1}])


@pytest.mark.parametrize("mala", [
    {"fecha": "2027-06-31", "desde": "10:00", "hasta": "12:00", "minimo": 1},
    {"fecha": "2027-06-09", "diaSemana": 3, "desde": "10:00", "hasta": "12:00", "minimo": 1},
    {"diaSemana": 3, "desde": "10:00", "hasta": "12:00", "minimo": 1, "vigenteDesde": "2027-06-30", "vigenteHasta": "2027-06-01"},
    {"diaSemana": 3, "desde": "10:00", "hasta": "12:00", "minimo": 1, "vigenteDesde": "2027-06-01"},
    {"fecha": "2027-06-09", "desde": "10:00", "hasta": "12:00", "minimo": 1, "vigenteDesde": "2027-06-01", "vigenteHasta": "2027-06-30"},
    {"diaSemana": 3, "desde": "10:00", "hasta": "12:00", "minimo": 1, "etiqueta": "x" * 61},
])
def test_necesidades_mal_formadas_se_rechazan(mala):
    with pytest.raises(InputError):
        build([mala])
