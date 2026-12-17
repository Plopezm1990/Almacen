import assert from "node:assert/strict";
import test from "node:test";

import { validarConXsd } from "../../fiscal/verifactu/esquemas.mjs";
import { calcularHuella, cadenaHuellaAlta } from "../../fiscal/verifactu/huella.mjs";
import {
  SISTEMA_INFORMATICO_LA_SUITE,
  construirEnvio,
  construirRegistroAlta,
  construirRegistroAnulacion,
} from "../../fiscal/verifactu/registro-xml.mjs";

const obligado = { nombreRazon: "Empresa de Pruebas SL", nif: "89890001K" };

function datosAlta(extra = {}) {
  return {
    obligado,
    numSerieFactura: "T-2026/000001",
    fechaExpedicionFactura: "17-12-2026",
    tipoFactura: "F2",
    descripcionOperacion: "Venta en TPV",
    desglose: [
      { claveRegimen: "01", calificacionOperacion: "S1", tipoImpositivo: "10", baseImponible: "10.00", cuotaRepercutida: "1.00" },
      { claveRegimen: "01", calificacionOperacion: "S1", tipoImpositivo: "21", baseImponible: "20.00", cuotaRepercutida: "4.20" },
    ],
    cuotaTotal: "5.20",
    importeTotal: "35.20",
    anterior: null,
    fechaHoraHusoGenRegistro: "2026-12-17T21:00:00+01:00",
    ...extra,
  };
}

function envio(registros, extra = {}) {
  return construirEnvio({ obligado, registros, entorno: "PRUEBAS", ...extra });
}

function validar(xml) {
  const r = validarConXsd(xml, "SuministroLR.xsd");
  assert.equal(r.ok, true, r.errores.join("\n"));
}

test("un F2 con dos tipos de IVA pasa el XSD oficial", async () => {
  const alta = await construirRegistroAlta(datosAlta());
  validar(envio([alta]));
});

test("el primer registro declara PrimerRegistro S y el segundo encadena la huella anterior", async () => {
  const r1 = await construirRegistroAlta(datosAlta());
  assert.match(r1.xml, /<sum1:Encadenamiento><sum1:PrimerRegistro>S<\/sum1:PrimerRegistro><\/sum1:Encadenamiento>/);
  const r2 = await construirRegistroAlta(
    datosAlta({
      numSerieFactura: "T-2026/000002",
      anterior: { idEmisorFactura: "89890001K", numSerieFactura: "T-2026/000001", fechaExpedicionFactura: "17-12-2026", huella: r1.huella },
      fechaHoraHusoGenRegistro: "2026-12-17T21:00:05+01:00",
    }),
  );
  assert.match(r2.xml, new RegExp(`<sum1:RegistroAnterior>.*<sum1:Huella>${r1.huella}</sum1:Huella></sum1:RegistroAnterior>`));
  assert.equal(r2.xml.includes("PrimerRegistro"), false);
  validar(envio([r1, r2]));
});

test("la huella del XML es la de la cadena oficial con los mismos valores", async () => {
  const d = datosAlta();
  const r = await construirRegistroAlta(d);
  const esperada = await calcularHuella(
    cadenaHuellaAlta({
      idEmisorFactura: d.obligado.nif,
      numSerieFactura: d.numSerieFactura,
      fechaExpedicionFactura: d.fechaExpedicionFactura,
      tipoFactura: d.tipoFactura,
      cuotaTotal: d.cuotaTotal,
      importeTotal: d.importeTotal,
      huellaAnterior: "",
      fechaHoraHusoGenRegistro: d.fechaHoraHusoGenRegistro,
    }),
  );
  assert.equal(r.huella, esperada);
  assert.match(r.xml, new RegExp(`<sum1:TipoHuella>01</sum1:TipoHuella><sum1:Huella>${esperada}</sum1:Huella>`));
  assert.equal(r.nifEmisor, "89890001K");
});

test("caracteres especiales: XML escapado, XSD válido y huella sobre el texto sin escapar", async () => {
  const especial = { nombreRazon: `Bar "Peña" & <Cía> l'Àvia`, nif: "89890001K" };
  const r = await construirRegistroAlta(datosAlta({ obligado: especial, numSerieFactura: "A&B<1>" }));
  assert.match(r.xml, /Bar &quot;Peña&quot; &amp; &lt;Cía&gt; l&apos;Àvia/);
  assert.match(r.cadena, /NumSerieFactura=A&B<1>&/);
  validar(construirEnvio({ obligado: especial, registros: [r], entorno: "PRUEBAS" }));
});

test("importes negativos y cero son válidos", async () => {
  const abono = await construirRegistroAlta(
    datosAlta({
      tipoFactura: "R5",
      desglose: [{ claveRegimen: "01", calificacionOperacion: "S1", tipoImpositivo: "10", baseImponible: "-5.00", cuotaRepercutida: "-0.50" }],
      cuotaTotal: "-0.50",
      importeTotal: "-5.50",
    }),
  );
  const cero = await construirRegistroAlta(
    datosAlta({
      numSerieFactura: "T-2026/000003",
      desglose: [{ claveRegimen: "01", calificacionOperacion: "S1", tipoImpositivo: "10", baseImponible: "0.00", cuotaRepercutida: "0.00" }],
      cuotaTotal: "0.00",
      importeTotal: "0.00",
    }),
  );
  assert.match(abono.xml, /<sum1:ImporteTotal>-5.50<\/sum1:ImporteTotal>/);
  validar(envio([abono]));
  validar(envio([cero]));
});

test("importes mal formados se rechazan con VF_IMPORTE_INVALIDO", async () => {
  for (const importeTotal of ["35.2", "35,20", "1e3", "-0.00", ""]) {
    await assert.rejects(construirRegistroAlta(datosAlta({ importeTotal })), { code: "VF_IMPORTE_INVALIDO" }, importeTotal);
  }
});

test("tipo de factura fuera de F1, F2 o R5 se rechaza", async () => {
  await assert.rejects(construirRegistroAlta(datosAlta({ tipoFactura: "F9" })), { code: "VF_TIPO_FACTURA_NO_SOPORTADO" });
});

test("más de 12 líneas de desglose se rechazan", async () => {
  const linea = { claveRegimen: "01", calificacionOperacion: "S1", tipoImpositivo: "10", baseImponible: "1.00", cuotaRepercutida: "0.10" };
  await assert.rejects(construirRegistroAlta(datosAlta({ desglose: Array(13).fill(linea) })), { code: "VF_DESGLOSE_INVALIDO" });
  await assert.rejects(construirRegistroAlta(datosAlta({ desglose: [] })), { code: "VF_DESGLOSE_INVALIDO" });
});

test("más de 1000 registros en un envío se rechaza", async () => {
  const r = await construirRegistroAlta(datosAlta());
  assert.throws(() => envio(Array(1001).fill(r)), { code: "VF_LOTE_DEMASIADO_GRANDE" });
  assert.throws(() => envio([]), { code: "VF_LOTE_VACIO" });
});

test("un lote con registros de otro NIF se bloquea", async () => {
  const a = await construirRegistroAlta(datosAlta());
  const b = await construirRegistroAlta(datosAlta({ obligado: { nombreRazon: "Otra SL", nif: "B12345674" } }));
  assert.throws(() => envio([a, b]), { code: "VF_LOTE_MEZCLADO" });
});

test("producción está bloqueada en la fase 1", async () => {
  const r = await construirRegistroAlta(datosAlta());
  assert.throws(() => envio([r], { entorno: "PRODUCCION" }), { code: "VF_PRODUCCION_BLOQUEADA" });
  assert.throws(() => envio([r], { entorno: "OTRO" }), { code: "VF_ENTORNO_DESCONOCIDO" });
});

test("anulación encadenada pasa el XSD y usa la cadena de anulación", async () => {
  const alta = await construirRegistroAlta(datosAlta());
  const anulacion = await construirRegistroAnulacion({
    factura: { idEmisorFactura: "89890001K", numSerieFactura: "T-2026/000001", fechaExpedicionFactura: "17-12-2026" },
    anterior: { idEmisorFactura: "89890001K", numSerieFactura: "T-2026/000001", fechaExpedicionFactura: "17-12-2026", huella: alta.huella },
    fechaHoraHusoGenRegistro: "2026-12-17T21:10:00+01:00",
  });
  assert.match(anulacion.cadena, /^IDEmisorFacturaAnulada=89890001K&NumSerieFacturaAnulada=T-2026\/000001&/);
  assert.match(anulacion.xml, /^<sum1:RegistroAnulacion>/);
  validar(envio([alta, anulacion]));
});

test("el sistema informático declara L&A Suite y solo uso VERI*FACTU", () => {
  assert.equal(Object.isFrozen(SISTEMA_INFORMATICO_LA_SUITE), true);
  assert.equal(SISTEMA_INFORMATICO_LA_SUITE.nombreSistemaInformatico, "L&A Suite");
  assert.equal(SISTEMA_INFORMATICO_LA_SUITE.idSistemaInformatico, "LA");
  assert.equal(SISTEMA_INFORMATICO_LA_SUITE.tipoUsoPosibleSoloVerifactu, "S");
});

test("revisión final: FechaHoraHusoGenRegistro exige fecha, hora y huso", async () => {
  for (const fechaHoraHusoGenRegistro of ["2026-12-17T21:00:00", "2026-12-17 21:00:00+01:00", "17-12-2026T21:00:00+01:00", "2026-12-17T21:00:00Z"]) {
    await assert.rejects(construirRegistroAlta(datosAlta({ fechaHoraHusoGenRegistro })), { code: "VF_FECHA_INVALIDA" }, fechaHoraHusoGenRegistro);
    await assert.rejects(
      construirRegistroAnulacion({
        factura: { idEmisorFactura: "89890001K", numSerieFactura: "T-1", fechaExpedicionFactura: "17-12-2026" },
        anterior: null,
        fechaHoraHusoGenRegistro,
      }),
      { code: "VF_FECHA_INVALIDA" },
    );
  }
});

test("revisión final: la fecha de expedición debe existir en el calendario", async () => {
  for (const fechaExpedicionFactura of ["31-02-2026", "00-01-2026", "29-02-2027", "17-13-2026"]) {
    await assert.rejects(construirRegistroAlta(datosAlta({ fechaExpedicionFactura })), { code: "VF_FECHA_INVALIDA" }, fechaExpedicionFactura);
  }
  await construirRegistroAlta(datosAlta({ fechaExpedicionFactura: "29-02-2028" }));
});
