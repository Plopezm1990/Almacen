// AP-5E (AP-91): las librerías de PDF y Excel, fuera de fuente.js, siguen funcionando; y sw.js deja
// arrancar la app instalada sin red. Ejecuta el código de verdad (sin navegador):
//  D · importa fuente-documentos.js y hace un PDF con tabla y un Excel de verdad.
//  L · cargarDocumentos5E() de fuente.js: una sola descarga, rellena los nombres y, si falla, se reintenta.
//  W · sw.js dentro de un service worker simulado: sin red la página sale de la copia guardada;
//      los archivos con versión salen de la copia; Supabase y lo que no es GET no se tocan.
//
//   node tests/rediseno/ap5e-documentos-runtime.mjs
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 600)) : ''}`);
}
const trozo = (t, desde, hasta) => { const i = t.indexOf(desde); if (i < 0) return ''; const j = t.indexOf(hasta, i + desde.length); return t.slice(i, j < 0 ? undefined : j + hasta.length); };

/* ------------------------------------------------------------------ D · el módulo funciona */
const rutaDocs = join(REPO, 'fuente-documentos.js');
let m = null;
if (existsSync(rutaDocs)) {
  // Node trata .js como CommonJS en este repo: se importa como datos con el tipo de módulo.
  const codigo = readFileSync(rutaDocs, 'utf8');
  m = await import('data:text/javascript;base64,' + Buffer.from(codigo).toString('base64')).catch((e) => { check('D0 fuente-documentos.js se importa', false, e.message); return null; });
}
check('D1 fuente-documentos.js se importa y da jsPDF, autoTable, utils y writeFileSync',
  !!m && typeof m.jsPDF === 'function' && typeof m.autoTable === 'function' && typeof m.utils?.book_new === 'function' && typeof m.writeFileSync === 'function');
if (m) {
  const doc = new m.jsPDF({ unit: 'mm', format: 'a4' });
  doc.text('Conteo de prueba', 14, 16);
  m.autoTable(doc, { startY: 22, head: [['Producto', 'Esperado', 'Contado']], body: [['Harina', '10', '9'], ['Azúcar', '5', '5']] });
  const pdf = Buffer.from(doc.output('arraybuffer'));
  check('D2 jsPDF + autoTable hacen un PDF de verdad', pdf.subarray(0, 5).toString() === '%PDF-' && pdf.length > 2000 && typeof doc.lastAutoTable?.finalY === 'number');
  const wb = m.utils.book_new();
  m.utils.book_append_sheet(wb, m.utils.json_to_sheet([{ Producto: 'Harina', Stock: 9 }]), 'Productos');
  // Es la versión de navegador de SheetJS: el Excel sale como descarga (un enlace con un Blob).
  // Se simula lo justo del navegador para recoger ese Blob.
  let blob = null; let nombreDescarga = '';
  const antes = { document: globalThis.document, crear: URL.createObjectURL, quitar: URL.revokeObjectURL };
  globalThis.document = { createElement: () => ({ click() {}, set download(n) { nombreDescarga = n; }, get download() { return nombreDescarga; } }), body: { appendChild() {}, removeChild() {} } };
  URL.createObjectURL = (b) => { blob = b; return 'blob:prueba'; };
  URL.revokeObjectURL = () => {};
  try {
    m.writeFileSync(wb, 'datos.xlsx');
    const xlsx = blob ? Buffer.from(await blob.arrayBuffer()) : Buffer.alloc(0);
    check('D3 utils + writeFileSync descargan un Excel (.xlsx) de verdad', nombreDescarga === 'datos.xlsx' && xlsx.subarray(0, 2).toString() === 'PK' && xlsx.length > 1000, { nombreDescarga, bytes: xlsx.length });
  } catch (e) {
    check('D3 utils + writeFileSync descargan un Excel (.xlsx) de verdad', false, String(e.message).slice(0, 200));
  } finally {
    if (antes.document === undefined) delete globalThis.document; else globalThis.document = antes.document;
    URL.createObjectURL = antes.crear; URL.revokeObjectURL = antes.quitar;
  }
}

/* ------------------------------------------------------------------ L · el cargador */
for (const [nombre, archivo] of [['fuente', 'fuente.js'], ['espejo', 'source-recovery/fuente-recuperado.js']]) {
  const t = leer(archivo);
  const cargador = trozo(t, 'function cargarDocumentos5E() {', '\n}\n');
  if (!cargador) { check(`L1 [${nombre}] cargarDocumentos5E() existe`, false); continue; }
  const modulo = { jsPDF: function jsPDF() {}, autoTable: () => {}, utils: { book_new: () => ({}) }, writeFileSync: () => {} };
  let pedidos = 0; let fallar = true;
  const fabrica = new Function('__importar', `
    let E = null, autoTable = null, utils = null, writeFileSync = null, utils2 = null, writeFileSync2 = null;
    let promesaDocumentos5E = null;
    ${cargador.replace(/import\("\.\/fuente-documentos\.js\?v=[\w-]+"\)/, '__importar()')}
    return { cargarDocumentos5E, leer: () => ({ E, autoTable, utils, writeFileSync, utils2, writeFileSync2 }) };`);
  const api = fabrica(() => { pedidos++; return fallar ? Promise.reject(new Error('sin red')) : Promise.resolve(modulo); });
  const primero = await api.cargarDocumentos5E().then(() => 'ok', (e) => e.message);
  check(`L1 [${nombre}] sin red, cargarDocumentos5E() falla con el error de la descarga`, primero === 'sin red');
  fallar = false;
  const [a, b] = await Promise.all([api.cargarDocumentos5E(), api.cargarDocumentos5E()]);
  const v = api.leer();
  check(`L2 [${nombre}] al volver la red se reintenta y dos usos a la vez piden una sola descarga`, pedidos === 2 && a === modulo && b === modulo, { pedidos });
  check(`L3 [${nombre}] rellena E, autoTable, utils, writeFileSync y sus alias`, v.E === modulo.jsPDF && v.autoTable === modulo.autoTable
    && v.utils === modulo.utils && v.utils2 === modulo.utils && v.writeFileSync === modulo.writeFileSync && v.writeFileSync2 === modulo.writeFileSync);
  await api.cargarDocumentos5E();
  check(`L4 [${nombre}] después ya no se vuelve a descargar`, pedidos === 2, { pedidos });
}

/* ------------------------------------------------------------------ W · service worker sin red */
const swCodigo = leer('sw.js');
const ORIGEN = 'https://app.ejemplo.test';
function montarSW() {
  const almacen = new Map(); // nombre → Map(url → Response)
  const respuesta = (cuerpo, url, extra = {}) => Object.assign(new Response(cuerpo, { status: extra.status || 200 }), {}, { _url: url, _tipo: extra.tipo || 'basic' });
  const clave = (r) => typeof r === 'string' ? new URL(r, ORIGEN).href : r.url;
  const abrir = async (nombre) => {
    if (!almacen.has(nombre)) almacen.set(nombre, new Map());
    const c = almacen.get(nombre);
    return {
      match: async (r) => { const x = c.get(clave(r)); return x ? x.clone() : undefined; },
      put: async (r, resp) => { c.set(clave(r), resp.clone()); },
      add: async (r) => { const resp = await red(new Request(new URL(r, ORIGEN).href)); if (!resp.ok) throw new Error('fallo'); c.set(clave(r), resp.clone()); },
      addAll: async (lista) => { for (const r of lista) { const resp = await red(new Request(new URL(r, ORIGEN).href)); if (!resp.ok) throw new Error('fallo'); c.set(clave(r), resp.clone()); } },
      keys: async () => [...c.keys()].map((u) => new Request(u)),
      delete: async (r) => c.delete(clave(r)),
    };
  };
  const caches = {
    open: abrir,
    keys: async () => [...almacen.keys()],
    delete: async (n) => almacen.delete(n),
    match: async (r) => { for (const c of almacen.values()) { const x = c.get(clave(r)); if (x) return x.clone(); } return undefined; },
  };
  let conRed = true; const pedidasRed = [];
  const servidor = (url) => {
    const u = new URL(url);
    if (u.pathname === '/' || u.pathname === '/index.html') return new Response('<!doctype html><title>L&A Suite</title>entrada', { status: 200, headers: { 'content-type': 'text/html' } });
    if (u.pathname === '/no-existe.js') return new Response('no', { status: 404 });
    return new Response(`// ${u.pathname}${u.search}`, { status: 200 });
  };
  async function red(peticion) {
    pedidasRed.push(peticion.url);
    if (!conRed) throw new TypeError('Failed to fetch');
    const r = servidor(peticion.url);
    Object.defineProperty(r, 'type', { value: new URL(peticion.url).origin === ORIGEN ? 'basic' : 'cors' });
    return r;
  }
  const oyentes = {};
  const self = {
    location: new URL(ORIGEN + '/sw.js'),
    registration: { showNotification: async () => {} },
    clients: { claim: async () => {}, matchAll: async () => [], openWindow: async () => {} },
    skipWaiting: async () => {},
    addEventListener: (tipo, fn) => { (oyentes[tipo] ||= []).push(fn); },
  };
  new Function('self', 'caches', 'fetch', 'URL', 'Response', 'Request', swCodigo)(self, caches, red, URL, Response, Request);
  async function lanzar(tipo, datos = {}) {
    const esperas = []; let respondido = null;
    const evento = { ...datos, waitUntil: (p) => esperas.push(p), respondWith: (p) => { respondido = p; } };
    for (const fn of oyentes[tipo] || []) fn(evento);
    // waitUntil() también se llama más tarde (al guardar la copia): se espera a todas, como el navegador.
    const resultado = respondido ? await respondido : null;
    for (let hechas = 0; hechas < esperas.length;) { const n = esperas.length; await Promise.all(esperas.slice(hechas)); hechas = n; }
    return resultado;
  }
  const peticion = (ruta, opciones = {}) => {
    const r = new Request(ruta.startsWith('http') ? ruta : ORIGEN + ruta, { method: opciones.method || 'GET' });
    if (opciones.navegar) Object.defineProperty(r, 'mode', { value: 'navigate' });
    return r;
  };
  return { lanzar, peticion, almacen, pedidasRed, ponerRed: (v) => { conRed = v; }, oyentes };
}

{
  const sw = montarSW();
  check('W1 sw.js escucha install, activate y fetch, y sigue con push', ['install', 'activate', 'fetch', 'push', 'notificationclick'].every((t) => (sw.oyentes[t] || []).length));
  await sw.lanzar('install');
  await sw.lanzar('activate');
  const guardadas = [...sw.almacen.values()].flatMap((c) => [...c.keys()]);
  check('W2 al instalar guarda la página de entrada', guardadas.includes(ORIGEN + '/index.html'), guardadas);

  // Primera visita con red: se guardan los archivos que pide la página.
  const v1 = await sw.lanzar('fetch', { request: sw.peticion('/fuente.js?v=ap5e-20270101') });
  check('W3 con red, un archivo con versión se descarga y se guarda', v1 && (await v1.text()).includes('/fuente.js?v=ap5e-20270101'));
  await sw.lanzar('fetch', { request: sw.peticion('/puerta-arranque.js') });

  // Sin red: la app instalada tiene que arrancar.
  sw.ponerRed(false);
  const antes = sw.pedidasRed.length;
  const v2 = await sw.lanzar('fetch', { request: sw.peticion('/fuente.js?v=ap5e-20270101') });
  check('W4 sin red, el archivo con versión sale de la copia sin ir a la red', v2 && (await v2.text()).includes('ap5e-20270101') && sw.pedidasRed.length === antes);
  const nav = await sw.lanzar('fetch', { request: sw.peticion('/', { navegar: true }) });
  check('W5 sin red, abrir la app da la página de entrada guardada', nav && (await nav.text()).includes('entrada'));
  const sinVersion = await sw.lanzar('fetch', { request: sw.peticion('/puerta-arranque.js') });
  check('W6 sin red, un archivo sin versión sale de la última copia buscada con red', sinVersion && (await sinVersion.text()).includes('/puerta-arranque.js'));

  // Lo que no se toca.
  sw.ponerRed(true);
  const supa = await sw.lanzar('fetch', { request: sw.peticion('https://proyecto.supabase.co/rest/v1/productos') });
  check('W7 las peticiones a Supabase (otra web) no pasan por la copia', supa === null);
  const post = await sw.lanzar('fetch', { request: sw.peticion('/.netlify/functions/algo', { method: 'POST' }) });
  check('W8 lo que no es GET no pasa por la copia', post === null);
  await sw.lanzar('fetch', { request: sw.peticion('/no-existe.js?v=1') });
  const guardadas2 = [...sw.almacen.values()].flatMap((c) => [...c.keys()]);
  check('W9 una respuesta con error (404) no se guarda', !guardadas2.some((u) => u.includes('no-existe')));

  // Versión nueva: la vieja se borra de la copia.
  await sw.lanzar('fetch', { request: sw.peticion('/fuente.js?v=ap5f-20270202') });
  const guardadas3 = [...sw.almacen.values()].flatMap((c) => [...c.keys()]);
  check('W10 al llegar una versión nueva del archivo, la copia vieja se borra', guardadas3.includes(ORIGEN + '/fuente.js?v=ap5f-20270202') && !guardadas3.includes(ORIGEN + '/fuente.js?v=ap5e-20270101'), guardadas3);
}
{
  // Una caché de otra versión del trabajador se borra al activar.
  const sw = montarSW();
  const vieja = await (async () => { await sw.lanzar('install'); return null; })();
  void vieja;
  const nombres = [...sw.almacen.keys()];
  sw.almacen.set('la-suite-sin-red-viejo', new Map());
  await sw.lanzar('activate');
  check('W11 al activar se borran las copias de versiones viejas del trabajador', !sw.almacen.has('la-suite-sin-red-viejo') && nombres.every((n) => sw.almacen.has(n)), [...sw.almacen.keys()]);
}

{
  // Primera visita: la página se cargó antes de que el trabajador mandara, así que sus archivos no
  // pasaron por él. La página le manda la lista y él los guarda, para que la próxima vez abra sin red.
  const sw = montarSW();
  check('W12 sw.js escucha los mensajes de la página', (sw.oyentes.message || []).length > 0);
  await sw.lanzar('install');
  await sw.lanzar('activate');
  await sw.lanzar('message', { data: { tipo: 'guardar-archivos-5e', urls: [
    ORIGEN + '/fuente.js?v=ap5e-20270101', ORIGEN + '/la-apariencia.css?v=ap5d-20261231', ORIGEN + '/puerta-arranque.js',
    'https://proyecto.supabase.co/rest/v1/productos', ORIGEN + '/.netlify/functions/algo', ORIGEN + '/no-existe.js?v=1',
  ] } });
  const guardadas = [...sw.almacen.values()].flatMap((c) => [...c.keys()]);
  check('W13 guarda los archivos de la propia app que le pasa la página y nada de otras webs, funciones ni errores',
    [ORIGEN + '/fuente.js?v=ap5e-20270101', ORIGEN + '/la-apariencia.css?v=ap5d-20261231', ORIGEN + '/puerta-arranque.js'].every((u) => guardadas.includes(u))
    && !guardadas.some((u) => u.includes('supabase') || u.includes('/.netlify/') || u.includes('no-existe')), guardadas);
  sw.ponerRed(false);
  const v = await sw.lanzar('fetch', { request: sw.peticion('/la-apariencia.css?v=ap5d-20261231') });
  check('W14 después, sin red, esos archivos salen de la copia', v && (await v.text()).includes('/la-apariencia.css?v=ap5d-20261231'));
  const otro = await sw.lanzar('message', { data: { tipo: 'otra-cosa', urls: [ORIGEN + '/raro.js'] } });
  void otro;
  const guardadas2 = [...sw.almacen.values()].flatMap((c) => [...c.keys()]);
  check('W15 un mensaje de otro tipo no guarda nada', !guardadas2.includes(ORIGEN + '/raro.js'));
}

console.log(fallos ? `\n${fallos} comprobaciones fallan` : '\nTodo correcto');
process.exit(fallos ? 1 : 0);
