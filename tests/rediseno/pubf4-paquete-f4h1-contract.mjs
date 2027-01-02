// PUBF4: el paquete para llevar a producción la migración F4-H1 (venta rápida sin ruta a cocina).
//
//   node tests/rediseno/pubf4-paquete-f4h1-contract.mjs
//
// Comprueba:
//   C1. El paquete tiene README, previa, posterior y deshacer, y el README lleva la huella (md5) de los cuatro
//       archivos y de la migración.
//   C2. La previa y la posterior solo leen.
//   C3. En PGlite, con las dos funciones vivas de producción (md5 de docs/rediseno/auditoria-tpv/f4-fix/vivas/):
//       la previa sale toda a true; tras la migración la posterior sale toda a true y da las huellas que dio QA
//       después de aplicarla (02/01/2027); la previa ya no pasa; tras el deshacer la previa vuelve a pasar.
//   C4. El documento 52 nombra la migración con su huella, su previa, su posterior, su deshacer, la versión del
//       programa de index.html y dice qué lleva el programa además de F4 (fase 6 de inventario).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const leer = (rel) => readFileSync(path.join(raiz, rel), 'utf8');
const existe = (rel) => { try { leer(rel); return true; } catch { return false; } };
const md5 = (t) => createHash('md5').update(t).digest('hex');
let fallos = 0;
const check = (n, ok, d = '') => { if (!ok) fallos++; console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${n}${!ok && d ? ' — ' + d : ''}`); };

const DIR = 'supabase/production-migrations/f4-venta-rapida-sin-ruta/';
const MIG = 'supabase/migrations/20270102110000_f4_h1_venta_rapida_sin_ruta.sql';
const PRE = DIR + 'PREFLIGHT_F4H1_venta_rapida_sin_ruta_solo_lectura.sql';
const POST = DIR + 'POSTFLIGHT_F4H1_venta_rapida_sin_ruta_solo_lectura.sql';
const DES = DIR + 'RF4H1_deshacer_f4_h1_venta_rapida_sin_ruta.sql';
const README = DIR + 'README.md';
const DOC = 'docs/auditoria-apariencia/52_PREPARAR_PUBLICACION_F4.md';
// Huellas de QA tras aplicar la migración (02/01/2027, doc 51).
const HUELLA_RUTAS_DESPUES = '0b247d58bd57adce93812b902ee06107';
const HUELLA_TRIG_DESPUES = 'a4897739cccd3b67c15e2fe5a7c7bee4';

// C1
const archivos = [README, PRE, POST, DES, MIG];
const faltan = archivos.filter((f) => !existe(f));
check('C1 están el README, la previa, la posterior, el deshacer y la migración', faltan.length === 0, faltan.join(', '));
if (existe(README)) {
  const r = leer(README);
  const sin = archivos.slice(1).filter((f) => existe(f) && !r.includes(md5(leer(f))));
  check('C1 el README lleva la huella de la previa, la posterior, el deshacer y la migración', sin.length === 0, sin.join(', '));
  check('C1 el README da las huellas esperadas después', r.includes(HUELLA_RUTAS_DESPUES) && r.includes(HUELLA_TRIG_DESPUES));
}

// C2
const ESCRIBE = /^\s*(insert|update|delete|create|alter|drop|grant|revoke|truncate|do|begin|commit|set)\b/im;
for (const f of [PRE, POST]) if (existe(f)) check(`C2 ${path.basename(f)} solo lee`, !ESCRIBE.test(leer(f).replace(/--.*$/gm, '')));

// C3
if (existe(PRE) && existe(POST) && existe(DES)) {
  const { PGlite } = await import(
    new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
  );
  const VIVA_RUTAS = leer('docs/rediseno/auditoria-tpv/f4-fix/vivas/abc_a10_validar_rutas_envio.sql');
  const VIVA_TRIG = leer('docs/rediseno/auditoria-tpv/f4-fix/vivas/abc_a10_procesar_transiciones_linea.sql');
  check('C3 las copias vivas son las de producción', md5(VIVA_RUTAS) === '430890be3347b6cd856ebcb2a16dd384' && md5(VIVA_TRIG) === '40efc1affa19796cf7b3cea932ff7820');
  const db = new PGlite();
  await db.exec(`
    create schema if not exists private;
    do $$ begin
      if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
      if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
    end $$;
    create or replace function private.abc_venta_rapida_interna()
    returns boolean language sql stable set search_path = ''
    as $$ select coalesce(current_setting('app.abc_venta_rapida', true), '') = txid_current()::text $$;
    create table public.pedido_linea_transiciones (id bigserial primary key, empresa_id text, local_id text, pedido_id uuid, linea_id uuid,
      operation_id text, estado_anterior text, estado_nuevo text, actor_user_id uuid);
  `);
  await db.exec(VIVA_RUTAS);
  await db.exec(VIVA_TRIG);
  await db.exec(`
    create trigger a10_pedido_linea_transiciones_comandas
    after insert on public.pedido_linea_transiciones
    referencing new table as a10_new_transitions
    for each statement execute function private.abc_a10_procesar_transiciones_linea();
    revoke all on function private.abc_a10_validar_rutas_envio(text,text,uuid,text) from public,anon,authenticated,service_role;
    revoke all on function private.abc_a10_procesar_transiciones_linea() from public,anon,authenticated,service_role;
  `);
  const fila = async (sql) => (await db.query(sql)).rows[0];
  const logicas = (r) => Object.entries(r).filter(([, v]) => typeof v === 'boolean');
  const todoTrue = (r) => logicas(r).length > 0 && logicas(r).every(([, v]) => v === true);
  const falsas = (r) => logicas(r).filter(([, v]) => v !== true).map(([k]) => k).join(', ');

  const pre1 = await fila(leer(PRE));
  check('C3 la previa sale toda a true sobre las funciones de producción', todoTrue(pre1), falsas(pre1));
  await db.exec(leer(MIG));
  const post1 = await fila(leer(POST));
  check('C3 tras la migración, la posterior sale toda a true', todoTrue(post1), falsas(post1));
  check('C3 … y da las mismas huellas que QA', post1.huella_rutas === HUELLA_RUTAS_DESPUES && post1.huella_disparador === HUELLA_TRIG_DESPUES,
    `${post1.huella_rutas} ${post1.huella_disparador}`);
  const pre2 = await fila(leer(PRE));
  check('C3 con la migración puesta, la previa ya no pasa', !todoTrue(pre2));
  await db.exec(leer(DES));
  const pre3 = await fila(leer(PRE));
  check('C3 tras el deshacer, la previa vuelve a pasar', todoTrue(pre3), falsas(pre3));
  const post3 = await fila(leer(POST));
  check('C3 … y la posterior ya no', !todoTrue(post3));
  await db.close();
}

// C4
check(`C4 existe ${DOC}`, existe(DOC));
const doc = existe(DOC) ? leer(DOC) : '';
if (existe(MIG)) check('C4 el documento nombra la migración con su huella', doc.includes(path.basename(MIG)) && doc.includes(md5(leer(MIG))));
for (const f of [PRE, POST, DES]) check(`C4 el documento nombra ${path.basename(f)}`, doc.includes(path.basename(f)));
const version = (leer('index.html').match(/fuente\.js\?v=([^"']+)/) || [])[1] || '';
check(`C4 el documento nombra la versión del programa (${version})`, !!version && doc.includes(version));
check('C4 el documento dice qué pasa con la fase 6 de inventario', /fase 6/i.test(doc) && doc.includes('20270102100000_f6_avisos_diarios.sql'));

console.log(`\nPUBF4_PAQUETE_F4H1=${fallos ? 'FAIL' : 'PASS'}${fallos ? ` (${fallos})` : ''}`);
process.exit(fallos ? 1 : 0);
