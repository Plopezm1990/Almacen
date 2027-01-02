// Entrega 4A de la auditoría de apariencia: «Colores con sentido» (AP-37, AP-38, AP-39, AP-76 y AP-104).
// docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md y 26_ENTREGA_4A.md.
//
// AP-37  Ningún botón ni tarjeta del contenido en verde fijo (#123B2D): llevan el color de la empresa.
//        El menú oscuro fijo (barra lateral y cabecera del móvil) es una decisión que se respeta.
// AP-38  El color de marca no dice «bien» ni «mal»: bien en verde, ojo en ámbar, mal en rojo.
// AP-39  Resultados: «▲» y verde si mejora, «▼» y rojo si empeora; en gastos, al revés.
// AP-76  Las chapas de estado tienen fondo: las parejas suaves, no `color + "22"`.
// AP-104 «Personal sobre ventas» sin nóminas: «Sin nóminas este mes», en gris.
//
// La medida en el navegador (color de empresa granate: zonas en verde fijo en 45 pantallas) está en
// 26_ENTREGA_4A.md.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/ap4a-colores-con-sentido-contract.mjs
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

const css = leer('la-apariencia.css');

// ---------- E: las dos copias y la versión ----------

// ---------- E: las dos copias y la versión ----------
const PIEZAS = ['Pill2', 'estiloElegidoAP4A', 'fondoSuaveAP4A', 'flechaVariacionAP4A', 'DiagnosticoStock', 'FichasCosto', 'FacturasLegacy', 'LibroIva', 'Produccion', 'Resultados', 'PanelDireccion', 'CostePersonal', 'InicioEmpleado', 'Productos', 'SaldoAlmacen', 'VentaRapida'];
const distintas = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas existen y son iguales en la copia legible', distintas.length === 0, distintas);
check('E2 index.html pide la versión ap4a (o posterior) de fuente.js y de la hoja', /fuente\.js\?v=(qaf|q18|q19|q22|q23|q24|q31|f6e1|f6e2|f6e3|f4fix|ap(4[a-e]|5[a-e]))-/.test(leer('index.html')) && /la-apariencia\.css\?v=(qaf|q18|q19|q22|q23|q24|q31|f6e1|f6e2|f6e3|f4fix|ap(4[a-e]|5[a-e]))-/.test(leer('index.html')));

const app = dec(fuente.slice(inicioApp(fuente)));

// ---------- V: AP-37, sin verde fijo en el contenido ----------
const usosChrome = (app.match(/C2\.chrome/g) || []).length;
// Quedan solo: la barra lateral (aside) y la cabecera del móvil, que son la marca del programa, y las
// cabeceras de tabla que se imprimen (las pone en papel la 4E).
const permitidos = (app.match(/createElement\("aside", \{ style: \{ background: C2\.chrome/g) || []).length
  + (app.match(/md:hidden flex items-center justify-between px-4 py-2\.5 shrink-0", style: \{ background: C2\.chrome/g) || []).length
  + (app.match(/\{ className: "py-2 px-2 text-(left|center|right)", style: \{ background: C2\.chrome/g) || []).length
  + (app.match(/const thStyle = \{ color: (?:"#fff"|C2\.onChrome), background: C2\.chrome/g) || []).length;
check('V1 C2.chrome solo en el menú, la cabecera del móvil y las cabeceras que se imprimen', usosChrome === permitidos, { usosChrome, permitidos });
check('V2 TPV: «Venta rápida» y «Sala» con el aspecto «elegido» (no verde fijo ni botón principal)', /onClick: \(\) => setModoTPV\("SALA"\),[\s\S]{0,140}style: \{ minHeight: 44, \.\.\.estiloElegidoAP4A\(!esRapida\) \}/.test(app) && /style: \{ minHeight: 44, \.\.\.estiloElegidoAP4A\(esRapida\) \}/.test(app));
check('V3 los filtros de Productos, Recetas y Saldo usan el aspecto «elegido»', (app.match(/estiloElegidoAP4A\((filtroTipo === t22\.id|filtroSeccion === "todas"|ubicacion === o22\.id)\)/g) || []).length === 3);
check('V4 no queda el texto #9CB6A9 (gris verdoso del tema antiguo)', !/9CB6A9/.test(app));
const elegido = cargar('estiloElegidoAP4A');
const e1 = typeof elegido === 'function' ? elegido(true) : {};
const e0 = typeof elegido === 'function' ? elegido(false) : {};
check('V5 «elegido»: fondo suave de la marca, borde de 2 px, negrita y texto en color de texto', e1.background === 'var(--c-accent-soft)' && /^2px solid var\(--c-accent\)$/.test(e1.border || '') && e1.fontWeight === 700 && e1.color === 'var(--c-ink)' && e0.background === 'var(--c-surface)', { e1, e0 });
check('V6 las tarjetas de total (Facturas, Libro de IVA, Producción) van en el color de la empresa', (app.match(/style: \{ background: C2\.accentFill, color: C2\.onAccent \}/g) || []).length >= 3);

// ---------- S: AP-38, la marca no dice bien ni mal ----------
const pares = app.match(/\? C2\.accent : (C2\.red|C2\.amber|Math\.abs)|\? C2\.amber : C2\.accent\b|> 0 \? C2\.accent : C2\.ink(?!Soft)|<= 35 \? C2\.accent|\? C2\.accent : fila\.tono === "salida"|efecto > 0 \? C2\.accent/g) || [];
check('S1 ningún «bien / mal» en el color de marca (verde para bien)', pares.length === 0, pares.slice(0, 8));
check('S2 «Trabajando» en verde', /createElement\(Pill2, \{ color: abierto \? C2\.green : C2\.inkSoft \}, abierto \? "Trabajando" : "Fuera"\)/.test(app));
check('S3 albarán confirmado, producción completada, APPCC conforme: en verde', /a22\.estado === "confirmado" \? C2\.green/.test(app) && /p22\.estado === "completado" \? C2\.green/.test(app) && /hechoHoy\.conforme \? C2\.green/.test(app));
check('S4 «Beneficio estimado» y la caja a 30 días: verde si va bien, rojo si va mal', /beneficioMes >= 0 \? C2\.green : C2\.red/.test(app) && /cajaFutura30d >= 0 \? C2\.green : C2\.red/.test(app));
check('S5 «Margen» es una cifra normal: color de texto, y rojo solo si es negativa', /label: "Margen", valor: `\$\{eurAP3A\(rHoy\.margen\)\}`, color: rHoy\.margen < 0 \? C2\.red : C2\.ink/.test(app) && /label: "Margen del mes", valor: `\$\{eurAP3A\(rMes\.margen\)\}`, color: rMes\.margen < 0 \? C2\.red : C2\.ink/.test(app));

// ---------- R: AP-39, subidas y bajadas en Resultados ----------
const flecha = cargar('flechaVariacionAP4A');
check('R1 «▲» si sube y «▼» si baja; nada si es igual', typeof flecha === 'function' && flecha('+50 % vs. oct') === '▲' && flecha('−10 % vs. oct') === '▼' && flecha('igual que oct') === '' && flecha('sin dato en oct') === '');
check('R2 el tono «bien» es verde, no el color de marca', /const tonoColor = \(tono\) => tono === "bien" \? C2\.green : tono === "mal" \? C2\.red : C2\.inkSoft;/.test(app));
check('R3 la línea de la variación lleva la flecha, escondida al lector de pantalla (ya dice «+» o «−»)', /"data-variacion": id, style: \{ color: tonoColor\(v22\.tono\) \} \}, flechaVariacionAP4A\(v22\.texto\) \? h\("span", \{ "aria-hidden": "true" \}, flechaVariacionAP4A\(v22\.texto\) \+ " "\) : null, v22\.texto\)/.test(app));

// ---------- P: AP-76, chapas con fondo ----------
check('P1 ninguna chapa se pinta con `color + "22"`', !/\+ "22"/.test(app));
const fondo = cargar('fondoSuaveAP4A');
const C2f = { red: 'var(--c-red)', amber: 'var(--c-amber)', green: 'var(--c-green, #166534)', accent: 'var(--c-accent)', inkSoft: 'var(--c-ink-soft)' };
check('P2 rojo → rojo suave, ámbar → ámbar suave, verde → verde suave, marca → marca suave, gris → fondo', typeof fondo === 'function'
  && fondo(C2f.red) === 'var(--c-red-soft)' && fondo(C2f.amber) === 'var(--c-amber-soft)' && fondo(C2f.green) === 'var(--c-green-soft, #E3F4E8)' && fondo(C2f.accent) === 'var(--c-accent-soft)' && fondo(C2f.inkSoft) === 'var(--c-bg)');
const Pill2 = cargar('Pill2');
await montar(React.createElement('div', null, React.createElement(Pill2, { color: 'var(--c-amber)' }, 'Pendiente')));
const chapa = document.querySelector('.la-ui-badge');
check('P3 la chapa montada tiene fondo válido', /background: var\(--c-amber-soft\)/.test(chapa?.getAttribute('style') || ''), chapa?.getAttribute('style'));
check('P4 Reconciliación usa el fondo del estado', /background: ESTADO_RECONCILIACION\[d2\.estado\]\.fondo, color: ESTADO_RECONCILIACION\[d2\.estado\]\.color/.test(app));

// ---------- N: AP-104, sin nóminas ----------
check('N1 Panel de dirección sin nóminas: «Sin nóminas este mes», en gris', /label: "Personal sobre ventas",\s*valor: porcentajePersonal === null \? "—" : !\(costePersonalMes > 0\) \? "Sin nóminas este mes" : `\$\{fmt\(porcentajePersonal\)\}%`,\s*color: porcentajePersonal === null \|\| !\(costePersonalMes > 0\) \? C2\.inkSoft : porcentajePersonal <= 35 \? C2\.green/.test(app));
check('N2 Nóminas sin coste: «Sin nóminas este mes», en gris', /porcentajeSobreVentas === null \|\| !\(costeTotalMes > 0\) \? C2\.inkSoft : porcentajeSobreVentas > 35 \? C2\.red : porcentajeSobreVentas > 30 \? C2\.amber : C2\.green/.test(app) && /!\(costeTotalMes > 0\) \? "Sin nóminas este mes"/.test(app));

if (root) await act(async () => root.unmount());
console.log(fallos === 0 ? 'AP4A_COLORES_CON_SENTIDO=OK' : `AP4A_COLORES_CON_SENTIDO=FALLA (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);
