// APAR-5 (apariencia, entrega 5): el paquete para producción del historial está atado a lo probado en QA.
//
//   node tests/rediseno/apar5-paquete-produccion-contract.mjs
//
// Comprueba, sin base de datos:
//   P1. La migración y el deshacer tienen las huellas que dice el README del paquete.
//   P2. La comprobación previa y la posterior solo leen, y sus huellas están en el README.
//   P3. La posterior espera, para abc_apariencia_historial, la huella del cuerpo de la migración (la de QA),
//       y la migración solo deja llamarla con sesión iniciada.
//   P4. La previa y la posterior esperan las mismas cinco funciones de apariencia de antes, con las mismas huellas.
//   P5. La previa comprueba que el historial no está aplicado; el deshacer se niega si no lo está.
//   P6. El README dice el orden (primero la migración, después el programa), la versión del programa
//       y lo que pasa si el programa llega antes que la migración.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { definicion } from '../helpers/sql-definicion.mjs';

const leer = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
const md5 = (t) => createHash('md5').update(t).digest('hex');
let fallos = 0;
const check = (n, ok, d = '') => { if (!ok) fallos++; console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${n}${!ok && d ? ' — ' + d : ''}`); };
const existe = (rel) => { try { leer(rel); return true; } catch { return false; } };

const DIR = 'supabase/production-migrations/apariencia/';
const MIG = 'supabase/migrations/20261230100000_apar5_apariencia_historial.sql';
const PRE = 'PREFLIGHT_E5_historial_solo_lectura.sql';
const POST = 'POSTFLIGHT_E5_historial_solo_lectura.sql';
const DESHACER = 'RAP5_deshacer_apar5_historial.sql';
const FUNCION = 'public.abc_apariencia_historial';

for (const f of ['README.md', PRE, POST, DESHACER]) check(`0. existe ${DIR}${f}`, existe(DIR + f));
if (fallos) { console.log(`\nAPAR5_PAQUETE_PRODUCCION=FAIL (${fallos})`); process.exit(1); }

const readme = leer(DIR + 'README.md');
const mig = leer(MIG), pre = leer(DIR + PRE), post = leer(DIR + POST), des = leer(DIR + DESHACER);

// P1
check(`P1 la huella de la migración (${md5(mig)}) está en el README`, readme.includes(md5(mig)));
check(`P1 la huella del deshacer (${md5(des)}) está en el README`, readme.includes(md5(des)));

// P2
const sinComentarios = (t) => t.replace(/--[^\n]*/g, '').replace(/'[^']*'/g, "''");
const ESCRITURA = /\b(insert|update|delete|create|alter|drop|grant|revoke|truncate|perform|execute|copy|call|do|set|lock)\b/i;
for (const [f, t] of [[PRE, pre], [POST, post]]) {
  const limpio = sinComentarios(t);
  const m = limpio.match(ESCRITURA);
  check(`P2 ${f} solo lee`, !m && /^\s*(with|select)\b/i.test(limpio), m ? m[0] : '');
  check(`P2 ${f}: huella ${md5(t)} en el README`, readme.includes(md5(t)));
}

// P3
const cuerpo = md5(definicion(mig, FUNCION).cuerpo);
check(`P3 la posterior espera la huella del cuerpo de la migración (${cuerpo})`, post.includes(`md5(prosrc) = '${cuerpo}'`));
check('P3 el README nombra esa huella', readme.includes(cuerpo));
check('P3 la migración quita el permiso a todos y solo lo da a authenticated',
  /revoke\s+all\s+on\s+function\s+public\.abc_apariencia_historial\(text\)\s+from\s+public,\s*anon,\s*authenticated,\s*service_role/i.test(mig) &&
  /grant\s+execute\s+on\s+function\s+public\.abc_apariencia_historial\(text\)\s+to\s+authenticated\s*;/i.test(mig) &&
  !/grant\s+execute\s+on\s+function\s+public\.abc_apariencia_historial\(text\)\s+to\s+(anon|public|service_role)/i.test(mig));
check('P3 la posterior comprueba seguridad, stable, search_path vacío y permisos',
  /prosecdef/.test(post) && /provolatile = 's'/.test(post) && /search_path=""/.test(post) && /has_function_privilege\('anon'/.test(post));

// P4
const huellas = (t) => [...t.matchAll(/\('((?:public|private)\.abc_apariencia_[a-z_]+\([^)]*\))',\s*'([0-9a-f]{32})'\)/g)].map((m) => `${m[1]}=${m[2]}`).sort().join(' ');
check('P4 la previa espera cinco funciones de apariencia', huellas(pre).split(' ').length === 5, huellas(pre));
check('P4 la posterior espera las mismas cinco, con las mismas huellas', huellas(pre) === huellas(post), `${huellas(pre)} / ${huellas(post)}`);
check('P4 la migración no toca esas cinco', huellas(pre).split(' ').every((h) => !new RegExp(`function\\s+${h.split('(')[0].replace('.', '\\.')}\\s*\\(`, 'i').test(mig)));

// P5
check('P5 la previa comprueba que el historial no está aplicado', /to_regprocedure\('public\.abc_apariencia_historial\(text\)'\)\s+is\s+null/i.test(pre));
check('P5 el deshacer se niega si no está aplicado', /APAR5_DESHACER:no_aplicada/.test(des) && /drop\s+function\s+public\.abc_apariencia_historial\(text\)/i.test(des));

// P6
// La versión con la que sale el paquete; index.html puede seguir avanzando después.
const vEditor = 'apar5-20261226';
check(`P6 el README nombra la versión del programa (${vEditor})`, readme.includes(vEditor));
check('P6 el README dice el orden: primero la migración, después el programa', /primero la migraci[oó]n, despu[eé]s el programa/i.test(readme));
check('P6 el README dice qué ve el dueño si el programa llega antes', readme.includes('Los cambios anteriores todavía no están disponibles.'));

console.log(`\nAPAR5_PAQUETE_PRODUCCION=${fallos ? 'FAIL' : 'PASS'}${fallos ? ` (${fallos})` : ''}`);
process.exit(fallos ? 1 : 0);
