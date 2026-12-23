/**
 * INV-09 en la pantalla (23/12/2026): la «Reconciliación» y el indicador «Descuadres de stock»
 * usan el cálculo del servidor (public.inv09_reconciliar_stock) para los productos del servidor.
 *   1. filaDiagnosticoServidorINV09: con la fila del servidor, un descuadre aparece con su cantidad y
 *      su importe (diferencia × coste); si cuadra, OK.
 *   2. Sin cálculo del servidor (sin conexión o error), el producto queda «Sin comprobar»: no se da
 *      por bueno ni cuenta como descuadre.
 *   3. consultarReconciliacionServidorINV09 llama a la función con la empresa y el local, y
 *      devuelve las filas por producto; si falla, ok:false con un texto claro.
 *   4. La aplicación lo conecta: crearLogicaReconciliacion recibe el resultado y la pantalla muestra
 *      el importe y el estado «Sin comprobar».
 *
 *   node tests/inventario/inv09-reconciliacion-ui-runtime.mjs
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

// INV-29: las acciones de servidor usan la regla común sin conexión.
function extraerINV29(src, firma) {
  const i = src.indexOf(firma);
  if (i < 0) return '';
  const p = src.indexOf('{', src.indexOf(')', i));
  let n = 0;
  for (let j = p; j < src.length; j++) {
    if (src[j] === '{') n++;
    else if (src[j] === '}' && --n === 0) return src.slice(i, j + 1);
  }
  return '';
}
const reglaSinConexionINV29 = (src) => ['function esErrorTransitorioPM08(', 'function esSinConexionINV29(', 'function avisoSinConexionINV29('].map((f) => extraerINV29(src, f)).join('\n');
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

for (const archivo of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = fs.readFileSync(archivo, 'utf8');
  const fila = new Function(`${extraer(src, 'function filaDiagnosticoServidorINV09(')}; return filaDiagnosticoServidorINV09;`)();
  const producto = { id: 'P1', nombre: 'Harina', stock: 6, costo: 2.5, _pm07Servidor: true };

  // 1
  const recon = { ok: true, porProducto: new Map([['P1', { productoId: 'P1', stock: 6, movimientos: 5, diferencia: -1, numMovimientos: 2, ultimoMovimiento: '2026-12-03T10:00:00+00:00', conApertura: false }]]) };
  const d = fila(producto, recon);
  assert.equal(d.estado, 'DISCREPANCIA', `${archivo}: descuadre detectado`);
  assert.equal(d.coincide, false);
  assert.equal(d.diferencia, -1);
  assert.equal(d.teoricoCache, 6);
  assert.equal(d.teoricoReal, 5);
  assert.equal(d.importe, -2.5, `${archivo}: importe = diferencia × coste`);
  assert.equal(d.numMovimientos, 2);
  assert.equal(d.ultimoMovimiento, '2026-12-03');
  assert.equal(d.origen, 'SERVIDOR');
  const ok = fila(producto, { ok: true, porProducto: new Map([['P1', { productoId: 'P1', stock: 6, movimientos: 6, diferencia: 0, numMovimientos: 3, ultimoMovimiento: null, conApertura: true }]]) });
  assert.equal(ok.estado, 'OK');
  assert.equal(ok.coincide, true);
  assert.equal(ok.importe, 0);
  assert.equal(ok.conApertura, true);

  // 2
  for (const sin of [null, { ok: false, error: 'x' }, { ok: true, porProducto: new Map() }]) {
    const s = fila(producto, sin);
    assert.equal(s.estado, 'SIN_COMPROBAR', `${archivo}: sin cálculo del servidor → Sin comprobar`);
    assert.equal(s.coincide, true, `${archivo}: no cuenta como descuadre`);
    assert.equal(s.diferencia, 0);
    assert.equal(s.teoricoReal, null);
  }

  // 3
  const consultar = new Function('window', `${reglaSinConexionINV29(src)}\n${extraer(src, 'async function consultarReconciliacionServidorINV09(')}; return consultarReconciliacionServidorINV09;`);
  const llamadas = [];
  const win = { __nubeActiva: true, getSupabaseClient: async () => ({ rpc: async (fn, args) => { llamadas.push([fn, args]); return { data: { ok: true, modelo: 'UBICACION', productos: [{ productoId: 'P1', diferencia: -1 }] }, error: null }; } }) };
  const r = await consultar(win)({ empresaId: 'E1', localId: 'L1' });
  assert.deepEqual(llamadas, [['inv09_reconciliar_stock', { p_empresa_id: 'E1', p_local_id: 'L1' }]]);
  assert.equal(r.ok, true);
  assert.equal(r.porProducto.get('P1').diferencia, -1);
  const fallo = await consultar({ __nubeActiva: true, getSupabaseClient: async () => ({ rpc: async () => ({ data: null, error: { message: 'contexto_no_autorizado' } }) }) })({ empresaId: 'E1', localId: 'L1' });
  assert.equal(fallo.ok, false);
  assert.match(fallo.error, /comprobar/);
  const local = await consultar({ __nubeActiva: false })({ empresaId: 'E1', localId: 'L1' });
  assert.equal(local.ok, false, `${archivo}: sin servidor no hay cálculo`);

  // 4
  assert.ok(src.includes('crearLogicaReconciliacion({ productos, setProductos, movimientos, setMovimientos, registrarAuditoria, localActivoId, reconciliacionServidor: reconciliacionServidorINV09 })'), `${archivo}: la app pasa el cálculo del servidor`);
  assert.ok(src.includes('if (p22._pm07Servidor) return filaDiagnosticoServidorINV09(p22, reconciliacionServidor);'), `${archivo}: la lógica lo usa para los productos del servidor`);
  assert.ok(src.includes('"Sin comprobar"'), `${archivo}: la pantalla muestra «Sin comprobar»`);
  assert.ok(src.includes('fmt(d2.importe)'), `${archivo}: la pantalla muestra el importe`);
  console.log(`OK ${archivo}`);
}
console.log('inv09-reconciliacion-ui-runtime: OK');
