// INV-10b (visto en QA el 23/12/2026, al probar el paso 4b): un producto dado de alta con stock
// inicial salía dos veces en el Kardex. La pantalla anota un movimiento provisional («Alta de
// producto con stock inicial», origen addProducto) y el servidor, desde INV-10, el suyo (SALDO_INICIAL).
// La sincronización conservaba el provisional, así que el Kardex sumaba los dos y añadía al principio
// una fila negativa «Saldo inicial (sin movimiento registrado)» para cuadrar.
//
// K  la sincronización REAL del motor (inventario-motor-stock-v1.js) contra un servidor falso:
//    si el servidor ya tiene el SALDO_INICIAL de un producto (por el alta o por la apertura), quita el
//    provisional de ese producto en ese local; los demás movimientos locales se quedan.
// D  con lo que queda, kardexFilasD5 (fuente.js y su espejo) cuadra sin fila «sin movimiento».
// F  las líneas de una fusión (INV-35) dicen «Fusión de productos» en el Kardex.
//
//   node tests/inventario/inv10b-kardex-alta-sin-duplicar-runtime.mjs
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

// ---------- montaje del motor real con un servidor falso ----------
function motorConServidor({ stock, movs }) {
  const win = { __nubeActiva: true };
  const ctx = vm.createContext({ window: win, console, Intl, Date, Math, Number, String, Object, Array, Map, Set, WeakMap, WeakSet, Promise, JSON, Error });
  vm.runInContext(leer('inventario-motor-stock-v1.js'), ctx, { filename: 'inventario-motor-stock-v1.js' });
  const motor = win.__inventarioCrearMotorStock({
    todayISO: () => '2026-12-23', uid: () => 'u', fmt: (x) => String(x),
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
const fila = (producto_id, almacen) => ({ empresa_id: 'E1', local_id: 'L1', producto_id, almacen, piso: 0, total: almacen, minimo: 0, bajo_minimo: false, fraccionable: false, precision_cantidad: 0, local_operable: true });
const saldoServidor = (id, producto_id, cantidad, origen) => ({ id, operation_id: 'op-' + id, tipo: 'SALDO_INICIAL', empresa_id: 'E1', local_id: 'L1', producto_id, delta_almacen: cantidad, delta_piso: 0, delta_total: cantidad, cantidad, movimiento_original_id: null, datos: { origen }, actor_user_id: null, created_at: '2026-12-23T21:57:00Z' });
const altaLocal = (id, productoId, cantidad, localId = 'L1') => ({ id, operationId: 'op-local-' + id, productoId, empresaId: 'E1', localId, cantidad, tipo: 'OTRO', motivo: 'Alta de producto con stock inicial', fecha: '2026-12-23', origen: 'addProducto', stockAnterior: 0, stockPosterior: cantidad });

// ---------- K ----------
const motor = motorConServidor({
  stock: [fila('N', 3), fila('A', 4), fila('V', 2)],
  movs: [saldoServidor(1, 'N', 3, 'ALTA_PRODUCTO'), saldoServidor(2, 'A', 4, 'APERTURA')],
});
let movimientos = [
  altaLocal('altaN', 'N', 3),
  altaLocal('altaA', 'A', 4),
  altaLocal('altaV', 'V', 2),
  altaLocal('altaN-otroLocal', 'N', 3, 'L2'),
  { id: 'mermaN', operationId: 'op-merma', productoId: 'N', empresaId: 'E1', localId: 'L1', cantidad: -1, tipo: 'MERMA', origen: 'registrarMerma' },
];
const productos = [{ id: 'N', localId: 'L1', stock: 0 }, { id: 'A', localId: 'L1', stock: 0 }, { id: 'V', localId: 'L1', stock: 0 }];
const r = await motor.sincronizarStockPm07({
  setProductos: (fn) => { fn(productos); },
  setMovimientos: (fn) => { movimientos = fn(movimientos); },
  empresaId: 'E1', localActivoId: 'L1',
});
const ids = movimientos.map((m) => m.id);
check('K0 la sincronización termina bien', r && r.ok === true, r);
check('K1 el alta provisional se quita si el servidor tiene el saldo inicial del alta', !ids.includes('altaN'), ids);
check('K2 también si el saldo inicial del servidor es el de la apertura', !ids.includes('altaA'), ids);
check('K3 se queda si el servidor no tiene saldo inicial de ese producto', ids.includes('altaV'), ids);
check('K4 no toca el alta de otro local', ids.includes('altaN-otroLocal'), ids);
check('K5 no toca otros movimientos locales del producto', ids.includes('mermaN'), ids);
check('K6 los movimientos del servidor llegan', ids.includes('pm07-1') && ids.includes('pm07-2'), ids);

// ---------- D y F ----------
for (const archivo of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = leer(archivo);
  const f = new Function(`${['function esMovimientoNuevo(', 'function cantidadConSigno(', 'function motivoKardexV6(', 'function kardexFilasD5('].map((x) => extraer(src, x)).join('\n')}
    return { motivoKardexV6, kardexFilasD5 };`)();
  const deN = movimientos.filter((m) => m.productoId === 'N' && m.localId === 'L1' && m.id !== 'mermaN');
  const filas = f.kardexFilasD5(deN, 3);
  check(`D1 [${archivo}] el Kardex del producto nuevo cuadra sin fila «sin movimiento»`, filas.length === 1 && !filas.some((x) => x.inicial) && filas[0].saldo === 3, filas);
  check(`F1 [${archivo}] fusión sin motivo escrito: «Fusión de productos»`, f.motivoKardexV6({ tipo: 'FUSION_PRODUCTOS', motivo: 'FUSION_PRODUCTOS' }) === 'Fusión de productos', f.motivoKardexV6({ tipo: 'FUSION_PRODUCTOS', motivo: 'FUSION_PRODUCTOS' }));
  check(`F2 [${archivo}] fusión con motivo: «Fusión de productos · <motivo>»`, f.motivoKardexV6({ tipo: 'FUSION_PRODUCTOS', motivo: 'Repetido al importar' }) === 'Fusión de productos · Repetido al importar', f.motivoKardexV6({ tipo: 'FUSION_PRODUCTOS', motivo: 'Repetido al importar' }));
}

console.log(`\nINV10B_KARDEX=${fallos ? 'FAIL (' + fallos + ')' : 'PASS'}`);
process.exit(fallos ? 1 : 0);
