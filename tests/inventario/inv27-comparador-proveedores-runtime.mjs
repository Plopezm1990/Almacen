// INV-27 (fase 4, entrega 6): comparador de proveedores.
//
// El problema: al recibir un albarán se guardan el proveedor, la fecha y el importe de cada línea, pero ninguna
// pantalla compara lo que cuesta el mismo producto en cada proveedor. Se compra por costumbre.
//
// La regla: con los albaranes confirmados del local se calcula, por producto y proveedor, el precio sin IVA por
// unidad útil (€/kg, €/l o €/unidad), aunque uno venda en cajas o sacos y otro a granel.
//
// E  fuente.js y su copia legible: piezas idénticas; Proveedores ofrece «Comparar precios» solo a quien ve albaranes.
// P  el cálculo: cajas y kilos, envases de distinto tamaño, gramos, precio que cambia, exclusiones, precio antiguo.
// R  la pantalla REAL montada con React 18 en jsdom.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/inv27-comparador-proveedores-runtime.mjs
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

// ---------- E: las piezas y el cableado ----------
const PIEZAS = ['precioUtilINV27', 'compararProveedoresINV27', 'precioUtilTextoINV27', 'ComparadorProveedoresINV27', 'cssComparadorINV27'];
const faltan = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas del comparador existen y la copia legible es idéntica', faltan.length === 0, faltan.join(', '));
check('E2 Proveedores es idéntica en las dos copias', !!extraer(fuente, 'Proveedores') && extraer(fuente, 'Proveedores') === extraer(espejo, 'Proveedores'));
const llamadaProveedores = (fuente.match(/createElement\(Proveedores, \{[^\n]*/) || [''])[0];
check('E3 la aplicación pasa a Proveedores los albaranes y productos del local, y «Comparar precios» solo a quien ve albaranes',
  /albaranes: albaranesDelLocalActivo/.test(llamadaProveedores) && /productos: productosDelLocalActivo/.test(llamadaProveedores)
  && /verPrecios: puedeVerPanelRediseno\("albaranes"\)/.test(llamadaProveedores) && /localActivoId/.test(llamadaProveedores), llamadaProveedores.slice(0, 400));
const espejoLlamada = (espejo.match(/createElement\(Proveedores, \{[^\n]*/) || [''])[0];
check('E4 la copia legible pasa lo mismo a Proveedores', espejoLlamada === llamadaProveedores);
check('E5 no se toca la base de datos: el comparador no llama al servidor', !/rpc\(|getSupabaseClient|storage\.set/.test((extraer(fuente, 'compararProveedoresINV27') || '') + (extraer(fuente, 'ComparadorProveedoresINV27') || '')));

const indexHtml = leer('index.html');
check('E6 index.html pide la versión nueva de fuente.js', /fuente\.js\?v=(inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(indexHtml), (indexHtml.match(/fuente\.js\?v=[^"]*/) || [''])[0]);

// ---------- P: el cálculo ----------
const HOY = '2026-12-26';
const PRODUCTOS = [
  { id: 'HAR', nombre: 'Harina', unidad: 'kg', localId: 'L1' },
  { id: 'RON', nombre: 'Ron', unidad: 'botella', localId: 'L1' },
  { id: 'AZA', nombre: 'Azafrán', unidad: 'g', localId: 'L1' },
  { id: 'SAL', nombre: 'Sal', unidad: 'kg', localId: 'L1' },
  { id: 'VAS', nombre: 'Vaso', unidad: 'unidad', localId: 'L1' },
  { id: 'OTR', nombre: 'Producto de otro local', unidad: 'kg', localId: 'L2' },
];
const PROVEEDORES = [{ id: 'PA', nombre: 'Molinos Uno' }, { id: 'PB', nombre: 'Granel Dos' }];
let n = 0;
const alb = (proveedorId, fecha, lineas, extra = {}) => ({ id: `A${++n}`, numero: `N${n}`, localId: 'L1', proveedorId, fecha, estado: 'confirmado', lineas, ...extra });
const ALBARANES = [
  // Harina: Molinos Uno vende sacos de 25 kg (2 sacos, 30 €) → 0,60 €/kg; Granel Dos a granel (10 kg, 7 €) → 0,70 €/kg.
  alb('PA', '2026-12-10', [{ productoId: 'HAR', cantidad: 2, udsPorCaja: 25, tipoUnidad: 'unidad', unidadesEntradas: 50, importe: 30 }]),
  alb('PB', '2026-12-12', [{ productoId: 'HAR', cantidad: 10, tipoUnidad: 'peso', unidadesEntradas: 10, importe: 7 }]),
  // Ron por botella: Molinos Uno botella de 70 cl a 7 € → 10 €/l; Granel Dos botella de 1 l a 9 € → 9 €/l.
  alb('PA', '2026-12-01', [{ productoId: 'RON', cantidad: 6, unidadesEntradas: 6, importe: 42, contenido: '70', unidadContenido: 'cl' }]),
  alb('PB', '2026-12-02', [{ productoId: 'RON', cantidad: 6, unidadesEntradas: 6, importe: 54, contenido: '1', unidadContenido: 'litro' }]),
  // Azafrán en gramos: 50 g por 250 € → 5.000 €/kg. Solo un proveedor.
  alb('PA', '2026-11-20', [{ productoId: 'AZA', cantidad: 50, unidadesEntradas: 50, importe: 250 }]),
  // Sal: el precio cambia. 1,00 €/kg en octubre (100 kg) y 1,10 €/kg en diciembre (50 kg). El coste de recepción manda.
  alb('PA', '2026-10-01', [{ productoId: 'SAL', unidadesEntradas: 100, importe: 999, costoUnitarioINV11: 1 }]),
  alb('PA', '2026-12-01', [{ productoId: 'SAL', unidadesEntradas: 50, importe: 55 }]),
  // Sal en Granel Dos hace más de 3 meses: 0,90 €/kg.
  alb('PB', '2026-08-15', [{ productoId: 'SAL', unidadesEntradas: 20, importe: 18 }]),
  // Vaso: uno con contenido y otro sin él → se compara por unidad.
  alb('PA', '2026-12-05', [{ productoId: 'VAS', unidadesEntradas: 100, importe: 10, contenido: '250', unidadContenido: 'ml' }]),
  alb('PB', '2026-12-06', [{ productoId: 'VAS', unidadesEntradas: 100, importe: 8 }]),
  // Lo que no cuenta:
  alb('PB', '2026-12-20', [{ productoId: 'HAR', unidadesEntradas: 10, importe: 1 }], { estado: 'anulado' }),
  alb('PB', '2026-12-20', [{ productoId: 'HAR', unidadesEntradas: 10, importe: 1 }], { estado: 'borrador' }),
  alb('PB', '2026-12-20', [{ productoId: 'HAR', unidadesEntradas: 10, importe: 1 }], { localId: 'L2' }),
  alb('PB', '2026-12-20', [{ productoId: 'OTR', unidadesEntradas: 10, importe: 1 }]),
  alb('PB', '2026-12-20', [{ productoId: '', unidadesEntradas: 10, importe: 1 }, { productoId: 'HAR', unidadesEntradas: 0, importe: 5 }, { productoId: 'HAR', unidadesEntradas: 5, importe: 0 }]),
  // Proveedor que ya no está en la lista: se usa el nombre guardado en el albarán.
  alb('PZ', '2026-12-15', [{ productoId: 'AZA', unidadesEntradas: 10, importe: 60 }], { proveedorSnapshot: { id: 'PZ', nombre: 'Especias Antiguas' } }),
];
const comparar = cargar('compararProveedoresINV27');
const precioUtil = cargar('precioUtilINV27');
const r = comparar({ albaranes: ALBARANES, productos: PRODUCTOS, proveedores: PROVEEDORES, localId: 'L1', hoy: HOY });
const prod = (id) => r.productos.find((x) => x.productoId === id);
const prov = (id, p) => prod(id)?.proveedores.find((x) => x.proveedorId === p);
const cerca = (a, b) => Math.abs(Number(a) - b) < 1e-6;

check('P1 cajas y kilos: el saco de 25 kg sale a 0,60 €/kg y el granel a 0,70 €/kg', cerca(prov('HAR', 'PA')?.ultimo.precio, 0.6) && cerca(prov('HAR', 'PB')?.ultimo.precio, 0.7) && prod('HAR')?.unidadUtil === 'kg', prod('HAR'));
check('P2 el más barato va primero y los demás dicen cuánto más caros son (+16,7 %)', prod('HAR')?.proveedores[0].proveedorId === 'PA' && prod('HAR')?.proveedores[0].masBarato === true
  && cerca(Math.round(prov('HAR', 'PB').difPct * 10) / 10, 16.7) && prov('HAR', 'PB').masBarato === false, prod('HAR')?.proveedores);
check('P3 envases distintos: 70 cl a 7 € (10 €/l) frente a 1 l a 9 € (9 €/l); gana el de 1 l', prod('RON')?.unidadUtil === 'l' && cerca(prov('RON', 'PA')?.ultimo.precio, 10) && cerca(prov('RON', 'PB')?.ultimo.precio, 9) && prod('RON').proveedores[0].proveedorId === 'PB', prod('RON'));
check('P4 gramos se comparan en €/kg (50 g por 250 € → 5.000 €/kg)', prod('AZA')?.unidadUtil === 'kg' && cerca(prov('AZA', 'PA')?.ultimo.precio, 5000), prod('AZA'));
check('P5 el precio que cambia: el último es el de diciembre (1,10) y se dice que subió un 10 %', cerca(prov('SAL', 'PA')?.ultimo.precio, 1.1) && prov('SAL', 'PA').ultimo.fecha === '2026-12-01'
  && cerca(prov('SAL', 'PA').anterior?.precio, 1) && cerca(Math.round(prov('SAL', 'PA').cambioPct * 10) / 10, 10) && prov('SAL', 'PA').compras === 2, prov('SAL', 'PA'));
check('P6 el coste de recepción guardado (costoUnitarioINV11) manda sobre el importe', cerca(prov('SAL', 'PA')?.anterior?.precio, 1));
check('P7 precio medio ponderado por cantidad: (100×1 + 50×1,10) / 150 = 1,0333', cerca(Math.round(prov('SAL', 'PA')?.medio * 1e4) / 1e4, 1.0333), prov('SAL', 'PA')?.medio);
check('P8 un precio de hace más de 90 días se marca como antiguo', prov('SAL', 'PB')?.antiguo === true && prov('SAL', 'PA')?.antiguo === false, [prov('SAL', 'PB'), prov('SAL', 'PA')]);
check('P9 si a algún proveedor le falta el contenido del envase, se compara por unidad y se avisa', prod('VAS')?.unidadUtil === 'unidad' && prod('VAS')?.faltaContenido === true
  && cerca(prov('VAS', 'PA')?.ultimo.precio, 0.1) && cerca(prov('VAS', 'PB')?.ultimo.precio, 0.08), prod('VAS'));
check('P10 no cuentan albaranes anulados, en borrador, de otro local, productos de otro local ni líneas sin producto, cantidad o importe',
  prov('HAR', 'PB')?.compras === 1 && cerca(prov('HAR', 'PB')?.ultimo.precio, 0.7) && !prod('OTR') && prod('HAR')?.proveedores.length === 2, [prov('HAR', 'PB'), !!prod('OTR')]);
check('P11 proveedor que ya no está en la lista: se usa el nombre guardado en el albarán', prov('AZA', 'PZ')?.nombre === 'Especias Antiguas' && prov('HAR', 'PA')?.nombre === 'Molinos Uno', prov('AZA', 'PZ'));
const varios = (x) => x.proveedores.length > 1;
const difMax = (x) => varios(x) ? x.proveedores.at(-1).difPct : -1;
check('P12 orden: primero los productos con dos o más proveedores, de mayor a menor diferencia',
  r.productos.every((x, i, l) => i === 0 || (varios(l[i - 1]) && !varios(x)) || (varios(l[i - 1]) === varios(x) && difMax(l[i - 1]) >= difMax(x)))
  && varios(r.productos[0]), r.productos.map((x) => [x.productoId, x.proveedores.length, x.proveedores.at(-1)?.difPct]));
check('P13 sin albaranes no hay productos', comparar({ albaranes: [], productos: PRODUCTOS, proveedores: PROVEEDORES, localId: 'L1', hoy: HOY }).productos.length === 0);
check('P14 precioUtil: kg tal cual, ml a litros, unidad sin contenido por unidad',
  JSON.stringify(precioUtil({ unidad: 'kg' }, {}, 2)) === JSON.stringify({ precio: 2, unidad: 'kg' })
  && JSON.stringify(precioUtil({ unidad: 'ml' }, {}, 0.002)) === JSON.stringify({ precio: 2, unidad: 'l' })
  && JSON.stringify(precioUtil({ unidad: 'unidad' }, {}, 0.5)) === JSON.stringify({ precio: 0.5, unidad: 'unidad' }),
  [precioUtil({ unidad: 'kg' }, {}, 2), precioUtil({ unidad: 'ml' }, {}, 0.002), precioUtil({ unidad: 'unidad' }, {}, 0.5)]);
const texto = cargar('precioUtilTextoINV27');
check('P15 el precio se escribe con coma y la unidad útil: «0,60 €/kg», «0,045 €/unidad»', texto(0.6, 'kg') === '0,60 €/kg' && texto(0.045, 'unidad') === '0,045 €/unidad' && texto(12345, 'kg') === '12.345,00 €/kg', [texto(0.6, 'kg'), texto(0.045, 'unidad'), texto(12345, 'kg')]);

// ---------- R: la pantalla montada ----------
const textoDe = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const boton = (re) => [...document.querySelectorAll('button')].find((b) => re.test(b.getAttribute('aria-label') || '') || re.test(textoDe(b)));
const tarjeta = (id) => document.querySelector(`[data-comparar-producto="${id}"]`);
function escribir(input, valor) {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(input, valor);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
}
let root = null;
async function montar(el) {
  if (root) await act(async () => root.unmount());
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(el));
}
const Comparador = cargar('ComparadorProveedoresINV27');
await montar(React.createElement(Comparador, { albaranes: ALBARANES, productos: PRODUCTOS, proveedores: PROVEEDORES, localId: 'L1', hoy: HOY }));
const raiz = () => document.querySelector('[data-comparador-proveedores]');
check('R1 explica de dónde salen los precios', /Precios sin IVA por unidad útil/.test(textoDe(raiz())) && /albaranes confirmados de este local/.test(textoDe(raiz())), textoDe(raiz()).slice(0, 200));
check('R2 la harina: Molinos Uno primero a 0,60 €/kg y marcado como el más barato; Granel Dos a 0,70 €/kg, +16,7 %',
  /Molinos Uno.*0,60 €\/kg.*Más barato.*Granel Dos.*0,70 €\/kg.*\+16,7 %/.test(textoDe(tarjeta('HAR'))), textoDe(tarjeta('HAR')));
check('R3 cada fila dice la fecha de la última compra', /10\/12\/2026/.test(textoDe(tarjeta('HAR'))) && /12\/12\/2026/.test(textoDe(tarjeta('HAR'))), textoDe(tarjeta('HAR')));
check('R4 el precio antiguo y la subida se ven en la fila', /Precio de hace más de 3 meses/.test(textoDe(tarjeta('SAL'))) && /Subió un 10,0 % desde la compra anterior/.test(textoDe(tarjeta('SAL'))), textoDe(tarjeta('SAL')));
check('R5 si falta el contenido del envase, lo dice', /Falta el contenido del envase en algún albarán: se compara por unidad/.test(textoDe(tarjeta('VAS'))), textoDe(tarjeta('VAS')));
const casillaSolo = () => document.querySelector('input[type="checkbox"][data-solo-varios]');
check('R6 por defecto solo salen productos con más de un proveedor', casillaSolo()?.checked === true && !!tarjeta('RON') && !!tarjeta('HAR'));
await montar(React.createElement(Comparador, { albaranes: ALBARANES.filter((a) => a.proveedorId !== 'PZ'), productos: PRODUCTOS, proveedores: PROVEEDORES, localId: 'L1', hoy: HOY }));
check('R7 el azafrán, con un solo proveedor, no sale con el filtro puesto', !tarjeta('AZA'));
await act(async () => casillaSolo().click());
check('R8 al quitar el filtro sale, diciendo que solo hay un proveedor', !!tarjeta('AZA') && /Solo se compra a un proveedor/.test(textoDe(tarjeta('AZA'))), textoDe(tarjeta('AZA')));
const buscador = () => document.querySelector('input[data-buscar-comparar]');
check('R9 el buscador tiene nombre accesible', buscador()?.getAttribute('aria-label') === 'Buscar producto');
await act(async () => escribir(buscador(), 'har'));
check('R10 buscar «har» deja solo la harina', !!tarjeta('HAR') && !tarjeta('RON') && !tarjeta('SAL'));
await act(async () => escribir(buscador(), 'zzz'));
check('R11 sin resultados lo dice', /Ningún producto coincide con «zzz»/.test(textoDe(raiz())), textoDe(raiz()));
await montar(React.createElement(Comparador, { albaranes: [], productos: PRODUCTOS, proveedores: PROVEEDORES, localId: 'L1', hoy: HOY }));
check('R12 sin albaranes: lista vacía que explica qué hacer', /Todavía no hay albaranes confirmados con precio en este local/.test(textoDe(raiz())) && /Confirma los albaranes al recibir la mercancía/.test(textoDe(raiz())), textoDe(raiz()));
await montar(React.createElement(Comparador, { albaranes: ALBARANES.filter((a) => a.proveedorId === 'PA'), productos: PRODUCTOS, proveedores: PROVEEDORES, localId: 'L1', hoy: HOY }));
check('R13 con albaranes de un solo proveedor y el filtro puesto, explica que aún no hay con qué comparar', /Ningún producto se compra todavía a dos proveedores/.test(textoDe(raiz())), textoDe(raiz()));

// Proveedores: el botón «Comparar precios» solo para quien ve albaranes.
const Proveedores = cargar('Proveedores');
const propsProv = { proveedores: PROVEEDORES.map((p) => ({ ...p, activo: true })), addProveedor: () => {}, updateProveedor: () => {}, deleteProveedor: () => {}, pedidos: [], albaranes: ALBARANES, productos: PRODUCTOS, localActivoId: 'L1' };
await montar(React.createElement(Proveedores, { ...propsProv, verPrecios: false }));
check('R14 sin permiso para ver albaranes no aparece «Comparar precios»', !boton(/^Comparar precios$/) && !raiz());
await montar(React.createElement(Proveedores, { ...propsProv, verPrecios: true }));
const bLista = boton(/^Lista de proveedores$/); const bComparar = boton(/^Comparar precios$/);
check('R15 con permiso hay dos botones; empieza en la lista', !!bLista && !!bComparar && bLista.getAttribute('aria-pressed') === 'true' && bComparar.getAttribute('aria-pressed') === 'false' && !raiz());
await act(async () => bComparar.click());
check('R16 «Comparar precios» abre el comparador y marca el botón', !!raiz() && boton(/^Comparar precios$/).getAttribute('aria-pressed') === 'true' && !!tarjeta('HAR'));
await act(async () => boton(/^Lista de proveedores$/).click());
check('R17 «Lista de proveedores» vuelve a la lista', !raiz() && /Molinos Uno/.test(textoDe(document.body)));
check('R18 los botones de vista miden al menos 44 px', /\.la-cmp-vista\s*\{[^}]*min-height:\s*44px/.test(document.querySelector('style[data-comparador]')?.textContent || '') && boton(/^Comparar precios$/).className.includes('la-cmp-vista'));

if (root) await act(async () => root.unmount());
console.log(`\nINV27_COMPARADOR=${fallos ? `FAIL (${fallos})` : 'OK'}`);
process.exit(fallos ? 1 : 0);
