// INV-16 (fase 4, entrega 3, paso 3a): al resolver el contexto, el Propietario recibe el catálogo
// con inv16_catalogo_leer (lista o tabla según el interruptor del local). Ejecuta la función REAL
// sincronizarContextoPm07 de fuente.js (y comprueba que el espejo es idéntico) con un Supabase falso.
//
//   1. Llama a inv16_catalogo_leer con la empresa y el local, y pinta lo que devuelve.
//   2. Apunta de dónde salió en window.__catalogoFuenteINV16.
//   3. Si la función no existe, falla, no responde o responde algo raro: lee la lista como siempre.
//      Si no existe, no la vuelve a pedir.
//   4. Sin lista (productos null) no pinta nada, igual que antes.
//
//   node tests/inventario/inv16c-sincronizar-contexto-runtime.mjs
import { readFileSync } from "node:fs";

const fuente = readFileSync(new URL("../../fuente.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const espejo = readFileSync(new URL("../../source-recovery/fuente-recuperado.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
let fallos = 0;
function check(nombre, ok, detalle = "") {
  if (!ok) fallos++;
  console.log(`${ok ? "[OK]  " : "[FAIL]"} ${nombre}${!ok && detalle ? " — " + (typeof detalle === "string" ? detalle : JSON.stringify(detalle)) : ""}`);
}
const trozo = (t) => { const i = t.indexOf("var catalogoLeerNoDisponiblePm07INV16"); const j = t.indexOf("function SelectorLocalInformes", i); return i >= 0 && j > i ? t.slice(i, j) : null; };
const codigoF = trozo(fuente), codigoE = trozo(espejo);
check("0. sincronizarContextoPm07 (con INV-16) está en fuente.js y es igual en el espejo", !!codigoF && codigoF === codigoE);
if (!codigoF) { console.log("\nINV16C_CONTEXTO=FAIL"); process.exit(1); }

const LISTA = [{ id: "A", nombre: "De la lista" }, { id: "", nombre: "sin id" }];
const TABLA = [{ id: "A", nombre: "De la tabla" }];
function montar(modo) {
  const llamadas = { rpc: [], kv: 0 };
  const supabase = {
    rpc: async (n, a) => {
      llamadas.rpc.push([n, a]);
      if (modo === "lanza") throw new Error("red");
      if (modo === "tabla") return { data: { ok: true, fuente: "tabla", productos: TABLA }, error: null };
      if (modo === "lista") return { data: { ok: true, fuente: "lista", productos: LISTA }, error: null };
      if (modo === "null") return { data: { ok: true, fuente: "lista", productos: null }, error: null };
      if (modo === "rara") return { data: { ok: true, fuente: "tabla", productos: 3 }, error: null };
      if (modo === "error") return { data: null, error: { code: "42501", message: "inv16_no_autorizado" } };
      return { data: null, error: { code: "PGRST202", message: "Could not find the function public.inv16_catalogo_leer" } };
    },
    from: () => { const q = { select() { return q; }, eq() { return q; }, in() { llamadas.kv += 1; return Promise.resolve({ data: [{ key: "productos", value: LISTA }], error: null }); } }; return q; },
  };
  const window = { __nubeActiva: true, getSupabaseClient: async () => supabase };
  const f = new Function("window", codigoF + "\nreturn sincronizarContextoPm07;")(window);
  return { f, window, llamadas };
}
async function correr(m) {
  const pintado = [];
  const r = await m.f({ setProductos: (v) => pintado.push(v), empresaId: "E1", localActivoId: "L1" });
  return { r, pintado };
}

{
  const m = montar("tabla"); const { r, pintado } = await correr(m);
  check("1a. llama a inv16_catalogo_leer con empresa y local", JSON.stringify(m.llamadas.rpc[0]) === JSON.stringify(["inv16_catalogo_leer", { p_empresa_id: "E1", p_local_id: "L1" }]), m.llamadas.rpc);
  check("1b. con el interruptor encendido pinta lo de la tabla sin leer la lista", JSON.stringify(pintado) === JSON.stringify([TABLA]) && m.llamadas.kv === 0 && r.ok === true && r.productos === 1, { pintado, kv: m.llamadas.kv, r });
  check("2a. apunta que salió de la tabla", m.window.__catalogoFuenteINV16 === "tabla", m.window.__catalogoFuenteINV16);
}
{
  const m = montar("lista"); const { pintado } = await correr(m);
  check("2b. apagado: pinta la lista (sin productos sin id) y apunta «lista»", JSON.stringify(pintado) === JSON.stringify([[LISTA[0]]]) && m.window.__catalogoFuenteINV16 === "lista" && m.llamadas.kv === 0, { pintado, f: m.window.__catalogoFuenteINV16 });
}
for (const modo of ["no-existe", "error", "lanza", "rara"]) {
  const m = montar(modo); const { pintado } = await correr(m);
  check(`3. ${modo}: lee la lista como siempre`, JSON.stringify(pintado) === JSON.stringify([[LISTA[0]]]) && m.llamadas.kv === 1 && m.window.__catalogoFuenteINV16 === "lista-directa", { pintado, kv: m.llamadas.kv, f: m.window.__catalogoFuenteINV16 });
}
{
  const m = montar("no-existe"); await correr(m); await correr(m);
  check("3e. si la función no existe no la vuelve a pedir", m.llamadas.rpc.length === 1 && m.llamadas.kv === 2, m.llamadas);
}
{
  const m = montar("null"); const { r, pintado } = await correr(m);
  check("4. sin lista no pinta nada", pintado.length === 0 && r.ok === true && r.productos === 0 && m.llamadas.kv === 0, { r, pintado });
}

console.log(fallos ? `\nINV16C_CONTEXTO=FAIL (${fallos})` : "\nINV16C_CONTEXTO=PASS");
process.exit(fallos ? 1 : 0);
