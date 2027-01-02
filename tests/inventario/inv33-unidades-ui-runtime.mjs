// INV-33 (fase 5, entrega 1): unidades de medida con lista cerrada y equivalencias.
//
// El problema: la unidad era texto libre. «KGR», «kg» y «kilos» eran tres unidades distintas, los
// productos creados desde un pedido, un conteo o un albarán nacían sin decimales aunque se contaran
// en kilos, y 0,5 kg se rechazaba.
//
// E  fuente.js y su copia legible: funciones idénticas y cada formulario usa el selector.
// P  reglas con el código REAL: equivalencias, qué se guarda, decimales, CSV, altas y traspasos.
// R  el selector y la revisión REALES montados con React 18 en jsdom.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/inv33-unidades-ui-runtime.mjs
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
// Funciones que viven dentro del componente raíz (dos espacios de sangría).
function interna(texto, nombre) {
  const i = texto.indexOf('\n  function ' + nombre + '(');
  if (i < 0) return null;
  return texto.slice(i + 1, texto.indexOf('\n  }\n', i) + 5);
}

// ---------- E ----------
const REGLAS = ['UNIDADES_INV33', 'UNIDADES_CONTENIDO_INV33', 'EQUIVALENCIAS_UNIDAD_INV33', 'PROPUESTAS_UNIDAD_INV33',
  'unidadCanonicaINV33', 'unidadGuardarINV33', 'mismaUnidadINV33', 'medidaNuevoINV33'];
const PIEZAS = ['CampoUnidadINV33', 'productosPorRevisarINV33', 'aplicarRevisionINV33', 'RevisionUnidadesINV33'];
const NUEVAS = [...REGLAS, ...PIEZAS];
const faltan = NUEVAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las reglas y piezas de unidades existen y la copia legible es idéntica', faltan.length === 0, faltan.join(', '));
for (const [nombre, t] of [['fuente', fuente], ['espejo', espejo]]) {
  const usa = (comp, trozo) => (extraer(t, comp) || '').includes(trozo);
  check(`E2 [${nombre}] Nuevo producto y Editar usan el selector para la unidad y para el contenido`,
    usa('Productos', 'createElement(CampoUnidadINV33, { value: form.unidad,') && usa('Productos', 'createElement(CampoUnidadINV33, { value: editForm.unidad,')
    && usa('Productos', 'createElement(CampoUnidadINV33, { value: form.unidadContenido,') && usa('Productos', 'createElement(CampoUnidadINV33, { value: editForm.unidadContenido,'));
  check(`E3 [${nombre}] Pedidos, Inventario ciego y Albaranes también`, usa('Pedidos', 'CampoUnidadINV33') && usa('InventarioCiego', 'CampoUnidadINV33')
    && usa('Albaranes', 'createElement(CampoUnidadINV33, { value: ln2.unidad,') && usa('Albaranes', 'createElement(CampoUnidadINV33, { value: ln2.unidadContenido,'));
  check(`E4 [${nombre}] Productos monta la revisión`, usa('Productos', 'createElement(RevisionUnidadesINV33, {'));
}
check('E5 index.html pide la versión de fuente.js con este cambio', /fuente\.js\?v=(inv33p1-20261225|inv24p1-20261225|inv33s1-20261225|inv22f1-20261225|inv14l1-20261225|f5e5h1-20261225|f5e6h1-20261225|lst1-20261226|inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(leer('index.html')));
if (faltan.length) { console.log(`\nINV33_UNIDADES_UI=FAIL (${fallos})`); process.exit(1); }

// ---------- montaje ----------
const base = ['Card', 'Btn', 'Input', 'Modal', 'Field', 'C2', 'fmt', 'unidadAdmiteDecimalesINV02', 'CABECERAS_INV25',
  'leerCsvINV25', 'numeroImportINV25', 'normalizarTextoINV25', 'analizarImportacionINV25', 'litrosPorUnidadDeStock'];
const import_react4 = Object.assign({ default: React }, React);
const M = new Function('import_react4', 'window', 'X2', 'todayISO',
  [...base, ...NUEVAS].map((n) => extraer(espejo, n) || '').join('\n') + `\nreturn { ${[...NUEVAS, 'unidadAdmiteDecimalesINV02', 'analizarImportacionINV25', 'litrosPorUnidadDeStock'].join(', ')} };`,
)(import_react4, dom.window, () => null, () => '2026-12-25');

// ---------- P ----------
{
  const G = M.unidadGuardarINV33;
  check('P1 las formas de kilo se guardan como «kg»', ['KGR', 'kg', 'Kg.', ' kgs ', 'KILOS', 'kilogramo', 'KGM'].every((u) => G(u) === 'kg'), ['KGR', 'kg', 'Kg.', ' kgs ', 'KILOS', 'kilogramo', 'KGM'].map(G));
  check('P2 «ud», «uds» y vacío son «unidad»', ['ud', 'UDS.', 'Unidades', 'unidad', '', null, undefined].every((u) => G(u) === 'unidad'));
  check('P3 litro, gramo, mililitro y bultos', JSON.stringify(['L', 'lts', 'gr', 'ML', 'cajas', 'Botellas', 'sacos', 'bote', 'paquetes'].map(G)) === JSON.stringify(['litro', 'litro', 'g', 'ml', 'caja', 'botella', 'saco', 'bote', 'paquete']),
    ['L', 'lts', 'gr', 'ML', 'cajas', 'Botellas', 'sacos', 'bote', 'paquetes'].map(G));
  check('P4 lo que no se conoce se queda como está; «CA» no se cambia sola', G(' Bandeja ') === 'Bandeja' && G('CA') === 'CA');
  const S = M.mismaUnidadINV33;
  check('P5 equivalentes: KGR = kg, ud = unidad; distintas: kg y g, CA y caja', S('KGR', 'kg') && S('ud', 'Unidad') && S('Bandeja', 'bandeja ') && !S('kg', 'g') && !S('CA', 'caja'));
  const D = M.unidadAdmiteDecimalesINV02;
  check('P6 KGR y LTR admiten decimales; CA y botella no', D('KGR') && D('LTR') && D('cl') && !D('CA') && !D('botella') && !D(''));
  check('P7 la lista es la del plan', JSON.stringify(M.UNIDADES_INV33) === JSON.stringify(['unidad', 'kg', 'g', 'litro', 'ml', 'caja', 'botella', 'paquete', 'saco', 'bote']), M.UNIDADES_INV33);
  check('P8 todo lo que se ofrece se guarda tal cual', [...M.UNIDADES_INV33, ...M.UNIDADES_CONTENIDO_INV33].every((u) => G(u) === u));
  const N = M.medidaNuevoINV33;
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  check('P9 un producto nuevo en KGR nace en kilos con decimales', igual(N({ unidad: 'KGR' }), { unidad: 'kg', fraccionable: true, precisionCantidad: 3 }), N({ unidad: 'KGR' }));
  check('P10 en unidades, sin decimales', igual(N({ unidad: 'UD' }), { unidad: 'unidad', fraccionable: false, precisionCantidad: 0 }));
  check('P11 si se dijo «sin decimales», se respeta', igual(N({ unidad: 'kg', fraccionable: false }), { unidad: 'kg', fraccionable: false, precisionCantidad: 0 }));
  check('P12 una línea a peso variable va en kilos', igual(N({ unidad: 'unidad', peso: true }), { unidad: 'kg', fraccionable: true, precisionCantidad: 3 }));
  check('P13 contenido de un bulto en litros, también «lts» y «cl»', M.litrosPorUnidadDeStock({ contenido: 5, unidadContenido: 'lts' }) === 5
    && M.litrosPorUnidadDeStock({ contenido: 75, unidadContenido: 'cl' }) === 0.75 && M.litrosPorUnidadDeStock({ contenido: 500, unidadContenido: 'ml' }) === 0.5
    && M.litrosPorUnidadDeStock({ contenido: 5, unidadContenido: 'kg' }) === 1);
}
{
  const csv = 'Nombre;Unidad;Decimales\nHarina;KGR;\nSal;kgs;no\nVaso;ud;\nCafe;KILOS;\nTe;g;\n';
  const r = M.analizarImportacionINV25(csv, [
    { id: 'c', nombre: 'Café', unidad: 'kg', fraccionable: true, activo: true },
    { id: 't', nombre: 'Té', unidad: 'kg', fraccionable: true, activo: true }]);
  const f = (n) => r.filas.find((x) => x.fila === n);
  check('P14 CSV: KGR entra como kg con decimales', f(2).datos.unidad === 'kg' && f(2).datos.fraccionable === true && f(2).datos.precisionCantidad === 3, f(2));
  check('P15 CSV: el «no» de la columna Decimales manda', f(3).datos.unidad === 'kg' && f(3).datos.fraccionable === false);
  check('P16 CSV: «ud» entra como unidad', f(4).datos.unidad === 'unidad' && f(4).datos.fraccionable === false);
  check('P17 CSV: «KILOS» en un producto en kg no avisa; «g» sí', f(5).avisos.length === 0 && /no se cambian al importar/.test(f(6).avisos.join()), [f(5).avisos, f(6).avisos]);
}

// Altas y traspasos: las funciones internas de Gestión, con el código REAL.
for (const [nombre, t] of [['fuente', fuente], ['espejo', espejo]]) {
  let lista = [];
  const alta = new Function('validarProductoPM10', 'validarContextoEscrituraPM10', 'buscarDuplicadoProductoINV35', 'uid', 'setProductos', 'medidaNuevoINV33',
    `const localActivoId='L1', locales=[], productos=[], empresaId='E1', setMovimientos=()=>{};\n${interna(t, 'addProducto')}\nreturn addProducto;`)(
    (d) => ({ ok: true, datos: { ...d } }), () => ({ ok: true }), () => null, () => 'n1', (f) => { lista = f(lista); }, M.medidaNuevoINV33);
  alta({ nombre: 'Tomate', unidad: 'KGR' });
  check(`P18 [${nombre}] alta desde un pedido con KGR: kg con decimales`, lista[0].unidad === 'kg' && lista[0].fraccionable === true && lista[0].precisionCantidad === 3, lista[0]);
  alta({ nombre: 'Harina', unidad: 'kg', fraccionable: false, precisionCantidad: 0 });
  check(`P19 [${nombre}] alta que dice «sin decimales»: se respeta`, lista[1].fraccionable === false && lista[1].precisionCantidad === 0);
  lista = [];
  new Function('conteos', 'conteoEsDelLocalActivo', 'uid', 'localDeConteo', 'setProductos', 'setConteos', 'medidaNuevoINV33',
    `const localActivoId='L1';\n${interna(t, 'crearProductoEnConteo')}\nreturn crearProductoEnConteo;`)(
    [{ id: 'c1', items: [] }], () => true, () => 'n2', () => 'L1', (f) => { lista = f(lista); }, () => {}, M.medidaNuevoINV33)('c1', { nombre: 'Pulpo', unidad: 'kilos' }, 1.5);
  check(`P20 [${nombre}] alta desde un conteo en kilos: con decimales`, lista[0].unidad === 'kg' && lista[0].fraccionable === true && lista[0].precisionCantidad === 3, lista[0]);
  check(`P21 [${nombre}] el alta automática de un albarán usa la misma regla, también a peso`, (interna(t, 'procesarRecepcion') || '').includes('...medidaNuevoINV33({ unidad: ln2.unidad, peso: ln2.tipoUnidad === "peso" })'));
  check(`P22 [${nombre}] traspasar entre locales acepta unidades equivalentes, en la regla y en la lista`,
    t.includes('mismaUnidadINV33(origen.unidad, destino.unidad)') && t.includes('mismaUnidadINV33(p22.unidad, productoOrigenInter?.unidad)'));
}

// ---------- revisión: reglas ----------
const CAT = [
  { id: 'a', nombre: 'Harina', unidad: 'KGR', fraccionable: false, activo: true },
  { id: 'b', nombre: 'Aceite', unidad: 'litro', fraccionable: false, activo: true },
  { id: 'c', nombre: 'Agua', unidad: 'CA', fraccionable: false, activo: true },
  { id: 'd', nombre: 'Azúcar', unidad: 'kg', fraccionable: true, activo: true },
  { id: 'e', nombre: 'Vaso', unidad: 'ud', fraccionable: false, activo: true },
  { id: 'f', nombre: 'Viejo', unidad: 'kg', fraccionable: false, activo: false },
  { id: 'g', nombre: 'Queso entero', unidad: 'kg', fraccionable: false, activo: true, medidaRevisada: 'kg' },
  { id: 'h', nombre: 'Jamón', unidad: 'KGR', fraccionable: false, activo: true, medidaRevisada: 'g' },
];
{
  const r = M.productosPorRevisarINV33(CAT);
  check('P23 propone los kilos y litros sin decimales y «CA» → caja; nada más', r.map((x) => x.id).join() === 'a,b,h,c', r);
  const de = (id) => r.find((x) => x.id === id);
  check('P24 KGR: pasa a kg con decimales, marcado', de('a')?.unidadNueva === 'kg' && de('a')?.decimales === true && de('a')?.marcado === true, de('a'));
  check('P25 CA: propone caja sin marcarla ni tocar decimales', de('c')?.unidadNueva === 'caja' && de('c')?.decimales === false && de('c')?.marcado === false, de('c'));
}
{
  const orden = [];
  const r = await M.aplicarRevisionINV33(M.productosPorRevisarINV33(CAT), {
    configurarCantidadesProducto: async (id, d) => { orden.push('srv:' + id + ':' + d.fraccionable + ':' + d.minimo); return id === 'b' ? { ok: false, error: 'Sin conexión' } : { ok: true, fraccionable: true, precisionCantidad: 3 }; },
    updateProducto: (id, d) => { orden.push('app:' + id + ':' + JSON.stringify(d)); return { ok: true }; },
  });
  check('P26 primero confirma todos en el servidor y luego guarda; no guarda el que falla',
    orden.join(' ') === 'srv:a:true:null srv:b:true:null srv:h:true:null app:a:{"unidad":"kg","fraccionable":true,"precisionCantidad":3} app:h:{"unidad":"kg","fraccionable":true,"precisionCantidad":3} app:c:{"unidad":"caja"}', orden);
  check('P27 cuenta los cambiados y dice cuál falló', r.cambiados === 3 && r.fallidos.length === 1 && r.fallidos[0].id === 'b' && r.fallidos[0].nombre === 'Aceite' && r.fallidos[0].error === 'Sin conexión', r);
}

// ---------- R ----------
const raiz = createRoot(document.getElementById('root'));
const $ = (s) => document.querySelector(s);
const boton = (txt) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === txt);
const elegir = (el, v) => act(async () => {
  Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, v);
  el.dispatchEvent(new dom.window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
});
const salir = (el) => act(async () => { el.focus(); el.blur(); });
let valor;
function Banco({ inicial, ...props }) {
  const [v, setV] = React.useState(inicial);
  valor = v;
  return React.createElement(M.CampoUnidadINV33, { value: v, onChange: setV, ...props });
}
const montar = (inicial, props = {}) => act(async () => raiz.render(React.createElement(Banco, { key: Math.random(), inicial, ...props })));

await montar('unidad');
check('R1 ofrece la lista y «Otra…»', [...$('select').options].map((o) => o.textContent).join() === [...M.UNIDADES_INV33, 'Otra…'].join(), [...$('select').options].map((o) => o.textContent));
await elegir($('select'), 'kg');
check('R2 elegir kg da kg', valor === 'kg' && $('select').value === 'kg');
await montar('KGR');
check('R3 una unidad antigua se ve como está, sin cambiarla, y dice a qué equivale', valor === 'KGR' && $('select').value === 'KGR' && /«KGR» es lo mismo que «kg»/.test(document.body.textContent), document.body.textContent);
await montar('CA');
check('R4 una desconocida se ve sin equivalencia', $('select').value === 'CA' && !/es lo mismo/.test(document.body.textContent));
await montar('unidad');
await elegir($('select'), '__otra');
check('R5 «Otra…» abre un campo con nombre', !!$('input') && $('input').getAttribute('aria-label') === 'Escribe la unidad');
await elegir($('input'), 'Kilos');
await salir($('input'));
check('R6 si lo escrito es de la lista, vuelve a la lista', valor === 'kg' && !$('input') && $('select').value === 'kg', valor);
await elegir($('select'), '__otra');
await elegir($('input'), 'Bandeja');
await salir($('input'));
check('R7 una unidad propia se conserva', valor === 'Bandeja' && !$('input') && $('select').value === 'Bandeja', valor);
await elegir($('select'), '__otra');
await salir($('input'));
check('R8 «Otra…» sin escribir nada vuelve a la que había', valor === 'Bandeja' && !$('input'), valor);
await montar('', { opciones: M.UNIDADES_CONTENIDO_INV33, vacio: 'Sin indicar' });
check('R9 el contenido puede quedar sin indicar', valor === '' && $('select').options[0].textContent === 'Sin indicar' && $('select').value === '');
await montar('kg', { disabled: true, ariaLabel: 'Unidad' });
check('R10 se puede bloquear y poner nombre', $('select').disabled && $('select').getAttribute('aria-label') === 'Unidad');

// Revisión montada
let productos = CAT.map((p) => ({ ...p }));
let servidor = async () => ({ ok: true, fraccionable: true, precisionCantidad: 3 });
let sinPermiso = false;
function BancoRevision() {
  const [ps, setPs] = React.useState(productos);
  productos = ps;
  return React.createElement(M.RevisionUnidadesINV33, {
    productos: ps, configurarCantidadesProducto: sinPermiso ? null : (id, d) => servidor(id, d),
    updateProducto: (id, d) => { setPs((s) => s.map((p) => p.id === id ? { ...p, ...d } : p)); return { ok: true }; },
  });
}
const p = (id) => productos.find((x) => x.id === id);
await act(async () => raiz.render(React.createElement(BancoRevision, { key: 'r1' })));
check('R11 avisa de cuántos son', /3 productos en kilos o litros no admiten decimales/.test(document.body.textContent) && /1 producto con una unidad poco clara/.test(document.body.textContent), document.body.textContent);
await act(async () => boton('Revisar').click());
const casillas = () => [...document.querySelectorAll('input[type=checkbox]')];
check('R12 enseña el cambio de cada uno', /Harina/.test(document.body.textContent) && /KGR → kg/.test(document.body.textContent) && /Decimales: No → Sí/.test(document.body.textContent) && casillas().map((c) => c.checked).join() === 'true,true,true,false', casillas().map((c) => c.checked));
check('R13 nada cambia hasta confirmar', p('a').unidad === 'KGR' && !!boton('Cambiar 3 productos'), [...document.querySelectorAll('button')].map((b) => b.textContent));
await act(async () => casillas()[1].click());
servidor = async (id) => id === 'h' ? { ok: false, error: 'Solo el Propietario o el Encargado pueden cambiar los decimales y el stock mínimo.' } : { ok: true, fraccionable: true, precisionCantidad: 3 };
await act(async () => boton('Cambiar 2 productos').click());
check('R14 cambia los marcados y dice por qué falló el otro', p('a').unidad === 'kg' && p('a').fraccionable === true && p('b').fraccionable === false && p('h').unidad === 'KGR'
  && /1 producto cambiado/.test(document.body.textContent) && /Jamón: Solo el Propietario o el Encargado/.test(document.body.textContent), document.body.textContent);
await act(async () => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Dejar Aceite como está').click());
check('R15 «Dejar como está» lo quita de la lista sin tocar unidad ni decimales', p('b').medidaRevisada === 'litro' && p('b').unidad === 'litro' && p('b').fraccionable === false && !M.productosPorRevisarINV33(productos).some((x) => x.id === 'b'));
productos = [CAT[2]];
await act(async () => raiz.render(React.createElement(BancoRevision, { key: 'r1b' })));
await act(async () => boton('Revisar').click());
check('R15b sin nada marcado el botón no dice «0 productos» y está apagado', !!boton('Cambiar') && boton('Cambiar').disabled, [...document.querySelectorAll('button')].map((b) => b.textContent));
productos = [CAT[3], CAT[4]];
await act(async () => raiz.render(React.createElement(BancoRevision, { key: 'r2' })));
check('R16 sin nada que revisar no aparece', document.getElementById('root').textContent === '');
productos = CAT; sinPermiso = true;
await act(async () => raiz.render(React.createElement(BancoRevision, { key: 'r3' })));
check('R17 sin la función de decimales no se ofrece', document.getElementById('root').textContent === '');

console.log(fallos ? `\nINV33_UNIDADES_UI=FAIL (${fallos})` : '\nINV33_UNIDADES_UI=PASS');
process.exit(fallos ? 1 : 0);
