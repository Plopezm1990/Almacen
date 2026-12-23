/**
 * INV-11 en la pantalla (23/12/2026): el coste medio ya no lo calcula el navegador.
 *   1. costesRecepcionINV11 junta el coste de compra por producto (importe ÷ unidades, ponderado si
 *      el producto viene en varias líneas) y descarta las líneas sin coste.
 *   2. aplicarCosteRecepcionServidorINV11 llama a inv11_aplicar_coste_recepcion con la operación,
 *      la empresa, el local y los costes; sin costes no llama; si falla, ok:false con texto claro.
 *   3. procesarRecepcion ya no cambia el coste de un producto existente antes del servidor, y cada
 *      línea resuelta lleva su coste de compra.
 *   4. confirmarRecepcionServidorPM10 aplica el coste solo después de que el servidor confirme la
 *      entrada y guarda en pantalla el coste que devuelve el servidor.
 *
 *   node tests/inventario/inv11-coste-recepcion-ui-runtime.mjs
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

  // 1
  const costes = new Function(`${extraer(src, 'function costesRecepcionINV11(')}; return costesRecepcionINV11;`)();
  assert.deepEqual(costes([
    { productoId: 'HARINA', unidadesEntradas: 10, costoUnitarioINV11: 1.5 },
    { productoId: 'HARINA', unidadesEntradas: 30, costoUnitarioINV11: 0.5 },
    { productoId: 'SAL', unidadesEntradas: 4, costoUnitarioINV11: 0 },
    { productoId: 'AZUCAR', unidadesEntradas: 2, costoUnitarioINV11: 2.123456789 }
  ]), [
    { productoId: 'AZUCAR', costoUnitario: 2.123457 },
    { productoId: 'HARINA', costoUnitario: 0.75 }
  ], `${archivo}: un coste por producto, ponderado, sin líneas a coste 0`);
  assert.deepEqual(costes(null), []);

  // 2
  const aplicar = new Function('costesRecepcionINV11', `${extraer(src, 'async function aplicarCosteRecepcionServidorINV11(')}; return aplicarCosteRecepcionServidorINV11;`)(costes);
  const llamadas = [];
  const cliente = { rpc: async (n, a) => { llamadas.push([n, a]); return { data: { ok: true, productos: [{ productoId: 'HARINA', costoNuevo: 0.5 }] }, error: null }; } };
  const r = await aplicar({ cliente, operationId: 'rec:1', empresaId: 'E1', localId: 'L1', lineasResueltas: [{ productoId: 'HARINA', unidadesEntradas: 10, costoUnitarioINV11: 1.5 }] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.productos, [{ productoId: 'HARINA', costoNuevo: 0.5 }]);
  assert.deepEqual(llamadas, [['inv11_aplicar_coste_recepcion', { p_operation_id: 'rec:1', p_empresa_id: 'E1', p_local_id: 'L1', p_costes: [{ productoId: 'HARINA', costoUnitario: 1.5 }] }]]);
  llamadas.length = 0;
  const vacio = await aplicar({ cliente, operationId: 'rec:1', empresaId: 'E1', localId: 'L1', lineasResueltas: [{ productoId: 'SAL', unidadesEntradas: 4, costoUnitarioINV11: 0 }] });
  assert.equal(vacio.ok, true);
  assert.equal(llamadas.length, 0, `${archivo}: sin costes no llama al servidor`);
  const mal = await aplicar({ cliente: { rpc: async () => ({ data: null, error: { message: 'no_autorizado' } }) }, operationId: 'rec:1', empresaId: 'E1', localId: 'L1', lineasResueltas: [{ productoId: 'HARINA', unidadesEntradas: 1, costoUnitarioINV11: 1 }] });
  assert.equal(mal.ok, false);
  assert.match(mal.error, /coste/i);

  // 3
  const proc = extraer(src, 'function procesarRecepcion(');
  assert.ok(!/costoPonderado/.test(proc), `${archivo}: procesarRecepcion ya no mezcla el coste en el navegador`);
  assert.ok(!/costo:\s*costoUnitario\s*>\s*0/.test(proc), `${archivo}: no cambia el coste del producto existente`);
  assert.equal((proc.match(/costoUnitarioINV11: costoUnitario/g) || []).length, 2, `${archivo}: ambas ramas guardan el coste de compra en la línea`);

  // 4
  const conf = extraer(src, 'async function confirmarRecepcionServidorPM10(');
  const iEntrada = conf.indexOf('"registrar_entrada_stock"');
  const iCoste = conf.indexOf('aplicarCosteRecepcionServidorINV11(');
  assert.ok(iEntrada > 0 && iCoste > iEntrada, `${archivo}: el coste se aplica después de confirmar la entrada`);
  assert.ok(/costoNuevo/.test(conf) && /setProductos\(/.test(conf), `${archivo}: guarda el coste devuelto por el servidor`);
  assert.ok(/avisoCoste/.test(conf), `${archivo}: si el coste falla, la entrada sigue confirmada y se avisa`);

  // 5. el aviso llega a la persona: albarán (resumen de la entrada) y pedido recibido sin albarán
  const alb = extraer(src, 'async function confirmarAlbaran(');
  assert.ok(/salidaPM11\.avisoCoste = recepcionServidorPM10\.avisoCoste/.test(alb), `${archivo}: confirmarAlbaran devuelve el aviso`);
  assert.ok(/registrarAuditoria\("Coste medio sin actualizar"/.test(alb), `${archivo}: queda en la auditoría`);
  const ped = extraer(src, 'async function recibirPedido(');
  assert.ok(/avisoCoste: servidor\.avisoCoste/.test(ped), `${archivo}: recibirPedido devuelve el aviso`);
  assert.ok(src.includes('resultado?.avisoCoste ? `${resultado.avisoCoste} ` : ""'), `${archivo}: la pantalla del albarán lo muestra`);
  assert.ok(src.includes('[pe2.id]: resultado.avisoCoste || ""'), `${archivo}: la pantalla de pedidos lo muestra`);
}
console.log('INV11_UI_RUNTIME=PASS');
