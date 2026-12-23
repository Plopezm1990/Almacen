// INV-31: el motor de stock vive en inventario-motor-stock-v1.js, que el navegador carga antes que
// fuente.js. Las pruebas que ejecutan trozos de fuente.js cargan aquí el mismo archivo en su window
// de prueba, igual que hace index.html.
import { readFileSync } from 'node:fs';

export const RUTA_MOTOR_STOCK_INV31 = new URL('../../inventario-motor-stock-v1.js', import.meta.url);
export const codigoMotorStockINV31 = () => readFileSync(RUTA_MOTOR_STOCK_INV31, 'utf8').replace(/\r\n/g, '\n');

export function cargarMotorStockINV31(win = globalThis.window) {
  if (!win) throw new Error('cargarMotorStockINV31: falta window');
  new Function('window', codigoMotorStockINV31())(win);
  return win.__inventarioCrearMotorStock;
}

// Cuerpo de una función del motor (por ejemplo «function crearMotorStock({»), con la sangría del archivo quitada.
export function funcionMotorStockINV31(cabecera) {
  const codigo = codigoMotorStockINV31();
  const i = codigo.indexOf('\n    ' + cabecera);
  if (i < 0) throw new Error('no está en el motor: ' + cabecera);
  const j = codigo.indexOf('\n    }\n', i);
  return codigo.slice(i + 1, j + 7).split('\n').map((l) => l.startsWith('    ') ? l.slice(4) : l).join('\n');
}

// Texto de fuente.js (o de su espejo) tal como lo ejecuta el navegador: las dos funciones que delegan
// se sustituyen por el código real del archivo del motor. Así las pruebas que buscan texto del motor
// o de la sincronización siguen comprobando lo mismo, sobre el código que de verdad se ejecuta.
const PUENTE_MOTOR = 'function crearMotorStock(opciones) {\n  return motorStockINV31().crearMotorStock(opciones);\n}\n';
const PUENTE_SYNC = 'async function sincronizarStockPm07(opciones) {\n  return motorStockINV31().sincronizarStockPm07(opciones);\n}\n';
export function fuenteConMotorINV31(texto) {
  const t = String(texto).replace(/\r\n/g, '\n');
  const puentes = (t.split(PUENTE_MOTOR).length - 1) + (t.split(PUENTE_SYNC).length - 1);
  if (puentes === 0 && t.includes('function crearMotorStock({') && t.includes('async function sincronizarStockPm07({')) return t; // código anterior a INV-31
  if (t.split(PUENTE_MOTOR).length !== 2 || t.split(PUENTE_SYNC).length !== 2) throw new Error('fuenteConMotorINV31: no están las funciones que delegan en el motor');
  return t.split(PUENTE_MOTOR).join(funcionMotorStockINV31('function crearMotorStock({'))
    .split(PUENTE_SYNC).join(funcionMotorStockINV31('async function sincronizarStockPm07({'));
}
