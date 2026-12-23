// Auditoría de Productos (22/12/2026), F6: el formulario de producto ofrecía una lista fija
// de categorías que no coincidía con las que usan los productos (y el TPV, que agrupa por
// la categoría del producto). Un producto con «Bebidas» salía como «Otra…» con el texto
// aparte, y escribirla a mano creaba variantes («bebidas», «Bébidas») que el TPV separa.
// Ahora el desplegable ofrece primero las categorías que ya usa la empresa y luego las
// sugeridas, sin repetidos; y lo escrito a mano se ajusta a la categoría que ya existe.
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
  const clave = extraer(src, "function claveCategoriaF6(");
  const opciones = new Function(`${clave}; ${extraer(src, "function opcionesCategoriaF6(")}; return opcionesCategoriaF6;`)();
  const ajustar = new Function(`${clave}; ${extraer(src, "function ajustarCategoriaF6(")}; return ajustarCategoriaF6;`)();

  const sugeridas = ["Bebidas y licores", "Caf\u00e9 e infusiones", "Otra"];
  const enUso = ["Bebidas", "Caf\u00e9s", "bebidas", "Bebidas", "", null, "Boller\u00eda"];
  assert.deepEqual(opciones(sugeridas, enUso), ["Bebidas", "Boller\u00eda", "Caf\u00e9s", "Bebidas y licores", "Caf\u00e9 e infusiones"], `${archivo}: en uso primero (la grafía más usada), luego sugeridas, sin «Otra» ni vacíos`);
  assert.deepEqual(opciones(["Cafés"], ["CAFES"]), ["CAFES"], `${archivo}: una sugerida igual a una en uso (sin tildes ni mayúsculas) no se repite`);
  assert.deepEqual(opciones(sugeridas, undefined), ["Bebidas y licores", "Caf\u00e9 e infusiones"], `${archivo}: sin productos, solo sugeridas`);

  const lista = ["Bebidas", "Caf\u00e9s"];
  assert.equal(ajustar("  b\u00e9bidas ", lista), "Bebidas", `${archivo}: escrita a mano se ajusta a la existente`);
  assert.equal(ajustar("cafes", lista), "Caf\u00e9s");
  assert.equal(ajustar("  Tartas   caseras ", lista), "Tartas caseras", `${archivo}: una nueva se limpia de espacios`);
  assert.equal(ajustar("", lista), "");

  const campo = extraer(src, "function CampoCategoria(");
  assert.ok(campo.includes("enUso"), `${archivo}: CampoCategoria acepta las categorías en uso`);
  assert.ok(campo.includes("onBlur: () =>"), `${archivo}: al salir de la casilla se ajusta lo escrito`);
  for (const estado of ["form", "editForm", "nuevo"]) {
    const setter = { form: "setForm", editForm: "setEditForm", nuevo: "setNuevo" }[estado];
    assert.ok(src.includes(`createElement(CampoCategoria, { value: ${estado}.categoria, onChange: (v22) => ${setter}({ ...${estado}, categoria: v22 }), enUso: productos.map((p3) => p3.categoria) })`), `${archivo}: ${estado} pasa las categorías en uso`);
  }
  assert.equal((src.match(/opciones: CATEGORIAS_GASTO \}/g) || []).length, 4, `${archivo}: los gastos siguen con su lista`);
}
console.log("PRODUCTOS_F6_CATEGORIAS=PASS");
