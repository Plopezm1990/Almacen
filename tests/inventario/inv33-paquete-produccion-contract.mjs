// INV-33 + INV-37 (fase 5, entrega 1): el paquete para producción está atado a lo que se probó en QA.
//
//   node tests/inventario/inv33-paquete-produccion-contract.mjs
//
// Comprueba, sin base de datos:
//   P1. La migración tiene la huella que dice el README del paquete (la misma que en QA).
//   P2. La comprobación previa y la posterior solo leen.
//   P3. La posterior lista todas las funciones que crea o cambia la migración, y cada huella es la del
//       cuerpo de su definición (si alguien cambia la migración, esta prueba falla).
//   P4. La previa espera la misma «Fusionar» que la propia migración (la de INV-35b, la de producción hoy).
//   P5. El «deshacer» tiene la huella que dice el README y deja «Fusionar» como la espera la previa.
//   P6. El README dice el orden y las versiones del programa que van con el paquete, iguales a index.html.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { definicion } from '../helpers/sql-definicion.mjs';

const leer = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
const md5 = (t) => createHash('md5').update(t).digest('hex');
let fallos = 0;
const check = (n, ok, d = '') => { if (!ok) fallos++; console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${n}${!ok && d ? ' — ' + d : ''}`); };
const existe = (rel) => { try { leer(rel); return true; } catch { return false; } };

const DIR = 'supabase/production-migrations/inventario-fase5/';
const MIG = 'supabase/migrations/20261228100000_inv33_unidades_equivalentes.sql';
const HUELLA_MIG = '576f93d9ef9c618e6dd69b236b64e1eb';
const PRE = 'PREFLIGHT_E1_unidades_solo_lectura.sql';
const POST = 'POSTFLIGHT_E1_unidades_solo_lectura.sql';
const DESHACER = 'R33_deshacer_inv33_unidades_equivalentes.sql';
const FUSION = 'public.inv35_fusionar_productos';

for (const f of ['README.md', PRE, POST]) check(`0. existe ${DIR}${f}`, existe(DIR + f));
if (fallos) { console.log(`\nINV33_PAQUETE_PRODUCCION=FAIL (${fallos})`); process.exit(1); }

const readme = leer(DIR + 'README.md');
const seccion = (() => { const i = readme.indexOf('## Entrega 1 · Paquete para producción'); if (i < 0) return ''; const j = readme.indexOf('\n## ', i + 5); return readme.slice(i, j > 0 ? j : undefined); })();
check('0. el README tiene la sección «Entrega 1 · Paquete para producción»', seccion.length > 0);

// P1
const mig = leer(MIG);
check(`P1 ${MIG.split('/').pop()}: huella ${HUELLA_MIG} en el README`, md5(mig) === HUELLA_MIG && seccion.includes(HUELLA_MIG), md5(mig));

// P2
const sinComentarios = (t) => t.replace(/--[^\n]*/g, '').replace(/'[^']*'/g, "''");
const ESCRITURA = /\b(insert|update|delete|create|alter|drop|grant|revoke|truncate|perform|execute|copy|call|do|set)\b/i;
for (const f of [PRE, POST]) {
  const t = sinComentarios(leer(DIR + f));
  const m = t.match(ESCRITURA);
  check(`P2 ${f} solo lee`, !m && /^\s*(with|select)\b/i.test(t), m ? m[0] : '');
  const h = md5(leer(DIR + f));
  check(`P2 ${f}: huella ${h} en el README`, seccion.includes(h));
}

// P3
const creadas = new Set([...mig.matchAll(/create\s+(?:or\s+replace\s+)?function\s+((?:public|private)\.[a-z0-9_]+)\s*\(/gi)].map((m) => m[1].toLowerCase()));
const post = leer(DIR + POST);
const esperadas = [...post.matchAll(/\('((?:public|private)\.[a-z0-9_]+)\([^']*\)', '([0-9a-f]{32})', (true|false)\)/g)].map((m) => ({ nombre: m[1], huella: m[2], web: m[3] === 'true' }));
const enPost = new Set(esperadas.map((e) => e.nombre));
check('P3a la posterior lista todas las funciones de la migración', creadas.size === 2 && [...creadas].every((n) => enPost.has(n)) && esperadas.length === creadas.size,
  `creadas ${[...creadas].join(', ')} · en la posterior ${[...enPost].join(', ')}`);
for (const e of esperadas) {
  const real = md5(definicion(mig, e.nombre).cuerpo);
  check(`P3 huella de ${e.nombre}`, real === e.huella, `en la migración: ${real}`);
  const permiso = new RegExp(`grant\\s+execute\\s+on\\s+function\\s+${e.nombre.replace('.', '\\.')}\\([^)]*\\)\\s+to\\s+authenticated`, 'i').test(mig);
  check(`P3 permiso web de ${e.nombre} = ${e.web}`, permiso === e.web);
}
const huellaPostMig = (mig.match(/\$postflight\$[\s\S]*?is distinct from '([0-9a-f]{32})'/) || [])[1];
const fusionPost = esperadas.find((e) => e.nombre === FUSION);
check('P3b la huella de «Fusionar» en la posterior es la que comprueba la propia migración', !!fusionPost && fusionPost.huella === huellaPostMig, `${fusionPost && fusionPost.huella} / ${huellaPostMig}`);

// P4
const pre = leer(DIR + PRE);
const huellaPreMig = (mig.match(/\$preflight\$[\s\S]*?is distinct from '([0-9a-f]{32})'/) || [])[1];
check('P4a la migración comprueba la «Fusionar» de antes', /^[0-9a-f]{32}$/.test(huellaPreMig || ''), String(huellaPreMig));
check(`P4 la previa espera «Fusionar» = ${huellaPreMig}`, new RegExp(`inv35_fusionar_productos\\([^)]*\\)'\\)\\)\\s*=\\s*'${huellaPreMig}'`).test(pre));
check('P4b la previa comprueba que INV-33 no está aplicada', /to_regprocedure\('private\.inv33_unidad_canonica\(text\)'\)\s+is\s+null/i.test(pre));

// P5
const des = leer(DIR + DESHACER);
check(`P5 ${DESHACER}: huella en el README`, seccion.includes(md5(des)), md5(des));
check('P5b el deshacer deja «Fusionar» con la huella que espera la previa', md5(definicion(des, FUSION).cuerpo) === huellaPreMig, md5(definicion(des, FUSION).cuerpo));

// P6
const index = leer('index.html');
const vFuente = (index.match(/fuente\.js\?v=([a-z0-9-]+)/) || [])[1];
const vMotor = (index.match(/inventario-motor-stock-v1\.js\?v=([a-z0-9-]+)/) || [])[1];
check(`P6 el README nombra fuente.js?v=${vFuente}`, !!vFuente && seccion.includes(`fuente.js?v=${vFuente}`));
check(`P6 el README nombra inventario-motor-stock-v1.js?v=${vMotor}`, !!vMotor && seccion.includes(`inventario-motor-stock-v1.js?v=${vMotor}`));
check('P6 el README dice el orden: primero la migración, después el programa', /primero la migraci[oó]n, despu[eé]s el programa/i.test(seccion));
check('P6 el README nombra INV-37', seccion.includes('INV-37'));

console.log(`\nINV33_PAQUETE_PRODUCCION=${fallos ? 'FAIL' : 'PASS'}${fallos ? ` (${fallos})` : ''}`);
process.exit(fallos ? 1 : 0);
