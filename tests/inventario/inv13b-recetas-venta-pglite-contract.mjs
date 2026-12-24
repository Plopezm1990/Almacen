/**
 * Contrato PGlite de supabase/migrations/20261227110000_inv13b_recetas_venta.sql
 *
 *   node tests/inventario/inv13b-recetas-venta-pglite-contract.mjs
 *
 * INV-13 (fase 4, entrega 4, paso 3): al vender en el TPV un producto cuya receta dice «se prepara al
 * momento», con el interruptor del local encendido, bajan sus ingredientes en vez del producto. Nunca se
 * impide cobrar (opción A): si un ingrediente no llega, baja hasta cero y lo que falta se apunta como
 * faltante.
 *
 * El andamio usa las funciones de venta reales, copiadas de las migraciones del repositorio, y comprueba
 * que su huella es la misma que hay hoy en QA y en producción.
 *   1. Comprobación previa (paso 1 instalado, funciones sin cambios) y «deshacer» que se niega si no está.
 *   2. Interruptor apagado: baja el propio producto, como hoy.
 *   3. Interruptor encendido: bajan los ingredientes; copia de la receta en la operación; faltante del
 *      ingrediente que el local no lleva; los movimientos no se cuentan como venta en la pantalla.
 *   4. Nunca se impide cobrar: el ingrediente baja hasta cero y el resto es faltante. Un producto sin
 *      receta sigue como hoy.
 *   5. Pasar a preparación o a servido no vuelve a descontar.
 *   6. Anular antes de preparar devuelve lo que se tomó, una sola vez, y anula los faltantes.
 *   7. Receta cambiada entre la venta y la anulación: se devuelve lo de la venta.
 *   8. Mesa: no se reserva ni se bloquea; al preparar bajan los ingredientes; cancelar después de
 *      preparar los apunta como merma.
 *   9. Interruptor apagado después de vender: la anulación sigue la venta.
 *  10. Local con stock por espacios: sigue como hoy aunque el interruptor esté encendido.
 *  11. Desayuno con varios ingredientes (S07).
 *  12. Decimales: guardar se niega si cada venta gastaría una parte que no se puede contar; al vender
 *      se redondea hacia arriba a lo que el ingrediente admite.
 *  13. El resumen de consumo (INV-17) cuenta los ingredientes y descuenta las anulaciones.
 *  14. Faltantes: cada uno ve los de su local y nadie los cambia desde la web.
 *  15. Permisos: las funciones nuevas no se pueden llamar desde la web.
 *  16. Dos ventas seguidas del último pan: la segunda apunta faltante y nada queda en negativo.
 *  17. «Deshacer»: se niega con ventas con receta; si no, deja las funciones como estaban. El «deshacer»
 *      del paso 1 se niega mientras esté el paso 3.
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
const leerSiExiste = async (rel) => { try { return await leer(rel); } catch { return ''; } };

const RUTA_MIG = 'supabase/migrations/20261227110000_inv13b_recetas_venta.sql';
const RUTA_DESHACER = 'supabase/production-migrations/inventario-fase4/R13b_deshacer_inv13b_recetas_venta.sql';
const MIG = await leerSiExiste(RUTA_MIG);
const DESHACER = await leerSiExiste(RUTA_DESHACER);
const MIG_PASO1 = await leer('supabase/migrations/20261227100000_inv13_recetas_servidor.sql');
const DESHACER_PASO1 = await leer('supabase/production-migrations/inventario-fase4/R13_deshacer_inv13_recetas_servidor.sql');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle && !ok ? ' — ' + detalle : ''}`);
}
const md5 = (t) => createHash('md5').update(t).digest('hex');
const n6 = (x) => Number(Number(x).toFixed(6));

// Sentencia «create … function» completa de la última definición en un archivo, y su cuerpo.
function definicion(texto, nombre) {
  const re = new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+${nombre.replace('.', '\\.')}\\s*\\(`, 'gi');
  let m, ini = -1;
  while ((m = re.exec(texto))) ini = m.index;
  if (ini < 0) throw new Error('no encontrada: ' + nombre);
  const mm = /\bas\s+(\$[a-zA-Z_]*\$)/i.exec(texto.slice(ini));
  const a = ini + mm.index + mm[0].length;
  const b = texto.indexOf(mm[1], a);
  const fin = texto.indexOf(';', b + mm[1].length);
  return { sentencia: texto.slice(ini, fin + 1), cuerpo: texto.slice(a, b) };
}
// Las funciones de venta de hoy. La huella es md5(prosrc) en QA y en producción (24/12/2026).
const ORIGEN = [
  ['public.registrar_venta_stock', 'supabase/migrations/20261218210000_espacios_locales_ventas_reversos.sql', '38c87c6bac903cc8372085964cdf780f'],
  ['public.registrar_venta_stock_pm09', 'supabase/migrations/20261001230000_abc_f5_pm09_security_hardening.sql', null],
  ['private.abc_stock_consumir_linea', 'supabase/migrations/20261218210000_espacios_locales_ventas_reversos.sql', 'd961875b416ae6ee51781ee6e948a3cf'],
  ['private.abc_stock_reservar_linea', 'supabase/migrations/20261010150000_abc_d09_d11_stock_order_integration.sql', '34ea0aa88eb1f9e0bd293a4210a90404'],
  ['private.abc_stock_revertir_linea', 'supabase/migrations/20261218210000_espacios_locales_ventas_reversos.sql', 'ba97f14db58a59076ae087c9ad261e3d'],
  ['private.abc_stock_registrar_merma_linea', 'supabase/migrations/20261010150000_abc_d09_d11_stock_order_integration.sql', 'a97bdc295ab93664384c552901b50939'],
  ['private.abc_stock_sync_pedido_linea', 'supabase/migrations/20261010150000_abc_d09_d11_stock_order_integration.sql', '1d8c10e82104c9acab9ecf2c19c9d4c4'],
  ['private.abc_stock_pedido_linea_trigger', 'supabase/migrations/20261010150000_abc_d09_d11_stock_order_integration.sql', null],
  ['public.inv17_resumen_consumo', 'supabase/migrations/20261223150000_inv17_resumen_consumo.sql', null],
];
const FUNCIONES = [];
for (const [nombre, archivo, huella] of ORIGEN) {
  const d = definicion(await leer(archivo), nombre);
  if (huella) check(`0. ${nombre} del repositorio es la de QA y producción`, md5(d.cuerpo) === huella, md5(d.cuerpo));
  FUNCIONES.push(d.sentencia);
}
const HUELLA_GUARDAR_PASO1 = '6ee514746e605fdf9f00a77f7c592977';
check('0. inv13_guardar_receta del paso 1 es la de QA',
  md5(definicion(MIG_PASO1, 'public.inv13_guardar_receta').cuerpo) === HUELLA_GUARDAR_PASO1);

async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
const PROP = '11111111-1111-4111-8111-111111111111', ENC = '22222222-2222-4222-8222-222222222222',
  CAJ = '33333333-3333-4333-8333-333333333333', OTRO = '44444444-4444-4444-8444-444444444444';
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CB1 = uuid(901), CM1 = uuid(902), CB2 = uuid(903), PB1 = uuid(911), PM1 = uuid(912), PB2 = uuid(913);
const TIPOS = `'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE','DEVOLUCION_PROVEEDOR',
  'INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL','CONSUMO_INTERNO','AJUSTE_ENTRE_PRODUCTOS','FUSION_PRODUCTOS'`;
const andamioSql = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  grant usage on schema private, auth to authenticated, anon;
  create table auth.users (id uuid primary key);
  insert into auth.users values ('${PROP}'), ('${ENC}'), ('${CAJ}'), ('${OTRO}');
  create table public.sim_usuario (uid uuid);
  insert into public.sim_usuario values (null);
  grant select on public.sim_usuario to authenticated, anon;
  create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim_usuario $$;
  create table public.sim_miembro (uid uuid, empresa text, local text, rol text);
  create function private.la_tiene_local(p_empresa text, p_local text) returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.empresa = p_empresa and m.local = p_local) $$;
  create function private.la_tiene_empresa(p_empresa text) returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.empresa = p_empresa) $$;
  create function private.la_rol() returns text language sql stable security definer as $$
    select m.rol from public.sim_miembro m where m.uid = auth.uid() limit 1 $$;
  create function private.la_usuario_activo() returns boolean language sql stable as $$ select auth.uid() is not null $$;
  create function private.pm07_puede_gestionar_stock() returns boolean language sql stable security definer as $$
    select coalesce(private.la_rol(), '') in ('Propietario','Encargado') $$;
  create function private.pm07_puede_vender() returns boolean language sql stable security definer as $$
    select coalesce(private.la_rol(), '') in ('Propietario','Encargado','Cajero/a') $$;
  create function private.pm09_bloquear_operation_id_stock(p text) returns text language sql as $$ select p $$;
  create function private.pm07_validar_cantidad(p_cantidad numeric, p_fraccionable boolean, p_precision smallint) returns numeric
  language plpgsql immutable set search_path to '' as $f$
  declare v numeric;
  begin
    if p_cantidad is null or p_cantidad::text in ('NaN','Infinity','-Infinity') then raise exception 'cantidad_invalida'; end if;
    v := round(p_cantidad,greatest(0,least(6,coalesce(p_precision,0))));
    if v <= 0 then raise exception 'cantidad_invalida'; end if;
    if not coalesce(p_fraccionable,false) and v <> trunc(v) then raise exception 'unidad_indivisible'; end if;
    if p_cantidad <> v then raise exception 'precision_cantidad_excedida'; end if;
    return v;
  end; $f$;
  create function private.pm12_registrar_venta_espacial(text, text, text, text, numeric, numeric, numeric, bigint, jsonb) returns jsonb
    language sql as $$ select jsonb_build_object('activo', false) $$;
  create function private.pm12_revertir_venta_espacial(text, text, text default null) returns jsonb
    language sql as $$ select jsonb_build_object('activo', false) $$;
  revoke execute on all functions in schema private from public;
  grant execute on function private.la_tiene_local(text, text), private.la_tiene_empresa(text), private.la_rol(),
    private.la_usuario_activo() to authenticated;
  insert into public.sim_miembro values ('${PROP}','E1','L1','Propietario'), ('${PROP}','E1','L2','Propietario'),
    ('${ENC}','E1','L1','Encargado'), ('${CAJ}','E1','L1','Cajero/a'), ('${CAJ}','E1','L2','Cajero/a'), ('${OTRO}','E1','L3','Encargado');
  create table public.stock_espacio_activacion (empresa_id text, local_id text, estado text);
  insert into public.stock_espacio_activacion values ('E1','L2','ACTIVO');
  create table public.stock_ubicacion (
    empresa_id text not null, local_id text not null, producto_id text not null,
    almacen numeric(18,6) not null default 0 check (almacen >= 0), piso numeric(18,6) not null default 0 check (piso >= 0),
    minimo numeric(18,6) not null default 0, fraccionable boolean not null default false,
    precision_cantidad smallint not null default 0 check (precision_cantidad between 0 and 6),
    updated_at timestamptz not null default now(), local_operable boolean not null default true, unidad text not null default 'unidad',
    primary key (empresa_id, local_id, producto_id));
  create table public.stock_operaciones (operation_id text primary key, tipo text not null check (tipo in (${TIPOS})),
    empresa_id text not null, local_id text not null, producto_id text not null, payload jsonb not null,
    actor_user_id uuid not null references auth.users(id), ref_operation_id text, created_at timestamptz not null default now());
  create table public.movimientos_stock (id bigint generated always as identity primary key,
    operation_id text not null references public.stock_operaciones(operation_id), tipo text not null check (tipo in (${TIPOS})),
    empresa_id text not null, local_id text not null, producto_id text not null,
    delta_almacen numeric(18,6) not null, delta_piso numeric(18,6) not null, delta_total numeric(18,6) not null,
    cantidad numeric(18,6) not null check (cantidad > 0), movimiento_original_id bigint references public.movimientos_stock(id),
    datos jsonb not null default '{}'::jsonb, actor_user_id uuid not null references auth.users(id), created_at timestamptz not null default now(),
    constraint pm07_delta_total_consistente check (round(delta_total, 6) = round(delta_almacen + delta_piso, 6)));
  create table public.cuentas_comerciales (empresa_id text, local_id text, id uuid, modalidad text, primary key (empresa_id, local_id, id));
  create table public.pedidos_tpv (empresa_id text, local_id text, id uuid, cuenta_id uuid, primary key (empresa_id, local_id, id));
  create table public.pedido_lineas (
    id uuid not null, empresa_id text not null, local_id text not null, pedido_id uuid not null, producto_id text not null,
    cantidad numeric(24,8) not null, unidad text not null default 'unidad', estado text not null, version bigint not null default 1,
    entidad_fiscal_id uuid, currency_code text not null default 'EUR', precio_unitario numeric(24,8), descuento_total numeric(24,8),
    base numeric(24,8), impuestos numeric(24,8), total numeric(24,8), snapshot_comercial jsonb not null default '{}'::jsonb,
    snapshot_calculo jsonb not null default '{}'::jsonb, created_by uuid not null, created_at timestamptz not null default now(),
    created_operating_day date not null, nota text not null default '', primary key (empresa_id, local_id, id));
  create table public.abc_stock_lineas (
    empresa_id text not null, local_id text not null, linea_id uuid not null, pedido_id uuid not null, producto_id text not null,
    modalidad text not null, cantidad numeric not null check (cantidad > 0), estado text not null, consume_operation_id text,
    revert_operation_id text, merma_operation_id text, motivo text, version bigint not null default 1 check (version >= 1),
    created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
    primary key (empresa_id, local_id, linea_id),
    constraint abc_stock_linea_estado check (estado in ('RESERVADA','CONSUMIDA','REVERTIDA','MERMA','CANCELADA')),
    constraint abc_stock_linea_linea_fk foreign key (empresa_id, local_id, linea_id) references public.pedido_lineas(empresa_id, local_id, id),
    constraint abc_stock_linea_pedido_fk foreign key (empresa_id, local_id, pedido_id) references public.pedidos_tpv(empresa_id, local_id, id));
  insert into public.cuentas_comerciales values ('E1','L1','${CB1}','BARRA'), ('E1','L1','${CM1}','MESA'), ('E1','L2','${CB2}','BARRA');
  insert into public.pedidos_tpv values ('E1','L1','${PB1}','${CB1}'), ('E1','L1','${PM1}','${CM1}'), ('E1','L2','${PB2}','${CB2}');
`;
const triggerSql = `create trigger abc_stock_pedido_linea_sync after insert or update of estado on public.pedido_lineas
  for each row execute function private.abc_stock_pedido_linea_trigger();`;

async function montar() {
  const db = new PGlite();
  const a = await exec(db, andamioSql);
  if (!a.ok) return { db, error: 'andamio: ' + a.error };
  for (const f of FUNCIONES) {
    const r = await exec(db, f);
    if (!r.ok) return { db, error: 'función: ' + r.error + ' :: ' + f.slice(0, 80) };
  }
  const t = await exec(db, triggerSql);
  if (!t.ok) return { db, error: 'disparador: ' + t.error };
  return { db };
}

// ── Base principal ────────────────────────────────────────────────────────────────────────────────
const { db, error: errorMontaje } = await montar();
check('andamio con las funciones de venta reales', !errorMontaje, errorMontaje);
const p1 = await exec(db, MIG_PASO1);
check('paso 1 instalado', p1.ok, p1.error);
const stockInicial = [
  ['L1', 'PAN', 10, 5, false, 0], ['L1', 'JAMON', 2, 0, true, 3], ['L1', 'ACEITE', 3, 0, true, 3], ['L1', 'CAFE', 2, 0, true, 3],
  ['L1', 'LECHE', 6, 0, true, 3], ['L1', 'ZUMO', 0, 0, true, 3], ['L1', 'HUEVO', 12, 0, false, 0], ['L1', 'BOC', 3, 0, false, 0],
  ['L1', 'REFRESCO', 2, 0, false, 0], ['L2', 'BOC', 5, 0, false, 0], ['L2', 'PAN', 10, 0, false, 0],
];
for (const [local, p, a, pi, f, pr] of stockInicial) {
  await db.query(`insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso, fraccionable, precision_cantidad)
    values ('E1',$1,$2,$3,$4,$5,$6)`, [local, p, a, pi, f, pr]);
}

async function como(dbx, uid, sql, params = [], rol = 'authenticated') {
  await dbx.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await dbx.exec(`begin; set local role ${rol};`);
    const r = await dbx.query(sql, params);
    await dbx.exec('commit');
    return { ok: true, r: r.rows[0] ? Object.values(r.rows[0])[0] : null, rows: r.rows };
  } catch (e) {
    try { await dbx.exec('rollback'); } catch (e2) {}
    return { ok: false, error: String(e.message || e), detail: e.detail || null };
  }
}
const guardar = (uid, producto, modo, rendimiento, componentes, local = 'L1') =>
  como(db, uid, 'select public.inv13_guardar_receta($1,$2,$3,$4,$5,$6::jsonb,$7) r',
    ['E1', local, producto, modo, rendimiento, JSON.stringify(componentes), 'F-' + producto]);
const interruptor = (activo, local = 'L1') => como(db, PROP, 'select public.inv13_activar_recetas($1,$2,$3) r', ['E1', local, activo]);
let nLinea = 0;
async function vender(producto, cantidad, { pedido = PB1, local = 'L1', estado = 'CONFIRMADA' } = {}) {
  const id = uuid(++nLinea);
  await db.exec(`update public.sim_usuario set uid = '${CAJ}'`);
  try {
    await db.query(`insert into public.pedido_lineas (id, empresa_id, local_id, pedido_id, producto_id, cantidad, estado,
      precio_unitario, base, impuestos, total, created_by, created_operating_day)
      values ($1,'E1',$2,$3,$4,$5,$6,4.5,4.5,0.45,4.95,$7,'2026-12-24')`, [id, local, pedido, producto, cantidad, estado, CAJ]);
    return { ok: true, id };
  } catch (e) { return { ok: false, id, error: String(e.message || e) }; }
}
async function pasar(id, estado, local = 'L1') {
  await db.exec(`update public.sim_usuario set uid = '${CAJ}'`);
  try { await db.query('update public.pedido_lineas set estado = $3 where empresa_id = $1 and local_id = $2 and id = $4', ['E1', local, estado, id]); return { ok: true }; }
  catch (e) { return { ok: false, error: String(e.message || e) }; }
}
const stock = async (p, local = 'L1') => {
  const f = (await db.query(`select almacen::float a, piso::float p from public.stock_ubicacion where empresa_id='E1' and local_id=$1 and producto_id=$2`, [local, p])).rows[0];
  return f ? { a: n6(f.a), p: n6(f.p), t: n6(f.a + f.p) } : null;
};
const op = async (id) => (await db.query('select * from public.stock_operaciones where operation_id = $1', [id])).rows[0] || null;
const movs = async (opId) => (await db.query(`select id::int, tipo, producto_id, delta_almacen::float da, delta_piso::float dp, delta_total::float dt,
  cantidad::float c, movimiento_original_id::int orig, datos from public.movimientos_stock where operation_id = $1 order by producto_id, id`, [opId])).rows;
const lineaStock = async (id) => (await db.query('select * from public.abc_stock_lineas where linea_id = $1', [id])).rows[0] || null;
const faltantes = async (opId) => {
  try {
    return (await db.query(`select producto_id, plato_id, cantidad::float c, causa, estado, anulado_operation_id
      from public.inv13_faltantes where operation_id = $1 order by producto_id`, [opId])).rows;
  } catch { return null; }
};
const consumo = (id) => 'abc.stock.consume.' + id;

// 1. Comprobación previa y «deshacer»
const d0 = await exec(db, DESHACER || 'select 1/0');
check('1a. el «deshacer» se niega si el paso 3 no está instalado', !d0.ok && /INV13B_DESHACER:no_instalada/.test(d0.error), d0.error);

// Recetas (paso 1) con el interruptor apagado
let r = await guardar(ENC, 'BOC', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 1 }, { productoId: 'JAMON', cantidad: 0.08 }, { productoId: 'TOMATE', cantidad: 0.05 }]);
check('receta del bocadillo guardada', r.ok && r.r.version === 1, r.error);
r = await guardar(ENC, 'DESAYUNO', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 1 }, { productoId: 'ACEITE', cantidad: 0.01 },
  { productoId: 'CAFE', cantidad: 0.007 }, { productoId: 'LECHE', cantidad: 0.2 }, { productoId: 'ZUMO', cantidad: 0.25 }]);
check('receta del desayuno guardada', r.ok, r.error);
r = await guardar(ENC, 'HUEVOS', 'AL_MOMENTO', 1, [{ productoId: 'HUEVO', cantidad: 2 }, { productoId: 'ACEITE', cantidad: 0.02 }]);
check('receta de huevos fritos guardada', r.ok, r.error);
r = await guardar(PROP, 'BOC', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 1 }], 'L2');
check('receta del bocadillo en el local con espacios guardada', r.ok, r.error);

// 2. Interruptor apagado (todavía sin el paso 3): baja el propio producto
let v = await vender('BOC', 1);
check('2a. con el interruptor apagado baja el bocadillo, como hoy', v.ok && (await stock('BOC')).t === 2 && (await stock('PAN')).t === 15
  && (await op(consumo(v.id)))?.tipo === 'VENTA', v.error || JSON.stringify([await stock('BOC'), await stock('PAN')]));

// Se aplica el paso 3
const m1 = await exec(db, MIG);
check('1b. se aplica la migración del paso 3', MIG !== '' && m1.ok, m1.error || 'falta ' + RUTA_MIG);
const m2 = await exec(db, MIG || 'select 1/0');
check('1c. no se aplica dos veces', !m2.ok && /INV13B_PREFLIGHT:ya_aplicada/.test(m2.error), m2.error);
v = await vender('BOC', 1);
check('2b. con el paso 3 y el interruptor apagado, sigue bajando el bocadillo', v.ok && (await stock('BOC')).t === 1 && (await stock('PAN')).t === 15,
  v.error || JSON.stringify([await stock('BOC'), await stock('PAN')]));
await db.query("update public.stock_ubicacion set almacen = 3 where empresa_id='E1' and local_id='L1' and producto_id='BOC'");

// 3. Interruptor encendido
r = await interruptor(true);
check('3a. el Propietario enciende las recetas en el local', r.ok, r.error);
const vB = await vender('BOC', 2);
const opB = await op(consumo(vB.id));
const movB = await movs(consumo(vB.id));
check('3b. al vender 2 bocadillos no baja el bocadillo', vB.ok && (await stock('BOC')).t === 3, vB.error || JSON.stringify(await stock('BOC')));
check('3c. bajan 2 panes, primero del piso', JSON.stringify(await stock('PAN')) === JSON.stringify({ a: 10, p: 3, t: 13 }), JSON.stringify(await stock('PAN')));
check('3d. baja el jamón 2 × 0,08', (await stock('JAMON')).t === 1.84, JSON.stringify(await stock('JAMON')));
check('3e. la operación es un consumo del bocadillo con origen «receta»', opB?.tipo === 'CONSUMO_INTERNO' && opB.producto_id === 'BOC'
  && opB.payload?.origen === 'INV13_RECETA' && opB.payload?.linea_id === vB.id, JSON.stringify(opB));
check('3f. la operación guarda la copia de la receta usada', opB?.payload?.receta?.version === 1 && Number(opB.payload.receta.rendimiento) === 1
  && JSON.stringify((opB.payload.receta.componentes || []).map((c) => [c.productoId, Number(c.cantidad)])) === JSON.stringify([['PAN', 1], ['JAMON', 0.08], ['TOMATE', 0.05]]),
  JSON.stringify(opB?.payload?.receta));
const consumoTomate = (opB?.payload?.consumo || []).find((c) => c.productoId === 'TOMATE');
check('3g. la copia dice qué se necesitaba, qué se tomó y qué faltó', consumoTomate && n6(consumoTomate.necesario) === 0.1
  && n6(consumoTomate.tomado) === 0 && n6(consumoTomate.faltante) === 0.1, JSON.stringify(opB?.payload?.consumo));
check('3h. un movimiento por ingrediente tomado, como consumo', movB.length === 2 && movB.every((m) => m.tipo === 'CONSUMO_INTERNO')
  && movB.map((m) => `${m.producto_id}:${n6(m.dt)}:${n6(m.c)}`).join(',') === 'JAMON:-0.16:0.16,PAN:-2:2'
  && movB.find((m) => m.producto_id === 'PAN').dp === -2, JSON.stringify(movB));
const clavesProhibidas = ['linea_id', 'lineaId', 'pedido_id', 'pedidoId', 'cuenta_id', 'cuentaId', 'ventaId', 'ingresoUnitario'];
check('3i. los movimientos no llevan datos que la pantalla tome como venta o ticket',
  movB.length > 0 && movB.every((m) => clavesProhibidas.every((k) => !(k in m.datos))), JSON.stringify(movB.map((m) => m.datos)));
check('3j. los movimientos dicen de qué plato y línea vienen', movB.length > 0 && movB.every((m) => m.datos.origen === 'INV13_RECETA'
  && m.datos.motivo === 'RECETA_AL_VENDER' && m.datos.platoId === 'BOC' && m.datos.recetaLineaId === vB.id && m.datos.fechaOperacion === '2026-12-24'),
  JSON.stringify(movB.map((m) => m.datos)));
let fB = await faltantes(consumo(vB.id));
check('3k. el tomate, que el local no lleva, queda como faltante', JSON.stringify(fB) === JSON.stringify([
  { producto_id: 'TOMATE', plato_id: 'BOC', c: 0.1, causa: 'SIN_CONFIGURAR', estado: 'PENDIENTE', anulado_operation_id: null }]), JSON.stringify(fB));
check('3l. la línea queda consumida con su operación', (await lineaStock(vB.id))?.estado === 'CONSUMIDA'
  && (await lineaStock(vB.id))?.consume_operation_id === consumo(vB.id), JSON.stringify(await lineaStock(vB.id)));

// 5. Preparar y servir no vuelve a descontar
const prep = await pasar(vB.id, 'EN_PREPARACION');
const serv = await pasar(vB.id, 'SERVIDA');
check('5a. pasar a preparación y a servido no vuelve a descontar', prep.ok && serv.ok && (await stock('PAN')).t === 13
  && (await stock('JAMON')).t === 1.84 && (await movs(consumo(vB.id))).length === 2,
  prep.error || serv.error || JSON.stringify([await stock('PAN'), await stock('JAMON')]));

// 4. Nunca se impide cobrar
await db.query("update public.stock_ubicacion set almacen = 1, piso = 1 where empresa_id='E1' and local_id='L1' and producto_id='PAN'");
const vC = await vender('BOC', 3);
check('4a. con 2 panes se venden 3 bocadillos: se cobra igual', vC.ok, vC.error);
check('4b. el pan baja hasta cero, sin negativos', JSON.stringify(await stock('PAN')) === JSON.stringify({ a: 0, p: 0, t: 0 }), JSON.stringify(await stock('PAN')));
const movC = await movs(consumo(vC.id));
check('4c. se toma lo que había: 1 del piso y 1 del almacén', movC.find((m) => m.producto_id === 'PAN')?.dp === -1
  && movC.find((m) => m.producto_id === 'PAN')?.da === -1 && n6(movC.find((m) => m.producto_id === 'JAMON')?.c) === 0.24, JSON.stringify(movC));
check('4d. el pan que faltó y el tomate quedan como faltantes', JSON.stringify((await faltantes(consumo(vC.id)) || []).map((f) => [f.producto_id, n6(f.c), f.causa]))
  === JSON.stringify([['PAN', 1, 'SIN_STOCK'], ['TOMATE', 0.15, 'SIN_CONFIGURAR']]), JSON.stringify(await faltantes(consumo(vC.id))));
v = await vender('REFRESCO', 3);
check('4e. un producto sin receta sigue como hoy: sin stock suficiente no se vende', !v.ok && /stock_insuficiente/.test(v.error), v.error);
v = await vender('REFRESCO', 1);
check('4f. un producto sin receta baja él mismo, como venta', v.ok && (await stock('REFRESCO')).t === 1 && (await op(consumo(v.id)))?.tipo === 'VENTA', v.error);

// 6. Anular antes de preparar
await db.query("update public.stock_ubicacion set almacen = 5, piso = 0 where empresa_id='E1' and local_id='L1' and producto_id='PAN'");
const vD = await vender('BOC', 1);
check('6a. venta de un bocadillo', vD.ok && (await stock('PAN')).t === 4 && (await stock('JAMON')).t === 1.52, vD.error);
const movD = await movs(consumo(vD.id));
let p = await pasar(vD.id, 'CANCELADA');
check('6b. anular antes de preparar devuelve el pan y el jamón', p.ok && JSON.stringify(await stock('PAN')) === JSON.stringify({ a: 5, p: 0, t: 5 })
  && (await stock('JAMON')).t === 1.6, p.error || JSON.stringify([await stock('PAN'), await stock('JAMON')]));
const opRevD = await op('abc.stock.revert.' + vD.id);
const movRevD = await movs('abc.stock.revert.' + vD.id);
check('6c. queda una anulación del bocadillo ligada a la venta', opRevD?.tipo === 'REVERSO' && opRevD.producto_id === 'BOC'
  && opRevD.ref_operation_id === consumo(vD.id), JSON.stringify(opRevD));
check('6d. cada ingrediente vuelve con un movimiento ligado al original', movRevD.length === 2 && movRevD.every((m) => m.tipo === 'REVERSO'
  && movD.some((o) => o.id === m.orig && o.producto_id === m.producto_id && n6(o.dt) === -n6(m.dt))), JSON.stringify(movRevD));
check('6e. la anulación tampoco lleva datos de ticket', movRevD.length > 0 && movRevD.every((m) => clavesProhibidas.every((k) => !(k in m.datos))
  && m.datos.origen === 'INV13_RECETA'), JSON.stringify(movRevD.map((m) => m.datos)));
const fD = await faltantes(consumo(vD.id));
check('6f. el faltante de esa venta queda anulado', fD?.length === 1 && fD[0].estado === 'ANULADO' && fD[0].anulado_operation_id === 'abc.stock.revert.' + vD.id, JSON.stringify(fD));
check('6g. la línea queda revertida', (await lineaStock(vD.id))?.estado === 'REVERTIDA', JSON.stringify(await lineaStock(vD.id)));
await db.query("select private.abc_stock_revertir_linea(l, 'OTRA_VEZ') from public.pedido_lineas l where l.id = $1", [vD.id]).catch(() => {});
check('6h. anular otra vez no devuelve nada más', (await stock('PAN')).t === 5 && (await movs('abc.stock.revert.' + vD.id)).length === 2,
  JSON.stringify(await stock('PAN')));

// 7. Receta cambiada entre la venta y la anulación
const vE = await vender('BOC', 1);
r = await guardar(ENC, 'BOC', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 2 }, { productoId: 'JAMON', cantidad: 0.1 }, { productoId: 'TOMATE', cantidad: 0.05 }]);
check('7a. se cambia la receta después de vender (versión 2)', vE.ok && r.ok && r.r.version === 2, vE.error || r.error);
p = await pasar(vE.id, 'CANCELADA');
check('7b. anular devuelve lo de la venta (1 pan y 0,08 de jamón), no lo de la receta nueva',
  p.ok && (await stock('PAN')).t === 5 && (await stock('JAMON')).t === 1.6, p.error || JSON.stringify([await stock('PAN'), await stock('JAMON')]));
check('7c. la copia de esa venta sigue siendo la versión 1', (await op(consumo(vE.id)))?.payload?.receta?.version === 1);
const vF = await vender('BOC', 1);
check('7d. la venta siguiente usa la receta nueva', vF.ok && (await stock('PAN')).t === 3 && (await stock('JAMON')).t === 1.5
  && (await op(consumo(vF.id)))?.payload?.receta?.version === 2, vF.error || JSON.stringify(await stock('PAN')));
r = await guardar(ENC, 'BOC', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 1 }, { productoId: 'JAMON', cantidad: 0.08 }, { productoId: 'TOMATE', cantidad: 0.05 }]);

// 9. Interruptor apagado después de vender
const vG = await vender('BOC', 1);
await interruptor(false);
p = await pasar(vG.id, 'CANCELADA');
check('9a. con el interruptor ya apagado, anular devuelve los ingredientes de esa venta', vG.ok && p.ok && (await stock('PAN')).t === 3
  && (await stock('JAMON')).t === 1.5 && (await stock('BOC')).t === 3, p.error || JSON.stringify([await stock('PAN'), await stock('BOC')]));
const vH = await vender('BOC', 1, { pedido: PM1 });
check('9b. en mesa con el interruptor apagado se reserva el bocadillo, como hoy', vH.ok && (await lineaStock(vH.id))?.estado === 'RESERVADA', vH.error);
await interruptor(true);
p = await pasar(vH.id, 'EN_PREPARACION');
check('9c. si se enciende antes de preparar, al preparar bajan los ingredientes y la reserva se libera',
  p.ok && (await stock('BOC')).t === 3 && (await stock('PAN')).t === 2 && (await lineaStock(vH.id))?.estado === 'CONSUMIDA'
  && (await op(consumo(vH.id)))?.tipo === 'CONSUMO_INTERNO', p.error || JSON.stringify([await stock('BOC'), await stock('PAN'), await lineaStock(vH.id)]));
await db.query("update public.stock_ubicacion set almacen = 3 where empresa_id='E1' and local_id='L1' and producto_id='PAN'");
await db.query("update public.stock_ubicacion set almacen = 1.5 where empresa_id='E1' and local_id='L1' and producto_id='JAMON'");

// 8. Mesa
await db.query("update public.stock_ubicacion set almacen = 0 where empresa_id='E1' and local_id='L1' and producto_id='BOC'");
const vI = await vender('BOC', 1, { pedido: PM1 });
check('8a. en mesa, con el bocadillo a cero, se confirma sin reservar ni bloquear', vI.ok && (await lineaStock(vI.id)) === null
  && (await stock('PAN')).t === 3, vI.error || JSON.stringify(await lineaStock(vI.id)));
p = await pasar(vI.id, 'EN_PREPARACION');
check('8b. al empezar a preparar bajan los ingredientes', p.ok && (await stock('PAN')).t === 2 && (await stock('JAMON')).t === 1.42
  && (await lineaStock(vI.id))?.estado === 'CONSUMIDA', p.error || JSON.stringify(await stock('PAN')));
p = await pasar(vI.id, 'CANCELADA');
const opMermaI = await op('abc.stock.merma.' + vI.id);
const movMermaI = await movs('abc.stock.merma.' + vI.id);
check('8c. cancelar después de preparar no devuelve stock', p.ok && (await stock('PAN')).t === 2 && (await stock('JAMON')).t === 1.42, p.error);
check('8d. queda una merma del bocadillo ligada a la venta', opMermaI?.tipo === 'MERMA_COMANDA' && opMermaI.producto_id === 'BOC'
  && opMermaI.ref_operation_id === consumo(vI.id) && (await lineaStock(vI.id))?.estado === 'MERMA', JSON.stringify(opMermaI));
check('8e. cada ingrediente tomado se apunta como merma', movMermaI.map((m) => `${m.tipo}:${m.producto_id}:${n6(m.c)}:${m.dt}`).join(',')
  === 'MERMA_COMANDA:JAMON:0.08:0,MERMA_COMANDA:PAN:1:0' && movMermaI.every((m) => clavesProhibidas.every((k) => !(k in m.datos))),
  JSON.stringify(movMermaI));
check('8f. el faltante de esa venta sigue pendiente', (await faltantes(consumo(vI.id)))?.[0]?.estado === 'PENDIENTE');
const vJ = await vender('BOC', 1, { pedido: PM1 });
p = await pasar(vJ.id, 'CANCELADA');
check('8h. en mesa, cancelar antes de preparar no toca el stock ni deja rastro', vJ.ok && p.ok && (await stock('PAN')).t === 2
  && (await lineaStock(vJ.id)) === null && (await op(consumo(vJ.id))) === null, p.error || JSON.stringify(await lineaStock(vJ.id)));
v = await vender('REFRESCO', 5, { pedido: PM1 });
check('8g. en mesa, un producto sin receta sigue reservando como hoy', !v.ok && /stock_reserva_insuficiente/.test(v.error), v.error);

// 10. Local con stock por espacios
await db.query(`insert into public.inv13_recetas_local (empresa_id, local_id, activo, actualizado_por) values ('E1','L2',true,'${PROP}')`);
v = await vender('BOC', 1, { pedido: PB2, local: 'L2' });
check('10a. en un local con stock por espacios baja el bocadillo, como hoy', v.ok && (await stock('BOC', 'L2')).t === 4
  && (await stock('PAN', 'L2')).t === 10 && (await op(consumo(v.id)))?.tipo === 'VENTA', v.error || JSON.stringify(await stock('BOC', 'L2')));

// 11. Desayuno (S07)
const vK = await vender('DESAYUNO', 1);
check('11a. el desayuno baja pan, aceite, café y leche', vK.ok && (await stock('PAN')).t === 1 && (await stock('ACEITE')).t === 2.99
  && (await stock('CAFE')).t === 1.993 && (await stock('LECHE')).t === 5.8, vK.error || JSON.stringify([await stock('PAN'), await stock('CAFE')]));
check('11b. cuatro movimientos y el zumo, a cero, como faltante', (await movs(consumo(vK.id))).length === 4
  && JSON.stringify((await faltantes(consumo(vK.id)) || []).map((f) => [f.producto_id, n6(f.c), f.causa])) === JSON.stringify([['ZUMO', 0.25, 'SIN_STOCK']]),
  JSON.stringify(await faltantes(consumo(vK.id))));

// 12. Decimales
r = await guardar(ENC, 'TORTILLA', 'AL_MOMENTO', 8, [{ productoId: 'HUEVO', cantidad: 6 }]);
check('12a. «al momento» con 0,75 huevos por venta: no se guarda', !r.ok && /cantidad_indivisible/.test(r.error) && r.detail === 'HUEVO', r.error + ' ' + r.detail);
r = await guardar(ENC, 'PINCHO', 'AL_MOMENTO', 1, [{ productoId: 'JAMON', cantidad: 0.0125 }]);
check('12b. jamón con 3 decimales: 0,0125 por venta no se guarda', !r.ok && /cantidad_indivisible/.test(r.error) && r.detail === 'JAMON', r.error);
r = await guardar(ENC, 'TORTILLA', 'FABRICADO', 8, [{ productoId: 'HUEVO', cantidad: 6 }]);
check('12c. la misma receta «se fabrica antes» sí se guarda', r.ok, r.error);
r = await guardar(ENC, 'ENSALADA', 'AL_MOMENTO', 3, [{ productoId: 'TOMATE', cantidad: 1 }]);
check('12d. un ingrediente que el local no lleva no se comprueba', r.ok, r.error);
await db.query(`insert into public.inv13_recetas (empresa_id, local_id, producto_id, modo, rendimiento, componentes, actualizado_por)
  values ('E1','L1','MEDIO','AL_MOMENTO',2,'[{"productoId":"HUEVO","cantidad":1}]'::jsonb,'${PROP}')`);
const vL = await vender('MEDIO', 1);
const huevoL = ((await op(consumo(vL.id)))?.payload?.consumo || []).find((c) => c.productoId === 'HUEVO');
check('12e. una receta antigua con medio huevo por venta baja un huevo entero', vL.ok && (await stock('HUEVO')).t === 11
  && n6(huevoL?.necesarioExacto) === 0.5 && n6(huevoL?.necesario) === 1, vL.error || JSON.stringify(huevoL));
const vM = await vender('HUEVOS', 0.25);
check('12f. un cuarto de ración: medio huevo se redondea a uno y el aceite baja 0,005', vM.ok && (await stock('HUEVO')).t === 10
  && (await stock('ACEITE')).t === 2.985, vM.error || JSON.stringify([await stock('HUEVO'), await stock('ACEITE')]));

// 13. Resumen de consumo (INV-17)
const resumen = async () => {
  const x = await como(db, ENC, 'select public.inv17_resumen_consumo($1,$2,30) r', ['E1', 'L1']);
  return x.ok ? n6(x.r?.productos?.JAMON?.unidades || 0) : 'error: ' + x.error;
};
const j1 = await resumen();
const vN = await vender('BOC', 1);
const j2 = await resumen();
await pasar(vN.id, 'CANCELADA');
const j3 = await resumen();
check('13a. el resumen de consumo cuenta el jamón de la venta y descuenta la anulación', typeof j1 === 'number' && n6(j2 - j1) === 0.08 && j3 === j1,
  JSON.stringify([j1, j2, j3]));

// 16. Dos ventas seguidas del último pan
await db.query("update public.stock_ubicacion set almacen = 1, piso = 0 where empresa_id='E1' and local_id='L1' and producto_id='PAN'");
const vX1 = await vender('BOC', 1);
const vX2 = await vender('BOC', 1);
check('16a. dos bocadillos con un pan: se cobran los dos, el pan queda a cero y la segunda apunta el pan',
  vX1.ok && vX2.ok && (await stock('PAN')).t === 0 && (await faltantes(consumo(vX1.id)))?.every((f) => f.producto_id !== 'PAN')
  && (await faltantes(consumo(vX2.id)))?.some((f) => f.producto_id === 'PAN' && n6(f.c) === 1), JSON.stringify(await faltantes(consumo(vX2.id))));

// 14. Faltantes: lectura por local y nadie los cambia desde la web
const totalL1 = Number((await db.query("select count(*)::int n from public.inv13_faltantes where local_id = 'L1'").catch(() => ({ rows: [{ n: -1 }] }))).rows[0].n);
r = await como(db, ENC, 'select count(*)::int n from public.inv13_faltantes');
check('14a. el Encargado ve los faltantes de su local', r.ok && r.r === totalL1 && totalL1 > 0, r.error || `${r.r} vs ${totalL1}`);
r = await como(db, OTRO, 'select count(*)::int n from public.inv13_faltantes');
check('14b. quien no tiene el local no los ve', r.ok && r.r === 0, r.error || String(r.r));
r = await como(db, ENC, `insert into public.inv13_faltantes (empresa_id, local_id, producto_id, plato_id, operation_id, cantidad, causa)
  values ('E1','L1','PAN','BOC','x',1,'SIN_STOCK')`);
check('14c. nadie apunta faltantes a mano', !r.ok && /permission denied/i.test(r.error), r.error);
r = await como(db, ENC, "update public.inv13_faltantes set estado = 'ANULADO'");
check('14d. nadie cambia un faltante a mano', !r.ok && /permission denied/i.test(r.error), r.error);
r = await como(db, null, 'select count(*) from public.inv13_faltantes', [], 'anon');
check('14e. anon no los lee', !r.ok && /permission denied/i.test(r.error), r.error);

// 15. Permisos
const privadas = (await db.query(`select p.oid::regprocedure::text f, has_function_privilege('authenticated', p.oid, 'execute') a,
  has_function_privilege('anon', p.oid, 'execute') n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname = 'private' and p.proname like 'inv13%'`)).rows;
check('15a. las funciones nuevas no se pueden llamar desde la web', privadas.length >= 3 && privadas.every((x) => !x.a && !x.n), JSON.stringify(privadas));
const guardarPermisos = (await db.query(`select has_function_privilege('authenticated','public.inv13_guardar_receta(text,text,text,text,numeric,jsonb,text)','execute') a,
  has_function_privilege('anon','public.inv13_guardar_receta(text,text,text,text,numeric,jsonb,text)','execute') n`)).rows[0];
check('15b. guardar recetas sigue igual: authenticated sí, anon no', guardarPermisos.a === true && guardarPermisos.n === false, JSON.stringify(guardarPermisos));

// Estáticas
check('15c. los ingredientes se bloquean con la misma clave que el resto del stock y en orden',
  /pg_advisory_xact_lock\(hashtextextended\(format\('%s:%s:%s'/.test(MIG) && /order by[^;]*producto/i.test(MIG));
check('15d. la comprobación previa fija la huella de las funciones que cambia',
  ['d961875b416ae6ee51781ee6e948a3cf', '34ea0aa88eb1f9e0bd293a4210a90404', 'ba97f14db58a59076ae087c9ad261e3d', 'a97bdc295ab93664384c552901b50939', HUELLA_GUARDAR_PASO1]
    .every((h) => MIG.includes(h)));

// Tiempo, solo informativo (el de verdad se mide en QA)
await db.query("update public.stock_ubicacion set almacen = 1000 where empresa_id='E1' and local_id='L1' and producto_id in ('PAN','JAMON','REFRESCO')");
let t0 = performance.now();
for (let i = 0; i < 30; i++) await vender('REFRESCO', 1);
const tSin = (performance.now() - t0) / 30;
t0 = performance.now();
for (let i = 0; i < 30; i++) await vender('BOC', 1);
const tCon = (performance.now() - t0) / 30;
console.log(`[INFO] PGlite, por línea: producto sin receta ${tSin.toFixed(1)} ms; bocadillo con receta ${tCon.toFixed(1)} ms`);

// 17. «Deshacer»
const dX = await exec(db, DESHACER || 'select 1/0');
check('17a. el «deshacer» se niega si ya hay ventas con receta', !dX.ok && /INV13B_DESHACER:hay_ventas_con_receta/.test(dX.error), dX.error);

const { db: db2, error: e2 } = await montar();
check('17b. segunda base para el «deshacer»', !e2, e2);
let x = await exec(db2, MIG || 'select 1/0');
check('17c. sin el paso 1 la migración se niega', !x.ok && /INV13B_PREFLIGHT:falta_paso1/.test(x.error), x.error);
await exec(db2, MIG_PASO1);
const huellas = async () => (await db2.query(`select p.proname, md5(p.prosrc) h from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where (s.nspname = 'private' and p.proname in ('abc_stock_consumir_linea','abc_stock_reservar_linea','abc_stock_revertir_linea','abc_stock_registrar_merma_linea'))
     or (s.nspname = 'public' and p.proname = 'inv13_guardar_receta') order by 1`)).rows.map((f) => f.proname + ':' + f.h).join(',');
const antes = await huellas();
await exec(db2, definicion(await leer(ORIGEN[3][1]), 'private.abc_stock_reservar_linea').sentencia.replace('begin', 'begin\n  -- cambiada'));
x = await exec(db2, MIG || 'select 1/0');
check('17d. si una función de venta no es la esperada, la migración se niega', !x.ok && /INV13B_PREFLIGHT:funcion_distinta/.test(x.error), x.error);
await exec(db2, definicion(await leer(ORIGEN[3][1]), 'private.abc_stock_reservar_linea').sentencia);
x = await exec(db2, MIG || 'select 1/0');
check('17e. con las funciones esperadas se aplica', x.ok && (await huellas()) !== antes, x.error);
x = await exec(db2, DESHACER_PASO1);
check('17f. el «deshacer» del paso 1 se niega mientras esté el paso 3', !x.ok && /INV13_DESHACER:paso3_instalado/.test(x.error), x.error);
x = await exec(db2, DESHACER || 'select 1/0');
check('17g. sin ventas con receta, el «deshacer» se aplica', x.ok, x.error);
check('17h. las funciones vuelven a ser exactamente las de antes', (await huellas()) === antes, await huellas());
const restos = (await db2.query(`select (to_regclass('public.inv13_faltantes') is null) sin_tabla,
  (select count(*)::int from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'private' and p.proname like 'inv13%') privadas`)).rows[0];
check('17i. no quedan la tabla de faltantes ni las funciones nuevas', restos.sin_tabla === true && restos.privadas === 0, JSON.stringify(restos));
x = await exec(db2, DESHACER_PASO1);
check('17j. después, el «deshacer» del paso 1 funciona como antes', x.ok, x.error);

console.log(fallos === 0 ? 'INV13B_RECETAS_VENTA_PGLITE=PASS' : `INV13B_RECETAS_VENTA_PGLITE=FAIL (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);
