// INV-16 (fase 4, entrega 3, paso 3b): al guardar el catálogo, la pantalla envía solo los productos
// que cambiaron (con su versión anterior), no la lista entera. Ejecuta el index-storage-bootstrap.js
// REAL con una nube simulada.
//
//   1. Cambiar un producto de una lista de 5.000 envía ese producto en p_base y p_nuevo.
//   2. Un alta va en p_nuevo sin base; un producto quitado va en p_base sin nuevo (el servidor lo
//      rechaza igual que antes).
//   3. Un producto con permiso de venta pendiente viaja aunque ya no se vea cambiado.
//   4. Sin cambios se envían listas vacías (el servidor devuelve la lista confirmada).
//   5. La lista confirmada que devuelve el servidor (entera) es la que queda en el equipo.
//   6. Tras un conflicto, el reintento con la nube releída también va solo con lo cambiado.
//
//   node tests/inventario/inv16d-guardado-parcial-cliente-runtime.mjs
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const script = await readFile(new URL("../../index-storage-bootstrap.js", import.meta.url), "utf8");
let fallos = 0;
function check(nombre, ok, detalle = "") {
  if (!ok) fallos++;
  console.log(`${ok ? "[OK]  " : "[FAIL]"} ${nombre}${!ok && detalle ? " — " + (typeof detalle === "string" ? detalle : JSON.stringify(detalle)) : ""}`);
}
const prod = (i, extra = {}) => ({ id: "P" + i, nombre: "Producto " + i, empresaId: "E1", localId: "L1", precioVenta: 2, costo: 0.5, ...extra });
const ids = (l) => (Array.isArray(l) ? l.map((p) => p.id).join(",") : String(l));

function entorno(lista, responder) {
  const datos = new Map([["almacen:productos", JSON.stringify(lista)]]);
  const localStorage = {
    getItem: (k) => (datos.has(k) ? datos.get(k) : null), setItem: (k, v) => datos.set(k, String(v)),
    removeItem: (k) => datos.delete(k), key: (i) => [...datos.keys()][i] ?? null, get length() { return datos.size; },
  };
  let nube = lista;
  const llamadas = [];
  const window = {
    dispatchEvent() { return true; }, crypto: { randomUUID: () => "id-de-prueba-" + llamadas.length },
    __empresaActivaIdParaContexto: "E1", __localActivoIdParaContexto: "L1",
  };
  const cliente = {
    rpc: async (nombre, args) => {
      llamadas.push(args);
      return responder ? responder(args, llamadas.length, (l) => { nube = l; }) : { data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: nube }, error: null };
    },
    from() {
      const q = { select() { return q; }, eq() { return q; }, maybeSingle: async () => ({ data: { value: nube }, error: null }), upsert: async () => ({ error: null }) };
      return q;
    },
  };
  vm.runInNewContext(script, {
    window, localStorage, document: { getElementById: () => ({ style: {} }), createElement: () => ({ style: {} }), body: { appendChild() {} } },
    CustomEvent: class { constructor(t, i) { this.type = t; this.detail = i && i.detail; } },
    setTimeout(fn, ms) { if (ms === 0) Promise.resolve().then(fn); return 0; }, clearTimeout() {}, console: { log() {}, warn() {}, error() {} }, Promise, JSON, Date, Math,
  }, { filename: "index-storage-bootstrap.js" });
  window.__nubeActiva = true;
  window.__nubeCliente = cliente;
  return { window, datos, llamadas, fijarNube: (l) => { nube = l; } };
}

// 1. un producto de 5.000
{
  const GRANDE = Array.from({ length: 5000 }, (_, i) => prod(i));
  const e = entorno(GRANDE);
  const nuevo = GRANDE.map((p) => (p.id === "P1234" ? { ...p, costo: 0.75 } : p));
  await e.window.storage.set("productos", JSON.stringify(nuevo), false, {});
  const a = e.llamadas[0] || {};
  check("1a. una sola llamada", e.llamadas.length === 1, e.llamadas.length);
  check("1b. p_base lleva solo la versión anterior del producto cambiado", ids(a.p_base) === "P1234" && a.p_base[0].costo === 0.5, ids(a.p_base));
  check("1c. p_nuevo lleva solo el producto cambiado", ids(a.p_nuevo) === "P1234" && a.p_nuevo[0].costo === 0.75, ids(a.p_nuevo));
}

// 2. alta y producto quitado
{
  const L = [prod(1), prod(2), prod(3)];
  const e = entorno(L);
  await e.window.storage.set("productos", JSON.stringify([L[0], L[2], prod(4)]), false, {});
  const a = e.llamadas[0] || {};
  check("2a. el alta va en p_nuevo sin base", ids(a.p_nuevo) === "P4" && !(a.p_base || []).some((p) => p.id === "P4"), a);
  check("2b. el producto quitado va en p_base (el servidor decide, como antes)", (a.p_base || []).some((p) => p.id === "P2"), ids(a.p_base));
  check("2c. los productos sin cambios no viajan", !(a.p_nuevo || []).some((p) => p.id === "P1" || p.id === "P3"), ids(a.p_nuevo));
}

// 3. permiso de venta pendiente
{
  const L = [prod(1), prod(2)];
  const e = entorno(L);
  const conPrecio = [{ ...L[0], precioVenta: 3 }, L[1]];
  await e.window.storage.set("productos", JSON.stringify(conPrecio), false, { venta: [conPrecio[0]] });
  const a = e.llamadas[0] || {};
  check("3a. el cambio de precio viaja con su permiso de venta", ids(a.p_nuevo) === "P1" && ids(a.p_venta) === "P1", a);
}
{
  const L = [prod(1), prod(2)];
  const e = entorno(L, () => ({ data: null, error: { code: "NETWORK", message: "sin red" } }));
  const conPrecio = [{ ...L[0], precioVenta: 3 }, L[1]];
  await e.window.storage.set("productos", JSON.stringify(conPrecio), false, { venta: [conPrecio[0]] });
  // El primer intento no llegó. Después la persona deja el precio como estaba, pero el permiso
  // sigue pendiente: el producto viaja para que el servidor lo vea igual que con la lista entera.
  await e.window.storage.set("productos", JSON.stringify([L[0], L[1]]), false, {});
  const a = e.llamadas[e.llamadas.length - 1] || {};
  check("3b. un producto con permiso de venta pendiente viaja aunque no se vea cambiado", ids(a.p_venta) === "P1" && (a.p_nuevo || []).some((p) => p.id === "P1"), a);
}

// 4 y 5. sin cambios; la lista confirmada entera queda en el equipo
{
  const L = [prod(1), prod(2)];
  const confirmada = [{ ...L[0], nombre: "Cambiado en otro equipo" }, L[1]];
  const e = entorno(L, () => ({ data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: confirmada }, error: null }));
  await e.window.storage.set("productos", JSON.stringify(L), false, {});
  const a = e.llamadas[0] || {};
  check("4. sin cambios se envían listas vacías", Array.isArray(a.p_base) && a.p_base.length === 0 && Array.isArray(a.p_nuevo) && a.p_nuevo.length === 0, a);
  check("5. queda en el equipo la lista entera que confirma el servidor", e.datos.get("almacen:productos") === JSON.stringify(confirmada), e.datos.get("almacen:productos"));
}

// 6. conflicto: el reintento también va solo con lo cambiado
{
  const L = [prod(1), prod(2), prod(3)];
  const nubeNueva = [{ ...L[0], categoria: "De otro equipo" }, L[1], L[2]];
  const e = entorno(L, (args, n) => (n === 1
    ? { data: null, error: { code: "P0001", message: "abc_productos_conflicto_campo:P2:costo" } }
    : { data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: nubeNueva }, error: null }));
  e.fijarNube(nubeNueva);
  await e.window.storage.set("productos", JSON.stringify([L[0], { ...L[1], costo: 0.9 }, L[2]]), false, {});
  const r = e.llamadas[1] || {};
  check("6a. hay un reintento", e.llamadas.length === 2, e.llamadas.length);
  check("6b. el reintento lleva solo el producto cambiado, con la base de la nube", ids(r.p_nuevo) === "P2" && ids(r.p_base) === "P2" && r.p_nuevo[0].costo === 0.9, { base: ids(r.p_base), nuevo: ids(r.p_nuevo) });
}

console.log(fallos ? `\nINV16D_GUARDADO_PARCIAL_CLIENTE=FAIL (${fallos})` : "\nINV16D_GUARDADO_PARCIAL_CLIENTE=PASS");
process.exit(fallos ? 1 : 0);
