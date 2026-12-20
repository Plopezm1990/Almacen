/**
 * Contrato PGlite de la migración
 *   supabase/migrations/20261212110000_a02_sellar_venta_fiscal_sobre_h48.sql
 *
 *   node tests/rediseno/e2-a02-sellado-sobre-h48-pglite-contract.mjs
 *
 * Hallazgo E-2 (ensayo de la promoción F5, 12/12/2026): en producción falta A-02 y ya está H-48. El archivo de
 * A-02 reescribe entera abc_cerrar_cuenta_pagada con el texto de antes de H-48, así que aplicarlo tal cual
 * quitaría H-48.
 *
 * Qué se fija:
 *   1. ANTES (definición viva de producción): la cuenta se cierra pero su venta fiscal queda ABIERTA, sin sellar.
 *      Y aplicar el archivo de A-02 tal cual rompe H-48 (una tarjeta RECHAZADA vuelve a bloquear el cierre).
 *   2. DESPUÉS: la venta queda CERRADA y sellada, H-48 se conserva y el texto resultante es idéntico al de
 *      A-02 + H-48 aplicados en orden desde el repositorio (lo que tiene QA).
 *   3. Idempotente; no cambia nada donde A-02 ya está; falla en voz alta si falta H-48 o la forma esperada.
 *
 * La definición de partida es la VIVA de producción (docs/rediseno/auditoria-tpv/ensayo-f5/prod-antes/,
 * comprobada con md5(prosrc) el 12/12/2026). Las funciones auxiliares son dobles.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const leer = (rel) => readFile(path.join(raiz, rel), 'utf8');
const MIG = await leer('supabase/migrations/20261212110000_a02_sellar_venta_fiscal_sobre_h48.sql');
const A02 = await leer('supabase/migrations/20261108170000_a02_cerrar_y_sellar_venta_fiscal.sql');
const H48 = await leer('supabase/migrations/20261127120000_abc_f4_cerrar_cuenta_ignora_pagos_rechazados.sql');
const PROD_ANTES = await leer('docs/rediseno/auditoria-tpv/ensayo-f5/prod-antes/abc_cerrar_cuenta_pagada.sql');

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

const E = 'EMP-E2', L = 'LOC-E2', HOY = '2026-12-12';
const T1 = 'a0000000-0000-4000-8000-000000000001';
const S1 = 'd0000000-0000-4000-8000-000000000001';

const ANDAMIO = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  create function auth.uid() returns uuid language sql stable as $$ select '11111111-1111-4111-8111-111111111111'::uuid $$;
  create function private.abc_tiene_capacidad(a text, b text, c text) returns boolean language sql stable as $$ select true $$;
  create function private.abc_terminal_sesion_operativa(a text, b text, c uuid, d uuid) returns boolean language sql stable as $$ select true $$;
  create function private.abc_operacion_iniciar(op text, e text, l text, t text, r jsonb, term uuid) returns jsonb language sql as $$ select jsonb_build_object('replayed', false) $$;
  create function private.abc_operacion_completar(op text, r jsonb) returns void language sql as $$ select 1 $$;
  create function private.abc_operacion_fallar(op text, r jsonb) returns void language sql as $$ select 1 $$;
  create function private.abc_registrar_transicion_pedido(e text, l text, p uuid, op text, a text, b text, m text, u uuid, t uuid, s uuid, d date, md jsonb) returns void language sql as $$ select 1 $$;

  create table public.abc_eventos (id bigserial primary key, empresa_id text, local_id text, operation_id text, aggregate_type text, aggregate_id text, event_type text, payload jsonb, actor_user_id uuid, terminal_id uuid, occurred_at timestamptz, operating_day date);
  create table public.cuentas_comerciales (id uuid primary key, empresa_id text, local_id text, estado text, version bigint default 1, closed_at timestamptz);
  create table public.checkouts (id uuid primary key, empresa_id text, local_id text, cuenta_id uuid, estado text, operating_day date);
  create table public.checkout_ventas (id uuid primary key, empresa_id text, local_id text, checkout_id uuid, venta_fiscal_id uuid);
  create table public.ventas_fiscales (id uuid primary key, empresa_id text, local_id text, cuenta_id uuid, estado text, total numeric(24,8), locked_at timestamptz, version bigint default 1,
    constraint abc_venta_lock check (estado not in ('CERRADA','BLOQUEADA') or locked_at is not null));
  create table public.pagos (id uuid primary key, empresa_id text, local_id text, checkout_id uuid, estado text);
  create table public.pago_intentos (id uuid primary key, empresa_id text, local_id text, pago_id uuid, estado text);
  create table public.pago_aplicaciones (id uuid primary key, empresa_id text, local_id text, pago_id uuid, intento_id uuid, venta_fiscal_id uuid, sale_amount numeric(24,8));
  create table public.reservas_saldo (id uuid primary key, empresa_id text, local_id text, checkout_venta_id uuid, estado text);
  create table public.abc_cobro_incidencias (id uuid primary key, empresa_id text, local_id text, intento_id uuid, estado text);
  create table public.pedidos_tpv (id uuid primary key, empresa_id text, local_id text, cuenta_id uuid, estado text, version bigint default 1, created_at timestamptz default now(), closed_at timestamptz);
`;

// Cuenta cobrada (10 €) con una venta fiscal ABIERTA y, además, un pago RECHAZADO previo (el caso de H-48).
let n = 0;
async function cuentaCobrada(db) {
  n++;
  const h = (k) => `c${String(n).padStart(7, '0')}-0000-4000-8000-00000000000${k}`;
  await db.exec(`
    insert into public.cuentas_comerciales(id,empresa_id,local_id,estado) values ('${h(1)}','${E}','${L}','ABIERTA');
    insert into public.checkouts(id,empresa_id,local_id,cuenta_id,estado,operating_day) values ('${h(2)}','${E}','${L}','${h(1)}','COMPLETADO','${HOY}');
    insert into public.ventas_fiscales(id,empresa_id,local_id,cuenta_id,estado,total) values ('${h(3)}','${E}','${L}','${h(1)}','ABIERTA',10);
    insert into public.checkout_ventas(id,empresa_id,local_id,checkout_id,venta_fiscal_id) values ('${h(4)}','${E}','${L}','${h(2)}','${h(3)}');
    insert into public.pagos(id,empresa_id,local_id,checkout_id,estado) values ('${h(5)}','${E}','${L}','${h(2)}','CONFIRMADO'),('${h(6)}','${E}','${L}','${h(2)}','RECHAZADO');
    insert into public.pago_intentos(id,empresa_id,local_id,pago_id,estado) values ('${h(7)}','${E}','${L}','${h(5)}','CONFIRMADO');
    insert into public.pago_aplicaciones(id,empresa_id,local_id,pago_id,intento_id,venta_fiscal_id,sale_amount) values ('${h(8)}','${E}','${L}','${h(5)}','${h(7)}','${h(3)}',10);`);
  return { cuenta: h(1), checkout: h(2), venta: h(3) };
}
const cerrar = (db, c) => intenta(db,
  `select public.abc_cerrar_cuenta_pagada($1,'${E}','${L}',$2,$3,1,'${T1}','${S1}','${HOY}') r`, [`e2-op-${c.cuenta}`, c.cuenta, c.checkout]);
const venta = async (db, c) => (await db.query(`select estado, locked_at is not null sellada from public.ventas_fiscales where id=$1`, [c.venta])).rows[0];
const src = async (db) => (await db.query(`select prosrc s from pg_proc where oid='public.abc_cerrar_cuenta_pagada(text,text,text,uuid,uuid,bigint,uuid,uuid,date)'::regprocedure`)).rows[0].s;
async function base(...scripts) {
  const db = new PGlite();
  await db.exec(ANDAMIO);
  for (const s of scripts) await db.exec(s);
  return db;
}

console.log('== 1. ANTES ==');
const db = await base(PROD_ANTES);
const c1 = await cuentaCobrada(db);
const r1 = await cerrar(db, c1);
const v1 = await venta(db, c1);
check('1. Producción: la cuenta se cierra (H-48 presente)', r1.ok, r1.error);
check('1. Producción: la venta fiscal queda ABIERTA y sin sellar (lo que falta)', v1.estado === 'ABIERTA' && !v1.sellada, JSON.stringify(v1));

const dbTal = await base(PROD_ANTES, A02);
const cT = await cuentaCobrada(dbTal);
const rT = await cerrar(dbTal, cT);
check('1. El archivo de A-02 tal cual quita H-48: la tarjeta RECHAZADA vuelve a bloquear el cierre',
  !rT.ok && /cuenta_pago_no_resuelto/.test(rT.error), rT.error);
await dbTal.close();

console.log('\n== 2. DESPUÉS ==');
const m1 = await exec(db, MIG);
check('2. La migración se aplica sobre la definición de producción', m1.ok, m1.error);
const c2 = await cuentaCobrada(db);
const r2 = await cerrar(db, c2);
const v2 = await venta(db, c2);
check('2. H-48 se conserva: la cuenta con un pago RECHAZADO se cierra', r2.ok, r2.error);
check('2. La venta fiscal queda CERRADA y sellada', v2.estado === 'CERRADA' && v2.sellada, JSON.stringify(v2));
check('2. La respuesta y el evento cuentan las ventas selladas', r2.ok && r2.filas[0].r.ventas_selladas === 1 &&
  (await db.query(`select payload->>'ventas_selladas' v from public.abc_eventos where aggregate_id=$1`, [c2.cuenta])).rows[0]?.v === '1');
check('2. La venta de la cuenta cerrada ANTES de la migración sigue ABIERTA (sin corrección de datos)', (await venta(db, c1)).estado === 'ABIERTA');
const perm = await db.query(`select has_function_privilege('authenticated','public.abc_cerrar_cuenta_pagada(text,text,text,uuid,uuid,bigint,uuid,uuid,date)','execute') a,
  has_function_privilege('anon','public.abc_cerrar_cuenta_pagada(text,text,text,uuid,uuid,bigint,uuid,uuid,date)','execute') n`);
check('2. Permisos: authenticated sí, anon no', perm.rows[0].a === true && perm.rows[0].n === false);

const dbRepo = await base(A02, H48);
const textoRepo = await src(dbRepo);
check('2. El texto resultante es idéntico al de A-02 + H-48 aplicados en orden', (await src(db)) === textoRepo);

console.log('\n== 3. Idempotencia y forma esperada ==');
const antes = await src(db);
const m2 = await exec(db, MIG);
check('3. Segunda aplicación: no cambia nada', m2.ok && (await src(db)) === antes, m2.error);
const m3 = await exec(dbRepo, MIG);
check('3. Donde A-02 ya está (QA o base reconstruida desde el repositorio) no cambia nada', m3.ok && (await src(dbRepo)) === textoRepo, m3.error);
await dbRepo.close();

const dbSinH48 = await base(A02);
await dbSinH48.exec(`do $$ declare d text; begin
  d := pg_get_functiondef('public.abc_cerrar_cuenta_pagada(text,text,text,uuid,uuid,bigint,uuid,uuid,date)'::regprocedure);
  d := replace(d, '  v_ventas_selladas integer := 0;' || chr(10), '');
  d := regexp_replace(d, '  -- A-02:.*?row_count;\\n\\n', '', 's');
  d := replace(d, ',''ventas_selladas'',v_ventas_selladas', '');
  execute d;
end $$;`);
const m4 = await exec(dbSinH48, MIG);
check('3. Falla en voz alta si la función no lleva H-48', !m4.ok && /no lleva H-48/.test(m4.error), m4.error);
await dbSinH48.close();

const dbRara = await base(PROD_ANTES);
await dbRara.exec(`do $$ declare d text; begin
  d := pg_get_functiondef('public.abc_cerrar_cuenta_pagada(text,text,text,uuid,uuid,bigint,uuid,uuid,date)'::regprocedure);
  execute replace(d, 'returning version into v_cuenta.version;', 'returning version into v_cuenta.version ;');
end $$;`);
const m5 = await exec(dbRara, MIG);
check('3. Falla en voz alta si no encuentra el punto donde insertar el sellado', !m5.ok && /ESTRUCTURA_NO_ENCONTRADA/.test(m5.error), m5.error);
await dbRara.close();

await db.close();
console.log(`\n${fallos === 0 ? 'OK' : `${fallos} FALLO(S)`}`);
process.exit(fallos === 0 ? 0 : 1);
