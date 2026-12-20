// D6 paso 6d (parte 2): sección del administrador para la AEAT de producción en Fiscalidad y AEAT.
//   node --test tests/fiscal/verifactu-produccion-panel-static-contract.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const fuente = readFileSync(new URL("../../fuente.js", import.meta.url), "utf8");
const recuperado = readFileSync(new URL("../../source-recovery/fuente-recuperado.js", import.meta.url), "utf8");
const desde = (s) => s.slice(s.indexOf("var C2 = {"));
const inicio = fuente.indexOf("// D6 paso 6d (parte 2)");
const fin = fuente.indexOf("function VerifactuPanelQa(", inicio);
const comp = fuente.slice(inicio, fin);
const migracion = readFileSync(new URL("../../supabase/migrations/20261219220000_abc_verifactu_f6d2_produccion_panel.sql", import.meta.url), "utf8");

test("fuente.js y la copia recuperada siguen iguales", () => {
  assert.equal(desde(fuente), desde(recuperado));
});

test("la sección se monta en Fiscalidad sin depender del modo QA y solo aparece si el servidor lo permite", () => {
  assert.ok(inicio > 0 && fin > inicio);
  assert.ok(fuente.includes("    !modoFiscalLocal && empresaId && localId ? h(VerifactuProduccionAdmin, { empresaId, localId }) : null,\n"));
  assert.ok(comp.includes('verifactuProdRpc("abc_verifactu_prod_estado_local", { p_empresa_id: empresaId, p_local_id: localId })'));
  assert.ok(comp.includes("if (!datos) return null;"));
  // Si la función no existe o falla, no se muestra nada (nunca producción a medias).
  assert.ok(/catch \(_\) \{[\s\S]{0,200}setDatos\(null\)/.test(comp));
  // SIN_PERMISO (cualquiera que no sea el administrador) no muestra nada.
  assert.ok(comp.includes('return datos.motivo === "SIN_ENTIDAD_FISCAL" ?') && comp.includes(": null;\n  }"));
});

test("encender exige la frase y un motivo; apagar y desactivar solo el motivo", () => {
  assert.ok(comp.includes('var VERIFACTU_PROD_FRASE = "ACTIVAR PRODUCCION";'));
  assert.ok(comp.includes('accion.tipo === "ENCENDER" ? motivoValido && accion.frase === VERIFACTU_PROD_FRASE'));
  assert.ok(comp.includes('verifactuProdRpc("abc_verifactu_prod_interruptor", { p_activo: encender, p_confirmacion: encender ? accion.frase : null, p_motivo: motivo, p_operation_id: accion.op })'));
  assert.ok(comp.includes(": motivoValido);"));
  assert.ok(comp.includes("disabled: datos.identidad_lista !== true"));
});

test("activar un negocio: NIF escrito a mano y referencia del certificado, nunca el certificado", () => {
  assert.ok(comp.includes("/^[A-Z0-9]{9}$/.test(nifEscrito) && /^[A-Z0-9_]{1,40}$/.test(referencia)"));
  assert.ok(comp.includes('verifactuProdRpc("abc_verifactu_prod_activar_obligado", { p_empresa_id: empresaId, p_entidad_fiscal_id: entidad.entidad_fiscal_id, p_nif_escrito: nifEscrito, p_certificado_ref: referencia, p_motivo: motivo, p_operation_id: accion.op })'));
  assert.ok(comp.includes("disabled: entidad.simulada === true || entidad.tiene_nif !== true"));
  assert.equal(/BEGIN CERTIFICATE|PRIVATE KEY|type: "file"|FileReader/.test(comp), false);
  assert.equal(/"[A-Z0-9]{8}[A-Z]"/.test(comp), false);
});

test("enviar a producción: solo cuando el servidor dice que está listo y con confirmación expresa", () => {
  assert.ok(comp.includes('listo.ok ? h(Btn, { small: true, variant: "danger", onClick: () => abrir("ENVIAR"), disabled: pendientes < 1 }'));
  assert.ok(comp.includes('accion.tipo === "ENVIAR" ? accion.entiendo === true'));
  assert.ok(comp.includes('supabase.functions.invoke("verifactu-worker", { body: { modo: "MANUAL", empresaId, entidadFiscalId: entidad.entidad_fiscal_id } })'));
  assert.equal(comp.includes("verifactu-worker-qa"), false);
});

test("cada operación lleva su identificador, fijado al abrir (repetir no duplica)", () => {
  assert.ok(comp.includes("setAccion({ tipo, op: verifactuProdOperacion(`vfp-${tipo.toLowerCase()}`)"));
});

test("la declaración de producción se firma dentro de esta sección", () => {
  assert.ok(comp.includes('h(DeclaracionResponsableVerifactu, { empresaId, localId, entorno: "PRODUCCION", alCambiar: cargar })'));
});

test("todos los motivos del servidor tienen un texto para la persona", () => {
  const motivos = new Set([...migracion.matchAll(/'motivo', '([A-Z_]+)'/g)].map((m) => m[1]));
  for (const m of [...motivos, "SIN_CERTIFICADO", "PRODUCCION_APAGADA", "NIF_CAMBIADO", "SIN_DECLARACION_PRODUCCION", "CONFIRMACION_INCORRECTA", "MOTIVO_REQUERIDO"]) {
    assert.ok(comp.includes(`  ${m}: "`), m);
  }
});

test("paso 6d-3: estado del envío automático y aviso del QR de producción", () => {
  assert.ok(comp.includes('fila("auto", "6. Envío automático (tras cada venta y cada minuto)", !auto.configurado ? "Sin configurar en este servidor"'));
  assert.ok(comp.includes('"data-verifactu-produccion-qr": "1"'));
  assert.ok(fuente.includes('motivo === "ENTIDAD_EN_PRODUCCION" ? "Este negocio está activado para producción: sus registros van solo a la AEAT real, nunca a la de pruebas."'));
});

test("paso 6d-3: el ticket pide el QR al servidor, que decide el entorno; la leyenda de pruebas solo en pruebas", () => {
  assert.ok(fuente.includes('supabase.rpc("abc_verifactu_qa_qr_ticket", { p_empresa_id: empresaId, p_local_id: localId, p_venta_fiscal_id: ventaFiscalId })'));
  assert.ok(fuente.includes('moduloQr.buildVerifactuTicketQr({ entorno: data.entorno, nif: data.nif, numserie: data.numserie, fecha: data.fecha, importe: data.importe })'));
  assert.ok(fuente.includes('qr.entorno === "PRUEBAS" ? h("div", { className: "text-[9px] mt-1", style: { color: C2.inkSoft } }, "Entorno de pruebas de la AEAT · sin validez fiscal") : null'));
});

test("paso 6d-5: el negocio activado descarga la copia oficial de sus registros de producción", () => {
  const i = fuente.indexOf("function VerifactuExportarProduccion(");
  assert.ok(i > 0, "falta VerifactuExportarProduccion");
  const exp = fuente.slice(i, fuente.indexOf("function verifactuQaDescargar(", i));
  assert.match(exp, /verifactuProdRpc\("abc_verifactu_prod_negocio", \{ p_empresa_id: empresaId, p_local_id: localId \}\)/);
  // Solo aparece si el negocio está o estuvo activado para producción.
  assert.match(exp, /if \(!negocio\?\.ok \|\| !negocio\.alguna_vez\) return null;/);
  // Solo exporta: ni envía, ni activa, ni toca certificados.
  const invocaciones = exp.match(/functions\.invoke\("[^"]+", \{ body: \{[^}]*\} \}\)/g) || [];
  assert.deepEqual(invocaciones, ['functions.invoke("verifactu-worker", { body: { modo: "EXPORTAR", empresaId, localId, desde, hasta, parte } })']);
  assert.doesNotMatch(exp, /MANUAL|AUTOMATICO|activar_obligado|interruptor|CERT_PEM|KEY_PEM/);
  assert.match(exp, /verifactuQaDescargar\(`verifactu-\$\{desde\}-a-\$\{hasta\}\$\{sufijo\}\.xml`, data\.xml, "application\/xml"\)/);
  assert.match(exp, /verifactuQaDescargar\(`verifactu-\$\{desde\}-a-\$\{hasta\}-resumen\.csv`/);
  // Cada motivo del servidor tiene su texto para el usuario.
  for (const motivo of ["SIN_PERMISO", "PERIODO_INVALIDO", "SIN_REGISTROS", "SIN_ENTIDAD_FISCAL", "NO_PRODUCCION", "SIN_IDENTIDAD_PRODUCCION", "PARTE_INEXISTENTE", "EXPORTACION_INVALIDA"]) {
    assert.match(fuente, new RegExp(`VERIFACTU_PROD_EXPORTAR_MOTIVO = \\{[^}]*${motivo}:`));
  }
});

test("paso 6d-5: la sección de exportación va justo después de la del administrador, fuera del modo de pruebas", () => {
  assert.ok(fuente.includes("    !modoFiscalLocal && empresaId && localId ? h(VerifactuProduccionAdmin, { empresaId, localId }) : null,\n    !modoFiscalLocal && empresaId && localId ? h(VerifactuExportarProduccion, { empresaId, localId }) : null,\n"));
  assert.equal(desde(fuente).includes("function VerifactuExportarProduccion("), desde(recuperado).includes("function VerifactuExportarProduccion("));
});

test("paso 6d-6: la consola de la plataforma monta la misma sección con su propio cliente, sin tocar el resto de la aplicación", () => {
  const ini = fuente.indexOf("let verifactuProdClienteConsola = null;");
  assert.ok(ini > 0 && ini < fuente.indexOf("function VerifactuExportarProduccion("), "el cliente de la consola se declara antes de las secciones");
  assert.ok(fuente.includes("return verifactuProdClienteConsola || configCliente();"), "dentro de la aplicación sigue el cliente de siempre");
  // Las tres secciones de producción ya no llaman al cliente general directamente.
  for (const [desdeTxt, hastaTxt] of [
    ["function VerifactuExportarProduccion(", "function verifactuQaDescargar("],
    ["function DeclaracionResponsableVerifactu(", "function verifactuProdOperacion("],
    ["function VerifactuProduccionAdmin(", "function montarVerifactuProduccionConsola("],
  ]) {
    const trozo = fuente.slice(fuente.indexOf(desdeTxt), fuente.indexOf(hastaTxt, fuente.indexOf(desdeTxt)));
    assert.ok(trozo.length > 100 && !/configRpc\(|configCliente\(\)/.test(trozo), `${desdeTxt} usa verifactuProdRpc/verifactuProdCliente`);
  }
  const montar = fuente.slice(fuente.indexOf("function montarVerifactuProduccionConsola("), fuente.indexOf("window.__laVerifactuProduccionMontar = montarVerifactuProduccionConsola;"));
  assert.ok(montar.includes("if (!nodo || !empresaId || !localId) return () => {};"));
  assert.ok(montar.includes("verifactuProdClienteConsola = opciones.cliente || null;"));
  assert.ok(montar.includes("h(VerifactuProduccionAdmin, { empresaId, localId })") && montar.includes("h(VerifactuExportarProduccion, { empresaId, localId })"));
  assert.ok(montar.includes("raiz.unmount()") && montar.includes("verifactuProdClienteConsola = null;"), "al desmontar se olvida el cliente de la consola");
  assert.ok(fuente.includes('if (typeof window !== "undefined") window.__laVerifactuProduccionMontar = montarVerifactuProduccionConsola;'));
  // Nada de esto cambia en el modo de pruebas: la sección de pruebas sigue con el cliente de la aplicación.
  const qa = fuente.slice(fuente.indexOf("function VerifactuPanelQa("), fuente.indexOf("function ConfigFiscalSelect("));
  assert.ok(/configRpc\("abc_verifactu_qa_estado_local"/.test(qa) && !qa.includes("verifactuProdClienteConsola"));
});

test("paso 6d-7: datos fiscales reales de la entidad desde la sección de producción (NIF dos veces, autorización y motivo)", () => {
  const comp = fuente.slice(fuente.indexOf("function VerifactuProduccionAdmin("), fuente.indexOf("function montarVerifactuProduccionConsola("));
  assert.ok(comp.includes('verifactuProdRpc("abc_verifactu_prod_entidad_fiscal", { p_empresa_id: empresaId, p_entidad_fiscal_id: entidad.entidad_fiscal_id, p_real: real, p_nombre_legal: real ? nombreLegal : null, p_nif: real ? nifLimpio : null, p_motivo: motivo, p_operation_id: accion.op })'));
  // El botón de guardar solo se habilita con razón social, NIF válido escrito dos veces, la autorización del titular y el motivo.
  assert.ok(/accion\.tipo === "ENTIDAD" \? motivoValido && nombreLegal\.length >= 2 && nombreLegal\.length <= 120 && nifEntidadValido\s+&& \(accion\.nif2 \|\| ""\)/.test(comp));
  assert.ok(comp.includes("accion.autorizado === true") && comp.includes("verifactuNifValido(nifLimpio)"));
  // La comprobación del NIF del navegador da lo mismo que la del servidor en los casos de la prueba PGlite.
  const ini = fuente.indexOf("function verifactuNifValido(");
  const nifOk = new Function(fuente.slice(ini, fuente.indexOf("function verifactuProdOperacion(")) + "; return verifactuNifValido;")();
  assert.deepEqual(["12345678Z", "X1234567L", "Z1234567R", "B12345674", "b-1234567 4", "89890001K"].map(nifOk), [true, true, true, true, true, true]);
  assert.deepEqual(["12345678A", "B12345675", "QA-A2-TEST", "", null, "1234567Z", "I12345674"].map(nifOk), [false, false, false, false, false, false, false]);
  // Con el negocio activado no se ofrece: el servidor también lo impide (OBLIGADO_ACTIVO).
  assert.ok(comp.includes('!negocioActivo ? h(Btn, { small: true, variant: "ghost", onClick: () => abrir("ENTIDAD") }'));
  assert.ok(comp.includes('!negocioActivo && entidad.simulada === false ? h(Btn, { small: true, variant: "ghost", onClick: () => abrir("SIMULAR") }'));
  for (const m of ["OBLIGADO_ACTIVO", "NOMBRE_INVALIDO", "NIF_INVALIDO", "ENTIDAD_CON_REGISTROS"]) assert.ok(fuente.includes(`  ${m}: "`), m);
  assert.ok(fuente.includes('ENTIDAD_REAL: "Entidad fiscal marcada como real", ENTIDAD_SIMULADA: "Entidad fiscal vuelta a simulada"'));
  // La consola y el canal estrecho la dejan pasar, y nada más nuevo.
  const prelock = readFileSync(new URL("../../owner-bootstrap-prelock.js", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../../plataforma-panel.js", import.meta.url), "utf8");
  assert.ok(prelock.includes("    abc_verifactu_prod_entidad_fiscal: true,") && panel.includes("    abc_verifactu_prod_entidad_fiscal: true,"));
});
