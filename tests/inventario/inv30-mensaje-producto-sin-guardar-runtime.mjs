// INV-30 (fase 4, entrega 3, paso 4a): si el servidor rechaza stock de un producto que aún no está
// en el catálogo (claves inv30_*), la pantalla lo explica en vez de mostrar el error de la base.
// Ejecuta las funciones REALES de fuente.js y comprueba que el espejo es idéntico.
//
//   node tests/inventario/inv30-mensaje-producto-sin-guardar-runtime.mjs
import { readFileSync } from "node:fs";

const fuente = readFileSync(new URL("../../fuente.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const espejo = readFileSync(new URL("../../source-recovery/fuente-recuperado.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
let fallos = 0;
function check(nombre, ok, detalle = "") {
  if (!ok) fallos++;
  console.log(`${ok ? "[OK]  " : "[FAIL]"} ${nombre}${!ok && detalle ? " — " + detalle : ""}`);
}
const trozo = (t, ini, fin) => { const i = t.indexOf(ini); const j = t.indexOf(fin, i + 1); return i >= 0 && j > i ? t.slice(i, j) : null; };
const fnF = trozo(fuente, "function mensajeProductoSinGuardarINV30(", "\n}\n");
const fnE = trozo(espejo, "function mensajeProductoSinGuardarINV30(", "\n}\n");
const pm08F = trozo(fuente, "function mensajeErrorPM08(", "\nfunction normalizarMovimientoCajaPM08");
const pm08E = trozo(espejo, "function mensajeErrorPM08(", "\nfunction normalizarMovimientoCajaPM08");
check("0. la función existe y el espejo es idéntico", !!fnF && fnF === fnE && !!pm08F && pm08F === pm08E);
if (!fnF || !pm08F) { console.log("\nINV30_MENSAJE=FAIL"); process.exit(1); }

const { msg, pm08 } = new Function(`${fnF}\n}\n${pm08F}\nreturn { msg: mensajeProductoSinGuardarINV30, pm08: mensajeErrorPM08 };`)();
const errFK = { code: "23503", message: 'insert or update on table "stock_ubicacion" violates foreign key constraint "inv30_stock_ubicacion_producto"' };
const texto = msg(errFK);
check("1. explica que el producto aún no está guardado", typeof texto === "string" && /todavía no está guardado/.test(texto) && !/foreign key|stock_ubicacion/.test(texto), texto);
check("2. no se aplica a otros errores", msg({ message: "recepcion_vacia" }) === null && msg(null) === null);
check("3. mensajeErrorPM08 usa el mismo texto", pm08(errFK) === texto, pm08(errFK));
const recepcion = trozo(fuente, "No se pudo confirmar la recepción en servidor:", "\n");
check("4. la recepción de mercancía usa el texto", !!recepcion && fuente.includes("mensajeProductoSinGuardarINV30(error) || `No se pudo confirmar la recepción en servidor:"));

console.log(fallos ? `\nINV30_MENSAJE=FAIL (${fallos})` : "\nINV30_MENSAJE=PASS");
process.exit(fallos ? 1 : 0);
