// Contrato de H-59: la pantalla «Resultados» rehecha tras la auditoría del 30/11/2026
// (docs/rediseno/auditoria-resultados/AUDITORIA_PANTALLA_RESULTADOS_2026-11-30.md).
//
// P  funciones puras con el código REAL: prorrateo por mes natural, periodo anterior, fechas e importes a la española, accesos de periodo
//    y texto de la variación.
// R  la pantalla REAL montada con React 18 en jsdom, con fecha fija (30/11/2026 12:00): orden (resultado neto arriba), local y hora,
//    comparación en texto, fechas al revés bloqueadas, estado sin ventas con salida, borrar gasto con «Deshacer», errores del formulario.
// E  fuente.js y su espejo source-recovery/fuente-recuperado.js llevan el mismo bloque y el montaje pasa el ámbito.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/h59-resultados-contract.mjs
//   H59_FUENTE=/ruta/otro/fuente.js ...   (para comprobar que la versión anterior falla)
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
const fuente = leer(process.env.H59_FUENTE || join(REPO, 'fuente.js'));
const espejo = leer(join(REPO, 'source-recovery/fuente-recuperado.js'));

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}
const MARCA_INI = '// ==== RESULTADOS (H-59) ====';
const MARCA_FIN = '// ==== FIN RESULTADOS (H-59) ====';
const bloque = (t) => { const i = t.indexOf(MARCA_INI), j = t.indexOf(MARCA_FIN); return i >= 0 && j > i ? t.slice(i, j + MARCA_FIN.length) : null; };

// ---------- E: fuente y espejo ----------
const bFuente = bloque(fuente), bEspejo = bloque(espejo);
check('E1 fuente.js lleva el bloque H-59 de Resultados', !!bFuente);
if (!bFuente) { console.log(`H59_RESULTADOS_CONTRACT=FAIL (${fallos})`); process.exit(1); }
check('E2 el espejo source-recovery/fuente-recuperado.js lleva exactamente el mismo bloque', bFuente === bEspejo);
check('E3 hay un único componente Resultados en cada archivo', fuente.split('\nfunction Resultados(').length === 2 && espejo.split('\nfunction Resultados(').length === 2);
for (const [n, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  check(`E4 [${n}] el montaje de Resultados le pasa el local (o «Todos los locales»)`, t.includes('ambito: localInformeId ? ((locales.find((l22) => l22.id === localInformeId) || {}).nombre || "Local activo") : "Todos los locales",'));
}

// ---------- montaje del código real, resolviendo sus dependencias del espejo legible ----------
function extraer(nombre) {
  let i = espejo.indexOf('\nfunction ' + nombre + '(');
  if (i >= 0) { const j = espejo.indexOf('\n}\n', i); return espejo.slice(i + 1, j + 3); }
  i = espejo.indexOf('\nvar ' + nombre + ' = ');
  if (i < 0) return null;
  const re = /\n(?![\s}\])])/g;
  re.lastIndex = i + 1;
  const m = re.exec(espejo);
  return espejo.slice(i + 1, m ? m.index + 1 : espejo.length);
}
const AHORA = new Date(2026, 10, 30, 12, 0, 0).getTime();
class FechaFija extends Date {
  constructor(...a) { if (a.length) super(...a); else super(AHORA); }
  static now() { return AHORA; }
}
const icono = (n) => () => React.createElement('svg', { 'data-icono': n, 'aria-hidden': true });
const ICONOS = { FileText: icono('FileText'), Plus: icono('Plus'), Trash2: icono('Trash2'), TriangleAlert: icono('TriangleAlert'), X2: icono('X2') };
const base = ['esMovimientoNuevo', 'MOTIVOS_MERMA_ANTIGUOS', 'precioNeto', 'ivaDe', 'Card', 'SectionTitle', 'Btn', 'Input', 'Field', 'Modal', 'Empty', 'CampoCategoria', 'C2', 'fmt', 'todayISO', 'aISO', 'esSalida', 'esVenta', 'esMerma', 'esCorreccionVentaPM09', 'costoUnitarioHistoricoVentaPM09', 'margenDe', 'CATEGORIAS_GASTO', 'LOGO_PROYECTO', 'ESTILO_IMPRESION_CLARO'];
const extras = new Set();
const import_react4 = Object.assign({ default: React }, React);
function fabricar() {
  const partes = [...base, ...extras].map((n) => { const t = extraer(n); if (!t) throw new Error('no se encuentra en el espejo: ' + n); return t; });
  const codigo = partes.join('\n') + '\n' + bFuente + '\nreturn { Resultados, calcularResultadosPeriodoH59, prorrateoMesesH59, periodoAnteriorH59, fechaLargaH59, eurH59, rangoPresetH59, variacionH59, cssImpresionResultadosH59, cssImpresionInformeH59, abrirDesplegablesH59 };';
  return new Function('import_react4', 'window', 'Date', ...Object.keys(ICONOS), codigo)(import_react4, dom.window, FechaFija, ...Object.values(ICONOS));
}
let M = fabricar();

// ---------- P: funciones puras ----------
{
  const { prorrateoMesesH59: pr, periodoAnteriorH59: pa, fechaLargaH59: fl, eurH59: eur, rangoPresetH59: rp, variacionH59: va } = M;
  check('P1 un mes natural completo cuenta UNA cuota (30, 31 y 28 días)', pr('2026-11-01', '2026-11-30') === 1 && pr('2026-12-01', '2026-12-31') === 1 && pr('2026-02-01', '2026-02-28') === 1);
  check('P2 medio noviembre cuenta media cuota; un tramo entre dos meses suma la parte de cada uno', pr('2026-11-01', '2026-11-15') === 0.5 && Math.abs(pr('2026-10-15', '2026-11-14') - (17 / 31 + 14 / 30)) < 1e-12);
  check('P3 un año completo cuenta 12 cuotas; fechas al revés o inválidas cuentan 0', Math.abs(pr('2026-01-01', '2026-12-31') - 12) < 1e-9 && pr('2026-11-30', '2026-11-01') === 0 && pr('2026-02-30', '2026-03-01') === 0);
  const eq = (r, d, h) => r && r.desde === d && r.hasta === h;
  check('P4 un mes completo se compara con el mes anterior completo', eq(pa('2026-11-01', '2026-11-30'), '2026-10-01', '2026-10-31') && eq(pa('2026-03-01', '2026-03-31'), '2026-02-01', '2026-02-28') && eq(pa('2026-01-01', '2026-01-31'), '2025-12-01', '2025-12-31'));
  check('P5 un mes en curso se compara con el mismo tramo del mes anterior', eq(pa('2026-11-01', '2026-11-26'), '2026-10-01', '2026-10-26') && eq(pa('2026-03-01', '2026-03-30'), '2026-02-01', '2026-02-28'));
  check('P6 el año en curso se compara con el mismo tramo del año anterior; otro tramo, con los mismos días justo antes',
    eq(pa('2026-01-01', '2026-11-26'), '2025-01-01', '2025-11-26') && eq(pa('2026-11-10', '2026-11-16'), '2026-11-03', '2026-11-09'));
  check('P7 fechas a la española', fl('2026-11-01', '2026-11-30') === '1–30 nov 2026' && fl('2026-10-28', '2026-11-03') === '28 oct – 3 nov 2026' && fl('2025-12-28', '2026-01-03') === '28 dic 2025 – 3 ene 2026' && fl('2026-11-30', '2026-11-30') === '30 nov 2026' && fl('2026-10-01', '2026-10-31', false) === '1–31 oct', [fl('2026-11-01', '2026-11-30'), fl('2026-10-28', '2026-11-03')]);
  check('P8 importes a la española, con punto de miles siempre y el euro detrás', eur(1234.5) === '1.234,50 €' && eur(-1050.1) === '−1.050,10 €' && eur(0) === '0,00 €' && eur(1234567.891) === '1.234.567,89 €' && eur(-0.001) === '0,00 €', [eur(1234.5), eur(-1050.1)]);
  check('P9 accesos de periodo con hoy jueves 26/11/2026', eq(rp('hoy', '2026-11-26'), '2026-11-26', '2026-11-26') && eq(rp('semana', '2026-11-26'), '2026-11-23', '2026-11-26') && eq(rp('mes', '2026-11-26'), '2026-11-01', '2026-11-26') && eq(rp('mesAnterior', '2026-11-26'), '2026-10-01', '2026-10-31') && eq(rp('anio', '2026-11-26'), '2026-01-01', '2026-11-26') && eq(rp('mesAnterior', '2026-01-15'), '2025-12-01', '2025-12-31'));
  const v1 = va(110, 100, '1–31 oct', true), v2 = va(90, 100, '1–31 oct', false), v3 = va(0, 0, 'x'), v4 = va(5, 0, 'x'), v5 = va(80, 100, 'x', true);
  check('P10 la variación se dice con signo y palabras; «mejor» depende de la cifra (subir gastos es malo)',
    v1.texto === '+10 % vs. 1–31 oct' && v1.tono === 'bien' && v2.texto === '−10 % vs. 1–31 oct' && v2.tono === 'bien' && v5.tono === 'mal' && v3.texto === 'igual que x' && v4.texto === 'sin dato en x', [v1, v2, v3, v4]);
  // Visto en el Deploy Preview #236 con datos de QA: «−8937 %» y «+7555 %» no dicen nada. Pasado el 200 % o con cambio de signo, euros.
  const g1 = va(103496.93, 1351.29, '1–31 oct', false), g2 = va(-103396.24, 1170.0, '1–31 oct', true), g3 = va(300, 100, 'x', true), g4 = va(-50, -40, 'x', true);
  check('P11 con una variación de más del 200 % o un cambio de signo se da la diferencia en euros, no un porcentaje absurdo',
    g1.texto === '+102.145,64 € vs. 1–31 oct' && g1.tono === 'mal' && g2.texto === '−104.566,24 € vs. 1–31 oct' && g2.tono === 'mal' && g3.texto === '+200 % vs. x' && g4.texto === '−25 % vs. x' && g4.tono === 'mal', [g1, g2, g3, g4]);
  const css = M.cssImpresionResultadosH59();
  check('P12 los colores claros de papel solo se aplican al imprimir', /^@media print\{/.test(css) && /\.la-resultados-h59 \.zona-impresion\{--c-bg:#F6F6F5;[^}]*background:#FFFFFF/.test(css), css.slice(0, 160));
  // PDF del usuario (30/11/2026): hueco en blanco arriba e informe cortado en la primera hoja por la regla global de impresión de tickets.
  check('P13 al imprimir, los contenedores del informe crecen y dejan de recortar', css.includes('html:has(.la-resultados-h59),body:has(.la-resultados-h59),#root:has(.la-resultados-h59),body *:has(.la-resultados-h59){height:auto!important;min-height:0!important;max-height:none!important;overflow:visible!important;position:static!important'));
  check('P13b al imprimir, los contenedores pasan a bloque (sin la fila vacía de 150 px de la carcasa, visto en el PDF del móvil del #238)', css.includes('transform:none!important;display:block!important;grid-row:auto!important;grid-column:auto!important;'));
  check('P14 al imprimir, lo que no es el informe sale del flujo (sin hueco arriba)', css.includes('body *:has(.la-resultados-h59)>:not(:has(.la-resultados-h59)):not(.la-resultados-h59){display:none!important}') && css.includes('.la-resultados-h59>:not(.zona-impresion){display:none!important}'));
  check('P15 al imprimir, tarjetas planas y tablas como tablas (no fichas)', /\.la-resultados-h59 \.la-ui-card,html\[data-la-diseno\] #root \.la-resultados-h59 \.zona-impresion \.la-ui-card\{box-shadow:none!important/.test(css) && css.includes('.la-resultados-h59 table.la-tabla-fichas{display:table!important') && css.includes('.la-resultados-h59 td::before{content:none!important}'));
  {
    const raiz = dom.window.document.createElement('div');
    raiz.innerHTML = '<details><summary>a</summary>x</details><details open><summary>b</summary>y</details>';
    const [d1, d2] = raiz.querySelectorAll('details');
    const restaurar = M.abrirDesplegablesH59(raiz);
    const abiertos = d1.open && d2.open;
    restaurar();
    check('P16 al imprimir se despliega lo plegado y al terminar vuelve como estaba', abiertos && !d1.open && d2.open && typeof M.abrirDesplegablesH59(null) === 'function');
  }
}

// ---------- R: la pantalla montada ----------
const venta = (fecha, cant, precio, coste, extra = {}) => ({ id: `v-${fecha}-${cant}-${precio}`, tipo: 'salida', motivo: 'Venta', productoId: 'P1', fecha, cantidad: -cant, ingresoUnitario: precio, costoUnitario: coste, ...extra });
const PRODUCTOS = [{ id: 'P1', nombre: 'Churros', precioVenta: 3, costo: 1, iva: 10 }];
const GASTOS = [{ id: 'g1', concepto: 'Alquiler', importe: 1000, categoria: 'Local' }, { id: 'g2', concepto: 'Luz', importe: 200, categoria: 'Suministros' }];
function Banco({ movimientos, gastosIniciales = GASTOS, registro }) {
  const [gastos, setGastos] = React.useState(gastosIniciales);
  registro.gastos = gastos;
  return React.createElement(M.Resultados, {
    movimientos, productos: PRODUCTOS, productoPorId: (id) => PRODUCTOS.find((p) => p.id === id), gastosGenerales: gastos, empleados: [],
    empresa: { nombre: 'CHOCOLOYOS S.L' }, ambito: 'San Ginés',
    addGasto: (g) => { registro.altas.push(g); setGastos((l) => [...l, { ...g, id: 'n' + registro.altas.length }]); },
    deleteGasto: (id) => { registro.bajas.push(id); setGastos((l) => l.filter((x) => x.id !== id)); }
  });
}
async function montar(props) {
  const registro = { altas: [], bajas: [], gastos: null };
  const cont = document.createElement('div');
  document.body.appendChild(cont);
  const raiz = createRoot(cont);
  for (let intento = 0; intento < 40; intento++) {
    try {
      await act(async () => { raiz.render(React.createElement(Banco, { ...props, registro })); });
      break;
    } catch (e) {
      const m = /^(\w+) is not defined$/.exec(String(e && e.message));
      if (!m || extras.has(m[1])) throw e;
      extras.add(m[1]);
      M = fabricar();
    }
  }
  const q = (s) => cont.querySelector(s);
  const texto = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const boton = (t) => [...cont.querySelectorAll('button'), ...document.querySelectorAll('[role="dialog"] button')].find((b) => texto(b) === t || b.getAttribute('aria-label') === t) || null;
  const clic = async (el) => { await act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); };
  const escribir = async (el, v) => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    await act(async () => { setter.call(el, v); el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
  };
  return { cont, q, texto, boton, clic, escribir, registro, desmontar: () => act(() => raiz.unmount()) };
}

dom.window.localStorage.clear();
const MOVS = [venta('2026-11-10', 1000, 3, 1), venta('2026-11-20', 500, 3, 1), venta('2026-10-12', 1000, 3, 1)];
{
  const p = await montar({ movimientos: MOVS });
  const html = p.cont.innerHTML;
  const posResultado = html.indexOf('data-cifra="resultado"'), posIngresos = html.indexOf('data-cifra="ingresos"'), posDonde = html.indexOf('Dónde se va el dinero');
  check('R1 el resultado neto es la primera cifra, antes de ingresos y del desglose', posResultado > 0 && posResultado < posIngresos && posIngresos < posDonde, { posResultado, posIngresos, posDonde });
  check('R2 dice de qué local son los datos y a qué hora se calcularon', p.texto(p.q('[data-ambito]')) === 'San Ginés · calculado a las 12:00', p.texto(p.q('[data-ambito]')));
  check('R3 «Este mes» por defecto, con el periodo escrito a la española', p.texto(p.q('[data-periodo]')) === '1–30 nov 2026 (hasta hoy)' && p.boton('Este mes')?.getAttribute('aria-pressed') === 'true', p.texto(p.q('[data-periodo]')));
  // noviembre: 1500 uds × 3 € = 4500; coste 1500; gastos fijos 1200 (mes completo); resultado 1800
  check('R4 importes a la española y gastos fijos de un mes completo = una cuota', p.texto(p.q('[data-cifra="ingresos"]')) === '4.500,00 €' && p.texto(p.q('[data-cifra="gastos"]')) === '1.200,00 €' && p.texto(p.q('[data-cifra="resultado"]')) === '1.800,00 €',
    [p.texto(p.q('[data-cifra="ingresos"]')), p.texto(p.q('[data-cifra="gastos"]')), p.texto(p.q('[data-cifra="resultado"]'))]);
  // AP-4A (AP-39): delante va «▲» o «▼» (escondida al lector de pantalla); el texto con signo no cambia.
  check('R5 la comparación con octubre se dice en texto, con signo', p.texto(p.q('[data-variacion="ingresos"]')) === '▲ +50 % vs. 1–31 oct' && p.texto(p.q('[data-variacion="gastos"]')) === 'igual que 1–31 oct', [p.texto(p.q('[data-variacion="ingresos"]')), p.texto(p.q('[data-variacion="gastos"]'))]);
  check('R6 punto de equilibrio en palabras de negocio', /Ya cubres los gastos de este periodo|Te faltan .* de ventas/.test(p.texto(p.q('[data-equilibrio]'))), p.texto(p.q('[data-equilibrio]')));
  check('R7 «Cómo se calcula» explica la fórmula con los importes', /Ingresos 4\.500,00 € − coste de lo vendido 1\.500,00 € − gastos 1\.200,00 €/.test(p.texto(p.q('details'))), p.texto(p.q('details')));
  // Arreglos visuales tras ver el Deploy Preview #236 en tema oscuro.
  const zona = p.q('.zona-impresion');
  check('V1 en pantalla la zona del informe sigue el tema (no fuerza colores claros de papel)', !!zona && !/--c-bg/.test(zona.getAttribute('style') || '') && !/background/.test(zona.getAttribute('style') || ''), zona && zona.getAttribute('style'));
  check('V2 los colores claros quedan en una regla @media print de la propia pantalla', /@media print\{[\s\S]*\.la-resultados-h59 \.zona-impresion\{--c-bg:/.test(p.texto(p.q('.la-resultados-h59 > style'))));
  check('V2b en el papel no se repite el periodo: la línea de pantalla no se imprime y la cabecera impresa dice periodo, «hasta hoy» y hora', /no-imprimir/.test(p.q('[data-periodo]').className) && /1–30 nov 2026 \(hasta hoy\) · generado el 30 nov 2026 a las 12:00/.test(p.texto(p.q('.zona-impresion'))));
  const estiloCifra = (id) => p.q(`[data-cifra="${id}"]`).getAttribute('style') || '';
  const claseCifra = (id) => p.q(`[data-cifra="${id}"]`).className;
  // la-apariencia.css fija con !important las clases text-[19..28px] al tamaño de título del tema: las cifras usan clases propias.
  check('V3 las cifras no se parten: sin salto de línea, números de ancho fijo y tamaño propio (no las clases que el tema fija con !important)', ['resultado', 'ingresos', 'margen', 'gastos', 'perdidas'].every((id) => /white-space: nowrap/.test(estiloCifra(id)) && /tabular-nums/.test(estiloCifra(id)) && /la-cifra(-principal)?-h59/.test(claseCifra(id)) && !/text-\[(19|20|22|24|26|28)px\]/.test(claseCifra(id)) && !/\bmono\b/.test(claseCifra(id))), claseCifra('gastos'));
  check('V3b el tamaño se ajusta al ancho de la tarjeta y a la longitud de la cifra, con respaldo fijo', /\.la-cifra-h59\{font-size:18px[\s\S]*@supports \(font-size:1cqi\)\{\.la-resultados-h59 \.la-cifra-h59\{font-size:clamp\(14px,calc\(165cqi \/ var\(--h59-largo,15\)\),26px\)/.test(p.texto(p.q('.la-resultados-h59 > style'))));
  const largoGrid = p.q('[data-cifra="ingresos"]').closest('.grid').style.getPropertyValue('--h59-largo');
  check('V3c las cuatro tarjetas comparten tamaño según la cifra más larga que enseñan', largoGrid === String('4.500,00 €'.length), largoGrid);
  check('V4 cada tarjeta de cifra es contenedor de su propio ancho', /container-type: inline-size/.test(p.q('[data-cifra="gastos"]').parentElement.getAttribute('style') || ''), p.q('[data-cifra="gastos"]').parentElement.getAttribute('style'));
  check('V5 punto de equilibrio con los colores del tema y barra visible', !/#C9D8D0|#9CB6A9|rgba\(255, ?255, ?255/.test(p.q('[data-equilibrio]').parentElement.innerHTML) && /var\(--c-accent\)/.test(p.q('[data-barra-equilibrio]').getAttribute('style')) && /var\(--c-accent-soft\)/.test(p.q('[role="progressbar"]').getAttribute('style')) && /% cubierto/.test(p.texto(p.q('[data-equilibrio]').parentElement)));
  check('V6 bajo el margen se dice «de margen»', /3\.000,00 € de margen/.test(p.texto(p.q('[data-cifra="margen"]').parentElement)), p.texto(p.q('[data-cifra="margen"]').parentElement));
  const filaGastos = p.q('[data-gastos-fijos]');
  check('V7 la fila de gastos fijos va dentro de su tarjeta, se apila si no cabe y el botón no se parte', !!filaGastos && /flex-wrap/.test(filaGastos.className) && /la-ui-card/.test(filaGastos.parentElement.className) && /whitespace-nowrap/.test(filaGastos.querySelector('button').className));
  const pdf = p.boton('Imprimir o guardar en PDF');
  check('V8 el botón de imprimir es corto («PDF») y conserva el nombre completo para lectores de pantalla', !!pdf && p.texto(pdf) === 'PDF');
  check('V9 en pantallas grandes: cuatro cifras en fila, desglose y equilibrio lado a lado, ancho máximo', /lg:grid-cols-4/.test(p.q('[data-cifra="ingresos"]').closest('.grid').className) && /lg:grid-cols-2/.test(p.q('[data-equilibrio]').closest('.grid').className) && /max-width: 1120px/.test(p.q('.la-resultados-h59').getAttribute('style')));

  await p.clic(p.boton('Mes anterior'));
  check('R8 «Mes anterior» cambia el periodo y se recuerda para la próxima vez', p.texto(p.q('[data-periodo]')) === '1–31 oct 2026' && dom.window.localStorage.getItem('la_resultados_periodo_v1') === 'mesAnterior' && p.texto(p.q('[data-cifra="ingresos"]')) === '3.000,00 €');

  await p.clic(p.boton('Otras fechas'));
  const [desde, hasta] = p.cont.querySelectorAll('input[type="date"]');
  check('R9 «Otras fechas» muestra Desde y Hasta', !!desde && !!hasta);
  await p.escribir(desde, '2026-11-20');
  await p.escribir(hasta, '2026-11-10');
  const alerta = p.q('[role="alert"]');
  check('R10 con la fecha final antes que la inicial avisa junto a las fechas y NO enseña cifras', /La fecha final no puede ser anterior a la inicial/.test(p.texto(alerta)) && !p.q('[data-cifra]') && desde.getAttribute('aria-describedby') === 'resultados-error-fechas');
  await p.escribir(hasta, '2026-11-25');
  check('R11 al corregir la fecha vuelven las cifras', !p.q('[role="alert"]') && !!p.q('[data-cifra="resultado"]'));
  await p.desmontar();
}
dom.window.localStorage.clear();
{
  const p = await montar({ movimientos: [venta('2026-10-12', 1000, 3, 1)] });
  check('R12 sin ventas en el periodo lo dice con una frase y ofrece ver el mes anterior', /Aún no hay ventas en este periodo/.test(p.texto(p.cont)) && !!p.boton('Ver mes anterior'));
  await p.clic(p.boton('Ver mes anterior'));
  check('R13 «Ver mes anterior» lleva a octubre y la frase desaparece', p.texto(p.q('[data-periodo]')) === '1–31 oct 2026' && !/Aún no hay ventas en este periodo/.test(p.texto(p.cont)));
  await p.desmontar();
}
{
  const p = await montar({ movimientos: MOVS });
  await p.clic(p.boton('Gestionar gastos'));
  const dialogo = document.querySelector('[role="dialog"]');
  check('R14 «Gestionar gastos» abre la lista de gastos fijos fuera del informe', !!dialogo && /Alquiler/.test(p.texto(dialogo)) && /1\.000,00 € al mes/.test(p.texto(dialogo)), p.texto(dialogo));
  await p.clic(p.boton('Eliminar Alquiler'));
  check('R15 borrar un gasto avisa y ofrece «Deshacer»', p.registro.bajas[0] === 'g1' && /Gasto «Alquiler» eliminado/.test(p.texto(document.querySelector('[role="dialog"] [role="status"]'))) && !!p.boton('Deshacer'));
  await p.clic(p.boton('Deshacer'));
  check('R16 «Deshacer» vuelve a dar de alta el mismo gasto (concepto, importe y categoría)', JSON.stringify(p.registro.altas[0]) === JSON.stringify({ concepto: 'Alquiler', importe: 1000, categoria: 'Local' }) && p.registro.gastos.some((g) => g.concepto === 'Alquiler'), p.registro.altas);
  await p.clic(p.boton('Guardar gasto'));
  const err = document.querySelector('[role="dialog"] [role="alert"]');
  check('R17 guardar sin concepto da un error que se anuncia y queda unido al campo', /Escribe el concepto del gasto/.test(p.texto(err)) && err.id === 'resultados-error-gasto' && document.querySelector('[role="dialog"] input').getAttribute('aria-describedby') === 'resultados-error-gasto');
  await p.desmontar();
}
dom.window.localStorage.clear(); // R12-R13 dejan «Mes anterior» recordado (es lo que se quiere); aquí se vuelve a «Este mes»
{
  const p = await montar({ movimientos: [venta('2026-11-10', 100, 3, 2.8)] });
  check('R18 margen bajo: aviso con icono y palabras, no solo color', /margen bajo/.test(p.texto(p.q('[data-cifra="margen"]').parentElement)) && !!p.q('[data-cifra="margen"]').parentElement.querySelector('[data-icono="TriangleAlert"]'));
  await p.desmontar();
}

console.log(fallos === 0 ? 'H59_RESULTADOS_CONTRACT=PASS' : `H59_RESULTADOS_CONTRACT=FAIL (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);
