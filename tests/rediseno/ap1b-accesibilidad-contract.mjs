#!/usr/bin/env node
// Entrega 1B de la auditoría de apariencia: accesibilidad básica.
// docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md (AP-13 a AP-21, AP-45 a AP-51 y AP-96).
// La medida de verdad es axe en Chromium (45 pantallas × 9 diseños × 3 anchos, sin avisos graves);
// esta prueba vigila en el código que cada arreglo sigue en su sitio.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const leer = (r) => fs.readFileSync(path.join(raiz, r), 'utf8');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
const shell = leer('la-orbita-shell.js');
const css = leer('la-apariencia.css');
const motor = leer('la-apariencia.js');
const manifest = JSON.parse(leer('manifest.json'));

let fallos = 0;
const check = (nombre, ok, detalle = '') => {
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${ok || !detalle ? '' : ' :: ' + detalle}`);
  if (!ok) fallos += 1;
};
const ambos = (nombre, prueba) => {
  check(`${nombre} (fuente.js)`, prueba(fuente));
  check(`${nombre} (espejo)`, prueba(espejo));
};
// Reglas CSS planas «selector { cuerpo }» (sin anidar). Basta para lo que se vigila aquí.
const cssSinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, '');
const reglas = [...cssSinComentarios.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), cuerpo: m[2] }));
const bloqueDesde = (texto, marca, fin = '\n}') => {
  const i = texto.indexOf(marca);
  return i < 0 ? '' : texto.slice(i, texto.indexOf(fin, i) + fin.length);
};
const funcion = (texto, nombre) => {
  const i = texto.indexOf(`function ${nombre}(`);
  if (i < 0) return '';
  const j = texto.indexOf('\nfunction ', i + 10);
  return texto.slice(i, j < 0 ? undefined : j);
};

// ---------- AP-13 y AP-45: el nombre que oye el lector contiene lo que se ve
check('AP-13a el botón de perfil se llama como lo que enseña («AV, perfil»)',
  /var perfil = h\("button", \{[^}]*"aria-label": "AV, perfil"[^}]*texto: "AV"/.test(shell));
check('AP-13b el buscador de la cabecera se llama «Buscar en la suite, Ctrl K» y anuncia el atajo',
  /"aria-label": "Buscar en la suite, Ctrl K", "aria-keyshortcuts": "Control\+K"/.test(shell));
check('AP-13d entre «Buscar en la suite» y «Ctrl K» hay un espacio (axe leía «suiteCtrl K»)',
  /h\("span", \{ class: "la-orbita-header-search-label", texto: "Buscar en la suite" \}\),\s*document\.createTextNode\(" "\),\s*h\("kbd"/.test(shell));
check('AP-13c ya no queda «Buscar en la suite (Ctrl K)» ni «"aria-label": "Perfil"» en el marco',
  !shell.includes('Buscar en la suite (Ctrl K)') && !shell.includes('"aria-label": "Perfil"'));
ambos('AP-45 los botones del menú con número lo dicen en su nombre («Pedidos, 3 avisos»)', (t) =>
  t.includes('"aria-label": pantalla.badge ? `${pantalla.label}, ${pantalla.badge} avisos` : pantalla.label'));

ambos('AP-45b hay un espacio entre el nombre y el número, para que lo visible («Pedidos 3») esté dentro del nombre', (t) =>
  t.includes('h("span", { className: "la-orbita-espacios-label" }, pantalla.label), !!pantalla.badge && " ", !!pantalla.badge && h("span", { className: "la-orbita-espacios-badge" }, pantalla.badge)'));

// ---------- AP-14: rótulos de zona del menú legibles
{
  const r = reglas.find((x) => x.sel === '.la-orbita-zone-label');
  check('AP-14 el rótulo «OPERACIÓN» usa al menos un 62 % del color del texto del menú (≥ 4,5:1 en los cinco diseños)',
    !!r && /color-mix\(in srgb, var\(--c-on-chrome, #fff\) 62%, transparent\)/.test(r.cuerpo), r ? r.cuerpo : 'sin regla');
}

// ---------- AP-15: zonas que se desplazan, alcanzables con teclado
check('AP-15a el marco marca las zonas desplazables sin nada enfocable (tabindex 0 y data-la-desplazable)',
  /function marcarZonasDesplazables\(main\) \{[\s\S]*?setAttribute\("tabindex", "0"\)[\s\S]*?data-la-desplazable/.test(shell));
check('AP-15b se marca en cada repintado, junto a los demás componentes',
  /marcarComponentesOrbita\(main\);\s*marcarZonasDesplazables\(main\);/.test(shell));
check('AP-15e vuelve a mirar un momento después y al cambiar el tamaño (otros guiones cambian la tabla tras el marco)',
  /function programarZonasDesplazables\(\) \{[\s\S]*?setTimeout\([\s\S]*?marcarZonasDesplazables\(/.test(shell) &&
  /window\.addEventListener\("resize", programarZonasDesplazables\);/.test(shell) &&
  /marcarZonasDesplazables\(main\);\s*programarZonasDesplazables\(\);/.test(shell));
check('AP-15c y deja de marcarla cuando ya no se desplaza o ya tiene controles',
  /removeAttribute\("data-la-desplazable"\)/.test(shell));
check('AP-15d la zona marcada enseña el foco',
  reglas.some((x) => x.sel.includes('[data-la-desplazable]:focus-visible') && /outline: 3px solid var\(--c-focus-ring\)/.test(x.cuerpo)));

// ---------- AP-16 y AP-46: saltar al contenido, título de la pestaña y encabezado de nivel 1
ambos('AP-16a «Saltar al contenido» es lo primero del programa', (t) =>
  /"data-la-contenedor": disenoNavegacion \|\| undefined[^\n]*?\}, \/\* @__PURE__ \*\/ import_react4\.default\.createElement\(SaltarContenidoAP1B, null\), fallosGuardado/.test(t));
ambos('AP-16b el enlace lleva al título de la pantalla y se ve al recibir el foco', (t) =>
  /function SaltarContenidoAP1B\(\)[\s\S]{0,700}"Saltar al contenido"/.test(t) &&
  /\.la-saltar-contenido:focus \{[^}]*top: 8px/.test(t));
ambos('AP-46a cada pantalla abre con su nombre en un h1 que puede recibir el foco', (t) =>
  /createElement\("h1", \{ id: "la-titulo-pantalla", ref: titulo, tabIndex: -1/.test(t) &&
  /createElement\("main", \{ className: "flex-1 min-w-0 p-4 md:p-7 overflow-y-auto", style: \{ maxHeight: "900px" \} \}, \/\* @__PURE__ \*\/ import_react4\.default\.createElement\(TituloPantallaAP1B, \{ tab, grupos: GRUPOS \}\)/.test(t));
ambos('AP-46b al cambiar de pantalla el foco va a ese h1 (salvo en un diálogo o escribiendo)', (t) =>
  /\[role="dialog"\], \[aria-modal="true"\], input, textarea, select/.test(funcion(t, 'TituloPantallaAP1B')) &&
  /focus\(\{ preventScroll: true \}\)/.test(funcion(t, 'TituloPantallaAP1B')));
{
  // Ejecuta las dos funciones puras en un entorno aislado.
  const codigo = funcion(fuente, 'etiquetaPantallaAP1B') + '\n' + funcion(fuente, 'tituloDocumentoAP1B');
  let r = {};
  try {
    const caja = { NOMBRE_PROYECTO: 'L&A Suite', resultado: null };
    vm.runInNewContext(codigo + `
      resultado = {
        a: etiquetaPantallaAP1B("productos", [{ items: [{ id: "venta", label: "Sala" }] }, { items: [{ id: "productos", label: "Productos" }] }]),
        b: etiquetaPantallaAP1B("nada", [{ items: [] }]),
        c: tituloDocumentoAP1B("Productos", "Café Demo"),
        d: tituloDocumentoAP1B("Productos", "")
      };`, caja);
    r = caja.resultado || {};
  } catch (e) { r = { error: e.message }; }
  check('AP-46c el título de la pestaña es «Productos · Café Demo · L&A Suite»',
    r.a === 'Productos' && r.c === 'Productos · Café Demo · L&A Suite' && r.d === 'Productos · L&A Suite' && r.b === 'L&A Suite', JSON.stringify(r));
}
ambos('AP-46d el componente pone el título de la pestaña', (t) => /document\.title = tituloDocumentoAP1B\(/.test(funcion(t, 'TituloPantallaAP1B')));

// El h1 nuevo no debe confundir a los guiones que buscan títulos o el primer hijo de main.
// (Sin esto, dashboard-premium-v2.js tomaba el h1 «Panel general» por el título del panel viejo
// y escondía todo main con aria-hidden: el Tab saltaba el contenido entero.)
{
  const dash = leer('dashboard-premium-v2.js');
  const pase = leer('la-pase-panel.js');
  check('AP-46e el panel viejo de Inicio no toma el h1 de la pantalla por su título',
    /all\('h1,h2,h3,div'\)\.find\(el=>el\.id!=='la-titulo-pantalla'&&/.test(dash));
  check('AP-46f el marco calcula la ruta con el título visible, no con el h1 oculto',
    (shell.match(/main\.querySelector\("h1:not\(#la-titulo-pantalla\), h2"\)/g) || []).length === 2 &&
    !/main\.querySelector\("h1, h2"\)/.test(shell));
  check('AP-46g Pase no se ancla al h1 oculto', /destino\.querySelector\(":scope > :not\(#la-titulo-pantalla\)"\)/.test(pase) && !/\|\| destino\.firstElementChild;/.test(pase));
}

// ---------- AP-17: calendario, listas y barras con el esquema de color del diseño
check('AP-17a el programa declara su esquema de color (claro u oscuro) desde una variable',
  reglas.some((x) => /^html\[data-la-diseno\],\s*html\[data-la-diseno\] #root \[data-la-contenedor\]$/.test(x.sel) && /color-scheme: var\(--la-esquema, light\);/.test(x.cuerpo)));
check('AP-17b Pulso y Órbita (sin colores propios) son oscuros',
  /html\[data-la-diseno="pulso"\] \{[^}]*--la-esquema: dark;/.test(css) &&
  /html\[data-la-diseno="orbita"\]:not\(\[data-la-paleta\]\):not\(\[data-la-personalizada\]\) #root \[data-la-contenedor\] \{[^}]*--la-esquema: dark(?: !important)?;/.test(css)); // AP-5D: la capa basta
check('AP-17c los colores propios dicen si son claros u oscuros',
  /"--la-esquema": r\.modo === "oscuro" \? "dark" : "light"/.test(motor) && /"--c-green", "--c-green-soft", "--la-esquema"\]/.test(motor));

// ---------- AP-18: la app instalada gira
check('AP-18 la app instalada no queda fija en vertical', !('orientation' in manifest) || manifest.orientation === 'any', String(manifest.orientation));

// ---------- AP-19, AP-20 y AP-96: inicio de empleados sin datos de más ni botones muertos
ambos('AP-19 «Pulso de ventas» solo para quien puede ver Resultados', (t) =>
  /const verVentasAP1B = puedeConsultar\("resultados"\);/.test(t) &&
  /verVentasAP1B && h\("article", \{ className: "la-panel-orbita-card" \},\s*h\("div", \{ className: "la-panel-orbita-card-head" \},\s*h\("div", null,\s*h\("h3", null, "Pulso de ventas"\)/.test(t));
ambos('AP-20 «Pendientes del día» solo trae lo que esa persona puede abrir', (t) =>
  /\]\.filter\(\(pendiente\) => puedeConsultar\(pendiente\.tab\)\)\.slice\(0, 4\);/.test(t));
ambos('AP-20b las cifras de Inicio llevan a su pantalla (el detalle viejo queda oculto con un diseño activo y el clic no hacía nada)', (t) => {
  const panel = funcion(t, 'PanelDiseno');
  const abre = panel.match(/onClick: \(\) => \{ if \(puedeConsultar\(item\.tab\)\) navegar\(item\.tab\); \}/g) || [];
  return abre.length === 2 && !/abrirIndicador\(item\)/.test(panel);
});
ambos('AP-96 el bloque de accesos no se pinta vacío y es un grupo con nombre', (t) =>
  /const accesosVisiblesAP1B = esOrbita \? accesos\.filter\(\(id\) => id === "venta"\) : accesos;/.test(t) &&
  /\(accesosVisiblesAP1B\.length > 0 \|\| verSalaAP1B\) && h\("div", \{ className: "la-panel-accesos", role: "group", "aria-label": "Accesos r\\xE1pidos" \}/.test(t));

// ---------- AP-21: botones sin palabras partidas
{
  const malas = reglas.filter((x) => /button(\s*,|\s*$|:)/.test(x.sel.split(',').pop()) && /overflow-wrap:\s*anywhere/.test(x.cuerpo) && !/strong/.test(x.sel));
  check('AP-21a ninguna regla de botones parte palabras (overflow-wrap: anywhere)', malas.length === 0, malas.map((m) => m.sel.slice(0, 90)).join(' | '));
  check('AP-21b en el móvil los botones, pestañas y enlaces cortan solo entre palabras',
    /html\[data-la-diseno\] #root main\[data-la-orbita-module\] :is\(button, \[role="button"\], \[role="tab"\], a, label\) \{\s*overflow-wrap: normal;\s*word-break: normal;\s*hyphens: none;/.test(css));
}

// ---------- AP-47: orden del foco
check('AP-47a la cabecera (buscar, avisos, perfil) va antes del contenido en el orden del Tab, como en pantalla',
  /function colocarCabeceraAntesDelContenido\(main\) \{[\s\S]*?marco\.insertBefore\(cabecera, main\)/.test(shell) &&
  /colocarCabeceraAntesDelContenido\(main\);/.test(shell));
{
  const malas = reglas.filter((x) => /\border\s*:/.test(x.cuerpo) && /(button|\[role="button"\]|\ba\b)/.test(x.sel.split(',').pop()) && !/print/.test(x.sel));
  check('AP-47b ningún botón cambia de sitio con «order» de CSS (se ve en un orden y el Tab va en otro)', malas.length === 0, malas.map((m) => m.sel.slice(0, 90)).join(' | '));
}

ambos('AP-47c en el Inicio de Órbita el código sigue el orden de la vista: cifras, resumen, secundarias y «Ver detalle operativo» al final', (t) => {
  const panel = funcion(t, 'PanelDiseno');
  const i = (txt) => panel.indexOf(txt);
  return i('className: "la-panel-indicadores"') > 0 && i('className: "la-panel-indicadores"') < i('className: "la-panel-orbita-resumen"') &&
    i('className: "la-panel-orbita-resumen"') < i('className: "la-panel-orbita-secundarios"') &&
    i('className: "la-panel-orbita-secundarios"') < i('className: "la-panel-orbita-detalle"') &&
    /const detalleOrbitaAP1B = /.test(panel) && /esOrbita && detalleOrbitaAP1B\.length > 0 && h\("div", \{ className: "la-panel-orbita-detalle" \}/.test(panel);
});
ambos('AP-47d en modo caja el código sigue el orden de la vista: TPV, Salir, modo de venta, herramientas, Vaciar', (t) =>
  /"TPV"\), !cajaOrbita && carrito\.length > 0 && [\s\S]{0,200}"Vaciar carrito"\), [\s\S]{0,260}"Salir del modo caja" : "Modo caja"\), cajaOrbita \? renderSelectorModoTPV\(\) : null, cajaOrbita \? import_react4\.default\.createElement\("div", \{ className: "tpv-caja-herramientas" \}[\s\S]{0,400}: null\) : null, cajaOrbita && carrito\.length > 0 && /.test(t));
check('AP-47e ni la barra del modo caja ni el Inicio de Órbita usan «order»',
  !reglas.some((x) => /(tpv-cabecera|tpv-caja-herramientas|la-panel-orbita-(secundarios|detalle))/.test(x.sel) && /\border\s*:/.test(x.cuerpo)) &&
  !/\.la-panel-orbita-(secundarios|detalle) \{[^}]*\border:/.test(css));

check('AP-47f la hoja de estilos no invierte filas ni columnas (column-reverse/row-reverse cambian el orden de lo que se ve, no el del Tab)',
  !/flex-direction:\s*(column|row)-reverse/.test(cssSinComentarios));
// AP-3C: detrás va el menú «⋯» del móvil (Importar y Ajuste), que no cambia el orden.
ambos('AP-47g en Productos el botón principal va primero en el código y en pantalla', (t) =>
  /className: "la-productos-acciones flex gap-2" \}, [^\n]*?createElement\(Btn, \{ onClick: \(\) => setShowForm\(\(s22\) => !s22\) \}, [^\n]*?" Nuevo producto"\), [^\n]*?" Importar \/ exportar"\), [\s\S]{0,400}?" Ajuste entre productos"\), [^\n]*?createElement\(MenuMasAP3C, [\s\S]{0,900}?\] \}\)\) \}, "Productos"\)/.test(t));

// ---------- AP-48: casillas
check('AP-48a las casillas con texto miden 24 px, con fondo de tarjeta y borde de control',
  reglas.some((x) => x.sel === 'html[data-la-diseno] #root main[data-la-orbita-module] label > input[type="checkbox"]' &&
    /width: 24px(?: !important)?;/.test(x.cuerpo) && /background: var\(--c-surface\)/.test(x.cuerpo) && /border: 2px solid var\(--c-border-control\)/.test(x.cuerpo) && /appearance: none;/.test(x.cuerpo)));
check('AP-48b la marca se ve solo cuando está marcada',
  reglas.some((x) => x.sel === 'html[data-la-diseno] #root main[data-la-orbita-module] label > input[type="checkbox"]:checked' && /background: var\(--c-accent-fill\)/.test(x.cuerpo)));
check('AP-48c la fila sigue siendo de 44 px para el dedo',
  reglas.some((x) => x.sel === 'html[data-la-diseno] #root main[data-la-orbita-module] label:has(> input[type="checkbox"])' && /min-height: var\(--la-control-height\)/.test(x.cuerpo)));

// ---------- AP-49: botones desactivados legibles y con motivo
ambos('AP-49a el botón desactivado no se apaga con opacidad ni gris: texto suave sobre tarjeta y borde discontinuo', (t) => {
  const btn = funcion(t, 'Btn');
  return btn && !/opacity: disabled \? 0\.45/.test(btn) && !/grayscale/.test(btn) && /disabled \? \{ background: C2\.surface, color: C2\.inkSoft, border: `1px dashed \$\{C2\.borderControl\}` \}/.test(btn);
});
// Entrega 2D (AP-55): el botón se llama «Abrir caja» y las frases hablan de caja y cajón.
ambos('AP-49b «Abrir caja» dice qué falta', (t) => /"Elige una caja para abrirla\."/.test(t) && /"Escribe el dinero del caj\\xF3n para abrir la caja\."/.test(t));

// ---------- AP-50: alto contraste de Windows
{
  const i = css.indexOf('@media (forced-colors: active)');
  const b = i < 0 ? '' : css.slice(i, i + 900);
  check('AP-50 en alto contraste el botón elegido lleva un borde de 3 px',
    /\[aria-pressed="true"\]/.test(b) && /\[aria-selected="true"\]/.test(b) && /\[aria-current="page"\]/.test(b) && /outline: 3px solid Highlight/.test(b));
}

// ---------- AP-51: nombre del local en el menú
check('AP-51a el nombre del local deja sitio al botón « y se corta con «…»',
  reglas.some((x) => x.sel === '.la-orbita-espacios-context' && /padding-inline-end: 52px/.test(x.cuerpo) && /text-overflow: ellipsis/.test(x.cuerpo) && /white-space: nowrap/.test(x.cuerpo)));
ambos('AP-51b y se puede leer entero al pasar el ratón', (t) => /className: "la-orbita-espacios-context la-orbita-espacios-label", title: contextoActivoPM15 \}/.test(t));

// ---------- Contrastes que axe marcaba como graves además de los de la lista
ambos('AX-1 los avisos rojos fijos usan el rojo de relleno y su tinta (antes 1,68:1 en Órbita)', (t) =>
  (t.match(/style: \{ background: C2\.redFill, color: C2\.onRed, position: "sticky", top: 0, zIndex: 40 \}/g) || []).length === 2 &&
  !/background: C2\.red, color: "#fff", position: "sticky"/.test(t));
ambos('AX-2 la cabecera de papel de Reportes y Resultados no usa el gris flojo #6B7A6E', (t) =>
  ['"Reportes y rotaci\\xF3n"), h("div", { className: "text-[12px]", style: { color: C2.inkSoft } }',
   '"Resultados"), h("div", { className: "text-[12px]", style: { color: C2.inkSoft } }'].every((x) => t.includes(x)));
ambos('AX-3 el ámbar del papel claro es #7A5A18 (antes 3,66:1)', (t) =>
  /"--c-amber": "#7A5A18",/.test(t) && /--c-amber: #7A5A18 !important;/.test(t) && !/#977022/.test(t));
check('AX-4 los botones de texto sin fondo propio no heredan el gris del navegador',
  // Dentro de :where() no pesa nada: gana a la hoja del navegador, pero no a los botones con fondo de cada diseño (Ascua).
  /:where\(html\[data-la-diseno\] #root main\[data-la-orbita-module\] button\.la-orbita-control:not\(\[style\*="background"\]\):not\(\[class\*="bg-"\]\)\) \{\s*background-color: transparent;/.test(css));
check('AX-5 los desplegables «Cómo se calcula» tienen zona de 24 px',
  reglas.some((x) => x.sel === 'html[data-la-diseno] #root main[data-la-orbita-module] summary' && /min-height: 24px/.test(x.cuerpo)));

// ---------- Fuente y espejo iguales en lo tocado
for (const nombre of ['SaltarContenidoAP1B', 'TituloPantallaAP1B', 'etiquetaPantallaAP1B', 'tituloDocumentoAP1B', 'Btn', 'PanelDiseno']) {
  check(`espejo igual: ${nombre}`, funcion(fuente, nombre) !== '' && funcion(fuente, nombre) === funcion(espejo, nombre));
}

console.log(`AP1B_ACCESIBILIDAD_CONTRACT=${fallos === 0 ? 'PASS' : 'FAIL'} fallos=${fallos}`);
process.exit(fallos === 0 ? 0 : 1);
