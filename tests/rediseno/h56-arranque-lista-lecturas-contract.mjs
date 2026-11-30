/**
 * Contrato de H-56: la lista de lecturas que el arranque puede hacer antes de validar la instalación es un DATO de `puerta-arranque.js`,
 * no una expresión regular escondida en la barrera.
 *
 *   node tests/rediseno/h56-arranque-lista-lecturas-contract.mjs
 *   H56_ARRANQUE=/ruta/puerta-arranque.js H56_RESET=/ruta/reset-pruebas-preview.js node tests/rediseno/h56-...
 *
 * Tarea 2 del plan «puerta única de arranque» (docs/superpowers/plans/2026-11-30-puerta-unica-de-arranque.md). Se ejecuta el código REAL de
 * `puerta-arranque.js` y de la barrera temprana de `reset-pruebas-preview.js` con un `window` simulado y la protección activa (host de producción).
 * Si `puerta-arranque.js` no carga, la barrera tiene que seguir CERRADA: ningún RPC pasa.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const rutaArranque = process.env.H56_ARRANQUE || path.join(raiz, 'puerta-arranque.js');
const rutaReset = process.env.H56_RESET || path.join(raiz, 'reset-pruebas-preview.js');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

const reset = await readFile(rutaReset, 'utf8');
const ini = reset.indexOf('(function instalarBarreraTempranaPostReset() {');
const fin = reset.indexOf('// PM11 P10');
const barrera = ini >= 0 && fin > ini ? reset.slice(ini, fin) : null;
check('A0 se localiza la barrera temprana', !!barrera);
const arranque = existsSync(rutaArranque) ? await readFile(rutaArranque, 'utf8') : null;
check('A1 existe puerta-arranque.js', !!arranque, rutaArranque);
if (!barrera) { console.log(`H56_ARRANQUE_LISTA_LECTURAS_CONTRACT=FAIL (${fallos})`); process.exit(1); }

function nuevaVentana() {
  function Storage() {}
  Object.assign(Storage.prototype, { getItem: () => null, setItem() {}, removeItem() {}, clear() {} });
  return {
    location: { hostname: 'chic-entremet-9107cf.netlify.app', href: 'https://chic-entremet-9107cf.netlify.app/', hash: '' },
    Storage, localStorage: Object.create(Storage.prototype), sessionStorage: Object.create(Storage.prototype),
    fetch: () => Promise.resolve({ ok: true, status: 200 }), setInterval: () => 0
  };
}
function montar({ conArranque }) {
  const v = nuevaVentana();
  if (conArranque && arranque) new Function('window', `${arranque}\nreturn true;`)(v);
  new Function('window', `${barrera}\nreturn true;`)(v);
  return v;
}
async function intenta(v, ruta, metodo) {
  try { await v.fetch(`https://flqercbgpgmmfaakrwkc.supabase.co${ruta}`, { method: metodo }); return 'pasa'; }
  catch (e) { return String(e && e.message); }
}
const BLOQ = 'POST_RESET_BARRIER_BLOCKED';
const DE_SERIE = ['obtener_generacion_instalacion', 'obtener_contexto_operativo', 'mfa_politica_leer', 'obtener_contexto_instalacion_ui'];

// ---------- B: con puerta-arranque.js ----------
{
  const v = montar({ conArranque: true });
  const LA = v.LaArranque;
  check('B0 window.LaArranque existe y está congelado', !!LA && Object.isFrozen(LA));
  check('B1 la barrera está activa (sin instalación validada)', v.fetch.__laPostResetNetworkGateV1 === true && v.__instalacionSyncPermitida !== true);
  for (const n of DE_SERIE) check(`B2 ${n} (de serie) pasa la barrera`, (await intenta(v, `/rest/v1/rpc/${n}`, 'POST')) === 'pasa');
  check('B3 con barra final y mayúsculas también pasa', (await intenta(v, '/rest/v1/rpc/MFA_Politica_Leer/', 'POST')) === 'pasa');
  for (const n of ['crear_venta', 'mfa_politica_guardar', 'mfa_politica_leer_y_escribir', 'x_mfa_politica_leer', 'guardar_contexto_instalacion_ui']) {
    check(`B4 ${n} sigue bloqueado`, (await intenta(v, `/rest/v1/rpc/${n}`, 'POST')) === BLOQ);
  }
  check('B5 una mutación de tabla sigue bloqueada', (await intenta(v, '/rest/v1/pedidos', 'PATCH')) === BLOQ);
  check('B6 auth y GET siguen pasando', (await intenta(v, '/auth/v1/user', 'GET')) === 'pasa' && (await intenta(v, '/rest/v1/perfiles?select=rol', 'GET')) === 'pasa');
  let lanzo = '';
  try { LA && LA.registrarLecturaPermitida('Mal Nombre'); } catch (e) { lanzo = String(e && e.message); }
  check('B7 un nombre no válido se rechaza con RPC_NO_VALIDO', lanzo === 'RPC_NO_VALIDO', lanzo || 'no lanzó');
  if (LA) LA.registrarLecturaPermitida('lectura_de_prueba');
  check('B8 un RPC registrado después pasa la barrera', (await intenta(v, '/rest/v1/rpc/lectura_de_prueba', 'POST')) === 'pasa');
  check('B9 la consulta no acepta rutas que no sean /rest/v1/rpc/<nombre>', LA && LA.rpcLecturaPermitido('/rest/v1/mfa_politica_leer') === false && LA.rpcLecturaPermitido('/rest/v1/rpc/mfa_politica_leer/extra') === false);
  check('B10 instalacionValidada() refleja el aviso global', LA && LA.instalacionValidada() === false);
}

// ---------- C: sin puerta-arranque.js la barrera queda cerrada ----------
{
  const v = montar({ conArranque: false });
  for (const n of DE_SERIE) check(`C1 sin puerta-arranque.js, ${n} queda BLOQUEADO (falla cerrado)`, (await intenta(v, `/rest/v1/rpc/${n}`, 'POST')) === BLOQ);
  check('C2 sin puerta-arranque.js, auth y GET siguen pasando', (await intenta(v, '/auth/v1/user', 'GET')) === 'pasa' && (await intenta(v, '/rest/v1/perfiles', 'GET')) === 'pasa');
}

// ---------- D: la barrera ya no lleva la lista escrita ----------
check('D1 la barrera no contiene la lista de RPC permitidos', !/obtener_generacion_instalacion\|obtener_contexto_operativo/.test(reset));
check('D2 la barrera consulta window.LaArranque', /window\.LaArranque/.test(barrera));

console.log(fallos === 0 ? 'H56_ARRANQUE_LISTA_LECTURAS_CONTRACT=PASS' : `H56_ARRANQUE_LISTA_LECTURAS_CONTRACT=FAIL (${fallos})`);
process.exitCode = fallos === 0 ? 0 : 1;
