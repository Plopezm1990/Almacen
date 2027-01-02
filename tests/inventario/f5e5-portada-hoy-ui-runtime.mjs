// Fase 5, entrega 5: portada «Hoy» del almacén.
//
// El problema: el Resumen de almacén enseñaba cuatro cifras sueltas y una lista de «Requieren atención», pero no
// decía qué hacer. Lo que se acaba antes de la próxima entrega, lo que caduca y lo que llega hoy estaba repartido en
// Reportes, el Panel general y Pedidos a proveedor.
//
// E  fuente.js y su copia legible: las piezas son idénticas, el programa pasa los datos nuevos al Resumen e
//    index.html pide una versión nueva.
// P  las reglas REALES, con una fecha fija (lunes 28/12/2026):
//    - la próxima entrega sale de los días de entrega y de reparto del proveedor; sin ellos no se inventa;
//    - «se acaba antes de la próxima entrega» usa el consumo real y exige 14 días de salidas; si no, lo dice;
//    - lo que ya está pedido no se vuelve a pedir; lo elaborado y el utillaje no se piden;
//    - caducidades a 3 días o menos, con «estimado» si no vienen de los lotes del servidor;
//    - pedidos que llegan hoy y pedidos con retraso;
//    - valor del stock, merma de la semana (y la anterior) y diferencia del último conteo, sin inventar costes;
//    - quién ve costes y qué tareas ve cada cargo;
//    - «Usar la vista anterior» se guarda en el equipo y caduca en la fecha fijada.
// R  la pantalla REAL del Resumen de almacén montada con React 18 en jsdom.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/f5e5-portada-hoy-ui-runtime.mjs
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

const PIEZAS = ['diasHastaEntregaF5E5', 'previsionAgotarF5E5', 'caducidadesHoyF5E5', 'pedidosHoyF5E5', 'cifrasHoyF5E5', 'verCostesF5E5', 'tareasHoyF5E5',
  'FIN_VISTA_ANTERIOR_F5E5', 'CLAVE_VISTA_ANTERIOR_F5E5', 'leerVistaAnteriorF5E5', 'guardarVistaAnteriorF5E5', 'cargarMermasPendientesF5E5', 'cssPortadaHoyF5E5', 'PortadaHoyF5E5'];
const faltan = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas de la portada existen y la copia legible es idéntica', faltan.length === 0, faltan.join(', '));
check('E2 el Resumen de almacén es idéntico en las dos copias', extraer(fuente, 'ResumenAlmacen') === extraer(espejo, 'ResumenAlmacen'));
check('E3 index.html pide una versión nueva de fuente.js', /fuente\.js\?v=((f5e5h1|f5e6h1)-20261225|lst1-20261226|inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(leer('index.html')), (leer('index.html').match(/fuente\.js\?v=[^"]*/) || [''])[0]);
for (const [nombre, t] of [['fuente.js', fuente], ['copia legible', espejo]]) {
  const m = t.match(/createElement\(ResumenAlmacen, \{[^}]*\}/);
  const llamada = m ? m[0] : '';
  check(`E4 [${nombre}] el programa pasa al Resumen el cargo, el consumo, los proveedores, los pedidos, las caducidades y los conteos del local`,
    ['rol: miPerfil?.rol || null', 'rotacion: rotacionPorProductoDelLocalActivo', 'proveedorPorId', 'pedidosPendientes: pedidosPendientesDelLocalActivo',
      'lotesCaducidad: lotesCaducidadDelLocalActivoF5E5', 'lotesExactos: lotesServidorINV14.estado === "listo"', 'conteos: conteosDelLocalActivo'].every((x) => llamada.includes(x)), llamada.slice(-400));
  check(`E5 [${nombre}] las caducidades que recibe son solo las de los productos del local`,
    t.includes('const lotesCaducidadDelLocalActivoF5E5 = (0, import_react4.useMemo)(() => lotesCaducidad.filter((l22) => idsProductosDelLocalActivo.has(l22.productoId)), [lotesCaducidad, idsProductosDelLocalActivo]);'));
}
if (faltan.length) { console.log(`\nF5E5_PORTADA_HOY=FAIL (${fallos})`); process.exit(1); }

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

// ---------- P: reglas, con el lunes 28/12/2026 como «hoy» ----------
const HOY = new Date(2026, 11, 28, 10, 0, 0);
const dias = cargar('diasHastaEntregaF5E5');
check('P1 la próxima entrega respeta los días de entrega y espera al siguiente día de reparto (2 días + jueves = 3)', dias({ leadTime: 2, diasReparto: [4] }, HOY) === 3, dias({ leadTime: 2, diasReparto: [4] }, HOY));
check('P2 solo con días de reparto: lo pedido hoy no llega hoy (reparto los lunes = 7 días)', dias({ leadTime: '', diasReparto: [1] }, HOY) === 7, dias({ leadTime: '', diasReparto: [1] }, HOY));
check('P3 solo con días de entrega: esos días', dias({ leadTime: '3' }, HOY) === 3 && dias({ leadTime: 3, diasReparto: [] }, HOY) === 3);
check('P4 sin datos del proveedor no se inventa la entrega', dias(null, HOY) === null && dias({}, HOY) === null && dias({ leadTime: 'x', diasReparto: [] }, HOY) === null);

const prevision = cargar('previsionAgotarF5E5');
const PROV = { PR1: { id: 'PR1', nombre: 'Proveedor uno', leadTime: 2, diasReparto: [4] }, PR2: { id: 'PR2', nombre: 'Proveedor dos' } };
const P = (id, extra) => ({ id, nombre: 'Producto ' + id, tipo: 'materia_prima', unidad: 'kg', stock: 1, stockMinimo: 0, proveedorId: 'PR1', localId: 'L1', ...extra });
const productosP = [P('A', { stock: 4 }), P('B', { stock: 2 }), P('C', { stock: 1 }), P('D', { stock: 0 }), P('E', { tipo: 'elaborado', stock: 0 }),
  P('F', { proveedorId: 'PR2' }), P('G', {}), P('H', { tipo: 'utillaje', stock: 0 }), P('I', { proveedorId: null })];
const rot = (id, consumoDiario, diasConDatos) => ({ id, consumoDiario, diasConDatos });
const rotacionP = [rot('A', 1, 30), rot('B', 1, 30), rot('C', 2, 5), rot('D', null, null), rot('E', 5, 30), rot('F', 1, 30), rot('G', 1, 30), rot('H', 1, 30), rot('I', 1, 30)];
const pedidosP = [{ id: 'PE1', estado: 'Pendiente', fechaEsperada: '2026-12-30', items: [{ productoId: 'G', cantidad: 5 }] }];
const pr = prevision({ productos: productosP, rotacion: rotacionP, proveedorPorId: PROV, pedidosPendientes: pedidosP, hoy: HOY });
const ids = (l) => (l || []).map((x) => x.id).join(',');
check('P5 se acaba antes de la próxima entrega: 2 kg a 1 kg/día con entrega en 3 días (y 4 kg no)', ids(pr.seAcaban) === 'B' && pr.seAcaban[0].diasStock === 2 && pr.seAcaban[0].diasEntrega === 3, pr);
check('P6 con menos de 14 días de salidas, o sin salidas, no se prevé: se dice', ids(pr.sinConsumo) === 'C,D', ids(pr.sinConsumo));
check('P7 sin días de entrega ni de reparto del proveedor (o sin proveedor), no se prevé: se dice', ids(pr.sinReparto) === 'F,I', ids(pr.sinReparto));
check('P8 lo que ya está en un pedido pendiente no se vuelve a pedir', ids(pr.yaPedidos) === 'G', ids(pr.yaPedidos));
check('P9 lo elaborado y el utillaje no aparecen (no se piden al proveedor)', !JSON.stringify(pr).includes('"E"') && !JSON.stringify(pr).includes('"H"'));

const caducidades = cargar('caducidadesHoyF5E5');
const lotesP = [{ id: 'L1', dias: 0, unidades: 2 }, { id: 'L2', dias: 2, unidades: 1, parcial: true }, { id: 'L3', dias: 5, unidades: 3 }, { id: 'L4', dias: -1, unidades: 0 }, { id: 'L5', dias: -2, unidades: 1 }];
const c1 = caducidades(lotesP, { exactos: true });
check('P10 caducan en 3 días o menos (los ya caducados con saldo, también); sin saldo no cuentan', c1.total === 3 && ids(c1.lista) === 'L5,L1,L2', c1);
check('P11 cuántos caducan hoy o ya caducaron', c1.hoy === 2, c1.hoy);
check('P12 un lote con saldo estimado marca el total como estimado; con los lotes del servidor y sin estimados, no', c1.estimado === true && caducidades([lotesP[0]], { exactos: true }).estimado === false);
check('P13 sin los lotes del servidor todo es estimado', caducidades([lotesP[0]], { exactos: false }).estimado === true);

const pedidosHoy = cargar('pedidosHoyF5E5');
const ph = pedidosHoy([{ id: 'H', fechaEsperada: '2026-12-28' }, { id: 'R', fechaEsperada: '2026-12-26' }, { id: 'M', fechaEsperada: '2026-12-29' }, { id: 'S' }, { id: 'X', fechaEsperada: '2026-12-20', estado: 'Recibido' }], HOY);
check('P14 pedidos que llegan hoy y pedidos con retraso (los recibidos no cuentan)', ids(ph.llegan) === 'H' && ids(ph.retrasados) === 'R', ph);

const cifras = cargar('cifrasHoyF5E5');
const productosC = [
  { id: 'A', nombre: 'A', tipo: 'materia_prima', stock: 10, costo: 2 },
  { id: 'B', nombre: 'B', tipo: 'materia_prima', stock: 3, costo: 0 },
  { id: 'C', nombre: 'C', tipo: 'utillaje', stock: 5, costo: 4 },
  { id: 'D', nombre: 'D', tipo: 'materia_prima', stock: 0, costo: 0 },
];
const mov = (id, tipo, cantidad, fecha, extra = {}) => ({ id, operationId: 'op-' + id, tipo, cantidad, fecha, productoId: 'A', ...extra });
const movimientosC = [
  mov('m1', 'MERMA', -2, '2026-12-28T09:00:00', { costoUnitario: 2, motivo: 'Caducado' }),
  mov('m2', 'MERMA', -1, '2026-12-22', { costoUnitario: 2, motivo: 'Roto' }),
  mov('m3', 'MERMA', -1, '2026-12-21', { costoUnitario: 2, motivo: 'Caducado' }),
  mov('m4', 'MERMA', -3, '2026-12-15', { costoUnitario: 2, motivo: 'Caducado' }),
  mov('m5', 'MERMA', -1, '2026-12-27', { motivo: 'Caducado' }),
  mov('m6', 'MERMA', -4, '2026-12-27', { costoUnitario: 2, motivo: 'Autoconsumo' }),
  mov('m7', 'INVENTARIO', -2, '2026-12-21', { documentoOrigenId: 'C1', origen: 'aplicarAjustes' }),
  mov('m8', 'INVENTARIO', 1, '2026-12-21', { documentoOrigenId: 'C1', origen: 'aplicarAjustes', productoId: 'B' }),
  mov('m9', 'INVENTARIO', -9, '2026-12-01', { documentoOrigenId: 'C0', origen: 'aplicarAjustes' }),
];
const conteosC = [{ id: 'C0', completado: true, fecha: '2026-12-01', cerradoEn: '2026-12-01T20:00:00Z' }, { id: 'C1', completado: true, fecha: '2026-12-21', cerradoEn: '2026-12-21T20:00:00Z' }, { id: 'C2', completado: false, fecha: '2026-12-27' }];
const cf = cifras({ productos: productosC, movimientos: movimientosC, conteos: conteosC, hoy: HOY });
check('P15 valor del stock: solo mercancía con coste; cuenta los productos con existencias y sin coste', cf.valor.importe === 20 && cf.valor.sinCoste === 1, cf.valor);
check('P16 merma de la semana (del 22 al 28): importe con el coste del movimiento, sin autoconsumo, y los registros sin coste aparte',
  cf.merma.importe === 6 && cf.merma.registros === 3 && cf.merma.sinCoste === 1, cf.merma);
check('P17 merma de la semana anterior (del 15 al 21) para comparar', cf.merma.anterior === 8, cf.merma.anterior);
check('P18 diferencia del último conteo cerrado con ajustes: importe con el coste del producto y productos que cambiaron',
  cf.conteo && cf.conteo.importe === -4 && cf.conteo.productos === 2 && cf.conteo.fecha === '2026-12-21' && cf.conteo.sinCoste === 1, cf.conteo);
check('P19 sin conteos cerrados, la diferencia no se inventa', cifras({ productos: productosC, movimientos: [], conteos: [], hoy: HOY }).conteo === null);

const verCostes = cargar('verCostesF5E5');
check('P20 ve costes el Propietario y quien tiene Saldo de almacén o Reportes; Cocina (mermas y producción) no',
  verCostes({ rol: 'Propietario', itemsPermitidos: null }) === true && verCostes({ rol: 'Encargado', itemsPermitidos: ['resumen_almacen', 'saldo'] }) === true
  && verCostes({ rol: 'Encargado', itemsPermitidos: ['reportes'] }) === true && verCostes({ rol: 'Cajero/a', itemsPermitidos: ['resumen_almacen', 'mermas', 'produccion'] }) === false);

const tareas = cargar('tareasHoyF5E5');
const base = {
  prevision: pr, caducidades: c1, pedidos: ph, recordatorioConteo: [{ id: 'z1', nombre: 'Cámara', atrasado: true }, { id: 'z2', nombre: 'Seco', atrasado: false }],
  pisoVentaBajo: [productosP[1]], stockBajo: ['B', 'D', 'G'].map((id) => productosP.find((p) => p.id === id)), descuadres: 2, hayDiagnostico: true, mermasPendientes: 1,
};
const permitidoDe = (lista) => (id) => !Array.isArray(lista) || lista.includes(id);
const tP = tareas({ ...base, permitido: permitidoDe(null), esPropietario: true });
const idsT = (l) => l.map((t) => t.id).join(',');
check('P21 el Propietario ve todo, lo urgente (rojo) primero', idsT(tP) === 'seAcaban,caducan,descuadres,bajoMinimo,retrasados,conteos,piso,aprobaciones,llegan', idsT(tP));
const tSe = tP.find((t) => t.id === 'seAcaban');
check('P22 cada tarea dice qué pasa y lleva su botón a la pantalla que lo resuelve',
  tSe.texto === '1 producto se acaba antes de la próxima entrega' && tSe.boton === 'Pedir' && tSe.tab === 'pedidos' && /Producto B/.test(tSe.detalle) && tSe.tono === 'rojo', tSe);
const tBajo = tP.find((t) => t.id === 'bajoMinimo');
check('P23 «bajo el mínimo» no repite lo que ya se acaba ni lo ya pedido', tBajo.cantidad === 1 && tBajo.texto === '1 producto está bajo el mínimo' && /Producto D/.test(tBajo.detalle), tBajo);
const tCad = tP.find((t) => t.id === 'caducan');
check('P24 caducidades: cuántos lotes, cuántos hoy y si es estimado', tCad.texto === '3 lotes caducan en 3 días o menos' && /2 hoy o ya caducados/.test(tCad.detalle) && /estimado/.test(tCad.detalle) && tCad.tono === 'rojo', tCad);
check('P25 pedidos: «llega hoy» con «Recibir» y «con retraso» con «Ver pedidos»',
  tP.find((t) => t.id === 'llegan').boton === 'Recibir' && tP.find((t) => t.id === 'llegan').tab === 'recepcion' && tP.find((t) => t.id === 'retrasados').texto === '1 pedido va con retraso');
check('P26 las aprobaciones de merma solo las ve el Propietario', !tareas({ ...base, permitido: permitidoDe(null), esPropietario: false }).some((t) => t.id === 'aprobaciones'));
const tCocina = tareas({ ...base, permitido: permitidoDe(['resumen_almacen', 'mermas', 'produccion']), esPropietario: false });
check('P27 Cocina (mermas y producción) solo ve caducidades, y el botón le lleva a registrar la merma', idsT(tCocina) === 'caducan' && tCocina[0].boton === 'Registrar merma' && tCocina[0].tab === 'mermas', tCocina);
const tEnc = tareas({ ...base, permitido: permitidoDe(['resumen_almacen', 'pedidos', 'recepcion', 'conteo', 'traspasos', 'dashboard', 'diagnostico']), esPropietario: false });
check('P28 Encargado: pedir, recibir, contar, reponer y caducidades; sin aprobaciones', idsT(tEnc) === 'seAcaban,caducan,descuadres,bajoMinimo,retrasados,conteos,piso,llegan', idsT(tEnc));
check('P29 sin nada pendiente, no hay tareas', tareas({ prevision: { seAcaban: [], sinConsumo: [], sinReparto: [], yaPedidos: [] }, caducidades: { total: 0, hoy: 0, lista: [], estimado: false }, pedidos: { llegan: [], retrasados: [] }, recordatorioConteo: [], pisoVentaBajo: [], stockBajo: [], descuadres: 0, hayDiagnostico: false, mermasPendientes: 0, permitido: permitidoDe(null), esPropietario: true }).length === 0);

const leerVA = cargar('leerVistaAnteriorF5E5');
const guardarVA = cargar('guardarVistaAnteriorF5E5');
const FIN = cargar('FIN_VISTA_ANTERIOR_F5E5');
localStorage.clear();
check('P30 por defecto se ve la portada nueva', leerVA(HOY) === false);
guardarVA(true);
check('P31 «Usar la vista anterior» se guarda en este equipo', leerVA(HOY) === true && localStorage.getItem(cargar('CLAVE_VISTA_ANTERIOR_F5E5')) === '1');
const [fy, fm, fd] = String(FIN).split('-').map(Number);
check('P32 la vista anterior deja de ofrecerse en la fecha fijada (un mes)', /^\d{4}-\d{2}-\d{2}$/.test(FIN) && leerVA(new Date(fy, fm - 1, fd, 12)) === false && leerVA(new Date(fy, fm - 1, fd - 1, 12)) === true, FIN);
guardarVA(false);
check('P33 y se puede volver a la portada', leerVA(HOY) === false && localStorage.getItem(cargar('CLAVE_VISTA_ANTERIOR_F5E5')) === null);

// ---------- R: la pantalla montada ----------
const ResumenAlmacen = cargar('ResumenAlmacen');
const textoDe = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const botones = () => [...document.querySelectorAll('button')];
const boton = (re) => botones().find((b) => re.test(textoDe(b)) || re.test(b.getAttribute('aria-label') || ''));
let root = null;
async function montar(extra = {}) {
  if (root) await act(async () => root.unmount());
  document.body.innerHTML = '<div id="root"></div>';
  const tabs = [];
  const props = {
    productos: productosP, stockBajo: base.stockBajo, pisoVentaBajo: [], recordatorioConteo: base.recordatorioConteo,
    diagnosticoStock: [{ productoId: 'A', coincide: false }], descuadresPendientes: 1, movimientos: movimientosC, almacenCongelado: false, conteoAbierto: null,
    setTab: (t) => tabs.push(t), itemsPermitidos: null, empresaId: 'E1', localActivoId: 'L1',
    rol: 'Propietario', rotacion: rotacionP, proveedorPorId: PROV, pedidosPendientes: [...pedidosP, { id: 'PE2', estado: 'Pendiente', fechaEsperada: aISOHoy(), items: [] }],
    lotesCaducidad: [{ id: 'L1', productoId: 'A', nombre: 'Producto A', dias: 1, unidades: 2 }], lotesExactos: true, conteos: conteosC, ...extra,
  };
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(React.createElement(ResumenAlmacen, props)));
  return tabs;
}
function aISOHoy() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

localStorage.clear();
let tabs = await montar();
const lista = document.querySelector('ul[aria-label="Por hacer"]');
check('R1 por defecto se ve la portada: «Hoy en el almacén» con la lista «Por hacer»', /Hoy en el almac/.test(textoDe(document.querySelector('h2'))) && !!lista, textoDe(document.querySelector('h2')));
check('R2 la lista dice qué se acaba, qué caduca y qué llega hoy', lista && /se acaban? antes de la próxima entrega/.test(textoDe(lista)) && /caduca/.test(textoDe(lista)) && /llega hoy/.test(textoDe(lista)), textoDe(lista));
const bPedir = boton(/^Pedir: /);
check('R3 cada botón dice a qué tarea se refiere (nombre accesible) y mide al menos 44 px de alto', !!bPedir && /se acaban? antes de la próxima entrega/.test(bPedir.getAttribute('aria-label')) && bPedir.className.includes('la-hoy-accion')
  && /\.la-hoy-accion\s*\{[^}]*min-height:\s*44px/.test(textoDe(document.querySelector('style[data-portada-hoy]'))), bPedir?.outerHTML?.slice(0, 200));
await act(async () => bPedir.click());
check('R4 «Pedir» lleva a Pedidos a proveedor', tabs.at(-1) === 'pedidos', tabs);
await act(async () => boton(/^Recibir: /).click());
check('R5 «Recibir» lleva a Recepción', tabs.at(-1) === 'recepcion', tabs);
const cifrasEl = document.querySelector('[data-cifras-hoy]');
check('R6 el Propietario ve valor del stock, merma de la semana y diferencia del último conteo, en euros',
  cifrasEl && /Valor del stock/.test(textoDe(cifrasEl)) && /Merma de la semana/.test(textoDe(cifrasEl)) && /Diferencia del último conteo/.test(textoDe(cifrasEl)) && /€/.test(textoDe(cifrasEl)), textoDe(cifrasEl));
check('R7 la previsión dice cuándo no hay consumo suficiente o faltan los días de reparto', /no hay consumo suficiente/.test(textoDe(document.body)) && /días de reparto/.test(textoDe(document.body)));
check('R8 los faltantes por receta siguen en la portada', !!extraer(fuente, 'ResumenAlmacen') && extraer(fuente, 'PortadaHoyF5E5').includes('(FaltantesRecetaINV13, { empresaId, localId: localActivoId, productos, setTab, permitido })'));

await montar({ rol: 'Cajero/a', itemsPermitidos: ['resumen_almacen', 'mermas', 'produccion'] });
check('R9 Cocina no ve euros ni «Pedir»; sí la caducidad con «Registrar merma» y los atajos de producir y merma',
  !/€/.test(textoDe(document.body)) && !boton(/^Pedir/) && !!boton(/^Registrar merma: /) && !!boton(/^Registrar producción$/) && !!boton(/^Registrar merma$/), textoDe(document.body).slice(0, 400));
check('R10 sin costes, las cifras dicen cuántas mermas y cuántos productos cambiaron en el último conteo', /registros? de merma/.test(textoDe(document.querySelector('[data-cifras-hoy]'))) && /productos? con diferencia/.test(textoDe(document.querySelector('[data-cifras-hoy]'))), textoDe(document.querySelector('[data-cifras-hoy]')));

await montar({ lotesExactos: false });
check('R11 sin lotes del servidor la caducidad se marca como estimada', /estimado/.test(textoDe(document.querySelector('ul[aria-label="Por hacer"]'))));

await montar({ productos: [], stockBajo: [], recordatorioConteo: [], diagnosticoStock: [], descuadresPendientes: 0, pedidosPendientes: [], lotesCaducidad: [], rotacion: [] });
check('R12 sin nada pendiente lo dice, y qué se ha revisado', /Nada pendiente ahora mismo/.test(textoDe(document.body)) && /existencias, caducidades, pedidos y conteos/.test(textoDe(document.body)), textoDe(document.body).slice(0, 300));

localStorage.clear();
await montar();
await act(async () => boton(/^Usar la vista anterior$/).click());
check('R13 «Usar la vista anterior» enseña el Resumen de siempre y lo guarda en este equipo', /Requieren atenci/.test(textoDe(document.body)) && localStorage.getItem(cargar('CLAVE_VISTA_ANTERIOR_F5E5')) === '1');
await montar();
check('R14 al volver a entrar sigue la vista anterior', /Requieren atenci/.test(textoDe(document.body)) && !document.querySelector('ul[aria-label="Por hacer"]'));
await act(async () => boton(/^Volver a la portada «Hoy»$/).click());
check('R15 «Volver a la portada «Hoy»» la recupera', !!document.querySelector('ul[aria-label="Por hacer"]') && localStorage.getItem(cargar('CLAVE_VISTA_ANTERIOR_F5E5')) === null);

await montar({ almacenCongelado: true, conteoAbierto: { ambito: 'total' } });
check('R16 con el almacén congelado por un conteo se ve el aviso de siempre, sin existencias', /Almac.n congelado por conteo en curso/.test(textoDe(document.body)) && !document.querySelector('[data-cifras-hoy]'));

// mermas por aprobar: el Propietario con conexión las ve en la lista
localStorage.clear();
window.__nubeActiva = true;
window.getSupabaseClient = async () => ({ from: () => { const q = { select: () => q, eq: () => q, then: (ok) => Promise.resolve({ count: 2, data: null, error: null }).then(ok) }; return q; } });
await montar();
await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
check('R17 con conexión, el Propietario ve las mermas que esperan su aprobación con «Revisar»', /2 mermas esperan tu aprobación/.test(textoDe(document.body)) && !!boton(/^Revisar: 2 mermas/), textoDe(document.querySelector('ul[aria-label="Por hacer"]')));
await montar({ rol: 'Encargado', itemsPermitidos: ['resumen_almacen', 'pedidos', 'recepcion', 'mermas'] });
await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
check('R18 el Encargado no ve las aprobaciones de merma', !/esperan tu aprobación/.test(textoDe(document.body)));
delete window.__nubeActiva; delete window.getSupabaseClient;

if (root) await act(async () => root.unmount());
console.log(`\nF5E5_PORTADA_HOY=${fallos ? `FAIL (${fallos})` : 'OK'}`);
process.exit(fallos ? 1 : 0);
