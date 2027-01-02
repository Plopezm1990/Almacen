/**
 * Contrato PGlite de la migración
 *   supabase/migrations/20270102110000_f4_h1_venta_rapida_sin_ruta.sql
 *
 *   node tests/rediseno/f4-h1-venta-rapida-sin-ruta-pglite-contract.mjs
 *
 * Hallazgo F4-H1 (ensayo del día completo en QA-A2, 02/01/2027): una venta rápida de productos que «requieren
 * preparación» pero no tienen ruta a cocina falla con producto_preparacion_sin_ruta. Desde F1-06 la venta rápida
 * no manda nada a cocina, así que pedir una ruta a cocina no tiene sentido ahí. El pedido quedaba abierto y, al
 * cancelarlo, se creaba una comanda de cancelación «Sin estación» para líneas que nunca llegaron a cocina.
 *
 * Qué se fija:
 *   1. ANTES (definiciones vivas, iguales en QA y producción el 02/01/2027, md5 en docs/rediseno/auditoria-tpv/
 *      f4-fix/vivas/): dentro de la venta rápida el envío exige ruta; cancelar una línea que nunca se envió crea
 *      una comanda de cancelación.
 *   2. DESPUÉS: dentro de la venta rápida ya no se exige ruta; fuera (mesa) sí, como siempre; un producto sin
 *      clasificar sigue bloqueando también en la venta rápida. Cancelar una línea que nunca se envió no crea
 *      comanda; cancelar una que ya estaba en cocina sí, como siempre; el envío normal crea su comanda.
 *   3. Idempotente; falla en voz alta si la forma esperada no está; permisos; el deshacer vuelve a lo vivo.
 *
 * No cambia ningún permiso por cargo.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const leer = (rel) => readFile(path.join(raiz, rel), 'utf8');
const MIG = await leer('supabase/migrations/20270102110000_f4_h1_venta_rapida_sin_ruta.sql');
const DESHACER = await leer('supabase/production-migrations/f4-venta-rapida-sin-ruta/RF4H1_deshacer_f4_h1_venta_rapida_sin_ruta.sql');
const VIVA_RUTAS = await leer('docs/rediseno/auditoria-tpv/f4-fix/vivas/abc_a10_validar_rutas_envio.sql');
const VIVA_TRIG = await leer('docs/rediseno/auditoria-tpv/f4-fix/vivas/abc_a10_procesar_transiciones_linea.sql');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}
const md5 = (t) => createHash('md5').update(t).digest('hex');

check('0. Las copias vivas son las de QA y producción (md5 del 02/01/2027)',
  md5(VIVA_RUTAS) === '430890be3347b6cd856ebcb2a16dd384' && md5(VIVA_TRIG) === '40efc1affa19796cf7b3cea932ff7820');

const E = 'EMP-F4H1', L = 'LOC-F4H1';
const EST = 'e0000000-0000-4000-8000-000000000001';

const ANDAMIO = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  create function auth.uid() returns uuid language sql stable as $$ select '11111111-1111-4111-8111-111111111111'::uuid $$;

  -- Copia literal de la viva (QA y producción).
  create or replace function private.abc_venta_rapida_interna()
  returns boolean language sql stable set search_path = ''
  as $$ select coalesce(current_setting('app.abc_venta_rapida', true), '') = txid_current()::text $$;

  create table public.pedidos_tpv (id uuid primary key, empresa_id text, local_id text, estado text, version bigint, currency_code text default 'EUR');
  create table public.pedido_lineas (id uuid primary key, empresa_id text, local_id text, pedido_id uuid, producto_id text, cantidad numeric, estado text, version bigint default 1);
  create table public.pedido_linea_transiciones (id bigserial primary key, empresa_id text, local_id text, pedido_id uuid, linea_id uuid, operation_id text,
    estado_anterior text, estado_nuevo text, actor_user_id uuid);
  create table public.catalogo_tpv_productos (empresa_id text, local_id text, producto_id text, currency_code text, activo boolean, requiere_preparacion boolean);
  create table public.tpv_estaciones_preparacion (empresa_id text, local_id text, id uuid, activo boolean);
  create table public.tpv_producto_estaciones (empresa_id text, local_id text, producto_id text, estacion_id uuid, activo boolean);
  create table public.comandas_preparacion (id uuid primary key default gen_random_uuid(), empresa_id text, local_id text, pedido_id uuid, estacion_id uuid,
    operation_id text, tipo text, route_key text, estado text, version bigint, created_by uuid, unique (empresa_id, operation_id, route_key, tipo));
  create table public.comanda_lineas (id bigserial primary key, empresa_id text, local_id text, comanda_id uuid, pedido_id uuid, linea_id uuid, accion text,
    estado_anterior text, estado_objetivo text, linea_version bigint, producto_id text, cantidad numeric, nota text, decision_merma text, snapshot jsonb,
    unique (comanda_id, linea_id, accion));

  -- Catálogo: CAFE y CROISSANT requieren preparación y no tienen ruta; TOSTADA tiene ruta; MISTERIO no está clasificado.
  insert into public.catalogo_tpv_productos values
    ('${E}','${L}','CAFE','EUR',true,true), ('${E}','${L}','CROISSANT','EUR',true,true), ('${E}','${L}','TOSTADA','EUR',true,true);
  insert into public.tpv_estaciones_preparacion values ('${E}','${L}','${EST}',true);
  insert into public.tpv_producto_estaciones values ('${E}','${L}','TOSTADA','${EST}',true);

  -- Dobles de A-10 (la estación sale de la tabla de rutas).
  create function private.abc_a10_estacion_producto(e text, l text, p text) returns uuid language sql stable as $$
    select pe.estacion_id from public.tpv_producto_estaciones pe where pe.empresa_id=e and pe.local_id=l and pe.producto_id=p and pe.activo limit 1 $$;
  create function private.abc_a10_snapshot_linea(e text, l text, li uuid) returns jsonb language sql stable as $$ select '{}'::jsonb $$;
  create function private.abc_a10_producto_requiere_preparacion(e text, l text, p text, c text) returns boolean language sql stable as $$ select true $$;
  create function private.abc_a10_encolar_comanda(p uuid) returns void language sql as $$ select $$;
`;
const DISPARADOR = `
  create trigger a10_pedido_linea_transiciones_comandas
  after insert on public.pedido_linea_transiciones
  referencing new table as a10_new_transitions
  for each statement execute function private.abc_a10_procesar_transiciones_linea();
`;
const RUTAS = 'private.abc_a10_validar_rutas_envio(text,text,uuid,text)';
const TRIG = 'private.abc_a10_procesar_transiciones_linea()';
const def = async (db, f) => (await db.query(`select pg_get_functiondef(to_regprocedure($1)) d`, [f])).rows[0].d;

async function base() {
  const db = new PGlite();
  await db.exec(ANDAMIO);
  await db.exec(VIVA_RUTAS);
  await db.exec(VIVA_TRIG);
  await db.exec(DISPARADOR);
  return db;
}

let n = 0;
async function pedido(db, productos, estado = 'CONFIRMADA') {
  n++;
  const p = `c${String(n).padStart(7, '0')}-0000-4000-8000-000000000000`;
  await db.exec(`insert into public.pedidos_tpv(id,empresa_id,local_id,estado,version) values ('${p}','${E}','${L}','ABIERTO',3);`);
  const lineas = [];
  for (const [i, prod] of productos.entries()) {
    const li = `c${String(n).padStart(7, '0')}-0000-4000-8000-00000000000${i + 1}`;
    lineas.push(li);
    await db.exec(`insert into public.pedido_lineas(id,empresa_id,local_id,pedido_id,producto_id,cantidad,estado) values ('${li}','${E}','${L}','${p}','${prod}',1,'${estado}');`);
  }
  return { p, lineas };
}
// Dentro de la venta rápida: la marca y la comprobación en la MISMA transacción, como en abc_completar_venta_rapida.
const rutasDentro = (db, p) => exec(db, `do $$ begin
  perform set_config('app.abc_venta_rapida', txid_current()::text, true);
  perform private.abc_a10_validar_rutas_envio('${E}','${L}','${p}','EUR');
end $$;`);
const rutasFuera = (db, p) => exec(db, `select private.abc_a10_validar_rutas_envio('${E}','${L}','${p}','EUR');`);
async function transicion(db, { p, lineas }, anterior, nuevo, op) {
  const valores = lineas.map((li) => `('${E}','${L}','${p}','${li}','${op}','${anterior}','${nuevo}','11111111-1111-4111-8111-111111111111')`).join(',');
  return exec(db, `insert into public.pedido_linea_transiciones(empresa_id,local_id,pedido_id,linea_id,operation_id,estado_anterior,estado_nuevo,actor_user_id) values ${valores};`);
}
const comandas = async (db, p) => (await db.query(
  `select coalesce(string_agg(tipo || ':' || route_key, ',' order by tipo, route_key), '') s from public.comandas_preparacion where pedido_id=$1`, [p])).rows[0].s;

console.log('== 1. ANTES (definiciones vivas) ==');
{
  const db = await base();
  const a = await pedido(db, ['CAFE', 'CROISSANT']);
  const r1 = await rutasDentro(db, a.p);
  check('1. Dentro de la venta rápida, café y cruasán sin ruta: producto_preparacion_sin_ruta (el fallo F4-H1)',
    !r1.ok && /producto_preparacion_sin_ruta/.test(r1.error), r1.error);
  const t1 = await transicion(db, a, 'CONFIRMADA', 'CANCELADA', 'a05.3.cancelar.pedido.x.1');
  check('1. Cancelar líneas que nunca se enviaron crea una comanda CANCELACION «SIN_RUTA» (lo que vio Cocina)',
    t1.ok && (await comandas(db, a.p)) === 'CANCELACION:SIN_RUTA', t1.error || await comandas(db, a.p));
  await db.close();
}

console.log('\n== 2. DESPUÉS ==');
const db = await base();
const m = await exec(db, MIG);
check('2. La migración se aplica sobre las definiciones vivas', m.ok, m.error);

{
  const a = await pedido(db, ['CAFE', 'CROISSANT']);
  const r = await rutasDentro(db, a.p);
  check('2. Dentro de la venta rápida, productos sin ruta a cocina: ya no se bloquea', r.ok, r.error);
  const f = await rutasFuera(db, a.p);
  check('2. Fuera de la venta rápida (mesa), sin ruta: sigue producto_preparacion_sin_ruta', !f.ok && /producto_preparacion_sin_ruta/.test(f.error), f.error);

  const b = await pedido(db, ['CAFE', 'MISTERIO']);
  const rb = await rutasDentro(db, b.p);
  check('2. Dentro de la venta rápida, un producto sin clasificar sigue bloqueando', !rb.ok && /producto_preparacion_clasificacion_pendiente/.test(rb.error), rb.error);

  const c = await pedido(db, ['TOSTADA']);
  check('2. Con ruta, fuera de la venta rápida: pasa como siempre', (await rutasFuera(db, c.p)).ok);
}
{
  const a = await pedido(db, ['CAFE', 'CROISSANT']);
  await transicion(db, a, 'CONFIRMADA', 'CANCELADA', 'a05.3.cancelar.pedido.a.1');
  check('2. Cancelar líneas CONFIRMADA (nunca enviadas): ninguna comanda', (await comandas(db, a.p)) === '', await comandas(db, a.p));

  const b = await pedido(db, ['TOSTADA']);
  await transicion(db, b, 'BORRADOR', 'CANCELADA', 'a05.3.cancelar.linea.b.1');
  check('2. Cancelar una línea en borrador: ninguna comanda', (await comandas(db, b.p)) === '', await comandas(db, b.p));

  const c = await pedido(db, ['TOSTADA']);
  await transicion(db, c, 'CONFIRMADA', 'ENVIADA', 'a05.2.send.c');
  check('2. Enviar a cocina: comanda NUEVA con su estación, como siempre', (await comandas(db, c.p)) === `NUEVA:${EST}`, await comandas(db, c.p));
  await transicion(db, c, 'ENVIADA', 'CANCELADA', 'a05.3.cancelar.pedido.c.2');
  check('2. Cancelar una línea ya enviada: comanda CANCELACION, como siempre',
    (await comandas(db, c.p)) === `CANCELACION:${EST},NUEVA:${EST}`, await comandas(db, c.p));

  for (const anterior of ['EN_PREPARACION', 'PREPARADA']) {
    const d = await pedido(db, ['CAFE'], anterior);
    await transicion(db, d, anterior, 'CANCELADA', `a05.3.cancelar.linea.${anterior}`);
    check(`2. Cancelar una línea ${anterior}: comanda CANCELACION, como siempre`, (await comandas(db, d.p)) === 'CANCELACION:SIN_RUTA', await comandas(db, d.p));
  }
  const dm = (await db.query(`select decision_merma from public.comanda_lineas cl join public.comandas_preparacion c on c.id=cl.comanda_id
    where cl.estado_anterior='PREPARADA' limit 1`)).rows[0];
  check('2. … y la línea ya preparada sigue pidiendo decisión de merma', dm?.decision_merma === 'PENDIENTE', JSON.stringify(dm));

  const e = await pedido(db, ['CAFE']);
  const te = await exec(db, `do $$ begin
    perform set_config('app.abc_venta_rapida', txid_current()::text, true);
    insert into public.pedido_linea_transiciones(empresa_id,local_id,pedido_id,linea_id,operation_id,estado_anterior,estado_nuevo)
      values ('${E}','${L}','${e.p}','${e.lineas[0]}','vr.e','CONFIRMADA','ENVIADA');
  end $$;`);
  check('2. Dentro de la venta rápida el envío sigue sin comanda (F1-06 intacto)', te.ok && (await comandas(db, e.p)) === '', te.error);
}
{
  const perm = await db.query(`select has_function_privilege('authenticated','${RUTAS}','execute') r, has_function_privilege('anon','${RUTAS}','execute') ra,
    has_function_privilege('authenticated','${TRIG}','execute') t`);
  check('2. Permisos: ninguna de las dos se puede llamar desde fuera', perm.rows[0].r === false && perm.rows[0].ra === false && perm.rows[0].t === false);
}

console.log('\n== 3. Idempotencia, forma esperada y deshacer ==');
{
  const antesR = await def(db, RUTAS), antesT = await def(db, TRIG);
  const m2 = await exec(db, MIG);
  check('3. Segunda aplicación: no cambia nada', m2.ok && (await def(db, RUTAS)) === antesR && (await def(db, TRIG)) === antesT, m2.error);
  check('3. Lleva la marca F4-H1 en las dos funciones', antesR.includes('F4-H1') && antesT.includes('F4-H1'));

  const d = await exec(db, DESHACER);
  check('3. El deshacer se aplica', d.ok, d.error);
  check('3. … y deja las dos funciones exactamente como las vivas',
    md5(await def(db, RUTAS)) === md5(VIVA_RUTAS) && md5(await def(db, TRIG)) === md5(VIVA_TRIG));
  const a = await pedido(db, ['CAFE']);
  const r = await rutasDentro(db, a.p);
  check('3. … con el comportamiento de antes', !r.ok && /producto_preparacion_sin_ruta/.test(r.error), r.error);
  const m3 = await exec(db, MIG);
  check('3. Se puede volver a aplicar tras deshacer', m3.ok && (await def(db, RUTAS)).includes('F4-H1'), m3.error);
}
await db.close();

{
  const dbRara = await base();
  await dbRara.exec(`do $$ begin execute replace(pg_get_functiondef(to_regprocedure('${RUTAS}')), 'if cardinality(v_sin_ruta)>0 then', 'if cardinality(v_sin_ruta) > 0 then'); end $$;`);
  const mr = await exec(dbRara, MIG);
  check('3. Falla en voz alta si la comprobación de rutas no tiene la forma esperada', !mr.ok && /ESTRUCTURA_NO_ENCONTRADA/.test(mr.error), mr.error);
  check('3. … y no deja nada a medias (el disparador sigue sin cambiar)', !(await def(dbRara, TRIG)).includes('F4-H1'));
  await dbRara.close();
}
{
  const dbRara = await base();
  await dbRara.exec(`do $$ begin execute replace(pg_get_functiondef(to_regprocedure('${TRIG}')), 'from a10_new_transitions n', 'from a10_new_transitions  n'); end $$;`);
  await dbRara.exec(`do $$ begin execute replace(pg_get_functiondef(to_regprocedure('${TRIG}')), E'where n.estado_nuevo in (''ENVIADA'',''CANCELADA'')', E'where n.estado_nuevo  in (''ENVIADA'',''CANCELADA'')'); end $$;`);
  const mr = await exec(dbRara, MIG);
  check('3. Falla en voz alta si el disparador no tiene la forma esperada', !mr.ok && /ESTRUCTURA_NO_ENCONTRADA/.test(mr.error), mr.error);
  check('3. … y no deja nada a medias (la comprobación de rutas sigue sin cambiar)', !(await def(dbRara, RUTAS)).includes('F4-H1'));
  await dbRara.close();
}

console.log(`\n${fallos === 0 ? 'OK' : `${fallos} FALLO(S)`}`);
process.exit(fallos === 0 ? 0 : 1);
