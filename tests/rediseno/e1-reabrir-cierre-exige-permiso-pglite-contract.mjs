/**
 * Contrato PGlite de la migración
 *   supabase/migrations/20261212100000_abc_f5_c04_reabrir_exige_permiso_reabrir.sql
 *
 *   node tests/rediseno/e1-reabrir-cierre-exige-permiso-pglite-contract.mjs
 *
 * Hallazgo E-1 (ensayo de la promoción F5, 12/12/2026): 20261130180000 reescribe la reapertura de cierres
 * y cambia ABC_CIERRE_REABRIR (pieza 5: por defecto solo Propietario) por ABC_CAJA_OPERAR (también Cajero/a).
 *
 * Qué se fija:
 *   1. ANTES (la función tal como la deja 180000): un Cajero/a sin ABC_CIERRE_REABRIR reabre. Es el fallo.
 *   2. DESPUÉS: el Cajero/a ya no reabre; quien tiene ABC_CIERRE_REABRIR sí, y solo desde un terminal vinculado
 *      a la sesión (lo que aporta 180000 se conserva). Finalizar no cambia.
 *   3. La migración es idempotente, no toca la versión de producción anterior a 180000 (que ya exige
 *      ABC_CIERRE_REABRIR) y falla en voz alta si no encuentra la forma esperada.
 *
 * Las funciones de 180000 NO se reescriben aquí: se aplica la propia migración sobre un andamio con las columnas
 * reales de producción. Las capacidades, la idempotencia de operaciones y los bloqueos de cierre son dobles.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const leer = (rel) => readFile(path.join(raiz, rel), 'utf8');
const MIG = await leer('supabase/migrations/20261212100000_abc_f5_c04_reabrir_exige_permiso_reabrir.sql');
const M180 = await leer('supabase/migrations/20261130180000_abc_f5_s_c04_terminal_authority.sql');
const PROD_ANTES = await leer('docs/rediseno/auditoria-tpv/ensayo-f5/prod-antes/abc_reabrir_cierre_provisional.sql');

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

const E = 'EMP-E1', L = 'LOC-E1', HOY = '2026-12-12';
const U_PROP = '11111111-1111-4111-8111-111111111111';
const U_CAJ = '22222222-2222-4222-8222-222222222222';
const U_ENC = '33333333-3333-4333-8333-333333333333';
const T1 = 'a0000000-0000-4000-8000-000000000001';
const T2 = 'a0000000-0000-4000-8000-000000000002';
const T3 = 'a0000000-0000-4000-8000-000000000003';

const ANDAMIO = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('e1.uid', true),'')::uuid $$;
  -- Valores por defecto de pieza 5. El Encargado recibe ABC_CIERRE_REABRIR como lo haría desde Configuración > Permisos.
  create table private.e1_caps(uid uuid, capacidad text);
  insert into private.e1_caps values
    ('${U_PROP}','ABC_CAJA_OPERAR'),('${U_PROP}','ABC_CIERRE_REABRIR'),
    ('${U_CAJ}','ABC_CAJA_OPERAR'),
    ('${U_ENC}','ABC_CAJA_OPERAR'),('${U_ENC}','ABC_CIERRE_REABRIR');
  create function private.abc_tiene_capacidad(e text, l text, c text) returns boolean language sql stable as
    $$ select exists(select 1 from private.e1_caps k where k.uid=auth.uid() and k.capacidad=c) $$;
  create function private.abc_operacion_iniciar(op text, e text, l text, t text, r jsonb, term uuid) returns jsonb language sql as $$ select jsonb_build_object('replayed', false) $$;
  create function private.abc_operacion_completar(op text, r jsonb) returns void language sql as $$ select 1 $$;
  create function private.abc_operacion_fallar(op text, r jsonb) returns void language sql as $$ select 1 $$;
  create function private.abc_c04_bloqueos_cierre(e text, l text, s uuid) returns jsonb language sql stable as $$ select '[]'::jsonb $$;

  create table public.abc_eventos (id bigserial primary key, empresa_id text, local_id text, operation_id text, aggregate_type text, aggregate_id text, event_type text, payload jsonb, actor_user_id uuid, terminal_id uuid, occurred_at timestamptz, operating_day date, created_at timestamptz default now());
  create table public.caja_sesiones (id uuid primary key, empresa_id text, local_id text, estado text, version bigint default 1, cerrada_at timestamptz);
  create table public.caja_cierres (id uuid primary key default gen_random_uuid(), empresa_id text, local_id text, session_id uuid, estado text, version bigint default 1, expected_snapshot jsonb default '{}'::jsonb, finalizado_por uuid, completed_at timestamptz);
  create table public.caja_conteos (id uuid primary key default gen_random_uuid(), empresa_id text, local_id text, cierre_id uuid, currency_code text, numero integer, counted_amount numeric, created_at timestamptz default now());
  create table public.caja_operaciones (operation_id text, empresa_id text, local_id text, efecto_efectivo numeric, session_id uuid, currency_code text);
  create table public.caja_sesion_terminales (id uuid primary key default gen_random_uuid(), empresa_id text, local_id text, session_id uuid, terminal_id uuid, hasta timestamptz);
  create table public.caja_sesion_responsables (id uuid primary key default gen_random_uuid(), empresa_id text, local_id text, session_id uuid, hasta timestamptz);
`;

const como = (db, uid) => db.exec(`select set_config('e1.uid', '${uid}', false)`);
let nSesion = 0;
async function sesionProvisional(db) {
  nSesion++;
  const sid = `b0000000-0000-4000-8000-${String(nSesion).padStart(12, '0')}`;
  await db.exec(`
    insert into public.caja_sesiones(id,empresa_id,local_id,estado) values ('${sid}','${E}','${L}','CIERRE_PROVISIONAL');
    insert into public.caja_cierres(empresa_id,local_id,session_id,estado) values ('${E}','${L}','${sid}','PROVISIONAL');
    insert into public.caja_sesion_terminales(empresa_id,local_id,session_id,terminal_id) values ('${E}','${L}','${sid}','${T1}'),('${E}','${L}','${sid}','${T2}');`);
  return sid;
}
let nOp = 0;
const reabrir = (db, sid, term) => intenta(db,
  `select public.abc_reabrir_cierre_provisional($1,'${E}','${L}',$2,$3,'Recontar','${HOY}') r`, [`e1-op-${++nOp}`, sid, term]);
async function definicion(db) {
  return (await db.query(`select pg_get_functiondef('public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date)'::regprocedure) d`)).rows[0].d;
}

const db = new PGlite();
await db.exec(ANDAMIO);
const a180 = await exec(db, M180);
check('0. Andamio: 20261130180000 se aplica', a180.ok, a180.error);

console.log('\n== 1. ANTES: la reapertura tal como la deja 180000 ==');
await como(db, U_CAJ);
const s1 = await sesionProvisional(db);
const r1 = await reabrir(db, s1, T1);
check('1. Un Cajero/a sin ABC_CIERRE_REABRIR reabre (el fallo E-1)', r1.ok, r1.error);

console.log('\n== 2. DESPUÉS de la migración ==');
const m1 = await exec(db, MIG);
check('2. La migración se aplica', m1.ok, m1.error);
const def = await definicion(db);
check('2. Exige ABC_CIERRE_REABRIR y ya no ABC_CAJA_OPERAR', def.includes("'ABC_CIERRE_REABRIR'") && !def.includes("'ABC_CAJA_OPERAR'"));
const s2 = await sesionProvisional(db);
const r2 = await reabrir(db, s2, T1);
check('2. El Cajero/a ya no reabre', !r2.ok && /abc_caja_no_autorizado/.test(r2.error), r2.error);
await como(db, U_ENC);
const r3 = await reabrir(db, s2, T2);
check('2. Un Encargado con el permiso concedido reabre desde un terminal vinculado', r3.ok && r3.filas[0].r.estado === 'ABIERTA', r3.error);
await como(db, U_PROP);
const s3 = await sesionProvisional(db);
const r4 = await reabrir(db, s3, T3);
check('2. Se conserva lo de 180000: desde un terminal no vinculado se rechaza', !r4.ok && /terminal_no_vinculado_sesion/.test(r4.error), r4.error);
const r5 = await reabrir(db, s3, T1);
check('2. El Propietario reabre desde un terminal vinculado', r5.ok, r5.error);
const fin = await db.query(`select pg_get_functiondef('public.abc_finalizar_cierre_sesion_caja(text,text,text,uuid,uuid,text,date)'::regprocedure) d`);
check('2. Finalizar no cambia (sigue con ABC_CAJA_OPERAR)', fin.rows[0].d.includes("'ABC_CAJA_OPERAR'"));
const perm = await db.query(`select has_function_privilege('authenticated','public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date)','execute') a,
  has_function_privilege('anon','public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date)','execute') n`);
check('2. Permisos: authenticated sí, anon no', perm.rows[0].a === true && perm.rows[0].n === false);

console.log('\n== 3. Idempotencia y forma esperada ==');
const m2 = await exec(db, MIG);
check('3. Segunda aplicación: no cambia nada', m2.ok && (await definicion(db)) === def, m2.error);

const dbProd = new PGlite();
await dbProd.exec(ANDAMIO);
await dbProd.exec(PROD_ANTES);
const antes = await definicion(dbProd);
const m3 = await exec(dbProd, MIG);
check('3. Sobre la versión de producción anterior a 180000 no cambia nada', m3.ok && (await definicion(dbProd)) === antes, m3.error);
await dbProd.close();

const dbRara = new PGlite();
await dbRara.exec(ANDAMIO);
await dbRara.exec(M180);
await dbRara.exec(`do $$ declare d text; begin
  d := pg_get_functiondef('public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date)'::regprocedure);
  execute replace(d, 'terminal_no_vinculado_sesion', 'otra_cosa');
end $$;`);
const m4 = await exec(dbRara, MIG);
check('3. Falla en voz alta si falta la comprobación de terminal de 180000', !m4.ok && /ESTRUCTURA_NO_ENCONTRADA/.test(m4.error), m4.error);
await dbRara.close();

const dbSin = new PGlite();
await dbSin.exec(ANDAMIO);
const m5 = await exec(dbSin, MIG);
check('3. Falla en voz alta si la función no existe', !m5.ok && /FUNCION_OBLIGATORIA_NO_ENCONTRADA/.test(m5.error), m5.error);
await dbSin.close();

await db.close();
console.log(`\n${fallos === 0 ? 'OK' : `${fallos} FALLO(S)`}`);
process.exit(fallos === 0 ? 0 : 1);
