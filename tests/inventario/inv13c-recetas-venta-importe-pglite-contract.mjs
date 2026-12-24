/**
 * Contrato PGlite de supabase/migrations/20261227120000_inv13c_recetas_venta_importe.sql
 *
 *   node tests/inventario/inv13c-recetas-venta-importe-pglite-contract.mjs
 *
 * INV-13 (fase 4, entrega 4, paso 4): con el paso 3, una venta con receta baja los ingredientes, pero el
 * plato no deja ningún movimiento de venta. La pantalla saca de esos movimientos el importe de los
 * tickets, de «Resultados», del panel y del desglose de la caja, así que esas ventas no se verían.
 * Este paso hace que el plato deje su movimiento de venta, con los mismos datos que cualquier venta del
 * TPV, sin mover su stock (todo a cero). Lo que sí baja siguen siendo los ingredientes.
 *
 *   1. Comprobación previa: paso 3 instalado y sus funciones sin cambios; no se aplica dos veces.
 *   2. Barra: los ingredientes bajan como en el paso 3 y el plato deja su venta, sin mover su stock.
 *   3. La venta del plato lleva los mismos datos que una venta normal del TPV, más «conReceta».
 *   4. Un plato que el local no lleva en stock también deja su venta y se puede anular.
 *   5. Anular antes de preparar: vuelven los ingredientes y el plato deja su anulación, ligada a su venta.
 *   6. Mesa: la venta del plato se apunta al empezar a prepararlo; preparar y servir no la repiten;
 *      cancelar después de preparar apunta la merma de los ingredientes, no la del plato.
 *   7. Las ventas hechas con el paso 3 (sin venta del plato) se siguen anulando y mermando igual.
 *   8. El resumen de consumo (INV-17) no cuenta el plato.
 *   9. Permisos: las funciones siguen sin poder llamarse desde la web.
 *  10. «Deshacer»: se niega con ventas que ya llevan la venta del plato; si no, deja las funciones como en
 *      el paso 3. El «deshacer» del paso 3 se niega mientras esté este paso.
 */
import {
  leer, leerSiExiste, md5, n6, definicion, cargarFunciones, exec, montar as montarAndamio, sembrarStock, como, consumo,
  utilidades, PROP, ENC, CAJ, OTRO, PM1,
} from '../helpers/inv13-venta-andamio.mjs';

const RUTA_MIG = 'supabase/migrations/20261227120000_inv13c_recetas_venta_importe.sql';
const RUTA_DESHACER = 'supabase/production-migrations/inventario-fase4/R13c_deshacer_inv13c_recetas_venta_importe.sql';
const MIG = await leerSiExiste(RUTA_MIG);
const DESHACER = await leerSiExiste(RUTA_DESHACER);
const MIG_PASO1 = await leer('supabase/migrations/20261227100000_inv13_recetas_servidor.sql');
const MIG_PASO3 = await leer('supabase/migrations/20261227110000_inv13b_recetas_venta.sql');
const DESHACER_PASO3 = await leer('supabase/production-migrations/inventario-fase4/R13b_deshacer_inv13b_recetas_venta.sql');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle && !ok ? ' — ' + detalle : ''}`);
}

const FUNCIONES = await cargarFunciones(check);
// Las tres funciones de receta del paso 3, tal como están en QA (24/12/2026, versión 20261224154844).
const PASO3 = {
  'private.inv13_consumir_receta_linea': '965fb062cf039f6b0e04461bde68551e',
  'private.inv13_revertir_receta_linea': 'c4c8ae8da67faecc5826406c1997624a',
  'private.inv13_merma_receta_linea': 'c15530bb9fbc6815126bccd710d88a4a',
};
for (const [nombre, huella] of Object.entries(PASO3)) {
  check(`0. ${nombre} del paso 3 es la de QA`, md5(definicion(MIG_PASO3, nombre).cuerpo) === huella);
}
const montar = () => montarAndamio(FUNCIONES);

const { db, error: errorMontaje } = await montar();
check('andamio con las funciones de venta reales', !errorMontaje, errorMontaje);
await exec(db, MIG_PASO1);
await sembrarStock(db);
const { guardar, interruptor, vender, pasar, stock, op, movs, lineaStock, faltantes } = utilidades(db);
const ventaPlato = (lista) => lista.filter((m) => m.tipo === 'VENTA');
const ingredientes = (lista) => lista.filter((m) => m.tipo !== 'VENTA' && !(m.tipo === 'REVERSO' && m.producto_id === 'BOC'));
const clavesTicket = ['linea_id', 'lineaId', 'pedido_id', 'pedidoId', 'cuenta_id', 'cuentaId', 'ventaId', 'ingresoUnitario'];

// 1. Comprobación previa
let x = await exec(db, MIG || 'select 1/0');
check('1a. sin el paso 3 la migración se niega', !x.ok && /INV13C_PREFLIGHT:falta_paso3/.test(x.error), x.error);
x = await exec(db, DESHACER || 'select 1/0');
check('1b. el «deshacer» se niega si el paso 4 no está', !x.ok && /INV13C_DESHACER:no_instalada/.test(x.error), x.error);
x = await exec(db, MIG_PASO3);
check('paso 3 instalado', x.ok, x.error);

let r = await guardar(ENC, 'BOC', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 1 }, { productoId: 'JAMON', cantidad: 0.08 }, { productoId: 'TOMATE', cantidad: 0.05 }]);
check('receta del bocadillo guardada', r.ok, r.error);
r = await guardar(ENC, 'TOSTADA', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 1 }, { productoId: 'ACEITE', cantidad: 0.01 }]);
check('receta de la tostada (sin stock propio) guardada', r.ok, r.error);
r = await interruptor(true);
check('interruptor encendido', r.ok, r.error);

// 7 (antes). Una venta y una mesa preparada hechas con el paso 3, sin venta del plato
const vViejaBarra = await vender('BOC', 1);
const vViejaMesa = await vender('BOC', 1, { pedido: PM1 });
await pasar(vViejaMesa.id, 'EN_PREPARACION');
check('7a. con el paso 3 la venta no deja movimiento del plato', vViejaBarra.ok && vViejaMesa.ok
  && ventaPlato(await movs(consumo(vViejaBarra.id))).length === 0 && ventaPlato(await movs(consumo(vViejaMesa.id))).length === 0);

const m1 = await exec(db, MIG);
check('1c. se aplica la migración del paso 4', MIG !== '' && m1.ok, m1.error || 'falta ' + RUTA_MIG);
x = await exec(db, MIG || 'select 1/0');
check('1d. no se aplica dos veces', !x.ok && /INV13C_PREFLIGHT:ya_aplicada/.test(x.error), x.error);

// 2. Barra
const bocAntes = await stock('BOC');
const panAntes = await stock('PAN');
const vB = await vender('BOC', 2);
const opB = await op(consumo(vB.id));
const movB = await movs(consumo(vB.id));
const ventaB = ventaPlato(movB);
check('2a. los ingredientes bajan como en el paso 3', vB.ok && (await stock('PAN')).t === panAntes.t - 2
  && ingredientes(movB).map((m) => `${m.tipo}:${m.producto_id}:${n6(m.dt)}`).join(',') === 'CONSUMO_INTERNO:JAMON:-0.16,CONSUMO_INTERNO:PAN:-2',
  vB.error || JSON.stringify(movB));
check('2b. el plato deja un movimiento de venta, en la misma operación', ventaB.length === 1 && ventaB[0].producto_id === 'BOC'
  && opB?.tipo === 'CONSUMO_INTERNO', JSON.stringify(ventaB));
check('2c. la venta del plato no mueve su stock', ventaB.length === 1 && ventaB[0].da === 0 && ventaB[0].dp === 0 && ventaB[0].dt === 0
  && n6(ventaB[0].c) === 2 && JSON.stringify(await stock('BOC')) === JSON.stringify(bocAntes), JSON.stringify([ventaB, await stock('BOC')]));
check('2d. los movimientos de los ingredientes siguen sin datos de ticket', ingredientes(movB).length === 2
  && ingredientes(movB).every((m) => clavesTicket.every((k) => !(k in m.datos))), JSON.stringify(ingredientes(movB).map((m) => m.datos)));
check('2e. el faltante del tomate se sigue apuntando', (await faltantes(consumo(vB.id)))?.some((f) => f.producto_id === 'TOMATE' && n6(f.c) === 0.1));

// 3. Mismos datos que una venta normal del TPV
const vR = await vender('REFRESCO', 1);
const ventaNormal = ventaPlato(await movs(consumo(vR.id)))[0];
const d = ventaB[0]?.datos || {};
const faltanClaves = Object.keys(ventaNormal?.datos || {}).filter((k) => !(k in d));
check('3a. la venta del plato lleva todos los datos de una venta normal', vR.ok && ventaNormal && faltanClaves.length === 0,
  'faltan: ' + faltanClaves.join(',') + ' · ' + JSON.stringify(d));
check('3b. con el precio, el IVA y el importe de la línea', d.linea_id === vB.id && d.pedido_id && Number(d.ingresoUnitario) === 4.5
  && Number(d.precioUnitarioNeto) === 4.5 && n6(d.ivaVentaAplicado) === 10 && Number(d.baseLinea) === 4.5 && Number(d.impuestosLinea) === 0.45
  && Number(d.importeLinea) === 4.95 && n6(d.precioUnitarioConImpuesto) === 2.475 && d.modalidad === 'BARRA' && d.fechaOperacion === '2026-12-24',
  JSON.stringify(d));
check('3c. y dice que es una venta con receta', d.conReceta === true && d.origen === 'INV13_RECETA' && d.recetaVersion === 1 && d.motivo === ventaNormal?.datos?.motivo,
  JSON.stringify(d));

// 4. Plato sin stock propio
const vT = await vender('TOSTADA', 1);
const ventaT = ventaPlato(await movs(consumo(vT.id)));
check('4a. un plato que el local no lleva en stock también deja su venta', vT.ok && ventaT.length === 1 && ventaT[0].producto_id === 'TOSTADA'
  && (await stock('TOSTADA')) === null, vT.error || JSON.stringify(ventaT));
let p = await pasar(vT.id, 'CANCELADA');
const revT = await movs('abc.stock.revert.' + vT.id);
check('4b. y se puede anular: vuelven los ingredientes y el plato deja su anulación', p.ok
  && revT.some((m) => m.producto_id === 'TOSTADA' && m.tipo === 'REVERSO' && m.orig === ventaT[0].id && m.dt === 0)
  && (await lineaStock(vT.id))?.estado === 'REVERTIDA', p.error || JSON.stringify(revT));

// 5. Anular antes de preparar
const vD = await vender('BOC', 1);
const movD = await movs(consumo(vD.id));
const panD = await stock('PAN');
p = await pasar(vD.id, 'CANCELADA');
const revD = await movs('abc.stock.revert.' + vD.id);
const revPlatoD = revD.filter((m) => m.producto_id === 'BOC');
check('5a. vuelven el pan y el jamón', p.ok && (await stock('PAN')).t === panD.t + 1, p.error || JSON.stringify(await stock('PAN')));
check('5b. el plato deja una anulación ligada a su venta, sin mover stock', revPlatoD.length === 1 && revPlatoD[0].tipo === 'REVERSO'
  && revPlatoD[0].orig === ventaPlato(movD)[0]?.id && revPlatoD[0].dt === 0 && revPlatoD[0].da === 0 && revPlatoD[0].dp === 0 && n6(revPlatoD[0].c) === 1,
  JSON.stringify(revPlatoD));
check('5c. la anulación del plato lleva la línea y dice que es con receta', revPlatoD[0]?.datos?.linea_id === vD.id
  && revPlatoD[0]?.datos?.conReceta === true && revPlatoD[0]?.datos?.origen === 'INV13_RECETA', JSON.stringify(revPlatoD[0]?.datos));
check('5d. los ingredientes vuelven con su movimiento, como en el paso 3', revD.filter((m) => m.producto_id !== 'BOC').length === 2
  && revD.filter((m) => m.producto_id !== 'BOC').every((m) => clavesTicket.every((k) => !(k in m.datos))), JSON.stringify(revD));
await db.query("select private.abc_stock_revertir_linea(l, 'OTRA_VEZ') from public.pedido_lineas l where l.id = $1", [vD.id]).catch(() => {});
check('5e. anular otra vez no hace nada más', (await movs('abc.stock.revert.' + vD.id)).length === 3);

// 6. Mesa
const vM = await vender('BOC', 1, { pedido: PM1 });
check('6a. en mesa, al confirmar no hay todavía venta del plato', vM.ok && (await op(consumo(vM.id))) === null);
p = await pasar(vM.id, 'EN_PREPARACION');
const ventaM = ventaPlato(await movs(consumo(vM.id)));
check('6b. al empezar a preparar, el plato deja su venta', p.ok && ventaM.length === 1 && ventaM[0].datos.modalidad === 'MESA', p.error || JSON.stringify(ventaM));
await pasar(vM.id, 'SERVIDA');
check('6c. servir no repite la venta', ventaPlato(await movs(consumo(vM.id))).length === 1);
const vM2 = await vender('BOC', 1, { pedido: PM1 });
await pasar(vM2.id, 'EN_PREPARACION');
const panM2 = await stock('PAN');
p = await pasar(vM2.id, 'CANCELADA');
const mermaM2 = await movs('abc.stock.merma.' + vM2.id);
check('6d. cancelar después de preparar no devuelve stock', p.ok && (await stock('PAN')).t === panM2.t, p.error);
check('6e. la merma es de los ingredientes, no del plato', mermaM2.map((m) => `${m.tipo}:${m.producto_id}`).join(',') === 'MERMA_COMANDA:JAMON,MERMA_COMANDA:PAN',
  JSON.stringify(mermaM2));
check('6f. la venta del plato se queda (como en una venta normal cancelada tras preparar)', ventaPlato(await movs(consumo(vM2.id))).length === 1
  && (await lineaStock(vM2.id))?.estado === 'MERMA');

// 7. Las ventas del paso 3 se siguen anulando y mermando igual
const panV = await stock('PAN');
p = await pasar(vViejaBarra.id, 'CANCELADA');
const revVieja = await movs('abc.stock.revert.' + vViejaBarra.id);
check('7b. una venta del paso 3 se anula: vuelven los ingredientes y no hay anulación del plato', p.ok && (await stock('PAN')).t === panV.t + 1
  && revVieja.length === 2 && revVieja.every((m) => m.producto_id !== 'BOC'), p.error || JSON.stringify(revVieja));
p = await pasar(vViejaMesa.id, 'CANCELADA');
const mermaVieja = await movs('abc.stock.merma.' + vViejaMesa.id);
check('7c. una mesa del paso 3 cancelada tras preparar apunta la merma de los ingredientes', p.ok
  && mermaVieja.map((m) => m.producto_id).join(',') === 'JAMON,PAN', p.error || JSON.stringify(mermaVieja));

// 8. Resumen de consumo
const resumenBoc = async () => {
  const y = await como(db, ENC, 'select public.inv17_resumen_consumo($1,$2,30) r', ['E1', 'L1']);
  return y.ok ? n6(y.r?.productos?.BOC?.unidades || 0) : 'error: ' + y.error;
};
const b1 = await resumenBoc();
await vender('BOC', 1);
check('8a. el resumen de consumo no cuenta el plato, solo sus ingredientes', typeof b1 === 'number' && (await resumenBoc()) === b1, String(b1));

// 9. Permisos
const privadas = (await db.query(`select p.oid::regprocedure::text f, has_function_privilege('authenticated', p.oid, 'execute') a,
  has_function_privilege('anon', p.oid, 'execute') n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname = 'private' and p.proname in ('inv13_consumir_receta_linea','inv13_revertir_receta_linea','inv13_merma_receta_linea')`)).rows;
check('9a. las funciones de receta no se pueden llamar desde la web', privadas.length === 3 && privadas.every((y) => !y.a && !y.n), JSON.stringify(privadas));
check('9b. la comprobación previa fija la huella de las funciones del paso 3', Object.values(PASO3).every((h) => MIG.includes(h)));

// 10. «Deshacer»
x = await exec(db, DESHACER || 'select 1/0');
check('10a. el «deshacer» se niega si ya hay ventas con la venta del plato', !x.ok && /INV13C_DESHACER:hay_ventas_con_importe/.test(x.error), x.error);
x = await exec(db, DESHACER_PASO3);
check('10b. el «deshacer» del paso 3 se niega mientras esté el paso 4', !x.ok && /INV13B_DESHACER:paso4_instalado/.test(x.error), x.error);

const { db: db2, error: e2 } = await montar();
check('10c. segunda base para el «deshacer»', !e2, e2);
await exec(db2, MIG_PASO1);
await exec(db2, MIG_PASO3);
const huellas = async () => (await db2.query(`select p.proname, md5(p.prosrc) h from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname = 'private' and p.proname in ('inv13_consumir_receta_linea','inv13_revertir_receta_linea','inv13_merma_receta_linea')
  order by 1`)).rows.map((f) => f.proname + ':' + f.h).join(',');
const antes = await huellas();
check('10d. en la segunda base, las funciones del paso 3 son las de QA',
  antes === Object.entries(PASO3).map(([n, h]) => n.slice(8) + ':' + h).sort().join(','), antes);
await exec(db2, definicion(MIG_PASO3, 'private.inv13_merma_receta_linea').sentencia.replace('create function', 'create or replace function')
  .replace('begin', 'begin\n  -- cambiada'));
x = await exec(db2, MIG || 'select 1/0');
check('10e. si una función del paso 3 no es la esperada, la migración se niega', !x.ok && /INV13C_PREFLIGHT:funcion_distinta/.test(x.error), x.error);
await exec(db2, definicion(MIG_PASO3, 'private.inv13_merma_receta_linea').sentencia.replace('create function', 'create or replace function'));
x = await exec(db2, MIG || 'select 1/0');
check('10f. con las funciones esperadas se aplica', x.ok && (await huellas()) !== antes, x.error);
const permisos2 = (await db2.query(`select bool_or(has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')) w
  from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'private' and p.proname like 'inv13%'`)).rows[0];
check('10g. tras aplicarla, ninguna función de receta se puede llamar desde la web', permisos2.w === false, JSON.stringify(permisos2));
x = await exec(db2, DESHACER || 'select 1/0');
check('10h. sin ventas con la venta del plato, el «deshacer» se aplica', x.ok, x.error);
check('10i. las funciones vuelven a ser exactamente las del paso 3', (await huellas()) === antes, await huellas());
x = await exec(db2, DESHACER_PASO3);
check('10j. después, el «deshacer» del paso 3 funciona como antes', x.ok, x.error);

console.log(fallos === 0 ? 'INV13C_RECETAS_VENTA_IMPORTE_PGLITE=PASS' : `INV13C_RECETAS_VENTA_IMPORTE_PGLITE=FAIL (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);
