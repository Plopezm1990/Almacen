// Auditoría de Productos (22/12/2026), V2: «Editar producto» usa las mismas secciones que «Nuevo producto»
// (Identificación, Alérgenos, Compra, Venta, Almacén), en vez de una sola rejilla sin apartados.
// INV-22 (fase 5, entrega 4): las secciones se pliegan y lo básico (nombre, tipo, unidad, precio, coste, stock y
// mínimo) queda a la vista encima de ellas, igual en las dos ventanas.
import assert from "node:assert/strict";
import fs from "node:fs";
const SECCIONES = ["Identificaci\\xF3n", "Al\\xE9rgenos", "Compra", "Venta", "Almac\\xE9n"];
for (const archivo of ["fuente.js", "source-recovery/fuente-recuperado.js"]) {
  const src = fs.readFileSync(archivo, "utf8").replaceAll("/* @__PURE__ */ import_react4.default.createElement", "CE");
  for (const [titulo, prefijo, fin] of [['title: "Editar producto"', "f5e4-editar", '"Guardar cambios"'], ['title: "Nuevo producto"', "f5e4-nuevo", '"Guardar producto"']]) {
    const i = src.indexOf(titulo);
    const ventana = src.slice(i, src.indexOf(fin, i));
    const orden = SECCIONES.map((t) => ventana.indexOf(`CE(SeccionPlegableF5E4, { id: "${prefijo}-`) >= 0 ? ventana.indexOf(`titulo: "${t}"`) : -1);
    assert.ok(orden.every((x) => x > 0), `${archivo} ${titulo}: V2 faltan secciones ${orden}`);
    assert.deepEqual([...orden].sort((a, b) => a - b), orden, `${archivo} ${titulo}: V2 orden de secciones`);
    const campo = (l) => ventana.indexOf(`label: "${l}"`);
    for (const l of ["Nombre", "Tipo de producto", "Precio de venta CON IVA (\\u20AC)", "Coste por unidad sin IVA (\\u20AC)"]) assert.ok(campo(l) > 0 && campo(l) < orden[0], `${archivo} ${titulo}: «${l}» a la vista, antes de las secciones`);
    assert.ok(orden[2] < campo("IVA de compra de ESTE producto (%)") && campo("IVA de compra de ESTE producto (%)") < orden[3], `${archivo} ${titulo}: Compra`);
    assert.ok(orden[3] < campo("IVA de venta de ESTE producto (%)") && campo("IVA de venta de ESTE producto (%)") < orden[4], `${archivo} ${titulo}: Venta`);
    assert.ok(orden[4] < campo("Unidad del contenido"), `${archivo} ${titulo}: Almacén`);
    assert.ok(!ventana.includes("CE(Bloque, {"), `${archivo} ${titulo}: ya no hay bloques sin plegar`);
  }
  const editar = src.slice(src.indexOf('title: "Editar producto"'));
  assert.ok(editar.indexOf('label: "Stock actual"') < editar.indexOf('titulo: "Identificaci\\xF3n"'), `${archivo}: el stock actual se ve sin abrir nada`);
}
console.log("PRODUCTOS_VISUAL_V2_SECCIONES=PASS");
