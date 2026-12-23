/**
 * Contrato PGlite de la migración
 *   supabase/migrations/20261222200000_producto_precio_historial.sql
 *
 *   node tests/rediseno/producto-precio-historial-pglite-contract.mjs
 *
 * Auditoría de Productos (22/12/2026), sección 4: historial de cambios de precio y de coste.
 * Qué se fija:
 *   1. Al cambiar la lista de productos se apuntan los cambios de precioVenta, costo, ivaVenta e
 *      ivaCompra (anterior, nuevo, quién); números y textos «0,60» valen igual.
 *   2. No se apunta nada si no cambia el valor, si solo cambia el orden, si cambia otro campo
 *      o si cambia otra clave del almacén. Un producto nuevo apunta su primer precio.
 *   3. La tabla no se lee directamente; la función de lectura exige permiso de lectura de la
 *      lista (y del local del producto), devuelve lo más reciente primero y respeta el límite.
 *   4. Permisos: solo `authenticated` ejecuta la lectura; la función del disparador no es invocable.
 *   5. Aplicarla dos veces falla en la comprobación previa (no reaplica a ciegas).
 *
 * Las funciones de permisos son dobles controlados por ajustes de sesión.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261222200000_producto_precio_historial.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function intenta(db, sql, params) {
  try { return { ok: true, filas: (await db.query(sql, params)).rows }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}

const E = 'EMP-H', L = 'LOC-H', L2 = 'LOC-OTRO', UID = '22222222-2222-4222-8222-222222222222';
const db = new PGlite();
await db.exec(`
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true),'')::uuid $$;
  -- Doble: permiso de lectura si t.permiso='si' y, si hay local, que sea L.
  create function private.plataforma_kv_permitido(p_empresa text, p_local text, p_key text, p_accion text)
    returns boolean language sql stable as $$
    select coalesce(current_setting('t.permiso', true),'')='si' and p_empresa='${E}' and p_key='productos'
       and p_accion='leer' and (p_local is null or p_local='${L}') $$;
  create table public.almacen_kv (key text not null, value jsonb, updated_at timestamptz default now(),
    empresa_id text not null, local_id text, primary key (empresa_id, key));
  grant usage on schema public, private, auth to authenticated, anon;
  grant select, insert, update on public.almacen_kv to authenticated;
`);
await db.exec(`select set_config('t.uid','${UID}',false)`);
await db.exec(MIG);
check('la migración se aplica', true);

const lista = (productos) => JSON.stringify(productos);
const base = [
  { id: 'P1', nombre: 'Agua', localId: L, precioVenta: 1, costo: '0.5', ivaVenta: 10, ivaCompra: 10, stock: 5 },
  { id: 'P2', nombre: 'Café', localId: L2, precioVenta: 1.3, costo: 0.2, ivaVenta: 10, ivaCompra: 10 },
];
await db.query(`insert into public.almacen_kv(key,value,empresa_id) values ('productos',$1::jsonb,$2)`, [lista(base), E]);
await db.query(`insert into public.almacen_kv(key,value,empresa_id) values ('proveedores','[]'::jsonb,$1)`, [E]);
const cuenta = async () => Number((await db.query(`select count(*) n from public.producto_precio_historial`)).rows[0].n);
check('al dar de alta la fila no se apunta nada', (await cuenta()) === 0);

const actualizar = (productos) => db.query(`update public.almacen_kv set value=$1::jsonb where empresa_id=$2 and key='productos'`, [lista(productos), E]);

// 1. Cambios de precio y coste (número y texto con coma)
await actualizar([{ ...base[0], precioVenta: 1.2, costo: '0,60' }, base[1]]);
let filas = (await db.query(`select producto_id, campo, valor_anterior::text a, valor_nuevo::text b, actor_user_id::text u, local_id from public.producto_precio_historial order by id`)).rows;
check('se apuntan precio y coste', filas.length === 2, JSON.stringify(filas));
check('precio 1 → 1.2', filas.some((f) => f.campo === 'precioVenta' && f.a === '1' && f.b === '1.2' && f.producto_id === 'P1' && f.local_id === L));
check('coste «0.5» → «0,60» se lee como número', filas.some((f) => f.campo === 'costo' && Number(f.a) === 0.5 && Number(f.b) === 0.6));
check('se apunta quién lo cambió', filas.every((f) => f.u === UID));

// 2. Lo que no se apunta
await actualizar([{ ...base[0], precioVenta: 1.2, costo: 0.6, nombre: 'Agua grande', stock: 99 }, base[1]]);
check('mismo valor (texto→número), otro nombre o stock: nada', (await cuenta()) === 2, String(await cuenta()));
await actualizar([base[1], { ...base[0], precioVenta: 1.2, costo: 0.6, nombre: 'Agua grande', stock: 99 }]);
check('solo cambiar el orden: nada', (await cuenta()) === 2);
await db.query(`update public.almacen_kv set value='[{"id":"X","precioVenta":9}]'::jsonb where empresa_id=$1 and key='proveedores'`, [E]);
check('otra clave del almacén: nada', (await cuenta()) === 2);

// Producto nuevo con precio y otro sin precio
await actualizar([base[1], { ...base[0], precioVenta: 1.2, costo: 0.6 }, { id: 'P3', nombre: 'Nuevo', localId: L, precioVenta: '2,50' }, { id: 'P4', nombre: 'Sin precio', localId: L }]);
filas = (await db.query(`select producto_id, campo, valor_anterior, valor_nuevo::text b from public.producto_precio_historial where producto_id in ('P3','P4')`)).rows;
check('producto nuevo apunta su primer precio y nada más', filas.length === 1 && filas[0].producto_id === 'P3' && filas[0].campo === 'precioVenta' && filas[0].valor_anterior === null && Number(filas[0].b) === 2.5, JSON.stringify(filas));
// IVA y vuelta a vacío
await actualizar([base[1], { ...base[0], precioVenta: 1.2, costo: 0.6, ivaVenta: 21 }, { id: 'P3', nombre: 'Nuevo', localId: L, precioVenta: '' }, { id: 'P4', nombre: 'Sin precio', localId: L }]);
filas = (await db.query(`select producto_id, campo, valor_anterior::text a, valor_nuevo from public.producto_precio_historial order by id desc limit 2`)).rows;
check('IVA 10 → 21 y precio que se borra (2,50 → vacío)', filas.some((f) => f.campo === 'ivaVenta' && f.a === '10') && filas.some((f) => f.producto_id === 'P3' && f.valor_nuevo === null), JSON.stringify(filas));

// 3. Lectura
await db.exec(`set role authenticated`);
const directa = await intenta(db, `select * from public.producto_precio_historial`);
check('authenticated no lee la tabla directamente', !directa.ok && /permission denied/i.test(directa.error), directa.error);
const sinPermiso = await intenta(db, `select public.abc_producto_precio_historial($1,$2) r`, [E, 'P1']);
check('sin permiso de lectura: rechazado', !sinPermiso.ok && /abc_precio_historial_no_autorizado/.test(sinPermiso.error), sinPermiso.error);
await db.exec(`select set_config('t.permiso','si',false)`);
const lectura = await intenta(db, `select public.abc_producto_precio_historial($1,$2) r`, [E, 'P1']);
const r = lectura.ok ? lectura.filas[0].r : null;
check('con permiso: ok y cambios de P1', r && r.ok === true && r.cambios.length === 3, JSON.stringify(r));
check('lo más reciente primero (el IVA)', r && r.cambios[0].campo === 'ivaVenta' && Number(r.cambios[0].anterior) === 10 && Number(r.cambios[0].nuevo) === 21);
const limitada = await db.query(`select public.abc_producto_precio_historial($1,$2,1) r`, [E, 'P1']);
check('respeta el límite', limitada.rows[0].r.cambios.length === 1);
const otroLocal = await intenta(db, `select public.abc_producto_precio_historial($1,$2) r`, [E, 'P2']);
check('producto de un local sin acceso: rechazado', !otroLocal.ok && /no_autorizado/.test(otroLocal.error), otroLocal.error);
const otraEmpresa = await intenta(db, `select public.abc_producto_precio_historial($1,$2) r`, ['OTRA', 'P1']);
check('otra empresa: rechazado', !otraEmpresa.ok, otraEmpresa.error);
const vacio = await db.query(`select public.abc_producto_precio_historial($1,$2) r`, [E, 'P4']);
check('producto sin cambios: lista vacía', vacio.rows[0].r.ok === true && vacio.rows[0].r.cambios.length === 0);
await db.exec(`select set_config('t.uid','',false)`);
const anonimo = await intenta(db, `select public.abc_producto_precio_historial($1,$2) r`, [E, 'P1']);
check('sin usuario: rechazado', !anonimo.ok && /no_autorizado/.test(anonimo.error));
const trg = await intenta(db, `select private.precio_historial_registrar()`);
check('authenticated no puede invocar la función del disparador', !trg.ok, trg.error);
await db.exec(`reset role; select set_config('t.uid','${UID}',false)`);

// 4. Permisos declarados
const permisos = (await db.query(`select has_function_privilege('authenticated','public.abc_producto_precio_historial(text,text,integer)','execute') a,
  has_function_privilege('anon','public.abc_producto_precio_historial(text,text,integer)','execute') b,
  has_table_privilege('authenticated','public.producto_precio_historial','select') c,
  (select relrowsecurity from pg_class where oid='public.producto_precio_historial'::regclass) d`)).rows[0];
check('permisos: authenticated ejecuta, anon no, sin SELECT directo, RLS activa', permisos.a === true && permisos.b === false && permisos.c === false && permisos.d === true, JSON.stringify(permisos));

// 5. No se reaplica
const otraVez = await db.exec(MIG).then(() => ({ ok: true }), (e) => ({ ok: false, error: String(e && (e.message || e)) }));
check('aplicarla dos veces falla en la comprobación previa', !otraVez.ok && /PRECIO_HISTORIAL_PREFLIGHT_FALLO/.test(otraVez.error), otraVez.error);
try { await db.exec('rollback'); } catch (e) {}

// 6. Deshacer en producción (docs/plan-maestro/productos-produccion/DESHACER_P2_HISTORIAL.sql)
const DESHACER = await readFile(path.join(raiz, 'docs/plan-maestro/productos-produccion/DESHACER_P2_HISTORIAL.sql'), 'utf8');
const intentaDeshacer = (sql) => db.exec(sql).then(() => ({ ok: true }), async (e) => { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; });
const d1 = await intentaDeshacer(DESHACER);
const quedan = (await db.query(`select to_regclass('public.producto_precio_historial') t,
  to_regprocedure('public.abc_producto_precio_historial(text,text,integer)') f,
  to_regprocedure('private.precio_historial_registrar()') g,
  to_regprocedure('private.precio_historial_numero(jsonb)') h,
  (select count(*)::int from pg_trigger where tgname='producto_precio_historial_trg') d`)).rows[0];
check('deshacer quita tabla, funciones y disparador', d1.ok && !quedan.t && !quedan.f && !quedan.g && !quedan.h && quedan.d === 0, d1.error || JSON.stringify(quedan));
const d2 = await intentaDeshacer(DESHACER);
check('deshacer dos veces se niega', !d2.ok && /DESHACER_P2_PREFLIGHT:no_esta_aplicado/.test(d2.error), d2.error);
const re1 = await intentaDeshacer(MIG);
check('tras deshacer se puede volver a aplicar', re1.ok, re1.error);

await db.close();
if (fallos) { console.log(`PRODUCTO_PRECIO_HISTORIAL_PGLITE=FAIL (${fallos})`); process.exit(1); }
console.log('PRODUCTO_PRECIO_HISTORIAL_PGLITE=PASS');
