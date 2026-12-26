// INV-28 (auditoría de Inventario, fase 3): merma con responsable visible, una sola lista de
// motivos y aprobación del Propietario a partir de un importe.
//
// P  funciones puras con el código REAL: lista de motivos (la misma que acepta el servidor),
//    responsable del movimiento, aviso de merma pendiente y mensajes de error.
// R  el panel REAL «Aprobación de mermas» montado con React 18 en jsdom y un cliente falso:
//    Encargado (solo ve), Propietario (aprueba, rechaza con motivo, fija y quita el límite).
// E  fuente.js y su espejo: la salida va por inv28_registrar_merma, el formulario de Productos y el
//    de Mermas usan la misma lista, el movimiento trae el responsable y Mermas lo muestra.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/inv28-merma-aprobacion-ui-runtime.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fuenteConMotorINV31 } from '../helpers/motor-stock-inv31.mjs'; // INV-31: el motor de stock vive en su propio archivo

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
const leer = (f) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const fuente = fuenteConMotorINV31(leer(join(REPO, 'fuente.js')));
const espejo = fuenteConMotorINV31(leer(join(REPO, 'source-recovery/fuente-recuperado.js')));
const migracion = leer(join(REPO, 'supabase/migrations/20261224100000_inv28_merma_aprobacion.sql'));

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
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
const NUEVAS = ['MOTIVOS_SALIDA_INV28', 'responsableMermaINV28', 'textoPendienteINV28', 'mensajeErrorMermaINV28', 'MermasPendientesINV28'];
for (const n of NUEVAS) {
  const f = extraer(fuente, n), e = extraer(espejo, n);
  check(`E0 [${n}] está en fuente.js y es igual en el espejo`, !!f && f === e);
}
if (fallos) { console.log(`\nINV28_UI=FAIL (${fallos})`); process.exit(1); }

// ---------- E ----------
for (const [nombre, t] of [['fuente', fuente], ['espejo', espejo]]) {
  const salida = extraer(t, 'registrarSalidaServidorPM19');
  check(`E1 [${nombre}] la merma va por inv28_registrar_merma y ya no por las salidas antiguas`,
    salida.includes('cliente.rpc("inv28_registrar_merma"') && !salida.includes('"registrar_salida_stock"') && !salida.includes('"registrar_salida_stock_espacio"'));
  check(`E2 [${nombre}] una merma pendiente no se da por hecha`, salida.includes('resultado.pendiente') && salida.includes('textoPendienteINV28(resultado)'));
  check(`E3 [${nombre}] una sola lista de motivos: Productos y Mermas usan MOTIVOS_SALIDA_INV28`,
    (t.match(/MOTIVOS_SALIDA_INV28\.map\(/g) || []).length === 2 && !t.includes('MOTIVOS_MERMA_FORMULARIO') && !t.includes('createElement("option", { value: "Autoconsumo" }'));
  const sync = extraer(t, 'sincronizarStockPm07');
  check(`E4 [${nombre}] el movimiento trae el responsable y quién aprobó`, sync.includes('actorNombre: d2.actorNombre || null') && sync.includes('aprobadoPor: d2.aprobadoPor || null'));
  const mermas = extraer(t, 'Mermas');
  check(`E5 [${nombre}] Mermas muestra el responsable y el panel de aprobación`, mermas.includes('responsableMermaINV28(m22)') && mermas.includes('createElement(MermasPendientesINV28, {'));
  check(`E6 [${nombre}] Gestión pasa el cargo y el contexto a Mermas`, t.includes('createElement(Mermas, { productos: productosDelLocalActivo, movimientos: movimientosDelLocalActivo, registrarSalida, almacenCongelado, empresaId: empresaDelLocalActivo?.id || null, localActivoId, esPropietario: esPropietarioPM29, refrescarStock'));
}

// ---------- montaje ----------
const base = ['Card', 'Btn', 'Input', 'C2', 'fmt'];
const import_react4 = Object.assign({ default: React }, React);
const codigo = [...base, ...NUEVAS].map((n) => { const t = extraer(espejo, n); if (!t) throw new Error('falta ' + n); return t; }).join('\n') +
  '\nreturn { MOTIVOS_SALIDA_INV28, responsableMermaINV28, textoPendienteINV28, mensajeErrorMermaINV28, MermasPendientesINV28 };';
const M = new Function('import_react4', 'window', codigo)(import_react4, dom.window);

// ---------- P ----------
{
  const lista = M.MOTIVOS_SALIDA_INV28;
  const servidor = (migracion.match(/p_motivo not in \(([\s\S]*?)\)/) || [])[1] || '';
  const aceptados = [...servidor.matchAll(/'([^']+)'/g)].map((x) => x[1]);
  check('P1 cada motivo de la lista lo acepta el servidor', lista.length >= 10 && lista.every((o) => aceptados.includes(o.valor)), lista.map((o) => o.valor).filter((v) => !aceptados.includes(v)));
  check('P2 la lista tiene etiquetas claras y sin repetir', new Set(lista.map((o) => o.valor)).size === lista.length
    && lista.find((o) => o.valor === 'Rotura')?.etiqueta === 'Rotura / rechazo' && lista.find((o) => o.valor === 'Producción')?.etiqueta === 'Merma de producción' && lista.at(-1).valor === 'Otro');
  const r = M.responsableMermaINV28;
  check('P3 responsable del movimiento', r({ actorNombre: 'Ana' }) === 'por Ana' && r({ actorNombre: 'Ana', aprobadoPor: 'Luis' }) === 'por Ana · aprobó Luis'
    && r({}) === null && r(null) === null, [r({ actorNombre: 'Ana', aprobadoPor: 'Luis' })]);
  const p = M.textoPendienteINV28({ importe: 56, limite: 50 });
  check('P4 aviso de merma pendiente', p === 'La merma (56,00 €) pasa del límite de 50,00 €: queda pendiente de que el Propietario la apruebe. El stock no cambia hasta entonces.', p);
  const e = (m) => M.mensajeErrorMermaINV28(new Error(m));
  check('P5 mensajes de error con palabras', e('x aprobacion_no_autorizada') === 'Solo el Propietario puede aprobar o rechazar mermas.'
    && e('merma_ya_resuelta') === 'Esta merma ya se aprobó o se rechazó. Actualiza la lista.'
    && e('motivo_rechazo_obligatorio') === 'Escribe por qué la rechazas.'
    && e('limite_invalido') === 'Escribe un importe mayor que 0.'
    && e('limite_no_autorizado') === 'Solo el Propietario puede cambiar el límite.'
    && e('stock_insuficiente') === 'Ya no hay stock suficiente para esta merma. Revisa el stock o recházala.'
    && /No se pudo/.test(e('otra cosa')), [e('otra cosa')]);
}

// ---------- R ----------
function clienteFalso({ pendientes = [], limite = null, rpcError = null } = {}) {
  const llamadas = [];
  const estado = { pendientes, limite, lecturas: 0 };
  const consulta = (tabla) => {
    const q = { filtros: {} };
    const resultado = () => {
      estado.lecturas++;
      if (tabla === 'inv28_mermas_pendientes') return { data: estado.pendientes, error: null };
      return { data: estado.limite === null ? null : { limite: estado.limite }, error: null };
    };
    Object.assign(q, {
      select: () => q, eq: (k, v) => { q.filtros[k] = v; return q; }, order: () => q,
      maybeSingle: () => Promise.resolve(resultado()),
      then: (ok, ko) => Promise.resolve(resultado()).then(ok, ko),
    });
    return q;
  };
  return {
    llamadas, estado,
    from: (tabla) => { llamadas.push({ from: tabla }); return consulta(tabla); },
    rpc: (nombre, params) => { llamadas.push({ rpc: nombre, params }); return Promise.resolve(rpcError ? { data: null, error: new Error(rpcError) } : { data: { ok: true }, error: null }); },
  };
}
const PEND = [{ operation_id: 'op-1', producto_id: 'HARINA', cantidad: 7, motivo: 'Caducidad', importe: 56, limite: 50, solicitante_nombre: 'Encargado Prueba', created_at: '2026-12-23T10:00:00Z' }];
const PRODUCTOS = [{ id: 'HARINA', nombre: 'Harina', unidad: 'kg' }];
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
async function montar(props, cliente) {
  dom.window.__nubeActiva = true;
  dom.window.getSupabaseClient = async () => cliente;
  const cont = document.createElement('div'); document.body.appendChild(cont);
  const root = createRoot(cont);
  await act(async () => { root.render(React.createElement(M.MermasPendientesINV28, { empresaId: 'E1', localId: 'L1', productos: PRODUCTOS, ...props })); });
  await esperar(); await esperar();
  return { cont, root };
}
const boton = (cont, texto) => [...cont.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const clic = async (b) => { await act(async () => { b.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); await esperar(); await esperar(); };
const escribir = async (input, valor) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, valor);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
};

{
  const c = clienteFalso({ pendientes: PEND, limite: 50 });
  const { cont, root } = await montar({ esPropietario: false }, c);
  const txt = cont.textContent;
  check('R1 Encargado: ve el límite y su merma pendiente', txt.includes('Límite sin aprobación: 50,00 €. Por encima, la aprueba el Propietario.') && txt.includes('Harina') && txt.includes('7 kg') && txt.includes('56,00 €') && txt.includes('Pedida por Encargado Prueba') && txt.includes('Pendiente de aprobar'), txt);
  check('R2 Encargado: no puede aprobar ni cambiar el límite', !boton(cont, 'Aprobar') && !boton(cont, 'Rechazar') && !boton(cont, 'Guardar límite'));
  check('R2b lee solo el local y las pendientes', c.llamadas.some((l) => l.from === 'inv28_mermas_pendientes'));
  await act(async () => root.unmount());
}
{
  const c = clienteFalso({ pendientes: [], limite: null });
  const { cont, root } = await montar({ esPropietario: false }, c);
  check('R3 Encargado sin límite ni pendientes: no se muestra nada', cont.textContent === '', cont.textContent);
  await act(async () => root.unmount());
}
{
  const c = clienteFalso({ pendientes: PEND, limite: 50 });
  let refrescos = 0;
  const { cont, root } = await montar({ esPropietario: true, refrescarStock: () => { refrescos++; } }, c);
  check('R4 Propietario: ve Aprobar y Rechazar', !!boton(cont, 'Aprobar') && !!boton(cont, 'Rechazar') && cont.textContent.includes('Límite sin aprobación: 50,00 €.') && cont.textContent.includes('Mermas por aprobar'), cont.textContent);
  c.estado.pendientes = [];
  await clic(boton(cont, 'Aprobar'));
  const ap = c.llamadas.find((l) => l.rpc === 'inv28_resolver_merma');
  check('R5 aprobar llama al servidor, recarga la lista y refresca el stock', ap && ap.params.p_operation_id === 'op-1' && ap.params.p_aprobar === true && ap.params.p_motivo_rechazo === null
    && refrescos === 1 && !cont.textContent.includes('Pedida por'), JSON.stringify([ap, refrescos]));
  await act(async () => root.unmount());
}
{
  const c = clienteFalso({ pendientes: PEND, limite: 50 });
  const { cont, root } = await montar({ esPropietario: true }, c);
  await clic(boton(cont, 'Rechazar'));
  const motivo = cont.querySelector('input[aria-label="Motivo del rechazo"]');
  check('R6 rechazar pide el motivo', !!motivo && !!boton(cont, 'Confirmar rechazo'));
  await clic(boton(cont, 'Confirmar rechazo'));
  check('R7 sin motivo no se envía', cont.textContent.includes('Escribe por qué la rechazas.') && !c.llamadas.some((l) => l.rpc), cont.textContent);
  await escribir(motivo, 'No cuadra con el conteo');
  await clic(boton(cont, 'Confirmar rechazo'));
  const re = c.llamadas.find((l) => l.rpc === 'inv28_resolver_merma');
  check('R8 con motivo se rechaza', re && re.params.p_aprobar === false && re.params.p_motivo_rechazo === 'No cuadra con el conteo', JSON.stringify(re));
  await act(async () => root.unmount());
}
{
  const c = clienteFalso({ pendientes: [], limite: null });
  const { cont, root } = await montar({ esPropietario: true }, c);
  // AP-99 (entrega 2E): el límite es una línea; la casilla sale al pulsar «Fijar límite» o «Cambiar».
  check('R9 Propietario sin límite: lo explica y deja fijarlo', cont.textContent.includes('Sin límite de aprobación: todas las mermas se registran al momento.') && !!boton(cont, 'Fijar límite') && !boton(cont, 'Guardar límite'), cont.textContent);
  await clic(boton(cont, 'Fijar límite'));
  check('R9b «Fijar límite» abre la casilla, sin «Quitar límite» porque no hay límite', !!boton(cont, 'Guardar límite') && !boton(cont, 'Quitar límite'), cont.textContent);
  let campo = cont.querySelector('input[aria-label="Límite de merma en euros"]');
  await escribir(campo, '25,5');
  c.estado.limite = 25.5;
  await clic(boton(cont, 'Guardar límite'));
  const fl = c.llamadas.find((l) => l.rpc === 'inv28_fijar_limite_merma');
  check('R10 guarda el límite (coma decimal)', fl && fl.params.p_empresa_id === 'E1' && fl.params.p_limite === 25.5 && cont.textContent.includes('25,50 €'), JSON.stringify(fl) + ' ' + cont.textContent);
  c.estado.limite = null;
  await clic(boton(cont, 'Cambiar'));
  await clic(boton(cont, 'Quitar límite'));
  const ql = c.llamadas.filter((l) => l.rpc === 'inv28_fijar_limite_merma').at(-1);
  check('R11 quitar el límite', ql && ql.params.p_limite === null && cont.textContent.includes('Sin límite'), JSON.stringify(ql));
  await clic(boton(cont, 'Fijar límite'));
  campo = cont.querySelector('input[aria-label="Límite de merma en euros"]');
  await escribir(campo, '0');
  const antes = c.llamadas.length;
  await clic(boton(cont, 'Guardar límite'));
  check('R12 un límite de 0 no se envía', c.llamadas.length === antes && cont.textContent.includes('Escribe un importe mayor que 0.'), cont.textContent);
  await act(async () => root.unmount());
}
{
  const c = clienteFalso({ pendientes: PEND, limite: 50, rpcError: 'merma_ya_resuelta' });
  const { cont, root } = await montar({ esPropietario: true }, c);
  await clic(boton(cont, 'Aprobar'));
  const alerta = cont.querySelector('[role="alert"]');
  check('R13 un error del servidor se explica', alerta && alerta.textContent === 'Esta merma ya se aprobó o se rechazó. Actualiza la lista.', alerta && alerta.textContent);
  await act(async () => root.unmount());
}

console.log(fallos ? `\nINV28_UI=FAIL (${fallos})` : '\nINV28_UI=PASS');
process.exit(fallos ? 1 : 0);
