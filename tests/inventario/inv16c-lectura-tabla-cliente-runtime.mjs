// INV-16 (fase 4, entrega 3, paso 3a): la pantalla carga el catálogo con inv16_catalogo_leer.
// Ejecuta el index-storage-bootstrap.js REAL con una nube simulada (mismo banco que
// tests/rediseno/d19-modo-local-pregunta-contract.mjs).
//
//   1. Carga «productos» con la función, pasando empresa y local, y guarda en el equipo lo que llega.
//   2. Avisa de dónde salió (lista o tabla) en window.__catalogoFuenteINV16.
//   3. Si la función no existe (producción hoy) o falla, carga la lista como siempre.
//   4. Sin lista en la nube se comporta como antes (sin datos: usa la copia del equipo).
//   5. Las demás claves no pasan por la función.
//
//   node tests/inventario/inv16c-lectura-tabla-cliente-runtime.mjs
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const script = await readFile(new URL("../../index-storage-bootstrap.js", import.meta.url), "utf8");
let fallos = 0;
function check(nombre, ok, detalle = "") {
  if (!ok) fallos++;
  console.log(`${ok ? "[OK]  " : "[FAIL]"} ${nombre}${!ok && detalle ? " — " + (typeof detalle === "string" ? detalle : JSON.stringify(detalle)) : ""}`);
}
function makeLocalStorage() {
  const data = new Map();
  return {
    get length() { return data.size; }, key(i) { return [...data.keys()][i] ?? null; },
    getItem(k) { return data.has(k) ? data.get(k) : null; }, setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); }, clear() { data.clear(); }, _data: data,
  };
}
const LISTA = [{ id: "A", nombre: "De la lista" }];
const TABLA = [{ id: "A", nombre: "De la tabla" }];
function setup(rpcModo, kvValor = LISTA) {
  const calls = { rpc: [], kv: [] };
  const rpc = async (nombre, args) => {
    calls.rpc.push([nombre, args]);
    if (nombre !== "inv16_catalogo_leer") return { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
    if (rpcModo === "tabla") return { data: { ok: true, fuente: "tabla", productos: TABLA }, error: null };
    if (rpcModo === "lista") return { data: { ok: true, fuente: "lista", productos: LISTA }, error: null };
    if (rpcModo === "lista-null") return { data: { ok: true, fuente: "lista", productos: null }, error: null };
    if (rpcModo === "no-existe") return { data: null, error: { code: "PGRST202", message: "Could not find the function public.inv16_catalogo_leer" } };
    if (rpcModo === "error") return { data: null, error: { code: "42501", message: "inv16_no_autorizado" } };
    if (rpcModo === "lanza") throw new Error("red caída");
    if (rpcModo === "rara") return { data: { ok: true, fuente: "tabla", productos: "no es una lista" }, error: null };
    return { data: null, error: { code: "PGRST202" } };
  };
  const builder = (table) => {
    const filtros = {};
    const q = {
      select() { return q; }, eq(c, v) { filtros[c] = v; return q; }, order() { return q; }, range() { return q; },
      in() { return q; }, neq() { return q; },
      maybeSingle() {
        calls.kv.push({ table, ...filtros });
        if (table === "almacen_kv" && filtros.key === "productos") return Promise.resolve({ data: kvValor === null ? null : { value: kvValor }, error: null });
        if (table === "almacen_kv") return Promise.resolve({ data: { value: [] }, error: null });
        return Promise.resolve({ data: null, error: null });
      },
      then(res, rej) { return Promise.resolve({ data: [], error: null }).then(res, rej); },
    };
    return q;
  };
  const localStorage = makeLocalStorage();
  class TestCustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
  const context = {
    localStorage, navigator: { onLine: true },
    document: { getElementById() { return null; }, createElement() { return { style: {}, textContent: "", id: "" }; }, body: { appendChild() {} } },
    CustomEvent: TestCustomEvent, console: { log() {}, error() {}, warn() {} },
    setTimeout(fn, ms) { if (ms === 0) Promise.resolve().then(fn); return 1; }, clearTimeout() {},
    Promise, JSON, Error, Date,
  };
  context.window = context; context.globalThis = context; context.dispatchEvent = () => true;
  vm.createContext(context);
  vm.runInContext(script, context, { filename: "index-storage.js" });
  context.__modoPruebasLocal = false;
  context.__nubeActiva = true;
  context.__nubeCliente = { auth: { getSession: async () => ({ data: { session: { user: { id: "u-test" } } } }) }, rpc, from: builder };
  context.__empresaActivaIdParaContexto = "E1";
  context.__localActivoIdParaContexto = "L1";
  context.__instalacionSyncPermitida = true;
  return { context, calls, localStorage };
}
const kvProductos = (calls) => calls.kv.filter((c) => c.table === "almacen_kv" && c.key === "productos").length;

{
  const t = setup("tabla");
  const r = await t.context.storage.get("productos");
  const llamada = t.calls.rpc.find((c) => c[0] === "inv16_catalogo_leer");
  check("1a. carga el catálogo con inv16_catalogo_leer y la empresa y el local activos",
    !!llamada && JSON.stringify(llamada[1]) === JSON.stringify({ p_empresa_id: "E1", p_local_id: "L1" }), t.calls.rpc);
  check("1b. con el interruptor encendido devuelve lo de la tabla", r && r.value === JSON.stringify(TABLA), r);
  check("1c. no lee la lista aparte", kvProductos(t.calls) === 0, t.calls.kv);
  check("2a. dice que salió de la tabla", t.context.__catalogoFuenteINV16 === "tabla", t.context.__catalogoFuenteINV16);
  const guardado = [...t.localStorage._data.entries()].find(([k, v]) => /productos/.test(k) && v === JSON.stringify(TABLA));
  check("1d. lo guarda en el equipo como la lista de siempre", !!guardado, [...t.localStorage._data.keys()]);
}
{
  const t = setup("lista");
  const r = await t.context.storage.get("productos");
  check("2b. apagado: devuelve la lista y dice que salió de la lista",
    r && r.value === JSON.stringify(LISTA) && t.context.__catalogoFuenteINV16 === "lista" && kvProductos(t.calls) === 0, { r, f: t.context.__catalogoFuenteINV16 });
}
for (const modo of ["no-existe", "error", "lanza", "rara"]) {
  const t = setup(modo);
  const r = await t.context.storage.get("productos");
  check(`3. si la función ${modo === "no-existe" ? "no existe" : modo === "error" ? "da error" : modo === "lanza" ? "no responde" : "devuelve algo raro"}: carga la lista como siempre`,
    r && r.value === JSON.stringify(LISTA) && kvProductos(t.calls) === 1 && t.context.__catalogoFuenteINV16 === "lista-directa", { r, kv: t.calls.kv, f: t.context.__catalogoFuenteINV16 });
}
{
  const t = setup("no-existe");
  await t.context.storage.get("productos");
  await t.context.storage.get("productos");
  check("3e. si la función no existe, no la vuelve a pedir en la misma sesión", t.calls.rpc.filter((c) => c[0] === "inv16_catalogo_leer").length === 1, t.calls.rpc);
}
{
  const t = setup("lista-null", null);
  t.localStorage.setItem("almacen:productos", JSON.stringify([{ id: "X" }]));
  let r, error = null;
  try { r = await t.context.storage.get("productos"); } catch (e) { error = e; }
  const t2 = setup("no-existe", null);
  t2.localStorage.setItem("almacen:productos", JSON.stringify([{ id: "X" }]));
  let r2, error2 = null;
  try { r2 = await t2.context.storage.get("productos"); } catch (e) { error2 = e; }
  check("4. sin lista en la nube se comporta igual que la carga de siempre",
    JSON.stringify({ v: r?.value ?? null, e: !!error }) === JSON.stringify({ v: r2?.value ?? null, e: !!error2 }), { r, r2, error: String(error), error2: String(error2) });
}
{
  const t = setup("tabla");
  await t.context.storage.get("clientes");
  check("5. las demás claves no pasan por la función", !t.calls.rpc.some((c) => c[0] === "inv16_catalogo_leer"), t.calls.rpc);
}

console.log(fallos ? `\nINV16C_CLIENTE=FAIL (${fallos})` : "\nINV16C_CLIENTE=PASS");
process.exit(fallos ? 1 : 0);
