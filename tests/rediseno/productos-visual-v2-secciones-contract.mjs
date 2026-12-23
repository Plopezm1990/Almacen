// Auditoría de Productos (22/12/2026), V2: «Editar producto» usa las mismas secciones
// numeradas que «Nuevo producto» (Identificación, Alérgenos, Compra, Venta, Almacén),
// en vez de una sola rejilla sin apartados.
import assert from "node:assert/strict";
import fs from "node:fs";
for (const archivo of ["fuente.js", "source-recovery/fuente-recuperado.js"]) {
  const src = fs.readFileSync(archivo, "utf8").replaceAll("/* @__PURE__ */ import_react4.default.createElement", "CE");
  const i = src.indexOf('title: "Editar producto"');
  const editar = src.slice(i, src.indexOf('"Guardar cambios"', i));
  const orden = ["1 \\xB7 Identificaci\\xF3n", "2 \\xB7 Al\\xE9rgenos", "3 \\xB7 Compra", "4 \\xB7 Venta", "5 \\xB7 Almac\\xE9n"].map((t) => editar.indexOf(`CE(Bloque, { titulo: "${t}" }`));
  assert.ok(orden.every((x) => x > 0), `${archivo}: V2 faltan secciones ${orden}`);
  assert.deepEqual([...orden].sort((a, b) => a - b), orden, `${archivo}: V2 orden de secciones`);
  const campo = (l) => editar.indexOf(`label: "${l}"`);
  assert.ok(orden[0] < campo("Nombre") && campo("Tipo de producto") < orden[1], `${archivo}: Identificación`);
  assert.ok(orden[2] < campo("IVA de compra de ESTE producto (%)") && campo("IVA de compra de ESTE producto (%)") < orden[3], `${archivo}: Compra`);
  assert.ok(orden[3] < campo("Precio de venta CON IVA (\\u20AC)") && campo("Precio de venta CON IVA (\\u20AC)") < orden[4], `${archivo}: Venta`);
  assert.ok(orden[4] < campo("Stock actual") && orden[4] < campo("Unidad del contenido"), `${archivo}: Almacén`);
  assert.ok(!editar.includes('"Al\\xE9rgenos"),'), `${archivo}: el rótulo suelto de alérgenos pasa a ser la sección`);
  assert.ok(!editar.includes('CE("div", { className: "grid grid-cols-2 gap-x-3" }, CE(Field, { label: "Nombre" }'), `${archivo}: ya no es una sola rejilla`);
}
console.log("PRODUCTOS_VISUAL_V2_SECCIONES=PASS");
