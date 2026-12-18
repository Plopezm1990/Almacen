/**
 * Declaración responsable del sistema informático de facturación (D6, paso 6b).
 *
 * Orden HAC/1177/2024, art. 15:
 *   - apartado 1: empieza por el título exacto y contiene, en este orden, los apartados a) a l),
 *     cada uno precedido de su descripción;
 *   - apartado 2: anexo recomendado (otros contactos, direcciones de internet, cómo se cumplen
 *     las especificaciones y otra información);
 *   - apartado 3: legible e individualizada dentro del propio sistema, y disponible en papel o
 *     en un formato electrónico de lectura libre (aquí, PDF).
 *
 * Módulo puro: sin red ni ficheros. Node, Deno y navegador. Los datos del productor nunca van
 * en el código: llegan de la base de datos.
 */
import { SISTEMA_INFORMATICO_LA_SUITE } from "./registro-xml.mjs";

export const TITULO_DECLARACION = "DECLARACIÓN RESPONSABLE DEL SISTEMA INFORMÁTICO DE FACTURACIÓN";

/** Identidad del sistema que se declara. Debe coincidir con la que va en cada registro. */
export const SISTEMA_DECLARADO = Object.freeze({
  nombre: SISTEMA_INFORMATICO_LA_SUITE.nombreSistemaInformatico,
  id: SISTEMA_INFORMATICO_LA_SUITE.idSistemaInformatico,
  version: SISTEMA_INFORMATICO_LA_SUITE.version,
  soloVerifactu: SISTEMA_INFORMATICO_LA_SUITE.tipoUsoPosibleSoloVerifactu === "S",
  multiOt: SISTEMA_INFORMATICO_LA_SUITE.tipoUsoPosibleMultiOT === "S",
});

export const COMPONENTES_LA_SUITE = [
  "Aplicación web (programa) que se usa desde un navegador en ordenadores, tabletas o teléfonos, sin hardware específico; la impresora de tickets es opcional y la aporta el usuario.",
  "Servidor en la nube con base de datos PostgreSQL y funciones de servidor.",
  "Funciones principales: punto de venta (TPV), emisión de facturas simplificadas y completas, generación de los registros de facturación de alta y anulación con su huella encadenada, remisión automática a la AEAT (VERI*FACTU), subsanación y anulación de registros, código QR tributario en cada factura, avisos de incidencias y exportación de los registros.",
].join(" ");

const ENTORNOS = new Set(["PRUEBAS", "PRODUCCION"]);
/** Persona física o entidad (AEAT, «Ejemplos de declaraciones responsables»: para una persona se dice «nombre y apellidos»). */
export const TIPOS_PRODUCTOR = new Set(["PERSONA_FISICA", "ENTIDAD"]);
const NIF = /^[A-Z0-9]{9}$/u;
const FECHA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/u;
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const TIPOS_OTRO_ID = new Set(["02", "03", "04", "05", "06", "07"]);
const TIPOS_OTRO_ID_TEXTO = {
  "02": "NIF-IVA", "03": "pasaporte", "04": "documento oficial de identificación expedido por el país o territorio de residencia",
  "05": "certificado de residencia", "06": "otro documento probatorio", "07": "no censado",
};

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function texto(valor, campo, max, { opcional = false, min = 1 } = {}) {
  const t = typeof valor === "string" ? valor.replace(/\s+/gu, " ").trim() : "";
  if (!t) {
    if (opcional) return "";
    fail("DR_CAMPO_REQUERIDO", `Falta: ${campo}`);
  }
  if (t.length < min) fail("DR_CAMPO_CORTO", `${campo} es demasiado corto`);
  if (t.length > max) fail("DR_CAMPO_LARGO", `${campo} supera ${max} caracteres`);
  return t;
}

function fechaValida(valor, campo) {
  const m = FECHA_ISO.exec(typeof valor === "string" ? valor : "");
  if (!m) fail("DR_FECHA_INVALIDA", `${campo} debe tener formato AAAA-MM-DD`);
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  if (d.getUTCFullYear() !== anio || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) fail("DR_FECHA_INVALIDA", `${campo} no es un día válido`);
  return valor;
}

/** Valida y normaliza los datos. Lanza un error con `code` DR_* si algo falta o no cuadra. */
export function validarDeclaracion(datos) {
  if (!datos || typeof datos !== "object") fail("DR_ENTRADA_INVALIDA", "Faltan los datos de la declaración");
  const entorno = datos.entorno;
  if (!ENTORNOS.has(entorno)) fail("DR_ENTORNO_INVALIDO", "Entorno no válido");
  const s = datos.sistema || {};
  const sistema = {
    nombre: texto(s.nombre, "a) nombre del sistema", 30),
    id: texto(s.id, "b) código identificador", 2, { min: 2 }),
    version: texto(s.version, "c) versión", 50),
    componentes: texto(s.componentes, "d) componentes y funciones", 4000, { min: 20 }),
    soloVerifactu: s.soloVerifactu === true,
    multiOt: s.multiOt === true,
    tiposFirma: texto(s.tiposFirma, "g) tipos de firma", 500, { opcional: true }),
  };
  if (s.soloVerifactu !== true && s.soloVerifactu !== false) fail("DR_CAMPO_REQUERIDO", "Falta: e) solo VERI*FACTU");
  if (s.multiOt !== true && s.multiOt !== false) fail("DR_CAMPO_REQUERIDO", "Falta: f) varios obligados");
  if (!sistema.soloVerifactu && !sistema.tiposFirma) fail("DR_CAMPO_REQUERIDO", "Falta: g) tipos de firma (el sistema no es solo VERI*FACTU)");
  const p = datos.productor || {};
  if (p.tipo != null && p.tipo !== "" && !TIPOS_PRODUCTOR.has(p.tipo)) fail("DR_TIPO_PRODUCTOR_INVALIDO", "h) tipo de productor no válido");
  const productor = {
    tipo: TIPOS_PRODUCTOR.has(p.tipo) ? p.tipo : "",
    nombre: texto(p.nombre, "h) nombre o razón social del productor", 120, { min: 3 }),
    nif: typeof p.nif === "string" ? p.nif.trim().toUpperCase() : "",
    otroId: null,
    direccion: texto(p.direccion, "j) dirección postal del productor", 300, { min: 10 }),
  };
  if (productor.nif) {
    if (!NIF.test(productor.nif)) fail("DR_NIF_INVALIDO", "i) el NIF debe tener 9 letras o cifras");
  } else {
    const o = p.otroId || {};
    if (!TIPOS_OTRO_ID.has(o.tipo)) fail("DR_CAMPO_REQUERIDO", "Falta: i) NIF o, si no tiene, otro número de identificación con su tipo");
    productor.otroId = {
      tipo: o.tipo,
      numero: texto(o.numero, "i) número de identificación", 20),
      pais: texto(typeof o.pais === "string" ? o.pais.toUpperCase() : "", "i) país que lo expide (código de 2 letras)", 2, { min: 2 }),
    };
    if (!/^[A-Z]{2}$/u.test(productor.otroId.pais) || productor.otroId.pais === "ES") fail("DR_PAIS_INVALIDO", "i) el país que expide el documento no es válido");
  }
  const f = datos.firma || {};
  const firma = {
    fecha: fechaValida(f.fecha, "l) fecha de la firma"),
    localidad: texto(f.localidad, "l) localidad", 100),
    pais: texto(f.pais, "l) país", 60),
  };
  const a = datos.anexo || {};
  const anexo = {
    contactos: texto(a.contactos, "anexo: otros contactos", 500, { opcional: true }),
    web: texto(a.web, "anexo: direcciones de internet", 500, { opcional: true }),
    especificaciones: texto(a.especificaciones, "anexo: cumplimiento de las especificaciones", 4000, { opcional: true }),
    otros: texto(a.otros, "anexo: otra información", 2000, { opcional: true }),
  };
  return Object.freeze({ entorno, sistema: Object.freeze(sistema), productor: Object.freeze(productor), firma: Object.freeze(firma), anexo: Object.freeze(anexo) });
}

/** «18 de diciembre de 2026»: día, mes y año, en este orden (art. 15.1.l). */
export function fechaLarga(iso) {
  const [anio, mes, dia] = iso.split("-").map(Number);
  return `${dia} de ${MESES[mes - 1]} de ${anio}`;
}

/**
 * Contenido de la declaración: título y apartados en el orden del art. 15.1, cada uno con su
 * descripción. Devuelve { titulo, aviso, apartados: [{ letra, descripcion, valor }], anexo: [...] }.
 */
export function contenidoDeclaracion(datos) {
  const d = validarDeclaracion(datos);
  const { sistema: s, productor: p, firma: f, anexo: x } = d;
  const identificacion = p.nif
    ? p.nif
    : `${p.otroId.numero} (tipo: ${TIPOS_OTRO_ID_TEXTO[p.otroId.tipo]}; país que lo expide: ${p.otroId.pais})`;
  const quien = p.tipo === "PERSONA_FISICA"
    ? { h: "Nombre y apellidos de la persona productora", de: "la persona productora", sujeto: "La persona productora" }
    : p.tipo === "ENTIDAD"
      ? { h: "Razón o denominación social completa de la entidad productora", de: "la entidad productora", sujeto: "La entidad productora" }
      : { h: "Nombre y apellidos o razón o denominación social completa de la persona o entidad productora", de: "la persona o entidad productora", sujeto: "La persona o entidad productora" };
  const apartados = [
    { letra: "a", descripcion: "Nombre del sistema informático de facturación", valor: s.nombre },
    { letra: "b", descripcion: "Código identificador del sistema informático de facturación", valor: s.id },
    { letra: "c", descripcion: "Identificador completo de la versión", valor: s.version },
    { letra: "d", descripcion: "Componentes, hardware y software, del sistema y breve descripción de lo que hace y de sus principales funcionalidades", valor: s.componentes },
    { letra: "e", descripcion: "Indicación de si el sistema se ha producido de modo que, a efectos de cumplir con el Reglamento, solo pueda funcionar exclusivamente como «VERI*FACTU»", valor: s.soloVerifactu ? "Sí. Solo puede funcionar como «VERI*FACTU»." : "No." },
    { letra: "f", descripcion: "Indicación de si el sistema permite ser usado por varios obligados tributarios o por un mismo usuario para dar soporte a la facturación de varios obligados tributarios", valor: s.multiOt ? "Sí." : "No." },
    { letra: "g", descripcion: "Tipos de firma utilizados para firmar los registros de facturación y de evento en caso de que el sistema no sea utilizado como «VERI*FACTU»", valor: s.soloVerifactu ? "No aplica: el sistema solo funciona como «VERI*FACTU»." : s.tiposFirma },
    { letra: "h", descripcion: quien.h, valor: p.nombre },
    { letra: "i", descripcion: `Número de identificación fiscal (NIF) español de ${quien.de}`, valor: identificacion },
    { letra: "j", descripcion: `Dirección postal completa de contacto de ${quien.de}`, valor: p.direccion },
    {
      letra: "k",
      descripcion: "Declaración de cumplimiento",
      valor: `${quien.sujeto} declara que el sistema informático de facturación «${s.nombre}», en la versión ${s.version}, cumple con lo dispuesto en el artículo 29.2.j) de la Ley 58/2003, de 17 de diciembre, General Tributaria; en el Reglamento que establece los requisitos que deben adoptar los sistemas y programas informáticos o electrónicos que soporten los procesos de facturación de empresarios y profesionales, y la estandarización de formatos de los registros de facturación, aprobado por el Real Decreto 1007/2023, de 5 de diciembre; en la Orden HAC/1177/2024, de 17 de octubre; y en la sede electrónica de la Agencia Estatal de Administración Tributaria para todo aquello que complete las especificaciones de dicha orden.`,
    },
    { letra: "l", descripcion: "Fecha y lugar de la firma", valor: `${fechaLarga(f.fecha)}, en ${f.localidad} (${f.pais})` },
  ];
  const anexo = [
    x.contactos ? { descripcion: "Otras formas de contacto con la persona o entidad productora", valor: x.contactos } : null,
    x.web ? { descripcion: "Direcciones de internet de la persona o entidad productora", valor: x.web } : null,
    x.especificaciones ? { descripcion: "Cómo cumple el sistema las especificaciones técnicas y funcionales de la orden", valor: x.especificaciones } : null,
    x.otros ? { descripcion: "Otra información", valor: x.otros } : null,
  ].filter(Boolean);
  const aviso = d.entorno === "PRUEBAS"
    ? "ENTORNO DE PRUEBAS · Documento de ensayo, sin validez. Los datos de la persona o entidad productora pueden ser ficticios."
    : "";
  return Object.freeze({ titulo: TITULO_DECLARACION, aviso, entorno: d.entorno, apartados, anexo, datos: d });
}

/** Texto plano de la declaración, tal y como se muestra y se imprime. */
export function textoDeclaracion(datos) {
  const c = contenidoDeclaracion(datos);
  const lineas = [];
  if (c.aviso) lineas.push(c.aviso, "");
  lineas.push(c.titulo, "");
  for (const a of c.apartados) lineas.push(`${a.letra}) ${a.descripcion}:`, a.valor, "");
  if (c.anexo.length) {
    lineas.push("ANEXO", "");
    for (const a of c.anexo) lineas.push(`${a.descripcion}:`, a.valor, "");
  }
  return lineas.join("\n").trimEnd() + "\n";
}

// --- PDF ---------------------------------------------------------------------------------------
// PDF 1.4 mínimo con las fuentes estándar Helvetica (sin incrustar) y WinAnsiEncoding: un solo
// archivo legible en cualquier visor, sin bibliotecas externas.

const WIN_ANSI_EXTRA = new Map([
  ["€", 0x80], ["‚", 0x82], ["„", 0x84], ["…", 0x85], ["‘", 0x91], ["’", 0x92], ["“", 0x93], ["”", 0x94],
  ["•", 0x95], ["–", 0x96], ["—", 0x97], ["™", 0x99], ["Š", 0x8a], ["š", 0x9a], ["Œ", 0x8c], ["œ", 0x9c], ["Ž", 0x8e], ["ž", 0x9e], ["Ÿ", 0x9f],
]);

function aWinAnsi(cadena) {
  const bytes = [];
  for (const ch of cadena) {
    const cp = ch.codePointAt(0);
    if ((cp >= 0x20 && cp <= 0x7e) || cp === 0x0a) bytes.push(cp);
    else if (cp >= 0xa0 && cp <= 0xff) bytes.push(cp);
    else if (WIN_ANSI_EXTRA.has(ch)) bytes.push(WIN_ANSI_EXTRA.get(ch));
    else bytes.push(0x3f);
  }
  return bytes;
}

function cadenaPdf(cadena) {
  let s = "";
  for (const b of aWinAnsi(cadena)) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) s += "\\" + String.fromCharCode(b);
    else if (b < 0x20 || b > 0x7e) s += "\\" + b.toString(8).padStart(3, "0");
    else s += String.fromCharCode(b);
  }
  return `(${s})`;
}

function partir(textoLinea, max) {
  const palabras = textoLinea.split(" ");
  const lineas = [];
  let actual = "";
  for (const palabra of palabras) {
    let p = palabra;
    while (p.length > max) {
      if (actual) { lineas.push(actual); actual = ""; }
      lineas.push(p.slice(0, max)); p = p.slice(max);
    }
    if (!actual) actual = p;
    else if ((actual + " " + p).length <= max) actual += " " + p;
    else { lineas.push(actual); actual = p; }
  }
  if (actual || !lineas.length) lineas.push(actual);
  return lineas;
}

/** PDF (Uint8Array) de la declaración. A4, Helvetica 10 pt, varias páginas si hace falta. */
export function pdfDeclaracion(datos, { pie = "" } = {}) {
  const c = contenidoDeclaracion(datos);
  const bloques = [];
  if (c.aviso) bloques.push({ t: c.aviso, f: "F2", s: 9, max: 100, esp: 8 });
  bloques.push({ t: c.titulo, f: "F2", s: 12, max: 80, esp: 10 });
  for (const a of c.apartados) {
    bloques.push({ t: `${a.letra}) ${a.descripcion}:`, f: "F2", s: 10, max: 92, esp: 2 });
    bloques.push({ t: a.valor, f: "F1", s: 10, max: 95, esp: 8 });
  }
  if (c.anexo.length) {
    bloques.push({ t: "ANEXO", f: "F2", s: 11, max: 80, esp: 6 });
    for (const a of c.anexo) {
      bloques.push({ t: `${a.descripcion}:`, f: "F2", s: 10, max: 92, esp: 2 });
      bloques.push({ t: a.valor, f: "F1", s: 10, max: 95, esp: 8 });
    }
  }
  const ALTO = 842, ANCHO = 595, MARGEN = 56;
  const paginas = [[]];
  let y = ALTO - MARGEN;
  for (const b of bloques) {
    for (const linea of partir(b.t, b.max)) {
      const alto = b.s * 1.35;
      if (y - alto < MARGEN + 20) { paginas.push([]); y = ALTO - MARGEN; }
      y -= alto;
      paginas[paginas.length - 1].push(`BT /${b.f} ${b.s} Tf ${MARGEN} ${y.toFixed(2)} Td ${cadenaPdf(linea)} Tj ET`);
    }
    y -= b.esp;
  }
  const total = paginas.length;
  const contenidos = paginas.map((ops, i) => {
    const piePagina = `${pie ? pie + " · " : ""}Página ${i + 1} de ${total}`;
    return [...ops, `BT /F1 8 Tf ${MARGEN} ${MARGEN - 20} Td ${cadenaPdf(piePagina)} Tj ET`].join("\n");
  });
  // Objetos: 1 catálogo, 2 páginas, 3 F1, 4 F2, 5 info, y por página: página + contenido.
  const objetos = [];
  const kids = paginas.map((_, i) => `${6 + i * 2} 0 R`).join(" ");
  objetos.push("<< /Type /Catalog /Pages 2 0 R >>");
  objetos.push(`<< /Type /Pages /Kids [${kids}] /Count ${total} >>`);
  objetos.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objetos.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  objetos.push(`<< /Title ${cadenaPdf(c.titulo)} /Producer ${cadenaPdf(c.datos.sistema.nombre + " " + c.datos.sistema.version)} >>`);
  contenidos.forEach((cont, i) => {
    const largo = aWinAnsi(cont).length;
    objetos.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ANCHO} ${ALTO}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
    objetos.push(`<< /Length ${largo} >>\nstream\n${cont}\nendstream`);
  });
  const bytes = [];
  const escribir = (s) => { for (const b of aWinAnsi(s)) bytes.push(b); };
  escribir("%PDF-1.4\n");
  bytes.push(0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a);
  const offsets = [];
  objetos.forEach((o, i) => { offsets.push(bytes.length); escribir(`${i + 1} 0 obj\n${o}\nendobj\n`); });
  const xref = bytes.length;
  escribir(`xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`);
  for (const off of offsets) escribir(`${String(off).padStart(10, "0")} 00000 n \n`);
  escribir(`trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Uint8Array.from(bytes);
}
