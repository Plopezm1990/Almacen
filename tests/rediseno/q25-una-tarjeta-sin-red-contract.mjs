/**
 * Q25: una sola tarjeta cuando falta la red al entrar.
 *
 *   node tests/rediseno/q25-una-tarjeta-sin-red-contract.mjs
 *
 * En la prueba de QA, al abrir sin red salían dos tarjetas a la vez: «Sin conexión con el servidor» del arranque
 * (owner-bootstrap-post-reset.js) y, encima, «Verificación adicional requerida» del segundo factor
 * (edge-auth-patch.js), que tapaba el texto de la primera.
 *
 * Arreglo: el arranque marca su pantalla sin red con data-la-sin-red. Mientras esa pantalla está puesta (y ya
 * bloquea el programa), el segundo factor no pone su tarjeta encima y sigue reintentando en silencio. Sin esa
 * pantalla, o con un error que no es de red, todo sigue como antes: la barrera nunca deja el programa abierto.
 *
 * Se ejecuta el código REAL de `comprobarMfa` con un documento y un servidor simulados (mismo arnés que H-53).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const src = await readFile(path.join(raiz, 'edge-auth-patch.js'), 'utf8');
const boot = await readFile(path.join(raiz, 'owner-bootstrap-post-reset.js'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

// 1. El arranque marca su pantalla sin red (y solo esa).
check('A1 el bloqueo sin red del arranque pide la marca', /titulo: "Sin conexi\u00f3n con el servidor",[\s\S]{0,300}sinRed: true/.test(boot));
check('A2 mostrarBloqueo pone data-la-sin-red en su pantalla cuando se lo piden', /if \(op\.sinRed && tarjeta\.parentNode\) tarjeta\.parentNode\.setAttribute\("data-la-sin-red", "1"\);/.test(boot));
check('A3 solo un sitio pide la marca', (boot.match(/sinRed: true/g) || []).length === 1);

// 2. El segundo factor, con el código real.
const ini = src.indexOf('var ROLES_MFA_OBLIGATORIA = {');
const fin = src.indexOf('window.__m03ComprobarMfa = comprobarMfa;');
check('B0 se localiza la comprobación en edge-auth-patch.js', ini > 0 && fin > ini);
if (!(ini > 0 && fin > ini)) { console.log('\nQ25_UNA_TARJETA_SIN_RED=FAIL'); process.exit(1); }
const cuerpo = src.slice(ini, fin);

function crearEntorno() {
  const env = { pantallaSinRed: false, temporizadores: [], avisos: [] };
  function nuevoNodo(tag) {
    const n = {
      tag, children: [], style: {}, parentNode: null, id: '', disabled: false, listeners: {}, _texto: '',
      setAttribute() {}, removeAttribute() {},
      appendChild(c) { c.parentNode = n; n.children.push(c); return c; },
      removeChild(c) { n.children = n.children.filter((x) => x !== c); c.parentNode = null; return c; },
      addEventListener(ev, fn) { (n.listeners[ev] = n.listeners[ev] || []).push(fn); },
      get lastChild() { return n.children[n.children.length - 1] || null; },
      get textContent() { return n._texto + n.children.map((c) => c.textContent).join(' '); },
      set textContent(v) { n._texto = String(v); n.children = []; }
    };
    return n;
  }
  env.documento = {
    body: nuevoNodo('body'),
    getElementById: (id) => (id === 'root' ? { textContent: '', querySelector: () => null } : null),
    createElement: (tag) => nuevoNodo(tag),
    querySelector: (sel) => (sel === '[data-la-sin-red]' && env.pantallaSinRed ? {} : null)
  };
  env.window = { __nubeActiva: true, getSupabaseClient: async () => env.cliente };
  env.consola = { warn: (...a) => env.avisos.push(a), log() {}, error() {} };
  env.setTimeout = (fn, ms) => { const t = { fn, ms, vivo: true }; env.temporizadores.push(t); return t; };
  env.clearTimeout = (t) => { if (t) t.vivo = false; };
  return env;
}
const hayOverlay = (env) => env.documento.body.children.length > 0;
const texto = (env) => env.documento.body.children.map((c) => c.textContent).join(' | ');
const vivos = (env) => env.temporizadores.filter((t) => t.vivo).length;
async function vaciar() { for (let i = 0; i < 20; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); }
async function disparar(env) { const p = env.temporizadores.filter((t) => t.vivo); for (const t of p) { t.vivo = false; t.fn(); await vaciar(); } return p.length; }
function cliente(perfil) {
  return {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }), mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal2' }, error: null }), listFactors: async () => ({ data: { totp: [] }, error: null }) } },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => perfil() }) }) }),
    rpc: () => Promise.resolve({ data: { exigida_para_mi: false }, error: null })
  };
}
const sinRed = () => Promise.reject(new TypeError('Failed to fetch'));
const perfilOk = () => Promise.resolve({ data: { rol: 'Propietario', activo: true }, error: null });
function montar(env) {
  const f = new Function('window', 'document', 'console', 'setTimeout', 'clearTimeout', `${cuerpo}\nreturn { comprobarMfa };`);
  return f(env.window, env.documento, env.consola, env.setTimeout, env.clearTimeout);
}

// C1: sin red y con la pantalla sin red del arranque → una sola tarjeta (la del arranque) y se sigue reintentando.
{
  const env = crearEntorno(); env.pantallaSinRed = true;
  let red = false;
  env.cliente = cliente(() => (red ? perfilOk() : sinRed()));
  const m = montar(env);
  await m.comprobarMfa(); await vaciar();
  check('C1 el segundo factor no pone su tarjeta encima de «Sin conexión con el servidor»', !hayOverlay(env), texto(env));
  check('C1b sigue reintentando en silencio', vivos(env) >= 1, `temporizadores vivos=${vivos(env)}`);
  for (let i = 0; i < 6; i++) await disparar(env);
  check('C1c aunque se agoten los reintentos, sigue sin tarjeta encima y sigue probando', !hayOverlay(env) && vivos(env) >= 1, `${texto(env)} · vivos=${vivos(env)}`);
  red = true; env.pantallaSinRed = false;
  await disparar(env);
  check('C1d al volver la red la comprobación pasa y no queda nada puesto', !hayOverlay(env) && vivos(env) === 0, `${texto(env)} · vivos=${vivos(env)}`);
}

// C2: sin red y SIN la pantalla del arranque → la barrera enseña su tarjeta, como antes.
{
  const env = crearEntorno();
  env.cliente = cliente(sinRed);
  const m = montar(env);
  await m.comprobarMfa(); await vaciar();
  check('C2 sin la pantalla del arranque, la barrera sigue poniendo su tarjeta', hayOverlay(env) && /Sin conexi\u00f3n con el servidor/.test(texto(env)), texto(env));
}

// C3: la pantalla del arranque desaparece y la red sigue caída → la barrera vuelve a poner su tarjeta.
{
  const env = crearEntorno(); env.pantallaSinRed = true;
  env.cliente = cliente(sinRed);
  const m = montar(env);
  await m.comprobarMfa(); await vaciar();
  env.pantallaSinRed = false;
  await disparar(env);
  check('C3 sin la pantalla del arranque, el siguiente intento bloquea con su tarjeta (nunca queda abierto)', hayOverlay(env), texto(env));
}

// C4: con la pantalla puesta, un error que no es de red no se calla.
{
  const env = crearEntorno(); env.pantallaSinRed = true;
  env.cliente = cliente(() => Promise.reject(Object.assign(new Error('permiso denegado'), { code: '42501' })));
  const m = montar(env);
  await m.comprobarMfa(); await vaciar();
  check('C4 un error que no es de red sigue poniendo la tarjeta de la barrera', hayOverlay(env), texto(env));
}

// C5: con la pantalla puesta pero una tarjeta de la barrera ya en pantalla (de antes), se quita: una sola tarjeta.
{
  const env = crearEntorno();
  env.cliente = cliente(sinRed);
  const m = montar(env);
  await m.comprobarMfa(); await vaciar();
  const antes = hayOverlay(env);
  env.pantallaSinRed = true;
  await disparar(env);
  check('C5 si aparece la pantalla sin red del arranque, la tarjeta de la barrera se retira', antes && !hayOverlay(env), `antes=${antes} · ${texto(env)}`);
}

if (fallos) { console.log(`\nQ25_UNA_TARJETA_SIN_RED=FAIL (${fallos})`); process.exit(1); }
console.log('\nQ25_UNA_TARJETA_SIN_RED=OK');
