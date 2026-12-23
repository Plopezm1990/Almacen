// INV-31 (auditoría de Inventario, fase 4, entrega 2): el motor de stock vive en su propio archivo.
//
// E  inventario-motor-stock-v1.js existe, se carga antes que fuente.js, y fuente.js (y su espejo)
//    ya no llevan el cuerpo del motor ni de la sincronización: solo dos funciones que delegan.
// M  el motor REAL del archivo nuevo: aplicar, lotes, repetición idempotente, conflictos, déficit,
//    base obsoleta, aviso de stock bajo, recuperación y registro compartido entre consumidores.
// S  la sincronización REAL contra un servidor falso: sin conexión, contexto obsoleto, stock por
//    local, movimientos con hora de Madrid, responsable e identificadores.
//
//   node tests/inventario/inv31-motor-stock-modulo-runtime.mjs
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}
const ARCHIVO = 'inventario-motor-stock-v1.js';
check('E0 existe inventario-motor-stock-v1.js', existsSync(join(REPO, ARCHIVO)));
if (fallos) { console.log(`\nINV31_MOTOR=FAIL (${fallos})`); process.exit(1); }

// ---------- E ----------
const html = leer('index.html');
const posMotor = html.indexOf(`<script src="./${ARCHIVO}`);
check('E1 index.html carga el motor antes que fuente.js', posMotor > 0 && posMotor < html.indexOf('src="./fuente.js'));
for (const [nombre, f] of [['fuente', 'fuente.js'], ['espejo', 'source-recovery/fuente-recuperado.js']]) {
  const t = leer(f);
  check(`E2 [${nombre}] ya no lleva el cuerpo del motor ni de la sincronización`, !t.includes('function aplicarLoteMovimientosStock(') && !t.includes('from("stock_estado")') && !t.includes('function publicarPendiente('));
  check(`E3 [${nombre}] crearMotorStock y sincronizarStockPm07 delegan en el archivo nuevo`,
    /\nfunction crearMotorStock\(opciones\) \{\n  return motorStockINV31\(\)\.crearMotorStock\(opciones\);\n\}\n/.test(t)
    && /\nasync function sincronizarStockPm07\(opciones\) \{\n  return motorStockINV31\(\)\.sincronizarStockPm07\(opciones\);\n\}\n/.test(t));
  check(`E4 [${nombre}] el motor recibe los ayudantes de fuente.js`, t.includes('window.__inventarioCrearMotorStock') && t.includes('cantidadConSigno: (m) => cantidadConSigno(m)') && t.includes('esMovimientoNuevo: (m) => esMovimientoNuevo(m)'));
}

// ---------- montaje ----------
const codigo = leer(ARCHIVO);
function cargar({ nube = false } = {}) {
  const avisos = [];
  const win = { __nubeActiva: nube };
  const ctx = vm.createContext({ window: win, console, Intl, Date, Math, Number, String, Object, Array, Map, Set, WeakMap, WeakSet, Promise, JSON, Error });
  vm.runInContext(codigo, ctx, { filename: ARCHIVO });
  const crear = win.__inventarioCrearMotorStock;
  let n = 0;
  const motor = crear({
    todayISO: () => '2026-12-23', uid: () => 'u' + (++n), fmt: (x) => Number(x).toFixed(2).replace('.', ','),
    esMovimientoNuevo: (m) => m != null && m.operationId !== undefined && m.operationId !== null,
    cantidadConSigno: (m) => !m ? 0 : (m.operationId != null ? Number(m.cantidad) || 0 : (m.tipo === 'salida' ? -(Number(m.cantidad) || 0) : Number(m.cantidad) || 0)),
    urlFuncionNubeA: (nombre) => 'https://nube.test/' + nombre,
    fetch: (url, opts) => { avisos.push({ url, cuerpo: JSON.parse(opts.body) }); return Promise.resolve({}); },
  });
  return { win, crear, motor, avisos };
}
check('M0 el archivo registra la fábrica en window', typeof cargar().crear === 'function');
function tienda(productos, movimientos = []) {
  const t = { productos, movimientos, auditoria: [] };
  t.setProductos = (fn) => { t.productos = fn(t.productos); };
  t.setMovimientos = (fn) => { t.movimientos = fn(t.movimientos); };
  t.registrarAuditoria = (a, b) => t.auditoria.push([a, b]);
  t.abrir = (motor) => motor.crearMotorStock({ productos: t.productos, setProductos: t.setProductos, movimientos: t.movimientos, setMovimientos: t.setMovimientos, registrarAuditoria: t.registrarAuditoria });
  return t;
}
const HARINA = () => ({ id: 'H', nombre: 'Harina', localId: 'L1', stock: 10, deficitPendiente: 0, stockPisoVenta: 2, stockMinimo: 4 });

// ---------- M ----------
{
  const { motor } = cargar();
  const t = tienda([HARINA()]);
  const r = t.abrir(motor).aplicarMovimientoStock({ productoId: 'H', cantidad: -3, tipo: 'MERMA', movimientoId: 'm1', origen: 'prueba', motivo: 'Caducidad' });
  const m = t.movimientos[0];
  check('M1 aplicar resta el stock y crea el movimiento con su foto antes/después', r.ok && t.productos[0].stock === 7 && m.id === 'm1' && m.operationId === 'm1' && m.stockAnterior === 10 && m.stockPosterior === 7 && m.fecha === '2026-12-23' && m.localId === 'L1' && r.movimiento === m, { r, m });
  const otra = t.abrir(motor).aplicarMovimientoStock({ productoId: 'H', cantidad: -3, tipo: 'MERMA', movimientoId: 'm1', origen: 'prueba', motivo: 'Caducidad' });
  check('M2 repetir el mismo movimiento no vuelve a restar', otra.ok && otra.replayed === true && t.productos[0].stock === 7 && t.movimientos.length === 1, otra);
  const conflicto = t.abrir(motor).aplicarMovimientoStock({ productoId: 'H', cantidad: -4, tipo: 'MERMA', movimientoId: 'm1', origen: 'prueba' });
  check('M3 mismo identificador con otro contenido: conflicto, sin tocar nada', !conflicto.ok && conflicto.codigo === 'conflicto_movimiento_existente' && t.productos[0].stock === 7, conflicto);
  const falta = t.abrir(motor).aplicarMovimientoStock({ productoId: 'H', cantidad: -9, tipo: 'MERMA', movimientoId: 'm2' });
  check('M4 sin stock suficiente: error con las cantidades', !falta.ok && falta.codigo === 'stock_insuficiente' && falta.error === 'Stock insuficiente: hay 7, se piden 9.' && t.productos[0].stock === 7, falta);
  const def = t.abrir(motor).aplicarMovimientoStock({ productoId: 'H', cantidad: -9, tipo: 'VENTA', movimientoId: 'm3', permitirDeficit: true });
  check('M5 con déficit permitido: stock 0, déficit pendiente y auditoría', def.ok && t.productos[0].stock === 0 && t.productos[0].deficitPendiente === 2 && t.auditoria.length === 1 && /Harina: 2 sin cobertura \(VENTA, operación m3\)/.test(t.auditoria[0][1]), { p: t.productos[0], a: t.auditoria });
  check('M6 calcularStockTeorico suma los movimientos del producto', t.abrir(motor).calcularStockTeorico('H') === -12, t.abrir(motor).calcularStockTeorico('H'));
}
{
  const { motor } = cargar();
  const t = tienda([HARINA(), { id: 'S', nombre: 'Sal', localId: 'L1', stock: 1 }]);
  const lote = t.abrir(motor).aplicarLoteMovimientosStock([
    { productoId: 'H', cantidad: -2, tipo: 'PRODUCCION', movimientoId: 'a' },
    { productoId: 'S', cantidad: -2, tipo: 'PRODUCCION', movimientoId: 'b' }]);
  check('M7 un lote es todo o nada', !lote.ok && lote.codigo === 'stock_insuficiente' && t.productos[0].stock === 10 && t.movimientos.length === 0, lote);
  const vacio = t.abrir(motor).aplicarLoteMovimientosStock([]);
  const dup = t.abrir(motor).aplicarLoteMovimientosStock([{ productoId: 'H', cantidad: 1, movimientoId: 'x' }, { productoId: 'H', cantidad: 1, movimientoId: 'x' }]);
  const sinId = t.abrir(motor).aplicarLoteMovimientosStock([{ productoId: 'H', cantidad: 1 }]);
  const nan = t.abrir(motor).aplicarLoteMovimientosStock([{ productoId: 'H', cantidad: 'abc', movimientoId: 'y' }]);
  const noHay = t.abrir(motor).aplicarLoteMovimientosStock([{ productoId: 'Z', cantidad: 1, movimientoId: 'z' }]);
  check('M8 lotes no válidos', vacio.codigo === 'lote_vacio' && dup.codigo === 'movimiento_id_duplicado' && sinId.codigo === 'movimiento_id_obligatorio' && nan.codigo === 'cantidad_no_finita' && noHay.codigo === 'producto_no_encontrado', [vacio.codigo, dup.codigo, sinId.codigo, nan.codigo, noHay.codigo]);
  const obsoleto = t.abrir(motor).aplicarMovimientoStock({ productoId: 'H', cantidad: 1, movimientoId: 'c', camposExtra: { pm12BaseStock: { stock: 9 } } });
  check('M9 base de conteo obsoleta: no se aplica', !obsoleto.ok && obsoleto.codigo === 'stock_base_obsoleto', obsoleto);
  const piso = t.abrir(motor).aplicarMovimientoStock({ productoId: 'H', cantidad: -1, movimientoId: 'p', afectaStockTotal: false, afectaStockPisoVenta: true });
  check('M10 solo piso de venta: el total no cambia', piso.ok && t.productos[0].stock === 10 && t.productos[0].stockPisoVenta === 1, t.productos[0]);
  const rec = t.abrir(motor).recuperarOperacionStock('p');
  check('M11 recuperar una operación ya hecha la devuelve sin repetir', rec && rec.ok && rec.replayed && rec.movimientos.length === 1 && t.abrir(motor).recuperarOperacionStock('nada') === null, rec);
}
{
  const { motor, win, avisos } = cargar({ nube: true });
  const t = tienda([HARINA()]);
  t.abrir(motor).aplicarMovimientoStock({ productoId: 'H', cantidad: -7, tipo: 'VENTA', movimientoId: 'v1' });
  check('M12 al bajar del mínimo con conexión se avisa una vez', avisos.length === 1 && avisos[0].url === 'https://nube.test/enviar-notificacion' && avisos[0].cuerpo.cuerpo === 'Harina bajó del mínimo (quedan 3,00).' && avisos[0].cuerpo.localId === 'L1', avisos);
  win.__nubeActiva = false;
  t.abrir(motor).aplicarMovimientoStock({ productoId: 'H', cantidad: 5, tipo: 'ENTRADA', movimientoId: 'e1' });
  t.abrir(motor).aplicarMovimientoStock({ productoId: 'H', cantidad: -5, tipo: 'VENTA', movimientoId: 'v2' });
  check('M13 sin conexión no se avisa', avisos.length === 1, avisos.length);
}
{
  const { motor } = cargar();
  const t = tienda([HARINA()]);
  const a = t.abrir(motor);
  const b = t.abrir(motor);
  a.aplicarMovimientoStock({ productoId: 'H', cantidad: -1, movimientoId: 'k1' });
  const r = b.aplicarMovimientoStock({ productoId: 'H', cantidad: -1, movimientoId: 'k1' });
  check('M14 dos consumidores del mismo almacén comparten el registro: no se duplica', r.ok && r.replayed === true && t.movimientos.length === 1, r);
  const otro = cargar().motor;
  const t2 = tienda([HARINA()]);
  t2.abrir(otro).aplicarMovimientoStock({ productoId: 'H', cantidad: -1, movimientoId: 'k1' });
  check('M15 otro almacén no se mezcla', t2.movimientos.length === 1 && t2.productos[0].stock === 9);
}

// ---------- S ----------
function servidor({ stock = [], movs = [], error = null } = {}) {
  const llamadas = [];
  const q = (tabla) => {
    const filtros = {};
    const r = () => {
      if (error && tabla === error) return { data: null, error: new Error('falla ' + tabla) };
      if (tabla === 'stock_estado') return { data: stock.filter((s) => Object.entries(filtros).every(([k, v]) => s[k] === v)), error: null };
      if (tabla === 'movimientos_stock') return { data: movs.filter((s) => Object.entries(filtros).every(([k, v]) => s[k] === v)), error: null };
      return { data: [], error: null };
    };
    const o = { select: () => o, order: () => o, limit: () => o, in: () => o, eq: (k, v) => { filtros[k] = v; return o; }, then: (ok, ko) => Promise.resolve(r()).then(ok, ko) };
    llamadas.push(tabla);
    return o;
  };
  return { llamadas, cliente: { from: q } };
}
{
  const { motor, win } = cargar({ nube: false });
  const sinRed = await motor.sincronizarStockPm07({ setProductos: () => {}, setMovimientos: () => {} });
  check('S1 sin conexión no consulta nada', sinRed.ok === false && sinRed.offline === true, sinRed);
  const srv = servidor({
    stock: [
      { empresa_id: 'E1', local_id: 'L1', producto_id: 'H', almacen: 6, piso: 2, total: 8, minimo: 4, bajo_minimo: false, fraccionable: true, precision_cantidad: 3, local_operable: true },
      { empresa_id: 'E1', local_id: 'L2', producto_id: 'H', almacen: 1, piso: 0, total: 1, minimo: 0, bajo_minimo: false, fraccionable: false, precision_cantidad: 0, local_operable: true }],
    movs: [
      { id: 7, operation_id: 'op-7', tipo: 'MERMA', empresa_id: 'E1', local_id: 'L1', producto_id: 'H', delta_almacen: -2, delta_piso: 0, delta_total: -2, cantidad: 2, movimiento_original_id: null, datos: { motivo: 'Caducidad', actorNombre: 'Ana', aprobadoPor: 'Luis' }, created_at: '2026-12-22T23:30:00Z' }],
  });
  win.__nubeActiva = true;
  win.getSupabaseClient = async () => srv.cliente;
  const t = tienda([{ id: 'H', nombre: 'Harina', localId: 'L1', stock: 0 }, { id: 'X', nombre: 'Otro', localId: 'L1', stock: 5 }],
    [{ id: 'viejo', productoId: 'H', localId: 'L1', empresaId: 'E1', _pm07Servidor: true }, { id: 'local', productoId: 'H', localId: 'L1', empresaId: 'E1' }, { id: 'otroLocal', productoId: 'H', localId: 'L2', empresaId: 'E1', _pm07Servidor: true }]);
  const r = await motor.sincronizarStockPm07({ setProductos: t.setProductos, setMovimientos: t.setMovimientos, empresaId: 'E1', localActivoId: 'L1' });
  const p = t.productos[0];
  check('S2 el stock del local activo llega al producto', r.ok && r.stocks === 1 && r.movimientos === 1 && p.stock === 8 && p.stockPisoVenta === 2 && p.stockMinimo === 4 && p.fraccionable === true && p.precisionCantidad === 3 && t.productos[1].stock === 5, { r, p });
  const m = t.movimientos[0];
  check('S3 el movimiento del servidor llega con hora de Madrid, responsable e identificador', m.id === 'pm07-7' && m.operationId === 'op-7' && m.cantidad === -2 && m.tipo === 'MERMA' && m.motivo === 'Caducidad'
    && m.fecha === '2026-12-23' && m.hora === '00:30' && m.actorNombre === 'Ana' && m.aprobadoPor === 'Luis' && m._pm07Servidor === true, m);
  check('S4 reemplaza los del servidor del mismo local y conserva los locales y los de otro local', t.movimientos.map((x) => x.id).join() === 'pm07-7,local,otroLocal', t.movimientos.map((x) => x.id));
  const r2 = await motor.sincronizarStockPm07({ setProductos: t.setProductos, setMovimientos: t.setMovimientos, empresaId: 'E1', localActivoId: 'L1', esContextoVigente: () => false });
  check('S5 si el local cambió durante la consulta no se toca nada', r2.ok === false && r2.obsoleto === true && t.movimientos.length === 3, r2);
  win.getSupabaseClient = async () => servidor({ error: 'stock_estado' }).cliente;
  let lanzo = false;
  try { await motor.sincronizarStockPm07({ setProductos: t.setProductos, setMovimientos: t.setMovimientos, empresaId: 'E1', localActivoId: 'L1' }); } catch { lanzo = true; }
  check('S6 un error del servidor se propaga', lanzo);
}

console.log(`\nINV31_MOTOR=${fallos ? 'FAIL (' + fallos + ')' : 'PASS'}`);
process.exit(fallos ? 1 : 0);
