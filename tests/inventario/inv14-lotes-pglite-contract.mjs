/**
 * Contrato PGlite de supabase/migrations/20261229100000_inv14_lotes.sql
 *
 *   node tests/inventario/inv14-lotes-pglite-contract.mjs
 *
 * INV-14 (fase 4, entrega 5): el lote y la caducidad se guardaban en el albarán, pero lo que queda de cada
 * lote se estimaba en el equipo, las ventas no decían de qué lote salían y no había forma de retirar un
 * lote. Con esta migración el servidor lleva el saldo de cada lote:
 *
 *   1. Comprobación previa: no se aplica dos veces; las funciones de venta son las de QA y producción.
 *   2. Lotes ya recibidos: se crean con la misma cuenta que hacía el programa y quedan «estimado».
 *   3. Un albarán confirmado crea un lote por línea con lote o caducidad, solo si su entrada de stock
 *      existe; guardarlo otra vez no los repite; si ya no hay tanto stock, el saldo no pasa del stock.
 *   4. Cada venta resta primero del lote que caduca antes; anularla lo devuelve a los mismos lotes.
 *   5. Una merma que dice su lote resta de ese lote (clave antigua del programa o identidad del lote).
 *   6. Bloquear: solo Propietario o Encargado del local, con motivo. Las salidas se saltan el lote
 *      bloqueado; si solo queda ese, se resta igual y queda marcado. Los lotes sin fecha van al final.
 *   7. Producción, traspaso y otras salidas también restan; las entradas sin albarán no crean lote.
 *   8. Anular la entrada del albarán deja sus lotes anulados; volver a confirmarlo crea lotes nuevos.
 *   9. Buscar un lote: proveedor, fecha, recibido, lo que queda y en qué se usó, en menos de un segundo.
 *  10. Lotes del local para caja y caducidades; permisos de lectura.
 *  11. Si el reparto falla, la venta sigue y el fallo queda apuntado.
 *  12. Los lotes nunca suman más que el stock.
 *  13. Permisos: las tablas no se leen desde la web y las funciones internas no se pueden llamar.
 *  14. «Deshacer»: se niega con lotes bloqueados; si no, lo quita todo y las ventas siguen igual.
 */
import {
  leer, leerSiExiste, n6, cargarFunciones, exec, montar, sembrarStock, como, utilidades,
  PROP, ENC, CAJ, OTRO, PB2,
} from '../helpers/inv13-venta-andamio.mjs';

const RUTA_MIG = 'supabase/migrations/20261229100000_inv14_lotes.sql';
const RUTA_DESHACER = 'supabase/production-migrations/inventario-fase4/R14_deshacer_inv14_lotes.sql';
const MIG = await leerSiExiste(RUTA_MIG);
const DESHACER = await leerSiExiste(RUTA_DESHACER);
const MIG_INV03 = await leer('supabase/migrations/20261222232000_inv03_revertir_recepcion.sql');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle && !ok ? ' — ' + detalle : ''}`);
}
check('0. existe la migración', MIG.length > 0, RUTA_MIG);
check('0. existe el «deshacer»', DESHACER.length > 0, RUTA_DESHACER);

const FUNCIONES = await cargarFunciones(check);
const { db, error: errorMontaje } = await montar(FUNCIONES);
check('andamio con las funciones de venta reales', !errorMontaje, errorMontaje);
const r03 = await exec(db, MIG_INV03);
check('andamio: anular la entrada de un albarán (INV-03)', r03.ok, r03.error);
await exec(db, `create table public.albaranes_empresa (id text primary key, empresa_id text not null, local_id text not null,
  proveedor_id text, datos jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(),
  updated_at timestamptz not null default now())`);
await sembrarStock(db, [
  ['L1', 'YOGUR', 0, 0, false, 0], ['L1', 'LECHE', 0, 0, true, 3], ['L1', 'NATA', 0, 0, false, 0],
  ['L1', 'QUESO', 0, 0, false, 0], ['L1', 'HARINA', 0, 0, true, 3], ['L2', 'YOGUR', 0, 0, false, 0],
]);
const { vender, pasar, stock } = utilidades(db);

// ── Utilidades: lo que dejan en la base registrar_entrada_stock, la salida manual y demás escritores ──
let nOp = 0;
async function mover(tipo, local, producto, delta, { datos = {}, original = null, op = null, refOp = null } = {}) {
  const operacion = op || `test-${tipo}-${++nOp}`;
  await db.query(`insert into public.stock_operaciones (operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id, ref_operation_id)
    values ($1,$2,'E1',$3,'__TEST__',$6::jsonb,$4,$5) on conflict (operation_id) do nothing`,
  [operacion, tipo, local, PROP, refOp, JSON.stringify(tipo === 'RECEPCION' ? { modo: 'RECEPCION', empresaId: 'E1', localId: local } : {})]);
  await db.query(`update public.stock_ubicacion set almacen = almacen + $3::numeric where empresa_id='E1' and local_id=$1 and producto_id=$2`, [local, producto, delta]);
  const r = await db.query(`insert into public.movimientos_stock (operation_id, tipo, empresa_id, local_id, producto_id, delta_almacen, delta_piso,
    delta_total, cantidad, movimiento_original_id, datos, actor_user_id) values ($1,$2,'E1',$3,$4,$5::numeric,0,$5::numeric,abs($5::numeric),$6,$7::jsonb,$8) returning id::int`,
  [operacion, tipo, local, producto, delta, original, JSON.stringify(datos), PROP]);
  return { op: operacion, id: r.rows[0].id };
}
// Confirmar un albarán como hace el programa: primero la entrada de stock, después el albarán.
const opRecepcion = (id, revision = 0) => (revision > 0 ? `pm10-recepcion-albaran:${id}:r${revision}` : `pm10-recepcion-albaran:${id}`);
async function recibir(id, lineas, { local = 'L1', revision = 0 } = {}) {
  const op = opRecepcion(id, revision);
  const porProducto = new Map();
  for (const l of lineas) porProducto.set(l.productoId, (porProducto.get(l.productoId) || 0) + l.unidadesEntradas);
  for (const [p, c] of porProducto) {
    await mover('RECEPCION', local, p, c, { op, datos: { origen: 'albaran', version: 1, documentoId: id, documentoNumero: 'N-' + id } });
  }
  return op;
}
async function guardarAlbaran(id, lineas, { local = 'L1', estado = 'confirmado', proveedor = 'P1', numero = 'ALB-' + id, fecha = '2026-12-01', extra = {} } = {}) {
  const datos = { id, numero, fecha, estado, proveedorId: proveedor, localId: local, empresaId: 'E1', lineas, ...extra };
  await db.query(`insert into public.albaranes_empresa (id, empresa_id, local_id, proveedor_id, datos) values ($1,'E1',$2,$3,$4::jsonb)
    on conflict (id) do update set datos = excluded.datos, updated_at = now()`, [id, local, proveedor, JSON.stringify(datos)]);
}
const linea = (productoId, unidadesEntradas, lote = '', caducidad = '', descripcion = productoId) =>
  ({ productoId, descripcion, codigoProveedor: '', cantidad: unidadesEntradas, unidadesEntradas, lote, caducidad });

const lotes = async (producto, local = 'L1') => {
  try {
    return (await db.query(`select id::text, lote, caducidad::text cad, saldo::float s, cantidad_inicial::float ini, estimado, bloqueado, anulado,
      clave_cliente clave, albaran_id alb from public.inv14_lotes where empresa_id='E1' and local_id=$1 and producto_id=$2
      order by caducidad nulls last, lote, created_at`, [local, producto])).rows;
  } catch { return []; }
};
const lote = async (producto, codigo, local = 'L1') => (await lotes(producto, local)).filter((x) => x.lote === codigo && !x.anulado)[0] || null;
const saldos = async (producto, local = 'L1') => Object.fromEntries((await lotes(producto, local)).filter((x) => !x.anulado).map((x) => [x.lote, n6(x.s)]));

// ── 2. Lotes ya recibidos (antes de la migración) ──
// NATA: albarán V1 con dos lotes; una merma de 1 del lote N-1 con la clave del programa; ventas sin lote.
await recibir('V1', [linea('NATA', 6, 'N-1', '2027-02-01', 'Nata 1L'), linea('NATA', 4, 'N-2', '2027-01-15', 'Nata 1L')]);
await guardarAlbaran('V1', [linea('NATA', 6, 'N-1', '2027-02-01', 'Nata 1L'), linea('NATA', 4, 'N-2', '2027-01-15', 'Nata 1L')]);
await mover('SALIDA_MANUAL', 'L1', 'NATA', -1, { datos: { motivo: 'Merma / caducidad', loteId: 'V1-0-Nata 1L' } });
await mover('VENTA', 'L1', 'NATA', -3);
// Un borrador con lote y un albarán sin lote ni caducidad no crean lotes.
await guardarAlbaran('V2', [linea('NATA', 2, 'N-9', '2027-03-01')], { estado: 'borrador' });
await recibir('V3', [linea('LECHE', 2)]);
await guardarAlbaran('V3', [linea('LECHE', 2)]);

const m1 = MIG ? await exec(db, MIG) : { ok: false, error: 'falta la migración' };
check('1. se aplica la migración', m1.ok, m1.error);
if (!m1.ok) { console.log(`\n${fallos} comprobación(es) fallida(s)`); process.exit(1); }
const m2 = await exec(db, MIG);
check('1. aplicarla dos veces falla en la comprobación previa', !m2.ok && /INV14_PREFLIGHT/.test(m2.error), m2.error);

let nata = await lotes('NATA');
check('2a. lotes ya recibidos: N-1 y N-2, marcados «estimado»', nata.length === 2 && nata.every((x) => x.estimado === true && !x.anulado), JSON.stringify(nata));
// Cuenta del programa: N-1 = 6 - 1 (merma) = 5; N-2 = 4; suman 9 y hay 6: los 3 de más salen del que caduca antes (N-2).
check('2b. saldo estimado con la cuenta del programa (N-2: 1, N-1: 5)', JSON.stringify(await saldos('NATA')) === JSON.stringify({ 'N-2': 1, 'N-1': 5 }), JSON.stringify(await saldos('NATA')));
check('2c. ni el borrador ni la línea sin lote ni caducidad crean lotes', (await lotes('LECHE')).length === 0 && !nata.some((x) => x.lote === 'N-9'));
check('2d. guardan la clave del programa', nata.some((x) => x.clave === 'V1-0-Nata 1L') && nata.some((x) => x.clave === 'V1-1-Nata 1L'), JSON.stringify(nata.map((x) => x.clave)));

// ── 3. Albarán confirmado nuevo ──
await recibir('A1', [linea('YOGUR', 10, 'L-A', '2027-01-10'), linea('YOGUR', 5, 'L-B', '2027-01-05'), linea('LECHE', 4)]);
await guardarAlbaran('A1', [linea('YOGUR', 10, 'L-A', '2027-01-10'), linea('YOGUR', 5, 'L-B', '2027-01-05'), linea('LECHE', 4)], { numero: 'ALB-0001', fecha: '2026-12-20' });
let yog = await lotes('YOGUR');
check('3a. un lote por línea con lote o caducidad', yog.length === 2 && JSON.stringify(await saldos('YOGUR')) === JSON.stringify({ 'L-B': 5, 'L-A': 10 }), JSON.stringify(yog));
check('3b. los lotes nuevos no son «estimado»', yog.every((x) => x.estimado === false && x.ini === x.s));
await guardarAlbaran('A1', [linea('YOGUR', 10, 'L-A', '2027-01-10'), linea('YOGUR', 5, 'L-B', '2027-01-05'), linea('LECHE', 4)], { numero: 'ALB-0001', fecha: '2026-12-20', extra: { pagada: true } });
check('3c. guardar el albarán otra vez no repite los lotes', (await lotes('YOGUR')).length === 2);
// Albarán que llega confirmado antes que su entrada de stock: el lote se crea cuando llega la entrada.
await guardarAlbaran('A0', [linea('HARINA', 2.5, 'H-1', '2027-06-01')]);
check('3d. sin entrada de stock no hay lote', (await lotes('HARINA')).length === 0);
await recibir('A0', [linea('HARINA', 2.5, 'H-1', '2027-06-01')]);
check('3e. al llegar la entrada se crea el lote (con decimales)', JSON.stringify(await saldos('HARINA')) === JSON.stringify({ 'H-1': 2.5 }), JSON.stringify(await saldos('HARINA')));
// Si ya se vendió parte antes de que llegue el albarán, el saldo no pasa del stock.
await recibir('A4', [linea('QUESO', 5, 'Q-1', '2027-01-20')]);
await mover('VENTA', 'L1', 'QUESO', -3);
await guardarAlbaran('A4', [linea('QUESO', 5, 'Q-1', '2027-01-20')]);
const q1 = await lote('QUESO', 'Q-1');
check('3f. el saldo no pasa del stock (recibido 5, quedan 2)', q1 && q1.ini === 5 && q1.s === 2, JSON.stringify(q1));

// ── 4. Ventas: primero el que caduca antes; anular devuelve a los mismos lotes ──
let v = await vender('YOGUR', 3);
check('4a. venta de 3: sale de L-B, que caduca antes', v.ok && JSON.stringify(await saldos('YOGUR')) === JSON.stringify({ 'L-B': 2, 'L-A': 10 }), v.error || JSON.stringify(await saldos('YOGUR')));
const v4 = await vender('YOGUR', 4);
check('4b. venta de 4: 2 de L-B y 2 de L-A', v4.ok && JSON.stringify(await saldos('YOGUR')) === JSON.stringify({ 'L-B': 0, 'L-A': 8 }), JSON.stringify(await saldos('YOGUR')));
let p = await pasar(v4.id, 'CANCELADA');
check('4c. anular esa venta devuelve 2 a L-B y 2 a L-A', p.ok && JSON.stringify(await saldos('YOGUR')) === JSON.stringify({ 'L-B': 2, 'L-A': 10 }), p.error || JSON.stringify(await saldos('YOGUR')));

// ── 5. Merma de un lote concreto ──
const la = await lote('YOGUR', 'L-A');
await mover('SALIDA_MANUAL', 'L1', 'YOGUR', -1, { datos: { motivo: 'Merma / caducidad', loteId: la.clave } });
check('5a. merma con la clave del programa: sale de L-A aunque L-B caduque antes', JSON.stringify(await saldos('YOGUR')) === JSON.stringify({ 'L-B': 2, 'L-A': 9 }), JSON.stringify(await saldos('YOGUR')));
await mover('SALIDA_MANUAL', 'L1', 'YOGUR', -1, { datos: { motivo: 'Merma / caducidad', loteId: la.id } });
check('5b. merma con la identidad del lote: sale de L-A', JSON.stringify(await saldos('YOGUR')) === JSON.stringify({ 'L-B': 2, 'L-A': 8 }), JSON.stringify(await saldos('YOGUR')));

// ── 6. Bloquear ──
const lb = await lote('YOGUR', 'L-B');
const bloquear = (uid, id, si, motivo, local = 'L1') => como(db, uid, 'select public.inv14_bloquear_lote($1,$2,$3::uuid,$4,$5) r', ['E1', local, id, si, motivo]);
let b = await bloquear(CAJ, lb.id, true, 'Retirada del proveedor');
check('6a. Cajero/a no puede bloquear', !b.ok && /no_autorizado/.test(b.error), b.error || JSON.stringify(b.r));
b = await bloquear(OTRO, lb.id, true, 'Retirada del proveedor');
check('6b. un Encargado de otro local no puede', !b.ok && /no_autorizado/.test(b.error), b.error || JSON.stringify(b.r));
b = await bloquear(ENC, lb.id, true, '   ');
check('6c. sin motivo no se bloquea', !b.ok && /motivo_requerido/.test(b.error), b.error || JSON.stringify(b.r));
b = await bloquear(ENC, '00000000-0000-4000-8000-000000000999', true, 'x');
check('6d. lote inexistente', !b.ok && /lote_no_encontrado/.test(b.error), b.error || JSON.stringify(b.r));
b = await bloquear(ENC, lb.id, true, 'Retirada del proveedor');
check('6e. Encargado del local bloquea con motivo', b.ok && b.r?.ok === true && b.r.lote?.bloqueado === true && b.r.lote?.bloqueoMotivo === 'Retirada del proveedor', b.error || JSON.stringify(b.r));
v = await vender('YOGUR', 2);
check('6f. la venta se salta el lote bloqueado', v.ok && JSON.stringify(await saldos('YOGUR')) === JSON.stringify({ 'L-B': 2, 'L-A': 6 }), JSON.stringify(await saldos('YOGUR')));
v = await vender('YOGUR', 7);
check('6g. si solo queda el bloqueado, la venta sigue y resta de él', v.ok && JSON.stringify(await saldos('YOGUR')) === JSON.stringify({ 'L-B': 1, 'L-A': 0 }), v.error || JSON.stringify(await saldos('YOGUR')));
const marcados = (await db.query(`select c.cantidad::float c from public.inv14_lote_consumos c where c.lote_id = $1::uuid and c.bloqueado`, [lb.id])).rows;
check('6h. lo que salió del lote bloqueado queda marcado', marcados.length === 1 && marcados[0].c === 1, JSON.stringify(marcados));
// Un lote sin fecha va después de los que tienen fecha.
await recibir('A2', [linea('YOGUR', 4, 'L-C', '')]);
await guardarAlbaran('A2', [linea('YOGUR', 4, 'L-C', '')], { proveedor: 'P2', numero: 'ALB-0002' });
v = await vender('YOGUR', 1);
check('6i. con L-B bloqueado, sale de L-C (sin fecha)', v.ok && JSON.stringify(await saldos('YOGUR')) === JSON.stringify({ 'L-B': 1, 'L-A': 0, 'L-C': 3 }), JSON.stringify(await saldos('YOGUR')));
b = await bloquear(PROP, lb.id, false, '');
check('6j. desbloquear (sin motivo) lo deja libre', b.ok && b.r?.lote?.bloqueado === false, b.error || JSON.stringify(b.r));
v = await vender('YOGUR', 1);
check('6k. desbloqueado, sale de L-B antes que del lote sin fecha', v.ok && JSON.stringify(await saldos('YOGUR')) === JSON.stringify({ 'L-B': 0, 'L-A': 0, 'L-C': 3 }), JSON.stringify(await saldos('YOGUR')));

// ── 7. Otras salidas y entradas ──
await mover('PRODUCCION', 'L1', 'YOGUR', -1);
check('7a. producción resta del lote', JSON.stringify(await saldos('YOGUR')) === JSON.stringify({ 'L-B': 0, 'L-A': 0, 'L-C': 2 }), JSON.stringify(await saldos('YOGUR')));
await mover('TRASLADO_ENTRE_LOCALES', 'L1', 'YOGUR', -1);
await mover('TRASLADO_ENTRE_LOCALES', 'L2', 'YOGUR', 1);
check('7b. el traspaso resta en origen y el destino no recibe lote', JSON.stringify(await saldos('YOGUR')) === JSON.stringify({ 'L-B': 0, 'L-A': 0, 'L-C': 1 }) && (await lotes('YOGUR', 'L2')).length === 0, JSON.stringify(await saldos('YOGUR')));
const dev = await mover('DEVOLUCION_CLIENTE', 'L1', 'YOGUR', 2);
check('7c. una devolución de cliente no crea saldo de lote', JSON.stringify(await saldos('YOGUR')) === JSON.stringify({ 'L-B': 0, 'L-A': 0, 'L-C': 1 }));
await mover('REVERSO', 'L1', 'YOGUR', -2, { original: dev.id });
check('7d. anular esa devolución es una salida: resta del lote', JSON.stringify(await saldos('YOGUR')) === JSON.stringify({ 'L-B': 0, 'L-A': 0, 'L-C': 0 }), JSON.stringify(await saldos('YOGUR')));
const ventaNata = await mover('VENTA', 'L1', 'NATA', -2);
check('7e. lotes ya recibidos también se restan (N-2 primero)', JSON.stringify(await saldos('NATA')) === JSON.stringify({ 'N-2': 0, 'N-1': 4 }), JSON.stringify(await saldos('NATA')));
await mover('REVERSO', 'L1', 'NATA', 2, { original: ventaNata.id });
check('7f. anular una venta que no pasó por la caja también devuelve', JSON.stringify(await saldos('NATA')) === JSON.stringify({ 'N-2': 1, 'N-1': 5 }), JSON.stringify(await saldos('NATA')));

// ── 8. Anular la entrada del albarán ──
await recibir('A3', [linea('QUESO', 3, 'Q-2', '2027-02-10')]);
await guardarAlbaran('A3', [linea('QUESO', 3, 'Q-2', '2027-02-10')]);
check('8a. lote Q-2 creado', (await lote('QUESO', 'Q-2'))?.s === 3);
const anula = await como(db, PROP, 'select public.inv03_revertir_recepcion_stock($1,$2,$3) r', ['inv03-anular:A3:1', opRecepcion('A3'), 'Error de cantidad']);
check('8b. se anula la entrada del albarán (INV-03)', anula.ok, anula.error);
const q2 = (await lotes('QUESO')).filter((x) => x.lote === 'Q-2');
check('8c. su lote queda anulado con saldo 0', q2.length === 1 && q2[0].anulado === true && q2[0].s === 0, JSON.stringify(q2));
check('8d. el otro lote del producto no cambia', (await lote('QUESO', 'Q-1'))?.s === 2);
await recibir('A3', [linea('QUESO', 3, 'Q-2', '2027-02-10')], { revision: 1 });
await guardarAlbaran('A3', [linea('QUESO', 3, 'Q-2', '2027-02-10')], { extra: { revisionRecepcion: 1 } });
const q2b = (await lotes('QUESO')).filter((x) => x.lote === 'Q-2');
check('8e. volver a confirmarlo crea un lote nuevo con su saldo', q2b.length === 2 && q2b.filter((x) => !x.anulado).length === 1 && q2b.find((x) => !x.anulado).s === 3, JSON.stringify(q2b));

// ── 9. Buscar un lote ──
const buscar = (uid, texto, local = 'L1') => como(db, uid, 'select public.inv14_buscar_lote($1,$2,$3) r', ['E1', local, texto]);
const t0 = Date.now();
let s = await buscar(CAJ, 'l-b');
const ms = Date.now() - t0;
const fichaB = s.r?.lotes?.[0];
check('9a. buscar «l-b» (sin distinguir mayúsculas) encuentra el lote', s.ok && s.r?.ok === true && s.r.lotes.length === 1 && fichaB.lote === 'L-B', s.error || JSON.stringify(s.r));
check('9b. dice producto, proveedor, albarán, fecha, recibido y lo que queda',
  fichaB && fichaB.productoId === 'YOGUR' && fichaB.proveedorId === 'P1' && fichaB.albaranNumero === 'ALB-0001' && fichaB.fechaRecepcion === '2026-12-20'
  && fichaB.caducidad === '2027-01-05' && n6(fichaB.recibido) === 5 && n6(fichaB.saldo) === 0 && fichaB.bloqueado === false && fichaB.estimado === false, JSON.stringify(fichaB));
const destinoVentas = (fichaB?.destinos || []).find((d) => d.tipo === 'VENTA');
// L-B: 3 (venta) + 2 (venta anulada, no cuenta) + 1 (estando bloqueado) + 1 = 5.
check('9c. en qué se usó: 5 en ventas, sin contar la venta anulada', destinoVentas && n6(destinoVentas.cantidad) === 5, JSON.stringify(fichaB?.destinos));
check('9d. cada movimiento con fecha, tipo, cantidad y si estaba bloqueado',
  Array.isArray(fichaB?.movimientos) && fichaB.movimientos.length >= 5 && fichaB.movimientos.every((m) => m.fecha && m.tipo && m.operationId)
  && fichaB.movimientos.some((m) => m.bloqueado === true) && fichaB.movimientos.some((m) => n6(m.cantidad) < 0), JSON.stringify(fichaB?.movimientos));
check('9e. responde en menos de un segundo', ms < 1000, `${ms} ms`);
s = await buscar(ENC, 'ALB-0001');
check('9f. buscar por número de albarán da sus dos lotes', s.ok && s.r?.lotes?.length === 2, s.error || JSON.stringify(s.r));
const fichaA = s.r?.lotes?.find((x) => x.lote === 'L-A');
const destinosA = Object.fromEntries((fichaA?.destinos || []).map((d) => [d.tipo, n6(d.cantidad)]));
check('9g. L-A: 8 en ventas y 2 en mermas', destinosA.VENTA === 8 && destinosA.SALIDA_MANUAL === 2, JSON.stringify(fichaA?.destinos));
s = await buscar(PROP, 'Q-2');
check('9h. el lote anulado también sale, marcado', s.ok && s.r?.lotes?.length === 2 && s.r.lotes.some((x) => x.anulado === true), s.error || JSON.stringify(s.r));
s = await buscar(OTRO, 'L-B');
check('9i. sin acceso al local no se busca', !s.ok && /contexto_no_autorizado/.test(s.error), s.error || JSON.stringify(s.r));
s = await buscar(CAJ, '  ');
check('9j. sin texto: error claro', !s.ok && /texto_requerido/.test(s.error), s.error || JSON.stringify(s.r));
s = await buscar(PROP, 'L-B', 'L2');
check('9k. cada local ve solo sus lotes', s.ok && s.r?.lotes?.length === 0, s.error || JSON.stringify(s.r));

// ── 10. Lotes del local (caja y caducidades) ──
await bloquear(ENC, (await lote('NATA', 'N-1')).id, true, 'Envase dañado');
const delLocal = (uid, local = 'L1') => como(db, uid, 'select public.inv14_lotes_local($1,$2) r', ['E1', local]);
let ll = await delLocal(CAJ);
const porLote = Object.fromEntries((ll.r?.lotes || []).map((x) => [x.lote, x]));
check('10a. Cajero/a lee los lotes del local (para el aviso en caja)', ll.ok && ll.r?.ok === true && Array.isArray(ll.r.lotes), ll.error);
check('10b. salen los que tienen saldo, con su bloqueo', porLote['N-1']?.bloqueado === true && porLote['N-1']?.bloqueoMotivo === 'Envase dañado' && n6(porLote['N-1']?.saldo) === 5 && porLote['N-1']?.productoId === 'NATA', JSON.stringify(porLote['N-1']));
check('10c. no salen los gastados ni los anulados', !porLote['L-A'] && !porLote['L-B'] && (ll.r?.lotes || []).filter((x) => x.lote === 'Q-2').length === 1, JSON.stringify(Object.keys(porLote)));
check('10d. llevan la clave para las mermas por lote y si es estimado', porLote['N-1']?.estimado === true && typeof porLote['N-1']?.id === 'string' && porLote['N-1']?.clave === 'V1-0-Nata 1L', JSON.stringify(porLote['N-1']));
ll = await delLocal(OTRO);
check('10e. sin acceso al local no se leen', !ll.ok && /contexto_no_autorizado/.test(ll.error), ll.error);
ll = await como(db, null, 'select public.inv14_lotes_local($1,$2) r', ['E1', 'L1'], 'anon');
check('10f. sin sesión no se leen', !ll.ok, JSON.stringify(ll.r));

// ── 11. Si el reparto falla, la venta sigue ──
await db.exec(`alter table public.inv14_lote_consumos add constraint test_falla check (cantidad > 1000000) not valid`);
const antes = await stock('NATA');
v = await vender('NATA', 1);
const despues = await stock('NATA');
const errores = (await db.query(`select count(*)::int n from private.inv14_errores`)).rows[0]?.n;
check('11a. con el reparto roto, la venta se apunta y el stock baja', v.ok && despues.t === antes.t - 1, v.error || JSON.stringify({ antes, despues }));
check('11b. el fallo queda apuntado', errores >= 1, String(errores));
await db.exec(`alter table public.inv14_lote_consumos drop constraint test_falla`);
check('11c. mientras tanto los lotes suman más que el stock (6 y 5)', JSON.stringify(await saldos('NATA')) === JSON.stringify({ 'N-2': 1, 'N-1': 5 }) && (await stock('NATA')).t === 5);
v = await vender('NATA', 1);
// La venta sale de N-2 (N-1 está bloqueado); quedan 4 en stock y 5 en lotes: lo de más sale de N-1.
check('11d. la siguiente salida deja los lotes en lo que hay en stock', v.ok && JSON.stringify(await saldos('NATA')) === JSON.stringify({ 'N-2': 0, 'N-1': 4 }) && (await stock('NATA')).t === 4, JSON.stringify(await saldos('NATA')));
const ajuste = (await db.query(`select c.tipo, c.cantidad::float c from public.inv14_lote_consumos c join public.inv14_lotes l on l.id = c.lote_id
  where l.lote = 'N-1' and c.tipo = 'AJUSTE_STOCK'`)).rows;
check('11e. ese ajuste queda apuntado en el lote', ajuste.length === 1 && ajuste[0].c === 1, JSON.stringify(ajuste));

// ── 12. Los lotes nunca suman más que el stock ──
const exceso = (await db.query(`select l.producto_id, sum(l.saldo)::float lotes, (s.almacen + s.piso)::float stock
  from public.inv14_lotes l join public.stock_ubicacion s using (empresa_id, local_id, producto_id)
  where not l.anulado group by l.producto_id, s.almacen, s.piso having sum(l.saldo) > s.almacen + s.piso`)).rows;
check('12. ningún producto tiene más en lotes que en stock', exceso.length === 0, JSON.stringify(exceso));

// ── 13. Permisos ──
for (const tabla of ['public.inv14_lotes', 'public.inv14_lote_consumos']) {
  const r = await como(db, PROP, `select count(*) from ${tabla}`);
  check(`13. ${tabla} no se lee directamente desde la web`, !r.ok, JSON.stringify(r.r));
}
const internas = (await db.query(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='private' and p.proname like 'inv14%'`)).rows.map((x) => x.f);
check('13. hay funciones internas de lotes', internas.length >= 2, JSON.stringify(internas));
for (const f of internas) {
  const r = await db.query(`select has_function_privilege('authenticated', $1, 'execute') a, has_function_privilege('anon', $1, 'execute') b`, [f]);
  check(`13. ${f} no se puede llamar desde la web`, !r.rows[0].a && !r.rows[0].b);
}
for (const f of ['public.inv14_buscar_lote(text,text,text)', 'public.inv14_lotes_local(text,text)', 'public.inv14_bloquear_lote(text,text,uuid,boolean,text)']) {
  const r = await db.query(`select has_function_privilege('anon', $1, 'execute') a, has_function_privilege('authenticated', $1, 'execute') b`, [f]);
  check(`13. ${f}: solo con sesión`, !r.rows[0].a && r.rows[0].b);
}

// ── 14. «Deshacer» ──
let d = await exec(db, DESHACER);
check('14a. el «deshacer» se niega mientras haya lotes bloqueados', !d.ok && /INV14_DESHACER/.test(d.error), d.error);
check('14b. y no quita nada', (await lotes('NATA')).length === 2);
await bloquear(ENC, (await lote('NATA', 'N-1')).id, false, '');
d = await exec(db, DESHACER);
check('14c. sin lotes bloqueados, se deshace', d.ok, d.error);
const quedan = (await db.query(`select (select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname like 'inv14%') f,
  (select count(*)::int from pg_class where relname like 'inv14%') t, (select count(*)::int from pg_trigger where tgname like 'inv14%') g`)).rows[0];
check('14d. no quedan tablas, funciones ni disparadores de lotes', quedan.f === 0 && quedan.t === 0 && quedan.g === 0, JSON.stringify(quedan));
const st0 = await stock('YOGUR', 'L2');
v = await vender('YOGUR', 1, { pedido: PB2, local: 'L2' });
check('14e. después de deshacer, las ventas siguen igual', v.ok && (await stock('YOGUR', 'L2')).t === st0.t - 1, v.error);
const m3 = await exec(db, MIG);
check('14f. se puede volver a aplicar', m3.ok, m3.error);
check('14g. y vuelve a crear los lotes como «estimado»', (await lotes('YOGUR')).filter((x) => !x.anulado).length >= 3 && (await lotes('YOGUR')).every((x) => x.estimado), JSON.stringify(await lotes('YOGUR')));

console.log(fallos ? `\n${fallos} comprobación(es) fallida(s)` : '\nTodo en verde');
process.exit(fallos ? 1 : 0);
