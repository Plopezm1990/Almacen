/**
 * Contrato de H-53: la comprobación del segundo factor del arranque reintenta un fallo pasajero y no deja un aviso de bloqueo colgado.
 *
 *   node tests/rediseno/h53-mfa-gate-reintenta-contract.mjs
 *   H53_EDGE=/ruta/otro/edge-auth-patch.js node tests/rediseno/h53-...   (para comprobar que el código anterior falla)
 *
 * Incidencia de producción del 29/11/2026: tras fusionar #225 y migrar, la pantalla «Verificación adicional requerida / No se pudo comprobar el segundo factor en el servidor»
 * aparecía en cada carga aunque el servidor respondiera bien, y ejecutar a mano `__m03ComprobarMfa()` la quitaba. La comprobación falló una vez, su aviso se quedó puesto y nada
 * lo retiraba (además, una comprobación ya superada por otra más reciente podía dejar su aviso). Se sigue fallando cerrado, pero un fallo pasajero se reintenta solo.
 * Se ejecuta el código REAL (`comprobarMfa` y sus ayudas) con un documento y un servidor simulados.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const src = await readFile(process.env.H53_EDGE || path.join(raiz, 'edge-auth-patch.js'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

const ini = src.indexOf('var ROLES_MFA_OBLIGATORIA = {');
const fin = src.indexOf('window.__m03ComprobarMfa = comprobarMfa;');
check('A0 se localiza la comprobación en edge-auth-patch.js', ini > 0 && fin > ini);
if (!(ini > 0 && fin > ini)) { console.log('H53_MFA_GATE_REINTENTA_CONTRACT=FAIL (1)'); process.exit(1); }
const cuerpo = src.slice(ini, fin);

// ---------- documento simulado ----------
function crearEntorno() {
  const cuerpoDoc = nuevoNodo('body');
  const documento = {
    body: cuerpoDoc,
    getElementById: (id) => (id === 'root' ? { textContent: '', querySelector: () => null } : null),
    createElement: (tag) => nuevoNodo(tag)
  };
  function nuevoNodo(tag) {
    const n = {
      tag, children: [], style: {}, parentNode: null, id: '', disabled: false, listeners: {}, _texto: '',
      setAttribute() {}, removeAttribute() {},
      appendChild(c) { c.parentNode = n; n.children.push(c); return c; },
      removeChild(c) { n.children = n.children.filter((x) => x !== c); c.parentNode = null; return c; },
      addEventListener(ev, fn) { (n.listeners[ev] = n.listeners[ev] || []).push(fn); },
      click() { (n.listeners.click || []).forEach((f) => f()); },
      get lastChild() { return n.children[n.children.length - 1] || null; },
      get textContent() { return n._texto + n.children.map((c) => c.textContent).join(' '); },
      set textContent(v) { n._texto = String(v); n.children = []; }
    };
    return n;
  }
  const temporizadores = [];
  const env = {
    documento,
    temporizadores,
    window: { __nubeActiva: true, getSupabaseClient: async () => env.cliente },
    consola: { warn: (...a) => (env.avisos = env.avisos || []).push(a), log() {}, error() {} },
    setTimeout: (fn, ms) => { const t = { fn, ms, vivo: true }; temporizadores.push(t); return t; },
    clearTimeout: (t) => { if (t) t.vivo = false; },
    avisos: []
  };
  return env;
}
const textoOverlay = (env) => env.documento.body.children.map((c) => c.textContent).join(' | ');
const hayOverlay = (env) => env.documento.body.children.length > 0;
async function vaciar() { for (let i = 0; i < 20; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); }
async function dispararTemporizadores(env) {
  const pendientes = env.temporizadores.filter((t) => t.vivo);
  for (const t of pendientes) { t.vivo = false; t.fn(); await vaciar(); }
  return pendientes.length;
}

// cliente simulado: `perfil` y `politica` son funciones que devuelven una promesa
function clienteSimulado({ perfil, politica }) {
  return {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal2' }, error: null }),
        listFactors: async () => ({ data: { totp: [] }, error: null })
      }
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => perfil() }) }) }),
    rpc: () => politica()
  };
}
const perfilOk = () => Promise.resolve({ data: { rol: 'Propietario', activo: true }, error: null });
const politicaNoExigida = () => Promise.resolve({ data: { exigida_para_mi: false }, error: null });

function montar(env) {
  const f = new Function('window', 'document', 'console', 'setTimeout', 'clearTimeout',
    `${cuerpo}\nreturn { comprobarMfa, fallos: () => (typeof fallosSeguidos === 'undefined' ? -1 : fallosSeguidos) };`);
  return f(env.window, env.documento, env.consola, env.setTimeout, env.clearTimeout);
}

// ---------- B1: fallo pasajero ----------
{
  const env = crearEntorno();
  let llamadas = 0;
  env.cliente = clienteSimulado({
    perfil: () => (++llamadas === 1 ? Promise.reject(new Error('fallo pasajero de red')) : perfilOk()),
    politica: politicaNoExigida
  });
  const m = montar(env);
  await m.comprobarMfa(); await vaciar();
  check('B1 tras un fallo pasajero la aplicación sigue BLOQUEADA mientras se reintenta (falla cerrado)', hayOverlay(env), textoOverlay(env));
  check('B1b el aviso intermedio no es el error definitivo', !/permanecerá bloqueada/.test(textoOverlay(env)), textoOverlay(env));
  const hubo = await dispararTemporizadores(env);
  check('B1c el reintento se programa solo', hubo >= 1, `temporizadores=${hubo}`);
  check('B1d con la comprobación correcta el bloqueo se retira solo', !hayOverlay(env), textoOverlay(env));
  check('B1e el contador de fallos vuelve a cero', m.fallos() === 0, String(m.fallos()));
  check('B1f no se registra la sesión ni datos: solo el tipo de error', env.avisos.every((a) => a[0] === 'MFA_CHECK_FAILED' && !JSON.stringify(a).includes('u1')), JSON.stringify(env.avisos));
}

// ---------- B2: fallo persistente ----------
{
  const env = crearEntorno();
  let roto = true;
  env.cliente = clienteSimulado({
    perfil: () => (roto ? Promise.reject(new Error('sigue caído')) : perfilOk()),
    politica: politicaNoExigida
  });
  const m = montar(env);
  await m.comprobarMfa(); await vaciar();
  for (let i = 0; i < 5; i++) await dispararTemporizadores(env);
  const texto = textoOverlay(env);
  check('B2 si el fallo persiste se muestra el error definitivo y sigue bloqueado', /permanecerá bloqueada/.test(texto), texto);
  const tarjeta = env.documento.body.children[0];
  const botonReintento = tarjeta && tarjeta.children[0] && tarjeta.children[0].children.find((h) => /Reintentar/.test(h.textContent));
  check('B2b ofrece «Reintentar verificación»', !!botonReintento, tarjeta ? tarjeta.textContent : '');
  roto = false;
  if (botonReintento) { botonReintento.click(); await vaciar(); await dispararTemporizadores(env); await vaciar(); }
  check('B2c pulsar «Reintentar» con el servidor recuperado retira el bloqueo', !hayOverlay(env), textoOverlay(env));
}

// ---------- B3: comprobación superada por otra más reciente ----------
{
  const env = crearEntorno();
  let n = 0;
  let rechazarLenta;
  env.cliente = clienteSimulado({
    perfil: () => (++n === 1 ? new Promise((_, rej) => { rechazarLenta = rej; }) : perfilOk()),
    politica: politicaNoExigida
  });
  const m = montar(env);
  const lenta = m.comprobarMfa();          // 1.ª: se queda esperando al perfil
  await vaciar();
  await m.comprobarMfa(); await vaciar();  // 2.ª: termina bien y la supera
  rechazarLenta(new Error('llegó tarde y falló'));
  await lenta; await vaciar();
  await dispararTemporizadores(env);
  check('B3 una comprobación superada que falla tarde NO deja su aviso puesto', !hayOverlay(env), textoOverlay(env));
}

// ---------- B4: la política exigida y el camino normal no cambian ----------
{
  const env = crearEntorno();
  env.cliente = clienteSimulado({ perfil: perfilOk, politica: () => Promise.resolve({ data: { exigida_para_mi: false }, error: null }) });
  const m = montar(env);
  await m.comprobarMfa(); await vaciar();
  check('B4 sin fallos y sin exigencia no aparece ningún bloqueo', !hayOverlay(env), textoOverlay(env));
}

// ---------- C: cableado ----------
check('C1 sigue fallando cerrado: el error definitivo conserva su texto', src.includes('La aplicación permanecerá bloqueada hasta que la verificación esté disponible.'));
check('C2 la comprobación superada no puede dejar aviso (catch con guarda de ejecución)', /\} catch \(e\) \{\s*\/\/[^\n]*\n\s*if \(esta !== ejecucion\) return;/.test(src));

console.log(fallos === 0 ? 'H53_MFA_GATE_REINTENTA_CONTRACT=PASS' : `H53_MFA_GATE_REINTENTA_CONTRACT=FAIL (${fallos})`);
process.exitCode = fallos === 0 ? 0 : 1;
