// Auditoría de Productos (22/12/2026), sección 4: el Kardex muestra «Cambios de precio y coste»
// leídos con public.abc_producto_precio_historial. Si el servidor aún no tiene la función
// (producción sin la migración), se avisa sin romper nada.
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
  const texto = new Function("fmt", `${extraer(src, "function textoCambioPrecioS4(")}; return textoCambioPrecioS4;`)((n) => Number(n).toFixed(2).replace(".", ","));
  assert.deepEqual(texto({ campo: "precioVenta", anterior: 1, nuevo: 1.2 }), { etiqueta: "Precio de venta (con IVA)", antes: "\u20AC1,00", despues: "\u20AC1,20" });
  assert.deepEqual(texto({ campo: "costo", anterior: null, nuevo: 0.6 }), { etiqueta: "Coste (sin IVA)", antes: "\u2014", despues: "\u20AC0,60" });
  assert.deepEqual(texto({ campo: "ivaVenta", anterior: 10, nuevo: 21 }), { etiqueta: "IVA de venta", antes: "10 %", despues: "21 %" });
  assert.deepEqual(texto({ campo: "ivaCompra", anterior: 4, nuevo: null }), { etiqueta: "IVA de compra", antes: "4 %", despues: "\u2014" });

  const leer = extraer(src, "async function leerHistorialPreciosS4(");
  assert.ok(leer.includes('supabase.rpc("abc_producto_precio_historial", { p_empresa_id: empresaId, p_producto_id: productoId, p_limite: 100 })'), `${archivo}: llama a la función del servidor`);
  assert.ok(leer.includes("noDisponible: true"), `${archivo}: sin la función en el servidor, avisa`);

  assert.ok(src.includes("leerHistorialPrecios: (productoId) => leerHistorialPreciosS4(empresaDelLocalActivo?.id || null, productoId)"), `${archivo}: GestionAlmacen pasa la lectura`);
  const a = src.indexOf("function Productos({"), b = src.indexOf("function InputCalc(", a);
  const prod = src.slice(a, b);
  assert.ok(/leerHistorialPrecios = null(?:, [A-Za-z0-9]+ = null)* \}/.test(prod.slice(0, 400)), `${archivo}: Productos recibe la lectura`);
  for (const t of ['"Cambios de precio y coste"', "historialPreciosS4.noDisponible", "textoCambioPrecioS4(c22)", "fechaKardexV6({ creadoEn: c22.en })", "Todav\\xEDa no hay cambios de precio registrados"]) assert.ok(prod.includes(t), `${archivo}: Kardex ${t}`);
}
console.log("PRODUCTOS_HISTORIAL_PRECIOS_UI=PASS");
