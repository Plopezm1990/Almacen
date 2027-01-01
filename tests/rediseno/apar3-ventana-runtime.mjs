// APAR-3 (auditoría de «Apariencia de la empresa», entrega 3): ventana nueva.
//
// Decisión del propietario: se mantienen los 9 diseños y los seis colores. La ventana se
// ordena, se lee bien y no pierde nada. Problemas que vigila
// (docs/auditoria-apariencia-empresa/02_PROBLEMAS_Y_MEJORAS.md):
//  A07  la vista previa era un dibujo, sin el nombre del negocio, y pintaba negro un botón verde;
//  A09  con el teclado, cada elección devolvía al principio y el selector de color desaparecía;
//  A10  cerrar, pulsar fuera o Escape perdían los cambios sin preguntar; el choque obligaba a
//       empezar de cero;
//  A11  (reducido) las paletas eran solo un nombre, sin enseñar el color;
//  A16  textos sin tildes y con palabras técnicas;
//  A17  en el móvil la vista previa quedaba al final;
//  A27  letra de 11 px;
//  A30  las paletas guardadas no se podían borrar;
//  A08  la opción no estaba en el menú ni en el buscador;
//  A26  la prueba no dejaba guardar y se perdía al recargar;
//  A29  al cambiar de diseño podían verse dos menús;
//  A20  Ascua y Pase enseñaban códigos internos en vez de nombres.
//
// Usa el motor, la ventana y el marco reales (la-apariencia.js, la-apariencia-editor.js y
// la-orbita-shell.js) en jsdom. Del menú de fuente.js prueba la función que lo arma.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/apar3-ventana-runtime.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../helpers/ap3a-formatos-global.mjs'; // 3A: funciones comunes de nombres, dinero, fechas y plurales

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

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 600)) : ''}`);
}
const espera = (ms = 0) => new Promise((r) => setTimeout(r, ms));

function nuevaPagina({ empresa = 'empresa-prueba', nombre = 'Café Demo' } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', { url: 'https://preview.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  if (empresa) w.__empresaActivaIdParaContexto = empresa;
  if (nombre) w.__empresaActivaNombreParaApariencia = nombre;
  // El almacén del equipo que el programa da a las capas (modo «solo en este equipo»).
  const datos = new Map();
  w.storage = { async get(k) { return datos.has(k) ? { value: datos.get(k) } : null; }, async set(k, v) { datos.set(k, v); return { value: v }; } };
  w.eval(motorJs);
  w.eval(editorJs);
  return w;
}
async function abrir(w) { await w.LAApariencia.abrirEditor(); await espera(20); }
const q = (w, s) => w.document.querySelector(s);
const qa = (w, s) => [...w.document.querySelectorAll(s)];
const bloque = (w, id) => q(w, `[data-la-ed-bloque="${id}"]`);
const opcion = (w, bloqueId, id) => bloque(w, bloqueId)?.querySelector(`.la-ed-opcion[data-la-ed-id="${id}"]`);
const accion = (w, id) => q(w, `[data-la-ed-accion="${id}"]`);
const abierta = (w) => !!q(w, '.la-ed');
const textoVentana = (w) => (q(w, '.la-ed')?.textContent || '').replace(/\s+/g, ' ');
const pregunta = (w) => q(w, '[data-la-ed-pregunta]');
const botonPorTexto = (w, raiz, texto) => [...(raiz || w.document).querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const rgb = (hex) => `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;

/* ------------------------------------------------------------------ A09 */
{
  const w = nuevaPagina();
  await abrir(w);
  const pulso = opcion(w, 'estilo', 'pulso');
  check('A09a cada diseño es una opción con su identificador', !!pulso && qa(w, '[data-la-ed-bloque="estilo"] .la-ed-opcion').length === 9);
  if (pulso) {
    pulso.focus();
    pulso.click();
    await espera();
    check('A09b tras elegir con el teclado, el foco sigue en la misma opción (no se redibuja)', w.document.activeElement === pulso && pulso.isConnected);
    check('A09c y queda marcada', pulso.getAttribute('aria-pressed') === 'true');
  }
  const selector = q(w, '#la-ed-boton')?.closest('.la-ed-campo')?.querySelector('input[type="color"]');
  if (selector) {
    selector.focus();
    selector.value = '#aa0000';
    selector.dispatchEvent(new w.Event('input', { bubbles: true }));
    await espera();
    check('A09d al mover el color, el selector sigue en la página y con el foco', selector.isConnected && w.document.activeElement === selector);
    check('A09e el campo de texto enseña el color nuevo', q(w, '#la-ed-boton')?.value.toUpperCase() === '#AA0000');
  } else check('A09d hay selector de color del botón', false);
  const texto = q(w, '#la-ed-texto');
  if (texto) {
    texto.focus();
    texto.value = '#101010';
    texto.dispatchEvent(new w.Event('change', { bubbles: true }));
    await espera();
    check('A09f al escribir un color, el campo sigue en la página y con el foco', texto.isConnected && w.document.activeElement === texto);
  }
}

/* ------------------------------------------------------------------ A10 */
{
  const w = nuevaPagina();
  await abrir(w);
  accion(w, 'cerrar')?.click();
  await espera();
  check('A10a sin cambios, «Cerrar» cierra sin preguntar', !abierta(w));

  await abrir(w);
  opcion(w, 'estilo', 'claro')?.click();
  await espera();
  accion(w, 'cerrar')?.click();
  await espera();
  const p = pregunta(w);
  check('A10b con cambios, «Cerrar» pregunta y no cierra', abierta(w) && !!p && /Tienes cambios sin guardar/.test(p?.textContent || ''));
  check('A10c la pregunta ofrece «Seguir aquí» y «Salir sin guardar»', !!(p && botonPorTexto(w, p, 'Seguir aquí') && botonPorTexto(w, p, 'Salir sin guardar')));
  if (p) botonPorTexto(w, p, 'Seguir aquí')?.click();
  await espera();
  check('A10d «Seguir aquí» vuelve a la ventana con lo elegido', abierta(w) && !pregunta(w) && opcion(w, 'estilo', 'claro')?.getAttribute('aria-pressed') === 'true');

  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await espera();
  check('A10e Escape con cambios también pregunta', abierta(w) && !!pregunta(w));
  if (pregunta(w)) botonPorTexto(w, pregunta(w), 'Seguir aquí')?.click();
  await espera();

  const fondo = q(w, '.la-ed-fondo');
  fondo?.dispatchEvent(new w.MouseEvent('mousedown', { bubbles: true }));
  await espera();
  check('A10f pulsar fuera no cierra la ventana', abierta(w));

  accion(w, 'cerrar')?.click();
  await espera();
  if (pregunta(w)) botonPorTexto(w, pregunta(w), 'Salir sin guardar')?.click();
  await espera();
  check('A10g «Salir sin guardar» cierra', !abierta(w));
}
{
  // Choque: otra persona guarda mientras la ventana está abierta.
  const w = nuevaPagina();
  const M = w.LAApariencia;
  await abrir(w);
  await M.guardarEmpresa({ diseno: 'claro' }, null);
  opcion(w, 'estilo', 'patio')?.click();
  await espera();
  accion(w, 'aplicar')?.click();
  await espera(30);
  const t = textoVentana(w);
  check('A10h en el choque, la ventana dice que otra persona guardó y que los cambios siguen ahí', /Otra persona cambió la apariencia/.test(t) && /Tus cambios siguen aquí/.test(t), t.slice(0, 300));
  check('A10i y no se pierde lo elegido', opcion(w, 'estilo', 'patio')?.getAttribute('aria-pressed') === 'true');
  const mios = botonPorTexto(w, q(w, '.la-ed'), 'Usar los míos');
  check('A10j ofrece «Usar los míos»', !!mios);
  mios?.click();
  await espera(30);
  const leido = await M.leerEmpresa();
  check('A10k «Usar los míos» guarda lo elegido sin volver a elegir', leido?.diseno === 'patio', leido);
}

/* ------------------------------------------------------------------ A16 */
{
  const w = nuevaPagina();
  const M = w.LAApariencia;
  M.guardarEnBiblioteca('Mía', M.coloresDe({ diseno: 'claro' }));
  await abrir(w);
  const t = textoVentana(w);
  const PROHIBIDAS = [/Disenno/, /Tamanno/, /\bBoton\b/, /\bMovil\b/, /\bHEX\b/i, /codigos/, /revisi[oó]n \d/i, /contrato/i, /desplegad/i, /\bsuite\b/i, /Cafe tostado/, /Azul y ambar/, /combinacion\(es\)/, /\bQuien puede\b/, /\bAdemas\b/, /\bOrbita\b/, /\bCalido\b/, /\bclasica\b/, /\banalitico\b/];
  const encontradas = PROHIBIDAS.filter((r) => r.test(t)).map(String);
  check('A16a la ventana no usa palabras técnicas ni palabras sin tilde', encontradas.length === 0, encontradas);
  const nombres = [...M.DISENOS.map((d) => d.nombre + ' ' + d.resumen), ...M.PALETAS.map((p) => p.nombre), ...M.CAMPOS.map((c) => c.etiqueta)].join(' | ');
  const enMotor = PROHIBIDAS.filter((r) => r.test(nombres)).map(String);
  check('A16b los nombres de diseños, paletas y colores llevan sus tildes', enMotor.length === 0, enMotor);
  for (const [id, texto] of [['estilo', 'Estilo'], ['paleta', 'Color de tu marca']]) {
    check(`A16c el bloque «${texto}» se llama así`, bloque(w, id)?.querySelector('h3')?.textContent.includes(texto), bloque(w, id)?.querySelector('h3')?.textContent);
  }
  check('A16d botones: «Probar en el programa» y «Usar en toda la empresa»', accion(w, 'probar')?.textContent === 'Probar en el programa' && accion(w, 'aplicar')?.textContent === 'Usar en toda la empresa');
  opcion(w, 'estilo', 'claro')?.click();
  await espera();
  accion(w, 'aplicar')?.click();
  await espera(30);
  const msg = textoVentana(w);
  check('A16e sin servidor dice «Guardado solo en este equipo…» sin palabras técnicas', /Guardado solo en este equipo/.test(msg) && !/contrato|revisi/i.test(msg), msg.slice(0, 300));
}

/* ------------------------------------------------------------------ A27 */
{
  const w = nuevaPagina();
  await abrir(w);
  const css = q(w, '#la-ed-estilos')?.textContent || '';
  const tam = [...css.matchAll(/font-size:\s*([\d.]+)px/g), ...css.matchAll(/font:\s*(?:\d{3}\s+)?([\d.]+)px/g)].map((m) => Number(m[1]));
  const pequenos = tam.filter((n) => n < 13);
  check('A27 ningún texto de la ventana baja de 13 px', tam.length > 0 && pequenos.length === 0, pequenos);
}

/* ------------------------------------------------------------- A11 y A30 */
{
  const w = nuevaPagina();
  const M = w.LAApariencia;
  M.guardarEnBiblioteca('Mía', M.coloresDe({ diseno: 'claro' }));
  await abrir(w);
  const granada = opcion(w, 'paleta', 'granada');
  const muestras = granada ? [...granada.querySelectorAll('.la-ed-muestra > span')].map((s) => s.style.backgroundColor) : [];
  const esperados = ['fondo', 'tarjetas', 'texto', 'enlaces', 'boton', 'detalle'].map((k) => rgb(M.coloresDePaleta('granada')[k]));
  check('A11a cada paleta enseña sus seis colores', JSON.stringify(muestras) === JSON.stringify(esperados), { muestras, esperados });
  const originales = opcion(w, 'paleta', 'originales');
  check('A11b «Colores originales» enseña los del diseño elegido', !!originales && originales.querySelectorAll('.la-ed-muestra > span').length === 6);
  const borrar = q(w, '[data-la-ed-borrar-paleta="Mía"]');
  check('A30a una paleta guardada se puede borrar', !!borrar && /Borrar/.test(borrar.getAttribute('aria-label') || ''));
  borrar?.click();
  await espera();
  check('A30b al borrarla desaparece de la ventana y del equipo', !q(w, '[data-la-ed-borrar-paleta="Mía"]') && M.leerBiblioteca().length === 0);
}

/* ------------------------------------------------------------- A07 y A17 */
{
  const w = nuevaPagina();
  const M = w.LAApariencia;
  await abrir(w);
  const pestanas = qa(w, '[data-la-ed-bloque="previa"] [role="tab"]').map((b) => b.textContent.trim());
  check('A07a la vista previa tiene Inicio, Caja y Ticket', JSON.stringify(pestanas) === JSON.stringify(['Inicio', 'Caja', 'Ticket']), pestanas);
  check('A07b enseña el nombre del negocio', /Café Demo/.test(q(w, '.la-ed-previa')?.textContent || ''));
  opcion(w, 'estilo', 'oliva')?.click();
  await espera();
  const caja = qa(w, '[data-la-ed-bloque="previa"] [role="tab"]').find((b) => b.textContent.trim() === 'Caja');
  caja?.focus();
  caja?.click();
  await espera();
  const cobrar = [...w.document.querySelectorAll('.la-ed-previa [data-la-ed-previa-boton]')].find((b) => /Cobrar/.test(b.textContent));
  const c = M.resolverColores(M.coloresDe({ diseno: 'oliva' }));
  check('A07c en Caja, «Cobrar» lleva el color de botón que usará el programa', !!cobrar && cobrar.style.backgroundColor === rgb(c.boton), { pintado: cobrar?.style.backgroundColor, esperado: rgb(c.boton) });
  check('A07d la pestaña elegida mantiene el foco', w.document.activeElement === caja && caja?.getAttribute('aria-selected') === 'true');
  check('A07e la vista previa no escribe «#123B2D» a la vista de la regla que lo pintaba de negro', !/#123B2D/i.test(q(w, '.la-ed-previa')?.innerHTML || ''));
  const regla = hoja.match(/([^{}]*)\[style\*="#123B2D"\][^{]*\{/);
  check('A07f la regla que cambia #123B2D no se aplica dentro de la vista previa', /:not\(\.la-ed-previa \*\)/.test(regla?.[0] || ''), regla?.[0]);
  const ticket = qa(w, '[data-la-ed-bloque="previa"] [role="tab"]').find((b) => b.textContent.trim() === 'Ticket');
  ticket?.click();
  await espera();
  check('A07g el ticket enseña el nombre del negocio y el total', /Café Demo/.test(q(w, '.la-ed-previa')?.textContent || '') && /Total/.test(q(w, '.la-ed-previa')?.textContent || ''));
  const css = q(w, '#la-ed-estilos')?.textContent || '';
  const movil = css.match(/@media\s*\(max-width:\s*860px\)\s*\{([\s\S]*?)\}\s*\}/)?.[1] || '';
  check('A17b en pantalla estrecha las columnas no se encogen (la vista previa quedaba en 21 px)', /\.la-ed \.la-ed-col\{[^}]*flex-shrink:0/.test(movil), movil.slice(0, 300));
  check('A17 en pantalla estrecha la vista previa va arriba, fija y de 120 px (AP-4B)', /\.la-ed-col-previa\{[^}]*position:sticky/.test(movil) && /\.la-ed-col-previa\{[^}]*order:-1/.test(movil) && /\.la-ed-col-previa\{[^}]*max-height:120px/.test(movil), movil.slice(0, 400));
}

/* ------------------------------------------------------------------ A26 */
{
  const w = nuevaPagina();
  const M = w.LAApariencia;
  M.iniciarPrueba({ diseno: 'patio' });
  await espera();
  const barra = () => q(w, '.la-apariencia-aviso');
  const botones = () => qa(w, '.la-apariencia-aviso button').map((b) => b.textContent.trim());
  check('A26a la barra de prueba dice «Estás probando» y ofrece «Usar en toda la empresa» y «Salir»', /Estás probando/.test(barra()?.textContent || '') && botones().includes('Usar en toda la empresa') && botones().includes('Salir'), { texto: barra()?.textContent, botones: botones() });
  w.dispatchEvent(new w.Event('pagehide'));
  const guardada = Object.keys(w.sessionStorage).some((k) => k.indexOf('la:apariencia:prueba') === 0);
  check('A26b al recargar la página la prueba no se borra', guardada);
  await M.resolver();
  check('A26c tras recargar sigue la prueba', M.enPrueba() && M.estado().diseno === 'patio', M.estado());
  qa(w, '.la-apariencia-aviso button').find((b) => b.textContent.trim() === 'Usar en toda la empresa')?.click();
  await espera(30);
  const guardado = await M.leerEmpresa();
  check('A26d «Usar en toda la empresa» guarda lo que se prueba y quita la barra', guardado?.diseno === 'patio' && !M.enPrueba() && !barra(), { guardado, prueba: M.enPrueba(), barra: Boolean(barra()) });
  const bloquesAviso = [...hoja.matchAll(/\.la-apariencia-aviso \{([^}]*)\}/g)].map((m) => m[1]);
  check('A26e en el móvil la barra es de una línea', bloquesAviso.length > 0 && bloquesAviso.every((b) => !/flex-wrap:\s*wrap/.test(b)) && !/\.la-apariencia-aviso span \{[^}]*100%/.test(hoja), bloquesAviso);
}

/* -------------------- A26: la prueba aguanta el arranque tras una recarga */
{
  const w = nuevaPagina();
  const M = w.LAApariencia;
  M.iniciarPrueba({ diseno: 'patio' });
  // Al recargar, el programa arranca sin empresa y la pone después.
  w.__empresaActivaIdParaContexto = null;
  await espera(1700);
  w.__empresaActivaIdParaContexto = 'empresa-prueba';
  await espera(1700);
  check('A26f al arrancar tras recargar (sin empresa y luego la empresa) la prueba sigue', M.enPrueba() && M.estado().diseno === 'patio', M.estado());
  // Cambiar de verdad a otra empresa sí quita la prueba.
  w.__empresaActivaIdParaContexto = 'otra-empresa';
  await espera(1700);
  w.__empresaActivaIdParaContexto = 'empresa-prueba';
  await espera(1700);
  check('A26g al cambiar a otra empresa la prueba se quita', !M.enPrueba(), M.estado());
}

/* ------------------------------------------------------- A08 y A29: marco */
const shellJs = leer('la-orbita-shell.js');
function paginaConMarco(interior) {
  const dom = new JSDOM(`<!doctype html><html><head></head><body><div id="root"><div class="w-full min-h-[700px]" data-la-contenedor="orbita">${interior}<main></main></div></div></body></html>`, { url: 'https://preview.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.__empresaActivaIdParaContexto = 'empresa-prueba';
  const datos = new Map();
  w.storage = { async get(k) { return datos.has(k) ? { value: datos.get(k) } : null; }, async set(k, v) { datos.set(k, v); return { value: v }; } };
  if (w.HTMLDialogElement && !w.HTMLDialogElement.prototype.showModal) {
    w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new w.Event('close')); };
  }
  w.eval(motorJs);
  w.eval(editorJs);
  w.__aperturas = 0;
  const abrir = w.LAApariencia.abrirEditor;
  w.LAApariencia.abrirEditor = function () { w.__aperturas++; return abrir.apply(this, arguments); };
  w.eval(shellJs);
  return w;
}
const sinTildes = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
{
  const w = paginaConMarco('<aside><div></div><div><button type="button">Productos</button><button type="button">Caja</button></div></aside>');
  await espera(30);
  const encontradas = [];
  for (const palabra of ['apariencia', 'colores', 'logo', 'imagen', 'tema', 'diseño', 'marca']) {
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    await espera();
    const input = q(w, '.la-orbita-search-input');
    if (!input) break;
    input.value = palabra;
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
    const opciones = qa(w, '.la-orbita-search-option').filter((o) => /Apariencia de la empresa/.test(o.textContent));
    if (opciones.length === 1) encontradas.push(palabra);
    q(w, '.la-orbita-search-dialog')?.close();
    await espera();
  }
  check('A08a el buscador lleva a «Apariencia de la empresa» con las siete palabras', encontradas.length === 7, encontradas);
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
  await espera();
  const input = q(w, '.la-orbita-search-input');
  if (input) { input.value = 'diseno'; input.dispatchEvent(new w.Event('input', { bubbles: true })); }
  const opcion = qa(w, '.la-orbita-search-option').find((o) => /Apariencia de la empresa/.test(o.textContent));
  check('A08b busca igual con o sin tilde', Boolean(opcion));
  opcion?.click();
  await espera(30);
  check('A08c elegirla abre la ventana', w.__aperturas === 1 && Boolean(q(w, '.la-ed')), w.__aperturas);
}
{
  const fuente = leer('fuente.js');
  const desde = fuente.indexOf('const AREAS_ORBITA = [');
  const hasta = fuente.indexOf('function resolverUbicacionOrbita(');
  let modelo = null;
  try {
    const crear = new Function('window', 'Cog', fuente.slice(desde, hasta) + '\nreturn crearModeloEspaciosOrbita;')({ LAApariencia: { abrirEditor() {} } }, function Cog() {});
    modelo = crear([{ items: [{ id: 'dashboard', label: 'Inicio' }, { id: 'configuracion', label: 'Configuración' }, { id: 'locales', label: 'Locales' }] }]);
  } catch (error) { modelo = { error: String(error) }; }
  const organizacion = modelo?.todosLosModulos?.find((m) => m.id === 'organizacion');
  const pantalla = organizacion?.pantallas?.find((p) => p.id === 'apariencia_empresa');
  check('A08d el menú Organización tiene «Apariencia de la empresa»', pantalla?.label === 'Apariencia de la empresa' && pantalla?.accion === 'apariencia', organizacion?.pantallas?.map((p) => p.id) || modelo);
  const palabras = sinTildes(pantalla?.palabras || '');
  check('A08e esa entrada lleva las siete palabras para el buscador', ['apariencia', 'colores', 'logo', 'imagen', 'tema', 'diseno', 'marca'].every((p) => palabras.includes(p)), pantalla?.palabras);
  check('A08f al elegirla en el menú (ordenador y móvil) se abre la ventana', (fuente.match(/pantalla\.accion === "apariencia"/g) || []).length >= 2);
  check('A08g la lista para el buscador pasa las palabras', /listar: \(\) => modelo\.todosLosModulos\.flatMap\(\(item\) => item\.pantallas\.map\(\(pantalla\) => \(\{[^}]*palabras: pantalla\.palabras/.test(fuente));
  check('A07h el programa da a la ventana el nombre del negocio', /window\.__empresaActivaNombreParaApariencia = /.test(fuente));
  const pase = leer('la-pase-panel.js');
  check('A20a Ascua y Pase no enseñan los códigos de empresa y local', !/texto: \(p\.empresaId \|\|/.test(pase) && /p\.localNombre/.test(pase) && /p\.empresaNombre/.test(pase));
  check('A20b el programa pasa a Ascua y Pase los nombres', /window\.__laPuenteRediseno = \{[\s\S]{0,700}empresaNombre: [\s\S]{0,400}localNombre: /.test(fuente));
}
{
  const claro = '<div class="la-claro-cabecera"><span class="la-claro-marca">Marca</span><div class="la-claro-area"><button type="button">Servicio</button><div class="la-claro-destinos"><button type="button">Caja</button></div></div></div>';
  const w = paginaConMarco(claro);
  await espera(30);
  const marco = q(w, '[data-la-contenedor]');
  const menus = () => qa(w, '[data-la-contenedor] > aside').length;
  check('A29a en Claro hay un menú', menus() === 1, menus());
  marco.querySelector('.la-claro-cabecera').remove();
  const aside = w.document.createElement('aside');
  aside.innerHTML = '<div></div><div><button type="button">Caja</button></div>';
  marco.insertBefore(aside, marco.querySelector('main'));
  await espera(60);
  check('A29b al pasar a otro diseño sigue habiendo un solo menú', menus() === 1, menus());
}

console.log(fallos ? `APAR3_VENTANA_RUNTIME=FAIL (${fallos})` : 'Todo correcto.\nAPAR3_VENTANA_RUNTIME=PASS');
process.exit(fallos ? 1 : 0);
