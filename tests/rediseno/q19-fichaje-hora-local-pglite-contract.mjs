/**
 * Contrato PGlite de supabase/migrations/20270101130000_q19_fichaje_hora_local.sql
 * y de su «deshacer» supabase/production-migrations/fichaje-hora-local/RQ19_deshacer_q19_fichaje_hora_local.sql
 *
 *   node tests/rediseno/q19-fichaje-hora-local-pglite-contract.mjs
 *
 * Q19 (prueba de fichar en QA-A2 tras Q18): la hora del fichaje sale en UTC. Eran las 12:18 en Madrid
 * y se guardó «11:18». public.pm13_fichar calcula la fecha con current_date y la hora con
 * to_char(clock_timestamp(),'HH24:MI'), y el servidor va en UTC. Cerca de medianoche la fecha también
 * sale mal. Lo mismo pasa con la regla «la fecha no puede ser futura» de pm13_fichaje_manual y de
 * pm13_corregir_fichaje: entre las 00:00 y las 01:00/02:00 de Madrid rechazaban el día de hoy.
 *
 * Arreglo: dos funciones privadas nuevas, private.pm13_fichaje_zona(local) (la zona del día operativo
 * del local, Europe/Madrid si no hay regla o la zona no vale) y private.pm13_fichaje_hoy(local).
 * Las tres funciones se cambian leyendo su definición viva y sustituyendo solo esas expresiones; si no
 * son las esperadas, la migración se para sin cambiar nada (Q19_SIN_COINCIDENCIA).
 *
 * Las funciones de partida son las vivas en QA y en producción (idénticas, leídas el 01/01/2027):
 * 20260917173000_p2_pm13_fichajes_post_reset.sql con el cambio de permisos de
 * 20261017200000_pm13_p05_integrate_action_guards.sql.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const PAQ = path.join(raiz, 'supabase/production-migrations/fichaje-hora-local');
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20270101130000_q19_fichaje_hora_local.sql'), 'utf8').catch(() => null);
const DESHACER = await readFile(path.join(PAQ, 'RQ19_deshacer_q19_fichaje_hora_local.sql'), 'utf8').catch(() => null);
const PRE = await readFile(path.join(PAQ, 'PREFLIGHT_Q19_fichaje_hora_local_solo_lectura.sql'), 'utf8').catch(() => null);
const POST = await readFile(path.join(PAQ, 'POSTFLIGHT_Q19_fichaje_hora_local_solo_lectura.sql'), 'utf8').catch(() => null);

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
async function uno(db, sql) {
  try { const r = await db.query(sql); return r.rows[0] ? Object.values(r.rows[0])[0] : null; }
  catch (e) { return 'ERROR: ' + String(e && (e.message || e)); }
}

// ---------------------------------------------------------------------------------------------
// 1. Las funciones tal como están en QA y en producción.
// ---------------------------------------------------------------------------------------------
const P2 = await readFile(path.join(raiz, 'supabase/migrations/20260917173000_p2_pm13_fichajes_post_reset.sql'), 'utf8');
function definicion(firma) {
  const ini = P2.indexOf(`create or replace function ${firma}(`);
  const a = P2.indexOf('$function$', ini) + 10;
  const b = P2.indexOf('$function$;', a);
  return P2.slice(ini, b + 11);
}
const P05 = {
  'public.pm13_fichar': ["if not private.pm13_fichaje_actor_es_empleado(v_emp.id) and not private.pm11_puede_mutar_personal(v_emp.empresa_id,v_emp.local_id) then",
    "if not private.pm13_fichaje_actor_es_empleado(v_emp.id) and not private.pm13_p05_accion_autorizada(v_emp.empresa_id,v_emp.local_id,'PM13_FICHAJE_MANUAL','CREAR','LOCAL') then"],
  'public.pm13_fichaje_manual': ["if not private.pm11_puede_mutar_personal(v_emp.empresa_id,v_emp.local_id) then raise exception 'fichaje_manual_no_autorizado'; end if;",
    "if not private.pm13_p05_accion_autorizada(v_emp.empresa_id,v_emp.local_id,'PM13_FICHAJE_MANUAL','CREAR','LOCAL') then raise exception 'fichaje_manual_no_autorizado'; end if;"],
  'public.pm13_corregir_fichaje': ["if not private.pm11_puede_mutar_personal(v_emp.empresa_id,v_emp.local_id) then raise exception 'fichaje_correccion_no_autorizada'; end if;",
    "if not private.pm13_p05_accion_autorizada(v_emp.empresa_id,v_emp.local_id,'PM13_FICHAJE_CORREGIR','EDITAR','LOCAL') then raise exception 'fichaje_correccion_no_autorizada'; end if;"],
};
const HUELLAS = {
  'public.pm13_fichar': '35657e0fdd3ea76c8b26ed46054704d9',
  'public.pm13_fichaje_manual': 'f8282f62a319bc775632793283fa1438',
  'public.pm13_corregir_fichaje': 'e9d4ab21ef91cbe325d49e0048283a01',
};
const FIRMAS = {
  'public.pm13_fichar': `'public.pm13_fichar(text,text,text,text)'::regprocedure`,
  'public.pm13_fichaje_manual': `'public.pm13_fichaje_manual(text,text,date,text,text,text,text)'::regprocedure`,
  'public.pm13_corregir_fichaje': `'public.pm13_corregir_fichaje(text,date,text,text,text,text)'::regprocedure`,
};
const vivas = Object.keys(P05).map((f) => definicion(f).split(P05[f][0]).join(P05[f][1])).join('\n');
const privadas = definicion('private.pm13_fichaje_actor_es_empleado') + '\n' + definicion('private.pm13_fichaje_secuencia_valida');

// ---------------------------------------------------------------------------------------------
// 2. Andamio mínimo con datos inventados. El servidor va en UTC, como QA y producción.
// ---------------------------------------------------------------------------------------------
const U = { CAJ: '33333333-3333-4333-8333-333333333333', ENC: '22222222-2222-4222-8222-222222222222',
  K: '44444444-4444-4444-8444-444444444444', P: '55555555-5555-4555-8555-555555555555', X: '66666666-6666-4666-8666-666666666666' };
const ANDAMIO = `
  set timezone = 'UTC';
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  create table public.sim_usuario (uid uuid, gestor boolean default false);
  insert into public.sim_usuario values (null, false);
  create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim_usuario $$;
  create function private.la_usuario_activo() returns boolean language sql stable as $$ select true $$;
  create table public.locales (id text primary key, empresa_id text, activo boolean default true);
  create function private.pm11_local_activo(p_empresa_id text, p_local_id text) returns boolean language sql stable as
    $$ select exists (select 1 from public.locales l where l.id = p_local_id and l.empresa_id = p_empresa_id and l.activo) $$;
  create function private.pm13_p05_accion_autorizada(a text, b text, c text, d text, e text) returns boolean language sql stable as
    $$ select gestor from public.sim_usuario $$;
  create function private.pm11_auditar_empleado(a text, b text, c text, d text, e jsonb) returns void language sql as $$ select $$;
  create table public.perfiles (user_id uuid primary key, rol text, empleado_id text, activo boolean default true);
  create table public.membresias_usuario (id serial primary key, user_id uuid, empresa_id text, local_id text, todos_locales boolean default false, rol text, activo boolean default true);
  create table public.empleados (id text primary key, empresa_id text, local_id text, estado text, nombre text, datos jsonb);
  create table public.fichajes_registro (id text primary key, fecha date, datos jsonb, creado_en timestamptz default now());
  create table private.abc_operating_day_reglas (id serial primary key, empresa_id text, local_id text, cutoff_time time default '00:00',
    timezone_name text not null, vigente_desde timestamptz, vigente_hasta timestamptz, version int default 1);
  insert into public.locales values ('L1','E1',true), ('LK','E1',true), ('LP','E1',true), ('LX','E1',true);
  insert into public.empleados values
    ('EMP_CAJ','E1','L1','activo','Caja Prueba','{}'), ('EMP_CAM','E1','L1','activo','Sala Prueba','{}'),
    ('EMP_K','E1','LK','activo','Isla Prueba','{}'), ('EMP_K2','E1','LK','activo','Isla Dos','{}'),
    ('EMP_P','E1','LP','activo','Samoa Prueba','{}'), ('EMP_X','E1','LX','activo','Zona Rara','{}');
  insert into public.perfiles values
    ('${U.CAJ}','Cajero/a','EMP_CAJ',true), ('${U.ENC}','Encargado',null,true),
    ('${U.K}','Cajero/a','EMP_K',true), ('${U.P}','Cajero/a','EMP_P',true), ('${U.X}','Cajero/a','EMP_X',true);
  insert into public.membresias_usuario(user_id, empresa_id, local_id, rol, todos_locales) values
    ('${U.CAJ}','E1','L1','Cajero/a',false), ('${U.ENC}','E1',null,'Encargado',true),
    ('${U.K}','E1','LK','Cajero/a',false), ('${U.P}','E1','LP','Cajero/a',false), ('${U.X}','E1','LX','Cajero/a',false);
  -- Reglas de día operativo: una vencida y una futura para L1 (no cuentan), zonas lejanas para LK y LP,
  -- una zona que no existe para LX.
  insert into private.abc_operating_day_reglas(empresa_id, local_id, timezone_name, vigente_desde, vigente_hasta, version) values
    ('E1','L1','Asia/Tokyo', now() - interval '20 days', now() - interval '10 days', 1),
    ('E1','L1','America/New_York', now() + interval '10 days', null, 2),
    ('E1','LK','Pacific/Kiritimati', now() - interval '1 day', null, 1),
    ('E1','LP','Pacific/Pago_Pago', now() - interval '1 day', null, 1),
    ('E1','LX','Marte/Base_Uno', now() - interval '1 day', null, 1);
`;
const como = (db, uid, gestor = false) => db.exec(`update public.sim_usuario set uid = '${uid}', gestor = ${gestor}`);
let op = 0;
async function fichar(db, uid, emp, local, tipo = 'entrada') {
  await como(db, uid);
  try {
    const r = await db.query(`select public.pm13_fichar('${emp}','${local}','${tipo}','op-${++op}') v`);
    return r.rows[0].v;
  } catch (e) { return { error: String(e.message || e) }; }
}
async function llamar(db, sql) {
  try { return (await db.query(sql)).rows[0].v; } catch (e) { return { error: String(e.message || e) }; }
}
const ahora = async (db, zona) => (await db.query(
  `select to_char(clock_timestamp() at time zone '${zona}','HH24:MI') h, (clock_timestamp() at time zone '${zona}')::date::text f`)).rows[0];

check('existe la migración 20270101130000_q19_fichaje_hora_local.sql', MIG !== null);
check('existe el «deshacer» RQ19_deshacer_q19_fichaje_hora_local.sql', DESHACER !== null);
check('existen la comprobación previa y la posterior', PRE !== null && POST !== null);

const db = new PGlite();
const a = await exec(db, ANDAMIO + privadas + vivas);
check('andamio y funciones vivas', a.ok, a.error);
for (const f of Object.keys(HUELLAS)) {
  check(`0. ${f} es idéntica a la viva (md5 ${HUELLAS[f].slice(0, 8)}…)`, (await uno(db, `select md5(prosrc) from pg_proc where oid = ${FIRMAS[f]}`)) === HUELLAS[f]);
}
await db.exec(`revoke all on function public.pm13_fichar(text,text,text,text) from public, anon; grant execute on function public.pm13_fichar(text,text,text,text) to authenticated;`);
const defsAntes = {};
const aclAntes = {};
for (const f of Object.keys(FIRMAS)) {
  defsAntes[f] = await uno(db, `select pg_get_functiondef(${FIRMAS[f]})`);
  aclAntes[f] = await uno(db, `select coalesce(array_to_string(proacl, ','), 'default') from pg_proc where oid = ${FIRMAS[f]}`);
}

// Antes: la hora sale en UTC (reproduce Q19).
{
  const utc0 = await ahora(db, 'UTC');
  const r = await fichar(db, U.CAJ, 'EMP_CAJ', 'L1');
  const utc1 = await ahora(db, 'UTC');
  const mad = await ahora(db, 'Europe/Madrid');
  check('1. antes: la hora guardada es la de UTC, no la de Madrid (reproduce Q19)',
    r.ok && [utc0.h, utc1.h].includes(r.fichaje.hora) && r.fichaje.hora !== mad.h, JSON.stringify(r.fichaje || r));
  await db.exec(`delete from public.fichajes_registro`);
}

if (MIG && DESHACER && PRE && POST) {
  const pre = (await db.query(PRE)).rows[0];
  check('1b. la comprobación previa sale toda a true', Object.values(pre).every((x) => x === true), JSON.stringify(pre));

  const m = await exec(db, MIG);
  check('2. la migración se aplica', m.ok, m.error);
  const post = (await db.query(POST)).rows[0];
  const logicas = Object.entries(post).filter(([k]) => !k.startsWith('huella'));
  check('2b. la comprobación posterior sale a true', logicas.every(([, x]) => x === true), JSON.stringify(post));
  console.log(`      huellas tras aplicar: fichar ${post.huella_fichar} · manual ${post.huella_manual} · corregir ${post.huella_corregir}`);

  // 3. Fichar guarda la fecha y la hora de Madrid cuando el local no tiene regla vigente.
  {
    const m0 = await ahora(db, 'Europe/Madrid');
    const r = await fichar(db, U.CAJ, 'EMP_CAJ', 'L1');
    const m1 = await ahora(db, 'Europe/Madrid');
    check('3a. sin regla vigente (una vencida y otra futura): la hora es la de Madrid', r.ok && [m0.h, m1.h].includes(r.fichaje.hora), JSON.stringify(r.fichaje || r));
    check('3b. la fecha es la de Madrid', r.ok && [m0.f, m1.f].includes(r.fichaje.fecha), JSON.stringify(r.fichaje || r));
    const col = await uno(db, `select fecha::text from public.fichajes_registro where id = '${r.fichaje && r.fichaje.id}'`);
    check('3c. la columna fecha coincide con la de los datos', col === r.fichaje?.fecha, col);
    check('3d. el momento exacto (timestamp) se sigue guardando con su zona', typeof r.fichaje?.timestamp === 'string' && /[+-]\d\d(:\d\d)?$|Z$/.test(r.fichaje.timestamp), r.fichaje?.timestamp);
  }
  // 4. La zona de la regla vigente del local manda: sirve para ver que también cambia la fecha.
  {
    const k0 = await ahora(db, 'Pacific/Kiritimati');
    const rk = await fichar(db, U.K, 'EMP_K', 'LK');
    const k1 = await ahora(db, 'Pacific/Kiritimati');
    check('4a. local con regla Pacific/Kiritimati (UTC+14): fecha y hora de esa zona',
      rk.ok && [k0.h, k1.h].includes(rk.fichaje.hora) && [k0.f, k1.f].includes(rk.fichaje.fecha), JSON.stringify(rk.fichaje || rk));
    const p0 = await ahora(db, 'Pacific/Pago_Pago');
    const rp = await fichar(db, U.P, 'EMP_P', 'LP');
    const p1 = await ahora(db, 'Pacific/Pago_Pago');
    check('4b. local con regla Pacific/Pago_Pago (UTC−11): fecha y hora de esa zona',
      rp.ok && [p0.h, p1.h].includes(rp.fichaje.hora) && [p0.f, p1.f].includes(rp.fichaje.fecha), JSON.stringify(rp.fichaje || rp));
    const hoyUtc = await uno(db, `select current_date::text`);
    check('4c. al menos uno de los dos días no es el de UTC: la fecha ya no sale de current_date',
      (rk.fichaje && rk.fichaje.fecha !== hoyUtc) || (rp.fichaje && rp.fichaje.fecha !== hoyUtc), `UTC ${hoyUtc}, K ${rk.fichaje?.fecha}, P ${rp.fichaje?.fecha}`);
    const x0 = await ahora(db, 'Europe/Madrid');
    const rx = await fichar(db, U.X, 'EMP_X', 'LX');
    const x1 = await ahora(db, 'Europe/Madrid');
    check('4d. una zona que no existe no rompe el fichaje: usa Madrid', rx.ok && [x0.h, x1.h].includes(rx.fichaje.hora), JSON.stringify(rx.fichaje || rx));
  }
  // 5. Fichaje manual: «la fecha no puede ser futura» se mira en la zona del local.
  {
    const hoyK = (await ahora(db, 'Pacific/Kiritimati')).f;
    await como(db, U.ENC, true);
    const ok = await llamar(db, `select public.pm13_fichaje_manual('EMP_K2','LK','${hoyK}'::date,'00:00','entrada','man-1','prueba') v`);
    check('5a. manual con el día de hoy del local (Kiritimati) se acepta aunque en UTC aún sea otro día', ok.ok === true, JSON.stringify(ok));
    const manK = await llamar(db, `select public.pm13_fichaje_manual('EMP_K2','LK','${hoyK}'::date + 1,'00:01','salida','man-2','prueba') v`);
    check('5b. manual con mañana del local se rechaza', /fichaje_manual_fecha_invalida/.test(manK.error || ''), JSON.stringify(manK));
    const hoyM = (await ahora(db, 'Europe/Madrid')).f;
    const manM = await llamar(db, `select public.pm13_fichaje_manual('EMP_CAM','L1','${hoyM}'::date + 1,'00:00','entrada','man-3','prueba') v`);
    check('5c. en un local sin regla, mañana de Madrid se rechaza', /fichaje_manual_fecha_invalida/.test(manM.error || ''), JSON.stringify(manM));
  }
  // 6. Corrección: la misma regla, con la zona del local del fichaje.
  {
    const id = await uno(db, `select id from public.fichajes_registro where datos->>'empleadoId' = 'EMP_P' limit 1`);
    const hoyP = (await ahora(db, 'Pacific/Pago_Pago')).f;
    await como(db, U.ENC, true);
    const ok = await llamar(db, `select public.pm13_corregir_fichaje('${id}','${hoyP}'::date,'00:00','entrada','cor-1','prueba') v`);
    check('6a. corregir al día de hoy del local (Pago Pago) se acepta', ok.ok === true, JSON.stringify(ok));
    const mal = await llamar(db, `select public.pm13_corregir_fichaje('${id}','${hoyP}'::date + 1,'00:00','entrada','cor-2','prueba') v`);
    check('6b. corregir a mañana del local se rechaza', /fichaje_correccion_datos_invalidos/.test(mal.error || ''), JSON.stringify(mal));
  }
  // 7. Nada más cambia.
  for (const f of Object.keys(FIRMAS)) {
    check(`7a. ${f}: mismos privilegios`, (await uno(db, `select coalesce(array_to_string(proacl, ','), 'default') from pg_proc where oid = ${FIRMAS[f]}`)) === aclAntes[f]);
    check(`7b. ${f}: sigue siendo SECURITY DEFINER`, (await uno(db, `select prosecdef from pg_proc where oid = ${FIRMAS[f]}`)) === true);
  }
  for (const h of ['private.pm13_fichaje_zona(text)', 'private.pm13_fichaje_hoy(text)']) {
    check(`7c. ${h}: ni anon ni authenticated pueden llamarla`,
      (await uno(db, `select not has_function_privilege('anon','${h}','execute') and not has_function_privilege('authenticated','${h}','execute')`)) === true);
  }
  const defsTras = {};
  for (const f of Object.keys(FIRMAS)) defsTras[f] = await uno(db, `select pg_get_functiondef(${FIRMAS[f]})`);
  const m2 = await exec(db, MIG);
  let iguales = m2.ok;
  for (const f of Object.keys(FIRMAS)) iguales = iguales && (await uno(db, `select pg_get_functiondef(${FIRMAS[f]})`)) === defsTras[f];
  check('8. aplicar otra vez no cambia nada', iguales, m2.error);

  // 9. Deshacer.
  const d = await exec(db, DESHACER);
  check('9a. el «deshacer» se aplica', d.ok, d.error);
  for (const f of Object.keys(FIRMAS)) {
    check(`9b. ${f}: tras deshacer vuelve a la huella original`, (await uno(db, `select md5(prosrc) from pg_proc where oid = ${FIRMAS[f]}`)) === HUELLAS[f]);
    check(`9c. ${f}: tras deshacer la definición es idéntica`, (await uno(db, `select pg_get_functiondef(${FIRMAS[f]})`)) === defsAntes[f]);
  }
  check('9d. tras deshacer no quedan las funciones nuevas',
    (await uno(db, `select to_regprocedure('private.pm13_fichaje_zona(text)') is null and to_regprocedure('private.pm13_fichaje_hoy(text)') is null`)) === true);
  const d2 = await exec(db, DESHACER);
  check('9e. deshacer otra vez no falla', d2.ok, d2.error);
  const reap = await exec(db, MIG);
  check('9f. se puede volver a aplicar', reap.ok && (await uno(db, `select position('pm13_fichaje_zona' in prosrc) > 0 from pg_proc where oid = ${FIRMAS['public.pm13_fichar']}`)) === true, reap.error);

  // 10. Una función distinta de la esperada: se para y no cambia nada de las tres.
  await exec(db, DESHACER);
  await exec(db, definicion('public.pm13_fichaje_manual').split(P05['public.pm13_fichaje_manual'][0]).join(P05['public.pm13_fichaje_manual'][1])
    .replace('p_fecha>current_date', 'p_fecha >current_date'));
  const rara = await uno(db, `select md5(prosrc) from pg_proc where oid = ${FIRMAS['public.pm13_fichaje_manual']}`);
  const mr = await exec(db, MIG);
  check('10. función distinta: la migración se para (Q19_SIN_COINCIDENCIA) y no toca ninguna de las tres',
    !mr.ok && /Q19_SIN_COINCIDENCIA/.test(mr.error)
    && (await uno(db, `select md5(prosrc) from pg_proc where oid = ${FIRMAS['public.pm13_fichaje_manual']}`)) === rara
    && (await uno(db, `select md5(prosrc) from pg_proc where oid = ${FIRMAS['public.pm13_fichar']}`)) === HUELLAS['public.pm13_fichar']
    && (await uno(db, `select to_regprocedure('private.pm13_fichaje_zona(text)') is null`)) === true, mr.error);
}
await db.close();

console.log(`\n${fallos} fallo(s).`);
process.exit(fallos ? 1 : 0);
