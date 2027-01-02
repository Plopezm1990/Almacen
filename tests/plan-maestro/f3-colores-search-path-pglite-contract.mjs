/**
 * F3-3: private.abc_apariencia_colores_validos con search_path fijo.
 * ---------------------------------------------------------------------------
 * Supabase avisaba de que esta función no fijaba search_path
 * (docs/plan-maestro/F3_REVISION_PRODUCCION_2027-01-02.md). La migración solo
 * añade `set search_path = ''`: no cambia el cuerpo ni lo que devuelve.
 *
 * La prueba monta la función tal como la define la migración de la apariencia
 * de empresa, aplica la migración F3-3 y su deshacer, y comprueba:
 *  - antes: sin search_path; después: search_path vacío; al deshacer: sin él;
 *  - el mismo resultado para valores válidos e inválidos antes y después;
 *  - que la migración no toca nada más.
 *
 *   node tests/plan-maestro/f3-colores-search-path-pglite-contract.mjs
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const paquete = process.env.A09_PGLITE_PACKAGE_ROOT
  || path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite');
const { PGlite } = await import(new URL('file://' + path.join(paquete, 'dist/index.js').replace(/\\/g, '/')));

const MIGRACION = 'supabase/migrations/20270102140000_f3_colores_search_path.sql';
const DESHACER = 'supabase/production-migrations/f3-seguridad/R27_deshacer_f3_colores_search_path.sql';
const ORIGEN = 'supabase/migrations/20261113090000_rediseno_apariencia_empresa.sql';

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

async function leer(rel) {
  try { return await readFile(path.join(raiz, rel), 'utf8'); } catch { return null; }
}

const origen = await leer(ORIGEN);
const migracion = await leer(MIGRACION);
const deshacer = await leer(DESHACER);

const bloque = origen && origen.match(
  /create or replace function private\.abc_apariencia_colores_validos\(p_colores jsonb\)[\s\S]*?\$\$;/,
);
check('la definición original de la función está en la migración de apariencia', !!bloque);
// En QA y en producción (leído el 02/01/2027) el cuerpo es este mismo con saltos de línea de Windows:
// md5(prosrc) = 77648e208f1aff1edbfd29d85770475b en los dos. Así la prueba usa la función real.
if (bloque) {
  const { createHash } = await import('node:crypto');
  const cuerpo = bloque[0].match(/as \$\$([\s\S]*?)\$\$;/)[1].replace(/\r?\n/g, '\r\n');
  check('el cuerpo es el mismo que hay en QA y en producción',
    createHash('md5').update(cuerpo).digest('hex') === '77648e208f1aff1edbfd29d85770475b');
}
check('existe la migración F3-3', migracion !== null, MIGRACION);
check('existe el deshacer F3-3', deshacer !== null, DESHACER);

if (migracion !== null) {
  const sinComentarios = migracion.replace(/--.*$/gm, '').trim();
  check('la migración solo fija search_path de esa función',
    /^begin;\s*set local lock_timeout\s*=\s*'5s';\s*set local statement_timeout\s*=\s*'30s';\s*alter function private\.abc_apariencia_colores_validos\(jsonb\) set search_path = '';\s*commit;$/i
      .test(sinComentarios.replace(/\s+/g, ' ')),
    sinComentarios.replace(/\s+/g, ' ').slice(0, 200));
  check('la migración no redefine el cuerpo', !/create\s+or\s+replace/i.test(migracion));
}
if (deshacer !== null) {
  check('el deshacer solo quita search_path',
    /alter function private\.abc_apariencia_colores_validos\(jsonb\) reset search_path;/i.test(deshacer)
      && !/create\s+or\s+replace|drop\s+function/i.test(deshacer));
}

const muestras = [
  ['null de SQL', null],
  ['seis colores válidos', { fondo: '#FFFFFF', tarjetas: '#F0F0F0', texto: '#111111', enlaces: '#0055AA', boton: '#AA3300', detalle: '#123abc' }],
  ['falta una clave', { fondo: '#FFFFFF', tarjetas: '#F0F0F0', texto: '#111111', enlaces: '#0055AA', boton: '#AA3300' }],
  ['clave de más', { fondo: '#FFFFFF', tarjetas: '#F0F0F0', texto: '#111111', enlaces: '#0055AA', boton: '#AA3300', detalle: '#123abc', otro: '#000000' }],
  ['color corto', { fondo: '#FFF', tarjetas: '#F0F0F0', texto: '#111111', enlaces: '#0055AA', boton: '#AA3300', detalle: '#123abc' }],
  ['null de JSON', { fondo: null, tarjetas: '#F0F0F0', texto: '#111111', enlaces: '#0055AA', boton: '#AA3300', detalle: '#123abc' }],
  ['no es objeto', ['#FFFFFF']],
];

async function resultados(db) {
  const salida = [];
  for (const [, valor] of muestras) {
    const r = await db.query('select private.abc_apariencia_colores_validos($1::jsonb) as ok',
      [valor === null ? null : JSON.stringify(valor)]);
    salida.push(r.rows[0].ok);
  }
  return salida;
}

async function config(db) {
  const r = await db.query(`select p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'abc_apariencia_colores_validos'`);
  return r.rows[0] ? r.rows[0].proconfig : 'NO_EXISTE';
}

if (bloque && migracion !== null && deshacer !== null) {
  const db = new PGlite();
  await db.exec('create schema private;');
  await db.exec(bloque[0]);

  const antes = await resultados(db);
  check('antes: la función no fija search_path', (await config(db)) === null);
  check('antes: valores esperados', JSON.stringify(antes) === JSON.stringify([true, true, false, false, false, false, false]),
    JSON.stringify(antes));

  await db.exec(migracion);
  const cfg = await config(db);
  check('después: search_path vacío', Array.isArray(cfg) && cfg.length === 1 && /^search_path=(""|)$/.test(cfg[0]),
    JSON.stringify(cfg));
  const despues = await resultados(db);
  check('después: mismo resultado en las siete muestras', JSON.stringify(despues) === JSON.stringify(antes),
    JSON.stringify(despues));

  await db.exec('create schema trampa; create function trampa.jsonb_typeof(jsonb) returns text language sql as $$ select \'object\' $$;');
  await db.exec('set search_path = trampa, public;');
  const conTrampa = await resultados(db);
  check('después: una función con el mismo nombre en otro esquema no la cambia',
    JSON.stringify(conTrampa) === JSON.stringify(antes), JSON.stringify(conTrampa));
  await db.exec('reset search_path;');

  await db.exec(migracion);
  check('la migración se puede aplicar dos veces', Array.isArray(await config(db)));

  await db.exec(deshacer);
  check('deshacer: vuelve a no fijar search_path', (await config(db)) === null);
  check('deshacer: mismo resultado', JSON.stringify(await resultados(db)) === JSON.stringify(antes));
  await db.close();
}

if (fallos) {
  console.log(`F3_COLORES_SEARCH_PATH_FALLOS=${fallos}`);
  process.exit(1);
}
console.log('F3_COLORES_SEARCH_PATH_OK=1');
