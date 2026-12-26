// Auditoría de Productos (22/12/2026).
// F4: sin coste no hay margen. Antes, un producto con precio y coste 0 salía con
//     «100 %» y entraba así en las medias de margen (Resumen, Informe y Panel).
// F5: el saldo del Kardex se calcula hacia atrás desde el stock actual. Antes se
//     sumaba desde 0 y, si el stock inicial se cargó sin movimiento, salía negativo
//     (en QA: 60 movimientos que suman −48 con 102 en stock). Lo que los movimientos
//     no explican aparece como «Saldo inicial».
import assert from "node:assert/strict";
import fs from "node:fs";

const extraer = (src, firma) => {
  const i = src.indexOf(firma);
  assert.ok(i >= 0, `no se encuentra ${firma}`);
  let prof = 0, j = src.indexOf("{", i);
  for (let k = j; k < src.length; k++) {
    if (src[k] === "{") prof++;
    else if (src[k] === "}" && --prof === 0) return src.slice(i, k + 1);
  }
  throw new Error("función sin cerrar");
};

for (const archivo of ["fuente.js", "source-recovery/fuente-recuperado.js"]) {
  const src = fs.readFileSync(archivo, "utf8");

  // ---- F4: comportamiento de margenDe ----
  const margenDe = new Function("precioNeto", `${extraer(src, "function margenDe(p22)")}; return margenDe;`)((p) => Number(p.neto) || 0);
  assert.equal(margenDe({ neto: 1, costo: 0 }), null, `${archivo}: F4 sin coste no hay margen`);
  assert.equal(margenDe({ neto: 1 }), null, `${archivo}: F4 coste vacío no hay margen`);
  assert.equal(margenDe({ neto: 0, costo: 1 }), null, `${archivo}: sin precio no hay margen`);
  assert.equal(Math.round(margenDe({ neto: 2, costo: 0.5 })), 75, `${archivo}: margen normal`);

  // Las medias dejan fuera lo que no tiene margen.
  assert.equal(src.split('filter((p22) => Number(p22.precioVenta) > 0)').length - 1, 0, `${archivo}: F4 ninguna media cuenta productos sin margen`);
  assert.equal(src.split('filter((p22) => Number(p22.precioVenta) > 0 && margenDe(p22) !== null)').length - 1, 3, `${archivo}: F4 las 3 medias usan solo productos con margen`);

  // La lista avisa de que falta el coste.
  const fila = src.slice(src.indexOf("const margen = margenDe(p22);"), src.indexOf("const margen = margenDe(p22);") + 6000);
  assert.ok(fila.includes('margen == null ? precioNeto(p22) > 0 ? "Falta el coste" : "\\u2014"'), `${archivo}: F4 la lista dice «Falta el coste»`);

  // ---- F5: saldo del Kardex ----
  const iK = src.indexOf("title: `Movimientos \\u2014 ${p22.nombre}`");
  assert.ok(iK > 0, `${archivo}: existe el Kardex`);
  const antes = src.slice(src.lastIndexOf("const p22 = productos.find((x3) => x3.id === kardexId);", iK), iK);
  assert.ok(!/let saldo = 0;/.test(antes), `${archivo}: F5 el saldo ya no empieza en 0`);
  const fn = antes.match(/const filas = kardexFilasD5\(suyos, p22\.stock\);/);
  assert.ok(fn, `${archivo}: F5 el Kardex usa kardexFilasD5`);

  const kardexFilasD5 = new Function("cantidadConSigno", `${extraer(src, "function kardexFilasD5(")}; return kardexFilasD5;`)((m) => Number(m.cantidad) || 0);
  const movs = [{ id: "a", cantidad: -1 }, { id: "b", cantidad: 10 }, { id: "c", cantidad: -2 }];
  const filas = kardexFilasD5(movs, 102);
  assert.equal(filas.length, 4, "F5 añade el saldo inicial cuando los movimientos no explican el stock");
  assert.equal(filas[0].inicial, true);
  assert.equal(filas[0].saldo, 95, "F5 saldo inicial = stock − suma de movimientos");
  assert.deepEqual(filas.slice(1).map((f) => f.saldo), [94, 104, 102], "F5 cada saldo cuadra y el último es el stock actual");
  const exactas = kardexFilasD5([{ id: "a", cantidad: 5 }, { id: "b", cantidad: -2 }], 3);
  assert.equal(exactas.length, 2, "F5 sin saldo inicial cuando los movimientos lo explican todo");
  assert.deepEqual(exactas.map((f) => f.saldo), [5, 3]);
  assert.ok(src.slice(iK, iK + 8000).includes('m22.inicial ? "Saldo inicial (sin movimiento registrado)"'), `${archivo}: F5 la fila inicial se rotula`);
}
console.log("PRODUCTOS_F4_F5=PASS");
