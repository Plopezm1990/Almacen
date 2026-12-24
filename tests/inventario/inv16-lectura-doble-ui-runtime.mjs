// INV-16 (fase 4, entrega 3, paso 2): lectura doble del catálogo en la pantalla.
//
// F  comprobarCatalogoINV16 REAL con un servidor falso: llama a inv16_catalogo_lectura_doble con la
//    empresa y el local; sin conexión no llama; si la función no existe (producción hoy) responde
//    «no disponible» sin error; un error del servidor no rompe nada.
// R  el aviso REAL montado con React 18: no se ve si coincide, ni si no está disponible, ni en error;
//    si no coincide dice cuántas diferencias hay y que la venta no se ve afectada.
// E  fuente.js y su espejo: funciones iguales; Gestión comprueba tras cargar y tras cambios (con
//    pausa y como mucho una vez por minuto) y pasa el resultado a Productos, que pinta el aviso.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/inv16-lectura-doble-ui-runtime.mjs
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
const leer = (f) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const fuente = leer(join(REPO, 'fuente.js'));
const espejo = leer(join(REPO, 'source-recovery/fuente-recuperado.js'));

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}
function extraer(texto, nombre) {
  let i = texto.indexOf('\nfunction ' + nombre + '(');
  if (i < 0) i = texto.indexOf('\nasync function ' + nombre + '(');
  if (i < 0) return null;
  const j = texto.indexOf('\n}\n', i);
  return texto.slice(i + 1, j + 3);
}
const NUEVAS = ['comprobarCatalogoINV16', 'AvisoCatalogoINV16'];
for (const n of NUEVAS) {
  const f = extraer(fuente, n), e = extraer(espejo, n);
  check(`E0 [${n}] está en fuente.js y es igual en el espejo`, !!f && f === e);
}
if (fallos) { console.log(`\nINV16_UI=FAIL (${fallos})`); process.exit(1); }

// ---------- E ----------
for (const [nombre, t] of [['fuente', fuente], ['espejo', espejo]]) {
  const gestion = extraer(t, 'GestionAlmacen');
  const prod = extraer(t, 'Productos');
  check(`E1 [${nombre}] Gestión llama a comprobarCatalogoINV16 con la empresa y el local activos`,
    !!gestion && /comprobarCatalogoINV16\(empresaDelLocalActivo\?\.id \|\| null, localActivoId\)/.test(gestion));
  check(`E2 [${nombre}] Gestión espera antes de comprobar y no repite antes de un minuto`,
    !!gestion && /setTimeout\([\s\S]{0,400}comprobarCatalogoINV16/.test(gestion) && gestion.includes('6e4'));
  check(`E3 [${nombre}] Gestión pasa el resultado a Productos`, !!gestion && gestion.includes('avisoCatalogoINV16: lecturaDobleINV16'));
  check(`E4 [${nombre}] Productos recibe el resultado y pinta el aviso`,
    !!prod && prod.includes('avisoCatalogoINV16 = null') && prod.includes('createElement(AvisoCatalogoINV16, { resultado: avisoCatalogoINV16 })'));
}

// ---------- montaje ----------
const import_react4 = Object.assign({ default: React }, React);
const C2 = { amber: '#b45309', amberSoft: '#fef3c7' };
const codigo = NUEVAS.map((n) => extraer(fuente, n)).join('\n') + `\nreturn { ${NUEVAS.join(', ')} };`;
const M = new Function('import_react4', 'window', 'C2', codigo)(import_react4, dom.window, C2);

// ---------- F ----------
const llamadas = [];
let respuesta = { data: null, error: null };
dom.window.getSupabaseClient = async () => ({ rpc: async (n, p) => { llamadas.push([n, p]); return respuesta; } });
dom.window.__nubeActiva = false;
let r = await M.comprobarCatalogoINV16('E1', 'L1');
check('F1 sin conexión no llama al servidor', r.ok === false && r.sinConexion === true && llamadas.length === 0, r);
dom.window.__nubeActiva = true;
r = await M.comprobarCatalogoINV16(null, 'L1');
check('F2 sin empresa no llama al servidor', r.ok === false && llamadas.length === 0, r);
respuesta = { data: { ok: true, coincide: false, diferencias: 3, productos_lista: 40, filas_tabla: 39, detalle: [{ producto_id: 'A', motivo: 'distinto' }] }, error: null };
r = await M.comprobarCatalogoINV16('E1', 'L1');
check('F3 llama a inv16_catalogo_lectura_doble con empresa y local',
  llamadas.length === 1 && llamadas[0][0] === 'inv16_catalogo_lectura_doble' && JSON.stringify(llamadas[0][1]) === JSON.stringify({ p_empresa_id: 'E1', p_local_id: 'L1' }), llamadas);
check('F4 devuelve el resultado', r.ok === true && r.coincide === false && r.diferencias === 3 && r.productosLista === 40 && r.filasTabla === 39, r);
respuesta = { data: null, error: { message: 'Could not find the function public.inv16_catalogo_lectura_doble', code: 'PGRST202' } };
r = await M.comprobarCatalogoINV16('E1', 'L1');
check('F5 si la función no existe: no disponible, sin error', r.ok === false && r.noDisponible === true && !r.error, r);
respuesta = { data: null, error: { message: 'inv16_no_autorizado', code: '42501' } };
r = await M.comprobarCatalogoINV16('E1', 'L1');
check('F6 error del servidor: ok false, sin lanzar', r.ok === false && !r.noDisponible, r);
dom.window.getSupabaseClient = async () => { throw new Error('caída'); };
r = await M.comprobarCatalogoINV16('E1', 'L1');
check('F7 fallo de red: ok false, sin lanzar', r.ok === false, r);

// ---------- R ----------
const root = createRoot(document.getElementById('root'));
const pintar = async (resultado) => { await act(async () => { root.render(React.createElement(M.AvisoCatalogoINV16, { resultado })); }); return document.getElementById('root'); };
let el = await pintar(null);
check('R1 sin resultado no se ve nada', el.textContent === '', el.textContent);
el = await pintar({ ok: true, coincide: true, diferencias: 0 });
check('R2 si coincide no se ve nada', el.textContent === '', el.textContent);
el = await pintar({ ok: false, noDisponible: true });
check('R3 si no está disponible no se ve nada', el.textContent === '', el.textContent);
el = await pintar({ ok: false, error: 'x' });
check('R4 en error no se ve nada', el.textContent === '', el.textContent);
el = await pintar({ ok: true, coincide: false, diferencias: 3 });
const aviso = el.querySelector('[role=status]');
check('R5 si no coincide: aviso con el número de diferencias', !!aviso && /3 diferencias/.test(aviso.textContent), el.textContent);
check('R6 el aviso dice que la venta no se ve afectada', !!aviso && /venta no se ve afectada/i.test(aviso.textContent), el.textContent);
el = await pintar({ ok: true, coincide: false, diferencias: 1 });
check('R7 en singular con una diferencia', /1 diferencia(?!s)/.test(el.textContent), el.textContent);
await act(async () => root.unmount());

console.log(fallos ? `\nINV16_UI=FAIL (${fallos})` : '\nINV16_UI=PASS');
process.exit(fallos ? 1 : 0);
