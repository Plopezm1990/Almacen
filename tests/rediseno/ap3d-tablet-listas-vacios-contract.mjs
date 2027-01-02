// Entrega 3D de la auditoría de apariencia: «Tablet, listas y vacíos» (AP-36, AP-73, AP-74, AP-75,
// AP-101, AP-102 y AP-103). docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md y 25_ENTREGA_3D.md.
//
// AP-36  Tablet en vertical (768-1199 px): el menú se pliega a 88 px, con el icono y el nombre debajo.
// AP-73  Dos cifras por fila en Saldo de almacén, Turnos y Estacionalidad. En Turnos, los días sin turno
//        caben en una línea.
// AP-74  Turnos: una línea «‹ 21-27 dic ›» y «Hoy»; debajo, una tira con los 7 días.
// AP-75  Pantallas vacías con la misma pieza (Empty): qué es, para qué sirve y un botón. Turnos:
//        «Añade empleados para hacer el cuadrante» + «Ir a Personal».
// AP-101 Encargos: los dos enlaces separados 16 px y ocultos si su lista está vacía.
// AP-102 Reconciliación: el nombre del producto puede ocupar dos líneas.
// AP-103 Auditoría: primero el título; después «Ves los últimos registros.» y «Cargar todos».
//
// La medida en el navegador (menú de 88 px en los 9 diseños a 820 px, semana entera en Turnos a 320 y
// 390 px) está en 25_ENTREGA_3D.md.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/ap3d-tablet-listas-vacios-contract.mjs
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
// Quita los escapes del paquete («\xE9», «\u2014») para buscar el texto como se lee en pantalla.
const dec = (t) => t.replace(/\\x([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\u([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

const css = leer('la-apariencia.css');

// ---------- E: las dos copias y la versión ----------
const PIEZAS = ['Turnos', 'Empty', 'Encargos', 'Recepcion', 'MapaAlmacen', 'Auditoria', 'AuditoriaPaginacion', 'AuditoriaContenido', 'DiagnosticoStock', 'Estacionalidad'];
const distintas = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas existen y la copia legible es idéntica', distintas.length === 0, distintas.join(', '));
check('E2 index.html pide la versión nueva de fuente.js y de la-apariencia.css', /fuente\.js\?v=(ap3d-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(leer('index.html')) && /la-apariencia\.css\?v=(ap3d-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101)/.test(leer('index.html')), (leer('index.html').match(/fuente\.js\?v=[^"]*/) || [''])[0]);

const app = dec(fuente.slice(inicioApp(fuente)));

// ---------- M: AP-36, el menú de la tablet ----------
const iM = css.indexOf('/* AP-3D (AP-36)');
const bloqueMenu = iM >= 0 ? css.slice(iM, css.indexOf('\n}\n', iM) + 3) : '';
check('M1 hay un bloque para la tablet en vertical (768-1199 px)', /@media \(min-width: 768px\) and \(max-width: 1199px\)/.test(bloqueMenu), bloqueMenu.slice(0, 120));
// AP-5D: con las capas, varias de estas reglas ya no necesitan !important (la cascada se comprobó en Chromium)
check('M2 el marco reserva 88 px para el menú, también si estaba plegado', /\.la-orbita-shell:has\(> aside\.la-orbita-sidebar\)\s*\{\s*--la-shell-width: 88px(?: !important)?;/.test(bloqueMenu));
check('M3 el menú mide 88 px, salvo el panel que se abre encima', /aside\.la-orbita-sidebar:not\(\[data-la-panel-tablet="true"\]\)\s*\{[^}]*width: 88px(?: !important)?/.test(bloqueMenu));
check('M4 cada entrada pone el icono arriba y el nombre debajo', /\[data-la-orbita-nav-item\][^{]*\{[^}]*flex-direction: column/.test(bloqueMenu) && /\.la-orbita-espacios-module-main[^{]*\{[^}]*flex-direction: column/.test(bloqueMenu));
check('M5 el nombre se ve (aunque el menú estuviera plegado), a 12 px y en varias líneas', /\.la-shell-label[^{]*\{[^}]*display: block(?: !important)?;[^}]*font-size: (?:12px|var\(--t-1\))(?: !important)?;[^}]*white-space: normal(?: !important)?/.test(bloqueMenu) && /\.la-orbita-espacios-label[^{]*\{[^}]*display: block(?: !important)?;[^}]*font-size: (?:12px|var\(--t-1\))/.test(bloqueMenu));
check('M6 la marca, los títulos de grupo y el botón de plegar no ocupan sitio en la franja de 88 px', /:not\(\.la-orbita-espacios-sidebar\) > div:first-child[^{]*\{\s*display: none(?: !important)?/.test(bloqueMenu) && /\.la-orbita-sidebar-title, \[data-la-orbita-sidebar-title\], \.la-orbita-zone-label/.test(bloqueMenu));
check('M7 el contador de cada entrada va en la esquina, sin empujar el nombre', /\.la-claro-cuenta, \.ml-auto[^{]*\{[^}]*position: absolute/.test(bloqueMenu));

// ---------- D: AP-73, dos cifras por fila ----------
check('D1 Saldo de almacén pone sus cifras en una rejilla de dos', /vista === "saldo" && \/\* @__PURE__ \*\/ import_react4\.default\.createElement\("div", \{ className: "grid grid-cols-3 gap-3 mb-4 la-dos-cifras-ap3d" \}/.test(fuente));
check('D2 Estacionalidad pone dos meses por fila', /createElement\("div", \{ className: "grid grid-cols-2 gap-2 la-dos-cifras-ap3d" \}, filas\.map/.test(fuente));
check('D3 en el móvil la rejilla es de dos columnas y gana a la regla de una columna', /\.grid\.la-dos-cifras-ap3d\s*\{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important;/.test(css));

// ---------- T: AP-73/74/75 en Turnos ----------
const Turnos = cargar('Turnos');
let irA = [];
await montar(React.createElement(Turnos, { empleados: [], turnos: [], addTurno() {}, updateTurno() {}, deleteTurno() {}, copiarSemana: () => 0, setTab: (t) => irA.push(t) }));
const vacioT = document.querySelector('.la-ui-empty');
check('T1 sin empleados: «Añade empleados para hacer el cuadrante» con su para qué', /Añade empleados para hacer el cuadrante/.test(textoDe(vacioT)) && !!vacioT?.querySelector('.la-ui-empty-detalle'), textoDe(vacioT));
await clic(boton(/^Ir a Personal$/, vacioT));
check('T2 el botón «Ir a Personal» lleva a Personal', irA.join() === 'personal', irA);

await montar(React.createElement(Turnos, { empleados: [{ id: 'e1', nombre: 'Ana', activo: true, horasSemanales: 20 }], turnos: [], addTurno() {}, updateTurno() {}, deleteTurno() {}, copiarSemana: () => 0, setTab() {} }));
const nav = document.querySelector('[data-turnos-nav-ap3d]');
check('T3 la semana va en una línea: «‹», las fechas, «›» y «Hoy»', !!nav && /flex-nowrap/.test(nav.className) && botones(nav).map(textoDe).join('|') === '‹|›|Hoy', nav ? botones(nav).map(textoDe).join('|') : 'sin barra');
check('T4 las flechas dicen lo que hacen a quien no ve', !!boton(/^Semana anterior$/, nav) && !!boton(/^Semana siguiente$/, nav) && !!boton(/^Hoy, ir a esta semana$/, nav));
check('T5 ya no salen «← Semana anterior», «Siguiente →» ni «Esta semana»', !/← Semana anterior|Siguiente →|Esta semana/.test(textoDe(document.body)));
const tira = document.querySelector('[data-turnos-tira-ap3d]');
check('T6 debajo, una tira con los 7 días', !!tira && tira.querySelectorAll('button').length === 7, tira ? tira.querySelectorAll('button').length : 'sin tira');
check('T6b la tira es de 7 columnas también en el móvil (gana a la regla de una columna)', /la-tira-dias-ap3d/.test(tira?.className || '') && /\.grid\.la-tira-dias-ap3d\s*\{\s*grid-template-columns: repeat\(7, minmax\(0, 1fr\)\) !important;/.test(css) && /\.grid\.la-tira-dias-ap3d > button \{ min-width: 0 !important; \}/.test(css));
const vacios = [...document.querySelectorAll('[data-dia-vacio-ap3d]')];
check('T7 los días sin turno caben en una línea (día, «Sin turnos» y +)', vacios.length === 7 && vacios.every((d) => /flex items-center/.test(d.className) && /Sin turnos/.test(textoDe(d)) && d.querySelectorAll('button').length === 1), vacios.length);
check('T8 las horas de la semana, dos personas por fila', /createElement\("div", \{ className: "grid grid-cols-2 gap-2 la-dos-cifras-ap3d" \}, activos\.map/.test(fuente));

// ---------- V: AP-75, las demás pantallas vacías ----------
function vacio(texto) {
  const i = app.indexOf(`createElement(Empty, { text: "${texto}"`);
  if (i < 0) return null;
  return app.slice(i, app.indexOf('})', i) + 2);
}
const VACIOS = [
  ['Encargos', 'No hay encargos pendientes.', /accion: \{ label: "Nuevo encargo", onClick: nuevo \}/],
  ['Recepción', 'No hay pedidos pendientes de recibir.', /accion: setTab \? \{ label: "Ir a Pedidos", onClick: \(\) => setTab\("pedidos"\) \} : null/],
  ['Mapa', 'Todavía no has asignado ninguna zona a tus productos.', /accion: setTab \? \{ label: "Ir a Productos", onClick: \(\) => setTab\("productos"\) \} : null/],
];
for (const [pantalla, texto, re] of VACIOS) {
  const v = vacio(texto);
  check(`V ${pantalla}: dice qué es, para qué sirve y da un botón`, !!v && /detalle: "[^"]{30,}"/.test(v) && re.test(v), v || 'no está');
}
check('V Recetas ya tenía su paso siguiente', /createElement\(Empty, \{ text: "Todavía no has creado ninguna receta\.", detalle: "[^"]+", accion: \{ label: "Nueva receta"/.test(app));
for (const [comp, re] of [['Turnos', /createElement\(\s*Turnos,\s*\{[^}]*setTab: cambiarTabPM15,/], ['Recepcion', /createElement\(Recepcion, \{[^}]*setTab: cambiarTabPM15,/], ['MapaAlmacen', /createElement\(MapaAlmacen, \{[^}]*setTab: cambiarTabPM15,/]]) {
  check(`V la pantalla ${comp} recibe cómo ir a otra pantalla`, re.test(fuente));
}
check('V la función que cambia de pantalla existe con ese nombre', /\n  function cambiarTabPM15\(nuevaTab\) \{/.test(fuente) && !/setTab: cambiarTabPM[,\s]/.test(fuente));

// ---------- E: AP-101, enlaces de Encargos ----------
check('L1 «Ver encargos entregados» solo sale si hay alguno', /entregados\.length > 0 && \/\* @__PURE__ \*\/ import_react4\.default\.createElement\("button", \{ onClick: \(\) => setVerEntregados/.test(fuente));
check('L2 «Ver historial» solo sale si hay alguno', /historial\.length > 0 && \/\* @__PURE__ \*\/ import_react4\.default\.createElement\("button", \{ onClick: \(\) => setVerHistorial/.test(fuente));
check('L3 los dos enlaces van separados 16 px', /className: "la-enlaces-encargos-ap3d flex flex-wrap gap-4 mt-4 mb-2"/.test(fuente) && !/className: "text-\[12px\] font-medium mt-[24] mb-2"/.test(extraer(fuente, 'Encargos') || ''));

// ---------- R: AP-102, nombre de producto en Reconciliación ----------
check('R1 en Reconciliación el nombre del producto puede ocupar dos líneas', /text-\[14px\] font-medium la-dos-lineas-ap3d" \}, d2\.nombre\)/.test(fuente) && !/text-\[14px\] font-medium truncate" \}, d2\.nombre\)/.test(fuente));
check('R2 la clase corta a la tercera línea, no a la primera', /\.la-dos-lineas-ap3d\s*\{[^}]*-webkit-line-clamp: 2;[^}]*overflow-wrap: anywhere/.test(css));

// ---------- P: AP-103, Respaldos (el título ya iba primero; a 390 px el botón «Guardar copia» se salía) ----------
check('P1 Respaldos: el texto y «Guardar copia» pasan a dos líneas si no caben', /createElement\("div", \{ className: "flex items-center justify-between gap-3 flex-wrap" \}, \/\* @__PURE__ \*\/ import_react4\.default\.createElement\("div", \{ className: "flex-1 min-w-\[200px\]" \}, \/\* @__PURE__ \*\/ import_react4\.default\.createElement\("div", \{ className: "font-semibold text-\[14px\]" \}, "Crear copia de seguridad ahora"\)/.test(fuente));

// ---------- A: AP-103, Auditoría ----------
const Aud = cargar('Auditoria');
window.__nubeActiva = true;
await montar(React.createElement(Aud, { auditoria: [], cargarPaginaAuditoria() {}, auditoriaDesdeServidor: false, auditoriaHayMas: false, auditoriaCargando: false, auditoriaError: '' }));
const textoA = textoDe(document.body);
check('A1 en Auditoría sale primero el título', textoA.indexOf('Auditoría') === 0, textoA.slice(0, 60));
check('A2 el aviso dice «Ves los últimos registros.» y el botón «Cargar todos»', textoA.indexOf('Ves los últimos registros.') > textoA.indexOf('Auditoría') && !!boton(/^Cargar todos$/), textoA.slice(0, 160));
await montar(React.createElement(Aud, { auditoria: [], cargarPaginaAuditoria() {}, auditoriaDesdeServidor: true, auditoriaHayMas: true, auditoriaCargando: false, auditoriaError: '' }));
check('A3 con una parte cargada: «Ves una parte del registro.» y «Cargar más»', /Ves una parte del registro\./.test(textoDe(document.body)) && !!boton(/^Cargar más$/));
await montar(React.createElement(Aud, { auditoria: [], cargarPaginaAuditoria() {}, auditoriaDesdeServidor: true, auditoriaHayMas: false, auditoriaCargando: false, auditoriaError: '' }));
check('A4 con todo cargado: «Registro completo.»', /Registro completo\./.test(textoDe(document.body)) && !/cargar mas|paginas/i.test(textoDe(document.body)));
delete window.__nubeActiva;

if (root) await act(async () => root.unmount());
if (fallos) { console.error(`\nAP3D_TABLET_LISTAS_VACIOS=FALLA (${fallos})`); process.exit(1); }
console.log('\nAP3D_TABLET_LISTAS_VACIOS=OK');
