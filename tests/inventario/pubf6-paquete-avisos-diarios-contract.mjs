// PUBF6: el paquete para llevar a producción el resumen diario (fase 6 de inventario, entrega 2).
//
//   node tests/inventario/pubf6-paquete-avisos-diarios-contract.mjs
//
// Comprueba:
//   C1. El paquete tiene README, previa, posterior y deshacer, y el README lleva la huella (md5) de la previa,
//       la posterior, el deshacer, las dos migraciones y los tres archivos de la función avisos-diarios.
//   C2. La previa y la posterior solo leen.
//   C3. En PGlite, con lo que producción tiene hoy (02/01/2027: pg_net, pg_cron, Vault, las tablas de inventario):
//       la previa sale toda a true; tras las dos migraciones la posterior sale toda a true y da las huellas de las
//       siete funciones que dio QA tras aplicarlas; la previa ya no pasa; tras el deshacer la previa vuelve a pasar
//       y la posterior ya no. Sin la segunda migración (el arreglo de locales activos), la posterior no pasa.
//   C4. El documento 25 nombra las dos migraciones con su huella, la previa, la posterior, el deshacer, la función
//       (sin JWT), la clave de Vault que se pone a mano, y dice que el programa no cambia.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const leer = (rel) => readFileSync(path.join(raiz, rel), 'utf8');
const existe = (rel) => { try { leer(rel); return true; } catch { return false; } };
const md5 = (t) => createHash('md5').update(t).digest('hex');
let fallos = 0;
const check = (n, ok, d = '') => { if (!ok) fallos++; console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${n}${!ok && d ? ' — ' + d : ''}`); };

const DIR = 'supabase/production-migrations/inventario-fase6/';
const MIG1 = 'supabase/migrations/20270102100000_f6_avisos_diarios.sql';
const MIG2 = 'supabase/migrations/20270102120000_f6_avisos_diarios_local_activo.sql';
const PRE = DIR + 'PREFLIGHT_F6_avisos_diarios_solo_lectura.sql';
const POST = DIR + 'POSTFLIGHT_F6_avisos_diarios_solo_lectura.sql';
const DES = DIR + 'R26_deshacer_f6_avisos_diarios.sql';
const README = DIR + 'README.md';
const FUN = ['supabase/functions/avisos-diarios/index.ts', 'supabase/functions/avisos-diarios/nucleo.mjs', 'supabase/functions/_shared/tenant-scope.js'];
const DOC = 'docs/auditoria-inventario/25_PREPARAR_PUBLICACION_F6.md';
// Huellas (md5 de prosrc) en QA tras aplicar las dos migraciones (02/01/2027).
const HUELLAS_QA = {
  leer: '678a7e2737a1bd3c979f5260f13c94a6',
  guardar: 'ad92ed31ea6e6adf9df797c7efe7ec4f',
  resumen: 'b0c095d0993602d7fddb12ef1b72fd1b',
  clave: '355414deffaebbe4ecec531977938335',
  reclamar: '2b3389f3087070d19c617d43d91d0702',
  resultado: 'e8780c885fc7b0c5c78139b90fe5d2e2',
  barrido: '7d453eb246f21e2e12995188aba2fa6e',
};

// C1
const conHuella = [PRE, POST, DES, MIG1, MIG2, ...FUN];
const faltan = [README, ...conHuella].filter((f) => !existe(f));
check('C1 están el README, la previa, la posterior, el deshacer, las dos migraciones y la función', faltan.length === 0, faltan.join(', '));
if (existe(README)) {
  const r = leer(README);
  const sin = conHuella.filter((f) => existe(f) && !r.includes(md5(leer(f))));
  check('C1 el README lleva la huella de cada archivo', sin.length === 0, sin.join(', '));
  const sinQa = Object.entries(HUELLAS_QA).filter(([, h]) => !r.includes(h)).map(([k]) => k);
  check('C1 el README da las huellas esperadas de las siete funciones', sinQa.length === 0, sinQa.join(', '));
}

// C2
const ESCRIBE = /^\s*(insert|update|delete|create|alter|drop|grant|revoke|truncate|do|begin|commit|set|perform)\b/im;
for (const f of [PRE, POST]) if (existe(f)) check(`C2 ${path.basename(f)} solo lee`, !ESCRIBE.test(leer(f).replace(/--.*$/gm, '')));
for (const f of [PRE, POST]) if (existe(f)) check(`C2 ${path.basename(f)} no lee el valor de ninguna clave`,
  !/decrypted_secret/.test(leer(f).replace(/--.*$/gm, '').replace(/to_regclass\('vault\.decrypted_secrets'\)/g, '')));

// C3
const ANDAMIO = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  create function private.la_tiene_local(p_empresa text, p_local text) returns boolean language sql stable as $$ select false $$;
  create function private.la_rol() returns text language sql stable as $$ select null::text $$;
  create table public.locales (id text primary key, empresa_id text, nombre text, activo boolean not null default true);
  create table public.almacen_kv (empresa_id text, key text, value jsonb, primary key (empresa_id, key));
  create table public.stock_estado (empresa_id text, local_id text, producto_id text, bajo_minimo boolean);
  create table public.inv14_lotes (id uuid primary key default gen_random_uuid(), empresa_id text, local_id text,
    caducidad date, saldo numeric(18,6), anulado boolean default false);
  create table public.inv28_mermas_pendientes (operation_id text primary key, empresa_id text, local_id text, estado text);
  create table public.suscripciones_push (id bigserial primary key);
  create schema if not exists net;
  create function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb,
    headers jsonb default '{}'::jsonb, timeout_milliseconds integer default 5000) returns bigint language sql as $$ select 1::bigint $$;
  create schema if not exists vault;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text, description text);
  create view vault.decrypted_secrets as select id, name, secret as decrypted_secret, description from vault.secrets;
  create function vault.create_secret(new_secret text, new_name text default null, new_description text default '') returns uuid
    language sql as $$ insert into vault.secrets(name, secret, description) values (new_name, new_secret, new_description) returning id $$;
  insert into vault.secrets(name, secret) values ('otra_clave_de_produccion', 'x');
  create schema if not exists cron;
  create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean default true);
  insert into cron.job(jobname, schedule, command) values ('otra-tarea', '* * * * *', 'select 1');
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$
    insert into cron.job(jobname, schedule, command) values (job_name, schedule, command)
    on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
  create function cron.unschedule(job_name text) returns boolean language sql as $$
    with b as (delete from cron.job where jobname = job_name returning 1) select exists (select 1 from b) $$;
`;
if ([PRE, POST, DES, MIG1, MIG2].every(existe)) {
  const { PGlite } = await import(
    new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
  );
  const logicas = (r) => Object.entries(r || {}).filter(([, v]) => typeof v === 'boolean');
  const todoTrue = (r) => logicas(r).length > 0 && logicas(r).every(([, v]) => v === true);
  const falsas = (r) => logicas(r).filter(([, v]) => v !== true).map(([k]) => k).join(', ');

  const db = new PGlite();
  await db.exec(ANDAMIO);
  const fila = async (sql) => (await db.query(sql)).rows[0];

  const pre1 = await fila(leer(PRE));
  check('C3 la previa sale toda a true sobre lo que tiene producción', todoTrue(pre1), falsas(pre1));
  await db.exec(leer(MIG1));
  await db.exec(leer(MIG2));
  const post1 = await fila(leer(POST));
  check('C3 tras las dos migraciones, la posterior sale toda a true', todoTrue(post1), falsas(post1));
  const distintas = Object.entries(HUELLAS_QA).filter(([k, h]) => post1?.['huella_' + k] !== h).map(([k]) => `${k}=${post1?.['huella_' + k]}`);
  check('C3 … y da las mismas huellas que QA', distintas.length === 0, distintas.join(' '));
  check('C3 … y dice que falta poner la dirección de la función', post1?.direccion_puesta === 'no', String(post1?.direccion_puesta));
  const pre2 = await fila(leer(PRE));
  check('C3 con el paquete puesto, la previa ya no pasa', !todoTrue(pre2));
  await db.exec(leer(DES));
  const pre3 = await fila(leer(PRE));
  check('C3 tras el deshacer, la previa vuelve a pasar', todoTrue(pre3), falsas(pre3));
  const post3 = await fila(leer(POST));
  check('C3 … y la posterior ya no', !todoTrue(post3));
  await db.close();

  const db2 = new PGlite();
  await db2.exec(ANDAMIO);
  await db2.exec(leer(MIG1));
  const postSinArreglo = (await db2.query(leer(POST))).rows[0];
  check('C3 sin el arreglo de locales activos, la posterior no pasa', !todoTrue(postSinArreglo));
  await db2.close();
}

// C4
check(`C4 existe ${DOC}`, existe(DOC));
const doc = existe(DOC) ? leer(DOC) : '';
for (const f of [MIG1, MIG2]) if (existe(f)) check(`C4 el documento nombra ${path.basename(f)} con su huella`, doc.includes(path.basename(f)) && doc.includes(md5(leer(f))));
for (const f of [PRE, POST, DES]) check(`C4 el documento nombra ${path.basename(f)}`, doc.includes(path.basename(f)));
check('C4 el documento nombra la función avisos-diarios sin JWT', doc.includes('avisos-diarios') && /verify_jwt[^\n]*false/i.test(doc));
check('C4 el documento nombra la clave de Vault que se pone a mano', doc.includes('inv_avisos_diarios_url'));
check('C4 el documento dice que el programa no cambia', /programa no cambia/i.test(doc));

console.log(`\nPUBF6_PAQUETE_AVISOS_DIARIOS=${fallos ? 'FAIL' : 'PASS'}${fallos ? ` (${fallos})` : ''}`);
process.exit(fallos ? 1 : 0);
