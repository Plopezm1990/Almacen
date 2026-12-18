/**
 * Lectura de la respuesta del servicio VERI*FACTU de la AEAT
 * (`RespuestaRegFactuSistemaFacturacion`, RespuestaSuministro.xsd) y
 * conversión al resultado normalizado del contrato C07-D.2.5:
 * ACCEPTED | ACCEPTED_WITH_ERRORS | REJECTED | UNKNOWN | RETRYABLE.
 *
 * Regla de oro: lo que no se entiende es UNKNOWN. Nunca se convierte en
 * aceptado ni en rechazado (contrato C07-D.2.5, «Respuesta normalizada»).
 *
 * Módulo puro, sin dependencias: lee las etiquetas por su nombre local,
 * sin depender del prefijo de espacio de nombres. Node y Deno.
 */

const ESTADOS_ENVIO = new Set(["Correcto", "ParcialmenteCorrecto", "Incorrecto"]);
const GRAVEDAD = { ACCEPTED: 0, ACCEPTED_WITH_ERRORS: 1, REJECTED: 2, UNKNOWN: 3 };
const MAX_MENSAJE = 500;

function desescapar(texto) {
  return texto
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

function patronElemento(nombre) {
  return new RegExp(`<(?:[A-Za-z_][\\w.-]*:)?${nombre}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[A-Za-z_][\\w.-]*:)?${nombre}>`, "g");
}

function bloques(xml, nombre) {
  return [...xml.matchAll(patronElemento(nombre))].map((m) => m[1]);
}

function valor(xml, nombre) {
  const encontrado = bloques(xml, nombre)[0];
  return encontrado === undefined ? null : desescapar(encontrado.trim());
}

function sinBloque(xml, nombre) {
  return xml.replace(patronElemento(nombre), "");
}

export function sanearMensaje(texto) {
  if (typeof texto !== "string") return "";
  return texto
    .replace(/-----BEGIN [^-]+-----[\s\S]*?-----END [^-]+-----/g, "[CERTIFICADO]")
    .replace(/[A-Za-z0-9+/=]{200,}/g, "[DATOS]")
    .replace(/\b[0-9XYZ]\d{7}[A-Z]\b|\b[A-HJ-NP-SUVW]\d{7}[0-9A-J]\b/g, "[NIF]")
    .slice(0, MAX_MENSAJE);
}

export function outcomeLinea(linea) {
  const estado = linea?.estadoRegistro;
  if (estado === "Correcto") return "ACCEPTED";
  if (estado === "AceptadoConErrores") return "ACCEPTED_WITH_ERRORS";
  if (estado === "Incorrecto") {
    const duplicado = linea?.duplicado?.estado;
    if (!linea?.duplicado) return "REJECTED";
    if (duplicado === "Correcta") return "ACCEPTED";
    if (duplicado === "AceptadaConErrores") return "ACCEPTED_WITH_ERRORS";
    // Una anulación repetida de una factura ya anulada: la AEAT ya tiene lo que se pedía (fase 5).
    if (duplicado === "Anulada") return linea?.tipoOperacion === "Anulacion" ? "ACCEPTED" : "REJECTED";
  }
  return "UNKNOWN";
}

function peor(outcomes) {
  return outcomes.reduce((a, b) => (GRAVEDAD[b] > GRAVEDAD[a] ? b : a), "ACCEPTED");
}

function desconocida() {
  return { estadoEnvio: null, csv: null, tiempoEsperaSegundos: null, lineas: [], fault: null, outcome: "UNKNOWN" };
}

function leerLinea(bloque) {
  const duplicadoXml = bloques(bloque, "RegistroDuplicado")[0];
  const propio = sinBloque(bloque, "RegistroDuplicado");
  const descripcion = valor(propio, "DescripcionErrorRegistro");
  const linea = {
    numSerieFactura: valor(bloques(propio, "IDFactura")[0] ?? "", "NumSerieFactura"),
    tipoOperacion: valor(bloques(propio, "Operacion")[0] ?? "", "TipoOperacion"),
    estadoRegistro: valor(propio, "EstadoRegistro"),
    codigoError: valor(propio, "CodigoErrorRegistro"),
    descripcionError: descripcion === null ? null : sanearMensaje(descripcion),
    duplicado:
      duplicadoXml === undefined
        ? null
        : {
            estado: valor(duplicadoXml, "EstadoRegistroDuplicado"),
            idPeticion: valor(duplicadoXml, "IdPeticionRegistroDuplicado"),
          },
  };
  linea.outcome = outcomeLinea(linea);
  return linea;
}

export function interpretarRespuesta(texto) {
  if (typeof texto !== "string" || !texto.trim()) return desconocida();
  const cuerpo = bloques(texto, "Body")[0];
  if (cuerpo === undefined || !/<\/(?:[\w.-]+:)?Envelope>\s*$/.test(texto)) return desconocida();

  const fault = bloques(cuerpo, "Fault")[0];
  if (fault !== undefined) {
    return {
      ...desconocida(),
      fault: { codigo: valor(fault, "faultcode"), mensaje: sanearMensaje(valor(fault, "faultstring") ?? "") },
      outcome: "REJECTED",
    };
  }

  const respuesta = bloques(cuerpo, "RespuestaRegFactuSistemaFacturacion")[0];
  if (respuesta === undefined) return desconocida();

  const estadoEnvio = valor(respuesta, "EstadoEnvio");
  const espera = valor(respuesta, "TiempoEsperaEnvio");
  const lineas = bloques(respuesta, "RespuestaLinea").map(leerLinea);
  const resultado = {
    estadoEnvio: ESTADOS_ENVIO.has(estadoEnvio) ? estadoEnvio : null,
    csv: valor(respuesta, "CSV"),
    tiempoEsperaSegundos: espera !== null && /^\d{1,6}$/.test(espera) ? Number(espera) : null,
    lineas,
    fault: null,
    outcome: "UNKNOWN",
  };
  if (resultado.estadoEnvio && lineas.length > 0) resultado.outcome = peor(lineas.map((l) => l.outcome));
  return resultado;
}

export function clasificarFalloTransporte({ httpStatus, errorRed, enviado } = {}) {
  if (errorRed === "TLS") return "REJECTED";
  if (Number.isInteger(httpStatus) && httpStatus >= 500) return "RETRYABLE";
  if (Number.isInteger(httpStatus) && httpStatus >= 400) return "REJECTED";
  if (enviado === false) return "RETRYABLE";
  return "UNKNOWN";
}
