/**
 * Q26: «Operación» y «Gestión», en el menú, por debajo de 48 px.
 *
 *   node tests/rediseno/q26-selector-espacios-48-contract.mjs
 *
 * En la prueba de QA, los botones del selector de espacio medían 44 px de alto, mientras que el resto del
 * menú (módulos, pantallas, «Volver») ya medía 48 px (Q8). Se igualan a 48 px en los dos sitios donde salen:
 * el menú del móvil y la barra lateral de escritorio y tableta. Ninguna otra regla puede bajarlos.
 * Comprobado en Chromium (390, 820 y 1440 px): antes 44 px, ahora 48 px.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const css = await readFile(path.join(raiz, 'la-apariencia.css'), 'utf8');
let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

for (const sel of ['.la-orbita-mobile-space-switcher button', '.la-orbita-espacios-switcher button']) {
  const regla = css.split('\n').find((l) => l.trim().startsWith(sel + ' {'));
  check(`${sel}: la regla base existe`, !!regla);
  check(`${sel}: pide 48 px de alto`, !!regla && /min-height: 48px;/.test(regla), regla ? regla.trim().slice(0, 120) : '');
  // La regla general «html[data-la-diseno] #root button» manda con más prioridad y usa --la-control-height (44 px):
  // como los demás botones del menú, estos fijan la variable a 48 px.
  check(`${sel}: fija --la-control-height a 48 px`, !!regla && /--la-control-height: 48px;/.test(regla));
}
// Ninguna regla que toque estos botones baja el alto (height o min-height por debajo de 48 px).
const bajas = css.split('\n').filter((l) => /(space-switcher|espacios-switcher)[^{]*button[^{]*\{/.test(l) && /(?:^|[;{\s])(?:min-)?height:\s*(\d+(?:\.\d+)?)px/.test(l) && Number(l.match(/(?:^|[;{\s])(?:min-)?height:\s*(\d+(?:\.\d+)?)px/)[1]) < 48);
check('ninguna regla baja esos botones de 48 px', bajas.length === 0, bajas.map((l) => l.trim().slice(0, 100)).join(' | '));

if (fallos) { console.log(`\nQ26_SELECTOR_ESPACIOS_48=FAIL (${fallos})`); process.exit(1); }
console.log('\nQ26_SELECTOR_ESPACIOS_48=OK');
