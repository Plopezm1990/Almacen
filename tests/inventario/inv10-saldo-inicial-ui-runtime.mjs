/**
 * INV-10 en la pantalla (23/12/2026): el movimiento SALDO_INICIAL del servidor explica el stock,
 * pero no es una entrada ni una salida de mercancía.
 *   1. En el Kardex se llama «Saldo inicial» (y la producción, «Producción»).
 *   2. esEntrada / esSalida no lo cuentan: no infla las entradas de 30 días ni, si la apertura
 *      corrige hacia abajo, el consumo, la rotación o las sugerencias de compra.
 *   3. cantidadConSigno sí lo cuenta, para que el saldo del Kardex cuadre sin fila «sin movimiento».
 *
 *   node tests/inventario/inv10-saldo-inicial-ui-runtime.mjs
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

function extraer(src, firma) {
  const i = src.indexOf(firma);
  assert.ok(i >= 0, `no se encuentra ${firma}`);
  let p = src.indexOf('{', i), n = 0;
  for (let j = p; j < src.length; j++) {
    if (src[j] === '{') n++;
    else if (src[j] === '}' && --n === 0) return src.slice(i, j + 1);
  }
  throw new Error('sin cierre ' + firma);
}

for (const archivo of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = fs.readFileSync(archivo, 'utf8');
  const f = new Function(`${['function esMovimientoNuevo(', 'function esSalida(', 'function esEntrada(', 'function cantidadConSigno(', 'function motivoKardexV6(', 'function kardexFilasD5('].map((x) => extraer(src, x)).join('\n')}
    return { esSalida, esEntrada, cantidadConSigno, motivoKardexV6, kardexFilasD5 };`)();

  assert.equal(f.motivoKardexV6({ tipo: 'SALDO_INICIAL', motivo: 'SALDO_INICIAL' }), 'Saldo inicial', `${archivo}: nombre en el Kardex`);
  assert.equal(f.motivoKardexV6({ motivo: 'PRODUCCION' }), 'Producción', `${archivo}: nombre de la producción`);

  const alta = { operationId: 'saldo_inicial:x', tipo: 'SALDO_INICIAL', cantidad: 6 };
  const bajada = { operationId: 'apertura:y', tipo: 'SALDO_INICIAL', cantidad: -3 };
  assert.equal(f.esEntrada(alta), false, `${archivo}: el saldo inicial no es una entrada`);
  assert.equal(f.esSalida(bajada), false, `${archivo}: una apertura negativa no es una salida`);
  assert.equal(f.esEntrada({ operationId: 'r', tipo: 'RECEPCION', cantidad: 2 }), true, `${archivo}: la recepción sigue siendo entrada`);
  assert.equal(f.esSalida({ operationId: 'v', tipo: 'VENTA', cantidad: -1 }), true, `${archivo}: la venta sigue siendo salida`);
  assert.equal(f.cantidadConSigno(bajada), -3, `${archivo}: el Kardex sí usa su cantidad`);

  const filas = f.kardexFilasD5([alta, { operationId: 'v', tipo: 'VENTA', cantidad: -1 }], 5);
  assert.equal(filas.length, 2, `${archivo}: sin fila «Saldo inicial (sin movimiento registrado)»`);
  assert.equal(filas[1].saldo, 5, `${archivo}: el saldo cuadra`);
  console.log(`OK ${archivo}`);
}
console.log('inv10-saldo-inicial-ui-runtime: OK');
