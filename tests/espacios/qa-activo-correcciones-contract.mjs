/**
 * Contrato de dos correcciones halladas en la prueba autenticada de QA-A2 con el local en ACTIVO
 * (21/12/2026):
 *
 *   supabase/migrations/20261221150000_espacios_locales_pm12_cierre_hora_utc.sql
 *     pm12_cerrar_conteo guardaba cerradoEn como «…+00:00». El identificador del ajuste
 *     (pm12-ajuste-conteo:<id>:<cerradoEn>) llevaba «+» y pm08_validar_operation_id lo rechazaba:
 *     aplicar los ajustes de un conteo cerrado fallaba siempre con operation_id_invalido.
 *
 *   supabase/migrations/20261221160000_espacios_locales_traspaso_resultado_confirmado.sql
 *     trasladar_stock_espacio no rellenaba resultado_confirmado y el diagnóstico del cierre de caja
 *     contaba cada traspaso como «operación espacial incompleta».
 *
 *   node tests/espacios/qa-activo-correcciones-contract.mjs
 *
 * Qué se fija:
 *   1. Cada migración es el cuerpo de 20261218260000 con solo las líneas previstas.
 *   2. El formato nuevo de cerradoEn (ejecutado en PGlite) es el de Date.toISOString() y, dentro del
 *      identificador del ajuste y del de cancelación, lo acepta private.pm08_validar_operation_id (la
 *      función real, cargada desde su migración); el formato anterior lo rechazaba.
 *   3. Permisos: solo authenticated puede ejecutar las dos funciones.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const leer = (rel) => readFile(path.join(raiz, rel), 'utf8');
const BASE = await leer('supabase/migrations/20261218260000_espacios_locales_pm12_permisos_cargos.sql');
const CIERRE = await leer('supabase/migrations/20261221150000_espacios_locales_pm12_cierre_hora_utc.sql');
const TRASPASO = await leer('supabase/migrations/20261221160000_espacios_locales_traspaso_resultado_confirmado.sql');
const PM08 = await leer('supabase/migrations/20260904204500_pm08_caja_devolucion_indivisible.sql');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

function cuerpo(sql, firma) {
  const ini = sql.indexOf(`create or replace function ${firma}(`);
  if (ini < 0) return null;
  const a = sql.indexOf('\nas $$\n', ini);
  const e = sql.indexOf('\n$$;', a);
  return sql.slice(a + 7, e).split('\n');
}
function diferencias(antes, despues) {
  // Líneas añadidas y quitadas (multiconjunto), suficiente para cambios pequeños sin reordenar.
  const cuenta = new Map();
  for (const l of antes) cuenta.set(l, (cuenta.get(l) || 0) + 1);
  const anadidas = [];
  for (const l of despues) {
    const n = cuenta.get(l) || 0;
    if (n > 0) cuenta.set(l, n - 1); else anadidas.push(l);
  }
  const quitadas = [];
  for (const [l, n] of cuenta) for (let i = 0; i < n; i++) quitadas.push(l);
  return { anadidas, quitadas };
}

// 1a. pm12_cerrar_conteo: solo la hora de cierre en texto UTC.
{
  const b = cuerpo(BASE, 'public.pm12_cerrar_conteo');
  const m = cuerpo(CIERRE, 'public.pm12_cerrar_conteo');
  check('cierre: hay cuerpo base y nuevo', !!b && !!m);
  const { anadidas, quitadas } = diferencias(b, m);
  const anadidasCodigo = anadidas.filter((l) => !/^\s*--/.test(l));
  check('cierre: se declara v_cerrado_txt', anadidasCodigo.includes('  v_cerrado_txt text;'));
  check('cierre: v_cerrado_txt en UTC con milisegundos y Z',
    anadidasCodigo.includes(`  v_cerrado_txt:=to_char(v_cerrado_en at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');`));
  check('cierre: solo cambian las dos líneas que construyen el documento',
    quitadas.length === 2 && quitadas.every((l) => l.includes("'cerradoEn',v_cerrado_en")) &&
    anadidasCodigo.length === 4 && anadidasCodigo.filter((l) => l.includes("'cerradoEn',v_cerrado_txt")).length === 2,
    JSON.stringify({ quitadas: quitadas.length, anadidas: anadidasCodigo.length }));
  check('cierre: la columna y la auditoría siguen con el timestamptz',
    m.some((l) => l.includes('values(p_empresa_id,p_local_id,v_id,v_conteo,v_empleado.id,v_empleado.nombre,auth.uid(),v_cerrado_en)')) &&
    m.some((l) => l.includes("'cerradoEn',v_cerrado_en,'estado'")));
  check('cierre: permisos', /revoke all on function public\.pm12_cerrar_conteo\(text,text,jsonb\) from public,anon;/.test(CIERRE) &&
    /grant execute on function public\.pm12_cerrar_conteo\(text,text,jsonb\) to authenticated;/.test(CIERRE));
}

// 1b. trasladar_stock_espacio: solo la anotación del resultado.
{
  const b = cuerpo(BASE, 'public.trasladar_stock_espacio');
  const m = cuerpo(TRASPASO, 'public.trasladar_stock_espacio');
  check('traspaso: hay cuerpo base y nuevo', !!b && !!m);
  const { anadidas, quitadas } = diferencias(b, m);
  const codigo = anadidas.filter((l) => !/^\s*--/.test(l)).join('\n');
  check('traspaso: no se quita nada', quitadas.length === 0, String(quitadas.length));
  check('traspaso: se añade solo el update de resultado_confirmado',
    /^  update public\.stock_espacio_operacion_detalle\n     set resultado_confirmado=jsonb_set\(/.test(codigo) &&
    /where operation_id=p_operation_id;$/.test(codigo) && (codigo.match(/update /g) || []).length === 1, codigo.slice(0, 120));
  const iUpd = m.findIndex((l) => l.startsWith('  update public.stock_espacio_operacion_detalle'));
  const iRet = m.findIndex((l) => l.startsWith("  return jsonb_build_object('ok',true,'replayed',false"));
  const iDest = m.findIndex((l) => l === '  returning * into v_destino;');
  check('traspaso: la anotación va tras el último movimiento y antes de la respuesta', iDest < iUpd && iUpd < iRet && iDest > 0);
  check('traspaso: la respuesta de repetición no escribe', !m.slice(0, iDest).some((l) => l.includes('resultado_confirmado')));
  check('traspaso: no toca registrar_movimiento_stock_espacio (desactivada)',
    !/create or replace function public\.registrar_movimiento_stock_espacio/.test(TRASPASO));
  check('traspaso: permisos',
    /revoke all on function public\.trasladar_stock_espacio\(text,text,text,text,text,text,numeric,text,jsonb\) from public,anon;/.test(TRASPASO) &&
    /grant execute on function public\.trasladar_stock_espacio\(text,text,text,text,text,text,numeric,text,jsonb\) to authenticated;/.test(TRASPASO));
}

// 2. Formato de la hora de cierre ejecutado en Postgres y validado con private.pm08_validar_operation_id real.
{
  const m = PM08.match(/create or replace function private\.pm08_validar_operation_id\(p_operation_id text\)[\s\S]*?\n\$\$;/);
  check('pm08: función localizada en su migración', !!m);
  const db = new PGlite();
  await db.exec('create schema private;\n' + m[0]);
  const valido = async (id) => {
    try { await db.query('select private.pm08_validar_operation_id($1)', [id]); return true; }
    catch (e) { if (/operation_id_invalido/.test(String(e.message))) return false; throw e; }
  };
  const filas = (await db.query(`
    select to_char(t at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') nuevo, to_jsonb(t)#>>'{}' antiguo
      from (values (timestamptz '2026-12-21 02:14:21.849+00'), (timestamptz '2026-12-21 03:14:21+01'),
                   (timestamptz '2026-06-30 23:59:59.5+02')) v(t)`)).rows;
  const esperados = ['2026-12-21T02:14:21.849Z', '2026-12-21T02:14:21.000Z', '2026-06-30T21:59:59.500Z'];
  check('formato: igual que Date.toISOString()', filas.every((f, i) => f.nuevo === esperados[i] && new Date(f.nuevo).toISOString() === f.nuevo),
    filas.map((f) => f.nuevo).join(', '));
  const id = 'claude-conteo-1797819476465';
  let nuevosOk = true; let antiguosRechazados = true;
  for (const f of filas) {
    nuevosOk = nuevosOk && await valido(`pm12-ajuste-conteo:${id}:${f.nuevo}`) && await valido(`pm12-cancelar-conteo:${id}:${f.nuevo}`);
    antiguosRechazados = antiguosRechazados && f.antiguo.includes('+') && !(await valido(`pm12-ajuste-conteo:${id}:${f.antiguo}`));
  }
  check('formato nuevo: pm08 acepta el identificador del ajuste y el de cancelación', nuevosOk);
  check('formato antiguo: contenía «+» y pm08 lo rechazaba con operation_id_invalido', antiguosRechazados,
    filas.map((f) => f.antiguo).join(', '));
  await db.close();
}

if (fallos) {
  console.log(`ESPACIOS_QA_ACTIVO_CORRECCIONES_CONTRACT=FAIL (${fallos})`);
  process.exit(1);
}
console.log('ESPACIOS_QA_ACTIVO_CORRECCIONES_CONTRACT=PASS');
