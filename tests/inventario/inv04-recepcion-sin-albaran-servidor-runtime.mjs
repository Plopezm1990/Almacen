// INV-04 (auditoría de Inventario, 22/12/2026): «Recibir sin albarán» debe dar entrada en el servidor.
//
// Antes: la recepción directa de un pedido solo cambiaba el stock en el dispositivo y marcaba el
// pedido como recibido; al sincronizar, el stock volvía a la cifra del servidor (simulación S10).
// Esta prueba ejecuta la lógica REAL de pedidos y albaranes de source-recovery/fuente-recuperado.js
// con un servidor falso y fija:
//   1. Con conexión: se llama a registrar_entrada_stock con las unidades recibidas y el pedido se
//      marca como recibido solo después.
//   2. Si el servidor falla: error claro y el pedido NO cambia.
//   3. El reintento usa la misma identidad de operación (el servidor no lo cuenta dos veces) y,
//      cuando responde bien, el pedido se actualiza una sola vez.
//   4. Sin conexión: no se marca nada como recibido.
//   5. Tras recargar la página, la identidad de operación es la misma para el mismo pedido y
//      contenido (nunca entra dos veces aunque se pierda la respuesta del servidor).
//   6. La pantalla espera la respuesta antes de dar el pedido por recibido.
//
//   node tests/inventario/inv04-recepcion-sin-albaran-servidor-runtime.mjs
// INV04_FUENTE (opcional) permite probar otro archivo (la versión anterior debe fallar).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarMotorStockINV31 } from '../helpers/motor-stock-inv31.mjs';

const REPO = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const origen = process.env.INV04_FUENTE || join(REPO, 'source-recovery/fuente-recuperado.js');
const fuente = readFileSync(origen, 'utf8');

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
  const fabrica = new Function(...Object.keys(stubs), ...iconos, 'X2', lineas.slice(fin + 1).join('\n') + '\nreturn { crearLogicaPedidos, crearLogicaAlbaranes };');
  mod = fabrica(...Object.values(stubs), ...iconos.map(() => () => null), () => null);
} catch (e) {
  console.log('[FAIL] carga del módulo — ' + String(e && e.stack || e).slice(0, 400));
  process.exit(1);
}

// ---------- arnés con estado tipo React ----------
function estado(inicial) {
  const s = { v: inicial };
  s.set = (x) => { s.v = typeof x === 'function' ? x(s.v) : x; };
  return s;
}
function servidorFalso() {
  const srv = { llamadas: [], fallar: false, aplicadas: new Map() };
  srv.cliente = {
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) }),
    rpc: async (nombre, args) => {
      srv.llamadas.push({ nombre, args });
      if (srv.fallar) return { data: null, error: { message: 'sin red' } };
      const previo = srv.aplicadas.get(args.p_operation_id);
      if (previo) return { data: { ok: true, replayed: true }, error: null };
      srv.aplicadas.set(args.p_operation_id, args);
      return { data: { ok: true, replayed: false, movimientos: [] }, error: null };
    },
  };
  return srv;
}
function montar({ conectado = true } = {}) {
  const productos = estado([{ id: 'AGUA', nombre: 'Agua', unidad: 'ud', stock: 47, costo: 0.25, localId: 'L1', empresaId: 'E1', tipo: 'materia_prima', activo: true }]);
  const pedidos = estado([{ id: 'PED-0001', localId: 'L1', proveedorId: 'PROV', fecha: '2026-12-22', estado: 'Pendiente', items: [{ productoId: 'AGUA', cantidad: 24, cantidadRecibida: 0 }] }]);
  const movimientos = estado([]);
  const albaranes = estado([]);
  const srv = servidorFalso();
  window.__nubeActiva = conectado;
  window.getSupabaseClient = async () => srv.cliente;
  window.storage = { set: async () => ({ confirmadoServidor: true }) };
  const comunes = { localActivoId: 'L1', locales: [{ id: 'L1', empresaId: 'E1', activo: true }], empresaId: 'E1' };
  const alb = mod.crearLogicaAlbaranes({
    catalogoProv: {}, setCatalogoProv() {}, albaranes: albaranes.v, setAlbaranes: albaranes.set,
    productos: productos.v, setProductos: productos.set, movimientos: movimientos.v, setMovimientos: movimientos.set,
    pedidos: pedidos.v, setPedidos: pedidos.set, registrarAuditoria() {}, proveedorPorId: () => ({ id: 'PROV', nombre: 'Prov', empresaId: 'E1' }),
    setPrefillAlbaran() {}, setPedidoParaFotoIA() {}, setTab() {}, pagosFacturas: [], setPagosFacturas() {}, ...comunes,
  });
  const ped = () => mod.crearLogicaPedidos({
    pedidos: pedidos.v, setPedidos: pedidos.set, productos: productos.v, proveedores: [{ id: 'PROV', empresaId: 'E1' }],
    setProductos: productos.set, setMovimientos: movimientos.set, almacenCongelado: false,
    procesarRecepcion: alb.procesarRecepcion, confirmarRecepcionServidor: alb.confirmarRecepcionServidorPM10, ...comunes,
  });
  return { productos, pedidos, srv, ped };
}
const LINEAS = [{ productoId: 'AGUA', cantidad: '24', precioBruto: '0.25', ivaPct: '10' }];
const recibido = (p) => p.pedidos.v[0].items[0].cantidadRecibida;

// 1. Con conexión
{
  const p = montar();
  const r = await p.ped().recibirPedido('PED-0001', LINEAS, 'rx-ui-1');
  const rpc = p.srv.llamadas.filter((l) => /registrar_entrada_stock/.test(l.nombre));
  ok('1a. se llama una vez a registrar_entrada_stock', rpc.length === 1, JSON.stringify(p.srv.llamadas.map((l) => l.nombre)));
  const linea = rpc[0]?.args?.p_lineas?.[0];
  ok('1b. con 24 unidades del producto y del local correctos', linea && linea.productoId === 'AGUA' && Number(linea.cantidad) === 24 && rpc[0].args.p_local_id === 'L1' && rpc[0].args.p_empresa_id === 'E1', JSON.stringify(rpc[0]?.args));
  ok('1c. el documento queda identificado como pedido', rpc[0]?.args?.p_datos?.origen === 'pedido' && rpc[0]?.args?.p_datos?.documentoId === 'PED-0001', JSON.stringify(rpc[0]?.args?.p_datos));
  ok('1d. responde bien y el pedido queda recibido', r && r.ok === true && recibido(p) === 24, JSON.stringify(r));
}

// 2 y 3. Falla el servidor y se reintenta
{
  const p = montar();
  p.srv.fallar = true;
  const r1 = await p.ped().recibirPedido('PED-0001', LINEAS, 'rx-ui-2');
  ok('2a. si el servidor falla, responde con error', r1 && r1.ok === false && /servidor|recepci/i.test(r1.error || ''), JSON.stringify(r1));
  ok('2b. y el pedido NO cambia', recibido(p) === 0 && p.pedidos.v[0].estado === 'Pendiente', JSON.stringify(p.pedidos.v[0]));
  p.srv.fallar = false;
  const r2 = await p.ped().recibirPedido('PED-0001', LINEAS, 'rx-ui-2');
  // INV-11: tras la entrada se llama también al coste medio (misma operación); aquí solo cuentan las entradas.
  const ops = p.srv.llamadas.filter((l) => /registrar_entrada_stock/.test(l.nombre)).map((l) => l.args?.p_operation_id);
  ok('3a. el reintento usa la misma identidad de operación', ops.length === 2 && ops[0] && ops[0] === ops[1], JSON.stringify(ops));
  ok('3b. al responder bien, el pedido se actualiza una sola vez', r2 && r2.ok === true && recibido(p) === 24, JSON.stringify({ r2, rec: recibido(p) }));
  const r3 = await p.ped().recibirPedido('PED-0001', LINEAS, 'rx-ui-2');
  ok('3c. repetir la misma pulsación no vuelve a sumar', recibido(p) === 24 && r3 && r3.ok === true, JSON.stringify({ r3, rec: recibido(p) }));
}

// 4. Sin conexión
{
  const p = montar({ conectado: false });
  const r = await p.ped().recibirPedido('PED-0001', LINEAS, 'rx-ui-3');
  ok('4. sin conexión no se marca el pedido como recibido', r && r.ok === false && recibido(p) === 0, JSON.stringify(r));
}

// 5. Identidad estable entre recargas
{
  const a = montar(); a.srv.fallar = true;
  await a.ped().recibirPedido('PED-0001', LINEAS, 'rx-ui-A');
  const b = montar(); b.srv.fallar = true;
  await b.ped().recibirPedido('PED-0001', LINEAS, 'rx-ui-B');
  const opA = a.srv.llamadas[0]?.args?.p_operation_id; const opB = b.srv.llamadas[0]?.args?.p_operation_id;
  ok('5. tras recargar, mismo pedido y contenido → misma identidad en el servidor', opA && opA === opB, JSON.stringify({ opA, opB }));
}

// 6. La pantalla espera la respuesta
{
  const ini = fuente.indexOf('function Recepcion(');
  const trozo = fuente.slice(ini, fuente.indexOf('\nfunction ', ini + 10));
  ok('6. la pantalla espera (await) a recibirPedido antes de limpiar el formulario', /await recibirPedido\(/.test(trozo), 'no hay await recibirPedido');
}

for (const r of res) console.log(`${r.ok ? '[OK]  ' : '[FAIL]'} ${r.nombre}${r.det ? ' — ' + String(r.det).slice(0, 300) : ''}`);
const fallos = res.filter((r) => !r.ok).length;
console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
