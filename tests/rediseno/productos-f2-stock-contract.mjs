// Auditoría de Productos (22/12/2026), F2: el stock no se cambia desde «Editar producto».
// Antes, la casilla «Stock actual» era editable y al guardar se apuntaba la diferencia
// como «Corrección manual de stock», sin motivo ni permiso propio. Ahora se muestra
// en solo lectura con cómo cambiarlo (salida con motivo, entrada o recuento), y
// «Guardar cambios» nunca envía el stock.
import assert from "node:assert/strict";
import fs from "node:fs";

for (const archivo of ["fuente.js", "source-recovery/fuente-recuperado.js"]) {
  const src = fs.readFileSync(archivo, "utf8");
  const iEdit = src.indexOf('title: "Editar producto"');
  const modal = src.slice(iEdit, src.indexOf("Guardar cambios", iEdit));
  assert.ok(!modal.includes("value: editForm.stock,"), `${archivo}: F2 «Editar producto» no tiene casilla de stock editable`);
  assert.ok(modal.includes("Para cambiarlo usa «Registrar salida» (con motivo), una entrada de mercanc\\xEDa o un recuento en Inventario ciego"), `${archivo}: F2 se explica cómo cambiar el stock`);

  const iSubmit = src.indexOf("function submitEdit() {", src.indexOf("const [avisoContenido, setAvisoContenido]") - 4000);
  const submit = src.slice(iSubmit, src.indexOf("function convertirFichasAfectadas", iSubmit));
  assert.ok(submit.includes("const { stock: _stockSoloLectura, ...sinStock } = editForm;"), `${archivo}: F2 al guardar se quita el stock`);
  assert.ok((submit.includes('const datosEdicion = quitarVaciosNuevosS4(sinStock.tipo === "" ? (({ tipo, ...resto }) => resto)(sinStock) : sinStock, anterior);') || submit.includes('const datosEdicion = { ...quitarVaciosNuevosS4(sinStock.tipo === "" ? (({ tipo, ...resto }) => resto)(sinStock) : sinStock, anterior), ...extraServidor };')), `${archivo}: F2 lo guardado no lleva stock (y F1 sigue sin tipo vacío)`);
  assert.ok(submit.includes("updateProducto(editFor, datosEdicion)"), `${archivo}: F2 se guarda sin stock`);
}
console.log("PRODUCTOS_F2_STOCK=PASS");
