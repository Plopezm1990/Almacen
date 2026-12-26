// Hallazgo de la prueba en QA-A2 (25/12/2026): las listas de la empresa no llegan a un equipo nuevo.
//
// Al arrancar, el programa pide las listas (pedidos, conteos, recetas, encargos, traspasos...) antes de
// saber de qué empresa son. El servidor responde que no hay nada para la empresa «pendiente» y el
// programa se queda con la copia del equipo: vacía en un equipo nuevo y atrasada en uno antiguo.
// Solo el catálogo se volvía a pedir al conocer la empresa (F1-01).
//
// El arreglo:
//   A. index-storage-bootstrap.js ofrece la misma regla de fusión que usa al guardar
//      (window.fusionarConNubeAlmacen): lo que cambió este equipo manda; lo que no tocó, manda el
//      servidor; lo nuevo del servidor entra; lo borrado aquí no vuelve.
//   B. fuente.js (y su espejo), al conocer la empresa, vuelve a pedir esas listas con
//      rehidratarListasEmpresaLST y las junta con lo que hay en pantalla con esa regla.
//   C. Lo que acaba de llegar del servidor no se vuelve a subir (saveKey lo salta una vez).
//   D. Está conectado en el arranque: bases guardadas al cargar y relectura antes del stock.
//
//   node tests/inventario/lst-listas-equipo-nuevo-runtime.mjs
import vm from "node:vm";
import { readFileSync } from "node:fs";

const raiz = new URL("../../", import.meta.url);
const bootstrap = readFileSync(new URL("index-storage-bootstrap.js", raiz), "utf8");
const fuente = readFileSync(new URL("fuente.js", raiz), "utf8").replace(/\r\n/g, "\n");
const espejo = readFileSync(new URL("source-recovery/fuente-recuperado.js", raiz), "utf8").replace(/\r\n/g, "\n");
let fallos = 0;
function check(nombre, ok, detalle = "") {
  if (!ok) fallos++;
  console.log(`${ok ? "[OK]  " : "[FAIL]"} ${nombre}${!ok && detalle !== "" ? " — " + (typeof detalle === "string" ? detalle : JSON.stringify(detalle)) : ""}`);
}
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- A. La regla de fusión del bootstrap, a disposición de la pantalla ----------
function montarBootstrap() {
  const data = new Map();
  const localStorage = {
    get length() { return data.size; }, key(i) { return [...data.keys()][i] ?? null; },
    getItem(k) { return data.has(k) ? data.get(k) : null; }, setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); }, clear() { data.clear(); },
  };
  const filas = { pedidos: [{ id: "P1", proveedor: "Del servidor" }] };
  const builder = (table) => {
    const filtros = {};
    const q = {
      select() { return q; }, eq(c, v) { filtros[c] = v; return q; }, order() { return q; }, range() { return q; },
      in() { return q; }, neq() { return q; },
      maybeSingle() {
        if (table !== "almacen_kv") return Promise.resolve({ data: null, error: null });
        if (filtros.empresa_id !== "E1") return Promise.resolve({ data: null, error: null });
        const v = filas[filtros.key];
        return Promise.resolve({ data: v === undefined ? null : { value: v }, error: null });
      },
      then(res, rej) { return Promise.resolve({ data: [], error: null }).then(res, rej); },
    };
    return q;
  };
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
  vm.runInContext(bootstrap, context, { filename: "index-storage-bootstrap.js" });
  context.__modoPruebasLocal = false;
  context.__nubeActiva = true;
  context.__nubeCliente = { auth: { getSession: async () => ({ data: { session: { user: { id: "u-test" } } } }) }, rpc: async () => ({ data: null, error: { code: "PGRST202" } }), from: builder };
  context.__instalacionSyncPermitida = true;
  return context;
}
{
  const w = montarBootstrap();
  const f = w.fusionarConNubeAlmacen;
  check("A0. el bootstrap ofrece la regla de fusión a la pantalla (window.fusionarConNubeAlmacen)", typeof f === "function");
  if (typeof f === "function") {
    const A = { id: "A", n: 1 }, A2 = { id: "A", n: 2 }, A3 = { id: "A", n: 3 }, B = { id: "B", n: 1 }, N = { id: "N", n: 1 };
    const r = (enNube, antes, ahora) => { const x = f(enNube, antes, ahora); return x && x.resultado; };
    check("A1. equipo nuevo (nada en el equipo): entra todo lo del servidor", igual(r([A, B], [], []), [A, B]), r([A, B], [], []));
    check("A2. lo que no tocó este equipo: manda el servidor", igual(r([A2], [A], [A]), [A2]), r([A2], [A], [A]));
    check("A3. lo que cambió este equipo: manda este equipo", igual(r([A2], [A], [A3]), [A3]), r([A2], [A], [A3]));
    check("A4. lo creado aquí que el servidor aún no tiene: se queda", igual(r([A], [A], [A, N]), [A, N]), r([A], [A], [A, N]));
    check("A5. lo borrado aquí no vuelve", igual(r([A, B], [A, B], [A]), [A]), r([A, B], [A, B], [A]));
  }
  // Por qué falla hoy: sin empresa, la lectura va a la empresa «pendiente» y no trae nada.
  const sinEmpresa = await w.storage.get("pedidos");
  w.__empresaActivaIdParaContexto = "E1";
  w.__localActivoIdParaContexto = "L1";
  const conEmpresa = await w.storage.get("pedidos");
  check("A6. (causa) sin empresa la lectura no trae los pedidos; con empresa, sí",
    !(sinEmpresa && sinEmpresa.value && sinEmpresa.value.includes("P1")) && !!(conEmpresa && conEmpresa.value && conEmpresa.value.includes("P1")), { sinEmpresa, conEmpresa });
}

// ---------- B. La relectura en la pantalla ----------
const trozo = (t) => { const i = t.indexOf("var LISTAS_EMPRESA_LST"); const j = t.indexOf("async function sincronizarContextoPm07", i); return i >= 0 && j > i ? t.slice(i, j) : null; };
const codigoF = trozo(fuente), codigoE = trozo(espejo);
check("B0. rehidratarListasEmpresaLST está en fuente.js y es igual en el espejo", !!codigoF && codigoF === codigoE);

function montarPantalla({ respuestas = {}, lanza = {}, conFusion = true, nube = true } = {}) {
  const w = montarBootstrap();
  const fusion = w.fusionarConNubeAlmacen;
  const lecturas = [];
  const window = {
    __nubeActiva: nube,
    storage: {
      get: async (key) => {
        lecturas.push(key);
        if (lanza[key]) throw new Error("sin conexión");
        return { key, value: Object.prototype.hasOwnProperty.call(respuestas, key) ? respuestas[key] : null };
      },
    },
  };
  if (conFusion) window.fusionarConNubeAlmacen = fusion;
  const api = new Function("window", codigoF + "\nreturn { rehidratarListasEmpresaLST, listaYaEnServidorLST, LISTAS_EMPRESA_LST };")(window);
  const estado = {};
  const setters = {};
  const llamadasSet = {};
  const crearSetter = (key) => (u) => { llamadasSet[key] = (llamadasSet[key] || 0) + 1; estado[key] = typeof u === "function" ? u(estado[key]) : u; };
  return { api, window, estado, setters, lecturas, llamadasSet, crearSetter };
}

if (codigoF) {
  const P1 = { id: "P1", proveedor: "Del servidor" };
  const P2 = { id: "P2", proveedor: "Otro equipo" };
  const C1 = { id: "C1", estado: "cerrado" };
  {
    const m = montarPantalla({ respuestas: { pedidos: JSON.stringify([P1]), conteos: JSON.stringify([C1]) } });
    check("B1. la lista cubre las 11 listas del hallazgo",
      igual([...m.api.LISTAS_EMPRESA_LST].sort(), ["conteos", "encargos", "entrevistas", "fichasCosto", "freidoras", "nominas", "ordenesProduccion", "pedidos", "registrosAceite", "traspasos", "turnos"]), m.api.LISTAS_EMPRESA_LST);
    const bases = {};
    for (const k of m.api.LISTAS_EMPRESA_LST) { m.estado[k] = []; bases[k] = []; m.setters[k] = m.crearSetter(k); }
    const r = await m.api.rehidratarListasEmpresaLST({ bases, setters: m.setters, esContextoVigente: () => true });
    check("B2. equipo nuevo: pinta los pedidos y conteos que ya están en el servidor",
      igual(m.estado.pedidos, [P1]) && igual(m.estado.conteos, [C1]), m.estado);
    check("B3. las listas sin nada en el servidor no cambian", igual(m.estado.encargos, []) && !m.llamadasSet.encargos, m.llamadasSet);
    check("B4. pide cada lista una sola vez", m.lecturas.length === 11 && new Set(m.lecturas).size === 11, m.lecturas);
    check("B5. responde ok", r && r.ok === true, r);
    check("B6. lo recibido no se vuelve a subir (saveKey lo salta una vez)",
      m.api.listaYaEnServidorLST("pedidos", [P1]) === true && m.api.listaYaEnServidorLST("pedidos", [P1]) === false, m.window.__listasYaEnServidorLST);
    check("B7. la base de cada lista pasa a ser lo que dio el servidor", igual(bases.pedidos, [P1]) && igual(bases.conteos, [C1]), bases);
  }
  {
    // Un cambio hecho en este equipo después de cargar: se queda y se junta con lo nuevo del servidor.
    const A = { id: "A", proveedor: "Antiguo" }, N = { id: "N", proveedor: "Recién creado aquí" };
    const m = montarPantalla({ respuestas: { pedidos: JSON.stringify([A, P2]) } });
    m.estado.pedidos = [A, N];
    m.setters.pedidos = m.crearSetter("pedidos");
    await m.api.rehidratarListasEmpresaLST({ bases: { pedidos: [A] }, setters: m.setters, esContextoVigente: () => true });
    check("B8. lo creado aquí se queda y entra lo del otro equipo", igual(m.estado.pedidos, [A, N, P2]), m.estado.pedidos);
    check("B9. y como hay algo nuevo de este equipo, SÍ se sube (no se salta)", m.api.listaYaEnServidorLST("pedidos", [A, N, P2]) === false, m.window.__listasYaEnServidorLST);
  }
  {
    // Lo que ya hay en pantalla es igual a lo del servidor: no se toca nada.
    const m = montarPantalla({ respuestas: { pedidos: JSON.stringify([P1]) } });
    m.estado.pedidos = [P1];
    m.setters.pedidos = m.crearSetter("pedidos");
    const antes = m.estado.pedidos;
    await m.api.rehidratarListasEmpresaLST({ bases: { pedidos: [P1] }, setters: m.setters, esContextoVigente: () => true });
    check("B10. sin diferencias deja la misma lista (no provoca guardado)", m.estado.pedidos === antes, m.estado.pedidos);
  }
  {
    // Sin conexión, respuesta vacía o algo que no es una lista: no se toca nada y sigue con las demás.
    const m = montarPantalla({ lanza: { pedidos: true }, respuestas: { conteos: "", encargos: "{}", traspasos: "no es json", turnos: JSON.stringify([P1]) } });
    for (const k of ["pedidos", "conteos", "encargos", "traspasos", "turnos"]) { m.estado[k] = [{ id: "L", local: true }]; m.setters[k] = m.crearSetter(k); }
    const bases = { pedidos: [{ id: "L", local: true }], conteos: [{ id: "L", local: true }], encargos: [{ id: "L", local: true }], traspasos: [{ id: "L", local: true }], turnos: [{ id: "L", local: true }] };
    await m.api.rehidratarListasEmpresaLST({ bases, setters: m.setters, esContextoVigente: () => true });
    check("B11. si una lectura falla o no trae una lista, esa lista no cambia",
      ["pedidos", "conteos", "encargos", "traspasos"].every((k) => igual(m.estado[k], [{ id: "L", local: true }])), m.estado);
    check("B12. y sigue con las demás", igual(m.estado.turnos, [P1]), m.estado.turnos);
  }
  {
    // Si el usuario cambió de local o empresa mientras tanto, se para sin pintar nada.
    const m = montarPantalla({ respuestas: { pedidos: JSON.stringify([P1]) } });
    m.estado.pedidos = []; m.setters.pedidos = m.crearSetter("pedidos");
    const r = await m.api.rehidratarListasEmpresaLST({ bases: { pedidos: [] }, setters: m.setters, esContextoVigente: () => false });
    check("B13. con el contexto cambiado no pinta nada", igual(m.estado.pedidos, []) && r && r.obsoleto === true, { e: m.estado, r });
  }
  {
    const m = montarPantalla({ conFusion: false, respuestas: { pedidos: JSON.stringify([P1]) } });
    m.estado.pedidos = []; m.setters.pedidos = m.crearSetter("pedidos");
    await m.api.rehidratarListasEmpresaLST({ bases: { pedidos: [] }, setters: m.setters, esContextoVigente: () => true });
    check("B14. con un bootstrap antiguo (sin la regla de fusión) no lee ni cambia nada", m.lecturas.length === 0 && igual(m.estado.pedidos, []), m.lecturas);
    const m2 = montarPantalla({ nube: false, respuestas: { pedidos: JSON.stringify([P1]) } });
    m2.estado.pedidos = []; m2.setters.pedidos = m2.crearSetter("pedidos");
    await m2.api.rehidratarListasEmpresaLST({ bases: { pedidos: [] }, setters: m2.setters, esContextoVigente: () => true });
    check("B15. sin nube (modo local) no lee nada", m2.lecturas.length === 0, m2.lecturas);
  }
  {
    // Claves que no son de la lista (productos, movimientos, caja...) no pasan por aquí.
    const m = montarPantalla({ respuestas: { productos: JSON.stringify([P1]) } });
    m.estado.productos = []; m.setters.productos = m.crearSetter("productos");
    await m.api.rehidratarListasEmpresaLST({ bases: { productos: [] }, setters: m.setters, esContextoVigente: () => true });
    check("B16. otras claves (productos) no se releen aquí", !m.lecturas.includes("productos") && igual(m.estado.productos, []), m.lecturas);
  }
}

// ---------- C. saveKey salta una vez lo que acaba de llegar del servidor ----------
{
  const trozoSave = (t) => { const i = t.indexOf("async function saveKey(key, value)"); const j = t.indexOf("function claveContextoPm07", i); return i >= 0 && j > i ? t.slice(i, j) : null; };
  const sF = trozoSave(fuente), sE = trozoSave(espejo);
  check("C0. saveKey es igual en fuente.js y en el espejo", !!sF && sF === sE);
  if (sF && codigoF) {
    const sets = [];
    const window = { storage: { set: async (k, v) => { sets.push([k, v]); return { confirmadoServidor: true }; } }, dispatchEvent() {} };
    const CustomEvent = class { constructor(t, i) { this.type = t; this.detail = i && i.detail; } };
    const api = new Function("window", "CustomEvent", "textoRechazoProductosS4", codigoF + "\n" + sF + "\nreturn { saveKey };")(window, CustomEvent, () => "");
    window.__listasYaEnServidorLST = { pedidos: JSON.stringify([{ id: "P1" }]) };
    await api.saveKey("pedidos", [{ id: "P1" }]);
    check("C1. no sube la lista que acaba de llegar igual del servidor", sets.length === 0, sets);
    await api.saveKey("pedidos", [{ id: "P1" }]);
    check("C2. el salto es de una sola vez: el siguiente guardado sí sube", sets.length === 1, sets);
    window.__listasYaEnServidorLST = { pedidos: JSON.stringify([{ id: "P1" }]) };
    await api.saveKey("pedidos", [{ id: "P1" }, { id: "N" }]);
    check("C3. si la lista ya es distinta, sube", sets.length === 2, sets);
  }
}

// ---------- D. Conectado en el arranque ----------
for (const [nombre, t] of [["fuente.js", fuente], ["espejo", espejo]]) {
  check(`D1. ${nombre}: guarda la base de las listas al terminar la carga`,
    /basesListasLSTRef\.current = \{ pedidos: pedidosFinales, conteos: coMigrado, fichasCosto: fichasCostoFinales, ordenesProduccion: ordenesProduccionFinales, encargos: encargosFinales, traspasos: tr \|\| \[\], turnos: turnosFinales, nominas: nominasFinales, freidoras: freidorasFinales, registrosAceite: registrosAceiteFinales, entrevistas: entr \|\| \[\] \};\s*\n\s*setReady\(true\);/.test(t));
  const i = t.indexOf("await rehidratarListasEmpresaLST(");
  const catalogo = t.indexOf("await rehidratarCatalogoLocalF101({ setProductos, empresaId: empresaContexto");
  const stock = t.indexOf("await sincronizarStockPm07({ setProductos, setMovimientos: setMovimientosContexto");
  check(`D2. ${nombre}: relee las listas al conocer la empresa, después del catálogo y antes del stock`, i > catalogo && catalogo > 0 && stock > i, { i, catalogo, stock });
  check(`D3. ${nombre}: pasa los 11 setters`,
    /rehidratarListasEmpresaLST\(\{ bases: basesListasLSTRef\.current, setters: \{ pedidos: setPedidos, conteos: setConteos, fichasCosto: setFichasCosto, ordenesProduccion: setOrdenesProduccion, encargos: setEncargos, traspasos: setTraspasos, turnos: setTurnos, nominas: setNominas, freidoras: setFreidoras, registrosAceite: setRegistrosAceite, entrevistas: setEntrevistas \}, esContextoVigente \}\)/.test(t));
  check(`D4. ${nombre}: saveKey consulta el salto antes de guardar`, /async function saveKey\(key, value\) \{\n  if \(listaYaEnServidorLST\(key, value\)\) return;/.test(t));
}

console.log(fallos ? `\nLST_LISTAS_EQUIPO_NUEVO=FAIL (${fallos})` : "\nLST_LISTAS_EQUIPO_NUEVO=OK");
process.exit(fallos ? 1 : 0);
