// INV-35 (fase 4, entrega 3, paso 4b-1): aviso al crear un producto repetido.
//   * Mismo EAN en el mismo local: no se crea (addProducto lo rechaza).
//   * Mismo nombre (sin mirar mayúsculas, acentos ni espacios): aviso y hay que confirmar.
// Ejecuta las funciones REALES de fuente.js y comprueba que el espejo es idéntico.
//
//   node tests/inventario/inv35-aviso-duplicado-runtime.mjs
import { readFileSync } from "node:fs";

const fuente = readFileSync(new URL("../../fuente.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const espejo = readFileSync(new URL("../../source-recovery/fuente-recuperado.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
let fallos = 0;
function check(nombre, ok, detalle = "") {
  if (!ok) fallos++;
  console.log(`${ok ? "[OK]  " : "[FAIL]"} ${nombre}${!ok && detalle ? " — " + detalle : ""}`);
}
const trozo = (t, ini, fin) => { const i = t.indexOf(ini); const j = t.indexOf(fin, i + 1); return i >= 0 && j > i ? t.slice(i, j + fin.length) : null; };
const fnF = trozo(fuente, "function buscarDuplicadoProductoINV35(", "\n}\n");
const fnE = trozo(espejo, "function buscarDuplicadoProductoINV35(", "\n}\n");
const txF = trozo(fuente, "function textoDuplicadoProductoINV35(", "\n}\n");
const txE = trozo(espejo, "function textoDuplicadoProductoINV35(", "\n}\n");
const norm = trozo(fuente, "function normalizarTextoINV25(", "\n}\n");
check("0. las funciones existen y el espejo es idéntico", !!fnF && fnF === fnE && !!txF && txF === txE && !!norm);
if (!fnF || !txF || !norm) { console.log("\nINV35_AVISO=FAIL"); process.exit(1); }
check("0b. el resto de fuente.js y su espejo son iguales en lo tocado",
  espejo.includes("buscarDuplicadoProductoINV35(productos, { codigoBarras: datosValidos.codigoBarras }"));

const { buscar, texto } = new Function(`${norm}\n${fnF}\n${txF}\nreturn { buscar: buscarDuplicadoProductoINV35, texto: textoDuplicadoProductoINV35 };`)();
const productos = [
  { id: "a", nombre: "Coca-Cola 33 cl", codigoBarras: "8410000000017", localId: "L1" },
  { id: "b", nombre: "Café en grano", codigoBarras: "", localId: "L1" },
  { id: "c", nombre: "Agua 50 cl", codigoBarras: "8410000000024", localId: "L2" },
  { id: "d", nombre: "Leche entera", localId: "L1", activo: false, eliminadoEn: "2026-12-01" },
  { id: "e", nombre: "Leche entera", localId: "L1" }
];
const r1 = buscar(productos, { nombre: "Otra cosa", codigoBarras: " 8410000000017 " }, { localId: "L1" });
check("1. mismo EAN (con espacios) → duplicado por EAN", r1?.producto?.id === "a" && r1.por === "ean", JSON.stringify(r1));
const r2 = buscar(productos, { nombre: "  CAFE   en Grano " }, { localId: "L1" });
check("2. mismo nombre sin mayúsculas, acentos ni espacios → por nombre", r2?.producto?.id === "b" && r2.por === "nombre", JSON.stringify(r2));
check("3. otro local no cuenta", buscar(productos, { nombre: "Agua 50 cl", codigoBarras: "8410000000024" }, { localId: "L1" }) === null);
check("4. el propio producto no cuenta (editar)", buscar(productos, { nombre: "Café en grano" }, { localId: "L1", excluirId: "b" }) === null);
const r5 = buscar(productos, { nombre: "leche ENTERA" }, { localId: "L1" });
check("5. entre activo y eliminado, se avisa del activo", r5?.producto?.id === "e" && r5.eliminado === false, JSON.stringify(r5));
const r6 = buscar(productos.filter((p) => p.id !== "e"), { nombre: "Leche entera" }, { localId: "L1" });
check("6. si solo hay uno eliminado, se marca como eliminado", r6?.producto?.id === "d" && r6.eliminado === true, JSON.stringify(r6));
check("7. sin nombre ni EAN no hay aviso", buscar(productos, { nombre: "  ", codigoBarras: "" }, { localId: "L1" }) === null && buscar(null, { nombre: "x" }) === null);
const r8 = buscar(productos, { nombre: "Café en grano", codigoBarras: "8410000000017" }, { localId: "L1" });
check("8. el EAN manda sobre el nombre", r8?.producto?.id === "a" && r8.por === "ean");
check("9. sin local se mira toda la lista", buscar(productos, { nombre: "agua 50 cl" })?.producto?.id === "c");

const t1 = texto(r1), t2 = texto(r2), t6 = texto(r6);
check("10. textos claros", /Ya hay un producto con ese código de barras: «Coca-Cola 33 cl»/.test(t1) && /Ya hay un producto que se llama «Café en grano»/.test(t2) && /eliminado/.test(t6) && texto(null) === "", [t1, t2, t6].join(" | "));

// Pantalla
const add = trozo(fuente, "  function addProducto(data) {", "\n  }\n");
check("11. addProducto rechaza un EAN repetido del local", !!add && /buscarDuplicadoProductoINV35\(productos, \{ codigoBarras: datosValidos\.codigoBarras \}, \{ localId: localActivoId \|\| datosValidos\.localId \|\| null \}\)/.test(add) && /errorValidacionPM10\("duplicado", "codigoBarras"/.test(add));
const sub = trozo(fuente, "    const creado = addProducto({ ...form, precisionCantidad", ";");
const antesSub = fuente.slice(fuente.indexOf("    const creado = addProducto({ ...form, precisionCantidad") - 700, fuente.indexOf("    const creado = addProducto({ ...form, precisionCantidad"));
check("12. «Guardar producto» con nombre repetido pide confirmar", !!sub && antesSub.includes('duplicadoNuevoINV35.por === "nombre" && confirmarDuplicadoINV35 !== duplicadoNuevoINV35.producto.id'));
check("13. el aviso se ve junto al botón y el botón cambia", fuente.includes('import_react4.default.createElement(AvisoDuplicadoINV35, { duplicado: duplicadoNuevoINV35, confirmando: confirmarDuplicadoINV35 ===')
  && fuente.includes('"Crear otro igualmente" : "Guardar producto"'));

console.log(fallos ? `\nINV35_AVISO=FAIL (${fallos})` : "\nINV35_AVISO=PASS");
process.exit(fallos ? 1 : 0);
