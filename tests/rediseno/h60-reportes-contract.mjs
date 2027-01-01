// Contrato de H-60: la pantalla «Reportes y rotación» rehecha tras la auditoría del 30/11/2026
// (docs/rediseno/auditoria-reportes/AUDITORIA_PANTALLA_REPORTES_2026-11-30.md).
//
// P  funciones puras con el código REAL: estado de rotación, días en palabras, números a la española y nivel de margen.
// R  la pantalla REAL montada con React 18 en jsdom: cifras clave, listas para el móvil y tabla para pantallas anchas, estados con palabras,
//    filtros de rotación con recuento, gasto por proveedor con el mismo periodo (90 días) o todo el histórico, colores del tema en pantalla.
// E  fuente.js y su espejo llevan el mismo bloque; el montaje pasa el ámbito y el agregado de proveedores calcula los 90 días.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/h60-reportes-contract.mjs
//   H60_FUENTE=/ruta/otro/fuente.js ...   (para comprobar que la versión anterior falla)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../helpers/ap3a-formatos-global.mjs'; // 3A: funciones comunes de nombres, dinero, fechas y plurales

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
const fuente = leer(process.env.H60_FUENTE || join(REPO, 'fuente.js'));
const espejo = leer(join(REPO, 'source-recovery/fuente-recuperado.js'));

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}
const bloque = (t, ini, fin) => { const i = t.indexOf(ini), j = t.indexOf(fin); return i >= 0 && j > i ? t.slice(i, j + fin.length) : null; };
const B60 = ['// ==== REPORTES (H-60) ====', '// ==== FIN REPORTES (H-60) ===='];
const B59 = ['// ==== RESULTADOS (H-59) ====', '// ==== FIN RESULTADOS (H-59) ===='];
const bFuente = bloque(fuente, ...B60), bEspejo = bloque(espejo, ...B60), b59 = bloque(fuente, ...B59);

// ---------- E ----------
check('E1 fuente.js lleva el bloque H-60 de Reportes', !!bFuente);
if (!bFuente || !b59) { console.log(`H60_REPORTES_CONTRACT=FAIL (${fallos + (b59 ? 0 : 1)})`); process.exit(1); }
check('E2 el espejo lleva exactamente el mismo bloque', bFuente === bEspejo);
check('E3 hay un único componente Reportes en cada archivo', fuente.split('\nfunction Reportes(').length === 2 && espejo.split('\nfunction Reportes(').length === 2);
for (const [n, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  check(`E4 [${n}] el montaje de Reportes le pasa el local (o «Todos los locales»)`, /Reportes,\n {4}\{\n {6}empresa: empresaDelLocalActivo,\n {6}ambito: localInformeId \?/.test(t));
  check(`E5 [${n}] el gasto por proveedor calcula también los últimos 90 días`, t.includes('if (String(pe2.fecha || "").slice(0, 10) >= hace90) map90[pe2.proveedorId]') && t.includes('total90: map90[proveedorId] || 0'));
}
check('E6 la pantalla ya no usa el emoji de trofeo ni fuerza colores de papel en pantalla', !bFuente.includes('\u{1F3C6}') && !/className: "zona-impresion", style: ESTILO_IMPRESION_CLARO/.test(bFuente));

// ---------- montaje del código real ----------
function extraer(nombre) {
  let i = espejo.indexOf('\nfunction ' + nombre + '(');
  if (i >= 0) { const j = espejo.indexOf('\n}\n', i); return espejo.slice(i + 1, j + 3); }
  i = espejo.indexOf('\nvar ' + nombre + ' = ');
  if (i < 0) return null;
  const re = /\n(?![\s}\])])/g; re.lastIndex = i + 1; const m = re.exec(espejo);
  return espejo.slice(i + 1, m ? m.index + 1 : espejo.length);
}
const icono = (n) => () => React.createElement('svg', { 'data-icono': n, 'aria-hidden': true });
const ICONOS = { FileText: icono('FileText'), Plus: icono('Plus'), Trash2: icono('Trash2'), TriangleAlert: icono('TriangleAlert'), X2: icono('X2') };
const base = ['Card', 'SectionTitle', 'Btn', 'Input', 'Field', 'Modal', 'Empty', 'CampoCategoria', 'C2', 'fmt', 'todayISO', 'aISO', 'CATEGORIAS_GASTO', 'LOGO_PROYECTO', 'ESTILO_IMPRESION_CLARO',
  // INV-18 (23/12/2026): el valor del inventario dice «Sin coste» si falta el coste.
  'costeConocidoINV18', 'textoValorINV18', 'notaSinCosteINV18',
  // APAR-4 (26/12/2026): la cabecera impresa usa el logo para el papel o, sin él, el nombre del negocio.
  'logoParaPapelAPAR4', 'NOMBRE_PROYECTO',
  // AP-5D (01/01/2027): los <style> de las pantallas van en la capa «componentes».
  'enCapa5D'];
const import_react4 = Object.assign({ default: React }, React);
const codigo = base.map((n) => { const t = extraer(n); if (!t) throw new Error('falta ' + n); return t; }).join('\n') + '\n' + b59 + '\n' + bFuente +
  '\nreturn { Reportes, estadoRotacionH60, diasTextoH60, numeroH60, nivelMargenH60 };';
const M = new Function('import_react4', 'window', ...Object.keys(ICONOS), codigo)(import_react4, dom.window, ...Object.values(ICONOS));

// ---------- P ----------
{
  const e = (d) => M.estadoRotacionH60(d).id;
  check('P1 estado de rotación por días de stock (7 / 21 / 90)', e(6.9) === 'seAcaba' && e(7) === 'vigilar' && e(20.9) === 'vigilar' && e(21) === 'bien' && e(90) === 'bien' && e(90.1) === 'sobra' && e(null) === 'sinDatos' && e(undefined) === 'sinDatos');
  check('P2 cada estado se dice con palabras', M.estadoRotacionH60(3).texto === 'se acaba pronto' && M.estadoRotacionH60(200).texto === 'sobra stock' && M.estadoRotacionH60(10).texto === 'vigilar');
  const d = M.diasTextoH60;
  check('P3 los días se escriben en palabras', d(0.5) === 'menos de 1 día' && d(1) === '1 día' && d(12.4) === '12 días' && d(400) === 'más de 1 año' && d(null) === '—', [d(0.5), d(12.4)]);
  const n = M.numeroH60;
  check('P4 números a la española, sin ceros de relleno', n(1234.5) === '1.234,5' && n(2) === '2' && n(0.333) === '0,33' && n(-3) === '−3' && n(1234567) === '1.234.567' && n(62.04, 1) === '62', [n(1234.5), n(0.333)]);
  const m = (p) => M.nivelMargenH60(p).texto;
  check('P5 nivel de margen con palabras (20 / 40)', m(19.9) === 'margen bajo' && m(20) === 'margen medio' && m(40) === 'margen bueno' && m(null) === 'sin dato');
}

// ---------- R ----------
const MARGEN = Array.from({ length: 12 }, (_, i) => ({ id: 'm' + i, nombre: 'Producto ' + (i + 1), unidad: 'uds', unidadesVendidas: 100 - i, ingresos: 1000 - i * 50, beneficio: 600 - i * 40, margenPct: i === 3 ? 12 : 60 }));
const ROTACION = [
  { id: 'r1', nombre: 'Leche', unidad: 'l', stock: 6, consumoDiario: 2, dias: 3, cantSalidas: 40 },
  { id: 'r2', nombre: 'Harina', unidad: 'kg', stock: 30, consumoDiario: 3, dias: 10, cantSalidas: 90 },
  { id: 'r3', nombre: 'Azúcar', unidad: 'kg', stock: 60, consumoDiario: 2, dias: 30, cantSalidas: 60 },
  { id: 'r4', nombre: 'Canela', unidad: 'kg', stock: 20, consumoDiario: 0.1, dias: 200, cantSalidas: 3 },
  { id: 'r5', nombre: 'Vasos', unidad: 'uds', stock: 500, consumoDiario: null, dias: null, cantSalidas: 0 }
];
const PROVEEDORES = [
  { proveedor: { nombre: 'Lácteos Sierra' }, total: 5000, total90: 1200 },
  { proveedor: { nombre: 'Harinas del Sur' }, total: 3000, total90: 2500 },
  { proveedor: { nombre: 'Envases Viejos' }, total: 900, total90: 0 }
];
const SIN_SALIDA = Array.from({ length: 10 }, (_, i) => ({ id: 's' + i, nombre: 'Parado ' + (i + 1), unidad: 'uds', stock: 5 }));
const DESV = [{ productoId: 'r1', nombre: 'Leche', numAjustes: 4, ultimaFecha: '2026-11-20', direccion: 'falta', acumulado: -3, unidad: 'l' }];
async function montar(props) {
  const cont = document.createElement('div');
  document.body.appendChild(cont);
  const raiz = createRoot(cont);
  await act(async () => { raiz.render(React.createElement(M.Reportes, { valorInventario: 4321.5, empresa: { nombre: 'X' }, ambito: 'Local A1', ...props })); });
  const q = (s) => cont.querySelector(s), qa = (s) => [...cont.querySelectorAll(s)];
  const texto = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const boton = (t) => qa('button').find((b) => texto(b) === t || b.getAttribute('aria-label') === t) || null;
  const clic = async (el) => { await act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); };
  return { cont, q, qa, texto, boton, clic, desmontar: () => act(() => raiz.unmount()) };
}
{
  const p = await montar({ margenPorProducto: MARGEN, rotacionPorProducto: ROTACION, gastoPorProveedor: PROVEEDORES, productosSinMovimiento: SIN_SALIDA, patronesDesviacionConteo: DESV });
  const zona = p.q('.zona-impresion');
  check('R1 en pantalla manda el tema; los colores de papel solo en @media print', !(zona.getAttribute('style') || '').includes('--c-bg') && /@media print\{[\s\S]*\.la-reportes-h60 \.zona-impresion\{--c-bg:/.test(p.texto(p.q('.la-reportes-h60 > style'))));
  // Impresión (PDF del usuario del 30/11/2026): mismas reglas que Resultados, y en el papel las listas completas.
  const cssR = p.texto(p.q('.la-reportes-h60 > style'));
  check('I1 al imprimir, el informe no se corta ni deja hueco arriba (reglas comunes de H-59)', cssR.includes('body *:has(.la-reportes-h60){height:auto!important') && cssR.includes('body *:has(.la-reportes-h60)>:not(:has(.la-reportes-h60)):not(.la-reportes-h60){display:none!important}') && cssR.includes('.la-reportes-h60 table.la-tabla-fichas{display:table!important'));
  check('I2 en el papel van tablas con TODOS los productos, no solo los 10 primeros ni el filtro de pantalla', p.qa('[data-tabla-papel="margen"] tbody tr').length === 12 && p.qa('[data-tabla-papel="rotacion"] tbody tr').length === 5 && /solo-papel-h60/.test(p.q('[data-tabla-papel="margen"]').className) && /solo-pantalla-h60/.test(p.q('[data-tabla="margen"]').className) && /solo-pantalla-h60/.test(p.q('[data-lista="margen"]').className));
  check('I3 «Cómo se calcula» también sale en el papel', !/no-imprimir/.test(p.qa('details').find((d) => /Cómo se calcula/.test(d.textContent)).className));
  check('R2 dice el local, el periodo y la hora', /^Local A1 · últimos 90 días · calculado a las \d{2}:\d{2}$/.test(p.texto(p.q('[data-ambito]'))), p.texto(p.q('[data-ambito]')));
  const cifra = (id) => p.texto(p.q(`[data-cifra="${id}"]`));
  const sumaBeneficio = MARGEN.reduce((a, x) => a + x.beneficio, 0);
  check('R3 cifras clave arriba: beneficio, valor del inventario, se acaban pronto y sin salida', sumaBeneficio === 4560 && cifra('beneficio') === '4.560,00 €' && cifra('inventario') === '4.321,50 €' && cifra('seAcaban') === '1' && cifra('sinSalida') === '10', [cifra('beneficio'), cifra('inventario')]);
  check('R4 «Se acaban pronto» se marca en rojo y lo explica con palabras', /var\(--c-red\)/.test(p.q('[data-cifra="seAcaban"]').getAttribute('style')) && /menos de 7 días de stock/.test(p.texto(p.q('[data-cifra="seAcaban"]').parentElement)));
  check('R5 beneficio: lista para el móvil y tabla para pantallas anchas, sin scroll horizontal en móvil', /md:hidden/.test(p.q('[data-lista="margen"]').className) && /hidden md:table/.test(p.q('[data-tabla="margen"]').className) && !p.qa('[style*="overflow-x"]').length);
  check('R6 se ven los 10 primeros y se puede ver el resto', p.qa('[data-lista="margen"] li').length === 10 && !!p.boton('Ver los 12'));
  await p.clic(p.boton('Ver los 12'));
  check('R7 «Ver los 12» los enseña todos', p.qa('[data-lista="margen"] li').length === 12 && p.qa('[data-tabla="margen"] tbody tr').length === 12);
  check('R8 el puesto es texto («1.»), no un emoji', /^1\. Producto 1/.test(p.texto(p.q('[data-lista="margen"] li'))) && !p.cont.innerHTML.includes('\u{1F3C6}'));
  check('R9 el margen bajo se dice con palabras, no solo con color', p.qa('[data-lista="margen"] [data-tono="mal"]').some((el) => p.texto(el) === 'margen bajo'));
  check('R10 en la tabla, las columnas de números van a la derecha', p.qa('[data-tabla="margen"] th').map((th) => th.className.includes('text-right')).join() === 'false,false,true,true,true');
  check('R11 rotación: por defecto «Se acaban pronto», con el recuento en cada filtro', p.q('[data-filtro="seAcaba"]').getAttribute('aria-pressed') === 'true' && p.texto(p.q('[data-filtro="seAcaba"]')) === 'Se acaban pronto (1)' && p.texto(p.q('[data-filtro="todos"]')) === 'Todos (5)' && p.qa('[data-lista="rotacion"] li').length === 1);
  check('R12 cada fila dice cuánto dura y su estado con palabras', /Leche ?3 días/.test(p.texto(p.q('[data-lista="rotacion"] li'))) && /se acaba pronto/.test(p.texto(p.q('[data-lista="rotacion"] li'))) && /Stock 6 l · gasta 2 al día/.test(p.texto(p.q('[data-lista="rotacion"] li'))), p.texto(p.q('[data-lista="rotacion"] li')));
  await p.clic(p.q('[data-filtro="todos"]'));
  const nombres = p.qa('[data-lista="rotacion"] li').map((li) => li.querySelector('span').textContent);
  check('R13 «Todos» ordena de lo que antes se acaba a lo que más dura; sin datos al final', nombres.join() === 'Leche,Harina,Azúcar,Canela,Vasos', nombres);
  // Revisión visual: solo lo urgente lleva color; «bien» va en texto discreto.
  const filaDe = (nombre) => p.qa('[data-lista="rotacion"] li').find((li) => li.querySelector('span').textContent === nombre);
  const diasDe = (nombre) => filaDe(nombre).querySelector('.font-semibold').getAttribute('style');
  check('V1 los días solo van en rojo cuando se acaba; vigilar o sobra no se pintan', /var\(--c-red\)/.test(diasDe('Leche')) && /var\(--c-ink\)/.test(diasDe('Harina')) && /var\(--c-ink\)/.test(diasDe('Canela')), [diasDe('Leche'), diasDe('Harina')]);
  const bien = filaDe('Azúcar').querySelector('[data-tono="bien"]');
  check('V2 «bien» va en texto discreto, sin etiqueta de color', !!bien && !/rounded-full/.test(bien.className) && /var\(--c-ink-soft\)/.test(bien.getAttribute('style')));
  check('V3 las barras de proveedores tienen fondo suave para que se distinga lo lleno', p.qa('[data-lista="proveedores"] [aria-hidden="true"]').every((b) => /var\(--c-accent-soft\)/.test(b.getAttribute('style'))));
  await p.clic(p.q('[data-filtro="sobra"]'));
  check('R14 «Sobra stock» enseña lo que dura más de 90 días', p.qa('[data-lista="rotacion"] li').length === 1 && /Canela/.test(p.texto(p.q('[data-lista="rotacion"] li'))) && /sobra stock/.test(p.texto(p.q('[data-lista="rotacion"] li'))));
  const prov = () => p.qa('[data-lista="proveedores"] > div').map((d) => p.texto(d));
  check('R15 gasto por proveedor: por defecto los mismos 90 días que el resto; sin compras en 90 días no aparece', prov().length === 2 && /^Harinas del Sur ?2\.500,00 € · 68 %$/.test(prov()[0]) && /Pedidos de los últimos 90 días/.test(p.texto(p.q('[data-lista="proveedores"]').parentElement)), prov());
  await p.clic(p.q('[data-periodo-proveedor="todo"]'));
  check('R16 «Todo» enseña el histórico completo', prov().length === 3 && /^Lácteos Sierra ?5\.000,00 €/.test(prov()[0]), prov());
  check('R17 productos sin salida: recuento en el título, 8 a la vista y «Ver los 10»', /Productos sin ninguna salida \(10\)/.test(p.texto(p.cont)) && p.qa('[data-lista="sinSalida"] li').filter((li) => !/\bhidden\b/.test(li.className)).length === 8 && !!p.boton('Ver los 10'));
  check('I5 en el papel las tablas llevan anchos fijos (el nombre no se parte) y los números a la derecha', p.qa('[data-tabla-papel="margen"] col').map((c) => c.style.width).join() === '7%,37%,16%,22%,18%' && p.qa('[data-tabla-papel="rotacion"] col').length === 5 && cssR.includes('table-layout:fixed!important') && cssR.includes('.la-reportes-h60 table.solo-papel-h60 td.text-right,.la-reportes-h60 table.solo-papel-h60 th.text-right{text-align:right!important}') && cssR.includes('.la-reportes-h60 table.solo-pantalla-h60.la-tabla-fichas{display:none!important}'));
  check('I4 en el papel salen los 10 productos parados (los 2 de más solo se ocultan en pantalla)', p.qa('[data-lista="sinSalida"] li').length === 10 && p.qa('[data-lista="sinSalida"] li.hidden').every((li) => /print:flex/.test(li.className)));
  check('R18 desviaciones con palabras («falta 3 l en total») y fecha a la española', /falta 3 l en total/.test(p.texto(p.q('[data-lista="desviaciones"]'))) && /último el 20 nov 2026/.test(p.texto(p.q('[data-lista="desviaciones"]'))), p.texto(p.q('[data-lista="desviaciones"]')));
  const pdf = p.boton('Imprimir o guardar en PDF');
  check('R19 botón «PDF» corto con nombre completo para lectores de pantalla', !!pdf && p.texto(pdf) === 'PDF');
  check('R20 en pantallas grandes: cifras en fila, proveedores y parados lado a lado, ancho máximo', /lg:grid-cols-4/.test(p.q('[data-cifra="beneficio"]').closest('.grid').className) && /lg:grid-cols-2/.test(p.q('[data-lista="proveedores"]').closest('.grid').className) && /max-width: 1120px/.test(p.q('.la-reportes-h60').getAttribute('style')));
  await p.desmontar();
}
{
  const p = await montar({ margenPorProducto: [], rotacionPorProducto: ROTACION.slice(1), gastoPorProveedor: [], productosSinMovimiento: [], patronesDesviacionConteo: [] });
  check('R21 sin ventas lo dice con una frase útil', /Todavía no hay ventas en los últimos 90 días/.test(p.texto(p.cont)));
  check('R22 si nada se acaba pronto, el filtro empieza en «Todos»', p.q('[data-filtro="todos"]').getAttribute('aria-pressed') === 'true' && p.qa('[data-lista="rotacion"] li').length === 4);
  check('R23 sin pedidos y sin parados también lo dice', /Sin pedidos en los últimos 90 días/.test(p.texto(p.cont)) && /Todos los productos han tenido alguna salida/.test(p.texto(p.cont)) && !p.q('[data-lista="desviaciones"]'));
  await p.desmontar();
}

console.log(fallos === 0 ? 'H60_REPORTES_CONTRACT=PASS' : `H60_REPORTES_CONTRACT=FAIL (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);
