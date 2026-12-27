// Contrato de H-61: todos los informes que se imprimen (o se guardan en PDF) salen completos, sin hueco arriba y legibles, y el
// ticket de venta sigue imprimiéndose igual.
//
// Origen: PDF del usuario del 30/11/2026 (Resultados y Reportes): hueco en blanco arriba, informe cortado en la primera hoja, sombras
// de pantalla y tablas convertidas en fichas. La causa era la regla global de impresión (pensada para el ticket). Se arregla en esa
// regla para todas las pantallas con .zona-impresion (Resultados, Reportes, Inventario ciego, Saldo de almacén, APPCC, Etiquetas y
// catálogo), excluyendo el ticket (html.ticket-printing).
//
// A  la regla global (fuente.js y su espejo) lleva cada pieza del arreglo, siempre protegida con :not(.ticket-printing)
// B  la función que despliega lo plegado al imprimir funciona y no actúa sobre el ticket
// C  el inventario de pantallas imprimibles no ha cambiado sin revisar esta regla
//
//   node tests/rediseno/h61-impresion-global-contract.mjs        (H61_FUENTE=/ruta/otro/fuente.js para comprobar que la versión anterior falla)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const fuente = leer(process.env.H61_FUENTE || join(REPO, 'fuente.js'));
const espejo = leer(join(REPO, 'source-recovery/fuente-recuperado.js'));

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + detalle : ''}`);
}
function reglaGlobal(t) {
  const i = t.indexOf('@media print {\n          @page { size: A4');
  if (i < 0) return null;
  let n = 0, j = i;
  for (; j < t.length; j++) { if (t[j] === '{') n++; else if (t[j] === '}') { n--; if (n === 0) { j++; break; } } }
  return t.slice(i, j);
}
const MI = '// ==== IMPRESION INFORMES (H-61) ====', MF = '// ==== FIN IMPRESION INFORMES (H-61) ====';
const bloque = (t) => { const i = t.indexOf(MI), j = t.indexOf(MF); return i >= 0 && j > i ? t.slice(i, j + MF.length) : null; };

// ---------- A ----------
for (const [nombre, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const css = reglaGlobal(t) || '';
  const tiene = (id, txt, desc) => check(`A${id} [${nombre}] ${desc}`, css.includes(txt));
  check(`A0 [${nombre}] existe la regla global de impresión`, !!css);
  tiene(1, 'html:not(.ticket-printing) body *:has(.zona-impresion) {\n            height: auto !important; min-height: 0 !important; max-height: none !important;\n            overflow: visible !important; position: static !important;', 'los contenedores del informe crecen y dejan de recortar (adiós al corte en la primera hoja)');
  tiene(2, 'html:not(.ticket-printing) body *:has(.zona-impresion) > :not(:has(.zona-impresion)):not(.zona-impresion) { display: none !important; }', 'lo que no es el informe sale del flujo (adiós al hueco arriba)');
  // PDF del móvil en el PR #238: la carcasa (.la-orbita-shell) es una rejilla con una primera fila de 150 px para la cabecera; al
  // ocultarla, la fila seguía vacía arriba. Los contenedores pasan a bloque y pierden su fila de rejilla.
  tiene('2b', 'display: block !important; grid-row: auto !important; grid-column: auto !important;', 'los contenedores del informe pasan a bloque (sin la fila vacía de 150 px de la carcasa)');
  tiene(3, 'html:not(.ticket-printing) .zona-impresion .la-ui-card,\n          html[data-la-diseno]:not(.ticket-printing) #root .zona-impresion .la-ui-card { box-shadow: none !important;', 'tarjetas planas, sin sombras de pantalla');
  tiene(4, 'html:not(.ticket-printing) .zona-impresion table.la-tabla-fichas > tbody > tr > td::before { content: none !important; }', 'las tablas siguen siendo tablas (no fichas) en el papel del móvil');
  tiene(5, 'html:not(.ticket-printing) .zona-impresion .grid.grid-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; }', 'las etiquetas salen de 3 en 3 (el tema las ponía en una columna)');
  // AP-4E (AP-85): el tono claro sale ahora del color de la empresa (antes beige fijo #F1E7CE).
  tiene(6, 'html:not(.ticket-printing) .zona-impresion { --c-chrome: color-mix(in srgb, var(--la-color-papel, #8C6D2A) 14%, #FFFFFF); --c-on-chrome: #1A1A1A; }', 'cabeceras de tabla en tono claro, no en el color de marca oscuro');
  tiene(7, 'html:not(.ticket-printing) .zona-impresion td.text-right,', 'los números alineados a la derecha también en el papel');
  tiene(8, 'html:not(.ticket-printing) .zona-impresion [style*="overflow"] { overflow: visible !important; max-height: none !important; }', 'las cajas con scroll dentro del informe se ven enteras');
  tiene(9, 'html:not(.ticket-printing) .zona-impresion tr { break-inside: avoid; page-break-inside: avoid; }', 'ni filas ni etiquetas se parten entre páginas');
  const nuevas = css.slice(css.indexOf('/* H-61')).split('\n').filter((l) => /^\s*html/.test(l));
  check(`A10 [${nombre}] TODAS las reglas nuevas excluyen el ticket (:not(.ticket-printing))`, nuevas.length > 15 && nuevas.every((l) => l.includes(':not(.ticket-printing)')), nuevas.find((l) => !l.includes(':not(.ticket-printing)')) || '');
  check(`A11 [${nombre}] la regla del ticket sigue intacta`, css.includes('html, body, #root { margin: 0 !important; padding: 0 !important; height: var(--ticket-print-height, auto) !important;') && css.includes('.modal-ticket-impresion {'));
}
check('A12 fuente.js y su espejo llevan la misma regla global', reglaGlobal(fuente) === reglaGlobal(espejo));
check('A13 fuente.js y su espejo llevan el mismo bloque H-61', !!bloque(fuente) && bloque(fuente) === bloque(espejo));

// ---------- B ----------
const depsDir = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
if (!depsDir) {
  check('B0 jsdom disponible (CFG6_UI_DEPS) para probar el despliegue al imprimir', false, 'CFG6_UI_DEPS no está definido');
} else if (bloque(fuente)) {
  const require = createRequire(join(resolve(depsDir), 'package.json'));
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<!doctype html><html><body><div class="zona-impresion"><details id="d1"><summary>a</summary>x</details><details id="d2" open><summary>b</summary>y</details></div><details id="fuera"><summary>c</summary>z</details></body></html>', { url: 'https://preview.test/' });
  const w = dom.window;
  new Function('window', 'document', `${bloque(fuente)}\nwindow.__abrirH61 = abrirDesplegablesImpresionH61;`)(w, w.document);
  const d = (id) => w.document.getElementById(id);
  w.dispatchEvent(new w.Event('beforeprint'));
  const alImprimir = d('d1').open && d('d2').open && !d('fuera').open;
  w.dispatchEvent(new w.Event('afterprint'));
  check('B1 al imprimir se despliega lo plegado de la zona de impresión (solo de ella)', alImprimir);
  check('B2 al terminar vuelve como estaba (lo abierto sigue abierto)', !d('d1').open && d('d2').open);
  w.document.documentElement.classList.add('ticket-printing');
  w.dispatchEvent(new w.Event('beforeprint'));
  check('B3 con el ticket no toca nada', !d('d1').open);
  w.dispatchEvent(new w.Event('afterprint'));
  check('B4 sin documento no falla', typeof w.__abrirH61(null) === 'function');
  check('B5 los oyentes se instalan una sola vez', w.__laImpresionInformesH61 === true);
} else {
  check('B0 existe el bloque H-61', false);
}

// ---------- C ----------
const pantallas = new Set();
const lineas = espejo.split('\n');
lineas.forEach((l, i) => {
  if (!l.includes('zona-impresion') || l.includes('html:not(') || /^\s*(\.zona-impresion|\/\*|html|\.modal)/.test(l)) return;
  for (let k = i; k >= 0; k--) { const m = /^function ([A-Za-z0-9_]+)\(/.exec(lineas[k]); if (m) { pantallas.add(m[1]); break; } }
});
const ESPERADAS = ['Appcc', 'EtiquetasCatalogo', 'InventarioCiego', 'Reportes', 'ResguardoArqueoPM08', 'Resultados', 'SaldoAlmacen', 'VentaRapida'];
const encontradas = [...pantallas].filter((n) => !/^css|^abrir|^GestionAlmacen$/.test(n)).sort();
check('C1 las pantallas imprimibles son las revisadas en H-61 (una nueva obliga a revisar esta regla y a añadirla aquí)', JSON.stringify(encontradas) === JSON.stringify(ESPERADAS), encontradas.join(', '));

console.log(fallos === 0 ? 'H61_IMPRESION_GLOBAL_CONTRACT=PASS' : `H61_IMPRESION_GLOBAL_CONTRACT=FAIL (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);
