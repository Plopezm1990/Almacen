#!/usr/bin/env node
// Entrega 2A de la auditoría de apariencia: el TPV en el móvil (AP-03, AP-04 y AP-22).
// docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md y 15_ENTREGA_2A.md.
// La medida de verdad es Chromium a 390 × 844 en los 9 diseños: primer producto por encima del píxel 260
// y el total visible al añadir. Esta prueba vigila en el código que cada arreglo sigue en su sitio,
// y arranca el marco real en jsdom para comprobar el menú del perfil en el móvil.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const leer = (r) => fs.readFileSync(path.join(raiz, r), 'utf8');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
const shell = leer('la-orbita-shell.js');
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

// ------------------------------------------------------------------ A. AP-22: cabecera del móvil en una línea de 56 px
const bloque = entre(css, '/* AP-2A: TPV en el móvil', '/* fin AP-2A */');
const sinComentarios = bloque.replace(/\/\*[\s\S]*?\*\//g, '');
check('A0. la-apariencia.css tiene el bloque AP-2A, al final para ganar a las reglas anteriores', !!bloque && css.indexOf('/* fin AP-2A */') > css.lastIndexOf('/* AP-1B'));
// AP-5D: sangría y !important quitados por las capas; la cascada se comprobó en Chromium
const movil = entre(sinComentarios.replace(/\n  \}/g, '\n}'), '@media (max-width: 767px)', '\n}'); // AP-5D: el bloque va sangrado dentro de su capa
const NC = 'html:not([data-tpv-caja="1"]) #root';
check('A1. en el móvil el marco reserva 56 px a la cabecera (no 164 ni 112), fuera del modo caja',
  movil.includes(`${NC} .la-orbita-shell {`) && /--la-shell-header-height: 56px;/.test(movil) && /grid-template-rows: 56px minmax\(0, 1fr\) auto;/.test(movil));
check('A2. la cabecera es una sola fila de 56 px con marca, local, buscar y perfil',
  new RegExp(`${NC.replace(/[[\]().*+?^$|\\]/g, '\\$&')} \\.la-orbita-header \\{[^}]*grid-template-rows: 56px;[^}]*min-height: 56px;`).test(movil)
  && /grid-template-columns: auto minmax\(0, 1fr\) 44px 44px;/.test(movil));
check('A3. Avisos y Apariencia salen de la cabecera del móvil (pasan al menú del perfil)',
  /\[data-la-orbita-alertas\], #root \.la-orbita-shell \.la-orbita-appearance \{ display: none(?: !important)?; \}/.test(movil));
check('A4. buscar queda como un botón de 44 × 44 con la lupa; el texto se oculta',
  /\.la-orbita-header-search \{[^}]*width: 44px;[^}]*height: 44px;/.test(movil) && /\.la-orbita-header-search-label \{ display: none; \}/.test(movil));
check('A5. la marca se queda pequeña: sin «Con L&A Suite» y con el logo a 36 px de alto',
  /\.la-orbita-brand \.la-marca-negocio-con \{ display: none; \}/.test(movil) && /\.la-orbita-brand-logo \{ width: 52px; height: 36px; \}/.test(movil)
  && /\.la-marca-negocio-cabecera \.la-marca-negocio-logo img \{ max-height: 36px; max-width: 72px; \}/.test(movil));
check('A6. los menús del local y del perfil se abren justo debajo de la cabecera nueva',
  /\.la-orbita-profile-menu, #root \.la-orbita-shell \.la-orbita-context-menu \{ inset-block-start: 52px; \}/.test(movil));
check('A7. la cabecera no se esconde al bajar (decisión: mover la rejilla al desplazar provoca toques equivocados)',
  !/translateY|transform:/.test(movil.split('.tpv-')[0] || ''));

// ------------------------------------------------------------------ B. AP-22: el menú del perfil recoge Avisos y Apariencia en el móvil
{
  const deps = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
  if (!deps) { console.error('CFG6_UI_DEPS no está definido: indica una carpeta con node_modules que contenga jsdom.'); process.exit(2); }
  const { JSDOM } = createRequire(path.join(path.resolve(deps), 'package.json'))('jsdom');
  const montar = async (esMovil, conAviso) => {
    const dom = new JSDOM(`<!doctype html><html data-la-diseno="claro"><head></head><body><div id="root"><div class="w-full min-h-[700px]" data-la-contenedor="claro">
      ${conAviso ? '<div id="aviso1" style="position: sticky; top: 0px; z-index: 40;">⚠ Un cambio no se ha podido guardar</div>' : ''}
      <aside><nav><button>Inicio</button><button>Cerrar sesión</button></nav></aside><main><h1>TPV</h1></main>
    </div></div></body></html>`, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://ejemplo.invalid/' });
    const { window } = dom;
    window.matchMedia = (q) => ({ matches: esMovil && /max-width:\s*767px/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    let abierto = 0;
    window.LAApariencia = { abrirEditor() { abierto += 1; } };
    let error = null;
    try { window.eval(shell); } catch (e) { error = e; }
    await new Promise((r) => setTimeout(r, 50));
    const doc = window.document;
    const perfil = doc.querySelector('.la-orbita-profile');
    perfil && perfil.click();
    const items = [...doc.querySelectorAll('.la-orbita-profile-menu [role="menuitem"]')];
    return { window, doc, error, perfil, items, textos: items.map((b) => b.textContent.trim()), abiertas: () => abierto };
  };
  const m = await montar(true, true);
  check('B0. el marco se monta en jsdom', !m.error && !!m.perfil, m.error && m.error.message);
  check('B1. en el móvil el menú del perfil empieza por «Avisos 1» y «Apariencia»', m.textos[0] === 'Avisos 1' && m.textos[1] === 'Apariencia', JSON.stringify(m.textos));
  check('B2. y conserva lo que ya tenía («Cerrar sesión»)', m.textos.includes('Cerrar sesión'), JSON.stringify(m.textos));
  const ap = m.items.find((b) => b.textContent.trim() === 'Apariencia');
  ap && ap.click();
  check('B3. «Apariencia» abre la ventana de Apariencia y cierra el menú', m.abiertas() === 1 && !m.doc.querySelector('.la-orbita-profile-menu') && m.perfil.getAttribute('aria-expanded') === 'false');
  m.window.close();
  const sinAviso = await montar(true, false);
  check('B4. sin avisos no aparece «Avisos» en el menú', sinAviso.textos[0] === 'Apariencia' && !sinAviso.textos.some((t) => /^Avisos/.test(t)), JSON.stringify(sinAviso.textos));
  sinAviso.window.close();
  const escritorio = await montar(false, true);
  check('B5. en tableta y ordenador el menú no cambia (Avisos y Apariencia siguen en la cabecera)',
    !escritorio.textos.includes('Apariencia') && !escritorio.textos.some((t) => /^Avisos/.test(t)) && !!escritorio.doc.querySelector('[data-la-orbita-appearance]'), JSON.stringify(escritorio.textos));
  escritorio.window.close();
}

// ------------------------------------------------------------------ C. AP-03: el primer producto sube por encima del píxel 260
const selector = (t) => entre(t, '  function renderSelectorModoTPV() {', '  async function confirmarVentaRapida()');
ambos('C1. el selector marca lo que sobra en el móvil (título y explicación, «Abrir arqueo y cierre») con clases propias', (t) => {
  const s = selector(t);
  return /className: "flex items-center justify-between gap-3 mb-2 tpv-modo-cabecera"/.test(s)
    && /"data-tpv-arqueo": "1", onClick: irACaja, className: "w-full rounded-lg px-3 py-2 mt-2 text-\[12px\] font-semibold tpv-modo-arqueo"/.test(s);
});
ambos('C2. «Sala / restaurante» se queda en «Sala» en el móvil (la parte larga va aparte)', (t) =>
  /}, "Sala", h3\("span", \{ className: "tpv-modo-largo" \}, " \/ restaurante"\)\)/.test(selector(t)));
ambos('C3. «Abrir arqueo y cierre» sigue en el móvil, debajo de los productos (Cajero/a no tiene Caja en la barra)', (t) =>
  /typeof irACaja === "function" \? import_react4\.default\.createElement\("button", \{ type: "button", "data-tpv-arqueo-movil": "1", onClick: irACaja, className: "w-full rounded-lg px-3 py-2 mt-3 text-\[12px\] font-semibold tpv-arqueo-movil"/.test(t)
  && t.indexOf('"data-tpv-arqueo-movil": "1"') > t.indexOf('className: "tpv-main"') && t.indexOf('"data-tpv-arqueo-movil": "1"') < t.indexOf('className: "tpv-side"'));
ambos('C4. «Vaciar carrito» de la cabecera lleva clase propia y la tarjeta «Carrito» tiene su «Vaciar» para el móvil', (t) =>
  /!cajaOrbita && carrito\.length > 0 && \/\* @__PURE__ \*\/ import_react4\.default\.createElement\(Btn, \{ small: true, variant: "ghost", claseExtra: "tpv-vaciar-cabecera", onClick: vaciarCarrito \}, "Vaciar carrito"\)/.test(t)
  && /"Carrito", import_react4\.default\.createElement\("button", \{ type: "button", className: "tpv-vaciar-movil", onClick: vaciarCarrito \}, "Vaciar"\)\)/.test(t));
ambos('C5. el buscador del TPV tiene nombre, lupa y un texto corto que cabe en 390 px', (t) => {
  const b = entre(t, '"data-tpv-buscar": "1" }', 'avisoEscaneo && ');
  return /className: "tpv-buscar-lupa", "aria-hidden": "true"/.test(b) && /"aria-label": "Buscar producto o escanear código"/.test(b)
    && /placeholder: (?:punteroFinoTpv \? )?"Buscar o escanear \(F2\)"/.test(b) && !/Escanea un c/.test(b);
});
const css2 = (n, re) => check(n, re.test(movil));
css2('C6. el título «TPV» queda solo para lectores de pantalla y «Vaciar carrito» sale de la cabecera',
  /\.tpv-cabecera > h2 \{ position: absolute; width: 1px; height: 1px;[^}]*clip: rect\(0 0 0 0\);/);
check('C6b. y el de la cabecera se oculta en el móvil', /\.tpv-cabecera \.tpv-vaciar-cabecera \{ display: none !important; \}/.test(movil));
check('C6c. la cabecera del TPV no deja su raya inferior bajo «Modo caja» en el móvil',
  /\.tpv-raiz > \.tpv-cabecera \{ grid-column: 1; grid-row: 1; margin-bottom: 8px; padding-bottom: 0; border-bottom: 0; \}/.test(movil));
css2('C7. «Modo caja» y el modo de venta comparten una sola fila',
  /\.tpv-raiz \{ display: grid; grid-template-columns: auto minmax\(0, 1fr\); column-gap: 8px; align-items: center; \}/);
check('C7b. el resto de bloques ocupa toda la anchura y el selector se coloca a la derecha de «Modo caja»',
  /\.tpv-raiz > \* \{ grid-column: 1 \/ -1; min-width: 0; \}/.test(movil) && /\.tpv-raiz > \.tpv-cabecera \{ grid-column: 1; grid-row: 1;/.test(movil) && /\.tpv-raiz > \.tpv-selector-modo \{ grid-column: 2; grid-row: 1; margin: 0 0 8px(?: !important)?;/.test(movil));
check('C7c. el selector del móvil es solo el par de botones de 44 px',
  /\.tpv-selector-modo :is\(\.tpv-modo-cabecera, \.tpv-modo-arqueo, \.tpv-modo-largo\) \{ display: none; \}/.test(movil)
  && /\.tpv-selector-modo \[role="group"\] \{ gap: 8px; \}/.test(movil));
check('C8. el arqueo de abajo y el «Vaciar» del carrito solo existen en el móvil y fuera del modo caja',
  /#root :is\(\[data-tpv-arqueo-movil\], \.tpv-vaciar-movil\) \{ display: none; \}/.test(sinComentarios)
  && /:is\(\[data-tpv-arqueo-movil\], \.tpv-vaciar-movil\) \{ display: block; \}/.test(movil));
check('C9. el buscador mide 44 px en el móvil y, en todas las anchuras, el texto empieza después de la lupa',
  /\[data-tpv-buscar\] input \{ min-height: 44px; padding-block: 8px(?: !important)?; \}/.test(movil)
  && /\n\s*html\[data-la-diseno\] #root \[data-tpv-buscar\] input \{ padding-inline-start: 40px !important; \}/.test(sinComentarios));

ambos('C10. la caja del terminal lleva clase propia, para que no ocupe sitio cuando no tiene nada que decir', (t) =>
  /return h\("div", \{ className: "mb-3 text-\[12px\] tpv-terminal-navegador", style: \{ color: C2\.inkSoft \} \},\n    terminal \? h\("p", \{ role: "status" \}, "Terminal de este navegador: "/.test(t));
check('C10b. vacía, la caja del terminal no deja hueco (en todas las anchuras)',
  /\n\s*#root \.tpv-terminal-navegador:empty \{ display: none; \}/.test(sinComentarios));
check('C11. en el móvil, los huecos entre bloques bajan de 12 a 8 px y la tira de categorías pierde el marco (los botones siguen en 44 px)',
  /\.tpv-raiz > \.tpv-capa > \.tpv-terminal-navegador \{ margin-bottom: 8px; \}/.test(movil)
  && /\.tpv-main > \[data-tpv-buscar\] \{ margin-bottom: 8px; \}/.test(movil)
  && /\.tpv-main > \[data-tpv-categorias\] \{ margin-bottom: 8px; padding: 0 !important; border: 0 !important; background: transparent !important; min-height: 44px; \}/.test(movil));

check('C11b. en el móvil, «Terminal de este navegador: …» es una línea de texto, no una caja de 44 px (los errores siguen en caja)',
  /\.tpv-terminal-navegador > \[role="status"\] \{ min-height: 0 !important; padding: 0 !important; border: 0 !important; background: transparent !important; line-height: 18px; \}/.test(movil)
  && !/\.tpv-terminal-navegador > \[role="alert"\]/.test(movil));

// ------------------------------------------------------------------ D. AP-04: el total a la vista al añadir, sin saltos
// Desde la 2B (AP-52) el aviso del borrador se llama «Tienes un pedido sin terminar» y solo sale al volver.
ambos('D1. el aviso del borrador va dentro de la columna de la cuenta, no encima de los productos', (t) => {
  const iActivo = t.indexOf('"Tienes un pedido sin terminar"');
  return iActivo > t.indexOf('className: "tpv-side"') && iActivo < t.indexOf('"Carrito"', t.indexOf('className: "tpv-side"'))
    && /estadoBorradorA06\?\.estado === "CADUCADO" \?/.test(t) && !/estadoBorradorA06\?\.estado === "ACTIVO" \? \/\* @__PURE__ \*\/ import_react4\.default\.createElement\(Card, \{ className: "mb-4", style: \{ background: C2\.accentSoft, border: "none" \} \},\n    \/\* @__PURE__ \*\/ import_react4\.default\.createElement\("div", \{ className: "text-\[12px\] font-semibold" \}, "Borrador local activo"\),\n[^\n]*\n  \) : estadoBorradorA06\?\.estado === "CADUCADO"/.test(t);
});
ambos('D2. la barra de abajo dice adónde lleva: «Ver carrito» (la tarjeta se llama «Carrito»)', (t) => {
  const d = entre(t, 'className: "tpv-dock ', '"Guardar")');
  return !!d && /"Ver carrito"/.test(d) && !/"Ver ticket"/.test(d);
});
check('D3. el aviso «Guardado en este equipo» sube por encima de la barra del total y no tapa «Guardar»',
  /body:has\(\[data-la-barra-inferior\]\):has\(\.tpv-dock\) #estado-guardado \{ bottom: calc\(150px \+ env\(safe-area-inset-bottom, 0px\)\) !important; \}/.test(movil));

// ------------------------------------------------------------------ E. espejo idéntico en lo que toca la 2A
{
  const trozos = (t) => [selector(t), entre(t, '  return /* @__PURE__ */ import_react4.default.createElement("div", { className: "tpv-raiz" }', '\nfunction ')];
  const [a, b] = [trozos(fuente), trozos(espejo)];
  check('E1. el espejo tiene el mismo selector y el mismo TPV que fuente.js', a[0] === b[0] && a[1] === b[1] && !!a[0] && !!a[1]);
}

if (fallos) { console.log(`\n${fallos} comprobación(es) fallida(s)`); process.exit(1); }
console.log('\nEntrega 2A (TPV en el móvil): todo correcto');
