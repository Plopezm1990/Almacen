// APAR-1 (auditoría de «Apariencia de la empresa», entrega 1): el color elegido llega a todo el
// programa y siempre se lee.
//
// El problema (docs/auditoria-apariencia-empresa/02_PROBLEMAS_Y_MEJORAS.md, A01–A04):
//  A01  el contenedor del programa volvía a declarar los colores de Oliva y tapaba los elegidos;
//  A02  se podían guardar colores ilegibles y la propia ventana de apariencia dejaba de leerse;
//  A03  el diseño Rumbo dejaba Inicio vacío;
//  A04  con una paleta, error, aviso y correcto seguían con los colores del diseño y no se leían.
//
// E  fuente.js y su copia legible: los colores de reserva solo valen sin apariencia de empresa;
//    las dos copias son idénticas; todo diseño sin portada propia usa la de Claro.
// C  los 9 diseños y las 6 paletas (63 combinaciones) y 4.096 colores propios cumplen los mínimos:
//    texto 4,5:1; botón 3:1 con el fondo y su texto 4,5:1; bordes y foco 3:1; avisos 4,5:1.
// R  el motor real (la-apariencia.js) en jsdom: lo que escribe en la página es lo calculado.
// V  la ventana de apariencia tiene colores propios y legibles, elija lo que elija el propietario.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/rediseno/apar1-apariencia-color-contract.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const depsDir = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
if (!depsDir) {
  console.error('CFG6_UI_DEPS no está definido: indica una carpeta con node_modules (jsdom).');
  process.exit(2);
}
const require = createRequire(join(resolve(depsDir), 'package.json'));
const { JSDOM } = require('jsdom');

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
const motorJs = leer('la-apariencia.js');
const editorJs = leer('la-apariencia-editor.js');
const hoja = leer('la-apariencia.css');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 600)) : ''}`);
}

/* ------------------------------------------------------------ color (WCAG) */
function rgb(hex) {
  const h = String(hex).trim().replace('#', '');
  const v = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16));
}
function lum(hex) {
  const c = rgb(hex).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const esHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || '').trim());

/* Mínimos que debe cumplir cualquier juego completo de colores del programa. */
const REGLAS = [
  ['texto sobre fondo', '--c-ink', '--c-bg', 4.5],
  ['texto sobre tarjetas', '--c-ink', '--c-surface', 4.5],
  ['texto suave sobre fondo', '--c-ink-soft', '--c-bg', 4.5],
  ['texto suave sobre tarjetas', '--c-ink-soft', '--c-surface', 4.5],
  ['enlaces sobre fondo', '--c-accent', '--c-bg', 4.5],
  ['enlaces sobre tarjetas', '--c-accent', '--c-surface', 4.5],
  ['enlaces sobre su fondo suave', '--c-accent', '--c-accent-soft', 4.5],
  ['botón frente al fondo', '--c-accent-fill', '--c-bg', 3],
  ['botón frente a tarjetas', '--c-accent-fill', '--c-surface', 3],
  ['texto del botón', '--c-on-accent', '--c-accent-fill', 4.5],
  ['borde de control sobre fondo', '--c-border-control', '--c-bg', 3],
  ['borde de control sobre tarjetas', '--c-border-control', '--c-surface', 3],
  ['foco sobre fondo', '--c-focus-ring', '--c-bg', 3],
  ['foco sobre tarjetas', '--c-focus-ring', '--c-surface', 3],
  ['error sobre tarjetas', '--c-red', '--c-surface', 4.5],
  ['error sobre fondo', '--c-red', '--c-bg', 4.5],
  ['error sobre su fondo suave', '--c-red', '--c-red-soft', 4.5],
  ['texto del botón de error', '--c-on-red', '--c-red-fill', 4.5],
  ['aviso sobre tarjetas', '--c-amber', '--c-surface', 4.5],
  ['aviso sobre fondo', '--c-amber', '--c-bg', 4.5],
  ['aviso sobre su fondo suave', '--c-amber', '--c-amber-soft', 4.5],
  ['texto del botón de aviso', '--c-on-amber', '--c-amber-fill', 4.5],
  ['correcto sobre tarjetas', '--c-green', '--c-surface', 4.5],
  ['correcto sobre fondo', '--c-green', '--c-bg', 4.5],
  ['correcto sobre su fondo suave', '--c-green', '--c-green-soft', 4.5],
  ['texto del menú', '--c-on-chrome', '--c-chrome', 4.5]
];
/* Valores que el programa usa si un juego no declara un color (C2 en fuente.js y :root de la hoja). */
const RESERVA = { '--c-green': '#166534', '--c-green-soft': '#E3F4E8', '--c-on-chrome': '#FFFFFF' };
function incumple(tokens) {
  const t = { ...RESERVA, ...tokens };
  const malos = [];
  for (const [nombre, a, b, min] of REGLAS) {
    if (!esHex(t[a]) || !esHex(t[b])) { malos.push(`${nombre}: falta ${!esHex(t[a]) ? a : b}`); continue; }
    const r = ratio(t[a], t[b]);
    if (r < min) malos.push(`${nombre} ${r.toFixed(2)} < ${min}`);
  }
  return malos;
}
function bloqueCss(texto, selector) {
  const i = texto.indexOf(selector + ' {');
  if (i < 0) return null;
  const j = texto.indexOf('}', i);
  const tokens = {};
  for (const m of texto.slice(i, j).matchAll(/(--c-[a-z-]+)\s*:\s*(#[0-9A-Fa-f]{3,6})/g)) tokens[m[1]] = m[2];
  return tokens;
}

/* -------------------------------------------------------------- E estático */
const ESTILO_CLARO = ':root, html:not([data-la-diseno]) [data-tema="claro"] {';
const ESTILO_OSCURO = 'html:not([data-la-diseno]) [data-tema="oscuro"] {';
for (const [nombre, texto] of [['fuente.js', fuente], ['copia legible', espejo]]) {
  check(`E1 ${nombre}: los colores claros de reserva no tapan la apariencia de la empresa`,
    texto.includes(ESTILO_CLARO) && !texto.includes(':root, [data-tema="claro"] {'));
  check(`E2 ${nombre}: los colores oscuros de reserva no tapan la apariencia de la empresa`,
    texto.includes(ESTILO_OSCURO) && !/\n\s*\[data-tema="oscuro"\] \{/.test(texto));
}
function extraer(texto, inicio, fin) {
  const i = texto.indexOf(inicio);
  if (i < 0) return null;
  const j = texto.indexOf(fin, i);
  return j < 0 ? null : texto.slice(i, j + fin.length);
}
const piezaEstilo = (t) => extraer(t, ESTILO_CLARO, ':focus-visible {');
check('E3 fuente.js y su copia legible tienen la misma pieza de colores', piezaEstilo(fuente) && piezaEstilo(fuente) === piezaEstilo(espejo));
const piezaPanel = (t) => extraer(t, 'const PANELES_REDISENO = {', '\n}\n');
const piezaPanelPara = (t) => extraer(t, 'function panelRedisenoPara(', '\n}\n');
check('E4 fuente.js y su copia legible eligen la portada igual', piezaPanelPara(fuente) && piezaPanelPara(fuente) === piezaPanelPara(espejo) && piezaPanel(fuente) === piezaPanel(espejo));
check('E5 la portada del diseño se elige con panelRedisenoPara', /const panel = panelRedisenoPara\(diseno\);/.test(fuente) && /const panel = panelRedisenoPara\(diseno\);/.test(espejo));
if (piezaPanel(fuente) && piezaPanelPara(fuente)) {
  const panelRedisenoPara = new Function(piezaPanel(fuente) + '\n' + piezaPanelPara(fuente) + '\nreturn panelRedisenoPara;')();
  const claro = panelRedisenoPara('claro');
  const malos = ['oliva', 'claro', 'pulso', 'patio', 'rumbo', 'sello', 'orbita', 'inventado']
    .filter((d) => { const p = panelRedisenoPara(d); return !p || !Array.isArray(p.indicadores) || !p.indicadores.length || !p.accesos.length; });
  check('E6 todos los diseños con portada del programa tienen contenido (también Rumbo y uno desconocido)', malos.length === 0, malos);
  check('E7 Rumbo y un diseño desconocido usan la portada de Claro', panelRedisenoPara('rumbo') === claro && panelRedisenoPara('inventado') === claro);
  check('E8 Ascua y Pase siguen con su panel de servicio (no se les pone otra portada encima)', panelRedisenoPara('ascua') === null && panelRedisenoPara('pase') === null);
} else {
  check('E6 existe panelRedisenoPara', false);
}

/* --------------------------------------------- C diseños tal como vienen */
const DISENOS = ['oliva', 'claro', 'pulso', 'patio', 'rumbo', 'sello', 'orbita', 'ascua', 'pase'];
for (const d of DISENOS) {
  const t = bloqueCss(hoja, `html[data-la-diseno="${d}"]`);
  const malos = t ? incumple(t) : ['no hay bloque'];
  check(`C1 diseño ${d} tal como viene: todos los colores se leen`, malos.length === 0, malos);
}

/* ------------------------------------------------------- R motor en jsdom */
const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', { url: 'https://preview.test/', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.eval(motorJs);
const M = w.LAApariencia;
check('R0 el motor expone tokensDe', typeof M?.tokensDe === 'function');
if (typeof M?.tokensDe === 'function') {
  /* Con paleta, el resultado ya no depende del diseño: el motor escribe el juego completo. */
  const sinCumplir = [];
  for (const d of DISENOS) for (const p of M.PALETAS) {
    const malos = incumple(M.tokensDe({ diseno: d, paleta: p.id }));
    if (malos.length) sinCumplir.push(`${d}+${p.id}: ${malos[0]}`);
  }
  check(`C2 las ${DISENOS.length * M.PALETAS.length} combinaciones de diseño y paleta se leen`, sinCumplir.length === 0, `${sinCumplir.length} fallan; ${sinCumplir.slice(0, 4).join(' | ')}`);

  /* 4.096 combinaciones de seis colores propios, repetibles (semilla fija). */
  let semilla = 20261226;
  const azar = () => { semilla = (semilla * 1103515245 + 12345) % 2147483648; return semilla / 2147483648; };
  const hexAzar = () => '#' + [0, 0, 0].map(() => Math.floor(azar() * 256).toString(16).padStart(2, '0')).join('').toUpperCase();
  const propios = [];
  for (let i = 0; i < 4096; i++) {
    const c = { fondo: hexAzar(), tarjetas: hexAzar(), texto: hexAzar(), enlaces: hexAzar(), boton: hexAzar(), detalle: hexAzar() };
    const malos = incumple(M.tokensDe({ diseno: DISENOS[i % DISENOS.length], colores: c }));
    if (malos.length) propios.push(`${JSON.stringify(c)}: ${malos[0]}`);
  }
  check('C3 4.096 combinaciones de colores propios se leen', propios.length === 0, `${propios.length} fallan; ${propios.slice(0, 2).join(' | ')}`);

  /* Los casos de la auditoría, uno a uno. */
  const CASOS = {
    'texto casi blanco sobre blanco': { fondo: '#FFFFFF', tarjetas: '#FFFFFF', texto: '#FAFAFA', enlaces: '#2255AA', boton: '#123B2D', detalle: '#DDDDDD' },
    'botón igual que el fondo': { fondo: '#FFFFFF', tarjetas: '#FFFFFF', texto: '#111111', enlaces: '#2255AA', boton: '#FFFFFF', detalle: '#DDDDDD' },
    'fondo rojo': { fondo: '#FF0000', tarjetas: '#FF0000', texto: '#FFFFFF', enlaces: '#FFFFFF', boton: '#FF1111', detalle: '#CC0000' },
    'botón amarillo sobre blanco': { fondo: '#FFFFFF', tarjetas: '#FFFFFF', texto: '#111111', enlaces: '#2255AA', boton: '#FFF200', detalle: '#DDDDDD' },
    'gris medio en todo': { fondo: '#808080', tarjetas: '#808080', texto: '#808080', enlaces: '#808080', boton: '#808080', detalle: '#808080' },
    'fondo oscuro y tarjetas blancas': { fondo: '#101010', tarjetas: '#FFFFFF', texto: '#EEEEEE', enlaces: '#88AAFF', boton: '#FF4B32', detalle: '#333333' },
    'amarillo y rosa de la auditoría': { fondo: '#FFF200', tarjetas: '#FFFFFF', texto: '#111111', enlaces: '#FF00AA', boton: '#FF00AA', detalle: '#999999' }
  };
  for (const [nombre, c] of Object.entries(CASOS)) {
    const malos = incumple(M.tokensDe({ diseno: 'claro', colores: c }));
    check(`C4 caso «${nombre}»: se corrige y se lee`, malos.length === 0, malos);
  }

  /* El propietario sabe que se ha corregido. */
  const r = M.resolverColores(CASOS['texto casi blanco sobre blanco']);
  check('C5 la corrección queda anotada para poder decírselo al propietario', r?.ajustes?.texto === true && r.texto !== '#FAFAFA', r?.ajustes);
  check('C6 tras corregir, el editor ya no encuentra combinaciones ilegibles', M.revisarContraste(CASOS['botón igual que el fondo']).length === 0, M.revisarContraste(CASOS['botón igual que el fondo']));
  check('C7 unos colores que ya se leen no se tocan', (() => {
    const bien = { fondo: '#F6F8FC', tarjetas: '#FFFFFF', texto: '#17263B', enlaces: '#244EBC', boton: '#213760', detalle: '#D9E2EF' };
    const t = M.tokensDe({ diseno: 'claro', colores: bien });
    return t['--c-bg'] === bien.fondo && t['--c-surface'] === bien.tarjetas && t['--c-ink'] === bien.texto && t['--c-accent'] === bien.enlaces && t['--c-accent-fill'] === bien.boton;
  })());

  /* R: lo que el motor escribe en la página es exactamente el juego calculado. */
  M.aplicar({ diseno: 'claro', colores: CASOS['amarillo y rosa de la auditoría'] }, 'prueba');
  const html = w.document.documentElement;
  const esperado = M.tokensDe({ diseno: 'claro', colores: CASOS['amarillo y rosa de la auditoría'] });
  const distintos = Object.entries(esperado).filter(([k, v]) => html.style.getPropertyValue(k).trim().toUpperCase() !== String(v).toUpperCase()).map(([k]) => k);
  // AP-1B (AP-17): el juego lleva también --la-esquema (claro u oscuro, para color-scheme): 26.
  check('R1 al aplicar unos colores propios, la página recibe el juego completo calculado (26 colores)', distintos.length === 0 && Object.keys(esperado).length === 26, { distintos, total: Object.keys(esperado).length });
  check('R2 el juego completo incluye error, aviso, correcto y el texto del menú', ['--c-red', '--c-amber', '--c-green', '--c-green-soft', '--c-on-chrome', '--c-red-fill', '--c-amber-fill'].every((k) => html.style.getPropertyValue(k)));
  M.aplicar({ diseno: 'pulso', paleta: 'ascua' }, 'prueba');
  check('R3 al cambiar a una paleta clara sobre un diseño oscuro, error y aviso cambian a los de fondo claro',
    ratio(html.style.getPropertyValue('--c-red'), html.style.getPropertyValue('--c-surface')) >= 4.5 && ratio(html.style.getPropertyValue('--c-amber'), html.style.getPropertyValue('--c-surface')) >= 4.5);
  M.aplicar({ diseno: 'claro' }, 'prueba');
  check('R4 sin paleta ni colores propios, mandan los colores del diseño (no queda nada escrito a mano)', !html.style.getPropertyValue('--c-bg') && !html.style.getPropertyValue('--c-red'));
}

/* ------------------------------------------- V ventana con colores propios */
const m = editorJs.match(/"\.la-ed-fondo,\.la-ed-lanzador\{([^"]*)\}"/);
check('V1 la ventana de apariencia declara sus propios colores', Boolean(m));
if (m) {
  const tokens = {};
  for (const x of m[1].matchAll(/(--c-[a-z-]+):(#[0-9A-Fa-f]{6})/g)) tokens[x[1]] = x[2];
  const necesarios = ['--c-bg', '--c-surface', '--c-ink', '--c-ink-soft', '--c-divider', '--c-border-control', '--c-accent', '--c-accent-fill', '--c-on-accent', '--c-accent-soft', '--c-focus-ring', '--c-amber', '--c-amber-soft', '--c-red', '--c-red-soft'];
  check('V2 la ventana fija todos los colores que usa', necesarios.every((k) => tokens[k]), necesarios.filter((k) => !tokens[k]));
  const reglas = incumple({ ...tokens, '--c-red-fill': '#A32620', '--c-on-red': '#FFFFFF', '--c-amber-fill': '#7A4B00', '--c-on-amber': '#FFFFFF', '--c-green': '#17663A', '--c-green-soft': '#E5F4EB', '--c-chrome': '#1F4E8C' });
  check('V3 los colores propios de la ventana se leen', reglas.length === 0, reglas);
}

/* ------------------------------- M menú y barra inferior con colores propios */
// Con colores propios el menú puede ser claro y las tarjetas rosas: lo que va
// sobre el menú usa el texto del menú, y la barra inferior del móvil (que es la
// de las tarjetas) no se pinta con el color del menú.
check('M1 la barra inferior del móvil no toma el color del menú',
  /> \.md\\:hidden:not\(\[data-la-barra-inferior\]\)\s*\{\s*background: var\(--c-chrome\)/.test(hoja)
  && !/> \.md\\:hidden \{\s*background: var\(--c-chrome\)/.test(hoja));
check('M2 lo que va sobre el menú en Órbita usa el texto del menú',
  /\[data-la-contenedor\] > aside,[^{]*\{\s*background: var\(--c-chrome\) !important;\s*color: var\(--c-on-chrome/.test(hoja));
check('M3 el contador del menú de Claro usa el texto del menú',
  /\.la-orbita-sidebar \.la-claro-cuenta \{ color: var\(--c-on-chrome/.test(hoja));
check('M4 el nombre del local en el menú de Claro usa el texto del menú',
  /\.la-orbita-sidebar > \.la-claro-marca \{ color: var\(--c-on-chrome/.test(hoja));
check('M5 los títulos de grupo del menú no usan un gris fijo',
  !fuente.includes('style: { color: "#7E9186" }') && fuente.includes('color-mix(in srgb, var(--c-on-chrome, #FFFFFF) 78%, transparent)'));

console.log(fallos ? `\n${fallos} comprobación(es) fallan.` : '\nTodo correcto.');
process.exit(fallos ? 1 : 0);
