/**
 * Contrato de H-54: la barrera temprana post-reset deja pasar la lectura `mfa_politica_leer` y sigue cerrando el resto de POST.
 *
 *   node tests/rediseno/h54-barrera-permite-politica-mfa-contract.mjs
 *   H54_RESET=/ruta/otro/reset-pruebas-preview.js node tests/rediseno/h54-...   (para comprobar que el código anterior falla)
 *
 * Incidencia de producción del 29-30/11/2026: aun con el servidor migrado y el reintento de H-53, la pantalla «Verificación adicional requerida» seguía
 * saliendo al abrir. Causa: la comprobación del segundo factor llama al RPC `mfa_politica_leer` (POST) al arrancar y la barrera de `reset-pruebas-preview.js`
 * solo permitía dos RPC de lectura; el resto de POST se rechazaba con POST_RESET_BARRIER_BLOCKED hasta validar la instalación. En QA no se veía porque
 * en Deploy Preview la barrera está desactivada. Se ejecuta el código REAL de la barrera con un `window` y un `fetch` simulados.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const src = await readFile(process.env.H54_RESET || path.join(raiz, 'reset-pruebas-preview.js'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

const ini = src.indexOf('(function instalarBarreraTempranaPostReset() {');
const fin = src.indexOf('// PM11 P10');
check('A0 se localiza la barrera temprana en reset-pruebas-preview.js', ini >= 0 && fin > ini);
if (!(ini >= 0 && fin > ini)) { console.log('H54_BARRERA_PERMITE_POLITICA_MFA_CONTRACT=FAIL (1)'); process.exit(1); }
const cuerpo = src.slice(ini, fin);

const HOST = 'flqercbgpgmmfaakrwkc.supabase.co';
const llamadas = [];
const almacen = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() }; };
function Storage() {}
const ventana = {
  location: { hostname: 'chic-entremet-9107cf.netlify.app', href: 'https://chic-entremet-9107cf.netlify.app/', hash: '' },
  Storage,
  localStorage: Object.create(Storage.prototype),
  sessionStorage: Object.create(Storage.prototype),
  fetch: (url, init) => { llamadas.push({ url: String(url), metodo: (init && init.method) || 'GET' }); return Promise.resolve({ ok: true, status: 200 }); },
  setInterval: () => 0
};
Object.assign(Storage.prototype, almacen());
// Desde H-56 la lista de lecturas permitidas vive en puerta-arranque.js, que index.html carga antes que la barrera.
// Con H54_RESET (barrera antigua, que llevaba la lista dentro) no se carga.
const rutaArranque = path.join(raiz, 'puerta-arranque.js');
if (!process.env.H54_RESET && existsSync(rutaArranque)) new Function('window', `${await readFile(rutaArranque, 'utf8')}\nreturn true;`)(ventana);
new Function('window', `${cuerpo}\nreturn true;`)(ventana);

// producción: sin __instalacionSyncPermitida, la barrera está activa
async function intenta(ruta, metodo) {
  try { await ventana.fetch(`https://${HOST}${ruta}`, { method: metodo }); return 'pasa'; }
  catch (e) { return String(e && e.message); }
}
check('B0 la barrera está instalada y activa', ventana.fetch.__laPostResetNetworkGateV1 === true && ventana.__instalacionSyncPermitida !== true);
check('B1 POST rpc/mfa_politica_leer PASA (lectura del segundo factor)', (await intenta('/rest/v1/rpc/mfa_politica_leer', 'POST')) === 'pasa');
check('B2 los RPC de lectura anteriores siguen pasando', (await intenta('/rest/v1/rpc/obtener_generacion_instalacion', 'POST')) === 'pasa' && (await intenta('/rest/v1/rpc/obtener_contexto_operativo', 'POST')) === 'pasa');
check('B3 un POST de escritura sigue BLOQUEADO', (await intenta('/rest/v1/rpc/crear_venta', 'POST')) === 'POST_RESET_BARRIER_BLOCKED');
check('B4 una mutación sobre una tabla sigue BLOQUEADA', (await intenta('/rest/v1/pedidos', 'POST')) === 'POST_RESET_BARRIER_BLOCKED' && (await intenta('/rest/v1/pedidos', 'PATCH')) === 'POST_RESET_BARRIER_BLOCKED');
check('B5 no se abre por prefijo: un RPC con otro nombre parecido sigue bloqueado', (await intenta('/rest/v1/rpc/mfa_politica_leer_y_escribir', 'POST')) === 'POST_RESET_BARRIER_BLOCKED' && (await intenta('/rest/v1/rpc/x_mfa_politica_leer', 'POST')) === 'POST_RESET_BARRIER_BLOCKED');
check('B6 la política MFA de ESCRITURA sigue bloqueada', (await intenta('/rest/v1/rpc/mfa_politica_guardar', 'POST')) === 'POST_RESET_BARRIER_BLOCKED');
check('B7 las lecturas GET siguen pasando', (await intenta('/rest/v1/perfiles?select=rol', 'GET')) === 'pasa');

console.log(fallos === 0 ? 'H54_BARRERA_PERMITE_POLITICA_MFA_CONTRACT=PASS' : `H54_BARRERA_PERMITE_POLITICA_MFA_CONTRACT=FAIL (${fallos})`);
process.exitCode = fallos === 0 ? 0 : 1;
