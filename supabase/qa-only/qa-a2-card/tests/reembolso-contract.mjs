// H-27b · simulador de reembolso con tarjeta de QA-A2.
// Ejecuta PL/pgSQL en PGlite local; nunca se conecta a QA ni a producción.
// El resolvedor canónico (public.abc_resolver_reembolso) es el de la migración real del repositorio.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const require = createRequire(import.meta.url);
const { PGlite } = require(process.env.A09_PGLITE_PACKAGE_ROOT ??
  join(tmpdir(), 'qa-a2-card-tests/node_modules/@electric-sql/pglite'));
const sql = await readFile(new URL('../reembolso-instalar.sql', import.meta.url), 'utf8');
const source = await readFile(new URL('../../../migrations/20260924003000_abc_f2_m04c_outbox_persistente.sql', import.meta.url), 'utf8');
const start = source.indexOf('create or replace function public.abc_resolver_reembolso(');
const end = source.indexOf('end $$;', start);
assert(start >= 0 && end > start, 'no se encuentra abc_resolver_reembolso en la migración');
const canonical = source.slice(start, end + 'end $$;'.length);
const securitySource = await readFile(new URL('../../../migrations/20261115120000_mfa_politica_opcional.sql', import.meta.url), 'utf8');
function securityFunction(name) {
  const s = securitySource.indexOf(`create or replace function private.${name}()`);
  const e = securitySource.indexOf('$function$;', s);
  assert(s >= 0 && e > s);
  return securitySource.slice(s, e + '$function$;'.length);
}
const db = new PGlite();
let passed = 0;
const uid = '11111111-1111-4111-8111-111111111111';
const otro = '66666666-6666-4666-8666-666666666666';
const it = '22222222-2222-4222-8222-222222222222';
const pay = '33333333-3333-4333-8333-333333333333';
const ref = '77777777-7777-4777-8777-777777777777';
const apl = '88888888-8888-4888-8888-888888888888';
const term = '55555555-5555-4555-8555-555555555555';
const issuer = 'https://qjqorixtkilwsndqayyx.supabase.co/auth/v1';
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql as $$
 select nullif(current_setting('test.uid',true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql as $$
 select jsonb_build_object('iss',current_setting('test.iss',true),'role',current_setting('test.role',true),'aal',current_setting('test.aal',true)) $$;
create table locales(empresa_id text,id text,activo boolean);
create table membresias_usuario(user_id uuid,empresa_id text,local_id text,activo boolean,rol text,todos_locales boolean);
create table pagos(id uuid primary key,empresa_id text,local_id text,checkout_id uuid,
 medio text,estado text,importe_objetivo numeric,payment_currency_code text,sale_currency_code text,
 created_by uuid,resolved_at timestamptz,version int default 1);
create table pago_intentos(id uuid primary key,empresa_id text,local_id text,pago_id uuid,
 abc_command_id text,estado text,requested_amount numeric,payment_currency_code text,
 provider_code text,provider_reference text);
create table reembolsos(id uuid primary key,empresa_id text,local_id text,pago_id uuid,abc_command_id text,
 estado text,payment_currency_code text,importe_solicitado numeric,provider_code text,provider_reference text,
 motivo text,created_by uuid,created_at timestamptz default now(),resolved_at timestamptz,provider_snapshot jsonb,
 aprobado_por uuid,aprobado_at timestamptz);
create table reembolso_aplicaciones(empresa_id text,local_id text,reembolso_id uuid,pago_aplicacion_id uuid);
create table abc_operaciones(operation_id text primary key,empresa_id text,local_id text,terminal_id uuid,request jsonb,resultado jsonb);
create table abc_eventos(empresa_id text,local_id text,operation_id text,aggregate_type text,aggregate_id text,
 event_type text,payload jsonb,actor_user_id uuid,terminal_id uuid,occurred_at timestamptz,
 operating_day date,executor_kind text,executor_ref text);
create table effects(kind text);
create table perfiles(user_id uuid,activo boolean,empleado_id uuid);
create table empleados(id uuid,estado text);
create table private.mfa_politica(empresa_id text,rol text,exigida boolean);
create table efectos_pendientes(id uuid primary key,empresa_id text,local_id text,
 abc_command_id text,tipo text,dedupe_key text,payload jsonb,estado text,attempt_count int,
 last_attempt_at timestamptz,locked_at timestamptz,lease_until timestamptz,worker_ref text,
 completed_at timestamptz,next_attempt_at timestamptz,last_error jsonb,
 unique(empresa_id,dedupe_key));
create function private.abc_operacion_iniciar_sistema(op text,e text,l text,cmd text,req jsonb,u uuid,t uuid,p text)
returns jsonb language plpgsql set search_path=public as $$ declare old abc_operaciones%rowtype; begin
 select * into old from abc_operaciones where operation_id=op;
 if found then
  if old.request is distinct from req then raise exception 'operation_id_conflict'; end if;
  return jsonb_build_object('replayed',true,'resultado',old.resultado);
 end if;
 insert into abc_operaciones values(op,e,l,t,req,null);
 return '{"replayed":false}'::jsonb;
end $$;
create function private.abc_operacion_completar(op text,r jsonb) returns void language sql set search_path=public as $$
 update abc_operaciones set resultado=r where operation_id=op $$;
create function private.abc_bloquear_aplicaciones(e text,l text,ids uuid[]) returns void language sql as $$ select 1 $$;
create function private.abc_completar_efecto_dedupe(e text,k text) returns void language sql set search_path=public as $$
 update efectos_pendientes set estado='COMPLETADO',completed_at=now(),locked_at=null,lease_until=null,worker_ref=null where empresa_id=e and dedupe_key=k;
 insert into effects values('dedupe') $$;
create function private.abc_actualizar_pago_reembolso_estado(e text,l text,p uuid) returns text language plpgsql set search_path=public as $$
 begin insert into effects values('pago_reembolsado'); return 'REEMBOLSADO'; end $$;
`);
await db.exec(securityFunction('mfa_exigida_para_uid'));
await db.exec(securityFunction('la_usuario_activo'));
await db.exec(canonical);
await db.exec(sql);
async function reset() {
  await db.exec(`truncate locales,membresias_usuario,pagos,pago_intentos,reembolsos,reembolso_aplicaciones,abc_operaciones,abc_eventos,effects,perfiles,empleados,private.mfa_politica,efectos_pendientes;
  select set_config('test.uid','${uid}',false),set_config('test.iss','${issuer}',false),set_config('test.role','authenticated',false),set_config('test.aal','aal1',false);
  insert into perfiles values('${uid}',true,null);
  insert into private.mfa_politica values('QA-EMP-A','Propietario',false);
  insert into locales values('QA-EMP-A','QA-A2',true);
  insert into membresias_usuario values('${uid}','QA-EMP-A',null,true,'Propietario',true);
  insert into pagos(id,empresa_id,local_id,checkout_id,medio,estado,importe_objetivo,payment_currency_code,sale_currency_code,created_by)
    values('${pay}','QA-EMP-A','QA-A2','${pay}','TARJETA','CONFIRMADO',0.99,'EUR','EUR','${uid}');
  insert into pago_intentos values('${it}','QA-EMP-A','QA-A2','${pay}','cobro','CONFIRMADO',0.99,'EUR','QA_A2_SIMULADO_TARJETA','QA-A2-CARD-${it}');
  insert into reembolsos(id,empresa_id,local_id,pago_id,abc_command_id,estado,payment_currency_code,importe_solicitado,motivo,created_by,aprobado_por,aprobado_at)
    values('${ref}','QA-EMP-A','QA-A2','${pay}','solicitud','PENDIENTE','EUR',0.99,'Cliente devuelve','${otro}','${uid}',now());
  insert into reembolso_aplicaciones values('QA-EMP-A','QA-A2','${ref}','${apl}');
  insert into abc_operaciones values('solicitud','QA-EMP-A','QA-A2','${term}',null,null);
  insert into efectos_pendientes(id,empresa_id,local_id,abc_command_id,tipo,dedupe_key,payload,estado,attempt_count)
    values('${ref}','QA-EMP-A','QA-A2','aprobacion','PROVIDER_REEMBOLSO','reembolso:${ref}',
      '{"operating_day":"2026-12-13"}'::jsonb,'PENDIENTE',0);`);
}
async function call({empresa='QA-EMP-A',local='QA-A2',id=ref,amount='0.99',outcome='CONFIRMADO',reason=null}={}) {
  return (await db.query('select public.abc_qa_a2_resolver_reembolso($1,$2,$3,$4::numeric,$5,$6) as result',
    [empresa,local,id,amount,outcome,reason])).rows[0].result;
}
async function count(table, where='true') { return Number((await db.query(`select count(*) n from ${table} where ${where}`)).rows[0].n); }
async function check(name, run) { await reset(); await run(); console.log(`PASS ${name}`); passed++; }
async function denied(name, change, args, expected) {
  await check(name, async () => {
    if (change) await db.exec(change);
    const antes = (await db.query('select * from efectos_pendientes order by id')).rows;
    const reembolsosAntes = (await db.query('select * from reembolsos order by id')).rows;
    await assert.rejects(call(args), new RegExp(expected));
    assert.equal(await count('effects'), 0);
    assert.equal(await count('abc_eventos'), 0);
    assert.equal(await count('abc_operaciones'), 1);
    assert.deepEqual((await db.query('select * from efectos_pendientes order by id')).rows, antes);
    assert.deepEqual((await db.query('select * from reembolsos order by id')).rows, reembolsosAntes);
  });
}
try {
  await check('confirmación: reembolso CONFIRMADO, efecto COMPLETADO, auditoría y repetición estable', async () => {
    const a = await call(); const b = await call();
    assert.equal(a.estado, 'CONFIRMADO'); assert.equal(a.qa_simulado, true);
    assert.equal(b.estado, 'CONFIRMADO');
    const r = (await db.query('select * from reembolsos')).rows[0];
    assert.equal(r.estado, 'CONFIRMADO'); assert.equal(r.provider_code, 'QA_A2_SIMULADO_TARJETA');
    assert.equal(r.provider_reference, `QA-A2-REFUND-${ref}`); assert.ok(r.resolved_at);
    assert.equal(await count('efectos_pendientes', "estado='COMPLETADO'"), 1);
    assert.equal(await count('effects', "kind='pago_reembolsado'"), 1);
    assert.equal(await count('abc_eventos', "event_type='REEMBOLSO_RESUELTO'"), 1);
    assert.equal(await count('abc_eventos', "event_type='QA_A2_REEMBOLSO_SIMULADO'"), 1);
    const ev = (await db.query("select * from abc_eventos where event_type='QA_A2_REEMBOLSO_SIMULADO'")).rows[0];
    assert.equal(ev.actor_user_id, uid); assert.equal(ev.terminal_id, term);
    assert.equal(ev.operating_day.toISOString().slice(0, 10), '2026-12-13');
  });
  await check('rechazo: reembolso RECHAZADO sin tocar el pago; repetir con otro motivo es conflicto', async () => {
    const args = { outcome: 'RECHAZADO', reason: 'Ensayo QA' };
    assert.equal((await call(args)).estado, 'RECHAZADO'); await call(args);
    assert.equal(await count('effects', "kind='pago_reembolsado'"), 0);
    assert.equal(await count('efectos_pendientes', "estado='COMPLETADO'"), 1);
    await assert.rejects(call({ ...args, reason: 'Otro motivo' }), /operation_id_conflict/);
    await assert.rejects(call(), /qa_a2_estado_incompatible/);
  });
  await check('importe máximo 5 aceptado', async () => {
    await db.exec('update reembolsos set importe_solicitado=5');
    assert.equal((await call({ amount: '5' })).estado, 'CONFIRMADO');
  });
  await check('membresía de Propietario solo de QA-A2 aceptada', async () => {
    await db.exec("update membresias_usuario set local_id='QA-A2',todos_locales=false"); await call();
  });
  await check('repetición por otro Propietario conserva el actor original', async () => {
    const primero = await call();
    await db.exec(`insert into membresias_usuario values('${term}','QA-EMP-A',null,true,'Propietario',true);
      insert into perfiles values('${term}',true,null);
      select set_config('test.uid','${term}',false)`);
    assert.equal((await call()).estado, primero.estado);
    const { rows } = await db.query("select actor_user_id from abc_eventos where event_type='QA_A2_REEMBOLSO_SIMULADO'");
    assert.equal(rows.length, 1); assert.equal(rows[0].actor_user_id, uid);
    assert.equal(await count('effects', "kind='pago_reembolsado'"), 1);
  });
  await check('se restaura el lock_timeout de quien llama', async () => {
    await db.exec("set lock_timeout='170ms'");
    await call();
    assert.equal((await db.query('show lock_timeout')).rows[0].lock_timeout, '170ms');
    await db.exec('set lock_timeout=0');
  });
  for (const [name, change, error] of [
    ['perfil inactivo', 'update perfiles set activo=false', 'usuario_no_habilitado'],
    ['MFA exigida con aal1', 'update private.mfa_politica set exigida=true', 'usuario_no_habilitado'],
    ['sin efecto', 'delete from efectos_pendientes', 'efecto_requerido'],
    ['efecto de otro local', "update efectos_pendientes set local_id='QA-A1'", 'efecto_no_seguro'],
    ['efecto de otro tipo', "update efectos_pendientes set tipo='PROVIDER_COBRO'", 'efecto_no_seguro'],
    ['efecto ya intentado', 'update efectos_pendientes set attempt_count=1', 'efecto_no_seguro'],
    ['efecto con intento previo', 'update efectos_pendientes set last_attempt_at=now()', 'efecto_no_seguro'],
    ['efecto con trabajador', "update efectos_pendientes set worker_ref='worker'", 'efecto_no_seguro'],
    ['efecto bloqueado', 'update efectos_pendientes set locked_at=now()', 'efecto_no_seguro'],
    ['efecto con lease', 'update efectos_pendientes set lease_until=now()', 'efecto_no_seguro'],
    ['efecto en ERROR', "update efectos_pendientes set estado='ERROR'", 'efecto_no_seguro'],
    ['efecto ABANDONADO', "update efectos_pendientes set estado='ABANDONADO'", 'efecto_no_seguro'],
    ['efecto COMPLETADO antes de resolver', "update efectos_pendientes set estado='COMPLETADO'", 'efecto_no_seguro'],
    ['efecto sin día operativo', "update efectos_pendientes set payload='{}'::jsonb", 'efecto_no_seguro'],
  ]) await denied(name, change, {}, error);
  for (const amount of [null, '0', '-1', '5.01', 'NaN', 'Infinity', '0.991'])
    await denied(`importe no válido ${amount}`, '', { amount }, 'qa_a2_importe_invalido');
  for (const [name, change, args, error] of [
    ['QA-A1 excluido', '', { local: 'QA-A1' }, 'ambito'],
    ['otra empresa', '', { empresa: 'OTRA' }, 'ambito'],
    ['emisor de producción', "select set_config('test.iss','https://flqercbgpgmmfaakrwkc.supabase.co/auth/v1',false)", {}, 'entorno'],
    ['service_role', "select set_config('test.role','service_role',false)", {}, 'entorno'],
    ['anónimo', "select set_config('test.uid','',false)", {}, 'no_autenticado'],
    ['local inactivo', 'update locales set activo=false', {}, 'local_inactivo'],
    ['empleado', "update membresias_usuario set rol='Empleado'", {}, 'propietario'],
    ['membresía de QA-A1', "update membresias_usuario set todos_locales=false,local_id='QA-A1'", {}, 'propietario'],
    ['reembolso de otro local', "update reembolsos set local_id='QA-A1'", {}, 'reembolso_no_encontrado'],
    ['pago de otro local', "update pagos set local_id='QA-A1'", {}, 'pago_no_encontrado'],
    ['efectivo excluido', "update pagos set medio='EFECTIVO'", {}, 'solo_tarjeta'],
    ['bizum excluido', "update pagos set medio='BIZUM'", {}, 'solo_tarjeta'],
    ['moneda del reembolso', "update reembolsos set payment_currency_code='USD'", {}, 'solo_eur'],
    ['moneda del pago', "update pagos set payment_currency_code='USD'", {}, 'solo_eur'],
    ['cobro de un proveedor real', "update pago_intentos set provider_code='REAL'", {}, 'cobro_no_simulado'],
    ['cobro no confirmado', "update pago_intentos set estado='PENDIENTE'", {}, 'cobro_no_simulado'],
    ['importe distinto del solicitado', 'update reembolsos set importe_solicitado=1', {}, 'importe_distinto'],
    ['reembolso de otro proveedor', "update reembolsos set provider_code='REAL',provider_reference='x'", {}, 'proveedor_ajeno'],
    ['reembolso sin aprobar', 'update reembolsos set aprobado_at=null', {}, 'estado_incompatible'],
    ['reembolso cancelado', "update reembolsos set estado='CANCELADO'", {}, 'estado_incompatible'],
    ['terminal de otro local', "update abc_operaciones set local_id='QA-A1'", {}, 'terminal_no'],
    ['resultado no válido', '', { outcome: 'CANCELADO' }, 'resultado_invalido'],
    ['rechazo sin motivo', '', { outcome: 'RECHAZADO' }, 'motivo_invalido'],
    ['confirmación con motivo', '', { reason: 'x' }, 'motivo_invalido'],
  ]) await denied(name, change, args, error);
  await check('un fallo tardío de auditoría deshace el reembolso, el efecto y el lock_timeout', async () => {
    await db.exec(`create function public.test_fail_audit() returns trigger language plpgsql as $$
      begin if new.event_type='QA_A2_REEMBOLSO_SIMULADO' then raise exception 'test_audit_failure'; end if; return new; end $$;
      create trigger test_fail_audit before insert on abc_eventos for each row execute function public.test_fail_audit();
      set lock_timeout='170ms';`);
    try {
      await assert.rejects(call(), /test_audit_failure/);
      assert.equal(await count('reembolsos', "estado='PENDIENTE'"), 1);
      assert.equal(await count('efectos_pendientes', "estado='PENDIENTE'"), 1);
      assert.equal(await count('effects'), 0);
      assert.equal(await count('abc_eventos'), 0);
      assert.equal((await db.query('show lock_timeout')).rows[0].lock_timeout, '170ms');
    } finally {
      await db.exec('drop trigger test_fail_audit on abc_eventos; drop function public.test_fail_audit(); set lock_timeout=0');
    }
  });
  await check('ACL: solo authenticated (ni PUBLIC, ni anon, ni service_role)', async () => {
    const firma = 'public.abc_qa_a2_resolver_reembolso(text,text,uuid,numeric,text,text)';
    for (const role of ['anon', 'service_role', 'authenticated']) {
      const { rows } = await db.query("select has_function_privilege($1,$2,'EXECUTE') ok", [role, firma]);
      assert.equal(rows[0].ok, role === 'authenticated');
    }
  });
  console.log(`QA_A2_REEMBOLSO: ${passed}/${passed} passed (local PGlite; no remote execution)`);
} finally { await db.close(); }
