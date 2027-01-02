#!/usr/bin/env node
// CUADRA PRO · fase 1 (integración): la entrada desde La Suite, con las pantallas REALES montadas.
//
// Qué se exige (docs/CUADRA_PRO_TRASPASO_COMPLETO.md, P1.1):
// - «Cuadrante de turnos» ofrece «Abrir CUADRA PRO» solo si el módulo está encendido en el
//   entorno (cuadra-pro/config.json), hay empresa y local elegidos y la persona puede gestionar
//   (Propietario o Encargado con su propia cuenta; nunca en «Modo empleado» del equipo compartido,
//   porque ahí la sesión es la del propietario y el servidor lo trataría como tal).
// - CUADRA PRO se abre dentro de la misma pantalla, en un marco generado (srcdoc) que solo carga
//   /cuadra-pro/app.js y sus estilos: así no hay que relajar frame-ancestors 'none' ni admitir
//   guiones en línea. Empresa, local, vista y servicio van en data-* del marco.
// - «Registro horario» ofrece «Ver mi cuadrante» solo con cuenta propia y ficha enlazada, y solo
//   si el servicio de consulta está publicado; en el equipo compartido no (mostraría los turnos
//   de la cuenta del propietario, no los de quien ficha).
// - Nada de botones que no hacen nada: si falta algo, no hay botón.
// - cuadra-pro/app.js lee ese contexto del marco y, fuera del marco, sigue leyendo la dirección.
//
// Necesita CFG6_UI_DEPS (react@18.3.1, react-dom@18.3.1 y jsdom), como tests/cfg/cfg6-ui-runtime.mjs.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const depsDir = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
if (!depsDir) {
  console.error('CFG6_UI_DEPS no está definido: indica una carpeta con node_modules (react@18.3.1, react-dom@18.3.1 y jsdom).');
  process.exit(2);
}
const require = createRequire(join(resolve(depsDir), 'package.json'));
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body><div id="raiz"></div></body></html>', { url: 'https://preview.test/', pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.localStorage = dom.window.localStorage;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.matchMedia = dom.window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
const React = require('react');
const { createRoot } = require('react-dom/client');
const act = React.act;

const REPO = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const leer = (r) => readFileSync(join(REPO, r), 'utf8');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');

const resultados = [];
const ok = (nombre, cond, det) => { resultados.push({ nombre, ok: !!cond, det: cond ? undefined : det }); };
process.on('unhandledRejection', (e) => { resultados.push({ nombre: 'RECHAZO NO CONTROLADO', ok: false, det: String((e && e.stack) || e).slice(0, 400) }); });

// ---------- 1. mismo código en fuente.js y en el espejo ----------
const entre = (t, desde, hasta) => { const i = t.indexOf(desde); if (i < 0) return ''; const j = t.indexOf(hasta, i + desde.length); return j < 0 ? '' : t.slice(i, j + hasta.length); };
const bloque = (t) => entre(t, '// CUADRA PRO P1 (inicio)', '// CUADRA PRO P1 (fin)');
const funcion = (t, nombre) => entre(t, `\nfunction ${nombre}(`, '\n}\n');
ok('bloque CUADRA PRO P1 presente en fuente.js', bloque(fuente).length > 200);
ok('bloque CUADRA PRO P1 idéntico en el espejo', bloque(fuente) !== '' && bloque(fuente) === bloque(espejo));
for (const f of ['Turnos', 'RegistroHorario']) {
  ok(`${f} idéntica en fuente.js y espejo`, funcion(fuente, f) !== '' && funcion(fuente, f) === funcion(espejo, f));
}
for (const [nombre, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const llamadaTurnos = entre(t, 'import_react4.default.createElement(\n    Turnos,', 'tab === "mapa"');
  const llamadaRegistro = entre(t, 'import_react4.default.createElement(\n    RegistroHorario,', 'tab === "nominas"');
  ok(`${nombre}: Turnos recibe cuadraPro con empresa, local y permiso`, /cuadraPro: \{ empresaId: [^}]*localId: [^}]*puedeGestionar: puedeGestionarCuadraProP1\(\{ modoEmpleado, rol: miPerfil\?\.rol \}\)/.test(llamadaTurnos), llamadaTurnos.slice(-400));
  ok(`${nombre}: RegistroHorario recibe cuadraPro con empresa y local`, /cuadraPro: \{ empresaId: [^}]*localId: /.test(llamadaRegistro));
  ok(`${nombre}: no abre cuadra-pro/index.html en un marco por dirección`, !/src: ["'`][^"'`]*cuadra-pro\/index\.html/.test(t));
}

// ---------- 2. carga del módulo real (espejo) ----------
const lineas = espejo.split('\n');
const ini = lineas.findIndex((l) => l.startsWith('import React'));
let fin = ini;
while (lineas[fin + 1].startsWith('import ')) fin += 1;
const iconos = lineas.slice(ini, fin + 1).find((l) => l.includes('lucide-react')).match(/\{([^}]*)\}/)[1].split(',').map((x) => x.trim().split(' as ').pop());
const stubs = { React, ReactNS: React, import_client2: { createRoot: () => ({ render() {}, unmount() {} }) }, createRoot: () => ({ render() {}, unmount() {} }), createClient: () => ({}), E: function () {}, autoTable: () => {}, XLSX: { utils: {}, writeFile() {}, writeFileSync() {} }, renderQrSvg: () => '' };
const cuerpo = lineas.slice(fin + 1).join('\n');
const exportar = '\nreturn { Turnos, RegistroHorario, normalizarConfigCuadraProP1, documentoCuadraProP1, puedeGestionarCuadraProP1 };';
function cargar() {
  const fabrica = new Function(...Object.keys(stubs), ...iconos, 'X2', cuerpo + exportar);
  return fabrica(...Object.values(stubs), ...iconos.map(() => () => null), () => null);
}
let mod = null;
try { mod = cargar(); } catch (e) { ok('el espejo exporta las piezas de CUADRA PRO P1', false, String(e.message).slice(0, 200)); }

const esperar = async (ms = 0) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
const texto = () => document.getElementById('raiz').textContent;
const boton = (t) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent.includes(t));
const marco = () => document.querySelector('iframe');
async function clic(el) { if (!el) return false; await act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); await esperar(30); return true; }

let raiz = null;
let pedidas = [];
async function montar(Componente, props, config) {
  if (raiz) { await act(async () => { raiz.unmount(); }); raiz = null; }
  document.getElementById('raiz').innerHTML = '';
  mod = cargar(); // cada escenario con la configuración leída de nuevo
  pedidas = [];
  globalThis.fetch = dom.window.fetch = async (url, op) => {
    pedidas.push({ url: String(url), op });
    if (config === 'error') throw new Error('sin red');
    if (config === '404') return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => config };
  };
  raiz = createRoot(document.getElementById('raiz'));
  await act(async () => { raiz.render(React.createElement(mod[Componente], props)); });
  await esperar(40);
}
const baseTurnos = (cuadraPro) => ({ empleados: [{ id: 'e1', nombre: 'Persona de prueba', activo: true }], turnos: [], addTurno() {}, updateTurno() {}, deleteTurno() {}, copiarSemana: () => 0, cuadraPro });
const baseRegistro = (cuadraPro, vistaFichaje) => ({ empleados: [{ id: 'e1', nombre: 'Persona de prueba', activo: true }], fichajes: [], fichar() {}, addFichajeManual() {}, updateFichaje() {}, eliminarFichaje() {}, fichajesAbiertos: [], vistaFichaje, puedeCorregirOtros: false, cuadraPro });
const GESTION = { empresaId: 'emp-prueba', localId: 'loc-prueba', puedeGestionar: true };
const ENCENDIDO = { activo: true, apiUrl: '' };
const CON_API = { activo: true, apiUrl: 'https://cuadra-api.ejemplo.test' };

if (mod) {
  // ---------- 3. reglas puras ----------
  const n = mod.normalizarConfigCuadraProP1;
  ok('config: nada o basura → apagado', JSON.stringify([n(null), n({}), n({ activo: 'true' }), n('x')]) === JSON.stringify(Array(4).fill({ activo: false, apiUrl: '' })));
  ok('config: encendido con servicio HTTPS', JSON.stringify(n({ activo: true, apiUrl: 'https://a.test/v/' })) === JSON.stringify({ activo: true, apiUrl: 'https://a.test/v' }));
  ok('config: servicio no HTTPS o con parámetros se ignora', n({ activo: true, apiUrl: 'http://a.test' }).apiUrl === '' && n({ activo: true, apiUrl: 'https://a.test?x=1' }).apiUrl === '' && n({ activo: true, apiUrl: 'https://u:p@a.test' }).apiUrl === '');
  ok('config: servicio con el módulo apagado se ignora', n({ activo: false, apiUrl: 'https://a.test' }).apiUrl === '');
  const g = mod.puedeGestionarCuadraProP1;
  ok('gestionar: propietario (sin perfil o Propietario) y Encargado sí', g({ modoEmpleado: false, rol: undefined }) && g({ modoEmpleado: false, rol: 'Propietario' }) && g({ modoEmpleado: false, rol: 'Encargado' }));
  ok('gestionar: otros cargos no', !g({ modoEmpleado: false, rol: 'Cajero/a' }) && !g({ modoEmpleado: false, rol: 'Cocina' }) && !g({ modoEmpleado: false, rol: 'Camarero/a' }));
  ok('gestionar: nunca en modo empleado del equipo compartido', !g({ modoEmpleado: true, rol: undefined }) && !g({ modoEmpleado: true, rol: 'Encargado' }));
  const doc = mod.documentoCuadraProP1();
  ok('marco: carga solo /cuadra-pro/app.js, sin guiones en línea', /<script src="\/cuadra-pro\/app\.js\?v=[^"]+"><\/script>/.test(doc) && (doc.match(/<script/g) || []).length === 1 && !/<script>/.test(doc), doc);
  ok('marco: estilos propios y contenedor #app', doc.includes('href="/cuadra-pro/styles.css') && doc.includes('href="/cuadra-pro/rota.css') && doc.includes('id="app"') && doc.includes('lang="es"'));
  ok('marco: sin on…= ni javascript:', !/\son[a-z]+=|javascript:/i.test(doc));

  // ---------- 4. Cuadrante de turnos ----------
  await montar('Turnos', baseTurnos(GESTION), { activo: false, apiUrl: '' });
  ok('lee /cuadra-pro/config.json sin caché y del mismo origen', pedidas.some((p) => p.url === '/cuadra-pro/config.json' && p.op?.cache === 'no-store' && p.op?.credentials === 'same-origin'), JSON.stringify(pedidas));
  ok('apagado: no aparece CUADRA PRO', !texto().includes('CUADRA PRO') && !boton('Abrir CUADRA PRO'));

  await montar('Turnos', baseTurnos(GESTION), 'error');
  ok('sin red al leer la configuración: no aparece y no rompe', !boton('Abrir CUADRA PRO') && texto().includes('Cuadrante de turnos'));
  await montar('Turnos', baseTurnos(GESTION), '404');
  ok('configuración ausente (404): no aparece', !boton('Abrir CUADRA PRO'));

  await montar('Turnos', baseTurnos({ ...GESTION, puedeGestionar: false }), ENCENDIDO);
  ok('encendido pero sin permiso de gestión: no aparece', !boton('Abrir CUADRA PRO'));
  await montar('Turnos', baseTurnos({ ...GESTION, localId: '' }), ENCENDIDO);
  ok('encendido sin local elegido: no aparece', !boton('Abrir CUADRA PRO'));
  await montar('Turnos', baseTurnos(undefined), ENCENDIDO);
  ok('sin datos de CUADRA PRO (llamada antigua): no aparece y la pantalla sigue', !boton('Abrir CUADRA PRO') && texto().includes('Cuadrante de turnos'));

  await montar('Turnos', baseTurnos(GESTION), ENCENDIDO);
  ok('encendido y con permiso: aparece la tarjeta con aviso de pruebas', !!boton('Abrir CUADRA PRO') && /en pruebas/i.test(texto()) && /borrador/i.test(texto()), texto().slice(0, 500));
  ok('la tarjeta no sustituye al cuadrante actual', !!boton('Añadir turno'));
  await clic(boton('Abrir CUADRA PRO'));
  const f = marco();
  ok('al abrir: hay un marco con título accesible', !!f && f.getAttribute('title') === 'CUADRA PRO · Planificación del local');
  ok('el marco es srcdoc (sin src)', !!f && !f.hasAttribute('src') && (f.getAttribute('srcdoc') || '').includes('/cuadra-pro/app.js'));
  ok('el marco lleva la marca, empresa, local y vista de gestión', !!f && f.dataset.cuadraPro === '1' && f.dataset.empresaId === 'emp-prueba' && f.dataset.localId === 'loc-prueba' && f.dataset.vista === 'gestion' && (f.dataset.apiUrl || '') === '');
  ok('con el marco abierto no se ve el cuadrante antiguo', !boton('Añadir turno'));
  ok('hay forma de volver', !!boton('Volver al cuadrante de turnos'));
  await clic(boton('Volver al cuadrante de turnos'));
  ok('al volver: desaparece el marco y vuelve el cuadrante', !marco() && !!boton('Añadir turno') && !!boton('Abrir CUADRA PRO'));

  await montar('Turnos', baseTurnos(GESTION), CON_API);
  await clic(boton('Abrir CUADRA PRO'));
  ok('con servicio publicado: el marco recibe su dirección', marco()?.dataset.apiUrl === 'https://cuadra-api.ejemplo.test');

  // ---------- 5. Registro horario (autoservicio) ----------
  const PROPIA = { modo: 'propio', empleadoId: 'e1', origen: 'cuenta' };
  const EQUIPO = { modo: 'propio', empleadoId: 'e1', origen: 'equipo' };
  const CONTEXTO = { empresaId: 'emp-prueba', localId: 'loc-prueba' };
  await montar('RegistroHorario', baseRegistro(CONTEXTO, PROPIA), CON_API);
  ok('cuenta propia y servicio publicado: aparece «Ver mi cuadrante»', !!boton('Ver mi cuadrante'), texto().slice(0, 400));
  await clic(boton('Ver mi cuadrante'));
  const m = marco();
  ok('el marco abre la vista propia con el servicio y el local', !!m && m.dataset.vista === 'mi-cuadrante' && m.dataset.apiUrl === 'https://cuadra-api.ejemplo.test' && m.dataset.localId === 'loc-prueba' && m.getAttribute('title') === 'CUADRA PRO · Mi cuadrante');
  ok('y se puede volver al registro horario', !!boton('Volver al registro horario'));
  await clic(boton('Volver al registro horario'));
  ok('al volver desaparece el marco', !marco() && !!boton('Ver mi cuadrante'));

  await montar('RegistroHorario', baseRegistro(CONTEXTO, PROPIA), ENCENDIDO);
  ok('sin servicio publicado: no aparece «Ver mi cuadrante»', !boton('Ver mi cuadrante'));
  await montar('RegistroHorario', baseRegistro(CONTEXTO, EQUIPO), CON_API);
  ok('equipo compartido (modo empleado): no aparece', !boton('Ver mi cuadrante'));
  await montar('RegistroHorario', baseRegistro(CONTEXTO, { modo: 'lista' }), CON_API);
  ok('propietario con la lista de todos: no aparece', !boton('Ver mi cuadrante'));
  await montar('RegistroHorario', baseRegistro(CONTEXTO, { modo: 'sin_ficha', motivo: 'cuenta' }), CON_API);
  ok('cuenta sin ficha enlazada: no aparece', !boton('Ver mi cuadrante'));
  await montar('RegistroHorario', baseRegistro(CONTEXTO, PROPIA), { activo: false, apiUrl: 'https://cuadra-api.ejemplo.test' });
  ok('módulo apagado aunque haya dirección: no aparece', !boton('Ver mi cuadrante'));
}
if (raiz) await act(async () => { raiz.unmount(); });

// ---------- 6. cuadra-pro/app.js lee el contexto del marco ----------
function ejecutarApp({ dataset, search = '', token = null, fallo = new Error('sin red') }) {
  const llamadas = [];
  const root = { innerHTML: '', addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };
  const win = {
    frameElement: dataset ? { dataset } : null,
    parent: { __nubeCliente: { rpc: async (nombre, args) => { llamadas.push([nombre, args]); return { data: null, error: { message: 'prueba' } }; }, auth: { getSession: async () => ({ data: { session: token ? { access_token: token } : null } }) } }, storage: null },
  };
  win.window = win;
  const ctx = vm.createContext({ window: win, location: { search }, document: { getElementById: () => root }, URLSearchParams, Intl, Date, setTimeout, clearTimeout, console: { log() {}, error() {}, warn() {} }, crypto: globalThis.crypto, structuredClone, fetch: async () => { throw fallo; } });
  vm.runInContext(readFileSync(join(REPO, 'cuadra-pro/app.js'), 'utf8'), ctx, { filename: 'cuadra-pro/app.js' });
  return { win, llamadas, root };
}
{
  const r = ejecutarApp({ dataset: { cuadraPro: '1', empresaId: 'emp-marco', localId: 'loc-marco', vista: 'gestion', apiUrl: '' } });
  await new Promise((s) => setTimeout(s, 30));
  ok('app.js en el marco: pide la configuración de la empresa y el local del marco', r.llamadas.some(([n, a]) => n === 'cp_leer_config_local' && a?.p_empresa_id === 'emp-marco' && a?.p_local_id === 'loc-marco'), JSON.stringify(r.llamadas));
}
{
  const r = ejecutarApp({ dataset: { cuadraPro: '1', empresaId: '', localId: 'loc-marco', vista: 'mi-cuadrante', apiUrl: 'https://cuadra-api.ejemplo.test' } });
  await new Promise((s) => setTimeout(s, 30));
  ok('app.js en el marco: vista propia con la dirección del servicio', r.win.__CUADRA_PRO_API_URL === 'https://cuadra-api.ejemplo.test' && !r.llamadas.some(([n]) => n === 'cp_leer_config_local'));
}
{
  // Sin red o servicio caído, el navegador da «Failed to fetch» (en inglés): la persona debe leer español.
  const r = ejecutarApp({ dataset: { cuadraPro: '1', empresaId: '', localId: 'loc-marco', vista: 'mi-cuadrante', apiUrl: 'https://cuadra-api.ejemplo.test' }, token: 'token-de-prueba', fallo: new TypeError('Failed to fetch') });
  await new Promise((s) => setTimeout(s, 60));
  ok('app.js: sin conexión con el servicio, aviso en español y sin «Failed to fetch»', r.root.innerHTML.includes('No se ha podido conectar con el servicio de cuadrantes') && !r.root.innerHTML.includes('Failed to fetch'), r.root.innerHTML.slice(0, 300));
}
{
  const r = ejecutarApp({ dataset: { cuadraPro: '1', empresaId: 'emp', localId: 'loc', vista: 'gestion', apiUrl: 'http://malo.test' } });
  ok('app.js en el marco: una dirección no HTTPS no se usa', !r.win.__CUADRA_PRO_API_URL);
}
{
  const r = ejecutarApp({ dataset: {}, search: '?empresaId=emp-url&localId=loc-url' });
  await new Promise((s) => setTimeout(s, 30));
  ok('app.js en un marco por dirección sin la marca de La Suite: sigue leyendo la dirección', r.llamadas.some(([n, a]) => n === 'cp_leer_config_local' && a?.p_empresa_id === 'emp-url'));
}
{
  const r = ejecutarApp({ dataset: null, search: '?empresaId=emp-url&localId=loc-url' });
  await new Promise((s) => setTimeout(s, 30));
  ok('app.js fuera del marco (banco de pruebas): sigue leyendo la dirección', r.llamadas.some(([n, a]) => n === 'cp_leer_config_local' && a?.p_empresa_id === 'emp-url'));
}

let fallos = 0;
for (const r of resultados) {
  console.log(`${r.ok ? '[OK]  ' : '[FAIL]'} ${r.nombre}${r.ok || !r.det ? '' : ' :: ' + String(r.det).slice(0, 300)}`);
  if (!r.ok) fallos += 1;
}
console.log(fallos ? `P1_ENTRADA_FALLOS=${fallos} de ${resultados.length}` : `CUADRA_PRO_P1_ENTRADA_OK casos=${resultados.length}`);
process.exit(fallos ? 1 : 0);
