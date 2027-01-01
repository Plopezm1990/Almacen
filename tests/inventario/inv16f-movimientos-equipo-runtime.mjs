// INV-16 paso 5c (24/12/2026): la copia de los movimientos en el equipo tiene un tope.
//
// La prueba del paso 5 en QA-A2 enseñó que los movimientos ocupan mucho más que el catálogo (unos 744
// caracteres cada uno) y se guardaban enteros en el equipo, sin límite:
//
//   - La lectura del servidor ya trae como mucho los 2.000 más recientes del local activo, pero en la
//     lista de la pantalla se van sumando los de cada local que se visita en la sesión, y todo eso se
//     copiaba al equipo.
//   - Sin conexión, la cola de pendientes guardaba OTRA copia entera de la lista, así que ocupaban el doble.
//   - Con el equipo lleno, lo primero que fallaba era guardar los movimientos, y detrás todo lo demás.
//
// Regla nueva (solo la copia del equipo; la lista de la pantalla no cambia mientras la página está abierta):
//   1. Los movimientos que no están confirmados en el servidor (sin la marca _pm07Servidor) se guardan
//      SIEMPRE: pueden estar pendientes de subir.
//   2. De los confirmados en el servidor se guardan como mucho 2.000 (el mismo tope que la lectura): primero
//      los del local activo y después los más recientes. Se mantiene el orden de la lista.
//   3. La cola de pendientes solo guarda lo que falta por subir (los no confirmados), no la lista entera.
//   4. Nada de esto borra en el servidor: los movimientos están en NUNCA_BORRAR.
//
//   node tests/inventario/inv16f-movimientos-equipo-runtime.mjs
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const bootstrap = await readFile(new URL("../../index-storage-bootstrap.js", import.meta.url), "utf8");
let fallos = 0;
function check(nombre, ok, detalle = "") {
  if (!ok) fallos++;
  console.log(`${ok ? "[OK]  " : "[FAIL]"} ${nombre}${!ok && detalle !== "" ? " — " + (typeof detalle === "string" ? detalle : JSON.stringify(detalle)).slice(0, 300) : ""}`);
}
async function intenta(f) { try { return { ok: true, valor: await f() }; } catch (err) { return { ok: false, error: err }; } }

// Movimientos de prueba con la forma que les da inventario-motor-stock-v1.js (los del servidor) y la del
// alta con stock inicial de fuente.js (los que nacen en la pantalla).
const hora = (i) => new Date(Date.UTC(2026, 11, 24, 12, 0, 0) - i * 60000).toISOString();
function servidor(local, i) {
  return { id: `pm07-${local}-${i}`, operationId: `op-${local}-${i}`, productoId: "P1", localId: local, empresaId: "E1", cantidad: -1,
    tipo: "VENTA", motivo: "VENTA", referencia: "PM-07", creadoEn: hora(i), fecha: "2026-12-24", hora: "12:00",
    datos: { linea_id: `l-${i}`, relleno: "x".repeat(200) }, _pm07Servidor: true };
}
function pantalla(local, i) {
  return { id: `mov-${local}-${i}`, operationId: `opm-${local}-${i}`, productoId: "P2", empresaId: "E1", localId: local,
    cantidad: 5, tipo: "ENTRADA", motivo: "Stock inicial", origen: "addProducto", fecha: "2026-12-24", hora: "12:00" };
}
const rango = (n, f) => Array.from({ length: n }, (_, i) => f(i));

function entorno({ red = { ok: true }, contexto = { empresa: "E1", local: "L1" } } = {}) {
  const datos = new Map();
  const ls = {
    getItem: (k) => (datos.has(k) ? datos.get(k) : null), setItem: (k, v) => { datos.set(k, String(v)); },
    removeItem: (k) => datos.delete(k), key: (i) => [...datos.keys()][i] ?? null, get length() { return datos.size; }, clear: () => datos.clear(),
  };
  const registro = new Map(); // movimientos_registro (tabla heredada, una fila por movimiento)
  const insertados = [];
  const eventos = [];
  const sinRed = () => ({ data: null, error: { code: "", message: "TypeError: Failed to fetch" } });
  const window = {
    dispatchEvent(ev) { eventos.push(ev); return true; }, crypto: { randomUUID: () => "id-" + eventos.length }, addEventListener() {},
    __empresaActivaIdParaContexto: contexto.empresa, __localActivoIdParaContexto: contexto.local,
  };
  const cliente = {
    rpc: async () => (red.ok ? { data: null, error: null } : sinRed()),
    from(tabla) {
      const q = {
        _id: null,
        select() { return q; }, order() { return q; }, in() { return q; },
        eq(campo, valor) { if (campo === "id") q._id = valor; return q; },
        range: async (a, b) => {
          if (!red.ok) return sinRed();
          if (tabla !== "movimientos_registro") return { data: [], error: null };
          return { data: [...registro.values()].slice(a, b + 1), error: null };
        },
        limit: async () => (red.ok ? { data: [], error: null } : sinRed()),
        maybeSingle: async () => (red.ok ? { data: q._id && registro.has(q._id) ? registro.get(q._id) : null, error: null } : sinRed()),
        insert: async (filas) => {
          if (!red.ok) return sinRed();
          for (const f of filas) { registro.set(f.id, { id: f.id, datos: f.datos, empresa_id: f.empresa_id, local_id: f.local_id }); insertados.push(f.id); }
          return { error: null };
        },
        upsert: async () => (red.ok ? { error: null } : sinRed()),
      };
      return q;
    },
  };
  vm.runInNewContext(bootstrap, {
    window, localStorage: ls, document: { getElementById: () => ({ style: {} }), createElement: () => ({ style: {} }), body: { appendChild() {} } },
    CustomEvent: class { constructor(t, i) { this.type = t; this.detail = i && i.detail; } },
    setTimeout(fn, ms) { if (ms === 0) Promise.resolve().then(fn); return 0; }, clearTimeout() {},
    console: { log() {}, warn() {}, error() {}, info() {} }, Promise, JSON, Date, Math,
  }, { filename: "index-storage-bootstrap.js" });
  window.__nubeActiva = true;
  window.__nubeCliente = cliente;
  window.__instalacionSyncPermitida = true;
  const copia = () => { const t = ls.getItem("almacen:movimientos"); return t === null ? null : JSON.parse(t); };
  const pendiente = () => (JSON.parse(ls.getItem("almacen__pendientes_contexto") || "[]")).find((e) => e && e.key === "movimientos") || null;
  return { window, ls, registro, insertados, eventos, copia, pendiente, red };
}
const ids = (lista) => (lista || []).map((m) => m.id);
const deServidor = (lista) => (lista || []).filter((m) => m._pm07Servidor === true);
const sinServidor = (lista) => (lista || []).filter((m) => m._pm07Servidor !== true);

// 0. Una lista pequeña se guarda tal cual, carácter a carácter.
{
  const e = entorno();
  const lista = [...rango(30, (i) => servidor("L1", i)), pantalla("L1", 0)];
  const texto = JSON.stringify(lista);
  await e.window.storage.set("movimientos", texto, false);
  check("0. lista pequeña: la copia del equipo es exactamente la misma", e.ls.getItem("almacen:movimientos") === texto);
}

// 1. Un solo local con más de 2.000 del servidor: se quedan los 2.000 más recientes y todos los de la pantalla.
{
  const e = entorno();
  const lista = [...rango(2600, (i) => servidor("L1", i)), pantalla("L1", 0), pantalla("L1", 1)];
  const r = await intenta(() => e.window.storage.set("movimientos", JSON.stringify(lista), false));
  const c = e.copia();
  check("1a. el guardado sale bien", r.ok, r.ok ? "" : r.error.message);
  check("1b. del servidor quedan como mucho 2.000", deServidor(c).length === 2000, deServidor(c).length);
  check("1c. son los más recientes", deServidor(c).every((m) => Number(m.id.split("-").pop()) < 2000));
  check("1d. los que nacieron en la pantalla se guardan todos", ids(sinServidor(c)).join() === "mov-L1-0,mov-L1-1", ids(sinServidor(c)));
  const orden = ids(c); const esperado = ids(lista).filter((id) => orden.includes(id));
  check("1e. se mantiene el orden de la lista", orden.join() === esperado.join());
}

// 2. Varios locales visitados en la sesión: primero los del local activo, después los más recientes del resto.
{
  const e = entorno({ contexto: { empresa: "E1", local: "L1" } });
  // L2 tiene movimientos más recientes que L1, pero el local activo es L1.
  const l1 = rango(800, (i) => servidor("L1", i + 100));
  const l2 = rango(1800, (i) => servidor("L2", i));
  const lista = [...l2, ...l1, pantalla("L2", 0)];
  await e.window.storage.set("movimientos", JSON.stringify(lista), false);
  const c = e.copia();
  const delL1 = deServidor(c).filter((m) => m.localId === "L1");
  const delL2 = deServidor(c).filter((m) => m.localId === "L2");
  check("2a. todos los del local activo se guardan", delL1.length === 800, delL1.length);
  check("2b. del resto, solo hasta completar 2.000, los más recientes", delL2.length === 1200 && delL2.every((m) => Number(m.id.split("-").pop()) < 1200), delL2.length);
  check("2c. los de la pantalla de otro local no se pierden", ids(sinServidor(c)).join() === "mov-L2-0", ids(sinServidor(c)));
}

// 3. La subida no cambia: llegan al servidor todos los de la pantalla, aunque la copia del equipo esté recortada.
{
  const e = entorno();
  const lista = [...rango(2600, (i) => servidor("L1", i)), pantalla("L1", 0), pantalla("L2", 1)];
  const r = await e.window.storage.set("movimientos", JSON.stringify(lista), false);
  check("3a. confirmado en el servidor", r && r.confirmadoServidor === true, r);
  check("3b. se subieron los de la pantalla y ninguno del servidor", e.insertados.sort().join() === "mov-L1-0,mov-L2-1", e.insertados);
}

// 4. Sin conexión, la cola no guarda otra copia entera: solo lo que falta por subir.
{
  const e = entorno({ red: { ok: false } });
  const lista = [...rango(2600, (i) => servidor("L1", i)), pantalla("L1", 0)];
  await intenta(() => e.window.storage.set("movimientos", JSON.stringify(lista), false));
  const p = e.pendiente();
  const valor = p && typeof p.valor === "string" ? JSON.parse(p.valor) : null;
  check("4a. queda pendiente de subir", !!p, p);
  check("4b. la cola guarda solo lo que falta por subir", Array.isArray(valor) && ids(valor).join() === "mov-L1-0", valor ? valor.length : p);
  check("4c. la copia del equipo también tiene el tope", deServidor(e.copia()).length === 2000, deServidor(e.copia()).length);

  // 5. Al volver la conexión se sube lo que faltaba y se avisa a la pantalla.
  e.red.ok = true;
  await e.window.subirPendientes();
  check("5a. al volver la conexión se sube lo que faltaba", e.insertados.join() === "mov-L1-0", e.insertados);
  check("5b. y la pantalla recibe «guardado-confirmado»", e.eventos.some((ev) => ev.type === "guardado-confirmado" && ev.detail && ev.detail.key === "movimientos"));
  check("5c. y la cola queda vacía", !e.pendiente());

  // 6. Abrir sin conexión lee la copia recortada, que se puede usar.
  e.red.ok = false;
  const r6 = await intenta(() => e.window.storage.get("movimientos"));
  const leida = r6.ok && r6.valor && typeof r6.valor.value === "string" ? JSON.parse(r6.valor.value) : null;
  check("6. sin conexión se abre con la copia recortada", Array.isArray(leida) && leida.length === 2001, leida ? leida.length : (r6.ok ? r6.valor : r6.error.message));
}

// 7. «Reintentar» del aviso tampoco mete la lista entera en la cola.
{
  const e = entorno();
  const lista = [...rango(2600, (i) => servidor("L1", i)), pantalla("L1", 0)];
  await e.window.storage.set("movimientos", JSON.stringify(lista), false);
  e.red.ok = false;
  await e.window.reintentarSincronizacion("movimientos");
  const p = e.pendiente();
  const valor = p && typeof p.valor === "string" ? JSON.parse(p.valor) : null;
  check("7. «Reintentar» deja en la cola solo lo que falta por subir", Array.isArray(valor) && ids(valor).join() === "mov-L1-0", valor ? valor.length : p);
}

// 8. Cuánto ocupa: con 2.600 del local activo y 1.800 de otro, la copia del equipo más la cola, antes y ahora.
{
  const e = entorno({ red: { ok: false } });
  const lista = [...rango(2600, (i) => servidor("L1", i)), ...rango(1800, (i) => servidor("L2", i)), pantalla("L1", 0)];
  const entero = JSON.stringify(lista).length;
  await intenta(() => e.window.storage.set("movimientos", JSON.stringify(lista), false));
  const ocupa = (e.ls.getItem("almacen:movimientos") || "").length + (e.ls.getItem("almacen__pendientes_contexto") || "").length;
  console.log(`      lista de la pantalla: ${entero} caracteres; equipo + cola antes: ${entero * 2}; ahora: ${ocupa}`);
  check("8. sin conexión, equipo + cola ocupan menos de la mitad que la lista entera", ocupa < entero / 2, { entero, ocupa });
}

// 10. «Modo local» (D-19): la copia aparte que se guarda para preguntar al entrar con sesión tampoco lleva
// la lista entera (se vio en Chromium: 3 millones de caracteres más). Solo lleva lo que falta por subir.
{
  const base = rango(2600, (i) => servidor("L1", i));
  const e = entorno();
  e.window.__modoPruebasLocal = true;
  e.ls.setItem("almacen:movimientos", JSON.stringify(base));
  await e.window.storage.set("movimientos", JSON.stringify([pantalla("L1", 0), ...base]), false);
  const c = JSON.parse(e.ls.getItem("almacen__modo_local_cambios") || "[]").find((x) => x && x.key === "movimientos");
  const valor = c && typeof c.valor === "string" ? JSON.parse(c.valor) : null;
  check("10a. en modo local se apunta el cambio para preguntar al entrar", !!c, c);
  check("10b. y la copia aparte guarda solo lo que falta por subir", Array.isArray(valor) && ids(valor).join() === "mov-L1-0", valor ? valor.length : c);
  check("10c. la copia del equipo también tiene el tope", deServidor(e.copia()).length === 2000, deServidor(e.copia()).length);
  // Si solo cambian movimientos ya confirmados en el servidor no hay nada que subir: no se pregunta por ellos.
  const e2 = entorno();
  e2.window.__modoPruebasLocal = true;
  e2.ls.setItem("almacen:movimientos", JSON.stringify(base.slice(0, 10)));
  await e2.window.storage.set("movimientos", JSON.stringify(base.slice(0, 20)), false);
  const c2 = JSON.parse(e2.ls.getItem("almacen__modo_local_cambios") || "[]").find((x) => x && x.key === "movimientos");
  check("10d. si solo cambian movimientos ya confirmados en el servidor, no se pregunta por ellos", !c2, c2);
}

// 11. Un valor que no es una lista legible se guarda tal cual: el tope nunca puede perder datos.
{
  const e = entorno({ red: { ok: false } });
  const raro = '{"no":"es una lista"';
  await intenta(() => e.window.storage.set("movimientos", raro, false));
  const p = e.pendiente();
  check("11. un valor ilegible se guarda tal cual en el equipo y en la cola", e.ls.getItem("almacen:movimientos") === raro && !!p && p.valor === raro, p);
}

const index = await readFile(new URL("../../index.html", import.meta.url), "utf8");
check("9. index.html pide la versión nueva del almacenamiento", /index-storage-bootstrap\.js\?v=(lst1-20261226|ap1a-20261226|qaf-20270101)/.test(index));

if (fallos) { console.log(`\n${fallos} comprobación(es) fallida(s)`); process.exit(1); }
console.log("\nINV-16 paso 5c (tope de los movimientos en el equipo): todo correcto");
