/**
 * INV-20 (23/12/2026): las fechas y horas de los movimientos de inventario se muestran en la hora
 * de España (Europe/Madrid), no en la hora mundial (UTC) que guarda el servidor.
 *   1. fechaHoraLocalINV20 convierte la marca del servidor a fecha y hora de Madrid: invierno (+1),
 *      verano (+2), cambio de día pasada la medianoche y los dos cambios de hora del año.
 *   2. Acepta el formato de Postgres (microsegundos y +00:00) y devuelve null si no hay fecha válida.
 *   3. sincronizarStockPm07 usa esa conversión para la fecha y la hora de cada movimiento y ya no
 *      recorta el texto del servidor.
 *
 *   node tests/inventario/inv20-hora-local-ui-runtime.mjs
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fuenteConMotorINV31 } from '../helpers/motor-stock-inv31.mjs'; // INV-31: el motor de stock vive en su propio archivo

function extraer(src, firma) {
  const i = src.indexOf(firma);
  assert.ok(i >= 0, `no se encuentra ${firma}`);
  const p = src.indexOf('{', src.indexOf(')', i));
  let n = 0;
  for (let j = p; j < src.length; j++) {
    if (src[j] === '{') n++;
    else if (src[j] === '}' && --n === 0) return src.slice(i, j + 1);
  }
  throw new Error('sin cierre ' + firma);
}

for (const archivo of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = fuenteConMotorINV31(fs.readFileSync(archivo, 'utf8'));
  const fn = new Function(`${extraer(src, 'function fechaHoraLocalINV20(')}; return fechaHoraLocalINV20;`)();

  // 1
  assert.deepEqual(fn('2026-12-23T23:30:00Z'), { fecha: '2026-12-24', hora: '00:30' }, `${archivo}: invierno, pasada la medianoche`);
  assert.deepEqual(fn('2026-12-23T10:05:00Z'), { fecha: '2026-12-23', hora: '11:05' }, `${archivo}: invierno`);
  assert.deepEqual(fn('2026-07-01T22:30:00Z'), { fecha: '2026-07-02', hora: '00:30' }, `${archivo}: verano`);
  assert.deepEqual(fn('2026-03-29T00:59:00Z'), { fecha: '2026-03-29', hora: '01:59' }, `${archivo}: antes del cambio de marzo`);
  assert.deepEqual(fn('2026-03-29T01:00:00Z'), { fecha: '2026-03-29', hora: '03:00' }, `${archivo}: después del cambio de marzo`);
  assert.deepEqual(fn('2026-10-25T00:30:00Z'), { fecha: '2026-10-25', hora: '02:30' }, `${archivo}: antes del cambio de octubre`);
  assert.deepEqual(fn('2026-10-25T01:30:00Z'), { fecha: '2026-10-25', hora: '02:30' }, `${archivo}: después del cambio de octubre`);
  assert.deepEqual(fn('2026-12-31T23:00:00Z'), { fecha: '2027-01-01', hora: '00:00' }, `${archivo}: cambio de año`);

  // 2
  assert.deepEqual(fn('2026-12-23 23:30:00.123456+00:00'), { fecha: '2026-12-24', hora: '00:30' }, `${archivo}: formato de Postgres`);
  assert.deepEqual(fn('2026-12-23T23:30:00.123456+00:00'), { fecha: '2026-12-24', hora: '00:30' }, `${archivo}: formato de la API`);
  for (const malo of [null, undefined, '', 'no es fecha']) assert.equal(fn(malo), null, `${archivo}: ${malo}`);

  // 3
  const sync = extraer(src, 'async function sincronizarStockPm07(');
  assert.ok(!/created_at \|\| ""\)\.slice\(0, 10\)/.test(sync), `${archivo}: la fecha del recuento ya no recorta el texto del servidor`);
  assert.ok(!/creado\.slice\((0, 10|11, 16)\)/.test(sync), `${archivo}: fecha y hora del movimiento ya no recortan el texto del servidor`);
  assert.ok((sync.match(/fechaHoraLocalINV20\(/g) || []).length >= 2, `${archivo}: los dos caminos usan la hora local`);
}
console.log('INV-20 hora local: PASS');
