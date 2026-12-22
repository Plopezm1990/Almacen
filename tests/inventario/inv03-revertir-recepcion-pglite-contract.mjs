/**
 * Contrato PGlite de supabase/migrations/20261222232000_inv03_revertir_recepcion.sql
 *
 *   node tests/inventario/inv03-revertir-recepcion-pglite-contract.mjs
 *
 * INV-03 (auditoría de Inventario, 22/12/2026): anular un albarán confirmado solo restaba stock en el
 * dispositivo; al sincronizar volvía la cifra del servidor. Nueva función
 * public.inv03_revertir_recepcion_stock(operación, recepción, motivo):
 *   1. Propietario o Encargado revierten la entrada: el stock baja lo que entró (primero del
 *      almacén, después del piso), queda un REVERSO enlazado a cada movimiento original.
 *   2. Repetir con la misma identidad no vuelve a restar; con otra identidad: «ya revertida».
 *   3. Si ya se ha consumido parte de lo recibido: stock_insuficiente y nada cambia.
 *   4. Cajero/a, otro local, recepción inexistente o por espacios: error y nada cambia.
 *   5. La misma identidad con otro motivo: conflicto.
 *   6. Aplicarla dos veces falla en la comprobación previa.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261222232000_inv03_revertir_recepcion.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}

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
  insert into public.sim_miembro values ('${PROP}','E1','L1','Propietario'), ('${CAJ}','E1','L1','Cajero/a');

  create table public.stock_ubicacion (empresa_id text, local_id text, producto_id text, almacen numeric(18,6) not null default 0,
    piso numeric(18,6) not null default 0, minimo numeric(18,6) not null default 0, fraccionable boolean not null default false,
    precision_cantidad smallint not null default 0, updated_at timestamptz not null default now(), local_operable boolean not null default true,
    unidad text not null default 'ud', primary key (empresa_id, local_id, producto_id), check (almacen >= 0), check (piso >= 0));
  create table public.stock_operaciones (operation_id text primary key, tipo text not null, empresa_id text not null, local_id text not null,
    producto_id text not null, payload jsonb not null, actor_user_id uuid not null references auth.users(id), ref_operation_id text,
    created_at timestamptz not null default now(),
    check (tipo = any (array['VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE','DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL'])));
  create table public.movimientos_stock (id bigint generated always as identity primary key, operation_id text not null references public.stock_operaciones(operation_id),
    tipo text not null, empresa_id text not null, local_id text not null, producto_id text not null, delta_almacen numeric not null,
    delta_piso numeric not null, delta_total numeric not null, cantidad numeric not null check (cantidad > 0),
    movimiento_original_id bigint references public.movimientos_stock(id), datos jsonb not null default '{}'::jsonb,
    actor_user_id uuid not null references auth.users(id), created_at timestamptz not null default now(),
    check (round(delta_total, 6) = round(delta_almacen + delta_piso, 6)),
    check (tipo = any (array['VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE','DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL'])));

  -- Estado tras confirmar el albarán A5 (48 aguas y 2 kg de harina) con registrar_entrada_stock:
  insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso, fraccionable, precision_cantidad) values
    ('E1','L1','AGUA',40,30,false,0), ('E1','L1','HARINA',2.5,0,true,3);
  insert into public.stock_operaciones values
    ('pm10-recepcion-albaran:A5','RECEPCION','E1','L1','__RECEPCION__','{"modo":"RECEPCION","empresaId":"E1","localId":"L1"}','${PROP}',null,now()),
    ('pm10-recepcion-albaran:B1','RECEPCION','E1','L1','__RECEPCION__','{"modo":"RECEPCION_ESPACIO","empresaId":"E1","localId":"L1"}','${PROP}',null,now());
  insert into public.movimientos_stock (operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id) values
    ('pm10-recepcion-albaran:A5','RECEPCION','E1','L1','AGUA',48,0,48,48,'{"origen":"albaran","documentoId":"A5"}','${PROP}'),
    ('pm10-recepcion-albaran:A5','RECEPCION','E1','L1','HARINA',2,0,2,2,'{"origen":"albaran","documentoId":"A5"}','${PROP}');
`);
check('andamio', andamio.ok, andamio.error);
const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);

async function rpc(uid, args) {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await db.exec('begin; set local role authenticated;');
    const r = await db.query('select public.inv03_revertir_recepcion_stock($1,$2,$3) r', args);
    await db.exec('commit');
    return { ok: true, r: r.rows[0].r };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}
const foto = async () => JSON.stringify({
  s: (await db.query('select producto_id, almacen::float a, piso::float p from public.stock_ubicacion order by 1')).rows,
  o: (await db.query('select count(*)::int n from public.stock_operaciones')).rows[0].n,
  m: (await db.query('select count(*)::int n from public.movimientos_stock')).rows[0].n
});
const st = async (p) => (await db.query('select almacen::float a, piso::float p from public.stock_ubicacion where producto_id=$1', [p])).rows[0];

// 4. errores primero (nada cambia)
const f0 = await foto();
let r = await rpc(CAJ, ['inv03-anular:A5:1', 'pm10-recepcion-albaran:A5', 'Error de cantidad']);
check('4a. Cajero/a no puede', !r.ok && /reverso_no_autorizado/.test(r.error), r.error);
r = await rpc(null, ['inv03-anular:A5:1', 'pm10-recepcion-albaran:A5', 'x']);
check('4b. sin sesión no puede', !r.ok && /reverso_no_autorizado/.test(r.error), r.error);
r = await rpc(PROP, ['inv03-anular:X:1', 'pm10-recepcion-albaran:NOEXISTE', 'x']);
check('4c. recepción inexistente', !r.ok && /recepcion_no_encontrada/.test(r.error), r.error);
r = await rpc(PROP, ['inv03-anular:B1:1', 'pm10-recepcion-albaran:B1', 'x']);
check('4d. recepción por espacios: se indica', !r.ok && /recepcion_por_espacios/.test(r.error), r.error);
await db.exec(`delete from public.sim_miembro where uid='${PROP}'; insert into public.sim_miembro values ('${PROP}','E1','L9','Propietario')`);
r = await rpc(PROP, ['inv03-anular:A5:1', 'pm10-recepcion-albaran:A5', 'x']);
check('4e. sin acceso a ese local', !r.ok && /contexto_no_autorizado/.test(r.error), r.error);
await db.exec(`delete from public.sim_miembro where uid='${PROP}'; insert into public.sim_miembro values ('${PROP}','E1','L1','Propietario')`);
check('4f. tras los errores no cambió nada', (await foto()) === f0);

// 3. stock ya consumido
await db.exec(`update public.stock_ubicacion set almacen=1, piso=0 where producto_id='HARINA'`);
r = await rpc(PROP, ['inv03-anular:A5:1', 'pm10-recepcion-albaran:A5', 'Error de cantidad']);
check('3. parte ya consumida: stock_insuficiente y nada cambia', !r.ok && /stock_insuficiente/.test(r.error) && (await st('AGUA')).a === 40, r.error);
await db.exec(`update public.stock_ubicacion set almacen=2.5, piso=0 where producto_id='HARINA'`);

// 1. revertir
r = await rpc(PROP, ['inv03-anular:A5:1', 'pm10-recepcion-albaran:A5', 'Error de cantidad']);
const agua = await st('AGUA'), harina = await st('HARINA');
check('1a. Propietario revierte la entrada', r.ok && r.r?.ok === true && r.r.replayed === false, r.error || JSON.stringify(r.r));
check('1b. agua: salen 48 (40 del almacén y 8 del piso)', agua.a === 0 && agua.p === 22, JSON.stringify(agua));
check('1c. harina: salen 2 kg (decimales)', Math.abs(harina.a - 0.5) < 1e-9 && harina.p === 0, JSON.stringify(harina));
const rev = (await db.query(`select m.producto_id, m.delta_almacen::float da, m.delta_piso::float dp, m.delta_total::float dt, m.cantidad::float c, o.producto_id op, m.datos
  from public.movimientos_stock m join public.movimientos_stock o on o.id=m.movimiento_original_id where m.operation_id='inv03-anular:A5:1' order by 1`)).rows;
check('1d. un REVERSO por línea enlazado a su movimiento original', rev.length === 2 && rev.every((x) => x.producto_id === x.op) && rev[0].dt === -48 && rev[0].da === -40 && rev[0].dp === -8 && rev[1].dt === -2, JSON.stringify(rev));
check('1e. el reverso guarda el motivo y la recepción anulada', rev.every((x) => x.datos.motivo === 'Error de cantidad' && x.datos.anulaRecepcionId === 'pm10-recepcion-albaran:A5'), JSON.stringify(rev.map((x) => x.datos)));
const op = (await db.query(`select tipo, ref_operation_id from public.stock_operaciones where operation_id='inv03-anular:A5:1'`)).rows[0];
check('1f. operación REVERSO con referencia a la recepción', op?.tipo === 'REVERSO' && op.ref_operation_id === 'pm10-recepcion-albaran:A5', JSON.stringify(op));

// 2. repetir
const f1 = await foto();
r = await rpc(PROP, ['inv03-anular:A5:1', 'pm10-recepcion-albaran:A5', 'Error de cantidad']);
check('2a. repetir con la misma identidad: sin efecto', r.ok && r.r.replayed === true && (await foto()) === f1, r.error || JSON.stringify(r.r));
r = await rpc(PROP, ['inv03-anular:A5:2', 'pm10-recepcion-albaran:A5', 'Otra vez']);
check('2b. otra identidad: ya revertida y nada cambia', !r.ok && /recepcion_ya_revertida/.test(r.error) && (await foto()) === f1, r.error);
// 5
r = await rpc(PROP, ['inv03-anular:A5:1', 'pm10-recepcion-albaran:A5', 'Otro motivo']);
check('5. misma identidad con otro motivo: conflicto', !r.ok && /operation_id_conflict/.test(r.error), r.error);

// 6
const m2 = await exec(db, MIG);
check('6. aplicarla dos veces falla en la comprobación previa', !m2.ok && /INV03_PREFLIGHT/.test(m2.error), m2.error);

// Paquete de producción: el «deshacer» deja la base como antes, se niega si no está instalada y la
// migración se puede volver a aplicar.
{
  const RB = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase1/R03_deshacer_inv03_anular_albaran.sql'), 'utf8');
  const rb = await exec(db, RB);
  const tras = rb.ok ? (await db.query(`select to_regprocedure('public.inv03_revertir_recepcion_stock(text,text,text)') is null as ok`)).rows[0].ok : false;
  check('R03a. deshacer deja la base como antes', rb.ok && tras === true, rb.error);
  const rb2 = await exec(db, RB);
  check('R03b. deshacer sin la migración instalada se niega', !rb2.ok && /R03:/.test(rb2.error), rb2.error);
  const mr = await exec(db, MIG);
  check('R03c. tras deshacer, la migración se vuelve a aplicar', mr.ok, mr.error);
}

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
