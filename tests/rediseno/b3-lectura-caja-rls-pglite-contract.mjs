/**
 * B3 (lista del 100 %, 20/12/2026): lectura de las tablas de caja con RLS, ejecutada como `authenticated`.
 *
 *   (cd tests/f3/a09 && npm ci)   # una vez, instala PGlite
 *   node tests/rediseno/b3-lectura-caja-rls-pglite-contract.mjs
 *
 * La migración 20261130190000_abc_f5_c04_final_hardening se excluyó de `release` porque creaba
 * private.abc_puede_leer_caja, la usaba en cinco políticas RLS y le quitaba EXECUTE a `authenticated`:
 * una política se evalúa con el rol de quien consulta, así que toda lectura de caja habría fallado.
 * Su contenido llegó a producción el 12/12 dentro de 20261212140000_b1_tpv_y_caja_igualar_produccion,
 * ya con EXECUTE para `authenticated`. Astra pidió además pruebas RLS ejecutadas como `authenticated`:
 * son estas.
 *
 * Qué se usa:
 *   - De la migración B1 del repositorio: la función, sus permisos y las cinco políticas, tal cual.
 *   - Las tres funciones auxiliares, copiadas de producción; el md5 de su cuerpo se compara con el
 *     leído en producción el 20/12 (mismo valor en QA).
 *   - Tablas mínimas con las columnas que usan las funciones. Lo demás del sistema no interviene.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const B1 = await readFile(path.join(raiz, 'supabase/migrations/20261212140000_b1_tpv_y_caja_igualar_produccion.sql'), 'utf8');

let fallos = 0;
const check = (nombre, ok, extra = '') => {
  console.log(`${ok ? '[OK]  ' : '[FALLO]'} ${nombre}${extra && !ok ? ' — ' + extra : ''}`);
  if (!ok) fallos++;
};

// ---- Lo que se prueba, sacado de B1 ------------------------------------------------------------
const ini = B1.indexOf('CREATE OR REPLACE FUNCTION private.abc_puede_leer_caja(');
const finFn = B1.indexOf('$function$;', ini) + '$function$;'.length;
const FUNCION = B1.slice(ini, finFn);
const PERMISOS = B1.split('\n').filter((l) => /^(revoke|grant) .*private\.abc_puede_leer_caja\(text,text\)/.test(l)).join('\n');
const TABLAS = ['caja_operaciones', 'arqueos_caja', 'arqueos_caja_anulaciones', 'caja_cierres', 'caja_conteos'];
const POLITICAS = B1.split('\n')
  .filter((l) => TABLAS.some((t) => l.includes(`on public.${t} `)) && /^(drop|create) policy/.test(l))
  .join('\n');
check('B1 trae la función, su EXECUTE para authenticated y las cinco políticas', ini > 0 && finFn > ini
  && /grant execute on function private\.abc_puede_leer_caja\(text,text\) to authenticated;/.test(PERMISOS)
  && (POLITICAS.match(/^create policy/gm) || []).length === 5
  && (POLITICAS.match(/using \(private\.abc_puede_leer_caja\(empresa_id, local_id\)\)/g) || []).length === 5);

// ---- Auxiliares, copiadas de producción (md5 del cuerpo leído el 20/12) ----------------------------
const AUX = {
  la_usuario_activo: ['79e03f522e43343448989dfaeb538855', `CREATE OR REPLACE FUNCTION private.la_usuario_activo()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (select auth.uid()) is not null
     and exists(
       select 1 from public.membresias_usuario m
        where m.user_id=(select auth.uid()) and m.activo=true
     )
     and not exists(
       select 1 from public.perfiles p
        where p.user_id=(select auth.uid()) and p.activo=false
     )
     and not exists(
       select 1
         from public.perfiles p
         join public.empleados e on e.id = p.empleado_id
        where p.user_id=(select auth.uid()) and e.estado is distinct from 'activo'
     )
     and (
       not private.mfa_exigida_para_uid()
       or coalesce((select auth.jwt()->>'aal'), 'aal1') = 'aal2'
     );
$function$`],
  la_tiene_local: ['4680742059ea1f14bc4d1c74cb01ca9b', `CREATE OR REPLACE FUNCTION private.la_tiene_local(p_empresa text, p_local text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
  select private.la_usuario_activo()
     and nullif(btrim(p_empresa),'') is not null
     and nullif(btrim(p_local),'') is not null
     and upper(btrim(p_local)) <> 'TODOS'
     and exists(
       select 1 from public.membresias_usuario m
        where m.user_id=(select auth.uid()) and m.empresa_id=p_empresa and m.activo=true
          and (m.todos_locales=true or m.local_id=p_local)
     );
$function$`],
  // Solo tres filas del catálogo de producción; la de caja (ABC_PANTALLA_CAJA_CONSULTAR) es la misma: true, true, true, false.
  abc_rol_pantalla_catalogo: [null, `CREATE OR REPLACE FUNCTION private.abc_rol_pantalla_catalogo()
 RETURNS TABLE(capacidad text, id text, etiqueta text, propietario boolean, encargado boolean, cajero boolean, camarero boolean)
 LANGUAGE sql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select * from (values
    ('ABC_PANTALLA_DASHBOARD_CONSULTAR','dashboard','Panel general',true,true,true,true),
    ('ABC_PANTALLA_VENTA_CONSULTAR','venta','TPV',true,true,true,true),
    ('ABC_PANTALLA_CAJA_CONSULTAR','caja','Arqueo de caja',true,true,true,false)
  ) as v(capacidad,id,etiqueta,propietario,encargado,cajero,camarero)
$function$`],
};

const db = new PGlite();
const exec = async (sql, params) => {
  try { const r = params ? await db.query(sql, params) : await db.exec(sql); return { ok: true, r }; }
  catch (e) { return { ok: false, error: e.message }; }
};

let m = await exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth; create schema private;
  grant usage on schema public, auth, private to anon, authenticated, service_role;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub', '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on all functions in schema auth to anon, authenticated;
  create table private.mfa_exigida (activo boolean not null);
  insert into private.mfa_exigida values (false);
  create function private.mfa_exigida_para_uid() returns boolean language sql stable security definer set search_path = ''
    as $$ select activo from private.mfa_exigida $$;

  create table public.membresias_usuario (id bigint generated always as identity primary key, user_id uuid not null,
    empresa_id text not null, local_id text, todos_locales boolean not null default false, rol text not null, activo boolean not null default true);
  create table public.empleados (id uuid primary key, estado text not null default 'activo');
  create table public.perfiles (user_id uuid primary key, empleado_id uuid, rol text, activo boolean not null default true,
    updated_at timestamptz not null default now());
  create table public.abc_cargos (id uuid primary key, empresa_id text not null, activo boolean not null default true);
  create table public.abc_cargo_asignaciones (empresa_id text not null, local_id text not null, empleado_id uuid not null,
    cargo_id uuid not null, activo boolean not null default true);
  create table public.abc_cargo_pantallas (empresa_id text not null, cargo_id uuid not null, capacidad_consulta text not null);
  create table public.abc_pantallas_rol (empresa_id text not null, local_id text, rol text not null, capacidad text not null, permitido boolean not null);
`);
check('andamio creado', m.ok, m.error);
for (const t of TABLAS) {
  m = await exec(`create table public.${t} (id bigint generated always as identity primary key, empresa_id text not null, local_id text not null);
    alter table public.${t} enable row level security;
    grant select on public.${t} to authenticated;`);
  if (!m.ok) check(`tabla ${t}`, false, m.error);
}
for (const [nombre, [, def]] of Object.entries(AUX)) {
  m = await exec(def + ';');
  if (!m.ok) check(`auxiliar ${nombre}`, false, m.error);
}
await exec(`grant execute on function private.la_tiene_local(text,text) to authenticated;
  revoke all on function private.abc_rol_pantalla_catalogo() from public, anon, authenticated;`);
for (const nombre of ['la_usuario_activo', 'la_tiene_local']) {
  const r = await db.query(`select md5(prosrc) h from pg_proc where proname = $1`, [nombre]);
  check(`${nombre}: cuerpo idéntico al de producción`, r.rows[0]?.h === AUX[nombre][0], r.rows[0]?.h);
}

// ---- Lo que se prueba ------------------------------------------------------------------------------
m = await exec(FUNCION);
check('la función de B1 se crea', m.ok, m.error);
m = await exec(PERMISOS + '\n' + POLITICAS);
check('sus permisos y las cinco políticas de B1 se aplican', m.ok, m.error);

// ---- Datos: empresa E (locales L1 y L2) y otra empresa F --------------------------------------------
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PROP = U(1), ENC = U(2), CAJ = U(3), CAM = U(4), CAM_LOCAL = U(5), CARGO = U(6), BAJA = U(7), DESPEDIDO = U(8), OTRA = U(9);
await exec(`
  insert into public.membresias_usuario (user_id, empresa_id, local_id, todos_locales, rol, activo) values
    ('${PROP}', 'E', null, true, 'Propietario', true),
    ('${ENC}', 'E', 'L1', false, 'Encargado', true),
    ('${CAJ}', 'E', 'L1', false, 'Cajero/a', true),
    ('${CAM}', 'E', 'L1', false, 'Camarero/a', true),
    ('${CAM_LOCAL}', 'E', null, true, 'Camarero/a', true),
    ('${CARGO}', 'E', 'L1', false, 'Camarero/a', true),
    ('${BAJA}', 'E', 'L1', false, 'Encargado', false),
    ('${DESPEDIDO}', 'E', 'L1', false, 'Encargado', true),
    ('${OTRA}', 'F', null, true, 'Propietario', true);
  insert into public.empleados values ('${U(106)}', 'activo'), ('${U(108)}', 'baja');
  insert into public.perfiles (user_id, empleado_id, rol) values ('${CARGO}', '${U(106)}', 'Camarero/a'), ('${DESPEDIDO}', '${U(108)}', 'Encargado');
  insert into public.abc_cargos values ('${U(200)}', 'E', true);
  insert into public.abc_cargo_asignaciones values ('E', 'L1', '${U(106)}', '${U(200)}', true);
  insert into public.abc_cargo_pantallas values ('E', '${U(200)}', 'ABC_PANTALLA_CAJA_CONSULTAR');
  insert into public.abc_pantallas_rol values ('E', 'L2', 'Camarero/a', 'ABC_PANTALLA_CAJA_CONSULTAR', true);
`);
for (const t of TABLAS) await exec(`insert into public.${t} (empresa_id, local_id) values ('E','L1'), ('E','L2'), ('F','X1');`);

const comoUsuario = async (uid, sql, rol = 'authenticated', aal = 'aal1') => {
  await db.exec('begin');
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(uid ? { sub: uid, role: rol, aal } : { role: rol })]);
    await db.exec(`set local role ${rol}`);
    const r = await db.query(sql);
    await db.exec('rollback');
    return { ok: true, filas: r.rows };
  } catch (e) {
    await db.exec('rollback');
    return { ok: false, error: e.message };
  }
};
const ve = async (uid, tabla = 'caja_operaciones', rol = 'authenticated', aal) => {
  const r = await comoUsuario(uid, `select empresa_id || '/' || local_id k from public.${tabla} order by 1`, rol, aal);
  return r.ok ? r.filas.map((f) => f.k).join(',') : 'ERROR: ' + r.error;
};

// Propietario: todos sus locales, nunca otra empresa; en las cinco tablas.
for (const t of TABLAS) check(`Propietario ve sus dos locales y nada de otra empresa (${t})`, (await ve(PROP, t)) === 'E/L1,E/L2');
check('Propietario de otra empresa solo ve lo suyo', (await ve(OTRA)) === 'F/X1');
// Plantilla de pantallas: Encargado y Cajero/a sí, Camarero/a no; solo su local.
for (const t of TABLAS) check(`Encargado ve solo su local (${t})`, (await ve(ENC, t)) === 'E/L1');
check('Cajero/a ve solo su local', (await ve(CAJ)) === 'E/L1');
check('Camarero/a sin permiso de caja no ve nada', (await ve(CAM)) === '');
// Decisión del propietario por local: Camarero/a con todos los locales, permitido solo en L2.
check('Camarero/a con permiso de caja en un local lo ve solo en ese local', (await ve(CAM_LOCAL)) === 'E/L2');
// La decisión de empresa quita la plantilla, y la del local manda sobre la de empresa.
await exec(`insert into public.abc_pantallas_rol values ('E', null, 'Encargado', 'ABC_PANTALLA_CAJA_CONSULTAR', false)`);
check('Encargado al que la empresa quita la caja deja de verla', (await ve(ENC)) === '');
await exec(`insert into public.abc_pantallas_rol values ('E', 'L1', 'Encargado', 'ABC_PANTALLA_CAJA_CONSULTAR', true)`);
check('el permiso del local manda sobre el de la empresa', (await ve(ENC)) === 'E/L1');
// Cargo personalizado con la pantalla de caja.
check('Camarero/a con un cargo que tiene la pantalla de caja la ve en su local', (await ve(CARGO)) === 'E/L1');
await exec(`update public.abc_cargos set activo = false`);
check('si el cargo se desactiva, deja de verla', (await ve(CARGO)) === '');
// Bajas.
check('membresía inactiva: no ve nada', (await ve(BAJA)) === '');
check('empleado dado de baja: no ve nada', (await ve(DESPEDIDO)) === '');
// Sin sesión.
check('anon no puede leer la caja', (await ve(null, 'caja_operaciones', 'anon')).startsWith('ERROR: permission denied'));
check('authenticated sin usuario no ve nada', (await ve(null)) === '');
// Segundo factor exigido: sin aal2 no hay acceso; con aal2, sí.
await exec(`update private.mfa_exigida set activo = true`);
check('con segundo factor exigido y sesión sin él, el propietario no ve nada', (await ve(PROP)) === '');
check('con segundo factor exigido y sesión con él, el propietario lo ve', (await ve(PROP, 'caja_operaciones', 'authenticated', 'aal2')) === 'E/L1,E/L2');
await exec(`update private.mfa_exigida set activo = false`);

// Permisos de la función.
const perm = (await db.query(`select has_function_privilege('authenticated', 'private.abc_puede_leer_caja(text,text)', 'execute') a,
  has_function_privilege('anon', 'private.abc_puede_leer_caja(text,text)', 'execute') n,
  has_function_privilege('service_role', 'private.abc_puede_leer_caja(text,text)', 'execute') s`)).rows[0];
check('EXECUTE: authenticated sí; anon y service_role no', perm.a && !perm.n && !perm.s, JSON.stringify(perm));
const directo = await comoUsuario(CAJ, `select private.abc_puede_leer_caja('E','L2') l2, private.abc_puede_leer_caja('F','X1') f, private.abc_puede_leer_caja('E','TODOS') t`);
check('llamada directa: no da permiso en otro local, otra empresa ni «TODOS»', directo.ok && !directo.filas[0].l2 && !directo.filas[0].f && !directo.filas[0].t, JSON.stringify(directo));

// El fallo de la migración excluida: sin EXECUTE, toda lectura de caja falla.
await exec(`revoke execute on function private.abc_puede_leer_caja(text,text) from authenticated`);
check('sin EXECUTE (como dejaba final_hardening) hasta el propietario recibe un error', (await ve(PROP)).startsWith('ERROR: permission denied for function abc_puede_leer_caja'));
await exec(PERMISOS);
check('con los permisos de B1 vuelve a funcionar', (await ve(PROP)) === 'E/L1,E/L2');

await db.close();
console.log(fallos === 0 ? '\nB3_LECTURA_CAJA_RLS=PASS' : `\nB3_LECTURA_CAJA_RLS=FAIL (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);
