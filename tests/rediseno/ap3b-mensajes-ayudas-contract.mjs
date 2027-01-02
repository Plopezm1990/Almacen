// Entrega 3B de la auditoría de apariencia: «Mensajes y ayudas» (AP-34, AP-65, AP-66, AP-67, AP-68, AP-69 y AP-100).
// docs/auditoria-apariencia/06_TEXTOS_Y_GLOSARIO.md, 12_BACKLOG_PRIORIZADO.md y 23_ENTREGA_3B.md.
//
// AP-34  Un solo traductor de errores: qué ha pasado, si se ha guardado y qué hacer. El detalle técnico va solo a «Errores del sistema».
// AP-65  Un aviso vacío no ocupa sitio (sin fondo ni relleno).
// AP-66  Palabras de la tienda: «Corregir existencias», «Movimientos», y la tabla del documento 06.
// AP-67  Una frase corta y «Cómo funciona», que se abre al tocar y recuerda que ya se leyó.
// AP-68  Sin «Empleados cargados.» ni «Fichajes cargados.»: solo se avisa al cargar o si falla.
// AP-69  Sin códigos internos en pantalla («SIN_REEMBOLSO», «espaciosLocales»).
// AP-100 «Panel general, Resultados y Libro de IVA se ven por local. El resto, por empresa.»
//
// La prueba en el navegador (las 45 pantallas sin palabras prohibidas) está en 23_ENTREGA_3B.md.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/ap3b-mensajes-ayudas-contract.mjs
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
  if (i < 0) i = texto.indexOf('\nconst ' + nombre + ' = ');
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
const NBSP = '\u00A0';
const inicioApp = (t) => t.indexOf('\nvar fmt = (n2) =>');
// Quita los escapes del paquete («\xE9», «\u2014») para buscar el texto como se lee en pantalla.
const dec = (t) => t.replace(/\\x([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\u([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

// ---------- E: las dos copias y la versión ----------
const PIEZAS = ['traducirErrorAP3B', 'AyudaAP3B', 'EstadoCargaDatosPM12', 'configMensajeError', 'NOMBRES_COLECCION_AVISO_F101'];
const distintas = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas existen y la copia legible es idéntica', distintas.length === 0, distintas.join(', '));
check('E2 index.html pide la versión nueva de fuente.js', /fuente\.js\?v=(ap3b-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(leer('index.html')), (leer('index.html').match(/fuente\.js\?v=[^"]*/) || [''])[0]);

// ---------- T: traductor de errores (AP-34) ----------
const enviados = [];
// El detalle técnico se manda a «Errores del sistema» (tabla errores_sistema): aquí, a un cliente falso.
window.__nubeActiva = true;
window.getSupabaseClient = async () => ({ from: (tabla) => ({ insert: async (fila) => { enviados.push({ tabla, ...fila }); return {}; } }) });
globalThis.fetch = async () => ({ ok: true });
const traducir = cargar('traducirErrorAP3B');
if (typeof traducir !== 'function') check('T0 existe traducirErrorAP3B', false);
else {
  const raro = traducir(new TypeError("Cannot read properties of undefined (reading 'importe')"));
  check('T1 un error desconocido sale traducido: sin «Cannot», «undefined» ni «TypeError»', !/Cannot|undefined|TypeError|importe'/.test(raro) && /No se ha guardado\./.test(raro) && /Errores del sistema/.test(raro), raro);
  await esperar(); await esperar();
  check('T2 el detalle técnico va solo a «Errores del sistema»', enviados.some((f) => f.tabla === 'errores_sistema' && /Cannot read properties/.test(f.mensaje)), enviados);
  check('T3 sin sesión: «No se ha guardado. Inicia sesión para cambiar esto.»', traducir(new Error('No hay una sesión sincronizada.')) === 'No se ha guardado. Inicia sesión para cambiar esto.', traducir(new Error('No hay una sesión sincronizada.')));
  const red = traducir(new Error('Failed to fetch'));
  check('T4 sin conexión: dice qué pasó, que no se guardó y qué hacer', /^Sin conexión con el servidor\. No se ha guardado\. Revisa la conexión/.test(red), red);
  const permiso = traducir({ code: '42501', message: 'permission denied for table productos' });
  check('T5 sin permiso: «Tu cargo no puede hacer esto.»', /^Tu cargo no puede hacer esto\. No se ha guardado\./.test(permiso) && !/permission|42501/.test(permiso), permiso);
  check('T6 un mensaje ya escrito para la tienda pasa tal cual', traducir(new Error('Escribe el nombre del producto.')) === 'Escribe el nombre del producto.');
  check('T7 si sí se guardó, lo dice', /Está guardado\./.test(traducir(new Error('Failed to fetch'), { guardado: true })));
  check('T8 un código interno («stock_no_configurado») no sale en pantalla', !/stock_no_configurado/.test(traducir(new Error('stock_no_configurado'))), traducir(new Error('stock_no_configurado')));
  check('T9 el texto de la pantalla puede decir qué se intentaba', /^No se pudo guardar el cliente\. No se ha guardado\.|^No se pudo guardar el cliente\. Vuelve/.test(traducir(new Error('xyz_raro'), { quePaso: 'No se pudo guardar el cliente.' })) || /^No se pudo guardar el cliente\./.test(traducir(new Error('xyz_raro'), { quePaso: 'No se pudo guardar el cliente.' })), traducir(new Error('xyz_raro'), { quePaso: 'No se pudo guardar el cliente.' }));
}
const cfgError = cargar('configMensajeError');
if (typeof cfgError === 'function') {
  const r = cfgError(new Error('No hay una sesión sincronizada.'));
  check('T10 Configuración: «No se ha guardado. Inicia sesión para cambiar esto.»', r === 'No se ha guardado. Inicia sesión para cambiar esto.', r);
  const r2 = cfgError(new Error('relation "x" does not exist'));
  check('T11 Configuración ya no pega el texto técnico entre paréntesis', !/\(|relation|does not exist/.test(r2), r2);
} else check('T10 existe configMensajeError', false);
for (const [nombre, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const app = t.slice(inicioApp(t));
  const crudos = (app.match(/setError\(e2\?\.message \|\| configMensajeError\(e2\)\)/g) || []).length;
  check(`T12 [${nombre}] Configuración no enseña el mensaje técnico antes que el traducido`, crudos === 0, `${crudos} casos`);
  const directos = (app.match(/setError\((?:String\()?e2\?\.message \|\| (?:e2 \|\| )?"/g) || []).length;
  check(`T13 [${nombre}] los errores de pantalla pasan por el traductor`, directos === 0, `${directos} casos`);
}

// ---------- M: avisos de carga (AP-68) ----------
const Estado = cargar('EstadoCargaDatosPM12');
if (typeof Estado !== 'function') check('M0 existe EstadoCargaDatosPM12', false);
else {
  await montar(React.createElement(Estado, { estado: 'cargado_con_datos', etiqueta: 'Empleados' }));
  check('M1 con datos ya cargados no sale «Empleados cargados.»', textoDe(document.getElementById('root')) === '', textoDe(document.getElementById('root')));
  await montar(React.createElement(Estado, { estado: 'vacio_confirmado', etiqueta: 'Empleados' }));
  check('M2 vacío: «Todavía no hay empleados.»', textoDe(document.getElementById('root')) === 'Todavía no hay empleados.', textoDe(document.getElementById('root')));
  await montar(React.createElement(Estado, { estado: 'cargando', etiqueta: 'Fichajes' }));
  check('M3 cargando sí avisa', /Cargando fichajes/.test(textoDe(document.getElementById('root'))));
  await montar(React.createElement(Estado, { estado: 'cargado_con_datos', etiqueta: 'Fichajes', pendiente: true }));
  check('M4 cambios sin subir: sin la palabra «sincronizar»', /sin subir/.test(textoDe(document.getElementById('root'))) && !/sincroniz/i.test(textoDe(document.getElementById('root'))), textoDe(document.getElementById('root')));
}

// ---------- H: «Cómo funciona» (AP-67) ----------
const Ayuda = cargar('AyudaAP3B');
if (typeof Ayuda !== 'function') check('H0 existe AyudaAP3B', false);
else {
  localStorage.clear();
  await montar(React.createElement(Ayuda, { id: 'albaranes', resumen: 'Copia el albarán tal y como viene en el papel.' }, 'Texto largo de ayuda.'));
  const b = boton(/Cómo funciona/);
  check('H1 se ve la frase corta y el botón «Cómo funciona», sin el texto largo', !!b && /Copia el albarán/.test(textoDe(document.getElementById('root'))) && !/Texto largo/.test(textoDe(document.getElementById('root'))));
  check('H2 el botón dice si está abierto (aria-expanded)', b?.getAttribute('aria-expanded') === 'false', b?.getAttribute('aria-expanded'));
  await clic(b);
  check('H3 al tocar se abre el texto largo', /Texto largo/.test(textoDe(document.getElementById('root'))) && boton(/Cómo funciona/)?.getAttribute('aria-expanded') === 'true');
  check('H4 recuerda que se leyó', localStorage.getItem('la-ayuda-leida:albaranes') === '1', localStorage.getItem('la-ayuda-leida:albaranes'));
  await montar(React.createElement(Ayuda, { id: 'albaranes', resumen: 'Copia el albarán.' }, 'Texto largo de ayuda.'));
  check('H5 al volver, sale cerrado y marcado como leído', !/Texto largo/.test(textoDe(document.getElementById('root'))) && document.querySelector('[data-ayuda-leida="1"]') !== null);
}
for (const [nombre, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const usos = new Set([...t.matchAll(/createElement\(AyudaAP3B, \{ id: "([a-z_]+)"/g)].map((m) => m[1]));
  check(`H6 [${nombre}] al menos 15 pantallas usan «Cómo funciona»`, usos.size >= 15, `${usos.size}: ${[...usos].join(', ')}`);
}

// ---------- X: textos del documento 06 (AP-66, AP-69, AP-100) ----------
const FUERA = [
  'Corregir caché', 'desincronizó la caché', 'Kardex —', '"Kardex"', 'Punto de pedido: se te va a agotar', 'proyección interna', 'snapshot histórico',
  'SIN_REEMBOLSO queda pendiente', 'fichas legadas', 'en el contexto activo (respuesta confirmada)', 'No hay una sesión sincronizada',
  'Cocina necesita conexión con el servidor; no se ha registrado', 'Cómo va el negocio, sin entrar', 'La separación por local ya está activa',
  'sin sincronizar', 'Diagnóstico de sincronización', 'cuenta sincronizada', 'No se pudo consultar el terminal de este navegador.',
  'requieren una sesión autenticada de Propietario', 'La receta rinde ', 'cargados.`', '"No se pudo completar la operación." + (texto',
];
const DENTRO = [
  'Corregir existencias', 'Movimientos — ', 'Pide ya: se acaba antes de que llegue el proveedor', 'Panel general, Resultados y Libro de IVA se ven por local. El resto, por empresa.',
  'Las devoluciones sin reembolso quedan pendientes de revisar con tu gestoría.', 'Cada venta cuenta en su fecha, con el IVA de ese día.',
  'Sin conexión. No llegan comandas nuevas. Avisa en sala.', 'No sabemos qué caja es este equipo. Elígela en Configuración.', 'Solo el propietario puede cambiar esto.',
  'Trabajar solo en este equipo', 'De esta receta sale ', 'Faltan datos de coste de algunos empleados.', 'Si no coinciden, pulsa «Corregir existencias».',
];
for (const [nombre, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const app = dec(t.slice(inicioApp(t)));
  const quedan = FUERA.filter((x) => app.includes(x));
  check(`X1 [${nombre}] ya no quedan los textos retirados`, quedan.length === 0, quedan.join(' | '));
  const faltan = DENTRO.filter((x) => !app.includes(x));
  check(`X2 [${nombre}] están los textos nuevos`, faltan.length === 0, faltan.join(' | '));
  const crudos = (app.match(/principal: f22\.key/g) || []).length;
  check(`X3 [${nombre}] Diagnóstico nombra los datos, no su clave interna («espaciosLocales»)`, crudos === 0 && (app.match(/principal: nombreColeccionAvisoF101\(f22\.key\)/g) || []).length >= 2, `${crudos} con la clave`);
}
const NOMBRES = cargar('NOMBRES_COLECCION_AVISO_F101');
check('X4 «espaciosLocales» se lee «Locales»', NOMBRES?.espaciosLocales === 'locales' && !!NOMBRES?.plantasLocales, NOMBRES?.espaciosLocales);

// ---------- C: aviso vacío (AP-65) ----------
const css = leer('la-apariencia.css');
check('C1 un aviso vacío no tiene fondo ni relleno, en cualquier pantalla', /#root \[role="status"\]:empty[^{]*\{[^}]*padding: 0[^}]*background: (?:transparent|none)/.test(css) && /#root \.la-ui-alert:empty/.test(css));

if (root) await act(async () => root.unmount());
if (fallos) { console.error(`\nAP3B_MENSAJES_AYUDAS=FALLA (${fallos})`); process.exit(1); }
console.log('\nAP3B_MENSAJES_AYUDAS=OK');
