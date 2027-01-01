// Auditoría de Productos (22/12/2026), V6 (resto): en móvil el Kardex ponía cada
// movimiento como una tarjeta de 4 filas (solo cabían 2 por pantalla). Ahora cada
// movimiento son dos líneas: motivo y cantidad arriba; fecha y saldo abajo.
import assert from "node:assert/strict";
import fs from "node:fs";
for (const archivo of ["fuente.js", "source-recovery/fuente-recuperado.js"]) {
  const src = fs.readFileSync(archivo, "utf8");
  const i = src.indexOf("title: `Movimientos \\u2014 ${p22.nombre}`");
  assert.ok(src.slice(i, i + 1500).includes('createElement("table", { className: "la-kardex-tabla w-full text-[12px]" }'), `${archivo}: V6 clase de la tabla del Kardex`);
}
const norm = fs.readFileSync("la-apariencia.css", "utf8").replace(/\s+/g, " ");
const i = norm.indexOf("@media (max-width: 760px) { /* V6 Kardex */");
assert.ok(i > 0, "V6 bloque móvil del Kardex");
const b = norm.slice(i, norm.indexOf("} }", i) + 3);
for (const r of [
  "td { display: block; width: auto; min-height: 0 !important; height: auto !important;",
  "#root table.la-kardex-tabla.la-tabla-fichas > tbody > tr { display: grid; grid-template-columns: minmax(0, 1fr) auto;",
  '#root table.la-kardex-tabla.la-tabla-fichas > tbody > tr > td:nth-child(2) { grid-area: 1 / 1; font-weight: 600; }',
  '#root table.la-kardex-tabla.la-tabla-fichas > tbody > tr > td:nth-child(4)[data-etiqueta]:not([data-etiqueta=\"\"])::before { content: \"Saldo \"; display: inline; font-weight: 400; }',
  "#root table.la-kardex-tabla.la-tabla-fichas > tbody > tr > td[data-etiqueta]:not([data-etiqueta=\"\"])::before { content: none; }",
]) assert.ok(b.includes(r), `V6 falta: ${r}`);
console.log("PRODUCTOS_VISUAL_V6_KARDEX_MOVIL=PASS");
