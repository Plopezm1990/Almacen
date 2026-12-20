import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { validarConXsd } from "../../fiscal/verifactu/esquemas.mjs";
import {
  clasificarFalloTransporte,
  interpretarRespuesta,
  outcomeLinea,
  sanearMensaje,
} from "../../fiscal/verifactu/respuesta.mjs";

const fixture = (nombre) => readFileSync(new URL(`./fixtures/verifactu/${nombre}`, import.meta.url), "utf8");

test("los fixtures válidos cumplen el XSD oficial de respuesta", () => {
  for (const nombre of ["correcto", "aceptado-con-errores", "incorrecto", "duplicado-correcta", "duplicado-anulada", "parcialmente-correcto"]) {
    const cuerpo = fixture(`${nombre}.xml`).replace(/^.*<env:Body>(.*)<\/env:Body>.*$/s, '<?xml version="1.0" encoding="UTF-8"?>$1');
    const r = validarConXsd(cuerpo, "RespuestaSuministro.xsd");
    assert.equal(r.ok, true, `${nombre}: ${r.errores.join("\n")}`);
  }
});

test("Correcto → ACCEPTED, con CSV y tiempo de espera", () => {
  const r = interpretarRespuesta(fixture("correcto.xml"));
  assert.equal(r.outcome, "ACCEPTED");
  assert.equal(r.estadoEnvio, "Correcto");
  assert.equal(r.csv, "A-ABCDEF0123456789");
  assert.equal(r.tiempoEsperaSegundos, 60);
  assert.equal(r.fault, null);
  assert.equal(r.lineas.length, 1);
  assert.deepEqual(
    { ...r.lineas[0] },
    {
      numSerieFactura: "T-2026/000001",
      tipoOperacion: "Alta",
      estadoRegistro: "Correcto",
      codigoError: null,
      descripcionError: null,
      duplicado: null,
      outcome: "ACCEPTED",
    },
  );
});

test("AceptadoConErrores → ACCEPTED_WITH_ERRORS con código y mensaje", () => {
  const r = interpretarRespuesta(fixture("aceptado-con-errores.xml"));
  assert.equal(r.outcome, "ACCEPTED_WITH_ERRORS");
  assert.equal(r.lineas[0].codigoError, "2000");
  assert.equal(r.lineas[0].descripcionError, "Aviso de prueba");
});

test("Incorrecto → REJECTED y el mensaje sale saneado (sin NIF)", () => {
  const r = interpretarRespuesta(fixture("incorrecto.xml"));
  assert.equal(r.outcome, "REJECTED");
  assert.equal(r.csv, null);
  assert.equal(r.lineas[0].codigoError, "1100");
  assert.equal(r.lineas[0].descripcionError.includes("89890001K"), false);
});

test("duplicado de un registro correcto → ACCEPTED; de uno anulado → REJECTED", () => {
  const correcta = interpretarRespuesta(fixture("duplicado-correcta.xml"));
  assert.equal(correcta.outcome, "ACCEPTED");
  assert.deepEqual({ ...correcta.lineas[0].duplicado }, { estado: "Correcta", idPeticion: "20261217210007" });
  const anulada = interpretarRespuesta(fixture("duplicado-anulada.xml"));
  assert.equal(anulada.outcome, "REJECTED");
  assert.equal(anulada.lineas[0].duplicado.estado, "Anulada");
});

test("ParcialmenteCorrecto: cada línea con su resultado y el global es el peor", () => {
  const r = interpretarRespuesta(fixture("parcialmente-correcto.xml"));
  assert.equal(r.estadoEnvio, "ParcialmenteCorrecto");
  assert.deepEqual(r.lineas.map((l) => [l.numSerieFactura, l.outcome]), [
    ["T-2026/000001", "ACCEPTED"],
    ["T-2026/000002", "REJECTED"],
  ]);
  assert.equal(r.outcome, "REJECTED");
});

test("SOAP Fault → REJECTED con código y mensaje", () => {
  const r = interpretarRespuesta(fixture("soap-fault.xml"));
  assert.equal(r.outcome, "REJECTED");
  assert.equal(r.fault.codigo, "env:Client");
  assert.match(r.fault.mensaje, /Codigo\[4102\]/);
  assert.deepEqual(r.lineas, []);
});

test("lo que no se entiende es UNKNOWN, nunca aceptado ni rechazado", () => {
  for (const texto of [fixture("html-error.html"), fixture("truncado.xml"), "", "   ", null, undefined, "<a>"]) {
    const r = interpretarRespuesta(texto);
    assert.equal(r.outcome, "UNKNOWN", JSON.stringify(texto)?.slice(0, 40));
    assert.deepEqual(r.lineas, []);
  }
});

test("un estado de registro desconocido hace UNKNOWN la línea y el envío", () => {
  const raro = fixture("correcto.xml").replace(">Correcto</tikR:EstadoRegistro>", ">Pendiente</tikR:EstadoRegistro>");
  const r = interpretarRespuesta(raro);
  assert.equal(r.lineas[0].outcome, "UNKNOWN");
  assert.equal(r.outcome, "UNKNOWN");
});

test("respuesta Correcto sin líneas es UNKNOWN (no confirma ningún registro)", () => {
  const sinLineas = fixture("correcto.xml").replace(/<tikR:RespuestaLinea>.*<\/tikR:RespuestaLinea>/s, "");
  assert.equal(interpretarRespuesta(sinLineas).outcome, "UNKNOWN");
});

test("outcomeLinea cubre la tabla de estados", () => {
  assert.equal(outcomeLinea({ estadoRegistro: "Correcto", duplicado: null }), "ACCEPTED");
  assert.equal(outcomeLinea({ estadoRegistro: "AceptadoConErrores", duplicado: null }), "ACCEPTED_WITH_ERRORS");
  assert.equal(outcomeLinea({ estadoRegistro: "Incorrecto", duplicado: null }), "REJECTED");
  assert.equal(outcomeLinea({ estadoRegistro: "Incorrecto", duplicado: { estado: "AceptadaConErrores" } }), "ACCEPTED_WITH_ERRORS");
  assert.equal(outcomeLinea({ estadoRegistro: "Incorrecto", duplicado: { estado: "Otro" } }), "UNKNOWN");
});

test("fallos de transporte: no enviado se reintenta; enviado sin respuesta es UNKNOWN", () => {
  assert.equal(clasificarFalloTransporte({ errorRed: "DNS", enviado: false }), "RETRYABLE");
  assert.equal(clasificarFalloTransporte({ errorRed: "RESET", enviado: false }), "RETRYABLE");
  assert.equal(clasificarFalloTransporte({ errorRed: "TIMEOUT", enviado: true }), "UNKNOWN");
  assert.equal(clasificarFalloTransporte({ errorRed: "RESET", enviado: true }), "UNKNOWN");
  assert.equal(clasificarFalloTransporte({ httpStatus: 503, enviado: true }), "RETRYABLE");
  assert.equal(clasificarFalloTransporte({ httpStatus: 500, enviado: true }), "RETRYABLE");
  assert.equal(clasificarFalloTransporte({ httpStatus: 403, enviado: true }), "REJECTED");
  assert.equal(clasificarFalloTransporte({ errorRed: "TLS", enviado: false }), "REJECTED");
  assert.equal(clasificarFalloTransporte({ enviado: true }), "UNKNOWN");
  assert.equal(clasificarFalloTransporte({}), "UNKNOWN");
});

test("sanearMensaje quita certificados, base64 largo y NIF/NIE, y recorta a 500", () => {
  const pem = "-----BEGIN CERTIFICATE-----\nMIIB" + "A".repeat(300) + "\n-----END CERTIFICATE-----";
  const limpio = sanearMensaje(`Fallo ${pem} con NIF 89890001K, NIE X1234567L y CIF B12345674; ${"Q".repeat(250)} fin`);
  assert.equal(limpio.includes("BEGIN"), false);
  assert.equal(limpio.includes("89890001K"), false);
  assert.equal(limpio.includes("X1234567L"), false);
  assert.equal(limpio.includes("B12345674"), false);
  assert.equal(limpio.includes("Q".repeat(200)), false);
  assert.match(limpio, /^Fallo .* fin$/);
  assert.equal(sanearMensaje("palabra ".repeat(150)).length, 500);
  assert.equal(sanearMensaje(null), "");
});

test("fase 5: una anulación repetida de una factura ya anulada → ACCEPTED", () => {
  const texto = fixture("duplicado-anulada.xml").replace(/TipoOperacion>Alta</g, "TipoOperacion>Anulacion<");
  const r = interpretarRespuesta(texto);
  assert.equal(r.lineas[0].tipoOperacion, "Anulacion");
  assert.equal(r.outcome, "ACCEPTED");
});
