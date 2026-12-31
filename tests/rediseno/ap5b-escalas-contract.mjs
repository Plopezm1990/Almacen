// AP-5B (plan de mejora de la apariencia, fase 5, entrega B): escalas de letra, espacio y forma.
//
// Hallazgo AP-88 (docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md): unas 25 medidas de letra,
// unas 30 formas de redondeo, 32 sombras y 778 textos de 10 a 11,5 px en fuente.js que el CSS
// sube a 12. Arreglo: las escalas del documento 10 (6 letras, 6 espacios, 3 redondeos, 2 sombras).
// Prueba del plan: «Contador de medidas fuera de escala. Capturas antes y después» (las capturas,
// en el doc 32).
//
//   node tests/rediseno/ap5b-escalas-contract.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
const css = leer('la-apariencia.css');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 700)) : ''}`);
}
const sinComentarios = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const cssLimpio = sinComentarios(css);
const raiz = (cssLimpio.match(/:root\s*\{([^}]*)\}/) || ['', ''])[1];
const decl = (bloque, nombre) => ((bloque.match(new RegExp(`${nombre.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+);`)) || [])[1] || '').trim();

// ---------------------------------------------------------------- E: la escala, en un solo sitio
const LETRA = { '--t-1': '12px', '--t-2': '14px', '--t-3': '16px', '--t-4': '20px', '--t-5': '28px', '--t-6': '40px' };
const ESPACIO = { '--e-1': '4px', '--e-2': '8px', '--e-3': '12px', '--e-4': '16px', '--e-5': '24px', '--e-6': '32px' };
for (const [k, v] of Object.entries({ ...LETRA, ...ESPACIO })) check(`E1. :root define ${k}: ${v}`, decl(raiz, k) === v, decl(raiz, k));
check('E2. tres redondeos: pequeño 8 px, normal (el del diseño) y redondo',
  decl(raiz, '--r-pequeno') === '8px' && decl(raiz, '--r-normal') === 'var(--la-radio)' && decl(raiz, '--r-redondo') === '999px',
  [decl(raiz, '--r-pequeno'), decl(raiz, '--r-normal'), decl(raiz, '--r-redondo')]);
check('E3. dos sombras: una para menús y otra para ventanas', !!decl(raiz, '--sombra-menu') && !!decl(raiz, '--sombra-ventana')
  && decl(raiz, '--sombra-menu') !== decl(raiz, '--sombra-ventana'));

// Los nombres antiguos siguen existiendo, pero apuntan a la escala.
const ALIAS = {
  '--la-type-caption': 'var(--t-1)', '--la-type-label': 'var(--t-1)', '--la-type-body': 'var(--t-2)',
  '--la-type-section': 'var(--t-3)', '--la-type-title': 'var(--t-4)', '--la-type-display': 'var(--t-5)',
  '--la-space-1': 'var(--e-1)', '--la-space-2': 'var(--e-2)', '--la-space-3': 'var(--e-3)', '--la-space-4': 'var(--e-4)',
  '--la-space-5': 'var(--e-5)', '--la-space-6': 'var(--e-5)', '--la-space-7': 'var(--e-6)',
  '--la-radius-sm': 'var(--r-pequeno)', '--la-radius-md': 'var(--r-normal)', '--la-radius-lg': 'var(--r-normal)',
  '--la-radius-xl': 'var(--r-normal)', '--la-radius-pill': 'var(--r-redondo)',
  '--la-shadow-1': 'var(--sombra-menu)', '--la-shadow-2': 'var(--sombra-ventana)', '--la-ui-shadow': 'var(--sombra-menu)',
  '--la-module-card-shadow': 'none',
};
for (const [k, v] of Object.entries(ALIAS)) {
  const todas = [...cssLimpio.matchAll(new RegExp(`${k.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+);`, 'g'))].map((m) => m[1].trim());
  check(`E4. ${k} → ${v} (y no se redefine con otra medida)`, todas.length >= 1 && todas.every((x) => x === v), todas);
}
check('E5. #root ya no fija el redondeo a 10 px: usa el del diseño', !/html\[data-la-diseno\] #root \{\s*--la-radio:/.test(cssLimpio));

// ---------------------------------------------------------------- C: contador de medidas fuera de escala
const ENLETRA = new Set(['12', '14', '16', '20', '28', '40']);
const ENESPACIO = new Set(['0', '4', '8', '12', '16', '24', '32']);
const pxDe = (v) => [...v.matchAll(/(-?\d+(?:\.\d+)?)px/g)].map((m) => m[1].replace(/^-/, ''));

const letraFuera = [];
// Solo se permite pasar de 40 px como tope de un clamp(): titulares que crecen con la pantalla.
const fueraLetra = (v, n) => !ENLETRA.has(n) && !(/clamp\(/.test(v) && Number(n) > 40);
for (const m of cssLimpio.matchAll(/(?<![-\w])font-size\s*:\s*([^;}]+)/g)) for (const n of pxDe(m[1])) if (fueraLetra(m[1], n)) letraFuera.push(m[1].trim());
for (const m of cssLimpio.matchAll(/(?<![-\w])font\s*:\s*([^;}]+)/g)) for (const n of pxDe(m[1].split('/')[0])) if (fueraLetra(m[1], n)) letraFuera.push(m[1].trim());
check(`C1. la-apariencia.css: 0 tamaños de letra fuera de la escala (hay ${letraFuera.length})`, letraFuera.length === 0, letraFuera.slice(0, 12));

const redondeoFuera = [];
for (const m of cssLimpio.matchAll(/(?<![-\w])border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*([^;}]+)/g)) {
  for (const n of pxDe(m[1])) if (n !== '0') redondeoFuera.push(m[1].trim());
}
check(`C2. la-apariencia.css: 0 redondeos escritos en px (hay ${redondeoFuera.length}); se usan --r-pequeno, --r-normal, --r-redondo, 50 % o 0`, redondeoFuera.length === 0, redondeoFuera.slice(0, 12));

// Sombras: solo las dos de la escala, «none» y los efectos que no son sombras de caja
// (anillo de foco, raya interior, el resplandor de las esferas de Ascua y Órbita).
const sombras = [...cssLimpio.matchAll(/(?<![-\w])box-shadow\s*:\s*([^;}]+)/g)].map((m) => m[1].replace(/\s*!important/, '').trim());
const esEfecto = (s) => /^inset\b/.test(s) || /^0 0 0 /.test(s) || /^0 0 \d+px/.test(s) || /^0 -\d+px/.test(s);
const sombrasSueltas = [...new Set(sombras.filter((s) => !/^var\(--(sombra-menu|sombra-ventana|la-shadow-[12]|la-ui-shadow|la-module-card-shadow)\)$/.test(s) && s !== 'none' && !esEfecto(s)))];
check(`C3. la-apariencia.css: 0 sombras de caja sueltas (hay ${sombrasSueltas.length})`, sombrasSueltas.length === 0, sombrasSueltas);
const efectos = [...new Set(sombras.filter(esEfecto))];
const TOPE_EFECTOS = 10;
check(`C3. efectos de luz y foco ≤ ${TOPE_EFECTOS} (hay ${efectos.length}); no son sombras de caja`, efectos.length <= TOPE_EFECTOS, efectos);

const espacioFuera = [];
for (const m of cssLimpio.matchAll(/(?<![-\w])(?:padding|margin|gap|row-gap|column-gap)(?:-(?:inline|block|top|bottom|left|right))?(?:-(?:start|end))?\s*:\s*([^;}]+)/g)) {
  for (const n of pxDe(m[1])) if (!ENESPACIO.has(n)) espacioFuera.push(m[1].trim());
}
// Quedan, a propósito, las rayas finas de 1 y 2 px (subrayados, ajustes de borde) y los huecos
// que reservan sitio para una barra fija (su alto, no un espacio).
const TOPE_ESPACIO = 37;
check(`C4. la-apariencia.css: espacios fuera de escala ≤ ${TOPE_ESPACIO} (hay ${espacioFuera.length}; antes 209)`, espacioFuera.length <= TOPE_ESPACIO, espacioFuera.slice(0, 15));

for (const [nombre, src] of [['fuente.js', fuente], ['espejo', espejo]]) {
  // La pieza del QR tributario está congelada (la vigila apar4-logo-runtime A12y): no cuenta.
  const todo = src.slice(src.indexOf('var C2 = {'));
  const prog = todo.slice(0, todo.indexOf('function QrVerifactuTicket(')) + todo.slice(todo.indexOf('function AvisoVerifactuTpv('));
  const clases = [...prog.matchAll(/text-\[(\d+(?:\.\d+)?)px\]/g)].map((m) => m[1]).filter((n) => !ENLETRA.has(n));
  check(`C5. ${nombre}: 0 clases text-[Npx] fuera de la escala (hay ${clases.length})`, clases.length === 0, [...new Set(clases)]);
  // Los tamaños de los PDF (jsPDF, en puntos de papel) no cuentan: no son medidas de pantalla.
  const enLinea = [...prog.matchAll(/fontSize:\s*"?(\d+(?:\.\d+)?)(?:px)?"?\s*[,}]/g)]
    .filter((m) => !/autoTable|[sS]tyles:|setFontSize|jsPDF/.test(prog.slice(Math.max(0, m.index - 600), m.index)))
    .map((m) => m[1]).filter((n) => !ENLETRA.has(n));
  check(`C6. ${nombre}: 0 fontSize en línea fuera de la escala (hay ${enLinea.length})`, enLinea.length === 0, [...new Set(enLinea)]);
}

// Las reglas que traducían las clases antiguas siguen para lo que queda, ya con la escala nueva.
check('R1. text-[16px] se queda en 16 px (antes subía a 18)', /:where\([^)]*\.text-\\\[16px\\\][^)]*\)\s*\{\s*font-size:\s*var\(--la-type-section\)/.test(css));

if (fallos) {
  console.log(`\nAP5B_ESCALAS=FAIL (${fallos})`);
  process.exit(1);
}
console.log('\nAP5B_ESCALAS=OK');
