// Fase 6, entrega 2: interruptor del resumen diario en la portada «Hoy».
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/f6e2-resumen-diario-ui-runtime.mjs
//
// E  fuente.js y su copia legible: la pieza ResumenDiarioF6E2 es idéntica, la portada la usa para Propietario y
//    Encargado y index.html pide la versión nueva.
// R  la pieza REAL montada con React 18 en jsdom y un servidor falso:
//    R1 Cajero/a no la ve (ni llama al servidor).
//    R2 sin conexión a la nube, o si el servidor aún no tiene la función, no se enseña nada.
//    R3 Encargado: lee el estado (apagado, a las 8) y lo enseña con un interruptor con nombre.
//    R4 encender guarda al momento (activo, hora 8) y lo anuncia; cambiar la hora guarda la hora.
//    R5 si guardar falla, el interruptor vuelve a como estaba y sale un error con role=alert.
//    R6 con el último envío, dice la fecha (dd/mm) y recuerda activar las notificaciones en el móvil.
//    R7 si el servidor dice que no puede cambiarlo, el interruptor está desactivado.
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

const PIEZAS = ['HORAS_F6E2', 'leerResumenDiarioF6E2', 'guardarResumenDiarioF6E2', 'ResumenDiarioF6E2'];
const faltan = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas del resumen diario existen y la copia legible es idéntica', faltan.length === 0, faltan.join(', '));
const portada = extraer(fuente, 'PortadaHoyF5E5') || '';
check('E2 la portada «Hoy» pone el resumen diario para Propietario y Encargado',
  portada.includes('(rol === "Propietario" || rol === "Encargado") && h(ResumenDiarioF6E2, { empresaId, localId: localActivoId, rol })'));
check('E3 index.html pide la versión f6e2 (o posterior) de fuente.js', /fuente\.js\?v=(f6e[2-3]|f4fix)-\d{8}/.test(leer('index.html')), (leer('index.html').match(/fuente\.js\?v=[^"]*/) || [''])[0]);
if (faltan.length) { console.log(`\n${fallos} comprobación(es) fallan`); process.exit(1); }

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
const ResumenDiario = cargar('ResumenDiarioF6E2');

function servidor({ estado = { activo: false, hora: 8, ultimo_envio: null, puede_cambiar: true }, falta = false, fallaGuardar = false } = {}) {
  const llamadas = [];
  let actual = { ...estado };
  window.__nubeActiva = true;
  window.getSupabaseClient = async () => ({
    async rpc(nombre, args) {
      llamadas.push({ nombre, args });
      if (falta) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
      if (nombre === 'inv_avisos_diarios_leer') return { data: actual, error: null };
      if (nombre === 'inv_avisos_diarios_guardar') {
        if (fallaGuardar) return { data: null, error: { message: 'INV_AVISOS:sin_permiso' } };
        actual = { ...actual, activo: args.p_activo, hora: args.p_hora };
        return { data: actual, error: null };
      }
      return { data: null, error: { message: 'rpc' } };
    },
  });
  return llamadas;
}
const espera = () => new Promise((r) => setTimeout(r, 0));
async function montar(props) {
  const div = document.createElement('div');
  document.body.appendChild(div);
  const root = createRoot(div);
  await act(async () => { root.render(React.createElement(ResumenDiario, props)); });
  await act(async () => { await espera(); await espera(); });
  return { div, root };
}
async function desmontar(m) { await act(async () => m.root.unmount()); m.div.remove(); }

// R1
{
  const ll = servidor();
  const m = await montar({ empresaId: 'E1', localId: 'L1', rol: 'Cajero/a' });
  check('R1 Cajero/a no ve el resumen diario ni llama al servidor', m.div.innerHTML === '' && ll.length === 0, m.div.innerHTML.slice(0, 200));
  await desmontar(m);
}
// R2
{
  servidor(); window.__nubeActiva = false;
  const m = await montar({ empresaId: 'E1', localId: 'L1', rol: 'Encargado' });
  check('R2 sin nube no se enseña nada', m.div.innerHTML === '');
  await desmontar(m);
  servidor({ falta: true });
  const m2 = await montar({ empresaId: 'E1', localId: 'L1', rol: 'Encargado' });
  check('R2 si el servidor aún no tiene la función, no se enseña nada', m2.div.innerHTML === '', m2.div.innerHTML.slice(0, 200));
  await desmontar(m2);
}
// R3, R4
{
  const ll = servidor();
  const m = await montar({ empresaId: 'E1', localId: 'L1', rol: 'Encargado' });
  const tarjeta = m.div.querySelector('[data-resumen-diario]');
  const sw = m.div.querySelector('[role="switch"]');
  const hora = m.div.querySelector('select');
  check('R3 lee el estado del local', ll[0]?.nombre === 'inv_avisos_diarios_leer' && ll[0].args.p_empresa_id === 'E1' && ll[0].args.p_local_id === 'L1', ll[0]);
  check('R3 tarjeta con título, interruptor apagado con nombre y hora 08:00',
    !!tarjeta && /Resumen diario al móvil/.test(tarjeta.textContent) && sw?.getAttribute('aria-checked') === 'false'
    && /Enviar el resumen diario/.test(sw?.getAttribute('aria-label') || sw?.textContent || '') && hora?.value === '8'
    && hora.options.length === 24 && hora.options[8].textContent === '08:00', tarjeta?.textContent);
  const etiquetaHora = hora && m.div.querySelector(`label[for="${hora.id}"]`);
  check('R3 la hora tiene etiqueta', !!etiquetaHora && /Hora/.test(etiquetaHora.textContent));
  await act(async () => { sw.click(); await espera(); await espera(); });
  const g = ll.find((x) => x.nombre === 'inv_avisos_diarios_guardar');
  check('R4 encender guarda al momento (activo, hora 8)', g && g.args.p_activo === true && g.args.p_hora === 8 && g.args.p_empresa_id === 'E1' && g.args.p_local_id === 'L1', g);
  const estado = m.div.querySelector('[role="status"]');
  check('R4 queda encendido y lo anuncia', sw.getAttribute('aria-checked') === 'true' && /Guardado/.test(estado?.textContent || ''), estado?.textContent);
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
    set.call(hora, '20'); hora.dispatchEvent(new window.Event('change', { bubbles: true })); await espera(); await espera();
  });
  const g2 = ll.filter((x) => x.nombre === 'inv_avisos_diarios_guardar').pop();
  check('R4 cambiar la hora guarda la hora', g2.args.p_hora === 20 && g2.args.p_activo === true, g2);
  await desmontar(m);
}
// R5
{
  servidor({ fallaGuardar: true });
  const m = await montar({ empresaId: 'E1', localId: 'L1', rol: 'Propietario' });
  const sw = m.div.querySelector('[role="switch"]');
  await act(async () => { sw.click(); await espera(); await espera(); });
  const alerta = m.div.querySelector('[role="alert"]');
  check('R5 si falla, vuelve a apagado y sale un error', sw.getAttribute('aria-checked') === 'false' && /No se ha podido guardar/.test(alerta?.textContent || ''), alerta?.textContent);
  await desmontar(m);
}
// R6, R7
{
  servidor({ estado: { activo: true, hora: 7, ultimo_envio: '2027-01-04', puede_cambiar: false } });
  const m = await montar({ empresaId: 'E1', localId: 'L1', rol: 'Encargado' });
  const txt = m.div.textContent;
  check('R6 dice el último envío (04/01) y recuerda activar las notificaciones', /Último envío: 04\/01/.test(txt) && /Notificaciones/.test(txt), txt);
  const sw = m.div.querySelector('[role="switch"]');
  check('R7 sin permiso para cambiarlo, el interruptor y la hora están desactivados', sw.disabled === true && m.div.querySelector('select').disabled === true);
  await desmontar(m);
}

console.log(fallos ? `\n${fallos} comprobación(es) fallan` : '\nTodo correcto');
process.exit(fallos ? 1 : 0);
