// Prueba en QA-A2 (24/12/2026): la pantalla pedía 2.000 movimientos del local, pero el servidor (Supabase)
// entrega como mucho 1.000 filas por petición. QA-A1 tiene 1.588 y llegaron 1.000. Por eso el aviso de
// respaldo del consumo (INV-17), que salta «con los últimos 2.000 movimientos descargados», no salía nunca.
// Pedir 2.000 de verdad doblaría la relectura que se hace tras cada venta; se pide lo que llega y el aviso
// salta cuando la descarga se ha cortado.
//
// L  el motor real (inventario-motor-stock-v1.js) contra un servidor falso que corta en 1.000 filas:
//    pide como mucho lo que el servidor entrega, lo dice (TOPE_LECTURA_MOVIMIENTOS) y avisa si se cortó.
// A  avisoConsumoINV17 (fuente.js y su espejo): sin resumen del servidor, avisa al llegar al tope de la
//    lectura y lo dice con el número de verdad; el tope del aviso es el mismo que el del motor.
// R  Reportes cuenta solo los movimientos del servidor del local activo: los del registro antiguo no
//    vienen de esa lectura y no la cortan.
//
//   node tests/inventario/inv17b-tope-lectura-movimientos-runtime.mjs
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
  for (let j = src.indexOf('{', src.indexOf(')', i)); j < src.length; j++) {
    if (src[j] === '{') n++;
    else if (src[j] === '}' && --n === 0) return src.slice(i, j + 1);
  }
  throw new Error('sin cierre ' + firma);
}

// ---------- L: el motor real contra un servidor que corta en 1.000 filas ----------
const MAX_FILAS_SERVIDOR = 1000;
const mov = (i, local_id) => ({ id: i, operation_id: 'op-' + i, tipo: 'ENTRADA', empresa_id: 'E1', local_id, producto_id: 'P' + (i % 7), delta_almacen: 1, delta_piso: 0, delta_total: 1, cantidad: 1, movimiento_original_id: null, datos: {}, actor_user_id: null, created_at: new Date(Date.UTC(2026, 11, 1) + i * 60000).toISOString() });
const MOVS = [...Array.from({ length: 1588 }, (_, i) => mov(i + 1, 'L1')), ...Array.from({ length: 9 }, (_, i) => mov(5000 + i, 'L2'))];
const pedidos = [];
function motorConServidor() {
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
    const filtros = {}; let limite = null; let desc = false;
    const r = () => {
      let filas = (tabla === 'movimientos_stock' ? MOVS : []).filter((s) => Object.entries(filtros).every(([k, v]) => s[k] === v));
      if (desc) filas = [...filas].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      if (tabla === 'movimientos_stock') pedidos.push(limite);
      return { data: filas.slice(0, Math.min(limite == null ? Infinity : limite, MAX_FILAS_SERVIDOR)), error: null };
    };
    const o = {
      select: () => o, in: () => o,
      order: (_c, op) => { desc = !!(op && op.ascending === false); return o; },
      limit: (n) => { limite = n; return o; },
      eq: (k, v) => { filtros[k] = v; return o; },
      then: (ok, ko) => Promise.resolve(r()).then(ok, ko),
    };
    return o;
  };
  win.getSupabaseClient = async () => ({ from: q });
  return motor;
}
const motor = motorConServidor();
const sincronizar = async (localActivoId) => {
  let movimientos = [];
  const r = await motor.sincronizarStockPm07({ setProductos: (fn) => fn([]), setMovimientos: (fn) => { movimientos = fn(movimientos); }, empresaId: 'E1', localActivoId });
  return { r, movimientos };
};
const grande = await sincronizar('L1');
const pequeno = await sincronizar('L2');
check('L0 la sincronización termina bien', grande.r && grande.r.ok === true && pequeno.r && pequeno.r.ok === true, { grande: grande.r, pequeno: pequeno.r });
check('L1 el motor dice cuántos movimientos trae como mucho: 1.000', motor.TOPE_LECTURA_MOVIMIENTOS === 1000, motor.TOPE_LECTURA_MOVIMIENTOS);
check('L2 pide como mucho lo que el servidor entrega en una petición, y justo el tope que publica', pedidos.length >= 2 && pedidos.every((n) => n != null && n <= MAX_FILAS_SERVIDOR && n === motor.TOPE_LECTURA_MOVIMIENTOS), pedidos);
check('L3 local con 1.588: llegan los 1.000 más recientes', grande.movimientos.length === 1000 && grande.movimientos.some((m) => m.id === 'pm07-1588') && !grande.movimientos.some((m) => m.id === 'pm07-588'), grande.movimientos.length);
check('L4 local con 1.588: dice que la descarga se ha cortado', grande.r.movimientosCortados === true, grande.r);
check('L5 local con 9: llegan todos y no se ha cortado', pequeno.movimientos.length === 9 && pequeno.r.movimientosCortados === false, pequeno.r);

// ---------- A y R: el aviso y lo que cuenta Reportes ----------
for (const archivo of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = leer(archivo);
  const aviso = new Function(`${extraer(src, 'function avisoConsumoINV17(')}; return avisoConsumoINV17;`)();
  const al = aviso({ resumen: null, nube: true, movimientosDescargados: 1000 });
  check(`A1 [${archivo}] sin resumen y con la descarga cortada (1.000), avisa con el número de verdad`, al === 'Consumo calculado con los últimos 1.000 movimientos descargados: puede quedarse corto. Vuelve a intentarlo con conexión.', al);
  check(`A2 [${archivo}] por debajo del tope no avisa`, aviso({ resumen: null, nube: true, movimientosDescargados: 999 }) === '');
  check(`A3 [${archivo}] en modo local no avisa: allí están todos`, aviso({ resumen: null, nube: false, movimientosDescargados: 5000 }) === '');
  check(`A4 [${archivo}] con resumen del servidor manda el servidor`, /servidor.*365 días/.test(aviso({ resumen: { ok: true, dias: 365, movimientos: 5400 }, nube: true, movimientosDescargados: 1000 })));
  const tope = Number((extraer(src, 'function avisoConsumoINV17(').match(/tope\s*=\s*([0-9e.]+)/) || [])[1]);
  check(`A5 [${archivo}] el tope del aviso es el mismo que el del motor`, tope === motor.TOPE_LECTURA_MOVIMIENTOS, tope);
  check(`R1 [${archivo}] Reportes cuenta solo los movimientos del servidor del local activo`,
    src.includes('movimientosDescargados: movimientosDelLocalActivo.filter((m22) => m22 && m22._pm07Servidor === true).length'));
}

// ---------- I: el navegador pide las versiones nuevas ----------
const index = leer('index.html');
check('I1 index.html pide la versión nueva del motor y de la pantalla', /inventario-motor-stock-v1\.js\?v=(inv17b-20261224|inv13c-20261224|inv13p7-20261224|inv37p1-20261225)/.test(index) && /fuente\.js\?v=(inv17b-20261224|inv13f-20261224|inv13v-20261224|inv13c-20261224|inv13p5-20261224|inv13p6-20261224|inv13p8-20261224|inv33p1-20261225|inv24p1-20261225|inv33s1-20261225|inv22f1-20261225|inv14l1-20261225|f5e5h1-20261225|f5e6h1-20261225|lst1-20261226|inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(index));

console.log(`\nINV17B_TOPE_LECTURA=${fallos ? 'FAIL (' + fallos + ')' : 'PASS'}`);
process.exit(fallos ? 1 : 0);
