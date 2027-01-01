import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

// QAF (prueba en QA de las fases 1 a 5): al abrir la app SIN RED, el service worker sirve el programa,
// pero la comprobación de la instalación no llega al servidor y la pantalla de bloqueo enseñaba el error
// técnico del navegador tal cual:
//   «Instalación bloqueada de forma segura … Failed to fetch»
// Eso asusta («bloqueada») y no dice qué hacer. Lo correcto: decir que no hay conexión, que no se ha perdido
// nada y ofrecer volver a intentarlo. Los demás motivos de bloqueo conservan su mensaje.

const fuente = fs.readFileSync('owner-bootstrap-post-reset.js', 'utf8');

function montar({ cliente }) {
  const recargas = [];
  const creados = [];
  const nuevoNodo = (tag) => {
    const n = {
      tagName: tag, children: [], style: {}, innerHTML: '', textContent: '', _ev: {},
      setAttribute() {}, appendChild(h) { this.children.push(h); return h; },
      addEventListener(tipo, fn) { this._ev[tipo] = fn; }, remove() {},
    };
    creados.push(n);
    return n;
  };
  const body = nuevoNodo('body');
  const documento = {
    body,
    documentElement: { classList: { add() {}, remove() {} } },
    getElementById: () => null,
    createElement: nuevoNodo,
  };
  const ventana = {
    location: { reload: () => recargas.push(1), hash: '' },
    __instalacionSyncPermitida: false,
    getSupabaseClient: async () => cliente,
  };
  const ctx = { window: ventana, document: documento, setTimeout, Promise, String, console, navigator: { onLine: false } };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fuente, ctx);
  return { recargas, creados, body };
}

const textoDe = (nodo) => {
  const propio = String(nodo.innerHTML || '').replace(/<[^>]*>/g, ' ') + ' ' + String(nodo.textContent || '');
  return (propio + ' ' + nodo.children.map(textoDe).join(' ')).replace(/\s+/g, ' ');
};
const botonDe = (creados) => creados.find((n) => n.tagName === 'button') || null;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const sesion = { user: { id: 'u-1' }, access_token: 't' };

let fallos = 0;
const check = (nombre, ok, extra) => { console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && extra ? ' — ' + extra : ''}`); if (!ok) fallos++; };

function comprobarSinRed(caso, { recargas, creados, body }) {
  const texto = textoDe(body);
  check(`${caso}: el título dice que no hay conexión`, texto.includes('Sin conexión con el servidor'), texto.slice(0, 200));
  check(`${caso}: no enseña el error técnico del navegador`, !/Failed to fetch|NetworkError|Load failed|TypeError/.test(texto), texto.slice(0, 200));
  check(`${caso}: no dice «bloqueada»`, !/bloqueada/i.test(texto));
  check(`${caso}: dice qué hacer`, /Revisa la conexión/.test(texto));
  check(`${caso}: tranquiliza sobre los datos`, texto.includes('No se ha perdido ningún dato'));
  const boton = botonDe(creados);
  check(`${caso}: ofrece volver a intentarlo`, !!boton && boton.textContent === 'Volver a intentarlo', boton && boton.textContent);
  return boton;
}

// 1. Falla la comprobación de la sesión (el cliente no llega al servidor).
{
  const cliente = { auth: { getSession: async () => { throw new TypeError('Failed to fetch'); }, onAuthStateChange() {} } };
  const m = montar({ cliente });
  await esperar(400);
  const boton = comprobarSinRed('Sesión', m);
  if (boton) { boton._ev.click(); check('Sesión: el botón vuelve a cargar', m.recargas.length === 1); }
}

// 2. Falla dentro de la validación (el segundo factor no responde): Supabase devuelve { error } sin lanzar.
{
  const cliente = {
    auth: {
      getSession: async () => ({ data: { session: sesion } }),
      onAuthStateChange() {},
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch' } }) },
    },
  };
  const m = montar({ cliente });
  await esperar(400);
  comprobarSinRed('Validación', m);
}

// 3. Un bloqueo que no es de red conserva su mensaje y su título.
{
  const cliente = {
    auth: {
      getSession: async () => ({ data: { session: sesion } }),
      onAuthStateChange() {},
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1' } }),
        listFactors: async () => ({ data: { totp: [{ status: 'verified' }], phone: [] } }),
      },
    },
  };
  // Con un factor verificado y nivel aal1 no se libera nada; forzamos otro motivo: sin barrera de generación.
  cliente.auth.mfa.getAuthenticatorAssuranceLevel = async () => ({ data: { currentLevel: 'aal2' } });
  const m = montar({ cliente });
  await esperar(400);
  const texto = textoDe(m.body);
  check('Otro motivo: conserva su mensaje', texto.includes('Barrera de generación no disponible'), texto.slice(0, 200));
  check('Otro motivo: conserva su título', texto.includes('Instalación bloqueada de forma segura'));
}

if (fallos) { console.error(`\n${fallos} comprobación(es) fallan.`); process.exit(1); }
console.log('\nQAF_ARRANQUE_SIN_RED=PASS');
