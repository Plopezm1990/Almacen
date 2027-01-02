// AP-4E (plan de mejora de la apariencia, fase 4, entrega E): papel y app instalada.
//
// Hallazgos (docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md):
//  AP-43  Etiquetas: si un producto no tiene los alérgenos revisados, la etiqueta no decía nada.
//         Ahora avisa antes de imprimir y la etiqueta pone «Pregunte por los alérgenos».
//  AP-82  Ticket de 80 mm: líneas vacías («CAMARERO: —», «MESA: —», «ENTREGADO:»…) y el rótulo «EMPRESA».
//  AP-83  Ticket: textos internos («TICKET / RECIBO INTERNO», «ID operación…», «Documento interno…»).
//         Sin número fiscal: «Recibo sin validez fiscal» (decisión 8: lo revisa el gestor).
//  AP-84  Etiquetas de vitrina: precio en el color de la empresa, logo opcional y tres tamaños.
//  AP-85  Informes en papel: color de la empresa en barras y cabeceras, grises neutros en el resto.
//  AP-105 PDF del conteo: «Todo el local» y fechas como 26/12/2026.
//  AP-106 App instalada, fase 1: la barra del navegador (theme-color) con el color de la empresa.
//         El nombre y el icono por empresa son la decisión 7 del propietario (para el final).
// Prueba del plan: «PDF del ticket sin líneas vacías. Etiqueta con el color de la empresa».
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/ap4e-papel-app-runtime.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const depsDir = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
if (!depsDir) {
  console.error('CFG6_UI_DEPS no está definido: indica una carpeta con node_modules (jsdom).');
  process.exit(2);
}
const require = createRequire(join(resolve(depsDir), 'package.json'));
const { JSDOM } = require('jsdom');

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
const motorJs = leer('la-apariencia.js');
const index = leer('index.html');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 600)) : ''}`);
}
const espera = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const dec = (t) => t.replace(/\\x([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\u([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const trozo = (t, desde, hasta) => { const i = t.indexOf(desde); const j = t.indexOf(hasta, i + desde.length); return i < 0 ? '' : t.slice(i, j < 0 ? undefined : j); };

/* ------------------------------------------------------------------ V */
check('V1 index.html pide la versión ap4e del programa y del motor', /fuente\.js\?v=(qaf|q18|q19|q22|q23|q24|q31|f6e1|f6e2|f6e3|f4fix|ap(4e|5[a-e]))-/.test(index) && /la-apariencia\.js\?v=ap4e-/.test(index));

for (const [nombre, bruto] of [['fuente', fuente], ['espejo', espejo]]) {
  const t = dec(bruto);
  /* ---------------------------------------------- T · ticket de 80 mm */
  const ticket = trozo(t, 'function renderTicketVenta()', 'function renderHistorialVentasDetalle()');
  check(`T1 [${nombre}] el ticket ya no pone el rótulo «EMPRESA»`, ticket.length > 0 && !/"EMPRESA"\)/.test(ticket));
  check(`T2 [${nombre}] sin número fiscal: «Recibo sin validez fiscal»; con él, «FACTURA SIMPLIFICADA»`,
    !/TICKET \/ RECIBO INTERNO/.test(ticket) && /"FACTURA SIMPLIFICADA" : "Recibo sin validez fiscal"/.test(ticket));
  check(`T3 [${nombre}] ya no sale «Documento interno del TPV · pendiente de numeración fiscal»`, !/pendiente de numeración fiscal/.test(ticket));
  check(`T4 [${nombre}] «ID operación» solo en pantalla, no en el papel`, /className: "no-imprimir [^"]*", style: \{ color: C2\.inkSoft \} \}, `ID operación: \$\{v22\.ventaId\}`/.test(ticket) && (ticket.match(/ID operación/g) || []).length === 1);
  check(`T5 [${nombre}] camarero, mesa y zona solo si hay dato`,
    /v22\.usuario \? h3\("div", \{ className: "mt-1" \}, `CAMARERO: \$\{v22\.usuario\}`\) : null/.test(ticket)
    && /v22\.mesa \|\| v22\.zona \? h3\(/.test(ticket) && /v22\.mesa \? h3\("span", null, `MESA: \$\{v22\.mesa\}`\) : null/.test(ticket) && /v22\.zona \? h3\("span", \{ className: "text-right" \}, `ZONA: \$\{v22\.zona\}`\) : null/.test(ticket)
    && !/(usuario|mesa|zona) \|\| "—"/.test(ticket));
  check(`T6 [${nombre}] entregado y cambio solo si hay dato`,
    /hayEntregado \? h3\("div", \{ className: "flex justify-between gap-3" \}, h3\("span", null, "ENTREGADO:"\)/.test(ticket) && /hayCambio \? h3\("div", \{ className: "flex justify-between gap-3" \}, h3\("span", null, "CAMBIO:"\)/.test(ticket)
    && /const hayEntregado = entregado != null && Number\.isFinite\(entregado\);/.test(ticket) && /const hayCambio = cambioTicket != null && Number\.isFinite\(cambioTicket\);/.test(ticket)
    && !/Number\.isFinite\((entregado|cambioTicket)\) \? "—"/.test(ticket));

  /* ------------------------------------------- E · etiquetas de vitrina */
  const etiquetas = trozo(t, 'function EtiquetasCatalogo(', 'const A06_BORRADOR_TTL_MS');
  check(`E1 [${nombre}] aviso antes de imprimir si faltan alérgenos, con «Revisar»`,
    /const sinAlergenosAP4E = /.test(etiquetas) && /"data-etiquetas-sin-alergenos": ""/.test(etiquetas) && /sinAlergenosAP4E\.length === 1 \? "producto no tiene" : "productos no tienen"\} los alérgenos revisados\./.test(etiquetas) && /"Revisar"/.test(etiquetas));
  check(`E2 [${nombre}] la etiqueta dice «Pregunte por los alérgenos» si no los tiene`, (etiquetas.match(/Pregunte por los alérgenos/g) || []).length >= 2);
  check(`E3 [${nombre}] el precio va en el color de la empresa`, /color: "var\(--la-color-papel, #8C6D2A\)"/.test(etiquetas) && !/color: "#8C6D2A"/.test(etiquetas));
  check(`E4 [${nombre}] tres tamaños: 5×3, 7×4 y 10×6 cm`,
    /var TAMANOS_ETIQUETA_AP4E = \[\{ id: "5x3", ancho: 50, alto: 30, nombre: "5 × 3 cm" \}, \{ id: "7x4", ancho: 70, alto: 40, nombre: "7 × 4 cm" \}, \{ id: "10x6", ancho: 100, alto: 60, nombre: "10 × 6 cm" \}\];/.test(t)
    && /width: `\$\{tamanoAP4E\.ancho\}mm`, height: `\$\{tamanoAP4E\.alto\}mm`/.test(etiquetas) && /"aria-label": "Tamaño de la etiqueta"/.test(etiquetas));
  check(`E5 [${nombre}] logo opcional (solo si la empresa tiene logo para papel)`, /const logoEtiquetaAP4E = logoParaPapelAPAR4\(empresa\);/.test(etiquetas) && /logoEtiquetaAP4E \? .*"Poner el logo"/.test(etiquetas) && /conLogoAP4E && logoEtiquetaAP4E \?/.test(etiquetas));
  check(`E6 [${nombre}] el catálogo usa el color de la empresa, sin dorado ni beige fijos`, !/#F1E7CE|"2px solid #8C6D2A"/.test(etiquetas));

  /* ----------------------------------------------- I · informes en papel */
  const impresion = trozo(t, 'html:not(.ticket-printing) .zona-impresion thead tr', 'TPV · productos a la izquierda');
  check(`I1 [${nombre}] cabeceras de tabla en papel con el color de la empresa`, impresion.length > 0 && !/#F1E7CE/.test(impresion) && /thead th \{ background: color-mix\(in srgb, var\(--la-color-papel, #8C6D2A\) 14%, #FFFFFF\) !important;[^}]*border-bottom: 2px solid var\(--la-color-papel, #8C6D2A\) !important;/.test(impresion));
  check(`I2 [${nombre}] barras del informe en el color de la empresa, grises neutros en el resto`, (() => {
    const m = /:root, \[data-tema="oscuro"\], \[data-tema="claro"\], \.zona-impresion \{([^}]*)\}/.exec(impresion);
    const r = m ? m[1] : '';
    return /--c-accent: var\(--la-color-papel, #8C6D2A\) !important;/.test(r) && /--c-accent-soft: color-mix\(in srgb, var\(--la-color-papel, #8C6D2A\) 14%, #FFFFFF\) !important;/.test(r)
      && /--c-bg: #F6F6F5 !important;/.test(r) && /--c-line: #DEDEDC !important;/.test(r) && /--c-ink-soft: #595959 !important;/.test(r);
  })() && !/#F7F3E9|#E2DBC7|#647267/.test(impresion));
  const estilo = trozo(t, 'var ESTILO_IMPRESION_CLARO = {', '};');
  check(`I3 [${nombre}] la vista previa del papel usa los mismos colores`, /"--c-accent": "var\(--la-color-papel, #8C6D2A\)"/.test(estilo) && /"--c-bg": "#F6F6F5"/.test(estilo) && /"--c-line": "#DEDEDC"/.test(estilo) && !/#F1E7CE|#F7F3E9|#E2DBC7/.test(estilo));
  check(`I4 [${nombre}] ninguna cabecera impresa con dorado fijo`, !/borderBottom: "2px solid #9C7A34"/.test(t));

  /* --------------------------------------------------- C · PDF del conteo */
  const pdf = trozo(t, 'function generarPdfConteo(', 'var PM13_CARGO_PERMISOS_LABELS');
  check(`C1 [${nombre}] «Todo el local», como en la pantalla`, /: "Todo el local";/.test(pdf) && !/Empresa completa/.test(pdf));
  check(`C2 [${nombre}] fechas como 26/12/2026`, /\$\{fechaPapelAP3A\(conteo\.fecha\)\}/.test(pdf) && /Generado el \$\{fechaPapelAP3A\(todayISO\(\)\)\}/.test(pdf));
}

/* ------------------------------------------- M · barra del navegador */
async function nuevaPagina(conMeta = true) {
  const dom = new JSDOM(`<!doctype html><html><head>${conMeta ? '<meta name="theme-color" content="#15171B" />' : ''}</head><body><div id="root"></div></body></html>`, { url: 'https://preview.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.__empresaActivaIdParaContexto = 'EMP-A';
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  const datos = new Map();
  w.storage = { async get(k) { return datos.has(k) ? { value: datos.get(k) } : null; }, async set(k, v) { datos.set(k, v); return { value: v }; } };
  w.eval(motorJs);
  await espera(20);
  return w;
}
const barra = (w) => w.document.querySelector('meta[name="theme-color"]')?.getAttribute('content');
{
  const w = await nuevaPagina();
  const m = w.LAApariencia;
  m.aplicar({ diseno: 'claro', colores: { fondo: '#FFFFFF', tarjetas: '#FFFFFF', texto: '#1A1D21', enlaces: '#C00000', boton: '#C00000', detalle: '#DDDDDD' } }, 'empresa');
  const chrome = w.document.documentElement.style.getPropertyValue('--c-chrome').trim();
  check('M1 con colores propios, la barra del navegador toma el color de la marca', !!chrome && barra(w)?.toUpperCase() === chrome.toUpperCase(), { barra: barra(w), chrome });
  m.aplicar({ diseno: 'oliva' }, 'empresa');
  check('M2 con un diseño de la biblioteca, también cambia', /^#[0-9A-F]{6}$/i.test(barra(w) || '') && barra(w).toUpperCase() !== '#15171B', barra(w));
  m.aplicar(null);
  check('M3 sin apariencia, vuelve al color de L&A Suite', barra(w)?.toUpperCase() === '#15171B', barra(w));
}
{
  const w = await nuevaPagina(false);
  w.LAApariencia.aplicar({ diseno: 'oliva' }, 'empresa');
  check('M4 si la página no trae la etiqueta, el motor la crea', (w.document.querySelectorAll('meta[name="theme-color"]').length === 1) && /^#[0-9A-F]{6}$/i.test(barra(w) || ''));
}

console.log(`\nAP4E_PAPEL_APP=${fallos ? `FALLA (${fallos})` : 'OK'}`);
process.exit(fallos ? 1 : 0);
