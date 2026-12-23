/**
 * Contrato de H-55: el arranque de la aplicación tiene un orden, unos dueños de avisos y unas llamadas conocidos.
 *
 *   node tests/rediseno/h55-arranque-contrato.mjs
 *   H55_INDEX=/ruta/otro/index.html node tests/rediseno/h55-...        (comprobar que un orden distinto falla)
 *   H55_RESET=/ruta/otro/reset-pruebas-preview.js node tests/rediseno/h55-...
 *
 * Contexto: el 29-30/11/2026 la barrera post-reset bloqueó el RPC `mfa_politica_leer` que el arranque necesitaba (H-54). QA no lo vio porque en
 * Deploy Preview la barrera está apagada. Este contrato no cambia nada: fija el estado actual para que un script nuevo, un orden distinto, un escritor
 * nuevo de un aviso global o una llamada nueva al servidor del arranque SIN clasificar fallen en CI. Cada RPC se comprueba además contra la barrera real
 * (con la protección activa, como en producción) y su clase tiene que coincidir con lo que la barrera hace hoy.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const leer = (f) => readFile(path.join(raiz, f), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

const ORDEN_ARRANQUE = [
  'puerta-arranque.js', 'owner-bootstrap-prelock.js', 'reset-pruebas-preview.js', 'index-storage-bootstrap.js', 'server-authority-storage-bridge.js',
  'appcc-authority-storage-bridge.js', 'index-loader.js', 'pm12-conteo-estados-v1.js', 'pm12-stock-atomico-v1.js', 'inventario-motor-stock-v1.js',
  'pm12-p09-historial-informes-movil-v1.js', 'edge-auth-patch.js', 'ui-context-bridge.js', 'plataforma-panel.js', 'owner-bootstrap-post-reset.js'
];
// quién puede ESCRIBIR (window.__X = ...) cada aviso compartido del arranque
const DUENOS = {
  __instalacionSyncPermitida: ['owner-bootstrap-prelock.js', 'edge-auth-patch.js', 'owner-bootstrap-post-reset.js'],
  __modoPruebasQA: ['reset-pruebas-preview.js'],
  __nubeActiva: ['index-storage-bootstrap.js', 'fuente.js']
};

// ---------- A: orden de carga ----------
const index = await readFile(process.env.H55_INDEX || path.join(raiz, 'index.html'), 'utf8');
const scripts = [...index.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1].replace(/^\.\//, '').split('?')[0]);
const posApp = scripts.indexOf('fuente.js');
const previos = posApp > 0 ? scripts.slice(0, posApp) : [];
check('A0 index.html carga fuente.js', posApp > 0);
check('A1 los scripts previos a la aplicación son exactamente los esperados y en este orden',
  JSON.stringify(previos) === JSON.stringify(ORDEN_ARRANQUE), `encontrados: ${previos.join(', ')}`);
check('A2 la barrera (reset-pruebas-preview.js) carga antes que cualquier script que llame al servidor',
  previos.indexOf('reset-pruebas-preview.js') >= 0 && previos.indexOf('reset-pruebas-preview.js') < previos.indexOf('index-storage-bootstrap.js'));

// ---------- B: dueños de los avisos compartidos ----------
const fuentes = {};
for (const f of [...ORDEN_ARRANQUE, 'fuente.js']) fuentes[f] = await leer(f);
for (const [aviso, permitidos] of Object.entries(DUENOS)) {
  const escritores = Object.entries(fuentes)
    .filter(([, t]) => new RegExp(`window\\.${aviso}\\s*=(?!=)`).test(t) || new RegExp(`defineProperty\\(window,\\s*"${aviso}"`).test(t))
    .map(([f]) => f);
  const extra = escritores.filter((f) => !permitidos.includes(f));
  check(`B ${aviso}: ningún escritor fuera de [${permitidos.join(', ')}]`, extra.length === 0, extra.length ? `escritores nuevos: ${extra.join(', ')}` : '');
}

// ---------- C: llamadas al servidor del arranque ----------
const fixture = JSON.parse(await leer('tests/rediseno/fixtures/arranque-rpc.json'));
const CLASES = ['permitida_en_barrera', 'tras_validar', 'canal_bootstrap', 'a_verificar'];
const entradas = Object.entries(fixture).filter(([n]) => !n.startsWith('_'));
const rpcs = {};
for (const f of ORDEN_ARRANQUE) for (const m of fuentes[f].matchAll(/\brpc\(\s*["']([a-z][a-z0-9_]*)["']/g)) (rpcs[m[1]] ??= new Set()).add(f);
const sinClasificar = Object.keys(rpcs).filter((n) => !fixture[n]);
check('C1 toda llamada .rpc("...") de los scripts de arranque está clasificada', sinClasificar.length === 0,
  sinClasificar.map((n) => `${n} (en ${[...rpcs[n]].join(', ')})`).join('; '));
const obsoletas = entradas.filter(([n, v]) => !(fuentes[v.script] || '').includes(`"${n}"`) && !(fuentes[v.script] || '').includes(`'${n}'`));
check('C2 toda entrada clasificada sigue existiendo en su script', obsoletas.length === 0, obsoletas.map(([n]) => n).join(', '));
const claseMala = entradas.filter(([, v]) => !CLASES.includes(v.clase));
check('C3 toda clase es una de las cuatro conocidas', claseMala.length === 0, claseMala.map(([n]) => n).join(', '));
const enOtroScript = Object.entries(rpcs).filter(([n, fs]) => fixture[n] && ![...fs].includes(fixture[n].script));
check('C4 el script declarado de cada RPC es donde se llama', enOtroScript.length === 0, enOtroScript.map(([n]) => n).join(', '));

// ---------- D: cada clase coincide con lo que la barrera REAL hace hoy (protección activa, como producción) ----------
const reset = await readFile(process.env.H55_RESET || path.join(raiz, 'reset-pruebas-preview.js'), 'utf8');
const ini = reset.indexOf('(function instalarBarreraTempranaPostReset() {');
const fin = reset.indexOf('// PM11 P10');
check('D0 se localiza la barrera temprana', ini >= 0 && fin > ini);
if (ini >= 0 && fin > ini) {
  function Storage() {}
  Object.assign(Storage.prototype, { getItem: () => null, setItem() {}, removeItem() {}, clear() {} });
  const ventana = {
    location: { hostname: 'chic-entremet-9107cf.netlify.app', href: 'https://chic-entremet-9107cf.netlify.app/', hash: '' },
    Storage, localStorage: Object.create(Storage.prototype), sessionStorage: Object.create(Storage.prototype),
    fetch: () => Promise.resolve({ ok: true, status: 200 }), setInterval: () => 0
  };
  // puerta-arranque.js se carga antes que la barrera (H-56): es quien guarda la lista de lecturas permitidas.
  new Function('window', `${fuentes['puerta-arranque.js']}\nreturn true;`)(ventana);
  new Function('window', `${reset.slice(ini, fin)}\nreturn true;`)(ventana);
  check('D1 la barrera está activa en esta prueba (host de producción, sin instalación validada)',
    ventana.fetch.__laPostResetNetworkGateV1 === true && ventana.__instalacionSyncPermitida !== true);
  const pasa = async (n) => {
    try { await ventana.fetch(`https://flqercbgpgmmfaakrwkc.supabase.co/rest/v1/rpc/${n}`, { method: 'POST' }); return true; } catch { return false; }
  };
  for (const [n, v] of entradas) {
    const deja = await pasa(n);
    const esperado = v.clase === 'permitida_en_barrera';
    check(`D ${n} [${v.clase}]: la barrera ${deja ? 'lo deja pasar' : 'lo bloquea'}`, deja === esperado,
      deja === esperado ? '' : esperado ? 'está clasificado como permitido y la barrera lo bloquea' : 'la barrera lo deja pasar: reclasificar como permitida_en_barrera');
  }
}

console.log(fallos === 0 ? 'H55_ARRANQUE_CONTRATO=PASS' : `H55_ARRANQUE_CONTRATO=FAIL (${fallos})`);
process.exitCode = fallos === 0 ? 0 : 1;
