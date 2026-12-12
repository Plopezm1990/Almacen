/**
 * Ensayo local de la promoción F5 a producción (12/12/2026), sin tocar ninguna base remota.
 *
 *   (cd tests/f3/a09 && npm ci)   # una vez, instala PGlite
 *   node tests/rediseno/ensayo-f5-migraciones-pglite.mjs
 *
 * Punto de partida: un andamio con las columnas reales de producción (leídas de information_schema)
 * y las definiciones VIVAS de producción de las tres funciones que F5/A-02 reescriben
 * (docs/rediseno/auditoria-tpv/ensayo-f5/prod-antes/, comprobadas byte a byte con md5(prosrc)).
 *
 * Secuencia ensayada:
 *   1. 20261129130000 → 140000 → 150000 → 160000 → 20261130180000 (tal como están en release).
 *   2. P2 (propuesta): devolver ABC_CIERRE_REABRIR a la reapertura.
 *   3. A-02: el archivo tal cual (para demostrar que quita H-48) y, en su lugar, P1 (parche vivo).
 *   4. Repetición completa (idempotencia), comparación con QA y vuelta atrás.
 *
 * Las funciones auxiliares (capacidades, idempotencia de operaciones, bloqueos de cierre) son dobles:
 * el ensayo prueba la aplicación de las migraciones y el comportamiento de las funciones que cambian,
 * no el resto del sistema.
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
const MIG = (n) => leer('supabase/migrations/' + n);
const ENS = (n) => leer('docs/rediseno/auditoria-tpv/ensayo-f5/' + n);

const F5 = [
  '20261129130000_abc_f6_sala_configuracion_sin_sesion.sql',
  '20261129140000_abc_f5_c04_denominaciones_arqueo.sql',
  '20261129150000_abc_f5_c04_liberar_terminales_auxiliares.sql',
  '20261129160000_abc_f5_c04_bloquear_movimientos_post_conteo.sql',
  '20261130180000_abc_f5_s_c04_terminal_authority.sql',
];
const A02 = '20261108170000_a02_cerrar_y_sellar_venta_fiscal.sql';
const H48 = '20261127120000_abc_f4_cerrar_cuenta_ignora_pagos_rechazados.sql';

// md5(prosrc) de producción (antes) y md5(replace(prosrc,CR,'')) de QA, leídos el 12/12/2026.
const PROD = {
  abc_finalizar_cierre_sesion_caja: '6cfcccf680b4186f9e20d74ef71d8e6a',
  abc_reabrir_cierre_provisional: 'dff5ce1e38b9a15fd2c1d72d96dd4dbd',
  abc_cerrar_cuenta_pagada: 'd3d3834ea396f3718b96aa3f51ecf00e',
};
const QA = {
  abc_config_listar_plano_sala: 'a6c3fc66447696868d1d0f7d07429307',
  abc_config_crear_zona: '7a8aa7513912669fc92e157a7530ad2e',
  abc_config_actualizar_zona: '469440f0aecd8c10c2168bb9d626c600',
  abc_config_crear_mesa: '787e597e04de74db0adec9801bb54a70',
  abc_config_actualizar_mesa: '4135fedf62b7e8dee1fe9d083688b1cf',
  abc_confirmar_cierre_provisional_v2: '0517219d5916922e7be91259a322330a',
  abc_obtener_conteo_cierre: '5cbcbd1ce83fee69091b64584f3edc86',
  abc_finalizar_cierre_sesion_caja: 'e408f7caed5a6d0dc1e1547c2f37b6cf',
  abc_reabrir_cierre_provisional: '36e38375a701e27239170d9ef7c45211',
  abc_c04_guard_movimiento_post_conteo: 'de7d60de1bb5707be50eabe3f718daac',
  abc_cerrar_cuenta_pagada: 'ca2ad55d727ac75170ac2184822983b2',
};

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
const nota = (t) => console.log(`[NOTA] ${t}`);
async function intenta(db, sql, params) {
  try { return { ok: true, filas: (await db.query(sql, params)).rows }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}
async function md5src(db, nombre) {
  const r = await db.query(
    `select replace(p.prosrc, chr(13), '') s from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname in ('public','private') and p.proname=$1`, [nombre]);
  return r.rows.length ? createHash('md5').update(r.rows[0].s).digest('hex') : null;
}
async function existe(db, nombre) {
  return (await db.query(`select 1 from pg_proc where proname=$1`, [nombre])).rows.length > 0;
}

const E = 'EMP-ENSAYO', L = 'LOC-ENSAYO';
const U_PROP = '11111111-1111-4111-8111-111111111111';
const U_CAJ = '22222222-2222-4222-8222-222222222222';
const T1 = 'a0000000-0000-4000-8000-000000000001';
const T2 = 'a0000000-0000-4000-8000-000000000002';
const T3 = 'a0000000-0000-4000-8000-000000000003';
const HOY = '2026-12-12';

// Columnas reales de producción (information_schema, 12/12/2026). Defaults mínimos para el ensayo.
const ANDAMIO = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('ensayo.uid', true),'')::uuid $$;

  -- Capacidades por rol según pieza 5 (valores por defecto): Propietario todo; Cajero/a sin ABC_CIERRE_REABRIR.
  create table private.ensayo_caps(uid uuid, capacidad text);
  insert into private.ensayo_caps values
    ('${U_PROP}','ABC_CAJA_OPERAR'),('${U_PROP}','ABC_CIERRE_REABRIR'),('${U_PROP}','ABC_SALA_CONFIGURAR'),('${U_PROP}','ABC_CUENTA_OPERAR'),
    ('${U_CAJ}','ABC_CAJA_OPERAR'),('${U_CAJ}','ABC_CUENTA_OPERAR');
  create function private.abc_tiene_capacidad(e text, l text, c text) returns boolean language sql stable as
    $$ select exists(select 1 from private.ensayo_caps k where k.uid=auth.uid() and k.capacidad=c) $$;
  create function private.abc_config_puede_configurar(e text, l text) returns boolean language sql stable as $$ select true $$;
  create function private.abc_config_dia_evento(e text, l text) returns date language sql stable as $$ select date '${HOY}' $$;
  create function private.abc_terminal_sesion_operativa(a text, b text, c uuid, d uuid) returns boolean language sql stable as $$ select true $$;
  create function private.abc_operacion_iniciar(op text, e text, l text, t text, r jsonb, term uuid) returns jsonb language sql as $$ select jsonb_build_object('replayed', false) $$;
  create function private.abc_operacion_completar(op text, r jsonb) returns void language sql as $$ select 1 $$;
  create function private.abc_operacion_fallar(op text, r jsonb) returns void language sql as $$ select 1 $$;
  create function private.abc_c04_bloqueos_cierre(e text, l text, s uuid) returns jsonb language sql stable as $$ select '[]'::jsonb $$;
  create function private.abc_registrar_transicion_pedido(e text, l text, p uuid, op text, a text, b text, m text, u uuid, t uuid, s uuid, d date, md jsonb) returns void language sql as $$ select 1 $$;

  create table public.abc_eventos (id bigserial primary key, empresa_id text, local_id text, operation_id text, aggregate_type text, aggregate_id text, event_type text, payload jsonb, actor_user_id uuid, terminal_id uuid, occurred_at timestamptz, operating_day date, created_at timestamptz default now(), executor_kind text, executor_ref text);
  create table public.caja_sesiones (id uuid primary key, empresa_id text, local_id text, caja_id uuid, estado text, version bigint default 1, abierta_at timestamptz, cerrada_at timestamptz, abierta_por uuid, created_at timestamptz default now());
  create table public.caja_cierres (id uuid primary key default gen_random_uuid(), empresa_id text, local_id text, session_id uuid, estado text, version bigint default 1, expected_snapshot jsonb default '{}'::jsonb, iniciado_por uuid, finalizado_por uuid, started_at timestamptz, completed_at timestamptz, created_at timestamptz default now());
  create table public.caja_conteos (id uuid primary key default gen_random_uuid(), empresa_id text, local_id text, cierre_id uuid, currency_code text, numero integer, counted_amount numeric, denominaciones jsonb, actor_user_id uuid, created_at timestamptz default now());
  create table public.caja_operaciones (operation_id text, tipo text, empresa_id text, local_id text, fecha date, importe numeric, efecto_efectivo numeric, medio_pago text, concepto text, origen_tipo text, origen_id text, ref_operation_id text, payload jsonb, actor_user_id uuid, created_at timestamptz default now(), abc_command_id text, caja_id uuid, session_id uuid, terminal_id uuid, currency_code text, operating_day date, occurred_at timestamptz, categoria text);
  create table public.caja_sesion_terminales (id uuid primary key default gen_random_uuid(), empresa_id text, local_id text, session_id uuid, terminal_id uuid, desde timestamptz default now(), hasta timestamptz, created_at timestamptz default now());
  create table public.caja_sesion_responsables (id uuid primary key default gen_random_uuid(), empresa_id text, local_id text, session_id uuid, user_id uuid, desde timestamptz default now(), hasta timestamptz, asignado_por uuid, motivo text, created_at timestamptz default now());
  create table public.tpv_zonas (id uuid primary key, empresa_id text, local_id text, codigo text, nombre text, tipo text, orden integer, activo boolean default true, version bigint default 1, created_by uuid, created_at timestamptz default now(), updated_at timestamptz);
  create table public.tpv_mesas (id uuid primary key, empresa_id text, local_id text, zona_id uuid, codigo text, nombre text, capacidad integer, orden integer, activo boolean default true, estado_manual text, reservada_hasta timestamptz, reserva_ref text, notas text, version bigint default 1, created_by uuid, created_at timestamptz default now(), updated_at timestamptz);
  create table public.cuentas_comerciales (id uuid primary key, empresa_id text, local_id text, currency_code text, modalidad text, estado text, version bigint default 1, responsable_actual uuid, created_by uuid, opened_at timestamptz, opened_operating_day date, closed_at timestamptz, created_at timestamptz default now());
  create table public.checkouts (id uuid primary key, empresa_id text, local_id text, cuenta_id uuid, currency_code text, estado text, version bigint default 1, created_by uuid, created_at timestamptz default now(), operating_day date, completed_at timestamptz, cancelled_at timestamptz);
  create table public.checkout_ventas (id uuid primary key, empresa_id text, local_id text, checkout_id uuid, venta_fiscal_id uuid, currency_code text, importe_objetivo numeric, created_at timestamptz default now());
  create table public.ventas_fiscales (id uuid primary key, empresa_id text, local_id text, cuenta_id uuid, entidad_fiscal_id uuid, currency_code text, estado text, version bigint default 1, subtotal numeric, descuento_total numeric, impuestos_total numeric, total numeric, snapshot_calculo jsonb, locked_at timestamptz, created_by uuid, created_at timestamptz default now(), created_operating_day date,
    constraint abc_venta_lock check (estado not in ('CERRADA','BLOQUEADA') or locked_at is not null));
  create table public.pagos (id uuid primary key, empresa_id text, local_id text, checkout_id uuid, medio text, estado text, sale_currency_code text, payment_currency_code text, importe_objetivo numeric, importe_recibido numeric, cambio_entregado numeric, version bigint default 1, created_by uuid, created_at timestamptz default now(), resolved_at timestamptz);
  create table public.pago_intentos (id uuid primary key, empresa_id text, local_id text, pago_id uuid, abc_command_id text, estado text, provider_code text, provider_reference text, requested_amount numeric, payment_currency_code text, authorized_amount numeric, captured_amount numeric, settled_amount numeric, authorization_status text, capture_status text, settlement_status text, provider_snapshot jsonb, started_at timestamptz, resolved_at timestamptz);
  create table public.pago_aplicaciones (id uuid primary key, empresa_id text, local_id text, pago_id uuid, intento_id uuid, checkout_venta_id uuid, venta_fiscal_id uuid, payment_amount numeric, payment_currency_code text, sale_amount numeric, sale_currency_code text, fx_snapshot jsonb, confirmed_at timestamptz, created_at timestamptz default now());
  create table public.reservas_saldo (id uuid primary key, empresa_id text, local_id text, intento_id uuid, checkout_venta_id uuid, venta_fiscal_id uuid, sale_currency_code text, importe_reservado numeric, estado text, created_at timestamptz default now(), consumed_at timestamptz, released_at timestamptz);
  create table public.abc_cobro_incidencias (id uuid primary key, empresa_id text, local_id text, intento_id uuid, operation_id text, estado text, motivo text, provider_code text, provider_reference text, evidencia jsonb, resultado_estado text, resultado jsonb, created_by uuid, created_at timestamptz default now(), resolved_by uuid, resolved_at timestamptz, resolution_operation_id text, version bigint default 1);
  create table public.pedidos_tpv (id uuid primary key, empresa_id text, local_id text, cuenta_id uuid, currency_code text, estado text, version bigint default 1, created_by uuid, created_at timestamptz default now(), created_operating_day date, closed_at timestamptz);
`;

const como = (db, uid) => db.exec(`select set_config('ensayo.uid', '${uid}', false)`);

// Sesión de caja en EN_CIERRE con un cierre INICIADO y dos terminales (T1 principal, T2 auxiliar).
async function sesionEnCierre(db, sid) {
  await db.exec(`
    insert into public.caja_sesiones(id,empresa_id,local_id,estado) values ('${sid}','${E}','${L}','EN_CIERRE');
    insert into public.caja_cierres(empresa_id,local_id,session_id,estado) values ('${E}','${L}','${sid}','INICIADO');
    insert into public.caja_sesion_terminales(empresa_id,local_id,session_id,terminal_id) values
      ('${E}','${L}','${sid}','${T1}'),('${E}','${L}','${sid}','${T2}');
    insert into public.caja_operaciones(operation_id,tipo,empresa_id,local_id,efecto_efectivo,session_id,currency_code)
      values ('op-fondo-${sid}','FONDO','${E}','${L}',100,'${sid}','EUR');
  `);
}
// Lo que haría abc_iniciar_cierre_sesion_caja (no cambia con F5): nuevo cierre INICIADO y sesión EN_CIERRE.
const reiniciarCierre = (db, sid) => db.exec(`
  insert into public.caja_cierres(empresa_id,local_id,session_id,estado) values ('${E}','${L}','${sid}','INICIADO');
  update public.caja_sesiones set estado='EN_CIERRE' where id='${sid}';`);
const confirmarV2 = (db, op, sid, term) => intenta(db,
  `select public.abc_confirmar_cierre_provisional_v2($1,'${E}','${L}',$2,$3,'EUR',100,'${HOY}','denominaciones','{"50":1,"20":2,"5":2}'::jsonb) r`,
  [op, sid, term]);
const reabrir = (db, op, sid, term) => intenta(db,
  `select public.abc_reabrir_cierre_provisional($1,'${E}','${L}',$2,$3,'Recontar','${HOY}') r`, [op, sid, term]);
const finalizar = (db, op, sid, term) => intenta(db,
  `select public.abc_finalizar_cierre_sesion_caja($1,'${E}','${L}',$2,$3,'EUR','${HOY}') r`, [op, sid, term]);

// Cuenta lista para cerrar: venta fiscal 10 €, pago confirmado 10 €, un pago RECHAZADO previo (caso H-48).
async function cuentaCobrada(db, n) {
  const h = (k) => `c${n}000000-0000-4000-8000-00000000000${k}`;
  await db.exec(`
    insert into public.cuentas_comerciales(id,empresa_id,local_id,estado,version) values ('${h(1)}','${E}','${L}','ABIERTA',1);
    insert into public.checkouts(id,empresa_id,local_id,cuenta_id,estado,operating_day) values ('${h(2)}','${E}','${L}','${h(1)}','COMPLETADO','${HOY}');
    insert into public.ventas_fiscales(id,empresa_id,local_id,cuenta_id,estado,total) values ('${h(3)}','${E}','${L}','${h(1)}','ABIERTA',10);
    insert into public.checkout_ventas(id,empresa_id,local_id,checkout_id,venta_fiscal_id) values ('${h(4)}','${E}','${L}','${h(2)}','${h(3)}');
    insert into public.pagos(id,empresa_id,local_id,checkout_id,estado) values ('${h(5)}','${E}','${L}','${h(2)}','CONFIRMADO'),('${h(6)}','${E}','${L}','${h(2)}','RECHAZADO');
    insert into public.pago_intentos(id,empresa_id,local_id,pago_id,estado) values ('${h(7)}','${E}','${L}','${h(5)}','CONFIRMADO');
    insert into public.pago_aplicaciones(id,empresa_id,local_id,pago_id,intento_id,venta_fiscal_id,sale_amount) values ('${h(8)}','${E}','${L}','${h(5)}','${h(7)}','${h(3)}',10);
  `);
  return { cuenta: h(1), checkout: h(2), venta: h(3) };
}
const cerrarCuenta = (db, op, c) => intenta(db,
  `select public.abc_cerrar_cuenta_pagada($1,'${E}','${L}',$2,$3,1,'${T1}','d0000000-0000-4000-8000-000000000001','${HOY}') r`,
  [op, c.cuenta, c.checkout]);

async function cargarProdAntes(db) {
  for (const f of ['abc_finalizar_cierre_sesion_caja', 'abc_reabrir_cierre_provisional', 'abc_cerrar_cuenta_pagada']) {
    const r = await exec(db, await ENS(`prod-antes/${f}.sql`));
    if (!r.ok) throw new Error(`No se pudo cargar prod-antes/${f}.sql: ${r.error}`);
  }
}
async function nuevaBase() {
  const db = new PGlite();
  await db.exec(ANDAMIO);
  await cargarProdAntes(db);
  return db;
}

// ───────────────────────────────────────────────────────────────────────────────────────────────
console.log('\n== 0. Punto de partida = producción ==');
const db = await nuevaBase();
for (const [f, h] of Object.entries(PROD)) check(`0.${f} idéntica a producción`, (await md5src(db, f)) === h);
for (const f of ['abc_config_crear_zona', 'abc_confirmar_cierre_provisional_v2', 'abc_obtener_conteo_cierre', 'abc_c04_guard_movimiento_post_conteo'])
  check(`0.${f} no existe (como en producción)`, !(await existe(db, f)));

await como(db, U_CAJ);
await sesionEnCierre(db, 'b0000000-0000-4000-8000-000000000000');
await db.exec(`update public.caja_cierres set estado='PROVISIONAL' where session_id='b0000000-0000-4000-8000-000000000000';
               update public.caja_sesiones set estado='CIERRE_PROVISIONAL' where id='b0000000-0000-4000-8000-000000000000';`);
const r0 = await reabrir(db, 'op-r0', 'b0000000-0000-4000-8000-000000000000', T1);
check('0.Producción hoy: un Cajero/a NO puede reabrir un cierre provisional', !r0.ok && /abc_caja_no_autorizado/.test(r0.error), r0.error);

console.log('\n== 1. Migraciones F5 de release, en orden ==');
for (const f of F5) {
  const r = await exec(db, await MIG(f));
  check(`1.${f.slice(0, 14)} se aplica (preflight incluido)`, r.ok, r.error);
}
for (const f of ['abc_config_listar_plano_sala', 'abc_config_crear_zona', 'abc_config_actualizar_zona', 'abc_config_crear_mesa',
  'abc_config_actualizar_mesa', 'abc_confirmar_cierre_provisional_v2',
  'abc_finalizar_cierre_sesion_caja', 'abc_c04_guard_movimiento_post_conteo'])
  check(`1.${f} queda igual que en QA`, (await md5src(db, f)) === QA[f]);
// QA lleva además 20261130190000 final_hardening (excluida de la promoción) y qa_reader_execute, que
// redefinen abc_obtener_conteo_cierre (añaden operating_day). La web de release solo lee `.conteo`.
const conteoMd5 = await md5src(db, 'abc_obtener_conteo_cierre');
check('1.abc_obtener_conteo_cierre queda como en release (en QA difiere por la migración excluida)', conteoMd5 !== null && conteoMd5 !== QA.abc_obtener_conteo_cierre);
check('1.abc_reabrir_cierre_provisional queda igual que en QA', (await md5src(db, 'abc_reabrir_cierre_provisional')) === QA.abc_reabrir_cierre_provisional);

const priv = await db.query(`
  select p.proname,
         has_function_privilege('anon', p.oid, 'execute') anon,
         has_function_privilege('authenticated', p.oid, 'execute') auth
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname in ('abc_config_listar_plano_sala','abc_config_crear_zona','abc_config_actualizar_zona',
     'abc_config_crear_mesa','abc_config_actualizar_mesa','abc_confirmar_cierre_provisional_v2','abc_obtener_conteo_cierre',
     'abc_finalizar_cierre_sesion_caja','abc_reabrir_cierre_provisional')`);
check('1.Permisos: las 9 RPC solo para authenticated (anon no)', priv.rows.length === 9 && priv.rows.every((x) => x.auth && !x.anon),
  JSON.stringify(priv.rows.filter((x) => !x.auth || x.anon)));
const guardPriv = await db.query(`select has_function_privilege('authenticated','private.abc_c04_guard_movimiento_post_conteo()','execute') a`);
check('1.La función del disparador no es ejecutable por authenticated', guardPriv.rows[0].a === false);
const trig = await db.query(`select tgname from pg_trigger where tgrelid='public.caja_operaciones'::regclass and not tgisinternal`);
check('1.Disparador abc_f5_c04_guard_movimiento_post_conteo creado', trig.rows.some((t) => t.tgname === 'abc_f5_c04_guard_movimiento_post_conteo'));

console.log('\n== 2. Comportamiento después de F5 ==');
await como(db, U_PROP);
const zona = 'e0000000-0000-4000-8000-000000000001';
const z = await intenta(db, `select public.abc_config_crear_zona('op-z1','${E}','${L}','${zona}','sala','Sala','SALA',1) r`);
check('2.Crear zona sin sesión de caja', z.ok, z.error);
const m = await intenta(db, `select public.abc_config_crear_mesa('op-m1','${E}','${L}','e0000000-0000-4000-8000-000000000002','${zona}','M1','Mesa 1',4,1) r`);
check('2.Crear mesa sin sesión de caja', m.ok, m.error);
const plano = await intenta(db, `select public.abc_config_listar_plano_sala('${E}','${L}') r`);
check('2.El plano devuelve la zona con su mesa', plano.ok && plano.filas[0].r.zonas?.[0]?.mesas?.length === 1, plano.error);

await como(db, U_CAJ);
const S1 = 'b0000000-0000-4000-8000-000000000001';
await sesionEnCierre(db, S1);
const c1 = await confirmarV2(db, 'op-c1', S1, T1);
check('2.Arqueo por denominaciones (v2) deja la sesión en CIERRE_PROVISIONAL', c1.ok && c1.filas[0].r.estado === 'CIERRE_PROVISIONAL', c1.error);
const cierreId = c1.filas?.[0]?.r?.cierre_id;
const cc = await intenta(db, `select public.abc_obtener_conteo_cierre('${E}','${L}','${cierreId}') r`);
check('2.El conteo guardado conserva el desglose', cc.ok && cc.filas[0].r.conteo?.denominaciones?.unidades?.['20'] === 2, cc.error || JSON.stringify(cc.filas?.[0]?.r));
const mov = await intenta(db, `insert into public.caja_operaciones(operation_id,tipo,empresa_id,local_id,efecto_efectivo,session_id,currency_code)
                               values ('op-tarde','VENTA','${E}','${L}',5,'${S1}','EUR')`);
check('2.Un movimiento tras el conteo se rechaza (cierre_conteo_desactualizado)', !mov.ok && /cierre_conteo_desactualizado/.test(mov.error), mov.error);
const rT3 = await reabrir(db, 'op-r1', S1, T3);
nota(`Reabrir desde un terminal NO vinculado: ${rT3.ok ? 'aceptado' : rT3.error}`);
check('2.Reabrir desde un terminal no vinculado se rechaza', !rT3.ok && /terminal_no_vinculado_sesion/.test(rT3.error), rT3.error);
const fT3 = await finalizar(db, 'op-f0', S1, T3);
check('2.Finalizar desde un terminal no vinculado se rechaza', !fT3.ok && /terminal_no_vinculado_sesion/.test(fT3.error), fT3.error);

// Hallazgo del ensayo: con 180000 un Cajero/a puede reabrir.
const rCaj = await reabrir(db, 'op-r2', S1, T2);
check('2.[RIESGO 180000] Con 180000 tal cual, un Cajero/a SÍ puede reabrir (en producción hoy no)', rCaj.ok, rCaj.error);

console.log('\n== 3. P2: devolver ABC_CIERRE_REABRIR a la reapertura ==');
const p2 = await exec(db, await ENS('propuestas/P2_f5_reabrir_conserva_permiso_reabrir.sql'));
check('3.P2 se aplica', p2.ok, p2.error);
const p2b = await exec(db, await ENS('propuestas/P2_f5_reabrir_conserva_permiso_reabrir.sql'));
check('3.P2 es idempotente (segunda vez no cambia nada)', p2b.ok, p2b.error);
await reiniciarCierre(db, S1);
const c2 = await confirmarV2(db, 'op-c2', S1, T1);
check('3.Se repite el arqueo tras la reapertura', c2.ok, c2.error);
const rCaj2 = await reabrir(db, 'op-r3', S1, T1);
check('3.Con P2 el Cajero/a ya no puede reabrir', !rCaj2.ok && /abc_caja_no_autorizado/.test(rCaj2.error), rCaj2.error);
await como(db, U_PROP);
const rProp = await reabrir(db, 'op-r4', S1, T3);
check('3.Con P2 se mantiene la comprobación de terminal (Propietario desde T3: rechazado)', !rProp.ok && /terminal_no_vinculado_sesion/.test(rProp.error), rProp.error);
const rProp2 = await reabrir(db, 'op-r5', S1, T2);
check('3.Con P2 el Propietario reabre desde un terminal vinculado', rProp2.ok, rProp2.error);
await como(db, U_CAJ);
await reiniciarCierre(db, S1);
const c3 = await confirmarV2(db, 'op-c3', S1, T1);
const f1 = await finalizar(db, 'op-f1', S1, T1);
check('3.Finalizar el cierre (Cajero/a desde T1)', c3.ok && f1.ok, c3.error || f1.error);
const libres = (await db.query(`select count(*)::int n from public.caja_sesion_terminales where session_id='${S1}' and hasta is null`)).rows[0].n;
check('3.Al finalizar se liberan también los terminales auxiliares', f1.ok && libres === 0 && f1.filas[0].r.terminales_liberados === 2,
  `vínculos abiertos: ${libres}`);

console.log('\n== 4. A-02 ==');
await como(db, U_PROP);
// 4a. El archivo tal cual, en una base aparte, para demostrar el riesgo.
const dbA = await nuevaBase();
await como(dbA, U_PROP);
const aTal = await exec(dbA, await MIG(A02));
check('4a.A-02 tal cual se aplica', aTal.ok, aTal.error);
const cA = await cuentaCobrada(dbA, 1);
const rA = await cerrarCuenta(dbA, 'op-a1', cA);
check('4a.[RIESGO A-02] Tal cual QUITA H-48: una cuenta con un pago rechazado deja de poder cerrarse',
  !rA.ok && /cuenta_pago_no_resuelto/.test(rA.error), rA.error);
await dbA.close();

// 4b. P1 sobre la definición de producción.
const p1 = await exec(db, await ENS('propuestas/P1_a02_sellar_venta_fiscal_parche_vivo.sql'));
check('4b.P1 se aplica', p1.ok, p1.error);
check('4b.Tras P1, abc_cerrar_cuenta_pagada es idéntica a la de QA (A-02 + H-48)', (await md5src(db, 'abc_cerrar_cuenta_pagada')) === QA.abc_cerrar_cuenta_pagada);
const p1b = await exec(db, await ENS('propuestas/P1_a02_sellar_venta_fiscal_parche_vivo.sql'));
check('4b.P1 es idempotente', p1b.ok && (await md5src(db, 'abc_cerrar_cuenta_pagada')) === QA.abc_cerrar_cuenta_pagada, p1b.error);
const cB = await cuentaCobrada(db, 2);
const rB = await cerrarCuenta(db, 'op-a2', cB);
const vB = (await db.query(`select estado, locked_at is not null sellada from public.ventas_fiscales where id='${cB.venta}'`)).rows[0];
check('4b.Con P1 la cuenta con un pago rechazado se cierra (H-48 sigue)', rB.ok, rB.error);
check('4b.Con P1 la venta fiscal queda CERRADA y sellada', vB.estado === 'CERRADA' && vB.sellada && rB.filas?.[0]?.r?.ventas_selladas === 1, JSON.stringify(vB));

console.log('\n== 5. Repetición completa (idempotencia) ==');
for (const f of F5) {
  const r = await exec(db, await MIG(f));
  check(`5.${f.slice(0, 14)} se puede repetir`, r.ok, r.error);
}
check('5.Repetir 180000 vuelve a quitar ABC_CIERRE_REABRIR: P2 debe ir siempre detrás',
  (await md5src(db, 'abc_reabrir_cierre_provisional')) === QA.abc_reabrir_cierre_provisional);
await exec(db, await ENS('propuestas/P2_f5_reabrir_conserva_permiso_reabrir.sql'));
const trigN = (await db.query(`select count(*)::int n from pg_trigger where tgname='abc_f5_c04_guard_movimiento_post_conteo'`)).rows[0].n;
check('5.Sigue habiendo un solo disparador', trigN === 1);

console.log('\n== 6. Vuelta atrás ==');
await cargarProdAntes(db);
const va = await exec(db, await ENS('vuelta-atras-f5.sql'));
check('6.vuelta-atras-f5.sql se aplica', va.ok, va.error);
for (const [f, h] of Object.entries(PROD)) check(`6.${f} vuelve a ser la de producción`, (await md5src(db, f)) === h);
for (const f of ['abc_config_listar_plano_sala', 'abc_config_crear_zona', 'abc_config_actualizar_zona', 'abc_config_crear_mesa',
  'abc_config_actualizar_mesa', 'abc_confirmar_cierre_provisional_v2', 'abc_obtener_conteo_cierre', 'abc_c04_guard_movimiento_post_conteo'])
  check(`6.${f} retirada`, !(await existe(db, f)));
const datos = (await db.query(`select (select count(*) from public.tpv_zonas)::int z, (select count(*) from public.caja_conteos)::int c`)).rows[0];
check('6.La vuelta atrás no borra datos (zonas y conteos se quedan)', datos.z === 1 && datos.c >= 1, JSON.stringify(datos));
const privAtras = await db.query(`select bool_and(has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')) ok
  from pg_proc p where p.proname in ('abc_finalizar_cierre_sesion_caja','abc_reabrir_cierre_provisional','abc_cerrar_cuenta_pagada')`);
check('6.Permisos restaurados como en producción', privAtras.rows[0].ok === true);
await db.close();

console.log(`\n${fallos === 0 ? 'ENSAYO OK' : `ENSAYO CON ${fallos} FALLO(S)`}`);
process.exit(fallos === 0 ? 0 : 1);
