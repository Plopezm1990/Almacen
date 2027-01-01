/**
 * Contrato PGlite de supabase/migrations/20270101120000_q18_ficha_propia_fichaje.sql
 * y de su «deshacer» supabase/production-migrations/ficha-propia/RQ18_deshacer_q18_ficha_propia.sql
 *
 *   node tests/rediseno/q18-ficha-propia-pglite-contract.mjs
 *
 * Q18 (prueba en QA de las fases 1 a 5): un empleado con cuenta propia no puede fichar.
 * public.obtener_contexto_operativo busca la ficha del empleado en almacen_kv (clave «empleados»),
 * pero desde PM-11 las fichas viven en public.empleados y esa clave está vacía en QA y en producción.
 * Resultado: el contexto llega sin ficha y la pantalla dice «No encontramos tu ficha de empleado».
 *
 * La migración NO copia la función: lee la definición viva, añade un bloque justo antes del
 * «return» final y comprueba que el punto de inserción aparece una sola vez. El bloque:
 *   - saca la ficha propia de public.empleados (solo id, nombre, puesto, cargo, activo y local;
 *     nunca DNI, sueldo ni documentos);
 *   - si la ficha existe pero está de baja o es de otro local, no hay ficha;
 *   - si no hay fila en public.empleados, deja el resultado de antes (almacen_kv);
 *   - el Encargado recibe la lista de fichas activas del local desde public.empleados.
 *
 * Se prueba sobre las dos versiones vivas de la función:
 *   - producción: la de 20261108193000 (md5 05661e8c…);
 *   - QA: la misma con el cargo «Cocina» de AP-56 (md5 223867a5…).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG_RUTA = path.join(raiz, 'supabase/migrations/20270101120000_q18_ficha_propia_fichaje.sql');
const DESHACER_RUTA = path.join(raiz, 'supabase/production-migrations/ficha-propia/RQ18_deshacer_q18_ficha_propia.sql');
const MIG = await readFile(MIG_RUTA, 'utf8').catch(() => null);
const PRE = await readFile(path.join(raiz, 'supabase/production-migrations/ficha-propia/PREFLIGHT_Q18_ficha_propia_solo_lectura.sql'), 'utf8').catch(() => null);
const POST = await readFile(path.join(raiz, 'supabase/production-migrations/ficha-propia/POSTFLIGHT_Q18_ficha_propia_solo_lectura.sql'), 'utf8').catch(() => null);
const DESHACER = await readFile(DESHACER_RUTA, 'utf8').catch(() => null);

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
// 1. La función tal como está en producción y en QA.
// ---------------------------------------------------------------------------------------------
const N02 = await readFile(path.join(raiz, 'supabase/migrations/20261108193000_n02_reconcile_deployed_db_functions.sql'), 'utf8');
const ini = N02.indexOf('create or replace function public.obtener_contexto_operativo(');
const TAG = '$function$';
const tagIni = N02.indexOf(TAG, ini);
const tagFin = N02.indexOf(TAG, tagIni + TAG.length);
const cuerpoLf = N02.slice(tagIni + TAG.length, tagFin);
const cabecera = N02.slice(ini, tagIni + TAG.length);
const cuerpoProd = cuerpoLf.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');
const cuerpoQa = cuerpoProd
  .split("v_rol in ('Encargado', 'Cajero/a', 'Churrero/a')").join("v_rol in ('Encargado', 'Cajero/a', 'Churrero/a', 'Cocina')")
  .split("if v_rol in ('Cajero/a', 'Churrero/a') then").join("if v_rol in ('Cajero/a', 'Churrero/a', 'Cocina') then")
  .split("if v_rol = 'Churrero/a' then").join("if v_rol in ('Churrero/a', 'Cocina') then");
const funcion = (cuerpo) => `${cabecera}${cuerpo}${TAG};
revoke all on function public.obtener_contexto_operativo(text) from public, anon;
grant execute on function public.obtener_contexto_operativo(text) to authenticated;`;
const VARIANTES = [
  { nombre: 'producción', cuerpo: cuerpoProd, huella: '05661e8c3cec97e4d7245e45cd826471', cargoCocina: 'Churrero/a' },
  { nombre: 'QA', cuerpo: cuerpoQa, huella: '223867a5ebf24cd9185d4f8914bcd430', cargoCocina: 'Cocina' },
];

// ---------------------------------------------------------------------------------------------
// 2. Andamio mínimo con datos inventados.
// ---------------------------------------------------------------------------------------------
const U = {
  ENC: '22222222-2222-4222-8222-222222222222', CAJ: '33333333-3333-4333-8333-333333333333',
  COC: '44444444-4444-4444-8444-444444444444', CAM: '55555555-5555-4555-8555-555555555555',
  BAJA: '66666666-6666-4666-8666-666666666666', OTRO: '77777777-7777-4777-8777-777777777777',
  LEG: '88888888-8888-4888-8888-888888888888',
};
const andamio = (cargoCocina) => `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  create table public.sim_usuario (uid uuid);
  insert into public.sim_usuario values (null);
  create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim_usuario $$;
  create table public.perfiles (user_id uuid primary key, rol text not null, empleado_id text, activo boolean default true);
  create table public.membresias_usuario (id serial primary key, user_id uuid, empresa_id text, local_id text, todos_locales boolean default false, rol text, activo boolean default true);
  create table public.empresas (id text primary key, activo boolean default true);
  create table public.locales (id text primary key, empresa_id text, activo boolean default true);
  create table public.almacen_kv (key text, empresa_id text, local_id text, value jsonb);
  create table public.empleados (id text primary key, empresa_id text, local_id text, estado text, nombre text, datos jsonb);
  insert into public.empresas values ('E1', true);
  insert into public.locales values ('L1','E1',true), ('L2','E1',true);
  insert into public.empleados values
    ('EMP_CAJ','E1','L1','activo','Caja Prueba','{"puesto":"Caja","rol":"Cajero/a","dni":"00000000T","salarioBrutoMensual":1500,"documentos":[]}'),
    ('EMP_COC','E1','L1','activo','Cocina Prueba','{"puesto":"Cocina","rol":"${cargoCocina}","dni":"00000001R"}'),
    ('EMP_CAM','E1','L1','activo','Sala Prueba','{"puesto":"Sala","rol":"Camarero/a"}'),
    ('EMP_ENC','E1','L1','activo','Encargo Prueba','{"puesto":"Encargo","rol":"Encargado","salarioBrutoMensual":2000}'),
    ('EMP_BAJA','E1','L1','inactivo','Baja Prueba','{"puesto":"Caja","rol":"Cajero/a"}'),
    ('EMP_L2','E1','L2','activo','Otro Local','{"puesto":"Caja","rol":"Cajero/a"}');
  insert into public.perfiles values
    ('${U.ENC}','Encargado','EMP_ENC',true), ('${U.CAJ}','Cajero/a','EMP_CAJ',true),
    ('${U.COC}','${cargoCocina}','EMP_COC',true), ('${U.CAM}','Camarero/a','EMP_CAM',true),
    ('${U.BAJA}','Cajero/a','EMP_BAJA',true), ('${U.OTRO}','Cajero/a','EMP_L2',true),
    ('${U.LEG}','Cajero/a','EMP_LEG',true);
  insert into public.membresias_usuario(user_id, empresa_id, local_id, rol) values
    ('${U.ENC}','E1','L1','Encargado'), ('${U.CAJ}','E1','L1','Cajero/a'), ('${U.COC}','E1','L1','${cargoCocina}'),
    ('${U.CAM}','E1','L1','Camarero/a'), ('${U.BAJA}','E1','L1','Cajero/a'), ('${U.OTRO}','E1','L1','Cajero/a'),
    ('${U.LEG}','E1','L1','Cajero/a');
`;
const contexto = async (db, uid, local = 'L1') => {
  await db.exec(`update public.sim_usuario set uid = '${uid}'`);
  try {
    const r = await db.query(`select public.obtener_contexto_operativo(${local ? `'${local}'` : 'null'}) v`);
    return r.rows[0].v;
  } catch (e) { return { error: String(e.message || e) }; }
};
const claves = (o) => (o ? Object.keys(o).sort().join(',') : 'null');
const SEGURAS = 'activo,id,localId,nombre,puesto,rol';
const firma = `'public.obtener_contexto_operativo(text)'::regprocedure`;

check('existe la migración 20270101120000_q18_ficha_propia_fichaje.sql', MIG !== null);
check('existe el «deshacer» RQ18_deshacer_q18_ficha_propia.sql', DESHACER !== null);

for (const v of VARIANTES) {
  const t = (s) => `[${v.nombre}] ${s}`;
  const db = new PGlite();
  const a = await exec(db, andamio(v.cargoCocina));
  check(t('andamio'), a.ok, a.error);
  const f = await exec(db, funcion(v.cuerpo));
  check(t('se carga la función'), f.ok, f.error);
  check(t('0. la función es idéntica a la viva'), (await uno(db, `select md5(prosrc) from pg_proc where oid = ${firma}`)) === v.huella);
  const defAntes = await uno(db, `select pg_get_functiondef(${firma})`);
  const aclAntes = await uno(db, `select coalesce(array_to_string(proacl, ','), 'default') from pg_proc where oid = ${firma}`);

  // Antes: sin almacen_kv la ficha no llega (el fallo de QA).
  const antes = await contexto(db, U.CAJ);
  check(t('1. antes: Cajero/a con cuenta propia recibe empleado null (reproduce Q18)'), antes && antes.empleado === null, JSON.stringify(antes && antes.empleado));

  if (MIG === null || DESHACER === null || PRE === null || POST === null) { check(t('existen la previa y la posterior'), false); continue; }

  const pre = (await db.query(PRE)).rows[0];
  check(t('1b. la comprobación previa sale toda a true'), Object.values(pre).every((x) => x === true), JSON.stringify(pre));

  const m = await exec(db, MIG);
  check(t('2. la migración se aplica'), m.ok, m.error);

  const post = (await db.query(POST)).rows[0];
  check(t('2b. la comprobación posterior sale a true'), post.q18_aplicada && post.security_definer && post.anon_sin_permiso && post.authenticated_con_permiso, JSON.stringify(post));
  console.log(`      huella tras aplicar (${v.nombre}): ${post.huella}`);

  // Cajero/a
  const caj = await contexto(db, U.CAJ);
  check(t('3a. Cajero/a recibe su ficha de public.empleados'), caj.empleado && caj.empleado.id === 'EMP_CAJ' && caj.empleado.nombre === 'Caja Prueba'
    && caj.empleado.puesto === 'Caja' && caj.empleado.rol === 'Cajero/a' && caj.empleado.activo === true && caj.empleado.localId === 'L1', JSON.stringify(caj.empleado));
  check(t('3b. la ficha solo lleva id, nombre, puesto, cargo, activo y local (sin DNI ni sueldo)'), claves(caj.empleado) === SEGURAS, claves(caj.empleado));
  check(t('3c. empleadosFichaje es solo su ficha'), Array.isArray(caj.empleadosFichaje) && caj.empleadosFichaje.length === 1 && caj.empleadosFichaje[0].id === 'EMP_CAJ');
  check(t('3d. el resto del contexto no cambia (rol, empresa, local)'), caj.rol === 'Cajero/a' && caj.empresaId === 'E1' && caj.localId === 'L1');
  // Cocina / Churrero/a
  const coc = await contexto(db, U.COC);
  check(t(`4. ${v.cargoCocina} recibe su ficha`), coc.empleado && coc.empleado.id === 'EMP_COC' && claves(coc.empleado) === SEGURAS, JSON.stringify(coc.empleado || coc));
  // Camarero/a (rama sin contexto obligatorio)
  const cam = await contexto(db, U.CAM);
  check(t('5. Camarero/a recibe su ficha'), cam.empleado && cam.empleado.id === 'EMP_CAM' && cam.empleadosFichaje.length === 1, JSON.stringify(cam.empleado || cam));
  // De baja o de otro local
  const baja = await contexto(db, U.BAJA);
  check(t('6. ficha de baja: sin ficha y lista vacía'), baja.empleado === null && Array.isArray(baja.empleadosFichaje) && baja.empleadosFichaje.length === 0, JSON.stringify(baja));
  const otro = await contexto(db, U.OTRO);
  check(t('7. ficha de otro local: sin ficha'), otro.empleado === null && otro.empleadosFichaje.length === 0, JSON.stringify(otro));
  // Encargado: su ficha y la lista de fichas activas del local
  const enc = await contexto(db, U.ENC);
  const ids = (enc.empleadosFichaje || []).map((e) => e.id).join(',');
  check(t('8a. Encargado recibe su propia ficha'), enc.empleado && enc.empleado.id === 'EMP_ENC', JSON.stringify(enc.empleado));
  check(t('8b. Encargado recibe las fichas activas del local, por nombre, sin bajas ni otro local'), ids === 'EMP_CAJ,EMP_COC,EMP_ENC,EMP_CAM', ids);
  check(t('8c. la lista del Encargado no lleva DNI ni sueldo'), (enc.empleadosFichaje || []).every((e) => claves(e) === SEGURAS));
  // Sin fila en public.empleados: se mantiene lo de antes (almacen_kv)
  await db.exec(`insert into public.almacen_kv values ('empleados','E1','L1','[{"id":"EMP_LEG","nombre":"Legado","puesto":"Caja","activo":true}]')`);
  const leg = await contexto(db, U.LEG);
  check(t('9. sin fila en public.empleados se usa almacen_kv como antes'), leg.empleado && leg.empleado.id === 'EMP_LEG' && leg.empleado.nombre === 'Legado', JSON.stringify(leg.empleado));
  await db.exec(`delete from public.almacen_kv`);

  // Sin cambios en permisos, dueño ni modo
  check(t('10a. mismos privilegios'), (await uno(db, `select coalesce(array_to_string(proacl, ','), 'default') from pg_proc where oid = ${firma}`)) === aclAntes);
  check(t('10b. sigue siendo SECURITY DEFINER'), (await uno(db, `select prosecdef from pg_proc where oid = ${firma}`)) === true);

  // Idempotente
  const defTras = await uno(db, `select pg_get_functiondef(${firma})`);
  const m2 = await exec(db, MIG);
  check(t('11. aplicar otra vez no cambia nada'), m2.ok && (await uno(db, `select pg_get_functiondef(${firma})`)) === defTras, m2.error);

  // Deshacer
  const d = await exec(db, DESHACER);
  check(t('12a. el «deshacer» se aplica'), d.ok, d.error);
  check(t('12b. tras deshacer la función es la original (md5)'), (await uno(db, `select md5(prosrc) from pg_proc where oid = ${firma}`)) === v.huella);
  check(t('12c. tras deshacer la definición es idéntica'), (await uno(db, `select pg_get_functiondef(${firma})`)) === defAntes);
  const d2 = await exec(db, DESHACER);
  check(t('12d. deshacer otra vez no falla ni cambia nada'), d2.ok && (await uno(db, `select md5(prosrc) from pg_proc where oid = ${firma}`)) === v.huella, d2.error);
  const reap = await exec(db, MIG);
  check(t('12e. se puede volver a aplicar'), reap.ok && (await contexto(db, U.CAJ)).empleado?.id === 'EMP_CAJ', reap.error);

  // Si la función no es la esperada, la migración se para sin tocar nada
  await exec(db, DESHACER);
  await exec(db, funcion(v.cuerpo.replace('  return jsonb_build_object(', '  return  jsonb_build_object(')));
  const rara = await uno(db, `select md5(prosrc) from pg_proc where oid = ${firma}`);
  const mr = await exec(db, MIG);
  check(t('13. función distinta: la migración se para (Q18_SIN_COINCIDENCIA) y no cambia nada'),
    !mr.ok && /Q18_SIN_COINCIDENCIA/.test(mr.error) && (await uno(db, `select md5(prosrc) from pg_proc where oid = ${firma}`)) === rara, mr.error);
  await db.close();
}

console.log(`\n${fallos} fallo(s).`);
process.exit(fallos ? 1 : 0);
