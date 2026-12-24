// Andamio PGlite común de las pruebas de venta con receta (INV-13, fase 4, entrega 4):
//   tests/inventario/inv13b-recetas-venta-pglite-contract.mjs (paso 3)
//   tests/inventario/inv13c-recetas-venta-importe-pglite-contract.mjs (paso 4)
//
// Usa las funciones de venta reales, copiadas de las migraciones del repositorio, con el disparador de las
// líneas del pedido, y comprueba que su huella es la misma que hay hoy en QA y en producción.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

export const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
export const leer = (rel) => readFile(path.join(raiz, rel), 'utf8');
export const leerSiExiste = async (rel) => { try { return await leer(rel); } catch { return ''; } };
export const md5 = (t) => createHash('md5').update(t).digest('hex');
export const n6 = (x) => Number(Number(x).toFixed(6));

// Sentencia «create … function» completa de la última definición en un archivo, y su cuerpo.
export function definicion(texto, nombre) {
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
export const ORIGEN = [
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

// Lee las funciones reales y, para las que tienen huella, avisa con check(nombre, ok, detalle).
export async function cargarFunciones(check) {
  const funciones = [];
  for (const [nombre, archivo, huella] of ORIGEN) {
    const d = definicion(await leer(archivo), nombre);
    if (huella) check(`0. ${nombre} del repositorio es la de QA y producción`, md5(d.cuerpo) === huella, md5(d.cuerpo));
    funciones.push(d.sentencia);
  }
  return funciones;
}

export async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}

export const PROP = '11111111-1111-4111-8111-111111111111', ENC = '22222222-2222-4222-8222-222222222222',
  CAJ = '33333333-3333-4333-8333-333333333333', OTRO = '44444444-4444-4444-8444-444444444444';
export const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const CB1 = uuid(901), CM1 = uuid(902), CB2 = uuid(903), PB1 = uuid(911), PM1 = uuid(912), PB2 = uuid(913);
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

export async function montar(funciones) {
  const db = new PGlite();
  const a = await exec(db, andamioSql);
  if (!a.ok) return { db, error: 'andamio: ' + a.error };
  for (const f of funciones) {
    const r = await exec(db, f);
    if (!r.ok) return { db, error: 'función: ' + r.error + ' :: ' + f.slice(0, 80) };
  }
  const t = await exec(db, triggerSql);
  if (!t.ok) return { db, error: 'disparador: ' + t.error };
  return { db };
}

export const STOCK_INICIAL = [
  ['L1', 'PAN', 10, 5, false, 0], ['L1', 'JAMON', 2, 0, true, 3], ['L1', 'ACEITE', 3, 0, true, 3], ['L1', 'CAFE', 2, 0, true, 3],
  ['L1', 'LECHE', 6, 0, true, 3], ['L1', 'ZUMO', 0, 0, true, 3], ['L1', 'HUEVO', 12, 0, false, 0], ['L1', 'BOC', 3, 0, false, 0],
  ['L1', 'REFRESCO', 2, 0, false, 0], ['L2', 'BOC', 5, 0, false, 0], ['L2', 'PAN', 10, 0, false, 0],
];
export async function sembrarStock(db, filas = STOCK_INICIAL) {
  for (const [local, p, a, pi, f, pr] of filas) {
    await db.query(`insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso, fraccionable, precision_cantidad)
      values ('E1',$1,$2,$3,$4,$5,$6)`, [local, p, a, pi, f, pr]);
  }
}

// Ejecuta como un usuario (rol authenticated por defecto) y devuelve la primera columna de la primera fila.
export async function como(dbx, uid, sql, params = [], rol = 'authenticated') {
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

export const consumo = (id) => 'abc.stock.consume.' + id;

// Utilidades sobre una base ya montada: recetas, interruptor, ventas en el TPV y lecturas.
export function utilidades(db) {
  let nLinea = 0;
  const guardar = (uid, producto, modo, rendimiento, componentes, local = 'L1') =>
    como(db, uid, 'select public.inv13_guardar_receta($1,$2,$3,$4,$5,$6::jsonb,$7) r',
      ['E1', local, producto, modo, rendimiento, JSON.stringify(componentes), 'F-' + producto]);
  const interruptor = (activo, local = 'L1') => como(db, PROP, 'select public.inv13_activar_recetas($1,$2,$3) r', ['E1', local, activo]);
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
  return { guardar, interruptor, vender, pasar, stock, op, movs, lineaStock, faltantes };
}
