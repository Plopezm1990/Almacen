// D-28b (22/12/2026): al cobrar una cuenta de un dia ya cerrado, la cuenta se
// quedaba abierta si su pedido seguia «Enviado a cocina» (el servidor solo cierra
// cuentas con el pedido servido). Visto en QA-A2: hubo que pulsar preparar,
// preparada, servir y «Cerrar cuenta pagada» a mano. Ahora, solo en esas cuentas y
// solo con el dinero ya cobrado, el pedido se da por servido con las mismas
// funciones del servidor y la cuenta se cierra en el mismo paso.
import assert from "node:assert/strict";
import fs from "node:fs";

function entre(src, desde, hasta, nombre) {
  const i = src.indexOf(desde);
  assert.ok(i >= 0, `${nombre}: falta ${desde}`);
  const j = src.indexOf(hasta, i + desde.length);
  assert.ok(j > i, `${nombre}: falta ${hasta}`);
  return src.slice(i, j);
}

for (const [nombre, ruta] of [["bundle", "fuente.js"], ["mirror", "source-recovery/fuente-recuperado.js"]]) {
  const src = fs.readFileSync(ruta, "utf8");

  // 1. Comportamiento: que pasos se dan a cada linea segun su estado.
  const pura = entre(src, "function pasosServirDiaCerradoD28(", "\n}\n", nombre) + "\n}";
  const pasosServirDiaCerradoD28 = new Function(`${pura}; return pasosServirDiaCerradoD28;`)();
  assert.deepEqual(pasosServirDiaCerradoD28([
    { lineaId: "a", estado: "ENVIADA" },
    { lineaId: "b", estado: "EN_PREPARACION" },
    { lineaId: "c", estado: "PREPARADA" },
    { lineaId: "d", estado: "SERVIDA" },
    { lineaId: "e", estado: "CANCELADA" }
  ]), [
    ["a", "INICIAR_PREPARACION"], ["a", "MARCAR_PREPARADA"], ["a", "SERVIR"],
    ["b", "MARCAR_PREPARADA"], ["b", "SERVIR"],
    ["c", "SERVIR"]
  ], `${nombre}: cada linea avanza solo lo que le falta`);
  assert.deepEqual(pasosServirDiaCerradoD28([{ lineaId: "x", estado: "enviada" }]), [["x", "INICIAR_PREPARACION"], ["x", "MARCAR_PREPARADA"], ["x", "SERVIR"]], `${nombre}: sin depender de mayusculas`);
  assert.deepEqual(pasosServirDiaCerradoD28([{ lineaId: "y", estado: "PENDIENTE" }, { lineaId: "z" }]), [], `${nombre}: lo que no se envio no se toca`);
  assert.deepEqual(pasosServirDiaCerradoD28(null), [], `${nombre}: sin lineas, nada`);

  // 2. El ayudante: solo cuentas de un dia cerrado y con el pedido aun sin servir.
  const ayudante = entre(src, "  async function servirPedidoDiaCerradoD28(", "  async function ", nombre);
  assert.match(ayudante, /if \(!contexto\?\.diaCerrado\) return \{ ok: true, servidas: 0 \};/, `${nombre}: en cuentas normales no toca la cocina`);
  assert.match(ayudante, /\["SERVIDO", "CERRADO", "CANCELADO"\]\.includes\(String\(contexto\.pedidoEstado \|\| ""\)\.toUpperCase\(\)\)/, `${nombre}: si ya esta servido, nada`);
  assert.match(ayudante, /await accionPedidoA05\(accion, lineaId\)/, `${nombre}: usa las mismas funciones del servidor, una a una`);
  assert.match(ayudante, /if \(!r\?\.ok\) return \{ ok: false, error: /, `${nombre}: si una falla, se para y lo dice`);

  // 3. Se llama justo antes de cerrar, en los dos caminos, y solo con el dinero ya cobrado.
  const cobro = entre(src, "  async function iniciarCobroCuentaF4(", "  async function reintentarCobroF4(", nombre);
  const llamadas = cobro.match(/const servidoD28 = await servirPedidoDiaCerradoD28\(\);/g) || [];
  assert.equal(llamadas.length, 2, `${nombre}: en el cierre tras pago previo y en el cierre tras efectivo`);
  assert.match(cobro, /const servidoD28 = await servirPedidoDiaCerradoD28\(\);\s*const cierreCuenta = servidoD28\.ok\s*\? await cerrarCuentaPagadaF4\(/, `${nombre}: primer camino`);
  assert.match(cobro, /servidoD28\.ok\s*\? await cerrarCuentaPagadaF4\(recuperada\.cuentaId, checkoutCompletado\.id, recuperada\.cuentaVersion, terminal\)\s*: \{ ok: false, error: servidoD28\.error \}/, `${nombre}: si no se pudo servir, el error llega al mensaje`);
  const antesDelCobro = cobro.slice(0, cobro.indexOf("const tuvoCheckout"));
  assert.doesNotMatch(antesDelCobro, /servirPedidoDiaCerradoD28/, `${nombre}: nunca antes de cobrar`);

  // 4. El aviso del pedido dice lo que va a pasar.
  const pedido = entre(src, "  function renderPedidoOperativoA05(", "  function renderSelectorModoTPV(", nombre);
  assert.match(pedido, /Al cobrarla, el pedido se da por servido y la cuenta se cierra\./, `${nombre}: el aviso lo explica`);
}
console.log("D28B_CERRAR_AL_COBRAR=PASS");
