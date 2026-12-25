// Fase 5, entrega 6c: «Producción del día» con − y + en Producción.
//
// El problema: registrar lo que se hace cada día era rellenar el formulario completo receta a receta: elegir la ficha,
// las unidades, revisar ingredientes y costes, y confirmar. El plan pide menos de 20 segundos.
//
// E  fuente.js y su copia legible: piezas y Producción idénticas; se sigue registrando con producir().
// P  las reglas: recetas habituales (las de los últimos 30 días; si no hay, todas las que tienen producto de venta),
//    lo que gasta cada una y el stock que falta, contando lo que gastan las de arriba.
// R  la pieza REAL montada con React 18 en jsdom, y la pantalla de Producción para «Abrir en el formulario completo».
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/f5e6c-producir-ui-runtime.mjs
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

const PIEZAS = ['recetasHabitualesF5E6', 'gastoProduccionDiaF5E6', 'cssProduccionDiaF5E6', 'ProduccionDelDiaF5E6'];
const faltan = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas de la producción del día existen y la copia legible es idéntica', faltan.length === 0, faltan.join(', '));
check('E2 Producción es idéntica en las dos copias', extraer(fuente, 'Produccion') === extraer(espejo, 'Produccion'));
const pr = extraer(fuente, 'Produccion') || '';
check('E3 Producción pone la producción del día arriba, con la misma función producir', pr.includes('createElement(ProduccionDelDiaF5E6, { fichasCosto, productos, ordenesProduccion, producir, onAbrirCompleto: abrirCompletoF5E6 })'));

// ---------- datos ----------
const PRODUCTOS = [
  { id: 'HA', nombre: 'Harina', unidad: 'kg', stock: 5, costo: 1 },
  { id: 'HU', nombre: 'Huevos', unidad: 'unidad', stock: 6, costo: 0.2 },
  { id: 'MA', nombre: 'Mantequilla', unidad: 'kg', stock: 0.1, costo: 8 },
  { id: 'CR', nombre: 'Croissant', unidad: 'unidad', tipo: 'elaborado', stock: 0 },
  { id: 'PA', nombre: 'Pan', unidad: 'unidad', tipo: 'elaborado', stock: 0 },
  { id: 'GA', nombre: 'Galleta', unidad: 'unidad', tipo: 'elaborado', stock: 0 },
];
const FICHAS = [
  { id: 'F_CR', nombre: 'Croissant', rendimiento: 12, productoVinculadoId: 'CR', empaque: 1.2, manoObra: 6, gastosGenerales: 0.6, componentes: [{ productoId: 'HA', cantidad: 1 }, { productoId: 'MA', cantidad: 0.5 }] },
  { id: 'F_PA', nombre: 'Pan', rendimiento: 10, productoVinculadoId: 'PA', empaque: 0.5, manoObra: 4, gastosGenerales: 0, componentes: [{ productoId: 'HA', cantidad: 2 }, { productoId: 'HU', cantidad: 2 }] },
  { id: 'F_GA', nombre: 'Galleta', rendimiento: 20, productoVinculadoId: 'GA', componentes: [{ productoId: 'HA', cantidad: 0.5 }, { productoId: 'HU', cantidad: 1 }, { productoId: null, nombre: 'Agua', cantidad: 1 }] },
  { id: 'F_TA', nombre: 'Tarta', rendimiento: 1, productoVinculadoId: null, componentes: [{ productoId: 'HA', cantidad: 1 }] },
];
const O = (fichaId, fecha) => ({ id: fichaId + fecha, fichaId, fecha, unidadesBuenas: 10 });
const ORDENES = [O('F_PA', '2026-12-27'), O('F_PA', '2026-12-20'), O('F_PA', '2026-12-01'), O('F_GA', '2026-12-26'), ...[1, 2, 3, 4, 5].map((d) => O('F_CR', `2026-11-0${d}`))];
const HOY = '2026-12-28';

// ---------- P ----------
const habituales = cargar('recetasHabitualesF5E6');
const h1 = habituales({ fichasCosto: FICHAS, ordenesProduccion: ORDENES, hoy: HOY });
check('P1 habituales: las hechas en los últimos 30 días, de más a menos veces (Pan 3, Galleta 1); el Croissant de hace 50 días no', h1.habituales === true && JSON.stringify(h1.lista.map((x) => [x.ficha.id, x.veces])) === JSON.stringify([['F_PA', 3], ['F_GA', 1]]), h1.lista?.map((x) => [x.ficha.id, x.veces]));
const h2 = habituales({ fichasCosto: FICHAS, ordenesProduccion: [], hoy: HOY });
check('P2 sin producciones recientes: todas las que tienen producto de venta, por nombre; la Tarta (sin producto) nunca', h2.habituales === false && JSON.stringify(h2.lista.map((x) => x.ficha.id)) === JSON.stringify(['F_CR', 'F_GA', 'F_PA']), h2.lista?.map((x) => x.ficha.id));
const h3 = habituales({ fichasCosto: FICHAS, ordenesProduccion: ORDENES, hoy: HOY, todas: true });
check('P3 «todas»: primero las habituales y después el resto por nombre', JSON.stringify(h3.lista.map((x) => x.ficha.id)) === JSON.stringify(['F_PA', 'F_GA', 'F_CR']), h3.lista?.map((x) => x.ficha.id));
const gasto = cargar('gastoProduccionDiaF5E6');
const g1 = gasto([{ ficha: FICHAS[1], unidades: 20 }, { ficha: FICHAS[2], unidades: 60 }, { ficha: FICHAS[0], unidades: 12 }], PRODUCTOS);
check('P4 lo que gasta cada receta (Pan 20: 4 kg de harina y 4 huevos); los ingredientes sin producto no cuentan', JSON.stringify(g1[0].ingredientes.map((i) => [i.productoId, i.cantidad])) === JSON.stringify([['HA', 4], ['HU', 4]]) && g1[1].ingredientes.length === 2, g1[0]?.ingredientes);
check('P5 el stock que falta cuenta lo que gastan las de arriba: a la Galleta (60) ya no le llegan harina ni huevos tras el Pan; al Croissant le falta mantequilla (la Galleta no resta, porque no se registra)',
  JSON.stringify(g1.map((g) => g.faltan)) === JSON.stringify([[], ['Harina', 'Huevos'], ['Mantequilla']]), g1.map((g) => g.faltan));
const g2 = gasto([{ ficha: FICHAS[1], unidades: 0 }, { ficha: FICHAS[2], unidades: 20 }], PRODUCTOS);
check('P6 una receta a 0 no gasta nada ni resta stock a las demás', g2[0].ingredientes.every((i) => i.cantidad === 0) && g2[1].faltan.length === 0, g2);

// ---------- R: la pieza montada ----------
const ProduccionDelDia = cargar('ProduccionDelDiaF5E6');
const textoDe = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const boton = (re) => [...document.querySelectorAll('button')].find((b) => re.test(b.getAttribute('aria-label') || '') || re.test(textoDe(b)));
const fila = (id) => document.querySelector(`[data-receta-dia="${id}"]`);
const unidades = (id) => fila(id)?.querySelector('input');
let root = null;
let llamadas = [];
let respuesta = () => ({ ok: true });
let abiertos = [];
async function montar(extra = {}) {
  if (root) await act(async () => root.unmount());
  document.body.innerHTML = '<div id="root"></div>';
  llamadas = []; abiertos = [];
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(React.createElement(ProduccionDelDia, {
    fichasCosto: FICHAS, productos: PRODUCTOS, ordenesProduccion: ORDENES, hoy: HOY,
    producir: async (datos) => { llamadas.push(datos); await new Promise((r) => setTimeout(r, 5)); return respuesta(datos); },
    onAbrirCompleto: (id, u) => abiertos.push([id, u]), ...extra,
  })));
}
const pulsar = async (re) => { const b = boton(re); if (!b) throw new Error('No encuentro el botón ' + re); await act(async () => b.click()); };
const esperar = async () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });

await montar();
check('R1 «Producción del día» enseña las habituales (Pan y Galleta) y dice de dónde salen', /Producción del día/.test(textoDe(document.body)) && !!fila('F_PA') && !!fila('F_GA') && !fila('F_CR') && !fila('F_TA')
  && /las que más has hecho en los últimos 30 días/i.test(textoDe(document.body)), textoDe(document.body).slice(0, 300));
check('R2 los botones − y + dicen a qué receta se refieren y miden al menos 48 px', boton(/^Una tanda más de Pan$/)?.className.includes('la-dia-boton') && boton(/^Una tanda menos de Pan$/)?.className.includes('la-dia-boton')
  && /\.la-dia-boton\s*\{[^}]*min-height:\s*48px/.test(document.querySelector('style[data-produccion-dia]')?.textContent || '')
  // Órbita fija la altura de todos los controles con var(--la-control-height) !important (44 px): la variable se sube a 48 px en el propio botón.
  && /\.la-dia-boton\s*\{[^}]*--la-control-height:\s*48px/.test(document.querySelector('style[data-produccion-dia]')?.textContent || ''));
await pulsar(/^Una tanda más de Pan$/);
await pulsar(/^Una tanda más de Pan$/);
check('R3 + suma una tanda (10 uds del Pan): 20 uds, 2 tandas, y dice lo que gasta', unidades('F_PA').value === '20' && /2 tandas/.test(textoDe(fila('F_PA'))) && /Gasta: Harina 4 kg · Huevos 4 unidad/.test(textoDe(fila('F_PA'))), [unidades('F_PA')?.value, textoDe(fila('F_PA'))]);
await pulsar(/^Una tanda menos de Pan$/);
check('R4 − resta una tanda (10)', unidades('F_PA').value === '10' && /1 tanda\b/.test(textoDe(fila('F_PA'))));
await pulsar(/^Ver todas las recetas$/);
check('R5 «Ver todas las recetas» añade el Croissant (no la Tarta, sin producto de venta)', !!fila('F_CR') && !fila('F_TA'));
await pulsar(/^Una tanda más de Croissant$/);
check('R6 si falta stock lo dice y ofrece el formulario completo', /Falta stock de Mantequilla/.test(textoDe(fila('F_CR'))) && !!boton(/^Abrir Croissant en el formulario completo$/), textoDe(fila('F_CR')));
check('R6b el botón «Abrir en el formulario completo» va en su propia línea, no dentro del texto rojo', (() => { const b = boton(/^Abrir Croissant en el formulario completo$/); const aviso = [...fila('F_CR').querySelectorAll('div')].find((d) => /^Falta stock de Mantequilla/.test(textoDe(d))); return !!b && !!aviso && !aviso.contains(b); })());
await pulsar(/^Abrir Croissant en el formulario completo$/);
check('R7 «Abrir en el formulario completo» pasa la receta y las unidades', JSON.stringify(abiertos) === JSON.stringify([['F_CR', 12]]), abiertos);
await pulsar(/^Una tanda más de Galleta$/);
check('R8 antes de registrar dice qué se registra y qué no', /Se registran 2 recetas: Pan 10 uds, Galleta 20 uds/.test(textoDe(document.body)) && /Croissant no: falta stock/.test(textoDe(document.body)), textoDe(document.querySelector('[data-resumen-dia]')));
const bReg = boton(/^Registrar la producción del día$/);
await act(async () => { bReg.click(); bReg.click(); });
await esperar();
check('R9 registra cada receta una vez (aunque se pulse dos veces), en orden, sin la que no tiene stock', llamadas.length === 2 && llamadas[0].fichaId === 'F_PA' && llamadas[1].fichaId === 'F_GA', llamadas.map((l) => l.fichaId));
const pan = llamadas[0] || {};
check('R10 a producir le llegan los mismos datos que con el formulario: unidades, ingredientes de la receta y costes de la tanda',
  pan.unidadesDeseadas === 10 && pan.unidadesBuenas === 10 && JSON.stringify(pan.ingredientesReales.map((i) => [i.productoId, i.cantidadTeorica, i.cantidadReal, i.stockDisponible])) === JSON.stringify([['HA', 2, 2, 5], ['HU', 2, 2, 6]])
  && pan.empaqueReal === 0.5 && pan.manoObraReal === 4 && pan.gastosGeneralesReal === 0 && pan.notas === 'Producción del día', pan);
check('R11 dice lo registrado y deja esas recetas a 0', /Registrado: Pan 10 uds, Galleta 20 uds/.test(textoDe(document.body)) && unidades('F_PA').value === '0' && unidades('F_GA').value === '0', textoDe(document.querySelector('[role="status"]')));

await montar();
respuesta = (d) => d.fichaId === 'F_GA' ? { ok: false, error: 'Sin conexión con el servidor.' } : { ok: true };
await pulsar(/^Una tanda más de Pan$/);
await pulsar(/^Una tanda más de Galleta$/);
await pulsar(/^Registrar la producción del día$/);
await esperar();
check('R12 si una falla, dice cuál y por qué; la que salió bien queda a 0 y la otra conserva sus unidades', /No se pudo registrar Galleta: Sin conexión con el servidor/.test(textoDe(document.querySelector('[role="alert"]'))) && unidades('F_PA').value === '0' && unidades('F_GA').value === '20', [textoDe(document.body).slice(0, 400)]);
respuesta = () => ({ ok: true });
await pulsar(/^Registrar la producción del día$/);
await esperar();
check('R13 al volver a pulsar solo se registra la que faltaba', llamadas.length === 3 && llamadas[2].fichaId === 'F_GA', llamadas.map((l) => l.fichaId));

await montar();
await pulsar(/^Registrar la producción del día$/);
check('R14 sin nada elegido no registra nada y explica qué hacer', llamadas.length === 0 && /Elige con \+ cuánto has hecho de cada receta/.test(textoDe(document.querySelector('[role="alert"]'))));

await montar({ ordenesProduccion: [] });
check('R15 sin producciones recientes salen todas las que tienen producto de venta, y lo dice', !!fila('F_CR') && !!fila('F_PA') && !!fila('F_GA') && /Aún no hay producciones recientes/.test(textoDe(document.body)));

// ---------- R: dentro de la pantalla de Producción ----------
const Produccion = cargar('Produccion');
if (root) await act(async () => root.unmount());
document.body.innerHTML = '<div id="root"></div>';
root = createRoot(document.getElementById('root'));
await act(async () => root.render(React.createElement(Produccion, { fichasCosto: FICHAS, productos: PRODUCTOS, ordenesProduccion: [], producir: async () => ({ ok: true }), anularProduccion: async () => ({ ok: true }), traspasarStock: async () => ({ ok: true }) })));
check('R16 la producción del día sale arriba en la pantalla de Producción', !!document.querySelector('[data-produccion-dia]') && !!fila('F_CR'));
await pulsar(/^Una tanda más de Croissant$/);
await pulsar(/^Abrir Croissant en el formulario completo$/);
const selectFicha = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => /Selecciona una ficha/.test(o.textContent)));
const casillaUds = [...document.querySelectorAll('input')].find((i) => i.value === '12' && !i.closest('[data-produccion-dia]'));
check('R17 el formulario completo queda con el Croissant, 12 unidades y el aviso de stock que falta', selectFicha?.value === 'F_CR' && !!casillaUds && /CONFIRMO/.test(textoDe(document.body)), [selectFicha?.value, !!casillaUds]);

if (root) await act(async () => root.unmount());
console.log(`\nF5E6C_PRODUCIR=${fallos ? `FAIL (${fallos})` : 'OK'}`);
process.exit(fallos ? 1 : 0);
