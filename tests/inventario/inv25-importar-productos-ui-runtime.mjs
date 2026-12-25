// INV-25 (auditoría de Inventario, fase 4, entrega 1): importar y exportar productos.
//
// P  funciones puras con el código REAL: leer CSV (punto y coma o coma, comillas, BOM), números a la
//    española, análisis fila a fila (nuevo, cambio, igual, error), duplicados, límite de 2.000,
//    exportación que se vuelve a importar sin cambios y aplicación con addProducto/updateProducto.
// R  el panel REAL «Importar y exportar productos» montado con React 18 en jsdom: elegir fichero,
//    vista previa, importar y repetir la importación sin duplicar.
// E  fuente.js y su espejo: las funciones son iguales y Productos abre el panel.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/inv25-importar-productos-ui-runtime.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const depsDir = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
if (!depsDir) {
  console.error('CFG6_UI_DEPS no está definido: indica una carpeta con node_modules (react@18.3.1, react-dom@18.3.1 y jsdom).');
  process.exit(2);
}
const require = createRequire(join(resolve(depsDir), 'package.json'));
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'https://preview.test/', pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const act = React.act;

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const fuente = leer(join(REPO, 'fuente.js'));
const espejo = leer(join(REPO, 'source-recovery/fuente-recuperado.js'));

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}
function extraer(texto, nombre) {
  let i = texto.indexOf('\nfunction ' + nombre + '(');
  if (i < 0) i = texto.indexOf('\nasync function ' + nombre + '(');
  if (i >= 0) { const j = texto.indexOf('\n}\n', i); return texto.slice(i + 1, j + 3); }
  i = texto.indexOf('\nvar ' + nombre + ' = ');
  if (i < 0) return null;
  const re = /\n(?![\s}\])])/g; re.lastIndex = i + 1; const m = re.exec(texto);
  return texto.slice(i + 1, m ? m.index + 1 : texto.length);
}
const NUEVAS = ['CABECERAS_INV25', 'normalizarTextoINV25', 'leerCsvINV25', 'numeroImportINV25', 'analizarImportacionINV25',
  'filasExportINV25', 'csvDesdeFilasINV25', 'aplicarImportacionINV25', 'ImportarProductosINV25'];
for (const n of NUEVAS) {
  const f = extraer(fuente, n), e = extraer(espejo, n);
  check(`E0 [${n}] está en fuente.js y es igual en el espejo`, !!f && f === e);
}
if (fallos) { console.log(`\nINV25_UI=FAIL (${fallos})`); process.exit(1); }

// ---------- E ----------
for (const [nombre, t] of [['fuente', fuente], ['espejo', espejo]]) {
  const prod = extraer(t, 'Productos');
  check(`E1 [${nombre}] Productos tiene el botón «Importar / exportar» y monta el panel`,
    prod.includes('" Importar / exportar"') && prod.includes('createElement(ImportarProductosINV25, {'));
  check(`E2 [${nombre}] Gestión pasa el tamaño del catálogo de la empresa`, t.includes('totalCatalogoEmpresa: productos.length'));
}

// ---------- montaje ----------
const base = ['Card', 'Btn', 'Modal', 'C2', 'fmt', 'EQUIVALENCIAS_UNIDAD_INV33', 'unidadCanonicaINV33', 'unidadGuardarINV33', 'mismaUnidadINV33', 'unidadAdmiteDecimalesINV02'];
const import_react4 = Object.assign({ default: React }, React);
const faltan = [...base, ...NUEVAS].filter((n) => !extraer(espejo, n));
if (faltan.length) { console.log('faltan: ' + faltan.join(', ')); process.exit(1); }
const codigo = [...base, ...NUEVAS].map((n) => extraer(espejo, n)).join('\n') +
  `\nreturn { ${NUEVAS.join(', ')} };`;
const stubs = { X2: () => null, todayISO: () => '2026-12-23' };
const M = new Function('import_react4', 'window', ...Object.keys(stubs), codigo)(import_react4, dom.window, ...Object.values(stubs));

// ---------- P ----------
{
  const L = M.leerCsvINV25;
  const a = L('\uFEFFNombre;Coste sin IVA\r\nHarina;1,25\r\n"Sal; fina";"0,40"\r\n\r\n');
  check('P1 CSV con punto y coma, BOM, comillas y líneas vacías', JSON.stringify(a) === JSON.stringify([['Nombre', 'Coste sin IVA'], ['Harina', '1,25'], ['Sal; fina', '0,40']]), a);
  const b = L('Nombre,Coste\nHarina,1.25\n"Pan ""de"" leña",2\n');
  check('P2 CSV con coma y comillas dobles dentro', JSON.stringify(b) === JSON.stringify([['Nombre', 'Coste'], ['Harina', '1.25'], ['Pan "de" leña', '2']]), b);
  const N = M.numeroImportINV25;
  check('P3 números a la española', N('1,5') === 1.5 && N('1.234,56') === 1234.56 && N('12 €') === 12 && N('10%') === 10 && N('1.5') === 1.5 && N('') === null && N('  ') === null && Number.isNaN(N('abc')),
    [N('1,5'), N('1.234,56'), N('12 €'), N('10%'), N('1.5'), N(''), N('abc')]);
  check('P4 nombres comparables sin mayúsculas ni acentos', M.normalizarTextoINV25('  Café  con LECHE ') === 'cafe con leche');
}

const EXIST = [
  { id: 'p1', nombre: 'Harina de trigo', codigo: 'HAR', codigoBarras: '8410000000011', categoria: 'Secos', unidad: 'kg', fraccionable: true, costo: 1.2, ivaCompra: 4, precioVenta: 0, ivaVenta: 10, stockMinimo: 5, activo: true },
  { id: 'p2', nombre: 'Café en grano', codigo: '', codigoBarras: '', categoria: 'Bebidas', unidad: 'kg', fraccionable: true, costo: 14, ivaCompra: 10, ivaVenta: 10, stockMinimo: 2, activo: true },
  { id: 'p3', nombre: 'Tónica', codigo: 'TON', codigoBarras: '', categoria: 'Bebidas', unidad: 'unidad', fraccionable: false, costo: 0.5, ivaCompra: 10, ivaVenta: 10, stockMinimo: 0, activo: false },
];
const CAB = 'Nombre;Código;EAN;Categoría;Unidad;Decimales;Coste sin IVA;IVA compra %;Precio venta con IVA;IVA venta %;Stock mínimo';
{
  const csv = [CAB,
    'Leche entera;LEC;;Lácteos;l;;0,89;4;;10;12', // nuevo, decimales por la unidad
    'HARINA DE TRIGO;;;Secos;kg;sí;1,35;4;;10;5', // cambio de coste (encontrado por nombre)
    'Cafe en grano;;;Bebidas;kg;;14;10;;10;2', // igual
    ';;;;;;;;;;', // vacía: se ignora
    'Azúcar;;;Secos;kg;;-1;10;;10;0', // error: coste negativo
    'Leche entera;;;Lácteos;l;;0,89;4;;10;12', // repetida en el fichero
    'Tónica;;;Bebidas;unidad;;0,5;10;;10;0', // eliminada
    'Sal;;;Secos;unidad;no;0,3;10;;150;0', // IVA fuera de rango
    'Agua;;;Bebidas;botella;;0,2;10;1,5;10;6', // nuevo con precio
  ].join('\n');
  const r = M.analizarImportacionINV25(csv, EXIST, { totalCatalogoEmpresa: 3 });
  const est = r.filas.map((f) => `${f.fila}:${f.estado}`).join(' ');
  check('A1 cada fila con su estado y su número de fila del fichero', r.ok && est === '2:nuevo 3:cambio 4:igual 6:error 7:error 8:error 9:error 10:nuevo', est);
  check('A2 resumen', JSON.stringify(r.resumen) === JSON.stringify({ nuevos: 2, cambios: 1, iguales: 1, errores: 4 }), r.resumen);
  const f = (n) => r.filas.find((x) => x.fila === n);
  check('A3 nuevo: decimales por la unidad, coste y mínimo con coma', f(2).datos.fraccionable === true && f(2).datos.precisionCantidad === 3 && f(2).datos.costo === 0.89 && f(2).datos.stockMinimo === 12 && f(2).datos.codigo === 'LEC' && f(2).datos.unidad === 'litro', f(2).datos);
  check('A4 cambio: encontrado por nombre, solo cambia lo distinto', f(3).id === 'p1' && JSON.stringify(f(3).datos) === JSON.stringify({ costo: 1.35 }) && f(3).cambios.join() === 'Coste sin IVA: 1,20 → 1,35', f(3));
  check('A5 errores con palabras', /Coste sin IVA no puede ser negativo/.test(f(6).error) && /Repetida: ya está en la fila 2/.test(f(7).error)
    && /eliminado/.test(f(8).error) && /IVA venta % tiene que estar entre 0 y 100/.test(f(9).error), [f(6).error, f(7).error, f(8).error, f(9).error]);
  check('A6 nuevo sin decimales y con precio de venta', f(10).datos.fraccionable === false && f(10).datos.precisionCantidad === 0 && f(10).datos.precioVenta === 1.5, f(10).datos);
}
{
  const r = M.analizarImportacionINV25([CAB, 'Harina otra marca;;8410000000011;;kg;;1,2;4;;10;5'].join('\n'), EXIST);
  check('A7 el EAN manda sobre el nombre: mismo producto, que se renombra', r.filas[0].estado === 'cambio' && r.filas[0].id === 'p1'
    && JSON.stringify(r.filas[0].datos) === JSON.stringify({ nombre: 'Harina otra marca' }), r.filas[0]);
  const choque = M.analizarImportacionINV25([CAB, 'Café en grano;;8410000000011;;kg;;1,2;4;;10;5'].join('\n'), EXIST);
  check('A7b EAN de un producto y nombre de otro: error', choque.filas[0].estado === 'error' && /EAN es de «Harina de trigo»/.test(choque.filas[0].error), choque.filas[0]);
  const u = M.analizarImportacionINV25([CAB, 'Harina de trigo;;;Secos;unidad;no;1,2;4;;10;5'].join('\n'), EXIST);
  check('A8 la unidad y los decimales de un producto que existe no se cambian aquí', u.filas[0].estado === 'igual' && /usa Editar/.test(u.filas[0].avisos.join(' ')), u.filas[0]);
  const s = M.analizarImportacionINV25('Nombre;Stock;Color\nPan;5;rojo\n', []);
  check('A9 la columna Stock no se importa y se avisa de columnas desconocidas', s.ok && s.filas[0].datos.stock === undefined
    && s.avisos.some((x) => /Stock no se importa/.test(x)) && s.avisos.some((x) => /Color/.test(x)), s.avisos);
  const sin = M.analizarImportacionINV25('Producto2;Coste\nPan;1\n', []);
  check('A10 sin columna Nombre: error claro', !sin.ok && /Nombre/.test(sin.error), sin.error);
  const lim = M.analizarImportacionINV25('Nombre\nA\nB\nC\n', [], { totalCatalogoEmpresa: 1999 });
  check('A11 no pasa del límite de 2.000 productos de la empresa', !lim.ok && /2\.000/.test(lim.error), lim.error);
  const vacio = M.analizarImportacionINV25('', []);
  check('A12 fichero vacío', !vacio.ok && /vacío/.test(vacio.error), vacio.error);
}
{
  const filas = M.filasExportINV25(EXIST);
  check('X1 la exportación lleva las mismas columnas que la plantilla y solo productos activos', JSON.stringify(filas[0]) === JSON.stringify(M.CABECERAS_INV25) && filas.length === 3, filas);
  check('X2 la fila exportada usa coma decimal y «Sí/No»', JSON.stringify(filas[1]) === JSON.stringify(['Harina de trigo', 'HAR', '8410000000011', 'Secos', 'kg', 'Sí', '1,2', '4', '', '10', '5']), filas[1]);
  const csv = M.csvDesdeFilasINV25([['a;b', 'c"d', 'e'], ['1', '', '2']]);
  check('X3 CSV con BOM, punto y coma y comillas', csv === '\uFEFF"a;b";"c""d";e\r\n1;;2\r\n', JSON.stringify(csv));
  const vuelta = M.analizarImportacionINV25(M.csvDesdeFilasINV25(filas), EXIST);
  check('X4 exportar y volver a importar no cambia nada', vuelta.ok && vuelta.resumen.iguales === 2 && vuelta.resumen.nuevos === 0 && vuelta.resumen.cambios === 0 && vuelta.resumen.errores === 0, vuelta.resumen);
}
{
  const hechos = [];
  const r = M.analizarImportacionINV25([CAB, 'Leche entera;;;Lácteos;l;;0,89;4;;10;12', 'Harina de trigo;;;Secos;kg;;1,35;4;;10;5', 'Vino;;;;unidad;;x;;;;'].join('\n'), EXIST);
  const res = M.aplicarImportacionINV25(r, {
    addProducto: (d) => { hechos.push(['alta', d.nombre]); return { id: 'n1', ...d }; },
    updateProducto: (id, d) => { hechos.push(['cambio', id, d]); return id === 'p1' ? { ok: false, error: 'Producto fuera del local activo.' } : { ok: true }; },
  });
  check('Y1 aplica altas y cambios, y no toca las filas con error', JSON.stringify(hechos) === JSON.stringify([['alta', 'Leche entera'], ['cambio', 'p1', { costo: 1.35 }]]), hechos);
  check('Y2 devuelve lo hecho y lo que falló, con su fila', res.creados === 1 && res.actualizados === 0 && res.fallidos.length === 1 && res.fallidos[0].fila === 3 && /fuera del local/.test(res.fallidos[0].error), res);
}

{
  const filas300 = [CAB, ...Array.from({ length: 300 }, (_, i) => `Artículo ñandú ${i + 1};A${i + 1};;Categoría ${i % 7};${i % 2 ? 'kg' : 'unidad'};;${(i + 1) / 4};10;;10;1`)];
  const t0 = Date.now();
  const r = M.analizarImportacionINV25(filas300.join('\r\n'), EXIST, { totalCatalogoEmpresa: 3 });
  let n = 0;
  const res = M.aplicarImportacionINV25(r, { addProducto: (d) => ({ id: 'z' + (n++), ...d }), updateProducto: () => ({ ok: true }) });
  const ms = Date.now() - t0;
  check('V1 300 filas con acentos y coma decimal: 300 nuevos en menos de 2 s', r.ok && r.resumen.nuevos === 300 && res.creados === 300 && ms < 2000
    && r.filas[0].nombre === 'Artículo ñandú 1' && r.filas[1].datos.costo === 0.5 && r.filas[1].datos.fraccionable === true, { ms, resumen: r.resumen });
}

// ---------- R ----------
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
function textoDe(el) { return el.textContent.replace(/\s+/g, ' '); }
const boton = (cont, t) => [...cont.querySelectorAll('button')].find((b) => b.textContent.trim() === t);
{
  let catalogo = EXIST.map((p) => ({ ...p }));
  const descargas = [];
  const props = () => ({
    productos: catalogo, totalCatalogoEmpresa: catalogo.length, onCerrar: () => {},
    addProducto: (d) => { const n = { id: 'n' + catalogo.length, activo: true, ...d }; catalogo = [...catalogo, n]; return n; },
    updateProducto: (id, d) => { catalogo = catalogo.map((p) => p.id === id ? { ...p, ...d } : p); return { ok: true }; },
    descargar: (nombre, contenido) => descargas.push({ nombre, contenido }),
  });
  const cont = document.createElement('div'); document.body.appendChild(cont);
  const root = createRoot(cont);
  await act(async () => { root.render(React.createElement(M.ImportarProductosINV25, props())); });
  check('R1 el panel explica qué columnas lee y que el stock no se importa', /Nombre/.test(textoDe(cont)) && /stock no se importa/i.test(textoDe(cont)) && !!cont.querySelector('input[type=file]'), textoDe(cont).slice(0, 300));
  await act(async () => { boton(cont, 'Descargar plantilla').click(); });
  await act(async () => { boton(cont, 'Exportar CSV').click(); });
  check('R2 descarga la plantilla y la exportación', descargas.length === 2 && descargas[0].nombre === 'plantilla-productos.csv' && descargas[0].contenido.startsWith('\uFEFFNombre;Código;EAN')
    && descargas[1].nombre === 'productos-2026-12-23.csv' && descargas[1].contenido.includes('Harina de trigo'), descargas.map((d) => d.nombre));
  const fichero = [CAB, 'Leche entera;;;Lácteos;l;;0,89;4;;10;12', 'Harina de trigo;;;Secos;kg;;1,35;4;;10;5', 'Azúcar;;;Secos;kg;;-1;10;;10;0'].join('\n');
  const input = cont.querySelector('input[type=file]');
  Object.defineProperty(input, 'files', { value: [{ name: 'mis-productos.csv', text: async () => fichero }], configurable: true });
  await act(async () => { input.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
  await esperar(); await esperar();
  const t = textoDe(cont);
  check('R3 vista previa con el resumen y el error de su fila', /1 nuevo/.test(t) && /1 cambio/.test(t) && /1 con error/.test(t) && /Fila 4/.test(t) && /no puede ser negativo/.test(t), t.slice(0, 600));
  const imp = boton(cont, 'Importar 2 productos');
  check('R4 el botón dice cuántos se van a importar', !!imp);
  await act(async () => { imp.click(); });
  await esperar();
  const t2 = textoDe(cont);
  check('R5 tras importar: resultado claro y el catálogo cambia', /1 creado/.test(t2) && /1 actualizado/.test(t2) && catalogo.length === 4 && catalogo.find((p) => p.id === 'p1').costo === 1.35, t2.slice(0, 400));
  await act(async () => { root.render(React.createElement(M.ImportarProductosINV25, props())); });
  await act(async () => { boton(cont, 'Importar otro fichero').click(); });
  const input2 = cont.querySelector('input[type=file]');
  Object.defineProperty(input2, 'files', { value: [{ name: 'mis-productos.csv', text: async () => fichero }], configurable: true });
  await act(async () => { input2.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
  await esperar(); await esperar();
  const t3 = textoDe(cont);
  check('R6 repetir el mismo fichero no duplica: 0 nuevos, 2 sin cambios', /0 nuevos/.test(t3) && /2 sin cambios/.test(t3) && !boton(cont, 'Importar 0 productos') && catalogo.length === 4, t3.slice(0, 400));
  await act(async () => { root.unmount(); });
}

console.log(`\nINV25_UI=${fallos ? 'FAIL (' + fallos + ')' : 'PASS'}`);
process.exit(fallos ? 1 : 0);
