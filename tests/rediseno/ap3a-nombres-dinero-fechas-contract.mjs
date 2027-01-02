// Entrega 3A de la auditoría de apariencia: «Nombres, dinero y fechas» (AP-31, AP-32, AP-33 y AP-64).
// docs/auditoria-apariencia/06_TEXTOS_Y_GLOSARIO.md, 12_BACKLOG_PRIORIZADO.md y 22_ENTREGA_3A.md.
//
// AP-31  Cada pantalla tiene un solo nombre, en una lista que usan el menú, el título, el buscador y la barra.
// AP-32  Dinero en español: «2,50 €», «−289,84 €», «1.066,53 €».
// AP-33  Fechas: «26 dic 2026» en listas y «26/12/2026» en papeles. Semana: «21-27 dic».
// AP-64  Plurales sin paréntesis: «1 producto», «2 productos».
//
// La prueba en el navegador (las 45 pantallas sin «€2», «2026-12-26» ni «(s)») está en 22_ENTREGA_3A.md.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/ap3a-nombres-dinero-fechas-contract.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const depsDir = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
if (!depsDir) {
  console.error('CFG6_UI_DEPS no está definido: indica una carpeta con node_modules (react@18.3.1, react-dom@18.3.1 y jsdom).');
  process.exit(2);
}
const require = createRequire(join(resolve(depsDir), 'package.json'));
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'https://preview.test/', pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.localStorage = dom.window.localStorage;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const act = React.act;

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}
function extraerTexto(texto, nombre) {
  let i = texto.indexOf('\nfunction ' + nombre + '(');
  if (i < 0) i = texto.indexOf('\nasync function ' + nombre + '(');
  if (i >= 0) { const j = texto.indexOf('\n}\n', i); return { tipo: 'f', codigo: texto.slice(i + 1, j + 3) }; }
  i = texto.indexOf('\nvar ' + nombre + ' = ');
  if (i < 0) i = texto.indexOf('\nconst ' + nombre + ' = ');
  if (i < 0) return null;
  const re = /\n(?![\s}\])])/g; re.lastIndex = i + 1; const m = re.exec(texto);
  return { tipo: 'v', codigo: texto.slice(i + 1, m ? m.index + 1 : texto.length) };
}
const extraer = (texto, nombre) => extraerTexto(texto, nombre)?.codigo || null;

// ---------- montaje: cada nombre libre se carga del propio fuente.js ----------
function preparar(texto) {
  const cache = new Map();
  const import_react4 = Object.assign({ default: React }, React);
  const base = { import_react4 };
  const Icono = (n) => (props) => React.createElement('svg', { 'data-icono': n, width: props?.size || 16 });
  const GLOBALES = new Set(['window', 'document', 'navigator', 'console', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'localStorage', 'sessionStorage', 'Promise', 'Math', 'JSON', 'Date', 'Number', 'String', 'Object', 'Array', 'Set', 'Map', 'Boolean', 'Error', 'RegExp', 'Intl', 'isNaN', 'isFinite', 'parseFloat', 'parseInt', 'Symbol', 'undefined', 'NaN', 'Infinity', 'encodeURIComponent', 'decodeURIComponent', 'requestAnimationFrame', 'globalThis', 'crypto', 'fetch', 'URL', 'Blob', 'FileReader', 'Image', 'HTMLElement', 'Event', 'CustomEvent', 'queueMicrotask', 'structuredClone', 'WeakMap', 'WeakSet', 'atob', 'btoa', 'TextEncoder', 'getComputedStyle', 'performance', 'location', 'alert', 'confirm', 'prompt', 'BigInt', 'Reflect', 'Proxy', 'eval', 'arguments', 'AbortController', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'matchMedia', 'Function', 'Uint8Array', 'ArrayBuffer', 'DataView', 'TypeError', 'RangeError', '__REACT_DEVTOOLS_GLOBAL_HOOK__']);
  const scope = new Proxy(base, {
    has(t, k) { return typeof k === 'string' && !GLOBALES.has(k); },
    get(t, k) {
      if (k === Symbol.unscopables) return undefined;
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      if (cache.has(k)) return cache.get(k);
      const e = extraerTexto(texto, k);
      let valor;
      if (e && /^var \w+ = createLucideIcon\(/.test(e.codigo)) valor = Icono(k);
      else if (e) {
        valor = e.tipo === 'f'
          ? new Function('scope', `with (scope) { return (${e.codigo.trim()}); }`)(scope)
          : new Function('scope', `with (scope) { ${e.codigo}; return ${k}; }`)(scope);
      } else if (/^[A-Z]/.test(k)) valor = Icono(k);
      cache.set(k, valor);
      return valor;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
  return (nombre) => scope[nombre];
}
const cargar = preparar(fuente);
const esperar = () => new Promise((r) => setTimeout(r, 0));
const textoDe = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const botones = (raiz = document) => (raiz ? [...raiz.querySelectorAll('button')] : []);
const boton = (re, raiz = document) => botones(raiz).find((b) => re.test(textoDe(b)) || re.test(b.getAttribute('aria-label') || ''));
const esPrincipal = (b) => /accent-fill/.test(b?.getAttribute('style') || '');
const clic = async (b) => { if (!b) return; await act(async () => { b.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); }); await esperar(); };
function escribir(input, valor) {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(input, valor);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
}
function ponerMovil(esMovil) {
  window.matchMedia = (q) => ({ matches: esMovil && /max-width:\s*767px/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
}
let root = null;
async function montar(elemento) {
  if (root) await act(async () => root.unmount());
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(elemento));
  await esperar();
}
const NBSP = '\u00A0';
const inicioApp = (t) => t.indexOf('\nvar fmt = (n2) =>');

// ---------- E: las dos copias y la versión ----------
const PIEZAS = ['unidadAP3A', 'milesAP3A', 'eurAP3A', 'fechaListaAP3A', 'fechaPapelAP3A', 'semanaAP3A', 'plAP3A', 'nombrePantallaAP3A', 'NOMBRES_PANTALLA_AP3A'];
const distintas = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas existen y la copia legible es idéntica', distintas.length === 0, distintas.join(', '));
check('E2 index.html pide la versión nueva de fuente.js', /fuente\.js\?v=(ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(leer('index.html')), (leer('index.html').match(/fuente\.js\?v=[^"]*/) || [''])[0]);

// ---------- D: dinero (AP-32) ----------
const eur = cargar('eurAP3A');
if (typeof eur !== 'function') check('D0 existe eurAP3A', false);
else {
  const casos = [[2.5, '2,50 €'], [-289.84, '−289,84 €'], [1066.53, '1.066,53 €'], [1234567.8, '1.234.567,80 €'], [0, '0,00 €'], ['abc', '0,00 €'], [-0.001, '0,00 €'], ['12.5', '12,50 €'], [999.999, '1.000,00 €']];
  for (const [v, esperado] of casos) check(`D1 eur(${JSON.stringify(v)}) = «${esperado}»`, eur(v) === esperado.replace(' €', NBSP + '€'), eur(v));
}
for (const [nombre, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const app = t.slice(inicioApp(t));
  const delante = (app.match(/\\u20AC\$\{fmt\(|"\\u20AC", fmt\(|"\\u20AC" \+ fmt\(|\\u20AC", fmt\(/g) || []).length;
  check(`D2 [${nombre}] ya no se pone «€» delante de un importe`, delante === 0, `${delante} casos`);
}

// ---------- F: fechas (AP-33) ----------
const fl = cargar('fechaListaAP3A'), fp = cargar('fechaPapelAP3A'), sem = cargar('semanaAP3A');
if (typeof fl !== 'function' || typeof fp !== 'function' || typeof sem !== 'function') check('F0 existen las funciones de fecha', false);
else {
  check('F1 lista: «2026-12-26» → «26 dic 2026»', fl('2026-12-26') === '26 dic 2026', fl('2026-12-26'));
  check('F2 lista: el 1 de enero sin cero delante', fl('2027-01-01') === '1 ene 2027', fl('2027-01-01'));
  check('F3 lista: con hora, el día en Madrid', fl('2026-12-26T23:30:00Z') === '27 dic 2026', fl('2026-12-26T23:30:00Z'));
  check('F4 papel: «26/12/2026»', fp('2026-12-26') === '26/12/2026' && fp('2027-01-05') === '05/01/2027', fp('2027-01-05'));
  check('F5 sin fecha: «—»; texto raro: se deja como está', fl('') === '—' && fl(null) === '—' && fl('mañana') === 'mañana' && fp(undefined) === '—');
  check('F6 semana del mismo mes: «21-27 dic»', sem('2026-12-21', '2026-12-27') === '21-27 dic', sem('2026-12-21', '2026-12-27'));
  check('F7 semana entre meses: «29 dic - 4 ene»', sem('2026-12-29', '2027-01-04') === '29 dic - 4 ene', sem('2026-12-29', '2027-01-04'));
}

// ---------- P: plurales (AP-64) ----------
const pl = cargar('plAP3A');
if (typeof pl !== 'function') check('P0 existe plAP3A', false);
else {
  check('P1 «1 producto»', pl(1, 'producto(s)') === '1 producto', pl(1, 'producto(s)'));
  check('P2 «2 productos» y «0 productos»', pl(2, 'producto(s)') === '2 productos' && pl(0, 'producto(s)') === '0 productos');
  check('P3 concuerda todo: «3 productos ajustados»', pl(3, 'producto(s) ajustado(s)') === '3 productos ajustados' && pl(1, 'producto(s) ajustado(s)') === '1 producto ajustado');
  check('P4 sin tilde en plural: «2 albaranes», «2 aplicaciones previas»', pl(2, 'albarán(es)') === '2 albaranes' && pl(2, 'aplicación(es) previa(s)') === '2 aplicaciones previas' && pl(1, 'albarán(es)') === '1 albarán');
  check('P5 «(es)» normal: «2 locales», «1 local»', pl(2, 'local(es)') === '2 locales' && pl(1, 'local(es)') === '1 local');
  check('P6 el número se escribe en español: «1.200 productos»', pl(1200, 'producto(s)') === '1.200 productos', pl(1200, 'producto(s)'));
  check('P7 «unidad(es)»: «1 unidad», «77 unidades»', pl(1, 'unidad(es)') === '1 unidad' && pl(77, 'unidad(es)') === '77 unidades');
}
const uni = cargar('unidadAP3A');
if (typeof uni !== 'function') check('P10 existe unidadAP3A', false);
else {
  check('P10 la unidad del producto en plural: «77 unidades», «2 cajas», «1 unidad»', uni(77, 'unidad') === 'unidades' && uni(2, 'caja') === 'cajas' && uni(1, 'unidad') === 'unidad', uni(77, 'unidad'));
  check('P11 las abreviaturas no cambian: «kg», «l», «uds»', uni(5, 'kg') === 'kg' && uni(5, 'l') === 'l' && uni(5, 'uds') === 'uds' && uni(3, 'g') === 'g');
  check('P12 sin unidad: «uds» (o «ud» si es una)', uni(3, '') === 'uds' && uni(1, null) === 'ud');
}
for (const [nombre, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const app = t.slice(inicioApp(t));
  // Un «(s)» dentro del primer argumento de plAP3A está bien; «.test(s)», «Number(s)» o un comentario de licencia no son textos.
  const limpia = (l) => l.replace(/plAP3A\([^"]*"[^"]*"\)/g, '').replace(/\b(?:test|Number|String|trim)\(s\)/g, '').replace(/^\s*\*.*$/, '');
  const sueltos = app.split('\n').filter((l) => /[A-Za-z\xC0-\xFF]\((?:s|es)\)|\\x[0-9A-F]{2}\((?:s|es)\)/.test(limpia(l)));
  check(`P8 [${nombre}] ningún texto con «(s)» o «(es)» fuera de plAP3A`, sueltos.length === 0, sueltos.slice(0, 3).map((l) => l.trim().slice(0, 140)).join(' | '));
  check(`P9 [${nombre}] «77 unidad vendidas» ya no se escribe así`, !/\$\{p22\.unidad \|\| "uds"\} vendidas/.test(app) && /unidadAP3A\(p22\.unidadesVendidas, p22\.unidad\)\} vendidas/.test(app));
}

// ---------- N: nombres de pantalla (AP-31) ----------
const N = cargar('NOMBRES_PANTALLA_AP3A');
const nombre = cargar('nombrePantallaAP3A');
const GLOSARIO = { venta: 'TPV', cocina: 'Cocina', caja: 'Caja', recepcion: 'Recepción', facturas: 'Facturas de compra', devoluciones: 'Devoluciones', appcc: 'Control sanitario (APPCC)', aceite: 'Aceite de freidoras', buscar: 'Buscar', resultados: 'Resultados', locales: 'Empresas y locales', respaldos: 'Copias de seguridad', configuracion: 'Configuración', resumen_almacen: 'Hoy en el almacén' };
if (!N || typeof nombre !== 'function') check('N0 existe la lista única de nombres', false);
else {
  const mal = Object.entries(GLOSARIO).filter(([id, n]) => N[id] !== n || nombre(id) !== n);
  check('N1 la lista dice los nombres del glosario (documento 06)', mal.length === 0, mal.map(([id]) => `${id}=${N[id]}`).join(', '));
  check('N2 la lista tiene las 46 pantallas del menú', Object.keys(N).length >= 46, Object.keys(N).length);
}
for (const [nombreArchivo, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  check(`N3 [${nombreArchivo}] el menú toma el nombre de la lista`, /\]\.map\(\(item\) => \(\{ \.\.\.item, label: nombrePantallaAP3A\(item\.id\), capacidadConsulta: CAPACIDADES_CONSULTA_PANTALLA\[item\.id\] \}\)\)/.test(t));
  const areas = extraer(t, 'AREAS_ORBITA') || '';
  const otros = ['Punto de venta', 'Cocina y comandas', 'Arqueo de caja', 'Recepci\\xF3n de mercanc\\xEDa', 'Devoluciones de clientes', 'Control sanitario APPCC', 'Freidoras y aceite', 'B\\xFAsqueda global', 'Resultados por periodo', 'Locales de la empresa', 'Respaldos y puntos guardados', 'Configuraci\\xF3n del local', 'Resumen de almac\\xE9n'].filter((x) => areas.includes(`"${x}"`));
  check(`N4 [${nombreArchivo}] Órbita no usa otros nombres en sus pestañas`, otros.length === 0, otros.join(', '));
}

if (root) await act(async () => root.unmount());
if (fallos) { console.error(`\nAP3A_NOMBRES_DINERO_FECHAS=FALLA (${fallos})`); process.exit(1); }
console.log('\nAP3A_NOMBRES_DINERO_FECHAS=OK');
