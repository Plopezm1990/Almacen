/**
 * Contrato de H-52: el historial y el resumen del día se refrescan al cerrar una cuenta ya pagada (tarjeta) y la venta sale completa.
 *
 *   node tests/rediseno/h52-historial-refresca-tras-cobrar-contract.mjs
 *   H52_FUENTE=/ruta/otra/fuente.js node tests/rediseno/h52-...   (para comprobar que el código anterior falla)
 *
 * Hallado en la verificación en QA del 28/11/2026 y repetido el 29/11: tras cobrar, «Ventas del día» y el historial no mostraban la venta nueva hasta recargar, y la que sí aparecía salía sin medio
 * de pago («—») y con totales de más. Dos causas:
 *   1. «Cerrar cuenta pagada» (la tarjeta que se aprueba después) no refrescaba stock y movimientos; el camino del efectivo sí.
 *   2. Las llamadas al refresco desde el cobro no pasan `empresaId`, y las consultas que enlazan cada movimiento con su ticket, su cobro y su venta filtraban por `empresa_id = null`.
 * Se ejecuta el código REAL de `sincronizarStockPm07` contra un servidor falso que respeta los filtros, y se fija el cableado.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { fuenteConMotorINV31 } from '../helpers/motor-stock-inv31.mjs'; // INV-31: el motor de stock vive en su propio archivo

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const src = fuenteConMotorINV31(await readFile(process.env.H52_FUENTE || path.join(raiz, 'fuente.js'), 'utf8'));
const espejo = fuenteConMotorINV31(await readFile(path.join(raiz, 'source-recovery/fuente-recuperado.js'), 'utf8'));

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

// ---------- A: la función real, contra un servidor falso ----------
const ini = src.indexOf('async function sincronizarStockPm07(');
const fin = ini >= 0 ? src.indexOf('\n}\n', ini) : -1;
check('A0 existe sincronizarStockPm07', ini > 0 && fin > ini);

const TABLAS = {
  stock_estado: [{ empresa_id: 'E1', local_id: 'L1', producto_id: 'p1', almacen: 4, piso: 0, total: 4, minimo: 0, bajo_minimo: false, fraccionable: false, precision_cantidad: 0, local_operable: true }],
  // La línea de pedido es un uuid, como en la base real (INV-13 paso 5d: el motor solo pide uuid a pedido_lineas).
  movimientos_stock: [{ id: 'm1', operation_id: 'op1', tipo: 'VENTA', empresa_id: 'E1', local_id: 'L1', producto_id: 'p1', delta_almacen: -1, delta_piso: 0, delta_total: -1, cantidad: 1, datos: { linea_id: '0b52a1c0-0000-4000-8000-000000000001' }, created_at: '2026-11-29T00:04:30.000Z' }],
  pedido_lineas: [{ id: '0b52a1c0-0000-4000-8000-000000000001', pedido_id: 'pe1', precio_unitario: 1, base: 0.83, impuestos: 0.17, total: 1, snapshot_comercial: { impuesto_pct: 21 } }],
  pedidos_tpv: [{ id: 'pe1', cuenta_id: 'c1', empresa_id: 'E1', local_id: 'L1' }],
  checkouts: [{ id: 'ck1', cuenta_id: 'c1', estado: 'COMPLETADO', completed_at: '2026-11-29T00:04:40.000Z', empresa_id: 'E1', local_id: 'L1' }],
  pagos: [{ checkout_id: 'ck1', medio: 'TARJETA', estado: 'CONFIRMADO', importe_objetivo: 1, importe_recibido: null, cambio_entregado: null, created_at: '2026-11-29T00:04:35.000Z', empresa_id: 'E1', local_id: 'L1' }],
  checkout_ventas: [{ checkout_id: 'ck1', venta_fiscal_id: 'vf1', importe_objetivo: 1, empresa_id: 'E1', local_id: 'L1' }]
};

function servidorFalso(tablas) {
  const consultas = [];
  return {
    consultas,
    from(tabla) {
      const q = { tabla, eqs: [] };
      consultas.push(q);
      const cadena = {
        select() { return cadena; },
        eq(col, val) { q.eqs.push([col, val]); return cadena; },
        in() { return cadena; },
        order() { return cadena; },
        limit() { return cadena; },
        then(ok, ko) {
          const filas = (tablas[tabla] || []).filter((f) => q.eqs.every(([c, v]) => !(c in f) || f[c] === v));
          return Promise.resolve({ data: filas, error: null }).then(ok, ko);
        }
      };
      return cadena;
    }
  };
}

async function ejecutar(tablas, args) {
  const srv = servidorFalso(tablas);
  const win = { __nubeActiva: true, getSupabaseClient: async () => srv };
  const sincronizar = new Function('window', 'todayISO', `${src.slice(ini, fin + 3)}\nreturn sincronizarStockPm07;`)(win, () => '2026-11-29');
  let aplicar = null;
  const res = await sincronizar({ setProductos: () => {}, setMovimientos: (f) => { aplicar = f; }, ...args });
  return { srv, res, movimientos: aplicar ? aplicar([]) : null };
}

if (ini > 0 && fin > ini) {
  const sinEmpresa = await ejecutar(TABLAS, { localActivoId: 'L1' });
  const m = sinEmpresa.movimientos?.[0];
  check('A1 sin `empresaId` (como las llamadas desde el cobro) la venta sale con su medio de pago', m?.medioPago === 'Tarjeta', String(m?.medioPago));
  check('A2 y enlazada a su cuenta y a su venta fiscal (para agruparla con su ticket)', m?.cuentaId === 'c1' && m?.ventaFiscalId === 'vf1', `${m?.cuentaId}/${m?.ventaFiscalId}`);
  const conEmpresa = await ejecutar(TABLAS, { empresaId: 'E1', localActivoId: 'L1' });
  const m2 = conEmpresa.movimientos?.[0];
  check('A3 con `empresaId` explícito sigue igual', m2?.medioPago === 'Tarjeta' && m2?.ventaFiscalId === 'vf1');
  const nulos = sinEmpresa.srv.consultas.filter((q) => q.eqs.some(([c, v]) => c === 'empresa_id' && (v === null || v === undefined)));
  check('A4 ninguna consulta filtra por `empresa_id = null`', nulos.length === 0, nulos.map((q) => q.tabla).join(','));
  const vacia = await ejecutar({ ...TABLAS, movimientos_stock: [] }, { localActivoId: 'L1' });
  const sinCadena = vacia.srv.consultas.filter((q) => ['pedidos_tpv', 'checkouts', 'pagos', 'checkout_ventas'].includes(q.tabla));
  check('A5 sin movimientos no se consulta nada de tickets ni cobros', sinCadena.length === 0 && vacia.res?.ok === true);
}

// ---------- B: cableado (fuente.js y su espejo) ----------
for (const [nombre, t] of [['fuente.js', src], ['source-recovery/fuente-recuperado.js', espejo]]) {
  const tiene = (id, x) => check(`${id} [${nombre}]`, t.includes(x));
  tiene('B1 la empresa para enlazar tickets se toma de los movimientos si no la dan', 'const empresaTicketId = empresaId || movs.find((m4) => m4?.empresa_id)?.empresa_id || null;');
  for (const tabla of ['pedidos_tpv', 'checkouts', 'pagos', 'checkout_ventas']) {
    check(`B2 ${tabla} se filtra por la empresa resuelta [${nombre}]`, new RegExp(`from\\("${tabla}"\\)\\.select\\("[^"]*"\\)\\.eq\\("empresa_id", empresaTicketId\\)`).test(t));
  }
  // D-28b: el cierre va detrás de dar por servido el pedido de una cuenta de día cerrado.
  const iCierre = t.indexOf('const cierreCuenta = servidoD28.ok\n          ? await cerrarCuentaPagadaF4(recuperada.cuentaId, checkoutCompletado.id, recuperada.cuentaVersion, terminal)');
  const iFin = iCierre >= 0 ? t.indexOf('estadoCerrado.mensaje = `Cobro confirmado, pero la cuenta sigue abierta', iCierre) : -1;
  const tramo = iCierre >= 0 && iFin > iCierre ? t.slice(iCierre, iFin) : '';
  check(`B3 al cerrar una cuenta ya pagada se refrescan stock y movimientos, con la empresa [${nombre}]`, tramo.includes('await sincronizarStockPm07({ setProductos, setMovimientos, empresaId, localActivoId });'));
  check(`B4 el refresco va después de emitir el documento fiscal y no puede hacer fallar el cierre [${nombre}]`, tramo.indexOf('prepararTicketFiscalQa') > 0 && tramo.indexOf('prepararTicketFiscalQa') < tramo.indexOf('sincronizarStockPm07') && /try \{\s*await sincronizarStockPm07\(\{[^}]*\}\);\s*\} catch \{/.test(tramo));
}

console.log(fallos === 0 ? 'H52_HISTORIAL_REFRESCA_TRAS_COBRAR_CONTRACT=PASS' : `H52_HISTORIAL_REFRESCA_TRAS_COBRAR_CONTRACT=FAIL (${fallos})`);
process.exitCode = fallos === 0 ? 0 : 1;
