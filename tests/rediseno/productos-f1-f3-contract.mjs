// Auditoría de Productos (22/12/2026).
// F1: «Editar producto» no inventa datos. Si el producto no tiene departamento o
//     tipo, el formulario no pone «Obrador» ni «Materia prima»: muestra «Sin asignar»
//     / «Sin indicar» y, al guardar sin tocarlo, no escribe un tipo que nadie eligió.
// F3: «Registrar salida» ya no ofrece «Venta». Esa vía apuntaba un ingreso sin cobro
//     en caja, sin ticket y sin registro VERI*FACTU. Las ventas se cobran en el TPV.
import assert from "node:assert/strict";
import fs from "node:fs";

for (const archivo of ["fuente.js", "source-recovery/fuente-recuperado.js"]) {
  const src = fs.readFileSync(archivo, "utf8");

  // ---- F1: valores del formulario de edición ----
  const iEdit = src.indexOf('title: "Editar producto"');
  assert.ok(iEdit > 0, `${archivo}: existe «Editar producto»`);
  const iOpen = src.lastIndexOf("setEditForm({\n      codigo: p22.codigo", iEdit);
  assert.ok(iOpen > 0, `${archivo}: se localiza el relleno del formulario de edición`);
  const relleno = src.slice(iOpen, src.indexOf("});", iOpen));
  assert.ok(!relleno.includes('departamento: p22.departamento || "Obrador"'), `${archivo}: F1 sin departamento no se rellena con «Obrador»`);
  assert.ok(relleno.includes('departamento: p22.departamento || "Sin asignar"'), `${archivo}: F1 sin departamento se muestra «Sin asignar»`);
  assert.ok(!relleno.includes('tipo: p22.tipo || "materia_prima"'), `${archivo}: F1 sin tipo no se rellena con «materia_prima»`);
  assert.ok(relleno.includes('tipo: p22.tipo || ""'), `${archivo}: F1 sin tipo queda vacío en el formulario`);

  const modal = src.slice(iEdit, src.indexOf("Guardar cambios", iEdit));
  assert.ok(!modal.includes('value: editForm.tipo || "materia_prima"'), `${archivo}: F1 el desplegable de tipo no muestra «Materia prima» si no hay tipo`);
  assert.ok(/editForm\.tipo === "" && \/\* @__PURE__ \*\/ import_react4\.default\.createElement\("option", \{ value: "" \}, "Sin indicar/.test(modal), `${archivo}: F1 opción «Sin indicar» solo cuando el producto no tiene tipo`);

  const iSubmit = src.indexOf("function submitEdit() {", src.indexOf("const [avisoContenido, setAvisoContenido]") - 4000);
  const submit = src.slice(iSubmit, src.indexOf("function convertirFichasAfectadas", iSubmit));
  assert.ok(/const datosEdicion = (?:\{ \.\.\.)?(?:quitarVaciosNuevosS4\()?(editForm|sinStock)\.tipo === "" \? \(\(\{ tipo, \.\.\.resto \}\) => resto\)\(\1\) : \1(?:, anterior\))?(?:, \.\.\.extraServidor \})?;/.test(submit), `${archivo}: F1 al guardar no se escribe un tipo vacío`);
  assert.ok(submit.includes("updateProducto(editFor, datosEdicion)"), `${archivo}: F1 se guarda sin el tipo vacío`);

  // ---- F3: salida de almacén sin «Venta» ----
  const iSal = src.indexOf('title: `Registrar salida de almac\\xE9n');
  assert.ok(iSal > 0, `${archivo}: existe «Registrar salida de almacén»`);
  const sal = src.slice(iSal, src.indexOf("Confirmar salida", iSal));
  assert.ok(!sal.includes('createElement("option", { value: "Venta" }'), `${archivo}: F3 «Venta» ya no es un motivo de salida`);
  assert.ok(sal.includes("Las ventas se cobran en el TPV"), `${archivo}: F3 la ventana explica dónde se registran las ventas`);
  const iBoton = src.lastIndexOf('"Registrar salida"\n', iSal);
  const apertura = src.slice(src.lastIndexOf("setSalidaFor(p22.id);", iBoton), iBoton);
  assert.ok(!apertura.includes('setSalidaMotivo("Venta")'), `${archivo}: F3 la ventana no se abre con «Venta» elegida`);
  assert.ok(apertura.includes('setSalidaMotivo("Merma")'), `${archivo}: F3 la ventana se abre con «Merma»`);
}
console.log("PRODUCTOS_F1_F3=PASS");
