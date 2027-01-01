/**
 * Q24: exportar Caja y el historial de arqueos.
 *
 *   node tests/rediseno/q24-exportar-caja-contract.mjs
 *
 * En la prueba de QA salió que Caja y el historial de arqueos no se podían exportar
 * (Inventario ciego sí). Se exporta a CSV (se abre en Excel y funciona sin red):
 * 1. el historial de arqueos;
 * 2. las entradas, retiradas y reembolsos del día.
 * De paso, la lista del día ya no enseña la categoría con su código interno («RETIRADA_CAJA»).
 *
 * Ejecuta las piezas reales de fuente.js y del espejo, y mira dónde se usan.
 */
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
function extraerFuncion(texto, nombre) {
  const ini = texto.indexOf(`\nfunction ${nombre}(`);
  if (ini < 0) return null;
  let i = texto.indexOf(') {', ini) + 2, prof = 0;
  for (; i < texto.length; i++) {
    if (texto[i] === '{') prof++;
    else if (texto[i] === '}') { prof--; if (prof === 0) return texto.slice(ini + 1, i + 1); }
  }
  return null;
}
function extraerVar(texto, nombre) {
  const ini = texto.indexOf(`\nvar ${nombre} = {`);
  if (ini < 0) return null;
  const fin = texto.indexOf('\n};', ini);
  return fin < 0 ? null : texto.slice(ini + 1, fin + 3);
}

const FILA_ARQUEO = {
  fecha: '2027-01-01', hora: '21:05', estado: 'ACTIVO', efectivoBase: 100, efectivoEsperado: 250.5,
  efectivoContado: 248, diferencia: -2.5, notas: 'Falta cambio; "monedas"', anuladoMotivo: null
};
const FILA_ANULADA = { ...FILA_ARQUEO, estado: 'ANULADO', diferencia: 0, notas: '', anuladoMotivo: 'Conteo repetido' };
const MOV = {
  fecha: '2027-01-01', hora: '10:15', tipo: 'RETIRADA', concepto: '=Pago proveedor', categoria: 'GASTO_CAJA',
  medioPago: 'EFECTIVO', importe: 12.3, efectoEfectivo: -12.3, motivo: ''
};

for (const fichero of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const texto = await readFile(path.join(raiz, fichero), 'utf8');
  const piezas = [
    extraerVar(texto, 'CATEGORIAS_CAJA_Q24'),
    extraerFuncion(texto, 'csvDesdeFilasINV25'),
    extraerFuncion(texto, 'numeroCsvQ24'),
    extraerFuncion(texto, 'fechaCsvQ24'),
    extraerFuncion(texto, 'categoriaCajaLegibleQ24'),
    extraerFuncion(texto, 'filasCsvArqueosQ24'),
    extraerFuncion(texto, 'filasCsvMovimientosCajaQ24')
  ];
  const faltan = ['CATEGORIAS_CAJA_Q24', 'csvDesdeFilasINV25', 'numeroCsvQ24', 'fechaCsvQ24', 'categoriaCajaLegibleQ24', 'filasCsvArqueosQ24', 'filasCsvMovimientosCajaQ24'].filter((_, i) => !piezas[i]);
  check(`${fichero}: existen las piezas de exportar (nivel de módulo)`, faltan.length === 0, faltan.join(', '));
  if (faltan.length === 0) {
    const ctx = {};
    vm.runInNewContext(`${piezas.join('\n')}; this.r = { CATEGORIAS_CAJA_Q24, csvDesdeFilasINV25, numeroCsvQ24, fechaCsvQ24, categoriaCajaLegibleQ24, filasCsvArqueosQ24, filasCsvMovimientosCajaQ24 };`, ctx);
    const r = ctx.r;

    // Números y fechas a la española, para Excel.
    check(`${fichero}: números con coma y dos decimales`, r.numeroCsvQ24(250.5) === '250,50' && r.numeroCsvQ24(-2.5) === '-2,50' && r.numeroCsvQ24(null) === '0,00');
    check(`${fichero}: fechas dd/mm/aaaa`, r.fechaCsvQ24('2027-01-01') === '01/01/2027' && r.fechaCsvQ24('') === '' && r.fechaCsvQ24('ayer') === 'ayer');

    // 1. Historial de arqueos.
    const fa = r.filasCsvArqueosQ24([FILA_ARQUEO, FILA_ANULADA]);
    check(`${fichero}: arqueos, cabecera`, JSON.stringify(fa[0]) === JSON.stringify(['Fecha', 'Hora', 'Estado', 'Base', 'Esperado', 'Contado', 'Diferencia', 'Notas', 'Motivo de anulaci\u00f3n']), JSON.stringify(fa[0]));
    check(`${fichero}: arqueos, fila activa`, JSON.stringify(fa[1]) === JSON.stringify(['01/01/2027', '21:05', 'Activo', '100,00', '250,50', '248,00', '-2,50', 'Falta cambio; "monedas"', '']), JSON.stringify(fa[1]));
    check(`${fichero}: arqueos, fila anulada con su motivo`, fa[2][2] === 'Anulado' && fa[2][8] === 'Conteo repetido');
    check(`${fichero}: arqueos, lista vacía o sin lista → solo cabecera`, r.filasCsvArqueosQ24([]).length === 1 && r.filasCsvArqueosQ24(undefined).length === 1);
    const csv = r.csvDesdeFilasINV25(fa);
    check(`${fichero}: arqueos, CSV con BOM, punto y coma y comillas donde hace falta`, csv.startsWith('\uFEFFFecha;Hora;') && csv.includes('"Falta cambio; ""monedas"""') && csv.includes(';100,00;250,50;248,00;-2,50;'));

    // 2. Entradas, retiradas y reembolsos del día.
    const fm = r.filasCsvMovimientosCajaQ24([MOV]);
    check(`${fichero}: movimientos, cabecera`, JSON.stringify(fm[0]) === JSON.stringify(['Fecha', 'Hora', 'Tipo', 'Concepto', 'Categor\u00eda', 'Medio de pago', 'Importe', 'Efecto en el efectivo', 'Motivo']), JSON.stringify(fm[0]));
    check(`${fichero}: movimientos, fila con nombres legibles`, JSON.stringify(fm[1]) === JSON.stringify(['01/01/2027', '10:15', 'Retirada', '=Pago proveedor', 'Gasto pagado desde caja', 'Efectivo', '12,30', '-12,30', '']), JSON.stringify(fm[1]));
    check(`${fichero}: movimientos, una fórmula no se ejecuta en Excel`, r.csvDesdeFilasINV25(fm).includes(";'=Pago proveedor;"));
    check(`${fichero}: movimientos, tipo o categoría desconocidos se quedan como vienen`, (() => { const f = r.filasCsvMovimientosCajaQ24([{ ...MOV, tipo: 'OTRO_TIPO', categoria: 'X_Y', medioPago: 'BIZUM' }])[1]; return f[2] === 'OTRO_TIPO' && f[4] === 'X_Y' && f[5] === 'BIZUM'; })());

    // De paso: nombres de categoría.
    check(`${fichero}: categorías con el nombre del desplegable`, r.categoriaCajaLegibleQ24('RETIRADA_CAJA') === 'Retirada de efectivo' && r.categoriaCajaLegibleQ24('REPOSICION_CAJA') === 'Reposici\u00f3n de cambio' && r.categoriaCajaLegibleQ24('INGRESO_MANUAL') === 'Otro ingreso manual' && r.categoriaCajaLegibleQ24(null) === '');
  }

  // Dónde se usan.
  check(`${fichero}: descarga común de CSV`, /\nfunction descargarCsvQ24\(nombre, filas\) \{/.test(texto) && /descargarCsvQ24[\s\S]{0,400}csvDesdeFilasINV25\(filas\)/.test(texto));
  check(`${fichero}: botón en el historial de arqueos (solo si hay arqueos)`,
    /arqueos\.length > 0 && h3\("span", \{ "data-q24-exportar-arqueos": "1" \}, h3\(Btn, \{ small: true, variant: "ghost", onClick: \(\) => descargarCsvQ24\(`arqueos-\$\{todayISO\(\)\}\.csv`, filasCsvArqueosQ24\(arqueos\)\) \}, "Exportar CSV"\)\)/.test(texto));
  check(`${fichero}: botón en las entradas y retiradas del día (solo si hay alguna)`,
    /movimientosCajaDelDia\.length > 0 && h3\("span", \{ "data-q24-exportar-movimientos": "1" \}, h3\(Btn, \{ small: true, variant: "ghost", onClick: \(\) => descargarCsvQ24\(`caja-\$\{fecha\}\.csv`, filasCsvMovimientosCajaQ24\(movimientosCajaDelDia\)\) \}, "Exportar CSV"\)\)/.test(texto));
  check(`${fichero}: la lista del día enseña la categoría legible`, /m22\.categoria \? ` · \$\{categoriaCajaLegibleQ24\(m22\.categoria\)\}` : ""/.test(texto) && !/m22\.categoria \? ` · \$\{m22\.categoria\}`/.test(texto));
}

if (fallos) {
  console.log(`\nQ24_EXPORTAR_CAJA=FAIL (${fallos})`);
  process.exit(1);
}
console.log('\nQ24_EXPORTAR_CAJA=OK');
