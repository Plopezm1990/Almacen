// F4: el ensayo completo en QA de un día de trabajo con tarjeta queda escrito y la lista para el 100 % al día.
//
//   node tests/rediseno/f4-ensayo-dia-contract.mjs
//
// Comprueba, sin base de datos:
//   C1. Existe el documento 49 y tiene las secciones Resultado, Pasos, Comprobación en la base, Lo que salió
//       y Cuenta de pruebas.
//   C2. Los pasos cubren el día entero: abrir caja, fichar entrada y salida, venta en efectivo, tarjeta cobrada
//       en el datáfono, tarjeta «No se ha cobrado», Sala con cocina («Recibida»), cobro mixto, encargo con
//       señal, devolución con tarjeta («Devuelto en el datáfono»), arqueo con el cuadre de tarjeta y cierre.
//   C3. El ensayo se hace con los dos cargos (Propietario y Cajero/a) y en QA-A2, sin tocar QA-A1.
//   C4. El cierre termina en CERRADA_FINAL con diferencia 0 y el documento da el efectivo esperado.
//   C5. La cuenta de pruebas queda desactivada y el documento no lleva correos ni contraseñas.
//   C6. La lista para el 100 %: F4 ya no está «Pendiente» y enlaza el documento 49; D-05 ya no dice que falte
//       aplicar ni probar la devolución parcial (Q29 está en QA y en producción).
//   C7. El índice de docs/auditoria-apariencia nombra el documento 49.
import { readFileSync } from 'node:fs';

const leer = (rel) => { try { return readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8'); } catch { return null; } };
let fallos = 0;
const check = (n, ok, d = '') => { if (!ok) fallos++; console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${n}${!ok && d ? ' — ' + d : ''}`); };

const D49 = 'docs/auditoria-apariencia/49_ENSAYO_DIA_COMPLETO_QA.md';
const d = leer(D49);
check('C1 existe el documento 49', d !== null, D49);
const doc = d || '';
const seccion = (titulo) => (doc.split(new RegExp(`^## ${titulo}$`, 'm'))[1] || '').split(/^## /m)[0].trim();
for (const s of ['Resultado', 'Pasos', 'Comprobación en la base', 'Lo que salió', 'Cuenta de pruebas']) {
  check(`C1 sección «${s}» con contenido`, seccion(s).length > 40, s);
}

const pasos = seccion('Pasos');
const debe = [
  ['abrir caja', /Abrir fondo|abrir (la )?caja/i],
  ['fichar entrada', /Fichar entrada/],
  ['fichar salida', /Fichar salida/],
  ['venta en efectivo', /efectivo/i],
  ['tarjeta cobrada', /Cobrado en el datáfono/],
  ['tarjeta no cobrada', /No se ha cobrado/],
  ['Sala y cocina', /Sala[\s\S]*Recibida|Recibida[\s\S]*Sala/],
  ['cobro mixto', /mixto/i],
  ['encargo con señal', /encargo[\s\S]{0,200}señal|señal[\s\S]{0,200}encargo/i],
  ['devolución con tarjeta', /Devuelto en el datáfono/],
  ['cuadre de tarjeta', /Tarjeta: cuadre con el datáfono/],
  ['cierre', /Finalizar cierre|CERRADA_FINAL/],
];
for (const [n, re] of debe) check(`C2 los pasos cubren: ${n}`, re.test(pasos));

check('C3 con el cargo Propietario', /Propietario/.test(pasos));
check('C3 con el cargo Cajero/a', /Cajero\/a/.test(pasos));
check('C3 en QA-A2', /QA-A2/.test(doc));
check('C3 QA-A1 sin cambios', /QA-A1[^\n]{0,120}(sin cambios|igual|no cambi)/i.test(doc));

const res = seccion('Resultado') + '\n' + seccion('Comprobación en la base');
check('C4 CERRADA_FINAL', /CERRADA_FINAL/.test(res));
check('C4 diferencia 0', /diferencia (de )?0([,.]00)? ?€?|diferencia: 0/i.test(res));
check('C4 efectivo esperado con importe', /efectivo esperado[^\n]{0,80}\d+,\d{2} ?€/i.test(res));

const cuenta = seccion('Cuenta de pruebas');
check('C5 cuenta desactivada', /desactivad/i.test(cuenta));
check('C5 sin correos', !/[\w.+-]+@[\w-]+\.[\w.]+/.test(doc));
check('C5 sin contraseñas escritas', !/contraseña\s*[:=]/i.test(doc));

const lista = leer('docs/plan-maestro/PENDIENTE_PARA_EL_100_2026-12-20.md') || '';
const fila = (id) => (lista.match(new RegExp(`^\\| ${id} \\|.*$`, 'm')) || [''])[0];
const f4 = fila('F4');
check('C6 F4 no está pendiente', f4 !== '' && !/Pendiente\s*\|\s*$/.test(f4), f4.slice(-80));
check('C6 F4 enlaza el documento 49', f4.includes('49_ENSAYO_DIA_COMPLETO_QA.md'));
const d05 = fila('D-05');
check('C6 D-05 ya no dice que falte aplicar Q29', d05 !== '' && !/falta aplicar su migración en QA/.test(d05), d05.slice(-120));
check('C6 D-05 da Q29 por aplicada en producción', /Q29[^|]*producción/.test(d05));

const idx = leer('docs/auditoria-apariencia/README.md') || '';
check('C7 el índice nombra el documento 49', idx.includes('49_ENSAYO_DIA_COMPLETO_QA.md'));

console.log(fallos ? `\n${fallos} fallo(s)` : '\nPASS');
process.exit(fallos ? 1 : 0);
