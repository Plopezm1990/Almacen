/**
 * PM-2 (cuarta tanda, 13/12/2026): la pantalla usa abc_venta_rapida_efectivo para la venta rápida en efectivo.
 *
 *   node tests/rediseno/pm2-venta-rapida-efectivo-ui-runtime.mjs
 *
 * Se ejecuta el código REAL de venderRapidoEfectivoA02 (fuente.js y su copia, que deben ser idénticos) contra un
 * servidor falso y se fija:
 *   1. Venta normal: una sola llamada de venta, identificadores guardados antes de llamar y borrados al terminar,
 *      contexto de la cuenta guardado, documento emitido y nota PM-1 quitada.
 *   2. Sin la función en el servidor, o con productos con opciones: «noDisponible» (la pantalla sigue por el camino de siempre).
 *   3. Respuesta perdida: se conservan los identificadores y el reintento con el mismo carrito usa LOS MISMOS (no cobra dos veces).
 *   4. Con otro carrito y un intento anterior sin respuesta: se consulta antes; si se cobró, se avisa y no se cobra otra.
 *   5. Rechazo claro del servidor: se borran los identificadores y se dice que no se ha cobrado nada.
 *   6. El cableado: «Cobrar ahora» la usa primero en efectivo y, si no aplica, sigue por el camino de siempre.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const fuente = fs.readFileSync('fuente.js', 'utf8');
const espejo = fs.readFileSync('source-recovery/fuente-recuperado.js', 'utf8');
const extraer = (t) => {
  const i = t.indexOf('  async function venderRapidoEfectivoA02(');
  const f = t.indexOf('  async function recuperarCuentaA06({', i);
  assert.ok(i > 0 && f > i, 'existe venderRapidoEfectivoA02');
  return t.slice(i, f);
};
const codigo = extraer(fuente);
assert.equal(codigo, extraer(espejo), 'fuente.js y su copia deben tener la misma función');

let fallos = 0;
async function caso(nombre, fn) {
  try { await fn(); console.log(`[OK]   ${nombre}`); } catch (e) { fallos++; console.log(`[FAIL] ${nombre} — ${e.message}`); }
}

function montar({ rpc = {}, consultar = null } = {}) {
  const almacen = new Map();
  const llamadas = [];
  const marcas = [];
  let n = 0;
  const entorno = {
    localActivoId: 'L',
    empresaDelLocalActivo: { id: 'E' },
    window: { __nubeActiva: true, getSupabaseClient: async () => supabase },
    localStorage: { removeItem: (k) => almacen.delete(k) },
    productos: [{ id: 'agua' }, { id: 'cafe' }],
    productoEsDelLocalActivoVenta: () => true,
    leerJsonLocalA02: (k) => (almacen.has(k) ? JSON.parse(almacen.get(k)) : null),
    guardarJsonLocalA02: (k, v) => { almacen.set(k, JSON.stringify(v)); return true; },
    clavePendienteA02: (e, l) => `pendiente_a02:${e}:${l}`,
    uuidA02: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    contextoTerminalA02: async () => ({ userId: 'u', terminalId: '00000000-0000-4000-8000-0000000000a1', sessionId: '00000000-0000-4000-8000-0000000000c1' }),
    leerConfiguracionEmisionC07D: async () => ({ ok: true, configurada: true, estado: 'ACTIVA' }),
    mensajeErrorCobroF4: (e) => `ERR:${String(e?.message || e)}`,
    esErrorDeRedTpv: (m) => /Failed to fetch/.test(m),
    rpcA02ConRecuperacion: async (_s, nombre, params) => {
      llamadas.push({ nombre, params });
      const r = rpc[nombre];
      if (typeof r === 'function') return r(params, llamadas.length);
      throw new Error('rpc_no_esperada:' + nombre);
    },
    guardarContextoCuentaA02: (_e, _l, ctx) => { almacen.set('ctx', JSON.stringify(ctx)); return ctx; },
    versionServidorA02: (v) => { if (!Number.isSafeInteger(Number(v)) || Number(v) < 1) throw new Error('version'); return Number(v); },
    importeServidorA02: (v) => { if (!Number.isFinite(Number(v)) || Number(v) < 0) throw new Error('importe'); return Number(v); },
    marcarEmisionPendienteF4: (...a) => marcas.push(['marcar', a[2], a[3]]),
    desmarcarEmisionPendienteF4: (...a) => marcas.push(['desmarcar', a[2], a[3]]),
    emitirCheckoutFiscalC07D: async (cuenta, op) => { marcas.push(['emitir', cuenta, op.checkoutId, !!op.configuracionAnticipada]); return { ok: true, documentos: [{ numero: 7, codigo_serie: 'TPV' }] }; },
    emisionTerminadaF4: (f) => f?.ok === true,
    prepararTicketFiscalQa: async () => ({ ok: true, qr_url: 'https://qr' }),
    sincronizarStockPm07: async () => { marcas.push(['stock']); },
    setProductos: () => {}, setMovimientos: () => {}
  };
  const supabase = { rpc: async (nombre, p) => { llamadas.push({ nombre, params: p }); return consultar ? consultar(p) : { data: null, error: { message: 'operacion_no_encontrada_o_no_autorizada' } }; } };
  const nombres = Object.keys(entorno);
  const fn = new Function(...nombres, `${codigo}\nreturn venderRapidoEfectivoA02;`)(...nombres.map((k) => entorno[k]));
  return { fn, almacen, llamadas, marcas };
}
const CLAVE = 'la_suite_vr_efectivo_pendiente_v1:E:L';
const exito = (p) => ({
  ok: true, replayed: false, cuenta_id: p.p_cuenta_id, pedido_id: p.p_pedido_id, checkout_id: p.p_checkout_id,
  operating_day: '2026-12-13', currency_code: 'EUR', importe: 1.98, cambio: 3.02, cuenta_estado: 'CERRADA', cuenta_version: 5,
  pedido_estado: 'CERRADO', pedido_version: 9, cierre: { ok: true, cuenta_version: 5 },
  lineas: p.p_lineas.map((l) => ({ linea_id: l.linea_id, linea_version: 4, estado: 'SERVIDA', producto_id: l.producto_id, cantidad: l.cantidad, total: 1.98 }))
});
const LINEAS = [{ productoId: 'agua', cantidad: 2, nota: '' }];

await caso('1 venta normal en una sola llamada', async () => {
  let guardadoAlLlamar = null;
  const m = montar({ rpc: { abc_venta_rapida_efectivo: (p) => { guardadoAlLlamar = m.almacen.get(CLAVE); return exito(p); } } });
  const r = await m.fn(LINEAS, 5, { codigoSerie: 'TPV' });
  assert.equal(r.ok, true);
  assert.equal(m.llamadas.filter((x) => x.nombre === 'abc_venta_rapida_efectivo').length, 1);
  const p = m.llamadas.find((x) => x.nombre === 'abc_venta_rapida_efectivo').params;
  assert.ok(guardadoAlLlamar && JSON.parse(guardadoAlLlamar).operationId === p.p_operation_id, 'los identificadores se guardan ANTES de llamar');
  assert.equal(p.p_operation_id, `vr.efectivo.${p.p_cuenta_id}`);
  assert.equal(p.p_importe_recibido, 5);
  assert.deepEqual(p.p_lineas.map((l) => [l.producto_id, l.cantidad]), [['agua', 2]]);
  assert.ok(!m.almacen.has(CLAVE), 'se borran al terminar');
  assert.equal(JSON.parse(m.almacen.get('ctx')).pedidoEstado, 'CERRADO');
  assert.equal(r.cobro.cuentaEstado, 'CERRADA');
  assert.equal(r.guardada.totalServidor, 1.98);
  assert.equal(r.cobro.fiscal.qr.qr_url, 'https://qr');
  assert.deepEqual(m.marcas.slice(0, 3).map((x) => x[0]), ['marcar', 'emitir', 'desmarcar'], 'PM-1: nota antes de emitir y fuera después');
  assert.equal(m.marcas[1][3], true, 'la configuración fiscal se pidió a la vez');
});

await caso('2a servidor sin la función: se sigue por el camino de siempre', async () => {
  const m = montar({ rpc: { abc_venta_rapida_efectivo: () => { throw new Error('PGRST202 Could not find the function public.abc_venta_rapida_efectivo'); } } });
  const r = await m.fn(LINEAS, 5);
  assert.equal(r.noDisponible, true);
  assert.ok(!m.almacen.has(CLAVE));
});
await caso('2b productos con opciones: camino de siempre sin llamar', async () => {
  const m = montar({ rpc: {} });
  const r = await m.fn([{ productoId: 'agua', cantidad: 1, configuracionA04: { expectedProductVersion: 1, selecciones: [] } }], 5);
  assert.equal(r.noDisponible, true);
  assert.equal(m.llamadas.length, 0);
});
await caso('2c con una venta del camino de siempre a medias: camino de siempre', async () => {
  const m = montar({ rpc: {} });
  m.almacen.set('pendiente_a02:E:L', '{"x":1}');
  assert.equal((await m.fn(LINEAS, 5)).noDisponible, true);
});

await caso('3 respuesta perdida: el reintento con el mismo carrito usa los mismos identificadores', async () => {
  let intento = 0;
  const m = montar({ rpc: { abc_venta_rapida_efectivo: (p) => { intento++; if (intento === 1) throw new Error('operacion_a02_estado_desconocido'); return exito(p); } } });
  const r1 = await m.fn(LINEAS, 5);
  assert.equal(r1.ok, false);
  assert.equal(r1.incierto, true);
  assert.ok(m.almacen.has(CLAVE), 'se conservan los identificadores');
  const r2 = await m.fn(LINEAS, 5);
  assert.equal(r2.ok, true);
  const ops = m.llamadas.filter((x) => x.nombre === 'abc_venta_rapida_efectivo').map((x) => x.params);
  assert.equal(ops.length, 2);
  assert.equal(ops[0].p_operation_id, ops[1].p_operation_id);
  assert.equal(ops[0].p_checkout_id, ops[1].p_checkout_id);
  assert.equal(ops[0].p_lineas[0].linea_id, ops[1].p_lineas[0].linea_id);
});

await caso('4a otro carrito con un intento anterior cobrado: se avisa y no se cobra otra', async () => {
  const m = montar({ rpc: { abc_venta_rapida_efectivo: () => { throw new Error('operacion_a02_estado_desconocido'); } }, consultar: () => ({ data: { status: 'COMPLETADA' }, error: null }) });
  await m.fn(LINEAS, 5);
  const r = await m.fn([{ productoId: 'cafe', cantidad: 1 }], 5);
  assert.equal(r.ok, false);
  assert.match(r.error, /sí se cobró/);
  assert.equal(m.llamadas.filter((x) => x.nombre === 'abc_venta_rapida_efectivo').length, 1, 'no hay segunda venta');
  assert.ok(!m.almacen.has(CLAVE));
});
await caso('4b otro carrito con un intento anterior que no llegó al servidor: se cobra el nuevo', async () => {
  let intento = 0;
  const m = montar({ rpc: { abc_venta_rapida_efectivo: (p) => { intento++; if (intento === 1) throw new Error('Failed to fetch'); return exito(p); } } });
  await m.fn(LINEAS, 5);
  const r = await m.fn([{ productoId: 'cafe', cantidad: 1 }], 5);
  assert.equal(r.ok, true);
  const ops = m.llamadas.filter((x) => x.nombre === 'abc_venta_rapida_efectivo').map((x) => x.params);
  assert.notEqual(ops[0].p_operation_id, ops[1].p_operation_id);
});
await caso('4c otro carrito con un intento anterior todavía en curso: se espera', async () => {
  const m = montar({ rpc: { abc_venta_rapida_efectivo: () => { throw new Error('a02_rpc_timeout'); } }, consultar: () => ({ data: { status: 'PROCESANDO' }, error: null }) });
  await m.fn(LINEAS, 5);
  const r = await m.fn([{ productoId: 'cafe', cantidad: 1 }], 5);
  assert.match(r.error, /sin confirmar/);
  assert.ok(m.almacen.has(CLAVE));
});

await caso('5 rechazo claro: no se ha cobrado nada y se borran los identificadores', async () => {
  const m = montar({ rpc: { abc_venta_rapida_efectivo: () => { throw new Error('efectivo_insuficiente'); } } });
  const r = await m.fn(LINEAS, 1);
  assert.equal(r.ok, false);
  assert.match(r.error, /no cubre el total.*No se ha cobrado nada/);
  assert.ok(!m.almacen.has(CLAVE));
});

await caso('6 cableado de «Cobrar ahora»', async () => {
  for (const t of [fuente, espejo]) {
    const ui = t.slice(t.indexOf('  async function confirmarVentaRapida() {'), t.indexOf('  function renderVentaRapidaStatus() {'));
    assert.match(ui, /const rapidaServidor = pagoRapida === "EFECTIVO" && typeof venderRapidoEfectivoA02 === "function"/);
    assert.match(ui, /\} else if \(!rapidaServidor\?\.noDisponible\) \{\s*setErrorVenta\(/);
    assert.ok(ui.indexOf('if (!guardada) {') > ui.indexOf('const rapidaServidor') && ui.indexOf('guardada = await venderRapida(lineas, { modalidad: "BARRA" });') > ui.indexOf('if (!guardada) {'),
      'el camino de siempre solo si la venta en una llamada no aplica');
    assert.match(t, /reintentarCobroF4, reanudarEmisionesPendientesF4, venderRapidoEfectivoA02, leerEstadoCobroF4/);
    assert.match(t, /reanudarEmisionesPendientesF4 = null, venderRapidoEfectivoA02 = null,/);
  }
});

console.log(fallos === 0 ? 'PM2_VENTA_RAPIDA_EFECTIVO_UI_RUNTIME=PASS' : `PM2_VENTA_RAPIDA_EFECTIVO_UI_RUNTIME=FAIL (${fallos})`);
process.exitCode = fallos === 0 ? 0 : 1;
