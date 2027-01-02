// INV-22 (fase 5, entrega 4): formularios cortos.
//
// El problema: «Nuevo producto» enseñaba 5 bloques y 24 campos a la vez. En un ordenador había que bajar 773 px
// para llegar a «Stock inicial», y en «Editar producto» la barra de guardar tapaba 7 campos al pasar con el
// tabulador. Los alérgenos, que son información de seguridad, se mezclaban con lo demás.
//
// E  fuente.js y su copia legible: las piezas son idénticas e index.html pide una versión nueva.
// P  las reglas REALES: a qué sección va cada campo de un error y qué dice la cabecera de alérgenos.
// R  la pantalla REAL de Productos montada con React 18 en jsdom:
//    - a la vista solo lo básico (y lo que el programa exige para guardar); el resto, en secciones cerradas;
//    - la cabecera de alérgenos dice siempre si están sin revisar o qué contiene, aunque esté cerrada;
//    - un error de un campo escondido abre su sección, la señala y lleva el foco allí;
//    - «Guardar y crear otro» guarda, deja la ventana abierta y limpia lo que cambia de un producto a otro;
//    - se guarda exactamente lo mismo que antes (comparado con lo que guarda el programa publicado);
//    - la barra de guardar está fija y no tapa el campo que recibe el foco.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/inv22-formularios-cortos-ui-runtime.mjs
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
  if (i < 0) return null;
  const re = /\n(?![\s}\])])/g; re.lastIndex = i + 1; const m = re.exec(texto);
  return { tipo: 'v', codigo: texto.slice(i + 1, m ? m.index + 1 : texto.length) };
}
const extraer = (texto, nombre) => extraerTexto(texto, nombre)?.codigo || null;

// ---------- E ----------
const PIEZAS = ['SECCION_DE_CAMPO_F5E4', 'seccionDeCampoF5E4', 'resumenAlergenosF5E4', 'resumenSeccionesProductoF5E4', 'SeccionPlegableF5E4', 'evitarBarraF5E4', 'enfocarCampoF5E4',
  'alergenosDeRecetaF5E4', 'resumenOtrosCostesRecetaF5E4', 'resumenFichaTecnicaF5E4', 'resumenAlbaranF5E4'];
const faltan = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas de los formularios cortos existen y la copia legible es idéntica', faltan.length === 0, faltan.join(', '));
check('E2 las pantallas de Productos, Albaranes y Recetas son idénticas en las dos copias', ['Productos', 'Albaranes', 'FichasCosto'].every((n) => extraer(fuente, n) === extraer(espejo, n)));
check('E3 index.html pide una versión nueva de fuente.js', /fuente\.js\?v=(inv22f1-20261225|inv14l1-20261225|f5e5h1-20261225|f5e6h1-20261225|lst1-20261226|inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(leer('index.html')), (leer('index.html').match(/fuente\.js\?v=[^"]*/) || [''])[0]);
if (faltan.length) { console.log(`\nINV22_FORMULARIOS=FAIL (${fallos})`); process.exit(1); }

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

// ---------- P ----------
const seccionDeCampo = cargar('seccionDeCampoF5E4');
const resumenAlergenos = cargar('resumenAlergenosF5E4');
check('P1 un error del EAN, la zona o el contenido va a «Almacén»', ['codigoBarras', 'zona', 'ubicacion', 'contenido', 'unidadContenido', 'stockMinimoPisoVenta'].every((c) => seccionDeCampo(c) === 'almacen'));
check('P2 IVA de compra, caja y proveedor van a «Compra»; IVA de venta y cocina a «Venta»',
  ['ivaCompra', 'udsPorCaja', 'nombreEmpaque', 'proveedorId'].every((c) => seccionDeCampo(c) === 'compra') && ['ivaVenta', 'requierePreparacion'].every((c) => seccionDeCampo(c) === 'venta'));
check('P3 código, categoría y departamento van a «Identificación»; los alérgenos, a «Alérgenos»',
  ['codigo', 'categoria', 'departamento'].every((c) => seccionDeCampo(c) === 'identificacion') && seccionDeCampo('alergenos') === 'alergenos');
check('P4 lo que siempre está a la vista no abre ninguna sección (nombre, tipo, unidad, precio, coste, stock y mínimo)',
  ['nombre', 'tipo', 'unidad', 'fraccionable', 'precioVenta', 'costo', 'stock', 'stockMinimo', 'desconocido', '', null, undefined].every((c) => seccionDeCampo(c) === null));
check('P5 la ruta de un campo con línea (lineas.2.codigoBarras) también se entiende', seccionDeCampo('lineas.2.codigoBarras') === 'almacen');
const r0 = resumenAlergenos([], '');
check('P6 sin alérgenos marcados la cabecera dice que están sin revisar, como aviso', r0 && r0.aviso === true && /Sin revisar/.test(r0.texto) && /ninguno marcado/.test(r0.texto), r0);
const r1 = resumenAlergenos(['gluten', 'huevos'], 'Bizcocho');
check('P7 con alérgenos marcados dice cuáles contiene, por su nombre', r1 && r1.aviso === false && r1.texto === 'Contiene: Cereales con gluten, Huevos', r1);
const r2 = resumenAlergenos(['gluten'], 'Tortilla de huevo');
check('P8 si el nombre hace pensar en un alérgeno sin marcar, la cabecera avisa', r2 && r2.aviso === true && /Contiene: Cereales con gluten/.test(r2.texto) && /Huevos/.test(r2.texto), r2);

// ---------- R: montaje de Productos ----------
const Productos = cargar('Productos');
const visible = (el) => { for (let n = el; n; n = n.parentElement) if (n.hidden) return false; return true; };
const textoDe = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const etiquetas = () => [...document.querySelectorAll('label')];
const lab = (texto) => etiquetas().find((l) => textoDe(l).startsWith(texto));
const campo = (texto) => { const l = lab(texto); return l && l.querySelector('input,select,textarea'); };
const cabecera = (titulo) => [...document.querySelectorAll('button[aria-expanded][aria-controls]')].find((b) => textoDe(b).startsWith(titulo));
const region = (titulo) => { const b = cabecera(titulo); return b ? document.getElementById(b.getAttribute('aria-controls')) : null; };
const seccion = (titulo) => cabecera(titulo)?.closest('[data-seccion]') || null;
const boton = (re) => [...document.querySelectorAll('button')].find((b) => re.test(textoDe(b)));
async function pulsar(re) { const b = boton(re); if (!b) throw new Error('no encuentro el botón ' + re); await act(async () => b.click()); }
async function abrirSiEscondido(el) {
  for (let n = el; n; n = n.parentElement) {
    if (n.hidden && n.id) {
      const b = document.querySelector(`button[aria-controls="${n.id}"]`);
      if (b) await act(async () => b.click());
    }
  }
}
async function poner(texto, valor) {
  const el = campo(texto);
  if (!el) throw new Error('no encuentro el campo ' + texto);
  await abrirSiEscondido(el);
  await act(async () => {
    if (el.type === 'checkbox') { if (el.checked !== valor) el.click(); return; }
    const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, valor);
    el.dispatchEvent(new window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
}
async function pulsarAlergeno(re) {
  const b = [...document.querySelectorAll('button')].find((x) => re.test(textoDe(x)));
  if (!b) throw new Error('no encuentro el alérgeno ' + re);
  await abrirSiEscondido(b);
  await act(async () => b.click());
}
const ordenado = (o) => JSON.stringify(Object.keys(o || {}).sort().reduce((a, k) => { a[k] = o[k]; return a; }, {}));

let root = null;
async function montar(extra = {}) {
  if (root) await act(async () => root.unmount());
  document.body.innerHTML = '<div id="root"></div>';
  const llamadas = { alta: [], edicion: [] };
  const props = {
    productos: [{ id: 'P1', nombre: 'Harina', unidad: 'kg', stock: 5, activo: true, localId: 'L1', empresaId: 'E1', costo: 1, ivaCompra: 4, ivaVenta: 10, alergenos: [] }],
    proveedores: [{ id: 'PR1', nombre: 'Proveedor de prueba', activo: true }], proveedorPorId: {},
    addProducto: (d) => { llamadas.alta.push(d); return extra.respuestaAlta ? extra.respuestaAlta(d) : { id: 'NUEVO', ...d }; },
    updateProducto: (id, d) => { llamadas.edicion.push([id, d]); return extra.respuestaEdicion ? extra.respuestaEdicion(d) : { ok: true }; },
    configurarCantidadesProducto: async () => ({ ok: true, local: true }),
    deleteProducto() {}, reactivarProducto() {}, registrarSalida() {}, clasificacionABC: {}, fichasCosto: [], movimientos: [],
  };
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(React.createElement(Productos, props)));
  return llamadas;
}

// Lo que guarda HOY el programa publicado con estos mismos datos (sacado de release con el mismo guion).
const RELLENO = [
  ['Nombre', 'Galleta de prueba'], ['Código / SKU', 'GAL-1'], ['Departamento', 'Obrador'],
  ['Tipo de producto', 'elaborado'], ['Precio de venta CON IVA', '2.50'], ['IVA de venta', '10'], ['IVA de compra', '4'],
  ['Stock inicial', '12'], ['Stock mínimo', '3'], ['Zona del almacén', 'Obrador'], ['Ubicación exacta', 'Estante 2'],
  ['Código de barras', '8412345678905'], ['Proveedor principal', 'PR1'], ['Mínimo en piso de venta', '2'],
  ['Contenido de cada bulto', '300'], ['Unidad de medida', 'kg'],
];
const ALTA_PUBLICADA = { codigo: 'GAL-1', codigoBarras: '8412345678905', nombre: 'Galleta de prueba', categoria: '', unidad: 'kg', tipo: 'elaborado', requierePreparacion: true, alergenos: ['gluten'], costo: '', ivaCompra: '4', udsPorCaja: 1, nombreEmpaque: 'caja', precioVenta: '2.50', ivaVenta: '10', stock: '12', stockMinimo: '3', stockPisoVenta: 0, stockMinimoPisoVenta: '2', fraccionable: true, zona: 'Obrador', ubicacion: 'Estante 2', proveedorId: 'PR1', contenido: '300', unidadContenido: '', departamento: 'Obrador', precisionCantidad: 3 };
const EDICION_PUBLICADA = ['P1', { codigoBarras: '8410000000001', nombre: 'Harina floja', requierePreparacion: true, alergenos: ['huevos'], unidad: 'kg', fraccionable: false, costo: 1, ivaCompra: '10', udsPorCaja: 1, nombreEmpaque: 'caja', precioVenta: '1.80', ivaVenta: 10, stockPisoVenta: 0, stockMinimoPisoVenta: '4', ubicacion: 'Balda 1', departamento: 'Sin asignar' }];

async function rellenarAlta() {
  for (const [l, v] of RELLENO) await poner(l, v);
  await pulsarAlergeno(/^\S*\s*Cereales con gluten$/);
}

// --- R1–R4: Nuevo producto, lo que se ve al abrir ---
await montar();
await pulsar(/Nuevo producto$/);
const BASICOS_NUEVO = ['Nombre', 'Tipo de producto', 'Unidad de medida', '¿Se cuenta con decimales?', 'Precio de venta CON IVA', 'Coste por unidad sin IVA', 'Stock inicial', 'Stock mínimo'];
const camposVisibles = () => [...document.querySelectorAll('input,select,textarea')].filter((el) => visible(el) && el.closest('[role="dialog"], .la-ui-modal-backdrop'));
const etiquetasVisibles = () => camposVisibles().map((el) => textoDe(el.closest('label')?.parentElement?.closest('label') || el.closest('label'))).filter(Boolean);
check('R1 al abrir «Nuevo producto» se ven los básicos', BASICOS_NUEVO.every((t) => { const c = campo(t); return c && visible(c); }), BASICOS_NUEVO.filter((t) => !campo(t) || !visible(campo(t))));
check('R1b y nada más: como mucho 8 campos a la vista (antes 24)', camposVisibles().length <= 8, { visibles: camposVisibles().length, etiquetas: etiquetasVisibles() });
const SECCIONES_NUEVO = ['Identificación', 'Alérgenos', 'Compra', 'Venta', 'Almacén'];
check('R2 el resto está en secciones cerradas, con su botón y aria-expanded="false"',
  SECCIONES_NUEVO.every((t) => cabecera(t)?.getAttribute('aria-expanded') === 'false' && region(t)?.hidden === true), SECCIONES_NUEVO.map((t) => [t, cabecera(t)?.getAttribute('aria-expanded'), region(t)?.hidden]));
check('R2b los campos escondidos siguen montados (no se pierde lo escrito al cerrar)', !!campo('Código de barras') && !visible(campo('Código de barras')));
check('R3 la cabecera de «Alérgenos», cerrada, dice que están sin revisar', /Sin revisar: ninguno marcado/.test(textoDe(cabecera('Alérgenos'))), textoDe(cabecera('Alérgenos')));
await act(async () => cabecera('Compra').click());
check('R4 pulsar una cabecera abre su sección', cabecera('Compra').getAttribute('aria-expanded') === 'true' && region('Compra').hidden === false);
await act(async () => cabecera('Compra').click());
check('R4b pulsar otra vez la cierra', cabecera('Compra').getAttribute('aria-expanded') === 'false' && region('Compra').hidden === true);
await pulsarAlergeno(/^\S*\s*Cereales con gluten$/);
await act(async () => cabecera('Alérgenos').click());
check('R3b con un alérgeno marcado y la sección cerrada, la cabecera dice qué contiene',
  cabecera('Alérgenos').getAttribute('aria-expanded') === 'false' && /Contiene: Cereales con gluten/.test(textoDe(cabecera('Alérgenos'))), textoDe(cabecera('Alérgenos')));

// --- R5: se guarda lo mismo que hoy ---
let ll = await montar();
await pulsar(/Nuevo producto$/);
await rellenarAlta();
await pulsar(/^Guardar producto$/);
check('R5 «Guardar producto» guarda exactamente lo mismo que el programa publicado', ll.alta.length === 1 && ordenado(ll.alta[0]) === ordenado(ALTA_PUBLICADA), ll.alta[0]);
check('R5b y cierra la ventana, como antes', !document.querySelector('.la-ui-modal-backdrop') && !boton(/^Guardar producto$/));

// --- R6: un error en una sección cerrada la abre y la señala ---
const ERROR_EAN = 'Ese código de barras ya lo tiene «Harina».';
ll = await montar({ respuestaAlta: () => ({ ok: false, codigo: 'duplicado', campo: 'codigoBarras', error: ERROR_EAN }) });
await pulsar(/Nuevo producto$/);
await poner('Nombre', 'Galleta');
await pulsar(/^Guardar producto$/);
const alerta = [...document.querySelectorAll('[role="alert"]')].map(textoDe).join(' | ');
check('R6 el error se dice en un aviso (role="alert")', alerta.includes(ERROR_EAN), alerta);
check('R6b la sección «Almacén», que estaba cerrada, se abre', cabecera('Almacén')?.getAttribute('aria-expanded') === 'true' && region('Almacén')?.hidden === false);
check('R6c y se señala con texto, no solo con color', seccion('Almacén')?.getAttribute('data-error') === 'si' && /Revisa este apartado/.test(textoDe(cabecera('Almacén'))), textoDe(cabecera('Almacén')));
await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
check('R6d el foco va al campo del error', document.activeElement === campo('Código de barras'), document.activeElement?.outerHTML?.slice(0, 120));
check('R6e las demás secciones siguen cerradas', ['Identificación', 'Compra', 'Venta'].every((t) => cabecera(t)?.getAttribute('aria-expanded') === 'false'));

// --- R7: guardar y crear otro ---
ll = await montar();
await pulsar(/Nuevo producto$/);
await rellenarAlta();
await pulsar(/^Guardar y crear otro$/);
check('R7 «Guardar y crear otro» guarda lo mismo que «Guardar producto»', ll.alta.length === 1 && ordenado(ll.alta[0]) === ordenado(ALTA_PUBLICADA), ll.alta[0]);
check('R7b la ventana sigue abierta', !!boton(/^Guardar y crear otro$/) && !!campo('Nombre'));
check('R7c se vacía lo que cambia de un producto a otro (nombre, EAN, código, stock, precio, alérgenos)',
  campo('Nombre').value === '' && campo('Código de barras').value === '' && campo('Código / SKU').value === '' && campo('Stock inicial').value === '' && campo('Precio de venta CON IVA').value === ''
  && /Sin revisar/.test(textoDe(cabecera('Alérgenos'))));
check('R7d y se queda lo que suele repetirse (tipo, unidad, departamento, zona, proveedor, IVA)',
  campo('Tipo de producto').value === 'elaborado' && campo('Departamento').value === 'Obrador' && campo('Zona del almacén').value === 'Obrador' && campo('Proveedor principal').value === 'PR1' && campo('IVA de compra').value === '4' && campo('Unidad de medida') && textoDe(lab('Unidad de medida')).length > 0,
  { tipo: campo('Tipo de producto').value, dep: campo('Departamento').value, zona: campo('Zona del almacén').value, prov: campo('Proveedor principal').value });
const estado = [...document.querySelectorAll('[role="status"]')].map(textoDe).join(' | ');
check('R7e un aviso (role="status") dice que se ha guardado y cuál', /Galleta de prueba/.test(estado) && /guardado/i.test(estado), estado);
await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
check('R7f el foco vuelve al nombre para escribir el siguiente', document.activeElement === campo('Nombre'), document.activeElement?.outerHTML?.slice(0, 120));
// La protección contra el doble clic (PM-10) ignora otro guardado durante 750 ms: una persona tarda más.
await act(async () => { await new Promise((r) => setTimeout(r, 800)); });
await poner('Nombre', 'Segunda galleta');
await poner('Stock inicial', '4');
await pulsar(/^Guardar producto$/);
check('R7g el segundo se guarda con lo que se quedó y su propio nombre', ll.alta.length === 2 && ll.alta[1].nombre === 'Segunda galleta' && ll.alta[1].tipo === 'elaborado' && ll.alta[1].proveedorId === 'PR1' && ll.alta[1].stock === '4' && ll.alta[1].codigoBarras === '', ll.alta[1]);

// --- R8: la barra de guardar está fija y no tapa el campo con el foco ---
await montar();
await pulsar(/Nuevo producto$/);
const barraNuevo = document.querySelector('[data-barra-guardar]');
check('R8 «Nuevo producto» tiene la barra de guardar fija abajo', !!barraNuevo && barraNuevo.style.position === 'sticky' && /Guardar producto/.test(textoDe(barraNuevo)) && /Guardar y crear otro/.test(textoDe(barraNuevo)));
async function probarBarra(etiqueta) {
  const barra = document.querySelector('[data-barra-guardar]');
  const el = campo(etiqueta);
  await abrirSiEscondido(el);
  let llamado = 0;
  el.scrollIntoView = () => { llamado++; };
  barra.getBoundingClientRect = () => ({ top: 700, bottom: 760, left: 0, right: 800, height: 60, width: 800 });
  el.getBoundingClientRect = () => ({ top: 710, bottom: 754, left: 0, right: 300, height: 44, width: 300 });
  await act(async () => el.focus());
  const tapado = llamado;
  el.blur();
  llamado = 0;
  el.getBoundingClientRect = () => ({ top: 300, bottom: 344, left: 0, right: 300, height: 44, width: 300 });
  await act(async () => el.focus());
  return { tapado, libre: llamado };
}
const b1 = await probarBarra('Contenido de cada bulto');
check('R8b si la barra tapa el campo con el foco, se mueve a la vista; si no lo tapa, no se toca', b1.tapado === 1 && b1.libre === 0, b1);
{
  // En el móvil, al pulsar la cabecera de una sección que queda junto a la barra, el botón recibe el foco antes del
  // clic. Si en ese momento se desplaza el formulario, el clic cae fuera y la sección no se abre. Solo se mueven campos.
  const barra = document.querySelector('[data-barra-guardar]');
  const cab = cabecera('Almacén');
  let movido = 0;
  cab.scrollIntoView = () => { movido++; };
  barra.getBoundingClientRect = () => ({ top: 700, bottom: 760, left: 0, right: 800, height: 60, width: 800 });
  cab.getBoundingClientRect = () => ({ top: 705, bottom: 749, left: 0, right: 300, height: 44, width: 300 });
  const antes = cab.getAttribute('aria-expanded');
  await act(async () => { cab.focus(); cab.click(); });
  check('R8c pulsar una cabecera junto a la barra la abre o la cierra sin mover el formulario', movido === 0 && cab.getAttribute('aria-expanded') !== antes, { movido, antes, despues: cab.getAttribute('aria-expanded') });
}

// --- R9–R12: Editar producto ---
ll = await montar();
await pulsar(/^Editar$/);
const BASICOS_EDITAR = ['Nombre', 'Tipo de producto', 'Unidad de medida', '¿Se cuenta con decimales?', 'Precio de venta CON IVA', 'Coste por unidad sin IVA', 'Stock actual', 'Stock mínimo'];
check('R9 «Editar producto» enseña los mismos básicos (con el stock actual, que no se cambia aquí)', BASICOS_EDITAR.every((t) => lab(t) && visible(lab(t))), BASICOS_EDITAR.filter((t) => !lab(t) || !visible(lab(t))));
const SECCIONES_EDITAR = ['Foto', 'Identificación', 'Alérgenos', 'Compra', 'Venta', 'Almacén'];
check('R9b y las mismas secciones cerradas, más la foto', SECCIONES_EDITAR.every((t) => cabecera(t)?.getAttribute('aria-expanded') === 'false' && region(t)?.hidden === true), SECCIONES_EDITAR.map((t) => [t, cabecera(t)?.getAttribute('aria-expanded')]));
check('R9c la cabecera de alérgenos de un producto sin ninguno dice que están sin revisar', /Sin revisar: ninguno marcado/.test(textoDe(cabecera('Alérgenos'))), textoDe(cabecera('Alérgenos')));
for (const [l, v] of [['Nombre', 'Harina floja'], ['Precio de venta CON IVA', '1.80'], ['Código de barras', '8410000000001'], ['Ubicación', 'Balda 1'], ['IVA de compra', '10'], ['Mínimo en piso de venta', '4']]) await poner(l, v);
await pulsarAlergeno(/^\S*\s*Huevos$/);
await pulsar(/^Guardar cambios$/);
await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
check('R10 «Guardar cambios» guarda exactamente lo mismo que el programa publicado', ll.edicion.length === 1 && ll.edicion[0][0] === 'P1' && ordenado(ll.edicion[0][1]) === ordenado(EDICION_PUBLICADA[1]), ll.edicion[0]);

const ERROR_EDIT = 'Ese código de barras ya lo tiene otro producto.';
ll = await montar({ respuestaEdicion: () => ({ ok: false, codigo: 'duplicado', campo: 'codigoBarras', error: ERROR_EDIT }) });
await pulsar(/^Editar$/);
await poner('Nombre', 'Harina de fuerza');
await pulsar(/^Guardar cambios$/);
await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const alertaEdit = [...document.querySelectorAll('[role="alert"]')].map(textoDe).join(' | ');
check('R11 en Editar, el error también se dice en un aviso (role="alert")', alertaEdit.includes(ERROR_EDIT), alertaEdit);
check('R11b y abre y señala la sección del campo', cabecera('Almacén')?.getAttribute('aria-expanded') === 'true' && seccion('Almacén')?.getAttribute('data-error') === 'si');

await montar();
await pulsar(/^Editar$/);
const barraEdit = document.querySelector('[data-barra-guardar]');
check('R12 la barra de Editar sigue fija y es la misma pieza', !!barraEdit && barraEdit.classList.contains('la-productos-acciones-fijas') && barraEdit.style.position === 'sticky' && /Guardar cambios/.test(textoDe(barraEdit)));
const b2 = await probarBarra('Unidad del contenido');
check('R12b en Editar, la barra tampoco tapa el campo con el foco', b2.tapado === 1 && b2.libre === 0, b2);


// ---------- A y F: albarán y receta, con el mismo mecanismo de secciones ----------
async function montarComponente(nombre, props) {
  if (root) await act(async () => root.unmount());
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(React.createElement(cargar(nombre), props)));
}
const sinIds = (o) => { const { id, creadoEn, actualizadoEn, fechaCreacion, ...r } = o || {}; return r; };
// Lo que guarda HOY el programa publicado con estos mismos datos (sacado de release con el mismo guion).
const ALBARAN_PUBLICADO = { proveedorId: 'PR1', numero: 'A-77', fecha: '2026-12-20', totalPapel: '50.40', cargos: '3.20', cargosConcepto: 'Portes', cargosIva: '21', esFactura: true, numeroFactura: 'F-9', fechaFactura: '2026-12-21', pagada: false, fechaPago: '', lineas: [{ codigoProveedor: '', descripcion: 'Harina de trigo', unidad: 'unidad', tipoUnidad: 'unidad', cantidad: '', udsPorCaja: 1, precioPor: 'bulto', precioBruto: '', dtoPct: '', importe: 0, canon: '', ivaPct: 10, lote: '', caducidad: '', contenido: '', unidadContenido: '', productoId: '' }], estado: 'borrador' };
const RECETA_PUBLICADA = { nombre: 'Galletas de mantequilla', seccion: 'Otros', productoVinculadoId: '', modoVenta: 'FABRICADO', rendimiento: 12, componentes: [{ productoId: '', nombre: 'Mantequilla', unidad: 'unidad', cantidad: '0.25', costoUnitario: '8', unidadEntrada: 'nativa' }], empaque: '0.40', manoObra: '1.50', tiempoElaboracionMinutos: '', otros: '0.10', gastosGenerales: '0.20', precioVenta: '', margenObjetivo: '65', iva: 10, redondear: true, alergenosExtra: ['huevos'], elaboracion: '1. Mezclar\n2. Hornear', tiempoElaboracion: '', conservacion: 'Lata 15 días', recetaVersion: null, precioCalculado: 1.0909090909090908, pvpConIva: 1.2 };

const albaranesGuardados = [];
await montarComponente('Albaranes', {
  albaranes: [], proveedores: [{ id: 'PR1', nombre: 'Proveedor de prueba', activo: true, diasPago: 30 }], productos: [{ id: 'P1', nombre: 'Harina', unidad: 'kg', stock: 5, activo: true }],
  proveedorPorId: (id) => (id === 'PR1' ? { id: 'PR1', nombre: 'Proveedor de prueba', diasPago: 30 } : null), buscarEnCatalogo: () => null,
  guardarAlbaran: (a) => albaranesGuardados.push(JSON.parse(JSON.stringify(a))), eliminarAlbaran() {}, confirmarAlbaran: async () => ({ ok: true }), anularAlbaran: async () => ({ ok: true }),
  marcarPagada() {}, duplicadosDe: () => ({}), desviacionesDePrecio: () => [], prefill: null, limpiarPrefill() {}, pedidoParaFotoIA: null, limpiarPedidoParaFotoIA() {},
});
await pulsar(/^Nuevo albarán$/);
check('A1 en «Nuevo albarán» se ven proveedor, número, fecha y total del papel', ['Proveedor', 'Nº de albarán', 'Fecha', 'Total del papel'].every((l) => campo(l) && visible(campo(l))));
check('A2 los cargos y la factura van en secciones cerradas', ['Cargos aparte de la mercancía', 'Facturación y pago'].every((t) => cabecera(t)?.getAttribute('aria-expanded') === 'false' && region(t)?.hidden === true) && !visible(campo('Concepto')));
check('A3 sus cabeceras dicen lo que hay sin abrirlas', /Sin cargos/.test(textoDe(cabecera('Cargos aparte de la mercancía'))) && /no es la factura/.test(textoDe(cabecera('Facturación y pago'))),
  [textoDe(cabecera('Cargos aparte de la mercancía')), textoDe(cabecera('Facturación y pago'))]);
check('A4 las líneas del albarán siguen a la vista', !!campo('Descripción') && visible(campo('Descripción')));
for (const [l, v] of [['Proveedor', 'PR1'], ['Nº de albarán', 'A-77'], ['Fecha', '2026-12-20'], ['Total del papel', '50.40'], ['Concepto', 'Portes'], ['Importe (€)', '3.20'], ['IVA del cargo', '21']]) await poner(l, v);
await pulsar(/Este albarán NO es la factura/);
check('A5 si es la factura y falta su número, la cabecera lo avisa', /falta el número/.test(textoDe(cabecera('Facturación y pago'))), textoDe(cabecera('Facturación y pago')));
for (const [l, v] of [['Nº de factura', 'F-9'], ['Fecha de factura', '2026-12-21'], ['Descripción', 'Harina de trigo']]) await poner(l, v);
await act(async () => cabecera('Cargos aparte de la mercancía').click());
await act(async () => cabecera('Facturación y pago').click());
check('A6 cerradas, las cabeceras resumen los cargos y la factura', /Portes: 3,20 €/.test(textoDe(cabecera('Cargos aparte de la mercancía'))) && /nº F-9/.test(textoDe(cabecera('Facturación y pago'))),
  [textoDe(cabecera('Cargos aparte de la mercancía')), textoDe(cabecera('Facturación y pago'))]);
await pulsar(/^Guardar como borrador$/);
check('A7 «Guardar como borrador» guarda exactamente lo mismo que el programa publicado', albaranesGuardados.length === 1 && ordenado(sinIds(albaranesGuardados[0])) === ordenado(ALBARAN_PUBLICADO), sinIds(albaranesGuardados[0]));
const barraAlbaran = boton(/^Guardar como borrador$/)?.parentElement;
check('A8 la barra de guardar del albarán no es fija: no puede tapar ningún campo', !!barraAlbaran && barraAlbaran.style.position !== 'sticky' && barraAlbaran.style.position !== 'fixed');

await montarComponente('Albaranes', {
  albaranes: [], proveedores: [{ id: 'PR1', nombre: 'Proveedor de prueba', activo: true, diasPago: 30 }], productos: [{ id: 'P1', nombre: 'Harina', unidad: 'kg', stock: 5, activo: true }],
  proveedorPorId: (id) => (id === 'PR1' ? { id: 'PR1', nombre: 'Proveedor de prueba', diasPago: 30 } : null), buscarEnCatalogo: () => null,
  guardarAlbaran() {}, eliminarAlbaran() {}, anularAlbaran: async () => ({ ok: true }),
  // El servidor rechaza la entrada porque falta el número de factura (el mismo error que da hoy confirmarAlbaran).
  confirmarAlbaran: async () => ({ ok: false, codigo: 'campo_obligatorio', campo: 'numeroFactura', error: 'Indica el número de factura del proveedor.' }),
  marcarPagada() {}, duplicadosDe: () => ({}), desviacionesDePrecio: () => [], prefill: null, limpiarPrefill() {}, pedidoParaFotoIA: null, limpiarPedidoParaFotoIA() {},
});
await pulsar(/^Nuevo albarán$/);
for (const [l, v] of [['Proveedor', 'PR1'], ['Descripción', 'Harina de trigo'], ['Cantidad de bultos', '2']]) await poner(l, v);
await pulsar(/Este albarán NO es la factura/);
const facturaCerradaAntes = region('Facturación y pago')?.hidden === true;
await pulsar(/^Dar entrada al almacén$/);
await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
check('A9 si la entrada falla por el número de factura, la sección se abre, lo señala y lleva al campo',
  facturaCerradaAntes && region('Facturación y pago')?.hidden === false && seccion('Facturación y pago')?.dataset.error === 'si' && /Revisa este apartado/.test(textoDe(cabecera('Facturación y pago'))) && document.activeElement?.name === 'numeroFactura',
  { facturaCerradaAntes, abierta: region('Facturación y pago')?.hidden === false, error: seccion('Facturación y pago')?.dataset.error, foco: document.activeElement?.name, alerta: [...document.querySelectorAll('[role="alert"]')].map(textoDe) });

const recetasGuardadas = [];
await montarComponente('FichasCosto', {
  fichasCosto: [], productos: [{ id: 'P1', nombre: 'Harina', unidad: 'kg', stock: 5, activo: true, costo: 1, alergenos: ['gluten'] }, { id: 'P2', nombre: 'Galleta', unidad: 'unidad', tipo: 'elaborado', stock: 0, activo: true, precioVenta: 2 }],
  addFichaCosto: (r) => { recetasGuardadas.push(JSON.parse(JSON.stringify(r))); return { ok: true, id: 'F1' }; }, updateFichaCosto: () => ({ ok: true }), deleteFichaCosto() {}, updateProducto: () => ({ ok: true }), addProducto: (d) => ({ id: 'NP', ...d }),
});
await pulsar(/Nueva receta/);
await pulsar(/^\+ Añadir ingrediente/);
check('F1 en «Nueva receta» se ven el nombre, el rendimiento, los ingredientes y el margen', ['Nombre del producto / receta', 'Rendimiento', 'Nombre del ingrediente', 'Margen objetivo'].every((l) => campo(l) && visible(campo(l))));
check('F2 otros costes, alérgenos y ficha técnica van en secciones cerradas', ['Otros costes', 'Alérgenos', 'Ficha técnica de elaboración'].every((t) => cabecera(t)?.getAttribute('aria-expanded') === 'false' && region(t)?.hidden === true) && !visible(campo('Empaque')) && !visible(campo('Pasos de elaboración')),
  ['Otros costes', 'Alérgenos', 'Ficha técnica de elaboración'].map((t) => [t, cabecera(t)?.getAttribute('aria-expanded')]));
check('F3 la cabecera de alérgenos de la receta dice que están sin revisar', /Sin revisar: ninguno marcado/.test(textoDe(cabecera('Alérgenos'))), textoDe(cabecera('Alérgenos')));
for (const [l, v] of [['Nombre del producto / receta', 'Galletas de mantequilla'], ['Rendimiento', '12'], ['Nombre del ingrediente', 'Mantequilla'], ['Cantidad', '0.25'], ['Coste unidad', '8'], ['Empaque', '0.40'], ['Mano de obra', '1.50'], ['Otros costes', '0.10'], ['Gastos generales', '0.20']]) await poner(l, v);
await pulsarAlergeno(/^\S*\s*Huevos$/);
for (const [l, v] of [['Conservación', 'Lata 15 días'], ['Pasos de elaboración', '1. Mezclar\n2. Hornear'], ['Margen objetivo', '65']]) await poner(l, v);
for (const t of ['Otros costes', 'Alérgenos', 'Ficha técnica de elaboración']) if (cabecera(t).getAttribute('aria-expanded') === 'true') await act(async () => cabecera(t).click());
check('F4 cerradas, las cabeceras resumen lo que hay', /2,20 €/.test(textoDe(cabecera('Otros costes'))) && /Contiene: Huevos/.test(textoDe(cabecera('Alérgenos'))) && /2 pasos/.test(textoDe(cabecera('Ficha técnica de elaboración'))) && /Lata 15 días/.test(textoDe(cabecera('Ficha técnica de elaboración'))),
  ['Otros costes', 'Alérgenos', 'Ficha técnica de elaboración'].map((t) => textoDe(cabecera(t))));
check('F5 y la de alérgenos avisa de lo que sugiere el nombre (galletas → gluten)', /Revisa: .*Cereales con gluten/.test(textoDe(cabecera('Alérgenos'))), textoDe(cabecera('Alérgenos')));
await pulsar(/^Guardar receta$/);
await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
check('F6 «Guardar receta» guarda exactamente lo mismo que el programa publicado', recetasGuardadas.length === 1 && ordenado(sinIds(recetasGuardadas[0])) === ordenado(RECETA_PUBLICADA), sinIds(recetasGuardadas[0]));
const barraReceta = boton(/^Guardar receta$/)?.parentElement;
check('F7 la barra de guardar de la receta no es fija: no puede tapar ningún campo', !barraReceta || (barraReceta.style.position !== 'sticky' && barraReceta.style.position !== 'fixed'));

await act(async () => root.unmount());
console.log(`\nINV22_FORMULARIOS=${fallos ? 'FAIL' : 'OK'} (${fallos} fallos)`);
process.exit(fallos ? 1 : 0);
