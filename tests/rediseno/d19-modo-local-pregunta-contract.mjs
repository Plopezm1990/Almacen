// D-19 (20/12/2026): lo que se cambia en «modo local» (sin sesion) no se sube solo a ninguna empresa ni se
// pierde en silencio. Se apunta aparte con una copia y, al entrar con sesion, la pantalla pregunta:
// subir a la empresa, descartar o decidir mas tarde. Ejecuta el script real del almacenamiento con una
// nube simulada (mismo banco de pruebas que tests/p1-denied-keys-solo-local.mjs).
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
import { readFile } from "node:fs/promises";

const storageScript = await readFile(new URL("../../index-storage-bootstrap.js", import.meta.url), "utf8");
const CLAVE = "almacen__modo_local_cambios";

function makeLocalStorage({ sinEspacioParaCopia = false } = {}) {
  const data = new Map();
  return {
    get length() { return data.size; },
    key(i) { return [...data.keys()][i] ?? null; },
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) {
      if (sinEspacioParaCopia && k === CLAVE && String(v).includes('"valor":"')) {
        const e = new Error("QuotaExceededError"); e.name = "QuotaExceededError"; throw e;
      }
      data.set(k, String(v));
    },
    removeItem(k) { data.delete(k); },
    clear() { data.clear(); },
  };
}

function makeCloud(mode) {
  const calls = { upsert: [], lecturaKv: 0 };
  const errorFor = () => (mode.value === "rls" ? { code: "42501", message: "new row violates row-level security policy" } : null);
  const builder = (table) => {
    const q = {
      select() { return q; }, eq() { return q; }, order() { return q; }, range() { return q; },
      in() { return q; }, neq() { return q; }, delete() { return q; },
      maybeSingle() { if (table === "almacen_kv") calls.lecturaKv += 1; return Promise.resolve({ data: null, error: null }); },
      upsert(payload) { calls.upsert.push({ table, payload }); return Promise.resolve({ error: errorFor() }); },
      then(res, rej) { return Promise.resolve({ data: [], error: null }).then(res, rej); },
    };
    return q;
  };
  return {
    calls,
    client: {
      auth: { getSession: async () => ({ data: { session: { user: { id: "owner-test" } } } }) },
      rpc: async () => ({ data: null, error: { code: "PGRST202" } }),
      from: builder,
    },
  };
}

function setup(opciones = {}) {
  const mode = { value: "acepta" };
  const cloud = makeCloud(mode);
  const localStorage = makeLocalStorage(opciones);
  const events = [];
  class TestCustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
  const context = {
    localStorage,
    navigator: { onLine: true },
    document: { getElementById() { return null; }, createElement() { return { style: {}, textContent: "", id: "" }; }, body: { appendChild() {} } },
    CustomEvent: TestCustomEvent,
    console: { log() {}, error() {}, warn() {} },
    setTimeout(fn, ms) { if (ms === 0) Promise.resolve().then(fn); return 1; },
    clearTimeout() {},
    Promise, JSON, Error, Date,
  };
  context.window = context;
  context.globalThis = context;
  context.dispatchEvent = (e) => { events.push(e); return true; };
  vm.createContext(context);
  vm.runInContext(storageScript, context, { filename: "index-storage.js" });
  // Arranque en «modo local»: sin nube ni empresa.
  context.__modoPruebasLocal = true;
  context.__nubeActiva = false;
  context.__nubeCliente = null;
  const entrar = () => {
    context.__modoPruebasLocal = false;
    context.__nubeActiva = true;
    context.__nubeCliente = cloud.client;
    context.__empresaActivaIdParaContexto = "empresa-test";
    context.__localActivoIdParaContexto = "local-test";
    context.__instalacionSyncPermitida = true;
  };
  const pendientes = () => JSON.parse(localStorage.getItem("almacen__pendientes") || "[]");
  const cambios = () => context.__cambiosModoLocal();
  return { context, cloud, mode, localStorage, events, entrar, pendientes, cambios };
}

const PRODUCTOS = JSON.stringify([{ id: "p1", nombre: "Prueba", stock: 7 }]);

// 1) En modo local nada va a la nube ni a la cola; se apunta aparte, con copia.
{
  const t = setup();
  const r = await t.context.storage.set("productos", PRODUCTOS);
  assert.equal(r.cambioModoLocal, true);
  assert.equal(t.cloud.calls.upsert.length, 0, "nada sube en modo local");
  assert.deepEqual(t.pendientes(), [], "nada entra en la cola de subida");
  assert.deepEqual(t.cambios().map((c) => c.key), ["productos"], "queda apuntado");
  assert.equal(t.cambios()[0].sinCopia, false, "con copia del valor");
  assert.ok(t.events.some((e) => e.type === "cambios-modo-local"), "avisa a la pantalla");
  // Listas vacías del primer arranque, preferencias del equipo y valores iguales no cuentan.
  await t.context.storage.set("clientes", "[]");
  await t.context.storage.set("modoEmpleado", "true");
  await t.context.storage.set("productos", PRODUCTOS);
  assert.deepEqual(t.cambios().map((c) => c.key), ["productos"], "solo los cambios de verdad");
  console.log("D19_MODO_LOCAL_APUNTA_SIN_SUBIR=PASS");
}

// 2) Al entrar con sesión, si la empresa no tiene la lista, NO se adopta la del equipo sin preguntar.
{
  const t = setup();
  await t.context.storage.set("productos", PRODUCTOS);
  t.entrar();
  const leido = await t.context.storage.get("productos");
  assert.equal(leido.value, null, "no se adopta la copia del modo local");
  assert.equal(leido.cambioModoLocalPendiente, true);
  assert.equal(t.cloud.calls.upsert.length, 0, "y no se sube nada al leer");
  // Sin cambio del modo local, la lectura sigue como antes (copia del equipo).
  const t2 = setup();
  t2.entrar();
  t2.localStorage.setItem("almacen:temaOscuro", "true");
  const leido2 = await t2.context.storage.get("temaOscuro");
  assert.equal(leido2.value, "true", "sin modo local nada cambia");
  console.log("D19_NO_SE_ADOPTA_SIN_PREGUNTAR=PASS");
}

// 3) Subir: solo con sesión, empresa y local; sube y quita el apunte.
{
  const t = setup();
  await t.context.storage.set("productos", PRODUCTOS);
  assert.equal((await t.context.__subirCambiosModoLocal()).error, "modo_local_activo", "en modo local no se sube");
  t.entrar();
  t.context.__localActivoIdParaContexto = "";
  assert.equal((await t.context.__subirCambiosModoLocal()).error, "sin_empresa", "sin local no se sube");
  t.context.__localActivoIdParaContexto = "local-test";
  t.context.__nubeActiva = false;
  assert.equal((await t.context.__subirCambiosModoLocal()).error, "sin_conexion");
  t.context.__nubeActiva = true;
  assert.equal(t.cloud.calls.upsert.length, 0, "ningún intento fallido llega a la nube");
  const r = await t.context.__subirCambiosModoLocal();
  assert.equal(r.ok, true);
  assert.deepEqual([...r.subidas], ["productos"]);
  assert.ok(t.cloud.calls.upsert.length >= 1, "ahora sí sube, porque se ha pedido");
  assert.deepEqual(t.cambios(), [], "y deja de preguntarse");
  console.log("D19_SUBIR_SOLO_SI_SE_PIDE=PASS");
}

// 4) Si el servidor lo rechaza, el apunte se conserva para decidir otra vez.
{
  const t = setup();
  await t.context.storage.set("productos", PRODUCTOS);
  t.entrar();
  t.mode.value = "rls";
  const r = await t.context.__subirCambiosModoLocal();
  assert.equal(r.ok, false);
  assert.equal(r.fallidas[0].key, "productos");
  assert.equal(r.fallidas[0].error, "rechazado");
  assert.deepEqual(t.cambios().map((c) => c.key), ["productos"], "sigue apuntado");
  console.log("D19_RECHAZO_CONSERVA=PASS");
}

// 5) Descartar borra el apunte y no toca la nube.
{
  const t = setup();
  await t.context.storage.set("productos", PRODUCTOS);
  t.entrar();
  assert.deepEqual({ ...t.context.__descartarCambiosModoLocal() }, { ok: true });
  assert.deepEqual(t.cambios(), []);
  assert.equal(t.localStorage.getItem(CLAVE), null);
  assert.equal(t.cloud.calls.upsert.length, 0);
  console.log("D19_DESCARTAR=PASS");
}

// 6) Sin espacio para la copia: se apunta igual (la pantalla avisa) pero no se puede subir.
{
  const t = setup({ sinEspacioParaCopia: true });
  await t.context.storage.set("productos", PRODUCTOS);
  assert.equal(t.cambios()[0].sinCopia, true);
  t.entrar();
  const r = await t.context.__subirCambiosModoLocal();
  assert.equal(r.fallidas[0].error, "sin_copia");
  assert.equal(t.cloud.calls.upsert.length, 0);
  console.log("D19_SIN_COPIA_NO_SUBE=PASS");
}

// 7) Pantalla: el aviso existe, se monta y pide confirmación antes de subir o descartar.
for (const [nombre, ruta] of [["bundle", "fuente.js"], ["mirror", "source-recovery/fuente-recuperado.js"]]) {
  const src = fs.readFileSync(ruta, "utf8");
  const i = src.indexOf("function AvisoCambiosModoLocalD19(");
  assert.ok(i > 0, `${nombre}: existe el aviso`);
  const comp = src.slice(i, src.indexOf("function FichaDatosLocal(", i));
  assert.match(comp, /const conSesion = typeof window !== "undefined" && window\.__nubeActiva === true && window\.__modoPruebasLocal !== true;/, `${nombre}: solo con sesión`);
  assert.match(comp, /if \(!conSesion \|\| !empresaId \|\| !localId\) return null;/, `${nombre}: y con empresa y local`);
  assert.match(comp, /onClick: \(\) => setConfirmar\("subir"\) \}, "Subir a ", nombreEmpresa\)/, `${nombre}: subir pide confirmación`);
  assert.match(comp, /onClick: \(\) => setConfirmar\("descartar"\) \}, "Descartar"\)/, `${nombre}: descartar pide confirmación`);
  assert.match(comp, /onClick: \(\) => setOculto\(true\) \}, "Decidir m\\u00e1s tarde"\)/, `${nombre}: se puede dejar para más tarde`);
  assert.match(comp, /se sustituye por la de este equipo/, `${nombre}: avisa de que sustituye la lista de la empresa`);
  assert.match(comp, /window\.addEventListener\("cambios-modo-local", leer\)/, `${nombre}: escucha los cambios`);
  assert.ok(src.includes('import_react4.default.createElement(AvisoCambiosModoLocalD19, { empresaId: empresaDelLocalActivo?.id || "", empresaNombre: empresaDelLocalActivo?.nombre || "", localId: localActivoId || "" }), tab === "venta"'), `${nombre}: se monta en la aplicación`);
}
console.log("D19_PANTALLA=PASS");
console.log("D19 (modo local: preguntar antes de subir) — contrato OK");
