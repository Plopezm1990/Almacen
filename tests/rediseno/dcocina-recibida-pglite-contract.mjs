/**
 * D-cocina (20/12/2026): botón «Recibida» en «Cocina y comandas».
 *
 *   (cd tests/f3/a09 && npm ci)   # una vez, instala PGlite
 *   node tests/rediseno/dcocina-recibida-pglite-contract.mjs
 *
 * Qué se usa:
 *   - La migración 20261220150000_dcocina_confirmar_recepcion_comanda.sql, tal cual.
 *   - Las comprobaciones (CHECK) reales de comandas_preparacion y efectos_pendientes (estado, ruta y lease).
 *   - abc_operacion_iniciar / abc_operacion_completar simplificadas con la misma regla de repetición
 *     (mismo operation_id y misma petición = mismo resultado; otra petición = operation_id_conflict).
 *   - Permiso y sesión de terminal simplificados: permiten salvo que la prueba los niegue.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261220150000_dcocina_confirmar_recepcion_comanda.sql'), 'utf8');

let fallos = 0;
const check = (nombre, ok, extra = '') => {
  console.log(`${ok ? '[OK]  ' : '[FALLO]'} ${nombre}${extra && !ok ? ' — ' + extra : ''}`);
  if (!ok) fallos++;
};

const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth; create schema private;
  grant usage on schema public, auth, private to anon, authenticated, service_role;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true)::json->>'sub','')::uuid $$;
  grant execute on function auth.uid() to public;

  create table private.niega(clave text primary key);
  create function private.abc_a10_tiene_capacidad(p_e text, p_l text, p_c text) returns boolean language sql stable
    security definer set search_path to '' as
    $$ select auth.uid() is not null and p_e='E1' and p_l='L1'
         and not exists(select 1 from private.niega where clave in (p_c,'TODO')) $$;
  create function private.abc_terminal_sesion_operativa(p_e text, p_l text, p_t uuid, p_s uuid) returns boolean
    language sql stable security definer set search_path to '' as
    $$ select p_t is not null and p_s is not null and not exists(select 1 from private.niega where clave='SESION') $$;

  create table public.abc_operaciones(operation_id text primary key, empresa_id text, local_id text, command_type text,
    request jsonb, status text, resultado jsonb);
  create function private.abc_operacion_iniciar(p_op text, p_e text, p_l text, p_cmd text, p_req jsonb, p_t uuid)
    returns jsonb language plpgsql security definer set search_path to '' as $$
    declare v public.abc_operaciones%rowtype;
    begin
      if auth.uid() is null then raise exception 'abc_no_autenticado'; end if;
      select * into v from public.abc_operaciones where operation_id=p_op for update;
      if found then
        if v.command_type is distinct from p_cmd or v.request is distinct from p_req then raise exception 'operation_id_conflict'; end if;
        return jsonb_build_object('ok',true,'replayed',true,'resultado',v.resultado);
      end if;
      insert into public.abc_operaciones values (p_op,p_e,p_l,p_cmd,p_req,'PROCESANDO',null);
      return jsonb_build_object('ok',true,'replayed',false);
    end $$;
  create function private.abc_operacion_completar(p_op text, p_res jsonb) returns jsonb language plpgsql
    security definer set search_path to '' as $$
    begin
      update public.abc_operaciones set status='COMPLETADA', resultado=p_res where operation_id=p_op and status='PROCESANDO';
      if not found then raise exception 'abc_operacion_no_procesando'; end if;
      return p_res;
    end $$;

  create table public.comandas_preparacion(
    id uuid primary key, empresa_id text not null, local_id text not null, pedido_id uuid not null, estacion_id uuid,
    operation_id text not null, tipo text not null, route_key text not null default 'r', estado text not null,
    version bigint not null default 1, created_by uuid not null, created_at timestamptz not null default now(),
    received_at timestamptz, received_worker_ref text,
    constraint a10_comanda_estado check (estado = any (array['PENDIENTE','RECIBIDA','BLOQUEADA'])),
    constraint a10_comanda_ruta_estado check (((estacion_id is null) and (estado='BLOQUEADA'))
      or ((estacion_id is not null) and (estado = any (array['PENDIENTE','RECIBIDA'])))),
    constraint a10_comanda_tipo check (tipo = any (array['NUEVA','CAMBIO','CANCELACION'])),
    constraint a10_comanda_version check (version >= 1)
  );
  create table public.efectos_pendientes(
    id uuid primary key, empresa_id text not null, local_id text not null, abc_command_id text, tipo text not null,
    dedupe_key text not null, payload jsonb not null, estado text not null, attempt_count int not null default 0,
    next_attempt_at timestamptz, locked_at timestamptz, lease_until timestamptz, worker_ref text,
    completed_at timestamptz, last_error text,
    constraint abc_efecto_estado check (estado = any (array['PENDIENTE','EN_PROCESO','COMPLETADO','ERROR','ABANDONADO'])),
    constraint abc_efecto_lease_consistente check (
      ((estado='EN_PROCESO') and (locked_at is not null) and (lease_until is not null) and (lease_until > locked_at)
        and (nullif(btrim(worker_ref),'') is not null) and (completed_at is null) and (next_attempt_at is null))
      or ((estado = any (array['PENDIENTE','ERROR'])) and (locked_at is null) and (lease_until is null) and (worker_ref is null)
        and (completed_at is null) and (next_attempt_at is not null))
      or ((estado='COMPLETADO') and (locked_at is null) and (lease_until is null) and (worker_ref is null)
        and (completed_at is not null) and (next_attempt_at is null))
      or ((estado='ABANDONADO') and (locked_at is null) and (lease_until is null) and (worker_ref is null)
        and (completed_at is null) and (next_attempt_at is null)))
  );
  create table public.abc_eventos(id bigserial primary key, empresa_id text not null, local_id text not null,
    operation_id text not null, aggregate_type text not null, aggregate_id text not null, event_type text not null,
    payload jsonb not null default '{}'::jsonb, actor_user_id uuid not null, terminal_id uuid, occurred_at timestamptz not null,
    operating_day date not null, executor_kind text not null default 'USER', executor_ref text);
`);
await db.exec(MIG);
check('la migración se aplica', true);

const U = '1dfacd89-0000-0000-0000-000000000001';
const T = 'aaaaaaaa-0000-0000-0000-000000000001', S = '11111111-1111-1111-1111-111111111111';
const EST = 'eeeeeeee-0000-0000-0000-000000000001', PED = 'dddddddd-0000-0000-0000-000000000001';
const C1 = 'c0000000-0000-0000-0000-000000000001', C2 = 'c0000000-0000-0000-0000-000000000002';
const C3 = 'c0000000-0000-0000-0000-000000000003', C4 = 'c0000000-0000-0000-0000-000000000004';
const CX = 'c0000000-0000-0000-0000-0000000000ff';
await db.exec(`
  insert into public.comandas_preparacion(id,empresa_id,local_id,pedido_id,estacion_id,operation_id,tipo,estado,created_by) values
    ('${C1}','E1','L1','${PED}','${EST}','op.c1','NUEVA','PENDIENTE','${U}'),
    ('${C2}','E1','L1','${PED}','${EST}','op.c2','CANCELACION','PENDIENTE','${U}'),
    ('${C3}','E1','L1','${PED}',null,'op.c3','NUEVA','BLOQUEADA','${U}'),
    ('${C4}','E1','L1','${PED}','${EST}','op.c4','NUEVA','RECIBIDA','${U}'),
    ('${CX}','E2','LX','${PED}','${EST}','op.cx','NUEVA','PENDIENTE','${U}');
  update public.comandas_preparacion set received_at='2026-12-20 10:00', received_worker_ref='impresora', version=2 where id='${C4}';
  insert into public.efectos_pendientes(id,empresa_id,local_id,tipo,dedupe_key,payload,estado,next_attempt_at,attempt_count,last_error) values
    ('f0000000-0000-0000-0000-000000000001','E1','L1','KITCHEN_COMANDA','k1','{"comanda_id":"${C1}"}','PENDIENTE',now(),0,null),
    ('f0000000-0000-0000-0000-000000000002','E1','L1','KITCHEN_COMANDA','k2','{"comanda_id":"${C1}"}','ERROR',now(),3,'sin impresora'),
    ('f0000000-0000-0000-0000-000000000003','E1','L1','KITCHEN_COMANDA_REIMPRESION','k3','{"comanda_id":"${C1}"}','PENDIENTE',now(),0,null),
    ('f0000000-0000-0000-0000-000000000005','E1','L1','KITCHEN_COMANDA','k5','{"comanda_id":"${C2}"}','PENDIENTE',now(),0,null),
    ('f0000000-0000-0000-0000-000000000006','E1','L1','KITCHEN_COMANDA_CANCELACION','k6','{"comanda_id":"${C2}"}','PENDIENTE',now(),0,null);
  insert into public.efectos_pendientes(id,empresa_id,local_id,tipo,dedupe_key,payload,estado,locked_at,lease_until,worker_ref) values
    ('f0000000-0000-0000-0000-000000000004','E1','L1','KITCHEN_COMANDA','k4','{"comanda_id":"${C1}"}','EN_PROCESO',now(),now()+interval '1 minute','puente-1');
  grant select on all tables in schema public to authenticated;
`);

async function como(sql, params = [], uid = U) {
  await db.exec('begin');
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(uid ? { sub: uid } : {})]);
    await db.exec('set local role authenticated');
    const r = await db.query(sql, params);
    await db.exec('commit');
    return { ok: true, filas: r.rows };
  } catch (e) {
    await db.exec('rollback');
    return { ok: false, error: e.message };
  }
}
const recibir = (op, comanda, { emp = 'E1', loc = 'L1', terminal = T, sesion = S, dia = '2026-12-20', uid = U } = {}) => como(
  `select public.abc_confirmar_recepcion_comanda($1,$2,$3,$4,$5,$6,$7) r`, [op, emp, loc, comanda, terminal, sesion, dia], uid);
const fila = async (sql) => (await db.query(sql)).rows[0];
const cuenta = async (sql) => Number((await db.query(sql)).rows[0].n);

// ---- Rechazos ------------------------------------------------------------------------------------
await db.exec(`insert into private.niega values ('ABC_COMANDA_VER')`);
let r = await recibir('a10.ui.recibida.c1.0001', C1);
check('sin permiso de ver comandas: rechazado', !r.ok && /comanda_recibir_no_autorizado/.test(r.error), r.error);
await db.exec(`delete from private.niega`);

r = await recibir('a10.ui.recibida.c1.0001', C1, { uid: null });
check('sin usuario: rechazado', !r.ok && /no_autorizado/.test(r.error), r.error);

r = await recibir('a10.ui.recibida.c1.0001', C1, { terminal: null });
check('sin terminal: rechazado', !r.ok && /parametros_invalidos/.test(r.error), r.error);

await db.exec(`insert into private.niega values ('SESION')`);
r = await recibir('a10.ui.recibida.c1.0001', C1);
check('terminal sin sesión de caja abierta: rechazado', !r.ok && /terminal_sesion_no_operativa/.test(r.error), r.error);
await db.exec(`delete from private.niega`);

r = await recibir('a10.ui.recibida.c3.0001', C3);
check('comanda bloqueada (sin estación): rechazada', !r.ok && /comanda_sin_estacion/.test(r.error), r.error);
r = await recibir('a10.ui.recibida.cx.0001', CX);
check('comanda de otra empresa con la empresa propia: no encontrada', !r.ok && /comanda_no_encontrada/.test(r.error), r.error);
r = await recibir('a10.ui.recibida.cx.0002', CX, { emp: 'E2', loc: 'LX' });
check('comanda de otra empresa pidiendo esa empresa: sin permiso', !r.ok && /comanda_recibir_no_autorizado/.test(r.error), r.error);
check('ningún rechazo deja operación, evento ni cambio', await cuenta(`select count(*) n from public.abc_operaciones`) === 0
  && await cuenta(`select count(*) n from public.abc_eventos`) === 0
  && await cuenta(`select count(*) n from public.comandas_preparacion where estado='RECIBIDA'`) === 1);

// ---- Recibida ------------------------------------------------------------------------------------
r = await recibir('a10.ui.recibida.c1.0001', C1);
check('comanda PENDIENTE: pasa a RECIBIDA', r.ok && r.filas[0].r.ok === true && r.filas[0].r.ya_recibida === false, r.error);
const c1 = await fila(`select * from public.comandas_preparacion where id='${C1}'`);
check('… con hora, autor «cocina:<usuario>» y versión + 1', c1.estado === 'RECIBIDA' && c1.received_at && c1.received_worker_ref === `cocina:${U}` && Number(c1.version) === 2);
check('… sus avisos de cocina pendientes y con error quedan COMPLETADOS (2)', r.ok && r.filas[0].r.efectos_completados === 2
  && await cuenta(`select count(*) n from public.efectos_pendientes where id in ('f0000000-0000-0000-0000-000000000001','f0000000-0000-0000-0000-000000000002')
     and estado='COMPLETADO' and completed_at is not null and next_attempt_at is null and last_error is null`) === 2);
check('… la reimpresión pedida no se toca', (await fila(`select estado from public.efectos_pendientes where id='f0000000-0000-0000-0000-000000000003'`)).estado === 'PENDIENTE');
check('… el aviso que un trabajador tiene en curso no se toca', (await fila(`select estado, worker_ref from public.efectos_pendientes where id='f0000000-0000-0000-0000-000000000004'`)).worker_ref === 'puente-1');
const ev = await fila(`select * from public.abc_eventos where aggregate_id='${C1}'`);
check('… y queda el evento COMANDA_ENTREGA_CONFIRMADA (origen COCINA_PANTALLA, usuario, terminal, día)', ev && ev.event_type === 'COMANDA_ENTREGA_CONFIRMADA'
  && ev.payload.origen === 'COCINA_PANTALLA' && ev.payload.efectos_completados === 2 && ev.actor_user_id === U && ev.terminal_id === T
  && String(ev.operating_day.toISOString?.() || ev.operating_day).startsWith('2026-12-20') && ev.operation_id === 'a10.ui.recibida.c1.0001');

r = await recibir('a10.ui.recibida.c1.0001', C1);
check('repetir la misma petición: mismo resultado, sin otro evento ni otra versión', r.ok && r.filas[0].r.ya_recibida === false
  && await cuenta(`select count(*) n from public.abc_eventos where aggregate_id='${C1}'`) === 1
  && Number((await fila(`select version from public.comandas_preparacion where id='${C1}'`)).version) === 2, r.error);

r = await recibir('a10.ui.recibida.c1.0001', C2);
check('el mismo operation_id para otra comanda: conflicto', !r.ok && /operation_id_conflict/.test(r.error), r.error);

r = await recibir('a10.ui.recibida.c1.0002', C1);
check('pulsar otra vez en una comanda ya recibida: correcto, sin cambios', r.ok && r.filas[0].r.ya_recibida === true
  && await cuenta(`select count(*) n from public.abc_eventos where aggregate_id='${C1}'`) === 1
  && Number((await fila(`select version from public.comandas_preparacion where id='${C1}'`)).version) === 2, r.error);

r = await recibir('a10.ui.recibida.c4.0001', C4);
const c4 = await fila(`select * from public.comandas_preparacion where id='${C4}'`);
check('comanda ya recibida por la impresora: no cambia su hora ni su autor', r.ok && r.filas[0].r.ya_recibida === true
  && c4.received_worker_ref === 'impresora' && Number(c4.version) === 2, r.error);

r = await recibir('a10.ui.recibida.c2.0001', C2);
check('comanda de anulación: también se puede marcar recibida y cierra sus avisos (2)', r.ok && r.filas[0].r.efectos_completados === 2
  && (await fila(`select estado from public.comandas_preparacion where id='${C2}'`)).estado === 'RECIBIDA', r.error);

// ---- Permisos y migración --------------------------------------------------------------------------
const acl = (await fila(`select proacl::text acl from pg_proc where proname='abc_confirmar_recepcion_comanda'`)).acl;
check('EXECUTE solo para authenticated', /authenticated=X/.test(acl) && !/anon=X|service_role=X|(^|[{,])=X/.test(acl), acl);
check('es SECURITY DEFINER con search_path vacío', (await fila(`select prosecdef s, proconfig::text c from pg_proc where proname='abc_confirmar_recepcion_comanda'`)).s === true
  && /search_path=(\\"\\")?"?[},]/.test((await fila(`select proconfig::text c from pg_proc where proname='abc_confirmar_recepcion_comanda'`)).c));
let dos;
try { await db.exec(MIG); dos = false; } catch (e) { dos = /DCOCINA_PREFLIGHT_FALLO/.test(e.message); }
check('aplicarla dos veces se rechaza en la comprobación previa', dos);
check('la migración no cambia ninguna función existente', !/create or replace function/i.test(MIG)
  && (MIG.match(/create function/gi) || []).length === 1);

console.log(`DCOCINA_RECIBIDA=${fallos ? 'FAIL' : 'PASS'}${fallos ? ` (${fallos})` : ''}`);
process.exit(fallos ? 1 : 0);
