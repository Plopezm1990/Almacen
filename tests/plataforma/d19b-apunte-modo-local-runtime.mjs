// D-19 (2.ª parte, 21/12/2026): lo apuntado en «modo local» sobrevive al primer inicio de sesión.
//
// La prueba visual del 21/12 mostró que el aviso de D-19 no llegaba a salir: en un navegador nunca usado, el primer
// inicio de sesión no conoce la generación del equipo y borra toda la copia local (apunte incluido); y si quedara algo,
// la copia sin dueño se aparta. Ahora, SOLO si el equipo nunca fue de nadie (sin generación, sin marca de dueño y sin
// contexto autenticado guardado), el apunte de D-19 (almacen__modo_local_cambios) se guarda antes de ese borrado y se
// devuelve cuando la copia ya es de la cuenta que entra. El resto de la copia se borra como siempre, y el programa
// preguntará después si se sube, se descarta o se decide más tarde.
//
// Se cargan los archivos REALES (candado previo, barrera temprana, parche de generación) en jsdom, como en p08.
//   CFG6_UI_DEPS=/tmp/cfg6deps node tests/plataforma/d19b-apunte-modo-local-runtime.mjs
// PLATAFORMA_PRELOCK y PLATAFORMA_EDGE (opcionales) permiten probar variantes rotas (mutantes).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const depsDir = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
if (!depsDir) {
  console.error('CFG6_UI_DEPS no está definido: indica una carpeta con node_modules (jsdom y fake-indexeddb).');
  process.exit(2);
}
const require = createRequire(join(resolve(depsDir), 'package.json'));
const { JSDOM, VirtualConsole } = require('jsdom');
const { IDBFactory } = require('fake-indexeddb');

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(resolve(REPO, f), 'utf8');
const PRELOCK = leer(process.env.PLATAFORMA_PRELOCK || 'owner-bootstrap-prelock.js');
const BARRERA = leer('reset-pruebas-preview.js');
const EDGE = leer(process.env.PLATAFORMA_EDGE || 'edge-auth-patch.js');

const resultados = [];
const ventanas = [];
const ok = (nombre, cond, det) => resultados.push({ nombre, ok: !!cond, det: cond ? undefined : det });
const A = 'aaaaaaaa-0000-4000-8000-00000000000a';
const B = 'bbbbbbbb-0000-4000-8000-00000000000b';
const GENERACION = 'gen-1';
const APUNTE_CLAVE = 'almacen__modo_local_cambios';
const APUNTE = JSON.stringify([{ key: 'proveedores', fecha: '2026-12-21T00:00:00.000Z', valor: JSON.stringify([{ id: 'pv1', nombre: 'Proveedor local' }]) }]);

async function pagina({ almacenInicial = {}, generacionLocal = null, generacionServidor = GENERACION, conArchivo = true } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>',
    { url: 'https://app.cliente.test/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole() });
  const w = dom.window;
  ventanas.push(w);
  if (conArchivo) Object.defineProperty(w, 'indexedDB', { value: new IDBFactory() });
  const crudoGet = w.Storage.prototype.getItem;
  const crudoSet = w.Storage.prototype.setItem;
  for (const [k, v] of Object.entries(almacenInicial)) crudoSet.call(w.localStorage, k, v);
  if (generacionLocal) crudoSet.call(w.localStorage, 'la_suite_installation_generation_v1', generacionLocal);
  w.NUBE_URL = 'https://qjqorixtkilwsndqayyx.supabase.co';
  w.NUBE_CLAVE = 'clave-de-prueba';
  w.fetch = async () => ({ ok: true, status: 200, text: async () => '{}', json: async () => ({}) });
  w.eval(PRELOCK);
  w.eval(BARRERA);
  w.getSupabaseClient = async () => ({ auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; } } });
  w.eval(EDGE);
  const supabase = { rpc: async (n) => (n === 'obtener_generacion_instalacion' ? { data: { generation: generacionServidor }, error: null } : { data: null, error: { message: 'no previsto' } }) };
  const todo = () => { const o = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); o[k] = crudoGet.call(w.localStorage, k); } return o; };
  return {
    w,
    get: (k) => crudoGet.call(w.localStorage, k),
    apartadas: (cuenta) => { const o = {}; const t = todo(); const p = `la_suite_copia_cuenta_v1:${cuenta}:`; for (const k of Object.keys(t)) if (k.startsWith(p)) o[k.slice(p.length)] = t[k]; return o; },
    entrar: (uid) => w.__prepararSesionPostReset(supabase, { user: { id: uid } })
  };
}

const COPIA_LOCAL = { [APUNTE_CLAVE]: APUNTE, 'almacen:proveedores': JSON.stringify([{ id: 'pv1', nombre: 'Proveedor local' }]), 'almacen:productos': '[]' };

// 1. Navegador nunca usado: el apunte sobrevive y el resto se borra como siempre.
for (const conArchivo of [true, false]) {
  const t = conArchivo ? '' : ' (sin IndexedDB)';
  const p = await pagina({ almacenInicial: COPIA_LOCAL, conArchivo });
  const r = await p.entrar(A);
  ok(`1a. primer inicio de sesión${t}: el apunte del modo local sigue ahí, byte a byte`, p.get(APUNTE_CLAVE) === APUNTE, p.get(APUNTE_CLAVE));
  ok(`1b. primer inicio de sesión${t}: el resto de la copia local se borra como antes`, p.get('almacen:proveedores') === null && p.get('almacen:productos') === null);
  ok(`1c. primer inicio de sesión${t}: la copia es de la cuenta que entra y no queda nada apartado «sin dueño»`, p.get('la_suite_copia_cuenta_dueno_v1') === A && Object.keys(p.apartadas('sin-dueno')).length === 0, JSON.stringify(r));
  const r2 = await p.entrar(A);
  ok(`1d. tras recargar${t}: nada cambia, el apunte sigue y la sincronización se abre`, r2.generacionCambiada === false && p.get(APUNTE_CLAVE) === APUNTE && p.w.__laOwnerBootstrapSyncState().syncSolicitada === true, JSON.stringify({ r2, apunte: p.get(APUNTE_CLAVE), sync: p.w.__laOwnerBootstrapSyncState() }));
}

// 2. Equipo de una instalación anterior (otra generación): el apunte se borra con todo lo demás.
{
  const p = await pagina({ almacenInicial: COPIA_LOCAL, generacionLocal: 'gen-0' });
  await p.entrar(A);
  ok('2. con una generación anterior el apunte NO sobrevive', p.get(APUNTE_CLAVE) === null);
}

// 3. Equipo que ya fue de una cuenta: el apunte viaja con esa cuenta y la nueva no lo hereda.
{
  const p = await pagina({ almacenInicial: { ...COPIA_LOCAL, la_suite_copia_cuenta_dueno_v1: A }, generacionLocal: GENERACION, conArchivo: false });
  await p.entrar(B);
  ok('3. entra otra cuenta: B no hereda el apunte y queda apartado con la copia de A', p.get(APUNTE_CLAVE) === null && p.apartadas(A)[APUNTE_CLAVE] === APUNTE);
}

// 4. Sin generación pero con señales de una cuenta anterior: no se conserva.
{
  const p = await pagina({ almacenInicial: { ...COPIA_LOCAL, la_suite_copia_cuenta_dueno_v1: A } });
  await p.entrar(A);
  ok('4a. con marca de dueño (aunque falte la generación) el apunte NO sobrevive', p.get(APUNTE_CLAVE) === null);
  const q = await pagina({ almacenInicial: { ...COPIA_LOCAL, chocoloyos_contexto_operativo_seguro_v1: JSON.stringify({ userId: A, contexto: { rol: 'Propietario' } }) } });
  await q.entrar(A);
  ok('4b. con un contexto autenticado guardado el apunte NO sobrevive', q.get(APUNTE_CLAVE) === null);
}

// 5. Un apunte con forma extraña no se devuelve.
{
  const p = await pagina({ almacenInicial: { ...COPIA_LOCAL, [APUNTE_CLAVE]: '{"no":"es una lista"}' } });
  await p.entrar(A);
  ok('5. un apunte que no es una lista de cambios no se devuelve', p.get(APUNTE_CLAVE) === null);
}

const fallos = resultados.filter((r) => !r.ok);
for (const r of resultados) console.log(`${r.ok ? 'OK ' : 'FALLO'} ${r.nombre}${r.ok ? '' : ' → ' + (typeof r.det === 'string' ? r.det : JSON.stringify(r.det))}`);
console.log(`D19B_APUNTE_MODO_LOCAL: ${resultados.length - fallos.length}/${resultados.length}`);
for (const w of ventanas) { try { w.close(); } catch {} }
if (fallos.length) process.exit(1);
console.log('D19B_APUNTE_MODO_LOCAL_RUNTIME=PASS');
