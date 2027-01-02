// Entrega 3C de la auditoría de apariencia: «Botones y filtros» (AP-35, AP-70, AP-71 y AP-72).
// docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md y 24_ENTREGA_3C.md.
//
// AP-35  Filtros en el móvil: buscador y un botón «Filtros (N)» que abre un panel. Importar y Ajuste van en «⋯».
// AP-70  Un botón principal por pantalla: la acción de la cabecera. En las filas, botones secundarios.
//        Lo que está «elegido» (una pestaña, una vista) tiene su propio estilo y no compite con el principal.
// AP-71  «Eliminar» y «Cancelar» de las filas van dentro de «⋯», a 16 px como mínimo de lo demás.
// AP-72  Clientes: sin los filtros repetidos (botones y listas). «Guardar vista», secundario.
//
// La prueba en el navegador (como mucho un botón principal en las 45 pantallas y el primer producto
// a la vista a 390 px) está en 24_ENTREGA_3C.md.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/ap3c-botones-filtros-contract.mjs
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

// ---------- E: las dos copias y la versión ----------
const PIEZAS = ['Btn', 'MenuMasAP3C', 'BotonFiltrosAP3C'];
const distintas = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas existen y la copia legible es idéntica', distintas.length === 0, distintas.join(', '));
check('E2 index.html pide la versión nueva de fuente.js y de la-apariencia.css', /fuente\.js\?v=(ap3c-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(leer('index.html')) && /la-apariencia\.css\?v=(ap3c-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101)/.test(leer('index.html')), (leer('index.html').match(/fuente\.js\?v=[^"]*/) || [''])[0]);

const app = dec(fuente.slice(inicioApp(fuente)));
// Las propiedades del botón (Btn) que está justo antes de un texto.
function propsBtnAntes(texto, desde = 0) {
  const i = app.indexOf(texto, desde);
  if (i < 0) return null;
  const a = Math.max(app.lastIndexOf('createElement(Btn, {', i), app.lastIndexOf('h(Btn, {', i));
  if (a < 0 || i - a > 1500) return null;
  const fin = app.indexOf('}', app.indexOf('{', a));
  return app.slice(a, fin + 1);
}
function todasPropsBtn(texto) {
  const r = []; let i = app.indexOf(texto);
  while (i >= 0) { r.push(propsBtnAntes(texto, i)); i = app.indexOf(texto, i + 1); }
  return r;
}

// ---------- B: «elegido» no es un botón principal (AP-70) ----------
const Btn = cargar('Btn');
await montar(React.createElement('div', null,
  React.createElement(Btn, { variant: 'elegido', ariaPressed: true }, 'Día y cajas'),
  React.createElement(Btn, { variant: 'ghost', ariaPressed: false }, 'Sala y mesas')));
const eleg = boton(/Día y cajas/);
check('B1 lo elegido tiene su estilo propio, no el del botón principal', !!eleg && eleg.getAttribute('data-ui-variant') === 'elegido' && /la-ui-button-elegido/.test(eleg.className) && !esPrincipal(eleg), eleg?.outerHTML);
check('B2 lo elegido se marca para el lector de pantalla y no solo con color (borde de 2 px y negrita)', eleg?.getAttribute('aria-pressed') === 'true' && /border: 2px solid/.test(eleg?.getAttribute('style') || '') && /font-weight: 700/.test(eleg?.getAttribute('style') || ''), eleg?.getAttribute('style'));
const conmutadores = [...app.matchAll(/variant: ([^,{}]{1,80}) \? "primary" : "ghost"/g)].map((m) => m[1]).filter((c) => !/esPrimeraAP3C/.test(c));
check('B3 ninguna pestaña ni vista elegida usa el botón principal', conmutadores.length === 0, conmutadores);
const elegidos = [...app.matchAll(/variant: ([^,{}]{1,80}) \? "elegido" : "ghost"/g)].length;
check('B4 las pestañas y vistas usan «elegido» (al menos 14)', elegidos >= 14, elegidos);

// ---------- R: en las filas, botones secundarios (AP-70) ----------
const FILAS = [
  ['Encargos «Entregar»', ' Entregar")'],
  ['Clientes «Abrir ficha»', '"Abrir ficha")'],
  ['Pedidos «Preparar pedido»', '"Preparar pedido")'],
  ['Diagnóstico «Corregir existencias»', '"Corregir existencias")'],
  ['Aceite «Cambio de aceite»', '"Cambio de aceite")'],
  ['Fichar «Entrada»', 'alFicharPM13(empleado.id, "entrada")'],
  ['Recepción «Recibir»', 'setPreguntaRxAP2E(pe2.id)'],
  ['Configuración «Guardar corte del día»', 'onClick: guardarCorte'],
  ['Configuración «Guardar umbral»', 'onClick: guardarUmbral'],
];
for (const [nombre, texto] of FILAS) {
  const props = todasPropsBtn(texto).filter(Boolean);
  check(`R ${nombre} es secundario`, props.length > 0 && props.every((p) => /variant: "ghost"/.test(p)), props.map((p) => p.slice(0, 140)));
}
const hoy = propsBtnAntes('ariaLabel: `${t.boton}: ${t.texto}`');
check('R «Hoy en el almacén»: solo la primera tarea urgente lleva el botón principal', !!hoy && /variant: esPrimeraAP3C\(t\) \? "primary" : "ghost"/.test(hoy), hoy);
const prim = extraer(fuente, 'primeraUrgenteAP3C') ? cargar('primeraUrgenteAP3C') : null;
if (typeof prim !== 'function') check('R existe primeraUrgenteAP3C', false);
else {
  const tareas = [{ id: 'a', tono: 'info' }, { id: 'b', tono: 'ambar' }, { id: 'c', tono: 'rojo' }];
  check('R la primera urgente es la primera que no es solo informativa', prim(tareas) === 'b' && prim([{ id: 'x', tono: 'info' }]) === null, [prim(tareas)]);
}

// ---------- M: «⋯» con lo peligroso (AP-71) ----------
const Menu = extraer(fuente, 'MenuMasAP3C') ? cargar('MenuMasAP3C') : null;
if (typeof Menu !== 'function') check('M0 existe MenuMasAP3C', false);
else {
  let eliminado = 0;
  await montar(React.createElement('div', null, React.createElement(Btn, { small: true, variant: 'ghost' }, 'Editar'),
    React.createElement(Menu, { etiqueta: 'Más acciones del pedido', acciones: [null, { texto: 'Eliminar', peligro: true, onClick: () => { eliminado++; } }] })));
  const tres = boton(/Más acciones del pedido/);
  check('M1 «⋯» tiene nombre, dice si está abierto y no enseña «Eliminar» hasta tocarlo', !!tres && tres.getAttribute('aria-expanded') === 'false' && tres.getAttribute('aria-haspopup') === 'true' && !boton(/^Eliminar$/), tres?.outerHTML);
  const caja = document.querySelector('[data-menu-mas-ap3c]');
  check('M2 «⋯» queda a 16 px como mínimo de los otros botones', /margin-left: 16px/.test(caja?.getAttribute('style') || ''), caja?.getAttribute('style'));
  check('M3 «⋯» mide al menos 44 × 44 px', /min-height: 44px/.test(tres?.getAttribute('style') || '') && /min-width: 44px/.test(tres?.getAttribute('style') || ''), tres?.getAttribute('style'));
  await clic(tres);
  const elim = boton(/^Eliminar$/);
  check('M4 al tocarlo se abre y enseña «Eliminar» en rojo', tres.getAttribute('aria-expanded') === 'true' && !!elim && elim.getAttribute('data-ui-variant') === 'danger' && !!document.getElementById(tres.getAttribute('aria-controls')), elim?.outerHTML);
  await clic(elim);
  check('M5 al elegir «Eliminar» se hace la acción y el menú se cierra', eliminado === 1 && tres.getAttribute('aria-expanded') === 'false' && !boton(/^Eliminar$/), [eliminado]);
  await clic(tres);
  await act(async () => { document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }); await esperar();
  check('M6 con Escape se cierra', tres.getAttribute('aria-expanded') === 'false' && !boton(/^Eliminar$/));
  await montar(React.createElement(Menu, { acciones: [null, false] }));
  check('M7 sin acciones no sale nada', !document.querySelector('[data-menu-mas-ap3c]'));
}
const usosMenu = (app.match(/createElement\(MenuMasAP3C, \{|h\(MenuMasAP3C, \{/g) || []).length;
check('M8 «⋯» se usa en Productos, Pedidos, Albaranes, Encargos y Clientes (al menos 6)', usosMenu >= 6, usosMenu);
const peligrosEnFilas = [
  'variant: "danger", onClick: () => setConfirmDeleteId(pe2.id)',
  'variant: "danger", onClick: () => setConfirmarId(a22.id)',
  'variant: "danger", ariaLabel: `Eliminar el cliente ${c22.nombre}`',
].filter((t) => app.includes(t));
check('M9 en Pedidos, Albaranes y Clientes «Eliminar» ya no está suelto en la fila', peligrosEnFilas.length === 0, peligrosEnFilas);
const cancelarEncargo = app.indexOf('setMotivoCancelar("");\n    setConfirmDeleteId(e2.id);');
check('M10 en Encargos «Cancelar» va dentro de «⋯»', cancelarEncargo > 0 && /MenuMasAP3C/.test(app.slice(cancelarEncargo - 900, cancelarEncargo)), app.slice(cancelarEncargo - 300, cancelarEncargo));

// ---------- F: filtros en el móvil (AP-35) ----------
const Filtros = extraer(fuente, 'BotonFiltrosAP3C') ? cargar('BotonFiltrosAP3C') : null;
if (typeof Filtros !== 'function') check('F0 existe BotonFiltrosAP3C', false);
else {
  let veces = 0;
  await montar(React.createElement(Filtros, { activos: 2, abierto: false, controla: 'panel-x', onAlternar: () => { veces++; } }));
  const f = boton(/^Filtros/);
  check('F1 el botón dice cuántos filtros hay puestos: «Filtros (2)»', !!f && textoDe(f) === 'Filtros (2)' && f.getAttribute('aria-expanded') === 'false' && f.getAttribute('aria-controls') === 'panel-x' && /la-filtros-boton-ap3c/.test(f.className), f?.outerHTML);
  await clic(f);
  check('F2 al tocarlo abre o cierra el panel', veces === 1);
  await montar(React.createElement(Filtros, { activos: 0, abierto: true, controla: 'panel-x', onAlternar() {} }));
  check('F3 sin filtros dice «Filtros (0)» y abierto se marca', textoDe(boton(/^Filtros/)) === 'Filtros (0)' && boton(/^Filtros/).getAttribute('aria-expanded') === 'true');
}
const prodIni = app.indexOf('className: "la-productos-vista"');
const prod = app.slice(prodIni, prodIni + 60000);
check('F4 Productos: «Filtros (N)» junto al buscador y los filtros en un panel', /createElement\(BotonFiltrosAP3C, \{ activos: filtrosActivosAP3C/.test(prod) && /la-filtros-panel-ap3c/.test(prod) && /"data-abierto": filtrosAbiertosAP3C \? "1" : "0"/.test(prod));
check('F5 Productos: en el móvil, Importar y Ajuste van en «⋯»; en el ordenador, a la vista', /createElement\(MenuMasAP3C, \{[^}]*claseExtra: "la-solo-movil-ap3c"/.test(prod) && (prod.match(/claseExtra: "la-solo-ancho-ap3c"/g) || []).length >= 2);
check('F6 Productos: el escáner se queda en un botón con nombre (el texto se ve solo en el ordenador)', /ariaLabel: "Escanear c[oó]digo de barras"/.test(prod));
const cuenta = extraer(fuente, 'contarFiltrosAP3C') ? cargar('contarFiltrosAP3C') : null;
check('F7 la cuenta de filtros: «todos» y vacío no cuentan', typeof cuenta === 'function' && cuenta(['todos', 'todos', false, '']) === 0 && cuenta(['bebidas', 'todos', true, 'nombre']) === 3);

// ---------- C: Clientes (AP-72 y AP-35) ----------
const fijas = (app.match(/\{ id: "particulares", nombre: "Particulares" \}/g) || []).length;
check('C1 Clientes: fuera los botones «Particulares», «Empresas» y «Activos» (ya están en las listas)', fijas === 0, fijas);
const guardarVista = todasPropsBtn('"Guardar vista")').filter((p) => p && /guardarVista|guardarVistaActual/.test(p));
check('C2 Clientes: «Guardar vista» es secundario', guardarVista.length >= 2 && guardarVista.every((p) => /variant: "ghost"/.test(p)), guardarVista);
check('C3 Clientes: «Filtros (N)» junto al buscador en el móvil', (app.match(/h\(BotonFiltrosAP3C, \{ activos: contarFiltrosAP3C\(\[filtroEstado, filtroTipo\]\)/g) || []).length >= 2);

const cliIni = app.indexOf('  const viewBar = ');
const cli = app.slice(cliIni, app.indexOf('  const formView', cliIni));
check('C4 Clientes: «Guardar vista» va dentro del panel de filtros, no en una tarjeta aparte', /const viewBar = h\("div", \{ className: "la-vistas-clientes-ap3c/.test(cli) && /Empresas"\)\)\),\s*viewBar\)/.test(cli) && !/\n    viewBar,\n/.test(app.slice(cliIni, cliIni + 20000)), cli.slice(0, 200));
check('C5 Clientes: en el móvil la fecha de la última compra va en su línea y los botones caben juntos', /h\("span", \{ className: "text-\[12px\] mr-auto w-full sm:w-auto", style: \{ color: C2\.inkSoft \} \}, c22\.ultima \? `Última compra/.test(app));

check('R10 Productos: los botones de cada fila saltan de línea en el móvil y no se pisan', /className: "flex gap-2 justify-end flex-wrap" \}, \/\* @__PURE__ \*\/ import_react4\.default\.createElement\(Btn, \{ small: true, variant: "ghost", onClick: \(\) => setKardexId/.test(fuente));

// ---------- S: hoja de estilos ----------
const css = leer('la-apariencia.css');
check('S1 el botón «Filtros» solo sale en el móvil y el panel se pliega solo en el móvil',
  /@media \(min-width: 768px\)\s*\{[^}]*\.la-filtros-boton-ap3c[^}]*display: none/.test(css) && /@media \(max-width: 767px\)\s*\{[^}]*\.la-filtros-panel-ap3c:not\(\[data-abierto="1"\]\)[^}]*display: none/.test(css));
check('S2 «solo en el móvil» y «solo en el ordenador»', /\.la-solo-movil-ap3c/.test(css) && /\.la-solo-ancho-ap3c/.test(css));
check('S3 «elegido» con borde del color del acento y sin el relleno del botón principal', /\.la-ui-button-elegido\s*\{[^}]*border: 2px solid var\(--c-accent\)[^}]*\}/.test(css) && !/\.la-ui-button-elegido\s*\{[^}]*accent-fill/.test(css));

check('S4 si la fila de botones con «⋯» ocupa dos líneas, las líneas quedan a 16 px', /#root :has\(> \[data-menu-mas-ap3c\]\)[^{]*\{[^}]*row-gap: 16px/.test(css));
if (root) await act(async () => root.unmount());
if (fallos) { console.error(`\nAP3C_BOTONES_FILTROS=FALLA (${fallos})`); process.exit(1); }
console.log('\nAP3C_BOTONES_FILTROS=OK');
