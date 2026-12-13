// Runs PostgreSQL PL/pgSQL locally; never connects to QA or production.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const require = createRequire(import.meta.url);
const { PGlite } = require(process.env.A09_PGLITE_PACKAGE_ROOT ??
  join(tmpdir(), 'qa-a2-card-tests/node_modules/@electric-sql/pglite'));
const sql = await readFile(new URL('../instalar.sql', import.meta.url), 'utf8');
const source = await readFile(new URL('../../../migrations/20260927203000_abc_f3_a08_2_payment_interlock.sql', import.meta.url), 'utf8');
const start = source.indexOf('CREATE OR REPLACE FUNCTION public.abc_resolver_intento(');
const end = source.indexOf('end $function$;', start);
assert(start >= 0 && end > start);
const canonical = source.slice(start, end + 'end $function$;'.length);
const securitySource = await readFile(new URL('../../../migrations/20261115120000_mfa_politica_opcional.sql', import.meta.url), 'utf8');
function securityFunction(name) {
  const start = securitySource.indexOf(`create or replace function private.${name}()`);
  const end = securitySource.indexOf('$function$;', start);
  assert(start >= 0 && end > start);
  return securitySource.slice(start, end + '$function$;'.length);
}
const db = new PGlite();
let passed = 0;
const uid = '11111111-1111-4111-8111-111111111111';
const it = '22222222-2222-4222-8222-222222222222';
const pay = '33333333-3333-4333-8333-333333333333';
const co = '44444444-4444-4444-8444-444444444444';
const term = '55555555-5555-4555-8555-555555555555';
const issuer = 'https://qjqorixtkilwsndqayyx.supabase.co/auth/v1';
// Minimal schema and instrumented dependencies; the resolver body is the real
// repository function. This does not substitute full remote schema validation.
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
 provider_code text,provider_reference text,authorized_amount numeric,captured_amount numeric,
 settled_amount numeric,authorization_status text,capture_status text,settlement_status text,
 provider_snapshot jsonb,resolved_at timestamptz);
create table checkouts(id uuid primary key,empresa_id text,local_id text,cuenta_id uuid,currency_code text,operating_day date);
create table abc_operaciones(operation_id text primary key,empresa_id text,local_id text,terminal_id uuid,request jsonb,resultado jsonb);
create table abc_eventos(empresa_id text,local_id text,operation_id text,aggregate_type text,aggregate_id text,
 event_type text,payload jsonb,actor_user_id uuid,terminal_id uuid,occurred_at timestamptz,
 operating_day date,executor_kind text,executor_ref text);
create table reservas_saldo(empresa_id text,local_id text,intento_id uuid,venta_fiscal_id uuid,estado text);
create table effects(kind text);
create table perfiles(user_id uuid,activo boolean,empleado_id uuid);
create table empleados(id uuid,estado text);
create table private.mfa_politica(empresa_id text,rol text,exigida boolean);
create table efectos_pendientes(id uuid primary key,empresa_id text,local_id text,
 abc_command_id text,tipo text,dedupe_key text,estado text,attempt_count int,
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
create function private.abc_bloquear_cuenta_cobro_interlock(e text,l text,c uuid) returns void language sql as $$ select 1 $$;
create function private.abc_bloquear_ventas(e text,l text,ids uuid[]) returns void language sql as $$ select 1 $$;
create function private.abc_completar_efecto_dedupe(e text,k text) returns void language sql set search_path=public as $$
 update efectos_pendientes set estado='COMPLETADO',completed_at=now(),locked_at=null,lease_until=null,worker_ref=null where empresa_id=e and dedupe_key=k;
 insert into effects values('dedupe') $$;
create function private.abc_aplicar_intento_confirmado(e text,l text,i uuid) returns numeric language plpgsql set search_path=public as $$
 begin insert into effects values('apply'); return 0.99; end $$;
create function private.abc_liberar_reservas_intento(e text,l text,i uuid) returns numeric language plpgsql set search_path=public as $$
 begin insert into effects values('release'); return 0.99; end $$;
create function private.abc_actualizar_checkout_estado(e text,l text,c uuid) returns text language sql as $$ select 'COMPLETADO'::text $$;
`);
await db.exec(securityFunction('mfa_exigida_para_uid'));
await db.exec(securityFunction('la_usuario_activo'));
await db.exec(canonical);
await db.exec(sql);
async function reset() {
  await db.exec(`truncate locales,membresias_usuario,pagos,pago_intentos,checkouts,abc_operaciones,abc_eventos,reservas_saldo,effects,perfiles,empleados,private.mfa_politica,efectos_pendientes;
  select set_config('test.uid','${uid}',false),set_config('test.iss','${issuer}',false),set_config('test.role','authenticated',false),set_config('test.aal','aal1',false);
  insert into perfiles values('${uid}',true,null);
  insert into private.mfa_politica values('QA-EMP-A','Propietario',false);
  insert into efectos_pendientes(id,empresa_id,local_id,abc_command_id,tipo,dedupe_key,estado,attempt_count)
    values('${it}','QA-EMP-A','QA-A2','init','PROVIDER_COBRO','pago-intento:${it}','PENDIENTE',0);
  insert into locales values('QA-EMP-A','QA-A2',true);
  insert into membresias_usuario values('${uid}','QA-EMP-A',null,true,'Propietario',true);
  insert into checkouts values('${co}','QA-EMP-A','QA-A2','${co}','EUR','2026-12-10');
  insert into pagos(id,empresa_id,local_id,checkout_id,medio,estado,importe_objetivo,payment_currency_code,sale_currency_code,created_by)
    values('${pay}','QA-EMP-A','QA-A2','${co}','TARJETA','PENDIENTE',0.99,'EUR','EUR','${uid}');
  insert into pago_intentos(id,empresa_id,local_id,pago_id,abc_command_id,estado,requested_amount,payment_currency_code)
    values('${it}','QA-EMP-A','QA-A2','${pay}','init','PENDIENTE',0.99,'EUR');
  insert into abc_operaciones values('init','QA-EMP-A','QA-A2','${term}',null,null);
  insert into reservas_saldo values('QA-EMP-A','QA-A2','${it}','${co}','ACTIVA');`);
}
async function call({empresa='QA-EMP-A',local='QA-A2',id=it,amount='0.99',outcome='CONFIRMADO',reason=null}={}) {
  return (await db.query('select public.abc_qa_a2_resolver_tarjeta($1,$2,$3,$4::numeric,$5,$6) as result',
    [empresa,local,id,amount,outcome,reason])).rows[0].result;
}
async function count(table, where='true') { return Number((await db.query(`select count(*) n from ${table} where ${where}`)).rows[0].n); }
async function check(name, run) { await reset(); await run(); console.log(`PASS ${name}`); passed++; }
async function denied(name, change, args, expected) {
  await check(name,async()=>{
    if(change) await db.exec(change);
    const before=(await db.query('select * from efectos_pendientes order by id')).rows;
    const paymentBefore=(await db.query('select * from pagos order by id')).rows;
    await assert.rejects(call(args),new RegExp(expected));
    assert.equal(await count('effects'),0);
    assert.equal(await count('abc_eventos'),0);
    assert.equal(await count('abc_operaciones'),1);
    assert.deepEqual((await db.query('select * from efectos_pendientes order by id')).rows,before);
    assert.deepEqual((await db.query('select * from pagos order by id')).rows,paymentBefore);
  });
}
try {
  await check('confirmation canonical + audit + stable replay',async()=>{
    const a=await call(); const b=await call(); assert.deepEqual(b,a);
    assert.equal(a.estado,'CONFIRMADO'); assert.equal(a.checkout_estado,'COMPLETADO');
    assert.equal(await count('effects',"kind='apply'"),1);
    assert.equal(await count('abc_eventos',"event_type='PAGO_INTENTO_RESUELTO'"),1);
    assert.equal(await count('abc_eventos',"event_type='QA_A2_TARJETA_SIMULADA'"),1);
    const row=(await db.query('select * from pago_intentos')).rows[0];
    assert.equal(Number(row.settled_amount),0.99); assert.equal(row.settlement_status,'LIQUIDADO');
    const ev=(await db.query("select * from abc_eventos where event_type='QA_A2_TARJETA_SIMULADA'")).rows[0];
    assert.equal(ev.actor_user_id,uid); assert.equal(ev.payload.currency_code,'EUR');
    assert.equal(ev.local_id,'QA-A2');
    assert.equal(await count('efectos_pendientes',"estado='COMPLETADO'"),1);
  });
  await check('rejection canonical releases reserves; changed retry rejected',async()=>{
    const args={outcome:'RECHAZADO',reason:'Ensayo QA'};
    assert.equal((await call(args)).estado,'RECHAZADO'); await call(args);
    assert.equal(await count('effects',"kind='release'"),1);
    assert.equal(await count('effects',"kind='apply'"),0);
    await assert.rejects(call({...args,reason:'Otro motivo'}),/operation_id_conflict/);
    await assert.rejects(call(),/qa_a2_estado_incompatible/);
  });
  await check('exact max 5 accepted',async()=>{
    await db.exec('update pagos set importe_objetivo=5; update pago_intentos set requested_amount=5');
    assert.equal((await call({amount:'5'})).estado,'CONFIRMADO');
  });
  await check('local owner membership accepted',async()=>{
    await db.exec("update membresias_usuario set local_id='QA-A2',todos_locales=false"); await call();
  });
  await check('second authorized owner replay keeps original audit actor',async()=>{
    const first=await call();
    await db.exec(`insert into membresias_usuario values('${term}','QA-EMP-A',null,true,'Propietario',true);
      select set_config('test.uid','${term}',false)`);
    assert.deepEqual(await call(),first);
    const {rows}=await db.query("select actor_user_id from abc_eventos where event_type='QA_A2_TARJETA_SIMULADA'");
    assert.equal(rows.length,1); assert.equal(rows[0].actor_user_id,uid);
    assert.equal(await count('effects',"kind='apply'"),1);
  });
  await check('MFA required accepts aal2',async()=>{
    await db.exec("update private.mfa_politica set exigida=true; select set_config('test.aal','aal2',false)");
    await call();
  });
  await check('caller lock timeout restored',async()=>{
    await db.exec("set lock_timeout='170ms'");
    await call();
    assert.equal((await db.query('show lock_timeout')).rows[0].lock_timeout,'170ms');
    await db.exec("set lock_timeout=0");
  });
  for(const [name,change,error] of [
    ['inactive profile','update perfiles set activo=false','usuario_no_habilitado'],
    ['inactive employee',`insert into empleados values('${term}','baja'); update perfiles set empleado_id='${term}'`,'usuario_no_habilitado'],
    ['MFA required aal1','update private.mfa_politica set exigida=true','usuario_no_habilitado'],
    ['missing effect','delete from efectos_pendientes','efecto_requerido'],
    ['effect foreign local',"update efectos_pendientes set local_id='QA-A1'",'efecto_no_seguro'],
    ['effect foreign command',"update efectos_pendientes set abc_command_id='other'",'efecto_no_seguro'],
    ['effect wrong type',"update efectos_pendientes set tipo='KITCHEN_COMANDA'",'efecto_no_seguro'],
    ['effect running',"update efectos_pendientes set estado='EN_PROCESO',attempt_count=1,lease_until=now()+interval '1 minute'",'efecto_no_seguro'],
    ['expired lease',"update efectos_pendientes set estado='EN_PROCESO',attempt_count=1,lease_until=now()-interval '1 minute'",'efecto_no_seguro'],
    ['requeued claimed effect',"update efectos_pendientes set attempt_count=1",'efecto_no_seguro'],
    ['historical attempt',"update efectos_pendientes set last_attempt_at=now()",'efecto_no_seguro'],
    ['worker marker',"update efectos_pendientes set worker_ref='worker'",'efecto_no_seguro'],
    ['lock marker',"update efectos_pendientes set locked_at=now()",'efecto_no_seguro'],
    ['lease marker',"update efectos_pendientes set lease_until=now()",'efecto_no_seguro'],
    ['effect error',"update efectos_pendientes set estado='ERROR'",'efecto_no_seguro'],
    ['effect abandoned',"update efectos_pendientes set estado='ABANDONADO'",'efecto_no_seguro'],
    ['effect completed before resolution',"update efectos_pendientes set estado='COMPLETADO'",'efecto_no_seguro'],
  ]) await denied(name,change,{},error);
  for(const amount of [null,'0','-1','5.01','NaN','Infinity','-Infinity','0.991'])
    await denied(`invalid amount ${amount}`,'',{amount},'qa_a2_importe_invalido');
  for(const [name,change,args,error] of [
    ['A1 excluded','',{local:'QA-A1'},'ambito'],
    ['other company','',{empresa:'OTHER'},'ambito'],
    ['null scope','',{local:null},'ambito'],
    ['production issuer',"select set_config('test.iss','https://production.supabase.co/auth/v1',false)",{},'entorno'],
    ['missing issuer',"select set_config('test.iss','',false)",{},'entorno'],
    ['service role',"select set_config('test.role','service_role',false)",{},'entorno'],
    ['anonymous',"select set_config('test.uid','',false)",{},'no_autenticado'],
    ['inactive local','update locales set activo=false',{},'local_inactivo'],
    ['employee',"update membresias_usuario set rol='Empleado'",{},'propietario'],
    ['inactive member','update membresias_usuario set activo=false',{},'propietario'],
    ['A1 membership',"update membresias_usuario set todos_locales=false,local_id='QA-A1'",{},'propietario'],
    ['attempt foreign local',"update pago_intentos set local_id='QA-A1'",{},'intento_no'],
    ['payment foreign local',"update pagos set local_id='QA-A1'",{},'pago_no'],
    ['checkout foreign local',"update checkouts set local_id='QA-A1'",{},'checkout_no'],
    ['cash excluded',"update pagos set medio='EFECTIVO'",{},'solo_tarjeta'],
    ['bizum excluded',"update pagos set medio='BIZUM'",{},'solo_tarjeta'],
    ['attempt currency',"update pago_intentos set payment_currency_code='USD'",{},'solo_eur'],
    ['payment currency',"update pagos set payment_currency_code='USD'",{},'solo_eur'],
    ['sale currency',"update pagos set sale_currency_code='USD'",{},'solo_eur'],
    ['checkout currency',"update checkouts set currency_code='USD'",{},'solo_eur'],
    ['exact attempt amount','update pago_intentos set requested_amount=1',{},'importe_distinto'],
    ['exact payment amount','update pagos set importe_objetivo=1',{},'importe_distinto'],
    ['real provider',"update pago_intentos set provider_code='REAL',provider_reference='x'",{},'proveedor_ajeno'],
    ['authorized attempt',"update pago_intentos set estado='AUTORIZADO'",{},'estado_incompatible'],
    ['unknown attempt',"update pago_intentos set estado='DESCONOCIDO'",{},'estado_incompatible'],
    ['terminal foreign local',"update abc_operaciones set local_id='QA-A1'",{},'terminal_no'],
    ['invalid outcome','',{outcome:'CANCELADO'},'resultado_invalido'],
    ['rejection without reason','',{outcome:'RECHAZADO'},'motivo_invalido'],
    ['confirmation reason forbidden','',{reason:'x'},'motivo_invalido'],
    ['missing reserves','delete from reservas_saldo',{},'reservas_activas_requeridas'],
  ]) await denied(name,change,args,error);
  await check('late audit failure rolls back payment, effect and timeout',async()=>{
    await db.exec(`create function public.test_fail_audit() returns trigger language plpgsql as $$
      begin if new.event_type='QA_A2_TARJETA_SIMULADA' then raise exception 'test_audit_failure'; end if; return new; end $$;
      create trigger test_fail_audit before insert on abc_eventos for each row execute function public.test_fail_audit();
      set lock_timeout='170ms';`);
    try {
      await assert.rejects(call(),/test_audit_failure/);
      assert.equal(await count('pagos',"estado='PENDIENTE'"),1);
      assert.equal(await count('pago_intentos',"estado='PENDIENTE'"),1);
      assert.equal(await count('efectos_pendientes',"estado='PENDIENTE'"),1);
      assert.equal(await count('effects'),0);
      assert.equal(await count('abc_eventos'),0);
      assert.equal(await count('abc_operaciones'),1);
      assert.equal((await db.query('show lock_timeout')).rows[0].lock_timeout,'170ms');
    } finally {
      await db.exec('drop trigger test_fail_audit on abc_eventos; drop function public.test_fail_audit(); set lock_timeout=0');
    }
  });
  await check('replay still requires active profile',async()=>{
    await call();
    await db.exec('update perfiles set activo=false');
    await assert.rejects(call(),/usuario_no_habilitado/);
    assert.equal(await count('effects',"kind='apply'"),1);
  });
  await check('ACL excludes PUBLIC, anon and service_role',async()=>{
    const signature='public.abc_qa_a2_resolver_tarjeta(text,text,uuid,numeric,text,text)';
    for (const role of ['anon','service_role','authenticated']) {
      const {rows}=await db.query('select has_function_privilege($1,$2,\'EXECUTE\') ok',[role,signature]);
      assert.equal(rows[0].ok,role==='authenticated');
    }
  });
  console.log(`QA_A2_CARD: ${passed}/${passed} passed (local PGlite; no remote execution)`);
} finally { await db.close(); }
