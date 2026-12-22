/**
 * Contrato PGlite de supabase/migrations/20261222220000_producto_fotos.sql
 *
 *   node tests/rediseno/producto-fotos-pglite-contract.mjs
 *
 * Storage se simula con las piezas que usan las reglas: storage.buckets, storage.objects con RLS
 * y storage.foldername (misma definición que Supabase: las carpetas de la ruta, sin el archivo).
 * private.plataforma_kv_permitido se simula con una tabla de permisos (empresa, local, acción).
 *
 * Qué se fija:
 *   1. Crea el espacio privado «productos-fotos» (512 KB, solo JPEG y WebP).
 *   2. Quien puede editar los productos de su empresa y local sube, cambia y quita fotos ahí.
 *   3. Quien solo puede leerlos las ve, pero no sube ni quita.
 *   4. Otra empresa u otro local: ni ver ni subir.
 *   5. Rutas mal formadas (sin local, con subcarpetas, otra extensión, con «..») se rechazan.
 *   6. Las reglas no tocan otros espacios (qa-pruebas).
 *   7. Aplicarla dos veces falla en la comprobación previa.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261222220000_producto_fotos.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}

const db = new PGlite();
const andamio = await exec(db, `
  create schema if not exists private;
  create schema if not exists auth;
  create schema if not exists storage;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  grant usage on schema private, auth, storage to authenticated;
  create table public.sim_usuario (uid uuid);
  insert into public.sim_usuario values (null);
  grant select on public.sim_usuario to authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim_usuario $$;
  create table public.sim_permiso (uid uuid, empresa text, local text, accion text);
  grant select on public.sim_permiso to authenticated;
  create function private.plataforma_kv_permitido(e text, l text, k text, a text) returns boolean
    language sql stable security definer as $$
      select k = 'productos' and exists (select 1 from public.sim_permiso p
        where p.uid = auth.uid() and p.empresa = e and p.local = l
          and (p.accion = a or (a = 'leer' and p.accion = 'escribir')))
    $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  insert into storage.buckets values ('qa-pruebas','qa-pruebas',false,5242880,array['image/png']);
  create table storage.objects (id bigserial primary key, bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant select, insert, update, delete on storage.objects to authenticated;
  grant usage on sequence storage.objects_id_seq to authenticated;
  create function storage.foldername(name text) returns text[] language plpgsql as $$
    declare _parts text[]; begin select string_to_array(name, '/') into _parts; return _parts[1:array_length(_parts,1)-1]; end $$;
  insert into storage.objects (bucket_id, name) values ('qa-pruebas', 'EMP-A/L1/otra.png');
`);
check('andamio', andamio.ok, andamio.error);

const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);
const b = (await db.query(`select public, file_size_limit, allowed_mime_types from storage.buckets where id='productos-fotos'`)).rows[0];
check('1. espacio privado de 512 KB, solo JPEG y WebP', b && b.public === false && Number(b.file_size_limit) === 524288
  && JSON.stringify(b.allowed_mime_types) === JSON.stringify(['image/jpeg', 'image/webp']), JSON.stringify(b));

const EDITOR = '11111111-1111-4111-8111-111111111111';
const LECTOR = '22222222-2222-4222-8222-222222222222';
const AJENO = '33333333-3333-4333-8333-333333333333';
await db.exec(`insert into public.sim_permiso values
  ('${EDITOR}','EMP-A','L1','escribir'), ('${LECTOR}','EMP-A','L1','leer'), ('${AJENO}','EMP-B','L9','escribir');`);

async function como(uid, sql, params = []) {
  try {
    await db.exec('begin');
    await db.query('update public.sim_usuario set uid = $1', [uid]);
    await db.exec('set local role authenticated');
    const r = await db.query(sql, params);
    await db.exec('commit');
    return { ok: true, filas: r.rows, n: r.affectedRows };
  } catch (e) {
    try { await db.exec('rollback'); } catch (e2) {}
    return { ok: false, error: String(e && (e.message || e)) };
  }
}
const subir = (uid, ruta, bucket = 'productos-fotos') => como(uid, `insert into storage.objects (bucket_id, name) values ($1, $2)`, [bucket, ruta]);
const ver = (uid) => como(uid, `select name from storage.objects where bucket_id='productos-fotos' order by name`);

const r1 = await subir(EDITOR, 'EMP-A/L1/QA-CAT-AGUA.jpg');
check('2. el editor sube la foto de su empresa y local', r1.ok, r1.error);
const r1b = await subir(EDITOR, 'EMP-A/L1/QA-CAT-CAFE.webp');
check('2. también en WebP', r1b.ok, r1b.error);
const r1c = await como(EDITOR, `update storage.objects set name = name where bucket_id='productos-fotos' and name='EMP-A/L1/QA-CAT-AGUA.jpg'`);
check('2. el editor la cambia', r1c.ok && r1c.n === 1, r1c.error || String(r1c.n));

const v2 = await ver(LECTOR);
check('3. el lector las ve', v2.ok && v2.filas.length === 2, v2.error || JSON.stringify(v2.filas));
const r2 = await subir(LECTOR, 'EMP-A/L1/QA-CAT-OTRO.jpg');
check('3. el lector no sube', !r2.ok && /row-level security/i.test(r2.error), r2.error);
const r2b = await como(LECTOR, `delete from storage.objects where bucket_id='productos-fotos'`);
check('3. el lector no quita nada', r2b.ok && r2b.n === 0, r2b.error || String(r2b.n));

const v3 = await ver(AJENO);
check('4. otra empresa no ve nada', v3.ok && v3.filas.length === 0, JSON.stringify(v3.filas));
const r3 = await subir(AJENO, 'EMP-A/L1/intruso.jpg');
check('4. otra empresa no sube en la carpeta ajena', !r3.ok, r3.error);
const r3b = await subir(EDITOR, 'EMP-A/L2/QA-CAT-AGUA.jpg');
check('4. el editor no sube en otro local de su empresa sin permiso', !r3b.ok, r3b.error);

for (const [ruta, motivo] of [
  ['EMP-A/QA-CAT-AGUA.jpg', 'sin local'],
  ['EMP-A/L1/sub/QA-CAT-AGUA.jpg', 'con subcarpeta'],
  ['EMP-A/L1/QA-CAT-AGUA.png', 'PNG'],
  ['EMP-A/L1/QA-CAT-AGUA.jpg.exe', 'doble extensión'],
  ['EMP-A/L1/..jpg/x.jpg', 'con ..'],
  ['/L1/QA-CAT-AGUA.jpg', 'empresa vacía'],
]) {
  const r = await subir(EDITOR, ruta);
  check(`5. ruta rechazada (${motivo})`, !r.ok, r.error);
}

const v6 = await como(EDITOR, `select name from storage.objects where bucket_id='qa-pruebas'`);
check('6. las reglas nuevas no abren qa-pruebas', v6.ok && v6.filas.length === 0, JSON.stringify(v6.filas));
const r6 = await subir(EDITOR, 'EMP-A/L1/QA-CAT-AGUA.jpg', 'qa-pruebas');
check('6. ni dejan subir en qa-pruebas', !r6.ok, r6.error);

const r7 = await como(EDITOR, `delete from storage.objects where bucket_id='productos-fotos' and name='EMP-A/L1/QA-CAT-CAFE.webp'`);
check('2. el editor quita su foto', r7.ok && r7.n === 1, r7.error || String(r7.n));

const acl = (await db.query(`select has_function_privilege('anon','private.producto_foto_ruta_permitida(text,text)','execute') a,
  has_function_privilege('authenticated','private.producto_foto_ruta_permitida(text,text)','execute') b`)).rows[0];
check('anon no ejecuta la comprobación; authenticated sí', acl.a === false && acl.b === true, JSON.stringify(acl));

const otra = await exec(db, MIG);
check('7. aplicarla otra vez falla en la comprobación previa', !otra.ok && /PRODUCTO_FOTOS_PREFLIGHT_FALLO:ya_existe_el_espacio/.test(otra.error), otra.error);

// 8. Deshacer en producción (docs/plan-maestro/productos-produccion/DESHACER_P3_FOTOS.sql)
const DESHACER = await readFile(path.join(raiz, 'docs/plan-maestro/productos-produccion/DESHACER_P3_FOTOS.sql'), 'utf8');
const d0 = await exec(db, DESHACER);
check('8. deshacer se niega si hay fotos guardadas', !d0.ok && /DESHACER_P3_PREFLIGHT:hay_fotos_guardadas/.test(d0.error), d0.error);
await db.exec(`delete from storage.objects where bucket_id='productos-fotos'`);
const d1 = await exec(db, DESHACER);
const quedan = (await db.query(`select (select count(*)::int from pg_policies where schemaname='storage' and tablename='objects' and policyname like 'productos_fotos_%') reglas,
  to_regprocedure('private.producto_foto_ruta_permitida(text,text)') f,
  (select count(*)::int from storage.objects where bucket_id='qa-pruebas') qa`)).rows[0];
check('8. sin fotos, deshacer quita las 4 reglas y la función, y no toca qa-pruebas', d1.ok && quedan.reglas === 0 && !quedan.f && quedan.qa === 1, d1.error || JSON.stringify(quedan));
const d2 = await exec(db, DESHACER);
check('8. deshacer dos veces se niega', !d2.ok && /DESHACER_P3_PREFLIGHT:no_esta_aplicado/.test(d2.error), d2.error);
const re0 = await exec(db, MIG);
check('8. con el espacio aún creado, volver a aplicar se niega (hay que borrarlo antes desde el panel)', !re0.ok && /ya_existe_el_espacio/.test(re0.error), re0.error);
await db.exec(`delete from storage.buckets where id='productos-fotos'`);
const re1 = await exec(db, MIG);
check('8. borrado el espacio, se puede volver a aplicar', re1.ok, re1.error);

await db.close();
if (fallos) { console.log(`PRODUCTO_FOTOS_PGLITE=FAIL (${fallos})`); process.exit(1); }
console.log('PRODUCTO_FOTOS_PGLITE=PASS');
