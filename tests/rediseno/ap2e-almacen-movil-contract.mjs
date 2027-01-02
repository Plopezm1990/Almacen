// Entrega 2E de la auditoría de apariencia: «Almacén en el móvil» (AP-57, AP-58, AP-59, AP-60, AP-61 y AP-99).
// docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md y 20_ENTREGA_2E.md.
//
// AP-57  Inventario ciego empezaba con cuatro botones apilados. Ahora: un botón «Empezar a contar» y después
//        elegir «Todo el local», «Solo el piso de venta» o «Solo el almacén».
// AP-58  En el móvil el conteo abre directo en «uno a uno». Ahí no se repiten el título de la pantalla ni sus
//        botones, y el aviso «Almacén congelado» sale solo la primera vez. La cantidad tiene teclas − y +.
// AP-59  El formulario de merma se abre arriba, antes de todo, con el foco en «Producto».
// AP-99  El límite de aprobación ya no es una casilla arriba: una línea «Límite sin aprobación: 50,00 €» y
//        «Cambiar» (solo el Propietario).
// AP-60  Recepción: un solo botón principal «Recibir»; luego «¿Tienes albarán?» con tres respuestas.
// AP-61  Producción: si la receta no tiene producto de venta, el texto depende de quién mira. Quien puede abrir
//        «Recetas y costes» ve el botón «Crear producto de venta»; el resto, «Avisa al encargado».
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/ap2e-almacen-movil-contract.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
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
globalThis.localStorage = dom.window.localStorage;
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
function extraerTexto(texto, nombre) {
  let i = texto.indexOf('\nfunction ' + nombre + '(');
  if (i < 0) i = texto.indexOf('\nasync function ' + nombre + '(');
  if (i >= 0) { const j = texto.indexOf('\n}\n', i); return { tipo: 'f', codigo: texto.slice(i + 1, j + 3) }; }
  i = texto.indexOf('\nvar ' + nombre + ' = ');
  if (i < 0) return null;
  const re = /\n(?![\s}\])])/g; re.lastIndex = i + 1; const m = re.exec(texto);
  return { tipo: 'v', codigo: texto.slice(i + 1, m ? m.index + 1 : texto.length) };
}
const extraer = (texto, nombre) => extraerTexto(texto, nombre)?.codigo || null;

// ---------- montaje: cada nombre libre se carga del propio fuente.js ----------
function preparar(texto) {
  const cache = new Map();
  const import_react4 = Object.assign({ default: React }, React);
  const base = { import_react4 };
  const Icono = (n) => (props) => React.createElement('svg', { 'data-icono': n, width: props?.size || 16 });
  const GLOBALES = new Set(['window', 'document', 'navigator', 'console', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'localStorage', 'sessionStorage', 'Promise', 'Math', 'JSON', 'Date', 'Number', 'String', 'Object', 'Array', 'Set', 'Map', 'Boolean', 'Error', 'RegExp', 'Intl', 'isNaN', 'isFinite', 'parseFloat', 'parseInt', 'Symbol', 'undefined', 'NaN', 'Infinity', 'encodeURIComponent', 'decodeURIComponent', 'requestAnimationFrame', 'globalThis', 'crypto', 'fetch', 'URL', 'Blob', 'FileReader', 'Image', 'HTMLElement', 'Event', 'CustomEvent', 'queueMicrotask', 'structuredClone', 'WeakMap', 'WeakSet', 'atob', 'btoa', 'TextEncoder', 'getComputedStyle', 'performance', 'location', 'alert', 'confirm', 'prompt', 'BigInt', 'Reflect', 'Proxy', 'eval', 'arguments', 'AbortController', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'matchMedia', 'Function', 'Uint8Array', 'ArrayBuffer', 'DataView', 'TypeError', 'RangeError', '__REACT_DEVTOOLS_GLOBAL_HOOK__']);
  const scope = new Proxy(base, {
    has(t, k) { return typeof k === 'string' && !GLOBALES.has(k); },
    get(t, k) {
      if (k === Symbol.unscopables) return undefined;
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      if (cache.has(k)) return cache.get(k);
      const e = extraerTexto(texto, k);
      let valor;
      if (e && /^var \w+ = createLucideIcon\(/.test(e.codigo)) valor = Icono(k);
      else if (e) {
        valor = e.tipo === 'f'
          ? new Function('scope', `with (scope) { return (${e.codigo.trim()}); }`)(scope)
          : new Function('scope', `with (scope) { ${e.codigo}; return ${k}; }`)(scope);
      } else if (/^[A-Z]/.test(k)) valor = Icono(k);
      cache.set(k, valor);
      return valor;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
  return (nombre) => scope[nombre];
}
const cargar = preparar(fuente);
const esperar = () => new Promise((r) => setTimeout(r, 0));
const textoDe = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const botones = (raiz = document) => (raiz ? [...raiz.querySelectorAll('button')] : []);
const boton = (re, raiz = document) => botones(raiz).find((b) => re.test(textoDe(b)) || re.test(b.getAttribute('aria-label') || ''));
const esPrincipal = (b) => /accent-fill/.test(b?.getAttribute('style') || '');
const clic = async (b) => { if (!b) return; await act(async () => { b.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); }); await esperar(); };
function escribir(input, valor) {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(input, valor);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
}
function ponerMovil(esMovil) {
  window.matchMedia = (q) => ({ matches: esMovil && /max-width:\s*767px/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
}
let root = null;
async function montar(elemento) {
  if (root) await act(async () => root.unmount());
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(elemento));
  await esperar();
}

// ---------- E: las dos copias, la versión y lo que pasa la aplicación ----------
const PIEZAS = ['esMovilAP2E', 'avisoVistoAP2E', 'ConteoUnoAUnoF5E6', 'InventarioCiego', 'Mermas', 'MermasPendientesINV28', 'Recepcion', 'Produccion'];
const distintas = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas existen y la copia legible es idéntica', distintas.length === 0, distintas.join(', '));
check('E2 index.html pide la versión nueva de fuente.js', /fuente\.js\?v=(ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(leer('index.html')), (leer('index.html').match(/fuente\.js\?v=[^"]*/) || [''])[0]);
for (const [nombre, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  check(`E3 [${nombre}] la aplicación dice a Producción si se puede abrir «Recetas y costes» y cómo ir allí`,
    t.includes('createElement(Produccion, { fichasCosto: fichasCostoDelLocalActivo, productos: productosDelLocalActivo, ordenesProduccion: ordenesProduccionDelLocalActivo, producir, anularProduccion, traspasarStock, puedeCrearProductoVenta: puedeVerPanelRediseno("fichas"), onIrARecetas: () => setTab("fichas") })'));
}
const esMovil = cargar('esMovilAP2E') || (() => null);
ponerMovil(true);
const movilSi = esMovil();
ponerMovil(false);
const movilNo = esMovil();
delete window.matchMedia;
check('E4 «es móvil» mira el ancho (767 px o menos) y sin matchMedia dice que no', movilSi === true && movilNo === false && esMovil() === false, [movilSi, movilNo]);

// ---------- A: AP-57 y AP-58 en Inventario ciego ----------
const PROD = {
  A: { id: 'A', nombre: 'Azúcar', unidad: 'kg', ubicacion: 'Cámara', stock: 3 },
  B: { id: 'B', nombre: 'Botellas de agua', unidad: 'unidad', ubicacion: 'Almacén seco', stock: 4 },
};
const InventarioCiego = cargar('InventarioCiego');
const inicios = [];
function Inventario({ congelado = false }) {
  const [conteos, setConteos] = React.useState([]);
  return React.createElement(InventarioCiego, {
    productos: Object.values(PROD), proveedores: [], conteos,
    iniciarConteo: (alcance) => { inicios.push(alcance); const id = 'C' + inicios.length; setConteos((c) => [...c, { id, alcance, fecha: '2026-12-26', completado: false, responsables: {}, items: Object.keys(PROD).map((productoId) => ({ productoId, conteo: '' })) }]); return id; },
    iniciarConteoEspacial: null, actualizarConteoItem: () => {}, actualizarResponsable: () => {}, finalizarConteo: async () => ({ ok: true }), aplicarAjustes: async () => ({ ok: true }),
    eliminarConteo: async () => ({ ok: true }), revertirUltimaAplicacion: async () => ({ ok: true }), productoPorId: (id) => PROD[id] || null, crearProductoEnConteo: () => null,
    clasificacionABC: {}, almacenCongelado: congelado,
  });
}
window.localStorage.clear();
ponerMovil(false);
await montar(React.createElement(Inventario));
const empezar = boton(/^Empezar a contar$/);
check('A1 sin conteo abierto hay un solo botón grande «Empezar a contar» y ya no los tres de antes', !!empezar && esPrincipal(empezar) && !boton(/Contar todo el local/) && !boton(/Contar solo el piso/) && !boton(/Contar solo el almac/),
  botones().map(textoDe));
check('A2 «Empezar a contar» mide al menos 48 px (clase la-uno-boton)', !!empezar && empezar.className.includes('la-uno-boton'));
await clic(empezar);
const elegir = document.querySelector('[data-elegir-conteo]');
check('A3 al pulsarlo pregunta qué contar: «Todo el local», «Solo el piso de venta», «Solo el almacén» y «Cancelar»',
  !!elegir && /Qué vas a contar/.test(textoDe(elegir)) && !!boton(/^Todo el local$/, elegir) && !!boton(/^Solo el piso de venta$/, elegir) && !!boton(/^Solo el almac[eé]n/, elegir) && !!boton(/^Cancelar$/, elegir), textoDe(elegir));
await clic(boton(/^Cancelar$/, elegir));
check('A4 «Cancelar» cierra la pregunta sin empezar nada', !document.querySelector('[data-elegir-conteo]') && inicios.length === 0);
await clic(boton(/^Empezar a contar$/));
await clic(boton(/^Solo el piso de venta$/));
check('A5 en el ordenador empieza el conteo elegido y sale la lista de siempre', inicios.at(-1) === 'piso_venta' && /Captura de conteos/.test(textoDe(document.body)) && !document.querySelector('input[data-cantidad-uno]'), inicios);

ponerMovil(true);
window.localStorage.clear();
await montar(React.createElement(Inventario, { congelado: true }));
await clic(boton(/^Empezar a contar$/));
await clic(boton(/^Todo el local$/));
check('A6 en el móvil abre directo «Contar uno a uno»', inicios.at(-1) === 'total' && !!document.querySelector('input[data-cantidad-uno]'), textoDe(document.body).slice(0, 200));
check('A7 dentro de «uno a uno» no se repite el título «Inventario ciego» ni «Hoja para contar»', !/Inventario ciego/.test(textoDe(document.body)) && !boton(/Hoja para contar/), textoDe(document.body).slice(0, 200));
check('A8 la primera vez sí sale el aviso «Almacén congelado»', /Almac[eé]n congelado/.test(textoDe(document.body)));
await montar(React.createElement(Inventario, { congelado: true }));
await clic(boton(/^Empezar a contar$/));
await clic(boton(/^Todo el local$/));
check('A9 la segunda vez, en «uno a uno», el aviso ya no sale', !!document.querySelector('input[data-cantidad-uno]') && !/Almac[eé]n congelado/.test(textoDe(document.body)), textoDe(document.body).slice(0, 300));
await clic(boton(/^Volver a la lista$/));
check('A10 en la lista el aviso sigue saliendo siempre (ahí sí puede chocar con una entrada)', /Almac[eé]n congelado/.test(textoDe(document.body)) && /Captura de conteos/.test(textoDe(document.body)));
ponerMovil(false);

// ---------- B: AP-58, teclas − y + en «uno a uno» ----------
const ConteoUnoAUno = cargar('ConteoUnoAUnoF5E6');
const guardados = [];
await montar(React.createElement(ConteoUnoAUno, { conteo: { id: 'K', items: [{ productoId: 'A', conteo: '' }, { productoId: 'B', conteo: '' }] }, productoPorId: (id) => PROD[id] || null, actualizarConteoItem: (...a) => guardados.push(a), onCerrar: () => {} }));
const casilla = () => document.querySelector('input[data-cantidad-uno]');
const menos = boton(/^Quitar uno$/);
const mas = boton(/^Añadir uno$/);
check('B1 hay teclas − y + con nombre accesible y de 48 px', !!menos && !!mas && textoDe(menos) === '−' && textoDe(mas) === '+' && menos.className.includes('la-uno-boton') && mas.className.includes('la-uno-boton'), botones().map((b) => b.getAttribute('aria-label') || textoDe(b)));
await clic(mas);
const v1 = casilla().value;
await clic(mas);
const v2 = casilla().value;
await clic(menos);
const v3 = casilla().value;
await clic(menos); await clic(menos);
const v4 = casilla().value;
check('B2 + suma uno desde vacío (1, 2); − resta y nunca baja de 0', v1 === '1' && v2 === '2' && v3 === '1' && v4 === '0', [v1, v2, v3, v4]);
await act(async () => escribir(casilla(), '2,5'));
await clic(mas);
check('B3 con decimales suma bien y escribe con coma (3,5)', casilla().value === '3,5', casilla().value);
await clic(boton(/^Guardar y siguiente$/));
check('B4 «Guardar y siguiente» guarda lo que dejaron las teclas', JSON.stringify(guardados.at(-1)) === JSON.stringify(['K', 'B', 'conteo', '3.5']), guardados.at(-1));

// ---------- C: AP-59, el formulario de merma arriba con el foco en «Producto» ----------
const Mermas = cargar('Mermas');
await montar(React.createElement(Mermas, { productos: Object.values(PROD), movimientos: [], registrarSalida: async () => ({ ok: true }), almacenCongelado: false }));
await clic(boton(/Registrar merma/));
const form = document.querySelector('[data-formulario-merma]');
// 3B (AP-67): la explicación larga está ahora dentro de «Cómo funciona».
const explicacion = document.querySelector('[data-ayuda-ap3b="mermas"]');
check('C1 el formulario sale arriba: antes del texto de explicación y de los filtros de fechas', !!form && !!explicacion && (form.compareDocumentPosition(explicacion) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  && (form.compareDocumentPosition([...document.querySelectorAll('input[type="date"]')][0]) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0, [!!form, !!explicacion]);
check('C2 el foco queda en «Producto»', !!form && document.activeElement && form.contains(document.activeElement) && /Producto/.test(document.activeElement.getAttribute('aria-label') || ''), document.activeElement?.outerHTML?.slice(0, 120));
const fuenteMermas = extraer(fuente, 'Mermas') || '';
check('C3 el panel del límite y las pendientes va después del formulario', fuenteMermas.indexOf('"data-formulario-merma"') > 0 && fuenteMermas.indexOf('"data-formulario-merma"') < fuenteMermas.indexOf('createElement(MermasPendientesINV28, {'));

// ---------- D: AP-99, el límite como una línea con «Cambiar» ----------
const Pendientes = cargar('MermasPendientesINV28');
function clienteFalso({ pendientes = [], limite = null } = {}) {
  const llamadas = [];
  const estado = { pendientes, limite };
  const consulta = (tabla) => {
    const q = {};
    const resultado = () => (tabla === 'inv28_mermas_pendientes' ? { data: estado.pendientes, error: null } : { data: estado.limite === null ? null : { limite: estado.limite }, error: null });
    Object.assign(q, { select: () => q, eq: () => q, order: () => q, maybeSingle: () => Promise.resolve(resultado()), then: (ok, ko) => Promise.resolve(resultado()).then(ok, ko) });
    return q;
  };
  return { llamadas, estado, from: (t) => consulta(t), rpc: (nombre, params) => { llamadas.push({ rpc: nombre, params }); return Promise.resolve({ data: { ok: true }, error: null }); } };
}
async function montarPendientes(props, cliente) {
  window.__nubeActiva = true;
  window.getSupabaseClient = async () => cliente;
  await montar(React.createElement(Pendientes, { empresaId: 'E1', localId: 'L1', productos: Object.values(PROD), ...props }));
  await act(async () => { await esperar(); await esperar(); });
}
{
  const c = clienteFalso({ limite: 50 });
  await montarPendientes({ esPropietario: true }, c);
  const t = textoDe(document.getElementById('root'));
  check('D1 Propietario con límite: una línea «Límite sin aprobación: 50,00 €» y «Cambiar»; sin casilla ni título grande', /Límite sin aprobación: 50,00 €/.test(t) && !!boton(/^Cambiar$/) && !document.querySelector('input[aria-label="Límite de merma en euros"]') && !/Aprobación de mermas/.test(t), t);
  await clic(boton(/^Cambiar$/));
  const campo = document.querySelector('input[aria-label="Límite de merma en euros"]');
  check('D2 «Cambiar» abre la casilla con «Guardar límite», «Quitar límite» y «Cancelar»', !!campo && !!boton(/^Guardar límite$/) && !!boton(/^Quitar límite$/) && !!boton(/^Cancelar$/));
  await act(async () => escribir(campo, '25,5'));
  c.estado.limite = 25.5;
  await clic(boton(/^Guardar límite$/));
  await act(async () => { await esperar(); await esperar(); });
  const fl = c.llamadas.find((l) => l.rpc === 'inv28_fijar_limite_merma');
  check('D3 guarda el límite y vuelve a la línea con el valor nuevo', fl && fl.params.p_limite === 25.5 && /Límite sin aprobación: 25,50 €/.test(textoDe(document.getElementById('root'))) && !document.querySelector('input[aria-label="Límite de merma en euros"]'), JSON.stringify(fl));
}
{
  await montarPendientes({ esPropietario: true }, clienteFalso({ limite: null }));
  const t = textoDe(document.getElementById('root'));
  check('D4 Propietario sin límite: «Sin límite de aprobación» y «Fijar límite»', /Sin límite de aprobación/.test(t) && !!boton(/^Fijar límite$/) && !document.querySelector('input[aria-label="Límite de merma en euros"]'), t);
}
{
  await montarPendientes({ esPropietario: false }, clienteFalso({ limite: 50 }));
  const t = textoDe(document.getElementById('root'));
  check('D5 Encargado: ve el valor y quién aprueba, sin «Cambiar»', /Límite sin aprobación: 50,00 €\. Por encima, la aprueba el Propietario\./.test(t) && !boton(/^Cambiar$/), t);
}
{
  await montarPendientes({ esPropietario: true }, clienteFalso({ limite: 50, pendientes: [{ operation_id: 'op-1', producto_id: 'A', cantidad: 7, motivo: 'Caducidad', importe: 56, limite: 50, solicitante_nombre: 'Encargado Prueba', created_at: '2026-12-23T10:00:00Z' }] }));
  const t = textoDe(document.getElementById('root'));
  check('D6 con mermas por aprobar sale el título «Mermas por aprobar» con Aprobar y Rechazar', /Mermas por aprobar/.test(t) && !!boton(/^Aprobar$/) && !!boton(/^Rechazar$/), t);
}
window.__nubeActiva = false;
delete window.getSupabaseClient;

// ---------- F: AP-60, «Recibir» y luego «¿Tienes albarán?» ----------
const Recepcion = cargar('Recepcion');
const rx = { albaran: [], foto: [], sin: [] };
await montar(React.createElement(Recepcion, {
  pedidos: [{ id: 'PE1', proveedorId: 'PR1', estado: 'Parcial', items: [{ productoId: 'A', cantidad: 10, cantidadRecibida: 4 }] }],
  proveedorPorId: () => ({ id: 'PR1', nombre: 'Proveedor uno' }), productoPorId: (id) => PROD[id] || null, almacenCongelado: false,
  recibirPedido: async (...a) => { rx.sin.push(a); return { ok: true }; }, recibirConAlbaran: (pe) => rx.albaran.push(pe.id), recibirConFotoIA: (pe) => rx.foto.push(pe.id), cerrarPedido: () => {},
}));
const recibir = boton(/^Recibir$/);
const principales = botones().filter(esPrincipal);
// AP-3C (AP-35): «Recibir» se repite en cada pedido, así que va en gris; el único principal de la pantalla queda fuera de las filas.
check('F1 por pedido hay un solo botón, «Recibir», y no es principal (uno por pantalla, AP-3C)', !!recibir && principales.length === 0 && /data-ui-variant="ghost"/.test(recibir.outerHTML), principales.map(textoDe));
check('F2 ya no están los tres botones ni el párrafo que los explicaba', !boton(/Recibir con albar/) && !boton(/Recibir con foto/) && !boton(/Recibir sin albar/) && !/Con albar[aá]n registras/.test(textoDe(document.body)));
await clic(recibir);
const pregunta = document.querySelector('[data-pregunta-albaran]');
check('F3 «Recibir» pregunta «¿Tienes albarán?» con «Sí, escribir el albarán», «Sí, con una foto», «No, recibir sin albarán» y «Cancelar»',
  !!pregunta && /¿Tienes albarán\?/.test(textoDe(pregunta)) && !!boton(/^Sí, escribir el albarán$/, pregunta) && !!boton(/^Sí, con una foto$/, pregunta) && !!boton(/^No, recibir sin albarán$/, pregunta) && !!boton(/^Cancelar$/, pregunta), textoDe(pregunta));
check('F4 la pregunta lleva el foco a la primera respuesta (sigue con el teclado)', document.activeElement === boton(/^Sí, escribir el albarán$/));
await clic(boton(/^Sí, escribir el albarán$/));
check('F5 «Sí, escribir el albarán» abre el albarán del pedido', rx.albaran.join() === 'PE1');
await clic(boton(/^Recibir$/));
await clic(boton(/^Sí, con una foto$/));
check('F6 «Sí, con una foto» abre la foto del pedido', rx.foto.join() === 'PE1');
await clic(boton(/^Recibir$/));
await clic(boton(/^Cancelar$/, document.querySelector('[data-pregunta-albaran]')));
check('F7 «Cancelar» cierra la pregunta', !document.querySelector('[data-pregunta-albaran]'));
await clic(boton(/^Llega todo: Azúcar$/));
await clic(boton(/^Recibir$/));
await clic(boton(/^No, recibir sin albarán$/));
check('F8 «No, recibir sin albarán» registra lo que llega como antes', rx.sin.length === 1 && rx.sin[0][0] === 'PE1' && JSON.stringify(rx.sin[0][1].map((l) => [l.productoId, l.cantidad])) === JSON.stringify([['A', '6']]), rx.sin);

// ---------- G: AP-61, receta sin producto de venta ----------
const Produccion = cargar('Produccion');
const FICHAS = [{ id: 'F_SIN', nombre: 'Masa madre', unidadesPorLote: 10, ingredientes: [], productoVinculadoId: null }];
async function montarProduccion(extra) {
  await montar(React.createElement(Produccion, { fichasCosto: FICHAS, productos: Object.values(PROD), ordenesProduccion: [], producir: async () => ({ ok: true }), anularProduccion: async () => ({ ok: true }), traspasarStock: async () => ({ ok: true }), ...extra }));
}
await montarProduccion({ puedeCrearProductoVenta: false });
let aviso = document.querySelector('[data-receta-sin-producto]');
check('G1 sin permiso: «Esta receta no está lista. Avisa al encargado.» y ningún botón para ir a otra pantalla', !!aviso && /Esta receta no está lista\. Avisa al encargado\./.test(textoDe(aviso)) && !boton(/Crear producto de venta/) && !/Ve a Recetas y costes/.test(textoDe(document.body)), textoDe(aviso));
let idas = 0;
await montarProduccion({ puedeCrearProductoVenta: true, onIrARecetas: () => { idas++; } });
aviso = document.querySelector('[data-receta-sin-producto]');
check('G2 con permiso: dice qué falta y ofrece «Crear producto de venta»', !!aviso && /Esta receta no tiene producto de venta/.test(textoDe(aviso)) && !!boton(/^Crear producto de venta$/, aviso), textoDe(aviso));
await clic(boton(/^Crear producto de venta$/));
check('G3 el botón lleva a «Recetas y costes»', idas === 1);

if (root) await act(async () => root.unmount());
console.log(`\nAP2E_ALMACEN_MOVIL=${fallos ? `FAIL (${fallos})` : 'OK'}`);
process.exit(fallos ? 1 : 0);
