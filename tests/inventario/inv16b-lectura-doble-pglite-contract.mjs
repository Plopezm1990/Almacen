/**
 * Contrato PGlite de supabase/migrations/20261226110000_inv16_lectura_doble.sql
 *
 *   node tests/inventario/inv16b-lectura-doble-pglite-contract.mjs
 *
 * Entrega 3 de la fase 4, paso 2 (INV-16): lectura doble. Se aplica encima del paso 1.
 *   1. La tabla guarda la posición de cada producto en la lista (orden), también en la copia inicial.
 *   2. Mover un producto de sitio pone al día el orden; la comparación detecta un orden distinto.
 *   3. public.inv16_catalogo_lectura_doble(empresa, local) compara lista y tabla en el mismo instante:
 *      coincide, cuántos productos tiene cada una y el detalle (como mucho 20) de lo que no coincide.
 *   4. Pide el mismo permiso que leer la lista: sin sesión, sin permiso o de otra empresa, error.
 *   5. Cada comprobación queda apuntada (empresa, local, usuario, resultado) en una tabla interna.
 *   6. authenticated solo puede ejecutar esa función: ni la tabla de comprobaciones ni la tabla del
 *      catálogo, ni las funciones internas. anon, nada.
 *   7. Aplicarla dos veces falla en la comprobación previa; sin el paso 1, también.
 *   8. El «deshacer» del paso 2 vuelve al paso 1 tal cual (sin orden ni función) y la copia sigue.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const leer = async (r) => { try { return await readFile(path.join(raiz, r), 'utf8'); } catch (e) { return ''; } };
const MIG1 = await leer('supabase/migrations/20261226100000_inv16_catalogo_tablas.sql');
const MIG2 = await leer('supabase/migrations/20261226110000_inv16_lectura_doble.sql');
const R16B = await leer('supabase/production-migrations/inventario-fase4/R16B_deshacer_inv16_lectura_doble.sql');
const R16 = await leer('supabase/production-migrations/inventario-fase4/R16_deshacer_inv16_catalogo_tablas.sql');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} try { await db.exec('reset role'); } catch (e3) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
check('0. existen las migraciones y el deshacer', MIG1.length > 0 && MIG2.length > 0 && R16B.length > 0);

const ANDAMIO = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  grant usage on schema public, private, auth to authenticated, anon;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema private grant all on tables to anon, authenticated;
  alter default privileges grant execute on functions to public;
  create table public.sim_usuario (uid uuid);
  insert into public.sim_usuario values (null);
  grant select on public.sim_usuario to authenticated, anon;
  create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim_usuario $$;
  -- Permiso de lectura de la lista, como private.plataforma_kv_permitido en QA (simulado con una tabla).
  create table public.sim_permiso (uid uuid, empresa text, clave text);
  create function private.plataforma_kv_permitido(p_empresa text, p_local text, p_key text, p_accion text)
    returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.sim_permiso s where s.uid = auth.uid() and s.empresa = p_empresa and s.clave = p_key) $$;
  create table public.almacen_kv (key text not null, value jsonb not null, updated_at timestamptz not null default now(),
    empresa_id text not null, local_id text, primary key (empresa_id, key));
  grant select, insert, update, delete on public.almacen_kv to authenticated;
  insert into public.sim_permiso values
    ('11111111-1111-4111-8111-111111111111','E1','productos'),
    ('22222222-2222-4222-8222-222222222222','E1','proveedores');
  insert into public.almacen_kv (key, empresa_id, value) values
    ('productos','E1','[{"id":"A","nombre":"Uno","localId":"L1"},{"id":"B","nombre":"Dos","localId":"L1"},{"id":"C","nombre":"Tres","localId":"L2"}]'),
    ('productos','E2','[{"id":"Z","nombre":"Otra","localId":"M1"}]');
`;

// 7b. sin el paso 1, el paso 2 no se aplica
{
  const db0 = new PGlite();
  await exec(db0, ANDAMIO);
  const r = MIG2 ? await exec(db0, MIG2) : { ok: true };
  check('7b. sin el paso 1 falla en la comprobación previa', !r.ok && /INV16B_PREFLIGHT/.test(r.error || ''), r.error);
}

const db = new PGlite();
const a = await exec(db, ANDAMIO);
check('andamio', a.ok, a.error);
const m1 = await exec(db, MIG1);
check('se aplica el paso 1', m1.ok, m1.error);
const m2 = MIG2 ? await exec(db, MIG2) : { ok: false, error: 'sin migración' };
check('se aplica el paso 2', m2.ok, m2.error);
// El «deshacer» del paso 1 no se aplica con el paso 2 encima (dejaría la lectura doble sin tabla).
const r16 = R16 ? await exec(db, R16) : { ok: true };
check('0b. el deshacer del paso 1 se niega con el paso 2 instalado, sin tocar nada',
  !r16.ok && /INV16_DESHACER:paso2_instalado/.test(r16.error || '') && (await db.query(`select to_regclass('public.catalogo_productos') t`)).rows[0].t !== null, r16.error);

const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const orden = async (emp) => q(`select producto_id, orden from public.catalogo_productos where empresa_id=$1 order by orden`, [emp]).catch(() => []);
const difs = async (emp) => q(`select * from private.inv16_catalogo_diferencias($1)`, [emp]).catch((e) => [{ error: String(e.message) }]);
const guardar = (emp, valor) => exec(db, `update public.almacen_kv set value='${JSON.stringify(valor).replace(/'/g, "''")}'::jsonb where key='productos' and empresa_id='${emp}'`);
const PROP = '11111111-1111-4111-8111-111111111111', OTRO = '22222222-2222-4222-8222-222222222222';
async function lectura(uid, emp, loc, rol = 'authenticated') {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await db.exec(`begin; set local role ${rol};`);
    const r = await db.query(`select public.inv16_catalogo_lectura_doble($1, $2) r`, [emp, loc]);
    await db.exec('commit');
    return { ok: true, r: r.rows[0].r };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}

// 1. orden en la copia inicial
let o = await orden('E1');
check('1. la copia inicial guarda la posición de cada producto', JSON.stringify(o.map((x) => [x.producto_id, x.orden])) === JSON.stringify([['A', 1], ['B', 2], ['C', 3]]), JSON.stringify(o));

// 2. mover de sitio
let g = await guardar('E1', [{ id: 'C', nombre: 'Tres', localId: 'L2' }, { id: 'A', nombre: 'Uno', localId: 'L1' }, { id: 'B', nombre: 'Dos', localId: 'L1' }]);
o = await orden('E1');
check('2a. mover un producto pone al día el orden', g.ok && JSON.stringify(o.map((x) => x.producto_id)) === JSON.stringify(['C', 'A', 'B']), JSON.stringify(o));
check('2b. sin diferencias tras moverlo', JSON.stringify(await difs('E1')) === '[]', JSON.stringify(await difs('E1')));
await exec(db, `alter table public.catalogo_productos disable trigger all; update public.catalogo_productos set orden = 9 where empresa_id='E1' and producto_id='C'`);
const d2 = await difs('E1');
check('2c. la comparación detecta un orden distinto', d2.length === 1 && d2[0].producto_id === 'C' && d2[0].motivo === 'orden', JSON.stringify(d2));

// 3. lectura doble
let r = await lectura(PROP, 'E1', 'L1');
check('3a. con diferencias: no coincide y da el detalle',
  r.ok && r.r.ok === true && r.r.coincide === false && r.r.diferencias === 1 && r.r.productos_lista === 3 && r.r.filas_tabla === 3
  && Array.isArray(r.r.detalle) && r.r.detalle[0]?.producto_id === 'C' && r.r.detalle[0]?.motivo === 'orden', r.error || JSON.stringify(r.r));
await exec(db, `update public.catalogo_productos set orden = 1 where empresa_id='E1' and producto_id='C'`);
r = await lectura(PROP, 'E1', 'L1');
check('3b. sin diferencias: coincide', r.ok && r.r.coincide === true && r.r.diferencias === 0 && r.r.detalle.length === 0, r.error || JSON.stringify(r.r));
await exec(db, `insert into public.catalogo_productos (empresa_id, producto_id, datos, orden) select 'E1', 'X' || i, '{}'::jsonb, 100 + i from generate_series(1, 30) i`);
r = await lectura(PROP, 'E1', 'L1');
check('3c. el detalle se limita a 20', r.ok && r.r.diferencias === 30 && r.r.detalle.length === 20, r.error || JSON.stringify({ d: r.r?.diferencias, n: r.r?.detalle?.length }));
await exec(db, `delete from public.catalogo_productos where producto_id like 'X%'`);

// 4. permisos de la función
r = await lectura(null, 'E1', 'L1');
check('4a. sin sesión: error', !r.ok, r.ok ? JSON.stringify(r.r) : r.error.slice(0, 60));
r = await lectura(OTRO, 'E1', 'L1');
check('4b. sin permiso de productos: error', !r.ok && /inv16_no_autorizado/.test(r.error || ''), r.ok ? JSON.stringify(r.r) : r.error.slice(0, 60));
r = await lectura(PROP, 'E2', 'M1');
check('4c. de otra empresa: error', !r.ok && /inv16_no_autorizado/.test(r.error || ''), r.ok ? JSON.stringify(r.r) : r.error.slice(0, 60));
r = await lectura(PROP, 'E1', 'L1', 'anon');
check('4d. anon no puede ejecutarla', !r.ok, r.ok ? 'se pudo' : r.error.slice(0, 60));

// 5. registro de comprobaciones
const reg = await q(`select empresa_id, local_id, usuario::text u, coincide, diferencias, productos_lista, filas_tabla from private.inv16_lecturas_dobles order by id`).catch(() => []);
check('5. cada comprobación queda apuntada con empresa, local, usuario y resultado',
  reg.length === 3 && reg.every((x) => x.empresa_id === 'E1' && x.local_id === 'L1' && x.u === PROP) && reg[0].coincide === false && reg[1].coincide === true && reg[2].diferencias === 30,
  JSON.stringify(reg));

// 6. permisos sobre lo demás
for (const [nombre, sql] of [
  ['leer las comprobaciones', `select count(*) from private.inv16_lecturas_dobles`],
  ['leer la tabla del catálogo', `select count(*) from public.catalogo_productos`],
  ['ejecutar la comparación interna', `select * from private.inv16_catalogo_diferencias(null)`],
]) {
  const x = await exec(db, `begin; set local role authenticated; ${sql}; commit;`);
  const visible = x.ok ? (await q(`select 1`)) : null;
  check(`6. authenticated no puede ${nombre}`, !x.ok, x.ok ? 'se pudo' : x.error.slice(0, 70));
}
const anonCat = await exec(db, `begin; set local role anon; select count(*) from public.catalogo_productos; commit;`);
check('6. anon no puede leer la tabla del catálogo', !anonCat.ok, anonCat.ok ? 'se pudo' : '');

// 7. dos veces
const m2b = MIG2 ? await exec(db, MIG2) : { ok: true };
check('7a. aplicarla dos veces falla en la comprobación previa', !m2b.ok && /INV16B_PREFLIGHT/.test(m2b.error || ''), m2b.error);

// 8. deshacer el paso 2
const u = R16B ? await exec(db, R16B) : { ok: false, error: 'sin deshacer' };
const tras = (await q(`select
  (select count(*)::int from information_schema.columns where table_name='catalogo_productos' and column_name='orden') col,
  to_regprocedure('public.inv16_catalogo_lectura_doble(text,text)') f, to_regclass('private.inv16_lecturas_dobles') t`))[0];
check('8a. el deshacer quita el orden, la función y las comprobaciones', u.ok && tras.col === 0 && !tras.f && !tras.t, u.error || JSON.stringify(tras));
g = await guardar('E1', [{ id: 'A', nombre: 'Uno', localId: 'L1' }, { id: 'D', nombre: 'Cuatro', localId: 'L1' }]);
const d8 = await difs('E1');
check('8b. tras deshacer, el espejo del paso 1 sigue funcionando', g.ok && JSON.stringify(d8) === '[]'
  && (await q(`select count(*)::int n from public.catalogo_productos where empresa_id='E1'`))[0].n === 2, JSON.stringify(d8));
const m2c = MIG2 ? await exec(db, MIG2) : { ok: false };
check('8c. se puede volver a aplicar', m2c.ok && JSON.stringify(await difs(null)) === '[]', m2c.error);

console.log(fallos ? `INV16B_LECTURA_DOBLE=FAIL (${fallos})` : 'INV16B_LECTURA_DOBLE=PASS');
process.exit(fallos ? 1 : 0);
