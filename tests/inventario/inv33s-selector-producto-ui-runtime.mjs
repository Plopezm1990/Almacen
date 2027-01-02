// INV-33 (fase 5, entrega 3): un solo selector de producto.
//
// El problema: cada pantalla elegía el producto en una lista desplegable larga, sin buscador. Con 200
// productos había que bajar y bajar; no se podía buscar por código ni por EAN, ni escanear, ni ver los
// últimos usados, y cada pantalla lo hacía a su manera.
//
// E  fuente.js y su copia legible: la pieza es idéntica y la usan Mermas, Traspasos, Pedidos,
//    Albaranes, Recetas, Devoluciones, Ajuste entre productos y Fusionar, sin la lista vieja.
// P  la búsqueda REAL: sin acentos, por nombre, código o EAN, varias palabras, orden, recientes,
//    tope de resultados y tiempo con 200 productos.
// R  la pieza REAL montada con React 18 en jsdom: teclado, ARIA, escáner, opción vacía, sugeridos y
//    últimos usados guardados en el equipo.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/inv33s-selector-producto-ui-runtime.mjs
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
const cuenta = (texto, trozo) => texto.split(trozo).length - 1;

// ---------- E ----------
const PIEZAS = ['CLAVE_RECIENTES_F5E3', 'normalizarBusquedaF5E3', 'buscarProductosF5E3', 'leerRecientesF5E3', 'guardarRecienteF5E3', 'SelectorProductoF5E3'];
const faltan = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas del selector existen y la copia legible es idéntica', faltan.length === 0, faltan.join(', '));

// Cada pantalla: cuántas veces monta el selector y qué trozo de la lista vieja ya no puede estar.
const PANTALLAS = [
  ['Mermas', 1, ['"Selecciona un producto"), productos.map(']],
  ['Pedidos', 1, ['"\\u2014 Elige un producto \\u2014"']],
  ['Albaranes', 1, ['label: "Todo el cat\\xE1logo"']],
  ['FichasCosto', 1, ['onChange: (e2) => updateComponente(idx, "productoId", e2.target.value)']],
  ['Devoluciones', 1, ['h3("option", { value: "" }, "Selecciona un producto")']],
  ['Productos', 3, ['onChange: (e2) => setCruce({ ...cruce, origenId: e2.target.value })', 'onChange: (e2) => setCruce({ ...cruce, destinoId: e2.target.value })',
    'onChange: (e2) => setFusionINV35({ ...fusionINV35, destinoId: e2.target.value']],
  ['Traspasos', 3, ['}, productoOptions))', '}, origenOptions))', 'selectNode({ value: productoDestinoInterId']],
];
for (const [nombre, t] of [['fuente', fuente], ['espejo', espejo]]) {
  for (const [comp, veces, viejos] of PANTALLAS) {
    const cuerpo = extraer(t, comp) || '';
    const n = cuenta(cuerpo, 'createElement(SelectorProductoF5E3, {') + cuenta(cuerpo, 'h3(SelectorProductoF5E3, {');
    const quedan = viejos.filter((v) => cuerpo.includes(v));
    check(`E2 [${nombre}] ${comp} usa el selector único (${veces}) y ya no la lista vieja`, cuerpo !== '' && n === veces && quedan.length === 0, { montajes: n, quedan });
  }
}
check('E3 index.html pide una versión nueva de fuente.js', /fuente\.js\?v=(inv33s1-20261225|inv22f1-20261225|inv14l1-20261225|f5e5h1-20261225|f5e6h1-20261225|lst1-20261226|inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(leer('index.html')), (leer('index.html').match(/fuente\.js\?v=[^"]*/) || [''])[0]);
if (faltan.length) { console.log(`\nINV33S_SELECTOR=FAIL (${fallos})`); process.exit(1); }

// ---------- montaje ----------
const import_react4 = Object.assign({ default: React }, React);
const Icono = (nombre) => (props) => React.createElement('svg', { 'data-icono': nombre, width: props?.size || 16 });
let escanerAbierto = null;
function EscanerFalso({ onDetectado, onClose }) {
  escanerAbierto = { onDetectado, onClose };
  return React.createElement('div', { 'data-escaner': '1' }, 'escáner');
}
const C2 = { ink: '#111', inkSoft: '#555', line: '#ccc', surface: '#fff', surfaceSoft: '#eee', accent: '#e43', bg: '#fafafa', red: '#c00', green: '#080', amber: '#a60' };
const M = new Function('import_react4', 'window', 'C2', 'X2', 'ScanBarcode', 'Search', 'EscanerCodigoBarras',
  PIEZAS.map((n) => extraer(espejo, n)).join('\n') + `\nreturn { ${PIEZAS.join(', ')} };`,
)(import_react4, dom.window, C2, Icono('x'), Icono('scan'), Icono('search'), EscanerFalso);

// 200 productos con nombres, códigos y EAN; unos cuantos con acentos y palabras compartidas.
const productos = [];
const nombres = ['Agua mineral', 'Azúcar blanco', 'Café molido', 'Cebolla', 'Harina de trigo', 'Leche entera', 'Limón', 'Pimentón', 'Sal fina', 'Tomate triturado'];
for (let i = 0; i < 200; i++) {
  const base = nombres[i % nombres.length];
  productos.push({ id: 'p' + i, nombre: `${base} ${Math.floor(i / nombres.length) + 1}`, codigo: `COD-${String(i).padStart(3, '0')}`, codigoBarras: String(8410000000000 + i), unidad: i % 3 ? 'unidad' : 'kg', stock: i });
}
productos.push({ id: 'cafe-leche', nombre: 'Café con leche', codigo: 'CAFLE', codigoBarras: '8412345678905', unidad: 'unidad', stock: 3 });
const porId = (id) => productos.find((p) => p.id === id);

// ---------- P ----------
{
  const N = M.normalizarBusquedaF5E3;
  check('P1 normalizar quita acentos, mayúsculas y espacios de más', N('  Azúcar   BLANCO ') === 'azucar blanco' && N(null) === '' && N('Pimentón') === 'pimenton');
  const B = (t, o) => M.buscarProductosF5E3(productos, t, o);
  const nombresDe = (r) => r.lista.map((p) => p.nombre);
  let r = B('azucar');
  check('P2 «azucar» encuentra «Azúcar» sin escribir el acento', r.total === 20 && r.lista.every((p) => p.nombre.startsWith('Azúcar')), { total: r.total, primero: nombresDe(r)[0] });
  r = B('PIMENTON 3');
  check('P3 varias palabras: todas tienen que estar («pimentón 3»)', r.lista.length >= 1 && r.lista.every((p) => /Pimentón/.test(p.nombre) && /3/.test(p.nombre + p.codigo + p.codigoBarras)), nombresDe(r).slice(0, 5));
  r = B('cod-017');
  check('P4 por código, sin distinguir mayúsculas', r.lista[0]?.id === 'p17' && r.exacto?.id === 'p17', { primero: r.lista[0]?.id, exacto: r.exacto?.id });
  r = B('8410000000123');
  check('P5 por EAN completo: ese producto, el primero y marcado como exacto', r.lista[0]?.id === 'p123' && r.exacto?.id === 'p123');
  r = B('caf');
  check('P6 orden: primero los que empiezan por lo escrito, después por nombre', r.lista[0]?.nombre.startsWith('Café') && nombresDe(r).slice(0, 2).join() === 'Café con leche,Café molido 1', nombresDe(r).slice(0, 3));
  r = B('leche');
  check('P7 también encuentra la palabra dentro del nombre («Café con leche»)', nombresDe(r).includes('Café con leche') && nombresDe(r)[0].startsWith('Leche entera'), nombresDe(r).slice(0, 3));
  r = B('', { limite: 30 });
  check('P8 sin escribir: todos por orden alfabético, con tope', r.lista.length === 30 && r.total === 201 && r.lista[0].nombre === 'Agua mineral 1' && r.recientes.length === 0, { n: r.lista.length, total: r.total, primero: r.lista[0]?.nombre });
  r = B('', { recientes: ['p50', 'ya-no-existe', 'p7', 'p50'] });
  check('P9 sin escribir: arriba los últimos usados que siguen en la lista, sin repetir', r.recientes.map((p) => p.id).join() === 'p50,p7' && !r.lista.some((p) => p.id === 'p50' || p.id === 'p7'), r.recientes.map((p) => p.id));
  r = B('', { recientes: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'] });
  check('P10 como mucho cinco últimos usados', r.recientes.length === 5);
  r = B('tomate triturado');
  check('P10b los números del nombre se ordenan como números (1, 2… 10, no 1, 10, 2)', nombresDe(r).slice(0, 3).join() === 'Tomate triturado 1,Tomate triturado 2,Tomate triturado 3', nombresDe(r).slice(0, 3));
  r = B('zzz no existe');
  check('P11 sin coincidencias: lista vacía y total 0', r.lista.length === 0 && r.total === 0 && r.exacto === null);
  check('P12 una lista que no es lista no rompe', M.buscarProductosF5E3(null, 'a').total === 0);
  const veces = 200; const t0 = performance.now();
  for (let i = 0; i < veces; i++) B(['agua', 'cod-1', 'tomate 2', 'leche', '84100000001'][i % 5]);
  const ms = (performance.now() - t0) / veces;
  check(`P13 con 200 productos cada búsqueda tarda menos de 5 ms (${ms.toFixed(2)} ms)`, ms < 5);
  const almacen = (() => { const d = {}; return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, d }; })();
  M.guardarRecienteF5E3(almacen, 'a'); M.guardarRecienteF5E3(almacen, 'b'); M.guardarRecienteF5E3(almacen, 'a');
  check('P14 últimos usados: el más reciente primero y sin repetir', M.leerRecientesF5E3(almacen).join() === 'a,b', M.leerRecientesF5E3(almacen));
  for (let i = 0; i < 20; i++) M.guardarRecienteF5E3(almacen, 'x' + i);
  check('P15 guarda como mucho ocho', M.leerRecientesF5E3(almacen).length === 8 && M.leerRecientesF5E3(almacen)[0] === 'x19');
  almacen.setItem(M.CLAVE_RECIENTES_F5E3, '{roto');
  check('P16 si lo guardado está roto o no hay almacén, devuelve una lista vacía', M.leerRecientesF5E3(almacen).length === 0 && M.leerRecientesF5E3(null).length === 0
    && (() => { try { M.guardarRecienteF5E3({ setItem() { throw new Error('lleno'); }, getItem: () => null }, 'z'); return true; } catch { return false; } })());
}

// ---------- R ----------
const raiz = createRoot(document.getElementById('root'));
let elegido = null; let cambios = 0;
function Banco({ inicial = '', props = {} }) {
  const [v, setV] = React.useState(inicial);
  elegido = v;
  return React.createElement('label', null, 'Producto', React.createElement(M.SelectorProductoF5E3, {
    productos, value: v, onChange: (id) => { cambios++; setV(id); }, detalle: (p) => `${p.stock} ${p.unidad}`, ...props,
  }));
}
const montar = (inicial, props) => act(async () => { raiz.render(React.createElement(Banco, { key: Math.random(), inicial, props })); });
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const entrada = () => $('input[role="combobox"]');
const opciones = () => $$('[role="option"]');
const escribir = (texto) => act(async () => {
  const el = entrada();
  Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(el, texto);
  el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
});
const tecla = (key) => act(async () => { entrada().dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });
const enfocar = () => act(async () => { entrada().focus(); });
const pulsar = (el) => act(async () => {
  el.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
});
dom.window.localStorage.clear();

await montar('');
{
  const el = entrada();
  check('R1 es un cuadro de búsqueda accesible (combobox con lista)', el && el.getAttribute('aria-autocomplete') === 'list' && el.getAttribute('aria-expanded') === 'false'
    && !!el.getAttribute('aria-controls') && /nombre, c[oó]digo o EAN/i.test(el.getAttribute('placeholder') || ''), el?.outerHTML.slice(0, 300));
  const esc = $('button[aria-label="Escanear código de barras"]');
  check('R2 tiene botón para escanear, de 44 px', !!esc && /44/.test(esc.getAttribute('style') || '') && esc.getAttribute('type') === 'button');
  await enfocar();
  check('R3 al entrar se abre la lista con todos por orden', el.getAttribute('aria-expanded') === 'true' && $('[role="listbox"]') && opciones()[0]?.textContent.includes('Agua mineral 1'), opciones()[0]?.textContent);
  check('R4 cada opción enseña el detalle que pide la pantalla (stock y unidad)', opciones()[0]?.textContent.includes('0 kg'), opciones()[0]?.textContent);
  check('R5 con 201 productos no pinta todos: avisa de que hay más', opciones().length <= 50 && /Hay \d+ m[aá]s/.test($('[role="listbox"]').textContent), opciones().length);
  const t0 = performance.now();
  await escribir('tomate 2');
  const ms = performance.now() - t0;
  check(`R6 escribir «tomate 2» filtra al momento (${ms.toFixed(0)} ms)`, opciones().length > 0 && opciones().every((o) => /Tomate/.test(o.textContent)) && ms < 300, opciones().map((o) => o.textContent).slice(0, 3));
  await tecla('ArrowDown');
  const activa = el.getAttribute('aria-activedescendant');
  check('R7 la flecha abajo marca la primera opción (aria-activedescendant)', !!activa && document.getElementById(activa)?.getAttribute('aria-selected') === 'true');
  await tecla('ArrowDown'); await tecla('ArrowUp');
  check('R8 la flecha arriba vuelve', el.getAttribute('aria-activedescendant') === activa);
  const nombreActiva = document.getElementById(activa).textContent;
  await tecla('Enter');
  check('R9 Intro elige la opción marcada y cierra la lista', elegido && nombreActiva.includes(porId(elegido)?.nombre) && el.getAttribute('aria-expanded') === 'false' && !$('[role="listbox"]'), { elegido, nombreActiva });
  check('R10 cerrado, el cuadro enseña el nombre elegido', entrada().value === porId(elegido).nombre, entrada().value);
  check('R11 lo elegido queda en «últimos usados» de este equipo', M.leerRecientesF5E3(dom.window.localStorage)[0] === elegido);
  const antes = elegido;
  await enfocar(); await escribir('cebolla'); await tecla('Escape');
  check('R12 Escape cierra sin cambiar lo elegido y recupera el nombre', elegido === antes && entrada().value === porId(antes).nombre && entrada().getAttribute('aria-expanded') === 'false');
  await enfocar(); await escribir('');
  const grupos = $$('[role="listbox"] [role="presentation"]').map((g) => g.textContent);
  check('R13 sin escribir, arriba «Últimos usados» con lo último elegido', grupos[0]?.includes('Últimos usados') && opciones()[0]?.textContent.includes(porId(antes).nombre), { grupos, primera: opciones()[0]?.textContent });
  await escribir('8412345678905'); await tecla('Enter');
  check('R14 escribir un EAN completo e Intro elige ese producto', elegido === 'cafe-leche', elegido);
  await enfocar(); await escribir('leche');
  const op = opciones().find((o) => o.textContent.includes('Leche entera 2'));
  await pulsar(op);
  check('R15 con el ratón o el dedo también se elige', porId(elegido)?.nombre === 'Leche entera 2', elegido);
  await enfocar(); await escribir('qwerty');
  check('R16 sin resultados lo dice', /Ning[uú]n producto coincide con «qwerty»/.test($('[role="listbox"]')?.textContent || ''), $('[role="listbox"]')?.textContent);
  await tecla('Escape');
  cambios = 0;
  await pulsar($('button[aria-label="Escanear código de barras"]'));
  check('R17 «Escanear» abre el escáner de siempre', !!$('[data-escaner]') && !!escanerAbierto);
  await act(async () => { escanerAbierto.onDetectado('8410000000042'); });
  check('R18 un código leído elige su producto y cierra el escáner', elegido === 'p42' && cambios === 1 && !$('[data-escaner]'), { elegido, cambios });
  await pulsar($('button[aria-label="Escanear código de barras"]'));
  await act(async () => { escanerAbierto.onDetectado('0000000000000'); });
  check('R19 un código que no es de ningún producto no cambia nada y lo dice', elegido === 'p42' && /Ning[uú]n producto tiene el c[oó]digo 0000000000000/.test(document.body.textContent), elegido);
  check('R20 sin opción vacía, no hay botón para quitar la elección', !$('button[aria-label="Quitar la elección"]'));
}
await montar('p3', { vacio: 'Es un producto nuevo, dar de alta', sugeridos: { titulo: 'Se parece a...', productos: [porId('p8'), porId('p18')] } });
{
  check('R21 con valor inicial enseña su nombre', entrada().value === 'Cebolla 1', entrada().value);
  await enfocar(); await escribir('');
  const textos = opciones().map((o) => o.textContent);
  const grupos = $$('[role="listbox"] [role="presentation"]').map((g) => g.textContent);
  check('R22 la opción vacía va la primera con su texto', textos[0]?.includes('Es un producto nuevo, dar de alta'), textos.slice(0, 2));
  check('R23 los sugeridos salen arriba con su título', grupos.some((g) => g.includes('Se parece a...')) && textos[1]?.includes('Sal fina 1') && textos[2]?.includes('Sal fina 2'), { grupos, textos: textos.slice(0, 3) });
  await pulsar(opciones()[0]);
  check('R24 elegir la opción vacía deja el valor en blanco', elegido === '' && entrada().value === '', elegido);
  await enfocar(); await escribir('limon 1'); await tecla('ArrowDown'); await tecla('Enter');
  check('R25 se vuelve a elegir sin problema', porId(elegido)?.nombre.startsWith('Limón 1'), elegido);
  const quitar = $('button[aria-label="Quitar la elección"]');
  check('R26 con opción vacía hay un botón para quitar la elección', !!quitar);
  await pulsar(quitar);
  check('R27 «Quitar» deja el valor en blanco', elegido === '');
}
await montar('p2', { accion: { id: '__nuevo__', texto: '+ Es un producto nuevo, nunca ha entrado' } });
{
  await enfocar(); await escribir('agua');
  const textos = opciones().map((o) => o.textContent);
  check('R29 una acción extra (producto nuevo) sale al final de la lista, también al buscar', textos[textos.length - 1]?.includes('Es un producto nuevo') && textos[0]?.includes('Agua'), textos.slice(-2));
  const antes = M.leerRecientesF5E3(dom.window.localStorage).join();
  await pulsar(opciones()[opciones().length - 1]);
  check('R30 elegir la acción avisa a la pantalla con su clave y no la guarda en últimos usados', cambios > 0 && elegido === '__nuevo__' && M.leerRecientesF5E3(dom.window.localStorage).join() === antes, elegido);
}
await montar('p4');
{
  // En el móvil el cuadro puede quedar abajo: al abrirse, la lista se desplaza para verse entera.
  const vistos = [];
  dom.window.HTMLElement.prototype.scrollIntoView = function (o) { vistos.push({ el: this, o }); };
  await enfocar();
  const lista = $('[role="listbox"]');
  check('R31 al abrir, la lista se desplaza lo justo para verse entera', vistos.some((v) => v.el === lista && v.o && v.o.block === 'nearest'), vistos.map((v) => v.el.getAttribute('role') || v.el.tagName));
  delete dom.window.HTMLElement.prototype.scrollIntoView;
  await tecla('Escape');
}
await montar('p1', { disabled: true });
{
  check('R28 desactivado: el cuadro y el escáner no se pueden usar', entrada().disabled && $('button[aria-label="Escanear código de barras"]').disabled);
}
await act(async () => raiz.unmount());

// ---------- M ----------
// En el móvil, dos archivos aparte (pm11-compra-mobile-*) recolocan la línea del pedido a proveedor. Antes la
// buscaban por su <select>; con el selector nuevo solo queda el <select> del proveedor y ponían todo el
// formulario en dos columnas. Se cargan los archivos reales sobre un formulario como el de Pedidos.
{
  const m = new JSDOM(`<!doctype html><html><head></head><body><div id="root"><div id="tarjeta"><div>Nuevo pedido</div><div id="cuerpo">
    <div class="grid"><label><span>Proveedor</span><select id="proveedor"><option value="">Selecciona un proveedor</option></select></label></div>
    <div>Productos del pedido</div>
    <div><div class="flex gap-2 items-center mb-2" id="fila"><div class="flex-1 min-w-0" id="hijo"><div class="la-selector-producto relative"><div class="flex gap-2"><div class="relative flex-1"><input type="text" role="combobox" aria-label="Producto de la línea 1 del pedido"></div><button type="button" id="escanear" aria-label="Escanear código de barras">e</button></div></div></div><input type="number" id="cantidad"><input type="number" id="precio"><button type="button" id="quitar" aria-label="Quitar de la lista">x</button></div></div>
    <button type="button">+ Añadir producto al pedido</button><button type="button">Crear pedido</button></div></div></div></body></html>`, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://preview.test/' });
  Object.defineProperty(m.window, 'innerWidth', { value: 390, configurable: true });
  m.window.eval(leer('pm11-compra-mobile-p10-v1.js'));
  m.window.eval(leer('pm11-compra-mobile-layout-v1.js'));
  await new Promise((r) => setTimeout(r, 120));
  const d = m.window.document, id = (x) => d.getElementById(x);
  const lineas = [...d.querySelectorAll('.pm11-compra-mobile-line')].map((x) => x.id || x.tagName);
  check('M1 en el móvil solo la línea del producto pasa a la rejilla, no el formulario entero', lineas.join() === 'fila' && id('tarjeta').classList.contains('pm11-compra-mobile-form'), lineas);
  check('M2 el selector ocupa toda la fila de la línea', id('hijo').getAttribute('data-pm11-product-control') === '1');
  check('M3 cantidad y precio llevan su rótulo; el botón de quitar pasa a «× Eliminar»', id('cantidad').getAttribute('aria-label') === 'Cantidad del producto' && id('precio').getAttribute('aria-label') === 'Precio unitario en euros' && id('quitar').textContent === '× Eliminar');
  check('M4 el botón «Escanear» del selector no se toca', id('escanear').textContent === 'e' && id('escanear').getAttribute('aria-label') === 'Escanear código de barras');
  check('M5 el otro archivo móvil también reconoce la línea', id('fila').classList.contains('pm11-compra-product-row'));
  m.window.close();
}

console.log(`\nINV33S_SELECTOR=${fallos ? 'FAIL' : 'PASS'}${fallos ? ` (${fallos})` : ''}`);
process.exit(fallos ? 1 : 0);
