/**
 * Contrato PGlite de supabase/migrations/20261222231000_inv02_cantidades_producto.sql
 *
 *   node tests/inventario/inv02-cantidades-producto-pglite-contract.mjs
 *
 * INV-02 (decimales) e INV-12 (stock mínimo) de la auditoría de Inventario (22/12/2026).
 * Antes ninguna pantalla podía cambiar en el servidor si un producto admite decimales ni su
 * mínimo: el guardado del catálogo los ignora o los sustituye por el valor del servidor.
 *
 * Qué se fija (las tablas copian las columnas de QA; los permisos se simulan con tablas):
 *   1. Propietario o Encargado activan decimales: stock (local y por espacios), catálogo del TPV y
 *      ficha del producto pasan a fraccionable con 3 decimales.
 *   2. El mínimo se guarda en el stock y en el catálogo; sin mínimo, se conserva el que había.
 *   3. No se pueden quitar los decimales si el stock tiene decimales (12,5 kg); con 12 sí.
 *   4. Sin permiso de stock, de otro local, producto inexistente o mínimo negativo: error y nada cambia.
 *   5. Producto aún sin fila de stock: se actualiza el catálogo sin error.
 *   6. El resto del catálogo (otros productos y campos) queda igual.
 *   7. Aplicarla dos veces falla en la comprobación previa.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261222231000_inv02_cantidades_producto.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} try { await db.exec('reset role'); } catch (e3) {} return { ok: false, error: String(e && (e.message || e)) }; }
}

const db = new PGlite();
const andamio = await exec(db, `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  grant usage on schema private, auth to authenticated;
  create table public.sim_usuario (uid uuid);
  insert into public.sim_usuario values (null);
  grant select on public.sim_usuario to authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim_usuario $$;
  create table public.sim_miembro (uid uuid, empresa text, local text, rol text);
  create function private.la_tiene_local(p_empresa text, p_local text) returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.empresa = p_empresa and m.local = p_local) $$;
  create function private.pm07_puede_gestionar_stock() returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.rol in ('Propietario','Encargado')) $$;
  grant execute on all functions in schema private to authenticated;

  create table public.almacen_kv (key text not null, value jsonb not null, updated_at timestamptz not null default now(),
    empresa_id text not null, local_id text, primary key (empresa_id, key));
  create table public.stock_ubicacion (empresa_id text, local_id text, producto_id text, almacen numeric(18,6) not null default 0,
    piso numeric(18,6) not null default 0, minimo numeric(18,6) not null default 0, fraccionable boolean not null default false,
    precision_cantidad smallint not null default 0, updated_at timestamptz not null default now(), local_operable boolean not null default true,
    unidad text not null default 'ud', primary key (empresa_id, local_id, producto_id),
    check (almacen >= 0), check (piso >= 0), check (minimo >= 0), check (precision_cantidad between 0 and 6));
  create table public.stock_espacio_saldo (empresa_id text, local_id text, espacio_id text, producto_id text, cantidad numeric(18,6) not null default 0,
    minimo numeric(18,6) not null default 0, fraccionable boolean not null default false, precision_cantidad smallint not null default 0,
    updated_at timestamptz not null default now(), es_principal boolean not null default false,
    primary key (empresa_id, local_id, espacio_id, producto_id), check (cantidad >= 0), check (minimo >= 0));
  create table public.catalogo_tpv_productos (empresa_id text, local_id text, producto_id text, currency_code text default 'EUR',
    nombre text, unidad text, fraccionable boolean not null default false, precision_cantidad smallint not null default 0,
    version integer not null default 1, updated_at timestamptz not null default now(), primary key (empresa_id, local_id, producto_id, currency_code));
  insert into public.catalogo_tpv_productos (empresa_id, local_id, producto_id, nombre, unidad) values ('E1','L1','HARINA','Harina','kg');

  insert into public.sim_miembro values
    ('11111111-1111-4111-8111-111111111111','E1','L1','Propietario'),
    ('33333333-3333-4333-8333-333333333333','E1','L1','Cajero/a');
  insert into public.almacen_kv (key, empresa_id, value) values ('productos','E1','[
    {"id":"HARINA","nombre":"Harina","unidad":"kg","localId":"L1","costo":0.7,"fraccionable":false,"precisionCantidad":0,"stockMinimo":0},
    {"id":"CHOCO","nombre":"Chocolate","unidad":"kg","localId":"L1","costo":9},
    {"id":"NUEVO","nombre":"Leche","unidad":"l","localId":"L1"},
    {"id":"OTRO","nombre":"Agua","unidad":"ud","localId":"L2"}
  ]'::jsonb);
  insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso, minimo, unidad) values
    ('E1','L1','HARINA',100,0,5,'kg'), ('E1','L1','CHOCO',12,0,0,'kg');
  insert into public.stock_espacio_saldo (empresa_id, local_id, espacio_id, producto_id, cantidad) values ('E1','L1','ESP1','HARINA',100);
`);
check('andamio', andamio.ok, andamio.error);
const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);

const PROP = '11111111-1111-4111-8111-111111111111', CAJ = '33333333-3333-4333-8333-333333333333';
async function rpc(uid, args) {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await db.exec('begin; set local role authenticated;');
    const r = await db.query(`select public.inv02_configurar_cantidades_producto($1,$2,$3,$4,$5) r`, args);
    await db.exec('commit');
    return { ok: true, r: r.rows[0].r };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}
const su = async (p) => (await db.query(`select fraccionable f, precision_cantidad pr, minimo::float m, almacen::float a from public.stock_ubicacion where producto_id=$1`, [p])).rows[0];
const kv = async (p) => (await db.query(`select e from public.almacen_kv k, jsonb_array_elements(k.value) e where k.key='productos' and e->>'id'=$1`, [p])).rows[0]?.e;
const kvTodo = async () => (await db.query(`select value from public.almacen_kv where key='productos'`)).rows[0].value;
const antes = await kvTodo();

// 1. activar decimales
let r = await rpc(PROP, ['E1', 'L1', 'HARINA', true, null]);
let s = await su('HARINA'); let k = await kv('HARINA');
const esp = (await db.query(`select fraccionable f, precision_cantidad pr from public.stock_espacio_saldo where producto_id='HARINA'`)).rows[0];
check('1a. Propietario activa decimales', r.ok && r.r?.ok === true, r.error || JSON.stringify(r.r));
check('1b. stock del local: fraccionable con 3 decimales', s.f === true && s.pr === 3, JSON.stringify(s));
check('1c. stock por espacios: igual', esp.f === true && esp.pr === 3, JSON.stringify(esp));
const cat = (await db.query(`select fraccionable f, precision_cantidad pr, version v from public.catalogo_tpv_productos where producto_id='HARINA'`)).rows[0];
check('1e. catálogo del TPV: fraccionable, 3 decimales y nueva versión', cat.f === true && cat.pr === 3 && cat.v === 2, JSON.stringify(cat));
check('1d. catálogo: fraccionable y precisionCantidad 3', k.fraccionable === true && k.precisionCantidad === 3, JSON.stringify(k));
check('2a. sin mínimo se conserva el que había (5)', s.m === 5 && Number(k.stockMinimo) === 0, JSON.stringify({ s, k }));

// 2. mínimo
r = await rpc(PROP, ['E1', 'L1', 'HARINA', true, 30]);
s = await su('HARINA'); k = await kv('HARINA');
check('2b. el mínimo 30 se guarda en stock y catálogo', r.ok && s.m === 30 && Number(k.stockMinimo) === 30, r.error || JSON.stringify({ s, k }));

// 3. quitar decimales
await db.exec(`update public.stock_ubicacion set almacen = 12.5 where producto_id='CHOCO'; update public.stock_ubicacion set fraccionable=true, precision_cantidad=3 where producto_id='CHOCO'`);
r = await rpc(PROP, ['E1', 'L1', 'CHOCO', false, null]);
s = await su('CHOCO');
check('3a. con 12,5 kg no se pueden quitar los decimales', !r.ok && /stock_con_decimales/.test(r.error) && s.f === true && s.pr === 3, r.error || JSON.stringify(s));
await db.exec(`update public.stock_ubicacion set almacen = 12 where producto_id='CHOCO'`);
r = await rpc(PROP, ['E1', 'L1', 'CHOCO', false, null]);
s = await su('CHOCO'); k = await kv('CHOCO');
check('3b. con 12 kg sí; queda sin decimales', r.ok && s.f === false && s.pr === 0 && k.fraccionable === false && k.precisionCantidad === 0, r.error || JSON.stringify({ s, k }));

// 4. errores
const fotoStock = JSON.stringify((await db.query('select * from public.stock_ubicacion order by producto_id')).rows);
const fotoKv = JSON.stringify(await kvTodo());
r = await rpc(CAJ, ['E1', 'L1', 'HARINA', false, 0]);
check('4a. Cajero/a no puede', !r.ok && /no_autorizado/.test(r.error), r.error);
r = await rpc(null, ['E1', 'L1', 'HARINA', false, 0]);
check('4b. sin sesión no puede', !r.ok && /no_autorizado/.test(r.error), r.error);
r = await rpc(PROP, ['E1', 'L2', 'OTRO', true, null]);
check('4c. otro local no', !r.ok && /no_autorizado/.test(r.error), r.error);
r = await rpc(PROP, ['E1', 'L1', 'NOEXISTE', true, null]);
check('4d. producto inexistente', !r.ok && /producto_no_encontrado/.test(r.error), r.error);
r = await rpc(PROP, ['E1', 'L1', 'OTRO', true, null]);
check('4e. producto de otro local con el local propio', !r.ok && /producto_no_encontrado/.test(r.error), r.error);
r = await rpc(PROP, ['E1', 'L1', 'HARINA', true, -1]);
check('4f. mínimo negativo', !r.ok && /minimo_invalido/.test(r.error), r.error);
const igual = JSON.stringify((await db.query('select * from public.stock_ubicacion order by producto_id')).rows) === fotoStock && JSON.stringify(await kvTodo()) === fotoKv;
check('4g. tras los errores no cambió nada', igual);

// 5. sin fila de stock
r = await rpc(PROP, ['E1', 'L1', 'NUEVO', true, 2]);
k = await kv('NUEVO');
check('5. producto sin fila de stock: catálogo actualizado', r.ok && k.fraccionable === true && k.precisionCantidad === 3 && Number(k.stockMinimo) === 2 && !(await su('NUEVO')), r.error || JSON.stringify(k));

// 6. resto intacto
const ahora = await kvTodo();
const limpiar = (lista) => JSON.stringify(lista.map((p) => { const { fraccionable, precisionCantidad, stockMinimo, ...resto } = p; return resto; }));
check('6. el resto del catálogo queda igual', ahora.length === antes.length && limpiar(ahora) === limpiar(antes) && JSON.stringify(ahora.find((p) => p.id === 'OTRO')) === JSON.stringify(antes.find((p) => p.id === 'OTRO')));

// 7. dos veces
const m2 = await exec(db, MIG);
check('7. aplicarla dos veces falla en la comprobación previa', !m2.ok && /INV02_PREFLIGHT/.test(m2.error), m2.error);

// Paquete de producción: el «deshacer» deja la base como antes, se niega si no está instalada y la
// migración se puede volver a aplicar.
{
  const RB = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase1/R02_deshacer_inv02_cantidades.sql'), 'utf8');
  const rb = await exec(db, RB);
  const tras = rb.ok ? (await db.query(`select to_regprocedure('public.inv02_configurar_cantidades_producto(text,text,text,boolean,numeric)') is null as ok`)).rows[0].ok : false;
  check('R02a. deshacer deja la base como antes', rb.ok && tras === true, rb.error);
  const rb2 = await exec(db, RB);
  check('R02b. deshacer sin la migración instalada se niega', !rb2.ok && /R02:/.test(rb2.error), rb2.error);
  const mr = await exec(db, MIG);
  check('R02c. tras deshacer, la migración se vuelve a aplicar', mr.ok, mr.error);
}

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
