/**
 * Q28: al arrancar, el programa escribía listas en el servidor aunque no hubiera cambios.
 *
 *   node tests/rediseno/q28-arranque-sin-escrituras-runtime.mjs
 *
 * En la prueba de QA (documento 36), cada arranque mandaba dos escrituras sin que nadie tocara nada:
 *   - clientes_empresa: la lista entera de clientes;
 *   - abc_productos_guardar_lista: el catálogo.
 *
 * Causas:
 *   A. Clientes. Al conocer la empresa, el programa relee los clientes del servidor y monta SIEMPRE una
 *      lista nueva, aunque sea la misma (o la misma en otro orden). La pantalla la toma como un cambio y
 *      la vuelve a subir entera.
 *   B. Productos. El guardado del catálogo recuerda la firma de lo último que guardó para no repetirlo,
 *      pero esa firma empezaba vacía: el primer repintado tras cargar (por ejemplo, cuando llega el local)
 *      guardaba la lista recién cargada.
 *
 * Arreglo:
 *   A. fusionarClientesServidorQ28(actuales, remotos, empresaId) junta lo del servidor con lo de la pantalla
 *      y, si el resultado es el mismo (mismos clientes y datos, sin mirar el orden de la lista ni de los
 *      campos), devuelve la MISMA lista: no hay cambio y no se guarda. Si el resultado es solo lo del
 *      servidor, se marca como «ya en el servidor» (el mismo aviso que usa LST) y saveKey lo salta.
 *      Lo que solo está en este equipo (un cliente pendiente de subir) se sigue subiendo.
 *   B. Al terminar la carga, la firma del último guardado de productos es la de la lista cargada.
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

for (const [nombreArchivo, texto] of [["fuente.js", fuente], ["espejo", espejo]]) {
  const firma = extraer(texto, "firmaEstableQ28");
  const fusion = extraer(texto, "fusionarClientesServidorQ28");
  check(`${nombreArchivo}: existen firmaEstableQ28 y fusionarClientesServidorQ28`, !!firma && !!fusion);
  if (!firma || !fusion) continue;
  const ctx = vm.createContext({ JSON, Map, Set, Array, Object, String });
  vm.runInContext(`${firma}\n${fusion}\nthis.f = fusionarClientesServidorQ28;`, ctx);
  const f = ctx.f;
  const A = { id: "A", nombre: "Uno", empresaId: "E1" };
  const B = { id: "B", nombre: "Dos", empresaId: "E1", nif: "X" };
  const Bdesordenado = { nif: "X", empresaId: "E1", nombre: "Dos", id: "B" };
  const Bnuevo = { id: "B", nombre: "Dos bis", empresaId: "E1", nif: "X" };
  const P = { id: "P", nombre: "Pendiente", empresaId: "E1" };
  const O = { id: "O", nombre: "Otra empresa", empresaId: "E2" };

  let actuales = [A, B];
  let r = f(actuales, [A, B], "E1");
  check(`${nombreArchivo} A1. misma lista: devuelve la MISMA (sin cambio, sin guardado)`, r.lista === actuales);
  r = f(actuales, [Bdesordenado, A], "E1");
  check(`${nombreArchivo} A2. misma lista en otro orden y con los campos en otro orden: sin cambio`, r.lista === actuales);
  r = f(actuales, [A, Bnuevo], "E1");
  check(`${nombreArchivo} A3. el servidor trae un dato nuevo: entra`, r.lista !== actuales && r.lista.some((c) => c.nombre === "Dos bis"));
  check(`${nombreArchivo} A4. y, como es solo lo del servidor, se marca para no volver a subirlo`, r.soloServidor === true);
  r = f([A, B, P], [A, B], "E1");
  check(`${nombreArchivo} A5. un cliente que solo está en este equipo se conserva`, r.lista.some((c) => c.id === "P"));
  check(`${nombreArchivo} A6. y, si además hay cambios, NO se marca como «ya en el servidor» (hay que subirlo)`, r.soloServidor === false);
  r = f([O, A], [A, Bnuevo], "E1");
  check(`${nombreArchivo} A7. los clientes de otra empresa se conservan`, r.lista.some((c) => c.id === "O"));
  check(`${nombreArchivo} A8. y entonces tampoco se marca como «ya en el servidor»`, r.soloServidor === false);
  r = f([], [], "E1");
  check(`${nombreArchivo} A9. nada aquí ni en el servidor: sin cambio`, Array.isArray(r.lista) && r.lista.length === 0);
  actuales = [A];
  r = f(actuales, [A, B], "E1");
  check(`${nombreArchivo} A10. cliente nuevo desde otro equipo: entra y se marca como del servidor`, r.lista.length === 2 && r.soloServidor === true);

  // El efecto de relectura de clientes usa la pieza y marca «ya en el servidor».
  const iEfecto = texto.indexOf('supabase.from("clientes_empresa").select("id,empresa_id,datos")');
  const efecto = iEfecto >= 0 ? texto.slice(iEfecto, iEfecto + 1800) : "";
  check(`${nombreArchivo} A11. la relectura de clientes usa fusionarClientesServidorQ28`, /fusionarClientesServidorQ28\(actuales, remotos, empresaId\)/.test(efecto));
  check(`${nombreArchivo} A12. y marca la lista como «ya en el servidor» cuando es solo lo del servidor`, /__listasYaEnServidorLST\.clientes = /.test(efecto));

  // B. La firma de productos se fija al terminar la carga.
  const iCarga = texto.indexOf("setProductos(productosFinales);");
  const carga = iCarga >= 0 ? texto.slice(iCarga, iCarga + 400) : "";
  check(`${nombreArchivo} B1. al cargar, la firma del último guardado de productos es la de la lista cargada`, /ultimaFirmaProductosGuardadaRef\.current = (JSON\.stringify|firmaProductosGuardableQ31)\(productosFinales[,)]/.test(carga));
}

if (fallos) { console.log(`\nQ28_ARRANQUE_SIN_ESCRITURAS=FAIL (${fallos})`); process.exit(1); }
console.log("\nQ28_ARRANQUE_SIN_ESCRITURAS=OK");
