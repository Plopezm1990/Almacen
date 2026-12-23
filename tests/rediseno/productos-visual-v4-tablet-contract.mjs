// Auditoría de Productos (22/12/2026), V4: en tablet (768–1199 px) la tabla iba muy justa
// (el stock se partía en 5 líneas). Ahí cada producto pasa a ser una tarjeta, como en
// móvil, en una rejilla de varias columnas.
import assert from "node:assert/strict";
import fs from "node:fs";
const norm = fs.readFileSync("la-apariencia.css", "utf8").replace(/\s+/g, " ");
const i = norm.indexOf("@media (min-width: 768px) and (max-width: 1199px) { /* V4 */");
assert.ok(i > 0, "V4 bloque de tablet");
const b = norm.slice(i, norm.indexOf("} }", i) + 3);
for (const r of [
  ".la-productos-vista table thead { display: none; }",
  ".la-productos-vista table tbody { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }",
  '.la-productos-vista table tbody td:nth-child(2)::before { content: "Stock"; }',
  ".la-productos-vista table tbody td button { white-space: nowrap; }",
  ".la-productos-vista table tbody td div:has(> button) { flex-wrap: wrap; justify-content: flex-start; gap: 8px; }",
  "html[data-la-diseno] #root .la-productos-vista .la-ui-card:has(> table) { border: 0 !important; padding: 0 !important; background: transparent !important; box-shadow: none !important; }",
]) assert.ok(b.includes(r), `V4 falta: ${r}`);
console.log("PRODUCTOS_VISUAL_V4_TABLET=PASS");
