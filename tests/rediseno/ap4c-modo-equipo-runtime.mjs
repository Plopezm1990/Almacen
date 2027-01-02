// AP-4C (plan de mejora de la apariencia, fase 4, entrega C): modo oscuro y letra grande por equipo.
//
// Hallazgos (docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md):
//  AP-79  no había forma de ver el programa en oscuro en un equipo (ni siquiera seguía el ajuste
//         del sistema). Ahora cada equipo elige «Como la empresa · Claro · Oscuro · Como el equipo».
//         Se mantiene la marca y la empresa puede apagarlo.
//  AP-80  «Letra grande» por equipo: el texto normal pasa de 13 a 16 px y en Cocina nada baja de 20 px.
//
// Decisión 3 del propietario («¿El modo oscuro es de la empresa o de cada equipo?»): sin respuesta.
// Se sigue la recomendación del informe: de cada equipo, y la empresa lo puede apagar.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/ap4c-modo-equipo-runtime.mjs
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
const shellJs = leer('la-orbita-shell.js');
const hoja = leer('la-apariencia.css');
const index = leer('index.html');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 600)) : ''}`);
}
const espera = (ms = 0) => new Promise((r) => setTimeout(r, ms));

async function nuevaPagina({ oscuroSistema = false, empresaEquipo, conEditor = true, antes } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', { url: 'https://preview.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.__empresaActivaIdParaContexto = 'EMP-A';
  w.__empresaActivaNombreParaApariencia = 'Café Demo';
  if (empresaEquipo) w.__laEmpresaEquipo = empresaEquipo;
  const oyentes = [];
  w.__sistemaOscuro = oscuroSistema;
  w.matchMedia = (q) => ({
    get matches() { return /prefers-color-scheme:\s*dark/.test(q) ? w.__sistemaOscuro : false; },
    media: q, addEventListener: (_, f) => oyentes.push(f), removeEventListener() {}, addListener: (f) => oyentes.push(f), removeListener() {}
  });
  w.__cambiarSistema = (v) => { w.__sistemaOscuro = v; oyentes.forEach((f) => f({ matches: v })); };
  const datos = new Map();
  w.__clavesStorage = [];
  w.storage = { async get(k) { return datos.has(k) ? { value: datos.get(k) } : null; }, async set(k, v) { w.__clavesStorage.push(k); datos.set(k, v); return { value: v }; } };
  if (antes) antes(w);
  w.eval(motorJs);
  if (conEditor) w.eval(editorJs);
  /* El motor arranca leyendo la empresa (sin servidor): se espera a que termine. */
  await espera(20);
  return w;
}
const q = (w, s) => w.document.querySelector(s);
const qa = (w, s) => [...w.document.querySelectorAll(s)];
const html = (w) => w.document.documentElement;
const fondoVivo = (w) => html(w).style.getPropertyValue('--c-bg').trim();

/* --------------------------------------------------------------- V */
check('V1 index.html pide la versión ap4c de motor, ventana, hoja, marco y programa',
  ['la-apariencia\\.js', 'la-apariencia-editor\\.js', 'la-apariencia\\.css', 'la-orbita-shell\\.js', 'fuente\\.js'].every((f) => new RegExp(f + '\\?v=(qaf|q18|q19|q22|q23|q24|q31|f6e1|f6e2|f6e3|f4fix|ap(4[c-e]|5[a-e]))-').test(index)));

/* ------------------------------------------------------- M · motor */
{
  const w = await nuevaPagina();
  const m = w.LAApariencia;
  check('M1 el motor sabe las preferencias de este equipo', typeof m.preferenciasEquipo === 'function' && typeof m.guardarPreferenciasEquipo === 'function' && typeof m.coloresParaModo === 'function');
  if (typeof m.preferenciasEquipo === 'function') {
    check('M2 sin elegir nada: como la empresa y letra normal', JSON.stringify(m.preferenciasEquipo()) === JSON.stringify({ modo: 'empresa', letraGrande: false }), m.preferenciasEquipo());
    m.aplicar({ diseno: 'claro' }, 'empresa');
    const claroAntes = fondoVivo(w);
    m.guardarPreferenciasEquipo({ modo: 'oscuro' });
    await espera(5);
    const guardado = w.localStorage.getItem('la:apariencia:equipo');
    check('M3 se guarda solo en este equipo (localStorage), no en el almacén que viaja', !!guardado && JSON.parse(guardado).modo === 'oscuro' && !w.__clavesStorage.some((k) => /equipo/.test(k)), { guardado, claves: w.__clavesStorage });
    check('M4 Claro en oscuro: la página lo marca y el fondo es oscuro', html(w).getAttribute('data-la-modo-equipo') === 'oscuro' && m.contraste(fondoVivo(w), '#FFFFFF') > m.contraste(fondoVivo(w), '#000000') && html(w).style.getPropertyValue('--la-esquema').trim() === 'dark', { attr: html(w).getAttribute('data-la-modo-equipo'), fondo: fondoVivo(w), claroAntes });
    check('M5 el diseño de la empresa no cambia (sigue siendo Claro)', html(w).getAttribute('data-la-diseno') === 'claro');
    m.guardarPreferenciasEquipo({ modo: 'empresa' });
    check('M6 «Como la empresa» lo deja como estaba', !html(w).hasAttribute('data-la-modo-equipo'));
  }
}

/* -------------------------------- M · los 9 diseños en claro y oscuro */
{
  const w = await nuevaPagina();
  const m = w.LAApariencia;
  if (typeof m.coloresParaModo === 'function') {
    const malos = [];
    const marca = [];
    for (const d of m.DISENOS) {
      const original = m.coloresDe({ diseno: d.id });
      for (const modo of ['claro', 'oscuro']) {
        const c = m.coloresParaModo(original, modo);
        const r = m.resolverColores(c);
        const fallosC = [];
        if (r.modo !== modo) fallosC.push('modo ' + r.modo);
        if (m.contraste(r.texto, r.fondo) < 4.5) fallosC.push('texto/fondo');
        if (m.contraste(r.texto, r.tarjetas) < 4.5) fallosC.push('texto/tarjetas');
        if (m.contraste(r.textoSuave, r.fondo) < 4.5) fallosC.push('suave/fondo');
        if (m.contraste(r.enlaces, r.fondo) < 4.5) fallosC.push('enlaces/fondo');
        if (m.contraste(r.boton, r.fondo) < 3) fallosC.push('boton/fondo');
        if (m.contraste(r.tintaBoton, r.boton) < 4.5) fallosC.push('tinta/boton');
        if (m.revisarContraste(c).length) fallosC.push('avisos ' + m.revisarContraste(c).length);
        if (fallosC.length) malos.push([d.id, modo, fallosC]);
        /* La marca se mantiene: el botón conserva su tono. */
        const hsl = (hex) => {
          const [r1, g1, b1] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
          const mx = Math.max(r1, g1, b1), mn = Math.min(r1, g1, b1), dd = mx - mn, l = (mx + mn) / 2;
          let h = 0; if (dd) { h = mx === r1 ? 60 * (((g1 - b1) / dd) % 6) : mx === g1 ? 60 * ((b1 - r1) / dd + 2) : 60 * ((r1 - g1) / dd + 4); }
          return [(h + 360) % 360, dd ? dd / (1 - Math.abs(2 * l - 1)) : 0];
        };
        const [h0, s0] = hsl(m.normalizarHex(original.boton));
        const [h1] = hsl(r.boton);
        const dist = Math.min(Math.abs(h0 - h1), 360 - Math.abs(h0 - h1));
        if (s0 >= 0.25 && dist > 20) marca.push([d.id, modo, original.boton, r.boton]);
      }
    }
    check('M7 los 9 diseños en claro y en oscuro con contraste correcto', malos.length === 0, malos);
    check('M8 en los dos modos el botón conserva el tono de la marca', marca.length === 0, marca);
    check('M9 un diseño ya en su modo no cambia', JSON.stringify(m.coloresParaModo(m.coloresDe({ diseno: 'orbita' }), 'oscuro')) === JSON.stringify(m.coloresDe({ diseno: 'orbita' })));
    const propios = { fondo: '#F8F4F3', tarjetas: '#FFFFFF', texto: '#221417', enlaces: '#7A1F2B', boton: '#7A1F2B', detalle: '#7A1F2B' };
    const rg = m.resolverColores(m.coloresParaModo(propios, 'oscuro'));
    check('M10 los colores propios (granate) también pasan a oscuro', rg.modo === 'oscuro' && m.contraste(rg.texto, rg.fondo) >= 4.5 && m.contraste(rg.boton, rg.fondo) >= 3, rg);
  }
}

/* ------------------------------------- M · la empresa lo puede apagar */
{
  const w = await nuevaPagina({ empresaEquipo: { permitido: false } });
  const m = w.LAApariencia;
  if (typeof m.guardarPreferenciasEquipo === 'function') {
    m.aplicar({ diseno: 'claro' }, 'empresa');
    m.guardarPreferenciasEquipo({ modo: 'oscuro', letraGrande: true });
    check('M11 si la empresa lo apaga, el equipo se ve como la empresa', !html(w).hasAttribute('data-la-modo-equipo') && m.contraste(fondoVivo(w) || '#F6F8FC', '#000000') > m.contraste(fondoVivo(w) || '#F6F8FC', '#FFFFFF'));
    check('M12 la letra grande se respeta igual (es para leer mejor)', html(w).getAttribute('data-la-letra') === 'grande');
    w.__laEmpresaEquipo = { permitido: true };
    w.dispatchEvent(new w.Event('la:empresa-equipo'));
    await espera(5);
    check('M13 al volver a permitirlo, se pone lo del equipo sin recargar', html(w).getAttribute('data-la-modo-equipo') === 'oscuro');
  }
}

/* -------------------------------------- M · «Como el equipo» (sistema) */
{
  const w = await nuevaPagina({ oscuroSistema: true });
  const m = w.LAApariencia;
  if (typeof m.guardarPreferenciasEquipo === 'function') {
    m.aplicar({ diseno: 'claro' }, 'empresa');
    m.guardarPreferenciasEquipo({ modo: 'sistema' });
    check('M14 «Como el equipo» con el sistema en oscuro: oscuro', html(w).getAttribute('data-la-modo-equipo') === 'oscuro');
    w.__cambiarSistema(false);
    await espera(5);
    check('M15 si el sistema pasa a claro, se pone claro sin recargar', html(w).getAttribute('data-la-modo-equipo') !== 'oscuro' && m.contraste(fondoVivo(w) || '#F6F8FC', '#000000') > m.contraste(fondoVivo(w) || '#F6F8FC', '#FFFFFF'));
    m.aplicar({ diseno: 'orbita' }, 'empresa');
    check('M16 «Como el equipo» en claro pasa Órbita a claro', html(w).getAttribute('data-la-modo-equipo') === 'claro' && m.contraste(fondoVivo(w), '#000000') > m.contraste(fondoVivo(w), '#FFFFFF'), fondoVivo(w));
    m.aplicar({ diseno: 'claro' }, 'prueba');
    w.__cambiarSistema(true);
    await espera(5);
    check('M17 mientras se prueba un diseño, se ve tal cual (sin cambiar el modo)', !html(w).hasAttribute('data-la-modo-equipo'));
  }
}

/* ------------------------------------------------- M · letra grande */
{
  const w = await nuevaPagina();
  const m = w.LAApariencia;
  if (typeof m.guardarPreferenciasEquipo === 'function') {
    m.guardarPreferenciasEquipo({ letraGrande: true });
    check('M18 «Letra grande» marca la página', html(w).getAttribute('data-la-letra') === 'grande' && m.preferenciasEquipo().letraGrande === true && m.preferenciasEquipo().modo === 'empresa');
    m.guardarPreferenciasEquipo({ letraGrande: false });
    check('M19 y se puede quitar', !html(w).hasAttribute('data-la-letra'));
  }
}
check('M20 la hoja agranda todo el programa un 25 % con «Letra grande» (13 → 16 px)', /html\[data-la-letra="grande"\] #root\s*\{[^}]*zoom:\s*1\.25/.test(hoja));
{
  const w = await nuevaPagina({ conEditor: false, antes: (v) => v.localStorage.setItem('la:apariencia:equipo', JSON.stringify({ modo: 'oscuro', letraGrande: true })) });
  check('M21 al abrir el programa en este equipo, ya sale como se dejó', html(w).getAttribute('data-la-letra') === 'grande');
}

/* -------------------------------------------- P · ventana «Este equipo» */
{
  const w = await nuevaPagina();
  const m = w.LAApariencia;
  check('P1 hay una ventana «Este equipo»', typeof m.abrirEquipo === 'function');
  if (typeof m.abrirEquipo === 'function') {
    m.aplicar({ diseno: 'claro' }, 'empresa');
    const antes = w.document.activeElement;
    m.abrirEquipo(); await espera(5);
    const dlg = q(w, '[data-la-equipo]');
    check('P2 es un diálogo con título «Este equipo»', !!dlg && dlg.getAttribute('role') === 'dialog' && dlg.getAttribute('aria-modal') === 'true' && /Este equipo/.test(q(w, '#la-equipo-titulo')?.textContent || ''));
    const radios = qa(w, '[data-la-equipo] input[type="radio"][name="la-equipo-modo"]');
    const etiquetas = radios.map((r) => r.closest('label')?.textContent.trim());
    check('P3 cuatro opciones: Como la empresa, Claro, Oscuro, Como el equipo', JSON.stringify(etiquetas.map((t) => t && t.split('\n')[0].replace(/\s+.*$/, (x) => x))) && ['Como la empresa', 'Claro', 'Oscuro', 'Como el equipo'].every((t, i) => (etiquetas[i] || '').startsWith(t)), etiquetas);
    check('P4 marcada la que está puesta', radios[0]?.checked === true);
    const casilla = q(w, '[data-la-equipo] input[type="checkbox"][data-la-equipo-letra]');
    check('P5 casilla «Letra grande»', !!casilla && /Letra grande/.test(casilla.closest('label')?.textContent || ''));
    if (radios[2]) {
      radios[2].checked = true; radios[2].dispatchEvent(new w.Event('change', { bubbles: true })); await espera(5);
      check('P6 elegir «Oscuro» se pone al momento y se guarda en el equipo', html(w).getAttribute('data-la-modo-equipo') === 'oscuro' && JSON.parse(w.localStorage.getItem('la:apariencia:equipo')).modo === 'oscuro');
    }
    if (casilla) {
      casilla.checked = true; casilla.dispatchEvent(new w.Event('change', { bubbles: true })); await espera(5);
      check('P7 marcar «Letra grande» se pone al momento', html(w).getAttribute('data-la-letra') === 'grande');
    }
    check('P8 dice que solo cambia este equipo', /Solo cambia este equipo/.test(dlg?.textContent || ''));
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    q(w, '[data-la-equipo]')?.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await espera(5);
    check('P9 Escape la cierra', !q(w, '[data-la-equipo]'));
  }
}
{
  const w = await nuevaPagina({ empresaEquipo: { permitido: false } });
  if (typeof w.LAApariencia.abrirEquipo === 'function') {
    w.LAApariencia.abrirEquipo(); await espera(5);
    const radios = qa(w, '[data-la-equipo] input[type="radio"]');
    check('P10 si la empresa lo apaga, las opciones de color no se pueden tocar y lo dice', radios.length === 4 && radios.every((r) => r.disabled) && /La empresa ha elegido que todos los equipos se vean igual/.test(q(w, '[data-la-equipo]')?.textContent || ''));
    check('P11 la letra grande sí se puede elegir', q(w, '[data-la-equipo-letra]')?.disabled === false);
  }
}

/* ----------------------------------- A · en «Apariencia de la empresa» */
{
  const llamadas = [];
  const w = await nuevaPagina({ empresaEquipo: { permitido: true, guardar: async (v) => { llamadas.push(v); return { ok: true }; } } });
  await w.LAApariencia.abrirEditor(); await espera(20);
  const casilla = q(w, '[data-la-ed-bloque="equipo"] input[type="checkbox"]');
  check('A1 la ventana de la empresa tiene «Cada equipo puede elegir claro u oscuro»', !!casilla && casilla.checked === true && /Cada equipo puede elegir claro u oscuro/.test(casilla.closest('label')?.textContent || ''));
  if (casilla) {
    casilla.checked = false; casilla.dispatchEvent(new w.Event('change', { bubbles: true })); await espera(5);
    check('A2 al quitarla se guarda en la ficha de empresa', JSON.stringify(llamadas) === '[false]', llamadas);
  }
}

/* ---------------------------------------------- S · marco y programa */
check('S1 el marco ofrece «Este equipo» en el menú de la cuenta', /texto: "Este equipo"/.test(shellJs) && /abrirEquipo\(\)/.test(shellJs));
for (const [n, t] of [['fuente', fuente], ['espejo', espejo]]) {
  check(`S2 [${n}] el programa da a la apariencia el permiso de la empresa (ficha de empresa)`,
    /window\.__laEmpresaEquipo = \{/.test(t) && /permitido: empresaDelLocalActivo\.aparienciaPorEquipo !== false/.test(t) && /aparienciaPorEquipo: valor === true/.test(t) && /new Event\("la:empresa-equipo"\)/.test(t));
  check(`S3 [${n}] el menú «Más» de Órbita tiene «Este equipo»`, /\{ id: "equipo", label: "Este equipo"/.test(t));
}

console.log(`\nAP4C_MODO_EQUIPO=${fallos ? `FALLA (${fallos})` : 'OK'}`);
process.exit(fallos ? 1 : 0);
