// Contrato del paquete productivo de «Espacios por local» (PR 260).
// Comprueba que el paquete separado sigue siendo exactamente las 23 migraciones
// del repositorio, en orden cronológico, envueltas en tramos atómicos con
// preflight/postflight, con rollback por tramo y sin datos de QA.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const dir = path.join(repo, 'supabase', 'production-migrations', 'espacios-locales');
const migrations = path.join(repo, 'supabase', 'migrations');
const historial = JSON.parse(fs.readFileSync(path.join(repo, 'docs', 'plan-abc', 'ESPACIOS_LOCAL_HISTORIAL_CONCILIACION_2026-12-20.json'), 'utf8'));
const guardas = JSON.parse(fs.readFileSync(path.join(dir, 'guardas.json'), 'utf8'));
const { TRAMOS, generar } = await import(path.join(dir, 'generar-paquete.mjs'));
const leer = (f) => fs.readFileSync(path.join(dir, f), 'utf8');

// 1. Los tramos generados están al día con los originales (y sus sha256 con el historial).
const generado = generar();
for (const [file, texto] of Object.entries(generado)) {
  assert.equal(leer(file), texto, `${file} desactualizado: ejecutar generar-paquete.mjs`);
}

// 2. Cubren las 23 migraciones del historial, una vez cada una, en orden cronológico.
const enTramos = TRAMOS.flatMap((t) => t.originales);
const delHistorial = historial.repository_migrations.map((m) => m.file);
assert.equal(enTramos.length, 23);
assert.deepEqual([...enTramos].sort(), [...delHistorial].sort(), 'los tramos deben cubrir exactamente el historial');
assert.deepEqual(enTramos, [...enTramos].sort(), 'orden cronológico: 20261218260000 antes de 20261221150000/160000');
for (const f of enTramos) assert.ok(fs.existsSync(path.join(migrations, f)), `original ausente: ${f}`);

// 3. Cada historial apunta a su sustituto productivo real.
for (const m of historial.repository_migrations) {
  const tramo = TRAMOS.find((t) => t.originales.includes(m.file));
  assert.ok(m.production_replacement, `sin production_replacement: ${m.file}`);
  assert.equal(m.production_replacement.file, `supabase/production-migrations/espacios-locales/${tramo.file}`);
  assert.equal(m.production_replacement.tramo, tramo.id);
}

// 4. Forma de cada tramo: una transacción, guardas, marcadores en orden, sin datos de QA.
for (const tramo of TRAMOS) {
  const sql = leer(tramo.file);
  assert.equal((sql.match(/^begin;$/gim) || []).length, 1, `${tramo.file}: un solo begin`);
  assert.equal((sql.match(/^commit;$/gim) || []).length, 1, `${tramo.file}: un solo commit`);
  assert.match(sql, new RegExp(`ESPACIOS_PROD_${tramo.id}_PREFLIGHT_YA_APLICADO`));
  assert.match(sql, new RegExp(`ESPACIOS_PROD_${tramo.id}_PREFLIGHT_FALTA`));
  assert.match(sql, new RegExp(`ESPACIOS_PROD_${tramo.id}_POSTFLIGHT_FALLO`));
  assert.match(sql, /set local lock_timeout/);
  let previo = -1;
  for (const f of tramo.originales) {
    const pos = sql.indexOf(`-- ===== BEGIN ${f} =====`);
    assert.ok(pos > previo, `${tramo.file}: orden de ${f}`);
    previo = pos;
  }
  const ejecutable = sql.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
  assert.doesNotMatch(ejecutable, /QA-EMP-A|QA-A2|qjqorixtkilwsndqayyx/, `${tramo.file}: el SQL ejecutable no debe nombrar QA`);
  // Única carga de datos permitida a nivel de sentencia: el catálogo de acciones PM12.
  const cargas = sql.split('\n').filter((l) => /^\s{0,1}(insert|update|delete)\s/i.test(l));
  for (const l of cargas) assert.match(l, /^insert into private\.pm13_p05_acciones_catalogo$/i, `${tramo.file}: carga de datos no permitida: ${l}`);
  const g = guardas[tramo.id];
  assert.ok(Object.keys(g.funciones_md5).length > 0);
  for (const sig of Object.keys(g.funciones_md5)) assert.ok(sql.includes(`('${sig}', '${g.funciones_md5[sig]}')`), `${tramo.file}: postflight sin ${sig}`);
}

// 5. Rollback por tramo: guarda de datos, orden inverso obligatorio, sin cascade.
const rollbacks = {
  T01: 'R01_rollback_estructura.sql',
  T02: 'R02_rollback_operacion_permisos.sql',
  T03: 'R03_rollback_correcciones_produccion.sql',
};
for (const [id, file] of Object.entries(rollbacks)) {
  const sql = leer(file);
  assert.match(sql, new RegExp(`ESPACIOS_ROLLBACK_${id}_HAY_DATOS`));
  assert.match(sql, new RegExp(`ESPACIOS_ROLLBACK_${id}_TRAMO_NO_INSTALADO`));
  assert.doesNotMatch(sql, /\bcascade\b/i, `${file}: sin cascade`);
  assert.equal((sql.match(/^begin;$/gim) || []).length, 1);
  assert.equal((sql.match(/^commit;$/gim) || []).length, 1);
}
assert.match(leer(rollbacks.T01), /ESPACIOS_ROLLBACK_T01_DESHACER_ANTES_T02/);
assert.match(leer(rollbacks.T02), /ESPACIOS_ROLLBACK_T02_DESHACER_ANTES_T03/);
assert.match(leer(rollbacks.T02), /delete from private\.pm13_p05_acciones_catalogo where clave in \('PM12_/);

// 6. Preparación de un local: parametrizada, deja PREPARADO, nunca ACTIVO.
const p01 = leer('P01_preparar_local.sql');
assert.match(p01, /__EMPRESA_AUTORIZADA__/);
assert.match(p01, /__LOCAL_AUTORIZADO__/);
assert.match(p01, /ESPACIOS_P01_SIN_PARAMETROS/);
assert.match(p01, /ESPACIOS_P01_LOCAL_YA_PREPARADO/);
assert.match(p01, /'PREPARADO', 1\)/);
assert.doesNotMatch(p01, /'ACTIVO'/);
assert.doesNotMatch(p01, /QA-EMP-A|QA-A2|qjqorixtkilwsndqayyx/);

// 7. Nada del paquete dentro de supabase/migrations (ningún «db push» lo aplica).
for (const f of fs.readdirSync(migrations)) assert.doesNotMatch(f, /^(T0\d|R0\d|P0\d)_/);

console.log('ESPACIOS_PAQUETE_PRODUCCION_CONTRATO=PASS');
