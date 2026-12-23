/**
 * Contrato PGlite de supabase/migrations/20261223140000_inv08_ajuste_entre_productos.sql
 *
 *   node tests/inventario/inv08-ajuste-entre-productos-pglite-contract.mjs
 *
 * INV-08 (auditoría de Inventario, 22/12/2026): el «Ajuste entre productos» hacía dos movimientos
 * solo en el equipo y creaba un gasto; al recargar volvía el stock pero el gasto se quedaba
 * (simulación S09: stock restaurado, gasto de 2 € creado).
 * public.inv08_ajustar_entre_productos mueve los dos productos en una sola operación del servidor
 * (tipo AJUSTE_ENTRE_PRODUCTOS) y calcula la diferencia de valor con los costes del servidor:
 *   1. 5 de harina (0,80) → 10 de agua (0,20): harina 2, agua 10; valor sale 4, entra 2, diferencia -2.
 *   2. La harina sale primero del almacén y después del piso; el agua entra en el almacén.
 *   3. Repetir con la misma identidad no vuelve a mover; con otro contenido, conflicto.
 *   4. Sin bastante stock de origen: stock_insuficiente y no cambia nada (todo o nada).
 *   5. Cajero/a, local sin acceso, el mismo producto, cantidades inválidas, decimales en un producto
 *      sin decimales, local con espacios: error.
 *   6. Un producto sin coste: la diferencia no se calcula (null) y se indica.
 *   7. Comprobación previa: no se aplica dos veces. El «deshacer» quita la función; si ya hay
 *      ajustes registrados, conserva su historial y su tipo.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261223140000_inv08_ajuste_entre_productos.sql'), 'utf8');
const DESHACER = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase2/R08_deshacer_inv08_ajuste_entre_productos.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
const TIPOS = "'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE','DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL','CONSUMO_INTERNO'";
const PROP = '11111111-1111-4111-8111-111111111111', ENC = '22222222-2222-4222-8222-222222222222',
  CAJ = '33333333-3333-4333-8333-333333333333', CHU = '44444444-4444-4444-8444-444444444444';
const db = new PGlite();
const andamioSql = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  grant usage on schema private, auth to authenticated;
  create table auth.users (id uuid primary key);
  insert into auth.users values ('${PROP}'), ('${ENC}'), ('${CAJ}'), ('${CHU}');
  create table public.sim_usuario (uid uuid);
  insert into public.sim_usuario values (null);
  grant select on public.sim_usuario to authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim_usuario $$;
  create table public.sim_miembro (uid uuid, empresa text, local text, rol text);
  create function private.la_tiene_local(p_empresa text, p_local text) returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.empresa = p_empresa and m.local = p_local) $$;
  create function private.la_rol() returns text language sql stable security definer as $$
    select m.rol from public.sim_miembro m where m.uid = auth.uid() limit 1 $$;
  create function private.la_usuario_activo() returns boolean language sql stable as $$ select auth.uid() is not null $$;
  create function private.plataforma_debe_cambiar_password(p_user uuid default null) returns boolean language sql stable as $$ select false $$;
  create function private.pm07_puede_gestionar_stock() returns boolean language sql stable security definer as $$
    select coalesce(private.la_rol(), '') in ('Propietario','Encargado') $$;
  create function private.pm08_validar_operation_id(p text) returns text language plpgsql immutable as $$
    begin if p is null or p !~ '^[A-Za-z0-9:._-]{8,200}$' then raise exception 'operation_id_invalido'; end if; return p; end $$;
  create function private.pm07_validar_cantidad(p_cantidad numeric, p_fraccionable boolean, p_precision smallint) returns numeric language plpgsql immutable as $$
    begin if p_cantidad is null or p_cantidad <= 0 then raise exception 'cantidad_invalida'; end if;
      if not p_fraccionable and p_cantidad <> trunc(p_cantidad) then raise exception 'cantidad_no_entera'; end if; return p_cantidad; end $$;
  grant execute on all functions in schema private to authenticated;
  insert into public.sim_miembro values ('${PROP}','E1','L1','Propietario'), ('${PROP}','E1','L2','Propietario'),
    ('${ENC}','E1','L1','Encargado'), ('${CAJ}','E1','L1','Cajero/a'), ('${CHU}','E1','L1','Churrero/a');
  create table public.stock_espacio_activacion (empresa_id text, local_id text, estado text);
  insert into public.stock_espacio_activacion values ('E1','L2','ACTIVO');
  create table public.stock_ubicacion (empresa_id text, local_id text, producto_id text, almacen numeric(18,6) not null default 0,
    piso numeric(18,6) not null default 0, minimo numeric(18,6) not null default 0, fraccionable boolean not null default false,
    precision_cantidad smallint not null default 0, updated_at timestamptz not null default now(), local_operable boolean not null default true,
    primary key (empresa_id, local_id, producto_id), check (almacen >= 0), check (piso >= 0));
  create table public.stock_operaciones (operation_id text primary key, tipo text not null, empresa_id text not null, local_id text not null,
    producto_id text not null, payload jsonb not null, actor_user_id uuid not null references auth.users(id), ref_operation_id text,
    created_at timestamptz not null default now(), constraint stock_operaciones_tipo_check check (tipo = any (array[${TIPOS}])));
  create table public.movimientos_stock (id bigint generated always as identity primary key, operation_id text not null references public.stock_operaciones(operation_id),
    tipo text not null, empresa_id text not null, local_id text not null, producto_id text not null, delta_almacen numeric not null,
    delta_piso numeric not null, delta_total numeric not null, cantidad numeric not null constraint movimientos_stock_cantidad_check check (cantidad > 0),
    movimiento_original_id bigint references public.movimientos_stock(id), datos jsonb not null default '{}'::jsonb,
    actor_user_id uuid not null references auth.users(id), created_at timestamptz not null default now(),
    constraint pm07_delta_total_consistente check (round(delta_total, 6) = round(delta_almacen + delta_piso, 6)),
    constraint movimientos_stock_tipo_check check (tipo = any (array[${TIPOS}])));
  -- Aceite: 5 garrafas en almacén y 1 en piso. Sal: sin decimales.
  create table public.almacen_kv (empresa_id text, local_id text, key text, value jsonb, primary key (empresa_id, key));
  insert into public.almacen_kv values ('E1', null, 'productos', '[
    {"id":"HARINA","localId":"L1","nombre":"Harina","costo":0.8},
    {"id":"AGUA","localId":"L1","nombre":"Agua","costo":0.2},
    {"id":"SAL","localId":"L1","nombre":"Sal"}
  ]');
  -- Harina 3 en almacén y 4 en piso; agua 0; sal sin decimales.
  insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso, fraccionable, precision_cantidad) values
    ('E1','L1','HARINA',3,4,true,3), ('E1','L1','AGUA',0,0,true,3), ('E1','L1','SAL',2,0,false,0), ('E1','L2','HARINA',5,0,true,3), ('E1','L2','AGUA',0,0,true,3);
`;
const andamio = await exec(db, andamioSql);
check('andamio', andamio.ok, andamio.error);
const d0 = await exec(db, DESHACER);
check('7a. el «deshacer» se niega si la migración no está instalada', !d0.ok && /INV08_DESHACER:no_instalada/.test(d0.error), d0.error);
const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);
const m2 = await exec(db, MIG);
check('7b. comprobación previa: no se aplica dos veces', !m2.ok && /INV08_PREFLIGHT:ya_aplicada/.test(m2.error), m2.error);

async function ajustar(uid, op, origen, cOrigen, destino, cDestino, local = 'L1', motivo = 'Confusión en el conteo') {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await db.exec('begin; set local role authenticated;');
    const r = await db.query('select public.inv08_ajustar_entre_productos($1,$2,$3,$4,$5,$6,$7,$8) r', [op, 'E1', local, origen, cOrigen, destino, cDestino, motivo]);
    await db.exec('commit');
    return { ok: true, r: r.rows[0].r };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}
const st = async (id, local = 'L1') => (await db.query('select almacen::float a, piso::float p, (almacen+piso)::float t from public.stock_ubicacion where producto_id=$1 and local_id=$2', [id, local])).rows[0];
const foto = async () => JSON.stringify({
  s: (await db.query('select local_id, producto_id, almacen::float a, piso::float p from public.stock_ubicacion order by 1,2')).rows,
  o: (await db.query('select count(*)::int n from public.stock_operaciones')).rows[0].n,
});

// 5 y 4: errores primero
const f0 = await foto();
let r = await ajustar(CAJ, 'inv08-ajuste:A1', 'HARINA', 5, 'AGUA', 10);
check('5a. Cajero/a no puede', !r.ok && /ajuste_no_autorizado/.test(r.error), r.error);
r = await ajustar(CHU, 'inv08-ajuste:A1', 'HARINA', 5, 'AGUA', 10);
check('5b. Churrero/a tampoco', !r.ok && /ajuste_no_autorizado/.test(r.error), r.error);
r = await ajustar(PROP, 'inv08-ajuste:A1', 'HARINA', 5, 'AGUA', 10, 'L9');
check('5c. local sin acceso', !r.ok && /contexto_no_autorizado/.test(r.error), r.error);
r = await ajustar(PROP, 'inv08-ajuste:A1', 'HARINA', 5, 'HARINA', 10);
check('5d. el mismo producto', !r.ok && /producto_repetido/.test(r.error), r.error);
r = await ajustar(PROP, 'inv08-ajuste:A1', 'HARINA', 0, 'AGUA', 10);
check('5e. cantidad 0', !r.ok && /cantidad_invalida/.test(r.error), r.error);
r = await ajustar(PROP, 'inv08-ajuste:A1', 'HARINA', 1, 'SAL', 0.5);
check('5f. decimales en un producto sin decimales', !r.ok && /cantidad_no_entera/.test(r.error), r.error);
r = await ajustar(PROP, 'inv08-ajuste:A1', 'HARINA', 1, 'AGUA', 1, 'L2');
check('5g. local con stock por espacios: se indica', !r.ok && /stock_espacial_no_soportado/.test(r.error), r.error);
r = await ajustar(PROP, 'inv08-ajuste:A1', 'HARINA', 8, 'AGUA', 10);
check('4. sin bastante harina: stock_insuficiente', !r.ok && /stock_insuficiente:HARINA/.test(r.error), r.error);
check('4b. tras los errores no cambió nada', (await foto()) === f0);

// 1 y 2
r = await ajustar(PROP, 'inv08-ajuste:A1', 'HARINA', 5, 'AGUA', 10);
const h = await st('HARINA'), a = await st('AGUA');
check('1a. se registra el ajuste', r.ok && r.r?.ok === true && r.r.replayed === false, r.error || JSON.stringify(r.r));
check('2a. harina 2: sale primero del almacén (3) y después del piso (2)', h.a === 0 && h.p === 2 && h.t === 2, JSON.stringify(h));
check('2b. el agua entra en el almacén', a.a === 10 && a.p === 0, JSON.stringify(a));
check('1b. valor: sale 4 €, entra 2 €, diferencia -2 €', r.r?.valorSale === 4 && r.r?.valorEntra === 2 && r.r?.diferencia === -2, JSON.stringify(r.r));
const mv = (await db.query(`select producto_id, tipo, delta_almacen::float da, delta_piso::float dp, delta_total::float d, datos->>'rol' rol, datos->>'motivo' motivo from public.movimientos_stock where operation_id='inv08-ajuste:A1' order by producto_id`)).rows;
check('1c. dos movimientos AJUSTE_ENTRE_PRODUCTOS en la misma operación', mv.length === 2 && mv.every((m) => m.tipo === 'AJUSTE_ENTRE_PRODUCTOS' && m.motivo === 'Confusión en el conteo')
  && JSON.stringify(mv.map((m) => [m.producto_id, m.d, m.rol])) === JSON.stringify([['AGUA', 10, 'entra'], ['HARINA', -5, 'sale']]), JSON.stringify(mv));

// 3
const f1 = await foto();
r = await ajustar(PROP, 'inv08-ajuste:A1', 'HARINA', 5, 'AGUA', 10);
check('3a. repetir no vuelve a mover', r.ok && r.r.replayed === true && r.r.diferencia === -2 && (await foto()) === f1, r.error || JSON.stringify(r.r));
r = await ajustar(PROP, 'inv08-ajuste:A1', 'HARINA', 1, 'AGUA', 10);
check('3b. misma identidad con otro contenido: conflicto', !r.ok && /operation_id_conflict/.test(r.error), r.error);

// 6
r = await ajustar(ENC, 'inv08-ajuste:A2', 'SAL', 1, 'AGUA', 1);
check('6. Encargado; producto sin coste: diferencia null', r.ok && r.r.diferencia === null && r.r.costesCompletos === false, r.error || JSON.stringify(r.r));

const acl = (await db.query(`select
  has_function_privilege('anon','public.inv08_ajustar_entre_productos(text,text,text,text,numeric,text,numeric,text)','execute') a,
  has_function_privilege('authenticated','public.inv08_ajustar_entre_productos(text,text,text,text,numeric,text,numeric,text)','execute') u`)).rows[0];
check('permisos: anon no; authenticated sí', !acl.a && acl.u, JSON.stringify(acl));

// 7
const d = await exec(db, DESHACER);
const resto = (await db.query(`select to_regprocedure('public.inv08_ajustar_entre_productos(text,text,text,text,numeric,text,numeric,text)') f,
  (select count(*)::int from public.movimientos_stock where tipo = 'AJUSTE_ENTRE_PRODUCTOS') m,
  pg_get_constraintdef((select oid from pg_constraint where conname='movimientos_stock_tipo_check')) c`)).rows[0];
check('7c. con ajustes registrados, el «deshacer» quita la función y conserva el historial', d.ok && resto.f === null && resto.m === 4 && /AJUSTE_ENTRE_PRODUCTOS/.test(resto.c), d.error || JSON.stringify(resto));
const db2 = new PGlite();
await exec(db2, andamioSql);
await exec(db2, MIG);
const d2 = await exec(db2, DESHACER);
const c2 = (await db2.query(`select pg_get_constraintdef((select oid from pg_constraint where conname='movimientos_stock_tipo_check')) c, pg_get_constraintdef((select oid from pg_constraint where conname='stock_operaciones_tipo_check')) o`)).rows[0];
check('7d. sin ajustes, el «deshacer» quita también el tipo', d2.ok && !/AJUSTE_ENTRE_PRODUCTOS/.test(c2.c + c2.o) && /CONSUMO_INTERNO/.test(c2.c) && /CONSUMO_INTERNO/.test(c2.o), d2.error || JSON.stringify(c2));

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
