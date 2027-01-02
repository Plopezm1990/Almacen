// Aviso rojo de guardado (fase 4 del inventario, entrega 3, tras la prueba del paso 5 en QA-A2, 24/12/2026).
//
// La prueba en QA-A2 con el equipo lleno enseñó tres fallos del aviso rojo «Un cambio no se ha podido guardar»:
//
//   1. Decía siempre «Comprueba tu conexión… mientras tanto queda guardado en este equipo», también cuando
//      la causa era que no cabe en el equipo. Hay tres casos distintos y cada uno necesita su texto:
//        a) el servidor sí tiene el cambio y solo falta la copia del equipo (no hay nada que reintentar);
//        b) el catálogo solo está en la memoria de la página y no hay conexión (se pierde si se cierra);
//        c) no cabe y tampoco llegó al servidor (se pierde si se cierra la página).
//   2. No se quitaba cuando el reintento subía el cambio bien.
//   3. Tapaba la parte de arriba del contenido: la pantalla le reservaba siempre 56 px, aunque midiera más,
//      y al desplazar el contenido pasaba por debajo del aviso.
//
// Partes:
//   A. index-storage-bootstrap.js REAL (vm): el error de «no cabe» dice cuál de los tres casos es, y un
//      reintento que sube bien avisa a la pantalla con «guardado-confirmado».
//   B. fuente.js y su espejo: saveKey pasa esos datos al aviso; el texto y el botón «Reintentar» según el caso.
//   C. la-orbita-shell.js REAL en jsdom: mide la altura de los avisos y la apunta para que el CSS deje el
//      contenido debajo; y el CSS usa esa medida en vez de los 56 px fijos.
//
//   CFG6_UI_DEPS=<carpeta con node_modules/jsdom> node tests/rediseno/aviso-guardado-sin-espacio-runtime.mjs
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const leer = (p) => readFile(new URL("../../" + p, import.meta.url), "utf8");
const [bootstrap, fuente, espejo, shell, css, index] = await Promise.all([
  leer("index-storage-bootstrap.js"), leer("fuente.js"), leer("source-recovery/fuente-recuperado.js"),
  leer("la-orbita-shell.js"), leer("la-apariencia.css"), leer("index.html"),
]);
let fallos = 0;
function check(nombre, ok, detalle = "") {
  if (!ok) fallos++;
  console.log(`${ok ? "[OK]  " : "[FAIL]"} ${nombre}${!ok && detalle !== "" ? " — " + (typeof detalle === "string" ? detalle : JSON.stringify(detalle)).slice(0, 300) : ""}`);
}
async function intenta(f) { try { return { ok: true, valor: await f() }; } catch (err) { return { ok: false, error: err }; } }

// ------------------------------------------------------------------ A. bootstrap
const CUOTA = 200000;
function errorCuota() { const e = new Error("The quota has been exceeded."); e.name = "QuotaExceededError"; e.code = 22; return e; }
function crearLocalStorage(inicial, { otroError = false } = {}) {
  const datos = new Map(Object.entries(inicial));
  const ocupado = () => { let t = 0; for (const [k, v] of datos) t += k.length + v.length; return t; };
  return {
    datos,
    api: {
      getItem: (k) => (datos.has(k) ? datos.get(k) : null),
      setItem: (k, v) => {
        v = String(v);
        if (otroError && k.startsWith("almacen:nota")) { const e = new Error("Acceso denegado"); e.name = "SecurityError"; e.code = 18; throw e; }
        const antes = datos.has(k) ? k.length + datos.get(k).length : 0;
        if (ocupado() - antes + k.length + v.length > CUOTA) throw errorCuota();
        datos.set(k, v);
      },
      removeItem: (k) => datos.delete(k), key: (i) => [...datos.keys()][i] ?? null, get length() { return datos.size; },
      clear: () => datos.clear(),
    },
  };
}
const prod = (i, extra = {}) => ({ id: "P" + i, nombre: "Producto " + i, empresaId: "E1", localId: "L1", costo: 0.5, precioVenta: 2, ...extra });
const CATALOGO = Array.from({ length: 60 }, (_, i) => prod(i));
function entorno({ inicial, red = { ok: true }, otroError = false }) {
  const ls = crearLocalStorage(inicial, { otroError });
  let catalogo = CATALOGO;
  const kv = new Map();
  const eventos = [];
  const sinRed = () => ({ data: null, error: { code: "", message: "TypeError: Failed to fetch" } });
  const window = {
    dispatchEvent(ev) { eventos.push(ev); return true; }, crypto: { randomUUID: () => "id-" + eventos.length },
    __empresaActivaIdParaContexto: "E1", __localActivoIdParaContexto: "L1", addEventListener() {},
  };
  const cliente = {
    rpc: async (nombre, args) => {
      if (nombre === "inv16_catalogo_leer") return red.ok ? { data: { ok: true, fuente: "lista", productos: catalogo }, error: null } : sinRed();
      if (!red.ok) return sinRed();
      const porId = new Map(catalogo.map((p) => [p.id, p]));
      for (const p of args.p_nuevo || []) porId.set(p.id, p);
      catalogo = [...porId.values()];
      return { data: { ok: true, catalogo_ya_sincronizado: false, lista_confirmada: catalogo }, error: null };
    },
    from() {
      let clave = null;
      const q = {
        select() { return q; }, in() { return q; },
        eq(campo, valor) { if (campo === "key") clave = valor; return q; },
        maybeSingle: async () => (red.ok ? { data: kv.has(clave) ? { value: kv.get(clave) } : null, error: null } : sinRed()),
        upsert: async (fila) => { if (!red.ok) return sinRed(); const f = Array.isArray(fila) ? fila[0] : fila; kv.set(f.key, f.value); return { error: null }; },
      };
      return q;
    },
  };
  vm.runInNewContext(bootstrap, {
    window, localStorage: ls.api, document: { getElementById: () => ({ style: {} }), createElement: () => ({ style: {} }), body: { appendChild() {} } },
    CustomEvent: class { constructor(t, i) { this.type = t; this.detail = i && i.detail; } },
    setTimeout(fn, ms) { if (ms === 0) Promise.resolve().then(fn); return 0; }, clearTimeout() {},
    console: { log() {}, warn() {}, error() {} }, Promise, JSON, Date, Math,
  }, { filename: "index-storage-bootstrap.js" });
  window.__nubeActiva = true;
  window.__nubeCliente = cliente;
  window.__instalacionSyncPermitida = true;
  return { window, ls, eventos, kv, catalogo: () => catalogo };
}
const relleno = (libre) => "x".repeat(CUOTA - libre);
const datosError = (r) => (r.ok ? null : { sinEspacioEquipo: r.error && r.error.sinEspacioEquipo, confirmadoServidor: r.error && r.error.confirmadoServidor, soloEnPagina: r.error && r.error.soloEnPagina });

// A1. Catálogo sin sitio y sin conexión: solo queda en la página.
{
  const red = { ok: true };
  // Hueco libre: la mitad de lo que ocupa el catálogo, así que no cabe.
  const e = entorno({ inicial: { "almacen:relleno": relleno(Math.floor(JSON.stringify(CATALOGO).length / 2)) }, red });
  await intenta(() => e.window.storage.get("productos"));
  red.ok = false;
  const nuevo = CATALOGO.map((p) => (p.id === "P7" ? { ...p, costo: 1.25 } : p));
  const r = await intenta(() => e.window.storage.set("productos", JSON.stringify(nuevo), false, {}));
  const d = datosError(r);
  check("A1. catálogo sin sitio y sin conexión: el error dice que solo está en la página",
    !r.ok && d.sinEspacioEquipo === true && d.soloEnPagina === true && d.confirmadoServidor === false, r.ok ? "no falló" : d);

  // A5/A6. El reintento: si sigue sin red no se da por guardado; si sube, se avisa a la pantalla.
  await e.window.subirPendientes();
  check("A6. un reintento que falla no avisa de «guardado»", !e.eventos.some((ev) => ev.type === "guardado-confirmado"));
  red.ok = true;
  await e.window.subirPendientes();
  const conf = e.eventos.filter((ev) => ev.type === "guardado-confirmado").map((ev) => ev.detail && ev.detail.key);
  check("A5. un reintento que sube bien avisa «guardado-confirmado» de esa clave", conf.includes("productos"), conf);
  check("A5b. y el servidor tiene el cambio", (e.catalogo().find((p) => p.id === "P7") || {}).costo === 1.25);
}
// A2. Otra clave que no cabe en el equipo, pero el servidor sí la tiene.
{
  const e = entorno({ inicial: { "almacen:relleno": relleno(2000) } });
  const r = await intenta(() => e.window.storage.set("notaPruebaAviso", JSON.stringify({ texto: "y".repeat(5000) }), false));
  const d = datosError(r);
  check("A2. no cabe pero el servidor la tiene: el error lo dice", !r.ok && d.sinEspacioEquipo === true && d.confirmadoServidor === true && d.soloEnPagina === false, r.ok ? "no falló" : d);
  check("A2b. el servidor tiene el valor", e.kv.has("notaPruebaAviso"));
}
// A3. No cabe y tampoco llega al servidor.
{
  const e = entorno({ inicial: { "almacen:relleno": relleno(2000) }, red: { ok: false } });
  const r = await intenta(() => e.window.storage.set("notaPruebaAviso", JSON.stringify({ texto: "y".repeat(5000) }), false));
  const d = datosError(r);
  check("A3. no cabe y no llega al servidor: el error lo dice", !r.ok && d.sinEspacioEquipo === true && d.confirmadoServidor === false && d.soloEnPagina === false, r.ok ? "no falló" : d);
}
// A7. En «modo local» nada se sube: el catálogo que no cabe se pierde al cerrar, no «se subirá».
{
  const e = entorno({ inicial: { "almacen:relleno": relleno(Math.floor(JSON.stringify(CATALOGO).length / 2)) } });
  e.window.__modoPruebasLocal = true;
  const r = await intenta(() => e.window.storage.set("productos", JSON.stringify(CATALOGO), false, {}));
  const d = datosError(r);
  check("A7. modo local sin sitio: el error no dice que se subirá", !r.ok && d.sinEspacioEquipo === true && d.soloEnPagina === false && d.confirmadoServidor === false, r.ok ? "no falló" : d);
}
// A4. Un fallo del equipo que no es de espacio no se presenta como «no cabe».
{
  const e = entorno({ inicial: {}, otroError: true });
  const r = await intenta(() => e.window.storage.set("notaPruebaAviso", JSON.stringify({ texto: "z" }), false));
  check("A4. otro fallo del equipo no se marca como falta de espacio", !r.ok && !(r.error && r.error.sinEspacioEquipo), r.ok ? "no falló" : datosError(r));
}

// ------------------------------------------------------------------ B. fuente.js y su espejo
function trozo(texto, inicio, fin) {
  const a = texto.indexOf(inicio); const b = a < 0 ? -1 : texto.indexOf(fin, a + inicio.length);
  return a < 0 || b < 0 ? null : texto.slice(a, b);
}
const AVISO_INI = "const NOMBRES_COLECCION_AVISO_F101 = {"; const AVISO_FIN = "// ==== CAMPOS VACIOS NUEVOS";
const SAVE_INI = "async function saveKey(key, value) {"; const SAVE_FIN = "function claveContextoPm07(";
const avisoF = trozo(fuente, AVISO_INI, AVISO_FIN); const avisoE = trozo(espejo, AVISO_INI, AVISO_FIN);
const saveF = trozo(fuente, SAVE_INI, SAVE_FIN); const saveE = trozo(espejo, SAVE_INI, SAVE_FIN);
check("B0. fuente.js y su espejo tienen los mismos textos del aviso y el mismo saveKey", !!avisoF && avisoF === avisoE && !!saveF && saveF === saveE);
{
  const ctx = {};
  vm.runInNewContext(avisoF + "\n;this.texto = typeof textoFalloGuardadoF101 === 'function' ? textoFalloGuardadoF101 : null; this.reintentar = typeof mostrarReintentarFalloF101 === 'function' ? mostrarReintentarFalloF101 : null;", ctx);
  const t = ctx.texto || (() => null); const re = ctx.reintentar || (() => null);
  const servidor = t({ key: "movimientos", sinEspacio: true, confirmadoServidor: true });
  const pagina = t({ key: "productos", sinEspacio: true, soloEnPagina: true });
  const perdido = t({ key: "proveedores", sinEspacio: true });
  check("B1. servidor sí, equipo no: dice que está guardado en el servidor y no pide revisar la conexión",
    typeof servidor === "string" && /guardados? en el servidor/.test(servidor) && /no cabe/i.test(servidor) && !/conexi[oó]n o reintenta/.test(servidor) && /movimientos de stock/.test(servidor), servidor);
  // Prueba en QA-A2 (24/12/2026): este aviso sale también al cargar, cuando es la aplicación la que rehace
  // la copia y nadie ha cambiado nada. «El cambio» confundía; «Los datos» vale para los dos casos.
  check("B1b. servidor sí, equipo no: habla de «los datos», no de «el cambio»",
    servidor === "Los datos (movimientos de stock) están guardados en el servidor, pero no caben en la copia de este equipo: sin conexión, este equipo no los tendrá al día.", servidor);
  check("B2. solo en la página: pide no cerrar ni recargar la página", typeof pagina === "string" && /no cierres ni recargues la p[aá]gina/.test(pagina) && /cat[aá]logo de productos/.test(pagina) && !/queda guardado en este equipo/.test(pagina), pagina);
  check("B3. no cabe ni llegó al servidor: avisa de que se pierde al cerrar", typeof perdido === "string" && /se perder[aá]/.test(perdido) && /proveedores/.test(perdido), perdido);
  check("B4. un fallo normal (sin espacio) sigue con el texto de siempre", t({ key: "productos" }) === null);
  check("B5. «Reintentar» solo cuando hay algo que reintentar",
    re({ key: "x" }) === true && re({ key: "productos", sinEspacio: true, soloEnPagina: true }) === true
      && re({ key: "movimientos", sinEspacio: true, confirmadoServidor: true }) === false && re({ key: "x", sinEspacio: true }) === false);
}
{
  const eventos = [];
  const error = Object.assign(new Error("No cabe en el almacenamiento de este equipo (productos)"), { sinEspacioEquipo: true, confirmadoServidor: false, soloEnPagina: true });
  const ctx = { window: { storage: { set: async () => { throw error; } }, dispatchEvent: (ev) => eventos.push(ev) }, CustomEvent: class { constructor(t, i) { this.type = t; this.detail = i && i.detail; } }, console: { error() {} }, listaYaEnServidorLST: () => false };
  vm.runInNewContext(saveF + "\n;this.saveKey = saveKey;", ctx);
  await ctx.saveKey("productos", [1]);
  const d = (eventos.find((ev) => ev.type === "fallo-guardado") || {}).detail || {};
  check("B6. saveKey pasa al aviso si no cabe, si lo tiene el servidor y si solo está en la página",
    d.sinEspacio === true && d.confirmadoServidor === false && d.soloEnPagina === true && /No cabe/.test(d.mensaje || ""), d);
}
{
  const recibe = trozo(fuente, "function onFalloGuardado(e2) {", "window.addEventListener(\"fallo-guardado\"");
  check("B7. la pantalla guarda esos datos al recibir el fallo",
    !!recibe && /sinEspacio: e2\.detail\.sinEspacio === true/.test(recibe) && /confirmadoServidor: e2\.detail\.confirmadoServidor === true/.test(recibe) && /soloEnPagina: e2\.detail\.soloEnPagina === true/.test(recibe), recibe);
  const pinta = trozo(fuente, "fallosGuardado[0].rechazo\n", "fallosCarga.length > 0 &&");
  check("B8. el aviso usa el texto del caso y muestra «Reintentar» solo si procede",
    !!pinta && /textoFalloGuardadoF101\(fallosGuardado\[0\]\)/.test(pinta) && /mostrarReintentarFalloF101\(fallosGuardado\[0\]\) &&/.test(pinta)
      && /"\\u26A0 Un cambio no se ha podido guardar \(", nombreColeccionAvisoF101\(fallosGuardado\[0\]\.key\)/.test(pinta), pinta && pinta.slice(0, 200));
  const recibeE = trozo(espejo, "function onFalloGuardado(e2) {", "window.addEventListener(\"fallo-guardado\"");
  const pintaE = trozo(espejo, "fallosGuardado[0].rechazo\n", "fallosCarga.length > 0 &&");
  check("B9. el espejo recibe y pinta el aviso igual", recibe === recibeE && pinta === pintaE);
}

// ------------------------------------------------------------------ C. el marco no deja el contenido debajo del aviso
{
  const deps = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
  if (!deps) { console.error("CFG6_UI_DEPS no está definido: indica una carpeta con node_modules que contenga jsdom."); process.exit(2); }
  const { JSDOM } = createRequire(join(resolve(deps), "package.json"))("jsdom");
  const dom = new JSDOM(`<!doctype html><html data-la-diseno="orbita"><head></head><body><div id="root"><div class="w-full min-h-[700px]" data-la-contenedor="orbita">
    <div id="aviso1" style="position: sticky; top: 0px; z-index: 40;">⚠ Primer aviso</div>
    <div id="aviso2" style="position: sticky; top: 0px; z-index: 40;">⚠ Segundo aviso</div>
    <aside><nav><button>Inicio</button></nav></aside><main><h1>Productos</h1><button>Importar / exportar</button></main>
  </div></div></body></html>`, { runScripts: "outside-only", pretendToBeVisual: true, url: "https://ejemplo.invalid/" });
  const { window } = dom; const doc = window.document;
  const alturas = { aviso1: 84, aviso2: 40 };
  for (const id of Object.keys(alturas)) doc.getElementById(id).getBoundingClientRect = () => ({ top: 0, left: 0, right: 100, bottom: alturas[id], width: 100, height: alturas[id], x: 0, y: 0 });
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  let errorShell = null;
  try { window.eval(shell); } catch (e) { errorShell = e; }
  await new Promise((r) => setTimeout(r, 50));
  const marco = doc.querySelector('[data-la-contenedor]');
  const v = (el, n) => (el ? el.style.getPropertyValue(n).trim() : "");
  check("C0. el marco se monta en jsdom", !errorShell && marco.classList.contains("la-orbita-shell"), errorShell && errorShell.message);
  check("C1. apunta la altura total de los avisos (84 + 40)", v(marco, "--la-alertas-alto") === "124px", v(marco, "--la-alertas-alto"));
  check("C2. el segundo aviso se coloca debajo del primero", v(doc.getElementById("aviso1"), "--la-alerta-desde") === "0px" && v(doc.getElementById("aviso2"), "--la-alerta-desde") === "84px",
    [v(doc.getElementById("aviso1"), "--la-alerta-desde"), v(doc.getElementById("aviso2"), "--la-alerta-desde")]);
  alturas.aviso1 = 120; window.dispatchEvent(new window.Event("resize")); await new Promise((r) => setTimeout(r, 50));
  check("C3. si el aviso cambia de alto (otra anchura de pantalla), se vuelve a medir", v(marco, "--la-alertas-alto") === "160px", v(marco, "--la-alertas-alto"));
  doc.getElementById("aviso1").remove(); doc.getElementById("aviso2").remove(); await new Promise((r) => setTimeout(r, 80));
  check("C4. sin avisos no queda hueco reservado", ["", "0px"].includes(v(marco, "--la-alertas-alto")), v(marco, "--la-alertas-alto"));
  window.close();
}
check("C5. el CSS coloca cada aviso según su medida",
  /\.la-orbita-shell > \.la-orbita-alert \{ top: calc\(var\(--la-shell-header-height\) \+ var\(--la-alerta-desde, 0px\)\) !important; left: var\(--la-shell-width\) !important;/.test(css));
check("C6. el contenido empieza debajo de los avisos (margen medido), no con 56 px fijos por dentro",
  /\.la-orbita-shell:has\(> \.la-orbita-alert\) > \.la-orbita-main \{ margin-top: var\(--la-alertas-alto, 56px\) !important; \}/.test(css) && !/> \.la-orbita-main \{ padding-top: 56px !important; \}/.test(css));
check("C7. en modo caja el aviso sigue dentro del flujo, sin margen",
  /html\[data-tpv-caja="1"\] \.la-orbita-shell:has\(> \.la-orbita-alert\) > \.la-orbita-main \{ margin-top: 0 !important; padding-top: 12px !important; \}/.test(css));
check("C8. index.html pide las versiones nuevas", /la-apariencia\.css\?v=(aviso-guardado-20261224|inv24p1-20261225|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101)/.test(index) && /la-orbita-shell\.js\?v=(aviso-guardado-20261224|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap4b-20261227|ap4c-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231)/.test(index)
  && /fuente\.js\?v=(aviso-guardado-20261224|inv17b-20261224|inv13f-20261224|inv13v-20261224|inv13c-20261224|inv13p5-20261224|inv13p6-20261224|inv13p8-20261224|inv33p1-20261225|inv24p1-20261225|inv33s1-20261225|inv22f1-20261225|inv14l1-20261225|f5e5h1-20261225|f5e6h1-20261225|lst1-20261226|inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(index) && /index-storage-bootstrap\.js\?v=(aviso-guardado-20261224|inv16f-20261224|lst1-20261226|ap1a-20261226|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101)/.test(index));

if (fallos) { console.log(`\n${fallos} comprobación(es) fallida(s)`); process.exit(1); }
console.log("\nAviso rojo de guardado: todo correcto");
