// INV-13 (auditoría de Inventario, fase 4, entrega 4, paso 5c): «Anular venta» en una venta con ticket.
//
// La prueba del paso 5 en QA-A2 (24/12/2026) vio que «Anular venta» del historial del TPV fallaba con una
// venta con receta. Al mirarlo a fondo fallaba con TODAS las ventas cobradas con ticket desde el 30/10/2026
// (7a48a6df): el historial agrupa la venta por su ticket (venta fiscal o cuenta del TPV) y envía ese número
// al servidor, que busca la operación de stock y responde «venta_stock_no_encontrada». Y aunque se enviara
// el número bueno, anular solo el stock dejaría el dinero en la caja y el ticket fiscal emitido.
//
// Decisión (24/12/2026, «lo más recomendado»): en una venta con ticket no se ofrece «Anular venta». Se
// explica por qué y se lleva a «Reembolso económico» (dinero y ticket) o a «Devolución de cliente» (producto
// al stock). Los platos con receta no vuelven al stock. «Anular» sigue en las ventas sin ticket (modo local).
//
// E  fuente.js y su espejo: funciones nuevas o cambiadas iguales; versión en index.html.
// T  qué venta tiene ticket (función REAL).
// P  qué pago se deja elegido en «Reembolso económico» al llegar desde una venta (función REAL).
// A  el aviso REAL montado con React 18 en jsdom: textos, botones y adónde lleva cada uno.
// R  «Devoluciones» REAL abierta en «Reembolso económico» con el pago de la venta ya elegido (cliente falso).
// W  el historial, Devoluciones y la aplicación están conectados.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/inv13-paso5c-venta-con-ticket-runtime.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const depsDir = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
if (!depsDir) {
  console.error('CFG6_UI_DEPS no está definido: indica una carpeta con node_modules (react@18.3.1, react-dom@18.3.1 y jsdom).');
  process.exit(2);
}
const require = createRequire(join(resolve(depsDir), 'package.json'));
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'https://preview.test/', pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const act = React.act;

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
function interna(texto, nombre) {
  const i = texto.indexOf('\n  function ' + nombre + '(');
  if (i < 0) return null;
  const j = texto.indexOf('\n  }\n', i);
  return texto.slice(i + 1, j + 5);
}

// ---------- E ----------
const NUEVAS = ['ventaConTicketTPV', 'pagoInicialReembolsoB08', 'AvisoVentaConTicketTPV'];
const CAMBIADAS = ['VentaRapida', 'Devoluciones', 'ReembolsosEconomicosB08', 'GestionAlmacen'];
for (const n of [...NUEVAS, ...CAMBIADAS]) {
  const f = extraer(fuente, n), e = extraer(espejo, n);
  check(`E0 [${n}] está en fuente.js y es igual en el espejo`, !!f && f === e);
}
check('E1 index.html carga la versión nueva de fuente.js', /fuente\.js\?v=(inv13p6-20261224|inv13p8-20261224|inv33p1-20261225|inv24p1-20261225|inv33s1-20261225|inv22f1-20261225|inv14l1-20261225|f5e5h1-20261225|f5e6h1-20261225|lst1-20261226|inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(indexHtml), (indexHtml.match(/fuente\.js\?v=[^"']+/) || [])[0]);
// ---------- W: conexiones ----------
const vr = extraer(fuente, 'VentaRapida');
const det = interna(vr, 'renderHistorialVentasDetalle') || '';
check('W1 el TPV recibe adónde ir para corregir una venta con ticket', /^function VentaRapida\(\{[^}]*\birADevoluciones = null\b/.test(vr));
const iReemb = det.indexOf('v22.estado === "ACTIVA" && v22.reembolsadaTotal ?');
const iTicket = det.indexOf('v22.estado === "ACTIVA" && ventaConTicketTPV(v22) ? h3(AvisoVentaConTicketTPV, { venta: v22, irADevoluciones })');
const iAnular = det.indexOf('v22.estado === "ACTIVA" && anularVenta && puedeAnularVenta ? h3(Btn, { variant: "danger"');
check('W2 en el detalle, una venta con ticket enseña el aviso en lugar de «Anular venta»', iReemb >= 0 && iTicket > iReemb && iAnular > iTicket, { iReemb, iTicket, iAnular });
const dev = extraer(fuente, 'Devoluciones');
check('W3 Devoluciones recibe por dónde abrirse y el cobro de la venta', /^function Devoluciones\(\{[^}]*\bvistaInicial = ""[^}]*\bcheckoutIdInicial = ""/.test(dev)
  && dev.includes('import_react4.default.useState(vistaInicial === "reembolso" ? "reembolso" : "cliente")')
  && dev.includes('h3(ReembolsosEconomicosB08, { empresaId, localId, rolPerfil, checkoutIdInicial })'));
const b08 = extraer(fuente, 'ReembolsosEconomicosB08');
check('W4 el reembolso elige el pago con la función nueva', /^function ReembolsosEconomicosB08\(\{[^}]*\bcheckoutIdInicial = ""/.test(b08) && b08.includes('pagoInicialReembolsoB08(pagosVista, checkoutIdInicial)'));
const app = extraer(fuente, 'GestionAlmacen');
check('W5 la aplicación pasa al TPV la forma de ir a Devoluciones, solo si el usuario puede abrirla', app.includes('irADevoluciones: puedeConsultarPantallaPM13("devoluciones") ? irADevolucionesDesdeTpv : null'));
check('W6 y va por el cambio de pantalla de siempre (permiso y formulario sin guardar)', /function irADevolucionesDesdeTpv\(vista, checkoutId\) \{\n\s+if \(!cambiarTabPM15\("devoluciones"\)\) return false;/.test(app));
check('W7 Devoluciones recibe la vista y el cobro, y se olvidan al salir de la pantalla',
  app.includes('vistaInicial: destinoDevolucionTpv?.vista || "", checkoutIdInicial: destinoDevolucionTpv?.checkoutId || ""')
  && app.includes('if (tab !== "devoluciones") setDestinoDevolucionTpv(null);'));
check('W8 el historial sigue guardando de cada venta su cuenta, su cobro y su ticket', vr.includes('cuentaId: lineaConTicket?.cuentaId || null, checkoutId: lineaConTicket?.checkoutId || null, ventaFiscalId: lineaConTicket?.ventaFiscalId || null'));

if (NUEVAS.some((n) => !extraer(fuente, n))) {
  console.log(`INV13_PASO5C_VENTA_CON_TICKET=FAIL (${fallos} fallos; faltan las funciones nuevas)`);
  process.exit(1);
}

// Módulo con el código REAL del espejo. Lo que falte se añade según aparece (los iconos, como dibujos vacíos).
const import_react4 = Object.assign({ default: React }, React);
const icono = (n) => () => React.createElement('svg', { 'data-icono': n, 'aria-hidden': true });
function construir(raices) {
  const nombres = [...raices];
  const iconos = {};
  return {
    nombres, iconos,
    crear() {
      const partes = nombres.map((n) => { const t = extraer(espejo, n); if (!t) throw new Error('no se encuentra ' + n); return t; });
      return new Function('import_react4', 'window', ...Object.keys(iconos), partes.join('\n') + `\nreturn { ${nombres.join(', ')} };`)(import_react4, dom.window, ...Object.values(iconos));
    },
    // Devuelve true si ha podido añadir lo que faltaba.
    completar(error) {
      const m = error instanceof ReferenceError && /^(\w+) is not defined/.exec(error.message);
      if (!m || nombres.includes(m[1]) || iconos[m[1]]) return false;
      if (extraer(espejo, m[1])) { nombres.push(m[1]); return true; }
      if (/^[A-Z]/.test(m[1])) { iconos[m[1]] = icono(m[1]); return true; }
      return false;
    },
  };
}
const esperar = async () => { for (let i = 0; i < 8; i++) await act(async () => { await Promise.resolve(); }); };
// Monta un componente REAL; si le falta algo del código, lo añade y lo vuelve a montar.
async function montar(raices, componente, props) {
  const b = construir([...raices, componente]);
  for (let intento = 0; intento < 80; intento++) {
    const M = b.crear();
    const cont = document.createElement('div');
    document.body.appendChild(cont);
    const root = createRoot(cont);
    const errorOriginal = console.error;
    let capturado = null;
    console.error = (...a) => { if (!capturado) capturado = a.find((x) => x instanceof Error) || null; };
    try {
      await act(async () => { root.render(React.createElement(M[componente], props)); });
      await esperar();
      console.error = errorOriginal;
      if (capturado && b.completar(capturado)) { await act(async () => root.unmount()); cont.remove(); continue; }
      return { M, cont, texto: () => cont.textContent, desmontar: async () => { await act(async () => root.unmount()); cont.remove(); } };
    } catch (e) {
      console.error = errorOriginal;
      try { await act(async () => root.unmount()); } catch {}
      cont.remove();
      if (!b.completar(e)) throw e;
    }
  }
  throw new Error('demasiadas dependencias para ' + componente);
}
const clic = async (boton) => { await act(async () => { boton.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); };
const botones = (cont) => [...cont.querySelectorAll('button')];
const boton = (cont, texto) => botones(cont).find((b) => b.textContent.trim() === texto);

const F = construir(NUEVAS).crear();

// ---------- T: qué venta tiene ticket ----------
check('T1 una venta del modo local (sin cuenta ni ticket) no tiene ticket', F.ventaConTicketTPV({ ventaId: 'op-1', lineas: [{ id: 'm1' }] }) === false);
check('T2 una venta cobrada en una cuenta del TPV tiene ticket', F.ventaConTicketTPV({ ventaId: 'cu-1', cuentaId: 'cu-1' }) === true);
check('T3 una venta con ticket fiscal tiene ticket', F.ventaConTicketTPV({ ventaId: 'vf-1', ventaFiscalId: 'vf-1' }) === true);
check('T4 una venta con cobro (checkout) tiene ticket', F.ventaConTicketTPV({ ventaId: 'op-2', checkoutId: 'ck-1' }) === true);
check('T5 sin venta, no', F.ventaConTicketTPV(null) === false && F.ventaConTicketTPV(undefined) === false);

// ---------- P: el pago que se deja elegido ----------
const PAGOS = [
  { id: 'P1', checkout_id: 'CK0', importeDisponible: 5 },
  { id: 'P2', checkout_id: 'CK1', importeDisponible: 6.6 },
  { id: 'P3', checkout_id: 'CK2', importeDisponible: 0 },
  { id: 'P4', checkout_id: 'CK3', importeDisponible: 2 },
  { id: 'P5', checkout_id: 'CK3', importeDisponible: 3 },
  { id: 7, checkout_id: 99, importeDisponible: 1 },
];
check('P1 elige el único pago de ese cobro con importe por devolver', F.pagoInicialReembolsoB08(PAGOS, 'CK1') === 'P2');
check('P2 un pago ya devuelto del todo no se elige', F.pagoInicialReembolsoB08(PAGOS, 'CK2') === '');
check('P3 con dos pagos (pago mixto) no elige ninguno: lo elige la persona', F.pagoInicialReembolsoB08(PAGOS, 'CK3') === '');
check('P4 sin cobro de origen, o si no está en la lista, no elige', F.pagoInicialReembolsoB08(PAGOS, '') === '' && F.pagoInicialReembolsoB08(PAGOS, 'CK-otro') === '' && F.pagoInicialReembolsoB08(null, 'CK1') === '');
check('P5 compara los identificadores como texto', F.pagoInicialReembolsoB08(PAGOS, '99') === '7');

// ---------- A: el aviso, montado ----------
const RAICES_AVISO = ['Btn', 'C2'];
const NORMAL = { referencia: 'V-1', checkoutId: 'CK1', cuentaId: 'CU1', lineas: [{ productoId: 'REF', ventaConReceta: false }] };
const RECETA = { referencia: 'V-2', checkoutId: 'CK2', cuentaId: 'CU2', lineas: [{ productoId: 'BOC', ventaConReceta: true }] };
const MIXTA = { referencia: 'V-3', checkoutId: 'CK3', cuentaId: 'CU3', lineas: [{ productoId: 'BOC', ventaConReceta: true }, { productoId: 'REF' }] };
{
  const llamadas = [];
  const v = await montar(RAICES_AVISO, 'AvisoVentaConTicketTPV', { venta: NORMAL, irADevoluciones: (vista, ck) => { llamadas.push([vista, ck]); return true; } });
  const tx = v.texto();
  check('A1 explica por qué no se anula', tx.includes('Esta venta se cobró con ticket') && tx.includes('No se anula desde aquí: la caja y el ticket fiscal quedarían sin corregir.'), tx);
  check('A2 dice qué usar para el dinero y para el producto', tx.includes('Para devolver el dinero, usa «Reembolso económico».') && tx.includes('Si el cliente devuelve el producto, usa «Devolución de cliente»: vuelve al stock.'), tx);
  check('A3 no ofrece «Anular venta» y no habla de recetas si no las hay', !tx.includes('Anular venta') && !tx.includes('receta'), tx);
  check('A4 se identifica en la pantalla', !!v.cont.querySelector('[data-venta-con-ticket="1"]'));
  const bR = boton(v.cont, 'Reembolso económico'), bD = boton(v.cont, 'Devolución de cliente');
  check('A5 dos botones: «Reembolso económico» y «Devolución de cliente»', !!bR && !!bD, botones(v.cont).map((b) => b.textContent));
  if (bR) await clic(bR);
  if (bD) await clic(bD);
  check('A6 cada botón lleva a su apartado de Devoluciones con el cobro de la venta', JSON.stringify(llamadas) === JSON.stringify([['reembolso', 'CK1'], ['cliente', 'CK1']]), llamadas);
  await v.desmontar();
}
{
  const v = await montar(RAICES_AVISO, 'AvisoVentaConTicketTPV', { venta: RECETA, irADevoluciones: () => true });
  const tx = v.texto();
  check('A7 venta solo con receta: sin «Devolución de cliente», que no la podría devolver al stock', !!boton(v.cont, 'Reembolso económico') && !boton(v.cont, 'Devolución de cliente') && !tx.includes('usa «Devolución de cliente»'), botones(v.cont).map((b) => b.textContent));
  check('A8 y explica lo de los ingredientes', tx.includes('Los platos con receta no vuelven al stock: sus ingredientes ya se gastaron. Si un plato no llegó a hacerse, ajusta a mano el stock de sus ingredientes.'), tx);
  await v.desmontar();
}
{
  const v = await montar(RAICES_AVISO, 'AvisoVentaConTicketTPV', { venta: MIXTA, irADevoluciones: () => true });
  const tx = v.texto();
  check('A9 venta con platos con receta y productos normales: los dos botones y la nota de recetas', !!boton(v.cont, 'Reembolso económico') && !!boton(v.cont, 'Devolución de cliente') && tx.includes('Los platos con receta no vuelven al stock'), tx);
  await v.desmontar();
}
{
  const v = await montar(RAICES_AVISO, 'AvisoVentaConTicketTPV', { venta: NORMAL, irADevoluciones: null });
  const tx = v.texto();
  check('A10 sin acceso a Devoluciones: sin botones y dice a quién pedírselo', botones(v.cont).length === 0 && tx.includes('Tu usuario no tiene acceso a Devoluciones. Pídeselo al Encargado o al Propietario.'), tx);
  await v.desmontar();
}

// ---------- R: Devoluciones abierta en «Reembolso económico» con el pago ya elegido ----------
function clienteFalso(respuestas) {
  const consultas = [];
  return {
    consultas,
    from(tabla) {
      const c = { tabla, ops: [] };
      consultas.push(c);
      const o = {};
      for (const met of ['select', 'eq', 'gte', 'order', 'limit', 'in']) o[met] = (...a) => { c.ops.push([met, ...a]); return o; };
      const res = () => Promise.resolve(respuestas[tabla] || { data: [], error: null });
      o.maybeSingle = () => res();
      o.then = (ok, ko) => res().then(ok, ko);
      return o;
    },
    auth: { getSession: async () => ({ data: { session: { user: { id: 'U1' } } } }) },
  };
}
const CHECKOUTS = [{ id: 'CK1', currency_code: 'EUR', estado: 'COMPLETADO', operating_day: '2026-12-24', created_at: '2026-12-24T10:00:00Z' }, { id: 'CK3', currency_code: 'EUR', estado: 'COMPLETADO', operating_day: '2026-12-24', created_at: '2026-12-24T11:00:00Z' }];
const PAGOS_SRV = [
  { id: 'P2', checkout_id: 'CK1', medio: 'EFECTIVO', estado: 'CONFIRMADO', importe_objetivo: 6.6, created_at: '2026-12-24T10:00:01Z' },
  { id: 'P4', checkout_id: 'CK3', medio: 'TARJETA', estado: 'CONFIRMADO', importe_objetivo: 2, created_at: '2026-12-24T11:00:01Z' },
  { id: 'P5', checkout_id: 'CK3', medio: 'EFECTIVO', estado: 'CONFIRMADO', importe_objetivo: 3, created_at: '2026-12-24T11:00:02Z' },
];
const respuestas = { checkouts: { data: CHECKOUTS, error: null }, pagos: { data: PAGOS_SRV, error: null }, reembolsos: { data: [], error: null } };
const BASE_DEV = { productos: [], proveedores: [], devoluciones: [], movimientos: [], empresaId: 'E1', localId: 'L1', rolPerfil: '' };
dom.window.__nubeActiva = true;
dom.window.getSupabaseClient = async () => clienteFalso(respuestas);
{
  const v = await montar([], 'Devoluciones', { ...BASE_DEV, vistaInicial: 'reembolso', checkoutIdInicial: 'CK1' });
  const sel = v.cont.querySelector('select');
  check('R1 llegando desde una venta, Devoluciones se abre en «Reembolso económico»', v.texto().includes('Pago original') && v.texto().includes('Solicitar reembolso'), v.texto().slice(0, 300));
  check('R2 con el pago de esa venta ya elegido', !!sel && sel.value === 'P2', sel && sel.value);
  await v.desmontar();
}
{
  const v = await montar([], 'Devoluciones', { ...BASE_DEV, vistaInicial: 'reembolso', checkoutIdInicial: 'CK3' });
  const sel = v.cont.querySelector('select');
  check('R3 pago mixto (dos pagos): no elige ninguno', !!sel && sel.value === '', sel && sel.value);
  await v.desmontar();
}
{
  const v = await montar([], 'Devoluciones', { ...BASE_DEV });
  check('R4 entrando normal, Devoluciones se abre en «De cliente», como siempre', !v.texto().includes('Pago original'), v.texto().slice(0, 300));
  await v.desmontar();
}
{
  const v = await montar([], 'Devoluciones', { ...BASE_DEV, vistaInicial: 'cliente', checkoutIdInicial: 'CK1' });
  check('R5 desde «Devolución de cliente» se abre en «De cliente»', !v.texto().includes('Pago original'), v.texto().slice(0, 300));
  await v.desmontar();
}

console.log(`INV13_PASO5C_VENTA_CON_TICKET=${fallos ? 'FAIL' : 'OK'}${fallos ? ` (${fallos} fallos)` : ''}`);
process.exit(fallos ? 1 : 0);
