// APAR-2 (auditoría de «Apariencia de la empresa», entrega 2): la ventana dice la verdad.
//
// Problemas (docs/auditoria-apariencia-empresa/02_PROBLEMAS_Y_MEJORAS.md):
//  A05  en una empresa que nunca eligió se ve Órbita, pero la ventana marcaba Oliva, y
//       «Aplicar a la empresa» sin tocar nada lo cambiaba todo;
//  A06  «Colores originales» devolvía los colores que hubiera puestos (por ejemplo, los de
//       una paleta), no los del diseño;
//  A21  el botón «Oscuro» no hacía nada;
//  A22  el mensaje de «todo bien» salía en una caja rojiza que parecía un error;
//  A23  el botón «Apariencia» salía en la pantalla de entrada, sin empresa a la que aplicarlo;
//  A32  la cabecera decía «Producción», que no dice nada al propietario;
//  A33  Sello y Ascua pedían una letra que no se cargaba.
//  (A28 quedó arreglado en la entrega 1 y lo vigila apar1-apariencia-color-contract.mjs.)
//
// Usa el motor y la ventana reales (la-apariencia.js y la-apariencia-editor.js) en jsdom.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/apar2-ventana-honesta-runtime.mjs
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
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
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
const motorJs = leer('la-apariencia.js');
const editorJs = leer('la-apariencia-editor.js');
const shellJs = leer('la-orbita-shell.js');
const hoja = leer('la-apariencia.css');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 600)) : ''}`);
}
const espera = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/* Colores de cada diseño tal como los declara la hoja de estilos. */
function bloqueCss(css, selector) {
  const i = css.indexOf(selector + ' {');
  if (i < 0) return null;
  const cuerpo = css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i));
  const t = {};
  for (const m of cuerpo.matchAll(/(--c-[a-z-]+)\s*:\s*(#[0-9A-Fa-f]{6})/g)) t[m[1]] = m[2].toUpperCase();
  return t;
}
const DISENOS = ['oliva', 'claro', 'pulso', 'patio', 'rumbo', 'sello', 'orbita', 'ascua', 'pase'];
const CAMPO_TOKEN = { fondo: '--c-bg', tarjetas: '--c-surface', texto: '--c-ink', enlaces: '--c-accent', boton: '--c-accent-fill', detalle: '--c-line' };
const deLaHoja = (d) => {
  const t = bloqueCss(hoja, `html[data-la-diseno="${d}"]`) || {};
  return Object.fromEntries(Object.entries(CAMPO_TOKEN).map(([campo, token]) => [campo, t[token] || null]));
};

function nuevaPagina() {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', { url: 'https://preview.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.eval(motorJs);
  w.eval(editorJs);
  return w;
}
// Los bloques se buscan por su marca (data-la-ed-bloque) y no por el título, que la entrega 3
// reescribió («Disenno base» pasó a «1. Estilo» y «Paleta» a «2. Color de tu marca»).
const bloqueDe = (w, id) => w.document.querySelector(`[data-la-ed-bloque="${id}"]`);
const pulsado = (w, id) => {
  const bloque = bloqueDe(w, id);
  return bloque ? [...bloque.querySelectorAll('.la-ed-opcion[aria-pressed="true"]')].map((b) => b.querySelector(':scope > span:not(.la-ed-mini)').textContent) : null;
};
const opcion = (w, id, nombre) => {
  const bloque = bloqueDe(w, id);
  return bloque && [...bloque.querySelectorAll('.la-ed-opcion')].find((b) => b.querySelector(':scope > span:not(.la-ed-mini)').textContent === nombre);
};
const botonAplicar = (w) => w.document.querySelector('[data-la-ed-accion="aplicar"]');
const valorCampo = (w, campo) => w.document.getElementById('la-ed-' + campo)?.value?.toUpperCase();
const TITULO_DISENO = 'estilo';
const BLOQUE_PALETA = 'paleta';

/* -------------------------------------------- A06 colores de cada diseño */
{
  const w = nuevaPagina();
  const M = w.LAApariencia;
  const distintos = DISENOS.filter((d) => JSON.stringify(M.coloresDe({ diseno: d })) !== JSON.stringify(deLaHoja(d)));
  check('A06a «Colores originales» de cada diseño son los de su hoja de estilos', distintos.length === 0, distintos.map((d) => `${d}: ${JSON.stringify(M.coloresDe({ diseno: d }))} ≠ ${JSON.stringify(deLaHoja(d))}`));
  M.aplicar({ diseno: 'orbita', paleta: 'granada' }, 'empresa');
  const conPaleta = DISENOS.filter((d) => JSON.stringify(M.coloresDe({ diseno: d })) !== JSON.stringify(deLaHoja(d)));
  check('A06b no cambian aunque haya una paleta puesta', conPaleta.length === 0, conPaleta.map((d) => `${d}: ${JSON.stringify(M.coloresDe({ diseno: d }))}`));
  check('A06c leer los colores no cambia el diseño que se ve', w.document.documentElement.getAttribute('data-la-diseno') === 'orbita' && w.document.documentElement.getAttribute('data-la-paleta') === 'granada');
}

/* ------------------------------------- A05 la ventana marca lo que se ve */
{
  const w = nuevaPagina();
  const M = w.LAApariencia;
  M.aplicar({ diseno: 'orbita' }, 'base'); // la empresa nunca eligió: se ve Órbita
  await M.abrirEditor();
  await espera(5);
  check('A05a sin nada guardado, la ventana marca el diseño que se ve (Órbita)', JSON.stringify(pulsado(w, TITULO_DISENO)) === '["Órbita"]', pulsado(w, TITULO_DISENO));
  check('A05b «Usar en toda la empresa» (antes «Aplicar a la empresa») está apagado mientras no hay cambios', botonAplicar(w)?.disabled === true);
  opcion(w, TITULO_DISENO, 'Oliva')?.click();
  check('A05c al elegir otro diseño se enciende', botonAplicar(w)?.disabled === false);
  opcion(w, TITULO_DISENO, 'Órbita')?.click();
  check('A05d al volver a lo que se ve se apaga otra vez', botonAplicar(w)?.disabled === true);
}

/* ---------------------- A06 en la ventana: tras probar una paleta, Claro */
{
  const w = nuevaPagina();
  const M = w.LAApariencia;
  M.aplicar({ diseno: 'orbita', paleta: 'granada' }, 'empresa');
  await M.abrirEditor();
  await espera(5);
  check('A05e con una paleta puesta, la ventana marca esa paleta', JSON.stringify(pulsado(w, BLOQUE_PALETA)) === '["Granada"]', pulsado(w, BLOQUE_PALETA));
  opcion(w, TITULO_DISENO, 'Claro')?.click();
  opcion(w, BLOQUE_PALETA, 'Colores originales')?.click();
  const claro = deLaHoja('claro');
  const vistos = Object.fromEntries(Object.keys(CAMPO_TOKEN).map((k) => [k, valorCampo(w, k)]));
  check('A06d Claro + «Colores originales» muestra los colores de Claro', JSON.stringify(vistos) === JSON.stringify(claro), { vistos, claro });
}

/* ------------------------------------------ A22 el «todo bien» es verde */
{
  const w = nuevaPagina();
  await w.LAApariencia.abrirEditor();
  await espera(5);
  const css = w.document.getElementById('la-ed-estilos')?.textContent || '';
  const regla = css.match(/\.la-ed-mensaje\.ok\{([^}]*)\}/);
  check('A22a el mensaje de «todo bien» usa el verde fijo de la ventana', Boolean(regla) && /background:var\(--c-green-soft\)/.test(regla[1]) && /color:var\(--c-green\)/.test(regla[1]) && !/accent/.test(regla[1]), regla && regla[1]);
  check('A22b lleva una marca ✓ delante', /\.la-ed-mensaje\.ok::before\{content:"\\2713 "/.test(css));
  const fondo = css.match(/--c-green-soft:(#[0-9A-Fa-f]{6})/), tinta = css.match(/--c-green:(#[0-9A-Fa-f]{6})/);
  check('A22c el verde de la ventana es #17663A sobre #E5F4EB', fondo?.[1].toUpperCase() === '#E5F4EB' && tinta?.[1].toUpperCase() === '#17663A');
  const ok = w.document.querySelector('.la-ed-mensaje.ok');
  check('A22d con colores que se leen, la ventana muestra ese mensaje verde', Boolean(ok));
}

/* -------------------------------- A23 sin empresa no hay botón Apariencia */
{
  const w = nuevaPagina();
  await espera(5);
  const lanzador = w.document.getElementById('la-ed-lanzador');
  check('A23a en la pantalla de entrada (sin empresa) el botón Apariencia no se ve', !lanzador || lanzador.hidden === true);
  w.__empresaActivaIdParaContexto = 'empresa-prueba';
  w.dispatchEvent(new w.CustomEvent('la-apariencia:contexto-cambiado'));
  await espera(5);
  const tras = w.document.getElementById('la-ed-lanzador');
  check('A23b dentro de una empresa sí aparece', Boolean(tras) && tras.hidden === false);
  w.__empresaActivaIdParaContexto = '';
  w.dispatchEvent(new w.CustomEvent('la-apariencia:contexto-cambiado'));
  await espera(5);
  check('A23c al salir de la empresa vuelve a ocultarse', w.document.getElementById('la-ed-lanzador')?.hidden === true);
}

/* ---------------------------------------- A21 sin botón «Oscuro» que no hace nada */
for (const [nombre, src] of [['fuente.js', fuente], ['su copia legible', espejo]]) {
  check(`A21 ${nombre}: no queda el botón Oscuro/Claro`, !/function BotonTema\b/.test(src) && !/\bBotonTema\b/.test(src) && !src.includes('\\u{1F319} Oscuro'));
}

/* ---------------------------------------------- A32 sin etiqueta «Producción» */
check('A32a la cabecera ya no escribe «Producción»', !/["']Producci(ó|\\u00f3|\\u00F3)n["']/.test(shellJs));
check('A32b la etiqueta solo se ve en pruebas (QA)', /qa\.hidden\s*=\s*!esQa/.test(shellJs));
check('A32c una etiqueta oculta no se pinta aunque el estilo diga otra cosa', /\[data-la-orbita-qa\]\[hidden\]\s*\{\s*display:\s*none\s*!important/.test(hoja));

/* -------------------------------------------- A33 la letra de Sello y Ascua */
{
  const cara = hoja.match(/@font-face\s*\{[^}]*font-family:\s*"Source Serif 4";[^}]*src:\s*url\("([^"]+)"\)[^}]*\}/);
  check('A33a la letra «Source Serif 4» que piden Sello y Ascua se carga con el programa', Boolean(cara) && existsSync(join(REPO, cara[1])), cara && cara[1]);
  check('A33b su licencia viaja con ella', existsSync(join(REPO, 'recursos-orbita/source-serif-4-OFL.txt')));
  const usan = ['sello', 'ascua'].filter((d) => /--la-display:\s*"Source Serif 4"/.test(hoja.slice(hoja.indexOf(`html[data-la-diseno="${d}"] {`), hoja.indexOf('}', hoja.indexOf(`html[data-la-diseno="${d}"] {`)))));
  check('A33c Sello y Ascua la siguen usando para los títulos', usan.length === 2, usan);
}

console.log(fallos ? `\n${fallos} comprobación(es) fallan.` : '\nTodo correcto.');
process.exit(fallos ? 1 : 0);
