/**
 * Contrato PGlite de la migración
 *   supabase/migrations/20261212130000_b8_arreglo_registrar_entrada_stock.sql
 *
 *   node tests/rediseno/b8-entrada-stock-pglite-contract.mjs
 *
 * Hallazgo B8 (pruebas en QA-A2 tras igualar QA con producción, 12/12/2026): la función viva de producción
 * public.registrar_entrada_stock declara cinco variables sin uso (elem, minimo, fraccionable,
 * precision_cantidad, unidad) que chocan con columnas de su propia consulta, y PostgreSQL la rechaza:
 *   column reference "elem" is ambiguous
 *
 * Qué se fija:
 *   1. ANTES (definición viva de producción, docs/rediseno/auditoria-tpv/igualar-qa-prod/prod-antes/,
 *      md5(pg_get_functiondef) 26917f9a19186853cb9f2324efe7d598): la recepción falla con «ambiguous».
 *   2. La migración es exactamente esa definición sin las cinco declaraciones.
 *   3. DESPUÉS: la recepción suma al almacén y deja su movimiento; repetirla no duplica; otro contenido con el
 *      mismo operation_id da conflicto; otro local, sin permiso o producto no confirmado se rechazan.
 *   4. Idempotente y conserva el permiso de ejecución de `authenticated`.
 *
 * Las funciones auxiliares (permisos, contexto, validar cantidad) son dobles.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const leer = (rel) => readFile(path.join(raiz, rel), 'utf8');
const MIG = await leer('supabase/migrations/20261212130000_b8_arreglo_registrar_entrada_stock.sql');
const PROD = await leer('docs/rediseno/auditoria-tpv/igualar-qa-prod/prod-antes/registrar_entrada_stock.sql');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function intenta(db, sql, params) {
  try { return { ok: true, filas: (await db.query(sql, params)).rows }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}

// ---- 2. La migración es la definición de producción sin las cinco declaraciones ----
const DECL = /\n[ ]+(elem jsonb|minimo numeric|fraccionable boolean|precision_cantidad smallint|unidad text);\r?/g;
const cuerpoMig = MIG.replace(/^--[^\n]*\n/gm, '').trim().replace(/;\s*$/, '').trim();
const esperado = PROD.replace(DECL, '').trim();
check('la definición de partida tiene las cinco declaraciones', (PROD.match(DECL) || []).length === 5);
check('la migración es la de producción sin esas cinco declaraciones', cuerpoMig === esperado);
check('la migración solo contiene CREATE OR REPLACE de la función', /^CREATE OR REPLACE FUNCTION public\.registrar_entrada_stock\(/.test(cuerpoMig)
  && !/\b(drop|grant|revoke|alter|delete|truncate)\b/i.test(cuerpoMig.replace(/'(?:[^']|'')*'/g, "''")));

const E = 'EMP-B8', L = 'LOC-B8', P = 'PROD-B8';
const ANDAMIO = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  end $$;
  create table private.dobles (clave text primary key, valor text);
  insert into private.dobles values ('uid','11111111-1111-4111-8111-111111111111'), ('gestiona','true');
  create function auth.uid() returns uuid language sql stable as $$ select nullif((select valor from private.dobles where clave='uid'),'')::uuid $$;
  create function private.pm07_puede_gestionar_stock() returns boolean language sql stable as $$ select (select valor from private.dobles where clave='gestiona')::boolean $$;
  create function private.la_tiene_empresa(p text) returns boolean language sql stable as $$ select p='${E}' $$;
  create function private.la_tiene_local(p text, l text) returns boolean language sql stable as $$ select p='${E}' and l='${L}' $$;
  create function private.pm07_validar_cantidad(p_cantidad numeric, p_fraccionable boolean, p_precision smallint) returns numeric
    language plpgsql immutable as $$ begin if p_cantidad is null or p_cantidad<=0 then raise exception 'cantidad_invalida'; end if; return p_cantidad; end $$;
  create table public.almacen_kv (key text, empresa_id text, value jsonb);
  insert into public.almacen_kv values ('productos','${E}', '[{"id":"${P}"}]');
  create table public.stock_operaciones (operation_id text primary key, tipo text, empresa_id text, local_id text, producto_id text, payload jsonb, actor_user_id uuid);
  create table public.stock_ubicacion (empresa_id text, local_id text, producto_id text, almacen numeric(18,6) default 0, piso numeric(18,6) default 0,
    minimo numeric default 0, fraccionable boolean default false, precision_cantidad smallint default 0, local_operable boolean default true,
    unidad text default 'ud', updated_at timestamptz default now(), primary key (empresa_id, local_id, producto_id));
  insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso) values ('${E}','${L}','${P}',10,2);
  create table public.movimientos_stock (id bigint generated by default as identity primary key, operation_id text, tipo text, empresa_id text, local_id text,
    producto_id text, delta_almacen numeric, delta_piso numeric, delta_total numeric, cantidad numeric, datos jsonb, actor_user_id uuid);
`;
const LLAMADA = `select public.registrar_entrada_stock($1,$2,$3,$4::jsonb,'{}'::jsonb) r`;
const lineas = (n, prod = P) => JSON.stringify([{ productoId: prod, cantidad: n }]);
const almacen = async (db) => Number((await db.query(`select almacen from public.stock_ubicacion where empresa_id='${E}' and local_id='${L}' and producto_id='${P}'`)).rows[0].almacen);

const db = new PGlite();
check('andamio', (await exec(db, ANDAMIO)).ok);

// ---- 1. ANTES: la definición viva de producción falla ----
const prod = await exec(db, PROD + ';\ngrant execute on function public.registrar_entrada_stock(text,text,text,jsonb,jsonb) to authenticated;');
check('se carga la definición viva de producción', prod.ok, prod.error);
const antes = await intenta(db, LLAMADA, ['op-antes', E, L, lineas(3)]);
check('ANTES: la recepción falla por la referencia ambigua', !antes.ok && /ambiguous/i.test(antes.error), antes.error);
check('ANTES: no cambia el stock', (await almacen(db)) === 10);

// ---- 3. DESPUÉS ----
const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);
const r1 = await intenta(db, LLAMADA, ['op-1', E, L, lineas(3)]);
check('DESPUÉS: la recepción funciona', r1.ok && r1.filas[0].r.ok === true && r1.filas[0].r.replayed === false, r1.error);
check('DESPUÉS: el almacén sube de 10 a 13', (await almacen(db)) === 13);
const movs = (await db.query(`select tipo, delta_almacen, delta_piso from public.movimientos_stock where operation_id='op-1'`)).rows;
check('DESPUÉS: deja un movimiento RECEPCION de +3 en almacén', movs.length === 1 && movs[0].tipo === 'RECEPCION' && Number(movs[0].delta_almacen) === 3 && Number(movs[0].delta_piso) === 0);
const r2 = await intenta(db, LLAMADA, ['op-1', E, L, lineas(3)]);
check('repetir la misma recepción no la duplica', r2.ok && r2.filas[0].r.replayed === true && (await almacen(db)) === 13, r2.error);
const r3 = await intenta(db, LLAMADA, ['op-1', E, L, lineas(4)]);
check('mismo operation_id con otro contenido: conflicto', !r3.ok && /operation_id_conflict/.test(r3.error), r3.error);
const r4 = await intenta(db, LLAMADA, ['op-otro', E, 'OTRO-LOCAL', lineas(1)]);
check('otro local: contexto_no_autorizado', !r4.ok && /contexto_no_autorizado/.test(r4.error), r4.error);
const r5 = await intenta(db, LLAMADA, ['op-np', E, L, lineas(1, 'NO-CONFIRMADO')]);
check('producto no confirmado en el catálogo: rechazado', !r5.ok && /producto_no_confirmado/.test(r5.error), r5.error);
const r6 = await intenta(db, LLAMADA, ['op-vacia', E, L, '[]']);
check('recepción vacía: rechazada', !r6.ok && /recepcion_vacia/.test(r6.error), r6.error);
await db.exec(`update private.dobles set valor='false' where clave='gestiona'`);
const r7 = await intenta(db, LLAMADA, ['op-sinperm', E, L, lineas(1)]);
check('sin permiso de gestionar stock: recepcion_no_autorizada', !r7.ok && /recepcion_no_autorizada/.test(r7.error), r7.error);
await db.exec(`update private.dobles set valor='true' where clave='gestiona'`);
check('los rechazos no cambian el stock', (await almacen(db)) === 13);

// ---- 4. Idempotente y permisos ----
const m2 = await exec(db, MIG);
check('volver a aplicar la migración no falla', m2.ok, m2.error);
const acl = (await db.query(`select has_function_privilege('authenticated','public.registrar_entrada_stock(text,text,text,jsonb,jsonb)','execute') p`)).rows[0].p;
check('authenticated conserva el permiso de ejecución', acl === true);
const r8 = await intenta(db, LLAMADA, ['op-2', E, L, lineas(2)]);
check('tras reaplicar sigue funcionando', r8.ok && (await almacen(db)) === 15, r8.error);

await db.close();
console.log(fallos ? `\n${fallos} comprobación(es) fallida(s)` : '\nB8: todas las comprobaciones OK');
process.exit(fallos ? 1 : 0);
