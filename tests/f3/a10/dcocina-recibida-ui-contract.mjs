// D-cocina (20/12/2026): botón «Recibida» en «Cocina y comandas».
// 1) Ejecuta la función real del cliente (confirmarRecepcionComandaA10) con un servidor simulado.
// 2) Comprueba en el código de la pantalla que el botón solo sale en comandas PENDIENTE con estación y que la
//    comanda recibida enseña la hora.
// fuente.js y su copia de recuperación deben llevar lo mismo.
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const fuentes = {
  "fuente.js": await readFile(new URL("../../../fuente.js", import.meta.url), "utf8"),
  "source-recovery/fuente-recuperado.js": await readFile(new URL("../../../source-recovery/fuente-recuperado.js", import.meta.url), "utf8"),
};

function extraer(src) {
  const ini = src.indexOf("  async function confirmarRecepcionComandaA10(");
  const fin = src.indexOf("  async function resolverMermaComandaA10(", ini);
  assert.ok(ini > 0 && fin > ini, "no se encuentra confirmarRecepcionComandaA10");
  return src.slice(ini, fin);
}

async function probar(codigo, { operatingDay = null, diaServidor = "2026-12-20", falloRpc = null } = {}) {
  const llamadas = [];
  const supabase = {
    rpc: async (nombre, params) => {
      llamadas.push({ via: "rpc", nombre, params });
      if (nombre === "abc_obtener_dia_operativo_local") return { data: diaServidor ? { operating_day: diaServidor } : {}, error: null };
      throw new Error("rpc inesperada " + nombre);
    },
  };
  const ctx = {
    contextoA10: async (requiereDia) => {
      llamadas.push({ via: "contexto", requiereDia });
      return { supabase, empresaId: "E1", localId: "L1", terminalId: "T1", sessionId: "S1", operatingDay };
    },
    rpcA02ConRecuperacion: async (sb, nombre, params, emp, loc, op) => {
      llamadas.push({ via: "rpcA02", nombre, params, emp, loc, op });
      if (falloRpc) throw new Error(falloRpc);
      return { ok: true, estado: "RECIBIDA", ya_recibida: false };
    },
    respuestaErrorA06: (e) => ({ ok: false, error: "generico:" + String(e?.message || e) }),
    Date,
  };
  vm.createContext(ctx);
  vm.runInContext(codigo + "\nthis.__f = confirmarRecepcionComandaA10;", ctx);
  return { f: ctx.__f, llamadas };
}

for (const [nombre, src] of Object.entries(fuentes)) {
  const codigo = extraer(src);

  // Tablet de cocina sin cuenta abierta: el día lo da el servidor; no exige contexto de cuenta.
  let p = await probar(codigo);
  let r = await p.f("c-1");
  assert.equal(r.ok, true, nombre);
  assert.deepEqual(p.llamadas[0], { via: "contexto", requiereDia: false }, nombre + ": no exige cuenta abierta");
  assert.equal(p.llamadas[1].nombre, "abc_obtener_dia_operativo_local", nombre);
  const llamada = p.llamadas.find((l) => l.via === "rpcA02");
  assert.equal(llamada.nombre, "abc_confirmar_recepcion_comanda", nombre);
  assert.equal(llamada.params.p_comanda_id, "c-1");
  assert.equal(llamada.params.p_operating_day, "2026-12-20");
  assert.equal(llamada.params.p_terminal_id, "T1");
  assert.equal(llamada.params.p_session_id, "S1");
  assert.equal(llamada.params.p_empresa_id, "E1");
  assert.equal(llamada.params.p_local_id, "L1");
  assert.match(llamada.params.p_operation_id, /^a10\.ui\.recibida\.c-1\.\d+$/);
  assert.equal(llamada.op, llamada.params.p_operation_id);

  // Con día de la cuenta en este navegador: lo usa sin preguntar al servidor.
  p = await probar(codigo, { operatingDay: "2026-12-19" });
  r = await p.f("c-2");
  assert.equal(r.ok, true);
  assert.equal(p.llamadas.some((l) => l.nombre === "abc_obtener_dia_operativo_local"), false);
  assert.equal(p.llamadas.find((l) => l.via === "rpcA02").params.p_operating_day, "2026-12-19");

  // Sin comanda: no llama al servidor.
  p = await probar(codigo);
  r = await p.f("  ");
  assert.equal(r.ok, false);
  assert.match(r.error, /Selecciona una comanda/);
  assert.equal(p.llamadas.length, 0);

  // El servidor no da día: error claro, sin llamar a la función.
  p = await probar(codigo, { diaServidor: null });
  r = await p.f("c-3");
  assert.equal(r.ok, false);
  assert.equal(p.llamadas.some((l) => l.via === "rpcA02"), false);

  // Errores del servidor en castellano.
  p = await probar(codigo, { falloRpc: "comanda_recibir_no_autorizado" });
  assert.match((await p.f("c-4")).error, /Tu rol no puede marcar comandas como recibidas/);
  p = await probar(codigo, { falloRpc: "comanda_sin_estacion" });
  assert.match((await p.f("c-5")).error, /no tiene estación de preparación/);
  p = await probar(codigo, { falloRpc: "terminal_sesion_no_operativa" });
  assert.match((await p.f("c-6")).error, /^generico:terminal_sesion_no_operativa/);

  // Pantalla: botón solo en PENDIENTE con estación, deshabilitado mientras se procesa, y hora de recepción.
  const ini = src.indexOf("  function renderComanda(comanda) {");
  // Entrega 2C de apariencia (AP-26): «Recibida» bajó al final de la tarjeta, ancho y de 56 px.
  const pantalla = src.slice(ini, src.indexOf("\n  const responsableActivoC01", ini));
  assert.ok(ini > 0, nombre + ": renderComanda");
  assert.match(pantalla, /String\(comanda\?\.estado \|\| ""\) === "PENDIENTE" && comanda\?\.estacion_id && typeof confirmarRecepcionComandaA10 === "function"/);
  assert.match(pantalla, /"data-dcocina-recibida": comanda\.id, disabled: !!procesando, onClick: \(\) => ejecutarA10\("recibida:" \+ comanda\.id, \(\) => confirmarRecepcionComandaA10\(comanda\.id\)\)/);
  assert.match(pantalla, /"Marcando…" : "Recibida"/);
  assert.match(pantalla, /=== "RECIBIDA" && comanda\?\.received_at \? h3\("div", \{ className: "text-\[10\.5px\] mb-2", "data-dcocina-recibida-hora"/);
  assert.match(pantalla, /"Recibida en cocina a las "/);

  // Lista corta: las 8 comandas más recientes (la lista llega de la más antigua a la más nueva), como dice el texto.
  assert.match(src, /const comandasVisibles = mostrarTodasComandas \? comandas : comandas\.slice\(-8\);/);
  assert.doesNotMatch(src, /comandas\.slice\(0, 8\)/);
  assert.match(src, /`Mostrando las 8 más recientes de \$\{comandas\.length\}\.`/);

  // La función llega a la pantalla.
  assert.match(src, /function CocinaA10\(\{[^}]*reimprimirComandaA10, confirmarRecepcionComandaA10, resolverMermaComandaA10,/);
  assert.match(src, /createElement\(CocinaA10, \{[^}]*reimprimirComandaA10, confirmarRecepcionComandaA10, resolverMermaComandaA10,/);
  assert.match(src, /return \{ venderCarrito,[^}]*reimprimirComandaA10, confirmarRecepcionComandaA10, resolverMermaComandaA10,/);
  assert.match(src, /const \{[^}]*reimprimirComandaA10, confirmarRecepcionComandaA10, resolverMermaComandaA10,[^}]*\} = crearLogicaVenta\(/);
}

assert.equal(extraer(fuentes["fuente.js"]), extraer(fuentes["source-recovery/fuente-recuperado.js"]), "la copia de recuperación es igual");
console.log("DCOCINA_RECIBIDA_UI=PASS");
