/**
 * CUADRA PRO · P0 en PostgreSQL REAL y desechable.
 * ---------------------------------------------------------------------------
 * Lanza tests/cuadra-pro-db/run-postgres.sh, que crea un clúster temporal con
 * socket Unix propio (nunca QA ni producción), aplica preludio, fixture, las
 * migraciones CUADRA PRO, assertions.sql, los casos secuenciales
 * (aceptacion-propuesta.sql), la aceptación simultánea con dos conexiones
 * (aceptacion-concurrente.sql, con dblink), el validador de la fase 2
 * (validador-fase2.sql), las ausencias de la fase 3 (ausencias-fase3.sql), los
 * descansos de la fase 4 (descansos-fase4.sql) y la publicación de la fase 5
 * (publicacion-fase5.sql y, con dos conexiones, publicacion-concurrente.sql) y
 * el control de horas de la fase 6 (control-horas-fase6.sql) y el historial de la
 * fase 7 (historial-fase7.sql).
 * Al terminar borra el clúster.
 *
 * Necesita los binarios de PostgreSQL 16 o 17 (initdb, pg_ctl, psql) y la
 * extensión dblink (postgresql-contrib). Con PG_BIN se elige la versión.
 *
 *   node tests/cuadra-pro-db/cuadra-pro-postgres-contract.mjs
 */
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const r = spawnSync('bash', [path.join(raiz, 'tests/cuadra-pro-db/run-postgres.sh')],
  { encoding: 'utf8', timeout: 300_000 });
const salida = `${r.stdout ?? ''}${r.stderr ?? ''}`;
let fallos = 0;
const check = (nombre, ok, detalle = '') => {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + detalle : ''}`);
};
const version = salida.match(/^PostgreSQL: (\S+)/m)?.[1];
check('PostgreSQL real 16 o 17', /^1[67]\./.test(version ?? ''), version ?? 'no arrancó');
const esperadas = readdirSync(path.join(raiz, 'supabase/migrations')).filter((f) => /^20261230\d{6}_cuadra_pro_.*\.sql$/.test(f)).length;
check(`todas las migraciones CUADRA PRO aplicadas (${esperadas})`, esperadas >= 6
  && (salida.match(/^migración: 20261230/gm) ?? []).length === esperadas);
check('assertions.sql', /assertions\.sql: ok/.test(salida));
const filas = [...salida.matchAll(/^ (ok|FALLA) +\| ([^|]+?) +\|/gm)];
const malas = filas.filter((m) => m[1] !== 'ok').map((m) => m[2]);
check('casos secuenciales y concurrentes sin fallos', malas.length === 0, malas.join('; '));
check('al menos 51 secuenciales + 13 concurrentes + 56 de la fase 2 + 61 de la fase 3 + 67 de la fase 4 + 32 + 7 de la fase 5 + 57 de la fase 6 + 53 de la fase 7',
  filas.length >= 397, `filas=${filas.length}`);
check('casos de la fase 2 presentes', filas.filter((m) => /^[A-F]\d+[a-d]? /.test(m[2])).length >= 56);
check('casos de la fase 3 presentes', filas.filter((m) => /^[G-K]\d+[a-d]? /.test(m[2])).length >= 61);
check('casos de la fase 4 presentes', filas.filter((m) => /^[LM]\d+[a-d]? /.test(m[2])).length >= 67);
check('casos de la fase 5 presentes', filas.filter((m) => /^P\d+[a-d]? /.test(m[2])).length >= 32);
check('casos de la fase 6 presentes', filas.filter((m) => /^[NRS]\d+[a-d]? /.test(m[2])).length >= 57);
check('casos de la fase 7 presentes', filas.filter((m) => /^[TUV]\d+[a-d]? /.test(m[2])).length >= 53);
check('publicaciones simultáneas presentes', filas.filter((m) => /^Q\d /.test(m[2])).length >= 7);
check('casos simultáneos presentes', filas.filter((m) => /^C\d /.test(m[2])).length >= 13);
check('el guion terminó bien', r.status === 0 && /CUADRA_PRO_POSTGRES_OK/.test(salida),
  `estado=${r.status} ${salida.split('\n').filter((l) => /ERROR/.test(l)).slice(0, 3).join(' | ')}`);
console.log(fallos ? `FALLOS=${fallos}` : `CUADRA_PRO_P0_POSTGRES_OK postgres=${version} casos=${filas.length}`);
process.exit(fallos ? 1 : 0);
