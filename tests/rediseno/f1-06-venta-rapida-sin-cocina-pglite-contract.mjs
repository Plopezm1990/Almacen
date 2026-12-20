/**
 * Contrato PGlite de la migración
 *   supabase/migrations/20261212120000_f1_06_venta_rapida_sin_cocina.sql
 *
 *   node tests/rediseno/f1-06-venta-rapida-sin-cocina-pglite-contract.mjs
 *
 * Hallazgo F1-06 (Fase 1, 12/12/2026): la venta rápida envía el pedido a cocina; cada envío crea una comanda y
 * un efecto KITCHEN_COMANDA que nadie consume, y el efecto PENDIENTE bloquea el cierre definitivo de la caja.
 *
 * Qué se fija:
 *   1. ANTES (definiciones vivas de producción): enviar + completar la venta rápida deja comanda y efecto
 *      pendiente. Y completar un pedido con líneas aún CONFIRMADA no hace nada (el cliente nuevo lo detecta
 *      y envía como siempre: por eso el orden de despliegue da igual).
 *   2. DESPUÉS, sobre producción y sobre QA (textos distintos): la venta rápida que llega con líneas
 *      CONFIRMADA envía y sirve sin comanda ni efecto; el envío normal (mesa) sigue creando comanda y efecto;
 *      la versión se sigue comprobando; permisos.
 *   3. Idempotente; falla en voz alta si la forma esperada no está.
 *
 * Las definiciones de partida son las VIVAS (docs/rediseno/auditoria-tpv/ensayo-f5/prod-antes/ y qa-antes/,
 * comprobadas con md5(pg_get_functiondef) el 12/12/2026). private.abc_venta_rapida_interna es copia literal de
 * la real; el resto de funciones auxiliares (envío, transición de línea, encolado) son dobles.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const leer = (rel) => readFile(path.join(raiz, rel), 'utf8');
const MIG = await leer('supabase/migrations/20261212120000_f1_06_venta_rapida_sin_cocina.sql');
const PROD_TRIG = await leer('docs/rediseno/auditoria-tpv/ensayo-f5/prod-antes/abc_a10_procesar_transiciones_linea.sql');
const PROD_VR = await leer('docs/rediseno/auditoria-tpv/ensayo-f5/prod-antes/abc_completar_venta_rapida.sql');
const QA_TRIG = await leer('docs/rediseno/auditoria-tpv/ensayo-f5/qa-antes/abc_a10_procesar_transiciones_linea.sql');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function intenta(db, sql, params) {
  try { return { ok: true, filas: (await db.query(sql, params)).rows }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}

const E = 'EMP-F106', L = 'LOC-F106', HOY = '2026-12-12';
const T1 = 'a0000000-0000-4000-8000-000000000001';
const S1 = 'd0000000-0000-4000-8000-000000000001';
const EST = 'e0000000-0000-4000-8000-000000000001';

const ANDAMIO = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  create function auth.uid() returns uuid language sql stable as $$ select '11111111-1111-4111-8111-111111111111'::uuid $$;
  create function private.abc_tiene_capacidad(a text, b text, c text) returns boolean language sql stable as $$ select true $$;
  create function private.abc_terminal_sesion_operativa(a text, b text, c uuid, d uuid) returns boolean language sql stable as $$ select true $$;

  -- Copia literal de 20261127110000 (H-37).
  create or replace function private.abc_venta_rapida_interna()
  returns boolean language sql stable set search_path = ''
  as $$ select coalesce(current_setting('app.abc_venta_rapida', true), '') = txid_current()::text $$;

  create table public.abc_eventos (id bigserial primary key, empresa_id text, local_id text, operation_id text, aggregate_type text, aggregate_id text, event_type text, payload jsonb, actor_user_id uuid, terminal_id uuid, occurred_at timestamptz, operating_day date);
  create table public.cuentas_comerciales (id uuid primary key, empresa_id text, local_id text, modalidad text);
  create table public.pedidos_tpv (id uuid primary key, empresa_id text, local_id text, cuenta_id uuid, estado text, version bigint, currency_code text default 'EUR', created_operating_day date);
  create table public.pedido_lineas (id uuid primary key, empresa_id text, local_id text, pedido_id uuid, producto_id text, cantidad numeric, estado text, version bigint default 1);
  create table public.pedido_linea_transiciones (id bigserial primary key, empresa_id text, local_id text, pedido_id uuid, linea_id uuid, operation_id text,
    estado_anterior text, estado_nuevo text, motivo text, actor_user_id uuid, terminal_id uuid, session_id uuid, occurred_at timestamptz, operating_day date, metadata jsonb);
  create table public.comandas_preparacion (id uuid primary key default gen_random_uuid(), empresa_id text, local_id text, pedido_id uuid, estacion_id uuid,
    operation_id text, tipo text, route_key text, estado text, version bigint, created_by uuid, unique (empresa_id, operation_id, route_key, tipo));
  create table public.comanda_lineas (id bigserial primary key, empresa_id text, local_id text, comanda_id uuid, pedido_id uuid, linea_id uuid, accion text,
    estado_anterior text, estado_objetivo text, linea_version bigint, producto_id text, cantidad numeric, nota text, decision_merma text, snapshot jsonb,
    unique (comanda_id, linea_id, accion));
  create table public.efectos_pendientes (id bigserial primary key, comanda_id uuid, tipo text, estado text);

  -- Dobles de A-10.
  create function private.abc_a10_estacion_producto(e text, l text, p text) returns uuid language sql stable as $$ select '${EST}'::uuid $$;
  create function private.abc_a10_snapshot_linea(e text, l text, li uuid) returns jsonb language sql stable as $$ select '{}'::jsonb $$;
  create function private.abc_a10_producto_requiere_preparacion(e text, l text, p text, c text) returns boolean language sql stable as $$ select true $$;
  create function private.abc_a10_encolar_comanda(p uuid) returns void language sql as $$
    insert into public.efectos_pendientes(comanda_id, tipo, estado)
    select id, case when tipo='NUEVA' then 'KITCHEN_COMANDA' else 'KITCHEN_COMANDA_CANCELACION' end, 'PENDIENTE'
      from public.comandas_preparacion where id = p and estacion_id is not null $$;

  -- Doble del envío: lo esencial de public.abc_enviar_pedido (versión, CONFIRMADA -> ENVIADA con transición).
  create function public.abc_enviar_pedido(p_operation_id text, p_empresa_id text, p_local_id text, p_pedido_id uuid,
    p_expected_pedido_version bigint, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
  returns jsonb language plpgsql security definer set search_path = '' as $$
  declare v_p public.pedidos_tpv%rowtype; v_v bigint;
  begin
    select * into v_p from public.pedidos_tpv where empresa_id=p_empresa_id and local_id=p_local_id and id=p_pedido_id for update;
    if v_p.estado <> 'ABIERTO' then raise exception 'pedido_no_enviable'; end if;
    if v_p.version <> p_expected_pedido_version then raise exception 'pedido_version_conflict'; end if;
    insert into public.pedido_linea_transiciones(empresa_id,local_id,pedido_id,linea_id,operation_id,estado_anterior,estado_nuevo,actor_user_id,terminal_id,session_id,occurred_at,operating_day,metadata)
    select empresa_id,local_id,pedido_id,id,p_operation_id,estado,'ENVIADA',auth.uid(),p_terminal_id,p_session_id,now(),p_operating_day,'{}'::jsonb
      from public.pedido_lineas where empresa_id=p_empresa_id and local_id=p_local_id and pedido_id=p_pedido_id and estado='CONFIRMADA';
    update public.pedido_lineas set estado='ENVIADA', version=version+1
     where empresa_id=p_empresa_id and local_id=p_local_id and pedido_id=p_pedido_id and estado='CONFIRMADA';
    update public.pedidos_tpv set estado='ENVIADO', version=version+1 where id=p_pedido_id returning version into v_v;
    return jsonb_build_object('ok',true,'pedido_id',p_pedido_id,'estado','ENVIADO','pedido_version',v_v);
  end $$;

  -- Doble de la transición de línea (EN_PREPARACION, PREPARADA, SERVIDA).
  create function private.abc_transicionar_linea_operativa(p_obj text, p_op text, p_e text, p_l text, p_linea uuid,
    p_lv bigint, p_pv bigint, p_t uuid, p_s uuid, p_d date)
  returns jsonb language plpgsql security definer set search_path = '' as $$
  declare v_l public.pedido_lineas%rowtype; v_pv bigint;
  begin
    select * into v_l from public.pedido_lineas where id=p_linea for update;
    if v_l.version <> p_lv then raise exception 'linea_version_conflict'; end if;
    insert into public.pedido_linea_transiciones(empresa_id,local_id,pedido_id,linea_id,operation_id,estado_anterior,estado_nuevo,actor_user_id,terminal_id,session_id,occurred_at,operating_day,metadata)
    values (p_e,p_l,v_l.pedido_id,p_linea,p_op,v_l.estado,p_obj,auth.uid(),p_t,p_s,now(),p_d,'{}'::jsonb);
    update public.pedido_lineas set estado=p_obj, version=version+1 where id=p_linea;
    update public.pedidos_tpv set version=version+1,
           estado=case when p_obj='SERVIDA' then 'SERVIDO' else estado end
     where id=v_l.pedido_id returning version into v_pv;
    return jsonb_build_object('linea_version', v_l.version+1, 'pedido_version', v_pv);
  end $$;
`;
const DISPARADOR = `
  create trigger a10_pedido_linea_transiciones_comandas
  after insert on public.pedido_linea_transiciones
  referencing new table as a10_new_transitions
  for each statement execute function private.abc_a10_procesar_transiciones_linea();
`;

// Pedido de barra con dos líneas CONFIRMADA (versión 3, como tras confirmar dos líneas).
let n = 0;
async function pedido(db, modalidad = 'BARRA') {
  n++;
  const h = (k) => `c${String(n).padStart(7, '0')}-0000-4000-8000-00000000000${k}`;
  await db.exec(`
    insert into public.cuentas_comerciales(id,empresa_id,local_id,modalidad) values ('${h(1)}','${E}','${L}','${modalidad}');
    insert into public.pedidos_tpv(id,empresa_id,local_id,cuenta_id,estado,version,created_operating_day) values ('${h(2)}','${E}','${L}','${h(1)}','ABIERTO',3,'${HOY}');
    insert into public.pedido_lineas(id,empresa_id,local_id,pedido_id,producto_id,cantidad,estado,version) values
      ('${h(3)}','${E}','${L}','${h(2)}','CAFE',1,'CONFIRMADA',2),('${h(4)}','${E}','${L}','${h(2)}','TOSTADA',1,'CONFIRMADA',2);`);
  return h(2);
}
const version = async (db, p) => Number((await db.query(`select version from public.pedidos_tpv where id=$1`, [p])).rows[0].version);
const enviar = async (db, p) => intenta(db,
  `select public.abc_enviar_pedido($1,'${E}','${L}',$2,$3,'${T1}','${S1}','${HOY}') r`, [`a05.2.send.${p}`, p, await version(db, p)]);
const completar = async (db, p, v) => intenta(db,
  `select public.abc_completar_venta_rapida($1,'${E}','${L}',$2,$3,'${T1}','${S1}','${HOY}') r`,
  [`a05.3.venta_rapida.${p}`, p, v ?? await version(db, p)]);
const cocina = async (db, p) => (await db.query(`select
    (select count(*) from public.comandas_preparacion where pedido_id=$1)::int comandas,
    (select count(*) from public.efectos_pendientes e join public.comandas_preparacion c on c.id=e.comanda_id where c.pedido_id=$1 and e.estado='PENDIENTE')::int efectos`, [p])).rows[0];
const estados = async (db, p) => (await db.query(`select string_agg(estado, ',' order by id) s from public.pedido_lineas where pedido_id=$1`, [p])).rows[0].s;
const def = async (db, f) => (await db.query(`select pg_get_functiondef(to_regprocedure($1)) d`, [f])).rows[0].d;
const VR = 'public.abc_completar_venta_rapida(text,text,text,uuid,bigint,uuid,uuid,date)';
const TRIG = 'private.abc_a10_procesar_transiciones_linea()';
async function base(trig) {
  const db = new PGlite();
  await db.exec(ANDAMIO);
  await db.exec(trig);
  await db.exec(DISPARADOR);
  await db.exec(PROD_VR);
  return db;
}

console.log('== 1. ANTES (producción) ==');
const db = await base(PROD_TRIG);
const p1 = await pedido(db);
const e1 = await enviar(db, p1);
const c1 = await completar(db, p1);
const k1 = await cocina(db, p1);
check('1. Flujo actual (enviar y completar): la venta se completa', e1.ok && c1.ok && (await estados(db, p1)) === 'SERVIDA,SERVIDA', e1.error || c1.error);
check('1. … y deja comanda y efecto KITCHEN_COMANDA PENDIENTE (lo que bloquea el cierre)', k1.comandas === 1 && k1.efectos === 1, JSON.stringify(k1));

const p2 = await pedido(db);
const c2 = await completar(db, p2);
check('1. Servidor sin la migración: completar con líneas CONFIRMADA no las toca (el cliente nuevo envía entonces como siempre)',
  c2.ok && c2.filas[0].r.lineas.every((l) => l.estado === 'CONFIRMADA'), c2.error || JSON.stringify(c2.filas?.[0]?.r));

console.log('\n== 2. DESPUÉS ==');
for (const [nombre, trig] of [['producción', PROD_TRIG], ['QA', QA_TRIG]]) {
  const d = nombre === 'producción' ? db : await base(trig);
  const m = await exec(d, MIG);
  check(`2. [${nombre}] La migración se aplica sobre la definición viva`, m.ok, m.error);

  const p = await pedido(d);
  const c = await completar(d, p);
  const k = await cocina(d, p);
  check(`2. [${nombre}] Venta rápida con líneas CONFIRMADA: envía y sirve en una sola llamada`,
    c.ok && (await estados(d, p)) === 'SERVIDA,SERVIDA' && c.filas[0].r.lineas.every((l) => l.estado === 'SERVIDA'), c.error);
  check(`2. [${nombre}] … sin comanda ni efecto de cocina`, k.comandas === 0 && k.efectos === 0, JSON.stringify(k));
  check(`2. [${nombre}] … y la respuesta trae la versión final del pedido`, c.ok && Number(c.filas[0].r.pedido_version) === await version(d, p));
  const tr = (await d.query(`select count(*) filter (where estado_nuevo='ENVIADA')::int env, count(*)::int t from public.pedido_linea_transiciones where pedido_id=$1`, [p])).rows[0];
  check(`2. [${nombre}] … y queda el rastro completo de transiciones (CONFIRMADA→ENVIADA→…→SERVIDA)`, tr.env === 2 && tr.t === 8, JSON.stringify(tr));

  const pm = await pedido(d, 'MESA');
  const em = await enviar(d, pm);
  const km = await cocina(d, pm);
  check(`2. [${nombre}] Envío normal (mesa): sigue creando comanda y efecto`, em.ok && km.comandas === 1 && km.efectos === 1, em.error || JSON.stringify(km));

  const pv = await pedido(d);
  const cv = await completar(d, pv, 2);
  check(`2. [${nombre}] Versión antigua con líneas CONFIRMADA: pedido_version_conflict`, !cv.ok && /pedido_version_conflict/.test(cv.error), cv.error);
  check(`2. [${nombre}] … y no se envía nada`, (await estados(d, pv)) === 'CONFIRMADA,CONFIRMADA' && (await cocina(d, pv)).comandas === 0);

  const pr = await pedido(d);
  await completar(d, pr);
  const cr = await completar(d, pr, 3);
  check(`2. [${nombre}] Repetir la venta rápida ya servida no falla ni manda nada`, cr.ok && (await cocina(d, pr)).comandas === 0, cr.error);

  const pmb = await pedido(d, 'MESA');
  const cmb = await completar(d, pmb);
  check(`2. [${nombre}] Una mesa no puede usar la venta rápida`, !cmb.ok && /venta_rapida_modalidad_no_permitida/.test(cmb.error), cmb.error);

  const perm = await d.query(`select has_function_privilege('authenticated','${VR}','execute') a, has_function_privilege('anon','${VR}','execute') n,
    has_function_privilege('authenticated','${TRIG}','execute') t`);
  check(`2. [${nombre}] Permisos: authenticated sí, anon no; el disparador no se llama desde fuera`,
    perm.rows[0].a === true && perm.rows[0].n === false && perm.rows[0].t === false);

  console.log(`\n== 3. [${nombre}] Idempotencia y forma esperada ==`);
  const antesT = await def(d, TRIG), antesV = await def(d, VR);
  const m2 = await exec(d, MIG);
  check(`3. [${nombre}] Segunda aplicación: no cambia nada`, m2.ok && (await def(d, TRIG)) === antesT && (await def(d, VR)) === antesV, m2.error);
  if (d !== db) await d.close();
}

const dbRara = await base(PROD_TRIG);
await dbRara.exec(`do $$ begin execute replace(pg_get_functiondef(to_regprocedure('${TRIG}')), E'  v_comanda_id uuid;\\nbegin\\n', E'  v_comanda_id  uuid;\\nbegin\\n'); end $$;`);
const m3 = await exec(dbRara, MIG);
check('3. Falla en voz alta si el disparador no tiene la forma esperada', !m3.ok && /ESTRUCTURA_NO_ENCONTRADA/.test(m3.error), m3.error);
check('3. … y no deja nada a medias (la venta rápida sigue sin cambiar)', !(await def(dbRara, VR)).includes('F1-06'));
await dbRara.close();

const dbRara2 = await base(PROD_TRIG);
await dbRara2.exec(`do $$ begin execute replace(pg_get_functiondef(to_regprocedure('${VR}')), 'perform set_config(', 'perform  set_config('); end $$;`);
const m4 = await exec(dbRara2, MIG);
check('3. Falla en voz alta si la venta rápida no tiene la forma esperada', !m4.ok && /ESTRUCTURA_NO_ENCONTRADA/.test(m4.error), m4.error);
await dbRara2.close();

await db.close();
console.log(`\n${fallos === 0 ? 'OK' : `${fallos} FALLO(S)`}`);
process.exit(fallos === 0 ? 0 : 1);
