// AP-5A (plan de mejora de la apariencia, fase 5, entrega A): colores y letra propios.
//
// Hallazgos (docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md):
//  AP-86  Colores escritos a mano en las pantallas (Saldo de almacén, Reconciliación, avisos rojos,
//         botones de filtro elegidos). No cambiaban con la empresa ni con el modo oscuro.
//         Ahora usan los colores del tema (C2.*). Un contador impide añadir más.
//  AP-87  IBM Plex Sans y Mono se pedían a Google en cada arranque. Ahora van con el programa
//         (recursos-orbita/), como Inter y Source Serif 4. La política de seguridad ya no deja
//         cargar estilos ni letras de Google.
// Prueba del plan: «Contador de colores a mano que no puede subir. Arrancar sin Google y ver la
// misma letra» (lo segundo se mira en Chromium, ver el doc 31).
//
//   node tests/rediseno/ap5a-colores-letra-contract.mjs
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
const index = leer('index.html');
const css = leer('la-apariencia.css');
const headers = leer('_headers');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 600)) : ''}`);
}

// ---------------------------------------------------------------- AP-87: la letra va con el programa
check('L1. index.html ya no pide letras a Google', !/fonts\.(googleapis|gstatic)\.com/.test(index));
for (const [nombre, src] of [['fuente.js', fuente], ['espejo', espejo]]) {
  check(`L1. ${nombre}: sin @import de Google Fonts`, !/fonts\.(googleapis|gstatic)\.com/.test(src));
}
const LETRAS = [
  ['IBM Plex Sans', 400, 'recursos-orbita/ibm-plex-sans-latin-400.woff2'],
  ['IBM Plex Sans', 500, 'recursos-orbita/ibm-plex-sans-latin-500.woff2'],
  ['IBM Plex Sans', 600, 'recursos-orbita/ibm-plex-sans-latin-600.woff2'],
  ['IBM Plex Sans', 700, 'recursos-orbita/ibm-plex-sans-latin-700.woff2'],
  ['IBM Plex Mono', 500, 'recursos-orbita/ibm-plex-mono-latin-500.woff2'],
  ['IBM Plex Mono', 600, 'recursos-orbita/ibm-plex-mono-latin-600.woff2'],
];
const caras = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
for (const [familia, peso, archivo] of LETRAS) {
  const cara = caras.find((c) => c.includes(`"${familia}"`) && new RegExp(`font-weight:\\s*${peso}\\s*;`).test(c));
  check(`L2. @font-face «${familia}» ${peso} en la-apariencia.css`, !!cara && cara.includes(`url("${archivo}")`) && /font-display:\s*swap/.test(cara), cara || 'no está');
  const ruta = join(REPO, archivo);
  const ok = existsSync(ruta) && readFileSync(ruta).subarray(0, 4).toString('latin1') === 'wOF2';
  check(`L3. ${archivo} existe y es woff2`, ok);
}
check('L3. licencia OFL de IBM Plex junto a las letras', existsSync(join(REPO, 'recursos-orbita/ibm-plex-OFL.txt'))
  && /SIL Open Font License/.test(readFileSync(join(REPO, 'recursos-orbita/ibm-plex-OFL.txt'), 'utf8')));
const csp = (headers.match(/Content-Security-Policy:[^\n]*/) || [''])[0];
check('L4. la política de seguridad ya no abre estilos ni letras de Google', csp !== '' && !/fonts\.(googleapis|gstatic)\.com/.test(csp), csp);
check("L4. style-src y font-src siguen con 'self'", /style-src 'self' 'unsafe-inline';/.test(csp) && /font-src 'self' data:;/.test(csp), csp);

// ---------------------------------------------------------------- AP-86: colores del tema
// «Colores escritos a mano»: #rgb o #rrggbb en la parte del programa (desde `var C2 = {`),
// sin contar los de reserva dentro de var(--…, #…) ni los comentarios.
function parteDelPrograma(src) {
  const i = src.indexOf('var C2 = {');
  return i < 0 ? '' : src.slice(i);
}
function sinComentarios(s) {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}
function coloresAMano(s) {
  const limpio = sinComentarios(s).replace(/var\(--[\w-]+,\s*#[0-9a-fA-F]{3,6}\)/g, '');
  return limpio.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || [];
}
function cuerpoDe(src, firma) {
  const i = src.indexOf(firma);
  if (i < 0) return '';
  const j = src.indexOf('\nfunction ', i + firma.length);
  return src.slice(i, j < 0 ? undefined : j);
}
// Antes de la 5A había 262 (185 después). Lo que queda es: papel e impresión (blanco y grises a propósito),
// la paleta de colores de categoría que elige el negocio, la entrada y las pantallas de error
// (salen antes de saber la empresa) y la barra lateral antigua, que el CSS ya pinta.
const TOPE_COLORES_A_MANO = 185;
for (const [nombre, src] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const prog = parteDelPrograma(src);
  check(`C0. ${nombre}: se encuentra la parte del programa`, prog.length > 100000);
  const n = coloresAMano(prog).length;
  check(`C1. ${nombre}: colores a mano ≤ ${TOPE_COLORES_A_MANO} (hay ${n}). Si sube, usa C2.* o un var(--c-…)`, n <= TOPE_COLORES_A_MANO, n);

  const saldo = cuerpoDe(src, 'function SaldoAlmacen(');
  check(`C2. ${nombre}: Saldo de almacén sin colores a mano`, saldo.length > 1000 && coloresAMano(saldo).length === 0, coloresAMano(saldo));
  const recon = cuerpoDe(src, 'function DiagnosticoStock(');
  check(`C2. ${nombre}: Reconciliación sin colores a mano`, recon.length > 1000 && coloresAMano(recon).length === 0, coloresAMano(recon));

  check(`C3. ${nombre}: sin rojo suave fijo (#FCE8E6): se usa C2.redSoft`, !/#FCE8E6/i.test(prog));
  check(`C3. ${nombre}: sin verde, ámbar y rojo de Tailwind fijos`, !/#(16a34a|d97706|dc2626)\b/i.test(sinComentarios(prog)));
  check(`C4. ${nombre}: los filtros elegidos usan el par acento/texto sobre acento`, !/\?\s*"#fff"\s*:\s*C2\.inkSoft/.test(prog)
    && !/\?\s*C2\.accent\s*:\s*C2\.surface/.test(prog), (prog.match(/.{60}\?\s*C2\.accent\s*:\s*C2\.surface.{40}/) || [''])[0]);
  check(`C5. ${nombre}: C2 tiene onChrome para el texto sobre la barra fija`, /chrome:\s*"#123B2D",\s*\n(?:\s*\/\/.*\n)*\s*onChrome:\s*"#FFFFFF"/.test(prog));
  check(`C5. ${nombre}: cabeceras «libro de almacén» con C2.onChrome`, !/background:\s*C2\.chrome,\s*color:\s*"#fff"/.test(prog)
    && !/color:\s*"#fff",\s*background:\s*C2\.chrome/.test(prog));
  check(`C6. ${nombre}: los contadores rojos usan el relleno rojo y su texto`, !/background:\s*C2\.red,\s*color:\s*"#fff"/.test(prog));
  check(`C7. ${nombre}: filas alternas y vacías con colores del tema`, !/C2\.bg\s*:\s*"#fff"/.test(prog) && !/#F0F4F1/i.test(prog));
}

if (fallos) {
  console.log(`\nAP5A_COLORES_LETRA=FAIL (${fallos})`);
  process.exit(1);
}
console.log('\nAP5A_COLORES_LETRA=OK');
