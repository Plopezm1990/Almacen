// Fase 5, entrega 6a: «Contar uno a uno» en Inventario ciego.
//
// El problema: contar en el móvil era rellenar una tabla larga, con casillas pequeñas y sin saber cuánto faltaba.
//
// E  fuente.js y su copia legible: las piezas son idénticas; Inventario ciego abre el modo con un botón; index.html
//    pide una versión nueva.
// P  las reglas: orden por zona (la ubicación del producto) y nombre, «Sin ubicación» al final; qué cuenta como
//    contado; cuál es el siguiente pendiente.
// R  la pieza REAL montada con React 18 en jsdom: un producto cada vez, progreso, zona, Intro avanza, «Saltar»,
//    «Anterior», cajas, errores y zona terminada. Nunca enseña la cantidad esperada.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/f5e6a-contar-uno-a-uno-ui-runtime.mjs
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

const PIEZAS = ['contadoF5E6', 'ordenConteoF5E6', 'zonasConteoF5E6', 'siguientePendienteF5E6', 'cssContarUnoF5E6', 'ConteoUnoAUnoF5E6'];
const faltan = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas de «Contar uno a uno» existen y la copia legible es idéntica', faltan.length === 0, faltan.join(', '));
check('E2 Inventario ciego es idéntico en las dos copias', extraer(fuente, 'InventarioCiego') === extraer(espejo, 'InventarioCiego'));
check('E3 index.html pide una versión nueva de fuente.js', /fuente\.js\?v=(inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(leer('index.html')), (leer('index.html').match(/fuente\.js\?v=[^"]*/) || [''])[0]);
const inv = extraer(fuente, 'InventarioCiego') || '';
check('E4 con un conteo abierto, Inventario ciego ofrece «Contar uno a uno» y abre la pieza con el conteo y la misma función de guardar',
  inv.includes('"Contar uno a uno"') && inv.includes('createElement(ConteoUnoAUnoF5E6, { conteo: activo, productoPorId, actualizarConteoItem, onCerrar: () => setUnoAUnoF5E6(false) })'));
check('E5 el botón solo sale con un conteo abierto y sin terminar', /activo && !activo\.completado && !unoAUnoF5E6 && [^;]*"Contar uno a uno"/.test(inv));
check('E6 mientras se cuenta uno a uno no se ve la tabla (no hay dos sitios para escribir lo mismo)', inv.includes('activo && !activo.completado && !unoAUnoF5E6 && /* @__PURE__ */ import_react4.default.createElement(Card'));

// ---------- P: reglas ----------
const PROD = {
  A: { id: 'A', nombre: 'Azúcar', codigo: 'AZ1', unidad: 'kg', ubicacion: 'Cámara', stock: 37.5 },
  B: { id: 'B', nombre: 'Botellas de agua', unidad: 'unidad', ubicacion: 'Almacén seco', stock: 48, udsPorCaja: 6 },
  C: { id: 'C', nombre: 'Café', unidad: 'kg', ubicacion: ' Cámara ', stock: 3 },
  D: { id: 'D', nombre: 'Detergente', unidad: 'l', ubicacion: '', stock: 9 },
  E: { id: 'E', nombre: 'Aceite', unidad: 'l', ubicacion: 'Almacén seco', stock: 12 },
};
const productoPorId = (id) => PROD[id] || null;
const contado = cargar('contadoF5E6');
check('P1 cuenta como contado un número de 0 o más; vacío, texto o negativo no', contado({ conteo: '0' }) && contado({ conteo: '2,5'.replace(',', '.') }) && contado({ conteo: 3 })
  && !contado({ conteo: '' }) && !contado({ conteo: 'x' }) && !contado({ conteo: '-1' }) && !contado({}) && !contado(null));
const orden = cargar('ordenConteoF5E6');
const items = [{ productoId: 'A', conteo: '' }, { productoId: 'B', conteo: '' }, { productoId: 'C', conteo: '1' }, { productoId: 'D', conteo: '' }, { productoId: 'E', conteo: '' }, { productoId: 'X', conteo: '' }];
const lista = orden(items, productoPorId);
check('P2 orden por zona y nombre, con la zona sin espacios y «Sin ubicación» al final; los productos que ya no existen no salen',
  JSON.stringify(lista.map((x) => [x.zona, x.producto.id])) === JSON.stringify([['Almacén seco', 'E'], ['Almacén seco', 'B'], ['Cámara', 'A'], ['Cámara', 'C'], ['Sin ubicación', 'D']]), lista.map((x) => [x.zona, x.producto.id]));
const zonas = cargar('zonasConteoF5E6')(lista);
check('P3 cada zona dice cuántos productos tiene y cuántos están contados', JSON.stringify(zonas) === JSON.stringify([{ zona: 'Almacén seco', total: 2, contados: 0 }, { zona: 'Cámara', total: 2, contados: 1 }, { zona: 'Sin ubicación', total: 1, contados: 0 }]), zonas);
const sig = cargar('siguientePendienteF5E6');
check('P4 el siguiente pendiente salta los contados y vuelve al principio; sin pendientes, -1',
  sig(lista, 2) === 4 && sig(lista, 4) === 0 && sig(lista.map((x) => ({ ...x, item: { conteo: '1' } })), 0) === -1, [sig(lista, 2), sig(lista, 4)]);

// ---------- R: la pieza montada ----------
const ConteoUnoAUno = cargar('ConteoUnoAUnoF5E6');
const textoDe = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const boton = (re) => [...document.querySelectorAll('button')].find((b) => re.test(textoDe(b)) || re.test(b.getAttribute('aria-label') || ''));
const casilla = () => document.querySelector('input[data-cantidad-uno]');
const nombreActual = () => textoDe(document.querySelector('[data-producto-uno]'));
function escribir(input, valor) {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(input, valor);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
}
let root = null;
let guardados = [];
let cerrado = 0;
async function montar(itemsIniciales = items) {
  if (root) await act(async () => root.unmount());
  document.body.innerHTML = '<div id="root"></div>';
  guardados = []; cerrado = 0;
  function Envoltura() {
    const [conteo, setConteo] = React.useState({ id: 'CT1', fecha: '2026-12-28', items: itemsIniciales.map((x) => ({ ...x })) });
    const actualizarConteoItem = (conteoId, productoId, campo, valor) => {
      guardados.push([conteoId, productoId, campo, valor]);
      setConteo((c) => ({ ...c, items: c.items.map((it) => it.productoId === productoId ? { ...it, [campo]: valor } : it) }));
    };
    return React.createElement(ConteoUnoAUno, { conteo, productoPorId, actualizarConteoItem, onCerrar: () => { cerrado += 1; } });
  }
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(React.createElement(Envoltura)));
}

await montar();
check('R1 abre en el primer pendiente («Aceite», Almacén seco), con su unidad y su zona', /Aceite/.test(nombreActual()) && /Almacén seco/.test(textoDe(document.body)) && /\bl\b/.test(textoDe(document.querySelector('[data-unidad-uno]'))), nombreActual());
check('R2 el progreso dice cuántos van de cuántos (1 de 5) con una barra accesible', /1 de 5 contados/.test(textoDe(document.body))
  && document.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow') === '1' && document.querySelector('[role="progressbar"]')?.getAttribute('aria-valuemax') === '5', textoDe(document.body).slice(0, 200));
check('R3 la casilla es grande, con teclado numérico y nombre accesible', casilla()?.getAttribute('inputmode') === 'decimal' && casilla()?.getAttribute('aria-label') === 'Cantidad contada de Aceite'
  && /\.la-uno-cantidad\s*\{[^}]*font-size:\s*28px/.test(document.querySelector('style[data-contar-uno]')?.textContent || '') && casilla()?.className.includes('la-uno-cantidad'));
check('R4 los botones miden al menos 48 px de alto', /\.la-uno-boton\s*\{[^}]*min-height:\s*48px/.test(document.querySelector('style[data-contar-uno]')?.textContent || '')
  // Órbita fija la altura de todos los controles con var(--la-control-height) !important (44 px): la variable se sube a 48 px en el propio botón.
  && /\.la-uno-boton\s*\{[^}]*--la-control-height:\s*48px/.test(document.querySelector('style[data-contar-uno]')?.textContent || '')
  && ['Anterior', 'Saltar', 'Guardar y siguiente'].every((t) => boton(new RegExp('^' + t + '$'))?.className.includes('la-uno-boton')));

await act(async () => { escribir(casilla(), '4'); });
await act(async () => { casilla().dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
check('R5 Intro guarda con la misma función del conteo y pasa al siguiente pendiente', JSON.stringify(guardados.at(-1)) === JSON.stringify(['CT1', 'E', 'conteo', '4']) && /Botellas/.test(nombreActual()), [guardados, nombreActual()]);
check('R6 el progreso sube (2 de 5)', /2 de 5 contados/.test(textoDe(document.body)));

check('R7 un producto en cajas se puede contar en cajas', !!boton(/^En cajas \(6\/caja\)$/));
await act(async () => boton(/^En cajas \(6\/caja\)$/).click());
await act(async () => { escribir(casilla(), '3'); });
check('R8 en cajas dice cuántas unidades son', /= 18 unidad/.test(textoDe(document.body)), textoDe(document.body).slice(0, 300));
await act(async () => boton(/^Guardar y siguiente$/).click());
check('R9 en cajas guarda las unidades (3 cajas × 6 = 18) y pasa a «Azúcar» (salta «Café», ya contado)', JSON.stringify(guardados.at(-1)) === JSON.stringify(['CT1', 'B', 'conteo', '18']) && /Azúcar/.test(nombreActual()), [guardados.at(-1), nombreActual()]);
check('R10 la casilla vuelve a unidades en el producto siguiente', !document.body.textContent.includes('= 18'));

const textoPanel = textoDe(document.body);
check('R11 nunca enseña la cantidad esperada (Azúcar tiene 37,5 kg y no sale)', !/37[,.]5/.test(textoPanel) && !/esperad|teóric|sistema/i.test(textoPanel), textoPanel.slice(0, 300));

await act(async () => boton(/^Guardar y siguiente$/).click());
check('R12 guardar vacío no guarda y explica qué hacer', guardados.length === 2 && document.querySelector('[role="alert"]') && /Escribe la cantidad o pulsa «Saltar»/.test(textoDe(document.querySelector('[role="alert"]'))));
await act(async () => { escribir(casilla(), '-2'); });
await act(async () => boton(/^Guardar y siguiente$/).click());
check('R13 una cantidad negativa no se guarda', guardados.length === 2 && /Escribe una cantidad de 0 o más/.test(textoDe(document.querySelector('[role="alert"]'))));
await act(async () => boton(/^Saltar$/).click());
check('R14 «Saltar» lo deja pendiente y pasa al siguiente', guardados.length === 2 && /Detergente/.test(nombreActual()) && /Sin ubicación/.test(textoDe(document.body)), nombreActual());
await act(async () => boton(/^Anterior$/).click());
check('R15 «Anterior» vuelve atrás y enseña lo ya contado («Café», 1)', /Café/.test(nombreActual()) && casilla().value === '1', [nombreActual(), casilla()?.value]);

const zona = document.querySelector('select[aria-label="Zona"]');
check('R16 se puede elegir la zona, y cada una dice cuántos lleva contados', zona && [...zona.options].map((o) => textoDe(o)).join('|') === 'Todas las zonas (3 de 5)|Almacén seco (2 de 2)|Cámara (1 de 2)|Sin ubicación (0 de 1)', zona && [...zona.options].map((o) => textoDe(o)));
await act(async () => { zona.value = 'Cámara'; zona.dispatchEvent(new window.Event('change', { bubbles: true })); });
check('R17 en una zona solo salen sus productos y su progreso (1 de 2)', /Azúcar/.test(nombreActual()) && /1 de 2 contados/.test(textoDe(document.body)), [nombreActual(), textoDe(document.body).slice(0, 200)]);
await act(async () => { escribir(casilla(), '2.5'); });
await act(async () => boton(/^Guardar y siguiente$/).click());
check('R18 al terminar la zona lo dice y ofrece otra zona o volver a la lista', /Has contado los 2 productos de Cámara/.test(textoDe(document.body)) && !!boton(/^Elegir otra zona$/) && !!boton(/^Volver a la lista$/), textoDe(document.body).slice(0, 300));
await act(async () => boton(/^Volver a la lista$/).click());
check('R19 «Volver a la lista» cierra el modo', cerrado === 1);

await montar(items.map((x) => ({ ...x, conteo: '1' })));
check('R20 si ya está todo contado lo dice desde el principio', /Has contado los 5 productos/.test(textoDe(document.body)) && !casilla());

if (root) await act(async () => root.unmount());
console.log(`\nF5E6A_CONTAR_UNO=${fallos ? `FAIL (${fallos})` : 'OK'}`);
process.exit(fallos ? 1 : 0);
