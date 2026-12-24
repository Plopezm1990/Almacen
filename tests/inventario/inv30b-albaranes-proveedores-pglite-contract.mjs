/**
 * Contrato PGlite de supabase/migrations/20261226150000_inv30b_albaranes_proveedores.sql
 *
 *   node tests/inventario/inv30b-albaranes-proveedores-pglite-contract.mjs
 *
 * Entrega 3 de la fase 4, paso 4c (INV-30): un albarán o una factura directa no puede apuntar a un
 * proveedor que no existe ni a uno de otra empresa.
 *   1. Claves foráneas (proveedor_id, empresa_id) de albaranes_empresa y facturas_directas_empresa
 *      hacia proveedores_empresa (id, empresa_id), con ON DELETE RESTRICT. Sin proveedor (null) vale.
 *      Si hay filas huérfanas, la clave se crea sin revisarlas (NOT VALID) y siguen editables; si no
 *      las hay, se valida entera.
 *   2. Borrar un proveedor con albaranes o facturas falla con la clave; sin ellos se borra.
 *   3. public.inv30_proveedor_en_uso(empresa, proveedor): cuántos albaranes y facturas directas lo
 *      usan en toda la empresa (todos los locales). Solo para quien tiene la empresa; anon no.
 *   4. Dos veces falla; el deshacer vuelve al estado anterior y se puede reaplicar.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const leer = async (r) => { try { return await readFile(path.join(raiz, r), 'utf8'); } catch (e) { return ''; } };
const MIG = await leer('supabase/migrations/20261226150000_inv30b_albaranes_proveedores.sql');
const R30B = await leer('supabase/production-migrations/inventario-fase4/R30b_deshacer_inv30b_albaranes_proveedores.sql');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)), code: e && e.code }; }
}
async function q(db, sql) { return (await db.query(sql)).rows; }
check('0. existen la migración y el deshacer', MIG.length > 0 && R30B.length > 0);
if (!MIG || !R30B) { console.log('\nINV30B_PGLITE=FAIL'); process.exit(1); }

const ANDAMIO = ({ huerfano = false, sinFacturas = false } = {}) => `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('prueba.uid', true), '')::uuid $$;
  create function private.la_tiene_empresa(p_empresa text) returns boolean language sql stable as $$
    select coalesce(current_setting('prueba.empresa', true), '') = p_empresa $$;
  create table public.proveedores_empresa (id text primary key, empresa_id text not null, datos jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  create table public.albaranes_empresa (id text primary key, empresa_id text not null, local_id text not null, proveedor_id text,
    datos jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  ${sinFacturas ? '' : `create table public.facturas_directas_empresa (id text primary key, empresa_id text not null, local_id text not null, proveedor_id text,
    datos jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now());`}
  insert into public.proveedores_empresa (id, empresa_id) values ('P1','E1'),('P2','E1'),('LIBRE','E1'),('Q1','E2');
  insert into public.albaranes_empresa (id, empresa_id, local_id, proveedor_id) values
    ('A1','E1','L1','P1'),('A2','E1','L2','P1'),('A3','E1','L1',null),('B1','E2','M1','Q1');
  ${sinFacturas ? '' : `insert into public.facturas_directas_empresa (id, empresa_id, local_id, proveedor_id) values ('F1','E1','L1','P2'),('F2','E1','L1',null);`}
  ${huerfano ? `insert into public.albaranes_empresa (id, empresa_id, local_id, proveedor_id) values ('AH','E1','L1','BORRADO');` : ''}
`;
const claves = async (db) => q(db, `select conname, convalidated from pg_constraint where conname in ('inv30_albaranes_proveedor','inv30_facturas_directas_proveedor') order by 1`);

// 1. comprobación previa: falta tabla
{
  const db = new PGlite();
  await exec(db, ANDAMIO({ sinFacturas: true }));
  const r = await exec(db, MIG);
  check('1a. sin facturas_directas_empresa no se aplica (INV30B_PREFLIGHT:falta_tabla)', !r.ok && /INV30B_PREFLIGHT:falta_tabla/.test(r.error), r.error);
  check('1b. y no deja nada a medias', (await claves(db)).length === 0);
  await db.close();
}

// 2. sin huérfanos: claves validadas
const db = new PGlite();
await exec(db, ANDAMIO());
{
  const r = await exec(db, MIG);
  check('2a. se aplica', r.ok, r.error);
  const c = await claves(db);
  check('2b. las dos claves existen y están validadas', c.length === 2 && c.every((x) => x.convalidated === true), JSON.stringify(c));
  const def = await q(db, `select pg_get_constraintdef(oid) d from pg_constraint where conname='inv30_albaranes_proveedor'`);
  check('2c. la clave es (proveedor_id, empresa_id) → proveedores_empresa(id, empresa_id) y no deja borrar', /FOREIGN KEY \(proveedor_id, empresa_id\) REFERENCES (public\.)?proveedores_empresa\(id, empresa_id\) ON DELETE RESTRICT/.test(def[0]?.d || ''), def[0]?.d);
  const idx = await q(db, `select count(*)::int n from pg_indexes where indexname in ('inv30_albaranes_proveedor_idx','inv30_facturas_directas_proveedor_idx')`);
  check('2d. índices para que borrar un proveedor no recorra las tablas enteras', idx[0].n === 2);
  const otra = await exec(db, MIG);
  check('2e. aplicar dos veces falla (INV30B_PREFLIGHT:ya_aplicada)', !otra.ok && /INV30B_PREFLIGHT:ya_aplicada/.test(otra.error), otra.error);
}

// 3. borrar y crear con la clave
{
  const r1 = await exec(db, `delete from public.proveedores_empresa where id='P1'`);
  check('3a. no se puede borrar un proveedor con albaranes', !r1.ok && /inv30_albaranes_proveedor/.test(r1.error), r1.error);
  const r2 = await exec(db, `delete from public.proveedores_empresa where id='P2'`);
  check('3b. ni uno con facturas directas', !r2.ok && /inv30_facturas_directas_proveedor/.test(r2.error), r2.error);
  const r3 = await exec(db, `delete from public.proveedores_empresa where id='LIBRE'`);
  const quedan = await q(db, `select count(*)::int n from public.proveedores_empresa where id='LIBRE'`);
  check('3c. uno sin albaranes ni facturas sí se borra', r3.ok && quedan[0].n === 0, r3.error);
  const r4 = await exec(db, `insert into public.albaranes_empresa (id, empresa_id, local_id, proveedor_id) values ('X1','E1','L1','NO_EXISTE')`);
  check('3d. un albarán nuevo no puede apuntar a un proveedor inexistente', !r4.ok && /inv30_albaranes_proveedor/.test(r4.error), r4.error);
  const r5 = await exec(db, `insert into public.albaranes_empresa (id, empresa_id, local_id, proveedor_id) values ('X2','E1','L1','Q1')`);
  check('3e. ni a un proveedor de otra empresa', !r5.ok && /inv30_albaranes_proveedor/.test(r5.error), r5.error);
  const r6 = await exec(db, `insert into public.albaranes_empresa (id, empresa_id, local_id, proveedor_id) values ('X3','E1','L1',null)`);
  check('3f. sin proveedor sí se puede', r6.ok, r6.error);
  const r7 = await exec(db, `insert into public.facturas_directas_empresa (id, empresa_id, local_id, proveedor_id) values ('X4','E1','L1','NO_EXISTE')`);
  check('3g. una factura directa tampoco puede apuntar a un proveedor inexistente', !r7.ok && /inv30_facturas_directas_proveedor/.test(r7.error), r7.error);
  const r8 = await exec(db, `update public.albaranes_empresa set proveedor_id='P2' where id='A3'`);
  check('3h. cambiar el proveedor de un albarán a otro que existe vale', r8.ok, r8.error);
}

// 4. uso de un proveedor
{
  const uso = async (uid, empresa, e, p) => {
    await exec(db, `select set_config('prueba.uid', '${uid}', false), set_config('prueba.empresa', '${empresa}', false)`);
    try { return { ok: true, v: (await q(db, `select public.inv30_proveedor_en_uso('${e}','${p}') r`))[0].r }; }
    catch (err) { return { ok: false, error: String(err.message || err) }; }
  };
  const U = '11111111-1111-1111-1111-111111111111';
  const a = await uso(U, 'E1', 'E1', 'P1');
  check('4a. cuenta los albaranes de todos los locales', a.ok && a.v.albaranes === 2 && a.v.facturas === 0, JSON.stringify(a));
  const b = await uso(U, 'E1', 'E1', 'P2');
  check('4b. y las facturas directas', b.ok && b.v.facturas === 1 && b.v.albaranes === 1, JSON.stringify(b));
  const c = await uso(U, 'E1', 'E1', 'NADIE');
  check('4c. un proveedor sin uso da cero', c.ok && c.v.albaranes === 0 && c.v.facturas === 0, JSON.stringify(c));
  const d = await uso('', 'E1', 'E1', 'P1');
  check('4d. sin usuario no responde (inv30_uso_no_autorizado)', !d.ok && /inv30_uso_no_autorizado/.test(d.error), d.error);
  const e = await uso(U, 'E1', 'E2', 'Q1');
  check('4e. de otra empresa no responde', !e.ok && /inv30_uso_no_autorizado/.test(e.error), e.error);
  const perm = await q(db, `select has_function_privilege('authenticated','public.inv30_proveedor_en_uso(text,text)','execute') web,
    has_function_privilege('anon','public.inv30_proveedor_en_uso(text,text)','execute') anon`);
  check('4f. la web puede preguntarlo; anon no', perm[0].web === true && perm[0].anon === false, JSON.stringify(perm[0]));
}

// 5. deshacer y reaplicar
{
  const r = await exec(db, R30B);
  check('5a. el deshacer se aplica', r.ok, r.error);
  const c = await claves(db);
  const f = await q(db, `select to_regprocedure('public.inv30_proveedor_en_uso(text,text)') is null sin_funcion,
    (select count(*)::int from pg_constraint where conname='inv30_proveedores_id_empresa') uniq`);
  check('5b. quita las claves, la función y la restricción única', c.length === 0 && f[0].sin_funcion === true && f[0].uniq === 0, JSON.stringify({ c, f }));
  const borra = await exec(db, `delete from public.proveedores_empresa where id='P1'`);
  check('5c. sin las claves se vuelve a poder borrar (comportamiento anterior)', borra.ok, borra.error);
  await exec(db, `insert into public.proveedores_empresa (id, empresa_id) values ('P1','E1')`);
  const otra = await exec(db, MIG);
  check('5d. se puede volver a aplicar', otra.ok && (await claves(db)).length === 2, otra.error);
  const dos = await exec(db, R30B + '\n' + R30B);
  check('5e. deshacer dos veces seguidas falla claro (INV30B_DESHACER:no_instalada)', !dos.ok && /INV30B_DESHACER:no_instalada/.test(dos.error), dos.error);
}
await db.close();

// 6. con un albarán huérfano: clave sin validar, la fila sigue editable
{
  const db2 = new PGlite();
  await exec(db2, ANDAMIO({ huerfano: true }));
  const r = await exec(db2, MIG);
  check('6a. con huérfanos se aplica igualmente', r.ok, r.error);
  const c = await claves(db2);
  const alb = c.find((x) => x.conname === 'inv30_albaranes_proveedor');
  const fac = c.find((x) => x.conname === 'inv30_facturas_directas_proveedor');
  check('6b. la clave de albaranes queda sin validar y la de facturas, validada', alb && alb.convalidated === false && fac && fac.convalidated === true, JSON.stringify(c));
  const up = await exec(db2, `update public.albaranes_empresa set datos='{"nota":"x"}'::jsonb where id='AH'`);
  check('6c. el albarán huérfano se puede seguir editando', up.ok, up.error);
  const nuevo = await exec(db2, `insert into public.albaranes_empresa (id, empresa_id, local_id, proveedor_id) values ('AH2','E1','L1','BORRADO')`);
  check('6d. pero no se puede crear otro que apunte a un proveedor inexistente', !nuevo.ok, nuevo.error);
  await db2.close();
}

console.log(`\nINV30B_PGLITE=${fallos ? 'FAIL (' + fallos + ')' : 'PASS'}`);
process.exit(fallos ? 1 : 0);
