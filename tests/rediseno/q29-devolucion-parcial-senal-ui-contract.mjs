/**
 * Q29 · D-05, segunda parte: en la pantalla de encargos se puede devolver solo una parte de la señal.
 *
 *   node tests/rediseno/q29-devolucion-parcial-senal-ui-contract.mjs
 *
 * Comprueba en fuente.js y en su espejo:
 *   - importeDevolucionQ29(texto, maximo): lee «4,50» o «4.50», exige > 0 y ≤ lo cobrado (se ejecuta en vm).
 *   - devolverParteAnticipoEncargo llama a abc_devolver_parte_pago_encargo_caja con el importe y un identificador por intento.
 *   - Si el importe es la señal entera, usa el camino de siempre (devolverAnticipoEncargo).
 *   - El reverso completo, si el servidor dice pago_ya_revertido (ya hubo una devolución parcial), devuelve «lo que queda».
 *   - Si el servidor aún no tiene la función, un mensaje claro y nada se da por devuelto.
 *   - La ventana «Devolver anticipo» tiene el campo «Importe a devolver» y ya no dice «Solo se puede devolver una vez».
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
let fallos = 0;
const check = (nombre, ok, extra = '') => {
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && extra ? ' — ' + extra : ''}`);
  if (!ok) fallos++;
};

function extraerFuncion(src, nombre) {
  const i = src.indexOf(`function ${nombre}(`);
  if (i < 0) return null;
  // Primero se salta la lista de parámetros (puede llevar llaves: parámetros desestructurados).
  let a = src.indexOf('(', i), par = 0;
  for (; a < src.length; a++) { if (src[a] === '(') par++; else if (src[a] === ')') { par--; if (par === 0) break; } }
  let j = src.indexOf('{', a), prof = 0;
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') prof++;
    else if (src[k] === '}') { prof--; if (prof === 0) return src.slice(i, k + 1); }
  }
  return null;
}

for (const rel of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = readFileSync(path.join(raiz, rel), 'utf8');
  const f = extraerFuncion(src, 'importeDevolucionQ29');
  check(`${rel}: existe importeDevolucionQ29`, !!f);
  if (f) {
    const ctx = vm.createContext({ Number, String, Math, isFinite });
    vm.runInContext(f + '; globalThis.imp = importeDevolucionQ29;', ctx);
    const imp = ctx.imp;
    const casos = [
      ['4,50', 10, true, 4.5], ['4.50', 10, true, 4.5], [' 3 ', 10, true, 3], ['10', 10, true, 10], ['2,345', 10, true, 2.35],
      ['0', 10, false], ['-1', 10, false], ['', 10, false], ['abc', 10, false], ['10,01', 10, false], ['1.000,00', 2000, true, 1000],
    ];
    for (const [t, max, ok, valor] of casos) {
      const r = imp(t, max);
      check(`${rel}: importeDevolucionQ29(${JSON.stringify(t)}, ${max}) → ${ok ? valor : 'error'}`,
        r && r.ok === ok && (!ok ? typeof r.error === 'string' && r.error.length > 0 : r.importe === valor), JSON.stringify(r));
    }
    const mucho = imp('12', 10);
    check(`${rel}: el error por pasarse dice cuánto se puede devolver`, mucho && /10,00/.test(mucho.error || ''), JSON.stringify(mucho));
  }

  const logica = extraerFuncion(src, 'crearLogicaEncargos') || '';
  const parte = extraerFuncion(logica, 'devolverParteAnticipoEncargo') || '';
  check(`${rel}: crearLogicaEncargos tiene devolverParteAnticipoEncargo y la devuelve`, !!parte
    && /return \{[^}]*devolverParteAnticipoEncargo[^}]*\};\s*\}$/.test(logica));
  check(`${rel}: … llama a abc_devolver_parte_pago_encargo_caja con importe, motivo y terminal`,
    /abc_devolver_parte_pago_encargo_caja/.test(parte) && /p_importe:\s*lectura\.importe/.test(parte) && /p_terminal_id:\s*terminalCajaEncargos\(\)/.test(parte));
  check(`${rel}: … con un identificador por intento (repetir no duplica)`, /devolucion-parcial-encargo:\$\{pagoId\}:\$\{intento\}/.test(parte));
  check(`${rel}: … la señal entera va por el camino de siempre`, /lectura\.importe >= importeSenal[\s\S]{0,80}devolverAnticipoEncargo\(/.test(parte));
  check(`${rel}: … y deja en la ficha lo que queda de señal`, /se\\u00F1al:\s*restante/.test(parte) || /señal:\s*restante/.test(parte));
  check(`${rel}: … mensajes claros (se pasa, ya devuelta, sin caja, servidor sin la función)`,
    /devolucion_supera_cobrado/.test(parte) && /pago_ya_revertido/.test(parte) && /sesion_caja_no_abierta/.test(parte)
    && /funcionParcialNoDisponibleQ29\(/.test(parte));

  const rev = extraerFuncion(logica, 'revertirAnticipoEncargo') || '';
  check(`${rel}: el reverso completo, tras una devolución parcial, devuelve lo que queda`,
    /pago_ya_revertido[\s\S]{0,600}abc_devolver_parte_pago_encargo_caja[\s\S]{0,300}p_importe:\s*null/.test(rev)
    && /resto-encargo:\$\{pagoId\}/.test(rev));

  const noDisp = extraerFuncion(src, 'funcionParcialNoDisponibleQ29') || '';
  check(`${rel}: reconoce que el servidor aún no tiene la función`, /PGRST202/.test(noDisp) && /abc_devolver_parte_pago_encargo_caja/.test(noDisp));
  check(`${rel}: texto para ese caso`, src.includes('La devoluci\\u00f3n de una parte a\\u00fan no est\\u00e1 activada en el servidor. Puedes devolver la se\\u00f1al entera.'));

  const i = src.indexOf('title: "Devolver anticipo"');
  const modal = i > 0 ? src.slice(i, i + 5000) : '';
  check(`${rel}: la ventana tiene el campo «Importe a devolver»`, /"data-q29-importe-devolver": true/.test(modal) && /Importe a devolver/.test(modal));
  check(`${rel}: … explica que se puede devolver una parte`, /Puedes devolver solo una parte/.test(modal));
  check(`${rel}: … ya no dice «Solo se puede devolver una vez»`, !/Solo se puede devolver una vez/.test(modal));
  check(`${rel}: … y confirma con devolverParteAnticipoEncargo`, /devolverParteAnticipoEncargo\(devolverAnticipoId, importeAnticipo, motivoAnticipo, intentoAnticipoRef\.current\)/.test(modal));
  check(`${rel}: al abrir la ventana se rellena con la señal y se crea un intento nuevo`,
    /setImporteAnticipo\([^)]*e2\.se/.test(src) && /intentoAnticipoRef\.current = /.test(src));
  check(`${rel}: la pantalla recibe devolverParteAnticipoEncargo`, /function Encargos\(\{[^}]*devolverParteAnticipoEncargo/.test(src)
    && /\n\s*devolverParteAnticipoEncargo,\n/.test(src));
}

console.log(`Q29_DEVOLUCION_PARCIAL_UI=${fallos ? 'FAIL' : 'PASS'}${fallos ? ` (${fallos})` : ''}`);
process.exit(fallos ? 1 : 0);
