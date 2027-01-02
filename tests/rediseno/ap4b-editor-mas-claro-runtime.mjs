// AP-4B (plan de mejora de la apariencia, fase 4, entrega B): editor más claro.
//
// Hallazgos (docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md):
//  AP-40  con #C00000 como color de detalle, la ventana decía «Todo se lee bien». El aviso solo
//         miraba el contraste de los colores ya corregidos. Ahora avisa: «Tu color se parece al rojo
//         de los errores. Prueba uno más oscuro o más azul.» con el botón «Usar el parecido».
//  AP-41  los 9 diseños eran solo un nombre: ahora cada uno lleva una miniatura de 120 × 72 px con
//         su menú, una tarjeta y un botón, en sus colores.
//  AP-77  el botón «Apariencia» salía a todos. Ahora solo a quien puede cambiarla.
//  AP-78  en el móvil la vista previa ocupaba 212 px y había tres botones abajo. Ahora la vista
//         previa se pliega a 120 px, «Usar en toda la empresa» queda fijo y el resto va en «⋯».
//
// Usa el motor, la ventana y el marco reales en jsdom.
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/ap4b-editor-mas-claro-runtime.mjs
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
const editorJs = leer('la-apariencia-editor.js');
const shellJs = leer('la-orbita-shell.js');
const hoja = leer('la-apariencia.css');
const index = leer('index.html');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 600)) : ''}`);
}
const espera = (ms = 0) => new Promise((r) => setTimeout(r, ms));

function servidor(puede) {
  return {
    async rpc(nombre) {
      if (nombre === 'abc_apariencia_leer') return { data: { ok: true, existe: false, puede_aplicar: puede }, error: null };
      return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.' + nombre } };
    }
  };
}
function nuevaPagina({ puede = undefined, conEditor = true } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', { url: 'https://preview.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.__empresaActivaIdParaContexto = 'EMP-A';
  w.__empresaActivaNombreParaApariencia = 'Café Demo';
  if (puede !== undefined) { w.__nubeActiva = true; w.__nubeCliente = servidor(puede); }
  const datos = new Map();
  w.storage = { async get(k) { return datos.has(k) ? { value: datos.get(k) } : null; }, async set(k, v) { datos.set(k, v); return { value: v }; } };
  w.eval(motorJs);
  if (conEditor) w.eval(editorJs);
  return w;
}
const q = (w, s) => w.document.querySelector(s);
const qa = (w, s) => [...w.document.querySelectorAll(s)];
const rgb = (hex) => `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;
const AVISO = 'Tu color se parece al rojo de los errores. Prueba uno más oscuro o más azul.';

/* --------------------------------------------------------------- E */
check('E1 index.html pide la versión ap4b del motor, la ventana y el marco',
  /la-apariencia\.js\?v=ap(4[b-e]|5[a-e])-/.test(index) && /la-apariencia-editor\.js\?v=ap(4[b-e]|5[a-e])-/.test(index) && /la-orbita-shell\.js\?v=ap(4[b-e]|5[a-e])-/.test(index) && /fuente\.js\?v=(qaf|q18|q19|q22|q23|q24|q31|f6e1|f6e2|f6e3|f4fix|ap(4[b-e]|5[a-e]))-/.test(index));

/* ------------------------------------------------------------ AP-40 */
{
  const w = nuevaPagina();
  const m = w.LAApariencia;
  const fn = m.parecidosAlRojoDeError;
  check('A1 el motor sabe qué colores se parecen al rojo de los errores', typeof fn === 'function');
  if (typeof fn === 'function') {
    const base = m.coloresDe({ diseno: 'claro' });
    const conRojo = Object.assign({}, base, { detalle: '#C00000' });
    const r = fn(conRojo);
    const det = r.find((x) => x.campo === 'detalle');
    check('A2 #C00000 como detalle se parece al rojo de los errores', !!det && det.color === '#C00000', r);
    for (const c of ['#B22222', '#E53935', '#D32F2F']) check(`A3 ${c} también se parece`, fn(Object.assign({}, base, { detalle: c })).some((x) => x.campo === 'detalle'));
    for (const c of ['#7A1F2B', '#1F4E8C', '#17663A', '#C2410C', '#8B0000']) check(`A4 ${c} no se confunde con el rojo de los errores`, !fn(Object.assign({}, base, { detalle: c })).some((x) => x.campo === 'detalle'));
    check('A5 los colores de cada diseño no avisan', m.DISENOS.every((d) => fn(m.coloresDe({ diseno: d.id })).length === 0), m.DISENOS.map((d) => [d.id, fn(m.coloresDe({ diseno: d.id }))]).filter((x) => x[1].length));
    if (det) {
      check('A6 propone un color parecido que ya no se confunde', /^#[0-9A-F]{6}$/.test(det.sugerido) && !fn(Object.assign({}, base, { detalle: det.sugerido })).length, det);
      check('A7 el botón y los enlaces también se revisan', fn(Object.assign({}, base, { boton: '#C00000' })).some((x) => x.campo === 'boton') && fn(Object.assign({}, base, { enlaces: '#C00000' })).some((x) => x.campo === 'enlaces'));
    }
  }

  await m.abrirEditor(); await espera(20);
  const campo = q(w, '#la-ed-detalle');
  campo.value = '#C00000';
  campo.dispatchEvent(new w.Event('change', { bubbles: true }));
  await espera();
  const notas = () => (q(w, '[data-la-ed-parecido]')?.textContent || '');
  const textoVentana = () => (q(w, '.la-ed')?.textContent || '').replace(/\s+/g, ' ');
  check('A8 elegir #C00000 enseña el aviso', notas().includes(AVISO), notas());
  check('A9 y ya no dice «Todo se lee bien»', !textoVentana().includes('Todo se lee bien.'));
  const usar = [...(q(w, '[data-la-ed-parecido]')?.querySelectorAll('button') || [])].find((b) => b.textContent.trim() === 'Usar el parecido');
  check('A10 con el botón «Usar el parecido»', !!usar);
  if (usar) {
    usar.click(); await espera();
    check('A11 al pulsarlo, el detalle cambia al color propuesto y el aviso se va', q(w, '#la-ed-detalle').value.toUpperCase() !== '#C00000' && !q(w, '[data-la-ed-parecido]'), q(w, '#la-ed-detalle').value);
    check('A12 y vuelve el «Todo se lee bien»', textoVentana().includes('Todo se lee bien.'));
  }
}

/* ------------------------------------------------------------ AP-41 */
{
  const w = nuevaPagina();
  const m = w.LAApariencia;
  await m.abrirEditor(); await espera(20);
  const opciones = qa(w, '[data-la-ed-bloque="estilo"] .la-ed-opcion');
  const minis = opciones.map((o) => o.querySelector('.la-ed-mini'));
  check('B1 nueve miniaturas, una por diseño', opciones.length === 9 && minis.every(Boolean), minis.filter(Boolean).length);
  check('B2 la miniatura no se lee en voz alta (el nombre ya lo dice)', minis.every((x) => x && x.getAttribute('aria-hidden') === 'true'));
  check('B3 cada miniatura tiene menú, tarjeta y botón', minis.every((x) => x && x.querySelector('.mini-menu') && x.querySelector('.mini-tarjeta') && x.querySelector('.mini-boton')));
  const editorCss = (editorJs.match(/var CSS = \[([\s\S]*?)\]\.join/) || ['', ''])[1];
  check('B4 mide 120 × 72 px', /\.la-ed-mini\{[^}]*width:120px[^}]*height:72px/.test(editorCss));
  const ok = opciones.every((o) => {
    const id = o.getAttribute('data-la-ed-id');
    const r = m.resolverColores(m.coloresDe({ diseno: id }));
    const mini = o.querySelector('.la-ed-mini');
    return mini && mini.style.backgroundColor === rgb(r.fondo) && mini.querySelector('.mini-menu').style.backgroundColor === rgb(r.chrome)
      && mini.querySelector('.mini-tarjeta').style.backgroundColor === rgb(r.tarjetas) && mini.querySelector('.mini-boton').style.backgroundColor === rgb(r.boton);
  });
  check('B5 cada miniatura usa los colores de su diseño (fondo, menú, tarjeta y botón)', ok);
}

/* ------------------------------------------------------------ AP-77 */
{
  const w = nuevaPagina({ puede: false });
  await w.LAApariencia.resolver(); await espera(10);
  check('C1 el motor dice si se puede cambiar', typeof w.LAApariencia.puedeCambiar === 'function' && w.LAApariencia.puedeCambiar() === false);
  check('C2 sin permiso, la página lo marca', w.document.documentElement.getAttribute('data-la-apariencia-cambia') === 'no');
  check('C3 sin permiso, el botón flotante «Apariencia» no sale', q(w, '#la-ed-lanzador')?.hidden === true);
}
{
  const w = nuevaPagina({ puede: true });
  await w.LAApariencia.resolver(); await espera(10);
  check('C4 con permiso, se puede cambiar y sale el botón', w.LAApariencia.puedeCambiar() === true && w.document.documentElement.getAttribute('data-la-apariencia-cambia') === 'si' && q(w, '#la-ed-lanzador')?.hidden === false);
}
{
  const w = nuevaPagina();
  await w.LAApariencia.resolver(); await espera(10);
  check('C5 sin servidor (todo en este equipo), se puede cambiar', w.LAApariencia.puedeCambiar() === true);
}
check('C6 la hoja esconde el botón de la cabecera a quien no puede cambiarla',
  /html\[data-la-apariencia-cambia="no"\] \[data-la-orbita-appearance\][^{]*\{[^}]*display:\s*none/.test(hoja));
check('C7 el marco no ofrece «Apariencia» en el menú de la cuenta ni en el buscador a quien no puede',
  /puedeCambiarAparienciaAP4B\(\)/.test(shellJs) && (shellJs.match(/puedeCambiarAparienciaAP4B\(\)/g) || []).length >= 2);
for (const [n, t] of [['fuente', fuente], ['espejo', espejo]]) {
  check(`C8 [${n}] el menú del programa tampoco lo ofrece a quien no puede`,
    (t.match(/window\.LAApariencia\?\.puedeCambiar\?\.\(\) !== false/g) || []).length >= 2);
}

/* ------------------------------------------------------------ AP-78 */
{
  const editorCss = (editorJs.match(/var CSS = \[([\s\S]*?)\]\.join/) || ['', ''])[1];
  check('D1 en el móvil, la vista previa se pliega a 120 px', /@media\(max-width:860px\)\{[^\n]*\.la-ed-col-previa\{[^}]*max-height:120px/.test(editorCss));
  check('D2 en el móvil, lo secundario se esconde hasta pulsar «⋯»', /@media\(max-width:860px\)\{[^\n]*\.la-ed-secundarias\{display:none\}[^\n]*\.la-ed-secundarias\.abierta\{display:flex/.test(editorCss));
  check('D3 en pantalla ancha, «⋯» no sale', /\.la-ed-mas\{display:none\}/.test(editorCss) && /@media\(max-width:860px\)\{[^\n]*\.la-ed-mas\{display:inline-flex/.test(editorCss));
  const w = nuevaPagina();
  await w.LAApariencia.abrirEditor(); await espera(20);
  const pie = q(w, '.la-ed footer');
  const mas = q(w, '[data-la-ed-accion="mas"]');
  const sec = q(w, '.la-ed-secundarias');
  check('D4 hay un botón «⋯» con nombre para el lector de pantalla', !!mas && mas.textContent.trim() === '⋯' && mas.getAttribute('aria-label') === 'Más acciones' && mas.getAttribute('aria-expanded') === 'false');
  check('D5 «Probar en el programa» y «Volver a la apariencia anterior» van dentro de «⋯»', !!sec && !!sec.querySelector('[data-la-ed-accion="probar"]') && !!sec.querySelector('[data-la-ed-accion="restaurar"]'));
  check('D6 «Usar en toda la empresa» queda fuera, siempre a la vista', q(w, '[data-la-ed-accion="aplicar"]')?.parentElement === pie);
  if (mas && sec) {
    mas.click(); await espera();
    check('D7 al pulsar «⋯» se abre', mas.getAttribute('aria-expanded') === 'true' && sec.classList.contains('abierta') && mas.getAttribute('aria-controls') === sec.id);
    mas.click(); await espera();
    check('D8 y al pulsar otra vez se cierra', mas.getAttribute('aria-expanded') === 'false' && !sec.classList.contains('abierta'));
  }
}

console.log(`\nAP4B_EDITOR_MAS_CLARO=${fallos ? `FALLA (${fallos})` : 'OK'}`);
process.exit(fallos ? 1 : 0);
