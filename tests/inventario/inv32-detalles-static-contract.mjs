// INV-32 e INV-23 (fase 5, entrega 2): detalles de las pantallas de inventario y compras.
//
// Lo que se vio en Chromium (390, 820 y 1.440 px) y su causa:
//  - Traspasos tenía otra cabecera: en el rediseño de noviembre se le puso la raíz «la-operacion-caja» y la capa
//    Órbita lo trataba como una pantalla de Caja.
//  - Las listas vacías salían en una caja marrón que parecía un error: tienen role="status" y la regla común de
//    los avisos les ponía el fondo de aviso con !important.
//  - Las casillas de Etiquetas eran cuadros blancos de 44 px que se salían de su fila.
//  - En el móvil las cifras salían una debajo de otra: Inventario pasaba a una columna toda rejilla de dos.
//  - «Correcto» salía en coral, que se lee como rojo: el éxito usaba el color de acento, y en Órbita el acento es
//    coral. No había un verde común (C2.green no existía).
//
// D1  Traspasos no lleva la raíz de Caja.
// D2  Lista vacía: sin el fondo de aviso, y con explicación y botón donde hay algo que crear.
// D3  Casillas de Etiquetas con el estilo del resto.
// D4  Dos cifras por fila en el móvil.
// D5  Verde = bien: hay un verde común y «Correcto» lo usa.
//
//   node tests/inventario/inv32-detalles-static-contract.mjs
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

function cuerpoFuncion(texto, nombre) {
  const i = texto.indexOf(`function ${nombre}(`);
  if (i < 0) return '';
  const j = texto.indexOf('\nfunction ', i + 10);
  return texto.slice(i, j < 0 ? undefined : j);
}

const css = leer('la-apariencia.css');
const ARCHIVOS = ['source-recovery/fuente-recuperado.js', 'fuente.js'];
const fuentes = Object.fromEntries(ARCHIVOS.map((f) => [f, leer(f)]));

for (const archivo of ARCHIVOS) {
  const t = fuentes[archivo];

  // D1
  const traspasos = cuerpoFuncion(t, 'Traspasos');
  check(`D1 ${archivo}: Traspasos existe y su título es «Traspasos»`, traspasos.includes('h3(SectionTitle, null, "Traspasos")'));
  check(`D1 ${archivo}: Traspasos no lleva la raíz de Caja`, traspasos !== '' && !traspasos.includes('la-operacion-caja'));

  // D2
  const empty = cuerpoFuncion(t, 'Empty');
  check(`D2 ${archivo}: la lista vacía admite explicación y botón`, /function Empty\(\{ text: text2, detalle = null, accion = null \}\)/.test(empty) && /(?:createElement|\bce)\(Btn, \{ onClick: accion\.onClick \}, accion\.label\)/.test(empty), empty.slice(0, 200));
  const conBoton = [
    ['Proveedores', 'Todav\\xEDa no has a\\xF1adido proveedores.', 'Nuevo proveedor'],
    ['Productos', 'Todav\\xEDa no has a\\xF1adido productos.', 'Nuevo producto'],
    ['Pedidos a proveedor', 'No hay pedidos registrados todav\\xEDa.', 'Nuevo pedido'],
    ['Recetas y costes', 'Todav\\xEDa no has creado ninguna receta.', 'Nueva receta'],
    ['Albaranes', 'Todav\\xEDa no has registrado ning\\xFAn albar\\xE1n.', 'Nuevo albar\\xE1n'],
    ['Mermas', 'Sin mermas registradas en este periodo.', 'Registrar merma'],
  ];
  for (const [pantalla, texto, boton] of conBoton) {
    const i = t.indexOf(`(Empty, { text: "${texto}"`);
    const trozo = i < 0 ? '' : t.slice(i, i + 600);
    check(`D2 ${archivo}: ${pantalla} vacía explica qué hacer y ofrece «${boton.replace(/\\x([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))}»`, /detalle: "[^"]{20,}"/.test(trozo) && trozo.includes(`label: "${boton}"`), trozo.slice(0, 160));
  }

  // D3
  const etiquetas = cuerpoFuncion(t, 'EtiquetasCatalogo');
  check(`D3 ${archivo}: las casillas de Etiquetas usan la pieza común`, /createElement\("label", \{ key: v22\.producto\.id, className: "la-casilla /.test(etiquetas));

  // D4
  const resumen = t.indexOf('"Resumen de almac\\xE9n"), /* @__PURE__ */ import_react4.default.createElement("div", { className: "grid grid-cols-2 md:grid-cols-4 gap-3 mb-4 la-cifras" }');
  check(`D4 ${archivo}: las cifras del Resumen de almacén van de dos en dos en el móvil`, resumen > 0);
  check(`D4 ${archivo}: las cifras de Traspasos van de dos en dos`, traspasos.includes('className: "grid grid-cols-2 gap-2 mb-3 text-[12px] la-cifras"'));
  const reconciliacion = cuerpoFuncion(t, 'DiagnosticoStock');
  check(`D4 ${archivo}: las cifras de Reconciliación van de dos en dos en el móvil y de cuatro en pantalla grande`, reconciliacion.includes('className: "grid grid-cols-2 md:grid-cols-4 gap-2 mb-4 la-cifras"') && !reconciliacion.includes('"grid grid-cols-4 gap-2 mb-4"'));
  check(`D4 ${archivo}: las cifras del conteo y de Mermas van de dos en dos`, t.includes('className: "grid grid-cols-2 gap-3 mb-4 la-cifras" }, /* @__PURE__ */ import_react4.default.createElement(Card, { style: { background: C2.bg } }') && t.includes('className: "grid grid-cols-2 gap-2 mb-4 la-cifras" }, /* @__PURE__ */ import_react4.default.createElement(Card, { className: "text-center py-2.5" }'));

  // D5
  check(`D5 ${archivo}: la paleta común tiene verde`, /\n  green: "var\(--c-green, #[0-9A-Fa-f]{6}\)",\n  greenSoft: "var\(--c-green-soft, #[0-9A-Fa-f]{6}\)",/.test(t));
  check(`D5 ${archivo}: «Correcto» es verde`, t.includes('OK: { texto: "Correcto", color: C2.green, fondo: C2.greenSoft }'));
}

// Paridad de las piezas tocadas.
for (const nombre of ['Empty', 'Traspasos', 'EtiquetasCatalogo', 'DiagnosticoStock']) {
  check(`P ${nombre} es igual en fuente.js y en el espejo`, cuerpoFuncion(fuentes[ARCHIVOS[0]], nombre) === cuerpoFuncion(fuentes[ARCHIVOS[1]], nombre));
}

// D6: el stock se escribe con coma decimal (5,5 kg), como en el resto de pantallas. Antes la lista de Productos, el
// Kardex y el inventario por zonas escribían el número tal cual («5.5 kg»).
for (const [nombre, texto] of [['fuente.js', leer('fuente.js')], ['espejo', leer('source-recovery/fuente-recuperado.js')]]) {
  check(`D6 ${nombre}: ningún stock sin formato junto a su unidad`, !/[a-zA-Z0-9_]+\.stock, " ", [a-zA-Z0-9_]+\.unidad/.test(texto));
  check(`D6 ${nombre}: el stock de esos tres sitios usa el formato español de cantidades`, (texto.match(/cantidadTarjetaTpv\(p22\.stock\), " ", unidadAP3A\(p22\.stock, p22\.unidad\)/g) || []).length === 3);
}
const fmtCantidad = new Function(`${leer('source-recovery/fuente-recuperado.js').match(/var cantidadTarjetaTpv = [^\n]+/)[0]}; return cantidadTarjetaTpv;`)();
check('D6: el formato escribe 5,5 / 3 / 1,25 / 0,125', [fmtCantidad(5.5), fmtCantidad(3), fmtCantidad('1.25'), fmtCantidad(0.125)].join(' ') === '5,5 3 1,25 0,125', [fmtCantidad(5.5), fmtCantidad(3), fmtCantidad('1.25'), fmtCantidad(0.125)]);

// D7 (visto en QA-A2 el 25/12/2026): las mermas de cocina canceladas tras preparar salían en Mermas con el código
// «CANCELACION_TRAS_PREPARACION». El motivo pasa por la misma traducción que el Kardex.
for (const [nombre, texto] of [['fuente.js', leer('fuente.js')], ['espejo', leer('source-recovery/fuente-recuperado.js')]]) {
  check(`D7 ${nombre}: la lista de Mermas no enseña el motivo sin traducir`, !texto.includes(': m22.motivo || "Sin especificar")'));
  check(`D7 ${nombre}: la lista de Mermas traduce el motivo como el Kardex`, texto.includes(': m22.motivo ? motivoKardexV6({ motivo: m22.motivo }) : "Sin especificar")'));
}

// CSS
check('D2 css: la regla común de avisos deja fuera la lista vacía', css.includes('html[data-la-diseno] #root [role="status"]:not(.la-ui-empty) {') && !css.includes('html[data-la-diseno] #root [role="status"] {'));
check('D2 css: en todos los módulos la lista vacía queda en su caja discontinua, sin fondo de aviso', /html\[data-la-diseno\] #root main\[data-la-orbita-module\] \[role="status"\]\.la-ui-empty \{\s*border: 1px dashed var\(--c-divider\) !important;\s*background: color-mix\(in srgb, var\(--c-surface\) 82%, transparent\) !important;/.test(css) && css.lastIndexOf('[role="status"].la-ui-empty {') > css.lastIndexOf('main[data-la-orbita-module="plataforma"] [role="status"] {'));
check('D3 css: la casilla común es del tamaño de un control, con borde y fondo de la paleta', /\.la-casilla input\[type="checkbox"\][^{]*\{[^}]*appearance: none[^}]*background: var\(--c-surface\)[^}]*border: 2px solid var\(--c-border-control\)/.test(css));
check('D3 css: la fila de la casilla mide lo que un control', /\.la-casilla \{[^}]*min-height: var\(--la-control-height\)/.test(css));
check('D4 css: en el móvil las cifras van de dos en dos', /@media \(max-width: 767px\)[\s\S]*?\.grid\.la-cifras \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)(?: !important)?;/.test(css)); // AP-5D: la capa basta
check('D5 css: Órbita define el verde', /--c-green: #[0-9A-F]{6}(?: !important)?;\s*--c-green-soft: #[0-9A-F]{6}(?: !important)?;/.test(css)); // AP-5D
// AP-89 (5C): el navegador guarda el color del atributo style como rgb(), así que el
// selector con #16a34a nunca casaba, y ese color ya no está en el programa. Queda el rgb().
check('D5 css: los verdes antiguos de inventario pasan al verde común, no al acento', /\[style\*="rgb\(22, 163, 74\)"\] \{\s*color: var\(--c-green\) !important;/.test(css));

console.log(fallos === 0 ? 'INV32_DETALLES=PASS' : `INV32_DETALLES=FAIL (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);
