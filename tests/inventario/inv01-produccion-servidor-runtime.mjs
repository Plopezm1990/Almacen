// INV-01 (auditoría de Inventario, 22/12/2026): producir debe descontar ingredientes y sumar el
// elaborado en el servidor.
//
// Antes: producir solo movía el stock del equipo; al sincronizar volvían las cifras del servidor
// (simulación S05). Esta prueba ejecuta la lógica REAL de producción con un servidor falso y fija:
//   1. Con conexión: una sola llamada a inv01_registrar_produccion con identidad «produccion:<orden>»,
//      los ingredientes (sumados por producto) y el elaborado; no se mueve además el stock local;
//      la orden guarda la identidad del servidor y el coste.
//   2. Si el servidor falla: error claro, no hay orden ni movimiento local.
//   3. El reintento con los mismos datos usa la misma identidad (el servidor no la cuenta dos veces).
//   4. Falta stock en el servidor: mensaje claro.
//   5. Modo local (sin servidor): motor local de siempre.
//   6. Con conexión pero sin la función del servidor: no se produce.
//   7. Anular una producción del servidor llama a inv01_anular_produccion; si falla, la orden sigue;
//      una orden anterior a este cambio se anula como antes.
//   8. La pantalla espera la respuesta y muestra el error; la app pasa las funciones del servidor.
//
//   node tests/inventario/inv01-produccion-servidor-runtime.mjs
// INV01_FUENTE (opcional) permite probar otro archivo (la versión anterior debe fallar).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarMotorStockINV31 } from '../helpers/motor-stock-inv31.mjs';

const REPO = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const origen = process.env.INV01_FUENTE || join(REPO, 'source-recovery/fuente-recuperado.js');
const fuente = readFileSync(origen, 'utf8');
const fuenteApp = readFileSync(join(REPO, 'fuente.js'), 'utf8');

const res = [];
const ok = (nombre, cond, det) => res.push({ nombre, ok: !!cond, det: cond ? undefined : det });

// ---------- carga del módulo real (sin React: solo se usan funciones de lógica) ----------
const lineas = fuente.split('\n');
const ini = lineas.findIndex((l) => l.startsWith('import React'));
let fin = ini;
while (lineas[fin + 1].startsWith('import ')) fin += 1;
const iconos = lineas.slice(ini, fin + 1).find((l) => l.includes('lucide-react')).match(/\{([^}]*)\}/)[1].split(',').map((x) => x.trim().split(' as ').pop());
class ComponenteFalso {}
const ReactFalso = new Proxy(function () {}, { get: (t, k) => (k === 'default' ? ReactFalso : (k === 'Component' || k === 'PureComponent' ? ComponenteFalso : (k === 'createContext' ? () => ({ Provider: () => null }) : (() => ({}))))), apply: () => ({}) });
globalThis.window = globalThis.window || { addEventListener() {}, removeEventListener() {}, location: { href: 'https://preview.test/' } };
cargarMotorStockINV31(globalThis.window); // INV-31: el motor de stock va en su propio archivo, como en index.html
globalThis.document = globalThis.document || { addEventListener() {}, getElementById: () => null, createElement: () => ({ style: {} }) };
const stubs = { React: ReactFalso, ReactNS: ReactFalso, import_client2: { createRoot: () => ({ render() {}, unmount() {} }) }, createRoot: () => ({ render() {}, unmount() {} }), createClient: () => ({}), E: function () {}, autoTable: () => {}, XLSX: { utils: {}, writeFile() {}, writeFileSync() {} } };
let mod;
try {
  const fabrica = new Function(...Object.keys(stubs), ...iconos, 'X2', lineas.slice(fin + 1).join('\n') + '\nreturn { crearLogicaProduccion, registrarProduccionServidorINV01: typeof registrarProduccionServidorINV01 === \'function\' ? registrarProduccionServidorINV01 : null, anularProduccionServidorINV01: typeof anularProduccionServidorINV01 === \'function\' ? anularProduccionServidorINV01 : null };');
  mod = fabrica(...Object.values(stubs), ...iconos.map(() => () => null), () => null);
} catch (e) {
  console.log('[FAIL] carga del módulo — ' + String(e && e.stack || e).slice(0, 400));
  process.exit(1);
}


function estado(inicial) {
  const s = { v: inicial };
  s.set = (x) => { s.v = typeof x === 'function' ? x(s.v) : x; };
  return s;
}
function montar({ conectado = true, conServidor = true } = {}) {
  const srv = { llamadas: [], fallar: false, error: null, aplicadas: new Map() };
  const cliente = {
    from: () => { throw new Error('sin lectura en la prueba'); },
    rpc: async (nombre, args) => {
      srv.llamadas.push({ nombre, args: JSON.parse(JSON.stringify(args)) });
      if (srv.fallar) return { data: null, error: { message: srv.error || 'sin red' } };
      if (srv.aplicadas.has(args.p_operation_id)) return { data: { ok: true, replayed: true, movimientos: [] }, error: null };
      srv.aplicadas.set(args.p_operation_id, args);
      return { data: { ok: true, replayed: false, movimientos: [] }, error: null };
    },
  };
  window.__nubeActiva = conectado;
  window.getSupabaseClient = async () => cliente;
  const productos = estado([
    { id: 'HARINA', nombre: 'Harina', unidad: 'kg', stock: 100, stockPisoVenta: 0, costo: 1, localId: 'L1', empresaId: 'E1', activo: true },
    { id: 'ACEITE', nombre: 'Aceite', unidad: 'l', stock: 2, stockPisoVenta: 0, costo: 3, localId: 'L1', empresaId: 'E1', activo: true },
    { id: 'CHURROS', nombre: 'Churros', unidad: 'ud', stock: 0, stockPisoVenta: 0, costo: 0, localId: 'L1', empresaId: 'E1', activo: true },
  ]);
  const movimientos = estado([]);
  const ordenes = estado([]);
  const fichasCosto = [{ id: 'F1', nombre: 'Churros', productoVinculadoId: 'CHURROS' }];
  const reg = (datos) => mod.registrarProduccionServidorINV01({ ...datos, empresaId: 'E1', localId: 'L1', setProductos: productos.set, setMovimientos: movimientos.set });
  const anu = (datos) => mod.anularProduccionServidorINV01({ ...datos, empresaId: 'E1', localId: 'L1', setProductos: productos.set, setMovimientos: movimientos.set });
  const logica = mod.crearLogicaProduccion({
    fichasCosto, productos: productos.v, setProductos: productos.set, movimientos: movimientos.v, setMovimientos: movimientos.set,
    setOrdenesProduccion: ordenes.set, registrarAuditoria: () => {}, localActivoId: 'L1', locales: [{ id: 'L1', activo: true }],
    registrarProduccionServidor: conServidor && mod.registrarProduccionServidorINV01 ? reg : null,
    anularProduccionServidor: conServidor && mod.anularProduccionServidorINV01 ? anu : null,
  });
  return { srv, productos, movimientos, ordenes, logica };
}
const DATOS = { fichaId: 'F1', unidadesDeseadas: 190, unidadesBuenas: 190, ingredientesReales: [{ productoId: 'HARINA', cantidadReal: 6 }, { productoId: 'ACEITE', cantidadReal: 0.5 }, { productoId: 'HARINA', cantidadReal: 4 }], empaqueReal: 0, manoObraReal: 0, gastosGeneralesReal: 0, notas: '' };
const stock = (m, id) => m.productos.v.find((p) => p.id === id).stock;

// 1
{
  const m = montar();
  const r = await m.logica.producir({ ...DATOS });
  const ll = m.srv.llamadas.filter((x) => x.nombre === 'inv01_registrar_produccion');
  ok('1a. una llamada a inv01_registrar_produccion', r && r.ok === true && ll.length === 1, JSON.stringify(r));
  const a = ll[0]?.args || {};
  ok('1b. identidad «produccion:<orden>», empresa y local', /^produccion:/.test(a.p_operation_id || '') && a.p_empresa_id === 'E1' && a.p_local_id === 'L1', JSON.stringify(a));
  ok('1c. ingredientes sumados por producto y elaborado', JSON.stringify(a.p_consumos) === JSON.stringify([{ productoId: 'ACEITE', cantidad: 0.5 }, { productoId: 'HARINA', cantidad: 10 }]) && a.p_elaborado?.productoId === 'CHURROS' && a.p_elaborado?.cantidad === 190, JSON.stringify(a));
  ok('1d. no se mueve además el stock local', stock(m, 'HARINA') === 100 && stock(m, 'CHURROS') === 0 && m.movimientos.v.length === 0, JSON.stringify(m.movimientos.v));
  const o = m.ordenes.v[0];
  ok('1e. la orden guarda la identidad del servidor y el coste', o && !!o.operationIdServidor && o.operationIdServidor === a.p_operation_id && Math.abs(o.costoLoteTotal - 11.5) < 1e-9, JSON.stringify(o));
  // 7
  if (o) {
  m.srv.fallar = true;
  let ra = await m.logica.anularProduccion(o);
  ok('7a. si anular falla en el servidor, error y la orden sigue', ra && ra.ok === false && /servidor/i.test(ra.error || '') && m.ordenes.v.length === 1, JSON.stringify(ra));
  m.srv.fallar = false;
  ra = await m.logica.anularProduccion(o);
  const la = m.srv.llamadas.filter((x) => x.nombre === 'inv01_anular_produccion').pop()?.args || {};
  ok('7b. anular llama a inv01_anular_produccion con la producción', ra && ra.ok === true && la.p_produccion_operation_id === o.operationIdServidor && la.p_operation_id === `anular-produccion:${o.id}`, JSON.stringify({ ra, la }));
  ok('7c. sin movimientos locales y la orden desaparece', m.movimientos.v.length === 0 && m.ordenes.v.length === 0);
  } else ok('7. anular (sin orden que anular)', false);
}
// 2 y 3
{
  const m = montar();
  m.srv.fallar = true;
  const r = await m.logica.producir({ ...DATOS });
  ok('2. si el servidor falla: error claro, sin orden ni movimiento', r && r.ok === false && /servidor/i.test(r.error || '') && m.ordenes.v.length === 0 && m.movimientos.v.length === 0, JSON.stringify(r));
  m.srv.fallar = false;
  const r2 = await m.logica.producir({ ...DATOS });
  const ll = m.srv.llamadas.filter((x) => x.nombre === 'inv01_registrar_produccion');
  ok('3. el reintento usa la misma identidad', r2?.ok && ll.length === 2 && ll[0].args.p_operation_id === ll[1].args.p_operation_id, JSON.stringify(ll.map((x) => x.args.p_operation_id)));
  const r3 = await m.logica.producir({ ...DATOS });
  const ll3 = m.srv.llamadas.filter((x) => x.nombre === 'inv01_registrar_produccion');
  ok('3b. una producción nueva después de una confirmada lleva otra identidad', r3?.ok && ll3.length === 3 && ll3[2].args.p_operation_id !== ll3[1].args.p_operation_id);
}
// 4
{
  const m = montar();
  m.srv.fallar = true; m.srv.error = 'stock_insuficiente:HARINA';
  const r = await m.logica.producir({ ...DATOS });
  ok('4. falta stock en el servidor: dice qué ingrediente', r && r.ok === false && /stock/i.test(r.error) && /Harina/.test(r.error), JSON.stringify(r));
}
// 5
{
  const m = montar({ conectado: false });
  const r = await m.logica.producir({ ...DATOS });
  ok('5. modo local: motor local de siempre', r && r.ok === true && m.srv.llamadas.length === 0 && m.movimientos.v.length === 4, JSON.stringify({ r, n: m.movimientos.v.length }));
  const ra = m.ordenes.v[0] ? await m.logica.anularProduccion(m.ordenes.v[0]) : null;
  ok('7d. orden local (sin servidor) se anula como antes', ra && ra.ok === true && m.movimientos.v.length === 8 && m.srv.llamadas.length === 0, JSON.stringify(ra));
}
// 6
{
  const m = montar({ conServidor: false });
  const r = await m.logica.producir({ ...DATOS });
  ok('6. con conexión pero sin la función del servidor: no se produce', r && r.ok === false && m.ordenes.v.length === 0 && m.movimientos.v.length === 0, JSON.stringify(r));
}
// 8
for (const [nombre, src] of [['fuente.js', fuenteApp], ['fuente-recuperado.js', fuente]]) {
  ok(`8a. ${nombre}: la pantalla espera a producir`, /const res = await producir\(\{/.test(src));
  ok(`8b. ${nombre}: anular y rehacer esperan y muestran el error`, /await anularProduccion\(anulando\)/.test(src) && /await anularProduccion\(orden\)/.test(src));
  ok(`8c. ${nombre}: la app pasa las funciones del servidor`, /registrarProduccionServidor: \(datos\) => registrarProduccionServidorINV01\(/.test(src) && /anularProduccionServidor: \(datos\) => anularProduccionServidorINV01\(/.test(src));
}

let fallos = 0;
for (const r of res) { if (!r.ok) fallos++; console.log(`${r.ok ? '[OK]  ' : '[FAIL]'} ${r.nombre}${r.det ? ' — ' + String(r.det).slice(0, 300) : ''}`); }
console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
