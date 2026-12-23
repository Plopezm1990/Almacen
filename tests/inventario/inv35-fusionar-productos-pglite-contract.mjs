/**
 * Contrato PGlite de supabase/migrations/20261226140000_inv35_fusionar_productos.sql
 *
 *   node tests/inventario/inv35-fusionar-productos-pglite-contract.mjs
 *
 * INV-35 (fase 4, entrega 3, paso 4b-2): «Fusionar» un producto repetido con el que se queda.
 * public.inv35_fusionar_productos(operación, empresa, local, origen, destino, motivo):
 *   1. Pasa todo el stock del origen al destino (almacén con almacén, piso con piso), con dos
 *      movimientos FUSION_PRODUCTOS. El origen queda a 0. Si el destino no tenía fila de stock, se crea.
 *   2. En la lista de productos: el origen queda eliminado y con fusionadoEn = destino; el stock de
 *      los dos en la lista queda igual que en el servidor. El resto de la lista no cambia.
 *   3. El origen deja de venderse en el TPV de ese local.
 *   4. Queda registrada (inv35_productos_fusionados) y la web puede leerla, pero no escribirla.
 *   5. Repetir con la misma identidad no vuelve a mover; con otro contenido, conflicto.
 *   6. No se fusiona: Cajero/a, local sin acceso, el mismo producto, un producto que no está o está
 *      eliminado, unidades distintas, local con espacios, o un origen que se usa en recetas, pedidos
 *      pendientes, encargos pendientes o freidoras (dice dónde). Si falla, no cambia nada.
 *   7. Comprobación previa: no se aplica dos veces. El «deshacer» quita la función y la tabla si no
 *      hay fusiones; si las hay, conserva su historial.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const leer = async (p) => { try { return await readFile(path.join(raiz, p), 'utf8'); } catch { return null; } };
const MIG = await leer('supabase/migrations/20261226140000_inv35_fusionar_productos.sql');
const DESHACER = await leer('supabase/production-migrations/inventario-fase4/R35_deshacer_inv35_fusionar_productos.sql');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + detalle : ''}`);
}
if (!MIG || !DESHACER) { check('existen la migración y el deshacer', false); console.log('\nINV35_FUSIONAR=FAIL'); process.exit(1); }
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
const TIPOS = "'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE','DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL','CONSUMO_INTERNO','AJUSTE_ENTRE_PRODUCTOS'";
const PROP = '11111111-1111-4111-8111-111111111111', ENC = '22222222-2222-4222-8222-222222222222',
  CAJ = '33333333-3333-4333-8333-333333333333';
const LISTA = [
  { id: 'COCA1', localId: 'L1', nombre: 'Coca-Cola 33 cl', unidad: 'unidad', stock: 7, stockPisoVenta: 2, costo: 0.5 },
  { id: 'COCA2', localId: 'L1', nombre: 'Coca Cola 33cl', unidad: 'Unidad ', stock: 3, stockPisoVenta: 1, costo: 0.5 },
  { id: 'AGUA', localId: 'L1', nombre: 'Agua', unidad: 'unidad', stock: 0 },
  { id: 'AGUA2', localId: 'L1', nombre: 'Agua bis', unidad: 'unidad', stock: 4 },
  { id: 'HARINA', localId: 'L1', nombre: 'Harina', unidad: 'kg' },
  { id: 'VIEJO', localId: 'L1', nombre: 'Viejo', unidad: 'unidad', activo: false, eliminadoEn: '2026-12-01' },
  { id: 'RECETA', localId: 'L1', nombre: 'En receta', unidad: 'unidad' },
  { id: 'PEDIDO', localId: 'L1', nombre: 'En pedido', unidad: 'unidad' },
  { id: 'ENCARGO', localId: 'L1', nombre: 'En encargo', unidad: 'unidad' },
  { id: 'ACEITE', localId: 'L1', nombre: 'Aceite', unidad: 'unidad' },
  { id: 'OTROL', localId: 'L2', nombre: 'De otro local', unidad: 'unidad' }
];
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
  insert into auth.users values ('${PROP}'), ('${ENC}'), ('${CAJ}');
  create table public.sim_usuario (uid uuid);
  insert into public.sim_usuario values (null);
  grant select on public.sim_usuario to authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select uid from public.sim_usuario $$;
  create table public.sim_miembro (uid uuid, empresa text, local text, rol text);
  create function private.la_tiene_local(p_empresa text, p_local text) returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.empresa = p_empresa and m.local = p_local) $$;
  create function private.la_rol() returns text language sql stable security definer as $$
    select m.rol from public.sim_miembro m where m.uid = auth.uid() limit 1 $$;
  create function private.pm07_puede_gestionar_stock() returns boolean language sql stable security definer as $$
    select coalesce(private.la_rol(), '') in ('Propietario','Encargado') $$;
  create function private.pm08_validar_operation_id(p text) returns text language plpgsql immutable as $$
    begin if p is null or p !~ '^[A-Za-z0-9:._-]{8,200}$' then raise exception 'operation_id_invalido'; end if; return p; end $$;
  grant execute on all functions in schema private to authenticated;
  insert into public.sim_miembro values ('${PROP}','E1','L1','Propietario'), ('${PROP}','E1','L2','Propietario'),
    ('${ENC}','E1','L1','Encargado'), ('${CAJ}','E1','L1','Cajero/a');
  create table public.stock_espacio_activacion (empresa_id text, local_id text, estado text);
  insert into public.stock_espacio_activacion values ('E1','L2','ACTIVO');
  create table public.stock_ubicacion (empresa_id text, local_id text, producto_id text, almacen numeric(18,6) not null default 0,
    piso numeric(18,6) not null default 0, minimo numeric(18,6) not null default 0, fraccionable boolean not null default false,
    precision_cantidad smallint not null default 0, updated_at timestamptz not null default now(), local_operable boolean not null default true,
    unidad text, primary key (empresa_id, local_id, producto_id), check (almacen >= 0), check (piso >= 0));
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
  create table public.catalogo_tpv_productos (empresa_id text, local_id text, producto_id text, currency_code text, activo boolean,
    version bigint not null default 1, updated_at timestamptz not null default now(), primary key (empresa_id, local_id, producto_id, currency_code));
  insert into public.catalogo_tpv_productos (empresa_id, local_id, producto_id, currency_code, activo) values
    ('E1','L1','COCA2','EUR',true), ('E1','L1','COCA1','EUR',true), ('E1','L2','COCA2','EUR',true);
  create table public.almacen_kv (empresa_id text, local_id text, key text, value jsonb, updated_at timestamptz default now(), primary key (empresa_id, key));
  -- Como en Supabase: la web no puede escribir la lista de productos directamente.
  create function private.abc_productos_solo_rpc() returns trigger language plpgsql as $$
  begin
    if current_user in ('authenticated','anon') and (case when tg_op='INSERT' then new.key='productos' when tg_op='DELETE' then old.key='productos'
       else old.key='productos' or new.key='productos' end) then
      raise exception 'abc_productos_escritura_directa_bloqueada' using errcode='42501';
    end if;
    if tg_op='DELETE' then return old; end if; return new;
  end $$;
  create trigger abc_productos_solo_rpc before insert or update or delete on public.almacen_kv for each row execute function private.abc_productos_solo_rpc();
  insert into public.almacen_kv (empresa_id, local_id, key, value) values
    ('E1', null, 'productos', '${JSON.stringify(LISTA)}'),
    ('E1', null, 'fichasCosto', '[{"id":"F1","localId":"L1","productoVinculadoId":"OTRO","componentes":[{"productoId":"RECETA","cantidad":1}]}]'),
    ('E1', null, 'pedidos', '[{"id":"P1","localId":"L1","estado":"Pendiente","items":[{"productoId":"PEDIDO","cantidad":2}]},
                              {"id":"P0","localId":"L1","estado":"Recibido","items":[{"productoId":"COCA2","cantidad":2}]}]'),
    ('E1', null, 'encargos', '[{"id":"N1","localId":"L1","estado":"Pendiente","lineas":[{"productoId":"ENCARGO","cantidad":1}]},
                               {"id":"N0","localId":"L1","estado":"Entregado","lineas":[{"productoId":"COCA2","cantidad":1}]}]'),
    ('E1', null, 'freidoras', '[{"id":"FR1","localId":"L1","productoAceiteId":"ACEITE"}]');
  grant select on public.almacen_kv to authenticated;
  insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso, unidad) values
    ('E1','L1','COCA1',5,2,'unidad'), ('E1','L1','COCA2',2,1,'unidad'), ('E1','L1','AGUA2',4,0,'unidad'),
    ('E1','L1','HARINA',1,0,'kg'), ('E1','L1','RECETA',1,0,'unidad'), ('E1','L1','PEDIDO',1,0,'unidad'),
    ('E1','L1','ENCARGO',1,0,'unidad'), ('E1','L1','ACEITE',1,0,'unidad');
`);
check('andamio', andamio.ok, andamio.error);

const d0 = await exec(db, DESHACER);
check('7a. el «deshacer» se niega si la migración no está instalada', !d0.ok && /INV35_DESHACER:no_instalada/.test(d0.error), d0.error);
const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);
const m2 = await exec(db, MIG);
check('7b. comprobación previa: no se aplica dos veces', !m2.ok && /INV35_PREFLIGHT:ya_aplicada/.test(m2.error), m2.error);

async function fusionar(uid, op, origen, destino, local = 'L1', motivo = 'Creado dos veces') {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await db.exec('begin; set local role authenticated;');
    const r = await db.query('select public.inv35_fusionar_productos($1,$2,$3,$4,$5,$6) r', [op, 'E1', local, origen, destino, motivo]);
    await db.exec('commit');
    return { ok: true, r: r.rows[0].r };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((c) => [c, x[c]])) : x));
const st = async (id, local = 'L1') => (await db.query('select almacen::float a, piso::float p from public.stock_ubicacion where producto_id=$1 and local_id=$2', [id, local])).rows[0];
const lista = async () => (await db.query("select value v from public.almacen_kv where key='productos'")).rows[0].v;
const prod = async (id) => (await lista()).find((p) => p.id === id);
const foto = async () => JSON.stringify({
  s: (await db.query('select local_id, producto_id, almacen::float a, piso::float p from public.stock_ubicacion order by 1,2')).rows,
  o: (await db.query('select count(*)::int n from public.stock_operaciones')).rows[0].n,
  k: (await db.query('select key, value from public.almacen_kv order by 1')).rows,
  t: (await db.query('select local_id, producto_id, activo from public.catalogo_tpv_productos order by 1,2')).rows,
});

// 6: lo que no se puede, sin cambiar nada
const f0 = await foto();
let r = await fusionar(CAJ, 'inv35-fusion:A1', 'COCA2', 'COCA1');
check('6a. Cajero/a no puede', !r.ok && /fusion_no_autorizada/.test(r.error), r.error);
r = await fusionar(PROP, 'inv35-fusion:A1', 'COCA2', 'COCA1', 'L9');
check('6b. local sin acceso', !r.ok && /contexto_no_autorizado/.test(r.error), r.error);
r = await fusionar(PROP, 'inv35-fusion:A1', 'COCA2', 'COCA2');
check('6c. el mismo producto', !r.ok && /producto_repetido/.test(r.error), r.error);
r = await fusionar(PROP, 'inv35-fusion:A1', 'NOEXISTE', 'COCA1');
check('6d. un producto que no está', !r.ok && /producto_no_encontrado:NOEXISTE/.test(r.error), r.error);
r = await fusionar(PROP, 'inv35-fusion:A1', 'COCA2', 'OTROL');
check('6e. un producto de otro local no vale', !r.ok && /producto_no_encontrado:OTROL/.test(r.error), r.error);
r = await fusionar(PROP, 'inv35-fusion:A1', 'VIEJO', 'COCA1');
check('6f. un producto eliminado', !r.ok && /producto_eliminado:VIEJO/.test(r.error), r.error);
r = await fusionar(PROP, 'inv35-fusion:A1', 'HARINA', 'COCA1');
check('6g. unidades distintas', !r.ok && /unidades_distintas/.test(r.error), r.error);
r = await fusionar(PROP, 'inv35-fusion:A1', 'OTROL', 'COCA1', 'L2');
check('6h. local con espacios', !r.ok && /stock_espacial_no_soportado/.test(r.error), r.error);
r = await fusionar(PROP, 'inv35-fusion:A1', 'RECETA', 'COCA1');
check('6i. origen en una receta', !r.ok && /producto_en_uso:recetas/.test(r.error), r.error);
r = await fusionar(PROP, 'inv35-fusion:A1', 'PEDIDO', 'COCA1');
check('6j. origen en un pedido pendiente', !r.ok && /producto_en_uso:pedidos/.test(r.error), r.error);
r = await fusionar(PROP, 'inv35-fusion:A1', 'ENCARGO', 'COCA1');
check('6k. origen en un encargo pendiente', !r.ok && /producto_en_uso:encargos/.test(r.error), r.error);
r = await fusionar(PROP, 'inv35-fusion:A1', 'ACEITE', 'COCA1');
check('6l. origen en una freidora', !r.ok && /producto_en_uso:freidoras/.test(r.error), r.error);
check('6m. nada de eso cambia nada', (await foto()) === f0);

// 1-4: fusión correcta (unidad «Unidad » = «unidad»; pedido recibido y encargo entregado no cuentan)
r = await fusionar(ENC, 'inv35-fusion:A1', 'COCA2', 'COCA1');
check('1a. Encargado/a fusiona', r.ok && r.r.ok === true && r.r.replayed === false && Number(r.r.cantidad) === 3, r.error || JSON.stringify(r.r));
const c1 = await st('COCA1'), c2 = await st('COCA2');
check('1b. el destino suma almacén con almacén y piso con piso', c1.a === 7 && c1.p === 3, JSON.stringify(c1));
check('1c. el origen queda a 0', c2.a === 0 && c2.p === 0, JSON.stringify(c2));
const movs = (await db.query("select producto_id, delta_almacen::float da, delta_piso::float dp, cantidad::float c, datos from public.movimientos_stock where tipo='FUSION_PRODUCTOS' order by id")).rows;
check('1d. dos movimientos FUSION_PRODUCTOS', movs.length === 2 && movs[0].producto_id === 'COCA2' && movs[0].da === -2 && movs[0].dp === -1
  && movs[1].producto_id === 'COCA1' && movs[1].da === 2 && movs[1].dp === 1 && movs[1].datos.contraparte === 'COCA2' && movs[1].datos.motivo === 'Creado dos veces', JSON.stringify(movs));
const p1 = await prod('COCA1'), p2 = await prod('COCA2');
check('2a. en la lista el origen queda eliminado y apunta al destino', p2.activo === false && /^\d{4}-\d{2}-\d{2}$/.test(p2.eliminadoEn) && p2.fusionadoEn === 'COCA1', JSON.stringify(p2));
check('2b. el stock de la lista queda como en el servidor', p1.stock === 10 && p1.stockPisoVenta === 3 && p2.stock === 0 && p2.stockPisoVenta === 0, JSON.stringify([p1, p2]));
const resto = (await lista()).filter((p) => !['COCA1', 'COCA2'].includes(p.id));
check('2c. el resto de la lista no cambia', canon(resto) === canon(LISTA.filter((p) => !['COCA1', 'COCA2'].includes(p.id))));
const tpv = (await db.query("select local_id, producto_id, activo, version::int v from public.catalogo_tpv_productos order by 1,2")).rows;
check('3. el origen deja de venderse en ese local (y solo en ese)', tpv.find((t) => t.local_id === 'L1' && t.producto_id === 'COCA2').activo === false
  && tpv.find((t) => t.local_id === 'L1' && t.producto_id === 'COCA2').v === 2
  && tpv.find((t) => t.local_id === 'L1' && t.producto_id === 'COCA1').activo === true
  && tpv.find((t) => t.local_id === 'L2' && t.producto_id === 'COCA2').activo === true, JSON.stringify(tpv));
const reg = (await db.query('select empresa_id, local_id, origen_id, destino_id, motivo, actor_user_id::text u from public.inv35_productos_fusionados')).rows;
check('4a. queda registrada', reg.length === 1 && reg[0].origen_id === 'COCA2' && reg[0].destino_id === 'COCA1' && reg[0].u === ENC, JSON.stringify(reg));
await db.exec(`update public.sim_usuario set uid = '${ENC}'`);
const lee = await exec(db, 'begin; set local role authenticated; select * from public.inv35_productos_fusionados; commit;');
const escribe = await exec(db, "begin; set local role authenticated; insert into public.inv35_productos_fusionados (empresa_id, local_id, origen_id, destino_id, operation_id, actor_user_id) values ('E1','L1','X','Y','op-falsa-1','" + ENC + "'); commit;");
check('4b. la web la lee pero no escribe en ella', lee.ok && !escribe.ok, (lee.error || '') + ' / ' + (escribe.error || ''));

// 5: repetir
r = await fusionar(ENC, 'inv35-fusion:A1', 'COCA2', 'COCA1');
check('5a. repetir no vuelve a mover', r.ok && r.r.replayed === true && (await st('COCA1')).a === 7, r.error || JSON.stringify(r.r));
r = await fusionar(ENC, 'inv35-fusion:A1', 'AGUA2', 'AGUA');
check('5b. misma identidad con otro contenido: conflicto', !r.ok && /operation_id_conflict/.test(r.error), r.error);
r = await fusionar(ENC, 'inv35-fusion:A2', 'COCA2', 'COCA1');
check('5c. el origen ya fusionado no se vuelve a fusionar', !r.ok && /producto_eliminado:COCA2/.test(r.error), r.error);

// 1e: destino sin fila de stock
await db.exec("delete from public.stock_ubicacion where producto_id='AGUA'");
r = await fusionar(PROP, 'inv35-fusion:A3', 'AGUA2', 'AGUA');
const ag = await st('AGUA');
check('1e. si el destino no tenía fila de stock, se crea', r.ok && ag && ag.a === 4 && ag.p === 0, r.error || JSON.stringify(ag));

// 7: deshacer con historial
const d1 = await exec(db, DESHACER);
const quedaTabla = (await db.query("select to_regclass('public.inv35_productos_fusionados') is not null t, to_regprocedure('public.inv35_fusionar_productos(text,text,text,text,text,text)') is null f")).rows[0];
const quedanTipos = await exec(db, "insert into public.stock_operaciones values ('x-fusion-1','FUSION_PRODUCTOS','E1','L1','x','{}','" + PROP + "')");
check('7c. el «deshacer» quita la función y conserva el historial y su tipo', d1.ok && quedaTabla.t && quedaTabla.f && quedanTipos.ok, d1.error || quedanTipos.error || JSON.stringify(quedaTabla));

console.log(fallos ? `\nINV35_FUSIONAR=FAIL (${fallos})` : '\nINV35_FUSIONAR=PASS');
process.exit(fallos ? 1 : 0);
