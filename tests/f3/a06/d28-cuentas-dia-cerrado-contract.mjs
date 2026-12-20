// D-28 (20/12/2026): las cuentas ABIERTAS de un dia operativo ya cerrado se
// resuelven una a una desde «Cuentas abiertas y aparcadas»: se cobran o se
// anula su pedido. Nada se cierra solo. El servidor ya aceptaba las dos cosas
// con el dia de la propia cuenta (ensayado en QA-A2 y deshecho); lo que lo
// impedia era el navegador, que rechazaba traer una cuenta de otro dia.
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

  // 1. Traer la cuenta: solo si se pide, solo ABIERTA y con el dia de la propia cuenta.
  const recuperar = entre(src, "  async function recuperarCuentaA06(", "  async function ", nombre);
  assert.match(recuperar, /\{ cuentaIdDestino, diaDestino, mesaIdDestino, sigueVigente, permitirDiaCerrado \} = \{\}/, `${nombre}: la opcion existe`);
  assert.match(recuperar, /const aceptaDiaCerradoD28 = permitirDiaCerrado === true \|\| \(!cuentaIdDestino && contextoLocal\?\.diaCerrado === true\)/, `${nombre}: o se pide, o ya venia marcada en el contexto`);
  assert.match(recuperar, /const diaCerradoD28 = aceptaDiaCerradoD28 && data\.cuenta\.estado === "ABIERTA" && data\.requires_operating_day_resolution === true/, `${nombre}: solo cuentas ABIERTAS que el servidor marca de otro dia`);
  assert.match(recuperar, /if \(!diaCerradoD28 && \(data\.requires_operating_day_resolution \|\| \(data\.reanudable === false && data\.cuenta\.estado !== "CERRADA"\)\)\) \{/, `${nombre}: sin la opcion se sigue rechazando como antes`);
  assert.match(recuperar, /operatingDay: diaCerradoD28 \? String\(data\.cuenta\.opened_operating_day\) : contextoLocal\.operatingDay,/, `${nombre}: el dia que se manda es el de la cuenta (el servidor lo exige)`);
  assert.match(recuperar, /diaCerrado: diaCerradoD28 \|\| undefined,/, `${nombre}: el contexto lo recuerda para el cobro y la recarga`);

  // 2. No admite productos nuevos.
  const enviar = entre(src, "  async function enviarPedidoA05(", "  async function ", nombre);
  assert.match(enviar, /if \(contexto\.diaCerrado === true && contexto\.pedidoEstado !== "ENVIADO"\) throw new Error\("cuenta_dia_cerrado_solo_resolver"\);/, `${nombre}: no se envian productos a una cuenta de un dia cerrado`);
  assert.match(src, /msg\.includes\("cuenta_dia_cerrado_solo_resolver"\)\) return "Esta cuenta es de un d\\u00eda ya cerrado: solo se puede cobrar o anular su pedido\./, `${nombre}: y se explica en castellano`);

  // 3. El boton de la lista: una a una, nada masivo, nada automatico.
  const pintura = entre(src, "  function renderCuentasAparcadasA06(", "  function renderRepartoProductosA08(", nombre);
  assert.match(pintura, /String\(cuenta\.estado \|\| ""\) === "ABIERTA"\s*\n\s*\? .*"data-d28-resolver": String\(cuenta\.cuenta_id\).*onClick: \(\) => retomarCuentaAparcadaA06\(cuenta, \{ diaCerrado: true \}\)/s, `${nombre}: boton por cuenta`);
  assert.match(pintura, /"D\\xEDa cerrado \\u00b7 Cobrar o anular"/, `${nombre}: con un nombre que dice lo que hace`);
  assert.doesNotMatch(pintura, /Cobrar todas|Anular todas|Resolver todas/, `${nombre}: sin acciones masivas`);
  const retomar = entre(src, "  async function retomarCuentaAparcadaA06(", "  function dondeEstaCuentaA06(", nombre);
  assert.match(retomar, /permitirDiaCerrado: diaCerrado === true/, `${nombre}: la opcion solo se activa desde ese boton`);
  assert.match(retomar, /el dinero entra en la caja abierta hoy/, `${nombre}: se avisa de a que caja va el dinero`);
  assert.doesNotMatch(retomar, /cerrarCuentasSinActividadA06|CANCELAR_PEDIDO|iniciarCobroCuentaF4/, `${nombre}: traer la cuenta no cobra ni anula nada por si solo`);

  // 4. El pedido operativo avisa y no ofrece enviar a preparacion.
  const pedido = entre(src, "  function renderPedidoOperativoA05(", "  function renderSelectorModoTPV(", nombre);
  assert.match(pedido, /const diaCerradoD28 = pedido\.diaCerrado === true;/, `${nombre}: el panel lo sabe`);
  assert.match(pedido, /const puedeEnviarPedido = !diaCerradoD28 && /, `${nombre}: no ofrece enviar a preparacion`);
  assert.match(pedido, /"data-d28-dia-cerrado": "1"/, `${nombre}: y lo avisa`);
  assert.match(pedido, /Solo se puede cobrar \(el dinero entra en la caja abierta hoy\) o cancelar el pedido con un motivo\./, `${nombre}: con las dos salidas`);
  // Cancelar el pedido sigue exigiendo motivo y permiso: no se toca esa parte.
  assert.match(pedido, /puedeCancelarPedido \? .*ejecutarAccionA05\("CANCELAR_PEDIDO"\), disabled: !!accionEnCursoA05 \|\| !motivoOperacionA05\.trim\(\)/, `${nombre}: cancelar sigue pidiendo motivo`);
}
console.log("D28_CUENTAS_DIA_CERRADO=PASS");
