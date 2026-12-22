/**
 * Contrato PGlite de supabase/migrations/20261222234000_inv01_produccion_servidor.sql
 *
 *   node tests/inventario/inv01-produccion-servidor-pglite-contract.mjs
 *
 * INV-01 (auditoría de Inventario, 22/12/2026): producir solo cambiaba el stock en el equipo; al
 * sincronizar volvían las cifras del servidor (simulación S05: harina 100 y churros 0 otra vez).
 * La migración añade el tipo PRODUCCION a las tablas de stock y dos funciones:
 *   public.inv01_registrar_produccion: en una sola operación descuenta los ingredientes (primero del
 *     almacén y después del piso) y suma el elaborado al piso de venta.
 *   public.inv01_anular_produccion: deshace una producción (devuelve ingredientes, retira el elaborado).
 *   1. Producir 190 churros con 10 kg de harina: harina 90, churros 190, movimientos PRODUCCION.
 *   2. Repetir con la misma identidad no vuelve a descontar; con otro contenido, conflicto.
 *   3. Sin harina suficiente: stock_insuficiente y no cambia nada.
 *   4. Cajero/a, otro local, cantidades inválidas, elaborado entre los ingredientes: error.
 *   5. Local con stock por espacios: se indica (no soportado todavía) y no cambia nada.
 *   6. Anular: devuelve los 10 kg y retira los 190 churros; repetir no hace nada; si ya se vendieron
 *      churros, stock_insuficiente.
 *   7. Comprobación previa: no se aplica dos veces.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261222234000_inv01_produccion_servidor.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
const TIPOS = "'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE','DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL'";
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
  create function private.pm08_validar_operation_id(p text) returns text language plpgsql immutable as $$
    begin if p is null or p !~ '^[A-Za-z0-9:._-]{8,200}$' then raise exception 'operation_id_invalido'; end if; return p; end $$;
  create function private.pm07_validar_cantidad(p_cantidad numeric, p_fraccionable boolean, p_precision smallint) returns numeric language plpgsql immutable as $$
    begin if p_cantidad is null or p_cantidad <= 0 then raise exception 'cantidad_invalida'; end if;
      if not p_fraccionable and p_cantidad <> trunc(p_cantidad) then raise exception 'cantidad_no_entera'; end if; return p_cantidad; end $$;
  grant execute on all functions in schema private to authenticated;
  insert into public.sim_miembro values ('${PROP}','E1','L1','Propietario'), ('${CAJ}','E1','L1','Cajero/a'), ('${PROP}','E1','L2','Propietario');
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
  insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso, fraccionable, precision_cantidad) values
    ('E1','L1','HARINA',96,4,true,3), ('E1','L1','ACEITE',2,0,true,3), ('E1','L1','CHURROS',0,0,false,0), ('E1','L2','HARINA',10,0,true,3), ('E1','L2','CHURROS',0,0,false,0);
`);
check('andamio', andamio.ok, andamio.error);
const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);

async function llamar(uid, fn, args) {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await db.exec('begin; set local role authenticated;');
    const marcas = args.map((_, i) => '$' + (i + 1)).join(',');
    const r = await db.query(`select public.${fn}(${marcas}) r`, args);
    await db.exec('commit');
    return { ok: true, r: r.rows[0].r };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}
const producir = (uid, op, consumos, elaborado, local = 'L1') => llamar(uid, 'inv01_registrar_produccion', [op, 'E1', local, JSON.stringify(consumos), JSON.stringify(elaborado), JSON.stringify({ fichaId: 'F1', ordenId: op })]);
const anular = (uid, op, prodOp, motivo = 'Error') => llamar(uid, 'inv01_anular_produccion', [op, prodOp, motivo]);
const st = async (id, local = 'L1') => (await db.query('select almacen::float a, piso::float p, (almacen+piso)::float t from public.stock_ubicacion where producto_id=$1 and local_id=$2', [id, local])).rows[0];
const foto = async () => JSON.stringify({
  s: (await db.query('select local_id, producto_id, almacen::float a, piso::float p from public.stock_ubicacion order by 1,2')).rows,
  o: (await db.query('select count(*)::int n from public.stock_operaciones')).rows[0].n,
});
const CONSUMOS = [{ productoId: 'HARINA', cantidad: 10 }, { productoId: 'ACEITE', cantidad: 0.5 }];
const ELAB = { productoId: 'CHURROS', cantidad: 190 };

// 4 y 5: errores primero
const f0 = await foto();
let r = await producir(CAJ, 'produccion:ORD-1', CONSUMOS, ELAB);
check('4a. Cajero/a no puede', !r.ok && /produccion_no_autorizada/.test(r.error), r.error);
r = await producir(PROP, 'produccion:ORD-1', [{ productoId: 'HARINA', cantidad: 0 }], ELAB);
check('4b. cantidad 0: error', !r.ok && /cantidad_invalida/.test(r.error), r.error);
r = await producir(PROP, 'produccion:ORD-1', CONSUMOS, { productoId: 'CHURROS', cantidad: 2.5 });
check('4c. elaborado sin decimales con 2,5: error', !r.ok && /cantidad_no_entera/.test(r.error), r.error);
r = await producir(PROP, 'produccion:ORD-1', [{ productoId: 'CHURROS', cantidad: 1 }], ELAB);
check('4d. el elaborado no puede ser ingrediente', !r.ok && /producto_repetido/.test(r.error), r.error);
r = await producir(PROP, 'produccion:ORD-1', CONSUMOS, ELAB, 'L9');
check('4e. local sin acceso', !r.ok && /contexto_no_autorizado/.test(r.error), r.error);
r = await producir(PROP, 'produccion:ORD-1', [{ productoId: 'HARINA', cantidad: 1 }], ELAB, 'L2');
check('5. local con stock por espacios: se indica', !r.ok && /stock_espacial_no_soportado/.test(r.error), r.error);
r = await producir(PROP, 'produccion:ORD-1', [{ productoId: 'HARINA', cantidad: 101 }], ELAB);
check('3. sin harina suficiente: stock_insuficiente', !r.ok && /stock_insuficiente:HARINA/.test(r.error), r.error);
check('3b. tras los errores no cambió nada', (await foto()) === f0);

// 1
r = await producir(PROP, 'produccion:ORD-1', CONSUMOS, ELAB);
const h = await st('HARINA'), a = await st('ACEITE'), c = await st('CHURROS');
check('1a. se registra la producción', r.ok && r.r?.ok === true && r.r.replayed === false, r.error || JSON.stringify(r.r));
check('1b. harina 90 (sale del almacén), aceite 1,5', h.t === 90 && h.a === 86 && h.p === 4 && a.t === 1.5, JSON.stringify({ h, a }));
check('1c. churros 190 en el piso de venta', c.p === 190 && c.t === 190, JSON.stringify(c));
const movs = (await db.query(`select producto_id, delta_total::float d, tipo, datos->>'rol' rol from public.movimientos_stock where operation_id='produccion:ORD-1' order by producto_id`)).rows;
check('1d. tres movimientos PRODUCCION con su papel', movs.length === 3 && movs.every((m) => m.tipo === 'PRODUCCION') && JSON.stringify(movs.map((m) => [m.producto_id, m.d, m.rol])) === JSON.stringify([['ACEITE', -0.5, 'consumo'], ['CHURROS', 190, 'elaborado'], ['HARINA', -10, 'consumo']]), JSON.stringify(movs));

// 2
const f1 = await foto();
r = await producir(PROP, 'produccion:ORD-1', CONSUMOS, ELAB);
check('2a. repetir: sin efecto', r.ok && r.r.replayed === true && (await foto()) === f1, r.error || JSON.stringify(r.r));
r = await producir(PROP, 'produccion:ORD-1', CONSUMOS, { productoId: 'CHURROS', cantidad: 180 });
check('2b. misma identidad con otro contenido: conflicto', !r.ok && /operation_id_conflict/.test(r.error), r.error);

// 6
r = await anular(CAJ, 'anular-produccion:ORD-1', 'produccion:ORD-1');
check('6a. Cajero/a no puede anular', !r.ok && /produccion_no_autorizada/.test(r.error), r.error);
await db.exec(`update public.stock_ubicacion set piso = piso - 5 where producto_id='CHURROS' and local_id='L1'`);
r = await anular(PROP, 'anular-produccion:ORD-1', 'produccion:ORD-1');
check('6b. si ya se vendieron churros: stock_insuficiente', !r.ok && /stock_insuficiente:CHURROS/.test(r.error), r.error);
await db.exec(`update public.stock_ubicacion set piso = piso + 5 where producto_id='CHURROS' and local_id='L1'`);
r = await anular(PROP, 'anular-produccion:ORD-1', 'produccion:ORD-1');
check('6c. anular devuelve harina y aceite y retira churros', r.ok && (await st('HARINA')).t === 100 && (await st('HARINA')).a === 96 && (await st('ACEITE')).t === 2 && (await st('CHURROS')).t === 0, r.error || JSON.stringify(await st('HARINA')));
const revs = (await db.query(`select count(*)::int n, count(movimiento_original_id)::int e from public.movimientos_stock where operation_id='anular-produccion:ORD-1' and tipo='REVERSO'`)).rows[0];
check('6d. tres REVERSO enlazados', revs.n === 3 && revs.e === 3, JSON.stringify(revs));
const f2 = await foto();
r = await anular(PROP, 'anular-produccion:ORD-1', 'produccion:ORD-1');
check('6e. repetir la anulación: sin efecto', r.ok && r.r.replayed === true && (await foto()) === f2, r.error);
r = await anular(PROP, 'anular-produccion:ORD-1b', 'produccion:ORD-1');
check('6f. otra identidad: ya anulada', !r.ok && /produccion_ya_anulada/.test(r.error), r.error);

// 7
const m2 = await exec(db, MIG);
check('7. aplicarla dos veces falla en la comprobación previa', !m2.ok && /INV01_PREFLIGHT/.test(m2.error), m2.error);

// 8. Paquete de producción: el «deshacer» se niega con producciones registradas y, sin ellas, deja la base
//    como antes (tipos originales, sin funciones) y la migración se puede volver a aplicar.
const R01 = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase1/R01_deshacer_inv01_produccion.sql'), 'utf8');
let rb = await exec(db, R01);
check('8a. deshacer con producciones registradas: se niega', !rb.ok && /R01:hay_producciones_registradas/.test(rb.error), rb.error);
check('8b. y no cambia nada', !!(await db.query(`select to_regprocedure('public.inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb)') f`)).rows[0].f);
await db.exec(`delete from public.movimientos_stock; delete from public.stock_operaciones;`);
rb = await exec(db, R01);
const tiposTras = (await db.query(`select pg_get_constraintdef(oid) d from pg_constraint where conname = 'movimientos_stock_tipo_check'`)).rows[0].d;
check('8c. sin producciones: deshace (sin funciones y sin el tipo PRODUCCION)', rb.ok && !(await db.query(`select to_regprocedure('public.inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb)') f`)).rows[0].f && !/PRODUCCION/.test(tiposTras) && /SALIDA_MANUAL/.test(tiposTras), rb.error || tiposTras);
const m3 = await exec(db, MIG);
check('8d. tras deshacer, la migración se vuelve a aplicar', m3.ok, m3.error);

// 9. El README del paquete de producción lleva la huella actual de cada migración (si una cambia sin
//    actualizar el paquete, esta prueba falla).
{
  const { createHash } = await import('node:crypto');
  const readme = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase1/README.md'), 'utf8');
  const filas = [...readme.matchAll(/`(20261222\d{6}_[a-z0-9_]+\.sql)` \| `([0-9a-f]{32})`/g)];
  const malas = [];
  for (const [, archivo, md5] of filas) {
    const real = createHash('md5').update(await readFile(path.join(raiz, 'supabase/migrations', archivo))).digest('hex');
    if (real !== md5) malas.push(archivo);
  }
  check('9. el paquete lista las 5 migraciones con su huella actual', filas.length === 5 && malas.length === 0, JSON.stringify({ n: filas.length, malas }));
}

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
