// INV-13 (auditoría de Inventario, fase 4, entrega 4, paso 4): la pantalla con las ventas con receta.
//
// Desde el paso 4 el servidor deja, en una venta con receta, la venta del plato (VENTA con todo a cero y
// «conReceta») además de los ingredientes. La pantalla saca de las ventas el importe de los tickets, de
// «Resultados» y de la caja, así que tiene que leer esa venta igual que una venta normal sin que mueva el
// stock del plato. Además:
//  · el Kardex dice qué es cada línea («Venta con receta · <plato> · faltaron …»);
//  · la devolución al stock no sirve para estas ventas: los ingredientes ya se gastaron. Se explica y se
//    manda al «Reembolso económico»;
//  · el Resumen de almacén avisa de lo que faltó al vender con receta (tabla inv13_faltantes).
//
// E  fuente.js y su espejo: funciones nuevas o cambiadas iguales; montajes; versiones en index.html.
// M  el motor REAL (inventario-motor-stock-v1.js) contra un servidor falso con ventas normales y con receta.
// P  funciones REALES de la pantalla con lo que da el motor: tickets, Resultados, caja, Kardex, devolución.
// F  el aviso de faltantes REAL montado con React 18 en jsdom y un cliente falso.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/inv13c-recetas-venta-pantalla-runtime.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { cargarMotorStockINV31 } from '../helpers/motor-stock-inv31.mjs';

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
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
cargarMotorStockINV31(dom.window);
const React = require('react');
const { createRoot } = require('react-dom/client');
const act = React.act;

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
const indexHtml = leer('index.html');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}
function extraer(texto, nombre) {
  let i = texto.indexOf('\nfunction ' + nombre + '(');
  if (i < 0) i = texto.indexOf('\nasync function ' + nombre + '(');
  if (i >= 0) { const j = texto.indexOf('\n}\n', i); return texto.slice(i + 1, j + 3); }
  for (const decl of ['var', 'const', 'let']) {
    i = texto.indexOf(`\n${decl} ${nombre} = `);
    if (i >= 0) break;
  }
  if (i < 0) return null;
  const re = /\n(?![\s}\])])/g; re.lastIndex = i + 1; const m = re.exec(texto);
  return texto.slice(i + 1, m ? m.index + 1 : texto.length);
}
// Monta las funciones pedidas con el código real y va añadiendo las que falten según se usan.
async function conCodigoReal(texto, raices, uso, globales = {}) {
  const nombres = [...raices];
  for (let intento = 0; intento < 80; intento++) {
    const partes = nombres.map((n) => { const t = extraer(texto, n); if (!t) throw new Error('no se encuentra ' + n); return t; });
    const M = new Function(...Object.keys(globales), partes.join('\n') + `\nreturn { ${nombres.join(', ')} };`)(...Object.values(globales));
    try {
      return await uso(M);
    } catch (e) {
      const m = e instanceof ReferenceError && /^(\w+) is not defined/.exec(e.message);
      if (!m || nombres.includes(m[1]) || !extraer(texto, m[1])) throw e;
      nombres.push(m[1]);
    }
  }
  throw new Error('demasiadas dependencias para ' + raices.join(', '));
}

// ---------- E ----------
const NUEVAS = ['ventaDevolvibleEnStockINV13', 'contarVentasConRecetaINV13', 'CAUSAS_FALTANTE_INV13', 'esTablaAusenteINV13',
  'cargarFaltantesINV13', 'resumenFaltantesINV13', 'FaltantesRecetaINV13'];
const CAMBIADAS = ['motivoKardexV6', 'kardexFilasD5', 'crearLogicaDevoluciones', 'Devoluciones', 'ResumenAlmacen'];
for (const n of [...NUEVAS, ...CAMBIADAS]) {
  const f = extraer(fuente, n), e = extraer(espejo, n);
  check(`E0 [${n}] está en fuente.js y es igual en el espejo`, !!f && f === e);
}
if (fallos) { console.log(`\nINV13C_RECETAS_PANTALLA=FAIL (${fallos})`); process.exit(1); }
for (const [nombre, t] of [['fuente', fuente], ['espejo', espejo]]) {
  check(`E1 [${nombre}] Gestión pasa al Resumen de almacén la empresa y el local`,
    /createElement\(ResumenAlmacen, \{[^}]*empresaId: empresaDelLocalActivo\?\.id \|\| null, localActivoId,[^}]*\}/.test(t));
  const resumen = extraer(t, 'ResumenAlmacen');
  check(`E2 [${nombre}] el Resumen de almacén recibe la empresa y el local`, /^function ResumenAlmacen\(\{[^)]*empresaId = null, localActivoId = null[^)]*\}\)/.test(resumen));
  check(`E3 [${nombre}] el Resumen de almacén monta el aviso de faltantes`,
    resumen.includes('createElement(FaltantesRecetaINV13, { empresaId, localId: localActivoId, productos, setTab, permitido })'));
  check(`E4 [${nombre}] el Kardex de Productos da el nombre del plato a sus etiquetas`,
    extraer(t, 'Productos').includes('motivoKardexV6(m22, (id) => productos.find((x3) => x3.id === id)?.nombre)'));
  const dev = extraer(t, 'Devoluciones');
  check(`E5 [${nombre}] la lista de ventas para devolver al stock deja fuera las ventas con receta`,
    dev.includes('movimientos.filter((m22) => esVenta(m22) && ventaDevolvibleEnStockINV13(m22))'));
  check(`E6 [${nombre}] y explica por qué no salen y adónde ir`,
    dev.includes('contarVentasConRecetaINV13(movimientos)') && dev.includes('usa «Reembolso económico»'));
  check(`E7 [${nombre}] los tickets del historial siguen saliendo de las ventas con cantidad negativa`,
    t.includes('todos.filter((m22) => esVenta(m22) && !m22.anulaVentaId && cantidadConSigno(m22) < 0)'));
}
check('E8 index.html carga la versión nueva de fuente.js', /fuente\.js\?v=(inv13c-20261224|inv13p5-20261224|inv13p6-20261224|inv13p8-20261224|inv33p1-20261225|inv24p1-20261225|inv33s1-20261225|inv22f1-20261225|inv14l1-20261225|f5e5h1-20261225|f5e6h1-20261225|lst1-20261226|inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(indexHtml), (indexHtml.match(/fuente\.js\?v=[^"']+/) || [])[0]);
check('E9 index.html carga la versión nueva del motor de stock', /inventario-motor-stock-v1\.js\?v=(inv13c-20261224|inv13p7-20261224|inv37p1-20261225)/.test(indexHtml), (indexHtml.match(/inventario-motor-stock-v1\.js\?v=[^"']+/) || [])[0]);

// ---------- M: el motor real contra un servidor falso ----------
function motorConServidor({ stock, movs }) {
  const win = { __nubeActiva: true };
  const ctx = vm.createContext({ window: win, console, Intl, Date, Math, Number, String, Object, Array, Map, Set, WeakMap, WeakSet, Promise, JSON, Error });
  vm.runInContext(leer('inventario-motor-stock-v1.js'), ctx, { filename: 'inventario-motor-stock-v1.js' });
  const motor = win.__inventarioCrearMotorStock({
    todayISO: () => '2026-12-24', uid: () => 'u', fmt: (x) => String(x),
    esMovimientoNuevo: (m) => m != null && m.operationId != null,
    cantidadConSigno: (m) => Number(m?.cantidad) || 0,
    urlFuncionNubeA: (nombre) => 'https://nube.test/' + nombre,
    fetch: () => Promise.resolve({}),
  });
  const q = (tabla) => {
    const filtros = {};
    const r = () => {
      const filas = tabla === 'stock_estado' ? stock : tabla === 'movimientos_stock' ? movs : [];
      return { data: filas.filter((s) => Object.entries(filtros).every(([k, v]) => s[k] === v)), error: null };
    };
    const o = { then: (ok, ko) => Promise.resolve(r()).then(ok, ko) };
    for (const met of ['select', 'order', 'limit', 'in', 'gte', 'lte', 'is', 'not', 'neq', 'range']) o[met] = () => o;
    o.eq = (k, v) => { filtros[k] = v; return o; };
    o.maybeSingle = () => Promise.resolve({ data: null, error: null });
    return o;
  };
  win.getSupabaseClient = async () => ({ from: q, rpc: async () => ({ data: null, error: null }) });
  return motor;
}
const filaStock = (producto_id, almacen) => ({ empresa_id: 'E1', local_id: 'L1', producto_id, almacen, piso: 0, total: almacen, minimo: 0, bajo_minimo: false, fraccionable: false, precision_cantidad: 0, local_operable: true });
const mov = (id, operation_id, tipo, producto_id, delta_total, cantidad, datos, extra = {}) => ({
  id, operation_id, tipo, empresa_id: 'E1', local_id: 'L1', producto_id, delta_almacen: delta_total, delta_piso: 0, delta_total, cantidad,
  movimiento_original_id: null, datos, actor_user_id: null, created_at: '2026-12-24T10:00:00Z', ...extra,
});
const ticket = (linea_id, extra = {}) => ({
  linea_id, pedido_id: 'ped-1', modalidad: 'BARRA', motivo: 'CONFIRMACION_VENTA', precioUnitarioNeto: 4.5, ingresoUnitario: 4.5,
  ivaVentaAplicado: 10, baseLinea: 9, impuestosLinea: 0.9, importeLinea: 9.9, precioUnitarioConImpuesto: 4.95, fechaOperacion: '2026-12-24', ...extra,
});
const SERVIDOR = [
  mov(1, 'op-ref', 'VENTA', 'REF', -2, 2, { origen: 'ABC_PEDIDO_LINEA', ...ticket('l-ref') }),
  mov(2, 'op-boc', 'VENTA', 'BOC', 0, 2, { origen: 'INV13_RECETA', conReceta: true, recetaVersion: 1, ...ticket('l-boc') }),
  mov(3, 'op-boc', 'CONSUMO_INTERNO', 'PAN', -2, 2, { origen: 'INV13_RECETA', motivo: 'RECETA_AL_VENDER', platoId: 'BOC', recetaLineaId: 'l-boc', recetaVersion: 1, necesario: 2, faltante: 0, fechaOperacion: '2026-12-24' }),
  mov(4, 'op-boc', 'CONSUMO_INTERNO', 'JAMON', -0.1, 0.1, { origen: 'INV13_RECETA', motivo: 'RECETA_AL_VENDER', platoId: 'BOC', recetaLineaId: 'l-boc', recetaVersion: 1, necesario: 0.16, faltante: 0.06, fechaOperacion: '2026-12-24' }),
  mov(5, 'op-rev-boc', 'REVERSO', 'BOC', 0, 2, { origen: 'INV13_RECETA', conReceta: true, linea_id: 'l-boc', motivo: 'CANCELACION_RECUPERABLE' }, { movimiento_original_id: 2 }),
  mov(6, 'op-rev-ref', 'REVERSO', 'REF', 2, 2, { origen: 'ABC_PEDIDO_LINEA', linea_id: 'l-ref', motivo: 'CANCELACION_RECUPERABLE' }, { movimiento_original_id: 1 }),
];
const motor = motorConServidor({ stock: [filaStock('REF', 10), filaStock('PAN', 8), filaStock('JAMON', 0)], movs: SERVIDOR });
let movimientos = [];
const PRODUCTOS = [
  { id: 'REF', nombre: 'Refresco', localId: 'L1', unidad: 'unidad', stock: 10 },
  { id: 'BOC', nombre: 'Bocadillo de jamón', localId: 'L1', unidad: 'unidad', stock: 0 },
  { id: 'PAN', nombre: 'Pan', localId: 'L1', unidad: 'unidad', stock: 8 },
  { id: 'JAMON', nombre: 'Jamón', localId: 'L1', unidad: 'kg', stock: 0 },
  { id: 'TOMATE', nombre: 'Tomate', localId: 'L1', unidad: 'kg', stock: 0 },
];
const sync = await motor.sincronizarStockPm07({
  setProductos: () => {}, setMovimientos: (fn) => { movimientos = fn(movimientos); }, empresaId: 'E1', localActivoId: 'L1',
});
check('M0 la sincronización termina bien', sync && sync.ok === true, sync);
const porId = (id) => movimientos.find((m) => m.id === 'pm07-' + id);
const [vRef, vBoc, cPan, cJamon, rBoc, rRef] = [1, 2, 3, 4, 5, 6].map(porId);
const ver = (m) => m && { tipo: m.tipo, cantidad: m.cantidad, total: m.afectaStockTotal, piso: m.afectaStockPisoVenta, receta: m.ventaConReceta };
check('M1 la venta del plato llega como venta de 2 (cantidad −2) que no mueve stock', vBoc && vBoc.tipo === 'VENTA' && vBoc.cantidad === -2
  && vBoc.afectaStockTotal === false && vBoc.afectaStockPisoVenta === false && vBoc.ventaConReceta === true, ver(vBoc));
check('M2 con el precio y el IVA de la línea', vBoc && vBoc.ingresoUnitario === 4.5 && vBoc.ivaVentaAplicado === 10, vBoc && [vBoc.ingresoUnitario, vBoc.ivaVentaAplicado]);
check('M3 la venta normal no cambia', vRef && vRef.cantidad === -2 && vRef.afectaStockTotal === true && !vRef.ventaConReceta, ver(vRef));
check('M4 la anulación del plato llega como +2, sin stock y ligada a su venta', rBoc && rBoc.tipo === 'REVERSO' && rBoc.cantidad === 2
  && rBoc.afectaStockTotal === false && rBoc.ventaConReceta === true && String(rBoc.movimientoOriginalId) === '2', ver(rBoc));
check('M5 la anulación normal no cambia', rRef && rRef.cantidad === 2 && rRef.afectaStockTotal === true && !rRef.ventaConReceta, ver(rRef));
check('M6 los ingredientes bajan como hasta ahora', cPan && cPan.cantidad === -2 && cPan.afectaStockTotal === true && !cPan.ventaConReceta
  && cJamon && cJamon.cantidad === -0.1 && cJamon.afectaStockTotal === true, [ver(cPan), ver(cJamon)]);
if (!vBoc || !rBoc || !vRef || !rRef || !cPan || !cJamon) { console.log(`\nINV13C_RECETAS_PANTALLA=FAIL (${fallos})`); process.exit(1); }

// ---------- P: la pantalla con lo que da el motor ----------
const productoPorId = (id) => PRODUCTOS.find((p) => p.id === id) || null;
const nombre = (id) => productoPorId(id)?.nombre;
const conMedio = (m) => ({ ...m, medioPago: 'Efectivo' });
for (const [archivo, t] of [['fuente', fuente], ['espejo', espejo]]) {
  const resultadosP = await conCodigoReal(t, ['esVenta', 'cantidadConSigno', 'unidadesVentaConSignoPM09', 'kardexFilasD5', 'motivoKardexV6',
    'calcularResultadosPeriodoH59', 'resumenMediosVentaCajaPM09', 'ventaDevolvibleEnStockINV13', 'contarVentasConRecetaINV13'], (M) => {
    const r = [];
    const check = (...x) => r.push(x);
    const enTicket = (m) => M.esVenta(m) && !m.anulaVentaId && M.cantidadConSigno(m) < 0;
    const importe = (m) => Math.abs(M.cantidadConSigno(m)) * Math.abs(Number(m.ingresoUnitario) || 0) * (1 + (Number(m.ivaVentaAplicado) || 0) / 100);
    check(`P1 [${archivo}] la venta con receta sale en el historial de tickets con su importe, como la normal`,
      enTicket(vBoc) && enTicket(vRef) && Math.abs(importe(vBoc) - 9.9) < 1e-9 && Math.abs(importe(vRef) - 9.9) < 1e-9, [enTicket(vBoc), importe(vBoc)]);
    check(`P2 [${archivo}] cuenta 2 unidades vendidas y su anulación resta 2, como la normal`,
      M.unidadesVentaConSignoPM09(vBoc) === 2 && M.unidadesVentaConSignoPM09(rBoc) === -2
      && M.unidadesVentaConSignoPM09(vRef) === 2 && M.unidadesVentaConSignoPM09(rRef) === -2,
      [M.unidadesVentaConSignoPM09(vBoc), M.unidadesVentaConSignoPM09(rBoc)]);
    const R = (lista) => M.calcularResultadosPeriodoH59({ movimientos: lista, productos: PRODUCTOS, productoPorId, gastosGenerales: [], empleados: [], desde: '2026-12-01', hasta: '2026-12-31' });
    const rNormal = R([vRef]), rReceta = R([vBoc, cPan, cJamon]);
    check(`P3 [${archivo}] «Resultados» cuenta la venta con receta igual que una venta normal del mismo importe`,
      rReceta.ventas === 1 && Math.abs(rReceta.ingresos - 9) < 1e-9 && rReceta.ingresos === rNormal.ingresos && rReceta.ventas === rNormal.ventas,
      { normal: [rNormal.ventas, rNormal.ingresos], receta: [rReceta.ventas, rReceta.ingresos] });
    check(`P4 [${archivo}] y los ingredientes gastados no salen como merma`, rReceta.valorMermas === 0, rReceta.valorMermas);
    const rNormalAnulada = R([vRef, rRef]), rRecetaAnulada = R([vBoc, cPan, cJamon, rBoc]);
    check(`P5 [${archivo}] anulada, también da lo mismo que una venta normal anulada`, rRecetaAnulada.ingresos === rNormalAnulada.ingresos,
      [rRecetaAnulada.ingresos, rNormalAnulada.ingresos]);
    const caja = (lista) => M.resumenMediosVentaCajaPM09(lista.map(conMedio), '2026-12-24');
    const cNormal = caja([vRef]), cReceta = caja([vBoc, cPan, cJamon]);
    check(`P6 [${archivo}] el desglose de la caja suma la venta con receta como la normal`,
      JSON.stringify(cReceta) === JSON.stringify(cNormal) && JSON.stringify(cNormal).includes('9.9'), { normal: cNormal, receta: cReceta });
    const kPlato = M.kardexFilasD5([vBoc, rBoc], 0);
    check(`P7 [${archivo}] en el Kardex del plato, su venta y su anulación no mueven el saldo`,
      kPlato.length === 2 && kPlato.every((f) => f.delta === 0 && f.saldo === 0 && !f.inicial), kPlato.map((f) => [f.delta, f.saldo, !!f.inicial]));
    const kPan = M.kardexFilasD5([cPan], 8);
    check(`P8 [${archivo}] en el Kardex del ingrediente, la venta con receta baja como siempre`,
      kPan.length === 2 && kPan[0].inicial && kPan[0].saldo === 10 && kPan[1].delta === -2 && kPan[1].saldo === 8, kPan.map((f) => [f.delta, f.saldo]));
    const et = (m, f) => M.motivoKardexV6(m, f);
    check(`P9 [${archivo}] ingrediente: «Venta con receta · <plato>»`, et(cPan, nombre) === 'Venta con receta · Bocadillo de jamón', et(cPan, nombre));
    check(`P10 [${archivo}] ingrediente que faltó: dice cuánto`, et(cJamon, nombre) === 'Venta con receta · Bocadillo de jamón · faltaron 0,06', et(cJamon, nombre));
    check(`P11 [${archivo}] sin nombres a mano: «Venta con receta»`, et(cPan) === 'Venta con receta', et(cPan));
    check(`P12 [${archivo}] la venta del plato dice que bajan los ingredientes`, et(vBoc, nombre) === 'Venta confirmada · con receta (bajan los ingredientes)', et(vBoc, nombre));
    check(`P13 [${archivo}] su anulación dice que vuelven los ingredientes`, et(rBoc, nombre) === 'Anulación de la venta con receta (vuelven los ingredientes)', et(rBoc, nombre));
    check(`P14 [${archivo}] las ventas y anulaciones normales no cambian`, et(vRef, nombre) === 'Venta confirmada' && et(rRef, nombre) === 'Cancelado (vuelve al stock)',
      [et(vRef, nombre), et(rRef, nombre)]);
    check(`P15 [${archivo}] solo la venta normal se puede devolver al stock`,
      M.ventaDevolvibleEnStockINV13(vRef) === true && M.ventaDevolvibleEnStockINV13(vBoc) === false);
    const vBoc2 = { ...vBoc, id: 'pm07-20', operationId: 'op-boc-2', ventaId: 'op-boc-2' };
    check(`P16 [${archivo}] cuenta las ventas con receta que no salen en la lista (sin las anuladas)`,
      M.contarVentasConRecetaINV13([vRef, vBoc, rBoc, vBoc2, cPan]) === 1 && M.contarVentasConRecetaINV13([vRef, vBoc, vBoc2]) === 2
      && M.contarVentasConRecetaINV13([vRef]) === 0,
      [M.contarVentasConRecetaINV13([vRef, vBoc, rBoc, vBoc2, cPan]), M.contarVentasConRecetaINV13([vRef, vBoc, vBoc2])]);
    return r;
  });
  for (const x of resultadosP) check(...x);

  // Devolución de cliente: la venta con receta se para con una explicación; la normal sigue su camino.
  const resultadosD = await conCodigoReal(t, ['crearLogicaDevoluciones'], async (M) => {
    const r = [];
    const check = (...x) => r.push(x);
    let tocado = false;
    const logica = M.crearLogicaDevoluciones({
      productos: PRODUCTOS, setProductos: () => { tocado = true; }, movimientos: [vRef, vBoc, cPan, cJamon], setMovimientos: () => { tocado = true; },
      devoluciones: [], setDevoluciones: () => { tocado = true; }, setMovimientosCaja: () => { tocado = true; }, setArqueos: () => { tocado = true; },
      registrarAuditoria: () => {}, localActivoId: 'L1', empresaId: 'E1',
    });
    const conReceta = await logica.registrarDevolucionCliente({ productoId: 'BOC', cantidad: 1, motivo: 'No le gustó', reembolso: 0, medioReembolso: 'SIN_REEMBOLSO', ventaId: vBoc.operationId });
    check(`D1 [${archivo}] devolver al stock una venta con receta se para y explica adónde ir`,
      conReceta && conReceta.ok === false && /receta/.test(conReceta.error) && /Reembolso económico/.test(conReceta.error) && !tocado, conReceta);
    const normal = await logica.registrarDevolucionCliente({ productoId: 'REF', cantidad: 5, motivo: 'No le gustó', reembolso: 0, medioReembolso: 'SIN_REEMBOLSO', ventaId: vRef.operationId });
    check(`D2 [${archivo}] la venta normal no se para por eso (sigue con sus comprobaciones)`,
      normal && normal.ok === false && /supera lo que queda pendiente/.test(normal.error), normal);
    return r;
  }, { window: dom.window });
  for (const x of resultadosD) check(...x);
}

// ---------- F: el aviso de faltantes ----------
const import_react4 = Object.assign({ default: React }, React);
const icono = (n) => () => React.createElement('svg', { 'data-icono': n, 'aria-hidden': true });
const ICONOS = { TriangleAlert: icono('TriangleAlert'), Plus: icono('Plus'), Trash2: icono('Trash2'), X2: icono('X2') };
const reales = ['Card', 'Btn', 'Empty', 'Pill2', 'C2', 'fmt', ...NUEVAS];
const codigoF = reales.map((n) => { const x = extraer(espejo, n); if (!x) throw new Error('falta ' + n); return x; }).join('\n') + `\nreturn { ${NUEVAS.join(', ')} };`;
const F = new Function('import_react4', 'window', ...Object.keys(ICONOS), codigoF)(import_react4, dom.window, ...Object.values(ICONOS));

// Cliente falso: guarda las consultas y responde por tabla.
function clienteFalso(respuestas) {
  const consultas = [];
  return {
    consultas,
    from(tabla) {
      const c = { tabla, ops: [] };
      consultas.push(c);
      const o = {};
      for (const met of ['select', 'eq', 'gte', 'order', 'limit', 'in']) o[met] = (...a) => { c.ops.push([met, ...a]); return o; };
      const res = () => {
        const r = respuestas[tabla];
        return Promise.resolve(typeof r === 'function' ? r(c) : r);
      };
      o.maybeSingle = () => { c.ops.push(['maybeSingle']); return res(); };
      o.then = (ok, ko) => res().then(ok, ko);
      return o;
    },
  };
}
const AHORA = Date.parse('2026-12-24T12:00:00Z');
const FILAS = [
  { producto_id: 'JAMON', plato_id: 'BOC', cantidad: 0.06, causa: 'SIN_STOCK', operation_id: 'op-1', created_at: '2026-12-24T10:00:00Z' },
  { producto_id: 'JAMON', plato_id: 'BOC', cantidad: '0.04', causa: 'SIN_STOCK', operation_id: 'op-2', created_at: '2026-12-24T11:00:00Z' },
  { producto_id: 'TOMATE', plato_id: 'BOC', cantidad: 0.05, causa: 'SIN_CONFIGURAR', operation_id: 'op-2', created_at: '2026-12-24T11:00:00Z' },
  { producto_id: 'BORRADO', plato_id: 'BOC', cantidad: 1, causa: 'NO_OPERABLE', operation_id: 'op-3', created_at: '2026-12-23T11:00:00Z' },
];

{
  const cli = clienteFalso({ inv13_recetas_local: { data: { activo: true }, error: null }, inv13_faltantes: { data: FILAS, error: null } });
  const r = await F.cargarFaltantesINV13(cli, 'E1', 'L1', AHORA);
  const qf = cli.consultas.find((c) => c.tabla === 'inv13_faltantes');
  const qr = cli.consultas.find((c) => c.tabla === 'inv13_recetas_local');
  const tiene = (c, ...op) => c && c.ops.some((x) => JSON.stringify(x) === JSON.stringify(op));
  check('F1 lee los faltantes pendientes de este local de los últimos 7 días, los más nuevos primero',
    tiene(qf, 'eq', 'empresa_id', 'E1') && tiene(qf, 'eq', 'local_id', 'L1') && tiene(qf, 'eq', 'estado', 'PENDIENTE')
    && tiene(qf, 'gte', 'created_at', '2026-12-17T12:00:00.000Z') && tiene(qf, 'order', 'created_at', { ascending: false }) && qf.ops.some((x) => x[0] === 'limit'), qf && qf.ops);
  check('F2 y si las recetas al vender están encendidas en el local', tiene(qr, 'eq', 'empresa_id', 'E1') && tiene(qr, 'eq', 'local_id', 'L1') && tiene(qr, 'maybeSingle'), qr && qr.ops);
  check('F3 devuelve las dos cosas', r && r.activo === true && Array.isArray(r.filas) && r.filas.length === 4, r);
  let lanzado = null;
  try { await F.cargarFaltantesINV13(clienteFalso({ inv13_recetas_local: { data: null, error: null }, inv13_faltantes: { data: null, error: { code: 'XX000', message: 'caída' } } }), 'E1', 'L1', AHORA); } catch (e) { lanzado = e; }
  check('F4 si el servidor falla, lanza el error', lanzado && lanzado.code === 'XX000', lanzado);
  check('F5 reconoce que la tabla aún no existe (servidor sin el paso 3)',
    F.esTablaAusenteINV13({ code: '42P01' }) && F.esTablaAusenteINV13({ code: 'PGRST205', message: "Could not find the table 'public.inv13_faltantes'" })
    && !F.esTablaAusenteINV13({ code: 'XX000', message: 'caída' }) && !F.esTablaAusenteINV13(null));
  const res = F.resumenFaltantesINV13(FILAS, PRODUCTOS);
  check('F6 agrupa por ingrediente: cantidad, ventas, causas y platos', res.length === 3
    && res[0].productoId === 'JAMON' && Math.abs(res[0].cantidad - 0.1) < 1e-9 && res[0].ventas === 2 && res[0].unidad === 'kg'
    && JSON.stringify(res[0].causas) === JSON.stringify(['No había bastante en el local']) && JSON.stringify(res[0].platos) === JSON.stringify(['Bocadillo de jamón']), res);
  const borrado = res.find((x) => x.productoId === 'BORRADO');
  check('F7 un ingrediente que ya no está en el catálogo se dice así', borrado && borrado.nombre === 'Producto que ya no está en el catálogo'
    && borrado.causas[0] === 'Está desactivado en este local', borrado);
  check('F8 cada causa tiene su texto', F.CAUSAS_FALTANTE_INV13.SIN_STOCK === 'No había bastante en el local'
    && F.CAUSAS_FALTANTE_INV13.SIN_CONFIGURAR === 'No tiene stock dado de alta en este local'
    && F.CAUSAS_FALTANTE_INV13.NO_OPERABLE === 'Está desactivado en este local');
}

async function montar(props, cliente, { nube = true } = {}) {
  dom.window.__nubeActiva = nube;
  dom.window.getSupabaseClient = async () => cliente;
  const cont = document.createElement('div');
  document.body.appendChild(cont);
  const root = createRoot(cont);
  await act(async () => { root.render(React.createElement(F.FaltantesRecetaINV13, props)); });
  return { cont, root, texto: () => cont.textContent, desmontar: async () => { await act(async () => root.unmount()); cont.remove(); } };
}
const esperar = async () => { for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); }); };
const base = { empresaId: 'E1', localId: 'L1', productos: PRODUCTOS, permitido: () => true };
{
  const pestanas = [];
  const cli = clienteFalso({ inv13_recetas_local: { data: { activo: true }, error: null }, inv13_faltantes: { data: FILAS, error: null } });
  const v = await montar({ ...base, setTab: (t) => pestanas.push(t) }, cli);
  await esperar();
  const tx = v.texto();
  check('F9 con faltantes: título y explicación', tx.includes('Faltó al vender con receta') && tx.includes('Últimos 7 días') && tx.includes('cuéntalos'), tx);
  check('F10 una fila por ingrediente con cantidad, ventas y causa', tx.includes('Jamón') && tx.includes('0,1 kg') && tx.includes('2 ventas')
    && tx.includes('No había bastante en el local') && tx.includes('Tomate') && tx.includes('0,05 kg') && tx.includes('1 venta') && tx.includes('Bocadillo de jamón'), tx);
  const aviso = v.cont.querySelector('[role="status"]');
  check('F11 el aviso se anuncia (role="status")', !!aviso && aviso.textContent.includes('Faltó al vender con receta'));
  const boton = [...v.cont.querySelectorAll('button')].find((b) => b.textContent === 'Ir a Inventario ciego');
  check('F12 botón «Ir a Inventario ciego»', !!boton);
  if (boton) await act(async () => { boton.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  check('F13 lleva a la pestaña de Inventario ciego', JSON.stringify(pestanas) === JSON.stringify(['conteo']), pestanas);
  await v.desmontar();
}
{
  const cli = clienteFalso({ inv13_recetas_local: { data: { activo: true }, error: null }, inv13_faltantes: { data: FILAS, error: null } });
  const v = await montar({ ...base, setTab: () => {}, permitido: (id) => id !== 'conteo' }, cli);
  await esperar();
  check('F14 sin permiso de Inventario ciego no sale el botón', v.texto().includes('Jamón') && !v.texto().includes('Ir a Inventario ciego'), v.texto());
  await v.desmontar();
}
{
  const cli = clienteFalso({ inv13_recetas_local: { data: { activo: true }, error: null }, inv13_faltantes: { data: [], error: null } });
  const v = await montar({ ...base, setTab: () => {} }, cli);
  await esperar();
  check('F15 recetas encendidas y nada faltó: lo dice', v.texto().includes('En los últimos 7 días no faltó nada al vender con receta.'), v.texto());
  await v.desmontar();
}
{
  const cli = clienteFalso({ inv13_recetas_local: { data: { activo: false }, error: null }, inv13_faltantes: { data: [], error: null } });
  const v = await montar({ ...base, setTab: () => {} }, cli);
  await esperar();
  check('F16 recetas apagadas y nada faltó: no ocupa sitio', v.texto() === '', v.texto());
  await v.desmontar();
}
{
  const cli = clienteFalso({ inv13_recetas_local: { data: null, error: { code: 'PGRST205', message: 'Could not find the table' } }, inv13_faltantes: { data: null, error: { code: '42P01', message: 'relation "public.inv13_faltantes" does not exist' } } });
  const v = await montar({ ...base, setTab: () => {} }, cli);
  await esperar();
  check('F17 servidor sin recetas (tabla que no existe): no ocupa sitio ni da error', v.texto() === '', v.texto());
  await v.desmontar();
}
{
  let falla = true;
  const cli = clienteFalso({
    inv13_recetas_local: { data: { activo: true }, error: null },
    inv13_faltantes: () => (falla ? { data: null, error: { code: 'XX000', message: 'caída' } } : { data: FILAS, error: null }),
  });
  const v = await montar({ ...base, setTab: () => {} }, cli);
  await esperar();
  const alerta = v.cont.querySelector('[role="alert"]');
  check('F18 si falla: lo dice y ofrece reintentar', !!alerta && alerta.textContent.includes('No se pudo comprobar si faltaron ingredientes al vender con receta.')
    && [...v.cont.querySelectorAll('button')].some((b) => b.textContent === 'Reintentar'), v.texto());
  falla = false;
  const reintentar = [...v.cont.querySelectorAll('button')].find((b) => b.textContent === 'Reintentar');
  if (reintentar) await act(async () => { reintentar.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  await esperar();
  check('F19 al reintentar, carga la lista', v.texto().includes('Jamón') && !v.texto().includes('No se pudo comprobar'), v.texto());
  await v.desmontar();
}
{
  let soltar;
  const cli = clienteFalso({ inv13_recetas_local: { data: { activo: true }, error: null }, inv13_faltantes: () => new Promise((ok) => { soltar = () => ok({ data: FILAS, error: null }); }) });
  const v = await montar({ ...base, setTab: () => {} }, cli);
  await esperar();
  check('F20 mientras carga no ocupa sitio (no salta la pantalla si no hay nada)', v.texto() === '', v.texto());
  if (soltar) soltar();
  await esperar();
  check('F21 cuando llega, sale', v.texto().includes('Jamón'), v.texto());
  await v.desmontar();
}
{
  const cli = clienteFalso({ inv13_recetas_local: { data: { activo: true }, error: null }, inv13_faltantes: { data: FILAS, error: null } });
  const v = await montar({ ...base, setTab: () => {} }, cli, { nube: false });
  await esperar();
  check('F22 sin conexión con la nube no consulta ni ocupa sitio', v.texto() === '' && cli.consultas.length === 0, cli.consultas.length);
  await v.desmontar();
}

console.log(`\nINV13C_RECETAS_PANTALLA=${fallos ? 'FAIL (' + fallos + ')' : 'PASS'}`);
process.exit(fallos ? 1 : 0);
