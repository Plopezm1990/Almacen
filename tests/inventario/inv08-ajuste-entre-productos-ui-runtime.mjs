/**
 * INV-08 en la pantalla (23/12/2026): el «Ajuste entre productos» se hace en el servidor.
 *   1. Con servidor: ajustarProductoPorOtro espera a inv08_ajustar_entre_productos y no mueve el stock
 *      local; el gasto por la diferencia se crea solo después, con la diferencia del servidor y una
 *      identidad ligada a la operación.
 *   2. Si el servidor falla, no se crea ningún gasto ni se mueve nada, y se explica por qué.
 *   3. Sin coste en alguno de los productos: no se crea gasto y se avisa.
 *   4. Sin servidor (modo local de un solo equipo) sigue como antes.
 *   5. ajustarEntreProductosServidorINV08 llama a la función con los argumentos correctos y
 *      resincroniza el stock; la pantalla espera (await) el resultado.
 *
 *   node tests/inventario/inv08-ajuste-entre-productos-ui-runtime.mjs
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import '../helpers/ap3a-formatos-global.mjs'; // 3A: funciones comunes de nombres, dinero, fechas y plurales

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
  const ajustar = extraer(src, 'async function ajustarProductoPorOtro(');
  const fabricar = new Function('validarContextoEscrituraPM10', 'uid', 'todayISO', 'fmt', 'window', 'aplicarMovimientoStock', 'productos', 'productoEsDelLocalActivo', 'almacenCongelado', 'addGasto', 'registrarAuditoria', 'localActivoId', 'locales', 'ajustarServidor',
    `${ajustar}; return ajustarProductoPorOtro;`);

  function montar({ nube = true, respuesta = { ok: true, replayed: false, valorSale: 4, valorEntra: 2, diferencia: -2, costesCompletos: true } } = {}) {
    const st = { movLocales: [], gastos: [], llamadas: [], auditoria: [] };
    const productos = [
      { id: 'HARINA', nombre: 'Harina', localId: 'L1', stock: 7, costo: 0.8 },
      { id: 'AGUA', nombre: 'Agua', localId: 'L1', stock: 0, costo: 0.2 }
    ];
    let n = 0;
    const fn = fabricar(() => ({ ok: true }), () => `U${++n}`, () => '2026-12-23', (x) => String(x), { __nubeActiva: nube },
      (m) => { st.movLocales.push(m); return { ok: true }; }, productos, () => true, false,
      (g) => { st.gastos.push(g); return { ok: true }; }, (a, b) => st.auditoria.push([a, b]), 'L1', [],
      async (d) => { st.llamadas.push(d); return respuesta; });
    return { st, fn };
  }
  const PEDIDO = { productoOrigenId: 'HARINA', productoDestinoId: 'AGUA', cantidadOrigen: 5, cantidadDestino: 10, motivo: 'Confusión' };

  // 1
  {
    const { st, fn } = montar();
    const r = await fn(PEDIDO);
    assert.equal(r.ok, true, `${archivo}: ajuste hecho`);
    assert.deepEqual(st.llamadas, [{ operationId: 'inv08-ajuste:U1', origenId: 'HARINA', cantidadOrigen: 5, destinoId: 'AGUA', cantidadDestino: 10, motivo: 'Confusión' }]);
    assert.equal(st.movLocales.length, 0, `${archivo}: con servidor no se mueve el stock local`);
    assert.equal(st.gastos.length, 1);
    assert.equal(st.gastos[0].id, 'inv08-gasto:inv08-ajuste:U1');
    assert.equal(st.gastos[0].importe, 2, `${archivo}: el gasto es la pérdida de valor según el servidor`);
    assert.equal(st.gastos[0].operationIdAjuste, 'inv08-ajuste:U1');
    assert.equal(r.diferencia, -2);
  }
  // 2
  {
    const { st, fn } = montar({ respuesta: { ok: false, error: 'No hay tanto stock de Harina en el servidor.' } });
    const r = await fn(PEDIDO);
    assert.equal(r.ok, false);
    assert.equal(r.error, 'No hay tanto stock de Harina en el servidor.');
    assert.equal(st.gastos.length, 0, `${archivo}: sin confirmación del servidor no hay gasto`);
    assert.equal(st.movLocales.length, 0);
  }
  // 3
  {
    const { st, fn } = montar({ respuesta: { ok: true, replayed: false, valorSale: null, valorEntra: 2, diferencia: null, costesCompletos: false } });
    const r = await fn(PEDIDO);
    assert.equal(r.ok, true);
    assert.equal(st.gastos.length, 0, `${archivo}: sin coste no se inventa el gasto`);
    assert.match(r.aviso, /coste/i);
  }
  // 4
  {
    const { st, fn } = montar({ nube: false });
    const r = await fn(PEDIDO);
    assert.equal(r.ok, true);
    assert.equal(st.llamadas.length, 0);
    assert.equal(st.movLocales.length, 2, `${archivo}: en modo local se mueve como antes`);
    assert.equal(st.gastos.length, 1);
  }
  // 5
  const srv = extraer(src, 'async function ajustarEntreProductosServidorINV08(');
  assert.ok(srv.includes('"inv08_ajustar_entre_productos"') && srv.includes('p_cantidad_destino: cantidadDestino') && srv.includes('sincronizarStockPm07('), `${archivo}: llama al servidor y resincroniza`);
  const msj = new Function(`${extraer(src, 'function mensajeErrorAjusteINV08(')}; return mensajeErrorAjusteINV08;`)();
  assert.match(msj({ message: 'stock_insuficiente:HARINA' }, [{ id: 'HARINA', nombre: 'Harina' }]).error, /No hay tanto stock de Harina/);
  assert.match(msj({ message: 'ajuste_no_autorizado' }, []).error, /Propietario o el Encargado/);
  assert.match(msj({ message: 'cantidad_no_entera' }, []).error, /decimales/);
  assert.ok(src.includes('ajustarServidor: (datos) => ajustarEntreProductosServidorINV08('), `${archivo}: la app conecta el servidor`);
  assert.ok(src.includes('r2 = await ajustarProductoPorOtro({'), `${archivo}: la pantalla espera el ajuste`);
  assert.ok(src.includes('AJUSTE_ENTRE_PRODUCTOS: "Ajuste entre productos"'), `${archivo}: el Kardex nombra el ajuste`);
  // 7. Kardex: la fila del ajuste dice que es un ajuste y añade el motivo escrito.
  const motivoK = new Function(`${extraer(src, 'function motivoKardexV6(')}; return motivoKardexV6;`)();
  assert.equal(motivoK({ tipo: 'AJUSTE_ENTRE_PRODUCTOS', motivo: 'Se confundieron' }), 'Ajuste entre productos \u00B7 Se confundieron', `${archivo}: Kardex con motivo`);
  assert.equal(motivoK({ tipo: 'AJUSTE_ENTRE_PRODUCTOS', motivo: 'AJUSTE_ENTRE_PRODUCTOS' }), 'Ajuste entre productos', `${archivo}: Kardex sin motivo`);
  assert.equal(motivoK({ tipo: 'SALIDA_MANUAL', motivo: 'Rotura' }), 'Rotura', `${archivo}: el resto de tipos no cambia`);
  // 6. Vista previa: sin coste en algún producto no dice «Mismo coste», avisa de que no se anotará gasto (mismo criterio que el servidor: coste > 0).
  assert.ok(src.includes('faltaCoste: !((Number(o22.costo) || 0) > 0) || !((Number(d2.costo) || 0) > 0)'), `${archivo}: la vista previa detecta coste que falta`);
  const iFalta = src.indexOf('previoCruce.faltaCoste ?');
  const iMismo = src.indexOf('previoCruce.mismoCosto && Math.abs(previoCruce.diferencia) < 0.01');
  assert.ok(iFalta > 0 && iMismo > iFalta, `${archivo}: el aviso de coste que falta va antes que «Mismo coste»`);
  assert.ok(src.includes('Falta el coste de alg\\xFAn producto: se har\\xE1 el ajuste de stock, pero la diferencia de valor no se anotar\\xE1 como gasto.'), `${archivo}: texto del aviso`);
}
console.log('INV08_UI_RUNTIME=PASS');
