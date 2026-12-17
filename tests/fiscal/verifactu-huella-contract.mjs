import assert from "node:assert/strict";
import test from "node:test";

import {
  calcularHuella,
  cadenaHuellaAlta,
  cadenaHuellaAnulacion,
  formatearFechaHoraHuso,
} from "../../fiscal/verifactu/huella.mjs";

// Ejemplos oficiales: «Especificaciones técnicas para la generación de la huella o hash», AEAT v0.1.2, §6.
const HUELLA_CASO_1 = "3C464DAF61ACB827C65FDA19F352A4E3BDC2C640E9E9FC4CC058073F38F12F60";
const HUELLA_CASO_2 = "F7B94CFD8924EDFF273501B01EE5153E4CE8F259766F88CF6ACB8935802A2B97";
const HUELLA_CASO_3 = "177547C0D57AC74748561D054A9CEC14B4C4EA23D1BEFD6F2E69E3A388F90C68";

const alta1 = {
  idEmisorFactura: "89890001K",
  numSerieFactura: "12345678/G33",
  fechaExpedicionFactura: "01-01-2024",
  tipoFactura: "F1",
  cuotaTotal: "12.35",
  importeTotal: "123.45",
  huellaAnterior: "",
  fechaHoraHusoGenRegistro: "2024-01-01T19:20:30+01:00",
};
const alta2 = {
  ...alta1,
  numSerieFactura: "12345679/G34",
  huellaAnterior: HUELLA_CASO_1,
  fechaHoraHusoGenRegistro: "2024-01-01T19:20:35+01:00",
};
const anulacion3 = {
  idEmisorFacturaAnulada: "89890001K",
  numSerieFacturaAnulada: "12345679/G34",
  fechaExpedicionFacturaAnulada: "01-01-2024",
  huellaAnterior: HUELLA_CASO_2,
  fechaHoraHusoGenRegistro: "2024-01-01T19:20:40+01:00",
};

test("caso oficial 1: primer registro de alta, cadena y huella exactas", async () => {
  const cadena = cadenaHuellaAlta(alta1);
  assert.equal(
    cadena,
    "IDEmisorFactura=89890001K&NumSerieFactura=12345678/G33&FechaExpedicionFactura=01-01-2024&TipoFactura=F1&CuotaTotal=12.35&ImporteTotal=123.45&Huella=&FechaHoraHusoGenRegistro=2024-01-01T19:20:30+01:00",
  );
  assert.equal(await calcularHuella(cadena), HUELLA_CASO_1);
});

test("caso oficial 2: alta encadenada al registro anterior", async () => {
  assert.equal(await calcularHuella(cadenaHuellaAlta(alta2)), HUELLA_CASO_2);
});

test("caso oficial 3: anulación encadenada", async () => {
  const cadena = cadenaHuellaAnulacion(anulacion3);
  assert.equal(
    cadena,
    `IDEmisorFacturaAnulada=89890001K&NumSerieFacturaAnulada=12345679/G34&FechaExpedicionFacturaAnulada=01-01-2024&Huella=${HUELLA_CASO_2}&FechaHoraHusoGenRegistro=2024-01-01T19:20:40+01:00`,
  );
  assert.equal(await calcularHuella(cadena), HUELLA_CASO_3);
});

test("los espacios al inicio y al final de cada valor no cuentan", () => {
  assert.equal(
    cadenaHuellaAlta({ ...alta1, numSerieFactura: " 12345678/G33 ", idEmisorFactura: "89890001K " }),
    cadenaHuellaAlta(alta1),
  );
});

test("huella anterior null equivale a vacía (primer registro)", () => {
  assert.equal(cadenaHuellaAlta({ ...alta1, huellaAnterior: null }), cadenaHuellaAlta(alta1));
  assert.match(cadenaHuellaAnulacion({ ...anulacion3, huellaAnterior: null }), /&Huella=&/);
});

test("la huella es hexadecimal en mayúsculas de 64 caracteres", async () => {
  assert.match(await calcularHuella("cualquier texto ñ"), /^[0-9A-F]{64}$/);
});

test("un campo obligatorio ausente se rechaza con VF_CAMPO_REQUERIDO", () => {
  for (const campo of ["idEmisorFactura", "numSerieFactura", "fechaExpedicionFactura", "tipoFactura", "cuotaTotal", "importeTotal", "fechaHoraHusoGenRegistro"]) {
    assert.throws(() => cadenaHuellaAlta({ ...alta1, [campo]: undefined }), { code: "VF_CAMPO_REQUERIDO" }, campo);
    assert.throws(() => cadenaHuellaAlta({ ...alta1, [campo]: "  " }), { code: "VF_CAMPO_REQUERIDO" }, campo);
  }
  assert.throws(() => cadenaHuellaAnulacion({ ...anulacion3, numSerieFacturaAnulada: "" }), { code: "VF_CAMPO_REQUERIDO" });
});

test("fecha con huso de Madrid: invierno +01:00 y verano +02:00", () => {
  assert.equal(formatearFechaHoraHuso(new Date("2026-01-15T10:00:00Z")), "2026-01-15T11:00:00+01:00");
  assert.equal(formatearFechaHoraHuso(new Date("2026-07-15T10:00:00Z")), "2026-07-15T12:00:00+02:00");
});

test("cambio de hora de marzo y octubre de 2026", () => {
  assert.equal(formatearFechaHoraHuso(new Date("2026-03-29T00:59:59Z")), "2026-03-29T01:59:59+01:00");
  assert.equal(formatearFechaHoraHuso(new Date("2026-03-29T01:00:00Z")), "2026-03-29T03:00:00+02:00");
  assert.equal(formatearFechaHoraHuso(new Date("2026-10-25T00:59:59Z")), "2026-10-25T02:59:59+02:00");
  assert.equal(formatearFechaHoraHuso(new Date("2026-10-25T01:00:00Z")), "2026-10-25T02:00:00+01:00");
});

test("medianoche y otra zona explícita", () => {
  assert.equal(formatearFechaHoraHuso(new Date("2026-12-31T23:00:00Z")), "2027-01-01T00:00:00+01:00");
  assert.equal(formatearFechaHoraHuso(new Date("2026-06-01T12:00:00Z"), "UTC"), "2026-06-01T12:00:00+00:00");
  assert.equal(formatearFechaHoraHuso(new Date("2026-06-01T12:00:00Z"), "Atlantic/Canary"), "2026-06-01T13:00:00+01:00");
});

test("una fecha no válida se rechaza", () => {
  assert.throws(() => formatearFechaHoraHuso(new Date("no")), { code: "VF_FECHA_INVALIDA" });
});
