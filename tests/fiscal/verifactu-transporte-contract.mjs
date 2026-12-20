import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  VERIFACTU_ENDPOINTS,
  cabecerasPeticion,
  endpointVerifactu,
  envolverSoap,
} from "../../fiscal/verifactu/transporte.mjs";

const WSDL = readFileSync(new URL("../../fiscal/verifactu/aeat/SistemaFacturacion.wsdl", import.meta.url), "utf8");

function locationsVerifactu() {
  return [...WSDL.matchAll(/location="([^"]+\/VerifactuSOAP)"/g)].map((m) => m[1]).sort();
}

test("los cuatro endpoints son exactamente los del WSDL oficial", () => {
  const nuestros = [
    VERIFACTU_ENDPOINTS.PRUEBAS.certificado,
    VERIFACTU_ENDPOINTS.PRUEBAS.sello,
    VERIFACTU_ENDPOINTS.PRODUCCION.certificado,
    VERIFACTU_ENDPOINTS.PRODUCCION.sello,
  ].sort();
  assert.deepEqual(nuestros, locationsVerifactu());
  assert.match(VERIFACTU_ENDPOINTS.PRUEBAS.certificado, /^https:\/\/prewww1\.aeat\.es\//);
  assert.match(VERIFACTU_ENDPOINTS.PRUEBAS.sello, /^https:\/\/prewww10\.aeat\.es\//);
});

test("el catálogo no se puede modificar", () => {
  assert.equal(Object.isFrozen(VERIFACTU_ENDPOINTS), true);
  assert.equal(Object.isFrozen(VERIFACTU_ENDPOINTS.PRUEBAS), true);
  assert.equal(Object.isFrozen(VERIFACTU_ENDPOINTS.PRODUCCION), true);
});

test("pruebas se resuelve; producción exige permiso explícito", () => {
  assert.equal(endpointVerifactu("PRUEBAS", "certificado"), VERIFACTU_ENDPOINTS.PRUEBAS.certificado);
  assert.equal(endpointVerifactu("PRUEBAS", "sello"), VERIFACTU_ENDPOINTS.PRUEBAS.sello);
  assert.throws(() => endpointVerifactu("PRODUCCION", "certificado"), { code: "VF_PRODUCCION_BLOQUEADA" });
  assert.throws(() => endpointVerifactu("PRODUCCION", "certificado", { permitirProduccion: "true" }), {
    code: "VF_PRODUCCION_BLOQUEADA",
  });
  assert.equal(
    endpointVerifactu("PRODUCCION", "sello", { permitirProduccion: true }),
    VERIFACTU_ENDPOINTS.PRODUCCION.sello,
  );
});

test("entorno o tipo de certificado desconocidos se rechazan", () => {
  assert.throws(() => endpointVerifactu("QA", "certificado"), { code: "VF_ENTORNO_DESCONOCIDO" });
  assert.throws(() => endpointVerifactu("PRUEBAS", "otro"), { code: "VF_CERTIFICADO_DESCONOCIDO" });
  assert.throws(() => endpointVerifactu("PRUEBAS", "toString"), { code: "VF_CERTIFICADO_DESCONOCIDO" });
});

test("el sobre SOAP 1.1 contiene el envío íntegro sin la declaración XML interior", () => {
  const envio = '<?xml version="1.0" encoding="UTF-8"?><sum:RegFactuSistemaFacturacion xmlns:sum="x">A&amp;B</sum:RegFactuSistemaFacturacion>';
  const sobre = envolverSoap(envio);
  assert.match(sobre, /^<\?xml version="1\.0" encoding="UTF-8"\?><soapenv:Envelope xmlns:soapenv="http:\/\/schemas\.xmlsoap\.org\/soap\/envelope\/">/);
  assert.match(sobre, /<soapenv:Header\/><soapenv:Body><sum:RegFactuSistemaFacturacion xmlns:sum="x">A&amp;B<\/sum:RegFactuSistemaFacturacion><\/soapenv:Body><\/soapenv:Envelope>$/);
  assert.equal(sobre.match(/<\?xml/g).length, 1);
  assert.throws(() => envolverSoap(""), { code: "VF_ENVIO_VACIO" });
});

test("cabeceras SOAP 1.1 con SOAPAction vacía, como indica el WSDL", () => {
  assert.deepEqual(cabecerasPeticion(), { "Content-Type": "text/xml; charset=utf-8", SOAPAction: '""' });
  assert.match(WSDL, /soapAction=""/);
});

test("el módulo no abre conexiones (fase 1)", () => {
  const fuente = readFileSync(new URL("../../fiscal/verifactu/transporte.mjs", import.meta.url), "utf8");
  assert.equal(/\bfetch\s*\(|createHttpClient|node:https|node:net|node:tls/.test(fuente), false);
});
