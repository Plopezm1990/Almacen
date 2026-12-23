/**
 * Contrato PGlite de supabase/migrations/20261223120000_inv11_coste_recepcion.sql
 *
 *   node tests/inventario/inv11-coste-recepcion-pglite-contract.mjs
 *
 * INV-11 (auditoría de Inventario, 22/12/2026): el coste medio lo calculaba el navegador antes de
 * preguntar al servidor y no se deshacía si la entrada fallaba (S15: 0,25 → 1,5075 con la
 * recepción rechazada).
 * public.inv11_aplicar_coste_recepcion(operación, empresa, local, costes) calcula el coste medio
 * ponderado en el servidor, solo para una recepción ya registrada:
 *   1. Harina: 40 a 0,25 €, entran 10 a 1,50 € → coste 0,50 (stock anterior = el de justo antes).
 *   2. Con ventas posteriores a la recepción, el stock anterior sigue siendo el de antes de entrar.
 *   3. Sin stock anterior o sin coste anterior: el coste nuevo es el de la compra.
 *   4. Repetir con lo mismo no vuelve a mezclar (idempotente); con otros costes, conflicto.
 *   5. Recepción inexistente, de otro local, anulada, producto que no estaba en ella, coste <= 0,
 *      Cajero/a o local sin acceso: error y no cambia nada.
 *   6. Local con stock por espacios: el stock anterior sale de los saldos por espacio.
 *   7. Comprobación previa: no se aplica dos veces. El «deshacer» quita la función y su tabla.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261223120000_inv11_coste_recepcion.sql'), 'utf8');
const DESHACER = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase2/R11_deshacer_inv11_coste_recepcion.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
const PROP = '11111111-1111-4111-8111-111111111111', CAJ = '33333333-3333-4333-8333-333333333333';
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
  insert into auth.users values ('${PROP}'), ('${CAJ}');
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
  insert into public.sim_miembro values ('${PROP}','E1','L1','Propietario'), ('${CAJ}','E1','L1','Cajero/a'), ('${PROP}','E1','L2','Propietario');
  create table public.almacen_kv (empresa_id text, local_id text, key text, value jsonb, primary key (empresa_id, key));
  insert into public.almacen_kv values ('E1', null, 'productos', '[
    {"id":"HARINA","localId":"L1","nombre":"Harina","costo":0.25},
    {"id":"SAL","localId":"L1","nombre":"Sal","costo":0},
    {"id":"AZUCAR","localId":"L1","nombre":"Azúcar","costo":2},
    {"id":"ACEITE","localId":"L2","nombre":"Aceite","costo":3}
  ]');
  create table public.stock_espacio_activacion (empresa_id text, local_id text, estado text);
  insert into public.stock_espacio_activacion values ('E1','L2','ACTIVO');
  create table public.stock_ubicacion (empresa_id text, local_id text, producto_id text, almacen numeric(18,6) not null default 0,
    piso numeric(18,6) not null default 0, primary key (empresa_id, local_id, producto_id));
  create table public.stock_espacio_saldo (empresa_id text, local_id text, espacio_id text, producto_id text, cantidad numeric(18,6) not null);
  create table public.stock_operaciones (operation_id text primary key, tipo text not null, empresa_id text not null, local_id text not null,
    producto_id text not null, payload jsonb not null default '{}', actor_user_id uuid, ref_operation_id text, created_at timestamptz not null default now());
  create table public.movimientos_stock (id bigint generated always as identity primary key, operation_id text not null, tipo text not null,
    empresa_id text not null, local_id text not null, producto_id text not null, delta_almacen numeric(18,6) not null default 0,
    delta_piso numeric(18,6) not null default 0, delta_total numeric(18,6) not null, cantidad numeric(18,6) not null, datos jsonb not null default '{}',
    created_at timestamptz not null default now());
  -- Harina: 40 antes, entran 10 (rec:1), después se venden 5 → stock actual 45.
  -- Sal: 0 antes, entran 4 (rec:1). Azúcar: 5 antes, entran 5 (rec:2, luego anulada).
  insert into public.stock_ubicacion values ('E1','L1','HARINA',45,0), ('E1','L1','SAL',4,0), ('E1','L1','AZUCAR',5,0);
  insert into public.stock_operaciones (operation_id,tipo,empresa_id,local_id,producto_id) values
    ('rec:1','RECEPCION','E1','L1','__RECEPCION__'), ('ven:1','VENTA','E1','L1','HARINA'),
    ('rec:2','RECEPCION','E1','L1','__RECEPCION__'), ('rev:2','REVERSO','E1','L1','__RECEPCION__'),
    ('rec:9','RECEPCION','E1','L9','__RECEPCION__'), ('rec:e','RECEPCION','E1','L2','__RECEPCION__');
  update public.stock_operaciones set ref_operation_id='rec:2' where operation_id='rev:2';
  insert into public.movimientos_stock (operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_total,cantidad) values
    ('rec:1','RECEPCION','E1','L1','HARINA',10,10,10), ('rec:1','RECEPCION','E1','L1','SAL',4,4,4),
    ('ven:1','VENTA','E1','L1','HARINA',-5,-5,5),
    ('rec:2','RECEPCION','E1','L1','AZUCAR',5,5,5), ('rev:2','REVERSO','E1','L1','AZUCAR',-5,-5,5),
    ('rec:e','RECEPCION','E1','L2','ACEITE',2,2,2);
  -- Aceite (espacios): 4 antes en dos espacios, entran 2 → 6.
  insert into public.stock_espacio_saldo values ('E1','L2','A','ACEITE',4), ('E1','L2','B','ACEITE',2);
`);
check('andamio', andamio.ok, andamio.error);
const d0 = await exec(db, DESHACER);
check('7a. el «deshacer» se niega si la migración no está instalada', !d0.ok && /INV11_DESHACER:no_instalada/.test(d0.error), d0.error);
const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);
const m2 = await exec(db, MIG);
check('7b. comprobación previa: no se aplica dos veces', !m2.ok && /INV11_PREFLIGHT:ya_aplicada/.test(m2.error), m2.error);

async function aplicar(uid, op, costes, local = 'L1') {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await db.exec('begin; set local role authenticated;');
    const r = await db.query(`select public.inv11_aplicar_coste_recepcion($1,'E1',$2,$3) r`, [op, local, JSON.stringify(costes)]);
    await db.exec('commit');
    return { ok: true, r: r.rows[0].r };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}
const costo = async (id) => (await db.query(`select (e->>'costo')::float c from public.almacen_kv k, jsonb_array_elements(k.value) e where k.key='productos' and e->>'id'=$1`, [id])).rows[0]?.c;
const foto = async () => JSON.stringify((await db.query(`select value from public.almacen_kv`)).rows);

// 5. errores primero
const f0 = await foto();
let r = await aplicar(CAJ, 'rec:1', [{ productoId: 'HARINA', costoUnitario: 1.5 }]);
check('5a. Cajero/a no puede', !r.ok && /no_autorizado/.test(r.error), r.error);
r = await aplicar(PROP, 'rec:1', [{ productoId: 'HARINA', costoUnitario: 1.5 }], 'L9');
check('5b. local sin acceso', !r.ok && /no_autorizado/.test(r.error), r.error);
r = await aplicar(PROP, 'rec:nada', [{ productoId: 'HARINA', costoUnitario: 1.5 }]);
check('5c. recepción inexistente', !r.ok && /recepcion_no_encontrada/.test(r.error), r.error);
r = await aplicar(PROP, 'ven:1', [{ productoId: 'HARINA', costoUnitario: 1.5 }]);
check('5d. una operación que no es una recepción', !r.ok && /recepcion_no_encontrada/.test(r.error), r.error);
r = await aplicar(PROP, 'rec:2', [{ productoId: 'AZUCAR', costoUnitario: 9 }]);
check('5e. recepción anulada', !r.ok && /recepcion_anulada/.test(r.error), r.error);
r = await aplicar(PROP, 'rec:1', [{ productoId: 'AZUCAR', costoUnitario: 9 }]);
check('5f. producto que no estaba en la recepción', !r.ok && /producto_no_en_recepcion/.test(r.error), r.error);
r = await aplicar(PROP, 'rec:1', [{ productoId: 'HARINA', costoUnitario: 0 }]);
check('5g. coste 0 o negativo', !r.ok && /coste_invalido/.test(r.error), r.error);
r = await aplicar(PROP, 'rec:1', []);
check('5h. sin costes', !r.ok && /coste_invalido/.test(r.error), r.error);
check('5i. tras los errores no cambió nada', (await foto()) === f0);

// 1, 2, 3
r = await aplicar(PROP, 'rec:1', [{ productoId: 'HARINA', costoUnitario: 1.5 }, { productoId: 'SAL', costoUnitario: 0.8 }]);
check('1a. se aplica', r.ok && r.r?.ok === true && r.r.replayed === false, r.error || JSON.stringify(r.r));
check('1b/2. harina: (40 × 0,25 + 10 × 1,50) / 50 = 0,50, aunque después se vendieran 5', (await costo('HARINA')) === 0.5, String(await costo('HARINA')));
const h = r.r?.productos?.find((x) => x.productoId === 'HARINA');
check('1c. la respuesta dice el coste anterior, el nuevo y el stock anterior', h?.costoAnterior === 0.25 && h?.costoNuevo === 0.5 && h?.stockAnterior === 40, JSON.stringify(h));
check('3. sal sin stock ni coste anterior: el de la compra (0,80)', (await costo('SAL')) === 0.8, String(await costo('SAL')));
check('los demás productos no cambian', (await costo('AZUCAR')) === 2 && (await costo('ACEITE')) === 3);

// 4
const f1 = await foto();
r = await aplicar(PROP, 'rec:1', [{ productoId: 'HARINA', costoUnitario: 1.5 }, { productoId: 'SAL', costoUnitario: 0.8 }]);
check('4a. repetir lo mismo no vuelve a mezclar', r.ok && r.r.replayed === true && (await foto()) === f1, r.error || JSON.stringify(r.r));
r = await aplicar(PROP, 'rec:1', [{ productoId: 'HARINA', costoUnitario: 2 }]);
check('4b. con otros costes: conflicto', !r.ok && /operation_id_conflict/.test(r.error), r.error);

// 6
r = await aplicar(PROP, 'rec:e', [{ productoId: 'ACEITE', costoUnitario: 6 }], 'L2');
check('6. espacios: (4 × 3 + 2 × 6) / 6 = 4', r.ok && (await costo('ACEITE')) === 4, r.error || String(await costo('ACEITE')));

const acl = (await db.query(`select has_function_privilege('anon','public.inv11_aplicar_coste_recepcion(text,text,text,jsonb)','execute') a, has_function_privilege('authenticated','public.inv11_aplicar_coste_recepcion(text,text,text,jsonb)','execute') u`)).rows[0];
check('permisos: anon no; authenticated sí', acl.a === false && acl.u === true, JSON.stringify(acl));
const tabla = (await db.query(`select has_table_privilege('authenticated','private.inv11_costes_recepcion','select') s`)).rows[0];
check('el registro de costes aplicados no es legible directamente', tabla.s === false, JSON.stringify(tabla));

const d = await exec(db, DESHACER);
const resto = (await db.query(`select to_regprocedure('public.inv11_aplicar_coste_recepcion(text,text,text,jsonb)') f, to_regclass('private.inv11_costes_recepcion') t`)).rows[0];
check('7c. el «deshacer» quita la función y su tabla', d.ok && resto.f === null && resto.t === null, d.error || JSON.stringify(resto));

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
