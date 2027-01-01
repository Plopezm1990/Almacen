// AP-5C (AP-89): ninguna regla de las hojas propias pide algo que el programa ya no pinta.
//
// Una regla cuyo selector exige una clase, un id o un atributo que no aparece en ningún
// archivo del programa no se puede aplicar nunca: es CSS muerto. Esta prueba lo busca en
// la-apariencia.css y la-pase.css, también en impresión, ventanas y cualquier ancho, porque
// no depende de qué pantallas se visiten.
//
// N1  0 selectores muertos en cada hoja (lo de dentro de :not(), :is(), :where() y :has() no obliga).
// N2  los nombres que el programa arma por partes («prefijo-${…}») cuentan como vivos.
// N3  la-apariencia.css no vuelve a crecer por encima del tope.
//
//   node tests/rediseno/ap5c-css-sin-uso-contract.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let fallos = 0;
const check = (nombre, ok, detalle) => {
  if (ok) console.log(`[OK]   ${nombre}`);
  else { fallos++; console.log(`[FAIL] ${nombre}${detalle === undefined ? '' : ' — ' + JSON.stringify(detalle).slice(0, 900)}`); }
};

// El programa: todo lo que se sirve (js, html, json), sin pruebas, documentos, servidor ni copias.
const FUERA = new Set(['node_modules', '.git', 'tests', 'docs', 'supabase', '.netlify-dist', '.github', 'source-recovery']);
let corpus = '';
(function recorrer(dir) {
  for (const f of readdirSync(dir)) {
    if (FUERA.has(f)) continue;
    const p = join(dir, f);
    const st = statSync(p);
    if (st.isDirectory()) recorrer(p);
    else if (/\.(js|mjs|html|json|webmanifest)$/.test(f)) corpus += readFileSync(p, 'utf8') + '\n';
  }
})(REPO);

const hay = (t) => {
  if (corpus.includes(t)) return true;
  for (let i = t.lastIndexOf('-'); i > 0; i = t.lastIndexOf('-', i - 1)) {
    const pre = t.slice(0, i + 1);
    if (corpus.includes(pre + '${') || corpus.includes(pre + '" +') || corpus.includes(pre + "' +")) return true;
  }
  return false;
};
const sinEscape = (s) => s.replace(/\\(.)/g, '$1');

function faltan(sel) {
  let s = sel;
  for (let k = 0; k < 4; k++) s = s.replace(/:(?:not|is|where|has)\((?:[^()]|\([^()]*\))*\)/g, ' ');
  const out = [];
  for (const m of s.matchAll(/\.((?:\\.|[\w-])+)/g)) { const c = sinEscape(m[1]); if (!/^\d/.test(c) && !hay(c)) out.push('.' + c); }
  for (const m of s.matchAll(/#((?:\\.|[\w-])+)/g)) { const c = sinEscape(m[1]); if (c !== 'root' && !hay(c)) out.push('#' + c); }
  for (const m of s.matchAll(/\[\s*([\w-]+)\s*(?:([~|^$*]?=)\s*["']?([^"'\]]*)["']?)?\s*[is]?\s*\]/g)) {
    if (!hay(m[1])) out.push(`[${m[1]}]`);
    else if (m[3] && m[2] === '=' && !/^(true|false|1|0)$/.test(m[3]) && !hay(m[3])) out.push(`[${m[1]}=${m[3]}]`);
  }
  return out;
}

// Lector mínimo: devuelve los selectores de cada regla (también anidados con &), sin @keyframes.
function reglas(css) {
  const t = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const res = [];
  const pila = [];
  let inicio = 0;
  let enCadena = null;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (enCadena) { if (ch === '\\') i++; else if (ch === enCadena) enCadena = null; continue; }
    if (ch === '"' || ch === "'") { enCadena = ch; continue; }
    if (ch === '{') {
      const pre = t.slice(inicio, i).trim();
      const enKeyframes = pila.some((p) => /^@(-\w+-)?keyframes/.test(p));
      if (pre && !pre.startsWith('@') && !enKeyframes) {
        const linea = t.slice(0, i).split('\n').length;
        const sels = []; let prof = 0, ult = 0;
        for (let j = 0; j < pre.length; j++) {
          if (pre[j] === '(' || pre[j] === '[') prof++;
          else if (pre[j] === ')' || pre[j] === ']') prof--;
          else if (pre[j] === ',' && prof === 0) { sels.push(pre.slice(ult, j).trim()); ult = j + 1; }
        }
        sels.push(pre.slice(ult).trim());
        res.push({ linea, sels });
      }
      pila.push(pre);
      inicio = i + 1;
    } else if (ch === '}') { pila.pop(); inicio = i + 1; }
    else if (ch === ';') inicio = i + 1;
  }
  return res;
}

for (const hoja of ['la-apariencia.css', 'la-pase.css']) {
  const lista = reglas(readFileSync(join(REPO, hoja), 'utf8'));
  const muertos = [];
  for (const r of lista) for (const s of r.sels) { const f = faltan(s); if (f.length) muertos.push(`${r.linea}: ${s.slice(0, 90)} → ${f.join(' ')}`); }
  check(`N1. ${hoja}: 0 selectores que piden algo que el programa no pinta (hay ${muertos.length} en ${lista.length} reglas)`, muertos.length === 0, muertos.slice(0, 12));
}

// N2: la comprobación no se equivoca con los nombres armados por partes.
check('N2. «la-ui-button-primary» y «la-marca-negocio-claro» se arman por partes y cuentan como vivos',
  hay('la-ui-button-primary') && hay('la-marca-negocio-claro') && !hay('la-ui-pagination-que-no-existe'));

// N3: la hoja no vuelve a crecer sin control.
const TOPE_BYTES = 298000; // AP-5D: +8.279 bytes por los envoltorios @layer y la sangría (con gzip solo +151); el tope sigue frenando que vuelva CSS sin uso
const bytes = statSync(join(REPO, 'la-apariencia.css')).size;
check(`N3. la-apariencia.css pesa como mucho ${TOPE_BYTES} bytes (pesa ${bytes})`, bytes <= TOPE_BYTES);

console.log(fallos === 0 ? '\nAP5C_CSS_SIN_USO=OK' : `\nAP5C_CSS_SIN_USO=FAIL (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);
