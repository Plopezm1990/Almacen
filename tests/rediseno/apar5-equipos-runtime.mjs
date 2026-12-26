// APAR-5 (auditoría de «Apariencia de la empresa», entrega 5): llega a todos los equipos y
// se puede volver atrás. Problemas que vigila (docs/auditoria-apariencia-empresa/02_PROBLEMAS_Y_MEJORAS.md):
//  A14  los demás equipos no veían el cambio hasta recargar;
//  A15  sin conexión, o al arrancar, volvía la apariencia de fábrica;
//  A19  no se podía ver ni recuperar un cambio antiguo, ni volver a la original;
//  A31  la esfera morada de la portada de Órbita no seguía el color del negocio.
//
// Usa el motor y la ventana reales (la-apariencia.js y la-apariencia-editor.js) en jsdom, con un
// servidor falso que comparten varios «equipos». De fuente.js comprueba la señal de cobro en marcha.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/apar5-equipos-runtime.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const depsDir = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
if (!depsDir) {
  console.error('CFG6_UI_DEPS no está definido: indica una carpeta con node_modules (jsdom).');
  process.exit(2);
}
const require = createRequire(join(resolve(depsDir), 'package.json'));
const { JSDOM } = require('jsdom');

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
const motorJs = leer('la-apariencia.js');
const editorJs = leer('la-apariencia-editor.js');
const hoja = leer('la-apariencia.css');
const fuente = leer('fuente.js');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 600)) : ''}`);
}
const espera = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------- servidor falso */
/* Imita abc_apariencia_leer/guardar/restaurar/historial con las mismas formas de respuesta. */
function servidorFalso() {
  const s = { filas: new Map(), revs: [], caido: false, caidaConError: false, lento: null, historialDesplegado: true, puede: true, llamadas: [] };
  const fila = (e) => s.filas.get(e) || null;
  const respuesta = (e) => {
    const f = fila(e);
    if (!f) return { ok: true, existe: false, puede_aplicar: s.puede };
    return Object.assign({ ok: true, existe: true, puede_aplicar: s.puede }, f);
  };
  s.guardarDirecto = (e, diseno, paleta = null, colores = null, accion = 'APLICAR') => {
    const f = fila(e);
    const revision = f ? f.revision + 1 : 1;
    const anterior = f ? { diseno: f.diseno, paleta: f.paleta, colores: f.colores, revision: f.revision } : null;
    s.filas.set(e, { diseno, paleta, colores, revision, anterior, actualizado_por: 'u', actualizado_en: new Date().toISOString() });
    s.revs.push({ empresa: e, revision, diseno, paleta, colores, accion, creado_en: new Date(Date.UTC(2026, 11, 20 + revision, 9, 30)).toISOString(), actor_nombre: 'Dueña Demo' });
    return revision;
  };
  s.cliente = {
    async rpc(nombre, a) {
      s.llamadas.push(nombre);
      if (s.lento) await s.lento;
      if (s.caido) throw new TypeError('Failed to fetch');
      if (s.caidaConError) return { data: null, error: { code: '', message: 'TypeError: Failed to fetch' } };
      const e = a.p_empresa_id;
      if (nombre === 'abc_apariencia_leer') return { data: respuesta(e), error: null };
      if (nombre === 'abc_apariencia_guardar') {
        if (!s.puede) return { data: null, error: { message: 'apariencia_no_autorizada' } };
        const f = fila(e);
        if ((f ? f.revision : null) !== a.p_revision_leida) return { data: null, error: { message: 'apariencia_revision_obsoleta', details: 'revision_vigente=' + (f ? f.revision : '') } };
        s.guardarDirecto(e, a.p_diseno, a.p_paleta, a.p_colores);
        return { data: respuesta(e), error: null };
      }
      if (nombre === 'abc_apariencia_historial') {
        if (!s.historialDesplegado) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.abc_apariencia_historial' } };
        if (!s.puede) return { data: null, error: { message: 'apariencia_no_autorizada' } };
        const f = fila(e);
        const lista = s.revs.filter((r) => r.empresa === e).sort((x, y) => y.revision - x.revision).slice(0, 10)
          .map((r) => ({ revision: r.revision, diseno: r.diseno, paleta: r.paleta, colores: r.colores, accion: r.accion, creado_en: r.creado_en, actor_nombre: r.actor_nombre, vigente: !!f && f.revision === r.revision }));
        return { data: { ok: true, revisiones: lista }, error: null };
      }
      return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.' + nombre } };
    }
  };
  return s;
}

/* «Equipo»: una pestaña con su propio almacén local. `local` copia el de otra pestaña del mismo equipo. */
function nuevaPagina({ servidor, empresa = 'EMP-A', nombre = 'Café Demo', local = null, conEditor = false } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', { url: 'https://preview.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  if (empresa) w.__empresaActivaIdParaContexto = empresa;
  if (nombre) w.__empresaActivaNombreParaApariencia = nombre;
  w.__laUsuarioAparienciaId = 'u-1';
  if (servidor) { w.__nubeActiva = true; w.__nubeCliente = servidor.cliente; }
  if (local) for (const [k, v] of local) w.localStorage.setItem(k, v);
  const datos = new Map();
  w.storage = { async get(k) { return datos.has(k) ? { value: datos.get(k) } : null; }, async set(k, v) { datos.set(k, v); return { value: v }; } };
  const relojes = [];
  const original = w.setInterval.bind(w);
  w.setInterval = (fn, ms, ...resto) => { relojes.push({ fn, ms }); return original(fn, ms, ...resto); };
  w.__relojes = relojes;
  w.eval(motorJs);
  if (conEditor) w.eval(editorJs);
  return w;
}
const localDe = (w) => { const m = new Map(); for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); m.set(k, w.localStorage.getItem(k)); } return m; };
const diseno = (w) => w.document.documentElement.getAttribute('data-la-diseno');
const origen = (w) => w.document.documentElement.getAttribute('data-la-origen');
const q = (w, s) => w.document.querySelector(s);
const qa = (w, s) => [...w.document.querySelectorAll(s)];
const botonPorTexto = (raiz, texto) => [...raiz.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const revisar = (w) => (typeof w.LAApariencia.revisarCambios === 'function' ? w.LAApariencia.revisarCambios() : null);
const contarCambios = (w) => { const c = { n: 0 }; w.addEventListener('la-apariencia:cambio', () => { c.n++; }); return c; };

/* ------------------------------------------------------------------ A14 */
{
  const srv = servidorFalso();
  srv.guardarDirecto('EMP-A', 'patio');
  const a = nuevaPagina({ servidor: srv });
  const b = nuevaPagina({ servidor: srv });
  await espera(20);
  check('A14a los dos equipos empiezan en Patio', diseno(a) === 'patio' && diseno(b) === 'patio', [diseno(a), diseno(b)]);
  const r = await a.LAApariencia.guardarEmpresa({ diseno: 'pulso' }, 1);
  check('A14b el equipo A guarda Pulso', r.ok && diseno(a) === 'pulso', r);
  check('A14c el motor ofrece revisar si la empresa cambió', typeof b.LAApariencia.revisarCambios === 'function');

  b.dispatchEvent(new b.Event('focus'));
  await espera(20);
  check('A14d al volver a la ventana del programa, el equipo B ya está en Pulso', diseno(b) === 'pulso', diseno(b));

  // Sin volver a la ventana: una revisión periódica, de menos de un minuto, mientras la página se ve.
  srv.guardarDirecto('EMP-A', 'sello');
  const periodos = b.__relojes.map((x) => x.ms);
  check('A14e hay una revisión periódica de un minuto o menos', periodos.some((ms) => ms >= 1000 && ms <= 60000 && ms !== 1500), periodos);
  const ahora = Date.now();
  b.Date.now = () => ahora + 61000;
  for (const reloj of b.__relojes) if (reloj.ms !== 1500) await reloj.fn();
  await espera(20);
  check('A14f pasado un minuto, el equipo B cambia solo a Sello', diseno(b) === 'sello', diseno(b));

  // La misma revisión no vuelve a pintar la página.
  const cambios = contarCambios(b);
  await revisar(b);
  await espera(10);
  check('A14g si nada cambió, no se repinta', cambios.n === 0, cambios.n);

  // Página oculta: no se pregunta al servidor.
  const llamadasAntes = srv.llamadas.length;
  Object.defineProperty(b.document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  b.Date.now = () => ahora + 200000;
  for (const reloj of b.__relojes) if (reloj.ms !== 1500) await reloj.fn();
  await espera(10);
  check('A14h con la página oculta no pregunta al servidor', srv.llamadas.length === llamadasAntes, srv.llamadas.slice(llamadasAntes));
  Object.defineProperty(b.document, 'visibilityState', { configurable: true, get: () => 'visible' });
  b.document.dispatchEvent(new b.Event('visibilitychange'));
  await espera(10);
  check('A14i al volver a verse, pregunta', srv.llamadas.length > llamadasAntes);
}
{
  // Cobro en marcha: no se cambia nada hasta que termina.
  const srv = servidorFalso();
  srv.guardarDirecto('EMP-A', 'patio');
  const b = nuevaPagina({ servidor: srv });
  await espera(20);
  srv.guardarDirecto('EMP-A', 'rumbo');
  b.__laCobroEnCurso = true;
  await revisar(b);
  b.dispatchEvent(new b.Event('focus'));
  await espera(20);
  check('A14j con un cobro en marcha, la apariencia no cambia', diseno(b) === 'patio', diseno(b));
  b.__laCobroEnCurso = false;
  for (const reloj of b.__relojes) if (reloj.ms !== 1500) await reloj.fn();
  await espera(20);
  check('A14k al terminar el cobro, cambia sin esperar otro minuto', diseno(b) === 'rumbo', diseno(b));
}
{
  // Mientras alguien prueba otra apariencia, la prueba no se pisa.
  const srv = servidorFalso();
  srv.guardarDirecto('EMP-A', 'patio');
  const b = nuevaPagina({ servidor: srv });
  await espera(20);
  b.LAApariencia.iniciarPrueba({ diseno: 'ascua' });
  srv.guardarDirecto('EMP-A', 'claro');
  await revisar(b);
  check('A14l durante una prueba, se queda la prueba', diseno(b) === 'ascua' && origen(b) === 'prueba', [diseno(b), origen(b)]);
}
{
  // Con la ventana de apariencia abierta no se cambia nada por debajo.
  const srv = servidorFalso();
  srv.guardarDirecto('EMP-A', 'patio');
  const b = nuevaPagina({ servidor: srv, conEditor: true });
  await espera(20);
  await b.LAApariencia.abrirEditor();
  await espera(20);
  srv.guardarDirecto('EMP-A', 'oliva');
  await revisar(b);
  check('A14m con la ventana abierta, no se cambia por debajo', diseno(b) === 'patio', diseno(b));
}
{
  // La caja avisa al motor de que hay un cobro en marcha (fuente.js).
  const inicio = fuente.indexOf('function VentaRapida(');
  const fin = fuente.indexOf('\nfunction ', inicio + 30);
  const trozo = fuente.slice(inicio, fin);
  const iTotal = trozo.indexOf('const total = lineasCarrito.reduce(');
  const iSenal = trozo.indexOf('window.__laCobroEnCurso = lineasCarrito.length > 0');
  check('A14n la caja marca el cobro en marcha mientras hay productos o se está guardando', iSenal > iTotal && iTotal > 0 && /window\.__laCobroEnCurso = lineasCarrito\.length > 0 \|\| enviandoVenta/.test(trozo), [iTotal, iSenal]);
  check('A14o y lo quita al salir de la caja', /return \(\) => \{\s*window\.__laCobroEnCurso = false;\s*\};/.test(trozo.slice(iSenal, iSenal + 400)));
}

/* ------------------------------------------------------------------ A15 */
{
  const srv = servidorFalso();
  srv.guardarDirecto('EMP-A', 'sello', 'granada');
  const a = nuevaPagina({ servidor: srv });
  await espera(20);
  const copia = localDe(a);
  check('A15a lo leído del servidor queda guardado en el equipo', copia.size > 0 && [...copia.values()].some((v) => v.includes('sello')), [...copia.keys()]);

  // Mismo equipo, servidor caído (lanza) y servidor caído (devuelve error).
  srv.caido = true;
  const b = nuevaPagina({ servidor: srv, local: copia });
  await espera(20);
  check('A15b sin conexión se ve la última apariencia guardada', diseno(b) === 'sello' && b.document.documentElement.getAttribute('data-la-paleta') === 'granada', diseno(b));
  srv.caido = false; srv.caidaConError = true;
  const b2 = nuevaPagina({ servidor: srv, local: copia });
  await espera(20);
  check('A15c también si el servidor responde con un fallo de red', diseno(b2) === 'sello', diseno(b2));

  // Otra empresa en el mismo equipo: nunca la de otra.
  const c = nuevaPagina({ servidor: srv, empresa: 'EMP-B', local: copia });
  await espera(20);
  check('A15d sin conexión, otra empresa no ve la apariencia de esta', diseno(c) === 'orbita', diseno(c));
  srv.caidaConError = false;
}
{
  // Al arrancar: la copia se pone antes de que conteste el servidor, y luego manda el servidor.
  const srv = servidorFalso();
  srv.guardarDirecto('EMP-A', 'rumbo');
  const a = nuevaPagina({ servidor: srv });
  await espera(20);
  const copia = localDe(a);
  srv.guardarDirecto('EMP-A', 'claro');
  let soltar;
  srv.lento = new Promise((r) => { soltar = r; });
  const b = nuevaPagina({ servidor: srv, local: copia });
  await espera(5);
  check('A15e al arrancar se ve ya la última guardada, sin pasar por la de fábrica', diseno(b) === 'rumbo', diseno(b));
  srv.lento = null; soltar();
  await espera(20);
  check('A15f cuando contesta el servidor, manda lo del servidor', diseno(b) === 'claro', diseno(b));
  check('A15g y la copia del equipo se pone al día', [...localDe(b).values()].some((v) => v.includes('claro')));
}
{
  // Guardar pone la copia al día; si la empresa ya no tiene apariencia, la copia se quita.
  const srv = servidorFalso();
  const a = nuevaPagina({ servidor: srv });
  await espera(20);
  await a.LAApariencia.guardarEmpresa({ diseno: 'patio' }, null);
  check('A15h al guardar, la copia del equipo se pone al día', [...localDe(a).values()].some((v) => v.includes('patio')));
  srv.filas.delete('EMP-A');
  await a.LAApariencia.resolver();
  check('A15i si el servidor dice que no hay apariencia, se quita la copia', ![...localDe(a).values()].some((v) => v.includes('patio')), [...localDe(a).entries()]);
}
{
  // Cambio de empresa en la misma pestaña: se pone la copia de la nueva, no la de fábrica.
  const srv = servidorFalso();
  srv.guardarDirecto('EMP-B', 'ascua');
  const a = nuevaPagina({ servidor: srv, empresa: 'EMP-B' });
  await espera(20);
  const copia = localDe(a);
  srv.guardarDirecto('EMP-A', 'pase');
  const b = nuevaPagina({ servidor: srv, empresa: 'EMP-A', local: copia });
  await espera(20);
  let soltar;
  srv.lento = new Promise((r) => { soltar = r; });
  b.__empresaActivaIdParaContexto = 'EMP-B';
  await espera(1700);
  check('A15j al cambiar de empresa se ve ya la copia de la nueva', diseno(b) === 'ascua', diseno(b));
  srv.lento = null; soltar();
  await espera(20);
}

/* ------------------------------------------------------------------ A19 */
{
  const srv = servidorFalso();
  const AMARILLO = { fondo: '#FFFBEA', tarjetas: '#FFFFFF', texto: '#1F1A00', enlaces: '#7A5B00', boton: '#E0B000', detalle: '#C9A227' };
  srv.guardarDirecto('EMP-A', 'patio');
  srv.guardarDirecto('EMP-A', 'sello', 'granada');
  srv.guardarDirecto('EMP-A', 'pulso', null, AMARILLO);
  srv.guardarDirecto('EMP-A', 'rumbo');
  const w = nuevaPagina({ servidor: srv, conEditor: true });
  await espera(20);
  check('A19a el motor lee el historial', typeof w.LAApariencia.leerHistorial === 'function');
  const h = w.LAApariencia.leerHistorial ? await w.LAApariencia.leerHistorial() : null;
  check('A19b el historial trae los cambios con nombre y fecha', h && h.ok && h.revisiones.length === 4 && h.revisiones[0].revision === 4 && h.revisiones[0].actorNombre === 'Dueña Demo' && !!h.revisiones[0].creadoEn && h.revisiones[0].vigente === true, h);

  await w.LAApariencia.abrirEditor();
  await espera(30);
  const bloque = q(w, '[data-la-ed-bloque="historial"]');
  check('A19c la ventana tiene «Cambios anteriores»', !!bloque && /Cambios anteriores/.test(bloque.querySelector('h3')?.textContent || ''));
  const filas = bloque ? [...bloque.querySelectorAll('[data-la-ed-historial-rev]')] : [];
  check('A19d una fila por cambio, el último primero', filas.map((f) => f.getAttribute('data-la-ed-historial-rev')).join(',') === '4,3,2,1', filas.map((f) => f.getAttribute('data-la-ed-historial-rev')));
  const f2 = filas.find((f) => f.getAttribute('data-la-ed-historial-rev') === '2');
  check('A19e cada fila tiene miniatura de seis colores, fecha y nombre', !!f2 && f2.querySelectorAll('.la-ed-miniatura span').length === 6 && /Dueña Demo/.test(f2.textContent) && /\d/.test(f2.textContent) && /Sello/.test(f2.textContent), f2?.textContent);
  const f4 = filas.find((f) => f.getAttribute('data-la-ed-historial-rev') === '4');
  check('A19f la vigente dice «Ahora» y no tiene botón', !!f4 && /Ahora/.test(f4.textContent) && !f4.querySelector('button'), f4?.textContent);
  const volver = f2 ? botonPorTexto(f2, 'Volver a esta') : null;
  check('A19g las demás tienen «Volver a esta» con un nombre que dice cuál', !!volver && /Sello/.test(volver.getAttribute('aria-label') || ''), volver?.getAttribute('aria-label'));
  if (volver) {
    volver.click();
    await espera(10);
    const sello = q(w, '[data-la-ed-bloque="estilo"] .la-ed-opcion[data-la-ed-id="sello"]');
    const granada = q(w, '[data-la-ed-bloque="paleta"] .la-ed-opcion[data-la-ed-id="granada"]');
    check('A19h «Volver a esta» la carga en la ventana para verla antes de guardar', sello?.getAttribute('aria-pressed') === 'true' && granada?.getAttribute('aria-pressed') === 'true' && diseno(w) === 'rumbo');
    const msg = q(w, '.la-ed-mensajes')?.textContent || '';
    check('A19i y dice qué hacer después', /Usar en toda la empresa/.test(msg), msg);
    const aplicar = q(w, '[data-la-ed-accion="aplicar"]');
    check('A19j «Usar en toda la empresa» queda activo', aplicar && !aplicar.disabled);
    aplicar.click();
    await espera(30);
    check('A19k se recupera el cambio de hace tres guardados', srv.filas.get('EMP-A').revision === 5 && srv.filas.get('EMP-A').diseno === 'sello' && srv.filas.get('EMP-A').paleta === 'granada' && diseno(w) === 'sello', srv.filas.get('EMP-A'));
    await espera(30);
    const filas2 = [...q(w, '[data-la-ed-bloque="historial"]').querySelectorAll('[data-la-ed-historial-rev]')];
    check('A19l la lista se pone al día al guardar', filas2[0]?.getAttribute('data-la-ed-historial-rev') === '5', filas2.map((f) => f.getAttribute('data-la-ed-historial-rev')));
  }
  const original = q(w, '[data-la-ed-accion="original"]');
  check('A19m hay «Volver a la apariencia original»', !!original && original.textContent.trim() === 'Volver a la apariencia original');
  if (original) {
    original.click();
    await espera(10);
    const orb = q(w, '[data-la-ed-bloque="estilo"] .la-ed-opcion[data-la-ed-id="orbita"]');
    const orig = q(w, '[data-la-ed-bloque="paleta"] .la-ed-opcion[data-la-ed-id="originales"]');
    check('A19n la original es Órbita con sus colores, y se carga para verla antes de guardar', orb?.getAttribute('aria-pressed') === 'true' && orig?.getAttribute('aria-pressed') === 'true' && diseno(w) === 'sello');
  }
}
{
  // Un cargo que solo puede mirar no ve el historial; si el servidor aún no lo tiene, se dice.
  const srv = servidorFalso();
  srv.guardarDirecto('EMP-A', 'patio');
  srv.puede = false;
  const w = nuevaPagina({ servidor: srv, conEditor: true });
  await espera(20);
  await w.LAApariencia.abrirEditor();
  await espera(30);
  const bloque = q(w, '[data-la-ed-bloque="historial"]');
  check('A19o un cargo que solo puede mirar no ve la lista', !bloque || bloque.querySelectorAll('[data-la-ed-historial-rev]').length === 0);
  check('A19p ni el botón de la original', !q(w, '[data-la-ed-accion="original"]') || q(w, '[data-la-ed-accion="original"]').disabled);
}
{
  const srv = servidorFalso();
  srv.guardarDirecto('EMP-A', 'patio');
  srv.historialDesplegado = false;
  const w = nuevaPagina({ servidor: srv, conEditor: true });
  await espera(20);
  await w.LAApariencia.abrirEditor();
  await espera(30);
  const bloque = q(w, '[data-la-ed-bloque="historial"]');
  check('A19q sin la lectura en el servidor, no inventa una lista y mantiene la original', !!bloque && bloque.querySelectorAll('[data-la-ed-historial-rev]').length === 0 && !!q(w, '[data-la-ed-accion="original"]'), bloque?.textContent);
}
{
  const srv = servidorFalso();
  srv.guardarDirecto('EMP-A', 'patio');
  const w = nuevaPagina({ servidor: srv, conEditor: true });
  await espera(20);
  const llamar = srv.cliente.rpc;
  srv.cliente.rpc = async (n, a) => (n === 'abc_apariencia_historial' ? { data: null, error: { code: '', message: 'TypeError: Failed to fetch' } } : llamar(n, a));
  await w.LAApariencia.abrirEditor();
  await espera(30);
  const bloque = q(w, '[data-la-ed-bloque="historial"]');
  const texto = bloque?.textContent || '';
  const reintentar = bloque ? botonPorTexto(bloque, 'Volver a intentar') : null;
  check('A19r si no se puede cargar, lo dice y deja volver a intentar', /No se ha podido cargar/.test(texto) && !!reintentar, texto);
  srv.cliente.rpc = llamar;
  if (reintentar) { reintentar.click(); await espera(30); }
  check('A19s al volver a intentar, sale la lista', q(w, '[data-la-ed-bloque="historial"]')?.querySelectorAll('[data-la-ed-historial-rev]').length === 1);
}

/* ------------------------------------------------------------------ A31 */
{
  const reglas = [];
  const sinComentarios = hoja.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(sinComentarios))) reglas.push({ sel: m[1].trim(), cuerpo: m[2] });
  const conColor = (parte) => reglas.filter((r) => r.sel.includes(parte) && /data-la-personalizada/.test(r.sel) && /data-la-paleta/.test(r.sel));
  const esfera = conColor('la-panel-orbita-sphere').filter((r) => /background/.test(r.cuerpo));
  check('A31a con colores propios, la esfera de Órbita usa el color del negocio', esfera.length > 0 && esfera.every((r) => /var\(--c-accent-fill\)/.test(r.cuerpo) && !/#9b86f1|#6859bf|#7c75d6/i.test(r.cuerpo)), esfera.map((r) => r.sel));
  check('A31b muy suave: mezclado con el fondo oscuro de la esfera', esfera.some((r) => /color-mix\(/.test(r.cuerpo)));
  const puntos = conColor('la-panel-orbita-point').filter((r) => /color/.test(r.cuerpo));
  check('A31c los dos puntos de adorno también', puntos.length > 0 && puntos.every((r) => /var\(--c-accent-fill\)/.test(r.cuerpo)), puntos.map((r) => r.sel));
  const anillo = conColor('la-panel-orbita-ring').filter((r) => /border-color|box-shadow/.test(r.cuerpo));
  check('A31d y el anillo', anillo.length > 0 && anillo.every((r) => /var\(--c-accent-fill\)/.test(r.cuerpo)), anillo.map((r) => r.sel));
  // La regla debe ganar a la de la portada de Órbita, que va dentro de «#root main[...] [data-la-panel=orbita]».
  check('A31e gana a la regla de la portada (lleva #root)', esfera.some((r) => r.sel.includes('#root main[data-la-orbita-module="inicio"]')), esfera.map((r) => r.sel));
}

console.log(fallos ? `APAR5_EQUIPOS_RUNTIME=FAIL (${fallos})` : 'APAR5_EQUIPOS_RUNTIME=PASS');
process.exit(fallos ? 1 : 0);
