/**
 * INV-18 (23/12/2026): si falta el coste de un producto no se muestra «€0,00» ni se ponen a 0 sus salidas.
 *   1. costeConocidoINV18, resumenValorINV18, textoValorINV18 y notaSinCosteINV18: un coste ausente,
 *      vacío, cero o negativo es «sin coste»; el valor solo suma lo que tiene coste y cuenta lo que falta.
 *   2. Clasificación ABC (código real de la pantalla): con un catálogo sin costes las salidas de 12 meses
 *      siguen siendo las reales (antes se ponían a 0) y cada producto lleva la marca sinCoste.
 *   3. Saldo de almacén: la columna Costo e Importe dicen «Sin coste», la tarjeta de valor avisa y el
 *      texto que se comparte también.
 *   4. Panel principal y «Reportes y rotación»: el valor del inventario usa textoValorINV18 y la nota.
 *
 *   node tests/inventario/inv18-sin-coste-ui-runtime.mjs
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

const eur = (v) => `€${Number(v).toFixed(2).replace('.', ',')}`;

for (const archivo of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = fs.readFileSync(archivo, 'utf8');
  const base = ['function costeConocidoINV18(', 'function resumenValorINV18(', 'function textoValorINV18(', 'function notaSinCosteINV18('].map((f) => extraer(src, f)).join('\n');
  const h = new Function(`${base}; return { costeConocidoINV18, resumenValorINV18, textoValorINV18, notaSinCosteINV18 };`)();

  // 1
  for (const c of [undefined, null, '', 0, '0', -2, 'abc']) assert.equal(h.costeConocidoINV18({ costo: c }), null, `${archivo}: coste ${c}`);
  assert.equal(h.costeConocidoINV18({ costo: '1.5' }), 1.5);
  const r = h.resumenValorINV18([{ stock: 10, costo: 2 }, { stock: 5 }, { stock: 0 }, { stock: 3, costo: 0 }]);
  assert.deepEqual(r, { valor: 20, sinCoste: 2 }, `${archivo}: solo cuentan los que tienen stock`);
  assert.equal(h.textoValorINV18(0, 3, eur), 'Sin coste', `${archivo}: nunca 0 € si falta el coste`);
  assert.equal(h.textoValorINV18(20, 2, eur), '€20,00');
  assert.equal(h.textoValorINV18(0, 0, eur), '€0,00', `${archivo}: sin stock, el 0 es real`);
  assert.equal(h.notaSinCosteINV18(0), null);
  assert.equal(h.notaSinCosteINV18(1), '1 producto con stock no tiene coste: no suma en el valor');
  assert.equal(h.notaSinCosteINV18(15), '15 productos con stock no tienen coste: no suman en el valor');

  // 2
  const ini = src.indexOf('const analisisABC = (0, import_react4.useMemo)(() => {');
  assert.ok(ini > 0);
  const fin = src.indexOf('}, [productos, movimientos, resumenConsumoINV17]);', ini);
  const cuerpo = src.slice(src.indexOf('{', ini + 40) + 1, fin);
  // Las reglas de qué es consumo tienen su propia prueba (PM-09); aquí basta con contar las ventas.
  const apoyo = `function aporteConsumoInventarioPM09(m) { return m.tipo === 'VENTA' ? Math.abs(m.cantidad) : 0; }\n${extraer(src, 'function consumoProductoINV17(')}`;
  const abc = new Function('productos', 'movimientos', 'resumenConsumoINV17', 'esUtillaje', `${base}\n${apoyo}\n${cuerpo}`);
  const hoy = new Date().toISOString().slice(0, 10);
  const productos = [{ id: 'A', nombre: 'A', stock: 10 }, { id: 'B', nombre: 'B', stock: 4 }];
  const movimientos = [
    { productoId: 'A', tipo: 'VENTA', cantidad: -7, fecha: hoy },
    { productoId: 'B', tipo: 'VENTA', cantidad: -2, fecha: hoy }
  ];
  const res = abc(productos, movimientos, null, () => false);
  assert.equal(res.detalle.A.unidades, 7, `${archivo}: sin costes, las salidas de A no se ponen a 0`);
  assert.equal(res.detalle.B.unidades, 2, `${archivo}: sin costes, las salidas de B no se ponen a 0`);
  assert.equal(res.detalle.A.sinCoste, true);
  const res2 = abc([{ id: 'A', stock: 10, costo: 1 }, { id: 'B', stock: 4 }], movimientos, null, () => false);
  assert.equal(res2.detalle.A.sinCoste, false);
  assert.equal(res2.detalle.B.sinCoste, true);
  assert.equal(res2.detalle.B.unidades, 2);
  assert.ok(src.includes('}, [productosDelLocalActivo, movimientosDelLocalActivo, resumenConsumoINV17]);'));
  assert.ok(!src.includes('detalle[p22.id] = { valor: 0, unidades: 0, rotacion: null };'), `${archivo}: ninguna de las dos copias pone a 0 las unidades`);

  // 3
  const saldo = extraer(src, 'function SaldoAlmacen(');
  assert.ok(!saldo.includes('"\\u20AC", fmt(p22.costo)'), `${archivo}: la columna Costo no pinta €0,00`);
  assert.ok(!saldo.includes('"\\u20AC", fmt(importe)'), `${archivo}: la columna Importe no pinta €0,00`);
  assert.ok(/costeConocidoINV18\(p22\) === null \? "Sin coste"/.test(saldo), `${archivo}: «Sin coste» en la fila`);
  assert.ok(saldo.includes('resumenValorINV18(productosVista)') && saldo.includes('notaSinCosteINV18('), `${archivo}: la tarjeta avisa`);
  assert.ok(/sin coste/.test(extraer(saldo, 'function textoSaldo(')), `${archivo}: el texto compartido dice «sin coste»`);

  // 4
  const dash = extraer(src, 'function Dashboard(');
  assert.ok(/valor: textoValorINV18\(valorInventario/.test(dash), `${archivo}: panel principal`);
  const rep = extraer(src, 'function Reportes(');
  assert.ok(/textoValorINV18\(valorInventario, sinCosteInventario, eurH59\)/.test(rep), `${archivo}: Reportes`);
  assert.ok(/sinCosteInventario: resumenValorINV18\(/.test(src), `${archivo}: Reportes recibe el contador`);
}
console.log('INV-18 sin coste: PASS');
