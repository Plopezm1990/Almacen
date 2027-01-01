/**
 * Contrato PGlite de supabase/migrations/20261231100000_ap56_cargo_cocina.sql
 * y de su «deshacer» supabase/production-migrations/cargo-cocina/RAP56_deshacer_ap56_cargo_cocina.sql
 *
 *   node tests/rediseno/ap56-cargo-cocina-pglite-contract.mjs
 *
 * AP-56 (auditoría de apariencia, entrega 2D): no había un cargo para quien trabaja en la cocina.
 * La migración crea el cargo técnico «Cocina». Puede:
 *   - ver las pantallas Inicio, Cocina, Producción, Recepción, Conteo, Mermas y Registro horario;
 *   - ver, reimprimir y preparar comandas (empezar y marcar como preparada);
 *   - registrar producción, recibir mercancía y registrar mermas (si pasan del límite, quedan pendientes);
 *   - leer y guardar pedidos, conteos, albaranes, catálogo de proveedores y órdenes de producción;
 *   - tener cuenta de empleado, doble factor y su contexto de trabajo (como Churrero/a).
 * No puede: caja, cobros, ventas, personal, recetas, aprobar mermas, anular producción ni ajustar stock.
 *
 * La migración NO copia funciones enteras: lee la definición viva (pg_get_functiondef), cambia solo
 * unas frases concretas y comprueba cuántas veces aparecen. Si algo no coincide, se para.
 *
 * Esta prueba carga las definiciones REALES del repositorio y comprueba primero que son idénticas
 * (md5 del cuerpo) a las de QA y producción, leídas el 26/12/2026 (solo lectura).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, readdir } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const DIR = path.join(raiz, 'supabase/migrations');
const leer = (f) => readFile(path.join(DIR, f), 'utf8');
const MIG_RUTA = path.join(DIR, '20261231100000_ap56_cargo_cocina.sql');
const DESHACER_RUTA = path.join(raiz, 'supabase/production-migrations/cargo-cocina/RAP56_deshacer_ap56_cargo_cocina.sql');
const MIG = await readFile(MIG_RUTA, 'utf8').catch(() => null);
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
// 1. Definiciones reales, sacadas de las migraciones del repositorio.
// ---------------------------------------------------------------------------------------------
function extraer(texto, esquema, nombre, ultima = true) {
  const re = new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+(?:"?${esquema}"?\\.)"?${nombre}"?\\s*\\(`, 'ig');
  let m, pos = -1;
  while ((m = re.exec(texto))) { pos = m.index; if (!ultima) break; }
  if (pos < 0) throw new Error(`No se encontró ${esquema}.${nombre}`);
  const tag = /\bas\s+(\$[A-Za-z0-9_]*\$)/i.exec(texto.slice(pos));
  const ini = pos + tag.index + tag[0].length;
  const fin = texto.indexOf(tag[1], ini);
  const pc = texto.indexOf(';', fin + tag[1].length);
  return { sql: texto.slice(pos, pc + 1), cuerpo: texto.slice(ini, fin) };
}
async function ultimaDefinicion(esquema, nombre) {
  const archivos = (await readdir(DIR)).filter((f) => f.endsWith('.sql') && f < '20261231100000').sort();
  let hallada = null;
  for (const f of archivos) {
    const t = await leer(f);
    try { hallada = { ...extraer(t, esquema, nombre), archivo: f }; } catch (e) { /* no está en este archivo */ }
  }
  if (!hallada) throw new Error(`Sin definición de ${esquema}.${nombre}`);
  return hallada;
}

// md5(prosrc) en QA y en producción (idénticos en los dos, leídos el 26/12/2026).
const HUELLAS = {
  'public.inv01_registrar_produccion': 'd4f3cb3531dafb0bcb5dfa3f51c542fc',
  'public.inv28_registrar_merma': 'a242b3b3fd3fe4e4d8df858d4a632116',
  'public.registrar_entrada_stock': '1a4d72f3704e4fa52c87e6f33c73fdbc',
  'public.registrar_entrada_stock_espacio': 'f79fa413c93aad95c3fa7e71ea8d53a7',
  'public.obtener_contexto_operativo': '05661e8c3cec97e4d7245e45cd826471',
  'public.mfa_politica_guardar': 'ba5b613aa44d6d7591cee9a1814820a5',
  'public.pm11_estado_cuentas_empleados': 'b4dcbdc5b0d1794e3f8330fe22c2f25b',
  'public.pm11_finalizar_creacion_cuenta_empleado': 'd74623839ce8bd6d35e91d21c228b465',
  'public.pm13_listar_pantallas_efectivas': 'a2af590ca290e5ef1457130351b2f935',
  'private.abc_cap_efectiva': 'fec01bc8769b0ad0e212f757c3cd6ff6',
  'private.plataforma_kv_rol_puede': '50a490db81b820d9b1f8ddd641d85503',
  'private.pm13_p05_rol_alcanza': 'd8ceeda548d218aa010482bcbf7cd683',
};
const FIRMAS = {
  'public.inv01_registrar_produccion': 'public.inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb)',
  'public.inv28_registrar_merma': 'public.inv28_registrar_merma(text,text,text,text,numeric,text,text,numeric,text)',
  'public.registrar_entrada_stock': 'public.registrar_entrada_stock(text,text,text,jsonb,jsonb)',
  'public.registrar_entrada_stock_espacio': 'public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb)',
  'public.obtener_contexto_operativo': 'public.obtener_contexto_operativo(text)',
  'public.mfa_politica_guardar': 'public.mfa_politica_guardar(text,boolean)',
  'public.pm11_estado_cuentas_empleados': 'public.pm11_estado_cuentas_empleados(text,text,text[])',
  'public.pm11_finalizar_creacion_cuenta_empleado': 'public.pm11_finalizar_creacion_cuenta_empleado(uuid,uuid,text,text,text,text,text)',
  'public.pm13_listar_pantallas_efectivas': 'public.pm13_listar_pantallas_efectivas(text,text,text)',
  'private.abc_cap_efectiva': 'private.abc_cap_efectiva(text,text,text,text,text)',
  'private.plataforma_kv_rol_puede': 'private.plataforma_kv_rol_puede(text,text)',
  'private.pm13_p05_rol_alcanza': 'private.pm13_p05_rol_alcanza(text,text)',
};

const defs = {};
for (const nombre of Object.keys(HUELLAS)) {
  if (nombre === 'public.pm11_finalizar_creacion_cuenta_empleado') continue;
  const [esq, fn] = nombre.split('.');
  defs[nombre] = await ultimaDefinicion(esq, fn);
}
// En QA y producción obtener_contexto_operativo guarda los saltos de línea como CRLF.
{
  const d = defs['public.obtener_contexto_operativo'];
  const crlf = d.cuerpo.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');
  d.sql = d.sql.replace(d.cuerpo, crlf);
}
// pm11_finalizar_creacion_cuenta_empleado: la original (20260922180000) más el parche de 20261128110000,
// igual que en tests/rediseno/h36-cuenta-empleado-password-inicial-pglite-contract.mjs.
const P2SEC = await leer('20260922180000_p2_sec_pm11_finalize_account_dependency.sql');
const F6 = await leer('20261128110000_abc_f6_cuenta_empleado_password_inicial_pendiente.sql');
const PASSWORD = await leer('20261016120000_plataforma_password_inicial_pendiente.sql');
const iniF = P2SEC.indexOf('CREATE OR REPLACE FUNCTION public.pm11_finalizar_creacion_cuenta_empleado(');
const finF = P2SEC.indexOf('$function$;', iniF);
const FINALIZAR_ORIGINAL = P2SEC.slice(iniF, finF + '$function$;'.length);
const FUNCION_MARCAR = (() => {
  const a = PASSWORD.indexOf('create or replace function private.plataforma_marcar_password_pendiente(');
  return PASSWORD.slice(a, PASSWORD.indexOf('$$;', a) + 3);
})();
const PERMISOS_FINALIZAR = `
  revoke all on function public.pm11_finalizar_creacion_cuenta_empleado(uuid,uuid,text,text,text,text,text) from public, anon, authenticated, service_role;
  grant execute on function public.pm11_finalizar_creacion_cuenta_empleado(uuid,uuid,text,text,text,text,text) to service_role;
`;
// Catálogos reales (no se cambian; solo hacen falta para probar el comportamiento).
const CAT_CAP = await ultimaDefinicion('private', 'abc_cap_catalogo');
const CAT_CONSULTA = await ultimaDefinicion('private', 'pm13_p04_catalogo_consulta');
const CAT_ROL_PANTALLA = await ultimaDefinicion('private', 'abc_rol_pantalla_catalogo');
const ROL_CONFIGURABLE = await ultimaDefinicion('private', 'abc_cap_rol_configurable');
const TECHO = await ultimaDefinicion('private', 'abc_cap_techo_permite');

// ---------------------------------------------------------------------------------------------
// 2. Andamio mínimo.
// ---------------------------------------------------------------------------------------------
const PROP = '11111111-1111-4111-8111-111111111111', ENC = '22222222-2222-4222-8222-222222222222',
  CAJ = '33333333-3333-4333-8333-333333333333', COC = '44444444-4444-4444-8444-444444444444',
  CAM = '55555555-5555-4555-8555-555555555555', COC2 = '66666666-6666-4666-8666-666666666666';
const andamio = `
  set check_function_bodies = off;
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  grant usage on schema private, auth to authenticated;
  create table auth.users (id uuid primary key, encrypted_password text);
  insert into auth.users(id) values ('${PROP}'), ('${ENC}'), ('${CAJ}'), ('${COC}'), ('${CAM}'), ('${COC2}');
  create table public.sim_usuario (uid uuid);
  insert into public.sim_usuario values (null);
  grant select on public.sim_usuario to authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim_usuario $$;
  create table public.sim_cambiar_password (uid uuid);
  create function private.plataforma_debe_cambiar_password(p_user uuid default auth.uid()) returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_cambiar_password s where s.uid = p_user) $$;
  create function private.la_usuario_activo() returns boolean language sql stable as $$ select auth.uid() is not null $$;
  create table public.perfiles (user_id uuid primary key, rol text not null, nombre text, empleado_id text, activo boolean default true,
    updated_at timestamptz not null default now(),
    constraint perfiles_rol_check check (rol = any (array['Propietario'::text, 'Encargado'::text, 'Básico'::text, 'Camarero/a'::text, 'Cajero/a'::text, 'Churrero/a'::text])));
  create table public.membresias_usuario (id serial primary key, user_id uuid, empresa_id text, local_id text, todos_locales boolean default false, rol text, activo boolean default true);
  create function private.la_rol() returns text language sql stable security definer set search_path = '' as $$
    select coalesce(
      (select p.rol from public.perfiles p where p.user_id=(select auth.uid()) and p.activo=true limit 1),
      (select m.rol from public.membresias_usuario m where m.user_id=(select auth.uid()) and m.activo=true order by m.empresa_id,m.local_id nulls first limit 1)) $$;
  create function private.pm07_puede_gestionar_stock() returns boolean language sql stable security definer set search_path = public, auth, private, pg_temp as $$
    select private.la_usuario_activo() and not private.plataforma_debe_cambiar_password()
       and coalesce(private.la_rol(),'') in ('Propietario','Encargado') $$;
  revoke execute on function private.pm07_puede_gestionar_stock() from public, authenticated;
  create table public.empleados (id text primary key, empresa_id text, local_id text, estado text, nombre text);
  create table public.locales (id text primary key, empresa_id text, activo boolean default true);
  create table public.abc_cargos (id uuid primary key, empresa_id text, activo boolean default true, eliminado boolean default false);
  create table public.abc_cargo_asignaciones (id uuid primary key default gen_random_uuid(), empresa_id text, local_id text, empleado_id text, cargo_id uuid,
    activo boolean default true, asignado_desde timestamptz default now(), created_at timestamptz default now());
  create table public.abc_cargo_pantallas (empresa_id text, cargo_id uuid, capacidad_consulta text);
  create table public.abc_pantallas_rol (empresa_id text, local_id text, rol text, capacidad text, permitido boolean);
  create table public.abc_capacidades_rol (empresa_id text, local_id text, rol text, capacidad text, permitido boolean);
  create table public.auditoria_registro (id text primary key, fecha date, datos jsonb, empresa_id text, local_id text, actor_user_id uuid);
  create table private.plataforma_password_pendiente (user_id uuid primary key references auth.users(id) on delete cascade,
    creado_en timestamptz not null default now(), motivo text not null default 'alta_propietario');
  create function private.pm11_local_activo(e text, l text) returns boolean language sql stable as $$ select true $$;
  insert into public.locales values ('L1','E1',true);
  insert into public.empleados values ('EMP_COC','E1','L1','activo','Cocina Prueba'), ('EMP_CAM','E1','L1','activo','Camarero Prueba'),
    ('EMP_COC2','E1','L1','activo','Cocina Con Cargo');
  ${CAT_CAP.sql}
  ${CAT_CONSULTA.sql}
  ${CAT_ROL_PANTALLA.sql}
  ${ROL_CONFIGURABLE.sql}
  ${TECHO.sql}
  ${FUNCION_MARCAR}
`;

const db = new PGlite();
const a = await exec(db, andamio);
check('andamio', a.ok, a.error);

// Las doce funciones que la migración toca, tal como están en QA y producción.
for (const [nombre, d] of Object.entries(defs)) {
  const r = await exec(db, d.sql);
  check(`se carga ${nombre} (${d.archivo})`, r.ok, r.error);
}
{
  const r1 = await exec(db, FINALIZAR_ORIGINAL);
  const r2 = r1.ok ? await exec(db, PERMISOS_FINALIZAR + F6) : r1;
  check('se carga pm11_finalizar_creacion_cuenta_empleado (20260922180000 + parche 20261128110000)', r1.ok && r2.ok, r2.error || r1.error);
}
for (const [nombre, huella] of Object.entries(HUELLAS)) {
  const h = await uno(db, `select md5(prosrc) from pg_proc where oid = '${FIRMAS[nombre]}'::regprocedure`);
  check(`0. ${nombre} es idéntica a QA y producción`, h === huella, String(h));
}
await exec(db, `
  grant execute on function public.inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb) to authenticated;
  grant execute on function public.inv28_registrar_merma(text,text,text,text,numeric,text,text,numeric,text) to authenticated;
  grant execute on function public.registrar_entrada_stock(text,text,text,jsonb,jsonb) to authenticated;
  grant execute on function public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb) to authenticated;
  grant execute on function public.pm13_listar_pantallas_efectivas(text,text,text) to authenticated;
`);

const antes = {};
for (const nombre of Object.keys(HUELLAS)) {
  antes[nombre] = await uno(db, `select pg_get_functiondef('${FIRMAS[nombre]}'::regprocedure)`);
}
const privilegios = async () => (await db.query(`
  select string_agg(p.oid::regprocedure::text || ':' || coalesce(array_to_string(p.proacl, ','), 'default'), ' | ' order by p.oid::regprocedure::text) v
    from pg_proc p where p.oid = any (array[${Object.values(FIRMAS).map((f) => `'${f}'::regprocedure`).join(',')}]::oid[])`)).rows[0].v;
const privilegiosAntes = await privilegios();

// Antes de la migración, «Cocina» no existe.
check('1a. antes: no se puede crear un perfil «Cocina»',
  !(await exec(db, `insert into public.perfiles(user_id, rol) values ('${COC}', 'Cocina')`)).ok);
check('1b. antes: Cocina no alcanza ningún permiso de cargo',
  (await uno(db, `select private.pm13_p05_rol_alcanza('Cocina','Camarero/a')`)) === false);

// ---------------------------------------------------------------------------------------------
// 3. Migración.
// ---------------------------------------------------------------------------------------------
check('2. existe la migración 20261231100000_ap56_cargo_cocina.sql', MIG !== null);
check('2b. existe el «deshacer» RAP56_deshacer_ap56_cargo_cocina.sql', DESHACER !== null);
if (MIG === null || DESHACER === null) {
  console.log(`\n${fallos} fallo(s).`);
  process.exit(1);
}

const d0 = await exec(db, DESHACER);
check('3. el «deshacer» se niega si la migración no está instalada', !d0.ok && /AP56_DESHACER:no_instalada/.test(d0.error), d0.error);

// Las comprobaciones previa y posterior (solo lectura) que se ejecutan en QA y producción.
const PRE = await readFile(path.join(raiz, 'supabase/production-migrations/cargo-cocina/PREFLIGHT_AP56_cargo_cocina_solo_lectura.sql'), 'utf8').catch(() => null);
const POST = await readFile(path.join(raiz, 'supabase/production-migrations/cargo-cocina/POSTFLIGHT_AP56_cargo_cocina_solo_lectura.sql'), 'utf8').catch(() => null);
async function fila(sql) {
  try { return (await db.query(sql)).rows[0]; } catch (e) { return { error: e.message }; }
}
const todoCierto = (f, claves) => !!f && claves.every((k) => f[k] === true);
const pre = PRE ? await fila(PRE) : null;
check('3b. la comprobación previa sale bien antes de aplicar',
  todoCierto(pre, ['cocina_no_aplicada', 'funciones_iguales_a_las_esperadas', 'check_perfiles_sin_cocina', 'ninguna_membresia_cocina']) && pre.funciones_distintas == null,
  JSON.stringify(pre));

const m1 = await exec(db, MIG);
check('4. se aplica la migración', m1.ok, m1.error);
const post = POST ? await fila(POST) : null;
check('4a. la comprobación posterior sale bien',
  todoCierto(post, ['guarda_cocina_instalada', 'guarda_no_ejecutable_desde_fuera', 'funciones_cambiadas_como_se_espera', 'check_perfiles_con_cocina']) && post.funciones_distintas == null,
  JSON.stringify(post));
const preDespues = PRE ? await fila(PRE) : null;
check('4a2. después de aplicar, la comprobación previa ya no sale bien', !!preDespues && preDespues.cocina_no_aplicada === false && preDespues.funciones_iguales_a_las_esperadas === false);
const despues = {};
for (const nombre of Object.keys(HUELLAS)) {
  despues[nombre] = await uno(db, `select pg_get_functiondef('${FIRMAS[nombre]}'::regprocedure)`);
}
const huellasDespues = {};
for (const nombre of Object.keys(HUELLAS)) {
  huellasDespues[nombre] = await uno(db, `select md5(prosrc) from pg_proc where oid = '${FIRMAS[nombre]}'::regprocedure`);
}
const huellaGuarda = await uno(db, `select md5(prosrc) from pg_proc where oid = 'private.coc_puede_operar_stock_cocina()'::regprocedure`);
if (process.env.AP56_HUELLAS) console.log('HUELLAS_DESPUES', JSON.stringify(huellasDespues), 'GUARDA', huellaGuarda);
const m2 = await exec(db, MIG);
check('4b. aplicarla otra vez no falla', m2.ok, m2.error);
let igual = true;
for (const nombre of Object.keys(HUELLAS)) {
  if ((await uno(db, `select pg_get_functiondef('${FIRMAS[nombre]}'::regprocedure)`)) !== despues[nombre]) igual = false;
}
check('4c. aplicarla otra vez no cambia nada', igual);
check('4d. los permisos de ejecución de las funciones no cambian', (await privilegios()) === privilegiosAntes);

// Cada función cambia SOLO en las frases previstas: deshaciendo la sustitución, sale la original.
const CAMBIOS = {
  'public.inv01_registrar_produccion': [['private.coc_puede_operar_stock_cocina()', 'private.pm07_puede_gestionar_stock()', 1]],
  'public.inv28_registrar_merma': [['private.coc_puede_operar_stock_cocina()', 'private.pm07_puede_gestionar_stock()', 1]],
  'public.registrar_entrada_stock': [['private.coc_puede_operar_stock_cocina()', 'private.pm07_puede_gestionar_stock()', 1]],
  'public.registrar_entrada_stock_espacio': [['private.coc_puede_operar_stock_cocina()', 'private.pm07_puede_gestionar_stock()', 1]],
  'public.obtener_contexto_operativo': [
    ["v_rol in ('Encargado', 'Cajero/a', 'Churrero/a', 'Cocina')", "v_rol in ('Encargado', 'Cajero/a', 'Churrero/a')", 2],
    ["if v_rol in ('Cajero/a', 'Churrero/a', 'Cocina') then", "if v_rol in ('Cajero/a', 'Churrero/a') then", 1],
    ["if v_rol in ('Churrero/a', 'Cocina') then", "if v_rol = 'Churrero/a' then", 1],
  ],
  'public.mfa_politica_guardar': [["'Camarero/a', 'Churrero/a', 'Cocina') then", "'Camarero/a', 'Churrero/a') then", 1]],
  'public.pm11_estado_cuentas_empleados': [["'Cajero/a','Churrero/a','Cocina') then", "'Cajero/a','Churrero/a') then", 1]],
  'public.pm11_finalizar_creacion_cuenta_empleado': [["'Cajero/a', 'Churrero/a', 'Cocina') then", "'Cajero/a', 'Churrero/a') then", 1]],
  'private.pm13_p05_rol_alcanza': [["'Churrero/a', 'Básico', 'Estándar', 'Cocina'", "'Churrero/a', 'Básico', 'Estándar'", 1]],
};
const veces = (t, s) => t.split(s).length - 1;
for (const [nombre, lista] of Object.entries(CAMBIOS)) {
  let t = despues[nombre];
  let ok = true;
  for (const [nuevo, viejo, n] of lista) {
    if (veces(t, nuevo) !== n) ok = false;
    t = t.split(nuevo).join(viejo);
  }
  check(`5. ${nombre} cambia solo en lo previsto`, ok && t === antes[nombre]);
}
// Las que añaden un bloque nuevo: quitándolo, sale la original.
{
  const n = 'private.abc_cap_efectiva';
  const bloque = "    when 'Cocina' then v_cat.capacidad in ('ABC_COMANDA_VER','ABC_COMANDA_REIMPRIMIR','ABC_PREPARACION_INICIAR','ABC_PREPARACION_COMPLETAR')\n";
  check(`5. ${n} solo añade la línea de Cocina`, veces(despues[n], bloque) === 1 && despues[n].replace(bloque, '') === antes[n]);
}
{
  const n = 'private.plataforma_kv_rol_puede';
  const bloque = "    when p_key = any (array['pedidos','conteos','albaranes','catalogoProv','ordenesProduccion'])\n         and p_rol = 'Cocina' then true\n";
  check(`5. ${n} solo añade la regla de Cocina`, veces(despues[n], bloque) === 1 && despues[n].replace(bloque, '') === antes[n]);
}
{
  const n = 'public.pm13_listar_pantallas_efectivas';
  const t = despues[n];
  const ini = t.indexOf("  if v_member.rol = 'Cocina' then");
  const fin = t.indexOf("  if v_member.rol not in ('Encargado', 'Cajero/a', 'Camarero/a') then");
  check(`5. ${n} solo añade el bloque de Cocina (antes de los roles configurables)`,
    ini > 0 && fin > ini && (t.slice(0, ini) + t.slice(fin)) === antes[n]);
}

// ---------------------------------------------------------------------------------------------
// 4. Comportamiento.
// ---------------------------------------------------------------------------------------------
const como = (uid) => exec(db, `update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
check('6a. se puede crear un perfil «Cocina»',
  (await exec(db, `insert into public.perfiles(user_id, rol, empleado_id) values ('${COC}', 'Cocina', 'EMP_COC'), ('${COC2}', 'Cocina', 'EMP_COC2')`)).ok);
check('6b. sigue sin aceptar cargos inventados',
  !(await exec(db, `insert into public.perfiles(user_id, rol) values ('${CAM}', 'Pinche')`)).ok);
await exec(db, `
  insert into public.perfiles(user_id, rol) values ('${PROP}','Propietario'), ('${ENC}','Encargado'), ('${CAJ}','Cajero/a');
  insert into public.perfiles(user_id, rol, empleado_id) values ('${CAM}','Camarero/a','EMP_CAM');
  insert into public.membresias_usuario(user_id, empresa_id, local_id, rol) values
    ('${PROP}','E1','L1','Propietario'), ('${ENC}','E1','L1','Encargado'), ('${CAJ}','E1','L1','Cajero/a'),
    ('${COC}','E1','L1','Cocina'), ('${CAM}','E1','L1','Camarero/a'), ('${COC2}','E1','L1','Cocina');
`);

// Guarda de stock de cocina.
const guarda = async (uid) => { await como(uid); return uno(db, `select private.coc_puede_operar_stock_cocina()`); };
check('7a. Cocina puede producir, recibir y registrar mermas', (await guarda(COC)) === true);
check('7b. Encargado y Propietario siguen pudiendo', (await guarda(ENC)) === true && (await guarda(PROP)) === true);
check('7c. Cajero/a y Camarero/a no', (await guarda(CAJ)) === false && (await guarda(CAM)) === false);
check('7d. sin sesión, no', (await guarda(null)) === false);
await exec(db, `insert into public.sim_cambiar_password values ('${COC}')`);
check('7e. Cocina con la contraseña inicial sin cambiar, no', (await guarda(COC)) === false);
await exec(db, `delete from public.sim_cambiar_password`);
await exec(db, `update public.perfiles set activo = false where user_id = '${COC}'`);
await exec(db, `update public.membresias_usuario set activo = false where user_id = '${COC}'`);
check('7f. Cocina con la cuenta desactivada, no', (await guarda(COC)) === false);
await exec(db, `update public.perfiles set activo = true where user_id = '${COC}'`);
await exec(db, `update public.membresias_usuario set activo = true where user_id = '${COC}'`);
await como(null);
check('7g. la guarda no la ejecutan directamente los usuarios',
  (await uno(db, `select has_function_privilege('authenticated','private.coc_puede_operar_stock_cocina()','EXECUTE')`)) === false
  && (await uno(db, `select has_function_privilege('anon','private.coc_puede_operar_stock_cocina()','EXECUTE')`)) === false);
check('7h. anular producción, aprobar mermas y ajustar stock siguen solo para Propietario y Encargado',
  (await uno(db, `select pg_get_functiondef('private.pm07_puede_gestionar_stock()'::regprocedure) ~ 'Cocina'`)) === false);

// Comandas.
const cap = (rol, c, f) => uno(db, `select private.abc_cap_efectiva('E1','L1','${rol}','${c}','${f}')`);
check('8a. Cocina ve comandas y las reimprime', (await cap('Cocina', 'ABC_COMANDA_VER', 'COMANDA')) === true
  && (await cap('Cocina', 'ABC_COMANDA_REIMPRIMIR', 'COMANDA')) === true);
check('8b. Cocina empieza y termina la preparación', (await cap('Cocina', 'ABC_PREPARACION_INICIAR', 'GENERAL')) === true
  && (await cap('Cocina', 'ABC_PREPARACION_COMPLETAR', 'GENERAL')) === true);
check('8c. Cocina no decide mermas de comanda ni configura estaciones', (await cap('Cocina', 'ABC_COMANDA_MERMA_DECIDIR', 'COMANDA')) === false
  && (await cap('Cocina', 'ABC_COMANDA_CONFIGURAR', 'COMANDA')) === false && (await cap('Cocina', 'ABC_COMANDA_CAMBIAR', 'COMANDA')) === false);
check('8d. Cocina no cobra, no abre caja, no sirve ni ve la sala', (await cap('Cocina', 'ABC_COBRO_EFECTIVO', 'GENERAL')) === false
  && (await cap('Cocina', 'ABC_CAJA_OPERAR', 'GENERAL')) === false && (await cap('Cocina', 'ABC_PEDIDO_SERVIR', 'GENERAL')) === false
  && (await cap('Cocina', 'ABC_SALA_VER', 'GENERAL')) === false && (await cap('Cocina', 'ABC_COBRO_INICIAR', 'GENERAL')) === false);
check('8e. una capacidad de otra familia no cuela', (await cap('Cocina', 'ABC_COMANDA_VER', 'GENERAL')) === false);
await exec(db, `insert into public.abc_capacidades_rol values ('E1', null, 'Cocina', 'ABC_COBRO_EFECTIVO', true)`);
check('8f. Cocina no se puede ampliar desde la configuración de cargos', (await cap('Cocina', 'ABC_COBRO_EFECTIVO', 'GENERAL')) === false);
check('8g. Camarero/a no cambia', (await cap('Camarero/a', 'ABC_PREPARACION_INICIAR', 'GENERAL')) === true
  && (await cap('Camarero/a', 'ABC_COBRO_EFECTIVO', 'GENERAL')) === false);

// Datos del equipo (almacen_kv).
const kv = (rol, k) => uno(db, `select private.plataforma_kv_rol_puede('${rol}','${k}')`);
let kvOk = true;
for (const k of ['pedidos', 'conteos', 'albaranes', 'catalogoProv', 'ordenesProduccion', 'productos']) if ((await kv('Cocina', k)) !== true) kvOk = false;
check('9a. Cocina lee y guarda pedidos, conteos, albaranes, catálogo de proveedores y producción', kvOk);
let kvNo = true;
for (const k of ['arqueos', 'movimientosCaja', 'devoluciones', 'empleados', 'fichasCosto', 'proveedores', 'nominas', 'movimientos', 'traspasos', 'freidoras', 'registrosAceite'])
  if ((await kv('Cocina', k)) !== false) kvNo = false;
check('9b. Cocina no toca caja, personal, recetas, proveedores, traspasos ni aceite', kvNo);
check('9c. Churrero/a no cambia', (await kv('Churrero/a', 'traspasos')) === true && (await kv('Churrero/a', 'freidoras')) === true);

// Permisos por cargo (fichaje, conteo con espacios).
check('10a. Cocina alcanza los permisos de cargo', (await uno(db, `select private.pm13_p05_rol_alcanza('Cocina','Camarero/a')`)) === true);
check('10b. un cargo inventado sigue sin alcanzarlos', (await uno(db, `select private.pm13_p05_rol_alcanza('Pinche','Camarero/a')`)) === false);

// Pantallas.
const pantallas = async (uid) => {
  await como(uid);
  const r = await uno(db, `select public.pm13_listar_pantallas_efectivas('E1','L1')`);
  await como(null);
  return r;
};
const PANTALLAS_COCINA = ['ABC_PANTALLA_COCINA_CONSULTAR', 'ABC_PANTALLA_CONTEO_CONSULTAR', 'ABC_PANTALLA_DASHBOARD_CONSULTAR',
  'ABC_PANTALLA_FICHAJE_CONSULTAR', 'ABC_PANTALLA_MERMAS_CONSULTAR', 'ABC_PANTALLA_PRODUCCION_CONSULTAR', 'ABC_PANTALLA_RECEPCION_CONSULTAR'];
{
  const r = await pantallas(COC);
  const si = (r?.pantallas || []).filter((p) => p.permitida === true).map((p) => p.capacidad_consulta).sort();
  check('11a. Cocina ve Inicio, Cocina, Producción, Recepción, Conteo, Mermas y Registro horario',
    r?.permitido === true && JSON.stringify(si) === JSON.stringify(PANTALLAS_COCINA), JSON.stringify(si));
  check('11b. y nada más (ni TPV, ni Caja, ni Personal, ni Recetas)', (r?.pantallas || []).length > PANTALLAS_COCINA.length
    && !si.includes('ABC_PANTALLA_VENTA_CONSULTAR') && !si.includes('ABC_PANTALLA_CAJA_CONSULTAR')
    && !si.includes('ABC_PANTALLA_PERSONAL_CONSULTAR') && !si.includes('ABC_PANTALLA_FICHAS_CONSULTAR'));
}
await exec(db, `
  insert into public.abc_cargos values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','E1',true,false);
  insert into public.abc_cargo_asignaciones(empresa_id, local_id, empleado_id, cargo_id) values ('E1','L1','EMP_COC2','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  insert into public.abc_cargo_pantallas values ('E1','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','ABC_PANTALLA_COCINA_CONSULTAR');
`);
{
  const r = await pantallas(COC2);
  const si = (r?.pantallas || []).filter((p) => p.permitida === true).map((p) => p.capacidad_consulta);
  check('11c. si el Propietario le pone un cargo personalizado, manda el cargo', r?.fuente === 'cargo' && JSON.stringify(si) === '["ABC_PANTALLA_COCINA_CONSULTAR"]', JSON.stringify(r));
}
{
  const r = await pantallas(CAM);
  check('11d. Camarero/a sigue igual', r?.fuente === 'rol_tecnico_compatibilidad', JSON.stringify(r?.fuente));
}

// ---------------------------------------------------------------------------------------------
// 5. Una definición viva distinta de la esperada para la migración.
// ---------------------------------------------------------------------------------------------
{
  const otra = new PGlite();
  await exec(otra, andamio);
  for (const d of Object.values(defs)) await exec(otra, d.sql);
  await exec(otra, FINALIZAR_ORIGINAL); await exec(otra, PERMISOS_FINALIZAR + F6);
  // Simula una definición viva distinta: la guarda tiene otro texto.
  const distinta = await exec(otra, defs['public.registrar_entrada_stock'].sql.replace('private.pm07_puede_gestionar_stock()', 'private.pm07_puede_gestionar_stock( )'));
  check('12. se prepara una base con una función distinta', distinta.ok, distinta.error);
  const r = await exec(otra, MIG);
  check('12a. si una función no es la esperada, la migración se para y no cambia nada',
    !r.ok && /AP56_SIN_COINCIDENCIA/.test(r.error)
    && (await uno(otra, `select count(*)::int from pg_proc where proname = 'coc_puede_operar_stock_cocina'`)) === 0
    && (await uno(otra, `select pg_get_functiondef('private.pm13_p05_rol_alcanza(text,text)'::regprocedure) ~ 'Cocina'`)) === false, r.error);
  await otra.close();
}

// ---------------------------------------------------------------------------------------------
// 6. Deshacer.
// ---------------------------------------------------------------------------------------------
const d1 = await exec(db, DESHACER);
check('13a. el «deshacer» se niega mientras haya cuentas con el cargo «Cocina»', !d1.ok && /AP56_DESHACER:hay_cuentas_cocina/.test(d1.error), d1.error);
await exec(db, `delete from public.membresias_usuario where rol = 'Cocina'; delete from public.perfiles where rol = 'Cocina';`);
const d2 = await exec(db, DESHACER);
check('13b. sin cuentas «Cocina», se deshace', d2.ok, d2.error);
let restaurado = true;
for (const nombre of Object.keys(HUELLAS)) {
  if ((await uno(db, `select pg_get_functiondef('${FIRMAS[nombre]}'::regprocedure)`)) !== antes[nombre]) { restaurado = false; console.log('   distinta:', nombre); }
}
check('13c. todas las funciones quedan exactamente como estaban', restaurado);
check('13d. desaparece la guarda de cocina', (await uno(db, `select count(*)::int from pg_proc where proname = 'coc_puede_operar_stock_cocina'`)) === 0);
check('13e. ya no se puede crear un perfil «Cocina»', !(await exec(db, `insert into public.perfiles(user_id, rol) values ('${COC}', 'Cocina')`)).ok);
check('13f. los permisos de ejecución quedan como estaban', (await privilegios()) === privilegiosAntes);
const d3 = await exec(db, DESHACER);
check('13g. deshacer dos veces avisa de que no está instalada', !d3.ok && /AP56_DESHACER:no_instalada/.test(d3.error), d3.error);
const m3 = await exec(db, MIG);
check('13h. se puede volver a aplicar después de deshacer', m3.ok, m3.error);

await db.close();
console.log(fallos ? `\n${fallos} fallo(s).` : '\nTodo en verde.');
process.exit(fallos ? 1 : 0);
