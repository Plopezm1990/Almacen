// INV-13 (paso 5d, visto en QA-A2 el 24/12/2026 al repetir la prueba de los pasos 5b y 5c): en un local
// donde se ha hecho un traspaso entre espacios (por ejemplo, reponer el piso desde el almacén), el
// historial de ventas del TPV se quedaba sin la cuenta, el pago y el ticket de TODAS las ventas.
// - El servidor (trasladar_stock_espacio, publicado el 21/12/2026) guarda en el movimiento
//   linea_id = '0': es el número de línea dentro del traspaso, no una línea de pedido.
// - La sincronización del motor juntaba ese «0» con los identificadores de las líneas de pedido y
//   pedía todas a la vez a pedido_lineas. Postgres rechaza la consulta entera («invalid input syntax
//   for type uuid»), así que ninguna venta encontraba su pedido, su cuenta ni su cobro:
//   el historial enseñaba «—» como forma de pago y ofrecía «Anular venta» en ventas con ticket.
//
// S  la sincronización REAL del motor (inventario-motor-stock-v1.js) contra un servidor falso que,
//    como Postgres, falla si la lista de pedido_lineas lleva algo que no es un uuid.
// I  index.html pide la versión nueva del motor.
//
//   node tests/inventario/inv13-paso5d-historial-con-traspaso-runtime.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------- datos del servidor falso ----------
const LINEA = '28674615-89bf-418d-80b9-2ccbdf5b26ae';
const PEDIDO = '8a73bae4-9bc1-475b-8b89-0bbf4b0dd3c2';
const CUENTA = '55e0e1d0-752a-4471-9219-8412535b47f8';
const CHECKOUT = 'c0000000-0000-4000-8000-000000000001';
const VENTA_FISCAL = 'f0000000-0000-4000-8000-000000000001';
const base = { empresa_id: 'E1', local_id: 'L1', movimiento_original_id: null, actor_user_id: null };
const tablas = {
  stock_estado: [{ empresa_id: 'E1', local_id: 'L1', producto_id: 'AGUA', almacen: 10, piso: 5, total: 15, minimo: 0, bajo_minimo: false, fraccionable: false, precision_cantidad: 0, local_operable: true }],
  movimientos_stock: [
    { ...base, id: 2, operation_id: 'abc.stock.consume.' + LINEA, tipo: 'VENTA', producto_id: 'AGUA', delta_almacen: 0, delta_piso: -1, delta_total: -1, cantidad: 1, created_at: '2026-12-24T19:38:33Z',
      datos: { motivo: 'CONFIRMACION_VENTA', origen: 'ABC_PEDIDO_LINEA', linea_id: LINEA, pedido_id: PEDIDO, importeLinea: 0.99, baseLinea: 0.9, impuestosLinea: 0.09, ingresoUnitario: 0.9, ivaVentaAplicado: 10 } },
    // Traspaso entre espacios tal como lo guarda trasladar_stock_espacio: linea_id '0'.
    { ...base, id: 1, operation_id: 'mxwn18823yb1xm', tipo: 'TRASLADO_INTERNO', producto_id: 'AGUA', delta_almacen: -1, delta_piso: 1, delta_total: 0, cantidad: 1, created_at: '2026-12-21T02:10:34Z',
      datos: { datos: { direccion: 'a_piso', referencia: 'L&A Suite' }, cantidad: 1, linea_id: '0', local_id: 'L1', empresa_id: 'E1', producto_id: 'AGUA', cubeta_origen: 'ALMACEN', cubeta_destino: 'VENTA' } },
  ],
  pedido_lineas: [{ id: LINEA, pedido_id: PEDIDO, precio_unitario: 0.9, base: 0.9, impuestos: 0.09, total: 0.99, snapshot_comercial: { impuesto_pct: 10 } }],
  pedidos_tpv: [{ id: PEDIDO, cuenta_id: CUENTA, empresa_id: 'E1', local_id: 'L1' }],
  checkouts: [{ id: CHECKOUT, cuenta_id: CUENTA, estado: 'COMPLETADO', completed_at: '2026-12-24T19:38:34Z', empresa_id: 'E1', local_id: 'L1' }],
  pagos: [{ checkout_id: CHECKOUT, medio: 'EFECTIVO', estado: 'CONFIRMADO', importe_objetivo: 0.99, importe_recibido: 5, cambio_entregado: 4.01, created_at: '2026-12-24T19:38:34Z', empresa_id: 'E1', local_id: 'L1' }],
  checkout_ventas: [{ checkout_id: CHECKOUT, venta_fiscal_id: VENTA_FISCAL, importe_objetivo: 0.99, empresa_id: 'E1', local_id: 'L1' }],
};

// ---------- montaje del motor real con el servidor falso ----------
const consultas = [];
function motorConServidor() {
  const win = { __nubeActiva: true };
  const ctx = vm.createContext({ window: win, console: { ...console, warn: (...a) => consultas.push({ aviso: a.map(String).join(' ') }) }, Intl, Date, Math, Number, String, Object, Array, Map, Set, WeakMap, WeakSet, Promise, JSON, Error });
  vm.runInContext(leer('inventario-motor-stock-v1.js'), ctx, { filename: 'inventario-motor-stock-v1.js' });
  const motor = win.__inventarioCrearMotorStock({
    todayISO: () => '2026-12-24', uid: () => 'u', fmt: (x) => String(x),
    esMovimientoNuevo: (m) => m != null && m.operationId != null,
    cantidadConSigno: (m) => Number(m?.cantidad) || 0,
    urlFuncionNubeA: (nombre) => 'https://nube.test/' + nombre,
    fetch: () => Promise.resolve({}),
  });
  const q = (tabla) => {
    const eq = {}; const dentro = {};
    const r = () => {
      for (const [k, lista] of Object.entries(dentro)) {
        // Como Postgres: una columna uuid no admite un valor que no lo sea, y falla la consulta entera.
        if (tabla === 'pedido_lineas' && k === 'id' && lista.some((v) => !UUID.test(String(v)))) {
          consultas.push({ tabla, error: true, lista });
          return { data: null, error: { code: '22P02', message: `invalid input syntax for type uuid: "${lista.find((v) => !UUID.test(String(v)))}"` } };
        }
      }
      consultas.push({ tabla, lista: dentro.id || dentro.cuenta_id || dentro.checkout_id || null });
      const filas = (tablas[tabla] || []).filter((f) => Object.entries(eq).every(([k, v]) => f[k] === undefined || f[k] === v)
        && Object.entries(dentro).every(([k, l]) => l.map(String).includes(String(f[k]))));
      return { data: filas, error: null };
    };
    const o = { select: () => o, order: () => o, limit: () => o, range: () => o, gte: () => o, in: (k, l) => { dentro[k] = l; return o; }, eq: (k, v) => { eq[k] = v; return o; }, then: (ok, ko) => Promise.resolve(r()).then(ok, ko) };
    return o;
  };
  win.getSupabaseClient = async () => ({ from: q });
  return motor;
}

// ---------- S ----------
const motor = motorConServidor();
let movimientos = [];
const r = await motor.sincronizarStockPm07({
  setProductos: (fn) => { fn([{ id: 'AGUA', localId: 'L1', stock: 0 }]); },
  setMovimientos: (fn) => { movimientos = fn(movimientos); },
  empresaId: 'E1', localActivoId: 'L1',
});
const venta = movimientos.find((m) => m.tipo === 'VENTA');
const traspaso = movimientos.find((m) => m.tipo === 'TRASLADO_INTERNO');
const pedidas = consultas.filter((c) => c.tabla === 'pedido_lineas');
check('S0 la sincronización termina bien', r && r.ok === true, r);
check('S1 llegan la venta y el traspaso', !!venta && !!traspaso, movimientos.map((m) => m.tipo));
check('S2 la consulta de líneas de pedido no falla', pedidas.length > 0 && pedidas.every((c) => !c.error), pedidas);
check('S3 a pedido_lineas solo se le piden identificadores válidos (no el «0» del traspaso)', pedidas.every((c) => (c.lista || []).every((v) => UUID.test(String(v)))), pedidas);
check('S4 la venta encuentra su cuenta', venta?.cuentaId === CUENTA, venta && { cuentaId: venta.cuentaId });
check('S5 la venta encuentra su cobro (checkout)', venta?.checkoutId === CHECKOUT, venta && { checkoutId: venta.checkoutId });
check('S6 la venta encuentra su venta fiscal y se identifica por ella', venta?.ventaFiscalId === VENTA_FISCAL && venta?.ventaId === VENTA_FISCAL, venta && { ventaFiscalId: venta.ventaFiscalId, ventaId: venta.ventaId });
check('S7 la venta sabe cómo se pagó (no sale «—»)', venta?.medioPago === 'Efectivo', venta && { medioPago: venta.medioPago });
check('S8 sin avisos de «no se pudo recuperar» en la consola', !consultas.some((c) => c.aviso), consultas.filter((c) => c.aviso));
// I  el navegador pide la versión nueva del motor (si no, se queda con la de su caché).
check('I1 index.html pide la versión nueva del motor de stock', /inventario-motor-stock-v1\.js\?v=(inv13p7-20261224|inv37p1-20261225)/.test(leer('index.html')), (leer('index.html').match(/inventario-motor-stock-v1\.js\?v=[^"]*/) || [''])[0]);
check('S9 el traspaso sigue con sus datos', traspaso?.tipo === 'TRASLADO_INTERNO' && traspaso?.datos?.linea_id === '0', traspaso && traspaso.datos);

console.log(`\nINV13_PASO5D_HISTORIAL_CON_TRASPASO=${fallos ? 'FAIL (' + fallos + ')' : 'OK'}`);
process.exit(fallos ? 1 : 0);
