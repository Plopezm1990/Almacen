// PUBQ: el plan para llevar a producción AP-56, Q18, Q19, Q22 y Q29 está atado a los paquetes.
//
//   node tests/rediseno/pubq-plan-publicacion-contract.mjs
//
// Comprueba, sin base de datos:
//   C1. Cada paquete tiene su README, su previa, su posterior y su deshacer, y el README lleva la huella (md5)
//       de los cuatro archivos y de la migración.
//   C2. Las previas y las posteriores solo leen.
//   C3. El documento 47 nombra las cinco migraciones en el orden AP-56 → Q18 → Q19 → Q22 → Q29, con su huella,
//       y los cinco deshacer en el orden contrario.
//   C4. Las fechas de las migraciones van en ese mismo orden.
//   C5. La previa de Q18 acepta la función de producción con y sin AP-56; la posterior de AP-56 espera la
//       huella de antes de Q18 y la de Q18 la final. El documento dice que la posterior de AP-56 va antes de Q18.
//   C6. El documento nombra la versión del programa que está en index.html y las dos funciones de servidor.
//   C7. Cada README dice que está aplicado en producción el 01/01/2027 y ya no dice que falte aplicarlo.
//   C8. El documento 48 da las cinco migraciones por aplicadas, con su posterior, y las dos funciones de
//       servidor con su versión nueva (crear-cuenta-empleado v15, enviar-notificacion v10).
//   C9. El documento 48 da el programa por publicado: las PR 324, 326 y 325, la versión que sirve
//       producción (fuente.js?v=q31-20270101) y ningún «Pendiente» en la sección Programa.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const leer = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
const md5 = (t) => createHash('md5').update(t).digest('hex');
const existe = (rel) => { try { leer(rel); return true; } catch { return false; } };
let fallos = 0;
const check = (n, ok, d = '') => { if (!ok) fallos++; console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${n}${!ok && d ? ' — ' + d : ''}`); };

const PM = 'supabase/production-migrations/';
const PAQ = [
  { n: 'AP56', dir: 'cargo-cocina', mig: '20261231100000_ap56_cargo_cocina.sql',
    pre: 'PREFLIGHT_AP56_cargo_cocina_solo_lectura.sql', post: 'POSTFLIGHT_AP56_cargo_cocina_solo_lectura.sql', des: 'RAP56_deshacer_ap56_cargo_cocina.sql' },
  { n: 'Q18', dir: 'ficha-propia', mig: '20270101120000_q18_ficha_propia_fichaje.sql',
    pre: 'PREFLIGHT_Q18_ficha_propia_solo_lectura.sql', post: 'POSTFLIGHT_Q18_ficha_propia_solo_lectura.sql', des: 'RQ18_deshacer_q18_ficha_propia.sql' },
  { n: 'Q19', dir: 'fichaje-hora-local', mig: '20270101130000_q19_fichaje_hora_local.sql',
    pre: 'PREFLIGHT_Q19_fichaje_hora_local_solo_lectura.sql', post: 'POSTFLIGHT_Q19_fichaje_hora_local_solo_lectura.sql', des: 'RQ19_deshacer_q19_fichaje_hora_local.sql' },
  { n: 'Q22', dir: 'arqueo-por-sesion', mig: '20270101140000_q22_arqueo_por_sesion.sql',
    pre: 'PREFLIGHT_Q22_arqueo_por_sesion_solo_lectura.sql', post: 'POSTFLIGHT_Q22_arqueo_por_sesion_solo_lectura.sql', des: 'RQ22_deshacer_q22_arqueo_por_sesion.sql' },
  { n: 'Q29', dir: 'devolucion-parcial-senal', mig: '20270101150000_q29_devolucion_parcial_senal.sql',
    pre: 'PREFLIGHT_Q29_devolucion_parcial_senal_solo_lectura.sql', post: 'POSTFLIGHT_Q29_devolucion_parcial_senal_solo_lectura.sql', des: 'RQ29_deshacer_q29_devolucion_parcial_senal.sql' },
];
const DOC = 'docs/auditoria-apariencia/47_PREPARAR_PUBLICACION.md';
const doc0 = () => (existe(DOC) ? leer(DOC) : '');

// C1
for (const p of PAQ) {
  const archivos = ['README.md', p.pre, p.post, p.des].map((f) => PM + p.dir + '/' + f).concat('supabase/migrations/' + p.mig);
  const faltan = archivos.filter((f) => !existe(f));
  check(`C1 ${p.n}: están los cinco archivos`, faltan.length === 0, faltan.join(', '));
  if (faltan.length) continue;
  const readme = leer(PM + p.dir + '/README.md');
  const sinHuella = archivos.slice(1).filter((f) => !readme.includes(md5(leer(f))));
  check(`C1 ${p.n}: el README lleva la huella de la migración, la previa, la posterior y el deshacer`, sinHuella.length === 0, sinHuella.join(', '));
}

// C2
const ESCRIBE = /^\s*(insert|update|delete|create|alter|drop|grant|revoke|truncate|do|begin|commit|set)\b/im;
for (const p of PAQ) for (const f of [p.pre, p.post]) {
  const rel = PM + p.dir + '/' + f;
  if (!existe(rel)) continue;
  const sinComentarios = leer(rel).replace(/--.*$/gm, '');
  check(`C2 ${p.n}: ${f} solo lee`, !ESCRIBE.test(sinComentarios));
}

// C3
check(`C3 existe ${DOC}`, existe(DOC));
const doc = existe(DOC) ? leer(DOC) : '';
const pos = (t) => doc.indexOf(t);
const posMig = PAQ.map((p) => pos(p.mig));
check('C3 el documento nombra las cinco migraciones', posMig.every((x) => x >= 0), PAQ.filter((_, i) => posMig[i] < 0).map((p) => p.mig).join(', '));
check('C3 en el orden AP-56 → Q18 → Q19 → Q22 → Q29', posMig.every((x, i) => i === 0 || x > posMig[i - 1]));
for (const p of PAQ) if (existe('supabase/migrations/' + p.mig)) {
  const h = md5(leer('supabase/migrations/' + p.mig));
  check(`C3 el documento lleva la huella de ${p.n} (${h})`, doc.includes(h));
}
const posDes = PAQ.map((p) => pos(p.des));
check('C3 el documento nombra los cinco deshacer', posDes.every((x) => x >= 0));
check('C3 los deshacer van en el orden contrario (Q29 primero, AP-56 el último)', posDes.every((x, i) => i === 0 || x < posDes[i - 1]));

// C4
const fechas = PAQ.map((p) => p.mig.slice(0, 14));
check('C4 las fechas de las migraciones van en el mismo orden', fechas.every((f, i) => i === 0 || f > fechas[i - 1]));

// C5
const preQ18 = leer(PM + 'ficha-propia/' + PAQ[1].pre);
check('C5 la previa de Q18 acepta la función sin AP-56 y con AP-56', preQ18.includes('05661e8c3cec97e4d7245e45cd826471') && preQ18.includes('223867a5ebf24cd9185d4f8914bcd430'));
check('C5 la posterior de AP-56 espera la huella de antes de Q18', leer(PM + 'cargo-cocina/' + PAQ[0].post).includes('223867a5ebf24cd9185d4f8914bcd430'));
check('C5 la posterior de Q18 enseña la huella y el README da la final con AP-56',
  /md5\(p\.prosrc\)\s+as\s+huella/i.test(leer(PM + 'ficha-propia/' + PAQ[1].post)) &&
  /con AP-56[^\n]*223867a5ebf24cd9185d4f8914bcd430[^\n]*471bab3ac156e5938566d390d27afab5/i.test(leer(PM + 'ficha-propia/README.md')));
check('C5 el documento da la huella final de Q18 con AP-56', doc0().includes('471bab3ac156e5938566d390d27afab5'));
check('C5 el documento dice que la posterior de AP-56 se pasa antes de aplicar Q18', /posterior de AP-56[^\n]*antes de (aplicar )?Q18/i.test(doc));

// C6
const version = (leer('index.html').match(/fuente\.js\?v=([^"']+)/) || [])[1] || '';
check(`C6 el documento nombra la versión del programa (${version})`, !!version && doc.includes(version));
check('C6 el documento nombra crear-cuenta-empleado y enviar-notificacion', doc.includes('crear-cuenta-empleado') && doc.includes('enviar-notificacion'));

// C7
for (const p of PAQ) {
  const readme = existe(PM + p.dir + '/README.md') ? leer(PM + p.dir + '/README.md') : '';
  check(`C7 ${p.n}: el README da por aplicado en producción el 01/01/2027`,
    /producci[oó]n[^\n]*aplicad[ao] el 01\/01\/2027/i.test(readme));
  check(`C7 ${p.n}: el README ya no dice que falte aplicarlo en producción`,
    !/producci[oó]n[^\n]{0,40}sin aplicar|Pendiente \(necesita permiso\)|necesita autorizaci[oó]n/i.test(readme));
}

// C8
const D48 = 'docs/auditoria-apariencia/48_PUBLICACION_PRODUCCION.md';
const d48 = existe(D48) ? leer(D48) : '';
check('C8: el documento 48 no deja nada sin aplicar', d48 !== '' && !/sin aplicar|a medias/i.test(d48));
for (const m of ['ap56_cargo_cocina', 'q18_ficha_propia_fichaje', 'q19_fichaje_hora_local', 'q22_arqueo_por_sesion', 'q29_devolucion_parcial_senal']) {
  check(`C8: el documento 48 nombra ${m}`, d48.includes('`' + m + '`'));
}
check('C8: el documento 48 da la huella final de Q29', d48.includes('8528475ed2c0bd99ab6099a48c71cc3f'));
check('C8: el documento 48 da crear-cuenta-empleado v15', /crear-cuenta-empleado[^\n]*v15/.test(d48));
check('C8: el documento 48 da enviar-notificacion v10', /enviar-notificacion[^\n]*v10/.test(d48));

// C9
const programa = (d48.split(/^## Programa$/m)[1] || '').split(/^## /m)[0];
check('C9: el documento 48 tiene la sección Programa', programa.trim() !== '');
check('C9: la sección Programa no queda pendiente', !/pendiente/i.test(programa));
for (const pr of ['324', '325', '326']) check(`C9: la sección Programa nombra la PR ${pr}`, programa.includes('#' + pr));
check('C9: la sección Programa da la versión publicada', programa.includes('fuente.js?v=q31-20270101'));

console.log(`\nPUBQ_PLAN_PUBLICACION=${fallos ? 'FAIL' : 'PASS'}${fallos ? ` (${fallos})` : ''}`);
process.exit(fallos ? 1 : 0);
