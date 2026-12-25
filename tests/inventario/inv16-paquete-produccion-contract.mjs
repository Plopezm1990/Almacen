// Entrega 3 de la fase 4 (INV-16, INV-30, INV-35): el paquete para producción está atado a las
// migraciones que se probaron en QA, más INV-35b (que «Fusionar» mire las recetas del servidor).
//
//   node tests/inventario/inv16-paquete-produccion-contract.mjs
//
// Comprueba, sin base de datos:
//   P1. Las siete migraciones tienen la huella que dice el README del paquete.
//   P2. La comprobación previa y la posterior solo leen.
//   P3. La posterior lista todas las funciones que crean o cambian las siete migraciones, con la huella
//       del cuerpo de la última definición y sus permisos. Si alguien cambia una migración, falla.
//   P4. La previa comprueba que no existe ninguna de las funciones ni tablas que se crean, y que están
//       las recetas del servidor (INV-35b las necesita).
//   P5. Los siete «deshacer» tienen la huella que dice el README.
//   P6. El README dice el orden, la versión del programa que va con el paquete y que los interruptores
//       de lectura de la tabla quedan apagados.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { definicion } from '../helpers/sql-definicion.mjs';

const leer = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
const leerSiExiste = (rel) => { try { return leer(rel); } catch { return ''; } };
const md5 = (t) => createHash('md5').update(t).digest('hex');
let fallos = 0;
const check = (n, ok, d = '') => { if (!ok) fallos++; console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${n}${!ok && d ? ' — ' + d : ''}`); };

const DIR = 'supabase/production-migrations/inventario-fase4/';
const PRE = 'PREFLIGHT_E3_catalogo_solo_lectura.sql';
const POST = 'POSTFLIGHT_E3_catalogo_solo_lectura.sql';
// Las seis de la entrega 3 tienen la huella con la que se aplicaron en QA (23 y 24/12/2026).
const MIGS = [
  ['supabase/migrations/20261226100000_inv16_catalogo_tablas.sql', 'a717ea86cf7f0b207fcd82584fc98d63'],
  ['supabase/migrations/20261226110000_inv16_lectura_doble.sql', 'b8cc1f2efc8e19553d3572264b050bd2'],
  ['supabase/migrations/20261226120000_inv16_lectura_tabla.sql', 'b7afb179cb998926fea8792e589ce9d7'],
  ['supabase/migrations/20261226130000_inv30_claves_stock_producto.sql', 'db2accf8207d28b8ae23fcee833fbd39'],
  ['supabase/migrations/20261226140000_inv35_fusionar_productos.sql', 'b28e2bfa19eabda2e3aa0b395c48473c'],
  ['supabase/migrations/20261226150000_inv30b_albaranes_proveedores.sql', '7cdd1d3cff24e197aefa8c4d2608f6bb'],
  ['supabase/migrations/20261227130000_inv35b_fusionar_recetas_servidor.sql', 'bfdc5cbf79c47edc1100fd2bd0da877f'],
];
const DESHACER = [
  'R16_deshacer_inv16_catalogo_tablas.sql', 'R16B_deshacer_inv16_lectura_doble.sql', 'R16C_deshacer_inv16_lectura_tabla.sql',
  'R30_deshacer_inv30_claves_stock_producto.sql', 'R35_deshacer_inv35_fusionar_productos.sql',
  'R30b_deshacer_inv30b_albaranes_proveedores.sql', 'R35b_deshacer_inv35b_fusionar_recetas_servidor.sql',
];
const readme = leer(DIR + 'README.md');
const seccion = (() => {
  const i = readme.indexOf('## Entrega 3 · Paquete para producción');
  if (i < 0) return '';
  const j = readme.indexOf('\n## ', i + 5);
  return readme.slice(i, j > 0 ? j : undefined);
})();
check('0. el README tiene la sección «Entrega 3 · Paquete para producción»', seccion.length > 0);

// P1
for (const [rel, huella] of MIGS) {
  const real = md5(leer(rel));
  check(`P1 ${rel.split('/').pop()}: huella ${huella}`, real === huella && seccion.includes(huella), real);
}

// P2
const sinComentarios = (t) => t.replace(/--[^\n]*/g, '').replace(/'[^']*'/g, "''");
const ESCRITURA = /\b(insert|update|delete|create|alter|drop|grant|revoke|truncate|perform|execute|copy|call|do)\b/i;
for (const f of [PRE, POST]) {
  const texto = leerSiExiste(DIR + f);
  const t = sinComentarios(texto);
  const m = t.match(ESCRITURA);
  check(`P2 ${f} existe y solo lee`, texto.length > 0 && !m && /^\s*(with|select)\b/i.test(t), texto ? (m ? m[0] : '') : 'no existe');
  check(`P2 ${f}: huella en el README`, texto.length > 0 && seccion.includes(md5(texto)), md5(texto));
}

// P3
const textos = MIGS.map(([rel]) => leer(rel));
const creadas = new Set();
for (const t of textos) for (const m of t.matchAll(/create\s+(?:or\s+replace\s+)?function\s+((?:public|private)\.[a-z0-9_]+)\s*\(/gi)) creadas.add(m[1].toLowerCase());
const post = leerSiExiste(DIR + POST);
const esperadas = [...post.matchAll(/\('((?:public|private)\.[a-z0-9_]+)\([^']*\)', '([0-9a-f]{32})', (true|false)\)/g)]
  .map((m) => ({ nombre: m[1], huella: m[2], web: m[3] === 'true' }));
const enPost = new Set(esperadas.map((e) => e.nombre));
check('P3a la posterior lista todas las funciones de las siete migraciones', creadas.size > 0 && [...creadas].every((n) => enPost.has(n)) && esperadas.length === creadas.size,
  `faltan: ${[...creadas].filter((n) => !enPost.has(n)).join(', ')} · en la posterior ${esperadas.length}, creadas ${creadas.size}`);
for (const e of esperadas) {
  const ultima = [...textos].reverse().find((t) => new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+${e.nombre.replace('.', '\\.')}\\s*\\(`, 'i').test(t));
  const real = ultima ? md5(definicion(ultima, e.nombre).cuerpo) : 'no encontrada';
  check(`P3 huella de ${e.nombre}`, real === e.huella, `en las migraciones: ${real}`);
  check(`P3 permisos de ${e.nombre}: web ${e.web ? 'sí' : 'no'}`, e.web === e.nombre.startsWith('public.'));
}
check('P3b la posterior comprueba que lista y tabla coinciden y que no hay incidencias del espejo',
  /inv16_catalogo_diferencias\(null\)/.test(post) && /inv16_espejo_incidencias/.test(post));
check('P3c la posterior comprueba que los interruptores de lectura de la tabla siguen apagados', /inv16_lectura_tabla/.test(post));
check('P3d la posterior comprueba las seis claves y que se validaron', (post.match(/'inv30_[a-z_]+'/g) || []).length >= 6 && /convalidated/.test(post));

// P4
const pre = leerSiExiste(DIR + PRE);
for (const n of creadas) check(`P4 la previa comprueba que ${n} aún no existe`, pre.includes(n));
const tablas = new Set();
for (const t of textos) for (const m of t.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?((?:public|private)\.[a-z0-9_]+)/gi)) tablas.add(m[1].toLowerCase());
for (const n of tablas) check(`P4 la previa comprueba que la tabla ${n} aún no existe`, pre.includes(n));
check('P4b la previa comprueba que están las recetas del servidor (INV-13)', pre.includes('public.inv13_recetas'));
check('P4c la previa comprueba los tipos de movimiento (con AJUSTE_ENTRE_PRODUCTOS y sin FUSION_PRODUCTOS)',
  pre.includes("'AJUSTE_ENTRE_PRODUCTOS'") && pre.includes('FUSION_PRODUCTOS'));

// P5
for (const f of DESHACER) {
  const texto = leerSiExiste(DIR + f);
  const h = md5(texto);
  check(`P5 ${f}: huella en el README`, texto.length > 0 && seccion.includes(h), h);
}

// P6
const orden = MIGS.map(([rel]) => seccion.indexOf(rel.split('/').pop()));
check('P6a el orden de las migraciones es el del repositorio', orden.every((i) => i > 0) && orden.every((i, k) => k === 0 || orden[k - 1] < i), orden.join(','));
check('P6b nombra la previa y la posterior', seccion.includes(PRE) && seccion.includes(POST));
const index = leer('index.html');
const vFuente = (index.match(/fuente\.js\?v=([^"']+)/) || [])[1];
const vBoot = (index.match(/index-storage-bootstrap\.js\?v=([^"']+)/) || [])[1];
check('P6c dice qué versión del programa va con el paquete (la de index.html)', !!vFuente && !!vBoot && seccion.includes(vFuente) && seccion.includes(vBoot), `${vFuente} · ${vBoot}`);
check('P6d dice que los interruptores de lectura de la tabla quedan apagados', /interruptor[^\n]*apagado/i.test(seccion));
check('P6e no usa db push ni migration repair', !/supabase\s+db\s+push|migration\s+repair/i.test(seccion));

console.log(fallos ? `\nINV16_PAQUETE_PRODUCCION=FAIL (${fallos})` : '\nINV16_PAQUETE_PRODUCCION=OK');
process.exit(fallos ? 1 : 0);
