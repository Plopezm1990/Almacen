#!/usr/bin/env node
// Entrega 2B de la auditoría de apariencia: el TPV limpio en tablet y ordenador
// (AP-23, AP-24, AP-25, AP-52, AP-97 y AP-98).
// docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md y 16_ENTREGA_2B.md.
// La medida de verdad es Chromium a 1024 y 1440 px. Esta prueba vigila en el código que cada arreglo
// sigue en su sitio y ejecuta de verdad la regla que resume el estado de las cajas.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const leer = (r) => fs.readFileSync(path.join(raiz, r), 'utf8');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
const css = leer('la-apariencia.css');

let fallos = 0;
const check = (nombre, ok, detalle = '') => {
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${ok || !detalle ? '' : ' :: ' + detalle}`);
  if (!ok) fallos += 1;
};
const ambos = (nombre, prueba) => {
  check(`${nombre} (fuente.js)`, prueba(fuente));
  check(`${nombre} (espejo)`, prueba(espejo));
};
const entre = (texto, desde, hasta) => {
  const i = texto.indexOf(desde);
  if (i < 0) return '';
  const j = texto.indexOf(hasta, i + desde.length);
  return j < 0 ? '' : texto.slice(i, j);
};
const venta = (t) => entre(t, '\nfunction VentaRapida(', '\nvar CIERRE_TEXTO_BLOQUEO');
const selectorCajas = (t) => entre(t, '\nfunction useCajaAperturaC01(', '\nfunction ArqueoCaja(');

// ------------------------------------------------------------------ A. AP-23 y AP-24: la caja del TPV
const resumenTexto = (t) => {
  const cuerpo = entre(t, '\nfunction resumenCajasC01(', '\n}\n');
  return cuerpo ? cuerpo + '\n}' : '';
};
let resumen = null;
try {
  const texto = resumenTexto(fuente);
  if (texto) resumen = new Function(`${texto}\nreturn resumenCajasC01;`)();
} catch (error) {
  check('A0. resumenCajasC01 se puede ejecutar', false, String(error?.message || error));
}
check('A0. hay una regla única que resume las cajas (resumenCajasC01)', typeof resumen === 'function');
if (typeof resumen === 'function') {
  const caso = (cajas) => resumen(cajas);
  const una = caso([{ id: 'A', nombre: 'Caja 1', estado: 'ABIERTA' }]);
  check('A1. una caja abierta: «Caja 1 abierta» y nota neutra «La caja ya está abierta. Puedes vender.»',
    una.linea === 'Caja 1 abierta' && una.nota === 'La caja ya está abierta. Puedes vender.' && una.abiertas.length === 1 && una.disponibles.length === 0,
    JSON.stringify(una));
  const mixta = caso([{ id: 'A', nombre: 'Caja 1', estado: 'ABIERTA' }, { id: 'B', nombre: 'Caja 2', estado: 'DISPONIBLE' }]);
  check('A2. una abierta y otra libre: «Caja 1 abierta» y sin nota (se puede abrir la otra)',
    mixta.linea === 'Caja 1 abierta' && mixta.nota === '' && mixta.disponibles.length === 1, JSON.stringify(mixta));
  const dos = caso([{ id: 'A', nombre: 'Caja 1', estado: 'ABIERTA' }, { id: 'B', nombre: 'Caja 2', estado: 'ABIERTA' }]);
  check('A3. dos abiertas: «2 cajas abiertas» y «Las cajas ya están abiertas. Puedes vender.»',
    dos.linea === '2 cajas abiertas' && dos.nota === 'Las cajas ya están abiertas. Puedes vender.', JSON.stringify(dos));
  const cierre = caso([{ id: 'A', nombre: 'Caja 1', estado: 'EN_CIERRE' }]);
  check('A4. ninguna abierta ni libre (en cierre): sin línea y «Ninguna caja está libre para abrir ahora.»',
    cierre.linea === '' && cierre.nota === 'Ninguna caja está libre para abrir ahora.', JSON.stringify(cierre));
  const vacia = caso([]);
  check('A5. sin cajas: sin línea ni nota (lo explica el selector)', vacia.linea === '' && vacia.nota === '' && vacia.abiertas.length === 0);
}
ambos('A6. el selector expone el estado («info») con cargando, error y el resumen de las cajas', (t) => {
  const s = selectorCajas(t);
  return /const info = \{ cargando: !actual, error: datos\.error, cajas: actual \? datos\.cajas : \[\], \.\.\.resumenCajasC01\(actual \? datos\.cajas : \[\]\) \};/.test(s)
    && /return \{ cajaId, render, refrescar, info \};/.test(s);
});
ambos('A7. AP-24: el selector ya no dice «Todas las cajas activas tienen una sesión en curso.»; usa la nota neutra', (t) => {
  const s = selectorCajas(t);
  return !t.includes('Todas las cajas activas tienen una sesión en curso.')
    && /info\.nota \? h3\("div", \{ role: "status", "data-c01-caja-nota": "1" \}, info\.nota\) : null/.test(s)
    // Si la consulta falló (por ejemplo, en modo local) no se sabe si hay cajas libres: no se dice «Ninguna caja libre».
    && /!actual \? "Consultando cajas…" : info\.error \|\| info\.disponibles\.length \? "Selecciona una caja" : "Ninguna caja libre"/.test(s);
});
ambos('A8. AP-23: el formulario del fondo solo sale si no hay caja abierta (o si se pide abrir otra)', (t) => {
  const v = venta(t);
  const f = entre(v, '  function renderCajaTPV() {', '\n  function renderCobroF4()');
  return /const \[abrirOtraCajaTPV, setAbrirOtraCajaTPV\] = \(0, import_react4\.useState\)\(false\);/.test(v)
    && /const info = seleccionCaja\.info;/.test(f)
    && /const mostrarFormulario = !info\.cargando && !info\.error && info\.disponibles\.length > 0 && \(info\.abiertas\.length === 0 \|\| abrirOtraCajaTPV\);/.test(f)
    && /if \(!mostrarFormulario\) return/.test(f)
    && f.indexOf('if (!mostrarFormulario) return') < f.indexOf('"Fondo inicial (€)"');
});
ambos('A9. AP-23: con caja abierta, una línea «Caja 1 abierta · Ver arqueo» (y «Abrir otra caja» si queda alguna libre)', (t) => {
  const f = entre(venta(t), '  function renderCajaTPV() {', '\n  function renderCobroF4()');
  const corto = entre(f, 'if (!mostrarFormulario) return', '\n    return ');
  return /"data-tpv-caja-resumen": "1"/.test(corto)
    && /info\.linea/.test(corto)
    && /"Ver arqueo"/.test(corto)
    && /info\.disponibles\.length > 0 && info\.abiertas\.length > 0 \?[^\n]*"Abrir otra caja"/.test(corto)
    && /"Consultando la caja…"/.test(corto)
    && /"Reintentar"/.test(corto)
    // El aviso de error ocupa toda la fila; los botones van debajo (medido a 1440 px: si no, el texto quedaba en una columna estrecha).
    && /role: "alert", className: "text-\[12px\] w-full"/.test(corto);
});
ambos('A10. al abrir con éxito se vuelve a la línea corta (abrirOtraCajaTPV en falso)', (t) => {
  const f = entre(venta(t), '  async function abrirSesionDesdeTPV()', '  function renderCajaTPV() {');
  return /seleccionCaja\.refrescar\(\);\n      setAbrirOtraCajaTPV\(false\);/.test(f);
});

// ------------------------------------------------------------------ B. AP-25: modo caja a 1024 px o más, productos a la izquierda y cuenta a la derecha
const bloque = entre(css, '/* AP-2B: TPV en tablet y ordenador', '/* fin AP-2B */');
const sinComentarios = bloque.replace(/\/\*[\s\S]*?\*\//g, '');
check('B0. la-apariencia.css tiene el bloque AP-2B, al final', !!bloque && css.indexOf('/* fin AP-2B */') > css.lastIndexOf('/* fin AP-2A */'));
const ancho = entre(sinComentarios, '@media (min-width: 1024px)', '\n}');
const CJ = 'html[data-la-diseno="orbita"][data-tpv-caja="1"] #root';
check('B1. a 1024 px o más: dos columnas, productos 2/3 y cuenta 1/3',
  ancho.includes(`${CJ} .tpv-raiz > .tpv-layout { grid-template-columns: minmax(0, 2fr) minmax(320px, 1fr); grid-template-rows: minmax(0, 1fr); }`));
check('B2. la cuenta ocupa todo el alto y el botón de cobrar queda abajo, siempre a la vista',
  ancho.includes(`${CJ} .tpv-side { height: auto; min-height: 0; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto auto minmax(0, 1fr) auto auto; grid-template-areas: "cab" "borrador" "aviso" "lineas" "total" "accion"; }`));
check('B3. el aviso del pedido sin terminar tiene su propio hueco en el modo caja (no se monta encima de las líneas)',
  sinComentarios.includes(`${CJ} .tpv-side > .tpv-borrador-aviso { grid-area: borrador; }`)
  && sinComentarios.includes(`${CJ} .tpv-side { grid-template-rows: auto auto auto minmax(0, 1fr); grid-template-areas: "cab total" "borrador total" "aviso total" "lineas accion"; }`));
const movilCaja = entre(sinComentarios, '@media (max-width: 767px)', '\n}');
check('B4. en el móvil la banda de la cuenta también reserva el hueco del aviso',
  movilCaja.includes(`${CJ} .tpv-side { grid-template-rows: auto auto auto minmax(0, 1fr) auto; grid-template-areas: "cab cab" "borrador borrador" "aviso aviso" "lineas lineas" "total accion"; }`));
const estrecha = entre(sinComentarios.replace(/\n  \}/g, '\n}'), '@media (min-width: 1024px) and (max-width: 1279px)', '\n}'); // AP-5D: el bloque va sangrado dentro de su capa
check('B4b. de 1024 a 1279 px la cuenta es estrecha: el nombre va en su línea y los botones debajo, a la derecha',
  estrecha.includes(`${CJ} .tpv-side > .la-ui-card > .space-y-1\\.5 > div { flex-wrap: wrap; row-gap: 4px; }`)
  && estrecha.includes(`${CJ} .tpv-side > .la-ui-card > .space-y-1\\.5 > div > .flex-1 { flex-basis: 100%; }`)
  && estrecha.includes(`${CJ} .tpv-side > .la-ui-card > .space-y-1\\.5 > div > :last-child { margin-left: auto; }`));
check('B6. «Guardar pedido» se lee: la regla que pinta de superficie la columna de la cuenta no tapa el color del botón principal',
  sinComentarios.includes('html[data-la-diseno]:not([data-la-diseno="orbita"][data-tpv-caja="1"]) #root main[data-la-orbita-module="tpv"] .tpv-side > .la-ui-button-primary { border-color: transparent !important; background: var(--c-accent-fill) !important; color: var(--c-on-accent) !important; }'));
check('B5. AP-24: la nota de la caja es texto normal, sin el color de error',
  sinComentarios.includes('html[data-la-diseno] #root main[data-la-orbita-module] [data-c01-selector-caja] > [data-c01-caja-nota][role="status"] { min-height: 0 !important; padding: 0 !important; border: 0 !important; background: transparent !important; color: var(--c-ink-soft) !important; }'));

// ------------------------------------------------------------------ C. AP-52: el borrador solo avisa al volver con un pedido sin terminar
ambos('C1. ya no se enseña «Borrador local activo» con el carrito lleno', (t) => !t.includes('Borrador local activo') && !t.includes('línea(s) · se conserva 24 h'));
ambos('C2. al volver: «Tienes un pedido sin terminar» con «Seguir» y «Vaciar»', (t) => {
  const v = venta(t);
  const a = entre(v, 'estadoBorradorA06?.estado === "ACTIVO" && borradorRecuperadoA06 ?', ') : null');
  return /className: "mb-4 tpv-borrador-aviso"/.test(a) && /"Tienes un pedido sin terminar"/.test(a)
    && /"Se guarda en este equipo 24 h desde el último cambio\."/.test(a)
    && /onClick: \(\) => setBorradorRecuperadoA06\(false\) \}, "Seguir"\)/.test(a)
    && /onClick: vaciarCarrito \}, "Vaciar"\)/.test(a);
});
ambos('C3. se marca solo al leer un borrador con líneas, y se quita con el primer cambio del carrito', (t) => {
  const v = venta(t);
  return /const \[borradorRecuperadoA06, setBorradorRecuperadoA06\] = \(0, import_react4\.useState\)\(false\);/.test(v)
    && /setBorradorRecuperadoA06\(lectura\.estado === "ACTIVO" && \(lectura\.lineas \|\| \[\]\)\.length > 0\);/.test(v)
    && /omitirPersistenciaInicialA06Ref\.current = false;\n      return;\n    \}\n    setBorradorRecuperadoA06\(false\);/.test(v);
});

// ------------------------------------------------------------------ D. AP-97: los atajos F2 y F9 solo con ratón
ambos('D1. el TPV sabe si hay ratón (pointer: fine) y escucha el cambio', (t) => {
  const v = venta(t);
  return /const \[punteroFinoTpv, setPunteroFinoTpv\] = \(0, import_react4\.useState\)\(\(\) => typeof window !== "undefined" && typeof window\.matchMedia === "function" && window\.matchMedia\("\(pointer: fine\)"\)\.matches\);/.test(v)
    && /consulta\.addEventListener\("change", alCambiar\)/.test(v) && /consulta\.removeEventListener\("change", alCambiar\)/.test(v);
});
ambos('D2. el buscador dice «(F2)» solo con ratón', (t) => /placeholder: punteroFinoTpv \? "Buscar o escanear \(F2\)" : "Buscar o escanear",/.test(venta(t)));
ambos('D3. el botón dice «F9 ·» solo con ratón', (t) => {
  const v = venta(t);
  return /`\$\{punteroFinoTpv \? "F9 · " : ""\}Guardar pedido \$\{eurAP3A\(total\)\}`/.test(v) && !/`F9 · Guardar pedido/.test(v);
});

// ------------------------------------------------------------------ E. AP-98: un solo aviso por error, junto a lo que falló
ambos('E1. los fallos al tocar un producto se marcan como del producto', (t) => {
  const v = venta(t);
  const ag = entre(v, '  async function agregar(producto) {', '\n  function cambiarSeleccionA04(');
  return /const avisarErrorProducto = \(mensaje\) => \{ errorVentaProductoRef\.current = mensaje; setErrorVenta\(mensaje\); \};/.test(ag)
    && (ag.match(/avisarErrorProducto\("/g) || []).length === 5
    && !/setErrorVenta\("(?!")/.test(ag);
});
ambos('E2. arriba solo sale el aviso de un producto; junto al botón, el resto. Nunca los dos', (t) => {
  const v = venta(t);
  const arriba = (v.match(/errorVentaEnProducto \? \/\* @__PURE__ \*\/ import_react4\.default\.createElement\("div", \{ role: "alert", "data-error-venta-producto": "1"/g) || []).length;
  const lado = (v.match(/errorVenta && !errorVentaEnProducto && \/\* @__PURE__ \*\/ import_react4\.default\.createElement\("div", \{ role: "alert", "data-error-venta": "1"/g) || []).length;
  // La ventana antigua «Cobrar» (`false && showCobro && …`) no se pinta nunca: se mira solo lo que hay antes de ella.
  const fin = v.indexOf('false && showCobro && ');
  const sueltos = fin < 0 ? 99 : (v.slice(0, fin).match(/(?<![!.\w])errorVenta (\?|&&) \/\* @__PURE__ \*\//g) || []).length;
  return /const errorVentaEnProducto = !!errorVenta && errorVenta === errorVentaProductoRef\.current;/.test(v)
    && arriba === 1 && lado === 1 && sueltos === 0;
});
// Medido en Chromium (Claro, 1024 × 768): el aviso entraba justo en la pantalla, pero empujaba
// «Guardar pedido» por debajo del borde. Por eso cuenta también lo primero que se ve después
// (entre los dos hay capas vacías, sin altura, que se saltan).
ambos('E3. si el aviso o el botón que va detrás quedan fuera de la pantalla, se acercan', (t) => {
  const v = venta(t);
  return /const aviso = document\.querySelector\(errorVentaEnProducto \? "\[data-error-venta-producto\]" : "\[data-error-venta\]"\);/.test(v)
    && /let detras = aviso\.nextElementSibling;/.test(v)
    && /while \(detras && detras\.getBoundingClientRect\(\)\.height === 0\) detras = detras\.nextElementSibling;/.test(v)
    && /const fin = Math\.max\(caja\.bottom, detras \? detras\.getBoundingClientRect\(\)\.bottom : 0\);/.test(v)
    && /if \(caja\.top < 0 \|\| fin > window\.innerHeight\) aviso\.scrollIntoView\(\{ block: "center", behavior: "smooth" \}\);/.test(v);
});

// ------------------------------------------------------------------ F. espejo idéntico en lo que toca la 2B
check('F1. el espejo tiene el mismo selector de cajas y el mismo TPV que fuente.js',
  selectorCajas(fuente) === selectorCajas(espejo) && venta(fuente) === venta(espejo) && resumenTexto(fuente) === resumenTexto(espejo)
  && !!selectorCajas(fuente) && !!venta(fuente) && !!resumenTexto(fuente));

if (fallos) { console.log(`\n${fallos} comprobación(es) fallida(s)`); process.exit(1); }
console.log('\nEntrega 2B (TPV en tablet y ordenador): todo correcto');
