// INV-30 (fase 4, entrega 3, paso 4c): un proveedor con albaranes, facturas directas o pedidos no se
// elimina; se desactiva, y se puede reactivar. Desactivado no sale al elegir proveedor en documentos nuevos.
// Monta la pantalla REAL de Proveedores (con la lógica real) y ejecuta las funciones reales con un servidor falso.
//
// Necesita CFG6_UI_DEPS (o CFG6E_UI_DEPS) = carpeta con node_modules que tenga react@18.3.1, react-dom@18.3.1 y jsdom.
//   CFG6_UI_DEPS=/tmp/cfg6deps node tests/inventario/inv30b-proveedores-en-uso-ui-runtime.mjs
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
const fuente = readFileSync(join(REPO, 'fuente.js'), 'utf8').replace(/\r\n/g, '\n');
const espejo = readFileSync(join(REPO, 'source-recovery/fuente-recuperado.js'), 'utf8').replace(/\r\n/g, '\n');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + String(detalle).slice(0, 600) : ''}`);
}
process.on('unhandledRejection', (e) => { check('RECHAZO NO CONTROLADO', false, String((e && e.stack) || e)); });

// ---------- 0. las funciones existen y el espejo es idéntico ----------
const bloque = (t, ini) => { const i = t.indexOf(ini); if (i < 0) return null; const j = t.indexOf('\n}\n', i); return j > i ? t.slice(i, j + 3) : null; };
const NUEVAS = ['function proveedorActivoINV30(', 'function proveedoresParaElegirINV30(', 'function nombreProveedorOpcionINV30(',
  'function usoLocalProveedorINV30(', 'async function consultarUsoProveedorINV30(', 'function textoUsoProveedorINV30('];
const iguales = [...NUEVAS, 'function crearLogicaProveedores(', 'function Proveedores('].every((ini) => { const a = bloque(fuente, ini); return a && a === bloque(espejo, ini); });
check('0. las funciones nuevas existen y fuente.js y el espejo son idénticos', iguales);
if (!NUEVAS.every((ini) => bloque(fuente, ini))) { console.log('\nINV30B_PROVEEDORES_UI=FAIL'); process.exit(1); }

// ---------- carga del módulo real (espejo) ----------
const lineas = espejo.split('\n');
const ini = lineas.findIndex((l) => l.startsWith('import React'));
let fin = ini;
while (lineas[fin + 1].startsWith('import ')) fin += 1;
const iconos = lineas.slice(ini, fin + 1).find((l) => l.includes('lucide-react')).match(/\{([^}]*)\}/)[1].split(',').map((x) => x.trim().split(' as ').pop());
const stubs = { React, ReactNS: React, import_client2: { createRoot: () => ({ render() {}, unmount() {} }) }, createRoot: () => ({ render() {}, unmount() {} }), createClient: () => ({}), E: function () {}, autoTable: () => {}, XLSX: { utils: {}, writeFile() {}, writeFileSync() {} } };
const fabrica = new Function(...Object.keys(stubs), ...iconos, 'X2', lineas.slice(fin + 1).join('\n')
  + '\nreturn { Proveedores, crearLogicaProveedores, proveedorActivoINV30, proveedoresParaElegirINV30, nombreProveedorOpcionINV30, usoLocalProveedorINV30, consultarUsoProveedorINV30, textoUsoProveedorINV30 };');
const mod = fabrica(...Object.values(stubs), ...iconos.map(() => () => null), () => null);

const EMP = 'E1';
const ALBS = [{ id: 'a1', proveedorId: 'P1' }, { id: 'a2', proveedorId: 'P1' }, { id: 'a3', proveedorId: 'P2' }];
const FACS = [{ id: 'f1', proveedorId: 'P2' }];
const PEDS = [{ id: 'p1', proveedorId: 'P1' }];

// ---------- 1. cuentas en la pantalla ----------
{
  const u = mod.usoLocalProveedorINV30('P1', { albaranes: ALBS, facturasDirectas: FACS, pedidos: PEDS });
  check('1a. cuenta albaranes, facturas directas y pedidos del proveedor', u.albaranes === 2 && u.facturas === 0 && u.pedidos === 1 && u.total === 3, JSON.stringify(u));
  const v = mod.usoLocalProveedorINV30('NADIE', { albaranes: ALBS, facturasDirectas: FACS, pedidos: PEDS });
  check('1b. sin documentos da cero', v.total === 0, JSON.stringify(v));
  check('1c. el texto dice cuántos y de qué', mod.textoUsoProveedorINV30(u) === '2 albaranes y 1 pedido'
    && mod.textoUsoProveedorINV30({ albaranes: 1, facturas: 2, pedidos: 0 }) === '1 albarán y 2 facturas directas'
    && mod.textoUsoProveedorINV30({ albaranes: 0, facturas: 1, pedidos: 3 }) === '1 factura directa y 3 pedidos'
    && mod.textoUsoProveedorINV30({ albaranes: 3, facturas: 1, pedidos: 2 }) === '3 albaranes, 1 factura directa y 2 pedidos',
    mod.textoUsoProveedorINV30(u));
}

// ---------- 2. consulta al servidor ----------
{
  const original = globalThis.window;
  const conVentana = async (w, args) => { Object.assign(window, { __nubeActiva: undefined, getSupabaseClient: undefined }, w); return mod.consultarUsoProveedorINV30(args); };
  const base = { empresaId: EMP, proveedorId: 'P2', albaranes: ALBS, facturasDirectas: [], pedidos: [] };
  let r = await conVentana({}, base);
  check('2a. sin servidor vale lo que ve la pantalla', r.comprobado === 'local' && r.albaranes === 1 && r.total === 1 && r.puedeEliminar === false, JSON.stringify(r));
  r = await conVentana({}, { ...base, proveedorId: 'NADIE' });
  check('2b. sin servidor y sin documentos se puede eliminar', r.comprobado === 'local' && r.total === 0 && r.puedeEliminar === true, JSON.stringify(r));
  let llamada = null;
  const servidor = (respuesta) => ({ __nubeActiva: true, getSupabaseClient: async () => ({ rpc: async (nombre, a) => { llamada = { nombre, a }; if (respuesta instanceof Error) throw respuesta; return respuesta; } }) });
  r = await conVentana(servidor({ data: { albaranes: 4, facturas: 1 }, error: null }), base);
  check('2c. pregunta al servidor por la empresa y el proveedor', llamada?.nombre === 'inv30_proveedor_en_uso' && llamada.a.p_empresa_id === EMP && llamada.a.p_proveedor_id === 'P2', JSON.stringify(llamada));
  check('2d. y suma lo de todos los locales (lo del servidor manda si es mayor)', r.comprobado === 'servidor' && r.albaranes === 4 && r.facturas === 1 && r.total === 5 && r.puedeEliminar === false, JSON.stringify(r));
  r = await conVentana(servidor({ data: { albaranes: 0, facturas: 0 }, error: null }), { ...base, proveedorId: 'LIBRE' });
  check('2e. el servidor dice cero y la pantalla también: se puede eliminar', r.comprobado === 'servidor' && r.total === 0 && r.puedeEliminar === true, JSON.stringify(r));
  r = await conVentana(servidor({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.inv30_proveedor_en_uso' } }), { ...base, proveedorId: 'LIBRE' });
  check('2f. si la función aún no está en el servidor (migración sin aplicar), vale lo de la pantalla', r.comprobado === 'local' && r.puedeEliminar === true, JSON.stringify(r));
  r = await conVentana(servidor(new Error('Failed to fetch')), { ...base, proveedorId: 'LIBRE' });
  check('2g. sin conexión no se sabe: no se ofrece eliminar', r.comprobado === 'no' && r.puedeEliminar === false, JSON.stringify(r));
  r = await conVentana(servidor({ data: null, error: { code: '42501', message: 'inv30_uso_no_autorizado' } }), { ...base, proveedorId: 'LIBRE' });
  check('2h. si el servidor no responde por permisos, tampoco', r.comprobado === 'no' && r.puedeEliminar === false, JSON.stringify(r));
  Object.assign(window, { __nubeActiva: undefined, getSupabaseClient: undefined });
  globalThis.window = original;
}

// ---------- 3. elegir proveedor en documentos nuevos ----------
{
  const lista = [{ id: 'P1', nombre: 'Activo' }, { id: 'P2', nombre: 'Viejo', activo: false }, { id: 'P3', nombre: 'Otro', activo: true }];
  check('3a. desactivado no sale al elegir', mod.proveedoresParaElegirINV30(lista, '').map((p) => p.id).join() === 'P1,P3');
  check('3b. salvo si es el que ya está elegido (editar un documento viejo)', mod.proveedoresParaElegirINV30(lista, 'P2').map((p) => p.id).join() === 'P1,P2,P3');
  check('3c. y entonces se ve que está desactivado', mod.nombreProveedorOpcionINV30(lista[1]) === 'Viejo (desactivado)' && mod.nombreProveedorOpcionINV30(lista[0]) === 'Activo');
  check('3d. activo es todo lo que no está marcado activo: false', mod.proveedorActivoINV30({}) && !mod.proveedorActivoINV30({ activo: false }) && !mod.proveedorActivoINV30(null));
}

// ---------- 4. lógica ----------
{
  let estado = [{ id: 'P1', empresaId: EMP, nombre: 'Con albaranes' }, { id: 'P9', empresaId: EMP, nombre: 'Sin nada' }];
  const auditoria = [];
  const crear = () => mod.crearLogicaProveedores({ proveedores: estado, setProveedores: (f) => { estado = typeof f === 'function' ? f(estado) : f; }, registrarAuditoria: (a, d) => auditoria.push([a, d]), empresaId: EMP,
    usoLocalDe: (id) => mod.usoLocalProveedorINV30(id, { albaranes: ALBS, facturasDirectas: FACS, pedidos: PEDS }) });
  let r = crear().deleteProveedor('P1');
  check('4a. no elimina un proveedor con albaranes o pedidos', r?.ok === false && r.codigo === 'en_uso' && estado.some((p) => p.id === 'P1') && !auditoria.some(([a]) => a === 'Eliminar proveedor'), JSON.stringify({ r, auditoria }));
  r = crear().deleteProveedor('P9');
  check('4b. uno sin nada sí', r?.ok === true && !estado.some((p) => p.id === 'P9') && auditoria.some(([a]) => a === 'Eliminar proveedor'), JSON.stringify(r));
  r = crear().desactivarProveedor('P1');
  const p1 = estado.find((p) => p.id === 'P1');
  check('4c. desactivar lo marca y lo apunta en el historial', r.ok === true && p1?.activo === false && /^\d{4}-\d{2}-\d{2}$/.test(p1.desactivadoEl || '') && auditoria.some(([a, d]) => a === 'Desactivar proveedor' && d === 'Con albaranes'), JSON.stringify({ p1, auditoria }));
  r = crear().updateProveedor('P1', { nombre: 'Con albaranes S.L.' });
  check('4d. editarlo no lo reactiva', r.ok === true && estado.find((p) => p.id === 'P1')?.activo === false && estado.find((p) => p.id === 'P1')?.nombre === 'Con albaranes S.L.');
  r = crear().reactivarProveedor('P1');
  const p1b = estado.find((p) => p.id === 'P1');
  check('4e. reactivar lo deja como antes', r.ok === true && p1b?.activo === true && !p1b?.desactivadoEl && auditoria.some(([a]) => a === 'Reactivar proveedor'), JSON.stringify(p1b));
  const otra = mod.crearLogicaProveedores({ proveedores: [{ id: 'X', empresaId: 'E2', nombre: 'Ajeno' }], setProveedores: () => { throw new Error('no debe tocar'); }, registrarAuditoria() {}, empresaId: EMP });
  check('4f. no toca proveedores de otra empresa', otra.desactivarProveedor('X').ok === false && otra.reactivarProveedor('X').ok === false);
}

// ---------- 5. pantalla ----------
const texto = () => document.getElementById('raiz').textContent;
const botones = () => Array.from(document.querySelectorAll('button'));
const boton = (t) => botones().find((b) => b.textContent.trim() === t);
const esperar = async (ms = 0) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
async function clic(el, descripcion = '') {
  if (!el) throw new Error(`clic sobre un elemento que no existe (${descripcion}); texto actual: ` + texto().slice(-700));
  await act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  await esperar(30);
}
let raiz = null;
const vista = { provs: null, consultas: [] };
let respuestaUso = null;
async function montar(proveedores) {
  if (raiz) { await act(async () => { raiz.unmount(); }); raiz = null; }
  document.getElementById('raiz').innerHTML = '';
  vista.consultas = [];
  const Arnes = () => {
    const [provs, setProvs] = React.useState(proveedores.map((p) => ({ empresaId: EMP, ...p })));
    vista.provs = provs;
    const usoLocalDe = (id) => mod.usoLocalProveedorINV30(id, { albaranes: ALBS, facturasDirectas: FACS, pedidos: PEDS });
    const l = mod.crearLogicaProveedores({ proveedores: provs, setProveedores: setProvs, empresaId: EMP, registrarAuditoria() {}, usoLocalDe });
    return React.createElement(mod.Proveedores, {
      proveedores: provs, addProveedor: l.addProveedor, updateProveedor: l.updateProveedor, deleteProveedor: l.deleteProveedor,
      marcarProveedorRevisado: l.marcarProveedorRevisado, pedidos: PEDS,
      desactivarProveedor: l.desactivarProveedor, reactivarProveedor: l.reactivarProveedor,
      consultarUsoProveedor: (id) => { vista.consultas.push(id); return typeof respuestaUso === 'function' ? respuestaUso(id) : Promise.resolve(respuestaUso); }
    });
  };
  raiz = createRoot(document.getElementById('raiz'));
  await act(async () => { raiz.render(React.createElement(Arnes)); });
  await esperar(20);
}
const papelera = (nombre) => document.querySelector(`button[aria-label="Eliminar proveedor ${nombre}"]`);
try {
  await montar([{ id: 'P1', nombre: 'Lácteos Norte' }, { id: 'P9', nombre: 'Sin Uso' }]);
  // en uso
  respuestaUso = { albaranes: 2, facturas: 0, pedidos: 1, total: 3, comprobado: 'servidor', puedeEliminar: false };
  await clic(papelera('Lácteos Norte'), 'papelera de Lácteos Norte');
  check('5a. la papelera de cada tarjeta lleva el nombre y pregunta al servidor', vista.consultas.join() === 'P1', JSON.stringify(vista.consultas));
  check('5b. en uso: explica por qué no se elimina y qué hacer', texto().includes('No se puede eliminar «Lácteos Norte»: tiene 2 albaranes y 1 pedido.')
    && texto().includes('Si ya no le compras, desactívalo'), texto().slice(-600));
  check('5c. en uso: solo «Desactivar proveedor» y «Cancelar», sin «Sí, eliminar»', !!boton('Desactivar proveedor') && !!boton('Cancelar') && !boton('Sí, eliminar'));
  await clic(boton('Desactivar proveedor'), 'Desactivar proveedor');
  const p1 = vista.provs.find((p) => p.id === 'P1');
  check('5d. desactivar lo marca y cierra el diálogo', p1?.activo === false && !texto().includes('No se puede eliminar'), JSON.stringify(p1));
  const aviso = document.querySelector('[role="status"]');
  check('5e. avisa con el nombre y ofrece reactivar ahí mismo', !!aviso && aviso.textContent.includes('«Lácteos Norte» está desactivado') && !!Array.from(aviso.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Reactivar'), aviso && aviso.textContent);
  check('5f. la tarjeta dice «Desactivado» y va al final de la lista', texto().includes('Desactivado') && Array.from(document.querySelectorAll('.font-semibold')).map((e) => e.textContent).filter((x) => ['Sin Uso', 'Lácteos Norte'].includes(x)).join() === 'Sin Uso,Lácteos Norte', texto().slice(0, 400));
  await clic(Array.from(aviso.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Reactivar'), 'Reactivar del aviso');
  check('5g. «Reactivar» lo deja activo otra vez', vista.provs.find((p) => p.id === 'P1').activo === true && !document.querySelector('[role="status"]')?.textContent.includes('está desactivado'));
  // desactivado desde la tarjeta y reactivado desde la tarjeta
  await clic(papelera('Lácteos Norte'), 'papelera otra vez');
  await clic(boton('Desactivar proveedor'), 'Desactivar proveedor 2');
  const reactivarTarjeta = botones().filter((b) => b.textContent.trim() === 'Reactivar' && !b.closest('[role="status"]'));
  check('5h. la tarjeta desactivada tiene su botón «Reactivar»', reactivarTarjeta.length === 1);
  await clic(reactivarTarjeta[0], 'Reactivar de la tarjeta');
  check('5i. y funciona', vista.provs.find((p) => p.id === 'P1').activo === true);
  // sin uso
  respuestaUso = { albaranes: 0, facturas: 0, pedidos: 0, total: 0, comprobado: 'servidor', puedeEliminar: true };
  await clic(papelera('Sin Uso'), 'papelera de Sin Uso');
  check('5j. sin uso: dice que no tiene nada y ofrece eliminar', texto().includes('Se borra la ficha de «Sin Uso». No tiene albaranes, facturas ni pedidos.') && !!boton('Sí, eliminar') && !boton('Desactivar proveedor'), texto().slice(-400));
  const orden = botones().map((b) => b.textContent.trim());
  check('5k. «Cancelar» va antes que «Sí, eliminar»', orden.indexOf('Cancelar') >= 0 && orden.indexOf('Cancelar') < orden.indexOf('Sí, eliminar'), JSON.stringify(orden.slice(-4)));
  await clic(boton('Sí, eliminar'), 'Sí, eliminar');
  check('5l. eliminar lo quita y lo dice', !vista.provs.some((p) => p.id === 'P9') && document.querySelector('[role="status"]')?.textContent.includes('«Sin Uso» eliminado'), texto().slice(0, 300));
  // sin poder comprobar
  respuestaUso = { albaranes: 0, facturas: 0, pedidos: 0, total: 0, comprobado: 'no', puedeEliminar: false };
  await montar([{ id: 'P8', nombre: 'Dudoso' }]);
  await clic(papelera('Dudoso'), 'papelera de Dudoso');
  check('5m. si no se pudo comprobar: lo dice, ofrece desactivar y no eliminar', texto().includes('No he podido comprobar en el servidor si «Dudoso» tiene albaranes o facturas')
    && !!boton('Desactivar proveedor') && !boton('Sí, eliminar'), texto().slice(-500));
  await clic(boton('Cancelar'), 'Cancelar');
  check('5n. «Cancelar» no cambia nada', vista.provs.find((p) => p.id === 'P8').activo !== false && !texto().includes('No he podido comprobar'));
  // mientras comprueba
  let soltar;
  respuestaUso = () => new Promise((r) => { soltar = r; });
  await clic(papelera('Dudoso'), 'papelera mientras comprueba');
  check('5o. mientras comprueba: lo dice y no hay botón de eliminar ni de desactivar', texto().includes('Comprobando si tiene albaranes, facturas o pedidos') && !boton('Sí, eliminar') && !boton('Desactivar proveedor'), texto().slice(-300));
  await act(async () => { soltar({ albaranes: 0, facturas: 0, pedidos: 0, total: 0, comprobado: 'servidor', puedeEliminar: true }); });
  await esperar(20);
  check('5p. al responder, aparece la opción', !!boton('Sí, eliminar'));
  await clic(boton('Cancelar'), 'Cancelar 2');
  // si la pantalla no tiene la consulta (pantallas viejas), la lógica protege igualmente
  await montar([{ id: 'P1', nombre: 'Lácteos Norte' }]);
  respuestaUso = { albaranes: 0, facturas: 0, pedidos: 0, total: 0, comprobado: 'local', puedeEliminar: true };
  await clic(papelera('Lácteos Norte'), 'papelera con respuesta equivocada');
  await clic(boton('Sí, eliminar'), 'Sí, eliminar con uso local');
  check('5q. si la pantalla tiene albaranes del proveedor, la lógica no lo elimina y ofrece desactivar', vista.provs.some((p) => p.id === 'P1') && texto().includes('No se puede eliminar «Lácteos Norte»') && !!boton('Desactivar proveedor'), texto().slice(-400));
} catch (e) {
  check('5. la pantalla se puede usar', false, String(e && e.stack || e));
}
if (raiz) { await act(async () => { raiz.unmount(); }); }

// ---------- 6. cableado y selectores (fuente.js) ----------
check('6a. la App pasa a la lógica lo que ve de albaranes, facturas y pedidos',
  fuente.includes('usoLocalDe: (id) => usoLocalProveedorINV30(id, { albaranes, facturasDirectas, pedidos: pedidos2 })'));
check('6b. y a la pantalla: desactivar, reactivar y la consulta al servidor',
  fuente.includes('desactivarProveedor, reactivarProveedor, consultarUsoProveedor: (id) => consultarUsoProveedorINV30({ empresaId: empresaDelLocalActivo?.id || null, proveedorId: id, albaranes, facturasDirectas, pedidos: pedidos2 })'));
const SELECTORES = [
  ['Productos (alta)', 'proveedoresParaElegirINV30(proveedores, form.proveedorId).map((p22) =>'],
  ['Productos (editar)', 'proveedoresParaElegirINV30(proveedores, editForm.proveedorId).map((pv) =>'],
  ['Pedidos', 'proveedoresParaElegirINV30(proveedores, proveedorId).map((p22) =>'],
  ['Inventario a ciegas (producto nuevo)', 'proveedoresParaElegirINV30(proveedores, nuevo.proveedorId).map((p22) =>'],
  ['Albaranes (texto)', 'proveedoresParaElegirINV30(proveedores, proveedorTexto).map((pv) =>'],
  ['Albaranes (foto)', 'proveedoresParaElegirINV30(proveedores, proveedorIA).map((pv) =>'],
  ['Albaranes (editor)', 'proveedoresParaElegirINV30(proveedores, alb.proveedorId).map((p22) =>'],
  ['Facturas directas', 'proveedoresParaElegirINV30(proveedores, form.proveedorId).map((p22) => h('],
  ['Cuentas por pagar', 'proveedoresParaElegirINV30(proveedores, form.proveedorId).map((pv) =>'],
  ['Facturas (pantalla antigua)', 'proveedoresParaElegirINV30(proveedores, form.proveedorId).map((p22) => import_react4'],
];
for (const [donde, trozo] of SELECTORES) check(`6c. ${donde}: solo activos (y el ya elegido)`, fuente.includes(trozo), trozo);
check('6d. los selectores enseñan «(desactivado)» en el ya elegido', (fuente.match(/nombreProveedorOpcionINV30\((pv|p22)\)\)/g) || []).length >= 11);
check('6e. Devoluciones enseña todos (devolver a un proveedor viejo es normal), marcando los desactivados',
  fuente.includes('proveedores.map((p22) => h3("option", { key: p22.id, value: p22.id }, nombreProveedorOpcionINV30(p22)))'));
check('6f. no queda ningún selector de proveedor sin filtrar', !/proveedores\.map\(\((pv|p22)\) => [^\n]{0,80}"option", \{ key: \1\.id, value: \1\.id \}, \1\.nombre\)/.test(fuente));
const html = readFileSync(join(REPO, 'index.html'), 'utf8');
check('6g. index.html pide una versión de fuente.js con este cambio (inventario-f4e4c1 o posterior)', /fuente\.js\?v=(inventario-f4e4c1-20261223|aviso-guardado-20261224|inv17b-20261224|inv13f-20261224|inv13v-20261224|inv13c-20261224|inv13p5-20261224|inv13p6-20261224|inv13p8-20261224|inv33p1-20261225|inv24p1-20261225|inv33s1-20261225|inv22f1-20261225|inv14l1-20261225|f5e5h1-20261225|f5e6h1-20261225|lst1-20261226|inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(html));

console.log(`\nINV30B_PROVEEDORES_UI=${fallos ? 'FAIL (' + fallos + ')' : 'PASS'}`);
process.exit(fallos ? 1 : 0);
