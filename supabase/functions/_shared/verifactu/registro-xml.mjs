/**
 * XML de los registros de facturación VERI*FACTU (alta y anulación) y del
 * envío `RegFactuSistemaFacturacion`, según los XSD oficiales de la AEAT
 * guardados en `fiscal/verifactu/aeat/`.
 *
 * Módulo puro: sin red, sin ficheros, sin certificados. Node y Deno.
 * La huella se calcula siempre sobre los valores SIN escapar, tal y como
 * quedan en el XML una vez interpretado (especificación de la huella, §3).
 */
import { calcularHuella, cadenaHuellaAlta, cadenaHuellaAnulacion } from "./huella.mjs";

export const NS_SUMINISTRO_LR =
  "https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/tike/cont/ws/SuministroLR.xsd";
export const NS_SUMINISTRO_INFORMACION =
  "https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/tike/cont/ws/SuministroInformacion.xsd";

/**
 * Identidad del sistema informático. `nombreRazon` y `nif` del fabricante se
 * fijan en la fase 6 con la declaración responsable; hasta entonces son
 * marcadores y `construirEnvio` solo admite el entorno PRUEBAS.
 */
export const SISTEMA_INFORMATICO_LA_SUITE = Object.freeze({
  nombreRazon: "PENDIENTE FABRICANTE",
  nif: "00000000T",
  nombreSistemaInformatico: "L&A Suite",
  idSistemaInformatico: "LA",
  version: "1.0.0",
  numeroInstalacion: "1",
  tipoUsoPosibleSoloVerifactu: "S",
  tipoUsoPosibleMultiOT: "S",
  indicadorMultiplesOT: "S",
});

const TIPOS_FACTURA = new Set(["F1", "F2", "R5"]);
const IMPORTE = /^-?(0|[1-9]\d{0,11})\.\d{2}$/u;
const TIPO_IMPOSITIVO = /^\d{1,3}(\.\d{1,2})?$/u;
const FECHA = /^\d{2}-\d{2}-\d{4}$/u;
const FECHA_HORA_HUSO = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d[+-](0\d|1[0-4]):[0-5]\d$/u;
const NIF = /^[A-Z0-9]{9}$/u;
const MAX_REGISTROS = 1000;
const MAX_DESGLOSE = 12;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function escapar(valor) {
  return String(valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function texto(valor, campo, max) {
  const t = typeof valor === "string" ? valor.trim() : "";
  if (!t) fail("VF_CAMPO_REQUERIDO", `Campo requerido: ${campo}`);
  if (t.length > max) fail("VF_CAMPO_DEMASIADO_LARGO", `${campo} supera ${max} caracteres`);
  return t;
}

function nif(valor, campo) {
  const t = texto(valor, campo, 9);
  if (!NIF.test(t)) fail("VF_NIF_INVALIDO", `${campo} debe tener 9 caracteres alfanuméricos en mayúsculas`);
  return t;
}

function diaExiste(dia, mes, anio) {
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

function fecha(valor, campo) {
  const t = texto(valor, campo, 10);
  if (!FECHA.test(t)) fail("VF_FECHA_INVALIDA", `${campo} debe tener formato DD-MM-YYYY`);
  const [dia, mes, anio] = t.split("-").map(Number);
  if (!diaExiste(dia, mes, anio)) fail("VF_FECHA_INVALIDA", `${campo} no es un día válido`);
  return t;
}

function fechaHoraHuso(valor, campo) {
  const t = texto(valor, campo, 25);
  const m = FECHA_HORA_HUSO.exec(t);
  if (!m || !diaExiste(Number(m[3]), Number(m[2]), Number(m[1]))) {
    fail("VF_FECHA_INVALIDA", `${campo} debe tener formato YYYY-MM-DDThh:mm:ss±hh:mm`);
  }
  return t;
}

function importe(valor, campo) {
  const t = typeof valor === "string" ? valor.trim() : "";
  if (!IMPORTE.test(t) || /^-0\.00$/u.test(t)) {
    fail("VF_IMPORTE_INVALIDO", `${campo} debe ser un importe con punto y dos decimales`);
  }
  return t;
}

/**
 * Marcas de la operativa de alta (Validaciones y errores v1.2.2, §3.1.3.2 y anexo 6.1):
 *   alta normal                      → sin marcas (Subsanacion y RechazoPrevio = N)
 *   alta por rechazo                 → Subsanacion S + RechazoPrevio X
 *   alta de subsanación              → Subsanacion S
 *   alta por rechazo de subsanación  → Subsanacion S + RechazoPrevio S
 * La AEAT no admite RechazoPrevio S o X sin Subsanacion S.
 */
function marcasAlta(subsanacion, rechazoPrevio) {
  const s = subsanacion ?? "N";
  const r = rechazoPrevio ?? "N";
  if (!["S", "N"].includes(s)) fail("VF_MARCA_INVALIDA", "subsanacion debe ser S o N");
  if (!["S", "N", "X"].includes(r)) fail("VF_MARCA_INVALIDA", "rechazoPrevio debe ser S, N o X");
  if (r !== "N" && s !== "S") fail("VF_MARCA_INVALIDA", "rechazoPrevio S o X exige subsanacion S");
  return (s === "S" ? el("Subsanacion", "S") : "") + (r !== "N" ? el("RechazoPrevio", r) : "");
}

/**
 * Marcas de la operativa de anulación (anexo 6.2):
 *   anulación                              → sin marcas
 *   anulación por rechazo                  → RechazoPrevio S
 *   anulación sin registro previo          → SinRegistroPrevio S
 *   anulación por rechazo sin registro previo → SinRegistroPrevio S + RechazoPrevio S
 */
function marcasAnulacion(sinRegistroPrevio, rechazoPrevio) {
  const s = sinRegistroPrevio ?? "N";
  const r = rechazoPrevio ?? "N";
  if (!["S", "N"].includes(s)) fail("VF_MARCA_INVALIDA", "sinRegistroPrevio debe ser S o N");
  if (!["S", "N"].includes(r)) fail("VF_MARCA_INVALIDA", "rechazoPrevio de una anulación debe ser S o N");
  return (s === "S" ? el("SinRegistroPrevio", "S") : "") + (r === "S" ? el("RechazoPrevio", "S") : "");
}

function el(nombre, contenido) {
  return `<sum1:${nombre}>${contenido}</sum1:${nombre}>`;
}

/**
 * Identidad del sistema para un envío concreto (fase 6c). La configuración del servidor
 * (`private.abc_verifactu_sistema_informatico`) da el productor (NIF y nombre) y, desde la fase 6c,
 * también el nombre, código, versión, número de instalación y tipo de uso. Lo que no venga se toma
 * de SISTEMA_INFORMATICO_LA_SUITE. Límites del XSD: nombre 30, código 2, versión 50, instalación 100.
 */
function sistemaInformatico(fabricante) {
  if (fabricante == null) return SISTEMA_INFORMATICO_LA_SUITE;
  const base = SISTEMA_INFORMATICO_LA_SUITE;
  const opcional = (valor, campo, max, defecto) => (valor == null ? defecto : texto(valor, campo, max));
  const marcaSN = (valor, campo, defecto) => {
    if (valor == null) return defecto;
    if (valor !== "S" && valor !== "N") fail("VF_MARCA_INVALIDA", `${campo} debe ser S o N`);
    return valor;
  };
  return {
    nif: nif(fabricante.nif, "sistemaInformatico.nif"),
    nombreRazon: texto(fabricante.nombreRazon, "sistemaInformatico.nombreRazon", 120),
    nombreSistemaInformatico: opcional(fabricante.nombreSistemaInformatico, "sistemaInformatico.nombreSistemaInformatico", 30, base.nombreSistemaInformatico),
    idSistemaInformatico: opcional(fabricante.idSistemaInformatico, "sistemaInformatico.idSistemaInformatico", 2, base.idSistemaInformatico),
    version: opcional(fabricante.version, "sistemaInformatico.version", 50, base.version),
    numeroInstalacion: opcional(fabricante.numeroInstalacion, "sistemaInformatico.numeroInstalacion", 100, base.numeroInstalacion),
    tipoUsoPosibleSoloVerifactu: marcaSN(fabricante.tipoUsoPosibleSoloVerifactu, "sistemaInformatico.tipoUsoPosibleSoloVerifactu", base.tipoUsoPosibleSoloVerifactu),
    tipoUsoPosibleMultiOT: marcaSN(fabricante.tipoUsoPosibleMultiOT, "sistemaInformatico.tipoUsoPosibleMultiOT", base.tipoUsoPosibleMultiOT),
    indicadorMultiplesOT: marcaSN(fabricante.indicadorMultiplesOT, "sistemaInformatico.indicadorMultiplesOT", base.indicadorMultiplesOT),
  };
}

/** true si la identidad es la provisional del código (marcadores): nunca vale para producción. */
export function esIdentidadProvisional(si) {
  return !si || si.nif === SISTEMA_INFORMATICO_LA_SUITE.nif || si.nombreRazon === SISTEMA_INFORMATICO_LA_SUITE.nombreRazon;
}

function xmlSistemaInformatico(si = SISTEMA_INFORMATICO_LA_SUITE) {
  return el(
    "SistemaInformatico",
    el("NombreRazon", escapar(si.nombreRazon)) +
      el("NIF", escapar(si.nif)) +
      el("NombreSistemaInformatico", escapar(si.nombreSistemaInformatico)) +
      el("IdSistemaInformatico", escapar(si.idSistemaInformatico)) +
      el("Version", escapar(si.version)) +
      el("NumeroInstalacion", escapar(si.numeroInstalacion)) +
      el("TipoUsoPosibleSoloVerifactu", si.tipoUsoPosibleSoloVerifactu) +
      el("TipoUsoPosibleMultiOT", si.tipoUsoPosibleMultiOT) +
      el("IndicadorMultiplesOT", si.indicadorMultiplesOT),
  );
}

function normalizarAnterior(anterior) {
  if (anterior == null) return null;
  return {
    idEmisorFactura: nif(anterior.idEmisorFactura, "anterior.idEmisorFactura"),
    numSerieFactura: texto(anterior.numSerieFactura, "anterior.numSerieFactura", 60),
    fechaExpedicionFactura: fecha(anterior.fechaExpedicionFactura, "anterior.fechaExpedicionFactura"),
    huella: texto(anterior.huella, "anterior.huella", 64),
  };
}

function xmlEncadenamiento(anterior) {
  if (!anterior) return el("Encadenamiento", el("PrimerRegistro", "S"));
  return el(
    "Encadenamiento",
    el(
      "RegistroAnterior",
      el("IDEmisorFactura", anterior.idEmisorFactura) +
        el("NumSerieFactura", escapar(anterior.numSerieFactura)) +
        el("FechaExpedicionFactura", anterior.fechaExpedicionFactura) +
        el("Huella", escapar(anterior.huella)),
    ),
  );
}

function xmlDesglose(desglose) {
  if (!Array.isArray(desglose) || desglose.length === 0 || desglose.length > MAX_DESGLOSE) {
    fail("VF_DESGLOSE_INVALIDO", `El desglose debe tener entre 1 y ${MAX_DESGLOSE} líneas`);
  }
  return el(
    "Desglose",
    desglose
      .map((linea, i) => {
        const tipo = typeof linea?.tipoImpositivo === "string" ? linea.tipoImpositivo.trim() : "";
        if (!TIPO_IMPOSITIVO.test(tipo)) fail("VF_DESGLOSE_INVALIDO", `Tipo impositivo no válido en la línea ${i + 1}`);
        return el(
          "DetalleDesglose",
          el("Impuesto", "01") +
            el("ClaveRegimen", escapar(texto(linea.claveRegimen, `desglose[${i}].claveRegimen`, 2))) +
            el("CalificacionOperacion", escapar(texto(linea.calificacionOperacion, `desglose[${i}].calificacionOperacion`, 2))) +
            el("TipoImpositivo", tipo) +
            el("BaseImponibleOimporteNoSujeto", importe(linea.baseImponible, `desglose[${i}].baseImponible`)) +
            el("CuotaRepercutida", importe(linea.cuotaRepercutida, `desglose[${i}].cuotaRepercutida`)),
        );
      })
      .join(""),
  );
}

export async function construirRegistroAlta(datos) {
  const emisorNif = nif(datos?.obligado?.nif, "obligado.nif");
  const emisorNombre = texto(datos?.obligado?.nombreRazon, "obligado.nombreRazon", 120);
  const numSerie = texto(datos?.numSerieFactura, "numSerieFactura", 60);
  const fechaExp = fecha(datos?.fechaExpedicionFactura, "fechaExpedicionFactura");
  const tipoFactura = texto(datos?.tipoFactura, "tipoFactura", 2);
  if (!TIPOS_FACTURA.has(tipoFactura)) fail("VF_TIPO_FACTURA_NO_SOPORTADO", `Tipo de factura no soportado: ${tipoFactura}`);
  const descripcion = texto(datos?.descripcionOperacion, "descripcionOperacion", 500);
  const desglose = xmlDesglose(datos?.desglose);
  const cuotaTotal = importe(datos?.cuotaTotal, "cuotaTotal");
  const importeTotal = importe(datos?.importeTotal, "importeTotal");
  const anterior = normalizarAnterior(datos?.anterior);
  const fechaHora = fechaHoraHuso(datos?.fechaHoraHusoGenRegistro, "fechaHoraHusoGenRegistro");
  const si = sistemaInformatico(datos?.sistemaInformatico);
  const marcas = marcasAlta(datos?.subsanacion, datos?.rechazoPrevio);

  const cadena = cadenaHuellaAlta({
    idEmisorFactura: emisorNif,
    numSerieFactura: numSerie,
    fechaExpedicionFactura: fechaExp,
    tipoFactura,
    cuotaTotal,
    importeTotal,
    huellaAnterior: anterior?.huella ?? "",
    fechaHoraHusoGenRegistro: fechaHora,
  });
  const huella = await calcularHuella(cadena);

  const xml = el(
    "RegistroAlta",
    el("IDVersion", "1.0") +
      el(
        "IDFactura",
        el("IDEmisorFactura", emisorNif) +
          el("NumSerieFactura", escapar(numSerie)) +
          el("FechaExpedicionFactura", fechaExp),
      ) +
      el("NombreRazonEmisor", escapar(emisorNombre)) +
      marcas +
      el("TipoFactura", tipoFactura) +
      (tipoFactura === "R5" ? el("TipoRectificativa", "I") : "") +
      el("DescripcionOperacion", escapar(descripcion)) +
      desglose +
      el("CuotaTotal", cuotaTotal) +
      el("ImporteTotal", importeTotal) +
      xmlEncadenamiento(anterior) +
      xmlSistemaInformatico(si) +
      el("FechaHoraHusoGenRegistro", escapar(fechaHora)) +
      el("TipoHuella", "01") +
      el("Huella", huella),
  );
  return { xml, huella, cadena, nifEmisor: emisorNif, sistemaProvisional: esIdentidadProvisional(si) };
}

export async function construirRegistroAnulacion(datos) {
  const emisorNif = nif(datos?.factura?.idEmisorFactura, "factura.idEmisorFactura");
  const numSerie = texto(datos?.factura?.numSerieFactura, "factura.numSerieFactura", 60);
  const fechaExp = fecha(datos?.factura?.fechaExpedicionFactura, "factura.fechaExpedicionFactura");
  const anterior = normalizarAnterior(datos?.anterior);
  const fechaHora = fechaHoraHuso(datos?.fechaHoraHusoGenRegistro, "fechaHoraHusoGenRegistro");
  const si = sistemaInformatico(datos?.sistemaInformatico);
  const marcas = marcasAnulacion(datos?.sinRegistroPrevio, datos?.rechazoPrevio);

  const cadena = cadenaHuellaAnulacion({
    idEmisorFacturaAnulada: emisorNif,
    numSerieFacturaAnulada: numSerie,
    fechaExpedicionFacturaAnulada: fechaExp,
    huellaAnterior: anterior?.huella ?? "",
    fechaHoraHusoGenRegistro: fechaHora,
  });
  const huella = await calcularHuella(cadena);

  const xml = el(
    "RegistroAnulacion",
    el("IDVersion", "1.0") +
      el(
        "IDFactura",
        el("IDEmisorFacturaAnulada", emisorNif) +
          el("NumSerieFacturaAnulada", escapar(numSerie)) +
          el("FechaExpedicionFacturaAnulada", fechaExp),
      ) +
      marcas +
      xmlEncadenamiento(anterior) +
      xmlSistemaInformatico(si) +
      el("FechaHoraHusoGenRegistro", escapar(fechaHora)) +
      el("TipoHuella", "01") +
      el("Huella", huella),
  );
  return { xml, huella, cadena, nifEmisor: emisorNif, sistemaProvisional: esIdentidadProvisional(si) };
}

/**
 * `incidencia` (fase 5b, Orden HAC/1177/2024, art. 16.4): true cuando los registros del envío no se
 * pudieron remitir al generarse por una incidencia técnica. Se escribe en
 * `Cabecera/RemisionVoluntaria/Incidencia` = S. Sin incidencia no se escribe nada (equivale a N).
 */
export function construirEnvio({ obligado, registros, entorno, incidencia = false, permitirProduccion = false } = {}) {
  // Fase 6d: producción solo con permiso explícito (lo da el trabajador de producción) y con la
  // identidad real del productor en cada registro, nunca con los marcadores.
  if (entorno === "PRODUCCION" && permitirProduccion !== true) {
    fail("VF_PRODUCCION_BLOQUEADA", "El envío a producción no está habilitado");
  }
  if (entorno !== "PRUEBAS" && entorno !== "PRODUCCION") fail("VF_ENTORNO_DESCONOCIDO", `Entorno desconocido: ${entorno}`);
  if (entorno === "PRODUCCION" && Array.isArray(registros) && registros.some((r) => r?.sistemaProvisional !== false)) {
    fail("VF_IDENTIDAD_PROVISIONAL", "En producción cada registro debe llevar la identidad real del productor");
  }
  const obligadoNif = nif(obligado?.nif, "obligado.nif");
  const obligadoNombre = texto(obligado?.nombreRazon, "obligado.nombreRazon", 120);
  if (!Array.isArray(registros) || registros.length === 0) fail("VF_LOTE_VACIO", "El envío no tiene registros");
  if (registros.length > MAX_REGISTROS) {
    fail("VF_LOTE_DEMASIADO_GRANDE", `Un envío admite como máximo ${MAX_REGISTROS} registros`);
  }
  if (typeof incidencia !== "boolean") fail("VF_MARCA_INVALIDA", "incidencia debe ser true o false");
  for (const registro of registros) {
    if (registro?.nifEmisor !== obligadoNif) {
      fail("VF_LOTE_MEZCLADO", "Todos los registros del envío deben ser del mismo obligado");
    }
  }
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    `<sum:RegFactuSistemaFacturacion xmlns:sum="${NS_SUMINISTRO_LR}" xmlns:sum1="${NS_SUMINISTRO_INFORMACION}">` +
    "<sum:Cabecera>" +
    el("ObligadoEmision", el("NombreRazon", escapar(obligadoNombre)) + el("NIF", obligadoNif)) +
    (incidencia ? el("RemisionVoluntaria", el("Incidencia", "S")) : "") +
    "</sum:Cabecera>" +
    registros.map((r) => `<sum:RegistroFactura>${r.xml}</sum:RegistroFactura>`).join("") +
    "</sum:RegFactuSistemaFacturacion>"
  );
}
