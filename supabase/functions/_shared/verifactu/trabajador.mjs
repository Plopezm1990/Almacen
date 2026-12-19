/**
 * Núcleo del trabajador VERI*FACTU (fase 3). Puro: no abre conexiones ni lee secretos.
 *
 * Un ciclo para un obligado:
 *   1. `reclamar()` pide a la base de datos un lote (abc_verifactu_qa_reclamar_lote).
 *   2. Se rehace el XML de cada registro con la fase 1 y se comprueba que su huella es la misma que
 *      guardó la base de datos. Si no coincide, no se envía nada: algo ha cambiado los datos.
 *   3. `enviar(sobreSoap)` lo manda a la AEAT (lo implementa la función de servidor con mTLS) y
 *      devuelve `{ texto, httpStatus, errorRed, enviado }`. No debe lanzar excepciones.
 *   4. La respuesta se traduce al formato de abc_verifactu_qa_registrar_resultado y se anota con
 *      `registrar(envioId, resultado)`.
 *
 * Funciona igual en Node (pruebas) y en Deno (función de servidor).
 */
import { construirEnvio, construirRegistroAlta, construirRegistroAnulacion, esIdentidadProvisional } from "./registro-xml.mjs";
import { clasificarFalloTransporte, interpretarRespuesta, sanearMensaje } from "./respuesta.mjs";
import { envolverSoap } from "./transporte.mjs";

/** Texto de la operación para el XML. No forma parte de la huella. */
export const DESCRIPCION_OPERACION_TPV = "Venta en TPV";

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

/** Marca guardada en la base de datos ('S', 'X' o nula) → valor para registro-xml.mjs. */
function marca(valor) {
  return valor == null ? undefined : String(valor);
}

/**
 * Fila del lote (abc_verifactu_registros) → datos de construirRegistroAlta.
 * Las subsanaciones (fase 5) son altas con sus marcas Subsanacion y RechazoPrevio.
 */
export function datosDesdeFila(fila, sistemaInformatico = null) {
  if (!fila || typeof fila !== "object") fail("VF_FILA_INVALIDA", "Fila del lote vacía");
  return {
    subsanacion: marca(fila.subsanacion),
    rechazoPrevio: marca(fila.rechazo_previo),
    obligado: { nombreRazon: fila.nombre_razon_emisor, nif: fila.id_emisor },
    numSerieFactura: fila.num_serie_factura,
    fechaExpedicionFactura: fila.fecha_expedicion,
    tipoFactura: fila.tipo_factura,
    descripcionOperacion: DESCRIPCION_OPERACION_TPV,
    desglose: fila.desglose,
    cuotaTotal: fila.cuota_total,
    importeTotal: fila.importe_total,
    anterior: fila.anterior ? { ...fila.anterior, huella: fila.huella_anterior } : null,
    fechaHoraHusoGenRegistro: fila.fecha_hora_huso_gen,
    sistemaInformatico,
  };
}

/** Fila de anulación del lote (fase 5) → datos de construirRegistroAnulacion. */
export function datosAnulacionDesdeFila(fila, sistemaInformatico = null) {
  if (!fila || typeof fila !== "object") fail("VF_FILA_INVALIDA", "Fila del lote vacía");
  return {
    factura: {
      idEmisorFactura: fila.id_emisor,
      numSerieFactura: fila.num_serie_factura,
      fechaExpedicionFactura: fila.fecha_expedicion,
    },
    sinRegistroPrevio: marca(fila.sin_registro_previo),
    rechazoPrevio: marca(fila.rechazo_previo),
    anterior: fila.anterior ? { ...fila.anterior, huella: fila.huella_anterior } : null,
    fechaHoraHusoGenRegistro: fila.fecha_hora_huso_gen,
    sistemaInformatico,
  };
}

/** Construye el registro de la fila según su tipo (ALTA por defecto, como en las fases 2 a 4). */
async function construirDesdeFila(fila, fabricante) {
  const tipo = fila?.tipo_registro ?? "ALTA";
  if (tipo === "ALTA") return construirRegistroAlta(datosDesdeFila(fila, fabricante));
  if (tipo === "ANULACION") return construirRegistroAnulacion(datosAnulacionDesdeFila(fila, fabricante));
  return fail("VF_TIPO_REGISTRO_DESCONOCIDO", `Tipo de registro desconocido: ${tipo}`);
}

/**
 * Lote reclamado → sobre SOAP listo para enviar, comprobando la huella de cada registro.
 * `lote.sistema_informatico` es la identidad del sistema que fija la configuración del servidor
 * (productor, versión, instalación…); si no viene, se usa la identidad provisional de registro-xml.mjs.
 * `lote.incidencia` (fase 5b) = true marca el envío con Incidencia S.
 */
export async function prepararEnvio(lote, { permitirProduccion = false } = {}) {
  const { xml, numSeries } = await construirXmlLote(lote, { permitirProduccion });
  return { sobre: envolverSoap(xml), numSeries };
}

/**
 * Exportación (fase 5b): el mismo XML oficial `RegFactuSistemaFacturacion` que se envía, sin sobre
 * SOAP, para que el obligado conserve sus registros (Orden HAC/1177/2024, art. 8.3). Como mucho
 * 1.000 registros por fichero, igual que un envío. Comprueba la huella de cada registro.
 */
export async function prepararExportacion(parte, { permitirProduccion = false } = {}) {
  // En un fichero de conservación sí caben varios registros de una misma factura (alta, subsanación, anulación).
  const { xml, numSeries } = await construirXmlLote({ ...parte, incidencia: false }, { permitirRepetidas: true, permitirProduccion });
  return { xml, registros: numSeries.length };
}

/**
 * `sistema_informatico` del lote (configuración del servidor) → identidad de registro-xml.
 * Hasta la fase 6b solo traía { nif, nombre_razon }; desde la 6c trae el bloque completo.
 */
export function sistemaDesdeLote(si) {
  if (!si || typeof si !== "object") return null;
  const v = (clave) => (si[clave] == null ? undefined : String(si[clave]));
  return {
    nif: si.nif,
    nombreRazon: si.nombre_razon,
    nombreSistemaInformatico: v("nombre_sistema"),
    idSistemaInformatico: v("id_sistema"),
    version: v("version"),
    numeroInstalacion: v("numero_instalacion"),
    tipoUsoPosibleSoloVerifactu: v("solo_verifactu"),
    tipoUsoPosibleMultiOT: v("multi_ot"),
    indicadorMultiplesOT: v("indicador_multiples_ot"),
  };
}

async function construirXmlLote(lote, { permitirRepetidas = false, permitirProduccion = false } = {}) {
  const filas = Array.isArray(lote?.registros) ? lote.registros : [];
  const fabricante = sistemaDesdeLote(lote?.sistema_informatico);
  const entorno = lote?.entorno;
  if (entorno === "PRODUCCION") {
    // Fase 6d: solo el trabajador de producción da este permiso, y nunca sin la identidad real.
    if (permitirProduccion !== true) fail("VF_PRODUCCION_BLOQUEADA", "El envío a producción no está habilitado");
    if (esIdentidadProvisional(fabricante)) {
      fail("VF_IDENTIDAD_PROVISIONAL", "Producción necesita la identidad real del productor (declaración responsable vigente)");
    }
  } else if (entorno !== "PRUEBAS") {
    fail("VF_ENTORNO_DESCONOCIDO", `Entorno no permitido: ${entorno}`);
  }
  if (filas.length === 0) fail("VF_LOTE_VACIO", "El lote no tiene registros");
  const registros = [];
  let secuenciaPrevia = null;
  const facturas = new Set();
  for (const fila of filas) {
    // La AEAT responde por factura: dos registros de la misma factura en un envío no se podrían distinguir.
    if (!permitirRepetidas && facturas.has(fila?.num_serie_factura)) {
      fail("VF_FACTURA_REPETIDA_EN_LOTE", `El lote lleva dos registros de ${fila?.num_serie_factura}`);
    }
    facturas.add(fila?.num_serie_factura);
    const secuencia = Number(fila?.secuencia);
    if (secuenciaPrevia !== null && !(secuencia > secuenciaPrevia)) {
      fail("VF_LOTE_DESORDENADO", "Los registros del lote no van en orden de secuencia");
    }
    secuenciaPrevia = secuencia;
    const registro = await construirDesdeFila(fila, fabricante);
    if (registro.huella !== fila.huella) {
      fail("VF_HUELLA_DISTINTA", `La huella recalculada de ${fila.num_serie_factura} no coincide con la guardada`);
    }
    registros.push(registro);
  }
  const primera = filas[0];
  const xml = construirEnvio({
    obligado: { nombreRazon: primera.nombre_razon_emisor, nif: primera.id_emisor },
    registros,
    entorno,
    incidencia: lote?.incidencia === true,
    permitirProduccion: entorno === "PRODUCCION" && permitirProduccion === true,
  });
  return { xml, numSeries: filas.map((f) => f.num_serie_factura) };
}

/**
 * Respuesta del transporte → resultado para abc_verifactu_qa_registrar_resultado.
 *   nivel LINEAS: la AEAT respondió registro a registro.
 *   nivel ENVIO: el envío completo falló (red, HTTP, SOAP Fault o respuesta ilegible).
 */
export function resultadoParaServidor({ texto, httpStatus, errorRed, enviado } = {}) {
  const status = Number.isInteger(httpStatus) ? httpStatus : null;
  if (errorRed || typeof texto !== "string" || !texto.trim()) {
    return {
      nivel: "ENVIO",
      outcome: clasificarFalloTransporte({ httpStatus: status ?? undefined, errorRed, enviado }),
      httpStatus: status,
      error: sanearMensaje(errorRed ? `Fallo de transporte: ${errorRed}` : `Respuesta vacía (HTTP ${status ?? "sin estado"})`),
    };
  }
  const r = interpretarRespuesta(texto);
  if (r.estadoEnvio && r.lineas.length > 0) {
    return {
      nivel: "LINEAS",
      outcome: r.outcome,
      estadoEnvio: r.estadoEnvio,
      csv: r.csv,
      tiempoEsperaSegundos: r.tiempoEsperaSegundos,
      httpStatus: status,
      lineas: r.lineas.map((l) => ({
        numSerieFactura: l.numSerieFactura,
        outcome: l.outcome,
        codigoError: l.codigoError,
        descripcionError: l.descripcionError,
      })),
    };
  }
  if (r.fault) {
    return {
      nivel: "ENVIO",
      outcome: "REJECTED",
      httpStatus: status,
      error: sanearMensaje(`SOAP Fault ${r.fault.codigo ?? ""}: ${r.fault.mensaje ?? ""}`),
    };
  }
  // Respuesta que no se entiende: si llegó con 5xx se reintenta, con 4xx se detiene, con 200 no se sabe.
  return {
    nivel: "ENVIO",
    outcome: clasificarFalloTransporte({ httpStatus: status ?? undefined, enviado: true }),
    httpStatus: status,
    error: sanearMensaje(`Respuesta no reconocida (HTTP ${status ?? "sin estado"})`),
  };
}

/**
 * Un ciclo completo para un obligado. Devuelve un resumen sin datos sensibles.
 * `reclamar`, `enviar` y `registrar` son asíncronas y las aporta quien llama.
 */
export async function procesarCiclo({ reclamar, enviar, registrar, permitirProduccion = false }) {
  const lote = await reclamar();
  if (!lote?.ok) return { enviado: false, motivo: lote?.motivo ?? "SIN_LOTE" };

  let preparado;
  try {
    preparado = await prepararEnvio(lote, { permitirProduccion });
  } catch (error) {
    // No se ha enviado nada: los registros vuelven a PENDIENTE y el obligado queda detenido para revisarlo.
    const resultado = {
      nivel: "ENVIO",
      outcome: "REJECTED",
      error: sanearMensaje(`Validación local ${error?.code ?? "VF_ERROR"}: ${error?.message ?? ""}`),
    };
    const anotado = await registrar(lote.envio_id, resultado);
    return { enviado: false, motivo: "VALIDACION_LOCAL", codigo: error?.code ?? "VF_ERROR", envioId: lote.envio_id, anotado };
  }

  let respuesta;
  try {
    respuesta = await enviar(preparado.sobre);
  } catch (error) {
    respuesta = { errorRed: "EXCEPCION", enviado: undefined, detalle: String(error?.message ?? error) };
  }
  const resultado = resultadoParaServidor(respuesta ?? {});
  const anotado = await registrar(lote.envio_id, resultado);
  return {
    enviado: true,
    envioId: lote.envio_id,
    registros: preparado.numSeries.length,
    nivel: resultado.nivel,
    outcome: resultado.outcome,
    anotado,
  };
}
