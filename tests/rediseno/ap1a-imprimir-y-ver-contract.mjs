// Entrega 1A de la auditoría de apariencia (docs/auditoria-apariencia/11_PLAN_DE_MEJORA.md):
// «Imprimir y ver lo que no se ve».
//
//  AP-01  el ticket reimpreso desde «Ver historial completo» salía cortado o en blanco si la lista estaba desplazada
//  AP-02  «Total del mes» de Facturas de compra: cifras blancas sobre una tarjeta casi blanca
//  AP-08  Ctrl+P en una pantalla sin zona de papel (p. ej. Caja) sacaba una hoja en blanco
//  AP-09  «Reportes y rotación» impreso repetía la tabla de márgenes (la de pantalla y la de papel)
//  AP-10  la barra de abajo del móvil dejaba encendida la pestaña anterior
//  AP-44  en Órbita, la barra de abajo se quedaba sin ninguna pestaña encendida
//  AP-11  el aviso «Guardado en este equipo» tapaba «Resultados» y «Más» y usaba 11 px
//  AP-12  Caja y TPV en modo local enseñaban «Cannot read properties of null (reading 'from')»
//
// La medida real (PDF del ticket, contraste, posición del aviso) se hace en Chromium y se apunta en
// docs/auditoria-apariencia/13_ENTREGA_1A.md. Esta prueba vigila que el arreglo siga en el código.
//
//   node tests/rediseno/ap1a-imprimir-y-ver-contract.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
const shell = leer('la-orbita-shell.js');
const bootstrap = leer('index-storage-bootstrap.js');
const css = leer('la-apariencia.css');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + String(detalle).slice(0, 500) : ''}`);
}
function bloqueLlaves(t, desde) {
  const i = t.indexOf(desde);
  if (i < 0) return '';
  let n = 0, j = t.indexOf('{', i);
  for (; j < t.length; j++) { if (t[j] === '{') n++; else if (t[j] === '}') { n--; if (n === 0) { j++; break; } } }
  return t.slice(i, j);
}
const reglaGlobal = (t) => bloqueLlaves(t, '@media print {\n          @page { size: A4');
const funcionInterna = (t, nombre) => {
  const i = t.indexOf(`  async function ${nombre}(`);
  const j = i < 0 ? -1 : t.indexOf('\n  async function ', i + 20);
  return i < 0 || j < 0 ? '' : t.slice(i, j);
};

/* ---------------------------------------------------------------- AP-01 ticket */
for (const [nombre, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const g = reglaGlobal(t);
  check(`AP-01a [${nombre}] al imprimir el ticket, lo que lo contiene deja de desplazarse y de recortar`,
    /html\.ticket-printing body \*:has\(\.modal-ticket-impresion\)\s*\{[^}]*position: static !important;[^}]*overflow: visible !important;[^}]*transform: none !important;/.test(g), g.slice(0, 300));
  check(`AP-01b [${nombre}] el ticket se coloca arriba de la hoja, no dentro de la lista desplazada`,
    /\n\s*\.modal-ticket-impresion \{[^}]*position: absolute !important;[^}]*top: 0 !important;/.test(g));
  check(`AP-01c [${nombre}] la altura fija del ticket sigue en pie (rollo de 80 mm)`,
    g.includes('html, body, #root { margin: 0 !important; padding: 0 !important; height: var(--ticket-print-height, auto) !important;'));
}

check('AP-01d al imprimir el ticket o el arqueo, el velo oscuro de la ventana no sale en el papel (el tema pesaba más)',
  /@media print \{\s*html\[data-la-diseno\] #root \.la-ui-modal-backdrop:is\(\.modal-ticket-impresion, \.modal-arqueo-impresion\) \{[^}]*background: transparent !important;[^}]*backdrop-filter: none !important;/.test(css));
check('AP-01e el papel del ticket sale sin sombra ni borde de ventana',
  css.includes('html[data-la-diseno] #root .la-ui-modal-backdrop:is(.modal-ticket-impresion, .modal-arqueo-impresion) :is(.la-ui-modal, .la-orbita-dialog, .zona-impresion) { box-shadow: none !important; border-color: transparent !important; }'));

/* ---------------------------------------------------------- AP-08 hoja en blanco */
for (const [nombre, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const g = reglaGlobal(t);
  check(`AP-08a [${nombre}] ya no se oculta todo al imprimir: solo cuando hay una zona de papel`,
    !/\n\s*body \* \{ visibility: hidden !important; \}/.test(g) && g.includes('body:where(:has(.zona-impresion)) * { visibility: hidden !important; }'));
  check(`AP-08b [${nombre}] sin zona de papel se imprime la pantalla sin menú, cabecera ni barra de abajo`,
    /html:not\(\.ticket-printing\):not\(:has\(\.zona-impresion\)\) :is\([^)]*\.la-orbita-sidebar[^)]*\.la-orbita-header[^)]*\[data-la-barra-inferior\][^)]*\) \{ display: none !important; \}/.test(g));
  check(`AP-08c [${nombre}] sin zona de papel la pantalla crece y no se corta en la primera hoja`,
    /html:not\(\.ticket-printing\):not\(:has\(\.zona-impresion\)\)[^{]*main[^{]*\{[^}]*height: auto !important;[^}]*overflow: visible !important;/.test(g));
}

{
  const i = css.indexOf('html[data-la-diseno]:not(.ticket-printing):not(:has(.zona-impresion)) body #root [data-la-contenedor] {');
  const bloque = i < 0 ? '' : css.slice(i, css.indexOf('}', i));
  check('AP-08d sin zona de papel, la pantalla impresa sale en claro también en los diseños oscuros (Órbita, Pulso)',
    /@media print/.test(css.slice(Math.max(0, i - 400), i)) && /--c-bg: #FFFFFF !important;/.test(bloque) && /--c-surface: #FFFFFF !important;/.test(bloque) && /--c-ink: #17241C !important;/.test(bloque) && /color-scheme: light;/.test(bloque), bloque.slice(0, 200));
}

/* ------------------------------------------------------ AP-09 tabla repetida */
for (const [nombre, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const g = reglaGlobal(t);
  check(`AP-09 [${nombre}] la regla que fuerza tablas en el papel no resucita las tablas «solo pantalla»`,
    g.includes('html:not(.ticket-printing) .zona-impresion table:not(.solo-pantalla-h60),')
    && g.includes('html:not(.ticket-printing) .zona-impresion table.la-tabla-fichas:not(.solo-pantalla-h60) { display: table !important;')
    && !g.includes('html:not(.ticket-printing) .zona-impresion table,\n'));
}
check('AP-01/08/09 fuente.js y su espejo llevan la misma regla de impresión', reglaGlobal(fuente) !== '' && reglaGlobal(fuente) === reglaGlobal(espejo));

/* ---------------------------------------------------- AP-02 Total del mes */
for (const [nombre, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const i = t.indexOf('"Total del mes")');
  const tarjeta = i < 0 ? '' : t.slice(t.lastIndexOf('h(Card, { className: "mb-4"', i), t.indexOf('factura(s) confirmada(s)', i) + 60);
  check(`AP-02a [${nombre}] existe la tarjeta «Total del mes»`, tarjeta.length > 100);
  check(`AP-02b [${nombre}] sin colores escritos a mano (verde de menú, blanco, gris verdoso)`,
    tarjeta && !/C2\.chrome|"#fff"|#9CB6A9/i.test(tarjeta), tarjeta.slice(0, 400));
  check(`AP-02c [${nombre}] cifras con el color de texto y rótulos con el texto de apoyo`,
    /color: C2\.ink\b/.test(tarjeta) && /color: C2\.inkSoft/.test(tarjeta));
}

/* --------------------------------------------- AP-10 / AP-44 barra de abajo */
const fnShell = (n) => bloqueLlaves(shell, `function ${n}(`);
check('AP-10a el marco ya no toca qué pestaña está encendida al pulsar (lo decide la pantalla)',
  fnShell('marcarBarraInferior') !== '' && !/(set|remove)Attribute\("aria-current"/.test(fnShell('marcarBarraInferior')) && !/addEventListener\("click"/.test(fnShell('marcarBarraInferior')), fnShell('marcarBarraInferior'));
check('AP-10b el marco ya no enciende pestañas adivinando por el texto',
  !/setAttribute\("aria-current"/.test(fnShell('sincronizarBarraInferior')) && !/removeAttribute\("aria-current"/.test(fnShell('sincronizarBarraInferior')), fnShell('sincronizarBarraInferior'));
for (const [nombre, t] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const iBarra = t.indexOf('h("div", { "data-la-barra-inferior": ""');
  const orbita = t.slice(t.lastIndexOf('\nfunction ', iBarra), t.indexOf('function NavInferior('));
  const iNav = t.indexOf('function NavInferior(');
  const clasica = iNav < 0 ? '' : t.slice(iNav, t.indexOf('\nfunction ', iNav + 10));
  check(`AP-44a [${nombre}] Órbita: «Más» se enciende cuando la pantalla no está en la barra`,
    /const masActivoAP1A = !pestanasFijas\.some\(\(p\w*\) => p\w*\.id === tab\);/.test(orbita)
    && /onClick: abrirDirectorio, "aria-current": masActivoAP1A \? "page" : undefined/.test(orbita), orbita.slice(0, 200));
  check(`AP-10c [${nombre}] barra clásica: la pestaña de la pantalla dice que está activa`,
    /\{ key: it2\.id, type: "button", "aria-current": active \? "page" : undefined, onClick: \(\) => setTab\(it2\.id\)/.test(clasica));
  check(`AP-10d [${nombre}] barra clásica: «Más» se enciende cuando la pantalla no está en la barra`,
    /const masActivoAP1A = !pestanasFijas\.some\(\(p\w*\) => p\w*\.id === tab\);/.test(clasica)
    && /\{ type: "button", "aria-current": masActivoAP1A \? "page" : undefined, onClick: \(\) => setAbierto\(true\)/.test(clasica));
}
check('AP-10e en táctil, la pestaña tocada no se queda pintada como si estuviera activa (hover solo con ratón)',
  /@media \(hover: hover\) \{\s*\.la-orbita-bottom-item:hover \{/.test(css) && !/\.la-orbita-bottom-item\[aria-current="page"\],\n\.la-orbita-bottom-item:hover,/.test(css));
check('AP-10f la pestaña activa sigue teniendo su estilo', css.includes('.la-orbita-bottom-item[aria-current="page"]'));

/* ---------------------------------------------------------------- AP-11 aviso */
const cssText = (bootstrap.match(/el\.style\.cssText = "([^"]*)"/) || [])[1] || '';
check('AP-11a el aviso de guardado usa 12 px (nada por debajo de 12 px)', /font-size:12px/.test(cssText) && !/font-size:11px/.test(cssText), cssText);
check('AP-11b en el móvil el aviso sube por encima de la barra de abajo',
  /@media \(max-width: 767px\) \{\s*body:has\(\[data-la-barra-inferior\]\) #estado-guardado \{ bottom: calc\(76px \+ env\(safe-area-inset-bottom, 0px\)\) !important; \}/.test(css));

/* ---------------------------------------------------- AP-12 error en inglés */
const MENSAJE = 'Estás trabajando solo en este equipo. Para abrir una caja, inicia sesión.';
for (const n of ['listarCajasAperturaC01', 'abrirSesionCajaA10']) {
  const a = funcionInterna(fuente, n), b = funcionInterna(espejo, n);
  check(`AP-12a ${n} es igual en fuente.js y en su espejo`, a !== '' && a === b);
}
{
  const sandbox = {
    empresaDelLocalActivo: { id: 'EMP' }, localActivoId: 'LOCAL',
    window: { getSupabaseClient: async () => null },
    contextoTerminalA02: async (sb) => { sb.from('x'); return {}; },
    respuestaErrorA06: (error) => ({ ok: false, error: String(error?.message || error) }),
    uuidA02: () => 'id', todayISO: () => '2026-12-26'
  };
  vm.createContext(sandbox);
  for (const n of ['listarCajasAperturaC01', 'abrirSesionCajaA10']) vm.runInContext(funcionInterna(fuente, n), sandbox);
  const lista = await sandbox.listarCajasAperturaC01();
  check('AP-12b sin servidor (modo local), la lista de cajas lo dice en español', lista?.ok === false && lista.error === MENSAJE, JSON.stringify(lista));
  const abrir = await sandbox.abrirSesionCajaA10({ fondoInicial: 0, cajaId: 'A' });
  check('AP-12c sin servidor, abrir caja lo dice en español', abrir?.ok === false && abrir.error === MENSAJE, JSON.stringify(abrir));
  check('AP-12d ninguno enseña el error técnico en inglés', !/Cannot read properties/.test(JSON.stringify([lista, abrir])));
}

console.log(fallos ? `\nAP1A_IMPRIMIR_Y_VER_CONTRACT=FAIL fallos=${fallos}` : '\nAP1A_IMPRIMIR_Y_VER_CONTRACT=PASS');
process.exit(fallos ? 1 : 0);
