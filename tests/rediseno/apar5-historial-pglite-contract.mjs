/**
 * APAR-5 (auditoría de «Apariencia de la empresa», entrega 5) · A19: historial.
 * ---------------------------------------------------------------------------
 * El servidor guarda cada cambio de apariencia en public.apariencia_revisiones,
 * pero nadie podía leerlo. La migración
 * supabase/migrations/20261230100000_apar5_apariencia_historial.sql añade UNA
 * lectura, public.abc_apariencia_historial(p_empresa_id): los últimos 10 cambios
 * de la empresa, solo para quien puede cambiar la apariencia y solo de su empresa.
 * No escribe nada: para volver a un cambio antiguo se usa el guardado de siempre.
 *
 * Levanta PostgreSQL en memoria (PGlite), aplica las dos migraciones de la
 * apariencia que ya existen, la nueva y su «deshacer». No toca ningún proyecto.
 *
 *   node tests/rediseno/apar5-historial-pglite-contract.mjs
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);

const db = new PGlite();
let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 400)) : ''}`);
}
async function como(uuid, sql, params) {
  await db.exec(`select set_config('request.jwt.claim.sub', '${uuid || ''}', false);`);
  return db.query(sql, params);
}
async function esperaError(nombre, codigo, fn) {
  try { await fn(); check(nombre, false, 'no lanzó ningún error'); }
  catch (error) { const msg = String(error && (error.message || error)); check(nombre, msg.includes(codigo), msg.slice(0, 160)); }
}
const leerArchivo = (rel) => readFile(path.join(raiz, rel), 'utf8');

/* ------------------------------------------------- entorno mínimo real --- */
await db.exec(`
  create schema if not exists auth;
  create schema if not exists private;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  create table auth.users(id uuid primary key);
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;
  create table public.membresias_usuario(
    id bigserial primary key, user_id uuid not null references auth.users(id), empresa_id text not null,
    local_id text, todos_locales boolean not null default false, rol text not null, activo boolean not null default true
  );
  create table public.perfiles(user_id uuid, rol text, empleado_id text, nombre text, activo boolean default true);
`);

const DUENA = '11111111-1111-1111-1111-111111111111';
const ENCARG = '22222222-2222-2222-2222-222222222222';
const CAMARER = '33333333-3333-3333-3333-333333333333';
const AJENA = '44444444-4444-4444-4444-444444444444';
await db.exec(`
  insert into auth.users(id) values ('${DUENA}'),('${ENCARG}'),('${CAMARER}'),('${AJENA}');
  insert into public.membresias_usuario(user_id,empresa_id,local_id,todos_locales,rol,activo) values
    ('${DUENA}','QA-EMP-A',null,true,'Propietario',true),
    ('${ENCARG}','QA-EMP-A','QA-A1',false,'Encargado',true),
    ('${CAMARER}','QA-EMP-A','QA-A1',false,'Camarero/a',true),
    ('${AJENA}','QA-EMP-B',null,true,'Propietario',true);
  insert into public.perfiles(user_id, rol, nombre) values ('${DUENA}','Propietario','Dueña Demo');
`);

const BASE = ['20261113090000_rediseno_apariencia_empresa.sql', '20261113140000_rediseno_apariencia_delegaciones.sql'];
const NUEVA = 'supabase/migrations/20261230100000_apar5_apariencia_historial.sql';
const DESHACER = 'supabase/production-migrations/apariencia/RAP5_deshacer_apar5_historial.sql';
for (const nombre of BASE) await db.exec(await leerArchivo('supabase/migrations/' + nombre));

let sqlNueva = '';
try { sqlNueva = await leerArchivo(NUEVA); } catch { /* falta: la prueba lo dice abajo */ }
check('H01 existe la migración del historial', sqlNueva.length > 0, NUEVA);
try { await db.exec(sqlNueva); check('H02 la migración se aplica sin errores', sqlNueva.length > 0); }
catch (error) { check('H02 la migración se aplica sin errores', false, String(error.message || error).slice(0, 220)); }

/* La migración solo lee: ni tablas nuevas ni cambios en las de la apariencia. */
check('H03 la migración no crea ni cambia tablas', !/\b(create|alter|drop)\s+table\b/i.test(sqlNueva));
check('H04 la migración no escribe datos', !/\b(insert\s+into|update\s+public\.|delete\s+from)\b/i.test(sqlNueva));

const historial = async (uuid, empresa) => (await como(uuid, `select public.abc_apariencia_historial($1) as d`, [empresa])).rows[0].d;
const guardar = async (uuid, empresa, rev, diseno, paleta = null, colores = null) =>
  (await como(uuid, `select public.abc_apariencia_guardar($1,$2,$3,$4,$5::jsonb) as d`, [empresa, rev, diseno, paleta, colores ? JSON.stringify(colores) : null])).rows[0].d;

/* -------------------------------------------------------- sin cambios --- */
try {
  const d = await historial(DUENA, 'QA-EMP-A');
  check('H05 sin cambios guardados devuelve una lista vacía', d.ok === true && Array.isArray(d.revisiones) && d.revisiones.length === 0, d);
} catch (error) { check('H05 sin cambios guardados devuelve una lista vacía', false, String(error.message).slice(0, 160)); }

/* ---------------------------------------------- cuatro cambios y lista --- */
const AMARILLO = { fondo: '#FFFBEA', tarjetas: '#FFFFFF', texto: '#1F1A00', enlaces: '#7A5B00', boton: '#E0B000', detalle: '#C9A227' };
let rev = (await guardar(DUENA, 'QA-EMP-A', null, 'patio')).revision;            // 1
rev = (await guardar(DUENA, 'QA-EMP-A', rev, 'sello', 'granada')).revision;      // 2
rev = (await guardar(DUENA, 'QA-EMP-A', rev, 'pulso', null, AMARILLO)).revision; // 3
await como(DUENA, `select public.abc_apariencia_restaurar('QA-EMP-A', ${rev})`);  // 4: vuelve a sello
rev = 4;
try {
  const d = await historial(DUENA, 'QA-EMP-A');
  const r = d.revisiones || [];
  check('H06 enseña los cambios, el último primero', r.map((x) => x.revision).join(',') === '4,3,2,1', r.map((x) => x.revision));
  check('H07 cada cambio trae estilo, paleta y colores', r[1] && r[1].diseno === 'pulso' && r[1].colores && r[1].colores.boton === '#E0B000' && r[2].paleta === 'granada', r[1]);
  check('H08 dice si fue «volver atrás»', r[0] && r[0].accion === 'RESTAURAR' && r[1].accion === 'APLICAR', r.map((x) => x.accion));
  check('H09 marca el vigente', r[0] && r[0].vigente === true && r.slice(1).every((x) => x.vigente === false), r.map((x) => x.vigente));
  check('H10 trae la fecha', r.every((x) => !Number.isNaN(Date.parse(x.creado_en))), r.map((x) => x.creado_en));
  check('H11 trae el nombre de quien lo cambió (de su perfil)', r[0] && r[0].actor_nombre === 'Dueña Demo', r[0]);
  check('H12 no enseña identificadores de usuario', r.every((x) => !('actor_user_id' in x)) && !JSON.stringify(d).includes(DUENA));
} catch (error) { check('H06 enseña los cambios, el último primero', false, String(error.message).slice(0, 160)); }

/* --------------------------------------------- recuperar uno de hace 3 --- */
try {
  const antes = (await historial(DUENA, 'QA-EMP-A')).revisiones;
  const objetivo = antes.find((x) => x.revision === rev - 2); // la 2: sello + granada
  const d = await guardar(DUENA, 'QA-EMP-A', rev, objetivo.diseno, objetivo.paleta, objetivo.colores);
  check('H13 un cambio de hace tres guardados se recupera con el guardado normal', d.revision === rev + 1 && d.diseno === 'sello' && d.paleta === 'granada', d);
  rev = d.revision;
} catch (error) { check('H13 un cambio de hace tres guardados se recupera con el guardado normal', false, String(error.message).slice(0, 160)); }

/* ----------------------------------------------------------- tope de 10 --- */
try {
  for (let i = 0; i < 8; i++) rev = (await guardar(DUENA, 'QA-EMP-A', rev, i % 2 ? 'claro' : 'rumbo')).revision;
  const d = await historial(DUENA, 'QA-EMP-A');
  check('H14 enseña como mucho los 10 últimos', d.revisiones.length === 10 && d.revisiones[0].revision === rev && d.revisiones[9].revision === rev - 9, d.revisiones.map((x) => x.revision));
} catch (error) { check('H14 enseña como mucho los 10 últimos', false, String(error.message).slice(0, 160)); }

/* ------------------------------------------------------------- permisos --- */
await esperaError('H15 un cargo que no puede cambiarla no lee el historial', 'apariencia_no_autorizada', () => historial(CAMARER, 'QA-EMP-A'));
await esperaError('H16 el encargado sin permiso tampoco', 'apariencia_no_autorizada', () => historial(ENCARG, 'QA-EMP-A'));
await como(DUENA, `select public.abc_apariencia_delegar('QA-EMP-A','Encargado')`);
try {
  const d = await historial(ENCARG, 'QA-EMP-A');
  check('H17 con el permiso dado, el encargado lo lee', d.ok === true && d.revisiones.length === 10);
} catch (error) { check('H17 con el permiso dado, el encargado lo lee', false, String(error.message).slice(0, 160)); }
await esperaError('H19 el propietario de otra empresa no lee esta', 'apariencia_no_autorizada', () => historial(AJENA, 'QA-EMP-A'));
await esperaError('H20 sin sesión no se lee', 'apariencia_no_autorizada', () => historial(null, 'QA-EMP-A'));
try {
  await guardar(AJENA, 'QA-EMP-B', null, 'ascua');
  const d = await historial(AJENA, 'QA-EMP-B');
  check('H21 cada empresa ve solo lo suyo', d.revisiones.length === 1 && d.revisiones[0].diseno === 'ascua', d.revisiones);
} catch (error) { check('H21 cada empresa ve solo lo suyo', false, String(error.message).slice(0, 160)); }
try {
  await como(ENCARG, `select public.abc_apariencia_guardar('QA-EMP-A', ${rev}, 'oliva', null, null)`);
  rev += 1;
  const d = await historial(DUENA, 'QA-EMP-A');
  check('H22 sin perfil, sale el cargo en vez del nombre', d.revisiones[0].actor_nombre === 'Encargado', d.revisiones[0]);
} catch (error) { check('H22 sin perfil, sale el cargo en vez del nombre', false, String(error.message).slice(0, 160)); }

/* --------------------------------------------- solo lee y solo para quien --- */
try {
  const n1 = (await db.query(`select count(*)::int n from public.apariencia_revisiones`)).rows[0].n;
  await historial(DUENA, 'QA-EMP-A');
  const n2 = (await db.query(`select count(*)::int n from public.apariencia_revisiones`)).rows[0].n;
  check('H23 leer el historial no cambia nada', n1 === n2);
  const f = (await db.query(`select p.provolatile, p.prosecdef, array_to_string(p.proconfig, ',') cfg
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'abc_apariencia_historial'`)).rows[0];
  check('H24 la función es de solo lectura (stable) y con search_path vacío', f && f.provolatile === 's' && f.prosecdef === true && /search_path=("")?$/.test(f.cfg || ''), f);
  const g = (await db.query(`select has_function_privilege('anon','public.abc_apariencia_historial(text)','execute') anon,
      has_function_privilege('authenticated','public.abc_apariencia_historial(text)','execute') aut`)).rows[0];
  check('H25 solo authenticated puede llamarla', g.anon === false && g.aut === true, g);
} catch (error) { check('H23 leer el historial no cambia nada', false, String(error.message).slice(0, 160)); }

/* ------------------------------------------------------------- deshacer --- */
let sqlDeshacer = '';
try { sqlDeshacer = await leerArchivo(DESHACER); } catch { /* falta */ }
check('H26 existe el archivo de deshacer', sqlDeshacer.length > 0, DESHACER);
try {
  const n1 = (await db.query(`select count(*)::int n from public.apariencia_revisiones`)).rows[0].n;
  await db.exec(sqlDeshacer);
  const queda = (await db.query(`select to_regprocedure('public.abc_apariencia_historial(text)') f`)).rows[0].f;
  const n2 = (await db.query(`select count(*)::int n from public.apariencia_revisiones`)).rows[0].n;
  const leer = (await como(DUENA, `select public.abc_apariencia_leer('QA-EMP-A') as d`)).rows[0].d;
  check('H27 deshacer quita solo la lectura y deja el historial y la apariencia', sqlDeshacer.length > 0 && queda === null && n1 === n2 && leer.existe === true);
  await db.exec(sqlNueva);
  const d = await historial(DUENA, 'QA-EMP-A');
  check('H28 se puede volver a aplicar', d.ok === true && d.revisiones.length === 10);
} catch (error) { check('H27 deshacer quita solo la lectura y deja el historial y la apariencia', false, String(error.message).slice(0, 160)); }

console.log(fallos ? `APAR5_HISTORIAL_PGLITE=FAIL (${fallos})` : 'APAR5_HISTORIAL_PGLITE=PASS');
process.exit(fallos ? 1 : 0);
