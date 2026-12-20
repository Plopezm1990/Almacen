// D6 paso 6b: sección «Declaración responsable» en Fiscalidad y AEAT.
//   node --test tests/fiscal/verifactu-declaracion-ui-static-contract.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, existsSync } from "node:fs";

const fuente = readFileSync(new URL("../../fuente.js", import.meta.url), "utf8");
const recuperado = readFileSync(new URL("../../source-recovery/fuente-recuperado.js", import.meta.url), "utf8");
const desde = (s) => s.slice(s.indexOf("var C2 = {"));
const inicio = fuente.indexOf("function DeclaracionResponsableVerifactu(");
const fin = fuente.indexOf("// D6 paso 6d (parte 2)", inicio);
const comp = fuente.slice(inicio, fin);

test("fuente.js y la copia recuperada siguen iguales", () => {
  assert.equal(desde(fuente), desde(recuperado));
});

test("el componente existe y se muestra justo después del panel VERI*FACTU", () => {
  assert.ok(inicio > 0 && fin > inicio);
  const panel = "h(VerifactuPanelQa, { empresaId, localId }) : null,\n";
  const i = fuente.indexOf(panel);
  assert.ok(i > 0);
  assert.ok(fuente.slice(i + panel.length).startsWith("    modoFiscalQa && !modoFiscalLocal && empresaId && localId ? h(DeclaracionResponsableVerifactu, { empresaId, localId }) : null,"));
});

test("lee y firma con las funciones del servidor y el módulo de la declaración", () => {
  assert.ok(comp.includes('verifactuProdRpc("abc_verifactu_declaracion_leer", { p_empresa_id: empresaId, p_local_id: localId })'));
  assert.ok(comp.includes('verifactuProdRpc("abc_verifactu_declaracion_firmar", { p_empresa_id: empresaId, p_local_id: localId, p_entorno: entorno, p_datos: datosForm, p_operation_id: op })'));
  assert.ok(comp.includes('import("./fiscal/verifactu/declaracion-responsable.mjs")'));
  assert.ok(existsSync(new URL("../../fiscal/verifactu/declaracion-responsable.mjs", import.meta.url)));
  for (const f of ["contenidoDeclaracion", "pdfDeclaracion", "validarDeclaracion", "COMPONENTES_LA_SUITE"]) assert.ok(comp.includes(`modulo.${f}`) || comp.includes(`modulo?.${f}`), f);
});

test("la pantalla firma en pruebas salvo que se pida producción (paso 6d: solo desde la sección del administrador)", () => {
  assert.equal(/p_entorno: "PRODUCCION"/.test(comp), false);
  assert.ok(comp.includes('function DeclaracionResponsableVerifactu({ empresaId, localId, entorno = "PRUEBAS", alCambiar = null })'));
  assert.ok(comp.includes("Producción: sin firmar."));
  const usos = fuente.match(/h\(DeclaracionResponsableVerifactu, \{[^}]*\}\)/g) || [];
  assert.deepEqual([...usos].sort(), ["h(DeclaracionResponsableVerifactu, { empresaId, localId })", 'h(DeclaracionResponsableVerifactu, { empresaId, localId, entorno: "PRODUCCION", alCambiar: cargar })'].sort());
});

test("firmar exige datos válidos y la casilla de revisión", () => {
  assert.ok(comp.includes("if (!form || errorForm || !form.revisado) return;"));
  assert.ok(comp.includes("disabled: firmando || !!errorForm || !form.revisado"));
  assert.ok(comp.includes("revisado: false"));
});

test("texto legible e individualizado: título, aviso de pruebas y apartados", () => {
  assert.ok(comp.includes('"data-verifactu-declaracion-texto"'));
  assert.ok(comp.includes("textoVigente.titulo") && comp.includes("textoVigente.apartados.map") && comp.includes("textoVigente.aviso"));
  assert.ok(comp.includes('"application/pdf"'));
});

test("sin datos del productor escritos en el código", () => {
  assert.equal(/"[A-Z0-9]{8}[A-Z]"/.test(comp), false);
});

test("paso 6c: el productor puede ser persona física (por defecto) o entidad, y se envía el tipo", () => {
  assert.ok(comp.includes('tipo: previa?.productor?.tipo || "PERSONA_FISICA"'));
  assert.ok(comp.includes('["PERSONA_FISICA", "Una persona física"]') && comp.includes('["ENTIDAD", "Una sociedad o entidad"]'));
  assert.ok(comp.includes("{ tipo: form.tipo, nombre: form.nombre, nif: form.nif, direccion: form.direccion }"));
  assert.ok(comp.includes('"h) Nombre y apellidos"'));
  assert.ok(fuente.includes('h_tipo: "h) Indica si el productor es una persona física o una entidad."'));
});
