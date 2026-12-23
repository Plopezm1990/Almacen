// INV-03 (auditoría de Inventario, 22/12/2026): anular o eliminar un albarán confirmado debe
// revertir la entrada en el servidor, y volver a confirmarlo corregido debe dar entrada de nuevo.
//
// Antes: «Anular entrada» y «Eliminar» solo restaban stock en el dispositivo; al sincronizar volvía
// la cifra del servidor (simulación S11 y S14). Y al reconfirmar, la misma identidad de operación
// hacía que el servidor lo tomara como repetición.
// Esta prueba ejecuta la lógica REAL de albaranes de source-recovery/fuente-recuperado.js con un
// servidor falso que lleva el stock y fija:
//   1. Anular un albarán confirmado llama a inv03_revertir_recepcion_stock con la recepción del
//      albarán y una identidad propia; el stock del servidor vuelve al de antes.
//   2. Reconfirmar el albarán corregido usa una identidad nueva y el servidor suma lo corregido.
//   3. Anular otra vez revierte esa segunda recepción (no la primera).
//   4. Si el servidor rechaza (parte ya vendida, sin red): error claro y el albarán sigue confirmado,
//      sin restar nada en el dispositivo.
//   5. Albarán antiguo que el servidor no tiene: se deja editar sin tocar el stock.
//   6. Eliminar un albarán confirmado también revierte en el servidor; si falla, no se elimina.
//   7. Las pantallas esperan la respuesta y el editor recibe la nueva revisión.
//
//   node tests/inventario/inv03-anular-albaran-servidor-runtime.mjs
// INV03_FUENTE (opcional) permite probar otro archivo (la versión anterior debe fallar).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarMotorStockINV31 } from '../helpers/motor-stock-inv31.mjs';

const REPO = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const origen = process.env.INV03_FUENTE || join(REPO, 'source-recovery/fuente-recuperado.js');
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
  const srv = { llamadas: [], fallar: false, rechazo: null, stock: 47, recepciones: new Map(), revertidas: new Set(), ops: new Map() };
  srv.cliente = {
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) }),
    rpc: async (nombre, args) => {
      srv.llamadas.push({ nombre, args });
      if (srv.fallar) return { data: null, error: { message: 'sin red' } };
      if (srv.ops.has(args.p_operation_id)) return { data: { ok: true, replayed: true, movimientos: [] }, error: null };
      if (nombre === 'registrar_entrada_stock') {
        const c = (args.p_lineas || []).reduce((a, l) => a + Number(l.cantidad || 0), 0);
        srv.stock += c; srv.recepciones.set(args.p_operation_id, c); srv.ops.set(args.p_operation_id, true);
        return { data: { ok: true, replayed: false, movimientos: [] }, error: null };
      }
      if (nombre === 'inv03_revertir_recepcion_stock') {
        if (srv.rechazo) return { data: null, error: { message: srv.rechazo } };
        const c = srv.recepciones.get(args.p_recepcion_operation_id);
        if (c == null) return { data: null, error: { message: 'recepcion_no_encontrada' } };
        if (srv.revertidas.has(args.p_recepcion_operation_id)) return { data: null, error: { message: 'recepcion_ya_revertida' } };
        srv.stock -= c; srv.revertidas.add(args.p_recepcion_operation_id); srv.ops.set(args.p_operation_id, true);
        return { data: { ok: true, replayed: false, movimientos: [] }, error: null };
      }
      return { data: null, error: { message: 'rpc_desconocida:' + nombre } };
    },
  };
  return srv;
}
const lineaAlb = (cantidad) => ({ productoId: 'AGUA', descripcion: 'Agua', unidad: 'ud', tipoUnidad: 'unidad', cantidad: String(cantidad), udsPorCaja: 1, precioPor: 'unidad', precioBruto: '0.25', dtoPct: '', importe: '', ivaPct: 10, lote: '', caducidad: '', contenido: '', unidadContenido: '' });
let contadorINV03 = 0;
function montar({ conectado = true, albaranInicial = null } = {}) {
  const id = albaranInicial?.id || `ALB-${++contadorINV03}`;
  const productos = estado([{ id: 'AGUA', nombre: 'Agua', unidad: 'ud', stock: 47, costo: 0.25, localId: 'L1', empresaId: 'E1', tipo: 'materia_prima', activo: true }]);
  const movimientos = estado([]);
  const borrador = { id, proveedorId: 'PROV', numero: 'A-77', fecha: '2026-12-22', totalPapel: '', cargos: '', esFactura: false, pagada: false, localId: 'L1', empresaId: 'E1', estado: 'borrador', lineas: [lineaAlb(48)] };
  const albaranes = estado([albaranInicial || borrador]);
  const pedidos = estado([]);
  const srv = servidorFalso();
  window.__nubeActiva = conectado;
  window.getSupabaseClient = async () => srv.cliente;
  window.storage = { set: async () => ({ confirmadoServidor: true }) };
  const logica = () => mod.crearLogicaAlbaranes({
    catalogoProv: {}, setCatalogoProv() {}, albaranes: albaranes.v, setAlbaranes: albaranes.set,
    productos: productos.v, setProductos: productos.set, movimientos: movimientos.v, setMovimientos: movimientos.set,
    pedidos: pedidos.v, setPedidos: pedidos.set, registrarAuditoria() {}, proveedorPorId: () => ({ id: 'PROV', nombre: 'Prov', empresaId: 'E1' }),
    setPrefillAlbaran() {}, setPedidoParaFotoIA() {}, setTab() {}, pagosFacturas: [], setPagosFacturas() {},
    localActivoId: 'L1', locales: [{ id: 'L1', empresaId: 'E1', activo: true }], empresaId: 'E1',
  });
  const stockLocal = () => Number(productos.v[0].stock);
  const doc = () => albaranes.v.find((a) => a.id === id);
  return { id, srv, logica, albaranes, productos, stockLocal, doc };
}
const rpcs = (p, n) => p.srv.llamadas.filter((l) => l.nombre === n);

// 1, 2 y 3
{
  const p = montar();
  const c1 = await p.logica().confirmarAlbaran(p.doc());
  ok('0. se confirma el albarán (48 aguas) y el servidor suma', c1?.ok !== false && p.srv.stock === 95 && p.doc()?.estado === 'confirmado', JSON.stringify({ c1, stock: p.srv.stock, estado: p.doc()?.estado }));
  const recep1 = rpcs(p, 'registrar_entrada_stock')[0]?.args?.p_operation_id;
  const r1 = await p.logica().anularAlbaran(p.doc());
  const rev1 = rpcs(p, 'inv03_revertir_recepcion_stock');
  ok('1a. anular llama al servidor con la recepción del albarán', rev1.length === 1 && rev1[0].args.p_recepcion_operation_id === recep1 && rev1[0].args.p_operation_id && rev1[0].args.p_operation_id !== recep1, JSON.stringify(rev1.map((x) => x.args)));
  ok('1b. el stock del servidor vuelve a 47 y el albarán queda editable', r1?.ok !== false && p.srv.stock === 47 && p.doc()?.estado === 'borrador', JSON.stringify({ r1, stock: p.srv.stock, estado: p.doc()?.estado }));
  ok('1c. el dispositivo muestra lo mismo que el servidor', p.stockLocal() === 47, String(p.stockLocal()));
  // corregir: eran 24
  p.albaranes.set((prev) => prev.map((a) => a.id === p.id ? { ...a, lineas: [lineaAlb(24)] } : a));
  const c2 = await p.logica().confirmarAlbaran(p.doc());
  const ent = rpcs(p, 'registrar_entrada_stock');
  ok('2a. reconfirmar usa una identidad nueva', ent.length === 2 && ent[1].args.p_operation_id !== ent[0].args.p_operation_id, JSON.stringify(ent.map((x) => x.args.p_operation_id)));
  ok('2b. el servidor suma lo corregido (47 + 24 = 71)', c2?.ok !== false && p.srv.stock === 71 && p.doc()?.estado === 'confirmado', JSON.stringify({ c2, stock: p.srv.stock }));
  const r3 = await p.logica().anularAlbaran(p.doc());
  const rev2 = rpcs(p, 'inv03_revertir_recepcion_stock');
  ok('3. anular otra vez revierte la segunda recepción', r3?.ok !== false && rev2.length === 2 && rev2[1].args.p_recepcion_operation_id === ent[1].args.p_operation_id && p.srv.stock === 47, JSON.stringify({ r3, stock: p.srv.stock, rev: rev2.map((x) => x.args) }));
}

// 4
{
  const p = montar();
  await p.logica().confirmarAlbaran(p.doc());
  const antes = p.stockLocal();
  p.srv.rechazo = 'stock_insuficiente:AGUA';
  const r = await p.logica().anularAlbaran(p.doc());
  ok('4a. parte ya vendida: error claro', r?.ok === false && /vendido|usado|conteo/i.test(r.error || ''), JSON.stringify(r));
  ok('4b. y sigue confirmado sin restar en el dispositivo', p.doc()?.estado === 'confirmado' && p.stockLocal() === antes && p.srv.stock === 95, JSON.stringify({ estado: p.doc()?.estado, local: p.stockLocal(), srv: p.srv.stock }));
  p.srv.rechazo = null; p.srv.fallar = true;
  const r2 = await p.logica().anularAlbaran(p.doc());
  ok('4c. sin red: error y sigue confirmado', r2?.ok === false && p.doc()?.estado === 'confirmado' && p.stockLocal() === antes, JSON.stringify(r2));
}

// 5
{
  const antiguo = { id: 'ALB-OLD', proveedorId: 'PROV', numero: 'OLD', fecha: '2026-11-01', localId: 'L1', empresaId: 'E1', estado: 'confirmado', lineas: [{ ...lineaAlb(10), unidadesEntradas: 10 }] };
  const p = montar({ albaranInicial: antiguo });
  const r = await p.logica().anularAlbaran(p.doc());
  ok('5. albarán antiguo que el servidor no tiene: editable sin tocar stock', r?.ok !== false && p.doc()?.estado === 'borrador' && p.srv.stock === 47 && p.stockLocal() === 47, JSON.stringify({ r, estado: p.doc()?.estado, local: p.stockLocal() }));
}

// 6
{
  const p = montar();
  await p.logica().confirmarAlbaran(p.doc());
  p.srv.fallar = true;
  const r1 = await p.logica().eliminarAlbaran(p.id);
  ok('6a. eliminar con el servidor caído: no se elimina', !r1 || r1.ok === false ? !!p.doc() && p.srv.stock === 95 : false, JSON.stringify({ r1, existe: !!p.doc() }));
  p.srv.fallar = false;
  const r2 = await p.logica().eliminarAlbaran(p.id);
  ok('6b. eliminar revierte en el servidor y lo quita', !p.doc() && p.srv.stock === 47 && p.stockLocal() === 47 && rpcs(p, 'inv03_revertir_recepcion_stock').length >= 1, JSON.stringify({ r2, existe: !!p.doc(), srv: p.srv.stock, local: p.stockLocal() }));
}

// 7
{
  ok('7a. la pantalla espera a anularAlbaran', /await anularAlbaran\(a22\)/.test(fuente));
  ok('7b. la pantalla espera a eliminarAlbaran', /await eliminarAlbaran\(confirmarId\)/.test(fuente));
  ok('7c. el editor recibe la nueva revisión (al reconfirmar desde el editor, identidad nueva)', /setAlb\(\(previo\) => previo && previo\.id === anularId \? \{ \.\.\.previo, estado: "borrador", avisosPrecio: \[\], confirmacionPM11: null, revisionRecepcion: revisionRecepcionAlbaranINV03\(previo\) \+ 1 \} : previo\)/.test(fuente));
}

for (const r of res) console.log(`${r.ok ? '[OK]  ' : '[FAIL]'} ${r.nombre}${r.det ? ' — ' + String(r.det).slice(0, 300) : ''}`);
const fallos = res.filter((r) => !r.ok).length;
console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
