/**
 * CUADRA PRO · Fase 4 (descansos y cómputo con datos confirmados), en PGlite (batería rápida).
 * ---------------------------------------------------------------------------
 * Aplica, en una base en memoria, el preludio local, la fixture de La Suite,
 * todas las migraciones CUADRA PRO, assertions.sql y los casos de
 * descansos-fase4.sql: marco laboral y reglas por local (solo el Propietario
 * confirma), reglas aplicables del periodo y validador con descansos, jornada
 * diaria, pausas y cómputo de ausencias. Datos inventados. Nunca QA ni producción.
 *
 * También se ejecutan en PostgreSQL real con run-postgres.sh.
 *
 *   node tests/cuadra-pro-db/cuadra-pro-descansos-pglite-contract.mjs
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const paquete = process.env.A09_PGLITE_PACKAGE_ROOT
  || path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite');
const { PGlite } = await import(new URL('file://' + path.join(paquete, 'dist/index.js').replace(/\\/g, '/')));

const leer = (rel) => readFile(path.join(raiz, rel), 'utf8');
const sinMeta = (sql) => sql.split(/\r?\n/).filter((l) => !l.startsWith('\\')).join('\n');
const migraciones = (await readdir(path.join(raiz, 'supabase/migrations')))
  .filter((f) => /^20261230\d{6}_cuadra_pro_.*\.sql$/.test(f)).sort();

const db = new PGlite();
await db.exec(await leer('tests/cuadra-pro-db/preludio-local.sql'));
await db.exec(await leer('tests/cuadra-pro-db/la-suite-baseline-relevante.sql'));
for (const f of migraciones) await db.exec(await leer(`supabase/migrations/${f}`));
await db.exec(await leer('tests/cuadra-pro-db/assertions.sql'));
console.log(`[OK]   fixture, ${migraciones.length} migraciones y assertions.sql`);

const casos = sinMeta(await leer('tests/cuadra-pro-db/descansos-fase4.sql'));
const corte = casos.lastIndexOf('-- Resumen');
let fallos = 0;
try {
  await db.exec(casos.slice(0, corte));
} catch (e) {
  fallos++;
  console.log(`[FAIL] los casos no llegaron al final — ${e.message}`);
}
const { rows } = await db.query('select caso, ok, detalle from cpdes.resultados order by n').catch(() => ({ rows: [] }));
for (const r of rows) {
  if (!r.ok) fallos++;
  console.log(`${r.ok ? '[OK]  ' : '[FAIL]'} ${r.caso}${r.ok ? '' : ' — ' + (r.detalle ?? '')}`);
}
const MINIMO = 66;
if (rows.length < MINIMO) { fallos++; console.log(`[FAIL] solo ${rows.length} casos; se esperaban al menos ${MINIMO}`); }
await db.close();
console.log(fallos ? `FALLOS=${fallos}` : `CUADRA_PRO_FASE4_PGLITE_OK casos=${rows.length}`);
process.exit(fallos ? 1 : 0);
