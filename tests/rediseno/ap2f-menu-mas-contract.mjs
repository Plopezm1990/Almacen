// Entrega 2F de la auditoría de apariencia: «Menú Más» (AP-62 y AP-63).
// docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md y 21_ENTREGA_2F.md.
//
// AP-62  En todos los diseños menos Órbita, «Más» era una lista de unas 35 pantallas en dos columnas.
//        Ahora: un buscador arriba, «Lo que más usas» (4 pantallas) y los grupos plegados.
// AP-63  En Órbita, llegar a Productos pedía 3 o 4 toques (Más → Inventario → Productos).
//        Ahora «Más» enseña arriba «Lo que más usas» y un buscador: Más → Productos, 2 toques.
//
// Lo que más usa cada persona se guarda en su equipo (solo los nombres internos de las pantallas y
// cuántas veces las abrió). La primera vez salen Productos, Recepción, Mermas e Inventario ciego,
// si la persona puede abrirlas.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/ap2f-menu-mas-contract.mjs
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

// ---------- E: las dos copias, la versión y lo que pasa la aplicación ----------
const PIEZAS = ['claveUsoMasAP2F', 'leerUsoMasAP2F', 'anotarUsoMasAP2F', 'pantallasFrecuentesAP2F', 'buscarPantallasAP2F', 'NavInferior', 'NavInferiorOrbitaEspacios'];
const distintas = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas existen y la copia legible es idéntica', distintas.length === 0, distintas.join(', '));
check('E2 index.html pide la versión nueva de fuente.js', /fuente\.js\?v=(ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(leer('index.html')), (leer('index.html').match(/fuente\.js\?v=[^"]*/) || [''])[0]);
for (const [nombre, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  check(`E3 [${nombre}] la aplicación dice a la barra de abajo quién usa el equipo`,
    /createElement\(NavInferior, \{ tab, setTab: cambiarTabPM15, grupos: GRUPOS, pestanasFijas: pestanasFijasMovil, mostrarEnlaceDevolucionProveedor, irADevolucionProveedor, origenDevolucion: origenDevolucionOrbita, persona: personaMasAP2F \}\)/.test(t));
  check(`E4 [${nombre}] la persona es la cuenta, o el empleado que entró en el equipo compartido`,
    t.includes('const personaMasAP2F = miPerfil?.id || (modoEmpleado && usuarioActivoId ? "empleado-" + usuarioActivoId : "equipo");'));
}

// ---------- datos de prueba (como gruposBase de la aplicación) ----------
const ic = (n) => (props) => React.createElement('svg', { 'data-icono': n, width: props?.size || 16 });
const it = (id, label, extra = {}) => ({ id, label, icon: ic(id), ...extra });
const GRUPOS = [
  { id: 'inicio', titulo: null, items: [it('dashboard', 'Panel general'), it('direccion', 'Panel de dirección'), it('buscar', 'Buscar')] },
  { id: 'compras', titulo: 'Compras', devolucionProveedor: true, items: [it('proveedores', 'Proveedores'), it('pedidos', 'Pedidos a proveedor', { badge: 2 }), it('recepcion', 'Recepción'), it('albaranes', 'Albaranes'), it('facturas', 'Facturas')] },
  { id: 'almacen', titulo: 'Almacén', items: [it('resumen_almacen', 'Resumen de almacén'), it('productos', 'Productos'), it('historial_producto', 'Historial de producto'), it('conteo', 'Inventario ciego'), it('saldo', 'Saldo de almacén'), it('traspasos', 'Traspasos')] },
  { id: 'ventas', titulo: 'Ventas', items: [it('venta', 'TPV'), it('cocina', 'Cocina'), it('encargos', 'Encargos'), it('clientes', 'Clientes'), it('devoluciones', 'Devoluciones')] },
  { id: 'produccion', titulo: 'Costes y producción', items: [it('fichas', 'Recetas y costes'), it('produccion', 'Producción'), it('mermas', 'Mermas')] },
  { id: 'finanzas', titulo: 'Finanzas y análisis', items: [it('resultados', 'Resultados'), it('caja', 'Arqueo de caja')] },
  { id: 'sistema', titulo: 'Sistema', items: [it('configuracion', 'Configuración')] },
];
const FIJAS = [it('dashboard', 'Panel general'), it('venta', 'TPV'), it('caja', 'Arqueo de caja'), it('resultados', 'Resultados')];
const TODAS = GRUPOS.flatMap((g) => g.items);

// ---------- H: reglas (lo que más usas y el buscador) ----------
const frecuentes = cargar('pantallasFrecuentesAP2F');
const buscar = cargar('buscarPantallasAP2F');
const anotar = cargar('anotarUsoMasAP2F');
const leerUso = cargar('leerUsoMasAP2F');
const ids = (lista) => (lista || []).map((x) => x.id).join(',');
if (typeof frecuentes !== 'function' || typeof buscar !== 'function' || typeof anotar !== 'function' || typeof leerUso !== 'function') {
  check('H0 existen las reglas de «Lo que más usas» y del buscador', false);
} else {
  check('H1 sin uso: Productos, Recepción, Mermas e Inventario ciego', ids(frecuentes(TODAS, {}, { excluir: FIJAS.map((x) => x.id) })) === 'productos,recepcion,mermas,conteo', ids(frecuentes(TODAS, {}, {})));
  const sinProductos = TODAS.filter((x) => x.id !== 'productos' && x.id !== 'mermas');
  check('H2 solo salen pantallas que la persona puede abrir', ids(frecuentes(sinProductos, {}, {})) === 'recepcion,conteo', ids(frecuentes(sinProductos, {}, {})));
  const uso = { albaranes: { n: 5, t: 10 }, traspasos: { n: 5, t: 20 }, clientes: { n: 1, t: 30 }, venta: { n: 50, t: 40 }, borrada: { n: 99, t: 1 } };
  check('H3 primero lo más usado (y, si empatan, lo último); se completa con las de siempre',
    ids(frecuentes(TODAS, uso, { excluir: FIJAS.map((x) => x.id) })) === 'traspasos,albaranes,clientes,productos', ids(frecuentes(TODAS, uso, { excluir: FIJAS.map((x) => x.id) })));
  check('H4 nunca más de 4', frecuentes(TODAS, { a: 1 }, {}).length <= 4);
  check('H5 buscar «prod» encuentra Productos, Producción e Historial de producto', ids(buscar(TODAS, 'prod')) === 'productos,historial_producto,produccion', ids(buscar(TODAS, 'prod')));
  check('H6 sin tildes ni mayúsculas: «RECEPCION» encuentra «Recepción»', ids(buscar(TODAS, 'RECEPCION')) === 'recepcion', ids(buscar(TODAS, 'RECEPCION')));
  check('H7 también por las palabras de la pantalla', ids(buscar([it('apariencia_empresa', 'Apariencia de la empresa', { palabras: 'colores logo' })], 'logo')) === 'apariencia_empresa');
  check('H8 texto vacío: nada', buscar(TODAS, '  ').length === 0);
  check('H9 sin repetidos', ids(buscar([...TODAS, it('productos', 'Productos')], 'productos')) === 'productos');
  localStorage.clear();
  anotar('u1', 'albaranes'); anotar('u1', 'albaranes'); anotar('u2', 'mermas'); anotar('u1', '');
  check('H10 se guarda por persona y cuenta las veces', leerUso('u1').albaranes?.n === 2 && !leerUso('u1').mermas && leerUso('u2').mermas?.n === 1, JSON.stringify(leerUso('u1')));
  localStorage.setItem(cargar('claveUsoMasAP2F')('u3'), '{roto');
  check('H11 un dato roto no rompe nada', JSON.stringify(leerUso('u3')) === '{}');
  check('H12 lo guardado no lleva nombres de personas: solo pantallas y números', Object.values(leerUso('u1')).every((v) => Object.keys(v).sort().join() === 'n,t'));
}

async function teclear(dlg, texto) {
  const input = dlg?.querySelector('input[aria-label="Buscar pantalla"]');
  if (!input) return;
  await act(async () => escribir(input, texto));
}

// ---------- N: «Más» en los demás diseños (AP-62) ----------
const NavInferior = cargar('NavInferior');
let pedidas = [];
const setTab = (id) => { pedidas.push(id); return true; };
async function abrirMas(diseno, tab = 'dashboard', persona = 'u-n') {
  pedidas = [];
  await montar(React.createElement(NavInferior, { tab, setTab, grupos: GRUPOS, pestanasFijas: FIJAS, mostrarEnlaceDevolucionProveedor: true, irADevolucionProveedor: () => true, origenDevolucion: 'cliente', diseno, persona }));
  await clic(boton(/^Más$/));
  return document.querySelector('[role="dialog"]');
}
localStorage.clear();
let dlg = await abrirMas('claro');
check('N1 se abre «Más»', !!dlg);
const buscador = dlg?.querySelector('input[aria-label="Buscar pantalla"]');
check('N2 arriba hay un buscador «Buscar pantalla»', !!buscador && dlg.querySelector('input') === buscador);
check('N3 el buscador no se lleva el foco al abrir (no sale el teclado)', document.activeElement !== buscador);
const frec = dlg?.querySelector('[data-mas-frecuentes]');
check('N4 «Lo que más usas» con 4 pantallas', !!frec && /Lo que más usas/.test(textoDe(frec)) && botones(frec).length === 4, textoDe(frec));
check('N5 la primera vez: Productos, Recepción, Mermas, Inventario ciego', botones(frec).map(textoDe).join('|') === 'Productos|Recepción|Mermas|Inventario ciego', botones(frec).map(textoDe).join('|'));
check('N6 los grupos salen plegados: no se ve «Albaranes» hasta abrir Compras', !boton(/^Albaranes$/, dlg));
const cabCompras = boton(/^Compras/, dlg);
check('N7 cada grupo es un botón con aria-expanded="false"', cabCompras?.getAttribute('aria-expanded') === 'false');
check('N8 el grupo dice cuántas pantallas tiene (Compras: 5 y «Devoluciones a proveedor»)', /6 pantallas/.test(textoDe(cabCompras || null)), textoDe(cabCompras || null));
check('N9 un aviso dentro de un grupo plegado se ve en su cabecera', /2/.test(textoDe(cabCompras || null)), textoDe(cabCompras || null));
check('N10 los botones táctiles miden al menos 48 px', [cabCompras, ...botones(frec)].every((b) => b && /min-height: 48px/.test(b.getAttribute('style') || '')));
await clic(cabCompras);
check('N11 al tocar Compras se abre y salen sus pantallas', cabCompras?.getAttribute('aria-expanded') === 'true' && !!boton(/^Albaranes$/, dlg) && !!boton(/^Devoluciones a proveedor$/, dlg));
await clic(boton(/^Productos$/, frec));
check('N12 Más → Productos: 2 toques', pedidas.join() === 'productos', pedidas.join());
check('N13 al elegir se cierra «Más»', !document.querySelector('[role="dialog"]'));
dlg = await abrirMas('claro', 'albaranes');
check('N14 el grupo de la pantalla abierta sale ya abierto', boton(/^Compras/, dlg)?.getAttribute('aria-expanded') === 'true' && boton(/^Almacén/, dlg)?.getAttribute('aria-expanded') === 'false');
await teclear(dlg, 'alba'); await esperar();
const res = dlg.querySelector('[data-mas-resultados]');
check('N15 al buscar «alba» sale solo Albaranes', !!res && botones(res).map(textoDe).join('|') === 'Albaranes', textoDe(res));
check('N16 mientras se busca no salen «Lo que más usas» ni los grupos', !dlg.querySelector('[data-mas-frecuentes]') && !boton(/^Almacén/, dlg));
await teclear(dlg, 'zzz'); await esperar();
check('N17 sin resultados lo dice', /Ninguna pantalla se llama «zzz»/.test(textoDe(dlg)), textoDe(dlg.querySelector('[data-mas-resultados]')));
check('N18 el resultado se anuncia al lector de pantalla', dlg.querySelector('[data-mas-resultados]')?.getAttribute('aria-live') === 'polite');
await teclear(dlg, 'traspasos'); await esperar();
await clic(boton(/^Traspasos$/, dlg));
check('N19 elegir un resultado abre la pantalla', pedidas.join() === 'traspasos', pedidas.join());
// La persona abre Traspasos varias veces: pasa a «Lo que más usas».
for (const t of ['traspasos', 'dashboard', 'traspasos', 'dashboard', 'traspasos']) {
  await act(async () => root.render(React.createElement(NavInferior, { tab: t, setTab, grupos: GRUPOS, pestanasFijas: FIJAS, mostrarEnlaceDevolucionProveedor: true, irADevolucionProveedor: () => true, origenDevolucion: 'cliente', diseno: 'claro', persona: 'u-n' })));
}
await clic(boton(/^Más$/));
dlg = document.querySelector('[role="dialog"]');
check('N20 lo que la persona abre más pasa a «Lo que más usas» (primero)', textoDe(botones(dlg?.querySelector('[data-mas-frecuentes]'))[0] || null) === 'Traspasos', botones(dlg?.querySelector('[data-mas-frecuentes]')).map(textoDe).join('|'));
check('N21 las pestañas de la barra de abajo no se cuentan', !botones(dlg?.querySelector('[data-mas-frecuentes]')).some((b) => /Panel general/.test(textoDe(b))));
dlg = await abrirMas('claro', 'dashboard', 'otra-persona');
check('N22 otra persona tiene su propia lista', textoDe(botones(dlg?.querySelector('[data-mas-frecuentes]'))[0] || null) === 'Productos');

// ---------- O: «Más» en Órbita (AP-63) ----------
localStorage.clear();
dlg = await abrirMas('orbita');
check('O1 Órbita: se abre «Más»', !!dlg);
const buscO = dlg?.querySelector('input[aria-label="Buscar pantalla"]');
check('O2 Órbita: arriba hay un buscador «Buscar pantalla»', !!buscO && dlg.querySelector('input') === buscO);
const frecO = dlg?.querySelector('[data-mas-frecuentes]');
check('O3 Órbita: «Lo que más usas» con 4 pantallas, antes de los espacios', !!frecO && botones(frecO).length === 4 && !!(frecO.compareDocumentPosition(dlg.querySelector('[aria-label="Espacio"]')) & window.Node.DOCUMENT_POSITION_FOLLOWING), botones(frecO).map(textoDe).join('|'));
check('O4 Órbita: Productos está en «Lo que más usas»', !!boton(/^Productos$/, frecO));
check('O5 Órbita: siguen los espacios y «Todos los módulos»', !!dlg?.querySelector('[aria-label="Espacio"]') && !!boton(/Todos los módulos/, dlg));
await clic(boton(/^Productos$/, frecO));
check('O6 Órbita: Más → Productos, 2 toques', pedidas.join() === 'productos', pedidas.join());
dlg = await abrirMas('orbita');
await teclear(dlg, 'factu'); await esperar();
const resO = dlg.querySelector('[data-mas-resultados]');
check('O7 Órbita: al buscar «factu» sale Facturas', !!resO && botones(resO).map(textoDe).some((t) => /^Facturas/.test(t)), textoDe(resO));
check('O8 Órbita: mientras se busca no salen los espacios', !dlg.querySelector('[aria-label="Espacio"]') && !dlg.querySelector('[data-mas-frecuentes]'));
await clic(botones(resO).find((b) => /^Facturas/.test(textoDe(b))));
check('O9 Órbita: elegir un resultado abre la pantalla', pedidas.join() === 'facturas', pedidas.join());

if (root) await act(async () => root.unmount());
if (fallos) { console.error(`\nAP2F_MENU_MAS=FALLA (${fallos})`); process.exit(1); }
console.log('\nAP2F_MENU_MAS=OK');
