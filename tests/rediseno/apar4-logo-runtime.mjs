// APAR-4 (auditoría de «Apariencia de la empresa», entrega 4): el logo, donde importa.
//
// Problemas que vigila (docs/auditoria-apariencia-empresa/02_PROBLEMAS_Y_MEJORAS.md):
//  A12  el logo del negocio no salía en el menú ni en el ticket y se subía en otro sitio;
//  A13  el PDF de inventario estiraba cualquier logo a una medida fija;
//  A24  un logo blanco no se vería en el papel y nadie avisaba;
//  A25  los documentos salían siempre con el verde y oro de L&A.
//
// El ticket es un documento fiscal: el QR tributario no se mueve ni se achica. La prueba
// guarda la huella de la pieza que lo dibuja y la regla de 35 mm.
//
// Usa el motor, la ventana y el marco reales (la-apariencia.js, la-apariencia-editor.js y
// la-orbita-shell.js) en jsdom. De fuente.js prueba las funciones nuevas y lo que pinta el
// ticket, el PDF y los informes.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/apar4-logo-runtime.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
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
const fuente = leer('fuente.js');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 600)) : ''}`);
}
const espera = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const trozo = (desde, hasta) => {
  const a = fuente.indexOf(desde);
  if (a < 0) return '';
  const b = hasta ? fuente.indexOf(hasta, a + desde.length) : -1;
  return fuente.slice(a, b < 0 ? a + 20000 : b);
};
const AVISO_BLANCO = 'Tu logo es blanco. En el ticket no se vería: sube también una versión oscura.';

function dom(html = '<div id="root"></div>') {
  const d = new JSDOM(`<!doctype html><html><head></head><body>${html}</body></html>`, { url: 'https://preview.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = d.window;
  w.__empresaActivaIdParaContexto = 'empresa-prueba';
  w.__empresaActivaNombreParaApariencia = 'Café Demo';
  const datos = new Map();
  w.storage = { async get(k) { return datos.has(k) ? { value: datos.get(k) } : null; }, async set(k, v) { datos.set(k, v); return { value: v }; } };
  return w;
}

/* ------------------------------------------------------- A13: proporción */
{
  const w = dom();
  w.eval(motorJs);
  const M = w.LAApariencia;
  const encajar = typeof M.encajarLogo === 'function' ? M.encajarLogo : null;
  check('A13a el motor sabe encajar un logo en una caja', !!encajar);
  const casos = [['cuadrado 1:1', 512, 512], ['apaisado 4:1', 512, 128], ['alto 1:3', 128, 384]];
  for (const [nombre, an, al] of casos) {
    const r = encajar ? encajar(an, al, 103, 44) : null;
    const ok = !!r && r.ancho <= 103.001 && r.alto <= 44.001
      && Math.abs(r.ancho / r.alto - an / al) / (an / al) < 0.01
      && (Math.abs(r.ancho - 103) < 0.01 || Math.abs(r.alto - 44) < 0.01);
    check(`A13b logo ${nombre}: cabe en 103 × 44 y conserva su forma`, ok, r);
  }
  check('A13c sin medidas válidas no se dibuja (no se deforma)', !!encajar && encajar(0, 100, 103, 44) === null && encajar(NaN, 10, 103, 44) === null);
  const pdf = trozo('function generarPdfConteo(', 'autoTable(doc');
  check('A13d el PDF de inventario mide el logo y lo encaja', /getImageProperties\(/.test(pdf) && /encajarLogo/.test(pdf) && !/516 \/ 220/.test(pdf), pdf.slice(0, 900));
}

/* ------------------------------------------------- A25: color en el papel */
{
  const w = dom();
  w.eval(motorJs);
  const M = w.LAApariencia;
  const papel = typeof M.colorParaPapel === 'function' ? M.colorParaPapel : null;
  check('A25a el motor da el color del negocio para el papel', !!papel);
  check('A25b sin apariencia elegida no hay color de papel (se usa el de siempre)', !!papel && papel() === null && !w.document.documentElement.style.getPropertyValue('--la-color-papel'));
  M.aplicar({ diseno: 'orbita' }, 'empresa');
  const esperado = M.ajustarContraste(M.coloresDe({ diseno: 'orbita' }).boton, '#FFFFFF', 4.5);
  const c1 = papel ? papel() : null;
  check('A25c es el color del botón, oscurecido lo justo para leerse sobre blanco', !!c1 && c1.toUpperCase() === esperado.toUpperCase() && M.contraste(c1, '#FFFFFF') >= 4.5, { c1, esperado });
  check('A25d el motor deja ese color en --la-color-papel para los informes impresos',
    (w.document.documentElement.style.getPropertyValue('--la-color-papel') || '').trim().toUpperCase() === esperado.toUpperCase());
  M.aplicar({ diseno: 'patio' }, 'empresa');
  const patio = papel ? papel() : null;
  M.iniciarPrueba({ diseno: 'pulso' });
  check('A25e mientras se prueba otra apariencia, el papel sigue con la de la empresa',
    !!patio && papel() === patio && (w.document.documentElement.style.getPropertyValue('--la-color-papel') || '').trim().toUpperCase() === patio.toUpperCase(), { patio, ahora: papel && papel() });
  M.salirPrueba();

  const pdf = trozo('function generarPdfConteo(', 'didDrawPage');
  check('A25f el PDF de inventario lleva cabecera blanca: sin el rectángulo verde de L&A', !/doc\.rect\(0, 0, anchoPagina, 92, "F"\)/.test(pdf) && !/setFillColor\(\.\.\.MARCA_VERDE\)/.test(pdf), pdf.slice(0, 600));
  check('A25g el PDF usa el color del negocio para la línea y la cabecera de la tabla', /colorParaPapel/.test(pdf) && /headStyles: \{ fillColor: colorPapel/.test(pdf));
  const informes = [...fuente.matchAll(/hidden print:flex items-end justify-between mb-4 pb-3", style: \{ borderBottom: "([^"]+)" \}/g)].map((m) => m[1]);
  check('A25h los informes impresos (Reportes y Resultados) usan el color del negocio en su línea', informes.length === 2 && informes.every((b) => /var\(--la-color-papel, #9C7A34\)/.test(b)), informes);
  check('A25i al imprimir, el color de acento es el del negocio', /--c-accent: var\(--la-color-papel, #8C6D2A\) !important;/.test(fuente));
}

/* ------------------------------------------------------ A24: logo blanco */
{
  const w = dom();
  w.eval(motorJs);
  const M = w.LAApariencia;
  const esClaro = typeof M.esLogoClaro === 'function' ? M.esLogoClaro : null;
  check('A24a el motor sabe si un logo es blanco', !!esClaro);
  // Imagen de 10 × 10: el dibujo es un cuadrado de 4 × 4 en el centro.
  function imagen(dibujo, fondo) {
    const d = new Uint8ClampedArray(10 * 10 * 4);
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) {
      const i = (y * 10 + x) * 4;
      const c = x >= 3 && x < 7 && y >= 3 && y < 7 ? dibujo : fondo;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3];
    }
    return d;
  }
  const t = esClaro || (() => null);
  check('A24b logo blanco con fondo transparente: es blanco', t(imagen([255, 255, 255, 255], [0, 0, 0, 0])) === true);
  check('A24c logo gris muy claro con fondo transparente: es blanco', t(imagen([238, 238, 238, 255], [0, 0, 0, 0])) === true);
  check('A24d logo oscuro con fondo transparente: no', t(imagen([20, 40, 30, 255], [0, 0, 0, 0])) === false);
  check('A24e letras blancas sobre un recuadro de color: no', t(imagen([255, 255, 255, 255], [180, 30, 40, 255])) === false);
  check('A24f imagen vacía: no', t(imagen([0, 0, 0, 0], [0, 0, 0, 0])) === false);
  check('A24g la ventana y la ficha de empresa dicen lo mismo', editorJs.includes(AVISO_BLANCO) && fuente.includes(AVISO_BLANCO));
  const ficha = trozo('function FichaEmpresaBasica(', 'function tipoIdentificadorFiscalPM18') + trozo('function FichaEmpresaBasica(', 'function GestorEmpresas(');
  check('A24h la ficha de empresa deja subir una versión para el papel', /logoPapel/.test(ficha) && /Versión del logo para el papel/.test(ficha), ficha.slice(0, 300));
}

/* --------------------------------------------- A12: el logo en la ventana */
function puente({ logo = '', logoPapel = '', logoClaro = false } = {}) {
  const p = {
    actual: { logo, logoPapel, logoClaro },
    guardados: [],
    leer() { return Object.assign({}, this.actual); },
    async preparar(archivo) { return { logo: 'data:image/png;base64,' + archivo.name, claro: /blanco/.test(archivo.name) }; },
    async guardar(datos) { this.guardados.push(datos); this.actual = Object.assign({}, this.actual, datos); return { ok: true }; }
  };
  return p;
}
function paginaVentana(conPuente) {
  const w = dom();
  if (conPuente) w.__laLogoEmpresa = conPuente;
  w.eval(motorJs);
  w.eval(editorJs);
  return w;
}
const q = (w, s) => w.document.querySelector(s);
const qa = (w, s) => [...w.document.querySelectorAll(s)];
const bloque = (w, id) => q(w, `[data-la-ed-bloque="${id}"]`);
async function elegirArchivo(w, input, nombre) {
  Object.defineProperty(input, 'files', { configurable: true, value: [{ name: nombre, type: 'image/png', size: 1000 }] });
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  await espera(10);
}
{
  const p = puente({ logo: 'data:image/png;base64,ACTUAL' });
  const w = paginaVentana(p);
  await w.LAApariencia.abrirEditor(); await espera(20);
  const izq = q(w, '.la-ed-col');
  const titulos = qa(w, '.la-ed-col:not(.la-ed-col-previa) > .la-ed-bloque > h3').map((h) => h.textContent);
  check('A12a el logo es el paso 1 de la ventana', izq?.firstElementChild?.getAttribute('data-la-ed-bloque') === 'logo' && titulos.slice(0, 4).join(' | ') === '1. Logo | 2. Estilo | 3. Color de tu marca | 4. Ajustar cada color', titulos);
  const img = bloque(w, 'logo')?.querySelector('img[data-la-ed-logo-actual]');
  check('A12b enseña el logo que tiene la ficha de empresa', img?.getAttribute('src') === 'data:image/png;base64,ACTUAL');
  const aplicar = q(w, '[data-la-ed-accion="aplicar"]');
  check('A12c sin cambios, «Usar en toda la empresa» sigue apagado', aplicar?.disabled === true);
  const subir = bloque(w, 'logo')?.querySelector('input[type="file"][data-la-ed-logo="principal"]');
  check('A12d hay un botón para subir el logo con su nombre', !!subir && /logo/i.test(subir.getAttribute('aria-label') || ''));
  if (subir) await elegirArchivo(w, subir, 'NUEVO');
  check('A12e al elegir otro logo se ve en la ventana y se puede guardar', bloque(w, 'logo')?.querySelector('img[data-la-ed-logo-actual]')?.getAttribute('src') === 'data:image/png;base64,NUEVO' && aplicar?.disabled === false);
  const barra = q(w, '.la-ed-previa .barra');
  const enBarra = barra?.querySelector('img');
  check('A12f la vista previa enseña el logo en el menú, sobre blanco', enBarra?.getAttribute('src') === 'data:image/png;base64,NUEVO' && /rgb\(255, 255, 255\)|#fff/i.test(enBarra?.parentElement?.style.backgroundColor || ''), barra?.innerHTML);
  q(w, '#la-ed-pestana-ticket')?.click(); await espera();
  const enTicket = q(w, '.la-ed-previa .papel img');
  check('A12g en el ticket de la vista previa sale en gris', enTicket?.getAttribute('src') === 'data:image/png;base64,NUEVO' && /grayscale/.test(enTicket?.style.filter || ''), q(w, '.la-ed-previa')?.innerHTML.slice(0, 300));
  q(w, '[data-la-ed-accion="cerrar"]')?.click(); await espera();
  check('A12h cerrar con el logo cambiado pregunta antes', !!q(w, '[data-la-ed-pregunta]'));
  [...w.document.querySelectorAll('[data-la-ed-pregunta] button')].find((b) => b.textContent === 'Seguir aquí')?.click();
  aplicar?.click(); await espera(30);
  check('A12i «Usar en toda la empresa» guarda el logo en la ficha de empresa', p.guardados.length === 1 && p.guardados[0].logo === 'data:image/png;base64,NUEVO', p.guardados);
  check('A12j después de guardar, el botón vuelve a apagarse', aplicar?.disabled === true);
  const quitar = [...(bloque(w, 'logo')?.querySelectorAll('button') || [])].find((b) => b.textContent === 'Quitar logo');
  quitar?.click(); await espera();
  aplicar?.click(); await espera(30);
  check('A12k «Quitar logo» lo quita al guardar', p.guardados.length === 2 && p.guardados[1].logo === '', p.guardados);
}
{
  const p = puente({ logo: 'data:image/png;base64,BLANCO', logoClaro: true });
  const w = paginaVentana(p);
  await w.LAApariencia.abrirEditor(); await espera(20);
  const texto = () => (bloque(w, 'logo')?.textContent || '').replace(/\s+/g, ' ');
  check('A24i con un logo blanco la ventana avisa', texto().includes(AVISO_BLANCO), texto());
  const papel = bloque(w, 'logo')?.querySelector('input[type="file"][data-la-ed-logo="papel"]');
  check('A24j y deja subir la versión para el papel', !!papel);
  if (papel) await elegirArchivo(w, papel, 'OSCURO');
  check('A24k con la versión para el papel, el aviso se va', !texto().includes(AVISO_BLANCO), texto());
  q(w, '#la-ed-pestana-ticket')?.click(); await espera();
  check('A24l el ticket de la vista previa usa la versión para el papel', q(w, '.la-ed-previa .papel img')?.getAttribute('src') === 'data:image/png;base64,OSCURO');
  q(w, '[data-la-ed-accion="aplicar"]')?.click(); await espera(30);
  check('A24m se guarda la versión para el papel', p.guardados[0]?.logoPapel === 'data:image/png;base64,OSCURO', p.guardados);
}
{
  const w = paginaVentana(null);
  await w.LAApariencia.abrirEditor(); await espera(20);
  const t = (bloque(w, 'logo')?.textContent || '').replace(/\s+/g, ' ');
  check('A12l sin ficha de empresa a mano, la ventana dice dónde se cambia el logo', /Ficha de empresa/.test(t), t);
}

/* ---------------------------------------------- A12: el logo en el menú */
function paginaConMarco(marca) {
  const w = dom('<div id="root"><div class="w-full min-h-[700px]" data-la-contenedor="orbita"><aside><div></div><div><button type="button">Caja</button></div></aside><main></main></div></div>');
  if (marca !== undefined) w.__laMarcaNegocio = marca;
  if (w.HTMLDialogElement && !w.HTMLDialogElement.prototype.showModal) {
    w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  }
  w.eval(motorJs);
  w.eval(shellJs);
  return w;
}
{
  const w = paginaConMarco({ nombre: 'Café Demo', logo: 'data:image/png;base64,MENU' });
  await espera(30);
  const marca = q(w, '.la-orbita-brand');
  const img = marca?.querySelector('.la-marca-negocio-logo img');
  check('A12m la cabecera enseña el logo del negocio en un recuadro blanco', img?.getAttribute('src') === 'data:image/png;base64,MENU' && /Café Demo/.test(img?.getAttribute('alt') || ''), marca?.innerHTML);
  check('A12n y debajo «Con L&A Suite»', /Con L&A Suite/.test(marca?.textContent || ''));
  w.__laMarcaNegocio = { nombre: 'Café Demo', logo: '' };
  w.dispatchEvent(new w.Event('la:marca-negocio'));
  await espera(10);
  check('A12o sin logo se ve el nombre del negocio', q(w, '.la-orbita-brand .la-marca-negocio-nombre')?.textContent === 'Café Demo' && !q(w, '.la-orbita-brand .la-marca-negocio-logo'), q(w, '.la-orbita-brand')?.innerHTML);
  w.__laMarcaNegocio = null;
  w.dispatchEvent(new w.Event('la:marca-negocio'));
  await espera(10);
  check('A12p sin empresa sigue el logo de L&A Suite', q(w, '.la-orbita-brand img.la-orbita-brand-logo')?.getAttribute('alt') === 'L&A Suite', q(w, '.la-orbita-brand')?.innerHTML);
}

/* ------------------- A12: el guion antiguo del panel no pisa la marca del negocio */
// dashboard-premium-v2.js cambia la primera imagen de cada <aside> por el logo
// de L&A Suite. Visto en Chromium (26/12/2026): el logo del negocio en el menú
// lateral salía sustituido por el de L&A. La marca del negocio no se toca.
{
  const w = dom(`<aside><div class="la-marca-negocio"><span class="la-marca-negocio-logo"><img id="mn" src="data:image/png;base64,AAAA" alt="Logo de Café Demo"></span><span class="la-marca-negocio-con">Con L&amp;A Suite</span></div></aside><aside><img id="otra" src="./otra.png" alt=""></aside>`);
  w.eval(leer('dashboard-premium-v2.js'));
  await espera(60);
  const img = q(w, '#mn');
  check('A12-panel el guion antiguo no cambia el logo del negocio del menú lateral', img.getAttribute('src') === 'data:image/png;base64,AAAA' && !img.classList.contains('la-brand-master') && img.getAttribute('alt') === 'Logo de Café Demo', img.outerHTML);
  check('A12-panel2 ni pone el logo de L&A en otra imagen del menú', q(w, '#otra').getAttribute('src') === './otra.png', q(w, '#otra').outerHTML);
  const w2 = dom(`<aside><img id="primera" src="./antiguo.png" alt=""></aside>`);
  w2.eval(leer('dashboard-premium-v2.js'));
  await espera(60);
  check('A12-panel3 sin marca del negocio, sigue como antes (logo de L&A Suite)', q(w2, '#primera').getAttribute('src') === './la-suite-logo.svg', q(w2, '#primera').outerHTML);
}

/* ------------------------------------------- A12: lo que pinta fuente.js */
{
  const cuerpo = trozo('function logoParaPapelAPAR4(', '\n}\n');
  let f = null;
  try { f = cuerpo ? new Function(cuerpo + '\n}\nreturn logoParaPapelAPAR4;')() : null; } catch (e) { f = null; }
  check('A12q hay una regla única para el logo sobre blanco', typeof f === 'function', cuerpo.slice(0, 200));
  if (f) {
    check('A12r con versión para el papel, se usa esa', f({ logo: 'A', logoPapel: 'B', logoClaro: true }) === 'B');
    check('A12s con un logo normal, se usa el logo', f({ logo: 'A', logoClaro: false }) === 'A' && f({ logo: 'A' }) === 'A');
    check('A12t con un logo blanco y sin versión para el papel, no se pone (no se vería)', f({ logo: 'A', logoClaro: true }) === '');
    check('A12u sin empresa o sin logo, nada', f(null) === '' && f({}) === '');
  }
  const ticket = trozo('function renderTicketVenta(', 'return h3(\n      Modal') + trozo('h3(QrVerifactuTicket, {', '"EMPRESA"');
  const trasQr = trozo('h3(QrVerifactuTicket, {', '"EMPRESA"');
  check('A12v en el ticket el logo va justo debajo del QR tributario y antes del nombre', /data-ticket-logo/.test(trasQr), trasQr.slice(0, 500));
  check('A12w el logo del ticket va en gris y mide como mucho 40 mm de ancho', /data-ticket-logo[\s\S]{0,400}grayscale\(1\)/.test(trasQr) && /maxWidth: "40mm"/.test(trasQr));
  check('A12x el ticket usa la regla del logo sobre blanco', /logoParaPapelAPAR4\(empresa\)/.test(ticket));
  const qr = fuente.slice(fuente.indexOf('function QrVerifactuTicket('), fuente.indexOf('function AvisoVerifactuTpv('));
  check('A12y la pieza que dibuja el QR tributario no cambia', createHash('sha256').update(qr).digest('hex') === 'e880af5f5649dc483b3e47691d77a6994f618f93204900e0077ac5e3ef761311');
  check('A12z el QR sigue midiendo 35 mm al imprimir', fuente.includes('[data-verifactu-qr-matriz] svg { width: 35mm !important; height: 35mm !important; max-width: none !important; }'));
  check('A12-menu el programa publica la marca del negocio para el menú', /window\.__laMarcaNegocio = /.test(fuente) && /dispatchEvent\(new Event\("la:marca-negocio"\)\)/.test(fuente));
  const usos = (fuente.match(/MarcaNegocioAPAR4/g) || []).length;
  check('A12-menus los menús del programa enseñan la marca del negocio (Órbita, lateral, Claro y móvil)', /function MarcaNegocioAPAR4\(/.test(fuente) && usos >= 5, usos);
  check('A12-orbita el menú de Órbita ya no pone siempre el logo de L&A', !/la-orbita-espacios-brand" \}, h\("img", \{ src: LOGO_PROYECTO/.test(fuente));
  check('A12-puente la ventana puede leer y guardar el logo de la ficha de empresa', /window\.__laLogoEmpresa = \{/.test(fuente) && /leer\(\)/.test(trozo('window.__laLogoEmpresa = {', '}, [empresaDelLocalActivo]);')) && /guardar\(/.test(trozo('window.__laLogoEmpresa = {', '}, [empresaDelLocalActivo]);')) && /preparar\(/.test(trozo('window.__laLogoEmpresa = {', '}, [empresaDelLocalActivo]);')));
}

if (fallos) {
  console.log(`APAR4_LOGO_RUNTIME=FAIL (${fallos})`);
  process.exit(1);
}
console.log('APAR4_LOGO_RUNTIME=PASS');
process.exit(0);
