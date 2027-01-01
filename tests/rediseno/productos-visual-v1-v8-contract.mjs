// Auditoría de Productos (22/12/2026), mejoras visuales.
// V1: en «Editar producto», Guardar/Cancelar quedan fijos abajo (el formulario es largo).
// V6: el Kardex muestra fecha y hora en formato español (hora de Madrid) y motivos
//     legibles en vez de códigos internos (CONFIRMACION_VENTA → «Venta confirmada»).
// V7: «Registrar salida» dice de qué producto es.
// V8: un botón desactivado se ve gris, no como un botón activo un poco apagado.
import assert from "node:assert/strict";
import fs from "node:fs";
import { fuenteConMotorINV31 } from '../helpers/motor-stock-inv31.mjs'; // INV-31: el motor de stock vive en su propio archivo

const extraer = (src, firma) => {
  const i = src.indexOf(firma);
  assert.ok(i >= 0, `no se encuentra ${firma}`);
  let prof = 0;
  for (let k = src.indexOf("{", i); k < src.length; k++) {
    if (src[k] === "{") prof++;
    else if (src[k] === "}" && --prof === 0) return src.slice(i, k + 1);
  }
  throw new Error("sin cerrar");
};

for (const archivo of ["fuente.js", "source-recovery/fuente-recuperado.js"]) {
  const src = fuenteConMotorINV31(fs.readFileSync(archivo, "utf8"));

  // V1
  const iEdit = src.indexOf('title: "Editar producto"');
  const iGuardar = src.indexOf('"Guardar cambios"', iEdit);
  const antesGuardar = src.slice(iGuardar - 400, iGuardar);
  assert.ok(antesGuardar.includes('className: "la-productos-acciones-fijas flex gap-2 mt-1 py-3", style: { position: "sticky", bottom: 0, background: C2.surface, zIndex: 1 }'), `${archivo}: V1 botones fijos abajo`);

  // V6: comportamiento
  const motivo = new Function(`${extraer(src, "function motivoKardexV6(")}; return motivoKardexV6;`)();
  assert.equal(motivo({ motivo: "CONFIRMACION_VENTA" }), "Venta confirmada");
  assert.equal(motivo({ motivo: "INICIO_PREPARACION" }), "Preparación en cocina");
  assert.equal(motivo({ tipo: "INVENTARIO_PM12" }), "Recuento de inventario");
  assert.equal(motivo({ motivo: "Merma / caducidad" }), "Merma / caducidad", "un motivo escrito por una persona se deja igual");
  assert.equal(motivo({ motivo: "ALGO_NUEVO" }), "Algo nuevo", "un código desconocido se hace legible");
  const fecha = new Function(`${extraer(src, "function fechaKardexV6(")}; return fechaKardexV6;`)();
  assert.equal(fecha({ fecha: "2026-12-21", creadoEn: "2026-12-21T23:26:07+00:00" }), "22/12/2026 00:26", "hora de Madrid a partir de la hora del servidor");
  assert.equal(fecha({ fecha: "2026-07-01", creadoEn: "2026-07-01T10:05:00+00:00" }), "01/07/2026 12:05", "horario de verano");
  assert.equal(fecha({ fecha: "2026-12-21", hora: "09:30" }), "21/12/2026 09:30", "movimiento local con hora");
  assert.equal(fecha({ fecha: "2026-12-21" }), "21/12/2026");
  assert.equal(fecha({}), "");

  const iK = src.indexOf("title: `Movimientos \\u2014 ${p22.nombre}`");
  const kardex = src.slice(iK, iK + 8000);
  assert.ok(kardex.includes("}, fechaKardexV6(m22))"), `${archivo}: V6 el Kardex usa fechaKardexV6`);
  // INV-13 (paso 4): la llamada puede pasar también el nombre de los productos, para «Venta con receta · plato».
  assert.ok(/m22\.inicial \? "Saldo inicial \(sin movimiento registrado\)" : motivoKardexV6\(m22(?:, \(id\) => productos\.find\(\(x3\) => x3\.id === id\)\?\.nombre)?\)\)/.test(kardex), `${archivo}: V6 el Kardex usa motivoKardexV6`);
  assert.ok(/creadoEn: creado \|\| null,/.test(src), `${archivo}: V6 los movimientos del servidor guardan su hora completa`);

  // V7
  assert.ok(src.includes('title: `Registrar salida de almac\\xE9n \\u2014 ${productos.find((x3) => x3.id === salidaFor)?.nombre || ""}`'), `${archivo}: V7 la salida dice el producto`);

  // V8
  const iBtn = src.indexOf("function Btn({ children, onClick,");
  const btn = src.slice(iBtn, src.indexOf("function LinkBtn(", iBtn));
  // AP-1B (AP-49): el desactivado ya no se apaga con opacidad y gris (bajaba del contraste
  // mínimo); ahora es fondo de tarjeta, texto secundario y borde discontinuo.
  assert.ok(btn.includes('...(disabled ? { background: C2.surface, color: C2.inkSoft, border: `1px dashed ${C2.borderControl}` } : null)') && !btn.includes('grayscale'), `${archivo}: V8 desactivado legible y distinto`);
}
console.log("PRODUCTOS_VISUAL_V1_V8=PASS");
