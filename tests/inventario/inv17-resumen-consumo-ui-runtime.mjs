/**
 * INV-17 en la pantalla (23/12/2026): el ABC y la rotación usan el consumo calculado en el servidor.
 *   1. cargarResumenConsumoINV17 llama a inv17_resumen_consumo (365 días) y devuelve null sin servidor
 *      o si falla (la pantalla sigue con su cálculo).
 *   2. consumoProductoINV17: con resumen del local del producto, manda el servidor (también 0 si no
 *      consumió); sin resumen o de otro local, se usa el cálculo de la pantalla.
 *   3. rotacionProductoINV17: cantidad y primera fecha del servidor; si no, las de la pantalla.
 *   4. avisoConsumoINV17: dice de dónde sale el consumo; sin servidor y con la descarga cortada
 *      (1.000 movimientos, lo que entrega el servidor; ver inv17b), avisa de que puede quedarse corto.
 *   5. El ABC, la rotación y Reportes usan estas funciones.
 *
 *   node tests/inventario/inv17-resumen-consumo-ui-runtime.mjs
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

function extraer(src, firma) {
  const i = src.indexOf(firma);
  assert.ok(i >= 0, `no se encuentra ${firma}`);
  const p = src.indexOf('{', src.indexOf(')', i));
  let n = 0;
  for (let j = p; j < src.length; j++) {
    if (src[j] === '{') n++;
    else if (src[j] === '}' && --n === 0) return src.slice(i, j + 1);
  }
  throw new Error('sin cierre ' + firma);
}

const RESUMEN = { ok: true, empresaId: 'E1', localId: 'L1', dias: 365, movimientos: 5400, productos: { HARINA: { unidades: 12.5, primeraFecha: '2026-01-10', ultimaFecha: '2026-12-20', diasConConsumo: 200 } } };

for (const archivo of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = fs.readFileSync(archivo, 'utf8');

  // 1
  const cargar = extraer(src, 'async function cargarResumenConsumoINV17(');
  const fabricar = (window) => new Function('window', `${cargar}; return cargarResumenConsumoINV17;`)(window);
  const llamadas = [];
  const win = { __nubeActiva: true, getSupabaseClient: async () => ({ rpc: async (n, a) => { llamadas.push([n, a]); return { data: RESUMEN, error: null }; } }) };
  assert.deepEqual(await fabricar(win)({ empresaId: 'E1', localId: 'L1' }), RESUMEN);
  assert.deepEqual(llamadas, [['inv17_resumen_consumo', { p_empresa_id: 'E1', p_local_id: 'L1', p_dias: 365 }]]);
  assert.equal(await fabricar({ __nubeActiva: false })({ empresaId: 'E1', localId: 'L1' }), null, `${archivo}: sin servidor, null`);
  assert.equal(await fabricar({ ...win, getSupabaseClient: async () => ({ rpc: async () => ({ data: null, error: { message: 'x' } }) }) })({ empresaId: 'E1', localId: 'L1' }), null);
  assert.equal(await fabricar(win)({ empresaId: 'E1', localId: null }), null, `${archivo}: sin local, null`);

  // 2
  const consumo = new Function(`${extraer(src, 'function consumoProductoINV17(')}; return consumoProductoINV17;`)();
  assert.equal(consumo(RESUMEN, { id: 'HARINA', localId: 'L1' }, 3), 12.5, `${archivo}: manda el servidor`);
  assert.equal(consumo(RESUMEN, { id: 'SAL', localId: 'L1' }, 3), 0, `${archivo}: sin consumo en el servidor es 0`);
  assert.equal(consumo(RESUMEN, { id: 'HARINA', localId: 'L2' }, 3), 3, `${archivo}: otro local, cálculo de la pantalla`);
  assert.equal(consumo(null, { id: 'HARINA', localId: 'L1' }, 3), 3);

  // 3
  const rot = new Function(`${extraer(src, 'function rotacionProductoINV17(')}; return rotacionProductoINV17;`)();
  assert.deepEqual(rot(RESUMEN, { id: 'HARINA', localId: 'L1' }, { cantidad: 2, primeraFecha: '2026-12-01' }), { cantidad: 12.5, primeraFecha: '2026-01-10' });
  assert.deepEqual(rot(RESUMEN, { id: 'SAL', localId: 'L1' }, { cantidad: 2, primeraFecha: '2026-12-01' }), { cantidad: 0, primeraFecha: null });
  assert.deepEqual(rot(null, { id: 'SAL', localId: 'L1' }, { cantidad: 2, primeraFecha: '2026-12-01' }), { cantidad: 2, primeraFecha: '2026-12-01' });

  // 4
  const aviso = new Function(`${extraer(src, 'function avisoConsumoINV17(')}; return avisoConsumoINV17;`)();
  assert.match(aviso({ resumen: RESUMEN, nube: true, movimientosDescargados: 2000 }), /servidor.*365 días.*5\.400 movimientos/);
  assert.match(aviso({ resumen: null, nube: true, movimientosDescargados: 1000 }), /últimos 1\.000 movimientos.*quedarse corto/);
  assert.equal(aviso({ resumen: null, nube: true, movimientosDescargados: 150 }), '');
  assert.equal(aviso({ resumen: null, nube: false, movimientosDescargados: 5000 }), '', `${archivo}: en modo local están todos`);

  // 5
  assert.equal((src.match(/consumoProductoINV17\(resumenConsumoINV17, p22, consumo\[p22\.id\]/g) || []).length, 2, `${archivo}: los dos ABC usan el servidor`);
  assert.ok(src.includes('rotacionProductoINV17(resumenConsumoINV17, p22, resumenConsumoProductoPM09('), `${archivo}: la rotación usa el servidor`);
  assert.ok(src.includes('avisoConsumo: avisoConsumoINV17({ resumen: resumenConsumoINV17'), `${archivo}: Reportes recibe el aviso`);
  assert.ok(src.includes('cargarResumenConsumoINV17({ empresaId: empresaDelLocalActivo?.id'), `${archivo}: la app carga el resumen`);
  const reportes = extraer(src, 'function Reportes(');
  assert.ok(reportes.includes('avisoConsumo &&'), `${archivo}: Reportes muestra el aviso`);
}
console.log('INV17_UI_RUNTIME=PASS');
