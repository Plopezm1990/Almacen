/**
 * Contrato PGlite de supabase/migrations/20261213120000_pm2_zona_horaria_sin_catalogo_lento.sql
 *
 *   node tests/rediseno/pm2-zona-horaria-pglite-contract.mjs
 *
 * PM-2 de la auditoría del TPV (13/12/2026): el día operativo y la tarifa por horario comprobaban la zona horaria leyendo
 * pg_timezone_names (~460 ms por llamada en QA). La migración usa una tabla de zonas conocidas con respaldo a la
 * comprobación completa. Se parte de la definición VIVA (idéntica en QA y producción) y se fija:
 *   1. El resultado no cambia: mismo día operativo, mismo error con una zona inválida, misma tarifa y mismo respaldo.
 *   2. Las dos funciones ya no leen pg_timezone_names; solo lo hace el respaldo de abc_zona_horaria_valida.
 *   3. Una zona que no está en la tabla pero sí en el servidor sigue siendo válida (respaldo).
 *   4. La migración es idempotente, deja los md5 esperados y, ante una definición inesperada, falla sin tocar nada.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261213120000_pm2_zona_horaria_sin_catalogo_lento.sql'), 'utf8');
const DIR = path.join(raiz, 'docs/rediseno/auditoria-tpv/ensayo-pm2-zona-horaria');
const VIVA_DIA = await readFile(path.join(DIR, 'abc_resolver_operating_day_contexto.prod-y-qa-antes.sql'), 'utf8');
const VIVA_TARIFA = await readFile(path.join(DIR, 'abc_tarifa_horario_vigente.prod-y-qa-antes.sql'), 'utf8');
const MD5 = {
  dia: { antes: '03c8766188b7122c826edf1a3cd42ae2', despues: 'ee991d31587e40cf26c5b50b52615406' },
  tarifa: { antes: 'dc940b3c4a75197462944ece67d09b21', despues: '8ba3974b4c03a6e515aaa67553538b0d' },
};

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

const ANDAMIO = `
  create schema if not exists private;
  create table public.locales (empresa_id text, id text, activo boolean);
  create table private.abc_operating_day_reglas (
    id uuid primary key, empresa_id text, local_id text, timezone_name text, cutoff_time time,
    vigente_desde timestamptz, vigente_hasta timestamptz, version int, motivo text, created_by uuid, created_at timestamptz default now()
  );
  create table public.catalogo_tpv_tarifas_horario (
    id uuid primary key, empresa_id text, local_id text, activo boolean, dias_semana smallint[], hora_inicio time, hora_fin time
  );
  insert into public.locales values ('E','L',true), ('E','M',true);
  insert into private.abc_operating_day_reglas values
    ('00000000-0000-0000-0000-00000000000a','E','L','Europe/Madrid','06:00', '2020-01-01'::timestamptz, null, 1, 'qa', null),
    ('00000000-0000-0000-0000-00000000000b','E','M','Zona/Inventada','06:00', '2020-01-01'::timestamptz, null, 1, 'qa', null);
  insert into public.catalogo_tpv_tarifas_horario values
    ('00000000-0000-0000-0000-0000000000f1','E','L',true, array[1,2,3,4,5,6,7]::smallint[], '00:00', '23:59:59.999'),
    ('00000000-0000-0000-0000-0000000000f2','E','M',true, array[1,2,3,4,5,6,7]::smallint[], '00:00', '23:59:59.999');
`;
const md5 = async (db, firma) => (await db.query(`select md5(pg_get_functiondef('${firma}'::regprocedure)) m`)).rows[0].m;
const FIRMA_DIA = 'private.abc_resolver_operating_day_contexto(text,text,timestamptz)';
const FIRMA_TARIFA = 'private.abc_tarifa_horario_vigente(text,text)';
const INSTANTES = ['2026-12-13 04:59:00+00', '2026-12-13 05:00:00+00', '2026-03-29 04:30:00+00', '2026-10-25 04:30:00+00'];

async function foto(db) {
  const r = {};
  for (const t of INSTANTES) r[t] = (await db.query(`select private.abc_resolver_operating_day_contexto('E','L','${t}'::timestamptz) - 'occurred_at' j`)).rows[0].j;
  try { await db.query(`select private.abc_resolver_operating_day_contexto('E','M',now())`); r.invalida = 'sin error'; } catch (e) { r.invalida = String(e.message).match(/operating_day_\w+/)?.[0] || e.message; }
  r.tarifaL = (await db.query(`select private.abc_tarifa_horario_vigente('E','L') t`)).rows[0].t;
  r.tarifaM = (await db.query(`select private.abc_tarifa_horario_vigente('E','M') t`)).rows[0].t;
  r.tarifaSinRegla = (await db.query(`select private.abc_tarifa_horario_vigente('E','X') t`)).rows[0].t;
  return JSON.stringify(r);
}

const db = new PGlite();
await db.exec(ANDAMIO);
await db.exec(VIVA_DIA);
await db.exec(VIVA_TARIFA);
check('0. las definiciones de partida tienen el md5 vivo de QA y producción',
  (await md5(db, FIRMA_DIA)) === MD5.dia.antes && (await md5(db, FIRMA_TARIFA)) === MD5.tarifa.antes);
const antes = await foto(db);
check('0b. antes: una zona inválida da operating_day_timezone_invalida', JSON.parse(antes).invalida === 'operating_day_timezone_invalida', antes);

await db.exec(MIG);
check('1. la migración deja los md5 esperados', (await md5(db, FIRMA_DIA)) === MD5.dia.despues && (await md5(db, FIRMA_TARIFA)) === MD5.tarifa.despues);
const despues = await foto(db);
check('2. mismo resultado antes y después (día operativo, cambio de hora, zona inválida, tarifas y respaldo)', antes === despues, despues);

const defDia = (await db.query(`select pg_get_functiondef('${FIRMA_DIA}'::regprocedure) d`)).rows[0].d;
const defTarifa = (await db.query(`select pg_get_functiondef('${FIRMA_TARIFA}'::regprocedure) d`)).rows[0].d;
check('3. las dos funciones ya no leen pg_timezone_names', !/pg_timezone_names/.test(defDia) && !/pg_timezone_names/.test(defTarifa));
check('3b. y usan abc_zona_horaria_valida', /private\.abc_zona_horaria_valida\(v_rule\.timezone_name\)/.test(defDia) && /private\.abc_zona_horaria_valida\(v_tz\)/.test(defTarifa));

const n = (await db.query(`select count(*)::int n, (select count(*)::int from pg_timezone_names) t from private.abc_zonas_horarias_conocidas`)).rows[0];
check('4. la tabla tiene todas las zonas del servidor', n.n > 0 && n.n === n.t, JSON.stringify(n));
await db.exec(`delete from private.abc_zonas_horarias_conocidas where nombre='Europe/Madrid'`);
check('5. una zona que falta en la tabla sigue siendo válida (respaldo)', (await db.query(`select private.abc_zona_horaria_valida('Europe/Madrid') v`)).rows[0].v === true);
check('5b. el respaldo no inventa zonas', (await db.query(`select private.abc_zona_horaria_valida('Zona/Inventada') v, private.abc_zona_horaria_valida(null) w`)).rows[0].v === false);
check('5c. con la tabla incompleta, el resultado sigue siendo el mismo', (await foto(db)) === antes);

await db.exec(MIG);
check('6. idempotente: repetirla no cambia nada', (await md5(db, FIRMA_DIA)) === MD5.dia.despues && (await md5(db, FIRMA_TARIFA)) === MD5.tarifa.despues);

const db2 = new PGlite();
await db2.exec(ANDAMIO);
await db2.exec(VIVA_DIA.replace("'operating_day_timezone_invalida'", "'otra_cosa'"));
await db2.exec(VIVA_TARIFA);
let fallo = '';
try { await db2.exec(MIG); } catch (e) { fallo = String(e.message); }
check('7. ante una definición inesperada falla sin tocar nada', /definicion inesperada/.test(fallo) && /pg_timezone_names/.test((await db2.query(`select pg_get_functiondef('${FIRMA_DIA}'::regprocedure) d`)).rows[0].d), fallo);

console.log(fallos ? `PM2_ZONA_HORARIA_PGLITE=FAIL (${fallos})` : 'PM2_ZONA_HORARIA_PGLITE=PASS');
process.exit(fallos ? 1 : 0);
