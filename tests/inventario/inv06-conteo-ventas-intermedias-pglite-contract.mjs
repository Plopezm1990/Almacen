/**
 * Contrato PGlite de supabase/migrations/20261222233000_inv06_conteo_ventas_intermedias.sql
 *
 *   node tests/inventario/inv06-conteo-ventas-intermedias-pglite-contract.mjs
 *
 * INV-06 (auditoría de Inventario, 22/12/2026): al aplicar un conteo, el ajuste se calculaba contra
 * el stock del momento de aplicar, no el del momento de contar. Las ventas hechas entre contar y
 * aplicar se «deshacían» (simulación S24: contar 133, vender 5, aplicar → volvía a 133).
 * La migración cambia private.pm12_confirmar_ajuste_stock: si la línea trae contadoEn, la base es
 * el stock de ese momento (stock actual menos los movimientos posteriores) y el ajuste se suma
 * a lo que ha pasado después. Sin contadoEn se comporta igual que antes.
 *   1. Sin contadoEn: igual que antes (y rechaza bases que no sean el stock actual).
 *   2. Contar 133 (correcto), vender 5 y aplicar: se acepta y quedan 128.
 *   3. Contar 130 (faltan 3), vender 5 y aplicar: quedan 125.
 *   4. Base que no coincide con el stock de ese momento: stock_base_obsoleto y nada cambia.
 *   5. Lo vendido ANTES de contar no se resta dos veces.
 *   6. El piso no supera lo contado (total-limite-piso) con ventas posteriores desde el piso.
 *   7. contadoEn inválido o en el futuro: se rechaza.
 *   8. La migración solo se aplica sobre la definición esperada (comprobación previa).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const SIN_MIG = process.env.INV06_SIN_MIGRACION === '1';
const MIG = SIN_MIG ? '' : await readFile(path.join(raiz, 'supabase/migrations/20261222233000_inv06_conteo_ventas_intermedias.sql'), 'utf8');
const ORIGEN = await readFile(path.join(raiz, 'supabase/migrations/20260907155028_pm12_p08_stock_atomico.sql'), 'utf8');
const iniF = ORIGEN.indexOf('create or replace function private.pm12_confirmar_ajuste_stock(');
const d1 = ORIGEN.indexOf('$$', iniF); const d2 = ORIGEN.indexOf('$$', d1 + 2);
const FUNC_ORIGINAL = ORIGEN.slice(iniF, d2 + 2) + ';';

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}

const PROP = '11111111-1111-4111-8111-111111111111';
const db = new PGlite();
const andamio = await exec(db, `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  grant usage on schema private, auth to authenticated;
  create table auth.users (id uuid primary key);
  insert into auth.users values ('${PROP}');
  create function auth.uid() returns uuid language sql stable as $$ select '${PROP}'::uuid $$;
  create function private.pm07_puede_gestionar_stock() returns boolean language sql stable as $$ select true $$;
  create function private.la_tiene_empresa(text) returns boolean language sql stable as $$ select true $$;
  create function private.la_tiene_local(text, text) returns boolean language sql stable as $$ select true $$;
  create function private.la_rol() returns text language sql stable as $$ select 'Propietario' $$;
  create function private.pm08_bloquear_operation_id(text) returns void language sql as $$ select $$;
  create function private.pm09_bloquear_operation_id_stock(text) returns text language sql as $$ select $1 $$;
  create function private.pm07_validar_cantidad(p numeric, f boolean, pr smallint) returns numeric language sql immutable as $$ select p $$;
  create table public.stock_ubicacion (empresa_id text, local_id text, producto_id text, almacen numeric(18,6) not null default 0,
    piso numeric(18,6) not null default 0, minimo numeric(18,6) not null default 0, fraccionable boolean not null default false,
    precision_cantidad smallint not null default 0, updated_at timestamptz not null default now(), local_operable boolean not null default true,
    primary key (empresa_id, local_id, producto_id), check (almacen >= 0), check (piso >= 0));
  create table public.stock_operaciones (operation_id text primary key, tipo text not null, empresa_id text not null, local_id text not null,
    producto_id text not null, payload jsonb not null, actor_user_id uuid not null, ref_operation_id text, created_at timestamptz not null default now());
  create table public.movimientos_stock (id bigint generated always as identity primary key, operation_id text not null,
    tipo text not null, empresa_id text not null, local_id text not null, producto_id text not null, delta_almacen numeric not null,
    delta_piso numeric not null, delta_total numeric not null, cantidad numeric not null, movimiento_original_id bigint,
    datos jsonb not null default '{}'::jsonb, actor_user_id uuid not null, created_at timestamptz not null default now());
  ${FUNC_ORIGINAL}
`);
check('andamio con la función original', andamio.ok, andamio.error);
if (!SIN_MIG) {
  const m1 = await exec(db, MIG);
  check('se aplica la migración', m1.ok, m1.error);
}

let n = 0;
async function prod(id, almacen, piso) {
  await db.query('insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso) values ($1,$2,$3,$4,$5)', ['E1', 'L1', id, almacen, piso]);
}
async function venta(id, cantidad, cuando, dePiso = true) {
  await db.query(`update public.stock_ubicacion set ${dePiso ? 'piso = piso - $1' : 'almacen = almacen - $1'} where producto_id=$2`, [cantidad, id]);
  await db.query(`insert into public.stock_operaciones values ($1,'VENTA','E1','L1',$2,'{}','${PROP}',null,now())`, ['v' + (++n), id]);
  await db.query(`insert into public.movimientos_stock (operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,actor_user_id,created_at)
    values ($1,'VENTA','E1','L1',$2,$3,$4,$5,$6,'${PROP}',$7)`, ['v' + n, id, dePiso ? 0 : -cantidad, dePiso ? -cantidad : 0, -cantidad, cantidad, cuando]);
}
const st = async (id) => (await db.query('select almacen::float a, piso::float p, (almacen+piso)::float t from public.stock_ubicacion where producto_id=$1', [id])).rows[0];
const hace = (min) => new Date(Date.now() - min * 60000).toISOString();

function plan(op, conteoId, productoId, lineas) {
  return lineas.map(([leg, cantidad, total, piso]) => ({ productoId, operationId: op, movimientoId: `${op}:producto:${productoId}:${leg}`, origen: 'aplicarAjustes',
    documentoOrigenId: conteoId, tipo: 'INVENTARIO', cantidad, afectaStockTotal: total, afectaStockPisoVenta: piso, camposExtra: { pm12PlanLeg: leg } }));
}
async function aplicar({ conteoId, productoId, conteo, base, piso, contadoEn, lineas }) {
  const cerradoEn = hace(0);
  const op = `pm12-ajuste-conteo:${conteoId}:${cerradoEn}`;
  const item = { productoId, conteo, ...(contadoEn ? { contadoEn } : {}) };
  const intencion = { id: conteoId, empresaId: 'E1', localId: 'L1', estado: 'COMPLETADO', ambito: 'total', cerradoEn, items: [item] };
  const bases = [{ productoId, conteo, stock: base, stockPisoVenta: piso, deficitPendiente: 0, ...(contadoEn ? { contadoEn } : {}) }];
  try {
    await db.exec('begin; set local role authenticated;');
    const r = await db.query('select private.pm12_confirmar_ajuste_stock($1,$2,$3,$4,$5,$6) r', [op, 'E1', 'L1', intencion, JSON.stringify(plan(op, conteoId, productoId, lineas)), JSON.stringify(bases)]);
    await db.exec('commit');
    return { ok: true, r: r.rows[0].r };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}
await db.exec('grant select, insert, update on all tables in schema public to authenticated; grant execute on all functions in schema private to authenticated;');

// 1. sin contadoEn: como antes
await prod('A', 100, 33);
let r = await aplicar({ conteoId: 'c1', productoId: 'A', conteo: 130, base: 133, piso: 33, lineas: [['inventario-total', -3, true, false]] });
check('1a. sin contadoEn: conteo 130 sobre 133 → 130', r.ok && (await st('A')).t === 130, r.error);
await venta('A', 5, hace(0));
r = await aplicar({ conteoId: 'c1b', productoId: 'A', conteo: 125, base: 130, piso: 30, lineas: [['inventario-total', 0.0001, true, false]] });
check('1b. sin contadoEn: base distinta del stock actual → stock_base_obsoleto', !r.ok && /stock_base_obsoleto/.test(r.error), r.error);

// 2. contar 133 correcto, vender 5, aplicar
await prod('B', 100, 33);
const t2 = hace(10);
await venta('B', 5, hace(5));
r = await aplicar({ conteoId: 'c2', productoId: 'B', conteo: 133, base: 133, piso: 33, contadoEn: t2, lineas: [] });
let s = await st('B');
check('2. contar 133, vender 5 y aplicar: se acepta y quedan 128', r.ok && s.t === 128 && s.p === 28, r.error || JSON.stringify(s));

// 3. contar 130 (faltan 3), vender 5
await prod('C', 100, 33);
const t3 = hace(10);
await venta('C', 5, hace(5));
r = await aplicar({ conteoId: 'c3', productoId: 'C', conteo: 130, base: 133, piso: 33, contadoEn: t3, lineas: [['inventario-total', -3, true, false]] });
s = await st('C');
check('3. contar 130 (faltan 3), vender 5: quedan 125', r.ok && s.t === 125, r.error || JSON.stringify(s));
const mov = (await db.query(`select delta_total::float d from public.movimientos_stock where producto_id='C' and tipo='INVENTARIO_PM12'`)).rows;
check('3b. el movimiento del conteo es −3 (no −8)', mov.length === 1 && mov[0].d === -3, JSON.stringify(mov));

// 4. base que no coincide
await prod('D', 100, 33);
const t4 = hace(10);
await venta('D', 5, hace(5));
const antesD = JSON.stringify(await st('D'));
r = await aplicar({ conteoId: 'c4', productoId: 'D', conteo: 130, base: 140, piso: 33, contadoEn: t4, lineas: [['inventario-total', -10, true, false]] });
check('4. base distinta del stock de ese momento: stock_base_obsoleto y nada cambia', !r.ok && /stock_base_obsoleto/.test(r.error) && JSON.stringify(await st('D')) === antesD, r.error);

// 5. lo vendido antes de contar no se resta dos veces
await prod('E', 100, 33);
await venta('E', 3, hace(20));           // antes de contar: el stock que se ve al contar ya es 130
const t5 = hace(10);
await venta('E', 5, hace(5));            // después
r = await aplicar({ conteoId: 'c5', productoId: 'E', conteo: 130, base: 130, piso: 30, contadoEn: t5, lineas: [] });
s = await st('E');
check('5. venta anterior al conteo ya incluida: quedan 125', r.ok && s.t === 125, r.error || JSON.stringify(s));

// 6. el piso no supera lo contado
await prod('F', 5, 15);                  // total 20, piso 15
const t6 = hace(10);
await venta('F', 2, hace(5));            // piso 13, total 18
r = await aplicar({ conteoId: 'c6', productoId: 'F', conteo: 10, base: 20, piso: 15, contadoEn: t6,
  lineas: [['inventario-total', -10, true, false], ['total-limite-piso', -5, false, true]] });
s = await st('F');
check('6. contar 10 (piso 15), vender 2 del piso: total 8 y piso 8', r.ok && s.t === 8 && s.p === 8, r.error || JSON.stringify(s));

// 7. contadoEn inválido o futuro
await prod('G', 10, 0);
r = await aplicar({ conteoId: 'c7', productoId: 'G', conteo: 10, base: 10, piso: 0, contadoEn: 'ayer', lineas: [] });
check('7a. contadoEn no es una fecha: se rechaza', !r.ok && /contado_en_invalido/.test(r.error), r.error);
r = await aplicar({ conteoId: 'c7b', productoId: 'G', conteo: 10, base: 10, piso: 0, contadoEn: new Date(Date.now() + 3600000).toISOString(), lineas: [] });
check('7b. contadoEn en el futuro: se rechaza', !r.ok && /contado_en_invalido/.test(r.error), r.error);

// 8. comprobación previa
if (!SIN_MIG) {
  const m2 = await exec(db, MIG);
  check('8. aplicarla otra vez falla en la comprobación previa', !m2.ok && /INV06_PREFLIGHT/.test(m2.error), m2.error);
}
// 9. Paquete de producción: el «deshacer» vuelve a dejar la definición original exacta (huella de producción)
//    y la migración se puede volver a aplicar.
if (!SIN_MIG) {
  const R06 = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase1/R06_deshacer_inv06_conteo.sql'), 'utf8');
  const huella = async () => (await db.query(`select md5(prosrc) h from pg_proc where oid = to_regprocedure('private.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb)')`)).rows[0].h;
  check('9a. con la migración, la huella es la de QA', (await huella()) === 'd3bf09e4a48d19a7c1d1b0dd8a355a92', await huella());
  const rb = await exec(db, R06);
  check('9b. deshacer deja la definición original (2723d312…)', rb.ok && (await huella()) === '2723d31224a33c244a0b666e0bec14fa', rb.error || await huella());
  const rb2 = await exec(db, R06);
  check('9c. deshacer dos veces se niega', !rb2.ok && /R06:definicion_inesperada/.test(rb2.error), rb2.error);
  const m3 = await exec(db, MIG);
  check('9d. tras deshacer, la migración se vuelve a aplicar', m3.ok && (await huella()) === 'd3bf09e4a48d19a7c1d1b0dd8a355a92', m3.error);
}

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
