/**
 * INV-19 (23/12/2026): las mermas de cocina (MERMA_COMANDA) suman en el informe de Mermas.
 *   1. esMermaInformeINV19 incluye la merma de almacén y la de cocina, y nada más.
 *   2. La merma de cocina llega del servidor con cantidad 0 (la unidad ya salió con la venta) y la
 *      cantidad real en cantidadFisica: cantidadMermaINV19 usa la real.
 *   3. Valor: con el coste del movimiento o, si falta, el del producto; sin ninguno, null («Sin coste»).
 *   4. Origen y clave: «Cocina» o el motivo de la merma de almacén.
 *   5. Pantalla Mermas (código real del filtro y de los totales): una merma de cada tipo suma en el
 *      informe, con su origen.
 *
 *   node tests/inventario/inv19-mermas-cocina-ui-runtime.mjs
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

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
  const src = fs.readFileSync(archivo, 'utf8');
  const piezas = ['function esMovimientoNuevo(', 'function esMerma(', 'function costeConocidoINV18(',
    'function esMermaInformeINV19(', 'function origenMermaINV19(', 'function claveMermaINV19(',
    'function cantidadMermaINV19(', 'function valorMermaINV19(', 'function resumenMermasINV19('].map((f) => extraer(src, f)).join('\n');
  const h = new Function(`const MOTIVOS_MERMA_ANTIGUOS = new Set(["Merma", "Autoconsumo", "Rotura"]);\n${piezas}\nreturn { esMermaInformeINV19, origenMermaINV19, claveMermaINV19, cantidadMermaINV19, valorMermaINV19, resumenMermasINV19 };`)();

  const almacen = { id: 'm1', operationId: 'op1', tipo: 'MERMA', motivo: 'Caducidad', productoId: 'LECHE', cantidad: -2, costoUnitario: 1.5, fecha: '2026-12-10' };
  const cocina = { id: 'm2', operationId: 'op2', tipo: 'MERMA_COMANDA', motivo: 'Se quemó', productoId: 'PAN', cantidad: 0, cantidadFisica: 3, costoUnitario: 0, fecha: '2026-12-11' };
  const venta = { id: 'm3', operationId: 'op3', tipo: 'VENTA', productoId: 'PAN', cantidad: -1, fecha: '2026-12-11' };

  // 1
  assert.equal(h.esMermaInformeINV19(almacen), true);
  assert.equal(h.esMermaInformeINV19(cocina), true, `${archivo}: la merma de cocina entra en el informe`);
  assert.equal(h.esMermaInformeINV19(venta), false);
  assert.equal(h.esMermaInformeINV19(null), false);

  // 2
  assert.equal(h.cantidadMermaINV19(almacen), 2);
  assert.equal(h.cantidadMermaINV19(cocina), 3, `${archivo}: cantidad real de la merma de cocina`);

  // 3
  assert.equal(h.valorMermaINV19(almacen, { costo: 9 }), 3, 'el coste del movimiento manda');
  assert.equal(h.valorMermaINV19(cocina, { costo: 0.5 }), 1.5, `${archivo}: la merma de cocina se valora al coste del producto`);
  assert.equal(h.valorMermaINV19(cocina, {}), null, `${archivo}: sin coste, null y no 0 €`);
  assert.equal(h.valorMermaINV19(cocina, undefined), null);

  // 4
  assert.equal(h.origenMermaINV19(cocina), 'Cocina');
  assert.equal(h.origenMermaINV19(almacen), 'Almacén');
  assert.equal(h.claveMermaINV19(cocina), 'Cocina');
  assert.equal(h.claveMermaINV19(almacen), 'Caducidad');
  assert.equal(h.claveMermaINV19({ tipo: 'MERMA' }), 'Sin especificar');

  // 5
  const productos = { LECHE: { costo: 1.5 }, PAN: { costo: 0.5 } };
  const r = h.resumenMermasINV19([almacen, cocina, venta], (id) => productos[id], { desde: '2026-12-01', hasta: '2026-12-31', filtro: 'todos' });
  assert.equal(r.registros.length, 2, `${archivo}: una de cada tipo`);
  assert.equal(r.valorTotal, 4.5, `${archivo}: la merma de cocina suma en el total`);
  assert.equal(r.sinCoste, 0);
  assert.deepEqual(r.porMotivo, [['Caducidad', 3], ['Cocina', 1.5]]);
  assert.equal(h.resumenMermasINV19([almacen, cocina], (id) => productos[id], { desde: '2026-12-01', hasta: '2026-12-31', filtro: 'Cocina' }).registros.length, 1);
  const sin = h.resumenMermasINV19([cocina], () => ({}), { desde: '2026-12-01', hasta: '2026-12-31', filtro: 'todos' });
  assert.equal(sin.valorTotal, 0);
  assert.equal(sin.sinCoste, 1, `${archivo}: cuenta la merma sin coste`);

  const pantalla = extraer(src, 'function Mermas(');
  assert.ok(pantalla.includes('resumenMermasINV19(movimientos'), `${archivo}: la pantalla usa el resumen`);
  assert.ok(pantalla.includes('origenMermaINV19(m22)'), `${archivo}: cada fila dice su origen`);
  assert.ok(!pantalla.includes('esMerma(m22) && m22.fecha >= desde'), `${archivo}: ya no filtra solo la merma de almacén`);
}
console.log('INV-19 mermas de cocina: PASS');
