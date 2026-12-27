/**
 * Foto del producto en la pantalla (auditoría de Productos, sección 4, 22/12/2026).
 *
 *   node tests/rediseno/producto-fotos-ui-contract.mjs
 *
 * Qué se fija (en fuente.js y en su copia de recuperación):
 *   1. rutaFotoProductoS4 construye <empresa>/<local>/<producto>.jpg con un nombre de archivo que
 *      cumple la regla del servidor (letras, números, punto, guion y guion bajo).
 *   2. La foto se reduce antes de subirla (lado mayor 800 px, JPEG, ≤ 300 KB) y se sube al espacio
 *      «productos-fotos», reemplazando la anterior; se ve con un enlace firmado temporal.
 *   3. «Editar producto» empieza con el bloque «Foto» (Añadir / Cambiar / Quitar foto), que guarda
 *      al momento con updateProducto (fotoRuta y fotoVersion).
 *   4. La lista enseña una miniatura junto al nombre cuando el producto tiene foto.
 *   5. GestionAlmacen pasa a Productos las acciones con la empresa y el local activos.
 *   6. El botón del producto en el TPV (VentaRapida) enseña una miniatura de 40 px si tiene foto.
 *   7. Las etiquetas enseñan la foto (56 px) y la cargan sin esperar, para que salga al imprimir.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const bundle = await readFile('fuente.js', 'utf8');
const recuperado = await readFile('source-recovery/fuente-recuperado.js', 'utf8');

let fallos = 0;
function caso(nombre, fn) {
  try { fn(); console.log(`[OK]   ${nombre}`); }
  catch (e) { fallos++; console.log(`[FAIL] ${nombre} — ${String(e && e.message).slice(0, 200)}`); }
}
const extraer = (src, firma) => {
  const ini = src.indexOf(firma);
  if (ini < 0) return null;
  return src.slice(ini, src.indexOf('\n}\n', ini) + 2);
};

caso('1. la ruta cumple la regla del servidor', () => {
  const codigo = extraer(bundle, 'function rutaFotoProductoS4(');
  assert.ok(codigo, 'falta rutaFotoProductoS4');
  const ruta = vm.runInNewContext(`(${codigo})`);
  const regla = /^[^/]+\/[^/]+\/[A-Za-z0-9._-]+\.(jpg|webp)$/;
  assert.equal(ruta('QA-EMP-A', 'QA-A2', 'QA-CAT-A2-AGUA'), 'QA-EMP-A/QA-A2/QA-CAT-A2-AGUA.jpg');
  const rara = ruta('E1', 'L1', 'id con espacios/y barra');
  assert.match(rara, regla, rara);
  assert.equal(rara.split('/').length, 3);
  assert.equal(ruta('', 'L1', 'p1'), null);
  assert.equal(ruta('E1', null, 'p1'), null);
  assert.equal(ruta('E1', 'L1', ''), null);
});

for (const [nombre, src] of [['fuente.js', bundle], ['fuente-recuperado.js', recuperado]]) {
  caso(`2. ${nombre}: reduce, sube y firma`, () => {
    const reducir = extraer(src, 'async function reducirFotoS4(');
    assert.ok(reducir, 'falta reducirFotoS4');
    assert.match(reducir, /lado = 800/);
    assert.match(reducir, /maxBytes = 300 \* 1024/);
    assert.match(reducir, /"image\/jpeg"/);
    const subir = extraer(src, 'async function subirFotoProductoS4(');
    assert.ok(subir, 'falta subirFotoProductoS4');
    assert.match(subir, /storage\.from\(FOTOS_ESPACIO_S4\)\.upload\(ruta, foto, \{ upsert: true, contentType: "image\/jpeg"/);
    assert.match(src, /const FOTOS_ESPACIO_S4 = "productos-fotos";/);
    const url = extraer(src, 'async function urlFotoProductoS4(');
    assert.ok(url && /createSignedUrl\(ruta, 3600\)/.test(url), 'falta el enlace firmado');
    const quitar = extraer(src, 'async function quitarFotoProductoS4(');
    assert.ok(quitar && /\.remove\(\[ruta\]\)/.test(quitar), 'falta quitar');
  });

  // INV-22 (fase 5, entrega 4): la foto pasa a su propia sección plegable, la primera tras los datos básicos.
  caso(`3. ${nombre}: sección «Foto» al principio de las secciones de «Editar producto»`, () => {
    assert.match(src, /function FotoProductoS4\(/);
    for (const t of ['"A\\xF1adir foto"', '"Cambiar foto"', '"Quitar foto"']) assert.ok(src.includes(t), `falta ${t}`);
    const i = src.indexOf('title: "Editar producto"');
    const iFoto = src.indexOf('createElement(FotoProductoS4,', i);
    const iSeccionFoto = src.indexOf('id: "f5e4-editar-foto", titulo: "Foto"', i);
    const iIdent = src.indexOf('titulo: "Identificaci\\xF3n"', i);
    assert.ok(i > 0 && iSeccionFoto > i && iSeccionFoto < iFoto && iFoto < iIdent, 'la sección Foto va antes de «Identificación» y contiene la foto');
    assert.match(src.slice(iFoto, iFoto + 400), /onCambio: \(datos\) => updateProducto\(editFor, datos\)/);
    const comp = extraer(src, 'function FotoProductoS4(');
    assert.match(comp, /fotoRuta: r22\.ruta, fotoVersion: r22\.version/);
    assert.match(comp, /fotoRuta: null, fotoVersion: null/);
  });

  caso(`4. ${nombre}: miniatura en la lista`, () => {
    assert.match(src, /function MiniaturaFotoS4\(/);
    assert.match(src, /p22\.fotoRuta && \/\* @__PURE__ \*\/ import_react4\.default\.createElement\(MiniaturaFotoS4, \{ ruta: p22\.fotoRuta, version: p22\.fotoVersion, nombre: p22\.nombre \}\), p22\.nombre,/);
  });

  caso(`6. ${nombre}: el botón del producto en el TPV lleva la miniatura`, () => {
    const i = src.indexOf('onClick: () => agregar(p22),');
    assert.ok(i > 0, 'falta el botón del TPV');
    const boton = src.slice(i, i + 1400);
    assert.match(boton, /p22\.fotoRuta \? \/\* @__PURE__ \*\/ import_react4\.default\.createElement\("div", \{ className: "flex items-center gap-2 mb-1", "data-tpv-foto": "1" \}, \/\* @__PURE__ \*\/ import_react4\.default\.createElement\(MiniaturaFotoS4, \{ ruta: p22\.fotoRuta, version: p22\.fotoVersion, nombre: p22\.nombre, tam: 40 \}\)/);
    assert.ok(boton.includes('"text-[12.5px] font-medium leading-tight mb-1" }, p22.nombre)'), 'sin foto el nombre sigue igual');
  });

  caso(`7. ${nombre}: la etiqueta lleva la foto, cargada sin esperar (para imprimir)`, () => {
    assert.match(src, /function MiniaturaFotoS4\(\{ ruta, version, nombre, tam = 32, carga = "lazy" \}\)/);
    assert.match(src, /loading: carga, style: caja/);
    // AP-4E (AP-84): la etiqueta tiene tres tamaños; la foto sale en 7×4 y 10×6 y crece con la etiqueta.
    const i = src.indexOf('"font-semibold leading-tight mb-1", style: { fontSize: Math.max(12, Math.round(13 * escalaAP4E)) } }, v22.producto.nombre)');
    assert.ok(i > 0, 'falta la etiqueta');
    const antes = src.slice(i - 500, i);
    assert.match(antes, /tamanoAP4E\.id !== "5x3" && v22\.producto\.fotoRuta && \/\* @__PURE__ \*\/ import_react4\.default\.createElement\("div", \{ className: "mb-1", "data-etiqueta-foto": "1" \}, \/\* @__PURE__ \*\/ import_react4\.default\.createElement\(MiniaturaFotoS4, \{ ruta: v22\.producto\.fotoRuta, version: v22\.producto\.fotoVersion, nombre: v22\.producto\.nombre, tam: Math\.round\(56 \* escalaAP4E\), carga: "eager" \}\)\), \/\* @__PURE__ \*\/ import_react4\.default\.createElement\("div", \{ className: $/);
  });

  caso(`5. ${nombre}: GestionAlmacen pasa las acciones con empresa y local`, () => {
    assert.match(src, /function Productos\(\{[^)]*fotosProducto = null(?:, configurarCantidadesProducto = null)?(?:, totalCatalogoEmpresa = null)?(?:, avisoCatalogoINV16 = null)?(?:, fusionarProductos = null)? \}\)/);
    assert.match(src, /fotosProducto: empresaDelLocalActivo\?\.id && localActivoId \? \{/);
    assert.match(src, /subir: \(productoId, archivo\) => subirFotoProductoS4\(empresaDelLocalActivo\.id, localActivoId, productoId, archivo\)/);
  });
}

if (fallos) { console.log(`PRODUCTO_FOTOS_UI=FAIL (${fallos})`); process.exit(1); }
console.log('PRODUCTO_FOTOS_UI=PASS');
