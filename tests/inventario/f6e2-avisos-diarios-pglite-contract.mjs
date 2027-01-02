/**
 * Contrato PGlite de supabase/migrations/20270102100000_f6_avisos_diarios.sql
 * con su arreglo supabase/migrations/20270102120000_f6_avisos_diarios_local_activo.sql
 * y de su deshacer supabase/production-migrations/inventario-fase6/R26_deshacer_f6_avisos_diarios.sql
 *
 *   node tests/inventario/f6e2-avisos-diarios-pglite-contract.mjs
 *
 * Fase 6, entrega 2: un resumen al día, por local, al móvil del Propietario y del Encargado.
 *   1. La migración crea la clave del aviso en Vault (64 caracteres) y la tarea programada cada hora.
 *   2. Leer la configuración: quien tiene el local; solo Propietario y Encargado pueden cambiarla.
 *   3. Guardar: solo Propietario y Encargado; hora de 0 a 23; apagado por defecto.
 *   4. Nadie con sesión lee la tabla ni llama a las funciones del servidor de avisos.
 *   5. El resumen cuenta bajo mínimo (con hasta 3 nombres), lotes caducados y que caducan en 3 días,
 *      y mermas por aprobar; solo del local; sin lotes anulados ni vacíos.
 *   6. Reclamar: clave mala → TOKEN_NO_VALIDO. Con la hora de Madrid, un envío por local y día,
 *      nada si está apagado o no llega la hora, y nada (pero marcado) si no hay nada que contar.
 *   7. Guardar el resultado del envío.
 *   8. La tarea programada: sin dirección → SIN_CONFIGURAR; sin locales pendientes → NADA; si no, una
 *      llamada con la clave.
 *  10. Solo locales activos de su empresa (arreglo del 02/01/2027, tras la prueba en QA): la función de servidor no
 *      puede leer la tabla de locales, así que lo comprueba la base al reclamar y la tarea no llama por ellos.
 *   9. Aplicar dos veces no falla y conserva la clave. El deshacer lo quita todo.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20270102100000_f6_avisos_diarios.sql'), 'utf8').catch(() => null);
const MIG2 = await readFile(path.join(raiz, 'supabase/migrations/20270102120000_f6_avisos_diarios_local_activo.sql'), 'utf8').catch(() => null);
const DESHACER = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase6/R26_deshacer_f6_avisos_diarios.sql'), 'utf8').catch(() => null);

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}
check('0 existen la migración, su arreglo y su deshacer', !!MIG && !!MIG2 && !!DESHACER);
if (!MIG || !MIG2 || !DESHACER) { console.log(`\n${fallos} comprobación(es) fallan`); process.exit(1); }

const db = new PGlite();
async function exec(sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
async function q(sql, params = []) {
  try { const r = await db.query(sql, params); return { ok: true, filas: r.rows }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
async function como(uid, rol, sql, params = []) {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  await db.exec(`set role ${rol}`);
  const r = await q(sql, params);
  await db.exec('reset role');
  return r;
}
const PROP = '11111111-1111-4111-8111-111111111111', ENC = '22222222-2222-4222-8222-222222222222',
  CAJ = '33333333-3333-4333-8333-333333333333', OTRO = '44444444-4444-4444-8444-444444444444';

const andamio = await exec(`
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  grant usage on schema public, private, auth to authenticated, service_role;
  create table public.sim_usuario (uid uuid);
  insert into public.sim_usuario values (null);
  grant select on public.sim_usuario to authenticated, service_role;
  create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim_usuario $$;
  create table public.sim_miembro (uid uuid, empresa text, local text, rol text);
  create function private.la_usuario_activo() returns boolean language sql stable as $$ select auth.uid() is not null $$;
  create function private.la_tiene_local(p_empresa text, p_local text) returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.empresa = p_empresa and m.local = p_local) $$;
  create function private.la_rol() returns text language sql stable security definer as $$
    select m.rol from public.sim_miembro m where m.uid = auth.uid() limit 1 $$;
  grant execute on all functions in schema private to authenticated;
  insert into public.sim_miembro values ('${PROP}','E1','L1','Propietario'), ('${PROP}','E1','L2','Propietario'), ('${PROP}','E1','L3','Propietario'),
    ('${ENC}','E1','L1','Encargado'), ('${CAJ}','E1','L1','Cajero/a'), ('${OTRO}','E2','X1','Propietario');

  create table public.locales (id text primary key, empresa_id text, nombre text, activo boolean not null default true);
  insert into public.locales values ('L1','E1','Local 1',true), ('L2','E1','Local 2',true), ('L3','E1','Local 3',true),
    ('L4','E1','Local 4 cerrado',false), ('L5','E2','Local de otra empresa',true);
  create table public.almacen_kv (empresa_id text, local_id text, key text, value jsonb, primary key (empresa_id, key));
  insert into public.almacen_kv values ('E1', null, 'productos', '[
    {"id":"HARINA","localId":"L1","nombre":"Harina"}, {"id":"SAL","localId":"L1","nombre":"Sal"},
    {"id":"HARINA","localId":"L2","nombre":"Harina"}, {"id":"LECHE","localId":"L1","nombre":"Leche"}
  ]');
  create table public.stock_estado (empresa_id text, local_id text, producto_id text, total numeric, minimo numeric, bajo_minimo boolean, local_operable boolean);
  insert into public.stock_estado values ('E1','L1','HARINA',1,5,true,true), ('E1','L1','SAL',0,2,true,true), ('E1','L1','LECHE',9,2,false,true),
    ('E1','L2','HARINA',0,5,true,true);
  create table public.inv14_lotes (id uuid primary key default gen_random_uuid(), empresa_id text, local_id text, producto_id text, lote text,
    caducidad date, saldo numeric, anulado boolean default false);
  insert into public.inv14_lotes (empresa_id, local_id, producto_id, lote, caducidad, saldo, anulado) values
    ('E1','L1','LECHE','A','2027-01-02',3,false), ('E1','L1','LECHE','B','2027-01-06',2,false), ('E1','L1','LECHE','C','2027-01-20',2,false),
    ('E1','L1','LECHE','D','2027-01-01',0,false), ('E1','L1','LECHE','E','2027-01-01',4,true), ('E1','L2','HARINA','F','2027-01-01',1,false);
  create table public.inv28_mermas_pendientes (operation_id text primary key, empresa_id text, local_id text, estado text);
  insert into public.inv28_mermas_pendientes values ('m1','E1','L1','PENDIENTE'), ('m2','E1','L1','APROBADA'), ('m3','E1','L2','PENDIENTE');

  create schema if not exists net;
  create table net.llamadas (id bigserial primary key, url text, body jsonb, headers jsonb, timeout_ms integer);
  create function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb,
    headers jsonb default '{}'::jsonb, timeout_milliseconds integer default 5000) returns bigint language sql as $$
    insert into net.llamadas(url, body, headers, timeout_ms) values (url, body, headers, timeout_milliseconds) returning id $$;
  create schema if not exists vault;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text, description text);
  create view vault.decrypted_secrets as select id, name, secret as decrypted_secret, description from vault.secrets;
  create function vault.create_secret(new_secret text, new_name text default null, new_description text default '') returns uuid
    language sql as $$ insert into vault.secrets(name, secret, description) values (new_name, new_secret, new_description) returning id $$;
  create schema if not exists cron;
  create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$
    insert into cron.job(jobname, schedule, command) values (job_name, schedule, command)
    on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
  create function cron.unschedule(job_name text) returns boolean language sql as $$
    with b as (delete from cron.job where jobname = job_name returning 1) select exists (select 1 from b) $$;
`);
check('andamio', andamio.ok, andamio.error);

// 1. Aplicar
const m = await exec(MIG);
check('1a la migración se aplica', m.ok, m.error);
const mArreglo = await exec(MIG2);
check('1a el arreglo de locales activos se aplica', mArreglo.ok, mArreglo.error);
const token = (await q(`select decrypted_secret t from vault.decrypted_secrets where name = 'inv_avisos_diarios_token'`)).filas?.[0]?.t || '';
check('1b crea la clave del aviso en Vault (64 caracteres hexadecimales)', /^[0-9a-f]{64}$/.test(token), token.length);
const job = (await q(`select schedule, command from cron.job where jobname = 'inv-avisos-diarios'`)).filas?.[0];
check('1c programa la tarea cada hora', job?.schedule === '7 * * * *' && /private\.inv_avisos_diarios_barrido\(\)/.test(job?.command || ''), job);

// 2. Leer
const leerEnc = await como(ENC, 'authenticated', `select public.inv_avisos_diarios_leer('E1','L1') r`);
check('2a el Encargado lee: apagado, a las 8, puede cambiarlo', leerEnc.ok && leerEnc.filas[0].r.activo === false && leerEnc.filas[0].r.hora === 8
  && leerEnc.filas[0].r.puede_cambiar === true && leerEnc.filas[0].r.ultimo_envio === null, leerEnc);
const leerCaj = await como(CAJ, 'authenticated', `select public.inv_avisos_diarios_leer('E1','L1') r`);
check('2b Cajero/a lo lee pero no puede cambiarlo', leerCaj.ok && leerCaj.filas[0].r.puede_cambiar === false, leerCaj);
const leerOtro = await como(OTRO, 'authenticated', `select public.inv_avisos_diarios_leer('E1','L1') r`);
check('2c alguien sin el local no lo lee', !leerOtro.ok && /sin_acceso/.test(leerOtro.error), leerOtro);
const leerAnon = await como(null, 'authenticated', `select public.inv_avisos_diarios_leer('E1','L1') r`);
check('2d sin sesión, no', !leerAnon.ok, leerAnon);

// 3. Guardar
const gCaj = await como(CAJ, 'authenticated', `select public.inv_avisos_diarios_guardar('E1','L1', true, 7::smallint) r`);
check('3a Cajero/a no puede encenderlo', !gCaj.ok && /sin_permiso/.test(gCaj.error), gCaj);
const gHora = await como(ENC, 'authenticated', `select public.inv_avisos_diarios_guardar('E1','L1', true, 24::smallint) r`);
check('3b la hora va de 0 a 23', !gHora.ok && /hora_invalida/.test(gHora.error), gHora);
const gEnc = await como(ENC, 'authenticated', `select public.inv_avisos_diarios_guardar('E1','L1', true, 7::smallint) r`);
check('3c el Encargado lo enciende a las 7', gEnc.ok && gEnc.filas[0].r.activo === true && gEnc.filas[0].r.hora === 7, gEnc);
const gProp = await como(PROP, 'authenticated', `select public.inv_avisos_diarios_guardar('E1','L2', true, 20::smallint) r, public.inv_avisos_diarios_guardar('E1','L3', true, 7::smallint) s`);
check('3d el Propietario lo enciende en L2 (a las 20) y en L3 (a las 7)', gProp.ok && gProp.filas[0].r.hora === 20 && gProp.filas[0].s.activo === true, gProp);
const quien = (await q(`select actualizado_por::text a from public.inv_avisos_diarios where local_id = 'L1'`)).filas?.[0]?.a;
check('3e guarda quién lo cambió', quien === ENC, quien);
const gOtro = await como(OTRO, 'authenticated', `select public.inv_avisos_diarios_guardar('E1','L1', false, 7::smallint) r`);
check('3f un Propietario de otra empresa no puede', !gOtro.ok, gOtro);

// 4. Permisos
const tabla = await como(ENC, 'authenticated', `select count(*) n from public.inv_avisos_diarios`);
check('4a nadie con sesión lee la tabla directamente', !tabla.ok, tabla);
const recl = await como(PROP, 'authenticated', `select public.inv_avisos_diarios_reclamar('${token}') r`);
check('4b nadie con sesión reclama avisos aunque tenga la clave', !recl.ok, recl);
const barr = await como(PROP, 'authenticated', `select private.inv_avisos_diarios_barrido() r`);
check('4c nadie con sesión lanza la tarea', !barr.ok, barr);
const priv = (await q(`select has_function_privilege('service_role', 'public.inv_avisos_diarios_reclamar(text, timestamptz)', 'execute') a,
  has_function_privilege('service_role', 'public.inv_avisos_diarios_resultado(text, text, text, date, jsonb)', 'execute') b,
  has_function_privilege('anon', 'public.inv_avisos_diarios_leer(text, text)', 'execute') c,
  has_function_privilege('authenticated', 'private.inv_avisos_resumen_local(text, text, date)', 'execute') d`)).filas?.[0];
check('4d service_role reclama y guarda el resultado; anon no lee; nadie con sesión arma resúmenes', priv?.a === true && priv?.b === true && priv?.c === false && priv?.d === false, priv);

// 5. Resumen
const res = (await q(`select private.inv_avisos_resumen_local('E1','L1','2027-01-04') r`)).filas?.[0]?.r;
check('5a cuenta bajo mínimo con sus nombres, solo del local', res?.bajo_minimo === 2 && JSON.stringify(res?.nombres_bajo_minimo) === '["Harina","Sal"]', res);
check('5b lotes caducados y que caducan en 3 días o menos (sin anulados ni vacíos)', res?.caducados === 1 && res?.caducan_pronto === 1, res);
check('5c mermas por aprobar del local', res?.mermas_pendientes === 1, res);
check('5d el texto del aviso', res?.cuerpo === '2 productos bajo mínimo: Harina, Sal. 1 lote caducado. 1 lote caduca en 3 días o menos. 1 merma por aprobar.', res?.cuerpo);
check('5e total', res?.total === 5, res);
await exec(`insert into public.stock_estado select 'E1','L1','P'||g, 0, 1, true, true from generate_series(1,3) g`);
const res2 = (await q(`select private.inv_avisos_resumen_local('E1','L1','2027-01-04') r`)).filas?.[0]?.r;
check('5f con más de 3 productos, tres nombres y «y N más»', res2?.bajo_minimo === 5 && /^5 productos bajo mínimo: Harina, P1, P2 y 2 más\./.test(res2?.cuerpo || ''), res2?.cuerpo);
await exec(`delete from public.stock_estado where producto_id like 'P%'`);
const vacio = (await q(`select private.inv_avisos_resumen_local('E1','L3','2027-01-04') r`)).filas?.[0]?.r;
check('5g sin nada que contar: total 0', vacio?.total === 0, vacio);

// 6. Reclamar
const malo = (await q(`select public.inv_avisos_diarios_reclamar('x', '2027-01-04 06:30+00') r`)).filas?.[0]?.r;
check('6a clave mala → TOKEN_NO_VALIDO', malo?.ok === false && malo?.motivo === 'TOKEN_NO_VALIDO', malo);
const temprano = (await q(`select public.inv_avisos_diarios_reclamar($1, '2027-01-04 05:30+00') r`, [token])).filas?.[0]?.r;
check('6b a las 6:30 de Madrid no toca nada (L1 y L3 son a las 7)', temprano?.ok === true && temprano.avisos.length === 0, temprano);
const r1 = (await q(`select public.inv_avisos_diarios_reclamar($1, '2027-01-04 06:30+00') r`, [token])).filas?.[0]?.r;
const a1 = r1?.avisos?.[0];
check('6c a las 7:30 de Madrid sale L1 con su resumen; L2 (a las 20) no; L3 no tiene nada que contar',
  r1?.ok === true && r1.avisos.length === 1 && a1.local_id === 'L1' && a1.empresa_id === 'E1' && a1.fecha === '2027-01-04' && a1.titulo === 'Resumen del día' && a1.cuerpo === res.cuerpo, r1);
const l3 = (await q(`select ultimo_envio::text f, ultimo_resultado r from public.inv_avisos_diarios where local_id = 'L3'`)).filas?.[0];
check('6d L3 queda marcado como «nada que contar» para no mirarlo otra vez hoy', l3?.f === '2027-01-04' && l3?.r?.nada === true, l3);
const r2 = (await q(`select public.inv_avisos_diarios_reclamar($1, '2027-01-04 09:00+00') r`, [token])).filas?.[0]?.r;
check('6e un solo aviso por local y día', r2?.avisos?.length === 0, r2);
const r3 = (await q(`select public.inv_avisos_diarios_reclamar($1, '2027-01-04 19:30+00') r`, [token])).filas?.[0]?.r;
check('6f a las 20:30 de Madrid sale L2', r3?.avisos?.length === 1 && r3.avisos[0].local_id === 'L2' && /1 producto bajo mínimo: Harina\. 1 lote caducado\. 1 merma por aprobar\./.test(r3.avisos[0].cuerpo), r3);
await como(ENC, 'authenticated', `select public.inv_avisos_diarios_guardar('E1','L1', true, 0::smallint)`);
const r4 = (await q(`select public.inv_avisos_diarios_reclamar($1, '2027-01-04 23:30+00') r`, [token])).filas?.[0]?.r;
check('6g a las 0:30 de Madrid ya es otro día (05/01)', r4?.avisos?.some((x) => x.local_id === 'L1' && x.fecha === '2027-01-05'), r4);
await como(ENC, 'authenticated', `select public.inv_avisos_diarios_guardar('E1','L1', false, 0::smallint)`);
const r5 = (await q(`select public.inv_avisos_diarios_reclamar($1, '2027-01-06 10:00+00') r`, [token])).filas?.[0]?.r;
check('6h apagado no sale', !r5?.avisos?.some((x) => x.local_id === 'L1'), r5);

// 10. Solo locales activos de su empresa
await exec(`insert into public.inv_avisos_diarios (empresa_id, local_id, activo, hora) values ('E1','L4',true,0), ('E1','L5',true,0);
  insert into public.stock_estado values ('E1','L4','HARINA',0,5,true,true), ('E1','L5','HARINA',0,5,true,true)`);
const r6 = (await q(`select public.inv_avisos_diarios_reclamar($1, '2027-01-07 10:00+00') r`, [token])).filas?.[0]?.r;
check('10a un local inactivo (L4) no sale aunque tenga algo que contar',
  r6?.ok === true && !r6.avisos.some((x) => x.local_id === 'L4'), r6);
check('10b un local de otra empresa (L5 es de E2, la fila dice E1) no sale', r6?.ok === true && !r6.avisos.some((x) => x.local_id === 'L5'), r6);
const sinMarca = (await q(`select count(*)::int n from public.inv_avisos_diarios where local_id in ('L4','L5') and ultimo_envio is not null`)).filas?.[0]?.n;
check('10c y no quedan marcados como enviados', sinMarca === 0, sinMarca);

// 7. Resultado
const okRes = (await q(`select public.inv_avisos_diarios_resultado($1, 'E1', 'L2', '2027-01-04', '{"enviados":2}') r`, [token])).filas?.[0]?.r;
const guardado = (await q(`select ultimo_resultado r from public.inv_avisos_diarios where local_id = 'L2'`)).filas?.[0]?.r;
check('7a guarda el resultado del envío', okRes?.ok === true && guardado?.enviados === 2, { okRes, guardado });
const malRes = (await q(`select public.inv_avisos_diarios_resultado('x', 'E1', 'L2', '2027-01-04', '{}') r`)).filas?.[0]?.r;
check('7b con clave mala no guarda nada', malRes?.ok === false, malRes);

// 8. Tarea programada
const sin = (await q(`select private.inv_avisos_diarios_barrido() r`)).filas?.[0]?.r;
check('8a sin la dirección de la función → SIN_CONFIGURAR y ninguna llamada', sin === 'SIN_CONFIGURAR' && (await q(`select count(*)::int n from net.llamadas`)).filas[0].n === 0, sin);
await exec(`select vault.create_secret('https://ejemplo.supabase.co/functions/v1/avisos-diarios', 'inv_avisos_diarios_url', 'prueba')`);
await exec(`update public.inv_avisos_diarios set activo = false where local_id not in ('L4','L5')`);
const nada = (await q(`select private.inv_avisos_diarios_barrido() r`)).filas?.[0]?.r;
check('8b sin locales pendientes → NADA', nada === 'NADA', nada);
await exec(`update public.inv_avisos_diarios set ultimo_envio = null, ultimo_resultado = null where local_id in ('L4','L5')`);
const soloCerrado = (await q(`select private.inv_avisos_diarios_barrido() r`)).filas?.[0]?.r;
check('10d la tarea no llama si solo quedan locales inactivos o de otra empresa pendientes (L4 y L5 están encendidos)',
  soloCerrado === 'NADA' && (await q(`select count(*)::int n from net.llamadas`)).filas[0].n === 0, soloCerrado);
await exec(`delete from public.inv_avisos_diarios where local_id in ('L4','L5')`);
await exec(`update public.inv_avisos_diarios set activo = true, hora = 0, ultimo_envio = null where local_id = 'L1'`);
const llam = (await q(`select private.inv_avisos_diarios_barrido() r`)).filas?.[0]?.r;
const ll = (await q(`select url, headers from net.llamadas`)).filas;
check('8c con un local pendiente → LLAMADO: una llamada a la función con la clave', llam === 'LLAMADO' && ll.length === 1
  && ll[0].url === 'https://ejemplo.supabase.co/functions/v1/avisos-diarios' && ll[0].headers['x-avisos-token'] === token, { llam, ll });

// 9. Dos veces y deshacer
const m2 = await exec(MIG + '\n' + MIG2);
const token2 = (await q(`select decrypted_secret t from vault.decrypted_secrets where name = 'inv_avisos_diarios_token'`)).filas?.[0]?.t;
const conf = (await q(`select count(*)::int n from public.inv_avisos_diarios`)).filas?.[0]?.n;
check('9a aplicar dos veces no falla, conserva la clave y la configuración', m2.ok && token2 === token && conf === 3, m2.error);
const d = await exec(DESHACER);
const quedan = (await q(`select to_regclass('public.inv_avisos_diarios') t,
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'inv_avisos%') f,
  (select count(*)::int from cron.job where jobname = 'inv-avisos-diarios') j,
  (select count(*)::int from vault.secrets where name like 'inv_avisos_diarios%') s`)).filas?.[0];
check('9b el deshacer quita la tabla, las funciones, la tarea y las claves', d.ok && quedan?.t === null && quedan?.f === 0 && quedan?.j === 0 && quedan?.s === 0, { d, quedan });
const d2 = await exec(DESHACER);
check('9c el deshacer dos veces no falla', d2.ok, d2.error);

console.log(fallos ? `\n${fallos} comprobación(es) fallan` : '\nTodo correcto');
process.exit(fallos ? 1 : 0);
