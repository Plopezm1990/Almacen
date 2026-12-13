// Contrato de las migraciones de B1 y B2 (igualar producción con QA), aplicadas en producción el 12/12/2026:
//   supabase/migrations/20261212140000_b1_tpv_y_caja_igualar_produccion.sql
//   supabase/migrations/20261212150000_b2_funciones_nuevas_igualar_produccion.sql
//
//   node tests/rediseno/b1-b2-migraciones-produccion-contract.mjs
//
// Qué fija:
//   1. Cada migración sale, byte a byte, de lo que se aplicó en producción (APLICAR_B1/B2_produccion.sql, texto con md5
//      a407c1ec… y 869a3f97…, el mismo que se verificó allí), pasado por el generador
//      docs/rediseno/auditoria-tpv/igualar-qa-prod/herramientas/armar_migraciones_b1_b2.mjs.
//   2. Se pueden volver a ejecutar: sin candados de huella, sin SET del volcado, tablas e índices con IF NOT EXISTS,
//      restricciones e identidad solo si faltan, y cada política o disparador se borra antes de crearse.
//      (Ensayado además en copias locales de producción, antes y después de B1+B2: dos pasadas, misma huella.)
//   3. No llevan nada de QA: ni el simulador de tarjeta ni otras funciones abc_qa_*, *_qa ni abc_simular_*.
//   4. No dan permisos a `anon`.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const carpeta = path.join(raiz, 'docs/rediseno/auditoria-tpv/igualar-qa-prod');
const { BLOQUES, armarMigracion } = await import(
  new URL('file://' + path.join(carpeta, 'herramientas/armar_migraciones_b1_b2.mjs').replace(/\\/g, '/'))
);
const leer = (f) => readFileSync(f, 'utf8');
const sinCadenas = (s) => s.replace(/'(?:[^']|'')*'/g, "''");
// Fuera de los cuerpos de función ($function$ … $function$) y de los textos ejecutados en las guardas.
const fueraDeCuerpos = (s) => s.replace(/\$function\$[\s\S]*?\$function\$/g, '$function$$function$');

assert.deepEqual(Object.keys(BLOQUES), ['B1', 'B2']);
for (const [b, def] of Object.entries(BLOQUES)) {
  const aplicar = leer(path.join(carpeta, def.aplicar));
  const mig = leer(path.join(raiz, 'supabase/migrations', def.migracion));

  // 1. Fiel a lo aplicado.
  const { texto } = armarMigracion(b, aplicar); // lanza si el texto no tiene el md5 aplicado en producción
  assert.equal(mig, texto, `${b}: la migración es exactamente la salida del generador sobre ${def.aplicar}`);
  assert.match(mig, /YA APLICADA en producción el 12\/12\/2026/, `${b}: la cabecera dice que ya está aplicada`);

  // 2. Se puede volver a ejecutar.
  const ddl = fueraDeCuerpos(mig);
  assert.doesNotMatch(ddl, /\$candado\$/, `${b}: sin candados de huella`);
  assert.doesNotMatch(ddl, /^SET [a-z_]+ = /m, `${b}: sin SET del volcado`);
  assert.doesNotMatch(ddl, /^SELECT pg_catalog\.set_config/m, `${b}: sin set_config del volcado`);
  for (const l of ddl.split('\n')) {
    if (/^CREATE TABLE /.test(l)) assert.match(l, /^CREATE TABLE IF NOT EXISTS /, `${b}: ${l}`);
    if (/^CREATE (UNIQUE )?INDEX /.test(l)) assert.match(l, /^CREATE (UNIQUE )?INDEX IF NOT EXISTS /, `${b}: ${l}`);
    if (/drop constraint /i.test(l)) assert.match(l, /drop constraint if exists /i, `${b}: ${l}`);
  }
  const anadir = (ddl.match(/add constraint /gi) || []).length;
  const guardadas = (ddl.match(/execute \$ddl\$(?:alter table|ALTER TABLE)[^$]*?add constraint /gi) || []).length;
  assert.ok(anadir > 0, `${b}: tiene restricciones`);
  assert.equal(guardadas, anadir, `${b}: cada ADD CONSTRAINT va dentro de su guarda «si falta»`);
  assert.doesNotMatch(ddl.replace(/\$ddl\$[\s\S]*?\$ddl\$/g, ''), /ADD GENERATED/i, `${b}: la identidad solo se añade si falta`);
  for (const m of ddl.matchAll(/^create policy "?([^" ]+)"? on ([a-z_.]+)/gim)) {
    const re = new RegExp(`drop policy if exists "?${m[1]}"? on ${m[2].replace('.', '\\.')}`, 'i');
    assert.match(ddl.slice(0, m.index), re, `${b}: la política ${m[1]} se borra antes de crearse`);
  }
  for (const m of ddl.matchAll(/^CREATE TRIGGER ([a-z0-9_]+) .* ON ([a-z_.]+) /gm)) {
    assert.match(ddl.slice(0, m.index), new RegExp(`drop trigger if exists ${m[1]} on ${m[2].replace('.', '\\.')}`), `${b}: el disparador ${m[1]} se borra antes de crearse`);
  }

  // 3. Nada de QA.
  const funciones = [...mig.matchAll(/CREATE OR REPLACE FUNCTION ([a-z_]+)\.([a-z0-9_]+)\(/g)].map((m) => m[2]);
  assert.ok(funciones.length > 0, `${b}: define funciones`);
  for (const f of funciones) {
    assert.doesNotMatch(f, /^abc_qa_|_qa$|^abc_simular_/, `${b}: ${f} es de QA y no puede ir en una migración`);
  }
  assert.doesNotMatch(sinCadenas(ddl), /'QA-EMP-A'|'QA-A1'/, `${b}: sin barreras de QA`);

  // 4. Nada para anon.
  for (const l of ddl.split('\n').filter((x) => /^grant /i.test(x))) {
    assert.doesNotMatch(l, /\banon\b/, `${b}: no da permisos a anon: ${l}`);
  }
  console.log(`[OK] ${b}: ${def.migracion} (${funciones.length} funciones, ${anadir} restricciones con guarda)`);
}

// Las dos de prefiltros, que el programa llama, solo para usuarios autenticados.
const b2 = leer(path.join(raiz, 'supabase/migrations', BLOQUES.B2.migracion));
for (const f of ['pm11_crear_prefiltro_candidato', 'pm11_eliminar_prefiltro_candidato']) {
  assert.match(b2, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${f}\\(`), `B2 crea ${f}`);
  assert.match(b2, new RegExp(`revoke all on function public\\.${f}\\(text,text,text\\) from public, anon, authenticated, service_role;\\ngrant execute on function public\\.${f}\\(text,text,text\\) to authenticated;`), `${f}: solo authenticated`);
}
console.log('B1/B2 — migraciones de lo aplicado en producción: contrato OK');
