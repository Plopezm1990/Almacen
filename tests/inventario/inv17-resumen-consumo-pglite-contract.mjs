/**
 * Contrato PGlite de supabase/migrations/20261223150000_inv17_resumen_consumo.sql
 *
 *   node tests/inventario/inv17-resumen-consumo-pglite-contract.mjs
 *
 * INV-17 (auditoría de Inventario, 22/12/2026): el ABC, la rotación y las sugerencias de compra se
 * calculaban con los últimos 2.000 movimientos descargados; con 150 líneas al día, «12 meses» eran
 * dos semanas. public.inv17_resumen_consumo calcula en el servidor el consumo por producto:
 *   1. Ventas menos sus devoluciones y anulaciones (enlazadas con la venta original).
 *   2. Salidas de uso: salida manual, merma, ingredientes de producción, consumo interno y pérdidas
 *      de recuento. Si se anulan, se restan.
 *   3. No es consumo: recepciones, traslados, devoluciones a proveedor, ajustes entre productos,
 *      saldo inicial, el producto que sale de producción y las sobras de recuento.
 *   4. Solo la ventana pedida (por defecto 365 días) y solo el local pedido.
 *   5. Nunca negativo; primera y última fecha y días con consumo.
 *   6. Acceso: cualquier miembro con acceso al local; anon no.
 *   7. 10.000 movimientos: la suma coincide con la de la base de datos.
 *   8. Comprobación previa y «deshacer».
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261223150000_inv17_resumen_consumo.sql'), 'utf8');
const DESHACER = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase2/R17_deshacer_inv17_resumen_consumo.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
const TIPOS = "'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE','DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL','CONSUMO_INTERNO','AJUSTE_ENTRE_PRODUCTOS'";
const PROP = '11111111-1111-4111-8111-111111111111', ENC = '22222222-2222-4222-8222-222222222222',
  CAJ = '33333333-3333-4333-8333-333333333333', CHU = '44444444-4444-4444-8444-444444444444';
const db = new PGlite();
const andamioSql = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  grant usage on schema private, auth to authenticated;
  create table auth.users (id uuid primary key);
  insert into auth.users values ('${PROP}'), ('${ENC}'), ('${CAJ}'), ('${CHU}');
  create table public.sim_usuario (uid uuid);
  insert into public.sim_usuario values (null);
  grant select on public.sim_usuario to authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim_usuario $$;
  create table public.sim_miembro (uid uuid, empresa text, local text, rol text);
  create function private.la_tiene_local(p_empresa text, p_local text) returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.empresa = p_empresa and m.local = p_local) $$;
  create function private.la_rol() returns text language sql stable security definer as $$
    select m.rol from public.sim_miembro m where m.uid = auth.uid() limit 1 $$;
  create function private.la_usuario_activo() returns boolean language sql stable as $$ select auth.uid() is not null $$;
  create function private.plataforma_debe_cambiar_password(p_user uuid default null) returns boolean language sql stable as $$ select false $$;
  create function private.pm07_puede_gestionar_stock() returns boolean language sql stable security definer as $$
    select coalesce(private.la_rol(), '') in ('Propietario','Encargado') $$;
  create function private.pm08_validar_operation_id(p text) returns text language plpgsql immutable as $$
    begin if p is null or p !~ '^[A-Za-z0-9:._-]{8,200}$' then raise exception 'operation_id_invalido'; end if; return p; end $$;
  create function private.pm07_validar_cantidad(p_cantidad numeric, p_fraccionable boolean, p_precision smallint) returns numeric language plpgsql immutable as $$
    begin if p_cantidad is null or p_cantidad <= 0 then raise exception 'cantidad_invalida'; end if;
      if not p_fraccionable and p_cantidad <> trunc(p_cantidad) then raise exception 'cantidad_no_entera'; end if; return p_cantidad; end $$;
  grant execute on all functions in schema private to authenticated;
  insert into public.sim_miembro values ('${PROP}','E1','L1','Propietario'), ('${PROP}','E1','L2','Propietario'),
    ('${ENC}','E1','L1','Encargado'), ('${CAJ}','E1','L1','Cajero/a'), ('${CHU}','E1','L1','Churrero/a');
  create table public.stock_espacio_activacion (empresa_id text, local_id text, estado text);
  insert into public.stock_espacio_activacion values ('E1','L2','ACTIVO');
  create table public.stock_ubicacion (empresa_id text, local_id text, producto_id text, almacen numeric(18,6) not null default 0,
    piso numeric(18,6) not null default 0, minimo numeric(18,6) not null default 0, fraccionable boolean not null default false,
    precision_cantidad smallint not null default 0, updated_at timestamptz not null default now(), local_operable boolean not null default true,
    primary key (empresa_id, local_id, producto_id), check (almacen >= 0), check (piso >= 0));
  create table public.stock_operaciones (operation_id text primary key, tipo text not null, empresa_id text not null, local_id text not null,
    producto_id text not null, payload jsonb not null, actor_user_id uuid not null references auth.users(id), ref_operation_id text,
    created_at timestamptz not null default now(), constraint stock_operaciones_tipo_check check (tipo = any (array[${TIPOS}])));
  create table public.movimientos_stock (id bigint generated always as identity primary key, operation_id text not null references public.stock_operaciones(operation_id),
    tipo text not null, empresa_id text not null, local_id text not null, producto_id text not null, delta_almacen numeric not null,
    delta_piso numeric not null, delta_total numeric not null, cantidad numeric not null constraint movimientos_stock_cantidad_check check (cantidad > 0),
    movimiento_original_id bigint references public.movimientos_stock(id), datos jsonb not null default '{}'::jsonb,
    actor_user_id uuid not null references auth.users(id), created_at timestamptz not null default now(),
    constraint pm07_delta_total_consistente check (round(delta_total, 6) = round(delta_almacen + delta_piso, 6)),
    constraint movimientos_stock_tipo_check check (tipo = any (array[${TIPOS}])));
`;
const andamio = await exec(db, andamioSql);
check('andamio', andamio.ok, andamio.error);
const d0 = await exec(db, DESHACER);
check('8a. el «deshacer» se niega si la migración no está instalada', !d0.ok && /INV17_DESHACER:no_instalada/.test(d0.error), d0.error);
const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);
const m2 = await exec(db, MIG);
check('8b. comprobación previa: no se aplica dos veces', !m2.ok && /INV17_PREFLIGHT:ya_aplicada/.test(m2.error), m2.error);

let n = 0;
// Inserta un movimiento (como superusuario) y devuelve su id.
async function mov(tipo, producto, delta, { local = 'L1', hace = 1, original = null } = {}) {
  const op = `op-${++n}`;
  await db.query(`insert into public.stock_operaciones(operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id) values ($1,$2,'E1',$3,$4,'{}','${PROP}')`, [op, tipo, local, producto]);
  const r = await db.query(`insert into public.movimientos_stock(operation_id, tipo, empresa_id, local_id, producto_id, delta_almacen, delta_piso, delta_total, cantidad, movimiento_original_id, actor_user_id, created_at)
    values ($1,$2,'E1',$3,$4,$5,0,$5,greatest(abs($5::numeric), 1),$6,'${PROP}', now() - ($7::int * interval '1 day')) returning id`, [op, tipo, local, producto, delta, original, hace]);
  return r.rows[0].id;
}
// 1. Ventas con devolución y anulación
const v1 = await mov('VENTA', 'HARINA', -3, { hace: 5 });
await mov('DEVOLUCION_CLIENTE', 'HARINA', 1, { hace: 4, original: v1 });
const v2 = await mov('VENTA', 'HARINA', -2, { hace: 3 });
await mov('REVERSO', 'HARINA', 2, { hace: 3, original: v2 });
// 2. Salidas de uso
await mov('SALIDA_MANUAL', 'AZUCAR', -1.5, { hace: 10 });
await mov('MERMA_COMANDA', 'AZUCAR', -0.5, { hace: 9 });
await mov('PRODUCCION', 'AZUCAR', -1, { hace: 8 });
await mov('CONSUMO_INTERNO', 'ACEITE', -0.2, { hace: 2 });
const inv = await mov('INVENTARIO_PM12', 'AZUCAR', -2, { hace: 7 });
await mov('REVERSO', 'AZUCAR', 2, { hace: 6, original: inv });
await mov('INVENTARIO_PM12', 'ACEITE', -1, { hace: 1 });
// 3. No es consumo
await mov('PRODUCCION', 'PAN', 4, { hace: 8 });
await mov('RECEPCION', 'AZUCAR', 10, { hace: 20 });
await mov('TRASLADO_ENTRE_LOCALES', 'AZUCAR', -3, { hace: 15 });
await mov('DEVOLUCION_PROVEEDOR', 'AZUCAR', -1, { hace: 14 });
await mov('AJUSTE_ENTRE_PRODUCTOS', 'AZUCAR', -1, { hace: 13 });
await mov('INVENTARIO_PM12', 'SAL', 3, { hace: 12 });
const sobra = await mov('INVENTARIO_PM12', 'SAL', 1, { hace: 12 });
await mov('REVERSO', 'SAL', -1, { hace: 11, original: sobra });
// 4. Fuera de la ventana y otro local
await mov('VENTA', 'HARINA', -10, { hace: 400 });
await mov('VENTA', 'HARINA', -7, { local: 'L2', hace: 1 });
// 5. Devolución de una venta antigua: no deja el consumo en negativo
const vieja = await mov('VENTA', 'SAL', -4, { hace: 380 });
await mov('DEVOLUCION_CLIENTE', 'SAL', 4, { hace: 2, original: vieja });

async function resumen(uid, local = 'L1', dias = null) {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await db.exec('begin; set local role authenticated;');
    const r = dias === null
      ? await db.query('select public.inv17_resumen_consumo($1,$2) r', ['E1', local])
      : await db.query('select public.inv17_resumen_consumo($1,$2,$3) r', ['E1', local, dias]);
    await db.exec('commit');
    return { ok: true, r: r.rows[0].r };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}
let r = await resumen(CAJ);
const P = r.r?.productos || {};
check('6a. Cajero/a con acceso al local puede leerlo', r.ok && r.r.ok === true && r.r.dias === 365, r.error || JSON.stringify(r.r));
check('1. harina: 3 vendidas − 1 devuelta; la venta anulada no cuenta', P.HARINA?.unidades === 2, JSON.stringify(P.HARINA));
check('2a. azúcar: salida 1,5 + merma 0,5 + producción 1 (la pérdida de recuento anulada no cuenta)', P.AZUCAR?.unidades === 3, JSON.stringify(P.AZUCAR));
check('2b. aceite: consumo interno 0,2 + pérdida de recuento 1', P.ACEITE?.unidades === 1.2, JSON.stringify(P.ACEITE));
check('3. el pan producido no es consumo; la sal sobrante tampoco', !P.PAN && !P.SAL, JSON.stringify({ pan: P.PAN, sal: P.SAL }));
check('5a. la devolución de una venta antigua no deja negativo', !P.SAL || P.SAL.unidades >= 0);
check('5b. fechas y días con consumo de la harina', P.HARINA?.diasConConsumo === 1 && typeof P.HARINA?.primeraFecha === 'string' && P.HARINA.primeraFecha === P.HARINA.ultimaFecha, JSON.stringify(P.HARINA));
check('5c. azúcar: primera fecha anterior a la última', P.AZUCAR?.primeraFecha < P.AZUCAR?.ultimaFecha && P.AZUCAR?.diasConConsumo === 3, JSON.stringify(P.AZUCAR));
r = await resumen(PROP, 'L1', 500);
check('4a. con 500 días entra la venta antigua de harina', r.ok && r.r.productos.HARINA.unidades === 12 && r.r.dias === 500, r.error || JSON.stringify(r.r?.productos?.HARINA));
r = await resumen(PROP, 'L2');
check('4b. otro local: solo lo suyo', r.ok && r.r.productos.HARINA?.unidades === 7 && Object.keys(r.r.productos).length === 1, r.error || JSON.stringify(r.r));
r = await resumen(ENC, 'L2');
check('6b. sin acceso al local: contexto_no_autorizado', !r.ok && /contexto_no_autorizado/.test(r.error), r.error);
r = await resumen(null);
check('6c. sin usuario: contexto_no_autorizado', !r.ok && /contexto_no_autorizado/.test(r.error), r.error);
r = await resumen(PROP, 'L1', 0);
check('6d. ventana fuera de 1–730 días: dias_invalidos', !r.ok && /dias_invalidos/.test(r.error), r.error);
const acl = (await db.query(`select has_function_privilege('anon','public.inv17_resumen_consumo(text,text,integer)','execute') a,
  has_function_privilege('authenticated','public.inv17_resumen_consumo(text,text,integer)','execute') u`)).rows[0];
check('6e. permisos: anon no; authenticated sí', !acl.a && acl.u, JSON.stringify(acl));

// 7. 10.000 movimientos en L3
await db.exec(`insert into public.sim_miembro values ('${PROP}','E1','L3','Propietario')`);
await db.exec(`insert into public.stock_operaciones(operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id)
  select 'g-' || g, 'VENTA', 'E1', 'L3', 'P' || (g % 40), '{}', '${PROP}' from generate_series(1, 10000) g`);
await db.exec(`insert into public.movimientos_stock(operation_id, tipo, empresa_id, local_id, producto_id, delta_almacen, delta_piso, delta_total, cantidad, actor_user_id, created_at)
  select 'g-' || g, 'VENTA', 'E1', 'L3', 'P' || (g % 40), -(1 + g % 3), 0, -(1 + g % 3), 1 + g % 3, '${PROP}', now() - ((g % 300) * interval '1 day')
  from generate_series(1, 10000) g`);
const t0 = Date.now();
r = await resumen(PROP, 'L3');
const ms = Date.now() - t0;
const esperado = Number((await db.query(`select -sum(delta_total) s from public.movimientos_stock where local_id='L3'`)).rows[0].s);
const suma = r.ok ? Object.values(r.r.productos).reduce((a, p) => a + p.unidades, 0) : NaN;
check('7. 10.000 movimientos: la suma coincide con la de la base de datos', r.ok && Math.abs(suma - esperado) < 1e-9 && r.r.movimientos === 10000 && Object.keys(r.r.productos).length === 40,
  `${suma} / ${esperado} en ${ms} ms`);

const d = await exec(db, DESHACER);
const f = (await db.query(`select to_regprocedure('public.inv17_resumen_consumo(text,text,integer)') f`)).rows[0].f;
check('8c. el «deshacer» quita la función', d.ok && f === null, d.error);

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
