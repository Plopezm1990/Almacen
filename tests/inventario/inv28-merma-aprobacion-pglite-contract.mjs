/**
 * Contrato PGlite de supabase/migrations/20261224100000_inv28_merma_aprobacion.sql
 * y de su corrección 20261224100100_inv28_lectura_pendientes.sql
 *
 *   node tests/inventario/inv28-merma-aprobacion-pglite-contract.mjs
 *
 * INV-28 (auditoría de Inventario, fase 3): la merma no mostraba quién la hizo, no pedía aprobación
 * y se podía registrar por dos sitios. public.inv28_registrar_merma es ahora la única entrada:
 *   1. Sin límite, el Encargado registra la merma al momento y el movimiento guarda su nombre.
 *   2. Cajero/a no puede registrar mermas.
 *   3. Solo el Propietario fija el límite (en euros, mayor que 0) y puede quitarlo.
 *   4. Una merma del Encargado por encima del límite queda PENDIENTE y no toca el stock. El importe
 *      se calcula con el coste del servidor aunque el navegador mande 0.
 *   5. Repetir la misma solicitud no la duplica; con otros datos, conflicto.
 *   6. Solo el Propietario aprueba o rechaza; rechazar pide motivo.
 *   7. Al aprobar sale el stock; el movimiento guarda quién la pidió y quién la aprobó.
 *      Repetir la aprobación no vuelve a mover; rechazar algo ya aprobado da error.
 *   8. Una merma rechazada no toca el stock.
 *   9. El Propietario y el Encargado por debajo del límite no necesitan aprobación.
 *  10. En un local con stock por espacios se usa la salida por espacios.
 *  11. Las salidas antiguas ya no se pueden llamar directamente (no se salta el límite).
 *  12. Cajero/a no ve las mermas pendientes; el Encargado sí.
 *  13. Comprobación previa y «deshacer» (no deshace con mermas pendientes).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const SALIDA = await readFile(path.join(raiz, 'supabase/migrations/20261116171854_salida_stock_manual.sql'), 'utf8');
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261224100000_inv28_merma_aprobacion.sql'), 'utf8');
const MIG_B = await readFile(path.join(raiz, 'supabase/migrations/20261224100100_inv28_lectura_pendientes.sql'), 'utf8');
const DESHACER = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase3/R28_deshacer_inv28_merma_aprobacion.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
const TIPOS = "'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE','DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL'";
const PROP = '11111111-1111-4111-8111-111111111111', ENC = '22222222-2222-4222-8222-222222222222',
  CAJ = '33333333-3333-4333-8333-333333333333';
const andamioSql = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  grant usage on schema private, auth to authenticated;
  create table auth.users (id uuid primary key);
  insert into auth.users values ('${PROP}'), ('${ENC}'), ('${CAJ}');
  create table public.sim_usuario (uid uuid);
  insert into public.sim_usuario values (null);
  grant select on public.sim_usuario to authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim_usuario $$;
  create table public.sim_miembro (uid uuid, empresa text, local text, rol text);
  create function private.la_tiene_local(p_empresa text, p_local text) returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.empresa = p_empresa and m.local = p_local) $$;
  create function private.la_tiene_empresa(p_empresa text) returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.empresa = p_empresa) $$;
  create function private.la_rol() returns text language sql stable security definer as $$
    select m.rol from public.sim_miembro m where m.uid = auth.uid() limit 1 $$;
  create function private.la_usuario_activo() returns boolean language sql stable as $$ select auth.uid() is not null $$;
  create function private.pm07_puede_gestionar_stock() returns boolean language sql stable security definer as $$
    select coalesce(private.la_rol(), '') in ('Propietario','Encargado') $$;
  create function private.pm09_bloquear_operation_id_stock(p text) returns void language sql as $$ select pg_advisory_xact_lock(hashtext(p)::bigint) $$;
  create function private.pm07_validar_cantidad(p_cantidad numeric, p_fraccionable boolean, p_precision smallint) returns numeric language plpgsql immutable as $$
    begin if p_cantidad is null or p_cantidad <= 0 then raise exception 'cantidad_invalida'; end if;
      if not p_fraccionable and p_cantidad <> trunc(p_cantidad) then raise exception 'unidad_indivisible'; end if; return p_cantidad; end $$;
  grant execute on all functions in schema private to authenticated;
  -- Como en QA y producción: authenticated no ejecuta directamente pm07_puede_gestionar_stock.
  revoke execute on function private.pm07_puede_gestionar_stock() from public, authenticated;
  insert into public.sim_miembro values ('${PROP}','E1','L1','Propietario'), ('${PROP}','E1','L2','Propietario'),
    ('${ENC}','E1','L1','Encargado'), ('${ENC}','E1','L2','Encargado'), ('${CAJ}','E1','L1','Cajero/a');
  create table public.perfiles (user_id uuid primary key, nombre text, rol text, activo boolean default true);
  insert into public.perfiles values ('${PROP}','Propietario Prueba','Propietario',true), ('${ENC}','Encargado Prueba','Encargado',true), ('${CAJ}',null,'Cajero/a',true);
  create table public.abc_stock_lineas (empresa_id text, local_id text, producto_id text, cantidad numeric, estado text);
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
    delta_piso numeric not null, delta_total numeric not null, cantidad numeric not null check (cantidad > 0),
    movimiento_original_id bigint references public.movimientos_stock(id), datos jsonb not null default '{}'::jsonb,
    actor_user_id uuid not null references auth.users(id), created_at timestamptz not null default now(),
    constraint movimientos_stock_tipo_check check (tipo = any (array[${TIPOS}])));
  create table public.almacen_kv (empresa_id text, local_id text, key text, value jsonb, primary key (empresa_id, key));
  insert into public.almacen_kv values ('E1', null, 'productos', '[
    {"id":"HARINA","localId":"L1","nombre":"Harina","costo":0.8},
    {"id":"HARINA","localId":"L2","nombre":"Harina","costo":0.8},
    {"id":"SAL","localId":"L1","nombre":"Sal"}
  ]');
  insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso, fraccionable, precision_cantidad) values
    ('E1','L1','HARINA',3,4,true,3), ('E1','L1','SAL',20,0,false,0), ('E1','L2','HARINA',10,0,true,3);
  -- Salida por espacios simplificada: solo interesa que se use en el local L2.
  create function public.registrar_salida_stock_espacio(p_operation_id text, p_empresa_id text, p_local_id text, p_producto_id text,
    p_cantidad numeric, p_motivo text, p_referencia text default null, p_costo numeric default 0, p_lote_id text default null,
    p_espacio_id text default null) returns jsonb language plpgsql security definer set search_path = public, private, auth as $$
  declare m public.movimientos_stock%rowtype;
  begin
    if auth.uid() is null or not private.pm07_puede_gestionar_stock() then raise exception 'salida_no_autorizada'; end if;
    if exists (select 1 from public.stock_operaciones where operation_id = p_operation_id) then
      select * into m from public.movimientos_stock where operation_id = p_operation_id;
      return jsonb_build_object('ok', true, 'replayed', true, 'movimiento', jsonb_build_object('id', 900 + m.id, 'movimiento_stock_id', m.id));
    end if;
    insert into public.stock_operaciones values (p_operation_id, 'SALIDA_MANUAL', p_empresa_id, p_local_id, p_producto_id, jsonb_build_object('espacio', true), auth.uid());
    update public.stock_ubicacion set almacen = almacen - p_cantidad where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = p_producto_id;
    insert into public.movimientos_stock (operation_id, tipo, empresa_id, local_id, producto_id, delta_almacen, delta_piso, delta_total, cantidad, datos, actor_user_id)
      values (p_operation_id, 'SALIDA_MANUAL', p_empresa_id, p_local_id, p_producto_id, -p_cantidad, 0, -p_cantidad, p_cantidad,
        jsonb_build_object('motivo', p_motivo, 'costoUnitario', p_costo, 'espacio', true), auth.uid()) returning * into m;
    return jsonb_build_object('ok', true, 'replayed', false, 'movimiento', jsonb_build_object('id', 900 + m.id, 'movimiento_stock_id', m.id));
  end $$;
  grant execute on function public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text) to authenticated;
`;
const db = new PGlite();
const andamio = await exec(db, andamioSql);
check('andamio', andamio.ok, andamio.error);
const sal = await exec(db, SALIDA);
check('se aplica la salida manual existente', sal.ok, sal.error);
const d0 = await exec(db, DESHACER);
check('13a. el «deshacer» se niega si la migración no está instalada', !d0.ok && /INV28_DESHACER:no_instalada/.test(d0.error), d0.error);
const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);
const m2 = await exec(db, MIG);
const mb1 = await exec(db, MIG_B);
check('13e. la corrección de lectura se aplica encima', mb1.ok, mb1.error);
const mb2 = await exec(db, MIG_B);
check('13f. la corrección no se aplica dos veces', !mb2.ok && /INV28B_PREFLIGHT:ya_aplicada/.test(mb2.error), mb2.error);
check('13b. comprobación previa: no se aplica dos veces', !m2.ok && /INV28_PREFLIGHT:ya_aplicada/.test(m2.error), m2.error);

async function como(uid, sql, params = []) {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await db.exec('begin; set local role authenticated;');
    const r = await db.query(sql, params);
    await db.exec('commit');
    return { ok: true, r: r.rows[0] ? Object.values(r.rows[0])[0] : null, rows: r.rows };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}
const merma = (uid, op, producto, cantidad, { local = 'L1', motivo = 'Caducidad', costo = 0.8, lote = null } = {}) =>
  como(uid, 'select public.inv28_registrar_merma($1,$2,$3,$4,$5,$6,$7,$8,$9) r', [op, 'E1', local, producto, cantidad, motivo, null, costo, lote]);
const resolver = (uid, op, aprobar, motivo = null) => como(uid, 'select public.inv28_resolver_merma($1,$2,$3) r', [op, aprobar, motivo]);
const limite = (uid, valor) => como(uid, 'select public.inv28_fijar_limite_merma($1,$2) r', ['E1', valor]);
const st = async (id, local = 'L1') => (await db.query('select (almacen+piso)::float t from public.stock_ubicacion where producto_id=$1 and local_id=$2', [id, local])).rows[0].t;
const movDe = async (op) => (await db.query(`select tipo, delta_total::float d, actor_user_id::text actor, datos from public.movimientos_stock
  where operation_id = $1 or operation_id = 'salida-manual:' || md5(jsonb_build_array('E1', $2::text, $1::text)::text)`, [op, 'L1'])).rows;

// 1 y 2
let r = await merma(ENC, 'inv28-op-0001', 'HARINA', 1);
let mv = await movDe('inv28-op-0001');
check('1a. sin límite, el Encargado registra la merma al momento', r.ok && r.r.ok === true && r.r.pendiente === false && (await st('HARINA')) === 6, r.error || JSON.stringify(r.r));
check('1b. el movimiento guarda el nombre del responsable', mv.length === 1 && mv[0].datos.actorNombre === 'Encargado Prueba' && mv[0].actor === ENC, JSON.stringify(mv));
r = await merma(CAJ, 'inv28-op-0002', 'HARINA', 1);
check('2. Cajero/a no puede registrar mermas', !r.ok && /salida_no_autorizada/.test(r.error), r.error);

// 3
r = await limite(ENC, 5);
check('3a. el Encargado no puede fijar el límite', !r.ok && /limite_no_autorizado/.test(r.error), r.error);
r = await limite(PROP, 0);
check('3b. límite 0: no vale', !r.ok && /limite_invalido/.test(r.error), r.error);
r = await limite(PROP, 5);
check('3c. el Propietario fija el límite en 5 €', r.ok && Number(r.r.limite) === 5, r.error || JSON.stringify(r.r));
const leeLimite = await como(ENC, 'select limite::float l from public.inv28_limite_merma where empresa_id = $1', ['E1']);
check('3d. el Encargado ve el límite', leeLimite.ok && leeLimite.r === 5, leeLimite.error || JSON.stringify(leeLimite.rows));

// 4 y 5
r = await merma(ENC, 'inv28-op-0003', 'HARINA', 6, { costo: 0 });
const pend = (await db.query(`select estado, importe::float importe, limite::float limite, solicitante::text s, solicitante_nombre n, costo_unitario::float c from public.inv28_mermas_pendientes where operation_id = 'inv28-op-0003'`)).rows[0];
check('4a. 6 × 0,80 = 4,80 € no pasa de 5 €: se registra', r.ok && r.r.pendiente === false && !pend && (await st('HARINA')) === 0, r.error || JSON.stringify(r.r));
await db.exec(`update public.stock_ubicacion set almacen = 10, piso = 0 where producto_id = 'HARINA' and local_id = 'L1'`);
r = await merma(ENC, 'inv28-op-0004', 'HARINA', 7, { costo: 0 });
const p4 = (await db.query(`select estado, importe::float importe, limite::float limite, solicitante::text s, solicitante_nombre n, costo_unitario::float c from public.inv28_mermas_pendientes where operation_id = 'inv28-op-0004'`)).rows[0];
check('4b. 7 × 0,80 = 5,60 € pasa de 5 €: queda pendiente aunque el navegador mande coste 0', r.ok && r.r.pendiente === true && r.r.importe === 5.6 && p4?.estado === 'PENDIENTE' && p4.importe === 5.6 && p4.c === 0.8, r.error || JSON.stringify([r.r, p4]));
check('4c. no toca el stock y guarda quién la pidió', (await st('HARINA')) === 10 && (await movDe('inv28-op-0004')).length === 0 && p4?.s === ENC && p4?.n === 'Encargado Prueba', JSON.stringify(p4));
r = await merma(ENC, 'inv28-op-0004', 'HARINA', 7, { costo: 0 });
const n4 = (await db.query(`select count(*)::int n from public.inv28_mermas_pendientes`)).rows[0].n;
check('5a. repetir la misma solicitud no la duplica', r.ok && r.r.replayed === true && r.r.pendiente === true && n4 === 1, r.error || JSON.stringify(r.r));
r = await merma(ENC, 'inv28-op-0004', 'HARINA', 8, { costo: 0 });
check('5b. con otros datos: conflicto', !r.ok && /operation_id_conflict/.test(r.error), r.error);

// 6 y 7
r = await resolver(ENC, 'inv28-op-0004', true);
check('6a. el Encargado no puede aprobar', !r.ok && /aprobacion_no_autorizada/.test(r.error), r.error);
r = await resolver(PROP, 'inv28-op-0004', false, '  ');
check('6b. rechazar sin motivo: no', !r.ok && /motivo_rechazo_obligatorio/.test(r.error), r.error);
r = await resolver(PROP, 'inv28-op-0004', true);
mv = await movDe('inv28-op-0004');
const p4b = (await db.query(`select estado, resuelto_por::text rp, resuelto_por_nombre rn from public.inv28_mermas_pendientes where operation_id = 'inv28-op-0004'`)).rows[0];
check('7a. al aprobar sale el stock', r.ok && r.r.ok === true && (await st('HARINA')) === 3 && p4b.estado === 'APROBADA' && p4b.rp === PROP && p4b.rn === 'Propietario Prueba', r.error || JSON.stringify([r.r, p4b]));
check('7b. el movimiento guarda quién la pidió y quién la aprobó', mv.length === 1 && mv[0].d === -7 && mv[0].datos.actorNombre === 'Encargado Prueba'
  && mv[0].datos.aprobadoPor === 'Propietario Prueba' && mv[0].datos.solicitadoPor === ENC && mv[0].datos.motivo === 'Caducidad', JSON.stringify(mv));
r = await resolver(PROP, 'inv28-op-0004', true);
check('7c. repetir la aprobación no vuelve a mover', r.ok && r.r.replayed === true && (await st('HARINA')) === 3 && (await movDe('inv28-op-0004')).length === 1, r.error || JSON.stringify(r.r));
r = await resolver(PROP, 'inv28-op-0004', false, 'Me equivoqué');
check('7d. rechazar algo ya aprobado: error', !r.ok && /merma_ya_resuelta/.test(r.error), r.error);
r = await resolver(PROP, 'no-existe-1', true);
check('7e. una merma que no existe: error', !r.ok && /merma_no_encontrada/.test(r.error), r.error);

// 8
r = await merma(ENC, 'inv28-op-0005', 'SAL', 20, { costo: 0.5, motivo: 'Robo o pérdida' });
check('8a. la sal no tiene coste en el servidor: cuenta el del navegador (10 €) y queda pendiente', r.ok && r.r.pendiente === true && r.r.importe === 10, r.error || JSON.stringify(r.r));
r = await resolver(PROP, 'inv28-op-0005', false, 'No cuadra con el conteo');
const p5 = (await db.query(`select estado, motivo_rechazo m from public.inv28_mermas_pendientes where operation_id = 'inv28-op-0005'`)).rows[0];
check('8b. rechazada: no toca el stock y guarda el motivo', r.ok && r.r.estado === 'RECHAZADA' && p5.estado === 'RECHAZADA' && p5.m === 'No cuadra con el conteo' && (await st('SAL')) === 20, r.error || JSON.stringify([r.r, p5]));

// 9
r = await merma(PROP, 'inv28-op-0006', 'SAL', 15, { costo: 0.5 });
check('9a. el Propietario por encima del límite no necesita aprobación', r.ok && r.r.pendiente === false && (await st('SAL')) === 5, r.error || JSON.stringify(r.r));
r = await merma(ENC, 'inv28-op-0007', 'SAL', 2, { costo: 0.5 });
check('9b. el Encargado por debajo del límite tampoco', r.ok && r.r.pendiente === false && (await st('SAL')) === 3, r.error || JSON.stringify(r.r));
r = await merma(ENC, 'inv28-op-0008', 'SAL', 1, { motivo: 'Venta' });
check('9c. un motivo que no es de merma: no', !r.ok && /salida_datos_invalidos/.test(r.error), r.error);

// 10
r = await merma(ENC, 'inv28-op-0009', 'HARINA', 2, { local: 'L2' });
const e9 = (await db.query(`select datos from public.movimientos_stock where operation_id = 'inv28-op-0009'`)).rows;
check('10. local con espacios: usa la salida por espacios y guarda el responsable', r.ok && r.r.pendiente === false && (await st('HARINA', 'L2')) === 8
  && e9.length === 1 && e9[0].datos.espacio === true && e9[0].datos.actorNombre === 'Encargado Prueba' && e9[0].datos.tipoAplicacion === 'MERMA', r.error || JSON.stringify([r.r, e9]));

// 11
r = await como(ENC, `select public.registrar_salida_stock('E1','L1','SAL','directa-0001',1,'Caducidad',null,0,null) r`);
check('11a. la salida antigua ya no se puede llamar directamente', !r.ok && /permission denied|permiso/i.test(r.error), r.error);
r = await como(ENC, `select private.registrar_salida_stock('E1','L1','SAL','directa-0002',1,'Caducidad',null,0,null) r`);
check('11b. tampoco la interna', !r.ok && /permission denied|permiso/i.test(r.error), r.error);
r = await como(ENC, `select public.registrar_salida_stock_espacio('directa-0003','E1','L2','HARINA',1,'Caducidad',null,0,null,null) r`);
check('11c. tampoco la de espacios', !r.ok && /permission denied|permiso/i.test(r.error), r.error);

// 12
r = await como(CAJ, 'select count(*)::int n from public.inv28_mermas_pendientes');
check('12a. Cajero/a no ve las mermas pendientes', r.ok && r.r === 0, r.error || JSON.stringify(r.rows));
r = await como(ENC, 'select count(*)::int n from public.inv28_mermas_pendientes');
check('12b. el Encargado sí', r.ok && r.r === 2, r.error || JSON.stringify(r.rows));
r = await como(ENC, `update public.inv28_mermas_pendientes set estado = 'APROBADA'`);
check('12c. nadie cambia la tabla a mano', !r.ok && /permission denied|permiso/i.test(r.error), r.error);

const acl = (await db.query(`select
  has_function_privilege('anon','public.inv28_registrar_merma(text,text,text,text,numeric,text,text,numeric,text)','execute') a1,
  has_function_privilege('authenticated','public.inv28_registrar_merma(text,text,text,text,numeric,text,text,numeric,text)','execute') u1,
  has_function_privilege('anon','public.inv28_resolver_merma(text,boolean,text)','execute') a2,
  has_function_privilege('authenticated','public.inv28_resolver_merma(text,boolean,text)','execute') u2,
  has_function_privilege('anon','public.inv28_fijar_limite_merma(text,numeric)','execute') a3,
  has_function_privilege('authenticated','public.inv28_fijar_limite_merma(text,numeric)','execute') u3`)).rows[0];
check('permisos: anon no; authenticated sí', !acl.a1 && acl.u1 && !acl.a2 && acl.u2 && !acl.a3 && acl.u3, JSON.stringify(acl));

// 13
r = await limite(PROP, 1);
r = await merma(ENC, 'inv28-op-0010', 'SAL', 3, { costo: 0.5 });
const d1 = await exec(db, DESHACER);
check('13c. con mermas pendientes, el «deshacer» se niega', !d1.ok && /INV28_DESHACER:hay_pendientes/.test(d1.error), d1.error);
await resolver(PROP, 'inv28-op-0010', false, 'Prueba del deshacer');
r = await limite(PROP, null);
check('3e. el Propietario puede quitar el límite', r.ok && r.r.limite === null, r.error || JSON.stringify(r.r));
const d2 = await exec(db, DESHACER);
const resto = (await db.query(`select to_regprocedure('public.inv28_registrar_merma(text,text,text,text,numeric,text,text,numeric,text)') f,
  to_regclass('public.inv28_mermas_pendientes') t,
  to_regprocedure('private.inv28_puede_ver_mermas(text,text)') pv,
  has_function_privilege('authenticated','public.registrar_salida_stock(text,text,text,text,numeric,text,text,numeric,text)','execute') s1,
  has_function_privilege('authenticated','public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text)','execute') s2,
  (select count(*)::int from public.movimientos_stock) m`)).rows[0];
check('13d. el «deshacer» quita lo nuevo, devuelve las salidas antiguas y conserva los movimientos', d2.ok && resto.f === null && resto.t === null && resto.pv === null && resto.s1 && resto.s2 && resto.m === 6, d2.error || JSON.stringify(resto));

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
