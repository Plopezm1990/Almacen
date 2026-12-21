import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const repo = process.cwd();
const migration = readFileSync(
  join(repo, 'supabase/migrations/20261218210000_espacios_locales_ventas_reversos.sql'),
  'utf8',
);

for (const name of [
  'private.pm12_registrar_venta_espacial',
  'private.pm12_revertir_venta_espacial',
  'public.registrar_venta_stock',
  'public.registrar_venta_stock_carrito',
  'public.revertir_venta_stock',
  'public.revertir_venta_stock_carrito',
]) {
  assert.match(migration, new RegExp(`create or replace function ${name.replace('.', '\\.')}`));
}

assert.match(migration, /v_estado<>'ACTIVO'/);
assert.match(migration, /return jsonb_build_object\('activo',false/);
assert.match(migration, /stock_espacio_cubeta_compatibilidad/);
assert.match(migration, /stock_producto_espacios/);
assert.match(migration, /movimiento_stock_id/);
assert.match(migration, /operation_id_conflict/);
assert.match(migration, /stock_insuficiente_espacio/);
assert.match(migration, /movimiento_original_id/);
assert.match(migration, /stock_espacio_pausado/);
assert.match(migration, /stock_espacio_reconciliacion_requerida/);
assert.match(migration, /abc_stock_revertir_linea/);
assert.match(migration, /devolucion_venta_espacial_no_soportada/);
assert.match(migration, /hashtextextended\(format\('%s:%s:%s'/);
assert.match(migration, /revoke all on function public\.registrar_venta_stock/);
assert.match(migration, /grant execute on function public\.registrar_venta_stock/);

const refuerzo = readFileSync(
  join(repo, 'supabase/migrations/20261221130000_espacios_locales_revertir_venta_refuerzo_b3.sql'),
  'utf8',
);
assert.match(refuerzo, /create or replace function public\.revertir_venta_stock\(/);
assert.match(refuerzo, /op\.ref_operation_id=p_venta_operation_id/);
assert.match(refuerzo, /raise exception 'reverso_incompleto'/);
assert.match(refuerzo, /\^-\?\[0-9\]\+\(\[\.\]\[0-9\]\+\)\?\$/);
assert.match(refuerzo, /pm12_revertir_venta_espacial/);
assert.match(refuerzo, /stock_espacio|movimiento_original_id/);
assert.match(refuerzo, /revoke all on function public\.revertir_venta_stock\(text,text,text\) from public,anon/);
assert.match(refuerzo, /grant execute on function public\.revertir_venta_stock\(text,text,text\) to authenticated/);

console.log('ESPACIOS_VENTAS_REVERSOS_CONTRACT=PASS');
