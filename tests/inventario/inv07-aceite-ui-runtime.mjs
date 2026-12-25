/**
 * INV-07 en la pantalla (23/12/2026): el cambio y el relleno de aceite descuentan en el servidor.
 *   1. Con servidor: registrarCambio espera al servidor (inv07_registrar_consumo_aceite) con la
 *      cantidad en unidades de stock (25 L de una garrafa de 25 L = 1) y no mueve el stock local;
 *      el registro guarda su operación del servidor.
 *   2. Si el servidor falla, no se guarda el registro y se explica por qué (falta de aceite, decimales).
 *   3. Relleno de 5 L = 0,2 garrafas.
 *   4. Eliminar un registro con operación del servidor lo anula allí (inv07_anular_consumo_aceite);
 *      si falla, el registro se queda. Un registro antiguo sin operación se borra sin tocar stock.
 *   5. Sin servidor (modo local de un solo equipo) sigue funcionando como antes.
 *   6. La aplicación conecta las funciones del servidor y la pantalla espera (await) el resultado.
 *
 *   node tests/inventario/inv07-aceite-ui-runtime.mjs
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
  const codigo = [
    src.slice(src.indexOf('var EQUIVALENCIAS_UNIDAD_INV33 = '), src.indexOf('};', src.indexOf('var EQUIVALENCIAS_UNIDAD_INV33 = ')) + 2), // INV-33: unidades equivalentes
    extraer(src, 'function unidadCanonicaINV33('),
    extraer(src, 'function litrosPorUnidadDeStock('),
    extraer(src, 'function validarResponsableRegistroAceitePM19('),
    extraer(src, 'function mensajeErrorAceiteINV07('),
    extraer(src, 'function crearLogicaAceite('),
  ].join('\n');
  const fabricar = new Function('crearMotorStock', 'validarContextoEscrituraPM10', 'uid', 'todayISO', 'window',
    `${codigo}; return { crearLogicaAceite, mensajeErrorAceiteINV07 };`);

  function montar({ nube = true, servidorFalla = null } = {}) {
    const ventana = { __nubeActiva: nube };
    const locales = [];
    const st = { registros: [], movLocales: [], llamadas: [], auditoria: [] };
    let n = 0;
    const motor = () => ({ aplicarMovimientoStock: (m) => { st.movLocales.push(m); return { ok: true, movimiento: { stockPosterior: 5 } }; } });
    const { crearLogicaAceite } = fabricar(motor, () => ({ ok: true }), () => `R${++n}`, () => '2026-12-23', ventana);
    const productos = [{ id: 'ACEITE', nombre: 'Aceite girasol', localId: 'L1', costo: 30, contenido: 25, unidadContenido: 'L', stock: 6 }];
    const freidoras = [{ id: 'FR1', nombre: 'Freidora 1', litrosCarga: 25, rellenoHabitual: 5, productoAceiteId: 'ACEITE', localId: 'L1' }];
    const servidor = async (tipo, args) => {
      st.llamadas.push([tipo, args]);
      if (servidorFalla) return { ok: false, error: servidorFalla };
      return { ok: true, replayed: false };
    };
    const logica = crearLogicaAceite({
      freidoras, setFreidoras: () => {}, registrosAceite: st.registros,
      setRegistrosAceite: (f) => { st.registros = typeof f === 'function' ? f(st.registros) : f; },
      productos, setProductos: () => {}, movimientos: [], setMovimientos: () => {},
      registrarAuditoria: (a, b) => st.auditoria.push([a, b]), localActivoId: 'L1', locales,
      registrarConsumoServidor: (d) => servidor('consumo', d),
      anularConsumoServidor: (d) => servidor('anular', d),
    });
    return { st, logica };
  }

  // 1
  {
    const { st, logica } = montar();
    const r = await logica.registrarCambio({ freidoraId: 'FR1', litros: 25, responsable: 'QA Encargado' });
    assert.equal(r.ok, true, `${archivo}: cambio registrado`);
    assert.equal(st.llamadas.length, 1);
    assert.deepEqual(st.llamadas[0][1], { operationId: 'inv07-aceite:R1', productoId: 'ACEITE', cantidad: 1, datos: { registroId: 'R1', freidoraId: 'FR1', tipoRegistro: 'cambio', litros: 25 } });
    assert.equal(st.movLocales.length, 0, `${archivo}: con servidor no se mueve el stock local`);
    assert.equal(st.registros.length, 1);
    assert.equal(st.registros[0].operationIdServidor, 'inv07-aceite:R1');
    assert.equal(st.registros[0].coste, 30);
  }
  // 2
  {
    const { st, logica } = montar({ servidorFalla: 'No hay bastante aceite.' });
    const r = await logica.registrarCambio({ freidoraId: 'FR1', litros: 25, responsable: 'QA Encargado' });
    assert.equal(r.ok, false);
    assert.equal(r.error, 'No hay bastante aceite.');
    assert.equal(st.registros.length, 0, `${archivo}: si el servidor falla no se guarda el registro`);
    const { mensajeErrorAceiteINV07 } = fabricar(null, null, null, null, {});
    assert.match(mensajeErrorAceiteINV07({ message: 'stock_insuficiente:ACEITE' }, 'Aceite girasol').error, /No queda bastante Aceite girasol.*entrada.*recuento/);
    assert.match(mensajeErrorAceiteINV07({ message: 'cantidad_no_entera' }, 'Aceite girasol').error, /¿Se cuenta con decimales\?/);
    assert.match(mensajeErrorAceiteINV07({ message: 'aceite_no_autorizado' }, 'x').error, /Propietario, el Encargado o Churrero\/a/);
    assert.match(mensajeErrorAceiteINV07({ message: 'stock_espacial_no_soportado' }, 'x').error, /espacios/);
  }
  // 3
  {
    const { st, logica } = montar();
    const r = await logica.registrarRelleno({ freidoraId: 'FR1', litros: 5, responsable: 'QA Encargado' });
    assert.equal(r.ok, true);
    assert.equal(st.llamadas[0][1].cantidad, 0.2, `${archivo}: 5 L de 25 L = 0,2`);
    assert.equal(st.llamadas[0][1].datos.tipoRegistro, 'relleno');
  }
  // 4
  {
    const { st, logica } = montar();
    await logica.registrarCambio({ freidoraId: 'FR1', litros: 25, responsable: 'QA Encargado' });
    const reg = st.registros[0];
    const r = await logica.eliminarRegistroAceite(reg);
    assert.equal(r.ok, true);
    assert.deepEqual(st.llamadas[1], ['anular', { operationId: 'inv07-anular:R1', consumoOperationId: 'inv07-aceite:R1', motivo: 'Eliminación de registro de aceite' }]);
    assert.equal(st.registros.length, 0);
    assert.equal(st.movLocales.length, 0);
    const antiguo = { id: 'VIEJO', localId: 'L1', freidoraId: 'FR1', productoAceiteId: 'ACEITE', tipo: 'cambio', litros: 25 };
    st.registros = [antiguo];
    const r2 = await logica.eliminarRegistroAceite(antiguo);
    assert.equal(r2.ok, true);
    assert.equal(r2.sinStockServidor, true, `${archivo}: el registro antiguo no había descontado en el servidor`);
    assert.equal(st.llamadas.length, 2, `${archivo}: no se llama al servidor para un registro antiguo`);
    assert.equal(st.movLocales.length, 0);
  }
  {
    const { st, logica } = montar();
    await logica.registrarCambio({ freidoraId: 'FR1', litros: 25, responsable: 'QA Encargado' });
    const reg = st.registros[0];
    const conFallo = montar({ servidorFalla: 'No se pudo anular.' });
    conFallo.st.registros = [reg];
    const r = await conFallo.logica.eliminarRegistroAceite(reg);
    assert.equal(r.ok, false);
    assert.equal(conFallo.st.registros.length, 1, `${archivo}: si falla la anulación el registro se queda`);
  }
  // 5
  {
    const { st, logica } = montar({ nube: false });
    const r = await logica.registrarCambio({ freidoraId: 'FR1', litros: 25, responsable: 'QA Encargado' });
    assert.equal(r.ok, true);
    assert.equal(st.llamadas.length, 0);
    assert.equal(st.movLocales.length, 1, `${archivo}: en modo local se descuenta como antes`);
  }
  // 6
  assert.ok(src.includes('registrarConsumoServidor: (datos) => registrarConsumoAceiteServidorINV07('), `${archivo}: la app conecta el registro`);
  assert.ok(src.includes('anularConsumoServidor: (datos) => anularConsumoAceiteServidorINV07('), `${archivo}: la app conecta la anulación`);
  assert.ok(/const r2 = await \(accion\.tipo === "cambio" \? registrarCambio/.test(src), `${archivo}: la pantalla espera el registro`);
  assert.ok(src.includes('const r2 = await eliminarRegistroAceite(confirmEliminarRegistro);'), `${archivo}: la pantalla espera la eliminación`);
  const srvFn = extraer(src, 'async function registrarConsumoAceiteServidorINV07(');
  assert.ok(srvFn.includes('"inv07_registrar_consumo_aceite"') && srvFn.includes('sincronizarStockPm07('), `${archivo}: llama al servidor y resincroniza el stock`);
  assert.ok(src.includes('CONSUMO_INTERNO: "Consumo interno"'), `${archivo}: el Kardex nombra el consumo interno`);
  const anFn = extraer(src, 'async function anularConsumoAceiteServidorINV07(');
  assert.ok(anFn.includes('"inv07_anular_consumo_aceite"') && anFn.includes('sincronizarStockPm07('), `${archivo}: anula en el servidor y resincroniza`);
}
console.log('INV07_UI_RUNTIME=PASS');
