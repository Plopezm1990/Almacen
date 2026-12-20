/**
 * Contrato PGlite de supabase/migrations/20261213110000_c04_cocina_no_bloquea_cierre.sql
 *
 *   node tests/rediseno/c04-cocina-no-bloquea-cierre-pglite-contract.mjs
 *
 * F1-06 (resto) / F2-03 de la auditoría del TPV (13/12/2026): los avisos de cocina pendientes del local bloqueaban el
 * cierre de caja (ensayo C12, cierre provisional y definitivo) aunque nadie los procese. La migración hace que solo
 * bloqueen los efectos que no son de cocina (cobros y reembolsos con proveedor, y cualquier tipo nuevo).
 *
 * Se parte de la definición VIVA (idéntica en QA y producción, md5 8993f0aa…), guardada en
 * docs/rediseno/auditoria-tpv/ensayo-c04-cocina/. Se fija:
 *   1. ANTES: un aviso de cocina pendiente bloquea (reproduce el fallo).
 *   2. DESPUÉS: los avisos de cocina (PENDIENTE, EN_PROCESO o ERROR; los cuatro tipos) no bloquean.
 *   3. DESPUÉS: PROVIDER_COBRO, PROVIDER_REEMBOLSO y un tipo desconocido siguen bloqueando; los pagos pendientes y las
 *      ventas sin documento, también.
 *   4. Los efectos de otro local o ya resueltos no cuentan.
 *   5. La migración es idempotente, deja el md5 esperado y, ante una definición inesperada, falla sin tocar nada.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261213110000_c04_cocina_no_bloquea_cierre.sql'), 'utf8');
const VIVA = await readFile(path.join(raiz, 'docs/rediseno/auditoria-tpv/ensayo-c04-cocina/abc_c04_bloqueos_cierre.prod-y-qa-antes.sql'), 'utf8');
const MD5_ANTES = '8993f0aab5313a971d4078ac119047b0';
const MD5_DESPUES = '6204d9d44006fed2dee5bb189a1e0814';

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

const ANDAMIO = `
  create schema if not exists private;
  create table public.pagos (id serial primary key, empresa_id text, local_id text, estado text);
  create table public.efectos_pendientes (id serial primary key, empresa_id text, local_id text, tipo text, estado text);
  create table public.caja_sesiones (id uuid primary key, empresa_id text, local_id text, estado text, abierta_at timestamptz, cerrada_at timestamptz);
  create table public.checkouts (id uuid primary key, empresa_id text, local_id text, estado text, completed_at timestamptz);
  create table public.checkout_ventas (id serial primary key, checkout_id uuid, venta_fiscal_id uuid, importe_objetivo numeric);
  create table public.abc_c05_documentos_emitidos (id serial primary key, empresa_id text, local_id text, documento_origen_id text, estado text);
  create table private.abc_c07d_emision_config (empresa_id text, local_id text, estado text);
  insert into public.caja_sesiones values ('11111111-1111-1111-1111-111111111111','E','L','CIERRE_PROVISIONAL', now() - interval '2 hours', null);
`;
const SES = `'11111111-1111-1111-1111-111111111111'::uuid`;
const bloqueos = async (db) => (await db.query(`select private.abc_c04_bloqueos_cierre('E','L',${SES}) b`)).rows[0].b;
const md5 = async (db) => (await db.query(`select md5(pg_get_functiondef('private.abc_c04_bloqueos_cierre(text,text,uuid)'::regprocedure)) m`)).rows[0].m;
const limpiar = (db) => db.exec(`delete from public.efectos_pendientes; delete from public.pagos; delete from private.abc_c07d_emision_config; delete from public.checkout_ventas; delete from public.checkouts;`);
const efecto = (db, tipo, estado = 'PENDIENTE', local = 'L') => db.query(`insert into public.efectos_pendientes(empresa_id,local_id,tipo,estado) values ('E',$1,$2,$3)`, [local, tipo, estado]);

const db = new PGlite();
await db.exec(ANDAMIO);
await db.exec(VIVA);
check('0. la definición de partida en PGlite tiene el md5 vivo de QA y producción', (await md5(db)) === MD5_ANTES, await md5(db));

await efecto(db, 'KITCHEN_COMANDA');
check('1. ANTES: un aviso de cocina pendiente bloquea el cierre (el fallo)', JSON.stringify(await bloqueos(db)) === '["EFECTOS_PENDIENTES"]');
await limpiar(db);

await db.exec(MIG);
check('5a. tras la migración el md5 es el esperado', (await md5(db)) === MD5_DESPUES, await md5(db));
await db.exec(MIG);
check('5b. aplicarla otra vez no cambia nada (idempotente)', (await md5(db)) === MD5_DESPUES);

for (const tipo of ['KITCHEN_COMANDA', 'KITCHEN_COMANDA_CANCELACION', 'KITCHEN_COMANDA_CAMBIO', 'KITCHEN_COMANDA_REIMPRESION']) {
  for (const estado of ['PENDIENTE', 'EN_PROCESO', 'ERROR']) {
    await efecto(db, tipo, estado);
    check(`2. ${tipo} ${estado} no bloquea`, JSON.stringify(await bloqueos(db)) === '[]');
    await limpiar(db);
  }
}
for (const tipo of ['PROVIDER_COBRO', 'PROVIDER_REEMBOLSO', 'TIPO_NUEVO']) {
  for (const estado of ['PENDIENTE', 'EN_PROCESO', 'ERROR']) {
    await efecto(db, tipo, estado);
    check(`3. ${tipo} ${estado} sigue bloqueando`, JSON.stringify(await bloqueos(db)) === '["EFECTOS_PENDIENTES"]');
    await limpiar(db);
  }
}
await efecto(db, 'KITCHEN_COMANDA'); await efecto(db, 'PROVIDER_COBRO');
check('3b. cocina + cobro pendiente: bloquea por el cobro', JSON.stringify(await bloqueos(db)) === '["EFECTOS_PENDIENTES"]');
await limpiar(db);
await db.query(`insert into public.pagos(empresa_id,local_id,estado) values ('E','L','PENDIENTE')`);
check('3c. un pago pendiente sigue bloqueando', JSON.stringify(await bloqueos(db)) === '["PAGOS_PENDIENTES"]');
await limpiar(db);
await db.exec(`insert into private.abc_c07d_emision_config values ('E','L','ACTIVA');
  insert into public.checkouts values ('22222222-2222-2222-2222-222222222222','E','L','COMPLETADO', now() - interval '1 hour');
  insert into public.checkout_ventas(checkout_id,venta_fiscal_id,importe_objetivo) values ('22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333',5);`);
check('3d. una venta sin documento sigue bloqueando', JSON.stringify(await bloqueos(db)) === '["VENTAS_SIN_DOCUMENTO"]');
await limpiar(db);
await efecto(db, 'PROVIDER_COBRO', 'PENDIENTE', 'OTRO_LOCAL'); await efecto(db, 'PROVIDER_COBRO', 'COMPLETADO'); await efecto(db, 'PROVIDER_REEMBOLSO', 'ABANDONADO');
check('4. efectos de otro local o ya resueltos no cuentan', JSON.stringify(await bloqueos(db)) === '[]');
await limpiar(db);

// 5c: definición inesperada → falla y no toca nada.
const db2 = new PGlite();
await db2.exec(ANDAMIO);
await db2.exec(VIVA.replace("'PAGOS_PENDIENTES'::text motivo", "'PAGOS_PENDIENTES'::text  motivo"));
const antes2 = await md5(db2);
let error2 = '';
try { await db2.exec(MIG); } catch (e) { error2 = String(e.message || e); }
check('5c. con una definición inesperada la migración falla en voz alta', /definicion inesperada/.test(error2), error2.slice(0, 80));
check('5d. y no cambia la función', (await md5(db2)) === antes2);

console.log(fallos ? `C04_COCINA_NO_BLOQUEA_CONTRACT=FAIL (${fallos})` : 'C04_COCINA_NO_BLOQUEA_CONTRACT=PASS');
process.exit(fallos ? 1 : 0);
