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

assert.match(migration, /estado='ACTIVO'/);
assert.match(migration, /return jsonb_build_object\('activo',false/);
assert.match(migration, /stock_espacio_cubeta_compatibilidad/);
assert.match(migration, /stock_producto_espacios/);
assert.match(migration, /movimiento_stock_id/);
assert.match(migration, /operation_id_conflict/);
assert.match(migration, /stock_insuficiente_espacio/);
assert.match(migration, /movimiento_original_id/);
assert.match(migration, /revoke all on function public\.registrar_venta_stock/);
assert.match(migration, /grant execute on function public\.registrar_venta_stock/);

console.log('ESPACIOS_VENTAS_REVERSOS_CONTRACT=PASS');
