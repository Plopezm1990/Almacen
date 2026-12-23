import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fuenteConMotorINV31 } from '../helpers/motor-stock-inv31.mjs'; // INV-31: el motor de stock vive en su propio archivo

const migration = fs.readFileSync(
  new URL('../../supabase/migrations/20261029210000_abc_d09_d11_economic_snapshot.sql', import.meta.url),
  'utf8'
);
const fuente = fuenteConMotorINV31(fs.readFileSync(new URL('../../fuente.js', import.meta.url), 'utf8'));

assert.match(migration, /'ingresoUnitario',coalesce\(p_linea\.precio_unitario,0\)/);
assert.match(migration, /'ivaVentaAplicado',v_iva/);
assert.match(migration, /'importeLinea',coalesce\(p_linea\.total,0\)/);
assert.match(fuente, /ingresoUnitario: Number\.isFinite\(precioEnDatos\) \? precioEnDatos : 0/);
assert.match(fuente, /ivaVentaAplicado: Number\.isFinite\(ivaEnDatos\) \? ivaEnDatos : 0/);
assert.match(fuente, /from\("pedido_lineas"\)\.select\("id,(?:pedido_id,)?precio_unitario,base,impuestos,total,snapshot_comercial"\)/);
assert.match(fuente, /lineaEconomicaPorId/);

console.log('D09 economic snapshot contract: OK');
