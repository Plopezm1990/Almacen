/**
 * QAF (prueba en QA-A2): sin red, la barrera del segundo factor (M-03) sigue bloqueando, pero dice
 * «Sin conexión con el servidor» en lugar de «Comprobando el segundo factor… un momento» para siempre,
 * y al agotar los reintentos no culpa al servidor del segundo factor. Los demás fallos no cambian (h53).
 *
 *   node tests/rediseno/qaf-mfa-sin-red-contract.mjs
 * docs/auditoria-apariencia/36_PRUEBA_QA_FASES_1_A_5.md
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const src = await readFile(process.env.QAF_EDGE || path.join(raiz, 'edge-auth-patch.js'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

const ini = src.indexOf('var ROLES_MFA_OBLIGATORIA = {');
const fin = src.indexOf('window.__m03ComprobarMfa = comprobarMfa;');
check('A0 se localiza la comprobación en edge-auth-patch.js', ini > 0 && fin > ini);
if (!(ini > 0 && fin > ini)) { console.log('QAF_MFA_SIN_RED=FAIL (1)'); process.exit(1); }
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

const redCaida = (nombre) => () => { const e = nombre === 'AuthRetryableFetchError' ? Object.assign(new Error('Failed to fetch'), { name: nombre }) : new TypeError('Failed to fetch'); return Promise.reject(e); };

for (const tipo of ['TypeError', 'AuthRetryableFetchError']) {
  const env = crearEntorno();
  let caida = true;
  env.cliente = clienteSimulado({ perfil: () => (caida ? redCaida(tipo)() : perfilOk()), politica: politicaNoExigida });
  const m = montar(env);
  await m.comprobarMfa(); await vaciar();
  const t1 = textoOverlay(env);
  check(`D1 ${tipo}: sin red sigue BLOQUEADO`, hayOverlay(env), t1);
  check(`D1b ${tipo}: el aviso dice «Sin conexión con el servidor»`, /Sin conexión con el servidor/.test(t1), t1);
  check(`D1c ${tipo}: no dice «Comprobando el segundo factor… un momento» ni el error técnico`, !/un momento/.test(t1) && !/Failed to fetch|TypeError/.test(t1), t1);
  for (let i = 0; i < 5; i++) await dispararTemporizadores(env);
  const t2 = textoOverlay(env);
  check(`D2 ${tipo}: agotados los reintentos sigue bloqueado y lo explica por la conexión`, hayOverlay(env) && /Sin conexión con el servidor/.test(t2) && /sigue bloqueada/.test(t2), t2);
  check(`D2b ${tipo}: no culpa al servidor del segundo factor`, !/No se pudo comprobar el segundo factor en el servidor/.test(t2), t2);
  const tarjeta = env.documento.body.children[0];
  const reintento = tarjeta && tarjeta.children[0] && tarjeta.children[0].children.find((h) => /Reintentar/.test(h.textContent));
  check(`D2c ${tipo}: ofrece «Reintentar verificación»`, !!reintento, t2);
  caida = false;
  if (reintento) { reintento.click(); await vaciar(); await dispararTemporizadores(env); await vaciar(); }
  check(`D3 ${tipo}: con la red de vuelta, «Reintentar» retira el bloqueo`, !hayOverlay(env), textoOverlay(env));
}
{
  const env = crearEntorno();
  env.cliente = clienteSimulado({ perfil: () => Promise.reject(new Error('sigue caído')), politica: politicaNoExigida });
  const m = montar(env);
  await m.comprobarMfa(); await vaciar();
  check('D4 un fallo que no es de red conserva «Comprobando el segundo factor… un momento»', /Comprobando el segundo factor… un momento\./.test(textoOverlay(env)), textoOverlay(env));
}

console.log(fallos === 0 ? 'QAF_MFA_SIN_RED=PASS' : `QAF_MFA_SIN_RED=FAIL (${fallos})`);
process.exitCode = fallos === 0 ? 0 : 1;
