/**
 * Q33: dos fichajes en el mismo minuto daban un aviso que confunde.
 *
 *   node tests/rediseno/q33-fichaje-mismo-minuto-runtime.mjs
 *
 * Visto en QA-A2 (documento 42): entrada a las 16:54 y salida en el mismo minuto. El servidor no deja
 * dos fichajes de una persona en el mismo minuto (regla de PM-13, a propósito) y responde con el código
 * de «sin entrada abierta». La pantalla decía «No tienes una entrada abierta. Ficha primero la entrada»,
 * pero la entrada estaba abierta: el problema era el minuto. Al revés (entrada justo tras la salida) decía
 * «Ya tienes una entrada abierta».
 *
 * Arreglo: mensajeMismoMinutoFichajeQ33(fichajes, empleadoId, fecha, hora). Si esa persona ya tiene un
 * fichaje vigente en ese mismo minuto, el aviso es «Ya fichaste a las 16:54. Espera al minuto siguiente y
 * vuelve a fichar.» Se usa cuando el servidor rechaza y también sin servidor (solo en este equipo), donde
 * antes no salía ningún motivo.
 */
import vm from "node:vm";
import { readFileSync } from "node:fs";

const raiz = new URL("../../", import.meta.url);
const fuente = readFileSync(new URL("fuente.js", raiz), "utf8").replace(/\r\n/g, "\n");
const espejo = readFileSync(new URL("source-recovery/fuente-recuperado.js", raiz), "utf8").replace(/\r\n/g, "\n");
let fallos = 0;
function check(nombre, ok, detalle = "") {
  if (!ok) fallos++;
  console.log(`${ok ? "[OK]  " : "[FAIL]"} ${nombre}${!ok && detalle !== "" ? " — " + JSON.stringify(detalle) : ""}`);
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
  const cuerpo = extraer(texto, "mensajeMismoMinutoFichajeQ33");
  check(`${nombreArchivo}: existe mensajeMismoMinutoFichajeQ33`, !!cuerpo);
  if (cuerpo) {
    const ctx = vm.createContext({ Array, String });
    vm.runInContext(`${cuerpo}\nthis.f = mensajeMismoMinutoFichajeQ33;`, ctx);
    const f = ctx.f;
    const lista = [
      { id: "1", empleadoId: "E1", tipo: "entrada", fecha: "2027-01-01", hora: "16:54" },
      { id: "2", empleadoId: "E2", tipo: "entrada", fecha: "2027-01-01", hora: "16:55" },
      { id: "3", empleadoId: "E1", tipo: "salida", fecha: "2027-01-01", hora: "16:50", anulado: true },
      { id: "4", empleadoId: "E1", tipo: "salida", fecha: "2027-01-01", hora: "16:52", anulado: "true" }
    ];
    const m = f(lista, "E1", "2027-01-01", "16:54");
    check(`${nombreArchivo} 1. mismo minuto: explica que hay que esperar al minuto siguiente`,
      m === "Ya fichaste a las 16:54. Espera al minuto siguiente y vuelve a fichar.", m);
    check(`${nombreArchivo} 2. otro minuto: no hay aviso especial`, f(lista, "E1", "2027-01-01", "16:55") === null);
    check(`${nombreArchivo} 3. otra persona en ese minuto: no cuenta`, f(lista, "E1", "2027-01-01", "16:55") === null && f(lista, "E3", "2027-01-01", "16:55") === null);
    check(`${nombreArchivo} 4. otro día a la misma hora: no cuenta`, f(lista, "E1", "2027-01-02", "16:54") === null);
    check(`${nombreArchivo} 5. un fichaje anulado no cuenta`, f(lista, "E1", "2027-01-01", "16:50") === null && f(lista, "E1", "2027-01-01", "16:52") === null);
    check(`${nombreArchivo} 6. lista vacía o ausente no rompe`, f(null, "E1", "2027-01-01", "16:54") === null);
  }

  const cuerpoFichar = extraer(texto, "fichar") || "";
  check(`${nombreArchivo} 7. fichar() calcula el aviso del mismo minuto con sus fichajes`,
    /const avisoMismoMinutoQ33 = mensajeMismoMinutoFichajeQ33\(fichajes, empleadoId, fecha, hora\);/.test(cuerpoFichar));
  check(`${nombreArchivo} 8. sin servidor, si la secuencia no vale por el minuto, lo dice`,
    /if \(!secuenciaFichajeValidaPM13\(candidatoLocal\)\) return avisoMismoMinutoQ33 \? \{ ok: false, incierto: false, error: avisoMismoMinutoQ33 \} : false;/.test(cuerpoFichar));
  check(`${nombreArchivo} 9. con servidor, el rechazo de «ya abierta» o «sin entrada» en ese minuto usa el aviso`,
    /FICHAJE_YA_ABIERTO\|FICHAJE_SIN_ENTRADA_ABIERTA/.test(cuerpoFichar) && /error: avisoMismoMinutoQ33 && \/FICHAJE_YA_ABIERTO\|FICHAJE_SIN_ENTRADA_ABIERTA\/\.test\(String\(remoto\.error \|\| ""\)\) \? avisoMismoMinutoQ33 : mensajeFichajePM13\(remoto\.error\)/.test(cuerpoFichar));
}

if (fallos) { console.log(`\nQ33_FICHAJE_MISMO_MINUTO=FAIL (${fallos})`); process.exit(1); }
console.log("\nQ33_FICHAJE_MISMO_MINUTO=OK");
