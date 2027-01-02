// INV-14 (fase 4, entrega 5): lotes en pantalla.
//
// El problema: lo que quedaba de cada lote se estimaba en el equipo, no había forma de buscar un lote
// para una retirada ni de bloquearlo, y la caja no avisaba de nada.
//
// E  fuente.js y su copia legible: las piezas son idénticas; el programa lee los lotes del servidor,
//    las caducidades los usan para el local abierto, Mermas y «Caducidades próximas» abren el buscador
//    y la caja avisa al añadir un producto con un lote bloqueado.
// P  las reglas REALES: caducidades desde los lotes del servidor, lotes bloqueados por producto, textos
//    del aviso en caja, fechas, cantidades, nombres de los destinos y mensajes de error.
// R  el buscador REAL montado con React 18 en jsdom contra un servidor falso: simulacro de retirada
//    (buscar, ver de dónde vino y en qué se usó), bloquear con motivo, desbloquear, apuntar lo que queda
//    como merma, errores y permisos.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/inv14-lotes-ui-runtime.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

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

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}
function extraer(texto, nombre) {
  let i = texto.indexOf('\nfunction ' + nombre + '(');
  if (i < 0) i = texto.indexOf('\nasync function ' + nombre + '(');
  if (i >= 0) { const j = texto.indexOf('\n}\n', i); return texto.slice(i + 1, j + 3); }
  i = texto.indexOf('\nvar ' + nombre + ' = ');
  if (i < 0) return null;
  const re = /\n(?![\s}\])])/g; re.lastIndex = i + 1; const m = re.exec(texto);
  return texto.slice(i + 1, m ? m.index + 1 : texto.length);
}

// ---------- E ----------
const PIEZAS = ['ETIQUETAS_DESTINO_INV14', 'etiquetaDestinoLoteINV14', 'cantidadLoteINV14', 'fechaLoteINV14', 'textoErrorLoteINV14',
  'lotesCaducidadServidorINV14', 'lotesBloqueadosPorProductoINV14', 'textoAvisoLoteBloqueadoINV14', 'avisoAlAgregarINV14', 'SIN_LOTES_SERVIDOR_INV14', 'usarLotesINV14', 'BuscadorLotesINV14'];
const faltan = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas de lotes existen y la copia legible es idéntica', faltan.length === 0, faltan.join(', '));

for (const [nombre, t] of [['fuente', fuente], ['espejo', espejo]]) {
  const app = extraer(t, 'GestionAlmacen') || '';
  check(`E2 [${nombre}] el programa lee los lotes del servidor del local abierto`, app.includes('usarLotesINV14({ empresaId: empresaDelLocalActivo?.id || "", localId: localActivoId || "", version: movimientosDelLocalActivo.length })'));
  check(`E3 [${nombre}] las caducidades del local abierto salen de los lotes del servidor`, app.includes('lotesCaducidadServidorINV14(lotesServidorINV14.lotes, productos)') && app.includes('localDeProducto.get(l22.productoId) !== servidorINV14'));
  check(`E4 [${nombre}] la caja recibe los lotes bloqueados`, app.includes('lotesBloqueadosINV14: lotesBloqueadosTpvINV14') && app.includes('lotesBloqueadosPorProductoINV14(lotesServidorINV14.lotes)'));
  check(`E5 [${nombre}] Mermas y el panel reciben el buscador`, app.includes('lotesINV14: lotesPantallaINV14') && app.includes('lotesINV14: localInformeId && localInformeId === localActivoId ? lotesPantallaINV14 : null'));
  const panel = extraer(t, 'Dashboard') || '';
  check(`E6 [${nombre}] «Caducidades próximas» abre el buscador y marca los bloqueados`, panel.includes('createElement(BuscadorLotesINV14, {') && panel.includes('"Buscar un lote"') && panel.includes('l22.bloqueado ? " \\xB7 bloqueado" : ""'));
  const mermas = extraer(t, 'Mermas') || '';
  check(`E7 [${nombre}] Mermas tiene «Buscar un lote»`, mermas.includes('createElement(BuscadorLotesINV14, {') && mermas.includes('" Buscar un lote"'));
  const tpv = extraer(t, 'VentaRapida') || '';
  check(`E8 [${nombre}] la caja avisa al añadir un producto con un lote bloqueado, sin bloquear la venta`, tpv.includes('const avisoINV14 = avisoAlAgregarINV14(lotesBloqueadosINV14, producto);') && tpv.includes('if (avisoINV14) setAvisoLoteINV14(avisoINV14);') && tpv.includes('avisoLoteINV14 ? ') && tpv.includes('lotesBloqueadosINV14 = null'));
}
check('E9 index.html pide una versión nueva de fuente.js', /fuente\.js\?v=(inv14l1-20261225|f5e5h1-20261225|f5e6h1-20261225|lst1-20261226|inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(leer('index.html')));
if (faltan.length) { console.log(`\nINV14_LOTES_UI=FAIL (${fallos})`); process.exit(1); }

// ---------- montaje ----------
const import_react4 = Object.assign({ default: React }, React);
const Icono = (nombre) => (props) => React.createElement('svg', { 'data-icono': nombre, width: props?.size || 16 });
const C2 = { ink: '#111', inkSoft: '#555', line: '#ccc', surface: '#fff', surfaceSoft: '#eee', accent: '#e43', accentSoft: '#fee', bg: '#fafafa',
  red: '#c00', redSoft: '#fdd', green: '#080', greenSoft: '#dfd', amber: '#a60', amberSoft: '#ffe', divider: '#ddd' };
function Btn({ children, onClick, variant, disabled, ariaLabel, small }) {
  return React.createElement('button', { type: 'button', onClick, disabled, 'aria-label': ariaLabel, 'data-variant': variant || 'primary', 'data-small': small ? '1' : '0' }, children);
}
function Modal({ children, title, onClose }) {
  return React.createElement('div', { role: 'dialog', 'aria-label': title }, React.createElement('h2', null, title),
    React.createElement('button', { type: 'button', 'aria-label': 'Cerrar', onClick: onClose }, '×'), children);
}
const M = new Function('import_react4', 'window', 'C2', 'Btn', 'Modal', 'Search', 'Lock', 'LockOpen',
  PIEZAS.map((n) => extraer(espejo, n)).join('\n') + `\nreturn { ${PIEZAS.join(', ')} };`,
)(import_react4, dom.window, C2, Btn, Modal, Icono('search'), Icono('lock'), Icono('lock-open'));

// ---------- P ----------
{
  const hoy = new Date(2026, 11, 25, 15, 30);
  const productos = [{ id: 'YOGUR', nombre: 'Yogur natural' }, { id: 'NATA', nombre: 'Nata 1L' }];
  const servidor = [
    { id: 'u1', clave: 'A1-0-Yogur', productoId: 'YOGUR', lote: 'L-A', caducidad: '2027-01-10', saldo: 8, recibido: 10, estimado: false, bloqueado: false, anulado: false, albaranNumero: 'ALB-1', proveedorId: 'P1' },
    { id: 'u2', clave: 'A1-1-Yogur', productoId: 'YOGUR', lote: 'L-B', caducidad: '2026-12-24', saldo: 2, recibido: 5, estimado: true, bloqueado: true, bloqueoMotivo: 'Retirada', anulado: false, albaranNumero: 'ALB-1', proveedorId: 'P1' },
    { id: 'u3', clave: 'A2-0-Nata', productoId: 'NATA', lote: 'N-1', caducidad: null, saldo: 3, recibido: 3, estimado: false, bloqueado: true, bloqueoMotivo: '', anulado: false },
    { id: 'u4', clave: 'A3-0-Nata', productoId: 'NATA', lote: 'N-2', caducidad: '2027-01-01', saldo: 0, recibido: 3, estimado: false, bloqueado: false, anulado: false },
    { id: 'u5', clave: 'A4-0-Otro', productoId: 'OTRO', lote: 'O-1', caducidad: '2026-12-26', saldo: 1.5, recibido: 2, estimado: false, bloqueado: false, anulado: false },
  ];
  const filas = M.lotesCaducidadServidorINV14(servidor, productos, hoy);
  check('P1 caducidades: solo lotes con fecha y saldo, del que caduca antes al que caduca después', filas.map((f) => f.lote).join() === 'L-B,O-1,L-A', filas.map((f) => f.lote));
  const lb = filas[0];
  check('P2 con la forma que usa el panel: clave del programa, días, unidades, aproximado y bloqueo',
    lb.id === 'A1-1-Yogur' && lb.loteServidorId === 'u2' && lb.dias === -1 && lb.unidades === 2 && lb.parcial === true && lb.bloqueado === true
    && lb.nombre === 'Yogur natural' && lb.albaran === 'ALB-1' && lb.proveedorId === 'P1' && lb.caducidad === '2026-12-24', lb);
  check('P3 producto sin ficha: lo dice', filas[1].nombre === 'Producto sin ficha' && filas[1].dias === 1 && filas[1].unidades === 1.5, filas[1]);
  check('P4 una lista que no es lista no rompe', M.lotesCaducidadServidorINV14(null, null, hoy).length === 0);
  const bloq = M.lotesBloqueadosPorProductoINV14(servidor);
  check('P5 lotes bloqueados con saldo, por producto', Object.keys(bloq).sort().join() === 'NATA,YOGUR' && bloq.YOGUR[0].lote === 'L-B' && bloq.YOGUR[0].motivo === 'Retirada' && bloq.NATA.length === 1, bloq);
  check('P6 sin lotes: ningún producto bloqueado', Object.keys(M.lotesBloqueadosPorProductoINV14(undefined)).length === 0);
  const t1 = M.textoAvisoLoteBloqueadoINV14('Yogur natural', bloq.YOGUR);
  check('P7 aviso en caja con un lote: nombre, lote y motivo, y que la venta sigue', t1 === '«Yogur natural» tiene un lote bloqueado (L-B: Retirada). Comprueba que no vendes unidades de ese lote.', t1);
  const t2 = M.textoAvisoLoteBloqueadoINV14('Nata 1L', [{ lote: 'N-1', motivo: '' }, { lote: '', motivo: 'x' }]);
  check('P8 aviso con varios lotes', t2 === '«Nata 1L» tiene 2 lotes bloqueados (N-1, sin código). Comprueba que no vendes unidades de esos lotes.', t2);
  check('P14 al añadir a caja un producto con lote bloqueado sale el aviso; sin lote bloqueado, nada',
    M.avisoAlAgregarINV14(bloq, { id: 'YOGUR', nombre: 'Yogur natural' }) === t1 && M.avisoAlAgregarINV14(bloq, { id: 'PAN', nombre: 'Pan' }) === ''
    && M.avisoAlAgregarINV14(null, { id: 'YOGUR', nombre: 'Yogur natural' }) === '' && M.avisoAlAgregarINV14(bloq, null) === '');
  check('P9 fechas: día, y día con hora en hora de España', M.fechaLoteINV14('2027-01-05') === '05/01/2027' && M.fechaLoteINV14('2026-12-25T09:05:00Z') === '25/12/2026 10:05' && M.fechaLoteINV14('') === '' && M.fechaLoteINV14(null) === '',
    [M.fechaLoteINV14('2027-01-05'), M.fechaLoteINV14('2026-12-25T09:05:00Z')]);
  check('P10 cantidades sin ceros de más', M.cantidadLoteINV14(5) === '5' && M.cantidadLoteINV14(2.5) === '2,5' && M.cantidadLoteINV14('1.250') === '1,25' && M.cantidadLoteINV14(1234.5678) === '1234,568',
    [M.cantidadLoteINV14(5), M.cantidadLoteINV14(2.5), M.cantidadLoteINV14(1234.5678)]);
  check('P11 destinos con nombres de todos los días', M.etiquetaDestinoLoteINV14('VENTA') === 'Ventas' && M.etiquetaDestinoLoteINV14('PRODUCCION') === 'Producción'
    && M.etiquetaDestinoLoteINV14('SALIDA_MANUAL') === 'Mermas y salidas' && M.etiquetaDestinoLoteINV14('TRASLADO_ENTRE_LOCALES') === 'Traspasos a otro local'
    && M.etiquetaDestinoLoteINV14('ANULACION_RECEPCION') === 'Entrada del albarán anulada' && M.etiquetaDestinoLoteINV14('LO_QUE_SEA') === 'Otras salidas');
  const sinCodigos = Object.values(M.ETIQUETAS_DESTINO_INV14).every((v) => !/[A-Z]{2,}_|INV|PM\d/.test(v));
  check('P12 ningún nombre de destino enseña códigos internos', sinCodigos);
  check('P13 errores en palabras de todos los días', /Propietario o Encargado/.test(M.textoErrorLoteINV14({ message: 'bloqueo_no_autorizado' }))
    && /motivo/.test(M.textoErrorLoteINV14({ message: 'motivo_requerido' })) && /acceso a este local/.test(M.textoErrorLoteINV14({ message: 'contexto_no_autorizado' }))
    && /no existe|ya no está/.test(M.textoErrorLoteINV14({ message: 'lote_no_encontrado' })) && /conexión/.test(M.textoErrorLoteINV14(new Error('Failed to fetch')))
    && !/_/.test(M.textoErrorLoteINV14({ message: 'algo_raro' })));
}

// ---------- R ----------
const llamadas = [];
let respuestaBuscar = null;
let errorProximo = null;
const fichaLB = () => ({
  id: 'u2', productoId: 'YOGUR', lote: 'L-B', caducidad: '2027-01-05', proveedorId: 'P1', albaranId: 'A1', albaranNumero: 'ALB-0001',
  fechaRecepcion: '2026-12-20', clave: 'A1-1-Yogur', recibido: 5, saldo: 1, estimado: false, anulado: false, bloqueado: false, bloqueoMotivo: null, bloqueadoEn: null,
  destinos: [{ tipo: 'VENTA', cantidad: 3, veces: 2 }, { tipo: 'SALIDA_MANUAL', cantidad: 1, veces: 1 }],
  movimientos: [
    { fecha: '2026-12-24T18:00:00Z', tipo: 'REVERSO', motivo: 'VENTA', cantidad: -2, operationId: 'op-3', bloqueado: false },
    { fecha: '2026-12-24T17:00:00Z', tipo: 'VENTA', motivo: 'VENTA', cantidad: 2, operationId: 'op-2', bloqueado: true },
    { fecha: '2026-12-23T10:00:00Z', tipo: 'VENTA', motivo: 'VENTA', cantidad: 3, operationId: 'op-1', bloqueado: false },
  ],
});
let estadoLB = fichaLB();
window.__nubeActiva = true;
window.getSupabaseClient = async () => ({
  rpc: async (nombre, args) => {
    llamadas.push({ nombre, args });
    if (errorProximo) { const e = errorProximo; errorProximo = null; return { data: null, error: e }; }
    if (nombre === 'inv14_buscar_lote') return { data: respuestaBuscar ? respuestaBuscar(args) : { ok: true, lotes: [estadoLB] }, error: null };
    if (nombre === 'inv14_bloquear_lote') {
      estadoLB = { ...estadoLB, bloqueado: !!args.p_bloquear, bloqueoMotivo: args.p_bloquear ? args.p_motivo.trim() : null, bloqueadoEn: args.p_bloquear ? '2026-12-25T11:00:00Z' : null };
      return { data: { ok: true, lote: estadoLB }, error: null };
    }
    if (nombre === 'inv14_lotes_local') return { data: { ok: true, lotes: [estadoLB] }, error: null };
    return { data: null, error: { message: 'funcion_desconocida' } };
  },
});

const contenedor = document.getElementById('root');
const raiz = createRoot(contenedor);
const productos = [{ id: 'YOGUR', nombre: 'Yogur natural', stock: 9 }];
const proveedorPorId = (id) => (id === 'P1' ? { id: 'P1', nombre: 'Lácteos del Norte' } : null);
const salidas = [];
const cambios = [];
let cerrado = 0;
async function montar(props = {}) {
  await act(async () => {
    raiz.render(React.createElement(M.BuscadorLotesINV14, {
      empresaId: 'E1', localId: 'L1', productos, proveedorPorId, puedeBloquear: true,
      registrarSalida: async (...a) => { salidas.push(a); return { ok: true }; },
      onCambio: () => cambios.push(1), onClose: () => { cerrado++; }, ...props,
    }));
  });
}
const esperar = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
const texto = () => contenedor.textContent.replace(/\s+/g, ' ');
const boton = (t) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.trim() === t);
async function escribir(el, valor) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const setterTa = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    (el.tagName === 'TEXTAREA' ? setterTa : setter).call(el, valor);
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}
async function pulsar(el) { await act(async () => { el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); }); await esperar(); }
async function enviar(form) { await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); }); await esperar(); }

await montar();
const dialogo = contenedor.querySelector('[role="dialog"]');
check('R1 se abre «Buscar un lote» con un campo con nombre', dialogo?.getAttribute('aria-label') === 'Buscar un lote' && !!contenedor.querySelector('label[for="inv14-buscar"]') && !!contenedor.querySelector('input#inv14-buscar'));
check('R2 antes de buscar explica qué escribir', /código del lote o el número del albarán/i.test(texto()), texto().slice(0, 200));
const campo = contenedor.querySelector('input#inv14-buscar');
await enviar(contenedor.querySelector('form'));
check('R3 buscar sin escribir: lo pide y no llama al servidor', /Escribe el código del lote o el número del albarán/.test(texto()) && llamadas.length === 0 && document.activeElement === campo, texto().slice(0, 200));

// Simulacro de retirada: buscar el lote y tener toda su información.
const t0 = performance.now();
await escribir(campo, '  L-B ');
await enviar(contenedor.querySelector('form'));
const ms = performance.now() - t0;
const llamada = llamadas.at(-1);
check('R4 busca en el servidor con el texto limpio, en este local', llamada?.nombre === 'inv14_buscar_lote' && llamada.args.p_empresa_id === 'E1' && llamada.args.p_local_id === 'L1' && llamada.args.p_texto === 'L-B', llamada);
const tarjeta = contenedor.querySelector('article');
const tt = tarjeta ? tarjeta.textContent.replace(/\s+/g, ' ') : '';
check('R5 dice el producto y el lote', /Yogur natural/.test(tt) && /Lote L-B/.test(tt), tt.slice(0, 200));
check('R6 de dónde vino: proveedor, albarán y fecha de entrada', /Lácteos del Norte/.test(tt) && /ALB-0001/.test(tt) && /20\/12\/2026/.test(tt), tt);
check('R7 caducidad, recibido y lo que queda', /Caduca\s*05\/01\/2027/.test(tt) && /Recibido\s*5/.test(tt) && /Queda\s*1/.test(tt), tt);
check('R8 en qué se usó, con nombres de todos los días', /Ventas\s*3/.test(tt) && /Mermas y salidas\s*1/.test(tt) && !/VENTA|SALIDA_MANUAL/.test(tt), tt);
const movs = [...tarjeta.querySelectorAll('li[data-movimiento]')].map((li) => li.textContent.replace(/\s+/g, ' '));
check('R9 cada movimiento con fecha y hora, qué fue y cuánto; la anulación se ve como devuelto', movs.length === 3 && /24\/12\/2026 19:00/.test(movs[0]) && /Devuelto al lote/.test(movs[0]) && /\+2/.test(movs[0]) && /Ventas/.test(movs[2]) && /−3|-3/.test(movs[2]), movs);
check('R10 lo que salió estando bloqueado se señala', /estando bloqueado/.test(movs[1]), movs[1]);
check('R11 el simulacro (buscar y ver toda la información) tarda menos de un segundo', ms < 1000, `${Math.round(ms)} ms`);
check('R12 el resultado se anuncia', !!contenedor.querySelector('[role="status"]') && /1 lote/.test(contenedor.querySelector('[role="status"]').textContent), contenedor.querySelector('[role="status"]')?.textContent);

// Bloquear con motivo.
await pulsar(boton('Bloquear lote'));
const motivo = contenedor.querySelector('textarea#inv14-motivo-u2');
check('R13 «Bloquear lote» pide el motivo en un campo con nombre', !!motivo && !!contenedor.querySelector('label[for="inv14-motivo-u2"]'));
const antes = llamadas.length;
await pulsar(boton('Confirmar bloqueo'));
check('R14 sin motivo no se bloquea: lo dice junto al campo y vuelve a él', llamadas.length === antes && /Escribe el motivo del bloqueo/.test(texto()) && document.activeElement === contenedor.querySelector('textarea#inv14-motivo-u2')
  && contenedor.querySelector('textarea#inv14-motivo-u2')?.getAttribute('aria-invalid') === 'true');
await escribir(contenedor.querySelector('textarea#inv14-motivo-u2'), ' Retirada del proveedor ');
await pulsar(boton('Confirmar bloqueo'));
const lb = llamadas.at(-1);
check('R15 bloquea en el servidor con el motivo', lb?.nombre === 'inv14_bloquear_lote' && lb.args.p_lote_id === 'u2' && lb.args.p_bloquear === true && lb.args.p_motivo === 'Retirada del proveedor' && lb.args.p_local_id === 'L1', lb);
check('R16 queda marcado como bloqueado, con el motivo, y avisa de la caja', /Bloqueado/.test(texto()) && /Retirada del proveedor/.test(texto()) && /En caja saldrá un aviso/.test(texto()) && cambios.length === 1, texto());
check('R17 bloqueado: se ofrece desbloquear y apuntar lo que queda como merma', !!boton('Desbloquear') && !!boton('Apuntar lo que queda como merma'));

// Apuntar lo que queda como merma (con confirmación).
await pulsar(boton('Apuntar lo que queda como merma'));
check('R18 la merma pide confirmación y dice cuánto', /Se apunta como merma 1 de «Yogur natural» del lote L-B/.test(texto()) && salidas.length === 0, texto());
await pulsar(boton('Confirmar merma'));
const s = salidas.at(-1);
check('R19 la merma va contra ese lote', s && s[0] === 'YOGUR' && s[1] === 1 && s[2].motivo === 'Merma / caducidad' && s[2].loteId === 'A1-1-Yogur' && s[2].referencia === 'lote L-B' && /^inv14-merma-lote:u2:/.test(s[2].movimientoId), s);
check('R20 después vuelve a buscar para enseñar el saldo nuevo', llamadas.at(-1)?.nombre === 'inv14_buscar_lote' && cambios.length === 2);

// Desbloquear.
await pulsar(boton('Desbloquear'));
const ld = llamadas.filter((x) => x.nombre === 'inv14_bloquear_lote').at(-1);
check('R21 desbloquear no pide motivo', ld?.args.p_bloquear === false && !/Bloqueado:/.test(texto()) && !!boton('Bloquear lote'), ld);

// Errores del servidor.
errorProximo = { message: 'bloqueo_no_autorizado' };
await pulsar(boton('Bloquear lote'));
await escribir(contenedor.querySelector('textarea#inv14-motivo-u2'), 'x');
await pulsar(boton('Confirmar bloqueo'));
check('R22 si el servidor no deja, lo explica sin códigos', /Propietario o Encargado/.test(texto()) && !/bloqueo_no_autorizado/.test(texto()), texto());
await pulsar(boton('Cancelar'));

respuestaBuscar = () => ({ ok: true, lotes: [] });
await escribir(campo, 'ZZZ');
await enviar(contenedor.querySelector('form'));
check('R23 sin resultados: lo dice con lo buscado', /No hay ningún lote con «ZZZ» en este local/.test(texto()) && !contenedor.querySelector('article'), texto());
errorProximo = new Error('Failed to fetch');
await escribir(campo, 'L-B');
await enviar(contenedor.querySelector('form'));
check('R24 sin conexión: aviso claro', /conexión/.test(texto()) && !!contenedor.querySelector('[role="alert"]'), texto());

// Estimado, anulado y sin permiso.
respuestaBuscar = () => ({ ok: true, lotes: [{ ...fichaLB(), id: 'u9', estimado: true, destinos: [], movimientos: [] }, { ...fichaLB(), id: 'u8', anulado: true, saldo: 0, destinos: [], movimientos: [] }] });
await montar({ puedeBloquear: false });
await escribir(contenedor.querySelector('input#inv14-buscar'), 'L-B');
await enviar(contenedor.querySelector('form'));
const tarjetas = [...contenedor.querySelectorAll('article')].map((a) => a.textContent.replace(/\s+/g, ' '));
check('R25 un lote de antes dice que la cantidad es estimada y que no tiene su historial', /Cantidad estimada/.test(tarjetas[0]) && /antes de que el servidor llevara los lotes/.test(tarjetas[0]), tarjetas[0]);
check('R26 un lote de una entrada anulada lo dice', /Entrada anulada/.test(tarjetas[1]), tarjetas[1]);
check('R27 sin permiso: no hay botón de bloquear ni de merma', !boton('Bloquear lote') && !boton('Apuntar lo que queda como merma'));
await pulsar(contenedor.querySelector('button[aria-label="Cerrar"]'));
check('R28 se cierra', cerrado === 1);

// usarLotesINV14 (lectura para caducidades y caja).
let lecturas = null;
function Sonda(props) { lecturas = M.usarLotesINV14(props); return null; }
await act(async () => { raiz.render(React.createElement(Sonda, { empresaId: 'E1', localId: 'L1', version: 0 })); });
await esperar();
check('R29 lee los lotes del local del servidor', lecturas?.estado === 'listo' && lecturas.lotes.length === 1 && llamadas.at(-1)?.nombre === 'inv14_lotes_local', lecturas);
errorProximo = { message: 'function public.inv14_lotes_local does not exist' };
await act(async () => { lecturas.recargar(); });
await esperar();
check('R30 si el servidor aún no tiene lotes, el programa sigue con su cuenta de siempre', lecturas?.estado === 'sin_servidor' && lecturas.lotes.length === 0, lecturas);
window.__nubeActiva = false;
await act(async () => { raiz.render(React.createElement(Sonda, { empresaId: 'E1', localId: 'L2', version: 0 })); });
await esperar();
check('R31 sin servidor no llama a nada', lecturas?.estado === 'sin_servidor' && llamadas.at(-1)?.args?.p_local_id !== 'L2');

await act(async () => { raiz.unmount(); });
console.log(fallos ? `\nINV14_LOTES_UI=FAIL (${fallos})` : '\nINV14_LOTES_UI=PASS');
process.exit(fallos ? 1 : 0);
