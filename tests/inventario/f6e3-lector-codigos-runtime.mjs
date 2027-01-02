// Fase 6, entrega 3: lector de códigos que funciona en iPhone y Android (INV-34).
//
// El problema: el lector solo usaba BarcodeDetector, que Safari (iPhone) y Firefox no tienen. Allí salía
// «hoy solo funciona en Chrome para Android» y había que escribir el código a mano.
//
//   node tests/inventario/f6e3-lector-codigos-runtime.mjs
//
// V  la biblioteca de respaldo (ZXing 0.23.0, Apache-2.0) va en el propio repositorio, fijada por su huella, con su
//    licencia, y sin pedir nada fuera (la política de seguridad solo deja cargar scripts propios).
// Z  la biblioteca REAL lee un EAN-13 y un EAN-8 dibujados por la prueba (con ruido), y no inventa un código
//    en una imagen vacía.
// P  las reglas REALES del programa: dígito de control de EAN-13, EAN-8, UPC-A y UPC-E; hacen falta dos lecturas
//    iguales seguidas; el formato de ZXing se traduce al nombre del navegador.
// E  fuente.js y su copia legible: piezas idénticas; el lector carga ZXing solo cuando el navegador no lee EAN-13
//    por sí mismo; el aviso ya no dice «solo funciona en Chrome para Android»; index.html pide la versión nueva.
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
let fallos = 0;
const check = (n, ok, d = '') => { if (!ok) fallos++; console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${n}${!ok && d !== '' ? ' — ' + (typeof d === 'string' ? d : JSON.stringify(d)) : ''}`); };

// ---------- V ----------
const RUTA_ZX = 'vendor/zxing/zxing-library-0.23.0.min.js';
const HUELLA_ZX = '3ede94153fb0c5b67a12d7adff6decd827c2b22714fdc6faecf27a8f20937ea6';
const hayZX = existsSync(join(REPO, RUTA_ZX));
const bytesZX = hayZX ? readFileSync(join(REPO, RUTA_ZX)) : Buffer.alloc(0);
check('V1 la biblioteca está en el repositorio con la huella de la versión 0.23.0', hayZX && createHash('sha256').update(bytesZX).digest('hex') === HUELLA_ZX);
check('V2 con su licencia Apache-2.0', existsSync(join(REPO, 'vendor/zxing/LICENSE')) && /Apache License\s+Version 2\.0/.test(leer('vendor/zxing/LICENSE')));
const txtZX = bytesZX.toString('utf8');
check('V3 la biblioteca no carga nada de fuera (sin http ni import dinámico de otros sitios)', hayZX && !/importScripts\(|https?:\/\/(?!www\.apache\.org|github\.com|zxing)/.test(txtZX.replace(/"https?:\/\/[^"]*"/g, '""')));

let ZXing = null;
if (hayZX) {
  const silencio = { log() {}, warn() {}, error() {}, info() {}, debug() {} }; // ZXing avisa en la consola de cada lector que no encuentra nada
  const ctx = { console: silencio, Uint8ClampedArray, Int32Array, Uint8Array, Int8Array, Int16Array, Uint16Array, Uint32Array, Float32Array, Float64Array, ArrayBuffer, TextDecoder, TextEncoder, Math, Date, JSON, Error, TypeError, RangeError, Symbol, Map, Set, WeakMap, Promise, Object, Array, String, Number, Boolean, RegExp, parseInt, parseFloat, isNaN, isFinite, setTimeout, clearTimeout };
  ctx.globalThis = ctx; ctx.self = ctx; ctx.window = ctx;
  try { vm.runInNewContext(txtZX, ctx, { timeout: 10000 }); ZXing = ctx.ZXing || null; } catch (e) { check('V4 la biblioteca se carga', false, String(e)); }
}
check('V4 la biblioteca se carga y da lo que usa el programa',
  !!ZXing && ['MultiFormatReader', 'BinaryBitmap', 'HybridBinarizer', 'RGBLuminanceSource', 'HTMLCanvasElementLuminanceSource', 'DecodeHintType', 'BarcodeFormat'].every((k) => typeof ZXing[k] !== 'undefined'));

// ---------- dibujar códigos (EAN-13 y EAN-8) ----------
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = L.map((p) => [...p].map((b) => (b === '0' ? '1' : '0')).reverse().join(''));
const R = L.map((p) => [...p].map((b) => (b === '0' ? '1' : '0')).join(''));
const PARIDAD = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
function modulosEAN13(c) {
  const d = [...c].map(Number); const par = PARIDAD[d[0]];
  let s = '101';
  for (let i = 1; i <= 6; i++) s += (par[i - 1] === 'L' ? L : G)[d[i]];
  s += '01010';
  for (let i = 7; i <= 12; i++) s += R[d[i]];
  return s + '101';
}
function modulosEAN8(c) {
  const d = [...c].map(Number);
  let s = '101';
  for (let i = 0; i < 4; i++) s += L[d[i]];
  s += '01010';
  for (let i = 4; i < 8; i++) s += R[d[i]];
  return s + '101';
}
function imagen(modulos, { px = 3, alto = 80, margen = 12, ruido = 0, semilla = 7 } = {}) {
  const ancho = (modulos.length + margen * 2) * px;
  const lum = new Uint8ClampedArray(ancho * alto);
  let s = semilla; const azar = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    const m = Math.floor(x / px) - margen;
    const negro = m >= 0 && m < modulos.length && modulos[m] === '1';
    const v = (negro ? 30 : 225) + Math.round((azar() - 0.5) * 2 * ruido);
    lum[y * ancho + x] = Math.max(0, Math.min(255, v));
  }
  return { lum, ancho, alto };
}
function leerZX(img) {
  const hints = new Map();
  hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8, ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.UPC_E]);
  hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
  const lector = new ZXing.MultiFormatReader();
  lector.setHints(hints);
  const fuente = new ZXing.RGBLuminanceSource(img.lum, img.ancho, img.alto);
  try {
    const r = lector.decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(fuente)));
    return { texto: r.getText(), formato: r.getBarcodeFormat() };
  } catch { return null; }
}
if (ZXing) {
  const r13 = leerZX(imagen(modulosEAN13('8410000810004'), { ruido: 30 }));
  check('Z1 ZXing lee un EAN-13 dibujado con ruido', r13?.texto === '8410000810004' && r13.formato === ZXing.BarcodeFormat.EAN_13, r13);
  const r8 = leerZX(imagen(modulosEAN8('96385074'), { ruido: 30 }));
  check('Z2 ZXing lee un EAN-8', r8?.texto === '96385074' && r8.formato === ZXing.BarcodeFormat.EAN_8, r8);
  const malo = leerZX(imagen(modulosEAN13('8410000810005'), { ruido: 0 }));
  check('Z4 un EAN-13 dibujado con el dígito de control malo no se lee', malo === null, malo);
  const vacia = leerZX(imagen('', { ruido: 60 }));
  check('Z3 en una imagen sin código no inventa nada', vacia === null, vacia);
}

// ---------- E y P: piezas del programa ----------
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
function extraer(texto, nombre) {
  let i = texto.indexOf('\nfunction ' + nombre + '(');
  if (i < 0) i = texto.indexOf('\nasync function ' + nombre + '(');
  if (i >= 0) { const j = texto.indexOf('\n}\n', i); return texto.slice(i + 1, j + 3); }
  i = texto.indexOf('\nvar ' + nombre + ' = ');
  if (i < 0) return null;
  const re = /\n(?![\s}\])])/g; re.lastIndex = i + 1; const m = re.exec(texto);
  return texto.slice(i + 1, m ? m.index + 1 : texto.length);
}
const PIEZAS = ['RUTA_ZXING_F6E3', 'FORMATOS_LECTOR_F6E3', 'digitoControlGTINF6E3', 'expandirUPCEF6E3', 'codigoValidoF6E3', 'nuevoConfirmadorF6E3',
  'formatoZXingF6E3', 'lectorNativoSirveF6E3', 'cargarZXingF6E3', 'nuevoLectorZXingF6E3', 'decodificarFotogramaF6E3', 'EscanerCodigoBarras'];
const faltan = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas del lector existen y la copia legible es idéntica', faltan.length === 0, faltan.join(', '));
const esc = extraer(fuente, 'EscanerCodigoBarras') || '';
check('E2 el lector usa el del navegador solo si lee EAN-13, y si no carga ZXing', /lectorNativoSirveF6E3\(/.test(esc) && /cargarZXingF6E3\(/.test(esc) && /decodificarFotogramaF6E3\(/.test(esc));
check('E3 cada lectura pasa por el dígito de control y por dos lecturas iguales', /codigoValidoF6E3\(/.test(esc) && /nuevoConfirmadorF6E3\(/.test(esc));
check('E4 el aviso ya no dice que solo funciona en Chrome para Android', !/solo funciona en Chrome para Android/.test(esc) && !/solo funciona en Chrome para Android/.test(fuente));
check('E5 la ruta de la biblioteca es la del repositorio', /var RUTA_ZXING_F6E3 = "\/vendor\/zxing\/zxing-library-0\.23\.0\.min\.js";/.test(fuente));
check('E6 index.html pide la versión f6e3 de fuente.js', /fuente\.js\?v=(f6e3|f4fix)-\d{8}/.test(leer('index.html')), (leer('index.html').match(/fuente\.js\?v=[^"]*/) || [''])[0]);

if (!faltan.length) {
  const scope = {};
  for (const n of ['digitoControlGTINF6E3', 'expandirUPCEF6E3', 'codigoValidoF6E3', 'nuevoConfirmadorF6E3', 'formatoZXingF6E3', 'lectorNativoSirveF6E3']) {
    scope[n] = new Function('scope', `with (scope) { return (${extraer(fuente, n).trim()}); }`)(scope);
  }
  const { codigoValidoF6E3: valido, nuevoConfirmadorF6E3: confirmador, formatoZXingF6E3: formato, lectorNativoSirveF6E3: nativo } = scope;
  check('P1 EAN-13: acepta el bueno y rechaza uno con el último dígito cambiado', valido('8410000810004', 'ean_13') && !valido('8410000810005', 'ean_13'));
  check('P2 EAN-8 y UPC-A', valido('96385074', 'ean_8') && !valido('96385075', 'ean_8') && valido('036000291452', 'upc_a') && !valido('036000291453', 'upc_a'));
  check('P3 UPC-E se comprueba con su forma larga', valido('01234565', 'upc_e') && !valido('01234566', 'upc_e') && valido('04252614', 'upc_e'));
  check('P4 un EAN con letras o con la longitud mala no vale', !valido('84100008100A4', 'ean_13') && !valido('841000081000', 'ean_13'));
  check('P5 Code 128 y QR no llevan dígito de control: valen si traen texto', valido('LOTE-42', 'code_128') && valido('https://x', 'qr_code') && !valido('', 'code_128') && !valido('   ', 'qr_code'));
  check('P6 sin formato, un número de 13 cifras se comprueba como EAN-13', valido('8410000810004') && !valido('8410000810005'));
  const c = confirmador(2);
  check('P7 hacen falta dos lecturas iguales seguidas', c('8410000810004') === null && c('96385074') === null && c('96385074') === '96385074');
  const c2 = confirmador(2);
  check('P8 después de confirmar, vuelve a empezar', c2('A') === null && c2('A') === 'A' && c2('A') === null);
  const FZ = { BarcodeFormat: { EAN_13: 7, EAN_8: 6, UPC_A: 14, UPC_E: 15, CODE_128: 4, CODE_39: 2, QR_CODE: 11 } };
  check('P9 el formato de ZXing se traduce al nombre del navegador', formato(FZ, 7) === 'ean_13' && formato(FZ, 15) === 'upc_e' && formato(FZ, 11) === 'qr_code' && formato(FZ, 99) === '');
  const sinBD = await nativo({});
  const bdSinEan = await nativo({ BarcodeDetector: class { static async getSupportedFormats() { return ['qr_code']; } } });
  const bdConEan = await nativo({ BarcodeDetector: class { static async getSupportedFormats() { return ['qr_code', 'ean_13']; } } });
  const bdRoto = await nativo({ BarcodeDetector: class { static async getSupportedFormats() { throw new Error('x'); } } });
  check('P10 el lector del navegador solo sirve si existe y lee EAN-13', sinBD === false && bdSinEan === false && bdConEan === true && bdRoto === false);
}

console.log(fallos ? `\n${fallos} comprobación(es) fallan` : '\nTodo correcto');
process.exit(fallos ? 1 : 0);
