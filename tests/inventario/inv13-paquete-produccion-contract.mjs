// INV-13 (fase 4, entrega 4): el paquete para producción está atado a las migraciones que se probaron en QA.
//
//   node tests/inventario/inv13-paquete-produccion-contract.mjs
//
// Comprueba, sin base de datos:
//   P1. Las tres migraciones tienen la huella que dice el README del paquete (las mismas que en QA).
//   P2. La comprobación previa y la posterior solo leen.
//   P3. La posterior lista todas las funciones que crean o cambian las tres migraciones, y cada huella es la
//       del cuerpo de la última definición (si alguien cambia una migración, esta prueba falla).
//   P4. La previa espera las mismas funciones de venta que la migración del paso 3 (las de producción hoy).
//   P5. Los tres «deshacer» tienen la huella que dice el README.
//   P6. El README dice el orden, la versión del programa que va con el paquete y que el interruptor queda apagado.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { definicion } from '../helpers/inv13-venta-andamio.mjs';

const leer = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
const md5 = (t) => createHash('md5').update(t).digest('hex');
let fallos = 0;
const check = (n, ok, d = '') => { if (!ok) fallos++; console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${n}${!ok && d ? ' — ' + d : ''}`); };

const DIR = 'supabase/production-migrations/inventario-fase4/';
const MIGS = [
  ['supabase/migrations/20261227100000_inv13_recetas_servidor.sql', 'ebcbfa1bc5e350e9d4fe16324674d3d7'],
  ['supabase/migrations/20261227110000_inv13b_recetas_venta.sql', '42ebfbdc434f54de062017d469a280d8'],
  ['supabase/migrations/20261227120000_inv13c_recetas_venta_importe.sql', 'fdb840e3e4d3968e6723ce078817a6d5'],
];
const DESHACER = ['R13_deshacer_inv13_recetas_servidor.sql', 'R13b_deshacer_inv13b_recetas_venta.sql', 'R13c_deshacer_inv13c_recetas_venta_importe.sql'];
const readme = leer(DIR + 'README.md');
const seccion = (() => { const i = readme.indexOf('## Entrega 4 · Paquete para producción'); return i < 0 ? '' : readme.slice(i, readme.indexOf('\n## ', i + 5) > 0 ? readme.indexOf('\n## ', i + 5) : undefined); })();
check('0. el README tiene la sección «Entrega 4 · Paquete para producción»', seccion.length > 0);

// P1
for (const [rel, huella] of MIGS) {
  const real = md5(leer(rel));
  check(`P1 ${rel.split('/').pop()}: huella ${huella}`, real === huella && seccion.includes(huella), real);
}

// P2
const sinComentarios = (t) => t.replace(/--[^\n]*/g, '').replace(/'[^']*'/g, "''");
const ESCRITURA = /\b(insert|update|delete|create|alter|drop|grant|revoke|truncate|perform|execute|copy|call|do)\b/i;
for (const f of ['PREFLIGHT_E4_recetas_solo_lectura.sql', 'POSTFLIGHT_E4_recetas_solo_lectura.sql']) {
  const t = sinComentarios(leer(DIR + f));
  const m = t.match(ESCRITURA);
  check(`P2 ${f} solo lee`, !m && /^\s*(with|select)\b/i.test(t), m ? m[0] : '');
}

// P3
const textos = MIGS.map(([rel]) => leer(rel));
const creadas = new Set();
for (const t of textos) for (const m of t.matchAll(/create\s+(?:or\s+replace\s+)?function\s+((?:public|private)\.[a-z0-9_]+)\s*\(/gi)) creadas.add(m[1].toLowerCase());
const post = leer(DIR + 'POSTFLIGHT_E4_recetas_solo_lectura.sql');
const esperadas = [...post.matchAll(/\('((?:public|private)\.[a-z0-9_]+)\([^']*\)', '([0-9a-f]{32})', (true|false)\)/g)].map((m) => ({ nombre: m[1], huella: m[2] }));
const enPost = new Set(esperadas.map((e) => e.nombre));
check('P3a la posterior lista todas las funciones de las tres migraciones', [...creadas].every((n) => enPost.has(n)) && esperadas.length === creadas.size,
  `faltan: ${[...creadas].filter((n) => !enPost.has(n)).join(', ')} · en la posterior ${esperadas.length}, creadas ${creadas.size}`);
for (const e of esperadas) {
  const ultima = [...textos].reverse().find((t) => new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+${e.nombre.replace('.', '\\.')}\\s*\\(`, 'i').test(t));
  const real = ultima ? md5(definicion(ultima, e.nombre).cuerpo) : 'no encontrada';
  check(`P3 huella de ${e.nombre}`, real === e.huella, `en las migraciones: ${real}`);
}

// P4
const pre = leer(DIR + 'PREFLIGHT_E4_recetas_solo_lectura.sql');
const esperadasPaso3 = [...textos[1].matchAll(/\['(private\.abc_stock_[a-z_]+)\([^']*\)', '([0-9a-f]{32})'\]/g)].map((m) => [m[1], m[2]]);
check('P4a la migración del paso 3 espera 4 funciones de venta', esperadasPaso3.length === 4, String(esperadasPaso3.length));
for (const [n, h] of esperadasPaso3) check(`P4 la previa espera ${n} = ${h}`, new RegExp(`${n.replace('.', '\\.')}\\([^)]*\\)'\\)\\)\\s*=\\s*'${h}'`).test(pre));

// P5
for (const f of DESHACER) { const h = md5(leer(DIR + f)); check(`P5 ${f}: huella en el README`, seccion.includes(h), h); }

// P6
const orden = MIGS.map(([rel]) => seccion.indexOf(rel.split('/').pop()));
check('P6a el orden de las migraciones es 1 → 3 → 4', orden.every((i) => i > 0) && orden[0] < orden[1] && orden[1] < orden[2], orden.join(','));
check('P6b nombra la previa y la posterior', seccion.includes('PREFLIGHT_E4_recetas_solo_lectura.sql') && seccion.includes('POSTFLIGHT_E4_recetas_solo_lectura.sql'));
const index = leer('index.html');
const vFuente = (index.match(/fuente\.js\?v=([^"']+)/) || [])[1];
const vMotor = (index.match(/inventario-motor-stock-v1\.js\?v=([^"']+)/) || [])[1];
check('P6c dice qué versión del programa va con el paquete (la de index.html)', !!vFuente && !!vMotor && seccion.includes(vFuente) && seccion.includes(vMotor), `${vFuente} · ${vMotor}`);
check('P6d dice que el interruptor queda apagado', /interruptor[^\n]*apagado/i.test(seccion));
check('P6e no usa db push ni migration repair', !/supabase\s+db\s+push|migration\s+repair/i.test(seccion.replace(/Nada de `db push` ni `migration repair`/g, '')));

console.log(fallos ? `\nINV13_PAQUETE_PRODUCCION=FAIL (${fallos})` : '\nINV13_PAQUETE_PRODUCCION=OK');
process.exit(fallos ? 1 : 0);
