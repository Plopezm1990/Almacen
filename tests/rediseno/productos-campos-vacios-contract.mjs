/**
 * «Editar producto» no envía campos vacíos que el producto no tenía (auditoría de Productos, 22/12/2026).
 *
 *   node tests/rediseno/productos-campos-vacios-contract.mjs
 *
 * Hallazgo: el formulario carga como "" los campos que el producto no tiene (stock mínimo en piso,
 * código de barras, zona…) y al guardar los añadía a la lista. Con el servidor sin corregir, el
 * «stockMinimoPisoVenta: ""» hacía que se rechazara el guardado; aunque ya no se rechace, son
 * datos que nadie ha escrito.
 *
 * Qué se fija:
 *   1. quitarVaciosNuevosS4(datos, anterior) quita las claves con "" que el producto no tenía
 *      (ausentes o null) y conserva todo lo demás.
 *   2. Vaciar un campo que sí tenía valor se sigue enviando ("" borra el valor).
 *   3. submitEdit la usa, en fuente.js y en su copia de recuperación.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const bundle = await readFile('fuente.js', 'utf8');
const recuperado = await readFile('source-recovery/fuente-recuperado.js', 'utf8');

let fallos = 0;
function caso(nombre, fn) {
  try { fn(); console.log(`[OK]   ${nombre}`); }
  catch (e) { fallos++; console.log(`[FAIL] ${nombre} — ${e && e.message}`); }
}

const ini = bundle.indexOf('function quitarVaciosNuevosS4(');
const quitar = ini < 0 ? null : vm.runInNewContext(`(${bundle.slice(ini, bundle.indexOf('\n}\n', ini) + 2)})`);

caso('1. quita los vacíos que el producto no tenía', () => {
  assert.equal(typeof quitar, 'function', 'falta quitarVaciosNuevosS4');
  const anterior = { id: 'p1', nombre: 'Agua', precioVenta: 0.99, zona: null };
  const datos = { nombre: 'Agua', precioVenta: 1, stockMinimoPisoVenta: '', codigoBarras: '', zona: '', ivaVenta: 10 };
  assert.deepEqual({ ...quitar(datos, anterior) }, { nombre: 'Agua', precioVenta: 1, ivaVenta: 10 });
});

caso('2. vaciar un campo que tenía valor se envía', () => {
  const anterior = { id: 'p1', codigoBarras: '8410000000000', stockMinimoPisoVenta: 3 };
  const datos = { codigoBarras: '', stockMinimoPisoVenta: '' };
  assert.deepEqual({ ...quitar(datos, anterior) }, { codigoBarras: '', stockMinimoPisoVenta: '' });
});

caso('2b. sin producto anterior no se quita nada', () => {
  assert.deepEqual({ ...quitar({ a: '', b: 1 }, null) }, { a: '', b: 1 });
});

caso('3. submitEdit la usa (fuente y recuperación)', () => {
  for (const [nombre, src] of [['fuente.js', bundle], ['fuente-recuperado.js', recuperado]]) {
    assert.match(src, /function quitarVaciosNuevosS4\(/, `${nombre}: falta la función`);
    assert.match(src, /const datosEdicion = (?:\{ \.\.\.)?quitarVaciosNuevosS4\(/, `${nombre}: submitEdit no la usa`);
  }
});

if (fallos) { console.log(`PRODUCTOS_CAMPOS_VACIOS=FAIL (${fallos})`); process.exit(1); }
console.log('PRODUCTOS_CAMPOS_VACIOS=PASS');
