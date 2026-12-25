/**
 * Contrato PGlite de supabase/migrations/20261226130000_inv30_claves_stock_producto.sql
 *
 *   node tests/inventario/inv30-claves-stock-pglite-contract.mjs
 *
 * Entrega 3 de la fase 4, paso 4a (INV-30): el stock no puede apuntar a un producto que no existe.
 * Se aplica encima de los pasos 1 y 2 de INV-16 (la tabla catalogo_productos y su espejo).
 *   1. Claves foráneas de stock_ubicacion, stock_espacio_saldo y stock_producto_espacios hacia
 *      catalogo_productos (empresa, producto). Se crean sin revisar las filas viejas (NOT VALID): las
 *      filas huérfanas que ya existen no se tocan y se pueden seguir actualizando, pero ninguna fila
 *      nueva puede apuntar a un producto inexistente. Si una tabla no tiene huérfanas, la clave se
 *      valida entera en la misma migración.
 *   2. El espejo de la lista no borra de la tabla un producto que aún tiene stock: lo deja y apunta
 *      la incidencia «quitado_con_stock». Así guardar la lista nunca falla por la clave, y el resto
 *      de productos del mismo guardado sí se copian.
 *   3. private.inv30_huerfanos() cuenta, por tabla, empresa y local, las filas que apuntan a un
 *      producto que no está en el catálogo (también en el historial, solo para informar).
 *   4. Dos veces falla; sin el paso 2 falla; el deshacer vuelve al estado anterior y se puede
 *      reaplicar.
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
const MIG = await leer('supabase/migrations/20261226130000_inv30_claves_stock_producto.sql');
const R30 = await leer('supabase/production-migrations/inventario-fase4/R30_deshacer_inv30_claves_stock_producto.sql');
const R16B = await leer('supabase/production-migrations/inventario-fase4/R16B_deshacer_inv16_lectura_doble.sql');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
check('0. existen la migración y el deshacer', MIG.length > 0 && R30.length > 0);
if (!MIG || !R30) { console.log('\nINV30_CLAVES_STOCK_PGLITE=FAIL'); process.exit(1); }

const LISTA_E1 = [
  { id: 'A', nombre: 'Uno', localId: 'L1' },
  { id: 'B', nombre: 'Dos', localId: 'L1' },
  { id: 'C', nombre: 'Tres', localId: 'L1' },
];
const ANDAMIO = (huerfanas) => `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  create function private.plataforma_kv_permitido(p_empresa text, p_local text, p_key text, p_accion text)
    returns boolean language sql stable as $$ select true $$;
  create table public.almacen_kv (key text not null, value jsonb not null, updated_at timestamptz not null default now(),
    empresa_id text not null, local_id text, primary key (empresa_id, key));
  insert into public.almacen_kv (key, empresa_id, value) values ('productos','E1','${JSON.stringify(LISTA_E1)}');
  create table public.stock_ubicacion (empresa_id text not null, local_id text not null, producto_id text not null,
    almacen numeric not null default 0, piso numeric not null default 0, updated_at timestamptz default now(),
    primary key (empresa_id, local_id, producto_id));
  create table public.stock_espacio_saldo (empresa_id text not null, local_id text not null, espacio_id text not null,
    producto_id text not null, cantidad numeric not null default 0, primary key (empresa_id, local_id, espacio_id, producto_id));
  create table public.stock_producto_espacios (empresa_id text not null, local_id text not null, producto_id text not null,
    espacio_id text not null, prioridad integer default 0, primary key (empresa_id, local_id, producto_id, espacio_id));
  create table public.movimientos_stock (id bigserial primary key, empresa_id text, local_id text, producto_id text);
  insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen) values ('E1','L1','A',5);
  insert into public.stock_espacio_saldo values ('E1','L1','ESP','A',2);
  insert into public.movimientos_stock (empresa_id, local_id, producto_id) values ('E1','L1','A'),('E1','L1','VIEJO');
  ${huerfanas ? `insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen) values ('E1','L9','HUERFANO',3);` : ''}
`;

// 4b. sin el paso 2 no se aplica
{
  const db0 = new PGlite();
  await exec(db0, ANDAMIO(false));
  await exec(db0, MIG1);
  const r = await exec(db0, MIG);
  check('4b. sin el paso 2 falla en la comprobación previa', !r.ok && /INV30_PREFLIGHT/.test(r.error || ''), r.error);
}

async function montar(huerfanas) {
  const db = new PGlite();
  const a = await exec(db, ANDAMIO(huerfanas));
  const p1 = await exec(db, MIG1);
  const p2 = await exec(db, MIG2);
  const m = await exec(db, MIG);
  return { db, ok: a.ok && p1.ok && p2.ok && m.ok, error: a.error || p1.error || p2.error || m.error };
}
const validada = async (db, nombre) => (await db.query(`select convalidated v from pg_constraint where conname = $1`, [nombre])).rows[0]?.v;
const CLAVES = ['inv30_stock_ubicacion_producto', 'inv30_stock_espacio_saldo_producto', 'inv30_stock_producto_espacios_producto'];

// Sin huérfanas: claves validadas
{
  const { db, ok, error } = await montar(false);
  check('1a. sin huérfanas se aplica', ok, error);
  const v = await Promise.all(CLAVES.map((c) => validada(db, c)));
  check('1b. sin huérfanas las tres claves quedan validadas', v.every((x) => x === true), JSON.stringify(v));
  // El «deshacer» del paso 2 no se aplica con el 4a encima (devolvería el espejo que borra productos con stock).
  const espejo = async () => (await db.query(`select md5(prosrc) h from pg_proc where oid = to_regprocedure('private.inv16_espejar_catalogo(text,jsonb)')`)).rows[0]?.h;
  const antes = await espejo();
  const r16b = R16B ? await exec(db, R16B) : { ok: true };
  check('1c. el deshacer del paso 2 se niega con el paso 4a instalado, sin tocar el espejo',
    !r16b.ok && /INV16B_DESHACER:paso4a_instalado/.test(r16b.error || '') && (await espejo()) === antes, r16b.error);
}

// Con huérfanas
const { db, ok, error } = await montar(true);
check('1c. con una fila huérfana también se aplica', ok, error);
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const v = await Promise.all(CLAVES.map((c) => validada(db, c)));
check('1d. la tabla con huérfanas queda sin validar; las demás, validadas', v[0] === false && v[1] === true && v[2] === true, JSON.stringify(v));
check('1e. la fila huérfana sigue ahí, sin tocar', (await q(`select almacen from public.stock_ubicacion where producto_id='HUERFANO'`))[0]?.almacen == 3);

let r = await exec(db, `update public.stock_ubicacion set almacen = 4 where producto_id = 'HUERFANO'`);
check('1f. la fila huérfana se puede seguir actualizando', r.ok, r.error);
r = await exec(db, `insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen) values ('E1','L1','NO-EXISTE',1)`);
check('1g. no se puede crear stock de un producto que no existe', !r.ok && /inv30_stock_ubicacion_producto/.test(r.error || ''), r.error);
r = await exec(db, `insert into public.stock_espacio_saldo values ('E1','L1','ESP','NO-EXISTE',1)`);
check('1h. tampoco en el saldo por espacio', !r.ok && /inv30_stock_espacio_saldo_producto/.test(r.error || ''), r.error);
r = await exec(db, `insert into public.stock_producto_espacios values ('E2','L1','A','ESP',0)`);
check('1i. ni con el producto de otra empresa', !r.ok && /inv30_stock_producto_espacios_producto/.test(r.error || ''), r.error);
r = await exec(db, `insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen) values ('E1','L1','B',1)`);
check('1j. sí se puede crear stock de un producto del catálogo', r.ok, r.error);

// Alta nueva: al guardar la lista, el producto entra en la tabla y ya admite stock
const conAlta = [...LISTA_E1, { id: 'D', nombre: 'Cuatro', localId: 'L1' }];
await exec(db, `update public.almacen_kv set value = '${JSON.stringify(conAlta)}'::jsonb where empresa_id='E1' and key='productos'`);
r = await exec(db, `insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen) values ('E1','L1','D',1)`);
check('1k. un alta guardada en la lista ya admite stock en la misma transacción siguiente', r.ok, r.error);

// 2. quitar de la lista un producto con stock
const sinA = [{ id: 'B', nombre: 'Dos cambiado', localId: 'L1' }, { id: 'C', nombre: 'Tres', localId: 'L1' }, { id: 'D', nombre: 'Cuatro', localId: 'L1' }, { id: 'E', nombre: 'Cinco', localId: 'L1' }];
r = await exec(db, `update public.almacen_kv set value = '${JSON.stringify(sinA)}'::jsonb where empresa_id='E1' and key='productos'`);
check('2a. guardar la lista sin un producto con stock no falla', r.ok, r.error);
const filas = await q(`select producto_id, nombre from public.catalogo_productos where empresa_id='E1' order by producto_id`);
check('2b. el producto con stock se queda en la tabla', filas.some((f) => f.producto_id === 'A'), JSON.stringify(filas));
check('2c. el resto del guardado sí se copia (cambio y alta)', filas.find((f) => f.producto_id === 'B')?.nombre === 'Dos cambiado' && filas.some((f) => f.producto_id === 'E'), JSON.stringify(filas));
const inc = await q(`select motivo from private.inv16_espejo_incidencias where empresa_id='E1' order by ocurrido_en desc limit 1`);
check('2d. queda apuntada la incidencia quitado_con_stock', /^quitado_con_stock:1/.test(inc[0]?.motivo || ''), JSON.stringify(inc));
const dif = await q(`select count(*)::int n from private.inv16_catalogo_diferencias('E1')`);
check('2e. la comparación lista/tabla lo señala', dif[0].n > 0, JSON.stringify(dif));
// Quitar un producto sin stock sí lo borra de la tabla
const sinC = sinA.filter((p) => p.id !== 'C');
await exec(db, `update public.almacen_kv set value = '${JSON.stringify(sinC)}'::jsonb where empresa_id='E1' and key='productos'`);
const filas2 = await q(`select producto_id from public.catalogo_productos where empresa_id='E1' order by producto_id`);
check('2f. un producto sin stock quitado de la lista sí sale de la tabla', !filas2.some((f) => f.producto_id === 'C') && filas2.some((f) => f.producto_id === 'A'), JSON.stringify(filas2));

// 3. informe de huérfanas
const h = await q(`select tabla, empresa_id, local_id, huerfanas from private.inv30_huerfanos() order by tabla, local_id`);
const de = (t) => h.filter((x) => x.tabla === t).reduce((s, x) => s + Number(x.huerfanas), 0);
check('3a. el informe cuenta la huérfana de stock', de('stock_ubicacion') === 1, JSON.stringify(h));
check('3b. y la del historial, solo para informar', de('movimientos_stock') === 1, JSON.stringify(h));
r = await exec(db, `set role authenticated; select * from private.inv30_huerfanos();`);
await exec(db, 'reset role');
check('3c. la web no puede usar el informe', !r.ok, r.error);

// 4. dos veces, deshacer y reaplicar
r = await exec(db, MIG);
check('4a. aplicarla dos veces falla en la comprobación previa', !r.ok && /INV30_PREFLIGHT:ya_aplicada/.test(r.error || ''), r.error);
const md5Espejo = async () => (await q(`select md5(pg_get_functiondef('private.inv16_espejar_catalogo(text,jsonb)'::regprocedure)) h`))[0].h;
const db2 = new PGlite(); await exec(db2, ANDAMIO(false)); await exec(db2, MIG1); await exec(db2, MIG2);
const md5Antes = (await db2.query(`select md5(pg_get_functiondef('private.inv16_espejar_catalogo(text,jsonb)'::regprocedure)) h`)).rows[0].h;
check('4c. el espejo de partida es el que hay en QA (290460…)', md5Antes === '290460380c57ee98db500d4dcfa3d23c', md5Antes);
r = await exec(db, R30);
check('4d. el deshacer se aplica', r.ok, r.error);
const quedan = await q(`select count(*)::int n from pg_constraint where conname like 'inv30_%'`);
check('4e. tras deshacer no quedan claves y el espejo vuelve a ser el anterior', quedan[0].n === 0 && (await md5Espejo()) === md5Antes
  && (await q(`select to_regprocedure('private.inv30_huerfanos()') f`))[0].f === null, `${quedan[0].n} ${await md5Espejo()}`);
r = await exec(db, MIG);
check('4f. con la tabla distinta de la lista no termina de aplicarse', !r.ok && /INV30_POSTFLIGHT:la_copia_no_coincide/.test(r.error || ''), r.error);
await exec(db, `select private.inv16_espejar_catalogo(k.empresa_id, k.value) from public.almacen_kv k where k.key='productos'`);
r = await exec(db, MIG);
check('4g. con la copia al día se puede volver a aplicar', r.ok, r.error);

console.log(fallos ? `\nINV30_CLAVES_STOCK_PGLITE=FAIL (${fallos})` : '\nINV30_CLAVES_STOCK_PGLITE=PASS');
process.exit(fallos ? 1 : 0);
