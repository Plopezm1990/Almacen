// INV-37 (visto en QA-A2 el 25/12/2026, al probar INV-33): al dar entrada a un albarán salía el
// aviso rojo «Un cambio no se ha podido guardar (movimientos de stock)», aunque la entrada quedaba
// bien registrada en el servidor. Pasaba igual con la versión publicada.
//
// Causa: la recepción anota primero un movimiento provisional en el equipo (origen procesarRecepcion)
// y luego el servidor registra el suyo (RECEPCION, con el mismo operation_id). El provisional lo crea
// el motor de stock sin la empresa, y la subida al historial antiguo (movimientos_registro) rechaza
// cualquier movimiento sin empresa y local: «movimiento_historico_sin_empresa_local» → aviso rojo.
// Además, al sincronizar, el provisional se quedaba junto al del servidor y el Kardex lo contaba dos veces.
//
// E  el motor REAL (inventario-motor-stock-v1.js) pone en el movimiento la empresa del producto.
// S  la subida REAL (index-storage-bootstrap.js) acepta ese movimiento y no lanza «fallo-guardado».
// K  la sincronización REAL quita el provisional de la recepción cuando el servidor ya tiene la suya
//    (mismo operation_id); deja los demás. El Kardex (fuente.js y su espejo) cuadra sin duplicar.
//
//   node tests/inventario/inv37-albaran-aviso-rojo-runtime.mjs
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
function extraer(src, firma) {
  const i = src.indexOf(firma);
  if (i < 0) throw new Error('no se encuentra ' + firma);
  let n = 0;
  for (let j = src.indexOf('{', i); j < src.length; j++) {
    if (src[j] === '{') n++;
    else if (src[j] === '}' && --n === 0) return src.slice(i, j + 1);
  }
  throw new Error('sin cierre ' + firma);
}

// ---------- motor real con un servidor falso ----------
function motorConServidor({ stock = [], movs = [] } = {}) {
  const win = { __nubeActiva: true };
  const ctx = vm.createContext({ window: win, console, Intl, Date, Math, Number, String, Object, Array, Map, Set, WeakMap, WeakSet, Promise, JSON, Error });
  vm.runInContext(leer('inventario-motor-stock-v1.js'), ctx, { filename: 'inventario-motor-stock-v1.js' });
  const motor = win.__inventarioCrearMotorStock({
    todayISO: () => '2026-12-25', uid: () => 'u', fmt: (x) => String(x),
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
    const o = { select: () => o, order: () => o, limit: () => o, in: () => o, eq: (k, v) => { filtros[k] = v; return o; }, then: (ok, ko) => Promise.resolve(r()).then(ok, ko) };
    return o;
  };
  win.getSupabaseClient = async () => ({ from: q });
  return motor;
}

// ---------- E: el movimiento de la recepción lleva la empresa ----------
const OP = 'pm10-recepcion-albaran:alb1';
const tienda = { productos: [{ id: 'P', nombre: 'Harina', empresaId: 'E1', localId: 'L1', stock: 0 }], movimientos: [] };
const motorE = motorConServidor();
const rE = motorE.crearMotorStock({
  productos: tienda.productos,
  setProductos: (fn) => { tienda.productos = fn(tienda.productos); },
  movimientos: tienda.movimientos,
  setMovimientos: (fn) => { tienda.movimientos = fn(tienda.movimientos); },
}).aplicarMovimientoStock({
  productoId: 'P', cantidad: 1.5, tipo: 'COMPRA', operationId: OP, movimientoId: `${OP}:linea:0:producto:P`,
  origen: 'procesarRecepcion', documentoOrigenId: 'alb1', afectaStockTotal: true, permitirDeficit: true, motivo: 'Albarán QA',
});
const provisional = tienda.movimientos[0];
check('E0 la recepción se aplica en el equipo', rE.ok === true && tienda.movimientos.length === 1, rE);
check('E1 el movimiento lleva la empresa del producto', provisional && provisional.empresaId === 'E1', provisional);
check('E2 y su local, como antes', provisional && provisional.localId === 'L1', provisional);

// ---------- S: la subida al historial antiguo lo acepta sin aviso rojo ----------
const boot = leer('index-storage-bootstrap.js');
const ini = boot.indexOf('  var CAMPOS_SINCRONIZACION_SOLO_LOCAL = {');
const fin = boot.indexOf('  /* ----------------------------------------------------------\n     COLECCIONES GUARDADAS EN BLOQUE', ini);
if (ini < 0 || fin < ini) throw new Error('no se encuentra la subida por filas');
const eventos = [];
const insertadas = [];
const sandbox = {
  window: {
    __nubeCliente: { from: () => ({ async insert(lote) { insertadas.push(...lote); return { error: null }; } }) },
    dispatchEvent: (e) => { eventos.push(e); return true; },
  },
  CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
  leerFilasCompletas: async () => [],
  borradosDe: () => [],
  guardarBorrados() {},
  Date, JSON, Object, Error,
};
vm.runInNewContext(boot.slice(ini, fin) + '\nthis.__sincronizar = sincronizarColeccionPorFila;', sandbox, { filename: 'index-storage-bootstrap.js' });
let errorSubida = null;
try { await sandbox.__sincronizar('movimientos_registro', tienda.movimientos, 'movimientos'); } catch (e) { errorSubida = e; }
check('S1 la subida del movimiento de la recepción no falla', errorSubida === null, errorSubida && errorSubida.message);
check('S2 no se lanza ningún «fallo-guardado» (el aviso rojo)', !eventos.some((e) => e.type === 'fallo-guardado'), eventos.map((e) => e.type));
check('S3 la fila sube con su empresa y su local', insertadas.length === 1 && insertadas[0].empresa_id === 'E1' && insertadas[0].local_id === 'L1', insertadas);

// ---------- K: al sincronizar, el provisional deja paso al del servidor ----------
const filaStock = (producto_id, almacen) => ({ empresa_id: 'E1', local_id: 'L1', producto_id, almacen, piso: 0, total: almacen, minimo: 0, bajo_minimo: false, fraccionable: true, precision_cantidad: 3, local_operable: true });
const recepcionServidor = (id, operation_id, producto_id, cantidad) => ({ id, operation_id, tipo: 'RECEPCION', empresa_id: 'E1', local_id: 'L1', producto_id, delta_almacen: cantidad, delta_piso: 0, delta_total: cantidad, cantidad, movimiento_original_id: null, datos: { origen: 'albaran' }, actor_user_id: null, created_at: '2026-12-25T08:00:00Z' });
const motorK = motorConServidor({
  stock: [filaStock('P', 1.5), filaStock('Q', 2)],
  movs: [recepcionServidor(7, OP, 'P', 1.5), recepcionServidor(6, 'pm10-recepcion-albaran:alb0', 'P', 0)],
});
const provisionalOtraOp = { ...provisional, id: 'pm10-recepcion-albaran:alb2:linea:0:producto:Q', operationId: 'pm10-recepcion-albaran:alb2', productoId: 'Q', cantidad: 2 };
const provisionalOtroLocal = { ...provisional, id: `${OP}:otro-local`, localId: 'L2' };
// Un equipo con la versión anterior guarda provisionales sin empresa: también deben irse.
const provisionalAntiguo = { ...provisional, id: 'pm10-recepcion-albaran:alb0:linea:0:producto:P', operationId: 'pm10-recepcion-albaran:alb0' };
delete provisionalAntiguo.empresaId;
const merma = { id: 'mermaP', operationId: 'op-merma', productoId: 'P', empresaId: 'E1', localId: 'L1', cantidad: -0.5, tipo: 'MERMA', origen: 'registrarMerma' };
let movimientos = [provisional, provisionalOtraOp, provisionalOtroLocal, provisionalAntiguo, merma];
const productosK = [{ id: 'P', empresaId: 'E1', localId: 'L1', stock: 1.5 }, { id: 'Q', empresaId: 'E1', localId: 'L1', stock: 2 }];
const rK = await motorK.sincronizarStockPm07({
  setProductos: (fn) => { fn(productosK); },
  setMovimientos: (fn) => { movimientos = fn(movimientos); },
  empresaId: 'E1', localActivoId: 'L1',
});
const ids = movimientos.map((m) => m.id);
check('K0 la sincronización termina bien', rK && rK.ok === true, rK);
check('K1 el provisional de la recepción se quita si el servidor ya tiene la suya', !ids.includes(provisional.id), ids);
check('K2 llega el movimiento del servidor', ids.includes('pm07-7'), ids);
check('K3 se queda el provisional de una recepción que el servidor aún no tiene', ids.includes(provisionalOtraOp.id), ids);
check('K4 no toca el de otro local', ids.includes(provisionalOtroLocal.id), ids);
check('K7 también se quita un provisional antiguo sin empresa (equipos con la versión anterior)', !ids.includes(provisionalAntiguo.id), ids);
check('K5 no toca otros movimientos locales del producto', ids.includes('mermaP'), ids);

for (const archivo of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = leer(archivo);
  const f = new Function(`${['function esMovimientoNuevo(', 'function cantidadConSigno(', 'function motivoKardexV6(', 'function kardexFilasD5('].map((x) => extraer(src, x)).join('\n')}
    return { kardexFilasD5 };`)();
  const deP = movimientos.filter((m) => m.productoId === 'P' && m.localId === 'L1' && m.id !== 'mermaP' && m.id !== 'pm07-6');
  const filas = f.kardexFilasD5(deP, 1.5);
  check(`K6 [${archivo}] el Kardex cuenta la entrada una sola vez`, filas.length === 1 && !filas.some((x) => x.inicial) && Math.abs(filas[0].saldo - 1.5) < 1e-9, filas);
}

// I  el navegador pide la versión nueva del motor (si no, se queda con la de su caché).
check('I1 index.html pide la versión nueva del motor de stock', /inventario-motor-stock-v1\.js\?v=inv37p1-20261225/.test(leer('index.html')), (leer('index.html').match(/inventario-motor-stock-v1\.js\?v=[^"]*/) || [''])[0]);

console.log(`\nINV37_AVISO_ALBARAN=${fallos ? 'FAIL (' + fallos + ')' : 'PASS'}`);
process.exit(fallos ? 1 : 0);
