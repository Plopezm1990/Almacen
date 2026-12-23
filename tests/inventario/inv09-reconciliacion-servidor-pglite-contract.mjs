/**
 * Contrato PGlite de supabase/migrations/20261223110000_inv09_reconciliacion_servidor.sql
 *
 *   node tests/inventario/inv09-reconciliacion-servidor-pglite-contract.mjs
 *
 * INV-09 (auditoría de Inventario, 22/12/2026): la reconciliación comparaba el stock del servidor
 * consigo mismo y siempre decía «OK, diferencia 0» (simulación S23).
 * public.inv09_reconciliar_stock(empresa, local) calcula en el servidor, producto a producto,
 * el stock frente a la suma de sus movimientos.
 *   1. Producto que cuadra: diferencia 0.
 *   2. Descuadre provocado (un movimiento sin su cambio de stock): aparece con su cantidad,
 *      separado en almacén y piso.
 *   3. Producto sin movimientos y con stock: descuadre igual a menos su stock.
 *   4. Indica si el producto tiene asiento de apertura (SALDO_INICIAL con apertura).
 *   5. Local con stock por espacios: compara los saldos por espacio con su propio libro.
 *   6. Sin acceso al local o sin usuario: error. Solo lectura: no cambia nada.
 *   7. Comprobación previa: no se aplica dos veces. El «deshacer» quita la función.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261223110000_inv09_reconciliacion_servidor.sql'), 'utf8');
const DESHACER = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase2/R09_deshacer_inv09_reconciliacion.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
const PROP = '11111111-1111-4111-8111-111111111111', CAJ = '33333333-3333-4333-8333-333333333333', AJENO = '44444444-4444-4444-8444-444444444444';
const db = new PGlite();
const andamio = await exec(db, `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  grant usage on schema private, auth to authenticated;
  create table public.sim_usuario (uid uuid);
  insert into public.sim_usuario values (null);
  grant select on public.sim_usuario to authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim_usuario $$;
  create table public.sim_miembro (uid uuid, empresa text, local text, rol text);
  create function private.la_tiene_local(p_empresa text, p_local text) returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.empresa = p_empresa and m.local = p_local) $$;
  grant execute on all functions in schema private to authenticated;
  insert into public.sim_miembro values ('${PROP}','E1','L1','Propietario'), ('${CAJ}','E1','L1','Cajero/a'), ('${PROP}','E1','L2','Propietario');
  create table public.stock_espacio_activacion (empresa_id text, local_id text, estado text);
  insert into public.stock_espacio_activacion values ('E1','L2','ACTIVO');
  create table public.stock_ubicacion (empresa_id text, local_id text, producto_id text, almacen numeric(18,6) not null default 0,
    piso numeric(18,6) not null default 0, primary key (empresa_id, local_id, producto_id));
  create table public.movimientos_stock (id bigint generated always as identity primary key, operation_id text, tipo text not null,
    empresa_id text not null, local_id text not null, producto_id text not null, delta_almacen numeric(18,6) not null,
    delta_piso numeric(18,6) not null, delta_total numeric(18,6) not null, datos jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now());
  create table public.stock_espacio_saldo (empresa_id text, local_id text, espacio_id text, producto_id text, cantidad numeric(18,6) not null);
  create table public.stock_espacio_movimientos (id bigint generated always as identity primary key, empresa_id text, local_id text,
    producto_id text, espacio_id text, delta_cantidad numeric(18,6) not null, created_at timestamptz not null default now());
  insert into public.stock_ubicacion values ('E1','L1','CUADRA',8,2), ('E1','L1','DESCUADRE',5,1), ('E1','L1','SINMOV',4,0), ('E1','L1','APERT',3,0);
  insert into public.movimientos_stock (operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,datos,created_at) values
    ('r1','RECEPCION','E1','L1','CUADRA',10,0,10,'{}','2026-12-01T10:00:00Z'),
    ('t1','TRASLADO_INTERNO','E1','L1','CUADRA',-2,2,0,'{}','2026-12-02T10:00:00Z'),
    ('r2','RECEPCION','E1','L1','DESCUADRE',5,1,6,'{}','2026-12-01T10:00:00Z'),
    ('v9','VENTA','E1','L1','DESCUADRE',0,-1,-1,'{}','2026-12-03T10:00:00Z'),
    ('a1','SALDO_INICIAL','E1','L1','APERT',3,0,3,'{"apertura":true,"origen":"APERTURA"}','2026-12-04T10:00:00Z'),
    ('x1','RECEPCION','E1','L9','CUADRA',99,0,99,'{}','2026-12-01T10:00:00Z');
  insert into public.stock_espacio_saldo values ('E1','L2','ESP-A','HARINA',6), ('E1','L2','ESP-B','HARINA',4), ('E1','L2','ESP-A','SAL',2);
  insert into public.stock_espacio_movimientos (empresa_id,local_id,producto_id,espacio_id,delta_cantidad) values
    ('E1','L2','HARINA','ESP-A',6), ('E1','L2','HARINA','ESP-B',4), ('E1','L2','SAL','ESP-A',3);
`);
check('andamio', andamio.ok, andamio.error);
const d0 = await exec(db, DESHACER);
check('7a. el «deshacer» se niega si la migración no está instalada', !d0.ok && /INV09_DESHACER:no_instalada/.test(d0.error), d0.error);
const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);
const m2 = await exec(db, MIG);
check('7b. comprobación previa: no se aplica dos veces', !m2.ok && /INV09_PREFLIGHT:ya_aplicada/.test(m2.error), m2.error);

async function rec(uid, local = 'L1') {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await db.exec('begin; set local role authenticated;');
    const r = await db.query(`select public.inv09_reconciliar_stock('E1', $1) r`, [local]);
    await db.exec('commit');
    return { ok: true, r: r.rows[0].r };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}
const foto = async () => JSON.stringify((await db.query(`select (select count(*) from public.movimientos_stock)::int m, (select sum(almacen+piso) from public.stock_ubicacion)::float s`)).rows[0]);
const f0 = await foto();

let r = await rec(PROP);
const res = r.r;
const p = (id) => res?.productos?.find((x) => x.productoId === id);
check('respuesta ok, modelo de stock por ubicación y hora del cálculo', r.ok && res.ok === true && res.modelo === 'UBICACION' && !!res.calculadoEn, r.error || JSON.stringify(res));
check('solo los productos del local (4)', res?.productos?.length === 4, JSON.stringify(res?.productos?.map((x) => x.productoId)));
check('1. CUADRA: stock 10, movimientos 10, diferencia 0', p('CUADRA')?.stock === 10 && p('CUADRA')?.movimientos === 10 && p('CUADRA')?.diferencia === 0 && p('CUADRA')?.numMovimientos === 2, JSON.stringify(p('CUADRA')));
check('2a. DESCUADRE: stock 6, movimientos 5, diferencia -1', p('DESCUADRE')?.stock === 6 && p('DESCUADRE')?.movimientos === 5 && p('DESCUADRE')?.diferencia === -1, JSON.stringify(p('DESCUADRE')));
check('2b. separado: almacén 0, piso -1', p('DESCUADRE')?.diferenciaAlmacen === 0 && p('DESCUADRE')?.diferenciaPiso === -1, JSON.stringify(p('DESCUADRE')));
check('2c. con la fecha del último movimiento', String(p('DESCUADRE')?.ultimoMovimiento || '').startsWith('2026-12-03'), JSON.stringify(p('DESCUADRE')));
check('3. SINMOV: sin movimientos, diferencia -4', p('SINMOV')?.numMovimientos === 0 && p('SINMOV')?.diferencia === -4 && p('SINMOV')?.ultimoMovimiento === null, JSON.stringify(p('SINMOV')));
check('4. APERT cuadra y se marca su asiento de apertura', p('APERT')?.diferencia === 0 && p('APERT')?.conApertura === true && p('CUADRA')?.conApertura === false, JSON.stringify([p('APERT'), p('CUADRA')]));
check('resumen: 2 descuadres de 4', res?.descuadres === 2 && res?.revisados === 4, JSON.stringify({ d: res?.descuadres, n: res?.revisados }));

r = await rec(CAJ);
check('Cajero/a con acceso al local también puede consultarla', r.ok && r.r.revisados === 4, r.error);

r = await rec(PROP, 'L2');
const e = r.r;
const pe = (id) => e?.productos?.find((x) => x.productoId === id);
check('5a. local con espacios: modelo ESPACIOS', r.ok && e.modelo === 'ESPACIOS', r.error || JSON.stringify(e));
check('5b. HARINA: saldos 10 (6+4), libro 10, cuadra', pe('HARINA')?.stock === 10 && pe('HARINA')?.movimientos === 10 && pe('HARINA')?.diferencia === 0, JSON.stringify(pe('HARINA')));
check('5c. SAL: saldo 2, libro 3, diferencia 1', pe('SAL')?.stock === 2 && pe('SAL')?.movimientos === 3 && pe('SAL')?.diferencia === 1, JSON.stringify(pe('SAL')));

r = await rec(AJENO);
check('6a. sin acceso al local: error', !r.ok && /contexto_no_autorizado/.test(r.error), r.error);
r = await rec(null);
check('6b. sin usuario: error', !r.ok && /contexto_no_autorizado/.test(r.error), r.error);
check('6c. solo lectura: no cambió nada', (await foto()) === f0);

const acl = (await db.query(`select has_function_privilege('anon','public.inv09_reconciliar_stock(text,text)','execute') a, has_function_privilege('authenticated','public.inv09_reconciliar_stock(text,text)','execute') u, (select provolatile from pg_proc where proname='inv09_reconciliar_stock') v`)).rows[0];
check('permisos: anon no; authenticated sí; función estable', acl.a === false && acl.u === true && acl.v === 's', JSON.stringify(acl));

const d = await exec(db, DESHACER);
check('7c. el «deshacer» quita la función', d.ok && (await db.query(`select to_regprocedure('public.inv09_reconciliar_stock(text,text)') f`)).rows[0].f === null, d.error);

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
