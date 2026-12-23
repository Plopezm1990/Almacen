/**
 * Contrato PGlite de supabase/migrations/20261223100000_inv10_saldo_inicial.sql
 *
 *   node tests/inventario/inv10-saldo-inicial-pglite-contract.mjs
 *
 * INV-10 (auditoría de Inventario, 22/12/2026): el stock con el que nace un producto se escribía
 * directamente, sin movimiento (simulación S22: movimientos 0, stock 6), y el historial nunca
 * cuadraba con la cifra.
 *   1. Al crear la fila de stock de un producto con existencias, queda un movimiento SALDO_INICIAL
 *      con lo de almacén y lo de piso; la suma de movimientos coincide con el stock.
 *   2. Sin existencias (0/0), sin usuario o si la fila ya existía: no se añade nada.
 *   3. public.inv10_registrar_apertura(empresa, local): para cada producto del local cuyo stock no
 *      cuadra con sus movimientos, un movimiento SALDO_INICIAL marcado como apertura con la diferencia
 *      (positiva o negativa). No cambia el stock. Repetir no añade nada.
 *   4. Cajero/a, local sin acceso o local con stock por espacios: error y no cambia nada.
 *   5. Comprobación previa: no se aplica dos veces.
 *   6. El «deshacer» quita los movimientos SALDO_INICIAL, el disparador y la función, y deja los
 *      tipos como estaban; se niega si la migración no está instalada.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261223100000_inv10_saldo_inicial.sql'), 'utf8');
const DESHACER = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase2/R10_deshacer_inv10_saldo_inicial.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
const TIPOS = "'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE','DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION'";
const PROP = '11111111-1111-4111-8111-111111111111', CAJ = '33333333-3333-4333-8333-333333333333';
const db = new PGlite();
const andamio = await exec(db, `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  grant usage on schema private, auth to authenticated;
  create table auth.users (id uuid primary key);
  insert into auth.users values ('${PROP}'), ('${CAJ}');
  create table public.sim_usuario (uid uuid);
  insert into public.sim_usuario values (null);
  grant select on public.sim_usuario to authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim_usuario $$;
  create table public.sim_miembro (uid uuid, empresa text, local text, rol text);
  create function private.la_tiene_local(p_empresa text, p_local text) returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.empresa = p_empresa and m.local = p_local) $$;
  create function private.pm07_puede_gestionar_stock() returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.rol in ('Propietario','Encargado')) $$;
  grant execute on all functions in schema private to authenticated;
  insert into public.sim_miembro values ('${PROP}','E1','L1','Propietario'), ('${CAJ}','E1','L1','Cajero/a'), ('${PROP}','E1','L2','Propietario');
  create table public.stock_espacio_activacion (empresa_id text, local_id text, estado text);
  insert into public.stock_espacio_activacion values ('E1','L2','ACTIVO');
  create table public.stock_ubicacion (empresa_id text, local_id text, producto_id text, almacen numeric(18,6) not null default 0,
    piso numeric(18,6) not null default 0, minimo numeric(18,6) not null default 0, fraccionable boolean not null default false,
    precision_cantidad smallint not null default 0, updated_at timestamptz not null default now(), local_operable boolean not null default true,
    unidad text not null default 'ud', primary key (empresa_id, local_id, producto_id), check (almacen >= 0), check (piso >= 0));
  create table public.stock_operaciones (operation_id text primary key, tipo text not null, empresa_id text not null, local_id text not null,
    producto_id text not null, payload jsonb not null, actor_user_id uuid not null references auth.users(id), ref_operation_id text,
    created_at timestamptz not null default now(), constraint stock_operaciones_tipo_check check (tipo = any (array[${TIPOS}])));
  create table public.movimientos_stock (id bigint generated always as identity primary key, operation_id text not null references public.stock_operaciones(operation_id),
    tipo text not null, empresa_id text not null, local_id text not null, producto_id text not null, delta_almacen numeric(18,6) not null,
    delta_piso numeric(18,6) not null, delta_total numeric(18,6) not null, cantidad numeric(18,6) not null constraint movimientos_stock_cantidad_check check (cantidad > 0),
    movimiento_original_id bigint references public.movimientos_stock(id), datos jsonb not null default '{}'::jsonb,
    actor_user_id uuid not null references auth.users(id), created_at timestamptz not null default now(),
    constraint pm07_delta_total_consistente check (round(delta_total, 6) = round(delta_almacen + delta_piso, 6)),
    constraint movimientos_stock_tipo_check check (tipo = any (array[${TIPOS}])));
  grant select, insert on public.stock_ubicacion to authenticated;
  -- Existencias anteriores a la migración (sin movimiento) y una recepción ya registrada
  insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso) values
    ('E1','L1','VIEJO',8,2), ('E1','L1','CUADRA',3,0), ('E1','L1','SOBRA',1,0), ('E1','L1','CERO',0,0), ('E1','L2','ESP',5,0);
  insert into public.stock_operaciones values ('rec:1','RECEPCION','E1','L1','__RECEPCION__','{}','${PROP}',null,now());
  insert into public.movimientos_stock (operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,actor_user_id) values
    ('rec:1','RECEPCION','E1','L1','VIEJO',3,0,3,3,'${PROP}'),
    ('rec:1','RECEPCION','E1','L1','CUADRA',3,0,3,3,'${PROP}'),
    ('rec:1','RECEPCION','E1','L1','SOBRA',4,0,4,4,'${PROP}');
`);
check('andamio', andamio.ok, andamio.error);
const FOTO_TIPOS = async () => (await db.query(`select string_agg(pg_get_constraintdef(oid), ' | ' order by conname) d from pg_constraint where conname in ('stock_operaciones_tipo_check','movimientos_stock_tipo_check')`)).rows[0].d;
const tiposAntes = await FOTO_TIPOS();

r0: {
  const r = await exec(db, DESHACER);
  check('6a. el «deshacer» se niega si la migración no está instalada', !r.ok && /INV10_DESHACER:no_instalada/.test(r.error), r.error);
}
const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);
const m2 = await exec(db, MIG);
check('5. comprobación previa: no se aplica dos veces', !m2.ok && /INV10_PREFLIGHT:ya_aplicada/.test(m2.error), m2.error);

async function como(uid, sql, args = []) {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await db.exec('begin; set local role authenticated;');
    const r = await db.query(sql, args);
    await db.exec('commit');
    return { ok: true, rows: r.rows };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}
const movs = async (p, local = 'L1') => (await db.query(`select tipo, delta_almacen::float a, delta_piso::float p, delta_total::float t, cantidad::float c, datos, actor_user_id::text actor from public.movimientos_stock where producto_id=$1 and local_id=$2 order by id`, [p, local])).rows;
const cuadre = async (local = 'L1') => (await db.query(`select s.producto_id, (s.almacen - coalesce(sum(m.delta_almacen),0))::float da, (s.piso - coalesce(sum(m.delta_piso),0))::float dp
   from public.stock_ubicacion s left join public.movimientos_stock m using (empresa_id, local_id, producto_id)
  where s.local_id=$1 group by s.producto_id, s.almacen, s.piso order by 1`, [local])).rows;

// 1. Alta con existencias
let r = await como(PROP, `insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso) values ('E1','L1','NUEVO',4,2)`);
let m = await movs('NUEVO');
check('1a. alta con 4 en almacén y 2 en piso: un movimiento SALDO_INICIAL', r.ok && m.length === 1 && m[0].tipo === 'SALDO_INICIAL', r.error || JSON.stringify(m));
check('1b. con almacén 4, piso 2, total 6 y el usuario que lo dio de alta', m[0]?.a === 4 && m[0]?.p === 2 && m[0]?.t === 6 && m[0]?.c === 6 && m[0]?.actor === PROP, JSON.stringify(m[0]));
check('1c. marcado como alta del producto, no como apertura', m[0]?.datos?.origen === 'ALTA_PRODUCTO' && m[0]?.datos?.apertura !== true, JSON.stringify(m[0]?.datos));
const opAlta = (await db.query(`select o.tipo, o.producto_id, o.payload from public.stock_operaciones o join public.movimientos_stock m using (operation_id) where m.producto_id='NUEVO'`)).rows[0];
check('1d. su operación es SALDO_INICIAL del producto', opAlta?.tipo === 'SALDO_INICIAL' && opAlta?.producto_id === 'NUEVO', JSON.stringify(opAlta));
check('1e. la suma de movimientos de NUEVO coincide con el stock', (await cuadre()).find((x) => x.producto_id === 'NUEVO')?.da === 0);

// 2. Casos sin movimiento
r = await como(PROP, `insert into public.stock_ubicacion (empresa_id, local_id, producto_id) values ('E1','L1','VACIO')`);
check('2a. alta sin existencias: ningún movimiento', r.ok && (await movs('VACIO')).length === 0, r.error);
r = await como(PROP, `insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen) values ('E1','L1','NUEVO',50) on conflict do nothing`);
check('2b. si la fila ya existía (on conflict do nothing): no se añade nada', r.ok && (await movs('NUEVO')).length === 1, r.error);
await db.exec(`update public.sim_usuario set uid = null`);
r = await exec(db, `insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen) values ('E1','L1','SISTEMA',5)`);
check('2c. sin usuario (proceso del sistema): se crea la fila y no falla', r.ok && (await movs('SISTEMA')).length === 0, r.error);

// 4. Errores de la apertura
const foto = async () => JSON.stringify((await db.query('select count(*)::int n, coalesce(sum(delta_total),0)::float s from public.movimientos_stock')).rows[0]);
const f0 = await foto();
r = await como(CAJ, `select public.inv10_registrar_apertura('E1','L1') r`);
check('4a. Cajero/a no puede registrar la apertura', !r.ok && /apertura_no_autorizada/.test(r.error), r.error);
r = await como(PROP, `select public.inv10_registrar_apertura('E1','L9') r`);
check('4b. local sin acceso', !r.ok && /contexto_no_autorizado/.test(r.error), r.error);
r = await como(PROP, `select public.inv10_registrar_apertura('E1','L2') r`);
check('4c. local con stock por espacios: se indica', !r.ok && /stock_espacial_no_soportado/.test(r.error), r.error);
check('4d. tras los errores no cambió nada', (await foto()) === f0);

// 3. Apertura
const stockAntes = JSON.stringify((await db.query('select producto_id, almacen::float, piso::float from public.stock_ubicacion order by 1,2')).rows);
r = await como(PROP, `select public.inv10_registrar_apertura('E1','L1') r`);
const res = r.rows?.[0]?.r;
check('3a. la apertura responde ok con los productos ajustados', r.ok && res?.ok === true && res?.productos === 3, r.error || JSON.stringify(res));
const v = await movs('VIEJO');
check('3b. VIEJO (stock 10, movimientos 3): apertura de +5 en almacén y +2 en piso', v.length === 2 && v[1].tipo === 'SALDO_INICIAL' && v[1].a === 5 && v[1].p === 2 && v[1].datos?.apertura === true, JSON.stringify(v));
const s = await movs('SOBRA');
check('3c. SOBRA (stock 1, movimientos 4): apertura de -3', s.length === 2 && s[1].a === -3 && s[1].t === -3 && s[1].c === 3, JSON.stringify(s));
check('3d. CUADRA y CERO no reciben movimiento', (await movs('CUADRA')).length === 1 && (await movs('CERO')).length === 0);
check('3e. SISTEMA (creado sin usuario) queda cuadrado con la apertura', (await movs('SISTEMA')).length === 1);
check('3f. la apertura no cambia el stock', JSON.stringify((await db.query('select producto_id, almacen::float, piso::float from public.stock_ubicacion order by 1,2')).rows) === stockAntes);
check('3g. en L1 todos los productos cuadran', (await cuadre()).every((x) => x.da === 0 && x.dp === 0), JSON.stringify(await cuadre()));
const f1 = await foto();
r = await como(PROP, `select public.inv10_registrar_apertura('E1','L1') r`);
check('3h. repetir la apertura no añade nada', r.ok && r.rows[0].r.productos === 0 && (await foto()) === f1, r.error || JSON.stringify(r.rows?.[0]));
check('3i. L2 no se toca', (await movs('ESP', 'L2')).length === 0);

// Permisos
const acl = (await db.query(`select has_function_privilege('anon','public.inv10_registrar_apertura(text,text)','execute') a, has_function_privilege('authenticated','public.inv10_registrar_apertura(text,text)','execute') u`)).rows[0];
check('permisos: anon no puede ejecutar la apertura; authenticated sí', acl.a === false && acl.u === true, JSON.stringify(acl));

// 6. Deshacer
const d = await exec(db, DESHACER);
check('6b. el «deshacer» se aplica', d.ok, d.error);
const quedan = (await db.query(`select count(*)::int n from public.movimientos_stock where datos ? 'origen' and datos->>'origen' in ('ALTA_PRODUCTO','APERTURA')`)).rows[0].n;
check('6c. sin movimientos de saldo inicial', quedan === 0);
check('6d. los tipos vuelven a ser los de antes', (await FOTO_TIPOS()) === tiposAntes);
const resto = (await db.query(`select to_regprocedure('public.inv10_registrar_apertura(text,text)') f, (select count(*)::int from pg_trigger where tgname='inv10_saldo_inicial_alta') t`)).rows[0];
check('6e. sin función ni disparador', resto.f === null && resto.t === 0, JSON.stringify(resto));
const otros = (await db.query(`select count(*)::int n from public.movimientos_stock where tipo='RECEPCION'`)).rows[0].n;
check('6f. los demás movimientos siguen', otros === 3);

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
