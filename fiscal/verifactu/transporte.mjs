/**
 * Transporte VERI*FACTU: catálogo cerrado de endpoints y sobre SOAP 1.1.
 *
 * Los endpoints son los `location` del servicio VerifactuSOAP del WSDL oficial
 * (`fiscal/verifactu/aeat/SistemaFacturacion.wsdl`). No son configurables por
 * empresa ni desde el navegador. Producción exige `permitirProduccion: true`,
 * que solo concederá la puerta de activación de la fase 6.
 *
 * Fase 1: este módulo NO abre conexiones. El envío con certificado (mTLS) lo
 * hará el worker del servidor de la fase 3.
 */

export const VERIFACTU_ENDPOINTS = Object.freeze({
  PRUEBAS: Object.freeze({
    certificado: "https://prewww1.aeat.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP",
    sello: "https://prewww10.aeat.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP",
  }),
  PRODUCCION: Object.freeze({
    certificado: "https://www1.agenciatributaria.gob.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP",
    sello: "https://www10.agenciatributaria.gob.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP",
  }),
});

const NS_SOAP = "http://schemas.xmlsoap.org/soap/envelope/";

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

export function endpointVerifactu(entorno, tipoCertificado, opciones = {}) {
  if (entorno !== "PRUEBAS" && entorno !== "PRODUCCION") fail("VF_ENTORNO_DESCONOCIDO", `Entorno desconocido: ${entorno}`);
  if (tipoCertificado !== "certificado" && tipoCertificado !== "sello") {
    fail("VF_CERTIFICADO_DESCONOCIDO", `Tipo de certificado desconocido: ${tipoCertificado}`);
  }
  if (entorno === "PRODUCCION" && opciones?.permitirProduccion !== true) {
    fail("VF_PRODUCCION_BLOQUEADA", "El envío a producción no está habilitado");
  }
  return VERIFACTU_ENDPOINTS[entorno][tipoCertificado];
}

export function envolverSoap(xmlEnvio) {
  const cuerpo = typeof xmlEnvio === "string" ? xmlEnvio.replace(/^\s*<\?xml[^?]*\?>\s*/u, "") : "";
  if (!cuerpo.trim()) fail("VF_ENVIO_VACIO", "No hay envío que enviar");
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    `<soapenv:Envelope xmlns:soapenv="${NS_SOAP}">` +
    "<soapenv:Header/>" +
    `<soapenv:Body>${cuerpo}</soapenv:Body>` +
    "</soapenv:Envelope>"
  );
}

export function cabecerasPeticion() {
  return { "Content-Type": "text/xml; charset=utf-8", SOAPAction: '""' };
}
