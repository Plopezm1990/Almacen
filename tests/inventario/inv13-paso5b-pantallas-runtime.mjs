// INV-13 (auditoría de Inventario, fase 4, entrega 4): arreglos de pantalla tras la prueba del paso 5 en QA-A2.
//
// La prueba del paso 5 (24/12/2026) vio dos fallos de pantalla:
//  · La ventana «Anular esta venta» salía detrás de la pantalla «Historial de ventas» del TPV (pantalla
//    fija, z-index 1200; la ventana, z-50 fuera de ella): no se podía confirmar ninguna anulación desde
//    ahí. Ya pasaba antes de esta entrega (ba449c3e, 18/11/2026). Se pinta dentro de la pantalla del
//    historial cuando está abierta, igual que el ticket.
//  · «Historial de producto» y los dos bloques «Movimiento reciente de almacén» (Panel y Resumen de almacén)
//    no entendían la venta con receta: «−1,00 CONFIRMACION_VENTA» en el plato, aunque su stock no se mueve;
//    los ingredientes con el código «RECETA_AL_VENDER»; y el Panel sumaba esas ventas a «Salidas totales».
//    Ahora usan las etiquetas del Kardex (motivoKardexV6) y lo que se movió de verdad en el almacén.
//
// E  fuente.js y su espejo: funciones nuevas o cambiadas iguales; versión en index.html.
// A  la ventana de anular dentro de la pantalla del historial.
// M  el motor REAL (inventario-motor-stock-v1.js) contra un servidor falso con ventas normales y con receta.
// H  las funciones REALES nuevas con lo que da el motor; y que las tres pantallas las usan.
//
//   node tests/inventario/inv13-paso5b-pantallas-runtime.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
const indexHtml = leer('index.html');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}
function extraer(texto, nombre) {
  let i = texto.indexOf('\nfunction ' + nombre + '(');
  if (i < 0) i = texto.indexOf('\nasync function ' + nombre + '(');
  if (i >= 0) { const j = texto.indexOf('\n}\n', i); return texto.slice(i + 1, j + 3); }
  for (const decl of ['var', 'const', 'let']) {
    i = texto.indexOf(`\n${decl} ${nombre} = `);
    if (i >= 0) break;
  }
  if (i < 0) return null;
  const re = /\n(?![\s}\])])/g; re.lastIndex = i + 1; const m = re.exec(texto);
  return texto.slice(i + 1, m ? m.index + 1 : texto.length);
}
// Una función interna (de dos espacios) de un componente: desde su cabecera hasta su cierre «\n  }\n».
function interna(texto, nombre) {
  const i = texto.indexOf('\n  function ' + nombre + '(');
  if (i < 0) return null;
  const j = texto.indexOf('\n  }\n', i);
  return texto.slice(i + 1, j + 5);
}
// Monta las funciones pedidas con el código real y va añadiendo las que falten según se usan.
function conCodigoReal(texto, raices, uso) {
  const nombres = [...raices];
  for (let intento = 0; intento < 40; intento++) {
    const partes = nombres.map((n) => { const t = extraer(texto, n); if (!t) throw new Error('no se encuentra ' + n); return t; });
    const M = new Function(partes.join('\n') + `\nreturn { ${nombres.join(', ')} };`)();
    try {
      return uso(M);
    } catch (e) {
      const m = e instanceof ReferenceError && /^(\w+) is not defined/.exec(e.message);
      if (!m || nombres.includes(m[1]) || !extraer(texto, m[1])) throw e;
      nombres.push(m[1]);
    }
  }
  throw new Error('demasiadas dependencias para ' + raices.join(', '));
}

// ---------- E ----------
const NUEVAS = ['movimientoAlmacenINV13', 'totalesMovimientoAlmacenINV13', 'cantidadHistorialProductoINV13'];
const CAMBIADAS = ['VentaRapida', 'Dashboard', 'ResumenAlmacen', 'HistorialProducto'];
for (const n of [...NUEVAS, ...CAMBIADAS]) {
  const f = extraer(fuente, n), e = extraer(espejo, n);
  check(`E0 [${n}] está en fuente.js y es igual en el espejo`, !!f && f === e);
}
check('E1 index.html carga la versión nueva de fuente.js', /fuente\.js\?v=(inv13p5-20261224|inv13p6-20261224|inv13p8-20261224|inv33p1-20261225|inv24p1-20261225|inv33s1-20261225|inv22f1-20261225|inv14l1-20261225|f5e5h1-20261225|f5e6h1-20261225|lst1-20261226|inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(indexHtml), (indexHtml.match(/fuente\.js\?v=[^"']+/) || [])[0]);

// ---------- A: la ventana de anular, dentro de la pantalla del historial ----------
for (const [archivo, t] of [['fuente', fuente], ['espejo', espejo]]) {
  const vr = extraer(t, 'VentaRapida');
  const ventana = interna(vr, 'renderConfirmarAnulacionVenta');
  check(`A1 [${archivo}] la ventana «Anular esta venta» tiene su propia función de pintado`,
    !!ventana && ventana.includes('title: "Anular esta venta"') && ventana.includes('onClick: confirmarAnulacion') && /if \(!confirmAnular\) return null;/.test(ventana),
    ventana ? ventana.slice(0, 160) : 'no está');
  const pantalla = interna(vr, 'renderPantallaHistorialVentas');
  check(`A2 [${archivo}] la pantalla del historial la pinta dentro, junto al detalle (encima de su fondo fijo)`,
    !!pantalla && pantalla.includes('renderHistorialVentasDetalle(), renderConfirmarAnulacionVenta())'), pantalla ? pantalla.slice(-260) : 'no está');
  check(`A3 [${archivo}] con el historial cerrado se pinta en el TPV, como el ticket`,
    vr.includes('!historialVentasAbierto && renderTicketVenta(), !historialVentasAbierto && renderConfirmarAnulacionVenta(), '));
  check(`A4 [${archivo}] ya no queda la ventana suelta fuera de la pantalla del historial`,
    (vr.match(/title: "Anular esta venta"/g) || []).length === 1 && !vr.includes('confirmAnular && /* @__PURE__ */ import_react4.default.createElement(Modal'));
}

// ---------- M: el motor real contra un servidor falso ----------
function motorConServidor({ stock, movs }) {
  const win = { __nubeActiva: true };
  const ctx = vm.createContext({ window: win, console, Intl, Date, Math, Number, String, Object, Array, Map, Set, WeakMap, WeakSet, Promise, JSON, Error });
  vm.runInContext(leer('inventario-motor-stock-v1.js'), ctx, { filename: 'inventario-motor-stock-v1.js' });
  const motor = win.__inventarioCrearMotorStock({
    todayISO: () => '2026-12-24', uid: () => 'u', fmt: (x) => String(x),
    esMovimientoNuevo: (m) => m != null && m.operationId != null,
    cantidadConSigno: (m) => Number(m?.cantidad) || 0,
    urlFuncionNubeA: (nombre) => 'https://nube.test/' + nombre,
    fetch: () => Promise.resolve({}),
  });
  const q = (tabla) => {
    const filtros = {};
    const r = () => {
      const filas = tabla === 'stock_estado' ? stock : tabla === 'movimientos_stock' ? movs : [];
      return { data: filas.filter((s) => Object.entries(filtros).every(([k, v]) => s[k] === v)), error: null };
    };
    const o = { then: (ok, ko) => Promise.resolve(r()).then(ok, ko) };
    for (const met of ['select', 'order', 'limit', 'in', 'gte', 'lte', 'is', 'not', 'neq', 'range']) o[met] = () => o;
    o.eq = (k, v) => { filtros[k] = v; return o; };
    o.maybeSingle = () => Promise.resolve({ data: null, error: null });
    return o;
  };
  win.getSupabaseClient = async () => ({ from: q, rpc: async () => ({ data: null, error: null }) });
  return motor;
}
const filaStock = (producto_id, almacen) => ({ empresa_id: 'E1', local_id: 'L1', producto_id, almacen, piso: 0, total: almacen, minimo: 0, bajo_minimo: false, fraccionable: false, precision_cantidad: 0, local_operable: true });
const mov = (id, operation_id, tipo, producto_id, delta_total, cantidad, datos, extra = {}) => ({
  id, operation_id, tipo, empresa_id: 'E1', local_id: 'L1', producto_id, delta_almacen: delta_total, delta_piso: 0, delta_total, cantidad,
  movimiento_original_id: null, datos, actor_user_id: null, created_at: '2026-12-24T10:00:00Z', ...extra,
});
const ticket = (linea_id, extra = {}) => ({
  linea_id, pedido_id: 'ped-1', modalidad: 'BARRA', motivo: 'CONFIRMACION_VENTA', precioUnitarioNeto: 4.5, ingresoUnitario: 4.5,
  ivaVentaAplicado: 10, baseLinea: 9, impuestosLinea: 0.9, importeLinea: 9.9, precioUnitarioConImpuesto: 4.95, fechaOperacion: '2026-12-24', ...extra,
});
const SERVIDOR = [
  mov(1, 'op-ref', 'VENTA', 'REF', -2, 2, { origen: 'ABC_PEDIDO_LINEA', ...ticket('l-ref') }),
  mov(2, 'op-boc', 'VENTA', 'BOC', 0, 2, { origen: 'INV13_RECETA', conReceta: true, recetaVersion: 1, ...ticket('l-boc') }),
  mov(3, 'op-boc', 'CONSUMO_INTERNO', 'PAN', -2, 2, { origen: 'INV13_RECETA', motivo: 'RECETA_AL_VENDER', platoId: 'BOC', recetaLineaId: 'l-boc', recetaVersion: 1, necesario: 2, faltante: 0, fechaOperacion: '2026-12-24' }),
  mov(4, 'op-boc', 'CONSUMO_INTERNO', 'JAMON', -0.1, 0.1, { origen: 'INV13_RECETA', motivo: 'RECETA_AL_VENDER', platoId: 'BOC', recetaLineaId: 'l-boc', recetaVersion: 1, necesario: 0.16, faltante: 0.06, fechaOperacion: '2026-12-24' }),
  mov(5, 'op-rev-boc', 'REVERSO', 'BOC', 0, 2, { origen: 'INV13_RECETA', conReceta: true, linea_id: 'l-boc', motivo: 'CANCELACION_RECUPERABLE' }, { movimiento_original_id: 2 }),
  mov(6, 'op-rev-ref', 'REVERSO', 'REF', 2, 2, { origen: 'ABC_PEDIDO_LINEA', linea_id: 'l-ref', motivo: 'CANCELACION_RECUPERABLE' }, { movimiento_original_id: 1 }),
  mov(7, 'op-merma-boc', 'MERMA_COMANDA', 'PAN', 0, 2, { origen: 'INV13_RECETA', motivo: 'CANCELACION_TRAS_PREPARACION', platoId: 'BOC', recetaLineaId: 'l-boc' }),
  mov(8, 'op-saldo', 'SALDO_INICIAL', 'PAN', 8, 8, { motivo: 'SALDO_INICIAL' }),
];
const motor = motorConServidor({ stock: [filaStock('REF', 10), filaStock('PAN', 8), filaStock('JAMON', 0)], movs: SERVIDOR });
let movimientos = [];
const PRODUCTOS = [
  { id: 'REF', nombre: 'Refresco', localId: 'L1', unidad: 'unidad', stock: 10 },
  { id: 'BOC', nombre: 'Bocadillo de jamón', localId: 'L1', unidad: 'unidad', stock: 0 },
  { id: 'PAN', nombre: 'Pan', localId: 'L1', unidad: 'unidad', stock: 8 },
  { id: 'JAMON', nombre: 'Jamón', localId: 'L1', unidad: 'kg', stock: 0 },
];
const sync = await motor.sincronizarStockPm07({
  setProductos: () => {}, setMovimientos: (fn) => { movimientos = fn(movimientos); }, empresaId: 'E1', localActivoId: 'L1',
});
check('M0 la sincronización termina bien', sync && sync.ok === true, sync);
const porId = (id) => movimientos.find((m) => m.id === 'pm07-' + id);
const [vRef, vBoc, cPan, cJamon, rBoc, rRef, mPan, sPan] = [1, 2, 3, 4, 5, 6, 7, 8].map(porId);
check('M1 la venta con receta llega como venta de 2 que no mueve el stock del plato',
  vBoc && vBoc.cantidad === -2 && vBoc.ventaConReceta === true && vBoc.afectaStockTotal === false, vBoc);
if (![vRef, vBoc, cPan, cJamon, rBoc, rRef, mPan, sPan].every(Boolean)) { console.log(`\nINV13_PASO5B_PANTALLAS=FAIL (${fallos})`); process.exit(1); }

// ---------- H: Historial de producto y «Movimiento reciente de almacén» ----------
if (NUEVAS.some((n) => !extraer(fuente, n) || !extraer(espejo, n))) { console.log(`\nINV13_PASO5B_PANTALLAS=FAIL (${fallos})`); process.exit(1); }
const nombre = (id) => PRODUCTOS.find((p) => p.id === id)?.nombre;
const ANTIGUA_SALIDA = { id: 'a1', tipo: 'salida', motivo: 'Venta', cantidad: 3, productoId: 'REF' };
const ANTIGUA_ENTRADA = { id: 'a2', tipo: 'entrada', motivo: 'Compra', cantidad: 4, productoId: 'REF' };
for (const [archivo, t] of [['fuente', fuente], ['espejo', espejo]]) {
  const r = conCodigoReal(t, NUEVAS, (M) => {
    const out = [];
    const c = (...x) => out.push(x);
    const fila = (m) => M.movimientoAlmacenINV13(m, nombre);
    const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    c(`H1 [${archivo}] venta del plato con receta: su etiqueta, sin cantidad y sin color de salida`,
      igual(fila(vBoc), { motivo: 'Venta confirmada · con receta (bajan los ingredientes)', cantidad: 0, tono: 'neutro', signo: '±' }), fila(vBoc));
    c(`H2 [${archivo}] su anulación: tampoco mueve el stock del plato`,
      igual(fila(rBoc), { motivo: 'Anulación de la venta con receta (vuelven los ingredientes)', cantidad: 0, tono: 'neutro', signo: '±' }), fila(rBoc));
    c(`H3 [${archivo}] el ingrediente dice de qué plato y baja lo que bajó`,
      igual(fila(cPan), { motivo: 'Venta con receta · Bocadillo de jamón', cantidad: 2, tono: 'salida', signo: '−' }), fila(cPan));
    c(`H4 [${archivo}] y si faltó, cuánto`, fila(cJamon).motivo === 'Venta con receta · Bocadillo de jamón · faltaron 0,06' && fila(cJamon).cantidad === 0.1, fila(cJamon));
    c(`H5 [${archivo}] la venta y la anulación normales siguen igual, con texto claro en vez del código`,
      igual(fila(vRef), { motivo: 'Venta confirmada', cantidad: 2, tono: 'salida', signo: '−' })
      && igual(fila(rRef), { motivo: 'Cancelado (vuelve al stock)', cantidad: 2, tono: 'entrada', signo: '+' }), [fila(vRef), fila(rRef)]);
    c(`H6 [${archivo}] el saldo inicial no es entrada ni salida (como hasta ahora)`, fila(sPan).tono === 'neutro' && fila(sPan).cantidad === 8, fila(sPan));
    c(`H7 [${archivo}] la merma de un ingrediente ya gastado no vuelve a bajar`, fila(mPan).cantidad === 0 && fila(mPan).tono === 'neutro', fila(mPan));
    c(`H8 [${archivo}] los movimientos antiguos del modo local siguen igual`,
      igual(fila(ANTIGUA_SALIDA), { motivo: 'Venta', cantidad: 3, tono: 'salida', signo: '−' }) && fila(ANTIGUA_ENTRADA).tono === 'entrada', [fila(ANTIGUA_SALIDA), fila(ANTIGUA_ENTRADA)]);
    const tot = M.totalesMovimientoAlmacenINV13([vRef, vBoc, cPan, cJamon, rBoc, rRef, mPan, sPan, ANTIGUA_SALIDA, ANTIGUA_ENTRADA]);
    c(`H9 [${archivo}] «Entradas/Salidas totales» del Panel no cuentan la venta del plato ni su anulación`,
      Math.abs(tot.salidas - (2 + 2 + 0.1 + 3)) < 1e-9 && Math.abs(tot.entradas - (2 + 4)) < 1e-9, tot);
    const h = (m) => M.cantidadHistorialProductoINV13(m);
    c(`H10 [${archivo}] Historial de producto: la venta del plato y su anulación no mueven su stock`, h(vBoc) === 0 && h(rBoc) === 0, [h(vBoc), h(rBoc)]);
    c(`H11 [${archivo}] lo demás, con su signo de siempre`,
      h(vRef) === -2 && h(rRef) === 2 && h(cPan) === -2 && h(ANTIGUA_SALIDA) === -3 && h(ANTIGUA_ENTRADA) === 4 && h(sPan) === 8,
      [h(vRef), h(rRef), h(cPan), h(ANTIGUA_SALIDA), h(ANTIGUA_ENTRADA), h(sPan)]);
    return out;
  });
  for (const x of r) check(...x);

  const nombreEnPantalla = 'movimientoAlmacenINV13(m22, (id) => productos.find((x3) => x3.id === id)?.nombre)';
  const panel = extraer(t, 'Dashboard');
  check(`H12 [${archivo}] el Panel saca «Entradas/Salidas totales» de la función nueva`,
    panel.includes('const { entradas: entradas30, salidas: salidas30 } = totalesMovimientoAlmacenINV13(movimientos);')
    && !panel.includes('movimientos.filter((m22) => esSalida(m22)).reduce('));
  for (const [n, comp] of [['Panel', panel], ['Resumen de almacén', extraer(t, 'ResumenAlmacen')]]) {
    const i = comp.indexOf('Movimiento reciente de almac\\xE9n');
    const bloque = i >= 0 ? comp.slice(i, i + 2600) : '';
    check(`H13 [${archivo}] «Movimiento reciente de almacén» (${n}) pinta cada línea con la función nueva`,
      bloque.includes(`const fila = ${nombreEnPantalla};`) && bloque.includes('fila.motivo') && bloque.includes('fila.signo, fila.cantidad')
      && !bloque.includes('m22.motivo || m22.referencia'), bloque.slice(0, 200));
  }
  const hp = extraer(t, 'HistorialProducto');
  check(`H14 [${archivo}] Historial de producto usa la cantidad del almacén y las etiquetas del Kardex`,
    hp.includes('const efecto = cantidadHistorialProductoINV13(m22);')
    && hp.includes('motivoKardexV6(m22, (id) => productos.find((x3) => x3.id === id)?.nombre)')
    && !hp.includes('m22.motivo || m22.referencia || "\\u2014"'));
  // AP-4A (AP-38): la entrada se pinta en verde (bien), no en el color de la empresa.
  check(`H15 [${archivo}] y una línea sin movimiento de stock sale con «±» y sin color de entrada`,
    hp.includes('efecto > 0 ? "+" : efecto < 0 ? "\\u2212" : "\\xB1"') && hp.includes('efecto > 0 ? C2.green : efecto < 0 ? C2.red : C2.inkSoft'));
}

console.log(`\nINV13_PASO5B_PANTALLAS=${fallos ? `FAIL (${fallos})` : 'OK'}`);
process.exit(fallos ? 1 : 0);
