/**
 * Huella («hash») oficial de los registros de facturación VERI*FACTU.
 *
 * Fuente: AEAT, «Especificaciones técnicas para la generación de la huella o
 * hash de los registros», versión 0.1.2. Algoritmo SHA-256 sobre la cadena
 * `Campo=valor&Campo=valor…` en UTF-8; salida hexadecimal en mayúsculas.
 *
 * Módulo puro: sin red, sin ficheros. Funciona igual en Node y en Deno.
 */

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function requerido(valor, campo) {
  const texto = typeof valor === "string" ? valor.trim() : "";
  if (!texto) fail("VF_CAMPO_REQUERIDO", `Campo requerido para la huella: ${campo}`);
  return texto;
}

function opcional(valor) {
  return typeof valor === "string" ? valor.trim() : "";
}

function unir(pares) {
  return pares.map(([nombre, valor]) => `${nombre}=${valor}`).join("&");
}

export function cadenaHuellaAlta(datos) {
  return unir([
    ["IDEmisorFactura", requerido(datos?.idEmisorFactura, "idEmisorFactura")],
    ["NumSerieFactura", requerido(datos?.numSerieFactura, "numSerieFactura")],
    ["FechaExpedicionFactura", requerido(datos?.fechaExpedicionFactura, "fechaExpedicionFactura")],
    ["TipoFactura", requerido(datos?.tipoFactura, "tipoFactura")],
    ["CuotaTotal", requerido(datos?.cuotaTotal, "cuotaTotal")],
    ["ImporteTotal", requerido(datos?.importeTotal, "importeTotal")],
    ["Huella", opcional(datos?.huellaAnterior)],
    ["FechaHoraHusoGenRegistro", requerido(datos?.fechaHoraHusoGenRegistro, "fechaHoraHusoGenRegistro")],
  ]);
}

export function cadenaHuellaAnulacion(datos) {
  return unir([
    ["IDEmisorFacturaAnulada", requerido(datos?.idEmisorFacturaAnulada, "idEmisorFacturaAnulada")],
    ["NumSerieFacturaAnulada", requerido(datos?.numSerieFacturaAnulada, "numSerieFacturaAnulada")],
    ["FechaExpedicionFacturaAnulada", requerido(datos?.fechaExpedicionFacturaAnulada, "fechaExpedicionFacturaAnulada")],
    ["Huella", opcional(datos?.huellaAnterior)],
    ["FechaHoraHusoGenRegistro", requerido(datos?.fechaHoraHusoGenRegistro, "fechaHoraHusoGenRegistro")],
  ]);
}

export async function calcularHuella(cadena) {
  const bytes = new TextEncoder().encode(cadena);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export function formatearFechaHoraHuso(fecha, zona = "Europe/Madrid") {
  if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) {
    fail("VF_FECHA_INVALIDA", "La fecha de generación del registro no es válida");
  }
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zona,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      timeZoneName: "longOffset",
    })
      .formatToParts(fecha)
      .map((p) => [p.type, p.value]),
  );
  const desfase = partes.timeZoneName === "GMT" ? "+00:00" : partes.timeZoneName.replace("GMT", "");
  if (!/^[+-]\d{2}:\d{2}$/.test(desfase)) fail("VF_FECHA_INVALIDA", `Huso horario no reconocido: ${partes.timeZoneName}`);
  return `${partes.year}-${partes.month}-${partes.day}T${partes.hour}:${partes.minute}:${partes.second}${desfase}`;
}
