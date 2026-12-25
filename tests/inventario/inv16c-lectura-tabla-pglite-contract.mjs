/**
 * Contrato PGlite de supabase/migrations/20261226120000_inv16_lectura_tabla.sql
 *
 *   node tests/inventario/inv16c-lectura-tabla-pglite-contract.mjs
 *
 * Entrega 3 de la fase 4, paso 3a (INV-16): interruptor por local para leer el catálogo de la tabla.
 * Se aplica encima de los pasos 1 y 2.
 *   1. public.inv16_catalogo_leer(empresa, local) devuelve el catálogo con el mismo permiso que leer
 *      la lista. Con el interruptor apagado (lo normal), devuelve la lista tal cual.
 *   2. Con el interruptor encendido para ese local, lo devuelve de la tabla, en el mismo orden e
 *      idéntico a la lista. Los demás locales siguen leyendo la lista.
 *   3. El interruptor solo se enciende si lista y tabla coinciden en ese momento.
 *   4. Si después de encenderlo el espejo apunta una incidencia en esa empresa, se vuelve a leer la
 *      lista solo (sin apagar nada) y se dice por qué.
 *   5. Encenderlo o apagarlo queda solo para la base (función interna); nadie lo hace desde la web.
 *   6. 5.000 productos: la lectura de la tabla es idéntica a la lista.
 *   7. Dos veces falla; sin el paso 2 falla; el deshacer vuelve al paso 2 y se puede reaplicar.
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
const MIG3 = await leer('supabase/migrations/20261226120000_inv16_lectura_tabla.sql');
const R16C = await leer('supabase/production-migrations/inventario-fase4/R16C_deshacer_inv16_lectura_tabla.sql');
const R16B = await leer('supabase/production-migrations/inventario-fase4/R16B_deshacer_inv16_lectura_doble.sql');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} try { await db.exec('reset role'); } catch (e3) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
check('0. existen las migraciones y el deshacer', MIG1.length > 0 && MIG2.length > 0 && MIG3.length > 0 && R16C.length > 0);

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
  create table public.sim_permiso (uid uuid, empresa text, clave text);
  create function private.plataforma_kv_permitido(p_empresa text, p_local text, p_key text, p_accion text)
    returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.sim_permiso s where s.uid = auth.uid() and s.empresa = p_empresa and s.clave = p_key) $$;
  create table public.almacen_kv (key text not null, value jsonb not null, updated_at timestamptz not null default now(),
    empresa_id text not null, local_id text, primary key (empresa_id, key));
  grant select, insert, update, delete on public.almacen_kv to authenticated;
  insert into public.sim_permiso values
    ('11111111-1111-4111-8111-111111111111','E1','productos'),
    ('11111111-1111-4111-8111-111111111111','E3','productos'),
    ('22222222-2222-4222-8222-222222222222','E1','proveedores');
  insert into public.almacen_kv (key, empresa_id, value) values
    ('productos','E1','[{"id":"B","nombre":"Dos","localId":"L1","precioVenta":2.5},{"id":"A","nombre":"Uno","localId":"L1"},{"id":"C","nombre":"Tres","localId":"L2","activo":false}]'),
    ('productos','E2','[{"id":"Z","nombre":"Otra","localId":"M1"}]');
`;

// 7b. sin el paso 2 no se aplica
{
  const db0 = new PGlite();
  await exec(db0, ANDAMIO);
  await exec(db0, MIG1);
  const r = MIG3 ? await exec(db0, MIG3) : { ok: true };
  check('7b. sin el paso 2 falla en la comprobación previa', !r.ok && /INV16C_PREFLIGHT/.test(r.error || ''), r.error);
}

const db = new PGlite();
check('andamio', (await exec(db, ANDAMIO)).ok);
check('se aplica el paso 1', (await exec(db, MIG1)).ok);
check('se aplica el paso 2', (await exec(db, MIG2)).ok);
const m3 = MIG3 ? await exec(db, MIG3) : { ok: false, error: 'sin migración' };
check('se aplica el paso 3a', m3.ok, m3.error);
// El «deshacer» del paso 2 no se aplica con el 3a encima (quitaría la columna orden que lee el 3a).
const r16b = R16B ? await exec(db, R16B) : { ok: true };
check('0b. el deshacer del paso 2 se niega con el paso 3a instalado, sin tocar nada',
  !r16b.ok && /INV16B_DESHACER:paso3a_instalado/.test(r16b.error || '')
  && (await db.query(`select count(*)::int n from information_schema.columns where table_name = 'catalogo_productos' and column_name = 'orden'`)).rows[0].n === 1, r16b.error);

const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const PROP = '11111111-1111-4111-8111-111111111111', OTRO = '22222222-2222-4222-8222-222222222222';
const lista = async (emp) => (await q(`select value from public.almacen_kv where key='productos' and empresa_id=$1`, [emp]))[0]?.value ?? null;
const guardar = (emp, valor) => exec(db, `update public.almacen_kv set value='${JSON.stringify(valor).replace(/'/g, "''")}'::jsonb where key='productos' and empresa_id='${emp}'`);
async function leerCat(uid, emp, loc, rol = 'authenticated') {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await db.exec(`begin; set local role ${rol};`);
    const r = await db.query(`select public.inv16_catalogo_leer($1, $2) r`, [emp, loc]);
    await db.exec('commit');
    return { ok: true, r: r.rows[0].r };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}
const fijar = async (emp, loc, activo) => {
  try { return { ok: true, r: (await q(`select private.inv16_fijar_lectura_tabla($1, $2, $3) r`, [emp, loc, activo]))[0].r }; }
  catch (e) { return { ok: false, error: String(e.message || e) }; }
};
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 1. apagado: la lista tal cual
let r = await leerCat(PROP, 'E1', 'L1');
check('1a. apagado: devuelve la lista tal cual, en su orden', r.ok && r.r.ok === true && r.r.fuente === 'lista' && igual(r.r.productos, await lista('E1')), r.error || JSON.stringify(r.r));
r = await leerCat(PROP, 'E3', 'X1');
check('1b. empresa sin lista: productos null', r.ok && r.r.fuente === 'lista' && r.r.productos === null, r.error || JSON.stringify(r.r));

// 3. solo se enciende si coinciden
await exec(db, `alter table public.catalogo_productos disable trigger all; update public.catalogo_productos set orden = 9 where empresa_id='E1' and producto_id='A'; alter table public.catalogo_productos enable trigger all;`);
let f = await fijar('E1', 'L1', true);
check('3a. con diferencias no se enciende', !f.ok && /INV16C_LECTURA:hay_diferencias/.test(f.error || ''), f.error || JSON.stringify(f.r));
await exec(db, `select private.inv16_espejar_catalogo(k.empresa_id, k.value) from public.almacen_kv k where k.key='productos' and k.empresa_id='E1'`);
f = await fijar('E1', 'L1', true);
check('3b. sin diferencias se enciende', f.ok && f.r?.activo === true, f.error || JSON.stringify(f.r));
f = await fijar('E9', 'L1', true);
check('3c. no se enciende para una empresa sin lista', !f.ok && /INV16C_LECTURA:sin_lista/.test(f.error || ''), f.error || JSON.stringify(f.r));

// 2. encendido: de la tabla, idéntico; otro local sigue con la lista
r = await leerCat(PROP, 'E1', 'L1');
check('2a. encendido: lee de la tabla', r.ok && r.r.fuente === 'tabla', r.error || JSON.stringify(r.r));
check('2b. idéntico a la lista, en el mismo orden', r.ok && igual(r.r.productos, await lista('E1')), JSON.stringify(r.r?.productos));
r = await leerCat(PROP, 'E1', 'L2');
check('2c. otro local de la misma empresa sigue leyendo la lista', r.ok && r.r.fuente === 'lista', r.error || JSON.stringify(r.r));
await guardar('E1', [{ id: 'A', nombre: 'Uno bis', localId: 'L1' }, { id: 'D', nombre: 'Cuatro', localId: 'L1' }, { id: 'B', nombre: 'Dos', localId: 'L1', precioVenta: 2.5 }]);
r = await leerCat(PROP, 'E1', 'L1');
check('2d. tras guardar, la tabla devuelve lo guardado', r.ok && r.r.fuente === 'tabla' && igual(r.r.productos, await lista('E1')), JSON.stringify(r.r?.productos));
await guardar('E1', []);
r = await leerCat(PROP, 'E1', 'L1');
check('2e. lista vacía: la tabla devuelve []', r.ok && r.r.fuente === 'tabla' && igual(r.r.productos, []), JSON.stringify(r.r));
await guardar('E1', [{ id: 'A', nombre: 'Uno', localId: 'L1' }, { id: 'B', nombre: 'Dos', localId: 'L1' }]);

// 4. incidencia del espejo tras encenderlo: vuelve a la lista
await exec(db, `insert into private.inv16_espejo_incidencias (empresa_id, motivo) values ('E1', 'prueba')`);
r = await leerCat(PROP, 'E1', 'L1');
check('4a. con una incidencia posterior vuelve a leer la lista y dice por qué', r.ok && r.r.fuente === 'lista' && r.r.motivo === 'incidencia_espejo' && igual(r.r.productos, await lista('E1')), r.error || JSON.stringify(r.r));
const sigue = (await q(`select activo from private.inv16_lectura_tabla where empresa_id='E1' and local_id='L1'`))[0];
check('4b. el interruptor no se apaga solo', sigue?.activo === true, JSON.stringify(sigue));
f = await fijar('E1', 'L1', true);
r = await leerCat(PROP, 'E1', 'L1');
check('4c. al volver a encenderlo (con todo coincidiendo) lee otra vez la tabla', f.ok && r.ok && r.r.fuente === 'tabla', f.error || JSON.stringify(r.r));

// 5. permisos
r = await leerCat(null, 'E1', 'L1');
check('5a. sin sesión: error', !r.ok, r.ok ? JSON.stringify(r.r) : '');
r = await leerCat(OTRO, 'E1', 'L1');
check('5b. sin permiso de productos: error', !r.ok && /inv16_no_autorizado/.test(r.error || ''), r.ok ? JSON.stringify(r.r) : r.error);
r = await leerCat(PROP, 'E2', 'M1');
check('5c. de otra empresa: error', !r.ok && /inv16_no_autorizado/.test(r.error || ''), r.ok ? JSON.stringify(r.r) : r.error);
r = await leerCat(PROP, 'E1', 'L1', 'anon');
check('5d. anon no puede leer', !r.ok, r.ok ? 'se pudo' : '');
for (const [nombre, sql] of [
  ['encender el interruptor', `select private.inv16_fijar_lectura_tabla('E1','L2',true)`],
  ['leer los interruptores', `select count(*) from private.inv16_lectura_tabla`],
  ['leer la tabla del catálogo', `select count(*) from public.catalogo_productos`],
]) {
  const x = await exec(db, `begin; set local role authenticated; ${sql}; commit;`);
  check(`5e. authenticated no puede ${nombre}`, !x.ok, x.ok ? 'se pudo' : '');
}

// 8. apagar
f = await fijar('E1', 'L1', false);
r = await leerCat(PROP, 'E1', 'L1');
check('8. apagado otra vez: vuelve a la lista', f.ok && f.r?.activo === false && r.ok && r.r.fuente === 'lista', f.error || JSON.stringify(r.r));

// 6. 5.000 productos
{
  const grande = Array.from({ length: 5000 }, (_, i) => ({ id: 'P' + (4999 - i), nombre: 'Producto ' + i, localId: 'L1', costo: i / 7, precioVenta: i % 13 }));
  await guardar('E1', grande);
  f = await fijar('E1', 'L1', true);
  const t0 = Date.now();
  r = await leerCat(PROP, 'E1', 'L1');
  const ms = Date.now() - t0;
  check('6. 5.000 productos: la tabla devuelve exactamente la lista', f.ok && r.ok && r.r.fuente === 'tabla' && r.r.productos.length === 5000 && r.r.productos[0].id === 'P4999'
    && igual(r.r.productos, await lista('E1')), `${ms} ms`);
}

// 7. dos veces, deshacer y reaplicar
const m3b = MIG3 ? await exec(db, MIG3) : { ok: true };
check('7a. aplicarla dos veces falla en la comprobación previa', !m3b.ok && /INV16C_PREFLIGHT/.test(m3b.error || ''), m3b.error);
const u = R16C ? await exec(db, R16C) : { ok: false, error: 'sin deshacer' };
const tras = (await q(`select to_regprocedure('public.inv16_catalogo_leer(text,text)') l, to_regprocedure('private.inv16_fijar_lectura_tabla(text,text,boolean)') f, to_regclass('private.inv16_lectura_tabla') t,
  to_regprocedure('public.inv16_catalogo_lectura_doble(text,text)') paso2`))[0];
check('7c. el deshacer quita la lectura, el interruptor y su tabla, y deja el paso 2', u.ok && !tras.l && !tras.f && !tras.t && !!tras.paso2, u.error || JSON.stringify(tras));
const m3c = MIG3 ? await exec(db, MIG3) : { ok: false };
check('7d. se puede volver a aplicar', m3c.ok, m3c.error);

console.log(fallos ? `INV16C_LECTURA_TABLA=FAIL (${fallos})` : 'INV16C_LECTURA_TABLA=PASS');
process.exit(fallos ? 1 : 0);
