/**
 * Contrato PGlite de supabase/migrations/20270101140000_q22_arqueo_por_sesion.sql
 * y de su «deshacer» supabase/production-migrations/arqueo-por-sesion/RQ22_deshacer_q22_arqueo_por_sesion.sql
 *
 *   node tests/rediseno/q22-arqueo-por-sesion-pglite-contract.mjs
 *
 * Q22 (prueba de las fases 1 a 5 en QA-A2): solo se guarda un arqueo por día y local. En un segundo
 * turno del mismo día, «Guardar arqueo» no guarda. Causa: el índice único
 * pm08_un_arqueo_activo_dia_local (empresa, local, fecha) y la comprobación
 * «and a.fecha=p_operating_day» de public.abc_registrar_arqueo_caja. Desde C03 el arqueo se calcula
 * con las operaciones de UNA sesión de caja, así que la regla buena es un arqueo activo por sesión.
 *
 * Arreglo: dos índices únicos nuevos (uno por sesión; otro por día solo para los arqueos antiguos sin
 * sesión), se borra el índice por día y la comprobación pasa a «and a.session_id=p_session_id».
 * La función se cambia leyendo su definición viva; si no es la esperada, se para sin cambiar nada.
 *
 * Función de partida: la viva en QA y en producción (idénticas, md5 c066ae69…, leídas el 01/01/2027),
 * que es la de supabase/migrations/20261009060339_c03_arqueo_servidor.sql.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const PAQ = path.join(raiz, 'supabase/production-migrations/arqueo-por-sesion');
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20270101140000_q22_arqueo_por_sesion.sql'), 'utf8').catch(() => null);
const DESHACER = await readFile(path.join(PAQ, 'RQ22_deshacer_q22_arqueo_por_sesion.sql'), 'utf8').catch(() => null);
const PRE = await readFile(path.join(PAQ, 'PREFLIGHT_Q22_arqueo_por_sesion_solo_lectura.sql'), 'utf8').catch(() => null);
const POST = await readFile(path.join(PAQ, 'POSTFLIGHT_Q22_arqueo_por_sesion_solo_lectura.sql'), 'utf8').catch(() => null);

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
async function fila(db, sql) {
  try { const r = await db.query(sql); return r.rows[0] || null; }
  catch (e) { return { error: String(e && (e.message || e)) }; }
}

const HUELLA_VIVA = 'c066ae69ec3fd49ce9037841c5af65b9';
const HUELLA_Q22 = 'd9a3f63f2aee075fc9f2a704837d927e';
const FIRMA = `'public.abc_registrar_arqueo_caja(text,text,text,uuid,uuid,uuid,text,numeric,jsonb,text,date)'::regprocedure`;

// ---------------------------------------------------------------------------------------------
// 1. Base: tabla PM08, migración C03 entera (función viva) y lo que necesita, simulado.
// ---------------------------------------------------------------------------------------------
const R03A = await readFile(path.join(raiz, 'supabase/migrations/20260916195500_p2_r03a_restore_pm08_pm09_post_reset.sql'), 'utf8');
const iniTabla = R03A.indexOf('create table if not exists public.arqueos_caja (');
const finIndices = R03A.indexOf('create table if not exists public.arqueos_caja_anulaciones');
const TABLA_PM08 = R03A.slice(iniTabla, finIndices);
const C03 = await readFile(path.join(raiz, 'supabase/migrations/20261009060339_c03_arqueo_servidor.sql'), 'utf8');

const E = 'emp-q22', L = 'loc-q22', CAJA = '11111111-1111-4111-8111-111111111111';
const S1 = 'aaaaaaaa-0000-4000-8000-000000000001', S2 = 'aaaaaaaa-0000-4000-8000-000000000002';
const T = '22222222-2222-4222-8222-222222222222', U = '33333333-3333-4333-8333-333333333333';
const DIA = '2027-01-01';

const BASE = `
create role anon; create role authenticated; create role service_role;
create schema if not exists auth; create schema if not exists private;
create table public.sim(uid uuid, cap boolean not null default true, dia date not null default '${DIA}');
insert into public.sim(uid) values ('${U}');
create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim $$;
create function private.abc_tiene_capacidad(text,text,text) returns boolean language sql stable as $$ select cap from public.sim $$;
create function public.abc_obtener_dia_operativo_local(text,text) returns jsonb language sql stable as $$ select jsonb_build_object('operating_day',dia) from public.sim $$;
create table private.sim_ops(id text primary key, estado text not null, resultado jsonb);
create function private.abc_operacion_iniciar(p_id text,p_e text,p_l text,p_t text,p_req jsonb,p_term uuid) returns jsonb language plpgsql as $$
declare v private.sim_ops%rowtype;
begin
  select * into v from private.sim_ops where id=p_id;
  if found and v.estado='COMPLETADA' then return jsonb_build_object('replayed',true,'resultado',v.resultado || '{"replayed":true}'::jsonb); end if;
  insert into private.sim_ops(id,estado) values(p_id,'EN_CURSO') on conflict (id) do update set estado='EN_CURSO';
  return jsonb_build_object('replayed',false);
end $$;
create function private.abc_operacion_completar(p_id text,p_res jsonb) returns void language sql as $$ update private.sim_ops set estado='COMPLETADA', resultado=p_res where id=p_id $$;
create function private.abc_operacion_fallar(p_id text,p_res jsonb) returns void language sql as $$ select null::void $$;
create function private.abc_terminal_sesion_operativa(text,text,uuid,uuid) returns boolean language sql stable as $$ select true $$;
create function private.abc_request_hash(p jsonb) returns text language sql immutable as $$ select md5(p::text) $$;
create table public.caja_sesiones(id uuid primary key, empresa_id text, local_id text, caja_id uuid, estado text);
create table public.caja_operaciones(empresa_id text, local_id text, session_id uuid, categoria text, efecto_efectivo numeric(14,2), currency_code text);
create table public.abc_eventos(empresa_id text, local_id text, operation_id text, aggregate_type text, aggregate_id text, event_type text,
  payload jsonb, actor_user_id uuid, terminal_id uuid, occurred_at timestamptz, operating_day date);
${TABLA_PM08}
${C03}
insert into public.caja_sesiones values ('${S1}','${E}','${L}','${CAJA}','ABIERTA');
insert into public.caja_operaciones values ('${E}','${L}','${S1}','FONDO_INICIAL',50,'EUR'),('${E}','${L}','${S1}','VENTA',2.97,'EUR');
`;

function arqueo(op, sesion, contado) {
  return `select public.abc_registrar_arqueo_caja('${op}','${E}','${L}','${CAJA}','${sesion}','${T}','EUR',${contado},'{}'::jsonb,'nota','${DIA}')`;
}
const huella = (db) => uno(db, `select md5(prosrc) from pg_proc where oid=${FIRMA}`);
const indices = (db) => uno(db, `select coalesce(string_agg(indexname||'='||indexdef, ' | ' order by indexname),'') from pg_indexes where schemaname='public' and tablename='arqueos_caja' and indexname in ('pm08_un_arqueo_activo_dia_local','q22_un_arqueo_activo_sesion','q22_un_arqueo_activo_dia_sin_sesion')`);
async function segundoTurno(db) {
  await exec(db, `update public.caja_sesiones set estado='CERRADA' where id='${S1}';
    insert into public.caja_sesiones values ('${S2}','${E}','${L}','${CAJA}','ABIERTA') on conflict (id) do update set estado='ABIERTA';
    insert into public.caja_operaciones values ('${E}','${L}','${S2}','FONDO_INICIAL',80,'EUR'),('${E}','${L}','${S2}','VENTA',10,'EUR');`);
}
async function anular(db, sesion) {
  return exec(db, `update public.arqueos_caja set estado='ANULADO', anulado_por_operation_id='anul.'||md5(operation_id), anulado_motivo='prueba',
    anulado_actor_user_id='${U}', anulado_at=now() where session_id='${sesion}' and estado='ACTIVO'`);
}
async function booleanos(db, sql) {
  const f = await fila(db, sql);
  if (!f || f.error) return { ok: false, detalle: f ? f.error : 'sin fila' };
  const malos = Object.entries(f).filter(([k, v]) => typeof v === 'boolean' && v !== true).map(([k]) => k);
  const hayBool = Object.values(f).some((v) => typeof v === 'boolean');
  return { ok: hayBool && malos.length === 0, detalle: malos.join(', ') || JSON.stringify(f), fila: f };
}

check('0a. existe la migración Q22', !!MIG);
check('0b. existe el deshacer RQ22', !!DESHACER);
check('0c. existen la comprobación previa y la posterior', !!PRE && !!POST);

// ---------------------------------------------------------------------------------------------
// 2. Antes: reproduce el fallo.
// ---------------------------------------------------------------------------------------------
{
  const db = new PGlite();
  const b = await exec(db, BASE);
  check('1a. la base con la función viva C03 se monta', b.ok, b.error || '');
  check('1b. la función de partida es la viva de QA y producción', (await huella(db)) === HUELLA_VIVA, await huella(db));
  const r1 = await exec(db, arqueo('op-q22-antes-1', S1, 52.97));
  check('1c. primer turno: el arqueo se guarda', r1.ok, r1.error || '');
  await segundoTurno(db);
  const r2 = await exec(db, arqueo('op-q22-antes-2', S2, 90));
  check('1d. ANTES: el segundo turno del día no puede guardar su arqueo (reproduce Q22)', !r2.ok && /arqueo_ya_existe/.test(r2.error || ''), r2.error || 'se guardó');
  if (PRE) {
    const p = await booleanos(db, PRE);
    check('1e. la comprobación previa sale bien antes de aplicar', p.ok, p.detalle);
  }
  await db.close();
}

// ---------------------------------------------------------------------------------------------
// 3. Después: aplicar y comprobar.
// ---------------------------------------------------------------------------------------------
if (MIG) {
  const db = new PGlite();
  await exec(db, BASE);
  await exec(db, arqueo('op-q22-1', S1, 52.97));
  const a = await exec(db, MIG);
  check('2a. la migración se aplica', a.ok, a.error || '');
  const h = await huella(db);
  check('2b. la función cambia', h !== HUELLA_VIVA, h);
  if (HUELLA_Q22 !== '__HUELLA_' + 'Q22__') check('2c. huella nueva de la función', h === HUELLA_Q22, h);
  else console.log(`[INFO] huella nueva de la función: ${h}`);
  const def = await uno(db, `select prosrc from pg_proc where oid=${FIRMA}`);
  const NUEVO = 'and a.fecha=p_operating_day and a.session_id=p_session_id';
  check('2d. la comprobación ahora es por sesión y día', def.split(NUEVO).length === 2 && def.split('and a.fecha=p_operating_day').length === 2);
  const viva = C03.slice(C03.indexOf('as $$', C03.indexOf('create or replace function public.abc_registrar_arqueo_caja(')) + 5);
  check('2e. lo demás de la función no cambia (deshaciendo el cambio sale la viva exacta)', def.replace(NUEVO, 'and a.fecha=p_operating_day') === viva.slice(0, viva.indexOf('$$;')));
  const idx = await indices(db);
  check('2f. el índice por día ya no está', !/pm08_un_arqueo_activo_dia_local/.test(idx), idx);
  check('2g. índice único por sesión y día', /q22_un_arqueo_activo_sesion=CREATE UNIQUE INDEX q22_un_arqueo_activo_sesion ON public\.arqueos_caja USING btree \(empresa_id, local_id, session_id, fecha\) WHERE \(\(estado = 'ACTIVO'::text\) AND \(session_id IS NOT NULL\)\)/.test(idx), idx);
  check('2h. índice único por día solo para arqueos sin sesión', /q22_un_arqueo_activo_dia_sin_sesion=CREATE UNIQUE INDEX q22_un_arqueo_activo_dia_sin_sesion ON public\.arqueos_caja USING btree \(empresa_id, local_id, fecha\) WHERE \(\(estado = 'ACTIVO'::text\) AND \(session_id IS NULL\)\)/.test(idx), idx);

  await segundoTurno(db);
  const r2 = await exec(db, arqueo('op-q22-2', S2, 90));
  check('3a. DESPUÉS: el segundo turno del mismo día guarda su arqueo', r2.ok, r2.error || '');
  const a2 = await fila(db, `select efectivo_base::text b, efectivo_esperado::text e, diferencia::text d, fecha::text f from public.arqueos_caja where session_id='${S2}' and estado='ACTIVO'`);
  check('3b. el esperado del segundo turno sale solo de sus operaciones (80 + 10)', a2 && a2.b === '80.00' && a2.e === '90.00' && a2.d === '0.00' && a2.f === DIA, JSON.stringify(a2));
  const a1 = await uno(db, `select count(*)::int from public.arqueos_caja where session_id='${S1}' and estado='ACTIVO'`);
  check('3c. el arqueo del primer turno sigue activo', a1 === 1, String(a1));
  const r3 = await exec(db, arqueo('op-q22-3', S2, 90));
  check('3d. dos arqueos activos en la misma sesión: se rechaza', !r3.ok && /arqueo_ya_existe/.test(r3.error || ''), r3.error || 'se guardó');
  const r4 = await uno(db, arqueo('op-q22-2', S2, 90));
  check('3e. repetir la misma operación no duplica (devuelve la primera)', typeof r4 === 'object' && r4 && r4.replayed === true, JSON.stringify(r4));
  const total = await uno(db, `select count(*)::int from public.arqueos_caja`);
  check('3f. en total hay dos arqueos, uno por turno', total === 2, String(total));
  await exec(db, `update public.sim set dia='2027-01-02'`);
  const r4b = await exec(db, arqueo('op-q22-4b', S2, 90).replace(`'${DIA}')`, `'2027-01-02')`));
  check('3f2. la misma sesión, abierta al día siguiente, puede hacer el arqueo de ese día (como hasta ahora)', r4b.ok, r4b.error || '');
  await exec(db, `delete from public.arqueos_caja where abc_command_id='op-q22-4b'; update public.sim set dia='${DIA}'`);
  await anular(db, S2);
  const r5 = await exec(db, arqueo('op-q22-5', S2, 91));
  check('3g. anulado el arqueo del turno, se puede volver a contar', r5.ok, r5.error || '');
  const r6 = await exec(db, `insert into public.arqueos_caja(operation_id,empresa_id,local_id,fecha,efectivo_base,efectivo_esperado,efectivo_contado,diferencia,payload,actor_user_id,session_id)
    values ('directo.q22.1','${E}','${L}','${DIA}',0,0,0,0,'{}','${U}','${S2}')`);
  check('3h. el índice impide dos activos en la misma sesión aunque se escriba a mano', !r6.ok && /unique|duplicate|único|duplicad/i.test(r6.error || ''), r6.error || 'entró');
  const r7 = await exec(db, `insert into public.arqueos_caja(operation_id,empresa_id,local_id,fecha,efectivo_base,efectivo_esperado,efectivo_contado,diferencia,payload,actor_user_id)
    values ('antiguo.q22.1','${E}','${L}','2026-12-01',0,0,0,0,'{}','${U}'),('antiguo.q22.2','${E}','${L}','2026-12-01',0,0,0,0,'{}','${U}')`);
  check('3i. los arqueos antiguos sin sesión siguen siendo uno por día y local', !r7.ok && /unique|duplicate|único|duplicad/i.test(r7.error || ''), r7.error || 'entraron');
  const r8 = await exec(db, `insert into public.arqueos_caja(operation_id,empresa_id,local_id,fecha,efectivo_base,efectivo_esperado,efectivo_contado,diferencia,payload,actor_user_id)
    values ('antiguo.q22.3','${E}','${L}','2026-12-02',0,0,0,0,'{}','${U}')`);
  check('3j. un arqueo antiguo sin sesión en otro día entra', r8.ok, r8.error || '');
  await exec(db, `update public.sim set cap=false`);
  const r9 = await exec(db, arqueo('op-q22-9', S2, 91));
  check('3k. sin permiso de caja sigue rechazándose', !r9.ok && /abc_arqueo_caja_no_autorizado/.test(r9.error || ''), r9.error || '');
  await exec(db, `update public.sim set cap=true`);
  const seg = await fila(db, `select p.prosecdef s, array_to_string(p.proconfig,',') c,
      has_function_privilege('authenticated',p.oid,'EXECUTE') au, has_function_privilege('anon',p.oid,'EXECUTE') an
      from pg_proc p where p.oid=${FIRMA}`);
  check('3l. sigue SECURITY DEFINER con search_path vacío', seg && seg.s === true && /search_path=("")?$/.test(seg.c || ''), JSON.stringify(seg));
  check('3m. permisos iguales: authenticated sí, anon no', seg && seg.au === true && seg.an === false, JSON.stringify(seg));
  const com = await uno(db, `select obj_description(${FIRMA},'pg_proc')`);
  check('3n. el comentario de la función se conserva', /^C03:/.test(com || ''), com);
  if (POST) {
    const p = await booleanos(db, POST);
    check('3o. la comprobación posterior sale bien', p.ok, p.detalle);
  }

  // Idempotencia.
  const h1 = await huella(db); const i1 = await indices(db);
  const b2 = await exec(db, MIG);
  check('4a. aplicar otra vez no falla', b2.ok, b2.error || '');
  check('4b. aplicar otra vez no cambia nada', (await huella(db)) === h1 && (await indices(db)) === i1);

  // Deshacer con dos arqueos activos el mismo día: se para.
  if (DESHACER) {
    const d1 = await exec(db, DESHACER);
    check('5a. deshacer con dos arqueos activos el mismo día se para', !d1.ok && /Q22_DESHACER_DUPLICADOS/.test(d1.error || ''), d1.error || 'se deshizo');
    check('5b. y no cambia nada', (await huella(db)) === h1 && (await indices(db)) === i1);
    await anular(db, S2);
    const d2 = await exec(db, DESHACER);
    check('5c. con un solo arqueo activo por día, deshacer funciona', d2.ok, d2.error || '');
    check('5d. la función vuelve exacta a la viva', (await huella(db)) === HUELLA_VIVA, await huella(db));
    const idx2 = await indices(db);
    check('5e. vuelve el índice por día y se van los de Q22', idx2 === "pm08_un_arqueo_activo_dia_local=CREATE UNIQUE INDEX pm08_un_arqueo_activo_dia_local ON public.arqueos_caja USING btree (empresa_id, local_id, fecha) WHERE (estado = 'ACTIVO'::text)", idx2);
    const d3 = await exec(db, DESHACER);
    check('5f. deshacer dos veces no falla ni cambia nada', d3.ok && (await huella(db)) === HUELLA_VIVA && (await indices(db)) === idx2, d3.error || '');
    if (PRE) {
      const p = await booleanos(db, PRE);
      check('5g. tras deshacer, la comprobación previa vuelve a salir bien', p.ok, p.detalle);
    }
    const b3 = await exec(db, MIG);
    check('5h. se puede volver a aplicar', b3.ok && (await huella(db)) === h1 && (await indices(db)) === i1, b3.error || '');
  }
  await db.close();
}

// ---------------------------------------------------------------------------------------------
// 4. Estados que no son los esperados: se para sin cambiar nada.
// ---------------------------------------------------------------------------------------------
if (MIG) {
  const db = new PGlite();
  await exec(db, BASE);
  await exec(db, `create or replace function public.q22_tmp() returns void language plpgsql as $f$
    declare d text; begin
      d := pg_get_functiondef(${FIRMA});
      execute replace(d, 'and a.fecha=p_operating_day', 'and a.fecha>=p_operating_day');
    end $f$; select public.q22_tmp(); drop function public.q22_tmp();`);
  const h0 = await huella(db); const i0 = await indices(db);
  const r = await exec(db, MIG);
  check('6a. función distinta de la esperada: se para con Q22_SIN_COINCIDENCIA', !r.ok && /Q22_SIN_COINCIDENCIA/.test(r.error || ''), r.error || 'se aplicó');
  check('6b. y no cambia nada', (await huella(db)) === h0 && (await indices(db)) === i0);
  await db.close();
}
if (MIG) {
  const db = new PGlite();
  await exec(db, BASE);
  await exec(db, `create unique index q22_un_arqueo_activo_sesion on public.arqueos_caja(empresa_id,local_id,session_id) where estado='ACTIVO' and session_id is not null`);
  const h0 = await huella(db); const i0 = await indices(db);
  const r = await exec(db, MIG);
  check('6c. a medio aplicar: se para con Q22_ESTADO_MIXTO', !r.ok && /Q22_ESTADO_MIXTO/.test(r.error || ''), r.error || 'se aplicó');
  check('6d. y no cambia nada', (await huella(db)) === h0 && (await indices(db)) === i0);
  if (PRE) {
    const p = await booleanos(db, PRE);
    check('6e. la comprobación previa avisa del estado a medias', !p.ok, p.detalle);
  }
  await db.close();
}

// ---------------------------------------------------------------------------------------------
// 5. Forma de los ficheros.
// ---------------------------------------------------------------------------------------------
if (MIG) {
  check('7a. la migración va en una transacción', /^\s*(--[^\n]*\n\s*)*begin;/i.test(MIG) && /commit;\s*$/i.test(MIG));
  check('7b. la migración no toca otras funciones ni datos', !/\b(delete|truncate|update)\b\s/i.test(MIG.replace(/--[^\n]*/g, '')));
}
if (PRE && POST) {
  check('7c. previa y posterior son solo lectura', ![PRE, POST].some((s) => /\b(insert|update|delete|create|drop|alter|grant|revoke)\b/i.test(s.replace(/--[^\n]*/g, ''))));
}

console.log(fallos ? `\n${fallos} fallos` : '\nTodo bien');
process.exit(fallos ? 1 : 0);
