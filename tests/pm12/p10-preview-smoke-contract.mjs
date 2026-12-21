import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const resetSource = fs.readFileSync(new URL('../../reset-pruebas-preview.js', import.meta.url), 'utf8');
const indexSource = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const stockAtomicoSource = fs.readFileSync(new URL('../../pm12-stock-atomico-v1.js', import.meta.url), 'utf8');
const fuenteSource = fs.readFileSync(new URL('../../fuente.js', import.meta.url), 'utf8');
const fuenteRecoverySource = fs.readFileSync(new URL('../../source-recovery/fuente-recuperado.js', import.meta.url), 'utf8');

for (const [nombre, codigo] of [['fuente.js', fuenteSource], ['source-recovery/fuente-recuperado.js', fuenteRecoverySource]]) {
  assert.match(codigo, /return \{ crearProductoEnConteo, iniciarConteo, iniciarConteoEspacial,/,
    `${nombre}: crearLogicaConteos debe exponer iniciarConteoEspacial`);
  assert.match(codigo, /function InventarioCiego\(\{[^}]*iniciarConteoEspacial/,
    `${nombre}: InventarioCiego debe aceptar iniciarConteoEspacial`);
  assert.match(codigo, /rpc\("pm12_cerrar_conteo"/, `${nombre}: el cierre documental debe usar el contrato servidor`);
  assert.match(codigo, /operation_id,empresa_id,local_id,payload/, `${nombre}: la recuperación debe enlazar la operación espacial`);
  assert.match(codigo, /_pm12OperacionId/, `${nombre}: la recuperación debe conservar el identificador de operación`);
  assert.match(codigo, /cliente_remoto_no_disponible/, `${nombre}: nube activa sin cliente no puede confirmar localmente`);
  assert.match(codigo, /_pm12CierrePendiente/, `${nombre}: un reintento debe conservar la identidad del cierre`);
}
console.log('P10_INVENTARIO_ESPACIAL_UI_WIRING=PASS');

function createStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    get length() { return data.size; },
    key(i) { return [...data.keys()][i] ?? null; },
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(String(k), String(v)); },
    removeItem(k) { data.delete(k); },
    snapshot() { return Object.fromEntries(data); }
  };
}

function runReset(hostname) {
  const calls = [];
  const storage = createStorage({ 'almacen:conteos': JSON.stringify([{ id: 'viejo' }]) });
  const head = { appendChild() {} };
  const document = {
    head,
    documentElement: head,
    createElement() { return { src: '', async: true, setAttribute() {} }; }
  };
  const fakeFetch = async (input) => {
    calls.push(typeof input === 'string' ? input : input?.url || '');
    return { ok: true, status: 200, url: calls.at(-1) };
  };
  // sessionStorage y setInterval: reset-pruebas-preview.js ganó, en una
  // ronda posterior (barrera temprana post-reset, hotfix legítimo), una
  // ruta que usa ambas APIs reales del navegador en window incluso fuera
  // de Deploy Preview (la ruta de producción). Un navegador real siempre
  // las tiene; setInterval se simula sin ejecutar el callback (en un
  // navegador real tampoco se ejecuta de forma síncrona antes de que
  // termine este mismo tick), que es el comportamiento real, no un atajo.
  const window = {
    location: { hostname, href: `https://${hostname}/` },
    localStorage: storage,
    sessionStorage: createStorage(),
    fetch: fakeFetch,
    setInterval: () => 0,
    console
  };
  const sandbox = { window, document, localStorage: storage, console, URL, Promise, Error };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(resetSource, sandbox, { filename: 'reset-pruebas-preview.js' });
  return { window, storage, calls };
}

const preview = runReset('deploy-preview-999--chic-entremet-9107cf.netlify.app');
assert.equal(preview.window.__modoPruebasQA, true);
assert.equal(preview.window.__modoPruebasLocal, false);
assert.equal(preview.window.__qaFetchProduccionBloqueado, true);
assert.equal(preview.window.__resetPruebasEjecutado, true);
assert.ok(JSON.parse(preview.storage.getItem('almacen:empresas')).length > 0);
assert.ok(JSON.parse(preview.storage.getItem('almacen:locales')).length > 0);
assert.ok(JSON.parse(preview.storage.getItem('almacen:productos')).length > 0);
assert.equal(JSON.parse(preview.storage.getItem('almacen:localActivoId')), 'QA-A1');
console.log('P10_PREVIEW_QA_BOOTSTRAP=PASS');

const manualQaAlias = runReset('qa-fase2-20261102--chic-entremet-9107cf.netlify.app');
assert.equal(manualQaAlias.window.__modoPruebasQA, true);
assert.equal(manualQaAlias.window.__modoPruebasLocal, false);
assert.equal(manualQaAlias.window.__qaFetchProduccionBloqueado, true);
console.log('P10_MANUAL_QA_ALIAS_BOOTSTRAP=PASS');

const prodHost = resetSource.match(/var SUPABASE_PROD_HOST = "([^"]+)";/)?.[1];
const qaHost = resetSource.match(/var SUPABASE_QA_HOST = "([^"]+)";/)?.[1];
assert.ok(prodHost && qaHost && prodHost !== qaHost);
await assert.rejects(
  preview.window.fetch(`https://${prodHost}/rest/v1/objeto-no-inventariado`),
  /QA_BLOCKED_PRODUCTION_SUPABASE/
);
assert.equal(preview.calls.length, 0, 'Una salida productiva desconocida no debe llegar al fetch original');
const known = await preview.window.fetch(`https://${prodHost}/functions/v1/importar-albaran`);
assert.equal(known.ok, true);
assert.equal(preview.calls.length, 1);
assert.equal(new URL(preview.calls[0]).hostname, qaHost);
assert.equal(new URL(preview.calls[0]).pathname, '/functions/v1/importar-albaran');
console.log('P10_PREVIEW_PRODUCCION_BLOQUEADA_Y_EDGE_QA=PASS');

const production = runReset('chic-entremet-9107cf.netlify.app');
assert.notEqual(production.window.__modoPruebasQA, true, 'El dominio productivo no puede activar el modo QA');
assert.equal(production.storage.getItem('almacen:conteos'), JSON.stringify([{ id: 'viejo' }]));
console.log('P10_PRODUCCION_NO_RESETEADA=PASS');

const localScripts = [...indexSource.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/g)]
  .map(m => m[1])
  .filter(src => !/^https?:\/\//i.test(src))
  .map(src => src.split('?')[0].replace(/^\.\//, ''))
  .filter(src => src.endsWith('.js'));
assert.ok(localScripts.length > 0, 'No se detectaron assets JavaScript locales');
for (const rel of localScripts) {
  assert.ok(!rel.startsWith('../'), `Asset fuera de la raiz: ${rel}`);
  assert.equal(fs.existsSync(new URL('../../' + rel, import.meta.url)), true, `Asset local ausente: ${rel}`);
}
assert.equal((indexSource.match(/pm12-conteo-estados-v1\.js/g) || []).length, 1);
assert.equal((indexSource.match(/pm12-stock-atomico-v1\.js/g) || []).length, 1);
assert.equal((indexSource.match(/pm12-p09-historial-informes-movil-v1\.js/g) || []).length, 1);
console.log('P10_INDEX_ASSETS_PM12=PASS');

const rpcCalls = [];
const atomicoWindow = {
  getSupabaseClient: async () => ({
    async rpc(name, args) {
      rpcCalls.push({ name, args });
      return { data: { ok: true, conteo: {}, ajustados: 0, traspasados: [] }, error: null };
    }
  })
};
const atomicoSandbox = { window: atomicoWindow, globalThis: atomicoWindow };
vm.createContext(atomicoSandbox);
vm.runInContext(stockAtomicoSource, atomicoSandbox, { filename: 'pm12-stock-atomico-v1.js' });
const permiso = { empresaId: 'QA-EMP-A', localId: 'QA-A2' };
const conteoEspacial = {
  id: 'p10-espacial', empresaId: permiso.empresaId, localId: permiso.localId,
  cerradoEn: '2026-12-18T12:00:00.000Z', estado: 'COMPLETADO',
  modeloStock: 'ESPACIOS', espaciosIds: ['almacen-1'], items: []
};
const basesEspaciales = [{ productoId: 'agua', espacioId: 'almacen-1', conteo: 3, cantidadBase: 2, revisionBase: 'rev-1' }];
const spatialApplied = await atomicoWindow.__pm12StockAtomico.aplicar(
  conteoEspacial, [], basesEspaciales, permiso,
  'pm12-ajuste-conteo:p10-espacial:2026-12-18T12:00:00.000Z'
);
assert.equal(spatialApplied.ok, true);
assert.equal(rpcCalls.at(-1).name, 'pm12_confirmar_ajuste_stock_espacios');
assert.equal(rpcCalls.at(-1).args.p_bases[0].espacioId, 'almacen-1');
const spatialCancelled = await atomicoWindow.__pm12StockAtomico.cancelar(
  Object.assign({}, conteoEspacial, {
    ajustesAplicados: true,
    ajustesOperationId: 'pm12-ajuste-conteo:p10-espacial:2026-12-18T12:00:00.000Z'
  }),
  { operationId: 'pm12-cancelar-conteo:p10-espacial:2026-12-18T12:00:00.000Z', motivo: 'Ensayo', responsable: 'P10' },
  permiso
);
assert.equal(spatialCancelled.ok, true);
assert.equal(rpcCalls.at(-1).name, 'pm12_cancelar_conteo_stock_espacios');
const documentalCancelled = await atomicoWindow.__pm12StockAtomico.cancelar(
  conteoEspacial,
  { operationId: 'pm12-cancelar-conteo:p10-espacial:2026-12-18T12:00:00.000Z', motivo: 'Antes de aplicar', responsable: 'P10' },
  permiso
);
assert.equal(documentalCancelled.ok, true);
assert.equal(rpcCalls.at(-1).name, 'pm12_cancelar_conteo');
console.log('P10_PM12_SPATIAL_ADAPTER=PASS');
