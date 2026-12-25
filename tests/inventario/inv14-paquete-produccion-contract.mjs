// INV-14 (fase 4, entrega 5): el paquete para producción está atado a la migración que se probó en QA.
//
//   node tests/inventario/inv14-paquete-produccion-contract.mjs
//
// Comprueba, sin base de datos:
//   P1. La migración tiene la huella que dice el README del paquete (la misma que en QA).
//   P2. La comprobación previa y la posterior solo leen.
//   P3. La posterior lista todas las funciones que crea la migración, cada huella es la del cuerpo en la
//       migración y los permisos son los de la migración (las «public» para authenticated, ninguna para anon).
//   P4. La previa comprueba lo mismo que la propia migración antes de empezar (tablas, funciones, no aplicada).
//   P5. El «deshacer» tiene la huella que dice el README y quita todo lo que crea la migración.
//   P6. El README nombra la previa y la posterior, la versión del programa que va con el paquete y no usa db push.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { definicion } from '../helpers/sql-definicion.mjs';

const leer = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
const md5 = (t) => createHash('md5').update(t).digest('hex');
let fallos = 0;
const check = (n, ok, d = '') => { if (!ok) fallos++; console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${n}${!ok && d ? ' — ' + d : ''}`); };
const intentar = (f, defecto = '') => { try { return f(); } catch { return defecto; } };

const DIR = 'supabase/production-migrations/inventario-fase4/';
const MIG = 'supabase/migrations/20261229100000_inv14_lotes.sql';
const HUELLA_MIG = '2fe1ee1de8fdc45fecd97a58f8f0b488';
const PRE = 'PREFLIGHT_E5_lotes_solo_lectura.sql';
const POST = 'POSTFLIGHT_E5_lotes_solo_lectura.sql';
const DESHACER = 'R14_deshacer_inv14_lotes.sql';

const readme = leer(DIR + 'README.md');
const seccion = (() => {
  const i = readme.indexOf('## Entrega 5 · Paquete para producción');
  if (i < 0) return '';
  const j = readme.indexOf('\n## ', i + 5);
  return readme.slice(i, j > 0 ? j : undefined);
})();
check('0. el README tiene la sección «Entrega 5 · Paquete para producción»', seccion.length > 0);

// P1
const mig = leer(MIG);
const realMig = md5(mig);
check(`P1 ${MIG.split('/').pop()}: la huella del README es la del archivo`, seccion.includes(realMig), realMig);
check('P1b la huella fijada en esta prueba es la del archivo (la que se aplicó en QA)', realMig === HUELLA_MIG, realMig);

// P2
const sinComentarios = (t) => t.replace(/--[^\n]*/g, '').replace(/'[^']*'/g, "''");
const ESCRITURA = /\b(insert|update|delete|create|alter|drop|grant|revoke|truncate|perform|execute|copy|call|do)\b/i;
const pre = intentar(() => leer(DIR + PRE));
const post = intentar(() => leer(DIR + POST));
for (const [f, texto] of [[PRE, pre], [POST, post]]) {
  const t = sinComentarios(texto);
  const m = t.match(ESCRITURA);
  check(`P2 ${f} existe y solo lee`, texto.length > 0 && !m && /^\s*(with|select)\b/i.test(t), m ? m[0] : (texto ? '' : 'no existe'));
}

// P3
const creadas = new Map();
for (const m of mig.matchAll(/create\s+(?:or\s+replace\s+)?function\s+((?:public|private)\.[a-z0-9_]+)\s*\(/gi)) creadas.set(m[1].toLowerCase(), true);
const esperadas = [...post.matchAll(/\('((?:public|private)\.[a-z0-9_]+)\([^']*\)', '([0-9a-f]{32})', (true|false)\)/g)]
  .map((m) => ({ nombre: m[1], huella: m[2], web: m[3] === 'true' }));
const enPost = new Set(esperadas.map((e) => e.nombre));
check('P3a la posterior lista las 14 funciones de la migración y ninguna más',
  creadas.size === 14 && [...creadas.keys()].every((n) => enPost.has(n)) && esperadas.length === creadas.size,
  `creadas ${creadas.size}, en la posterior ${esperadas.length}; faltan: ${[...creadas.keys()].filter((n) => !enPost.has(n)).join(', ')}`);
for (const e of esperadas) {
  const real = intentar(() => md5(definicion(mig, e.nombre).cuerpo), 'no encontrada');
  check(`P3 huella de ${e.nombre}`, real === e.huella, `en la migración: ${real}`);
  check(`P3 permiso web de ${e.nombre} = ${e.web}`, e.web === e.nombre.startsWith('public.'));
}
check('P3b la posterior comprueba que anon no ejecuta ninguna', /has_function_privilege\('anon'/.test(post) && /not\s+has_function_privilege\('anon'/.test(post));
for (const t of ['inv14_lotes', 'inv14_lote_consumos']) check(`P3c la posterior comprueba RLS y que nadie lee ${t} directamente`, post.includes(`'public.${t}'`) && /relrowsecurity/.test(post));
check('P3d la posterior comprueba los dos disparadores', post.includes('inv14_lotes_movimiento') && post.includes('inv14_lotes_albaran'));
check('P3e la posterior comprueba que no hay errores de reparto', /private\.inv14_errores/.test(post));

// P4
for (const t of ['public.movimientos_stock', 'public.stock_operaciones', 'public.stock_ubicacion', 'public.albaranes_empresa'])
  check(`P4 la previa comprueba la tabla ${t}`, mig.includes(`to_regclass('${t}')`) && pre.includes(`to_regclass('${t}')`));
for (const f of ['private.la_tiene_local(text,text)', 'private.la_usuario_activo()', 'private.pm07_puede_gestionar_stock()'])
  check(`P4 la previa comprueba la función ${f}`, mig.includes(`to_regprocedure('${f}')`) && pre.includes(`to_regprocedure('${f}')`));
check('P4b la previa comprueba que no está aplicada', /to_regclass\('public\.inv14_lotes'\)\s+is\s+null/.test(pre)
  && /to_regprocedure\('public\.inv14_buscar_lote\(text,text,text\)'\)\s+is\s+null/.test(pre));
check('P4c la previa cuenta los albaranes confirmados con lote o caducidad (los lotes que creará la carga inicial)',
  /albaranes_empresa/.test(pre) && /'lote'/.test(pre) && /'caducidad'/.test(pre) && /'confirmado'/.test(pre));

// P5
const des = leer(DIR + DESHACER);
check(`P5 ${DESHACER}: huella en el README`, seccion.includes(md5(des)), md5(des));
for (const n of creadas.keys()) check(`P5 el deshacer quita ${n}`, new RegExp(`drop function ${n.replace('.', '\\.')}\\(`).test(des));
for (const t of ['public.inv14_lote_consumos', 'public.inv14_lotes', 'private.inv14_errores']) check(`P5 el deshacer quita ${t}`, des.includes(`drop table ${t};`));
for (const t of ['inv14_lotes_movimiento', 'inv14_lotes_albaran']) check(`P5 el deshacer quita el disparador ${t}`, des.includes(`drop trigger if exists ${t}`));

// P6
check('P6a nombra la migración, la previa, la posterior y el deshacer', [MIG.split('/').pop(), PRE, POST, DESHACER].every((f) => seccion.includes(f)));
for (const f of [PRE, POST]) { const h = md5(intentar(() => leer(DIR + f))); check(`P6b huella de ${f} en el README`, seccion.includes(h), h); }
// La versión que se publicó con el paquete (25/12/2026). Las entregas posteriores piden otra en index.html.
const version = 'inv14l1-20261225';
check('P6c dice qué versión del programa va con el paquete', seccion.includes(version), version);
check('P6d dice que la carga inicial deja los lotes ya recibidos como «estimado»', /estimado/i.test(seccion));
check('P6e no usa db push ni migration repair', !/supabase\s+db\s+push|migration\s+repair/i.test(seccion.replace(/Nada de `db push` ni `migration repair`/g, '')));

console.log(fallos ? `\nINV14_PAQUETE_PRODUCCION=FAIL (${fallos})` : '\nINV14_PAQUETE_PRODUCCION=OK');
process.exit(fallos ? 1 : 0);
