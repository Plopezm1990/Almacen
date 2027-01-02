/**
 * CUADRA PRO · P0 de cp_aceptar_propuesta, en PGlite (batería rápida).
 * ---------------------------------------------------------------------------
 * Aplica, en una base en memoria, el preludio local, la fixture de La Suite,
 * las migraciones CUADRA PRO, assertions.sql y los casos secuenciales de
 * aceptacion-propuesta.sql (alcance, celdas vacías, bloqueos, ausencias,
 * alcance manipulado, caducidad, revisiones obsoletas e idempotencia).
 *
 * La aceptación SIMULTÁNEA necesita dos conexiones reales y solo se prueba en
 * PostgreSQL: tests/cuadra-pro-db/cuadra-pro-postgres-contract.mjs.
 *
 *   node tests/cuadra-pro-db/cuadra-pro-aceptacion-pglite-contract.mjs
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const paquete = process.env.A09_PGLITE_PACKAGE_ROOT
  || path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite');
const { PGlite } = await import(new URL('file://' + path.join(paquete, 'dist/index.js').replace(/\\/g, '/')));

const leer = (rel) => readFile(path.join(raiz, rel), 'utf8');
// psql: se quitan las órdenes de barra invertida (\set ...), que PGlite no entiende.
const sinMeta = (sql) => sql.split(/\r?\n/).filter((l) => !l.startsWith('\\')).join('\n');

const migraciones = (await readdir(path.join(raiz, 'supabase/migrations')))
  .filter((f) => /^20261230\d{6}_cuadra_pro_.*\.sql$/.test(f)).sort();
if (migraciones.length < 6) {
  console.error(`[FAIL] se esperaban al menos 6 migraciones CUADRA PRO y hay ${migraciones.length}`);
  process.exit(1);
}

const db = new PGlite();
await db.exec(await leer('tests/cuadra-pro-db/preludio-local.sql'));
await db.exec(await leer('tests/cuadra-pro-db/la-suite-baseline-relevante.sql'));
for (const f of migraciones) await db.exec(await leer(`supabase/migrations/${f}`));
await db.exec(await leer('tests/cuadra-pro-db/assertions.sql'));
console.log(`[OK]   fixture, ${migraciones.length} migraciones y assertions.sql`);

const casos = sinMeta(await leer('tests/cuadra-pro-db/aceptacion-propuesta.sql'));
// El bloque final lanza una excepción si algo falla; se separa para leer antes los resultados.
const corte = casos.lastIndexOf('-- Resumen');
await db.exec(casos.slice(0, corte));
const { rows } = await db.query('select caso, ok, detalle from cptest.resultados order by n');
let fallos = 0;
for (const r of rows) {
  if (!r.ok) fallos++;
  console.log(`${r.ok ? '[OK]  ' : '[FAIL]'} ${r.caso}${r.ok ? '' : ' — ' + (r.detalle ?? '')}`);
}
if (rows.length < 50) { fallos++; console.log(`[FAIL] solo ${rows.length} casos; se esperaban al menos 50`); }
await db.close();
console.log(fallos ? `FALLOS=${fallos}` : `CUADRA_PRO_P0_PGLITE_OK casos=${rows.length}`);
process.exit(fallos ? 1 : 0);
