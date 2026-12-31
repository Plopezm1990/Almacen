// INV-23 (fase 5, entrega 2): ningún texto de pantalla por debajo de 12 px.
//
// El problema: la apariencia reunía los tamaños pequeños de las pantallas (`text-[12px]`, `text-[12px]`…) en un
// valor común de 11 px, y varias reglas de la hoja de estilos escribían 9, 10 u 11 px a mano. En Chromium salían
// 1.427 textos por debajo de 12 px en Compras, Inventario, TPV, Cocina y Caja.
//
// El valor es común a todo el programa: cambia también el TPV. Los documentos impresos (PDF del conteo, tickets)
// no cambian: el PDF mide en puntos y el ticket tiene su propia hoja.
//
// T1  el valor común más pequeño (--la-type-caption) es de al menos 12 px.
// T2  todos los tamaños pequeños escritos en las pantallas pasan por ese valor común.
// T3  ninguna regla de pantalla escribe menos de 12 px (fuera de @media print).
// T4  los tamaños relativos menores que su contenedor (.85em…) tienen un suelo de 12 px.
// T5  el programa no escribe a mano un fontSize menor de 12 en pantalla (el PDF sí, en puntos).
//
//   node tests/inventario/inv23-tamanos-static-contract.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}

const MINIMO = 12;
const HOJAS = ['la-apariencia.css', 'la-pase.css', 'dashboard-premium-v2.js', 'plataforma-panel.js', 'la-orbita-shell.js', 'la-pase-panel.js', 'la-plantillas-orbita.js', 'la-tablas-fichas.js'];

function sinImpresion(texto) {
  let r = '';
  let i = 0;
  const re = /@media[^{]*\bprint\b[^{]*\{/g;
  let m;
  while ((m = re.exec(texto))) {
    r += texto.slice(i, m.index);
    let prof = 1;
    let j = m.index + m[0].length;
    while (prof && j < texto.length) { if (texto[j] === '{') prof++; else if (texto[j] === '}') prof--; j++; }
    i = j;
    re.lastIndex = j;
  }
  return r + texto.slice(i);
}
const lineaDe = (texto, pos) => texto.slice(0, pos).split('\n').length;

// T1
const apariencia = leer('la-apariencia.css');
// AP-5B: el valor común puede apuntar a la escala (--t-1); se resuelve.
const resolver = (nombre) => { const m = apariencia.match(new RegExp(nombre + ':\\s*(?:([0-9.]+)px|var\\((--[a-z0-9-]+)\\))')); return !m ? null : m[1] ? m : resolver(m[2]); };
const caption = resolver('--la-type-caption');
check('T1 --la-type-caption es de al menos 12 px', !!caption && Number(caption[1]) >= MINIMO, caption && caption[1]);
const label = resolver('--la-type-label');
check('T1 --la-type-label es de al menos 12 px', !!label && Number(label[1]) >= MINIMO, label && label[1]);

// T2
const mapeados = new Set();
for (const m of apariencia.matchAll(/:where\(([^)]*)\)\s*\{\s*font-size:\s*var\(--la-type-(caption|label)\)/g)) {
  for (const c of m[1].matchAll(/\.text-\\\[([0-9]+(?:\\\.[0-9]+)?)px\\\]/g)) mapeados.add(c[1].replace('\\.', '.'));
}
for (const archivo of ['source-recovery/fuente-recuperado.js', 'fuente.js']) {
  const usados = new Set([...leer(archivo).matchAll(/text-\[([0-9]+(?:\.[0-9]+)?)px\]/g)].map((m) => m[1]).filter((v) => Number(v) < MINIMO));
  const fuera = [...usados].filter((v) => !mapeados.has(v));
  check(`T2 ${archivo}: los ${usados.size} tamaños pequeños pasan por el valor común`, fuera.length === 0, { fuera }); // AP-5B: ya no queda ninguno, y eso también vale
}

// T3 y T4
const DECL = /font-size:\s*([0-9.]+)px|font:\s*(?:(?:[0-9]{3}|italic|normal|bold)\s+)*([0-9.]+)px/g;
for (const hoja of HOJAS) {
  let texto;
  try { texto = leer(hoja); } catch { continue; }
  const pantalla = sinImpresion(texto);
  const pequenas = [];
  for (const m of pantalla.matchAll(DECL)) {
    const v = Number(m[1] || m[2]);
    if (v < MINIMO) pequenas.push(`${v}px (línea ${lineaDe(pantalla, m.index)})`);
  }
  check(`T3 ${hoja}: ninguna regla de pantalla por debajo de 12 px`, pequenas.length === 0, pequenas.slice(0, 12));
  const relativos = [];
  for (const m of pantalla.matchAll(/font-size:\s*([^;}"]+)/g)) {
    const valor = m[1].trim();
    const em = valor.match(/^(0?\.[0-9]+|[0-9.]+)r?em\b/);
    if (em && Number(em[1]) < 1) relativos.push(`${valor} (línea ${lineaDe(pantalla, m.index)})`);
  }
  check(`T4 ${hoja}: los tamaños relativos pequeños tienen suelo de 12 px`, relativos.length === 0, relativos);
}

// T5
for (const archivo of ['source-recovery/fuente-recuperado.js', 'fuente.js']) {
  const texto = leer(archivo);
  const malos = [];
  for (const m of texto.matchAll(/fontSize:\s*"?([0-9.]+)(?:px)?"?/g)) {
    if (Number(m[1]) >= MINIMO) continue;
    const contexto = texto.slice(Math.max(0, m.index - 260), m.index);
    const esPdf = /fillColor|cellPadding|headStyles|theme: "grid"|autoTable/.test(contexto);
    if (!esPdf) malos.push(`${m[1]} (línea ${lineaDe(texto, m.index)})`);
  }
  check(`T5 ${archivo}: ningún fontSize de pantalla menor de 12`, malos.length === 0, malos);
}

console.log(fallos === 0 ? 'INV23_TAMANOS=PASS' : `INV23_TAMANOS=FAIL (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);
