// Auditoría de Productos (22/12/2026), mejoras visuales.
// V3: «Nuevo producto» se abre en una ventana (como «Editar»), no dentro de la página
//     empujando la lista hacia abajo.
// V5: en móvil, la lupa del buscador ya no pisa el texto (el diseño quitaba el hueco
//     de la izquierda) y cada producto deja de ser una tarjeta dentro de otra.
import assert from "node:assert/strict";
import fs from "node:fs";

for (const archivo of ["fuente.js", "source-recovery/fuente-recuperado.js"]) {
  const src = fs.readFileSync(archivo, "utf8");
  assert.ok(src.includes('showForm && /* @__PURE__ */ import_react4.default.createElement(Modal, { onClose: () => {\n    setShowForm(false);\n    setError("");\n  }, title: "Nuevo producto", ancho: "max-w-3xl" }, /* INV-22 */ /* @__PURE__ */ import_react4.default.createElement("div", { className: "la-form-corto-f5e4", onFocus: evitarBarraF5E4 }'), `${archivo}: V3 «Nuevo producto» en ventana (con el formulario corto de INV-22)`);
  assert.ok(!src.includes('showForm && /* @__PURE__ */ import_react4.default.createElement(Card, { className: "mb-4" }, /* @__PURE__ */ import_react4.default.createElement(Bloque, { titulo: "1 \\xB7 Identificaci\\xF3n" }'), `${archivo}: V3 ya no se abre dentro de la página`);
}

const css = fs.readFileSync("la-apariencia.css", "utf8");
const norm = css.replace(/\s+/g, " ");
assert.ok(norm.includes('html[data-la-diseno] #root .relative:has(> svg.lucide-search) > input { padding-left: 40px !important; }'), "V5 hueco para la lupa en los buscadores");
const iMovil = norm.lastIndexOf("@media (max-width: 767px) { html[data-la-diseno] #root .la-productos-vista .la-ui-card:has(> table)");
assert.ok(iMovil > 0, "V5 en móvil, la tarjeta que envuelve la tabla de productos no tiene marco");
assert.ok(norm.slice(iMovil, iMovil + 400).includes("border: 0 !important; padding: 0 !important; background: transparent !important; box-shadow: none !important;"), "V5 sin doble borde");
console.log("PRODUCTOS_VISUAL_V3_V5=PASS");
