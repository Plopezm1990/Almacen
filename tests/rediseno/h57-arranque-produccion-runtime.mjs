// Prueba de EJECUCIÓN del arranque tal como corre en producción (H-57, tarea 3 del plan «puerta única de arranque»).
//
// Carga en jsdom, con el host de producción (la barrera post-reset ACTIVA, no como en Deploy Preview), los scripts REALES del
// arranque en el orden de index.html: puerta-arranque.js, owner-bootstrap-prelock.js, reset-pruebas-preview.js,
// server-authority-storage-bridge.js, edge-auth-patch.js, ui-context-bridge.js, plataforma-panel.js y owner-bootstrap-post-reset.js.
// fuente.js no se carga: se simula lo único que aporta al arranque (window.__nubeActiva y window.getSupabaseClient). El cliente de
// Supabase simulado manda cada llamada por window.fetch, así que atraviesa la barrera igual que el cliente real.
//
//   E1  el Propietario entra: ninguna lectura permitida es rechazada, la comprobación del segundo factor termina sin aviso de
//       bloqueo, la instalación queda validada y no hay recargas;
//   E2  una escritura antes de validar es rechazada por la barrera (y después de validar ya no);
//   E3  con el servidor de validación caído la aplicación queda bloqueada, con 0 o 1 recargas (sin bucle);
//   E4  los dos RPC «a_verificar» de arranque-rpc.json: qué pasa si se llaman antes de validar (informa del hallazgo y exige
//       que el resultado falle cerrado y que no deje la app atada al camino antiguo después de validar).
//
// Detecta el incidente del 29-30/11/2026: con la barrera anterior a H-54 (sin mfa_politica_leer en la lista) E1 falla.
//   git show 3509d901:reset-pruebas-preview.js > /tmp/reset-pre-h54.js
//   H57_RESET=/tmp/reset-pre-h54.js CFG6_UI_DEPS=... node tests/rediseno/h57-arranque-produccion-runtime.mjs   → FAIL
//
// Necesita jsdom: CFG6_UI_DEPS (o CFG6E_UI_DEPS) = carpeta con node_modules que contenga jsdom.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const depsDir = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
if (!depsDir) {
  console.error('CFG6_UI_DEPS no está definido: indica una carpeta con node_modules que contenga jsdom.');
  process.exit(2);
}
const require = createRequire(join(resolve(depsDir), 'package.json'));
const { JSDOM, VirtualConsole } = require('jsdom');

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(resolve(REPO, f), 'utf8');
const SCRIPTS = {
  puerta: leer('puerta-arranque.js'),
  prelock: leer('owner-bootstrap-prelock.js'),
  reset: readFileSync(process.env.H57_RESET || resolve(REPO, 'reset-pruebas-preview.js'), 'utf8'),
  autoridad: leer('server-authority-storage-bridge.js'),
  edge: leer('edge-auth-patch.js'),
  contextoUi: leer('ui-context-bridge.js'),
  panel: leer('plataforma-panel.js'),
  flujo: leer('owner-bootstrap-post-reset.js')
};
const FIXTURE = JSON.parse(leer('tests/rediseno/fixtures/arranque-rpc.json'));
const clase = (n) => (FIXTURE[n] && FIXTURE[n].clase) || 'sin_clasificar';

const resultados = [];
const ok = (nombre, cond, det) => resultados.push({ nombre, ok: !!cond, det: cond ? undefined : det });
const informes = [];
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
async function esperar(cond, ms = 4000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    try { if (cond()) return true; } catch {}
    await dormir(10);
  }
  return false;
}

const BASE = 'https://flqercbgpgmmfaakrwkc.supabase.co';
const HOST_PRODUCCION = 'https://chic-entremet-9107cf.netlify.app/';
const BLOQ = 'POST_RESET_BARRIER_BLOCKED';
const CONTEXTO_UI = { state: 'ready', generation: 'gen-1', local_id: 'l1', permite_todos_locales: true, empresas: [{ id: 'e1', razonSocial: 'Mi empresa', activo: true }], locales: [{ id: 'l1', empresaId: 'e1', nombre: 'Local 1', activo: true }] };
const ventanas = [];

// Monta una página de producción con sesión de Propietario. `servidor` permite cambiar respuestas; `escalaTiempo` divide las esperas
// de los scripts (solo para E4, donde el código espera 10 s antes de su respaldo).
function arranque({ servidor = {}, escalaTiempo = 1, trasRecargaValidada = false } = {}) {
  let recargas = 0;
  const avisos = [];
  const consola = new VirtualConsole();
  consola.on('jsdomError', (e) => { if (/navigation/i.test(String(e && e.message))) recargas += 1; });
  consola.on('warn', (...a) => avisos.push(a.map(String).join(' ')));
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div><div id="cargando">Cargando</div></body></html>',
    { url: HOST_PRODUCCION, pretendToBeVisual: true, runScripts: 'outside-only', virtualConsole: consola });
  ventanas.push(dom);
  const w = dom.window;
  if (escalaTiempo !== 1) {
    const st = w.setTimeout.bind(w);
    w.setTimeout = (f, ms, ...a) => st(f, Math.ceil((Number(ms) || 0) / escalaTiempo), ...a);
  }

  // ---- servidor simulado (el fetch «nativo» que verán el candado y la barrera) ----
  const red = [];
  const respuesta = (status, datos) => ({
    ok: status >= 200 && status < 300, status, headers: { get: () => null },
    text: async () => (datos === undefined ? '' : JSON.stringify(datos)), json: async () => datos
  });
  const estado = {
    generacionCaida: !!servidor.generacionCaida,
    mfa: servidor.mfa || { exigida_para_mi: false }
  };
  const RPC = {
    mfa_politica_leer: () => estado.mfa,
    obtener_generacion_instalacion: () => (estado.generacionCaida ? Object.assign(new Error('servicio no disponible'), { status: 503 }) : { generation: 'gen-1' }),
    obtener_estado_instalacion: () => ({ state: 'ready', generation: 'gen-1' }),
    obtener_contexto_instalacion_ui: () => (servidor.contextoNoListo ? Object.assign(new Error('Instalación no preparada para la UI'), { status: 400 }) : CONTEXTO_UI),
    obtener_contexto_operativo: () => ({ rol: 'Propietario', empresaId: 'e1', localId: 'l1', permiteTodosLocales: true }),
    plataforma_estado: () => ({ es_admin: false, plataforma_activa: true }),
    plataforma_mi_estado_password: () => ({ ok: true, pendiente: false }),
    p2_server_authority_capabilities: () => ({ personal: 'pm11', fichajes: 'pm13', legacyPersistence: false })
  };
  const TABLAS = { perfiles: [{ rol: 'Propietario', activo: true }], empleados: [] };
  w.NUBE_URL = BASE;
  w.NUBE_CLAVE = 'clave-publica-de-prueba';
  w.fetch = async (url, init) => {
    const u = new URL(String(url));
    const m = u.pathname.match(/^\/rest\/v1\/rpc\/([a-z0-9_]+)$/);
    const t = u.pathname.match(/^\/rest\/v1\/([a-z0-9_]+)$/);
    const nombre = m ? m[1] : t ? 'tabla:' + t[1] : u.pathname;
    red.push({ nombre, metodo: (init && init.method) || 'GET', validada: w.__instalacionSyncPermitida === true });
    if (m && RPC[m[1]]) {
      const r = RPC[m[1]]();
      return r instanceof Error ? respuesta(r.status || 500, { message: r.message }) : respuesta(200, r);
    }
    if (t && TABLAS[t[1]]) return respuesta(200, TABLAS[t[1]]);
    return respuesta(404, { message: `no previsto en la prueba: ${nombre}` });
  };

  // ---- cliente de Supabase simulado: todo sale por window.fetch EN EL MOMENTO de la llamada (barrera incluida) ----
  const bloqueos = [];
  async function llamar(nombre, url, init) {
    try {
      const r = await w.fetch(url, init);
      const txt = await r.text();
      const datos = txt ? JSON.parse(txt) : null;
      return r.ok ? { data: datos, error: null } : { data: null, error: { message: (datos && datos.message) || `HTTP ${r.status}`, status: r.status } };
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (msg === BLOQ) bloqueos.push({ nombre, validada: w.__instalacionSyncPermitida === true });
      return { data: null, error: { message: msg } };
    }
  }
  const cabeceras = { apikey: 'clave-publica-de-prueba', Authorization: 'Bearer token-1', 'Content-Type': 'application/json' };
  function consulta(tabla) {
    let cols = '*';
    const q = {
      select(c) { cols = c || '*'; return q; },
      eq() { return q; },
      async maybeSingle() {
        const r = await llamar('tabla:' + tabla, `${BASE}/rest/v1/${tabla}?select=${encodeURIComponent(cols)}`, { method: 'GET', headers: cabeceras });
        return r.error ? r : { data: Array.isArray(r.data) ? r.data[0] || null : r.data, error: null };
      },
      then(res, rej) { return llamar('tabla:' + tabla, `${BASE}/rest/v1/${tabla}?select=${encodeURIComponent(cols)}`, { method: 'GET', headers: cabeceras }).then(res, rej); }
    };
    return q;
  }
  const sesion = { access_token: 'token-1', user: { id: 'u-1', email: 'propietario@test.com', user_metadata: {} } };
  const oyentes = [];
  const supabase = {
    rpc: (n, args) => llamar(n, `${BASE}/rest/v1/rpc/${n}`, { method: 'POST', headers: cabeceras, body: JSON.stringify(args || {}) }),
    from: consulta,
    auth: {
      getSession: async () => ({ data: { session: sesion } }),
      onAuthStateChange: (cb) => { oyentes.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      signOut: async () => ({ error: null }),
      getUser: async () => ({ data: { user: sesion.user } }),
      mfa: {
        // Propietario sin factor inscrito (producción hoy): decide la política del servidor (mfa_politica_leer).
        getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null }),
        listFactors: async () => ({ data: { totp: [], phone: [] }, error: null })
      }
    }
  };

  // ---- carga en el orden de index.html ----
  w.localStorage.setItem('la_suite_installation_generation_v1', 'gen-1'); // el dispositivo ya conoce la instalación
  // La barrera recarga UNA vez tras validar si el primer render leyó la copia local antes de tiempo, y deja este permiso de un
  // solo arranque en sessionStorage para la página recargada.
  if (trasRecargaValidada) w.sessionStorage.setItem('la_suite_post_reset_boot_generation_v1', 'gen-1');
  w.eval(SCRIPTS.puerta);
  w.eval(SCRIPTS.prelock);
  w.eval(SCRIPTS.reset);
  // index-storage-bootstrap.js crea window.storage; aquí basta un almacén mínimo que los puentes envuelven.
  const lecturasAntiguas = [];
  w.storage = {
    get: async (key) => { lecturasAntiguas.push(key); return { key, value: '', shared: false }; },
    set: async (key, value) => ({ key, value, shared: false }),
    delete: async (key) => ({ key, deleted: true, shared: false })
  };
  w.eval(SCRIPTS.autoridad);
  w.eval(SCRIPTS.edge);
  w.eval(SCRIPTS.contextoUi);
  w.eval(SCRIPTS.panel);
  w.eval(SCRIPTS.flujo);
  const barreraActivaAlCargar = !!(w.fetch && w.__instalacionSyncPermitida !== true);
  // Lo que aporta fuente.js al arranque.
  w.__nubeActiva = true;
  w.getSupabaseClient = async () => supabase;

  const d = w.document;
  return {
    w, d, red, bloqueos, avisos, estado, oyentes, sesion, lecturasAntiguas, barreraActivaAlCargar,
    recargas: () => recargas,
    validada: () => w.__instalacionSyncPermitida === true,
    texto: () => d.body.textContent.replace(/\s+/g, ' ').trim(),
    avisoMfa: () => !!d.getElementById('la-m03-titulo'),
    llamadasRed: (n) => red.filter((r) => r.nombre === n)
  };
}

// ---------- E1 + E2: arranque normal del Propietario ----------
{
  const a = arranque();
  ok('E0 la barrera post-reset está activa al cargar (host de producción, no Deploy Preview)', a.w.fetch.__laPostResetNetworkGateV1 === true || a.barreraActivaAlCargar);

  // E2 (antes de validar): una escritura sale rechazada por la barrera, sin llegar al servidor.
  let antes = 'pasa';
  try { await a.w.fetch(`${BASE}/rest/v1/rpc/crear_venta`, { method: 'POST', body: '{}' }); } catch (e) { antes = String(e && e.message); }
  ok('E2a una escritura antes de validar la instalación es rechazada por la barrera', antes === BLOQ && a.llamadasRed('crear_venta').length === 0, antes);

  const entro = await esperar(() => a.validada() && a.w.__laOwnerBootstrapSyncState && a.w.__laOwnerBootstrapSyncState().bootstrapListo === true, 6000);
  ok('E1a el Propietario entra: instalación validada y arranque listo', entro, { validada: a.validada(), texto: a.texto().slice(0, 160) });
  await dormir(150); // deja terminar la comprobación del segundo factor

  const permitidasRechazadas = a.bloqueos.filter((b) => clase(b.nombre) === 'permitida_en_barrera');
  ok('E1b ninguna lectura permitida_en_barrera es rechazada durante el arranque', permitidasRechazadas.length === 0, permitidasRechazadas);
  ok('E1c mfa_politica_leer llega al servidor ANTES de validar la instalación', a.red.some((r) => r.nombre === 'mfa_politica_leer' && !r.validada));
  ok('E1d la comprobación del segundo factor termina sin aviso de bloqueo', !a.avisoMfa() && !/Verificación adicional requerida/.test(a.texto()), a.texto().slice(0, 200));
  ok('E1e la comprobación del segundo factor no falló ni reintentó', !a.avisos.some((x) => /MFA_CHECK_FAILED/.test(x)), a.avisos);
  ok('E1f como mucho la recarga única prevista tras validar (sin bucle)', a.recargas() <= 1, a.recargas());
  ok('E1g la vista queda libre (sin pantalla de comprobación ni de instalación)',
    !a.d.documentElement.classList.contains('la-installation-checking') && !a.d.documentElement.classList.contains('la-installation-needs-setup'),
    [...a.d.documentElement.classList]);

  let despues = 'pasa';
  try { await a.w.fetch(`${BASE}/rest/v1/rpc/crear_venta`, { method: 'POST', body: '{}' }); } catch (e) { despues = String(e && e.message); }
  ok('E2b después de validar, la misma escritura ya no la frena la barrera', despues === 'pasa' && a.llamadasRed('crear_venta').length === 1, despues);
  informes.push(`E1 RPC rechazados por la barrera durante el arranque: ${a.bloqueos.length ? a.bloqueos.map((b) => `${b.nombre} [${clase(b.nombre)}]`).join(', ') : 'ninguno'}; recargas: ${a.recargas()}`);
}

// ---------- E1 (página recargada): el segundo arranque entra sin volver a recargar ----------
{
  const a = arranque({ trasRecargaValidada: true });
  const entro = await esperar(() => a.validada() && a.w.__laOwnerBootstrapSyncState().bootstrapListo === true, 6000);
  await dormir(150);
  ok('E1h tras la recarga prevista, el Propietario entra sin aviso del segundo factor', entro && !a.avisoMfa(), a.texto().slice(0, 200));
  ok('E1i y sin ninguna recarga más', a.recargas() === 0, a.recargas());
  ok('E1j tampoco se rechaza ninguna lectura permitida_en_barrera', !a.bloqueos.some((b) => clase(b.nombre) === 'permitida_en_barrera'), a.bloqueos);
}

// ---------- E3: servidor de validación caído ----------
{
  const a = arranque({ servidor: { generacionCaida: true } });
  await esperar(() => /Reintentar comprobación/.test(a.texto()), 4000);
  await dormir(300);
  ok('E3a con la validación caída la instalación NO queda validada', !a.validada());
  ok('E3b la aplicación queda bloqueada con un mensaje y un botón para reintentar', /Reintentar comprobación/.test(a.texto()), a.texto().slice(0, 200));
  ok('E3c 0 o 1 recargas (sin bucle de recargas)', a.recargas() <= 1, a.recargas());
  const permitidasRechazadas = a.bloqueos.filter((b) => clase(b.nombre) === 'permitida_en_barrera');
  ok('E3d tampoco aquí se rechaza ninguna lectura permitida_en_barrera', permitidasRechazadas.length === 0, permitidasRechazadas);
  let escritura = 'pasa';
  try { await a.w.fetch(`${BASE}/rest/v1/rpc/crear_venta`, { method: 'POST', body: '{}' }); } catch (e) { escritura = String(e && e.message); }
  ok('E3e con la validación caída la barrera sigue cerrando las escrituras', escritura === BLOQ, escritura);

  // E4a: p2_server_authority_capabilities pedido ANTES de validar (lectura de «empleados» con la barrera cerrada).
  let r1 = null;
  try { r1 = await a.w.storage.get('empleados'); } catch (e) { informes.push(`E4a storage.get('empleados') lanzó: ${e && e.message}`); }
  const p2Rechazado = a.bloqueos.some((b) => b.nombre === 'p2_server_authority_capabilities' && !b.validada);
  informes.push(`E4a p2_server_authority_capabilities antes de validar: ${p2Rechazado ? 'RECHAZADO por la barrera (cae al almacén antiguo)' : 'pasa'}`);
  ok('E4a si se pide antes de validar, la lectura de empleados no inventa datos del servidor', r1 && r1.serverAuthoritative !== true && a.lecturasAntiguas.includes('empleados'));

  // El servidor vuelve y la sesión se renueva: se valida, y el puente de autoridad ya NO queda atado al camino antiguo.
  a.estado.generacionCaida = false;
  a.oyentes.forEach((cb) => cb('TOKEN_REFRESHED', a.sesion));
  const valida = await esperar(() => a.validada(), 4000);
  ok('E4b al volver el servidor y renovarse la sesión, la instalación se valida', valida);
  const antiguasAntes = a.lecturasAntiguas.length;
  await a.w.storage.get('empleados');
  ok('E4c tras validar, empleados se lee del servidor (el rechazo previo no dejó la app en el camino antiguo)',
    a.lecturasAntiguas.length === antiguasAntes && a.llamadasRed('tabla:empleados').length === 1, { antiguas: a.lecturasAntiguas, red: a.red.map((r) => r.nombre) });
}

// ---------- E4d: obtener_contexto_instalacion_ui, respaldo de ui-context-bridge.js (solo tras 10 s sin validar) ----------
{
  const a = arranque({ servidor: { generacionCaida: true }, escalaTiempo: 50 });
  let fallo = null, valor;
  try { valor = await a.w.storage.get('empresas'); } catch (e) { fallo = String(e && e.message); }
  const rechazado = a.bloqueos.some((b) => b.nombre === 'obtener_contexto_instalacion_ui');
  // Tarea 4 (H-58): es una lectura (no escribe en el servidor) y está registrada en puerta-arranque.js, así que el respaldo
  // de ui-context-bridge.js llega al servidor y responde lo que el servidor confirma.
  ok('E4d sin validar y sin copia local, el respaldo de «empresas» llega al servidor (la barrera no lo rechaza)',
    !rechazado && a.llamadasRed('obtener_contexto_instalacion_ui').some((r) => !r.validada), { bloqueos: a.bloqueos, fallo });
  ok('E4e y responde las empresas que confirma el servidor', fallo === null && valor && valor.value === JSON.stringify(CONTEXTO_UI.empresas), { fallo, valor });
  ok('E4f sin dejar escrita una copia local mientras la validación sigue pendiente', a.w.localStorage.getItem('almacen:empresas') === null && !a.validada());
}

// ---------- E4g: si el servidor no confirma la instalación, el respaldo sigue fallando cerrado ----------
{
  const a = arranque({ servidor: { generacionCaida: true, contextoNoListo: true }, escalaTiempo: 50 });
  let fallo = null, valor;
  try { valor = await a.w.storage.get('locales'); } catch (e) { fallo = String(e && e.message); }
  ok('E4g si el servidor no confirma el contexto, «locales» falla cerrado (no responde una lista vacía inventada)', fallo !== null && valor === undefined, { fallo, valor });
}

// ---------- Resultado ----------
for (const dom of ventanas) { try { dom.window.close(); } catch {} }
const fallos = resultados.filter((r) => !r.ok);
for (const r of resultados) console.log(`${r.ok ? '[OK]  ' : '[FAIL]'} ${r.nombre}${r.ok ? '' : ' → ' + (typeof r.det === 'string' ? r.det : JSON.stringify(r.det))}`);
for (const i of informes) console.log(`[INFO] ${i}`);
console.log(fallos.length === 0 ? 'H57_ARRANQUE_PRODUCCION_RUNTIME=PASS' : `H57_ARRANQUE_PRODUCCION_RUNTIME=FAIL (${fallos.length})`);
process.exit(fallos.length === 0 ? 0 : 1);
