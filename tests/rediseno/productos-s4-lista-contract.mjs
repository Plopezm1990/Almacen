// Auditoría de Productos (22/12/2026), sección 4 (lo que se puede hacer sin tocar la base de datos):
// - Filtro «Solo stock bajo» (misma regla que los avisos de stock bajo) y «Ordenar por».
// - «Duplicar» un producto: abre «Nuevo producto» con sus datos, sin código, EAN ni stock.
// - La papelera ya era un archivado (no borra el historial y se puede reactivar): ahora se llama así.
import assert from "node:assert/strict";
import fs from "node:fs";

const extraer = (src, firma) => {
  const i = src.indexOf(firma);
  assert.ok(i >= 0, `no se encuentra ${firma}`);
  let prof = 0;
  for (let k = src.indexOf("{", src.indexOf(")", i)); k < src.length; k++) {
    if (src[k] === "{") prof++;
    else if (src[k] === "}" && --prof === 0) return src.slice(i, k + 1);
  }
  throw new Error("sin cerrar");
};

for (const archivo of ["fuente.js", "source-recovery/fuente-recuperado.js"]) {
  const src = fs.readFileSync(archivo, "utf8");
  const bajo = new Function(`${extraer(src, "function bajoMinimoS4(")}; return bajoMinimoS4;`)();
  assert.equal(bajo({ stock: 2, stockMinimo: 5 }), true);
  assert.equal(bajo({ stock: 5, stockMinimo: 5 }), false, "en el mínimo justo no es bajo (como los avisos)");
  assert.equal(bajo({ stock: 0, stockMinimo: 0 }), false, "sin mínimo no avisa");
  assert.equal(bajo({ tipo: "elaborado", stock: 0, stockMinimo: 5 }), false, "los elaborados no cuentan (como los avisos)");
  assert.equal(bajo({ _pm07Servidor: true, _pm07BajoMinimo: true, stock: 9, stockMinimo: 1 }), true, "si el servidor lo dice, manda el servidor");

  const ordenar = new Function(`${extraer(src, "function ordenarProductosS4(")}; return ordenarProductosS4;`)();
  const margen = (p) => (p.m === undefined ? null : p.m);
  const lista = [
    { nombre: "café", stock: 9, precioVenta: 1.5, m: 60 },
    { nombre: "Agua", stock: 2, precioVenta: 0.99 },
    { nombre: "bollo", stock: 2, precioVenta: 2, m: 30 },
  ];
  const nombres = (l) => l.map((p) => p.nombre).join(",");
  assert.equal(nombres(ordenar(lista, "", margen)), "café,Agua,bollo", "sin orden elegido, el de siempre");
  assert.equal(nombres(ordenar(lista, "nombre", margen)), "Agua,bollo,café");
  assert.equal(nombres(ordenar(lista, "stock", margen)), "Agua,bollo,café", "menos stock primero; empate por nombre");
  assert.equal(nombres(ordenar(lista, "pvp", margen)), "bollo,café,Agua", "precio de mayor a menor");
  assert.equal(nombres(ordenar(lista, "margen", margen)), "bollo,café,Agua", "menos margen primero; sin margen al final");
  assert.equal(nombres(lista), "café,Agua,bollo", "no cambia la lista original");

  const a = src.indexOf("function Productos({"), b = src.indexOf("function InputCalc(", a);
  const prod = src.slice(a, b);
  assert.ok(prod.includes("if (soloStockBajo && (p22.activo === false || !bajoMinimoS4(p22))) return false;"), `${archivo}: filtro stock bajo`);
  assert.ok(prod.includes("const productosFiltrados = ordenarProductosS4(productos.filter("), `${archivo}: lista ordenada`);
  assert.ok(prod.includes('"Solo stock bajo (", numStockBajo, ")"'), `${archivo}: botón stock bajo con el número`);
  assert.ok(prod.includes('text: soloStockBajo && !busqueda.trim() ? "Ning\\xFAn producto est\\xE1 por debajo de su stock m\\xEDnimo." :'), `${archivo}: lista vacía con stock bajo`);
  assert.ok(prod.includes('"aria-label": "Ordenar productos por"'), `${archivo}: desplegable de orden`);
  assert.ok(prod.includes("onClick: () => duplicarProductoS4(p22) }, \"Duplicar\")"), `${archivo}: botón Duplicar`);
  const dup = extraer(prod, "function duplicarProductoS4(");
  for (const t of ['nombre: `${p22.nombre || ""} (copia)`', 'codigo: ""', 'codigoBarras: ""', 'stock: ""', "setShowForm(true)"]) assert.ok(dup.includes(t), `${archivo}: duplicar ${t}`);
  for (const t of ['title: "Archivar producto"', '"Vas a archivar "', '"Archivar"', '"Archivado"', '" archivado"', '"aria-label": "Archivar producto"']) assert.ok(prod.includes(t), `${archivo}: archivar ${t}`);
  for (const t of ['"Confirmar eliminaci\\xF3n"', 'title: "Eliminar producto"', '"Vas a eliminar "', '" eliminado"']) assert.ok(!prod.includes(t), `${archivo}: ya no dice ${t}`);
}
console.log("PRODUCTOS_S4_LISTA=PASS");
