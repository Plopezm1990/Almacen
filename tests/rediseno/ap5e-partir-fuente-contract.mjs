// AP-5E (plan de mejora de la apariencia, fase 5, entrega E): partir fuente.js.
//
// Hallazgo (docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md):
//  AP-91  fuente.js pesaba 7,25 MB (1,48 MB comprimido) y la entrada esperaba a descargarlo entero.
//         Con 4G y un móvil normal la entrada tardaba 2,7 s. Arreglo pedido: separar lo pesado
//         (PDF, hojas de cálculo) para cargarlo al usarlo, y que la app instalada arranque sin red.
// Prueba del plan: «Entrada lista antes de 2 s con 4G. La app instalada arranca sin red».
//
// Qué comprueba esta prueba (sin navegador):
//  S · las librerías de PDF (jsPDF, autoTable, html2canvas, canvg…) y de Excel (SheetJS) ya no van en
//      fuente.js ni en el espejo; van en fuente-documentos.js, que se pide con import() al usarlas.
//  C · las tres funciones que las usan (PDF del conteo, Excel de Respaldos, Excel del Libro de IVA)
//      esperan a cargarDocumentos5E() antes de usarlas, y se precarga en un rato libre.
//  W · sw.js guarda una copia de los archivos de la app para arrancar sin red, sin tocar Supabase.
//  P · el build publica fuente-documentos.js y _headers no lo deja cacheado sin revisar.
//
//   node tests/rediseno/ap5e-partir-fuente-contract.mjs
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
const hayDocs = existsSync(join(REPO, 'fuente-documentos.js'));
const docs = hayDocs ? leer('fuente-documentos.js') : '';
const sw = leer('sw.js');
const build = leer('.github/scripts/build-netlify-publish.mjs');
const headers = leer('_headers');
const index = leer('index.html');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 600)) : ''}`);
}
// Trozo de una función: desde su cabecera hasta la siguiente función del mismo nivel.
const trozo = (t, desde, hasta) => { const i = t.indexOf(desde); if (i < 0) return ''; const j = t.indexOf(hasta, i + desde.length); return t.slice(i, j < 0 ? i + 6000 : j); };

const LIBRERIAS = ['jspdf', 'jspdf-autotable', 'xlsx', 'html2canvas', 'canvg', 'dompurify', 'pako', 'fflate', 'fast-png', 'iobuffer', 'svg-pathdata', 'stackblur-canvas', 'rgbcolor', 'core-js'];
const marca = (lib) => new RegExp(`^// node_modules/${lib.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`, 'm');

/* ------------------------------------------------------------------ S · separar */
check('S1 fuente.js ya no lleva las librerías de PDF ni de Excel', LIBRERIAS.every((l) => !marca(l).test(fuente)),
  LIBRERIAS.filter((l) => marca(l).test(fuente)));
check('S2 fuente-documentos.js existe y lleva jsPDF, autoTable y SheetJS', hayDocs && ['jspdf', 'jspdf-autotable', 'xlsx'].every((l) => marca(l).test(docs)));
check('S3 fuente-documentos.js exporta solo lo que usa la app (jsPDF, autoTable, utils, writeFileSync)',
  /\nexport \{ E as jsPDF, autoTable, utils, writeFileSync \};\n$/.test(docs));
check('S4 fuente-documentos.js no importa nada de la app ni de Supabase', hayDocs && !/^import /m.test(docs) && !/supabase/i.test(docs.slice(0, 2000)));
const bytes = Buffer.byteLength(fuente);
const gz = gzipSync(fuente, { level: 9 }).length;
check(`S5 fuente.js pesa menos de 4,5 MB (ahora ${(bytes / 1e6).toFixed(2)} MB; antes 7,34 MB)`, bytes < 4_500_000);
check(`S6 fuente.js comprimido pesa menos de 0,95 MB (ahora ${(gz / 1e6).toFixed(2)} MB; antes 1,49 MB)`, gz < 950_000);
check('S7 el espejo ya no importa jsPDF, autoTable ni xlsx al arrancar',
  !/^import \{ jsPDF as E \} from "jspdf";/m.test(espejo) && !/^import autoTable from "jspdf-autotable";/m.test(espejo) && !/^import \* as XLSX from "xlsx";/m.test(espejo));
check('S8 fuente.js lleva React, React-DOM y scheduler de producción (18.3.1), no los de desarrollo',
  !/^\/\/ node_modules\/(react|react-dom|scheduler)\/cjs\/[a-z-]+\.development\.js$/m.test(fuente)
  && /^\/\/ node_modules\/react\/cjs\/react\.production\.min\.js$/m.test(fuente)
  && /^\/\/ node_modules\/react-dom\/cjs\/react-dom\.production\.min\.js$/m.test(fuente)
  && /^\/\/ node_modules\/scheduler\/cjs\/scheduler\.production\.min\.js$/m.test(fuente)
  && /"18\.3\.1"/.test(fuente) && !/Download the React DevTools/.test(fuente));
check('S9 la entrada de React-DOM usa el camino de producción (createRoot directo)',
  /exports\.createRoot = m4\.createRoot;/.test(trozo(fuente, '"node_modules/react-dom/client.js"', '\n});\n')) && !/usingClientEntryPoint = true/.test(trozo(fuente, '"node_modules/react-dom/client.js"', '\n});\n')));

/* ------------------------------------------------------------------ C · cargar al usar */
for (const [nombre, t] of [['fuente', fuente], ['espejo', espejo]]) {
  const cargador = trozo(t, 'function cargarDocumentos5E()', '\n}\n');
  check(`C1 [${nombre}] cargarDocumentos5E() pide fuente-documentos.js con versión y guarda la promesa`,
    /import\("\.\/fuente-documentos\.js\?v=ap5e-\d{8}"\)/.test(cargador) && /promesaDocumentos5E/.test(cargador));
  check(`C2 [${nombre}] si falla la descarga se puede volver a intentar (la promesa se olvida)`,
    /\.catch\(\(error\) => \{\s*promesaDocumentos5E = null;\s*throw error;/.test(cargador));
  check(`C3 [${nombre}] al cargar rellena los nombres que usa la app`,
    /E = modulo\.jsPDF;/.test(cargador) && /autoTable = modulo\.autoTable;/.test(cargador) && /utils2 = utils = modulo\.utils;/.test(cargador)
    && /writeFileSync2 = writeFileSync = modulo\.writeFileSync;/.test(cargador));
  const pdf = trozo(t, 'function generarPdfConteo(', '\n}\n');
  check(`C4 [${nombre}] el PDF del conteo espera a las librerías`, /^async function generarPdfConteo\(/m.test(t) && /await cargarDocumentos5E\(\);/.test(pdf.slice(0, 400)));
  const compartir = trozo(t, 'async function compartirPdfWhatsApp()', '\n  }\n');
  check(`C5 [${nombre}] «Compartir PDF» espera al PDF antes de compartirlo`, /= await generarPdfConteo\(/.test(compartir) && !/= generarPdfConteo\(/.test(compartir));
  check(`C6 [${nombre}] ninguna llamada a generarPdfConteo se queda sin await`,
    (t.match(/generarPdfConteo\(/g) || []).length - 1 === (t.match(/await generarPdfConteo\(/g) || []).length);
  const excel = trozo(t, 'function exportarExcelGeneral()', '\n  }\n');
  check(`C7 [${nombre}] el Excel de Respaldos espera a las librerías`, /async function exportarExcelGeneral\(\)/.test(t) && /await cargarDocumentos5E\(\);/.test(excel.slice(0, 200)));
  const iva = trozo(t, 'function exportarExcel()', '\n  }\n');
  check(`C8 [${nombre}] el Excel del Libro de IVA espera a las librerías`, /async function exportarExcel\(\)/.test(t) && /await cargarDocumentos5E\(\);/.test(iva.slice(0, 200)));
  check(`C9 [${nombre}] si no se pueden cargar, se avisa en lenguaje claro en los tres sitios`,
    /const AVISO_DOCUMENTOS_5E = "No se pudo preparar el archivo\. Revisa la conexi(ó|\\xF3)n y vuelve a intentarlo\.";/.test(t)
    && (t.match(/catch \(error\) \{\s*avisarDocumentos5E\(\);\s*return;/g) || []).length === 3);
  check(`C10 [${nombre}] se precarga en un rato libre después de arrancar, no antes`,
    /function precargarDocumentos5E\(\)/.test(t) && /requestIdleCallback/.test(trozo(t, 'function precargarDocumentos5E()', '\n}\n')));
}

for (const [nombre, t] of [['fuente', fuente], ['espejo', espejo]]) {
  // Las pruebas de pantalla montan el espejo con new Function y pasan E, autoTable y XLSX como parámetros
  // (sustitutos de las librerías). Las variables del cargador no pueden chocar con ellos.
  const i = t.indexOf('// AP-5E (AP-91): las librerías de PDF');
  const j = t.indexOf('function cargarDocumentos5E()', i);
  let compila = false; let detalle = '';
  try { new Function('E', 'autoTable', 'utils', 'writeFileSync', 'XLSX', t.slice(i, j)); compila = i >= 0 && j > i; } catch (e) { detalle = e.message; }
  check(`C11 [${nombre}] las variables del cargador admiten los sustitutos de las pruebas (var sin valor inicial)`, compila, detalle);
}

/* ------------------------------------------------------------------ W · sin red */
check('W1 sw.js atiende las peticiones (fetch) y ya no dice que no gestiona caché', /addEventListener\("fetch"/.test(sw) && !/No gestiona caché/.test(sw));
check('W2 sw.js no toca otras webs (Supabase incluido): solo el mismo origen y GET',
  /url\.origin !== self\.location\.origin/.test(sw) && /peticion\.method !== "GET"/.test(sw));
check('W3 sw.js: al navegar, primero la red y, sin red, la copia guardada de la página', /peticion\.mode === "navigate"/.test(sw) && /redPrimero/.test(sw));
check('W4 sw.js: los archivos con versión (?v=) salen de la copia guardada', /url\.searchParams\.has\("v"\)/.test(sw) && /copiaPrimero/.test(sw));
check('W5 sw.js: al instalar guarda la página de entrada y borra copias de versiones viejas',
  /addEventListener\("install"/.test(sw) && /addEventListener\("activate"/.test(sw) && /caches\.delete/.test(sw));
check('W6 sw.js sigue recibiendo avisos (push y notificationclick)', /addEventListener\("push"/.test(sw) && /addEventListener\("notificationclick"/.test(sw));
check('W7 sw.js no guarda respuestas con error ni de otras webs', /respuesta\.ok/.test(sw) && /respuesta\.type === "basic"/.test(sw));
for (const [nombre, t] of [['fuente', fuente], ['espejo', espejo]]) {
  check(`W8 [${nombre}] el programa registra sw.js al arrancar, no solo en la pantalla de avisos`, /function registrarTrabajadorSinRed5E\(\)/.test(t)
    && /navigator\.serviceWorker\.register\("\/sw\.js"\)/.test(trozo(t, 'function registrarTrabajadorSinRed5E()', '\n}\n')));
}

for (const [nombre, t] of [['fuente', fuente], ['espejo', espejo]]) {
  const f = trozo(t, 'function registrarTrabajadorSinRed5E()', '\n}\n');
  check(`W9 [${nombre}] cuando el trabajador ya manda, la página le pasa los archivos que cargó (primera visita)`,
    /navigator\.serviceWorker\.ready/.test(f) && /performance\.getEntriesByType\("resource"\)/.test(f)
    && /postMessage\(\{ tipo: "guardar-archivos-5e", urls/.test(f) && /location\.origin/.test(f));
}

/* ------------------------------------------------------------------ P · publicar */
check('P1 el build exige fuente-documentos.js', /'fuente-documentos\.js',/.test(build));
check('P2 _headers: fuente-documentos.js se revisa siempre (no-cache)', /\/fuente-documentos\.js\n  Cache-Control: no-cache, must-revalidate/.test(headers));
check('P3 index.html pide la versión ap5e del programa', /fuente\.js\?v=(ap5e|qaf|q18|q19|q22|q23|q24|q31|f6e1|f6e2|f6e3|f4fix)-\d{8}/.test(index));

console.log(fallos ? `\n${fallos} comprobaciones fallan` : '\nTodo correcto');
process.exit(fallos ? 1 : 0);
