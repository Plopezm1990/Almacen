// Hallazgos de la prueba en QA-A2 con datos reales (fases 1 a 5 de la auditoría de apariencia).
// docs/auditoria-apariencia/36_PRUEBA_QA_FASES_1_A_5.md
//
// Q1  El aviso «Subiendo…» (y «Sin sesión…») se lee: texto blanco con contraste de 4,5:1 o más, también sobre fondo blanco.
// Q2  «Reportes y rotación» no da error: el módulo del resumen de conteos busca su sitio dentro de la pantalla
//     y solo usa insertBefore con un hijo directo. Antes tomaba la cabecera y fallaba en cada cambio.
// Q3  Historial de conteos: letra de 12 px o más, plurales sin «(s)» y la tarjeta se reconoce con la fecha en español.
// Q4  Fechas en español en Conteo, Personal, Traspasos, Historial de producto y Auditoría; «5 unidades» y no «5,00 unidad».
// Q5  «Unidades totales» con punto de miles: «2.078,15».
// Q8  Menú «Más» de Órbita en el móvil: botones de 48 px (la regla general los dejaba en 44) y el número de
//     avisos se anuncia igual que en la tablet («Inventario ciego, 2 avisos»).
// Q7  Turnos: el botón «Hoy» tiene un nombre accesible que empieza por «Hoy» (WCAG 2.5.3).
// Q6  «Errores del sistema» sin nombres internos: «catalogoProv», «fichasCosto», «sincronización», claves con «::» ni códigos.
// Q9  Turnos: los días de la semana no tienen aria-label distinto de lo que se ve (axe label-content-name-mismatch).
//     La letra y el número pequeño se esconden al lector y el nombre completo va en texto solo para el lector.
// Q10 «Estado de los conteos» (Reportes) sigue los colores del diseño: en Órbita (oscuro) las cajas eran blancas
//     con el número casi blanco y la etiqueta gris (axe color-contrast).
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/qaf-hallazgos-qa-contract.mjs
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
const { JSDOM, VirtualConsole } = require('jsdom');

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
const bootstrap = leer('index-storage-bootstrap.js');
const p09 = leer('pm12-p09-historial-informes-movil-v1.js');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}

// ---------- Q1: contraste del aviso de guardado ----------
function lum(hex) {
  const c = hex.replace('#', '').match(/../g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function mezcla(hex, opacidad, fondo = 255) {
  return '#' + hex.replace('#', '').match(/../g).map((x) => Math.round(parseInt(x, 16) * opacidad + fondo * (1 - opacidad)).toString(16).padStart(2, '0')).join('');
}
const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
{
  const i = bootstrap.indexOf('function actualizarIndicador()');
  const cuerpo = bootstrap.slice(i, bootstrap.indexOf('window.actualizarIndicador = actualizarIndicador;', i));
  const op = Number((/opacity:\s*([\d.]+)/.exec(cuerpo) || [0, 1])[1]);
  const fondos = [...new Set([...cuerpo.matchAll(/el\.style\.background = "(#[0-9A-Fa-f]{6})"/g)].map((m) => m[1]))];
  const malos = fondos.map((f) => ({ f, r: +contraste('#FFFFFF', mezcla(f, op)).toFixed(2) })).filter((x) => x.r < 4.5);
  check('Q1 el aviso de guardado tiene varios fondos con texto blanco', fondos.length >= 2, fondos);
  check('Q1 texto blanco sobre cada fondo del aviso (con su transparencia, sobre blanco) ≥ 4,5:1', malos.length === 0, malos);
}

// ---------- Q2 y Q3: módulo del historial e informes de conteos ----------
async function montarP09(html, conteos) {
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${html}</body></html>`, { url: 'https://preview.test/', pretendToBeVisual: true, runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  const w = dom.window;
  const errores = [];
  w.addEventListener('error', (e) => errores.push(String(e.message || e.error)));
  w.localStorage.setItem('almacen:localActivoId', JSON.stringify('L1'));
  w.localStorage.setItem('almacen:conteos', JSON.stringify(conteos));
  try { w.eval(p09); } catch (e) { errores.push(String(e.message)); }
  await new Promise((r) => setTimeout(r, 80));
  return { w, d: w.document, errores };
}
const conteoCancelado = {
  id: 'c1', localId: 'L1', empresaId: 'E1', fecha: '2026-12-21', estado: 'CANCELADO', cancelado: true, completado: true,
  responsables: { contadoPor: 'Persona de prueba' }, cerradoEn: '2026-12-21T02:17:00Z',
  ajustesAplicados: true, ajustesAplicadosEn: '2026-12-21T02:17:00Z', ajustesCantidad: 1,
  canceladoEn: '2026-12-21T02:17:00Z', cancelacion: { canceladoEn: '2026-12-21T02:17:00Z', motivo: 'Prueba', responsable: 'Persona de prueba' },
  reversosCancelacion: [{ id: 'r1' }, { id: 'r2' }], items: [{ productoId: 'p1', conteo: 3 }]
};
{
  const html = `
    <header class="la-orbita-header"><div>Reportes y rotación</div></header>
    <main><div data-pantalla="reportes-h60">
      <div class="flex"><div>Reportes y rotación</div><button>PDF</button></div>
      <div class="ambito">últimos 90 días</div>
      <div class="zona-impresion"><div>cifras</div></div>
    </div></main>`;
  const { d, errores } = await montarP09(html, [conteoCancelado]);
  const raiz = d.querySelector('[data-pantalla="reportes-h60"]');
  const caja = d.querySelector('.pm12-p09-report');
  check('Q2 «Reportes y rotación» con el mismo título en la cabecera: sin error al añadir el resumen', errores.length === 0, errores);
  check('Q2 el resumen de conteos aparece dentro de la pantalla de Reportes', !!caja && raiz.contains(caja));
  check('Q2 el resumen va justo antes de la zona de impresión', !!caja && caja.nextElementSibling === raiz.querySelector(':scope > .zona-impresion'));
  check('Q2 la cabecera no recibe nada', !d.querySelector('header .pm12-p09-report'));
  const nota = caja ? caja.querySelector('.pm12-p09-note').textContent : '';
  check('Q3 la nota del resumen no escribe «(s)»', !/\((?:s|es)\)/.test(nota), nota);
}
{
  const html = `
    <main><div>
      <div>Historial de conteos</div>
      <div>
        <div><div class="flex"><span>Conteo del 21 dic 2026</span><span><span>Cancelado</span><button>Ver</button></span></div></div>
      </div>
    </div></main>`;
  const { d, errores } = await montarP09(html, [conteoCancelado]);
  const meta = d.querySelector('.pm12-p09-meta');
  check('Q3 la tarjeta del historial se reconoce con la fecha en español («21 dic 2026»)', !!meta && errores.length === 0, errores);
  const t = meta ? meta.textContent : '';
  check('Q3 «2 reversos» y no «2 reverso(s)»', /2 reversos/.test(t) && !/\((?:s|es)\)/.test(t), t);
  check('Q3 «1 producto» en los ajustes', /Ajustes: 1 producto(?!s)/.test(t), t);
}
{
  const tamanos = [...p09.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => +m[1]);
  check('Q3 el módulo del historial no usa letra de menos de 12 px', tamanos.length > 0 && tamanos.every((n) => n >= 12), tamanos);
}

// ---------- Q4, Q5 y Q6: fuente.js y su espejo ----------
for (const [nombre, texto] of [['fuente.js', fuente], ['espejo', espejo]]) {
  check(`Q4 ${nombre}: historial de conteos con fecha en español`, /"Conteo del ", fechaListaAP3A\(c22\.fecha\)/.test(texto));
  check(`Q4 ${nombre}: aviso de aplicación duplicada con fecha en español`, /"Conteo del ", activo\.fecha \? fechaListaAP3A\(activo\.fecha\) : "\(sin fecha\)"/.test(texto));
  check(`Q4 ${nombre}: Personal con fecha de alta en español`, /Alta: ", fechaListaAP3A\(e2\.fechaAlta\), e2\.fechaFinContrato && ` \\xB7 Fin de contrato: \$\{fechaListaAP3A\(e2\.fechaFinContrato\)\}`/.test(texto));
  check(`Q4 ${nombre}: Traspasos con «5 unidades» (cantidad sin ceros y unidad en plural)`, /milesAP3A\(cantidadTarjetaTpv\(t22\.cantidad\)\), " ", unidadAP3A\(t22\.cantidad, unidad\)\)/.test(texto));
  check(`Q4 ${nombre}: fechas de traspasos, historial de producto y auditoría en español`, (texto.match(/fechaListaAP3A\([at]22\.fecha\), " ", [at]22\.hora\)/g) || []).length === 3 && !/[^(]\b[at]22\.fecha, " ", [at]22\.hora\)/.test(texto));
  check(`Q5 ${nombre}: «Unidades totales» con punto de miles`, /createElement\("div", \{ className: "text-xl font-semibold mono mt-1" \}, milesAP3A\(fmt\(totalUnidades\)\)\)/.test(texto));
  check(`Q6 ${nombre}: «Errores del sistema» pasa cada registro por errorSistemaLegibleQAF`, /const legible = errorSistemaLegibleQAF\(e2\)/.test(texto));
  check(`Q8 ${nombre}: los botones del menú «Más» anuncian los avisos`, /className: "la-orbita-mobile-screen", "aria-current": actual \? "page" : undefined, "aria-label": pantalla\.badge \? `\$\{pantalla\.label\}, \$\{pantalla\.badge\} avisos` : undefined,/.test(texto));
  check(`Q7 ${nombre}: el botón «Hoy» de Turnos se llama «Hoy, ir a esta semana»`, /ariaLabel: "Hoy, ir a esta semana", onClick: \(\) => setInicio\(inicioSemana\(/.test(texto) && !/ariaLabel: "Ir a esta semana"/.test(texto));
  check(`Q9 ${nombre}: los días de Turnos no llevan aria-label`, !/"aria-label": `\$\{DIAS_SEMANA\[i33\]\} \$\{Number/.test(texto));
  check(`Q9 ${nombre}: el día completo va en texto para el lector y la letra se esconde`, /createElement\("span", \{ className: "text-\[12px\]", "aria-hidden": "true", style: \{ color: C2\.inkSoft \} \}, DIAS_SEMANA\[i33\]\.slice\(0, 1\)\), \/\* @__PURE__ \*\/ import_react4\.default\.createElement\("span", \{ className: "sr-only" \}, `\$\{DIAS_SEMANA\[i33\]\} `\)/.test(texto));
  check(`Q9 ${nombre}: «sin turnos» o «N turnos» en texto para el lector; el número pequeño se esconde`, /createElement\("span", \{ className: "sr-only" \}, `: \$\{n33 === 0 \? "sin turnos" : plAP3A\(n33, "turno\(s\)"\)\}`\), \/\* @__PURE__ \*\/ import_react4\.default\.createElement\("span", \{ className: "text-\[12px\] mono", "aria-hidden": "true",/.test(texto));
  check(`Q6 ${nombre}: nombre de pantalla para «catalogoProv»`, /catalogoProv: "catálogo de proveedores"/.test(texto));
}
{
  const inicioMapa = fuente.indexOf('const NOMBRES_COLECCION_AVISO_F101 = {');
  const mapa = fuente.slice(inicioMapa, fuente.indexOf('};', inicioMapa) + 2);
  const i = fuente.indexOf('\nfunction errorSistemaLegibleQAF(');
  const f = i >= 0 ? fuente.slice(i + 1, fuente.indexOf('\n}\n', i) + 2) : '';
  let legible = null;
  try { legible = new Function(`${mapa}\n${f}\nreturn errorSistemaLegibleQAF;`)(); } catch (e) { check('Q6 errorSistemaLegibleQAF se puede cargar', false, e.message); }
  if (legible) {
    const a = legible({ pantalla: 'sincronización', mensaje: 'Edición simultánea en "QA-A2::mv0nvxb0imaatx::DESC::AZUCAR NUEVO" (catalogoProv): dos dispositivos lo cambiaron a la vez sin verse — se aplicó el cambio de este dispositivo, se perdió el del otro.' });
    const b = legible({ pantalla: 'sincronización', mensaje: 'Edición simultánea en "mwz9twc2ffmgk5" (encargos): dos dispositivos lo cambiaron a la vez sin verse — se aplicó el cambio de este dispositivo, se perdió el del otro.' });
    const c = legible({ pantalla: 'sincronización', mensaje: 'Edición simultánea en "Tostada con tomate" (fichasCosto): dos dispositivos lo cambiaron a la vez sin verse.' });
    const g = legible({ pantalla: 'global', mensaje: 'Uncaught TypeError: x is undefined' });
    check('Q6 «sincronización» se muestra como «Guardado entre equipos»', a.pantalla === 'Guardado entre equipos', a);
    check('Q6 la clave con «::» se queda en su nombre: «AZUCAR NUEVO» en «catálogo de proveedores»', a.mensaje.startsWith('Edición simultánea en «AZUCAR NUEVO» (catálogo de proveedores)'), a.mensaje);
    check('Q6 un código sin nombre pasa a «un registro» y la colección se traduce', b.mensaje.startsWith('Edición simultánea en un registro (encargos)') && !/mwz9/.test(b.mensaje), b.mensaje);
    check('Q6 «fichasCosto» se traduce a «recetas y costes»', /«Tostada con tomate» \(recetas y costes\)/.test(c.mensaje), c.mensaje);
    check('Q6 un error del programa se deja igual', g.mensaje === 'Uncaught TypeError: x is undefined' && g.pantalla === 'Todo el programa', g);
  }
}

{
  // La regla general de controles usa var(--la-control-height) (44 px); la tarjeta del menú móvil fija la
  // variable en el propio botón para que esa misma regla calcule 48 px, sin pelear por especificidad.
  const css = leer('la-apariencia.css');
  const regla = css.match(/\n  \.la-orbita-mobile-module, \.la-orbita-mobile-screen, \.la-orbita-mobile-back, \.la-orbita-mobile-open-module \{([^}]*)\}/);
  check('Q8 la tarjeta del menú móvil fija --la-control-height: 48px', !!regla && /--la-control-height: 48px;/.test(regla[1]) && /min-height: 48px;/.test(regla[1]));
}
{
  // Q10: el resumen de conteos usa las variables del diseño (--c-surface, --c-ink, --c-ink-soft, --c-line),
  // con el color de antes solo como respaldo; así en Órbita la caja es oscura y el texto claro.
  const regla = (sel) => { const m = p09.match(new RegExp("'" + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "\\{([^}]*)\\}")); return m ? m[1] : ''; };
  const report = regla('.pm12-p09-report'), stat = regla('.pm12-p09-stat'), span = regla('.pm12-p09-stat span'), note = regla('.pm12-p09-note'), meta = regla('.pm12-p09-meta');
  check('Q10 la caja del resumen usa el fondo y la línea del diseño', /background:var\(--c-surface,/.test(report) && /border:1px solid var\(--c-line,/.test(report), report);
  check('Q10 cada cifra usa el fondo y el texto del diseño', /background:var\(--c-bg,/.test(stat) && /color:var\(--c-ink,/.test(stat), stat);
  check('Q10 la etiqueta de cada cifra y la nota usan el gris del diseño', /color:var\(--c-ink-soft,/.test(span) && /color:var\(--c-ink-soft,/.test(note), span + ' / ' + note);
  check('Q10 no queda el gris flojo #6B7A6E ni el blanco fijo en el resumen', !/#6B7A6E\b(?!\))/.test(span + note) && !/rgba\(255,255,255,\.52\)/.test(stat));
}
if (fallos) { console.error(`\n${fallos} comprobación(es) fallan.`); process.exit(1); }
console.log('\nTodas las comprobaciones pasan.');
