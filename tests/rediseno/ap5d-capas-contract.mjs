// AP-5D (AP-90): las hojas de estilo van por capas (@layer) y la-apariencia.css no vuelve a llenarse de !important.
//
// Orden de las capas, de menos a más fuerza: base < componentes < disenos < impresion.
// Con capas, una regla de «disenos» gana a una de «componentes» sin tener que subir la
// especificidad ni poner !important. Para que eso funcione, TODO el CSS propio tiene que
// estar en alguna capa: una regla sin capa gana a cualquier capa y rompería el orden.
//
// C1  la-apariencia.css declara el orden de las capas antes de cualquier regla.
// C2  ninguna regla de la-apariencia.css queda fuera de una capa (salvo @keyframes y @font-face).
// C3  solo se usan las cuatro capas, con esos nombres.
// C4  la-pase.css, el <style> de index.html y Tailwind (en la construcción) también van en capa.
// C5  los estilos que mete el programa al vuelo (archivos .js y fuente.js con su espejo) van en capa
//     y declaran el mismo orden (pueden cargarse antes que la hoja).
// C6  los !important de la-apariencia.css no suben del tope (eran 1.004 antes de la 5D).
//
//   node tests/rediseno/ap5d-capas-contract.mjs
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leer = (f) => readFileSync(join(REPO, f), 'utf8');
let fallos = 0;
const check = (nombre, ok, detalle) => {
  if (ok) console.log(`[OK]   ${nombre}`);
  else { fallos++; console.log(`[FAIL] ${nombre}${detalle === undefined ? '' : ' — ' + JSON.stringify(detalle).slice(0, 900)}`); }
};

const ORDEN = '@layer base, componentes, disenos, impresion;';
const CAPAS = new Set(['base', 'componentes', 'disenos', 'impresion']);
const TOPE_IMPORTANT = 706;

// Lector mínimo de CSS: cada bloque con su cabecera y la lista de cabeceras que lo contienen.
function bloques(css) {
  const s = css.replace(/\/\*[\s\S]*?\*\//g, (m) => ' '.repeat(m.length));
  const out = []; const pila = []; let inicio = 0; let comilla = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (comilla) { if (c === '\\') i++; else if (c === comilla) comilla = null; continue; }
    if (c === '"' || c === "'") { comilla = c; continue; }
    if (c === '{') { const cab = s.slice(inicio, i).trim(); out.push({ cab, padres: pila.slice(), pos: i }); pila.push(cab); inicio = i + 1; }
    else if (c === '}') { pila.pop(); inicio = i + 1; }
    else if (c === ';') inicio = i + 1;
  }
  return { out, sinComentarios: s };
}
const esRegla = (b) => !b.cab.startsWith('@') && !b.padres.some((p) => /^@(-webkit-)?keyframes\b/.test(p)) && !b.padres.some((p) => /^@font-face\b/.test(p));
const enCapa = (b) => b.padres.some((p) => /^@layer\s+[\w-]+$/.test(p));

// ── la-apariencia.css ─────────────────────────────────────────────────────────
const la = leer('la-apariencia.css');
const { out: B, sinComentarios } = bloques(la);
const posOrden = sinComentarios.indexOf(ORDEN);
const primera = B.find(esRegla);
check('C1 la-apariencia.css declara el orden de las capas antes de la primera regla', posOrden >= 0 && primera && posOrden < primera.pos, { posOrden });
const fuera = B.filter((b) => esRegla(b) && !enCapa(b)).map((b) => b.cab.slice(0, 90));
check('C2 ninguna regla de la-apariencia.css queda sin capa', B.filter(esRegla).length > 1000 && fuera.length === 0, { fuera: fuera.slice(0, 8), total: fuera.length });
const nombres = new Set(B.filter((b) => b.cab.startsWith('@layer')).map((b) => b.cab.replace(/^@layer\s+/, '')));
const declaradas = [...sinComentarios.matchAll(/@layer\s+([\w\s,-]+);/g)].map((m) => m[1].replace(/\s+/g, ' ').trim());
check('C3 solo las cuatro capas, con su nombre', nombres.size > 0 && [...nombres].every((n) => CAPAS.has(n)) && declaradas.every((d) => d === 'base, componentes, disenos, impresion'), { nombres: [...nombres], declaradas });
const important = (sinComentarios.match(/!\s*important/g) || []).length;
check(`C6 !important en la-apariencia.css: ${important} (tope ${TOPE_IMPORTANT}; antes de la 5D eran 1.004)`, important <= TOPE_IMPORTANT, { important });

// ── Otras hojas ───────────────────────────────────────────────────────────────
const pase = leer('la-pase.css');
const P = bloques(pase);
check('C4 la-pase.css: orden declarado y todas sus reglas en la capa componentes',
  P.sinComentarios.includes(ORDEN) && P.out.filter(esRegla).length > 10 && P.out.filter(esRegla).every((b) => b.padres.includes('@layer componentes')),
  { fuera: P.out.filter((b) => esRegla(b) && !b.padres.includes('@layer componentes')).map((b) => b.cab.slice(0, 60)).slice(0, 5) });
const index = leer('index.html');
const estilos = [...index.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
check('C4 index.html: su <style> va en la capa base con el orden declarado',
  estilos.length >= 1 && estilos.every((e) => { const x = bloques(e); return x.sinComentarios.includes(ORDEN) && x.out.filter(esRegla).every((b) => b.padres.includes('@layer base')); }), { estilos: estilos.length });
const build = leer('.github/scripts/build-netlify-publish.mjs');
check('C4 la construcción mete Tailwind en la capa base con el orden declarado',
  build.includes(ORDEN) && /@layer base \{/.test(build) && /tailwindOut/.test(build), null);

// ── Estilos que mete el programa ──────────────────────────────────────────────
const INYECTAN = ['dashboard-premium-v2.js', 'la-apariencia-editor.js', 'owner-bootstrap-prelock.js', 'plataforma-panel.js',
  'pm11-compra-mobile-layout-v1.js', 'pm11-compra-mobile-p10-v1.js', 'pm12-p09-historial-informes-movil-v1.js'];
for (const f of INYECTAN) {
  const src = leer(f);
  const n = (src.match(/createElement\(\s*['"]style['"]\s*\)/g) || []).length;
  check(`C5 ${f}: cada estilo que mete va en capa (${n})`, n > 0 && src.includes(ORDEN) && (src.match(/@layer componentes\{/g) || []).length >= n, { n });
}
for (const f of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = leer(f);
  const react = [...src.matchAll(/(?:import_react4\.default\.createElement|\bh)\("style", (?:null|\{[^}]*\}), ([^\n]{0,40})/g)];
  const sin = react.filter((m) => !m[1].startsWith('enCapa5D(')).map((m) => m[0].slice(0, 90));
  check(`C5 ${f}: los ${react.length} <style> de pantallas pasan por enCapa5D`, react.length >= 10 && sin.length === 0, { sin });
  check(`C5 ${f}: enCapa5D declara el orden y usa la capa componentes`, /function enCapa5D\(css\) \{\s*return "@layer base, componentes, disenos, impresion;@layer componentes\{" \+ css \+ "\}";\s*\}/.test(src), null);
}

console.log(fallos ? `\n${fallos} comprobación(es) fallan` : '\nTodo correcto');
process.exit(fallos ? 1 : 0);
