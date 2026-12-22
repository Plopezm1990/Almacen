// INV-05 (auditoría de Inventario, 22/12/2026): entregar un encargo debe descontar el stock en el servidor.
//
// Antes: la entrega vendía con el motor local; al recargar, el stock volvía a la cifra del servidor
// (simulación S25). Esta prueba ejecuta la lógica REAL de encargos de source-recovery/fuente-recuperado.js
// con un servidor falso y fija:
//   1. Con conexión: una sola llamada a registrar_venta_stock_carrito_pm09 con identidad
//      «entrega-encargo:<id>» y las líneas del encargo; no se descuenta además en local; el encargo
//      queda «Entregado» solo después.
//   2. Si el servidor falla: error claro, el encargo sigue «Pendiente» y no se toca el stock local.
//   3. El reintento usa la misma identidad y la misma fecha (el servidor no lo cuenta dos veces).
//   4. Modo local (sin servidor): se mantiene el motor local de siempre.
//   5. Con conexión pero sin la función del servidor: no se entrega.
//   6. Encargo sin productos: se entrega sin llamar al servidor.
//   7. La pantalla espera la respuesta y la app pasa la función del servidor.
//
//   node tests/inventario/inv05-entrega-encargo-servidor-runtime.mjs
// INV05_FUENTE (opcional) permite probar otro archivo (la versión anterior debe fallar).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const origen = process.env.INV05_FUENTE || join(REPO, 'source-recovery/fuente-recuperado.js');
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
globalThis.document = globalThis.document || { addEventListener() {}, getElementById: () => null, createElement: () => ({ style: {} }) };
const stubs = { React: ReactFalso, ReactNS: ReactFalso, import_client2: { createRoot: () => ({ render() {}, unmount() {} }) }, createRoot: () => ({ render() {}, unmount() {} }), createClient: () => ({}), E: function () {}, autoTable: () => {}, XLSX: { utils: {}, writeFile() {}, writeFileSync() {} } };
let mod;
try {
  const fabrica = new Function(...Object.keys(stubs), ...iconos, 'X2', lineas.slice(fin + 1).join('\n') + '\nreturn { crearLogicaEncargos, confirmarVentaEncargoServidorINV05: typeof confirmarVentaEncargoServidorINV05 === \'function\' ? confirmarVentaEncargoServidorINV05 : null };');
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
function montar({ conectado = true, conServidor = true, lineas = [{ productoId: 'AGUA', cantidad: 8, precioUnitario: 1 }] } = {}) {
  const srv = { llamadas: [], fallar: false, aplicadas: new Map() };
  const cliente = {
    from: () => { throw new Error('sin lectura en la prueba'); },
    rpc: async (nombre, args) => {
      srv.llamadas.push({ nombre, args: JSON.parse(JSON.stringify(args)) });
      if (srv.fallar) return { data: null, error: { message: 'sin red' } };
      if (srv.aplicadas.has(args.p_operation_id)) return { data: { ok: true, replayed: true, movimientos: [] }, error: null };
      srv.aplicadas.set(args.p_operation_id, args);
      return { data: { ok: true, replayed: false, movimientos: [] }, error: null };
    },
  };
  window.__nubeActiva = conectado;
  window.getSupabaseClient = async () => cliente;
  const encargos = estado([{ id: 'EN1', clienteId: 'CL', numero: '7', fechaEntrega: '2026-12-30', fechaCreacion: '2026-12-22', señal: 0, localId: 'L1', empresaId: 'E1', estado: 'Pendiente', total: 8, lineas, cobros: [] }]);
  const productos = estado([{ id: 'AGUA', nombre: 'Agua', unidad: 'ud', stock: 157, costo: 0.25, precioVenta: 1, ivaVenta: 10, localId: 'L1', empresaId: 'E1', tipo: 'materia_prima', activo: true }]);
  const local = [];
  const venderLote = (l, o) => { local.push({ l, o }); return { ok: true, n: l.length, ventaId: o.operationId, movimientos: [] }; };
  const confirmar = conServidor && mod.confirmarVentaEncargoServidorINV05
    ? (datos) => mod.confirmarVentaEncargoServidorINV05({ ...datos, empresaId: 'E1', localId: 'L1', setProductos: productos.set, setMovimientos: () => {} })
    : null;
  const logica = () => mod.crearLogicaEncargos({
    encargos: encargos.v, setEncargos: encargos.set, registrarAuditoria() {}, productos: productos.v,
    clientes: [{ id: 'CL', nombre: 'Cliente ficticio', empresaId: 'E1', activo: true }],
    setProductos: productos.set, setMovimientos() {}, venderLote, devolverLote: () => ({ ok: true, n: 0, movimientos: [] }),
    localActivoId: 'L1', empresaId: 'E1', locales: [{ id: 'L1', empresaId: 'E1', activo: true }],
    confirmarVentaEncargoServidor: confirmar,
  });
  return { srv, encargos, local, logica };
}
const estadoDe = (m) => m.encargos.v.find((e) => e.id === 'EN1').estado;

// 1
let m = montar();
let r = await m.logica().entregarEncargo('EN1', 'Efectivo');
const ventas = m.srv.llamadas.filter((c) => c.nombre === 'registrar_venta_stock_carrito_pm09');
ok('1a. una sola llamada a registrar_venta_stock_carrito_pm09', ventas.length === 1, JSON.stringify(m.srv.llamadas.map((c) => c.nombre)));
ok('1b. identidad entrega-encargo:EN1, empresa y local', ventas[0]?.args.p_operation_id === 'entrega-encargo:EN1' && ventas[0]?.args.p_empresa_id === 'E1' && ventas[0]?.args.p_local_id === 'L1', JSON.stringify(ventas[0]?.args));
ok('1c. con las 8 unidades de agua', ventas[0]?.args.p_lineas?.length === 1 && ventas[0].args.p_lineas[0].productoId === 'AGUA' && ventas[0].args.p_lineas[0].cantidad === 8, JSON.stringify(ventas[0]?.args.p_lineas));
ok('1d. no se descuenta además en local', m.local.length === 0, String(m.local.length));
ok('1e. el encargo queda entregado', r?.ok === true && estadoDe(m) === 'Entregado', JSON.stringify(r));

// 2-3
m = montar();
m.srv.fallar = true;
r = await m.logica().entregarEncargo('EN1', 'Efectivo');
ok('2a. servidor caído: error claro', r?.ok === false && /servidor|conexi/i.test(r.error || ''), JSON.stringify(r));
ok('2b. el encargo sigue pendiente y no se toca el stock local', estadoDe(m) === 'Pendiente' && m.local.length === 0, estadoDe(m));
m.srv.fallar = false;
r = await m.logica().entregarEncargo('EN1', 'Efectivo');
const intentos = m.srv.llamadas.filter((c) => c.nombre === 'registrar_venta_stock_carrito_pm09');
ok('3a. el reintento usa la misma identidad y fecha', intentos.length === 2 && intentos[0].args.p_operation_id === intentos[1].args.p_operation_id && intentos[0].args.p_fecha === intentos[1].args.p_fecha && JSON.stringify(intentos[0].args) === JSON.stringify(intentos[1].args), JSON.stringify(intentos.map((c) => c.args)));
ok('3b. tras el reintento queda entregado', r?.ok === true && estadoDe(m) === 'Entregado', JSON.stringify(r));

// 4
m = montar({ conectado: false });
r = await m.logica().entregarEncargo('EN1', 'Efectivo');
ok('4. modo local: motor local y sin venta en el servidor', r?.ok === true && m.local.length === 1 && !m.srv.llamadas.some((c) => c.nombre === 'registrar_venta_stock_carrito_pm09') && estadoDe(m) === 'Entregado', JSON.stringify({ r, l: m.local.length }));

// 5
m = montar({ conServidor: false });
r = await m.logica().entregarEncargo('EN1', 'Efectivo');
ok('5. con conexión pero sin función del servidor: no se entrega', r?.ok === false && estadoDe(m) === 'Pendiente' && m.local.length === 0, JSON.stringify(r));

// 6
m = montar({ lineas: [{ descripcion: 'Tarta personalizada', cantidad: 1, precioUnitario: 20 }] });
r = await m.logica().entregarEncargo('EN1', 'Efectivo');
ok('6. sin productos: se entrega sin venta en el servidor', r?.ok === true && !m.srv.llamadas.some((c) => c.nombre === 'registrar_venta_stock_carrito_pm09') && estadoDe(m) === 'Entregado', JSON.stringify(r));

// 7
ok('7a. la pantalla espera la respuesta', /const resultado = await entregarEncargo\(e2\.id, medioPagoEntrega\);/.test(fuenteApp) && /const resultado = await entregarEncargo\(e2\.id, medioPagoEntrega\);/.test(fuente));
ok('7b. la app pasa la función del servidor', /confirmarVentaEncargoServidor: \(datos\) => confirmarVentaEncargoServidorINV05\(/.test(fuenteApp));
const bloque = (s) => { const a = s.indexOf('// INV-05 (22/12/2026)'); const b = s.indexOf('// FIN INV-05', a); return a < 0 || b < 0 ? null : s.slice(a, b); };
ok('7c. fuente.js y la copia legible coinciden', bloque(fuenteApp) && bloque(fuenteApp) === bloque(fuente));

for (const x of res) console.log(`${x.ok ? '[OK]  ' : '[FAIL]'} ${x.nombre}${x.det ? ' — ' + String(x.det).slice(0, 300) : ''}`);
const fallos = res.filter((x) => !x.ok).length;
console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
