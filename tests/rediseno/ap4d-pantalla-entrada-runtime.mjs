// AP-4D (plan de mejora de la apariencia, fase 4, entrega D): pantalla de entrada.
//
// Hallazgos (docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md):
//  AP-42  «Usar solo en este equipo» estaba justo debajo de «Entrar». Un empleado podía entrar
//         ahí por error y trabajar sin guardar en la nube. Ahora va dentro de «Otras opciones»
//         y pide confirmación: «Lo que hagas no llegará a los demás equipos.»
//  AP-81  Sin botón para ver la contraseña; en el móvil no salía ninguna marca. Ahora hay un
//         botón «Ver» de 44 px y una marca pequeña arriba en el móvil. El texto del PIN ya
//         estaba bien desde la 3B.
// Prueba del plan: «Entrar, equivocarse y recuperar la contraseña con teclado».
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/ap4d-pantalla-entrada-runtime.mjs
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
const index = leer('index.html');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
const resetHtml = leer('restablecer-contrasena.html');
const resetJs = leer('restablecer-contrasena.js');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 500)) : ''}`);
}
const espera = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const dec = (t) => t.replace(/\\x([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\u([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

/* ------------------------------------------------------------------ V */
check('V1 index.html pide la versión ap4d del programa', /fuente\.js\?v=(qaf|q18|q19|q22|q23|q24|q31|f6e1|f6e2|f6e3|f4fix|ap(4[d-e]|5[a-e]))-/.test(index));
check('V2 la página de recuperar pide la versión ap4d de su código', /restablecer-contrasena\.js\?v=ap4d-/.test(resetHtml));

/* ------------------------------------------- L · pantalla de entrada */
for (const [nombre, t] of [['fuente', fuente], ['espejo', espejo]]) {
  const ini = t.indexOf('function AppConSesion()');
  const fin = t.indexOf('var rutaHash = typeof window', ini);
  const app = dec(t.slice(ini, fin));
  const login = app.slice(app.indexOf('if (fase === "login")'));
  const estado = app.slice(0, app.indexOf('function setFase('));
  check(`L1 [${nombre}] estado para ver la clave y para confirmar, arriba del componente`,
    /const \[verClave, setVerClave\] = \(0, import_react4\.useState\)\(false\)/.test(estado) && /const \[confirmarLocal, setConfirmarLocal\] = \(0, import_react4\.useState\)\(false\)/.test(estado));
  check(`L2 [${nombre}] el campo de contraseña cambia entre oculto y visible`,
    /id: "la-acceso-clave",\s*type: verClave \? "text" : "password"/.test(login));
  check(`L3 [${nombre}] botón «Ver» / «Ocultar» que dice su estado`,
    /className: "la-acceso-ver"/.test(login) && /"aria-pressed": verClave \? "true" : "false"/.test(login) && /"aria-controls": "la-acceso-clave"/.test(login)
    && /"aria-label": verClave \? "Ocultar la contraseña" : "Ver la contraseña"/.test(login) && /verClave \? "Ocultar" : "Ver"/.test(login));
  check(`L4 [${nombre}] el botón «Ver» mide al menos 44 px`, /\.la-acceso-ver \{[^}]*min-width: 44px;[^}]*min-height: 44px/.test(login));
  check(`L5 [${nombre}] ya no hay «Usar solo en este equipo» a la vista`, !/Usar solo en este equipo/.test(login));
  check(`L6 [${nombre}] «Otras opciones» guarda «Trabajar solo en este equipo»`,
    /createElement\(\s*"details",\s*\{ className: "la-acceso-otras"/.test(login) && /createElement\("summary", null, "Otras opciones"\)/.test(login)
    && /onClick: \(\) => setConfirmarLocal\(true\)[^)]*\}, "Trabajar solo en este equipo"\)/.test(login));
  check(`L7 [${nombre}] pide confirmación antes de trabajar sin la nube`,
    /confirmarLocal \?/.test(login) && /Lo que hagas no llegará a los demás equipos\./.test(login)
    && /onClick: entrarSinNube \}, "Sí, trabajar solo aquí"\)/.test(login) && /onClick: \(\) => setConfirmarLocal\(false\)[^)]*\}, "Cancelar"\)/.test(login));
  check(`L8 [${nombre}] la confirmación pone el foco en «Cancelar» (lo seguro)`, /autoFocus: true, onClick: \(\) => setConfirmarLocal\(false\)/.test(login));
  check(`L9 [${nombre}] marca pequeña arriba solo en el móvil`,
    /className: "la-acceso-marca-movil"/.test(login) && /src: "la-suite-icon\.svg"/.test(login)
    && /\.la-acceso-marca-movil \{ display: none;/.test(login) && /@media \(max-width: 767px\) \{[^@]*\.la-acceso-marca-movil \{ display: flex;/.test(login));
  check(`L10 [${nombre}] texto del PIN`, /¿Entras con PIN\? Pide que abran el programa en este equipo\./.test(login));
  check(`L11 [${nombre}] al equivocarse, los campos lo dicen y el aviso tiene nombre`,
    /className: "la-acceso-error", id: "la-acceso-error", role: "alert"/.test(login) && (login.match(/"aria-invalid": error \? "true" : void 0/g) || []).length === 2
    && (login.match(/"aria-describedby": error \? "la-acceso-error" : void 0/g) || []).length === 2);
  const entrar = app.slice(app.indexOf('async function entrar(e2)'), app.indexOf('async function terminarMfa'));
  check(`L12 [${nombre}] al equivocarse, el foco vuelve a la contraseña, seleccionada`,
    /setError\("Correo o contraseña incorrectos\."\);\s*enfocarClaveAP4D\(\);/.test(entrar) && /function enfocarClaveAP4D\(\) \{[\s\S]*getElementById\("la-acceso-clave"\)[\s\S]*\.select\(\)/.test(app));
  /* Mientras se comprueba la instalación, #root está oculto (visibility:hidden) y autoFocus no llega al correo. */
  check(`L13 [${nombre}] el cursor empieza en el correo cuando la pantalla ya se ve`,
    /id: "la-acceso-correo"/.test(login) && /if \(fase !== "login" \|\| typeof document === "undefined"\) return;[\s\S]{0,400}la-installation-checking[\s\S]{0,500}getElementById\("la-acceso-correo"\)[\s\S]{0,300}new MutationObserver/.test(estado + app.slice(estado.length, app.indexOf('async function entrar(e2)'))));
}

/* ----------------------------- R · recuperar la contraseña con teclado */
function pagina(hash = '') {
  const dom = new JSDOM(resetHtml.replace(/<script[^>]*restablecer-contrasena\.js[^>]*><\/script>/, ''), { url: 'https://preview.test/restablecer-contrasena.html' + hash, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.__llamadas = [];
  w.fetch = async (url, opts) => { w.__llamadas.push({ url: String(url), metodo: opts && opts.method }); return { ok: true, json: async () => ({}) }; };
  w.eval(resetJs);
  return w;
}
const enviarFormulario = async (w, id) => {
  const f = w.document.getElementById(id);
  const boton = f && f.querySelector('button[type="submit"]');
  /* Pulsar Intro en un campo de un formulario con botón de enviar = enviar el formulario. */
  if (f && typeof f.requestSubmit === 'function') f.requestSubmit(boton || undefined);
  await espera(10);
};
{
  const w = pagina();
  const d = w.document;
  const sol = d.getElementById('solicitar');
  check('R1 «Enviar enlace» está en un formulario con botón de enviar (Intro funciona)', sol?.tagName === 'FORM' && !!sol.querySelector('button[type="submit"]#enviar'));
  await enviarFormulario(w, 'solicitar');
  check('R2 Intro sin correo: lo dice y deja el foco en el correo', /Escribe el correo de la cuenta\./.test(d.getElementById('msgEnviar').textContent) && d.activeElement === d.getElementById('email') && w.__llamadas.length === 0);
  d.getElementById('email').value = 'persona@ejemplo.test';
  await enviarFormulario(w, 'solicitar');
  check('R3 Intro con correo: pide el enlace una vez', w.__llamadas.length === 1 && /\/auth\/v1\/recover/.test(w.__llamadas[0].url), w.__llamadas);
  check('R4 el mensaje se anuncia y tiene rol de estado', d.getElementById('msgEnviar').getAttribute('role') === 'status');
}
{
  const w = pagina('#access_token=abc&type=recovery');
  const d = w.document;
  await espera(80);
  const cam = d.getElementById('cambiar');
  check('R5 «Guardar nueva contraseña» está en un formulario con botón de enviar', cam?.tagName === 'FORM' && !cam.classList.contains('hidden') && !!cam.querySelector('button[type="submit"]#guardar'));
  const ver = d.getElementById('verClaves');
  check('R6 botón «Ver» de las contraseñas (44 px, dice su estado)', !!ver && ver.type === 'button' && ver.getAttribute('aria-pressed') === 'false' && /min-height:\s*44px/.test(resetHtml.match(/\.ver\{[^}]*\}/)?.[0] || ''));
  if (ver) {
    ver.click();
    check('R7 «Ver» enseña las dos contraseñas y cambia a «Ocultar»', d.getElementById('pass1').type === 'text' && d.getElementById('pass2').type === 'text' && ver.getAttribute('aria-pressed') === 'true' && /Ocultar/.test(ver.textContent));
    ver.click();
    check('R8 y vuelve a ocultarlas', d.getElementById('pass1').type === 'password' && ver.getAttribute('aria-pressed') === 'false');
  }
  d.getElementById('pass1').value = 'corta';
  await enviarFormulario(w, 'cambiar');
  check('R9 Intro con una clave corta: lo dice y vuelve a la primera', /Usa al menos 8 caracteres\./.test(d.getElementById('msgGuardar').textContent) && d.activeElement === d.getElementById('pass1'));
  d.getElementById('pass1').value = 'unaclavelarga1'; d.getElementById('pass2').value = 'otraclavelarga2';
  await enviarFormulario(w, 'cambiar');
  check('R10 Intro con dos claves distintas: lo dice y va a la segunda', /no coinciden/.test(d.getElementById('msgGuardar').textContent) && d.activeElement === d.getElementById('pass2'));
  d.getElementById('pass2').value = 'unaclavelarga1';
  await enviarFormulario(w, 'cambiar');
  check('R11 Intro con todo bien: guarda una vez y enseña el final', w.__llamadas.filter((l) => l.metodo === 'PUT').length === 1 && !d.getElementById('final').classList.contains('hidden'));
  check('R12 al terminar, el foco va al mensaje final', d.activeElement === d.querySelector('#final .ok'));
}

console.log(`\nAP4D_PANTALLA_ENTRADA=${fallos ? `FALLA (${fallos})` : 'OK'}`);
process.exit(fallos ? 1 : 0);
