// Formularios en móvil (22/12/2026): en «Editar producto», los nombres de los
// campos salían letra a letra en una columna de 0 px. Causa: en móvil,
// la-apariencia.css pasa a una sola columna las rejillas de varios módulos
// (`grid-template-columns: minmax(0, 1fr)`), pero los bloques con `col-span-2`
// seguían pidiendo dos columnas; el navegador creaba una segunda columna oculta y
// la primera se quedaba en 0 px. Regla: en cada módulo cuya rejilla se fuerza a
// una columna en móvil, lo que ocupaba varias columnas ocupa la columna entera.
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync("la-apariencia.css", "utf8");

// Bloques @media (max-width: 767px) de primer nivel.
function bloquesMoviles(src) {
  const out = [];
  let i = 0;
  while ((i = src.indexOf("@media (max-width: 767px)", i)) >= 0) {
    const a = src.indexOf("{", i);
    let prof = 1, j = a + 1;
    while (prof > 0 && j < src.length) { if (src[j] === "{") prof++; else if (src[j] === "}") prof--; j++; }
    out.push(src.slice(a + 1, j - 1));
    i = j;
  }
  return out;
}

const moviles = bloquesMoviles(css).join("\n");
const reglas = [...moviles.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), cuerpo: m[2] }));

// Módulos cuya rejilla se fuerza a una sola columna en móvil.
const forzados = new Set();
for (const r of reglas) {
  if (!/grid-template-columns:\s*(minmax\(0,\s*1fr\)|1fr)\s*(!important)?\s*;/.test(r.cuerpo)) continue;
  for (const m of r.sel.matchAll(/main\[data-la-orbita-module="([a-z]+)"\]\s+\.grid(?:\.grid-cols-\d)?\s*(?:,|$)/g)) forzados.add(m[1]);
}
assert.ok(forzados.has("inventario"), "el módulo de Productos (inventario) fuerza una columna en móvil");
assert.ok(forzados.size >= 5, `se detectan los módulos forzados (${[...forzados].join(", ")})`);

// Cada uno tiene la regla que hace que lo que ocupaba varias columnas ocupe la entera.
const arreglo = reglas.filter((r) => /grid-column:\s*1\s*\/\s*-1/.test(r.cuerpo));
for (const modulo of forzados) {
  const cubierto = arreglo.some((r) => r.sel.includes(`main[data-la-orbita-module="${modulo}"] .grid > [class*="col-span-"]`));
  assert.ok(cubierto, `${modulo}: en móvil, los bloques col-span-* ocupan la columna entera (si no, la primera columna se queda en 0 px)`);
}
console.log(`MOVIL_COL_SPAN_UNA_COLUMNA=PASS modulos=${[...forzados].sort().join(",")}`);
