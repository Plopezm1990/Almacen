/**
 * INV-29 (23/12/2026): sin conexión, el inventario rechaza con claridad y nada dice «hecho» sin
 * confirmación del servidor.
 *   1. esSinConexionINV29 reconoce el corte de red (fetch fallido, tiempo agotado, equipo sin red) y no
 *      confunde un rechazo del servidor con un corte.
 *   2. Las acciones de servidor del inventario (INV-01, 02, 05, 07, 08, 09, 10), con la red cortada,
 *      empiezan su mensaje por «Sin conexión con el servidor.» y dicen en qué estado queda todo.
 *   3. deshacerRecepcionLocalINV29: si el servidor no confirma una entrada de mercancía, se quita del
 *      equipo lo que la pantalla había sumado (stock, déficit y movimientos sin confirmar).
 *   4. El albarán y la recepción de pedido lo usan, solo cuando esa llamada sumó el stock.
 *   5. Guardia: cada acción que mueve el stock en el equipo está en la lista y comprueba el servidor
 *      antes; una acción nueva que mueva stock solo en el equipo hace fallar esta prueba.
 *
 *   node tests/inventario/inv29-sin-conexion-ui-runtime.mjs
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

const PREFIJO = 'Sin conexión con el servidor.';

for (const archivo of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = fs.readFileSync(archivo, 'utf8');
  const base = ['function esErrorTransitorioPM08(', 'function esSinConexionINV29(', 'function avisoSinConexionINV29('].map((f) => extraer(src, f)).join('\n');

  // 1
  const det = new Function('navigator', `${base}; return { esSinConexionINV29, avisoSinConexionINV29 };`);
  const { esSinConexionINV29, avisoSinConexionINV29 } = det({ onLine: true });
  assert.equal(esSinConexionINV29(new TypeError('Failed to fetch')), true);
  assert.equal(esSinConexionINV29(new Error('timeout_pm08')), true);
  assert.equal(esSinConexionINV29({ code: 'P0001', message: 'stock_insuficiente:HARINA' }), false, `${archivo}: un rechazo del servidor no es un corte`);
  assert.equal(det({ onLine: false }).esSinConexionINV29({ code: 'P0001', message: 'cualquier cosa' }), true, `${archivo}: equipo sin red`);
  assert.equal(avisoSinConexionINV29(new TypeError('Failed to fetch'), 'No se ha guardado.'), `${PREFIJO} No se ha guardado.`);
  assert.equal(avisoSinConexionINV29({ code: 'P0001', message: 'x' }, 'No se ha guardado.'), 'No se ha guardado.');

  // 2
  const piezas = [
    'function mensajeErrorAjusteINV08(', 'async function ajustarEntreProductosServidorINV08(',
    'function mensajeErrorProduccionINV01(', 'async function registrarProduccionServidorINV01(', 'async function anularProduccionServidorINV01(',
    'function mensajeErrorAceiteINV07(', 'async function registrarConsumoAceiteServidorINV07(', 'async function anularConsumoAceiteServidorINV07(',
    'async function confirmarVentaEncargoServidorINV05(', 'async function revertirVentaEncargoServidorINV05(',
    'async function registrarAperturaServidorINV10(', 'async function consultarReconciliacionServidorINV09(',
    'async function configurarCantidadesProductoINV02('
  ].map((f) => extraer(src, f)).join('\n');
  const cortado = {
    __nubeActiva: true,
    getSupabaseClient: async () => ({ rpc: async () => { throw new TypeError('Failed to fetch'); } })
  };
  const mod = new Function('window', 'navigator', `
    const todayISO = () => '2026-12-23';
    const fechasEntregaEncargoINV05 = new Map();
    const fechasDevolucionEncargoINV05 = new Map();
    const sincronizarStockPm07 = async () => ({ ok: true });
    ${base}
    ${piezas}
    return { ajustarEntreProductosServidorINV08, registrarProduccionServidorINV01, anularProduccionServidorINV01,
      registrarConsumoAceiteServidorINV07, anularConsumoAceiteServidorINV07, confirmarVentaEncargoServidorINV05,
      revertirVentaEncargoServidorINV05, registrarAperturaServidorINV10, consultarReconciliacionServidorINV09,
      configurarCantidadesProductoINV02 };`)(cortado, { onLine: true });
  const ctx = { empresaId: 'E1', localId: 'L1', productos: [], setProductos() {}, setMovimientos() {} };
  const casos = [
    ['INV-08', () => mod.ajustarEntreProductosServidorINV08({ ...ctx, operationId: 'inv08-ajuste:1', origenId: 'A', cantidadOrigen: 1, destinoId: 'B', cantidadDestino: 1 }), /No ha cambiado nada/],
    ['INV-01 producir', () => mod.registrarProduccionServidorINV01({ ...ctx, operationId: 'inv01:1', consumos: [], elaborado: {} }), /No se ha guardado/],
    ['INV-01 anular', () => mod.anularProduccionServidorINV01({ ...ctx, operationId: 'inv01-a:1', produccionOperationId: 'inv01:1' }), /sigue registrada/i],
    ['INV-07 registrar', () => mod.registrarConsumoAceiteServidorINV07({ ...ctx, operationId: 'inv07:1', productoId: 'ACEITE', cantidad: 1 }), /No se ha guardado/],
    ['INV-07 anular', () => mod.anularConsumoAceiteServidorINV07({ ...ctx, operationId: 'inv07-a:1', consumoOperationId: 'inv07:1' }), /sigue guardado/],
    ['INV-05 entregar', () => mod.confirmarVentaEncargoServidorINV05({ ...ctx, encargo: { id: 'EN1', numero: '1' }, lineas: [] }), /no se ha marcado como entregado/],
    ['INV-05 devolver', () => mod.revertirVentaEncargoServidorINV05({ ...ctx, encargo: { id: 'EN1', numero: '1' }, motivo: 'x' }), /sigue entregado/],
    ['INV-10', () => mod.registrarAperturaServidorINV10(ctx), /No ha cambiado nada/],
    ['INV-09', () => mod.consultarReconciliacionServidorINV09(ctx), /No se pudo comprobar el stock/],
    ['INV-02', () => mod.configurarCantidadesProductoINV02('E1', 'L1', 'P1', { fraccionable: true }), /No se ha guardado/]
  ];
  for (const [nombre, llamar, estado] of casos) {
    const r = await llamar();
    assert.equal(r.ok, false, `${archivo} ${nombre}: no dice «hecho»`);
    assert.ok(String(r.error).startsWith(PREFIJO), `${archivo} ${nombre}: empieza por «${PREFIJO}» — ${r.error}`);
    assert.match(r.error, estado, `${archivo} ${nombre}: dice en qué estado queda — ${r.error}`);
  }

  // 3
  const deshacer = new Function(`${extraer(src, 'function deshacerRecepcionLocalINV29(')}; return deshacerRecepcionLocalINV29;`)();
  let productos = [
    { id: 'A', stock: 15, deficitPendiente: 0 },
    { id: 'B', stock: 2, deficitPendiente: 0 },
    { id: 'C', stock: 7 }
  ];
  let movimientos = [
    { id: 'm1', operationId: 'op-1', origen: 'procesarRecepcion', productoId: 'A' },
    { id: 'm2', operationId: 'op-1', origen: 'procesarRecepcion', productoId: 'B' },
    { id: 'm3', operationId: 'op-1', origen: 'procesarRecepcion', productoId: 'A', _pm07Servidor: true },
    { id: 'm4', operationId: 'op-2', origen: 'procesarRecepcion', productoId: 'C' }
  ];
  deshacer({
    operationId: 'op-1',
    lineasResueltas: [{ productoId: 'A', unidadesEntradas: 10 }, { productoId: 'B', unidadesEntradas: 5 }],
    setProductos: (f) => { productos = f(productos); },
    setMovimientos: (f) => { movimientos = f(movimientos); }
  });
  assert.deepEqual(productos.map((p) => [p.id, p.stock, p.deficitPendiente ?? null]), [['A', 5, 0], ['B', 0, 3], ['C', 7, null]],
    `${archivo}: se resta lo sumado; si ya se gastó, vuelve como déficit`);
  assert.deepEqual(movimientos.map((m) => m.id), ['m3', 'm4'], `${archivo}: solo se quitan los movimientos locales de esa entrada`);

  // 4
  assert.ok(src.includes('if (!replayedRecepcionPM10) deshacerRecepcionLocalINV29({'), `${archivo}: el albarán deshace lo sumado`);
  assert.ok(src.includes('if (aplicadoLocalINV29) deshacerRecepcionLocalINV29({'), `${archivo}: la recepción de pedido deshace lo sumado`);
  assert.ok(src.includes('return { ok: false, error: esSinConexionINV29(error) ? "Sin conexi\\xF3n con el servidor. La entrada de mercanc\\xEDa no se ha registrado; vuelve a intentarlo." : mensajeProductoSinGuardarINV30(error) || `No se pudo confirmar la recepci\xF3n en servidor:'), `${archivo}: la recepción dice «sin conexión» en vez del error técnico`);

  // 5
  const lineas = src.split('\n');
  const llamadas = new Set();
  lineas.forEach((l, i) => {
    if (!/aplicarMovimientoStock\(\{/.test(l)) return;
    for (let j = i; j >= 0; j--) {
      const m = lineas[j].match(/^\s{0,2}(?:async )?function ([A-Za-z0-9_]+)\(/);
      if (m) { llamadas.add(m[1]); break; }
    }
  });
  // Cada función que mueve el stock en el equipo y la señal de que antes comprueba el servidor.
  const GUARDIA = {
    registrarDevolucionCliente: /if \(modoSincronizadoPM08\(\)\) \{/,
    registrarDevolucionProveedor: /if \(modoSincronizadoPM08\(\)\) \{/,
    corregirProducto: /if \(p22\._pm07Servidor\) return \{ ok: true, sinCambios: true, autoritativoServidor: true \}/,
    registrarSalida: /window\.__nubeActiva \|\| window\.__modoPruebasQA \|\| prod\._pm07Servidor/,
    eliminarConteo: /window\.__nubeActiva === false\) return sinConexionAtomica\(\)/,
    revertirUltimaAplicacion: /remotoAtomico\(\)/,
    producir: /enServidorINV01/,
    anularProduccion: /anularEnServidorINV01/,
    venderLineas: null,
    anularVentaLocal: null,
    traspasarStock: /if \(hayConexion\) \{/,
    traspasarEntreLocales: /if \(hayConexion\) \{/,
    eliminarAlbaran: /window\.__nubeActiva === true/,
    procesarRecepcion: null,
    anularAlbaran: /window\.__nubeActiva === true/,
    descontarAceite: /enServidorAceiteINV07\(\)/,
    eliminarRegistroAceite: /enServidorAceiteINV07\(\)/,
    ajustarProductoPorOtro: /window\.__nubeActiva === true && typeof ajustarServidor === "function"/
  };
  assert.deepEqual([...llamadas].sort(), Object.keys(GUARDIA).sort(), `${archivo}: hay una acción nueva que mueve stock en el equipo; añádela con su comprobación del servidor`);
  for (const [nombre, senal] of Object.entries(GUARDIA)) {
    if (!senal) continue;
    const cuerpo = extraer(src, `function ${nombre}(`);
    assert.match(cuerpo, senal, `${archivo}: ${nombre} comprueba el servidor antes de mover el stock`);
  }
  // Las que no comprueban nada solo se llaman sin servidor, o antes de que el servidor confirme.
  assert.ok(src.includes('if (!hayConexion) {\n      const resultadoLocal = venderLocal('), `${archivo}: la venta local solo sin conexión`);
  assert.equal((src.match(/venderLocal\(/g) || []).length, 2, `${archivo}: venderLocal tiene una sola llamada`);
  assert.ok(src.includes('if (!hayConexion) return anularVentaLocal('), `${archivo}: la anulación local solo sin conexión`);
  assert.ok(src.includes('window.__nubeActiva !== true) {\n      return errorValidacionPM10("conflicto_persistencia", "recepcion", "Conéctate al servidor para dar entrada a la mercancía.'), `${archivo}: la recepción de pedido exige servidor`);
}
console.log('INV29_UI_RUNTIME=PASS');
