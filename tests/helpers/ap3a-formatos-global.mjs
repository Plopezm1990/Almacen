// Entrega 3A de apariencia (AP-31, AP-32, AP-33, AP-64).
// Muchas pruebas antiguas sacan un trozo de fuente.js y lo ejecutan solo. Desde la 3A ese trozo usa
// las funciones comunes de nombres, dinero, fechas y plurales. Este archivo las saca de fuente.js
// (las mismas, sin copiarlas a mano) y las deja a mano del trozo, en el ámbito global.
// Uso: import '../helpers/ap3a-formatos-global.mjs'; (o instalarFormatosAP3A(window) para jsdom).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const fuente = fs.readFileSync(path.join(raiz, 'fuente.js'), 'utf8');

export const FUNCIONES_AP3A = ['milesAP3A', 'eurAP3A', 'mesCortoAP3A', 'partesFechaAP3A', 'fechaListaAP3A', 'fechaPapelAP3A', 'semanaAP3A', 'plAP3A', 'unidadAP3A', 'nombrePantallaAP3A'];

function sacarFuncion(nombre) {
  const i = fuente.indexOf('\nfunction ' + nombre + '(');
  if (i < 0) throw new Error('ap3a-formatos-global: no está ' + nombre + ' en fuente.js');
  return fuente.slice(i + 1, fuente.indexOf('\n}\n', i) + 3);
}
function sacarNombres() {
  const i = fuente.indexOf('\nvar NOMBRES_PANTALLA_AP3A = ');
  if (i < 0) throw new Error('ap3a-formatos-global: no está NOMBRES_PANTALLA_AP3A en fuente.js');
  return fuente.slice(i + 1, fuente.indexOf('\n});\n', i) + 5);
}

const codigo = sacarNombres() + '\n' + FUNCIONES_AP3A.map(sacarFuncion).join('\n') +
  '\nreturn { NOMBRES_PANTALLA_AP3A, ' + FUNCIONES_AP3A.join(', ') + ' };';
export const formatosAP3A = new Function(codigo)();

export function instalarFormatosAP3A(destino = globalThis) {
  for (const [nombre, valor] of Object.entries(formatosAP3A)) destino[nombre] = valor;
  return destino;
}
instalarFormatosAP3A(globalThis);
