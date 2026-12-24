// INV-16 (fase 4, entrega 3, paso 5): un catálogo grande que no cabe en la copia del equipo no
// rompe ni la carga ni el guardado. Ejecuta el index-storage-bootstrap.js REAL con una nube
// simulada y un localStorage con el tope de Chromium (unos 5 millones de caracteres por web).
//
// Medido en QA-A2 (24/12/2026): la copia del equipo ya ocupa unos 1,1 millones de caracteres con
// 43 productos, y cada producto ocupa unos 460. Al guardar, el catálogo se copia hasta tres veces
// (la copia normal, la «base» con la que se comparan los cambios y la cola de pendientes), así que
// con unos 4.000–5.000 productos el navegador se llena aunque el servidor lo aguanta de sobra.
//
//   1. Guardar un cambio con 5.000 productos y el equipo casi lleno: no falla, viaja un solo
//      producto, queda confirmado por el servidor y el siguiente cambio también viaja solo.
//   2. Cargar cuando el catálogo de la nube no cabe: llega el catálogo de la nube, no la copia
//      vieja del equipo, y la copia vieja se retira para que no se use como si fuera la buena.
//   3. Sin conexión y sin espacio: avisa de que no cabe y de no cerrar la página, pero el cambio
//      sigue disponible en esta sesión y no se vuelve a la copia vieja. Si la copia principal sí
//      cabe (solo no cabe la base), el cambio queda en el equipo, pendiente de subir, sin error.
//   4. Un catálogo pequeño se guarda en el equipo como siempre, sin avisos.
//   5. Cuando vuelve a caber, el catálogo vuelve a guardarse en el equipo.
//
//   node tests/inventario/inv16e-catalogo-grande-equipo-runtime.mjs
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const script = await readFile(new URL("../../index-storage-bootstrap.js", import.meta.url), "utf8");
let fallos = 0;
function check(nombre, ok, detalle = "") {
  if (!ok) fallos++;
  console.log(`${ok ? "[OK]  " : "[FAIL]"} ${nombre}${!ok && detalle ? " — " + (typeof detalle === "string" ? detalle : JSON.stringify(detalle)).slice(0, 300) : ""}`);
}

const CUOTA = 5000000;
const RELLENO = "x".repeat(1100000);
// Un producto de unos 460 caracteres, como los de QA.
const prod = (i, extra = {}) => ({
  id: "P" + i, nombre: "Producto de prueba número " + i, empresaId: "E1", localId: "L" + (i % 3),
  precioVenta: 1 + (i % 7), costo: 0.5, stock: 10, stockMinimo: 2, categoria: "Categoría " + (i % 5), unidad: "ud",
  iva: 10, codigoBarras: String(8410000000000 + i), proveedorId: "PRV" + (i % 20), activo: true,
  altaEl: "2026-12-01T10:00:00Z", descripcion: "Descripción de prueba con texto para ocupar un tamaño realista, como en QA.",
  tpv: { visible: true, color: "#aa3300", orden: i }, notas: "", ...extra,
});
const GRANDE = Array.from({ length: 5000 }, (_, i) => prod(i));
const PEQUENO = Array.from({ length: 40 }, (_, i) => prod(i));
const ids = (l) => (Array.isArray(l) ? l.map((p) => p.id).join(",") : String(l));

function errorCuota() {
  const e = new Error("The quota has been exceeded."); e.name = "QuotaExceededError"; e.code = 22; return e;
}
function crearLocalStorage(inicial) {
  const datos = new Map(Object.entries(inicial));
  const ocupado = () => { let t = 0; for (const [k, v] of datos) t += k.length + v.length; return t; };
  return {
    datos,
    ocupado,
    api: {
      getItem: (k) => (datos.has(k) ? datos.get(k) : null),
      setItem: (k, v) => {
        v = String(v);
        const antes = datos.has(k) ? k.length + datos.get(k).length : 0;
        if (ocupado() - antes + k.length + v.length > CUOTA) throw errorCuota();
        datos.set(k, v);
      },
      removeItem: (k) => datos.delete(k), key: (i) => [...datos.keys()][i] ?? null, get length() { return datos.size; },
      clear: () => datos.clear(),
    },
  };
}

function entorno({ inicial, nube, rpcGuardar }) {
  const ls = crearLocalStorage(inicial);
  let nubeActual = nube;
  const llamadas = [];
  const eventos = [];
  const avisos = [];
  const window = {
    dispatchEvent(ev) { eventos.push(ev); return true; }, crypto: { randomUUID: () => "id-de-prueba-" + llamadas.length },
    __empresaActivaIdParaContexto: "E1", __localActivoIdParaContexto: "L1",
    addEventListener() {},
  };
  const cliente = {
    rpc: async (nombre, args) => {
      if (nombre === "inv16_catalogo_leer") return { data: { ok: true, fuente: "lista", productos: nubeActual }, error: null };
      llamadas.push({ nombre, args });
      const propia = rpcGuardar ? rpcGuardar(args, (l) => { nubeActual = l; }) : null;
      if (propia) return propia;
      const porId = new Map(nubeActual.map((p) => [p.id, p]));
      for (const p of args.p_nuevo || []) porId.set(p.id, p);
      nubeActual = [...porId.values()];
      return { data: { ok: true, catalogo_ya_sincronizado: false, lista_confirmada: nubeActual }, error: null };
    },
    from() {
      const q = { select() { return q; }, eq() { return q; }, in() { return q; }, maybeSingle: async () => ({ data: { value: nubeActual }, error: null }), upsert: async () => ({ error: null }) };
      return q;
    },
  };
  vm.runInNewContext(script, {
    window, localStorage: ls.api, document: { getElementById: () => ({ style: {} }), createElement: () => ({ style: {} }), body: { appendChild() {} } },
    CustomEvent: class { constructor(t, i) { this.type = t; this.detail = i && i.detail; } },
    setTimeout(fn, ms) { if (ms === 0) Promise.resolve().then(fn); return 0; }, clearTimeout() {},
    console: { log() {}, warn(...a) { avisos.push(a.join(" ")); }, error() {} }, Promise, JSON, Date, Math,
  }, { filename: "index-storage-bootstrap.js" });
  window.__nubeActiva = true;
  window.__nubeCliente = cliente;
  return { window, ls, llamadas, eventos, avisos, nube: () => nubeActual };
}
const eventoSinEspacio = (e) => e.eventos.filter((ev) => ev.type === "copia-equipo-sin-espacio");
async function intenta(f) { try { return { ok: true, valor: await f() }; } catch (err) { return { ok: false, error: String(err && (err.message || err)) }; } }

// Comprobación del montaje: el tamaño de los productos es el real y el catálogo cabe una vez, no tres.
{
  const texto = JSON.stringify(GRANDE);
  check("0a. cada producto ocupa unos 460 caracteres", Math.abs(texto.length / GRANDE.length - 460) < 40, Math.round(texto.length / GRANDE.length));
  check("0b. el catálogo de 5.000 cabe una vez con el relleno, pero no dos", RELLENO.length + texto.length < CUOTA && RELLENO.length + 2 * texto.length > CUOTA);
}

// 1. Guardar un cambio con 5.000 productos y el equipo casi lleno.
{
  const e = entorno({ inicial: { "almacen:movimientos": RELLENO, "almacen:productos": JSON.stringify(GRANDE) }, nube: GRANDE });
  const nuevo = GRANDE.map((p) => (p.id === "P1234" ? { ...p, costo: 0.75 } : p));
  const r = await intenta(() => e.window.storage.set("productos", JSON.stringify(nuevo), false, {}));
  check("1a. guardar no falla", r.ok, r.error);
  const a = (e.llamadas[0] || {}).args || {};
  check("1b. viaja un solo producto", ids(a.p_nuevo) === "P1234" && ids(a.p_base) === "P1234", ids(a.p_nuevo));
  check("1c. queda confirmado por el servidor", r.ok && r.valor && r.valor.confirmadoServidor === true, r.valor);
  check("1d. el servidor tiene el cambio", (e.nube().find((p) => p.id === "P1234") || {}).costo === 0.75);
  const nuevo2 = nuevo.map((p) => (p.id === "P4321" ? { ...p, nombre: "Cambiado" } : p));
  const r2 = await intenta(() => e.window.storage.set("productos", JSON.stringify(nuevo2), false, {}));
  const a2 = (e.llamadas[1] || {}).args || {};
  check("1e. el siguiente cambio tampoco falla y viaja solo", r2.ok && ids(a2.p_nuevo) === "P4321", r2.ok ? ids(a2.p_nuevo) : r2.error);
  const leido = await intenta(() => e.window.storage.get("productos"));
  const lista = leido.ok && leido.valor && leido.valor.value ? JSON.parse(leido.valor.value) : [];
  check("1f. al leer llega el catálogo con los dos cambios", lista.length === 5000 && (lista.find((p) => p.id === "P4321") || {}).nombre === "Cambiado", leido.error || lista.length);
  check("1g. el equipo nunca pasa del tope", e.ls.ocupado() <= CUOTA, e.ls.ocupado());
  check("1h. se avisa una vez de que el catálogo no cabe en el equipo", eventoSinEspacio(e).length === 1 && eventoSinEspacio(e)[0].detail.key === "productos", eventoSinEspacio(e).length);
}

// 2. Cargar cuando el catálogo de la nube no cabe: llega el de la nube, no la copia vieja.
{
  const relleno = "x".repeat(3000000);
  const e = entorno({ inicial: { "almacen:movimientos": relleno, "almacen:productos": JSON.stringify(PEQUENO) }, nube: GRANDE });
  const leido = await intenta(() => e.window.storage.get("productos"));
  const lista = leido.ok && leido.valor && leido.valor.value ? JSON.parse(leido.valor.value) : [];
  check("2a. llega el catálogo de la nube (5.000), no la copia vieja (40)", lista.length === 5000, leido.error || lista.length);
  check("2b. la copia vieja del equipo se retira", !e.ls.datos.has("almacen:productos") || e.ls.datos.get("almacen:productos") === JSON.stringify(GRANDE), (e.ls.datos.get("almacen:productos") || "").length);
  const nuevo = GRANDE.map((p) => (p.id === "P7" ? { ...p, precioVenta: 9 } : p));
  const r = await intenta(() => e.window.storage.set("productos", JSON.stringify(nuevo), false, { venta: [nuevo[7]] }));
  const a = (e.llamadas[0] || {}).args || {};
  check("2c. después, guardar un cambio funciona y viaja solo", r.ok && ids(a.p_nuevo) === "P7" && ids(a.p_venta) === "P7", r.ok ? ids(a.p_nuevo) : r.error);
}

// 3. Sin conexión y sin espacio: avisa, pero el cambio sigue en esta sesión.
{
  let sinRed = false;
  const e = entorno({
    inicial: { "almacen:movimientos": "x".repeat(3000000), "almacen:productos": JSON.stringify(PEQUENO) }, nube: GRANDE,
    rpcGuardar: (args, fijar) => (sinRed ? { data: null, error: { code: "NETWORK", message: "Failed to fetch" } } : null),
  });
  await intenta(() => e.window.storage.get("productos"));
  sinRed = true;
  // Un guardado anterior sin conexión dejó en la cola una versión vieja del catálogo.
  e.ls.datos.set("almacen__pendientes", JSON.stringify(["productos"]));
  e.ls.datos.set("almacen__pendientes_contexto", JSON.stringify([{ key: "productos", empresaId: "E1", localId: "L1", cacheKey: "productos", valor: JSON.stringify(PEQUENO) }]));
  const nuevo = GRANDE.map((p) => (p.id === "P99" ? { ...p, costo: 1.25 } : p));
  const r = await intenta(() => e.window.storage.set("productos", JSON.stringify(nuevo), false, {}));
  check("3a. avisa de que no cabe en el equipo y de no cerrar la página", !r.ok && /No cabe/.test(r.error) && /no cierres la página/.test(r.error), r.ok ? "no avisó" : r.error);
  const leido = await intenta(() => e.window.storage.get("productos"));
  const lista = leido.ok && leido.valor && leido.valor.value ? JSON.parse(leido.valor.value) : [];
  check("3b. en esta sesión se sigue viendo el cambio, no la copia vieja", (lista.find((p) => p.id === "P99") || {}).costo === 1.25, leido.error || "sin el cambio");
  check("3c. el equipo nunca pasa del tope", e.ls.ocupado() <= CUOTA, e.ls.ocupado());
  const cola = JSON.parse(e.ls.datos.get("almacen__pendientes_contexto") || "[]");
  check("3d. queda pendiente de subir, sin un valor viejo en la cola", JSON.parse(e.ls.datos.get("almacen__pendientes") || "[]").includes("productos")
    && !cola.some((x) => x && x.key === "productos" && x.valor !== undefined && x.valor !== JSON.stringify(nuevo)), JSON.stringify(cola).slice(0, 200));
}
// 3e. Sin conexión, cuando la copia principal sí cabe y solo la base no: el cambio queda en el equipo, sin error.
{
  const e = entorno({
    inicial: { "almacen:movimientos": RELLENO, "almacen:productos": JSON.stringify(GRANDE) }, nube: GRANDE,
    rpcGuardar: () => ({ data: null, error: { code: "NETWORK", message: "Failed to fetch" } }),
  });
  const nuevo = GRANDE.map((p) => (p.id === "P98" ? { ...p, costo: 1.5 } : p));
  const r = await intenta(() => e.window.storage.set("productos", JSON.stringify(nuevo), false, {}));
  const guardado = JSON.parse(e.ls.datos.get("almacen:productos") || "[]");
  check("3e. el cambio queda en el equipo y pendiente de subir, sin error", r.ok && r.valor.pendienteSincronizacion === true && (guardado.find((p) => p.id === "P98") || {}).costo === 1.5, r.error || r.valor);
}

// 4. Catálogo pequeño: como siempre.
{
  const e = entorno({ inicial: { "almacen:movimientos": RELLENO, "almacen:productos": JSON.stringify(PEQUENO) }, nube: PEQUENO });
  const nuevo = PEQUENO.map((p) => (p.id === "P3" ? { ...p, costo: 0.9 } : p));
  const r = await intenta(() => e.window.storage.set("productos", JSON.stringify(nuevo), false, {}));
  const guardado = JSON.parse(e.ls.datos.get("almacen:productos") || "[]");
  check("4a. se guarda en el equipo", r.ok && (guardado.find((p) => p.id === "P3") || {}).costo === 0.9, r.error);
  check("4b. la base de comparación se retira al confirmar", !e.ls.datos.has("almacen__productos_base_pendiente_p3c"));
  check("4c. sin avisos de espacio", eventoSinEspacio(e).length === 0, eventoSinEspacio(e).length);
}

// 5. Cuando vuelve a caber, vuelve al equipo.
{
  const e = entorno({ inicial: { "almacen:movimientos": "x".repeat(3000000), "almacen:productos": JSON.stringify(PEQUENO) }, nube: GRANDE });
  await intenta(() => e.window.storage.get("productos"));
  e.ls.datos.delete("almacen:movimientos");
  const nuevo = GRANDE.map((p) => (p.id === "P8" ? { ...p, costo: 0.8 } : p));
  const r = await intenta(() => e.window.storage.set("productos", JSON.stringify(nuevo), false, {}));
  const guardado = JSON.parse(e.ls.datos.get("almacen:productos") || "[]");
  check("5. con sitio libre, el catálogo vuelve a guardarse en el equipo", r.ok && guardado.length === 5000 && (guardado.find((p) => p.id === "P8") || {}).costo === 0.8, r.error || guardado.length);
}

console.log(fallos ? `\n${fallos} comprobación(es) fallida(s)` : "\nINV-16 paso 5 (catálogo grande en el equipo): todo correcto");
process.exit(fallos ? 1 : 0);
