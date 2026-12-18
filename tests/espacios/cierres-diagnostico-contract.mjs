import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261218220000_espacios_locales_cierres_diagnostico.sql'), 'utf8');
assert.match(sql, /create or replace function public\.abc_consultar_estado_stock_cierre/);
assert.match(sql, /STOCK_CIERRE_DIAGNOSTICO_V1/);
assert.match(sql, /alcance/);
assert.match(sql, /discrepancias/);
assert.match(sql, /movimientosSinProyeccion/);
assert.match(sql, /no modifica caja ni existencias/);
assert.match(sql, /pm12_conteo_cierres/);
assert.match(sql, /stock_espacio_operacion_detalle/);
assert.match(sql, /revoke all on function public\.abc_consultar_estado_stock_cierre/);
assert.match(sql, /grant execute on function public\.abc_consultar_estado_stock_cierre/);
console.log('ESPACIOS_CIERRES_DIAGNOSTICO_CONTRACT=PASS');
