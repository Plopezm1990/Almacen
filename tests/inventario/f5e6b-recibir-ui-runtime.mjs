// Fase 5, entrega 6b: Recepción de mercancía, lo pedido frente a lo que llega.
//
// El problema: cada línea tenía una casilla «Cant. hoy» y una línea pequeña con lo pedido. No había forma rápida de
// decir «ha llegado todo» ni de ver, antes de recibir, qué faltaba.
//
// E  fuente.js y su copia legible: piezas y Recepción idénticas; se sigue llamando a recibirPedido como antes.
// P  el resumen: cuántas líneas llegan, qué falta y qué llega de más.
// R  la pantalla REAL de Recepción montada con React 18 en jsdom.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/f5e6b-recibir-ui-runtime.mjs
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

const PIEZAS = ['resumenRecepcionF5E6', 'cssRecepcionF5E6'];
const faltan = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas de la recepción existen y la copia legible es idéntica', faltan.length === 0, faltan.join(', '));
check('E2 Recepción es idéntica en las dos copias', extraer(fuente, 'Recepcion') === extraer(espejo, 'Recepcion'));
const rx = extraer(fuente, 'Recepcion') || '';
check('E3 se sigue recibiendo con la misma función y la misma clave de operación', rx.includes('const resultado = await recibirPedido(pe2.id, lineasIntento, intento.operationId);') && rx.includes('operationId: `rx-ui-${uid()}`'));

// ---------- P: el resumen ----------
const PROD = {
  H: { id: 'H', nombre: 'Harina', unidad: 'kg', costo: 1.2, ivaCompra: 4 },
  L: { id: 'L', nombre: 'Leche', unidad: 'l', costo: 0.9, ivaCompra: 10 },
  S: { id: 'S', nombre: 'Sal', unidad: 'kg', costo: 0.4, ivaCompra: 10 },
};
const productoPorId = (id) => PROD[id] || null;
const ITEMS = [{ productoId: 'H', cantidad: 10, cantidadRecibida: 4 }, { productoId: 'L', cantidad: 2, cantidadRecibida: 0 }, { productoId: 'S', cantidad: 5, cantidadRecibida: 5 }];
const resumen = cargar('resumenRecepcionF5E6');
const r0 = resumen(ITEMS, {}, productoPorId);
check('P1 sin escribir nada: 2 líneas pendientes, ninguna llega', r0.pendientes === 2 && r0.llegan === 0 && r0.faltan.length === 2, r0);
const r1 = resumen(ITEMS, { H: { cantidad: '6' }, L: { cantidad: '1' } }, productoPorId);
check('P2 llegan las dos; falta 1 l de leche', r1.llegan === 2 && JSON.stringify(r1.faltan) === JSON.stringify([{ productoId: 'L', nombre: 'Leche', unidad: 'l', cantidad: 1 }]) && r1.sobran.length === 0, r1);
const r2 = resumen(ITEMS, { H: { cantidad: '8,5' }, L: { cantidad: '2' } }, productoPorId);
check('P3 llega más de lo pedido (coma decimal): +2,5 kg de harina', r2.faltan.length === 0 && JSON.stringify(r2.sobran) === JSON.stringify([{ productoId: 'H', nombre: 'Harina', unidad: 'kg', cantidad: 2.5 }]), r2);
const r3 = resumen(ITEMS, { S: { cantidad: '3' } }, productoPorId);
check('P4 una línea ya completa no cuenta como pendiente', r3.pendientes === 2 && r3.llegan === 0, r3);

// ---------- R: la pantalla montada ----------
const Recepcion = cargar('Recepcion');
const textoDe = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const boton = (re) => [...document.querySelectorAll('button')].find((b) => re.test(b.getAttribute('aria-label') || '') || re.test(textoDe(b)));
const linea = (id) => document.querySelector(`[data-linea-recepcion="${id}"]`);
const casilla = (id) => document.querySelector(`input[data-llega="${id}"]`);
const resumenEl = () => textoDe(document.querySelector('[data-resumen-recepcion]'));
function escribir(input, valor) {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(input, valor);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
}
let root = null;
const llamadas = [];
async function montar() {
  if (root) await act(async () => root.unmount());
  document.body.innerHTML = '<div id="root"></div>';
  const pedidos = [{ id: 'PE1', proveedorId: 'PR1', estado: 'Parcial', items: ITEMS.map((x) => ({ ...x })) }];
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(React.createElement(Recepcion, {
    pedidos, proveedorPorId: () => ({ id: 'PR1', nombre: 'Proveedor uno' }), productoPorId, almacenCongelado: false,
    recibirPedido: async (...a) => { llamadas.push(a); return { ok: true }; }, recibirConAlbaran: () => {}, recibirConFotoIA: () => {}, cerrarPedido: () => {},
  })));
}
await montar();
check('R1 cada línea dice lo pedido, lo que ya llegó y lo que falta, con la unidad', /Pedido 10 kg · Ya llegó 4 kg · Faltan 6 kg/.test(textoDe(linea('H'))) && /Pedido 2 l · Ya llegó 0 l · Faltan 2 l/.test(textoDe(linea('L'))), [textoDe(linea('H')), textoDe(linea('L'))]);
check('R2 una línea ya completa dice «Completo» y no tiene botones', /Completo/.test(textoDe(linea('S'))) && linea('S').querySelectorAll('button').length === 0, textoDe(linea('S')));
// INV-32: «correcto» va en verde; en Órbita el acento es coral y se leía como un problema.
check('R2b «Completo» va en verde, no en el color de acento', (() => { const s = [...linea('S').querySelectorAll('span')].find((x) => x.textContent.trim() === 'Completo'); return !!s && /--c-green/.test(s.getAttribute('style') || '') && !/--c-accent/.test(s.getAttribute('style') || ''); })(), [...linea('S').querySelectorAll('span')].map((x) => x.getAttribute('style')));
check('R3 antes de escribir nada, el resumen dice qué hacer', /Escribe lo que llega o pulsa «Llega todo»/.test(resumenEl()), resumenEl());
check('R4 los botones miden al menos 44 px y dicen a qué línea se refieren', boton(/^Llega todo: Harina$/)?.className.includes('la-rx-boton') && boton(/^Falta algo: Leche$/)?.className.includes('la-rx-boton')
  && /\.la-rx-boton\s*\{[^}]*min-height:\s*44px/.test(document.querySelector('style[data-recepcion]')?.textContent || ''));
check('R5 la casilla tiene nombre accesible y teclado numérico', casilla('H')?.getAttribute('aria-label') === 'Cantidad que llega de Harina' && casilla('H')?.getAttribute('inputmode') === 'decimal');

await act(async () => boton(/^Llega todo: Harina$/).click());
check('R6 «Llega todo» en la línea escribe lo que falta (6)', casilla('H').value === '6', casilla('H')?.value);
check('R7 el resumen dice cuántas llegan y qué falta', /Llega 1 de 2 líneas pendientes/.test(resumenEl()) && /Falta: Leche \(2 l\)/.test(resumenEl()) && /sigue pendiente en el pedido/.test(resumenEl()), resumenEl());
await act(async () => boton(/^Falta algo: Leche$/).click());
check('R8 «Falta algo» deja la casilla lista para escribir lo que llega', document.activeElement === casilla('L') && casilla('L').value === '', [document.activeElement?.outerHTML?.slice(0, 80)]);
await act(async () => escribir(casilla('L'), '1'));
check('R9 con 1 l de leche: llegan las dos y falta 1 l', /Llegan 2 de 2 líneas pendientes/.test(resumenEl()) && /Falta: Leche \(1 l\)/.test(resumenEl()), resumenEl());
await act(async () => escribir(casilla('H'), '8'));
check('R10 si llega más de lo pedido, lo avisa', /Llega más de lo pedido: Harina \(\+2 kg\)/.test(resumenEl()), resumenEl());
await act(async () => boton(/^Llega todo lo que falta$/).click());
check('R11 «Llega todo lo que falta» rellena todas las líneas pendientes', casilla('H').value === '6' && casilla('L').value === '2' && /Llega todo lo que faltaba/.test(resumenEl()), [casilla('H').value, casilla('L').value, resumenEl()]);
await act(async () => boton(/^Falta algo: Leche$/).click());
await act(async () => escribir(casilla('L'), '1,5'));
// AP-60 (entrega 2E): un solo botón «Recibir» y luego «¿Tienes albarán?».
await act(async () => boton(/^Recibir$/).click());
await act(async () => boton(/^No, recibir sin albar/).click());
const ult = llamadas.at(-1);
check('R12 «Recibir sin albarán» llama a recibirPedido con lo que llega, el precio y el IVA de siempre (coma decimal admitida)', ult && ult[0] === 'PE1'
  && JSON.stringify(ult[1]) === JSON.stringify([{ productoId: 'H', cantidad: '6', precioBruto: 1.2, ivaPct: 4 }, { productoId: 'L', cantidad: '1.5', precioBruto: 0.9, ivaPct: 10 }]) && /^rx-ui-/.test(ult[2]), ult);

if (root) await act(async () => root.unmount());
console.log(`\nF5E6B_RECIBIR=${fallos ? `FAIL (${fallos})` : 'OK'}`);
process.exit(fallos ? 1 : 0);
