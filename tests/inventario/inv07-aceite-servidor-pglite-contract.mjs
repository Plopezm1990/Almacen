/**
 * Contrato PGlite de supabase/migrations/20261223130000_inv07_aceite_servidor.sql
 *
 *   node tests/inventario/inv07-aceite-servidor-pglite-contract.mjs
 *
 * INV-07 (auditoría de Inventario, 22/12/2026): el cambio y el relleno de aceite solo descontaban
 * en el equipo; al recargar volvía el stock del servidor (simulación S08: de 5 a 6 garrafas).
 * La migración añade el tipo CONSUMO_INTERNO y dos funciones:
 *   public.inv07_registrar_consumo_aceite: descuenta el aceite (primero del almacén, después del piso).
 *   public.inv07_anular_consumo_aceite: al eliminar el registro devuelve el aceite como salió (REVERSO).
 *   1. Cambio de 1 garrafa (de 6): queda 5, con un movimiento CONSUMO_INTERNO y los datos del registro.
 *   2. Relleno de 0,2 garrafas (5 L de 25 L): permitido si el aceite se cuenta con decimales.
 *   3. Repetir con la misma identidad no vuelve a descontar; con otro contenido, conflicto.
 *   4. Más aceite del que hay: stock_insuficiente y no cambia nada.
 *   5. Permisos: Propietario, Encargado y Churrero/a sí; Cajero/a no; local sin acceso no.
 *   6. Cantidad 0, decimales en un producto sin decimales, local con espacios: error.
 *   7. Anular: devuelve el aceite como salió; repetir no hace nada; una segunda anulación, error.
 *   8. Comprobación previa: no se aplica dos veces. El «deshacer» quita las funciones; si ya hay
 *      consumos registrados, conserva su historial y su tipo.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261223130000_inv07_aceite_servidor.sql'), 'utf8');
const DESHACER = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase2/R07_deshacer_inv07_aceite_servidor.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
const TIPOS = "'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE','DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL'";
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
  insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso, fraccionable, precision_cantidad) values
    ('E1','L1','ACEITE',5,1,true,3), ('E1','L1','ACEITE_ENTERO',3,0,false,0), ('E1','L2','ACEITE',4,0,true,3);
`;
const andamio = await exec(db, andamioSql);
check('andamio', andamio.ok, andamio.error);
const d0 = await exec(db, DESHACER);
check('8a. el «deshacer» se niega si la migración no está instalada', !d0.ok && /INV07_DESHACER:no_instalada/.test(d0.error), d0.error);
const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);
const m2 = await exec(db, MIG);
check('8b. comprobación previa: no se aplica dos veces', !m2.ok && /INV07_PREFLIGHT:ya_aplicada/.test(m2.error), m2.error);

async function llamar(uid, fn, args) {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await db.exec('begin; set local role authenticated;');
    const marcas = args.map((_, i) => '$' + (i + 1)).join(',');
    const r = await db.query(`select public.${fn}(${marcas}) r`, args);
    await db.exec('commit');
    return { ok: true, r: r.rows[0].r };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}
const datos = (registroId, tipo, litros) => JSON.stringify({ registroId, freidoraId: 'FR1', tipoRegistro: tipo, litros });
const consumir = (uid, op, cantidad, { local = 'L1', producto = 'ACEITE', d = datos('R1', 'cambio', 25) } = {}) =>
  llamar(uid, 'inv07_registrar_consumo_aceite', [op, 'E1', local, producto, cantidad, d]);
const anular = (uid, op, consumoOp, motivo = 'Registro duplicado') => llamar(uid, 'inv07_anular_consumo_aceite', [op, consumoOp, motivo]);
const st = async (id = 'ACEITE', local = 'L1') => (await db.query('select almacen::float a, piso::float p, (almacen+piso)::float t from public.stock_ubicacion where producto_id=$1 and local_id=$2', [id, local])).rows[0];
const foto = async () => JSON.stringify({
  s: (await db.query('select local_id, producto_id, almacen::float a, piso::float p from public.stock_ubicacion order by 1,2')).rows,
  o: (await db.query('select count(*)::int n from public.stock_operaciones')).rows[0].n,
});

// 5 y 6: errores primero
const f0 = await foto();
let r = await consumir(CAJ, 'inv07-aceite:R1', 1);
check('5a. Cajero/a no puede', !r.ok && /aceite_no_autorizado/.test(r.error), r.error);
r = await consumir(PROP, 'inv07-aceite:R1', 1, { local: 'L9' });
check('5b. local sin acceso', !r.ok && /contexto_no_autorizado/.test(r.error), r.error);
r = await consumir(PROP, 'inv07-aceite:R1', 0);
check('6a. cantidad 0', !r.ok && /cantidad_invalida/.test(r.error), r.error);
r = await consumir(PROP, 'inv07-aceite:R1', 0.2, { producto: 'ACEITE_ENTERO' });
check('6b. decimales en un aceite sin decimales', !r.ok && /cantidad_no_entera/.test(r.error), r.error);
r = await consumir(PROP, 'inv07-aceite:R1', 1, { local: 'L2' });
check('6c. local con stock por espacios: se indica', !r.ok && /stock_espacial_no_soportado/.test(r.error), r.error);
r = await consumir(PROP, 'inv07-aceite:R1', 1, { producto: 'NADA' });
check('6d. aceite sin stock configurado', !r.ok && /stock_no_configurado/.test(r.error), r.error);
r = await consumir(PROP, 'inv07-aceite:R1', 7);
check('4. más aceite del que hay: stock_insuficiente', !r.ok && /stock_insuficiente/.test(r.error), r.error);
check('4b. tras los errores no cambió nada', (await foto()) === f0);

// 1
r = await consumir(PROP, 'inv07-aceite:R1', 1);
const s1 = await st();
check('1a. se registra el cambio', r.ok && r.r?.ok === true && r.r.replayed === false, r.error || JSON.stringify(r.r));
check('1b. quedan 5 garrafas (sale del almacén)', s1.t === 5 && s1.a === 4 && s1.p === 1, JSON.stringify(s1));
const mv = (await db.query(`select tipo, delta_almacen::float da, delta_total::float d, cantidad::float c, datos from public.movimientos_stock where operation_id='inv07-aceite:R1'`)).rows;
check('1c. un movimiento CONSUMO_INTERNO con los datos del registro', mv.length === 1 && mv[0].tipo === 'CONSUMO_INTERNO' && mv[0].d === -1 && mv[0].c === 1
  && mv[0].datos.origen === 'ACEITE' && mv[0].datos.registroId === 'R1' && mv[0].datos.tipoRegistro === 'cambio', JSON.stringify(mv));
check('1d. la respuesta trae el saldo', r.r?.saldo?.total === 5, JSON.stringify(r.r?.saldo));

// 3
const f1 = await foto();
r = await consumir(PROP, 'inv07-aceite:R1', 1);
check('3a. repetir no vuelve a descontar', r.ok && r.r.replayed === true && (await foto()) === f1, r.error || JSON.stringify(r.r));
r = await consumir(PROP, 'inv07-aceite:R1', 2);
check('3b. misma identidad con otra cantidad: conflicto', !r.ok && /operation_id_conflict/.test(r.error), r.error);

// 2 y 5 (Encargado, Churrero/a)
r = await consumir(CHU, 'inv07-aceite:R2', 0.2, { d: datos('R2', 'relleno', 5) });
check('2/5c. Churrero/a registra un relleno de 0,2 garrafas', r.ok && (await st()).t === 4.8, r.error || JSON.stringify(await st()));
r = await consumir(ENC, 'inv07-aceite:R3', 4.3, { d: datos('R3', 'cambio', 107.5) });
const s3 = await st();
check('5d. Encargado; cuando el almacén se acaba, sigue del piso', r.ok && s3.a === 0 && Math.abs(s3.p - 0.5) < 1e-9, r.error || JSON.stringify(s3));

// 7
r = await anular(CAJ, 'inv07-anular:R3', 'inv07-aceite:R3');
check('7a. Cajero/a no puede anular', !r.ok && /aceite_no_autorizado/.test(r.error), r.error);
r = await anular(PROP, 'inv07-anular:R3', 'inv07-aceite:R3');
const s4 = await st();
check('7b. anular devuelve el aceite como salió (3,8 al almacén y 0,5 al piso)', r.ok && Math.abs(s4.a - 3.8) < 1e-9 && s4.p === 1, r.error || JSON.stringify(s4));
const rev = (await db.query(`select o.tipo, o.ref_operation_id ref, m.delta_almacen::float da, m.delta_piso::float dp, m.movimiento_original_id is not null enlazado from public.stock_operaciones o join public.movimientos_stock m using (operation_id) where o.operation_id='inv07-anular:R3'`)).rows;
check('7c. REVERSO enlazado al consumo', rev.length === 1 && rev[0].tipo === 'REVERSO' && rev[0].ref === 'inv07-aceite:R3' && Math.abs(rev[0].da - 3.8) < 1e-9 && Math.abs(rev[0].dp - 0.5) < 1e-9 && rev[0].enlazado, JSON.stringify(rev));
const f2 = await foto();
r = await anular(PROP, 'inv07-anular:R3', 'inv07-aceite:R3');
check('7d. repetir la anulación no hace nada', r.ok && r.r.replayed === true && (await foto()) === f2, r.error || JSON.stringify(r.r));
r = await anular(PROP, 'inv07-anular:R3b', 'inv07-aceite:R3');
check('7e. una segunda anulación distinta: error', !r.ok && /consumo_ya_anulado/.test(r.error), r.error);
r = await anular(PROP, 'inv07-anular:X', 'inv07-aceite:NO-EXISTE');
check('7f. anular algo que no existe', !r.ok && /consumo_no_encontrado/.test(r.error), r.error);

const acl = (await db.query(`select
  has_function_privilege('anon','public.inv07_registrar_consumo_aceite(text,text,text,text,numeric,jsonb)','execute') a1,
  has_function_privilege('authenticated','public.inv07_registrar_consumo_aceite(text,text,text,text,numeric,jsonb)','execute') u1,
  has_function_privilege('anon','public.inv07_anular_consumo_aceite(text,text,text)','execute') a2,
  has_function_privilege('authenticated','public.inv07_anular_consumo_aceite(text,text,text)','execute') u2`)).rows[0];
check('permisos: anon no; authenticated sí', !acl.a1 && acl.u1 && !acl.a2 && acl.u2, JSON.stringify(acl));

// 8
const d = await exec(db, DESHACER);
const resto = (await db.query(`select to_regprocedure('public.inv07_registrar_consumo_aceite(text,text,text,text,numeric,jsonb)') f,
  (select count(*)::int from public.movimientos_stock where tipo = 'CONSUMO_INTERNO') m,
  pg_get_constraintdef((select oid from pg_constraint where conname='movimientos_stock_tipo_check')) c`)).rows[0];
check('8c. con consumos registrados, el «deshacer» quita las funciones pero conserva el historial y su tipo', d.ok && resto.f === null && resto.m === 3 && /CONSUMO_INTERNO/.test(resto.c), d.error || JSON.stringify(resto));
// Sin consumos, el «deshacer» deja los tipos como estaban.
const db2 = new PGlite();
await exec(db2, andamioSql);
await exec(db2, MIG);
const d2 = await exec(db2, DESHACER);
const c2 = (await db2.query(`select pg_get_constraintdef((select oid from pg_constraint where conname='movimientos_stock_tipo_check')) c, pg_get_constraintdef((select oid from pg_constraint where conname='stock_operaciones_tipo_check')) o`)).rows[0];
check('8d. sin consumos, el «deshacer» quita también el tipo', d2.ok && !/CONSUMO_INTERNO/.test(c2.c + c2.o) && /SALDO_INICIAL/.test(c2.c) && /SALDO_INICIAL/.test(c2.o), d2.error || JSON.stringify(c2));

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
