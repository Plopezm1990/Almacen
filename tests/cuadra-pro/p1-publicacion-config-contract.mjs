#!/usr/bin/env node
// CUADRA PRO · fase 1 (integración): cómo se publica el módulo en cada entorno de Netlify.
//
// - CUADRA PRO queda APAGADO por defecto: sin variables, la web publicada no enseña ninguna entrada.
// - Se enciende por entorno con CUADRA_PRO_ACTIVO=1 (vista previa de QA primero) y, si el servicio
//   de propuestas está desplegado, CUADRA_PRO_API_URL=https://… (solo HTTPS, sin usuario, ni
//   parámetros, ni localhost). La build escribe cuadra-pro/config.json y añade ese origen, y solo
//   ese, a connect-src. Un valor raro PARA la build: no se publica una CSP rota ni abierta.
// - El código Python del servicio (services/) no se publica en la web.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const leer = (r) => readFile(path.join(raiz, r), 'utf8');

let fallos = 0;
const casos = [];
async function caso(nombre, fn) {
  try { await fn(); casos.push(nombre); console.log(`[OK]   ${nombre}`); }
  catch (e) { fallos += 1; console.log(`[FAIL] ${nombre} :: ${e.message.split('\n')[0]}`); }
}

let mod = null;
try { mod = await import('../../.github/scripts/cuadra-pro-publicacion.mjs'); }
catch (e) { console.log(`[FAIL] existe .github/scripts/cuadra-pro-publicacion.mjs :: ${e.code || e.message}`); fallos += 1; }
const { renderHeadersForContext } = await import('../../.github/scripts/netlify-csp.mjs');
const plantilla = await leer('_headers');
const connect = (h) => (h.match(/connect-src([^;]*);/) || [])[1] || '';

if (mod) {
  const { configCuadraProPublicada, textoConfigCuadraPro, CUADRA_PRO_CONFIG_PATH } = mod;

  await caso('la ruta publicada es cuadra-pro/config.json', () => {
    assert.equal(CUADRA_PRO_CONFIG_PATH, 'cuadra-pro/config.json');
  });

  await caso('sin variables: apagado y sin servicio', () => {
    assert.deepEqual(configCuadraProPublicada({}), { activo: false, apiUrl: '' });
  });

  await caso('el archivo del repositorio es exactamente el de «apagado»', async () => {
    assert.equal(await leer('cuadra-pro/config.json'), textoConfigCuadraPro(configCuadraProPublicada({})));
  });

  await caso('CUADRA_PRO_ACTIVO=1 sin servicio: encendido sin propuestas', () => {
    assert.deepEqual(configCuadraProPublicada({ CUADRA_PRO_ACTIVO: '1' }), { activo: true, apiUrl: '' });
    assert.deepEqual(configCuadraProPublicada({ CUADRA_PRO_ACTIVO: 'true' }), { activo: true, apiUrl: '' });
  });

  await caso('0, false o vacío: apagado; otro valor para la build', () => {
    for (const v of ['0', 'false', '', '  ']) assert.equal(configCuadraProPublicada({ CUADRA_PRO_ACTIVO: v }).activo, false, v);
    for (const v of ['si', 'yes', '2', 'TRUEE']) assert.throws(() => configCuadraProPublicada({ CUADRA_PRO_ACTIVO: v }), /CUADRA_PRO_ACTIVO_INVALIDO/, v);
  });

  await caso('servicio HTTPS válido: se normaliza sin barra final', () => {
    assert.deepEqual(
      configCuadraProPublicada({ CUADRA_PRO_ACTIVO: '1', CUADRA_PRO_API_URL: 'https://cuadra-api.ejemplo.test/' }),
      { activo: true, apiUrl: 'https://cuadra-api.ejemplo.test' },
    );
    assert.equal(
      configCuadraProPublicada({ CUADRA_PRO_ACTIVO: '1', CUADRA_PRO_API_URL: 'https://api.ejemplo.test/cuadra' }).apiUrl,
      'https://api.ejemplo.test/cuadra',
    );
  });

  await caso('servicio con el módulo apagado: no se publica ni se abre la CSP', () => {
    assert.deepEqual(configCuadraProPublicada({ CUADRA_PRO_API_URL: 'https://cuadra-api.ejemplo.test' }), { activo: false, apiUrl: '' });
  });

  await caso('direcciones peligrosas o raras paran la build', () => {
    for (const malo of [
      'http://cuadra-api.ejemplo.test',
      'https://usuario:clave@cuadra-api.ejemplo.test',
      'https://cuadra-api.ejemplo.test?x=1',
      'https://cuadra-api.ejemplo.test/#a',
      'javascript:alert(1)',
      'https://localhost:8000',
      'https://127.0.0.1',
      'https://cuadra-api.ejemplo.test; script-src *',
      "https://cuadra-api.ejemplo.test 'unsafe-inline'",
      'https://*.ejemplo.test',
      'https://cuadra api.ejemplo.test',
    ]) {
      assert.throws(() => configCuadraProPublicada({ CUADRA_PRO_ACTIVO: '1', CUADRA_PRO_API_URL: malo }), /CUADRA_PRO_API_URL_INVALIDA/, malo);
    }
  });

  await caso('CSP: el origen del servicio entra solo en connect-src, una vez, y el entorno de Supabase no cambia', () => {
    const apiUrl = 'https://cuadra-api.ejemplo.test/cuadra';
    const qa = renderHeadersForContext(plantilla, 'deploy-preview', { cuadraProApiUrl: apiUrl });
    const prod = renderHeadersForContext(plantilla, 'production', { cuadraProApiUrl: apiUrl });
    assert.match(connect(qa), /qjqorixtkilwsndqayyx/);
    assert.doesNotMatch(connect(qa), /flqercbgpgmmfaakrwkc/);
    assert.match(connect(prod), /flqercbgpgmmfaakrwkc/);
    for (const h of [qa, prod]) {
      assert.equal(h.split('https://cuadra-api.ejemplo.test').length - 1, 1, 'una sola aparición');
      assert.ok(connect(h).includes(' https://cuadra-api.ejemplo.test'), 'en connect-src, sin la ruta');
      assert.ok(!h.includes('/cuadra;') && !h.includes('ejemplo.test/cuadra'), 'sin la ruta');
      assert.match(h, /frame-ancestors 'none'/);
      assert.match(h, /script-src 'self';/);
    }
  });

  await caso('CSP sin servicio: idéntica a la de siempre', () => {
    assert.equal(renderHeadersForContext(plantilla, 'deploy-preview', { cuadraProApiUrl: '' }), renderHeadersForContext(plantilla, 'deploy-preview'));
  });

  await caso('CSP: un origen inválido que llegue por otro camino no entra', () => {
    assert.throws(() => renderHeadersForContext(plantilla, 'deploy-preview', { cuadraProApiUrl: 'https://a.test; script-src *' }), /CUADRA_PRO_API_URL_INVALIDA/);
  });

  await caso('la build escribe la configuración y pasa el servicio a la CSP', async () => {
    const build = await leer('.github/scripts/build-netlify-publish.mjs');
    assert.match(build, /from '\.\/cuadra-pro-publicacion\.mjs'/);
    assert.match(build, /configCuadraProPublicada\(process\.env\)/);
    assert.match(build, /CUADRA_PRO_CONFIG_PATH/);
    assert.match(build, /cuadraProApiUrl/);
  });
}

await caso('services/ (código del servicio) no se publica en la web', async () => {
  const build = await leer('.github/scripts/build-netlify-publish.mjs');
  const frontera = await leer('tests/netlify-publish-boundary.mjs');
  const lista = (t) => (t.match(/excludedRootEntries = new Set\(\[([\s\S]*?)\]\)/) || [])[1] || '';
  assert.match(lista(build), /'services'/);
  assert.match(lista(frontera), /'services'/);
  assert.match(frontera, /'services\/'/, 'services/ entre las rutas prohibidas');
  assert.match(frontera, /configCuadraProPublicada/, 'la frontera espera la configuración generada');
});

console.log(fallos ? `P1_PUBLICACION_FALLOS=${fallos}` : `CUADRA_PRO_P1_PUBLICACION_OK casos=${casos.length}`);
process.exit(fallos ? 1 : 0);
