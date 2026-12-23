// INV-06 (auditoría de Inventario, 22/12/2026): al aplicar un conteo, el ajuste se calcula contra el
// stock que había cuando se contó cada línea, no contra el del momento de aplicar.
//
// Antes: contar 133 aguas (correcto), vender 5 y aplicar el conteo enviaba un ajuste de +5 y el stock
// volvía a 133 (simulación S24). Esta prueba ejecuta la lógica REAL de conteos de fuente.js y de
// source-recovery/fuente-recuperado.js y fija:
//   1. Al escribir una cantidad, la línea guarda contadoEn y el stock de ese momento (total, piso y
//      déficit). Al borrarla, se quitan.
//   2. Con servidor: contar 133, vender 5 y aplicar → no se envía ningún ajuste y la base enviada es la
//      del momento de contar (133) con su contadoEn.
//   3. Contar 130, vender 5 → ajuste −3 (no −8).
//   4. El límite del piso usa el piso del momento de contar.
//   5. Sin servidor (modo local): contar 133, vender 5, aplicar → quedan 128.
//   6. Conteos antiguos sin contadoEn: igual que antes (contra el stock actual).
//   7. En conteos por espacios no se añade nada (tienen su propia base).
//   8. La pantalla muestra la diferencia contra la misma base que se aplica.
//
//   node tests/inventario/inv06-conteo-ventas-intermedias-runtime.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import { fuenteConMotorINV31 } from '../helpers/motor-stock-inv31.mjs'; // INV-31: el motor de stock vive en su propio archivo

const res = [];
const ok = (nombre, cond, det) => res.push({ nombre, ok: !!cond, det: cond ? undefined : det });
const w = {};
vm.runInNewContext(fs.readFileSync('pm12-conteo-estados-v1.js', 'utf8'), { globalThis: w });

for (const file of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = fuenteConMotorINV31(fs.readFileSync(file, 'utf8'));
  const extract = (start, end) => src.slice(src.indexOf(start), src.indexOf(end, src.indexOf(start)));
  const block = extract('function crearMotorStock(', '\nfunction crearLogicaReconciliacion') + '\n' + extract('function crearLogicaConteos(', '\nfunction crearLogicaProduccion');
  const { crearLogicaConteos } = new Function('window', 'todayISO', 'uid', 'sincronizarStockPm07', 'sincronizarConteosPm12', block + '; return {crearLogicaConteos};')(
    w, () => '2026-12-22', () => 'id-' + Math.random().toString(36).slice(2), async () => {}, async () => {});
  const montar = ({ stock = 133, piso = 33, conteo = {} } = {}) => {
    const s = {
      productos: [{ id: 'AGUA', nombre: 'Agua', empresaId: 'E', localId: 'L', stock, stockPisoVenta: piso, deficitPendiente: 0 }],
      movimientos: [],
      conteos: [{ id: 'c1', empresaId: 'E', localId: 'L', estado: 'COMPLETADO', completado: true, ambito: 'total', cerradoEn: '2026-12-22T10:00:00.000Z', items: [{ productoId: 'AGUA' }], ...conteo }],
    };
    s.setProductos = (fn) => { s.productos = typeof fn === 'function' ? fn(s.productos) : fn; };
    s.setMovimientos = (fn) => { s.movimientos = typeof fn === 'function' ? fn(s.movimientos) : fn; };
    s.setConteos = (fn) => { s.conteos = typeof fn === 'function' ? fn(s.conteos) : fn; };
    s.registrarAuditoria = () => {}; s.localActivoId = 'L'; s.empresaActivaId = 'E';
    s.obtenerContextoActor = () => ({ rol: 'Propietario', actorId: 'a', actorNombre: 'A', empresaId: 'E', localId: 'L' });
    s.logica = () => crearLogicaConteos(s);
    s.vender = (n, dePiso = true) => s.setProductos((ps) => ps.map((p) => ({ ...p, stock: p.stock - n, stockPisoVenta: dePiso ? p.stockPisoVenta - n : p.stockPisoVenta })));
    return s;
  };
  const enviado = [];
  w.__pm12StockAtomico = { aplicar: async (conteo, plan, bases) => { enviado.push({ plan, bases }); return { ok: true, ajustados: plan.length ? 1 : 0, traspasados: [] }; } };
  const item = (s) => s.conteos[0].items[0];

  // 1
  {
    w.__nubeActiva = true;
    const s = montar();
    s.logica().actualizarConteoItem('c1', 'AGUA', 'conteo', '133');
    const it = item(s);
    ok(`${file} 1a. la línea guarda contadoEn y el stock de ese momento`, it.conteo === '133' && typeof it.contadoEn === 'string' && !Number.isNaN(Date.parse(it.contadoEn)) && it.stockAlContar === 133 && it.pisoAlContar === 33 && it.deficitAlContar === 0, JSON.stringify(it));
    s.logica().actualizarConteoItem('c1', 'AGUA', 'conteo', '');
    const it2 = item(s);
    ok(`${file} 1b. al borrar la cantidad se quitan`, it2.conteo === '' && !it2.contadoEn && it2.stockAlContar == null, JSON.stringify(it2));
  }
  // 2
  {
    w.__nubeActiva = true; enviado.length = 0;
    const s = montar();
    s.logica().actualizarConteoItem('c1', 'AGUA', 'conteo', '133');
    s.vender(5);
    const r = await s.logica().aplicarAjustes('c1');
    const e = enviado[0];
    ok(`${file} 2a. contar 133 y vender 5: no se envía ajuste`, r.ok === true && e && e.plan.length === 0, JSON.stringify({ r, plan: e?.plan?.map((x) => [x.camposExtra.pm12PlanLeg, x.cantidad]) }));
    ok(`${file} 2b. la base enviada es la del momento de contar, con contadoEn`, e && e.bases[0].stock === 133 && e.bases[0].stockPisoVenta === 33 && e.bases[0].contadoEn === item(s).contadoEn, JSON.stringify(e?.bases));
  }
  // 3
  {
    w.__nubeActiva = true; enviado.length = 0;
    const s = montar();
    s.logica().actualizarConteoItem('c1', 'AGUA', 'conteo', '130');
    s.vender(5);
    await s.logica().aplicarAjustes('c1');
    const legs = enviado[0]?.plan.map((x) => [x.camposExtra.pm12PlanLeg, x.cantidad]);
    ok(`${file} 3. contar 130 y vender 5: ajuste −3`, JSON.stringify(legs) === JSON.stringify([['inventario-total', -3]]), JSON.stringify(legs));
  }
  // 4
  {
    w.__nubeActiva = true; enviado.length = 0;
    const s = montar({ stock: 20, piso: 15 });
    s.logica().actualizarConteoItem('c1', 'AGUA', 'conteo', '10');
    s.vender(2);
    await s.logica().aplicarAjustes('c1');
    const legs = enviado[0]?.plan.map((x) => [x.camposExtra.pm12PlanLeg, x.cantidad]);
    ok(`${file} 4. el límite del piso usa el piso al contar (15 → −5)`, JSON.stringify(legs) === JSON.stringify([['inventario-total', -10], ['total-limite-piso', -5]]), JSON.stringify(legs));
  }
  // 5
  {
    w.__nubeActiva = undefined;
    const s = montar();
    s.logica().actualizarConteoItem('c1', 'AGUA', 'conteo', '133');
    s.vender(5);
    const r = await s.logica().aplicarAjustes('c1');
    ok(`${file} 5. modo local: contar 133, vender 5, aplicar → 128`, r.ok === true && s.productos[0].stock === 128, JSON.stringify({ r, stock: s.productos[0].stock }));
  }
  // 6
  {
    w.__nubeActiva = true; enviado.length = 0;
    const s = montar({ conteo: { items: [{ productoId: 'AGUA', conteo: 130 }] } });
    s.vender(5);
    await s.logica().aplicarAjustes('c1');
    const e = enviado[0];
    ok(`${file} 6. conteo antiguo sin contadoEn: contra el stock actual, sin contadoEn`, e && e.plan.length === 1 && e.plan[0].cantidad === 2 && e.bases[0].stock === 128 && !('contadoEn' in e.bases[0]), JSON.stringify(e));
  }
  // 7
  {
    w.__nubeActiva = true;
    const s = montar({ conteo: { modeloStock: 'ESPACIOS', items: [{ productoId: 'AGUA', espacioId: 'S1', cantidadBase: 10, revisionBase: 'r1' }] } });
    s.logica().actualizarConteoItem('c1', 'AGUA', 'conteo', '9');
    ok(`${file} 7. conteo por espacios: no se añade contadoEn`, !('contadoEn' in item(s)) && item(s).conteo === '9', JSON.stringify(item(s)));
  }
}

// 8. La pantalla muestra la diferencia contra la misma base que se aplica
for (const file of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = fs.readFileSync(file, 'utf8');
  const ini = src.indexOf('  function referenciaSistema(p22, item = null) {');
  const fin = src.indexOf('\n  }\n', ini);
  const cuerpo = src.slice(ini, fin + 4);
  let referenciaSistema;
  try { referenciaSistema = new Function('esEspacial', 'esPisoVenta', 'esAlmacen', 'activo', cuerpo + '; return referenciaSistema;')(false, false, false, { items: [] }); } catch (e) { referenciaSistema = null; }
  const p = { stock: 128, stockPisoVenta: 28 };
  const it = { productoId: 'AGUA', conteo: '130', contadoEn: '2026-12-22T10:00:00.000Z', stockAlContar: 133, pisoAlContar: 33, deficitAlContar: 0 };
  ok(`${file} 8a. la diferencia en pantalla usa el stock al contar (133)`, referenciaSistema && referenciaSistema(p, it) === 133, String(referenciaSistema && referenciaSistema(p, it)));
  ok(`${file} 8b. sin contadoEn, el stock actual (128)`, referenciaSistema && referenciaSistema(p, { productoId: 'AGUA', conteo: '130' }) === 128);
  ok(`${file} 8c. la tabla y el resumen de texto pasan la línea`, !/referenciaSistema\(d2\.producto\)/.test(src) && (src.match(/referenciaSistema\(d2\.producto, d2\.item\)/g) || []).length === 2);
}

for (const r of res) console.log(`${r.ok ? '[OK]  ' : '[FAIL]'} ${r.nombre}${r.det ? ' — ' + String(r.det).slice(0, 300) : ''}`);
const fallos = res.filter((r) => !r.ok).length;
console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
