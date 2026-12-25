/**
 * Contrato PGlite de supabase/migrations/20261227130000_inv35b_fusionar_recetas_servidor.sql
 *
 *   node tests/inventario/inv35b-fusionar-recetas-pglite-contract.mjs
 *
 * INV-35 (entrega 3) con INV-13 (entrega 4). «Fusionar» no deja fusionar un producto que se usa en
 * recetas, pero solo miraba las fichas guardadas en la lista (`fichasCosto`). Las recetas que se
 * descuentan al vender viven ahora en el servidor (`public.inv13_recetas`, por local), y ahí no miraba.
 * Si el pan de un bocadillo se fusionaba con su repetido, la receta seguía pidiendo el pan fusionado:
 * al vender salía como faltante y el pan que se quedó no bajaba.
 *
 *   1. El hueco, sin este arreglo: el ingrediente de una receta del servidor se fusiona y, al vender,
 *      el plato pide el producto fusionado (faltante) y el que se quedó no baja.
 *   2. Comprobación previa: necesita INV-35 sin cambios e INV-13; no se aplica dos veces.
 *   3. No se fusiona (producto_en_uso:recetas) un producto que es:
 *        - ingrediente de una receta del servidor en ese local;
 *        - el plato de una receta del servidor;
 *        - ingrediente de una receta de otro local de la empresa (producto sin local, compartido).
 *      Si falla, no cambia nada: ni stock, ni lista, ni operaciones.
 *   4. Si además está en un pedido pendiente, lo dice todo una vez: «recetas,pedidos».
 *   5. Sigue fusionando lo que no está en recetas, también hacia un ingrediente (el destino puede ser
 *      ingrediente): la receta descuenta después del producto que se quedó, con el stock junto.
 *   6. Al borrar la receta, el ingrediente ya se puede fusionar.
 *   7. Permisos sin cambios: solo authenticated, security definer, search_path vacío.
 *   8. «Deshacer»: se niega si no está; si está, deja la función exactamente como la de INV-35. Se puede
 *      volver a aplicar.
 */
import {
  leer, leerSiExiste, md5, n6, definicion, cargarFunciones, exec, montar as montarAndamio, sembrarStock, como, consumo,
  utilidades, PROP, ENC, OTRO,
} from '../helpers/inv13-venta-andamio.mjs';

const RUTA_MIG = 'supabase/migrations/20261227130000_inv35b_fusionar_recetas_servidor.sql';
const RUTA_DESHACER = 'supabase/production-migrations/inventario-fase4/R35b_deshacer_inv35b_fusionar_recetas_servidor.sql';
const MIG = await leerSiExiste(RUTA_MIG);
const DESHACER = await leerSiExiste(RUTA_DESHACER);
const MIG_INV35 = await leer('supabase/migrations/20261226140000_inv35_fusionar_productos.sql');
const MIG_INV13 = [
  await leer('supabase/migrations/20261227100000_inv13_recetas_servidor.sql'),
  await leer('supabase/migrations/20261227110000_inv13b_recetas_venta.sql'),
  await leer('supabase/migrations/20261227120000_inv13c_recetas_venta_importe.sql'),
];
const FIRMA = 'public.inv35_fusionar_productos(text,text,text,text,text,text)';
// La función de INV-35 tal como está en QA (versión 20261223215109): md5 de su cuerpo.
const HUELLA_INV35 = '12798c1da8a1b302bf500f84f11b8adb';

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle && !ok ? ' — ' + detalle : ''}`);
}

const INV35 = definicion(MIG_INV35, 'public.inv35_fusionar_productos');
check('0. la función de INV-35 del repositorio es la de QA', md5(INV35.cuerpo) === HUELLA_INV35, md5(INV35.cuerpo));
const FUNCIONES = await cargarFunciones(check);

const unidad = (id, u, extra = {}) => ({ id, localId: 'L1', nombre: id, unidad: u, ...extra });
const LISTA = [
  unidad('PAN', 'unidad'), unidad('PAN2', 'unidad'), unidad('JAMON', 'kg'), unidad('JAMON2', 'kg'),
  unidad('TOMATE', 'kg'), unidad('TOMATE2', 'kg'), unidad('BOC', 'unidad'), unidad('BOC2', 'unidad'),
  unidad('REFRESCO', 'unidad'), unidad('REFRESCO2', 'unidad'), unidad('SAL2', 'kg'),
  { id: 'SAL', nombre: 'Sal (sin local)', unidad: 'kg' },
];
const PEDIDOS = [{ id: 'P1', localId: 'L1', estado: 'Pendiente', items: [{ productoId: 'TOMATE', cantidad: 2 }] }];
const extraInv35 = `
  create table public.catalogo_tpv_productos (empresa_id text, local_id text, producto_id text, currency_code text, activo boolean,
    version bigint not null default 1, updated_at timestamptz not null default now(), primary key (empresa_id, local_id, producto_id, currency_code));
  insert into public.catalogo_tpv_productos (empresa_id, local_id, producto_id, currency_code, activo) values
    ('E1','L1','PAN','EUR',true), ('E1','L1','BOC','EUR',true), ('E1','L1','REFRESCO','EUR',true);
  create table public.almacen_kv (empresa_id text, local_id text, key text, value jsonb, updated_at timestamptz default now(), primary key (empresa_id, key));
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
    ('E1', null, 'pedidos', '${JSON.stringify(PEDIDOS)}');
  grant select on public.almacen_kv to authenticated;
  create function private.pm08_validar_operation_id(p text) returns text language plpgsql immutable as $$
    begin if p is null or p !~ '^[A-Za-z0-9:._-]{8,200}$' then raise exception 'operation_id_invalido'; end if; return p; end $$;
`;
const STOCK_EXTRA = [
  ['L1', 'PAN2', 4, 0, false, 0], ['L1', 'JAMON2', 1, 0, true, 3], ['L1', 'TOMATE', 1, 0, true, 3], ['L1', 'TOMATE2', 1, 0, true, 3],
  ['L1', 'BOC2', 1, 0, false, 0], ['L1', 'REFRESCO2', 1, 0, false, 0], ['L1', 'SAL', 0.5, 0, true, 3], ['L1', 'SAL2', 0.2, 0, true, 3],
];

// Base con INV-13 (las tres migraciones, como en producción), INV-35 y dos recetas en el servidor.
async function preparar({ conInv35 = true } = {}) {
  const { db, error } = await montarAndamio(FUNCIONES);
  if (error) return { error };
  for (const m of MIG_INV13) { const r = await exec(db, m); if (!r.ok) return { error: 'INV-13: ' + r.error }; }
  let r = await exec(db, extraInv35);
  if (!r.ok) return { error: 'extra INV-35: ' + r.error };
  if (conInv35) { r = await exec(db, MIG_INV35); if (!r.ok) return { error: 'INV-35: ' + r.error }; }
  await sembrarStock(db);
  await sembrarStock(db, STOCK_EXTRA);
  const u = utilidades(db);
  r = await u.guardar(ENC, 'BOC', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 1 }, { productoId: 'JAMON', cantidad: 0.08 }, { productoId: 'TOMATE', cantidad: 0.05 }]);
  if (!r.ok) return { error: 'receta BOC: ' + r.error };
  r = await u.guardar(OTRO, 'TOSTADA3', 'AL_MOMENTO', 1, [{ productoId: 'SAL', cantidad: 0.002 }], 'L3');
  if (!r.ok) return { error: 'receta de L3: ' + r.error };
  return { db, ...u };
}
let nOp = 0;
const fusionar = (db, uid, origen, destino, local = 'L1') => como(db, uid,
  'select public.inv35_fusionar_productos($1,$2,$3,$4,$5,$6) r', [`fusion.prueba.${++nOp}`, 'E1', local, origen, destino, 'Creado dos veces']);
const lista = async (db) => (await db.query(`select value from public.almacen_kv where empresa_id='E1' and key='productos'`)).rows[0].value;
const foto = async (db) => JSON.stringify([
  (await db.query('select producto_id, almacen::float a, piso::float p from public.stock_ubicacion order by local_id, producto_id')).rows,
  await lista(db),
  (await db.query('select count(*)::int n from public.stock_operaciones')).rows[0].n,
  (await db.query('select count(*)::int n from public.inv35_productos_fusionados')).rows[0].n,
  (await db.query(`select producto_id, activo from public.catalogo_tpv_productos order by producto_id`)).rows,
]);
const cuerpoActual = async (db) => (await db.query(`select prosrc from pg_proc where oid = to_regprocedure($1)`, [FIRMA])).rows[0]?.prosrc ?? null;

// 1. El hueco, sin este arreglo
{
  const b = await preparar();
  check('1. base con INV-13, INV-35 y recetas en el servidor', !b.error, b.error);
  if (!b.error) {
    await b.interruptor(true);
    const f = await fusionar(b.db, PROP, 'PAN', 'PAN2');
    check('1a. hoy el pan del bocadillo se puede fusionar (el hueco)', f.ok, f.error);
    const v = await b.vender('BOC', 1);
    const falt = (await b.faltantes(consumo(v.id))) || [];
    check('1b. y al vender el bocadillo, el pan fusionado sale como faltante',
      v.ok && falt.some((x) => x.producto_id === 'PAN'), JSON.stringify(falt));
    check('1c. y el pan que se quedó (4 + 15) no baja', (await b.stock('PAN2'))?.t === 19, JSON.stringify(await b.stock('PAN2')));
  }
}

// 2. Comprobación previa
const sinInv35 = await preparar({ conInv35: false });
check('2. base sin INV-35', !sinInv35.error, sinInv35.error);
let x = await exec(sinInv35.db, MIG || 'select 1/0');
check('2a. sin INV-35 la migración se niega', !x.ok && /INV35B_PREFLIGHT:falta_inv35/.test(x.error), x.error);

const B = await preparar();
check('base con INV-35', !B.error, B.error);
const { db, interruptor, vender, stock, faltantes } = B;
x = await exec(db, DESHACER || 'select 1/0');
check('2b. el «deshacer» se niega si el arreglo no está', !x.ok && /INV35B_DESHACER:no_instalada/.test(x.error), x.error);
await exec(db, 'alter table public.inv13_recetas rename to inv13_recetas_aparte');
x = await exec(db, MIG || 'select 1/0');
check('2c. sin las recetas del servidor (INV-13) se niega', !x.ok && /INV35B_PREFLIGHT:falta_inv13/.test(x.error), x.error);
await exec(db, 'alter table public.inv13_recetas_aparte rename to inv13_recetas');
await exec(db, `create or replace function ${FIRMA.replace(/\(.*/, '')}(p_operation_id text, p_empresa_id text, p_local_id text,
  p_origen_id text, p_destino_id text, p_motivo text default '') returns jsonb language plpgsql security definer set search_path = '' as $$ begin return '{}'::jsonb; end $$`);
x = await exec(db, MIG || 'select 1/0');
check('2d. si la función de INV-35 no es la esperada se niega', !x.ok && /INV35B_PREFLIGHT:funcion_distinta/.test(x.error), x.error);
x = await exec(db, INV35.sentencia.replace(/^create\s+function/i, 'create or replace function'));
check('función de INV-35 repuesta', x.ok && md5(await cuerpoActual(db)) === HUELLA_INV35, x.error);
x = await exec(db, MIG || 'select 1/0');
check('2e. se aplica', x.ok, x.error);
const HUELLA_NUEVA = md5(await cuerpoActual(db) || '');
x = await exec(db, MIG || 'select 1/0');
check('2f. no se aplica dos veces', !x.ok && /INV35B_PREFLIGHT:ya_aplicada/.test(x.error), x.error);

// 3. No se fusiona un producto de una receta del servidor
await interruptor(true);
let antes = await foto(db);
let f = await fusionar(db, PROP, 'PAN', 'PAN2');
check('3a. el pan (ingrediente del bocadillo) no se fusiona: producto_en_uso:recetas',
  !f.ok && /producto_en_uso:recetas(\s|$)/.test(f.error), f.error);
check('3b. y no cambia nada', (await foto(db)) === antes);
f = await fusionar(db, ENC, 'BOC', 'BOC2');
check('3c. el bocadillo (plato con receta) no se fusiona', !f.ok && /producto_en_uso:recetas(\s|$)/.test(f.error), f.error);
f = await fusionar(db, PROP, 'SAL', 'SAL2');
check('3d. la sal sin local, ingrediente de una receta de otro local, no se fusiona',
  !f.ok && /producto_en_uso:recetas(\s|$)/.test(f.error), f.error);
check('3e. nada ha cambiado tras los tres rechazos', (await foto(db)) === antes);

// 4. Receta y pedido pendiente a la vez
f = await fusionar(db, PROP, 'TOMATE', 'TOMATE2');
check('4. el tomate (receta y pedido pendiente) dice los dos sitios una vez', !f.ok && /producto_en_uso:recetas,pedidos(\s|$)/.test(f.error), f.error);

// 5. Lo demás se sigue fusionando, también hacia un ingrediente
f = await fusionar(db, PROP, 'REFRESCO', 'REFRESCO2');
check('5a. un producto fuera de recetas se fusiona', f.ok, f.error);
check('5b. con su stock en el que se queda', (await stock('REFRESCO'))?.t === 0 && (await stock('REFRESCO2'))?.t === 3,
  JSON.stringify([await stock('REFRESCO'), await stock('REFRESCO2')]));
f = await fusionar(db, ENC, 'JAMON2', 'JAMON');
check('5c. el repetido de un ingrediente se fusiona en el ingrediente', f.ok, f.error);
check('5d. el jamón junta los dos stocks', (await stock('JAMON'))?.t === 3, JSON.stringify(await stock('JAMON')));
const v = await vender('BOC', 1);
const falt = (await faltantes(consumo(v.id))) || [];
check('5e. al vender, la receta descuenta del jamón que se quedó, sin faltante de jamón',
  v.ok && (await stock('JAMON'))?.t === 2.92 && !falt.some((y) => y.producto_id === 'JAMON'), JSON.stringify([await stock('JAMON'), falt]));

// 6. Sin la receta, el ingrediente ya se puede fusionar
let r = await como(db, ENC, 'select public.inv13_borrar_receta($1,$2,$3) r', ['E1', 'L1', 'BOC']);
check('receta del bocadillo borrada', r.ok, r.error);
f = await fusionar(db, PROP, 'PAN', 'PAN2');
check('6. sin la receta, el pan se fusiona', f.ok && (await stock('PAN'))?.t === 0, f.error || JSON.stringify(await stock('PAN')));

// 7. Permisos
const p = (await db.query(`select prosecdef, proconfig, has_function_privilege('anon', oid, 'execute') anon,
  has_function_privilege('authenticated', oid, 'execute') auth from pg_proc where oid = to_regprocedure($1)`, [FIRMA])).rows[0];
check('7. solo authenticated, security definer y search_path vacío',
  p && p.prosecdef === true && JSON.stringify(p.proconfig) === JSON.stringify(['search_path=""']) && p.anon === false && p.auth === true,
  JSON.stringify(p));

// 8. Deshacer
x = await exec(db, DESHACER || 'select 1/0');
check('8a. el «deshacer» se aplica', x.ok, x.error);
check('8b. y deja la función exactamente como la de INV-35', md5(await cuerpoActual(db) || '') === HUELLA_INV35);
const p2 = (await db.query(`select prosecdef, has_function_privilege('anon', oid, 'execute') anon,
  has_function_privilege('authenticated', oid, 'execute') auth from pg_proc where oid = to_regprocedure($1)`, [FIRMA])).rows[0];
check('8c. con los mismos permisos', p2 && p2.prosecdef && !p2.anon && p2.auth, JSON.stringify(p2));
x = await exec(db, MIG || 'select 1/0');
check('8d. se puede volver a aplicar', x.ok && md5(await cuerpoActual(db) || '') === HUELLA_NUEVA, x.error);

console.log(`\nINV35B_FUSIONAR_RECETAS=${fallos ? 'FAIL' : 'PASS'}`);
process.exit(fallos ? 1 : 0);
