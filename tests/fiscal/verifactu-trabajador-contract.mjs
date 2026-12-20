import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { validarConXsd } from "../../fiscal/verifactu/esquemas.mjs";
import { construirRegistroAlta, construirRegistroAnulacion } from "../../fiscal/verifactu/registro-xml.mjs";
import {
  DESCRIPCION_OPERACION_TPV,
  datosAnulacionDesdeFila,
  datosDesdeFila,
  prepararEnvio,
  prepararExportacion,
  procesarCiclo,
  resultadoParaServidor,
  sistemaDesdeLote,
} from "../../fiscal/verifactu/trabajador.mjs";
import { esIdentidadProvisional, SISTEMA_INFORMATICO_LA_SUITE } from "../../fiscal/verifactu/registro-xml.mjs";

const fixture = (nombre) => readFileSync(new URL(`./fixtures/verifactu/${nombre}`, import.meta.url), "utf8");

/** Filas como las devuelve abc_verifactu_qa_reclamar_lote, con la huella calculada por la fase 1. */
async function filas(n = 2) {
  const out = [];
  for (let i = 1; i <= n; i++) {
    const previa = out[i - 2];
    const fila = {
      registro_verifactu_id: `00000000-0000-4000-8000-00000000000${i}`,
      secuencia: i,
      id_emisor: "89890001K",
      nombre_razon_emisor: 'Bar "Peña" & Cía SL',
      num_serie_factura: `TPV-A-00000${i}`,
      fecha_expedicion: "18-12-2026",
      tipo_factura: "F2",
      cuota_total: "0.10",
      importe_total: "1.10",
      desglose: [{ claveRegimen: "01", calificacionOperacion: "S1", tipoImpositivo: "10.00", baseImponible: "1.00", cuotaRepercutida: "0.10" }],
      huella_anterior: previa ? previa.huella : null,
      anterior: previa
        ? { idEmisorFactura: "89890001K", numSerieFactura: previa.num_serie_factura, fechaExpedicionFactura: "18-12-2026" }
        : null,
      fecha_hora_huso_gen: `2026-12-18T10:00:0${i}+01:00`,
    };
    fila.huella = (await construirRegistroAlta(datosDesdeFila(fila))).huella;
    out.push(fila);
  }
  return out;
}
const lote = async (n = 2) => ({ ok: true, envio_id: "e1", entorno: "PRUEBAS", registros: await filas(n) });

test("datosDesdeFila: traduce la fila de la base de datos a los datos del XML", async () => {
  const [f1, f2] = await filas(2);
  const d = datosDesdeFila(f2);
  assert.deepEqual(d.obligado, { nombreRazon: 'Bar "Peña" & Cía SL', nif: "89890001K" });
  assert.equal(d.descripcionOperacion, DESCRIPCION_OPERACION_TPV);
  assert.equal(d.anterior.huella, f1.huella);
  assert.equal(d.anterior.numSerieFactura, f1.num_serie_factura);
  assert.equal(datosDesdeFila(f1).anterior, null);
});

test("prepararEnvio: sobre SOAP con los registros en orden y XML válido según el XSD oficial", async () => {
  const p = await prepararEnvio(await lote(2));
  assert.deepEqual(p.numSeries, ["TPV-A-000001", "TPV-A-000002"]);
  assert.match(p.sobre, /^<\?xml version="1\.0" encoding="UTF-8"\?><soapenv:Envelope /);
  const cuerpo = p.sobre.replace(/^.*<soapenv:Body>(.*)<\/soapenv:Body>.*$/s, '<?xml version="1.0" encoding="UTF-8"?>$1');
  const xsd = validarConXsd(cuerpo, "SuministroLR.xsd");
  assert.equal(xsd.ok, true, xsd.errores.join("\n"));
  assert.equal((p.sobre.match(/<sum:RegistroFactura>/g) || []).length, 2);
  assert.ok(p.sobre.indexOf("TPV-A-000001") < p.sobre.indexOf("TPV-A-000002"));
});

test("prepararEnvio: no envía si una huella recalculada no coincide con la guardada", async () => {
  const l = await lote(2);
  l.registros[1].importe_total = "1.11";
  await assert.rejects(prepararEnvio(l), { code: "VF_HUELLA_DISTINTA" });
});

test("prepararEnvio: rechaza lotes desordenados, vacíos o de otro entorno", async () => {
  const l = await lote(2);
  await assert.rejects(prepararEnvio({ ...l, registros: [...l.registros].reverse() }), { code: "VF_LOTE_DESORDENADO" });
  await assert.rejects(prepararEnvio({ ...l, registros: [] }), { code: "VF_LOTE_VACIO" });
  await assert.rejects(prepararEnvio({ ...l, entorno: "PRODUCCION" }), { code: "VF_PRODUCCION_BLOQUEADA" });
  await assert.rejects(prepararEnvio({ ...l, entorno: "OTRO" }), { code: "VF_ENTORNO_DESCONOCIDO" });
});

test("resultadoParaServidor: respuestas con líneas", () => {
  const ok = resultadoParaServidor({ texto: fixture("correcto.xml"), httpStatus: 200 });
  assert.equal(ok.nivel, "LINEAS");
  assert.equal(ok.outcome, "ACCEPTED");
  assert.equal(ok.csv, "A-ABCDEF0123456789");
  assert.equal(ok.tiempoEsperaSegundos, 60);
  assert.equal(ok.httpStatus, 200);

  const parcial = resultadoParaServidor({ texto: fixture("parcialmente-correcto.xml"), httpStatus: 200 });
  assert.equal(parcial.nivel, "LINEAS");
  assert.equal(parcial.outcome, "REJECTED");
  assert.deepEqual(parcial.lineas.map((l) => [l.numSerieFactura, l.outcome, l.codigoError]), [
    ["T-2026/000001", "ACCEPTED", null],
    ["T-2026/000002", "REJECTED", "1100"],
  ]);

  const dup = resultadoParaServidor({ texto: fixture("duplicado-correcta.xml"), httpStatus: 200 });
  assert.equal(dup.lineas[0].outcome, "ACCEPTED", "un duplicado ya registrado como correcto cuenta como aceptado");
});

test("resultadoParaServidor: fallos del envío completo", () => {
  const fault = resultadoParaServidor({ texto: fixture("soap-fault.xml"), httpStatus: 500 });
  assert.deepEqual([fault.nivel, fault.outcome], ["ENVIO", "REJECTED"]);
  assert.match(fault.error, /SOAP Fault env:Client: Codigo\[4102\]/);

  assert.equal(resultadoParaServidor({ texto: fixture("html-error.html"), httpStatus: 503 }).outcome, "RETRYABLE");
  assert.equal(resultadoParaServidor({ texto: fixture("html-error.html"), httpStatus: 403 }).outcome, "REJECTED");
  assert.equal(resultadoParaServidor({ texto: fixture("html-error.html"), httpStatus: 200 }).outcome, "UNKNOWN");
  assert.equal(resultadoParaServidor({ texto: fixture("truncado.xml"), httpStatus: 200 }).outcome, "UNKNOWN");
  assert.equal(resultadoParaServidor({ errorRed: "TLS", enviado: false }).outcome, "REJECTED", "certificado rechazado: se detiene");
  assert.equal(resultadoParaServidor({ errorRed: "CONEXION", enviado: false }).outcome, "RETRYABLE");
  assert.equal(resultadoParaServidor({ errorRed: "TIEMPO_AGOTADO", enviado: true }).outcome, "UNKNOWN");
  assert.equal(resultadoParaServidor({ texto: "", httpStatus: 502 }).outcome, "RETRYABLE");
  for (const r of [resultadoParaServidor({ errorRed: "TLS", enviado: false }), resultadoParaServidor({ texto: "", httpStatus: 502 })]) {
    assert.equal(r.nivel, "ENVIO");
    assert.equal(typeof r.error, "string");
  }
});

function falsos({ loteDevuelto, respuesta, lanzar = false }) {
  const llamadas = { enviar: [], registrar: [] };
  return {
    llamadas,
    reclamar: async () => loteDevuelto,
    enviar: async (sobre) => {
      llamadas.enviar.push(sobre);
      if (lanzar) throw new Error("fallo inesperado");
      return respuesta;
    },
    registrar: async (envioId, resultado) => {
      llamadas.registrar.push({ envioId, resultado });
      return { ok: true };
    },
  };
}

test("procesarCiclo: sin lote no envía ni anota nada", async () => {
  const f = falsos({ loteDevuelto: { ok: false, motivo: "ESPERA" } });
  assert.deepEqual(await procesarCiclo(f), { enviado: false, motivo: "ESPERA" });
  assert.equal(f.llamadas.enviar.length + f.llamadas.registrar.length, 0);
});

test("procesarCiclo: envía el sobre y anota la respuesta de la AEAT", async () => {
  const f = falsos({ loteDevuelto: await lote(2), respuesta: { texto: fixture("correcto.xml"), httpStatus: 200 } });
  const r = await procesarCiclo(f);
  assert.equal(f.llamadas.enviar.length, 1);
  assert.match(f.llamadas.enviar[0], /<soapenv:Envelope/);
  assert.equal(f.llamadas.registrar.length, 1);
  assert.equal(f.llamadas.registrar[0].envioId, "e1");
  assert.equal(f.llamadas.registrar[0].resultado.nivel, "LINEAS");
  assert.deepEqual([r.enviado, r.registros, r.outcome], [true, 2, "ACCEPTED"]);
});

test("procesarCiclo: si la validación local falla no envía, y lo anota como rechazo del envío", async () => {
  const l = await lote(2);
  l.registros[0].cuota_total = "9.99";
  const f = falsos({ loteDevuelto: l });
  const r = await procesarCiclo(f);
  assert.equal(f.llamadas.enviar.length, 0);
  assert.deepEqual([r.enviado, r.motivo, r.codigo], [false, "VALIDACION_LOCAL", "VF_HUELLA_DISTINTA"]);
  assert.equal(f.llamadas.registrar[0].resultado.nivel, "ENVIO");
  assert.equal(f.llamadas.registrar[0].resultado.outcome, "REJECTED");
});

test("procesarCiclo: si el transporte lanza una excepción, el resultado es DESCONOCIDO", async () => {
  const f = falsos({ loteDevuelto: await lote(1), lanzar: true });
  const r = await procesarCiclo(f);
  assert.equal(r.outcome, "UNKNOWN");
  assert.equal(f.llamadas.registrar[0].resultado.nivel, "ENVIO");
});

test("prepararEnvio: el fabricante que fija el servidor va en SistemaInformatico, no cambia la huella y cumple el XSD", async () => {
  const base = await lote(2);
  const sinFabricante = await prepararEnvio(base);
  const conFabricante = await prepararEnvio({ ...base, sistema_informatico: { nif: "B12345674", nombre_razon: "Fabricante & Hijos SL" } });
  assert.match(conFabricante.sobre, /<sum1:SistemaInformatico><sum1:NombreRazon>Fabricante &amp; Hijos SL<\/sum1:NombreRazon><sum1:NIF>B12345674<\/sum1:NIF>/);
  assert.doesNotMatch(conFabricante.sobre, /PENDIENTE FABRICANTE|00000000T/);
  assert.match(sinFabricante.sobre, /<sum1:NIF>00000000T<\/sum1:NIF>/);
  // La huella no incluye el bloque SistemaInformatico: las dos versiones llevan las mismas huellas.
  const huellas = (s) => [...s.matchAll(/<sum1:TipoHuella>01<\/sum1:TipoHuella><sum1:Huella>([0-9A-F]{64})</g)].map((m) => m[1]);
  assert.deepEqual(huellas(conFabricante.sobre), huellas(sinFabricante.sobre));
  const cuerpo = conFabricante.sobre.replace(/^.*<soapenv:Body>(.*)<\/soapenv:Body>.*$/s, '<?xml version="1.0" encoding="UTF-8"?>$1');
  assert.equal((await validarConXsd(cuerpo, "SuministroLR.xsd")).ok, true);
});

test("prepararEnvio: un fabricante con NIF mal formado no se envía", async () => {
  const base = await lote(1);
  await assert.rejects(prepararEnvio({ ...base, sistema_informatico: { nif: "123", nombre_razon: "X" } }), { code: "VF_NIF_INVALIDO" });
  await assert.rejects(prepararEnvio({ ...base, sistema_informatico: { nif: "B12345674", nombre_razon: "" } }), { code: "VF_CAMPO_REQUERIDO" });
});

// Fase 6c: la identidad completa del sistema la da la configuración del servidor.
const SI_6C = {
  nif: "B12345674", nombre_razon: "Productora de Pruebas", nombre_sistema: "L&A Suite", id_sistema: "LA",
  version: "1.0.0", numero_instalacion: "QA-7", solo_verifactu: "S", multi_ot: "S", indicador_multiples_ot: "S",
};

test("fase 6c: el bloque SistemaInformatico completo sale de la configuración y cumple el XSD", async () => {
  const base = await lote(2);
  const env = await prepararEnvio({ ...base, sistema_informatico: SI_6C });
  assert.match(env.sobre, /<sum1:SistemaInformatico><sum1:NombreRazon>Productora de Pruebas<\/sum1:NombreRazon><sum1:NIF>B12345674<\/sum1:NIF><sum1:NombreSistemaInformatico>L&amp;A Suite<\/sum1:NombreSistemaInformatico><sum1:IdSistemaInformatico>LA<\/sum1:IdSistemaInformatico><sum1:Version>1\.0\.0<\/sum1:Version><sum1:NumeroInstalacion>QA-7<\/sum1:NumeroInstalacion><sum1:TipoUsoPosibleSoloVerifactu>S<\/sum1:TipoUsoPosibleSoloVerifactu><sum1:TipoUsoPosibleMultiOT>S<\/sum1:TipoUsoPosibleMultiOT><sum1:IndicadorMultiplesOT>S<\/sum1:IndicadorMultiplesOT><\/sum1:SistemaInformatico>/);
  const cuerpo = env.sobre.replace(/^.*<soapenv:Body>(.*)<\/soapenv:Body>.*$/s, '<?xml version="1.0" encoding="UTF-8"?>$1');
  assert.equal((await validarConXsd(cuerpo, "SuministroLR.xsd")).ok, true);
  // Sin los campos nuevos (servidor anterior a la 6c) se completa con la identidad del código.
  const antiguo = await prepararEnvio({ ...base, sistema_informatico: { nif: "B12345674", nombre_razon: "X Y" } });
  assert.match(antiguo.sobre, new RegExp(`<sum1:NumeroInstalacion>${SISTEMA_INFORMATICO_LA_SUITE.numeroInstalacion}</sum1:NumeroInstalacion>`));
});

test("fase 6c: límites del XSD y marcas S/N de la identidad configurada", async () => {
  const base = await lote(1);
  const con = (cambio) => prepararEnvio({ ...base, sistema_informatico: { ...SI_6C, ...cambio } });
  await assert.rejects(con({ nombre_sistema: "x".repeat(31) }), { code: "VF_CAMPO_DEMASIADO_LARGO" });
  await assert.rejects(con({ id_sistema: "LAS" }), { code: "VF_CAMPO_DEMASIADO_LARGO" });
  await assert.rejects(con({ numero_instalacion: "9".repeat(101) }), { code: "VF_CAMPO_DEMASIADO_LARGO" });
  await assert.rejects(con({ solo_verifactu: "SI" }), { code: "VF_MARCA_INVALIDA" });
  assert.equal(sistemaDesdeLote(null), null);
  assert.equal(sistemaDesdeLote(SI_6C).numeroInstalacion, "QA-7");
});

test("fase 6c: la identidad provisional del código se reconoce (no vale para producción)", () => {
  assert.equal(esIdentidadProvisional(SISTEMA_INFORMATICO_LA_SUITE), true);
  assert.equal(esIdentidadProvisional(null), true);
  assert.equal(esIdentidadProvisional({ ...SISTEMA_INFORMATICO_LA_SUITE, nif: "B12345674", nombreRazon: "Productora" }), false);
});

test("fase 6d: producción solo con el permiso del trabajador de producción y la identidad real", async () => {
  const base = { ...(await lote(2)), entorno: "PRODUCCION" };
  // Sin permiso: bloqueado, aunque la identidad sea real.
  await assert.rejects(prepararEnvio({ ...base, sistema_informatico: SI_6C }), { code: "VF_PRODUCCION_BLOQUEADA" });
  await assert.rejects(prepararEnvio({ ...base, sistema_informatico: SI_6C }, { permitirProduccion: "true" }), { code: "VF_PRODUCCION_BLOQUEADA" });
  // Con permiso pero sin identidad, o con los marcadores del código: bloqueado.
  await assert.rejects(prepararEnvio({ ...base, sistema_informatico: null }, { permitirProduccion: true }), { code: "VF_IDENTIDAD_PROVISIONAL" });
  const marcadores = { ...SI_6C, nif: SISTEMA_INFORMATICO_LA_SUITE.nif, nombre_razon: SISTEMA_INFORMATICO_LA_SUITE.nombreRazon };
  await assert.rejects(prepararEnvio({ ...base, sistema_informatico: marcadores }, { permitirProduccion: true }), { code: "VF_IDENTIDAD_PROVISIONAL" });
  // Con las dos cosas: el envío sale y pasa el XSD (el XML es el mismo en pruebas y en producción).
  const env = await prepararEnvio({ ...base, sistema_informatico: SI_6C }, { permitirProduccion: true });
  const cuerpo = env.sobre.replace(/^.*<soapenv:Body>(.*)<\/soapenv:Body>.*$/s, '<?xml version="1.0" encoding="UTF-8"?>$1');
  assert.equal((await validarConXsd(cuerpo, "SuministroLR.xsd")).ok, true);
  assert.deepEqual(env.numSeries, base.registros.map((f) => f.num_serie_factura));
  // El permiso no cambia nada en pruebas.
  const pru = await prepararEnvio({ ...base, entorno: "PRUEBAS", sistema_informatico: SI_6C }, { permitirProduccion: true });
  assert.equal(pru.sobre, env.sobre);
});

test("fase 6d: procesarCiclo pasa el permiso y, sin él, un lote de producción no se envía", async () => {
  const base = { ...(await lote(1)), entorno: "PRODUCCION", sistema_informatico: SI_6C };
  const anotados = [];
  let enviados = 0;
  const sin = await procesarCiclo({ reclamar: async () => base, enviar: async () => { enviados++; return {}; },
    registrar: async (e, r) => { anotados.push(r); return { ok: true }; } });
  assert.equal(sin.enviado, false);
  assert.equal(sin.codigo, "VF_PRODUCCION_BLOQUEADA");
  assert.equal(enviados, 0);
  assert.equal(anotados[0].outcome, "REJECTED");
  const con = await procesarCiclo({ reclamar: async () => base, enviar: async () => { enviados++; return { texto: fixture("correcto.xml"), httpStatus: 200 }; },
    registrar: async () => ({ ok: true }), permitirProduccion: true });
  assert.equal(con.enviado, true);
  assert.equal(enviados, 1);
});

test("fase 6d: la exportación de producción también exige el permiso y la identidad real", async () => {
  const base = { ...(await lote(2)), entorno: "PRODUCCION", sistema_informatico: SI_6C };
  await assert.rejects(prepararExportacion(base), { code: "VF_PRODUCCION_BLOQUEADA" });
  const ex = await prepararExportacion(base, { permitirProduccion: true });
  assert.equal(ex.registros, 2);
  assert.equal((await validarConXsd(ex.xml, "SuministroLR.xsd")).ok, true);
});

// Fase 5: subsanaciones y anulaciones en el lote.

/** Añade al final de la cadena un registro de seguimiento de la factura `base`. */
async function seguimiento(previa, base, extra) {
  const fila = {
    ...base,
    registro_verifactu_id: "00000000-0000-4000-8000-0000000000f5",
    secuencia: previa.secuencia + 1,
    huella_anterior: previa.huella,
    anterior: { idEmisorFactura: "89890001K", numSerieFactura: previa.num_serie_factura, fechaExpedicionFactura: "18-12-2026" },
    fecha_hora_huso_gen: "2026-12-18T10:05:00+01:00",
    ...extra,
  };
  if (fila.tipo_registro === "ANULACION") {
    for (const campo of ["tipo_factura", "cuota_total", "importe_total", "desglose"]) fila[campo] = null;
    fila.huella = (await construirRegistroAnulacion(datosAnulacionDesdeFila(fila))).huella;
  } else {
    fila.huella = (await construirRegistroAlta(datosDesdeFila(fila))).huella;
  }
  return fila;
}

test("fase 5: una subsanación por rechazo sale con Subsanacion S y RechazoPrevio X y pasa el XSD", async () => {
  const [f1, f2] = await filas(2);
  const sub = await seguimiento(f2, f1, { tipo_registro: "ALTA", subsanacion: "S", rechazo_previo: "X" });
  const p = await prepararEnvio({ ok: true, envio_id: "e5", entorno: "PRUEBAS", registros: [sub] });
  assert.match(p.sobre, /<sum1:Subsanacion>S<\/sum1:Subsanacion><sum1:RechazoPrevio>X<\/sum1:RechazoPrevio>/);
  const cuerpo = p.sobre.replace(/^.*<soapenv:Body>(.*)<\/soapenv:Body>.*$/s, '<?xml version="1.0" encoding="UTF-8"?>$1');
  const xsd = validarConXsd(cuerpo, "SuministroLR.xsd");
  assert.equal(xsd.ok, true, xsd.errores.join("\n"));
});

test("fase 5: una anulación sale como RegistroAnulacion, con su huella comprobada", async () => {
  const [f1, f2] = await filas(2);
  const anu = await seguimiento(f2, f1, { tipo_registro: "ANULACION", sin_registro_previo: "S" });
  const p = await prepararEnvio({ ok: true, envio_id: "e5", entorno: "PRUEBAS", registros: [anu] });
  assert.match(p.sobre, /<sum1:RegistroAnulacion>.*<sum1:NumSerieFacturaAnulada>TPV-A-000001<.*<sum1:SinRegistroPrevio>S</s);
  assert.ok(p.sobre.includes(`<sum1:Huella>${anu.huella}</sum1:Huella>`));
  const cuerpo = p.sobre.replace(/^.*<soapenv:Body>(.*)<\/soapenv:Body>.*$/s, '<?xml version="1.0" encoding="UTF-8"?>$1');
  const xsd = validarConXsd(cuerpo, "SuministroLR.xsd");
  assert.equal(xsd.ok, true, xsd.errores.join("\n"));
  const cambiada = { ...anu, fecha_hora_huso_gen: "2026-12-18T10:06:00+01:00" };
  await assert.rejects(prepararEnvio({ ok: true, envio_id: "e5", entorno: "PRUEBAS", registros: [cambiada] }), { code: "VF_HUELLA_DISTINTA" });
});

test("fase 5: dos registros de la misma factura en un lote no se envían", async () => {
  const [f1, f2] = await filas(2);
  const sub = await seguimiento(f2, f1, { tipo_registro: "ALTA", subsanacion: "S" });
  await assert.rejects(prepararEnvio({ ok: true, envio_id: "e5", entorno: "PRUEBAS", registros: [f1, f2, sub] }), { code: "VF_FACTURA_REPETIDA_EN_LOTE" });
});

test("fase 5: un tipo de registro desconocido no se envía", async () => {
  const [f1] = await filas(1);
  await assert.rejects(prepararEnvio({ ok: true, envio_id: "e5", entorno: "PRUEBAS", registros: [{ ...f1, tipo_registro: "OTRO" }] }), { code: "VF_TIPO_REGISTRO_DESCONOCIDO" });
});

test("fase 5b: un lote con incidencia lleva RemisionVoluntaria/Incidencia S en la cabecera y pasa el XSD", async () => {
  const p = await prepararEnvio({ ...(await lote(2)), incidencia: true });
  assert.match(p.sobre, /<sum:Cabecera><sum1:ObligadoEmision>.*<\/sum1:ObligadoEmision><sum1:RemisionVoluntaria><sum1:Incidencia>S<\/sum1:Incidencia><\/sum1:RemisionVoluntaria><\/sum:Cabecera>/s);
  const cuerpo = p.sobre.replace(/^.*<soapenv:Body>(.*)<\/soapenv:Body>.*$/s, '<?xml version="1.0" encoding="UTF-8"?>$1');
  const xsd = validarConXsd(cuerpo, "SuministroLR.xsd");
  assert.equal(xsd.ok, true, xsd.errores.join("\n"));
  const sin = await prepararEnvio(await lote(2));
  assert.doesNotMatch(sin.sobre, /RemisionVoluntaria|Incidencia/);
  // Solo el booleano true marca la incidencia: un texto "S" del servidor no cuenta.
  const texto = await prepararEnvio({ ...(await lote(1)), incidencia: "S" });
  assert.doesNotMatch(texto.sobre, /Incidencia/);
});

test("fase 5b: la exportación es el XML oficial sin SOAP, admite varios registros de una factura y pasa el XSD", async () => {
  const [f1, f2] = await filas(2);
  const sub = await seguimiento(f2, f1, { tipo_registro: "ALTA", subsanacion: "S" });
  const anu = await seguimiento({ ...sub }, f1, { tipo_registro: "ANULACION", secuencia: sub.secuencia + 1, registro_verifactu_id: "00000000-0000-4000-8000-0000000000f6" });
  const e = await prepararExportacion({ entorno: "PRUEBAS", registros: [f1, f2, sub, anu] });
  assert.equal(e.registros, 4);
  assert.match(e.xml, /^<\?xml version="1\.0" encoding="UTF-8"\?><sum:RegFactuSistemaFacturacion /);
  assert.doesNotMatch(e.xml, /soapenv|Incidencia/);
  assert.equal((e.xml.match(/<sum:RegistroFactura>/g) || []).length, 4);
  const xsd = validarConXsd(e.xml, "SuministroLR.xsd");
  assert.equal(xsd.ok, true, xsd.errores.join("\n"));
  // La exportación también comprueba las huellas: un registro alterado no se exporta.
  await assert.rejects(prepararExportacion({ entorno: "PRUEBAS", registros: [{ ...f1, importe_total: "9.99" }] }), { code: "VF_HUELLA_DISTINTA" });
});
