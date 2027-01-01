// Tarjeta con datáfono independiente (21/12/2026): carga el módulo REAL de la aplicación con React 18 en jsdom.
//   CFG6_UI_DEPS=<carpeta con jsdom y react> node tests/cfg/datafono-ui-runtime.mjs
// Prueba el panel de cobro/devolución, el cuadre del arqueo y la llamada al servidor, y fija dónde se usan en las dos copias del código.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarMotorStockINV31 } from '../helpers/motor-stock-inv31.mjs';

const depsDir = process.env.CFG6_UI_DEPS;
if (!depsDir) { console.error('Falta CFG6_UI_DEPS'); process.exit(2); }
const require = createRequire(join(resolve(depsDir), 'package.json'));
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body><div id="raiz"></div></body></html>', { url: 'https://app.invalid/', pretendToBeVisual: true });
globalThis.window = dom.window;
cargarMotorStockINV31(globalThis.window); // INV-31: el motor de stock va en su propio archivo, como en index.html
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.localStorage = dom.window.localStorage;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
const React = require('react');
const { createRoot } = require('react-dom/client');
const act = React.act;

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const COPIAS = ['fuente.js', 'source-recovery/fuente-recuperado.js'];
const lineas = readFileSync(join(REPO, COPIAS[1]), 'utf8').split('\n');
const ini = lineas.findIndex((l) => l.startsWith('import React'));
let fin = ini;
while (lineas[fin + 1].startsWith('import ')) fin += 1;
const iconos = lineas.slice(ini, fin + 1).find((l) => l.includes('lucide-react')).match(/\{([^}]*)\}/)[1].split(',').map((x) => x.trim().split(' as ').pop());
const stubs = { React, ReactNS: React, import_client2: { createRoot: () => ({ render() {}, unmount() {} }) }, createRoot: () => ({ render() {}, unmount() {} }), createClient: () => ({}), E: function () {}, autoTable: () => {}, XLSX: { utils: {}, writeFile() {}, writeFileSync() {} } };
const mod = new Function(...Object.keys(stubs), ...iconos, lineas.slice(fin + 1).join('\n')
  + '\nconst dd = (n) => { try { return eval(n); } catch { return null; } };'
  + '\nreturn { crearLogicaVenta, PanelDatafonoTpv: dd("PanelDatafonoTpv"), CuadreDatafonoArqueo: dd("CuadreDatafonoArqueo"), mensajeErrorReembolsoB08, resultadoIntentoDatafono: dd("resultadoIntentoDatafono") };')(...Object.values(stubs), ...iconos.map(() => () => null));

let fallos = 0;
const ok = (n, c, d) => { if (!c) fallos++; console.log(`${c ? '[OK]  ' : '[FAIL]'} ${n}${!c && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };
const esperar = (ms = 20) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const raizEl = () => document.getElementById('raiz');
const boton = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === t);
const clic = async (t) => { const b = boton(t); if (!b) throw new Error('no hay botón ' + t + ' en: ' + raizEl().textContent); await act(async () => { b.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); await esperar(); };
const escribir = async (el, v) => { await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); }); };
let raiz = null;
const montar = async (el) => { if (raiz) await act(async () => raiz.unmount()); raiz = createRoot(raizEl()); await act(async () => raiz.render(el)); await esperar(); };

ok('A0 existen el panel del datáfono y el cuadre del arqueo', !!mod.PanelDatafonoTpv && !!mod.CuadreDatafonoArqueo);
if (mod.PanelDatafonoTpv && mod.CuadreDatafonoArqueo) {
  // A. Panel de cobro.
  let llamadas = [];
  let respuesta = { ok: true };
  const alDeclarar = async (x) => { llamadas.push(x); return respuesta; };
  await montar(React.createElement(mod.PanelDatafonoTpv, { importe: 12.5, alDeclarar }));
  ok('A1 dice cuánto hay que cobrar en el datáfono', /Cobra 12,50\u00A0€ en el datáfono/.test(raizEl().textContent), raizEl().textContent);
  await escribir(document.querySelector('input'), '004512');
  await clic('Cobrado en el datáfono');
  ok('A2 «Cobrado» declara el cobro con la referencia', llamadas.length === 1 && llamadas[0].hecho === true && llamadas[0].referencia === '004512', llamadas);
  llamadas = [];
  await montar(React.createElement(mod.PanelDatafonoTpv, { importe: 12.5, alDeclarar }));
  await clic('No se ha cobrado');
  ok('A3 «No se ha cobrado» pide confirmación antes de declarar nada', llamadas.length === 0 && !!boton('Sí, no se ha cobrado') && !!boton('Volver'));
  await clic('Volver');
  ok('A4 «Volver» no declara nada', llamadas.length === 0 && !!boton('Cobrado en el datáfono'));
  await clic('No se ha cobrado');
  await clic('Sí, no se ha cobrado');
  ok('A5 confirmado, declara que no se ha cobrado', llamadas.length === 1 && llamadas[0].hecho === false, llamadas);
  respuesta = { ok: false, error: 'Sin conexión de prueba' };
  await montar(React.createElement(mod.PanelDatafonoTpv, { importe: 12.5, alDeclarar }));
  await clic('Cobrado en el datáfono');
  ok('A6 si falla, enseña el error y deja repetir', /Sin conexión de prueba/.test(raizEl().textContent) && boton('Cobrado en el datáfono')?.disabled === false);
  let soltar; llamadas = [];
  await montar(React.createElement(mod.PanelDatafonoTpv, { importe: 1, alDeclarar: (x) => { llamadas.push(x); return new Promise((r) => { soltar = r; }); } }));
  const b = boton('Cobrado en el datáfono');
  await act(async () => { b.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); b.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  ok('A7 dos pulsaciones seguidas declaran una sola vez', llamadas.length === 1, llamadas.length);
  await act(async () => soltar({ ok: true }));
  await montar(React.createElement(mod.PanelDatafonoTpv, { importe: 3, devolucion: true, alDeclarar }));
  ok('A8 en una devolución los textos son de devolución', /Devuelve 3,00\u00A0€ en el datáfono/.test(raizEl().textContent) && !!boton('Devuelto en el datáfono') && !!boton('No se ha devuelto'));

  // B. Cuadre del arqueo.
  let rpc = [];
  let datos = { data: { ok: true, operating_day: '2026-12-21', cobrado: 52.5, cobros: 3, devuelto: 5, devoluciones: 1, neto: 47.5, pendientes: 1 }, error: null };
  dom.window.getSupabaseClient = async () => ({ rpc: async (n, p) => { rpc.push([n, p]); return datos; } });
  dom.window.__nubeActiva = true;
  const cuadre = () => montar(React.createElement(mod.CuadreDatafonoArqueo, { localId: 'L1', empresaId: 'E1', fecha: '2026-12-21', refresco: 0 }));
  await cuadre();
  ok('B1 pide el total del día al servidor', rpc.length === 1 && rpc[0][0] === 'abc_datafono_resumen_dia' && rpc[0][1].p_empresa_id === 'E1' && rpc[0][1].p_local_id === 'L1' && rpc[0][1].p_operating_day === '2026-12-21', rpc);
  ok('B2 enseña lo que debe marcar el datáfono y avisa de lo que falta por confirmar', /47[.,]50/.test(raizEl().textContent) && /1 cobro con tarjeta sin confirmar/.test(raizEl().textContent), raizEl().textContent);
  await escribir(document.querySelector('input'), '47.5');
  ok('B3 mismo total: cuadra', /Cuadra con el datáfono/.test(raizEl().textContent));
  await escribir(document.querySelector('input'), '45');
  ok('B4 total distinto: dice la diferencia', /Diferencia/.test(raizEl().textContent) && /2[.,]50/.test(raizEl().textContent), raizEl().textContent);
  datos = { data: { ok: true, cobrado: 0, cobros: 0, devuelto: 0, devoluciones: 0, neto: 0, pendientes: 0 }, error: null };
  await cuadre();
  ok('B5 sin movimientos de datáfono no ocupa sitio', raizEl().textContent === '');
  datos = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
  await cuadre();
  ok('B6 en un servidor que aún no tiene la función no molesta', raizEl().textContent === '');
  datos = { data: null, error: { message: 'fallo de prueba' } };
  await cuadre();
  ok('B7 cualquier otro fallo se dice', /No se ha podido consultar/.test(raizEl().textContent));

  // C. Llamada al servidor desde la lógica de venta.
  const logica = mod.crearLogicaVenta({ productos: [], setProductos() {}, movimientos: [], setMovimientos() {}, arqueos: [], localActivoId: 'L1', empresaDelLocalActivo: { id: 'E1' } });
  const probar = async (r, args) => { rpc = []; datos = r; return logica.declararDatafonoF4(args); };
  const bien = await probar({ data: { ok: true, estado: 'CONFIRMADO' }, error: null }, { intentoId: 'i1', importe: 2.5, hecho: true, referencia: '77' });
  ok('C1 declara el cobro con los datos exactos', bien.ok === true && rpc[0][0] === 'abc_datafono_resolver_cobro' && JSON.stringify(rpc[0][1]) === JSON.stringify({ p_empresa_id: 'E1', p_local_id: 'L1', p_intento_id: 'i1', p_importe: 2.5, p_resultado: 'COBRADO', p_referencia: '77', p_motivo: null }), rpc);
  await probar({ data: { ok: true }, error: null }, { intentoId: 'i1', importe: 2.5, hecho: false, motivo: 'Rechazada' });
  ok('C2 y el no cobrado', rpc[0][1].p_resultado === 'NO_COBRADO' && rpc[0][1].p_motivo === 'Rechazada');
  const m = async (msg) => (await probar({ data: null, error: { message: msg } }, { intentoId: 'i1', importe: 1, hecho: true })).error;
  ok('C3 los errores se explican en claro', /número de tarjeta/.test(await m('datafono_referencia_invalida')) && /ya se resolvió/.test(await m('datafono_estado_incompatible')) && /permiso/.test(await m('abc_cobro_no_autorizado')) && /incidencia/.test(await m('datafono_incidencia_abierta')));
  ok('C4 sin intento no llama', (await probar({ data: { ok: true } }, { importe: 1, hecho: true })).ok === false && rpc.length === 0);
  ok('C5 los errores de la devolución también', /cobró con el datáfono/.test(mod.mensajeErrorReembolsoB08(new Error('datafono_cobro_no_declarado'))));
  // E. Otro equipo resolvió el mismo cobro mientras esta pantalla esperaba: manda lo que diga el servidor.
  const res = (estado) => mod.resultadoIntentoDatafono?.({ ok: true, intentos: [{ id: 'otro', estado: 'CONFIRMADO' }, { id: 'i1', estado }] }, 'i1');
  ok('E1 traduce el estado del servidor: cobrado, no cobrado o todavía sin saber', res('CONFIRMADO') === true && res('RECHAZADO') === false && res('CANCELADO') === false && res('PENDIENTE') === null && res('DESCONOCIDO') === null);
  ok('E2 sin lectura o sin ese cobro no inventa un resultado', mod.resultadoIntentoDatafono?.({ ok: false, intentos: [{ id: 'i1', estado: 'CONFIRMADO' }] }, 'i1') === null && mod.resultadoIntentoDatafono?.(null, 'i1') === null && mod.resultadoIntentoDatafono?.({ ok: true, intentos: [] }, 'i1') === null);
}
if (raiz) await act(async () => raiz.unmount());

// D. Dónde se usa (las dos copias del código).
for (const ruta of COPIAS) {
  const t = readFileSync(join(REPO, ruta), 'utf8');
  ok(`D1 [${ruta}] la pantalla ya no habla de tarjeta simulada al cobrar`, !t.includes('"Iniciar tarjeta simulada"') && !t.includes('se inicia en modo simulado') && !t.includes('Tarjeta iniciada en modo simulado') && t.includes('"Cobrar con tarjeta"'));
  ok(`D2 [${ruta}] el panel está en Sala, en la venta rápida y en las devoluciones`, (t.match(/createElement\(PanelDatafonoTpv|h3\(PanelDatafonoTpv/g) || []).length >= 2 && /devolucion: true/.test(t));
  ok(`D3 [${ruta}] el cuadre está en el arqueo`, t.includes('h3(CuadreDatafonoArqueo'));
  ok(`D4 [${ruta}] la devolución declarada llama a su función del servidor`, t.includes('"abc_datafono_resolver_reembolso"'));
  ok(`D5 [${ruta}] al continuar en Sala desaparece el aviso de la venta rápida`, /onClick: \(\) => \{ setErrorVenta\(""\); setModoTPV\("SALA"\); \} \}, "Continuar en Sala"/.test(t));
  const espera = t.slice(t.indexOf('if (intentoDatafono) {'), t.indexOf('esperaDatafonoRef.current = { intentoId'));
  ok(`D6 [${ruta}] el carrito se vacía antes de esperar al datáfono: la venta ya está en el servidor`, espera.length > 0 && espera.includes('setCarrito([])'));
  const iPanel = t.indexOf('devolucion: true, alDeclarar'), iSim = t.indexOf('"Aprobar reembolso simulado (QA)"');
  ok(`D7 [${ruta}] en la devolución el datáfono va primero y el simulador de QA queda plegado`, iPanel > 0 && iPanel < iSim && t.slice(iPanel, iSim).includes('h3("details"'));
  const ui = t.slice(t.indexOf('async function declararDatafonoUI('), t.indexOf('function renderPanelDatafono('));
  ok(`D8 [${ruta}] si la declaración falla, se consulta el resultado real antes de dejar la venta esperando`, /if \(!r2\?\.ok\) \{[\s\S]*resultadoIntentoDatafono\(/.test(ui));
}
console.log(fallos === 0 ? 'DATAFONO_UI_RUNTIME=PASS' : `DATAFONO_UI_RUNTIME=FAIL (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);
