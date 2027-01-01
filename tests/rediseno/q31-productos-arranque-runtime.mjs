/**
 * Q31: al arrancar se seguían guardando los productos en el servidor aunque no cambiaran.
 *
 *   node tests/rediseno/q31-productos-arranque-runtime.mjs
 *
 * Visto en QA-A2 (documento 42): unos 9 segundos después de entrar, el programa llamaba a
 * abc_productos_guardar_lista (dos o tres veces como Propietario) sin que nadie tocara nada.
 *
 * Causa: al arrancar, el motor de stock lee el stock del servidor y lo mete en cada producto
 * (stock, stockPisoVenta, marcas _pm07…, fraccionable, precisionCantidad). El guardado automático
 * de productos compara la lista con la firma de lo último guardado; como la lista ya no es igual
 * texto a texto, la vuelve a guardar. El arreglo Q28 fijaba la firma al cargar, pero no cubría este
 * segundo cambio.
 *
 * Arreglo: firmaProductosGuardableQ31(lista, modoNube). Con servidor, la firma no mira lo que el
 * servidor calcula (stock, stock del piso, déficit y marcas _pm07…) y trata igual «sin decimales»
 * que «0 decimales» y «no fraccionable» que sin el campo. Sin servidor (solo en este equipo) el stock
 * sí cuenta, porque allí se guarda en la lista.
 */
import vm from "node:vm";
import { readFileSync } from "node:fs";

const raiz = new URL("../../", import.meta.url);
const fuente = readFileSync(new URL("fuente.js", raiz), "utf8").replace(/\r\n/g, "\n");
const espejo = readFileSync(new URL("source-recovery/fuente-recuperado.js", raiz), "utf8").replace(/\r\n/g, "\n");
let fallos = 0;
function check(nombre, ok, detalle = "") {
  if (!ok) fallos++;
  console.log(`${ok ? "[OK]  " : "[FAIL]"} ${nombre}${!ok && detalle !== "" ? " — " + (typeof detalle === "string" ? detalle : JSON.stringify(detalle)) : ""}`);
}
function extraer(texto, nombre) {
  const i = texto.indexOf(`function ${nombre}(`);
  if (i < 0) return null;
  let j = texto.indexOf("{", i), prof = 0;
  for (; j < texto.length; j++) {
    if (texto[j] === "{") prof++;
    else if (texto[j] === "}" && --prof === 0) break;
  }
  return texto.slice(i, j + 1);
}

// Lo que hace el motor de stock al arrancar (inventario-motor-stock-v1.js), copiado tal cual.
function hidratar(prod, st2) {
  return { ...prod, stock: Number(st2.total) || 0, stockPisoVenta: Number(st2.piso) || 0, stockMinimo: Number(st2.minimo) || 0, fraccionable: st2.fraccionable === true, precisionCantidad: Number(st2.precision_cantidad) || 0, _pm07BajoMinimo: !!st2.bajo_minimo, _pm07Servidor: true, _pm07LocalOperable: st2.local_operable !== false };
}
const motor = readFileSync(new URL("inventario-motor-stock-v1.js", raiz), "utf8");
check("el motor de stock sigue hidratando los productos como copia esta prueba",
  motor.includes("return { ...prod, stock: Number(st2.total) || 0, stockPisoVenta: Number(st2.piso) || 0, stockMinimo: Number(st2.minimo) || 0, fraccionable: st2.fraccionable === true, precisionCantidad: Number(st2.precision_cantidad) || 0, _pm07BajoMinimo: !!st2.bajo_minimo, _pm07Servidor: true, _pm07LocalOperable: st2.local_operable !== false };"));

for (const [nombreArchivo, texto] of [["fuente.js", fuente], ["espejo", espejo]]) {
  const cuerpo = extraer(texto, "firmaProductosGuardableQ31");
  check(`${nombreArchivo}: existe firmaProductosGuardableQ31`, !!cuerpo);
  if (!cuerpo) continue;
  const ctx = vm.createContext({ JSON, Array, Object, Number, String });
  vm.runInContext(`${cuerpo}\nthis.f = firmaProductosGuardableQ31;`, ctx);
  const f = ctx.f;

  // Producto ya guardado sin marcas (equipo nuevo) y producto guardado con marcas de un arranque anterior.
  const A = { id: "A", nombre: "Harina", unidad: "kg", stock: 3, stockPisoVenta: 1, stockMinimo: 2, localId: "L", empresaId: "E" };
  const B = { id: "B", nombre: "Tarta", unidad: "ud", stock: 9, stockPisoVenta: 4, stockMinimo: 1, fraccionable: false, precisionCantidad: 0, _pm07Servidor: true, _pm07BajoMinimo: false, _pm07LocalOperable: true, deficitPendiente: 0, localId: "L", empresaId: "E" };
  const cargada = [A, B];
  const hidratada = [
    hidratar(A, { total: 7.5, piso: 2, minimo: 2, fraccionable: false, precision_cantidad: 0, bajo_minimo: false, local_operable: true }),
    hidratar(B, { total: 5, piso: 0, minimo: 1, fraccionable: false, precision_cantidad: 0, bajo_minimo: false, local_operable: true })
  ];
  check(`${nombreArchivo} 1. con servidor: el stock que llega al arrancar no cambia la firma (no se guarda)`,
    f(cargada, true) === f(hidratada, true), { antes: f(cargada, true), despues: f(hidratada, true) });

  const bajo = [hidratada[0], { ...hidratada[1], _pm07BajoMinimo: true, deficitPendiente: 3 }];
  check(`${nombreArchivo} 2. con servidor: tampoco cambia con «bajo mínimo» o déficit calculados por el servidor`,
    f(hidratada, true) === f(bajo, true));

  check(`${nombreArchivo} 3. con servidor: cambiar el nombre sí cambia la firma (se guarda)`,
    f(hidratada, true) !== f([{ ...hidratada[0], nombre: "Harina fina" }, hidratada[1]], true));
  check(`${nombreArchivo} 4. con servidor: cambiar el stock mínimo sí cambia la firma`,
    f(hidratada, true) !== f([{ ...hidratada[0], stockMinimo: 4 }, hidratada[1]], true));
  check(`${nombreArchivo} 5. con servidor: marcar el producto como fraccionable sí cambia la firma`,
    f(hidratada, true) !== f([{ ...hidratada[0], fraccionable: true, precisionCantidad: 2 }, hidratada[1]], true));
  check(`${nombreArchivo} 6. con servidor: dar de alta un producto sí cambia la firma`,
    f(hidratada, true) !== f([...hidratada, { id: "C", nombre: "Azúcar" }], true));

  check(`${nombreArchivo} 7. solo en este equipo: el stock sí cuenta (allí se guarda en la lista)`,
    f(cargada, false) !== f([{ ...A, stock: 7.5 }, B], false));
  check(`${nombreArchivo} 8. solo en este equipo: sin cambios, la misma firma`,
    f(cargada, false) === f(cargada.map((p) => ({ ...p })), false));
  check(`${nombreArchivo} 9. lista vacía o ausente no rompe`, f([], true) === f(null, true));

  // La firma se usa en los dos sitios: al terminar la carga y en el guardado automático.
  const iCarga = texto.indexOf("setProductos(productosFinales);");
  const carga = iCarga >= 0 ? texto.slice(iCarga, iCarga + 400) : "";
  check(`${nombreArchivo} 10. al cargar, la firma del último guardado usa firmaProductosGuardableQ31`,
    /ultimaFirmaProductosGuardadaRef\.current = firmaProductosGuardableQ31\(productosFinales, /.test(carga));
  const iEfecto = texto.indexOf("const firmaProductos = ");
  const efecto = iEfecto >= 0 ? texto.slice(iEfecto, iEfecto + 300) : "";
  check(`${nombreArchivo} 11. el guardado automático compara con firmaProductosGuardableQ31`,
    /const firmaProductos = firmaProductosGuardableQ31\(productos, /.test(efecto));
}

if (fallos) { console.log(`\nQ31_PRODUCTOS_ARRANQUE=FAIL (${fallos})`); process.exit(1); }
console.log("\nQ31_PRODUCTOS_ARRANQUE=OK");
