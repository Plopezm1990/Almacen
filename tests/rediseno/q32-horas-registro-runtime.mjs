/**
 * Q32: las horas del registro horario salían con punto («5.58 h», «0.02 h»).
 *
 *   node tests/rediseno/q32-horas-registro-runtime.mjs
 *
 * Visto en QA-A2 (documento 42). En España no se escribe el punto decimal, y «5,58 h» tampoco se lee
 * bien: nadie sabe de memoria que 0,58 h son 35 minutos. Arreglo: horasYMinutosQ32(horas) da
 * «5 h 35 min», «1 min» u «8 h», y se usa en el historial y en el texto para exportar.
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
  const cuerpo = extraer(texto, "horasYMinutosQ32");
  check(`${nombreArchivo}: existe horasYMinutosQ32`, !!cuerpo);
  if (cuerpo) {
    const ctx = vm.createContext({ Math, Number });
    vm.runInContext(`${cuerpo}\nthis.f = horasYMinutosQ32;`, ctx);
    const f = ctx.f;
    const casos = [[5.58, "5 h 35 min"], [0.02, "1 min"], [8, "8 h"], [0, "0 min"], [7.999, "8 h"], [1.5, "1 h 30 min"], [null, ""], [NaN, ""], [-1, ""]];
    for (const [entrada, esperado] of casos) check(`${nombreArchivo}: ${entrada} → «${esperado}»`, f(entrada) === esperado, f(entrada));
  }
  check(`${nombreArchivo}: el registro horario ya no escribe horas con toFixed`, !/horas\.toFixed\(2\)/.test(texto));
  check(`${nombreArchivo}: el historial usa horasYMinutosQ32`, /style: \{ color: C2\.accent \} \}, horasYMinutosQ32\(f22\.horas\)\)/.test(texto));
  check(`${nombreArchivo}: el texto para exportar usa horasYMinutosQ32`, /f22\.horas !== null \? horasYMinutosQ32\(f22\.horas\) : ""/.test(texto));
}

if (fallos) { console.log(`\nQ32_HORAS_REGISTRO=FAIL (${fallos})`); process.exit(1); }
console.log("\nQ32_HORAS_REGISTRO=OK");
