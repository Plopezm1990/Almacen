/**
 * Contrato PGlite de supabase/migrations/20261227100000_inv13_recetas_servidor.sql
 *
 *   node tests/inventario/inv13-recetas-servidor-pglite-contract.mjs
 *
 * INV-13 (fase 4, entrega 4, paso 1): las recetas pasan al servidor y cada local tiene un interruptor,
 * apagado, para que al vender se descuenten los ingredientes (eso llega en el paso 3).
 *   1. Comprobación previa y «deshacer» que se niega si no está instalada.
 *   2. Propietario o Encargado con acceso al local guardan una receta: «se fabrica antes» (FABRICADO)
 *      o «se prepara al momento» (AL_MOMENTO), con rendimiento e ingredientes. La respuesta dice qué
 *      ingredientes aún no tienen stock en el local (se apuntarán como faltantes al vender).
 *   3. Guardar lo mismo otra vez no cambia la versión; con otros datos, sube.
 *   4. Cajero/a y quien no tiene el local no pueden guardar ni borrar.
 *   5. Datos que no valen: modo, rendimiento, ingredientes vacíos, demasiados, sin producto, cantidad,
 *      ingrediente repetido, el propio producto como ingrediente.
 *   6. Un solo nivel: un plato «al momento» no lleva otro plato «al momento», y un ingrediente de un
 *      plato «al momento» no puede pasar a ser «al momento».
 *   7. Un producto tiene una sola receta por local: otra ficha no la pisa.
 *   8. Todos los del local leen las recetas; nadie las cambia a mano; otro local no se ve.
 *   9. Borrar una receta; borrarla otra vez no falla.
 *  10. Interruptor: apagado si nadie lo toca; solo el Propietario lo enciende o apaga; no se enciende en
 *      locales con stock por espacios.
 *  11. Permisos de ejecución: anon nada; authenticated solo las tres funciones públicas.
 *  12. «Deshacer»: se niega con el interruptor encendido en algún local; si no, lo quita todo.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261227100000_inv13_recetas_servidor.sql'), 'utf8');
const DESHACER = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase4/R13_deshacer_inv13_recetas_servidor.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e && (e.message || e)) }; }
}
const PROP = '11111111-1111-4111-8111-111111111111', ENC = '22222222-2222-4222-8222-222222222222',
  CAJ = '33333333-3333-4333-8333-333333333333', OTRO = '44444444-4444-4444-8444-444444444444';
const andamioSql = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  grant usage on schema private, auth to authenticated;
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
  create function private.pm07_puede_gestionar_stock() returns boolean language sql stable security definer as $$
    select coalesce(private.la_rol(), '') in ('Propietario','Encargado') $$;
  grant execute on all functions in schema private to authenticated;
  revoke execute on function private.pm07_puede_gestionar_stock() from public, authenticated;
  insert into public.sim_miembro values ('${PROP}','E1','L1','Propietario'), ('${PROP}','E1','L2','Propietario'),
    ('${ENC}','E1','L1','Encargado'), ('${ENC}','E1','L2','Encargado'), ('${CAJ}','E1','L1','Cajero/a'),
    ('${OTRO}','E1','L3','Encargado');
  create table public.stock_espacio_activacion (empresa_id text, local_id text, estado text);
  insert into public.stock_espacio_activacion values ('E1','L2','ACTIVO');
  create table public.stock_ubicacion (empresa_id text, local_id text, producto_id text, almacen numeric(18,6) not null default 0,
    piso numeric(18,6) not null default 0, primary key (empresa_id, local_id, producto_id), check (almacen >= 0), check (piso >= 0));
  insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso) values
    ('E1','L1','PAN',10,5), ('E1','L1','ACEITE',3,0), ('E1','L1','CAFE',2,0), ('E1','L1','LECHE',6,0), ('E1','L1','ZUMO',0,0);
`;
const db = new PGlite();
const andamio = await exec(db, andamioSql);
check('andamio', andamio.ok, andamio.error);

// 1
const d0 = await exec(db, DESHACER);
check('1a. el «deshacer» se niega si la migración no está instalada', !d0.ok && /INV13_DESHACER:no_instalada/.test(d0.error), d0.error);
const m1 = await exec(db, MIG);
check('1b. se aplica la migración', m1.ok, m1.error);
const m2 = await exec(db, MIG);
check('1c. comprobación previa: no se aplica dos veces', !m2.ok && /INV13_PREFLIGHT:ya_aplicada/.test(m2.error), m2.error);

async function como(uid, sql, params = []) {
  await db.exec(`update public.sim_usuario set uid = ${uid ? `'${uid}'` : 'null'}`);
  try {
    await db.exec('begin; set local role authenticated;');
    const r = await db.query(sql, params);
    await db.exec('commit');
    return { ok: true, r: r.rows[0] ? Object.values(r.rows[0])[0] : null, rows: r.rows };
  } catch (e) { try { await db.exec('rollback'); } catch (e2) {} return { ok: false, error: String(e.message || e) }; }
}
const guardar = (uid, producto, modo, rendimiento, componentes, { local = 'L1', ficha = null } = {}) =>
  como(uid, 'select public.inv13_guardar_receta($1,$2,$3,$4,$5,$6::jsonb,$7) r',
    ['E1', local, producto, modo, rendimiento, componentes === undefined ? null : JSON.stringify(componentes), ficha]);
const borrar = (uid, producto, local = 'L1') => como(uid, 'select public.inv13_borrar_receta($1,$2,$3) r', ['E1', local, producto]);
const interruptor = (uid, local, activo) => como(uid, 'select public.inv13_activar_recetas($1,$2,$3) r', ['E1', local, activo]);
const fila = async (producto, local = 'L1') => (await db.query(`select modo, rendimiento::float rendimiento, componentes, version, ficha_id,
  actualizado_por::text por from public.inv13_recetas where empresa_id = 'E1' and local_id = $1 and producto_id = $2`, [local, producto])).rows[0];

const TOSTADA = [
  { productoId: 'PAN', cantidad: 1, nombre: 'Pan', unidad: 'unidad', costoUnitario: 0.3 },
  { productoId: 'ACEITE', cantidad: 0.01 },
  { productoId: 'TOMATE', cantidad: 0.05 },
];

// 2 y 3
let r = await guardar(ENC, 'TOSTADA', 'AL_MOMENTO', 1, TOSTADA, { ficha: 'F1' });
let f = await fila('TOSTADA');
check('2a. el Encargado guarda una receta «al momento»', r.ok && r.r.ok === true && r.r.replayed === false && r.r.version === 1
  && f?.modo === 'AL_MOMENTO' && f.rendimiento === 1 && f.ficha_id === 'F1' && f.por === ENC, r.error || JSON.stringify([r.r, f]));
check('2b. guarda solo producto y cantidad de cada ingrediente, en el orden dado',
  JSON.stringify((f?.componentes || []).map((c) => [Object.keys(c).sort().join(','), c.productoId, c.cantidad]))
    === JSON.stringify([['cantidad,productoId', 'PAN', 1], ['cantidad,productoId', 'ACEITE', 0.01], ['cantidad,productoId', 'TOMATE', 0.05]]),
  JSON.stringify(f?.componentes));
check('2c. avisa de los ingredientes sin stock en el local', JSON.stringify(r.r?.sinStock) === '["TOMATE"]', JSON.stringify(r.r));
r = await guardar(ENC, 'TOSTADA', 'AL_MOMENTO', 1, TOSTADA, { ficha: 'F1' });
check('3a. guardar lo mismo no cambia la versión', r.ok && r.r.replayed === true && r.r.version === 1 && (await fila('TOSTADA')).version === 1, r.error || JSON.stringify(r.r));
r = await guardar(PROP, 'TOSTADA', 'AL_MOMENTO', 2, TOSTADA, { ficha: 'F1' });
f = await fila('TOSTADA');
check('3b. con otro rendimiento sube a la versión 2', r.ok && r.r.replayed === false && r.r.version === 2 && f.version === 2 && f.rendimiento === 2 && f.por === PROP,
  r.error || JSON.stringify([r.r, f]));
r = await guardar(PROP, 'TOSTADA', 'AL_MOMENTO', 1, TOSTADA.slice(0, 2), { ficha: 'F1' });
check('3c. sin el tomate: versión 3 y ya no hay ingredientes sin stock', r.ok && r.r.version === 3 && JSON.stringify(r.r.sinStock) === '[]', r.error || JSON.stringify(r.r));
r = await guardar(PROP, 'CHURROS', 'FABRICADO', 40, [{ productoId: 'PAN', cantidad: 2 }]);
check('2d. una receta «se fabrica antes» sin ficha también se guarda', r.ok && (await fila('CHURROS'))?.modo === 'FABRICADO' && (await fila('CHURROS')).ficha_id === null,
  r.error || JSON.stringify(r.r));

// 4
r = await guardar(CAJ, 'ZUMO_NAT', 'AL_MOMENTO', 1, [{ productoId: 'ZUMO', cantidad: 1 }]);
check('4a. Cajero/a no puede guardar recetas', !r.ok && /receta_no_autorizada/.test(r.error), r.error);
r = await guardar(OTRO, 'ZUMO_NAT', 'AL_MOMENTO', 1, [{ productoId: 'ZUMO', cantidad: 1 }]);
check('4b. sin acceso al local no se guarda', !r.ok && /receta_no_autorizada/.test(r.error), r.error);
r = await guardar(null, 'ZUMO_NAT', 'AL_MOMENTO', 1, [{ productoId: 'ZUMO', cantidad: 1 }]);
check('4c. sin sesión no se guarda', !r.ok && /receta_no_autorizada/.test(r.error), r.error);
r = await borrar(CAJ, 'TOSTADA');
check('4d. Cajero/a no puede borrar recetas', !r.ok && /receta_no_autorizada/.test(r.error) && (await fila('TOSTADA')) !== undefined, r.error);

// 5
const malos = [
  ['5a. modo que no existe', ['X', 'OTRO', 1, [{ productoId: 'PAN', cantidad: 1 }]], /modo_invalido/],
  ['5b. rendimiento 0', ['X', 'AL_MOMENTO', 0, [{ productoId: 'PAN', cantidad: 1 }]], /rendimiento_invalido/],
  ['5c. rendimiento negativo', ['X', 'AL_MOMENTO', -2, [{ productoId: 'PAN', cantidad: 1 }]], /rendimiento_invalido/],
  ['5d. rendimiento NaN', ['X', 'AL_MOMENTO', 'NaN', [{ productoId: 'PAN', cantidad: 1 }]], /rendimiento_invalido/],
  ['5e. sin ingredientes', ['X', 'AL_MOMENTO', 1, []], /componentes_invalidos/],
  ['5f. ingredientes que no son una lista', ['X', 'AL_MOMENTO', 1, { productoId: 'PAN', cantidad: 1 }], /componentes_invalidos/],
  ['5g. sin lista', ['X', 'AL_MOMENTO', 1, undefined], /componentes_invalidos/],
  ['5h. más de 50 ingredientes', ['X', 'AL_MOMENTO', 1, Array.from({ length: 51 }, (_, i) => ({ productoId: 'P' + i, cantidad: 1 }))], /componentes_invalidos/],
  ['5i. ingrediente sin producto', ['X', 'AL_MOMENTO', 1, [{ productoId: '  ', cantidad: 1 }]], /componentes_invalidos/],
  ['5j. cantidad 0', ['X', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 0 }]], /cantidad_invalida/],
  ['5k. cantidad negativa', ['X', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: -1 }]], /cantidad_invalida/],
  ['5l. cantidad en texto', ['X', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: '1' }]], /cantidad_invalida/],
  ['5m. ingrediente repetido', ['X', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 1 }, { productoId: 'PAN', cantidad: 2 }]], /ingrediente_repetido/],
  ['5n. el propio producto como ingrediente', ['X', 'AL_MOMENTO', 1, [{ productoId: 'X', cantidad: 1 }]], /receta_circular/],
  ['5o. sin producto que se vende', ['  ', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 1 }]], /producto_invalido/],
];
for (const [nombre, args, patron] of malos) {
  r = await guardar(ENC, ...args);
  check(nombre, !r.ok && patron.test(r.error), r.error || JSON.stringify(r.r));
}
check('5p. nada de lo anterior se ha guardado', (await fila('X')) === undefined);

// 6
r = await guardar(ENC, 'DESAYUNO', 'AL_MOMENTO', 1, [{ productoId: 'TOSTADA', cantidad: 1 }, { productoId: 'CAFE', cantidad: 0.008 }]);
check('6a. un plato «al momento» no lleva otro plato «al momento»', !r.ok && /ingrediente_al_momento/.test(r.error), r.error);
r = await guardar(ENC, 'PAN', 'AL_MOMENTO', 1, [{ productoId: 'LECHE', cantidad: 0.1 }]);
check('6b. un ingrediente de un plato «al momento» no pasa a ser «al momento»', !r.ok && /producto_es_ingrediente/.test(r.error), r.error);
r = await guardar(ENC, 'PAN', 'FABRICADO', 10, [{ productoId: 'LECHE', cantidad: 0.1 }]);
check('6c. pero sí puede tener receta «se fabrica antes»', r.ok, r.error);
r = await guardar(ENC, 'DESAYUNO', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 2 }, { productoId: 'ACEITE', cantidad: 0.02 },
  { productoId: 'CAFE', cantidad: 0.008 }, { productoId: 'LECHE', cantidad: 0.15 }, { productoId: 'ZUMO', cantidad: 0.25 }]);
check('6d. desayuno con varios ingredientes', r.ok && (await fila('DESAYUNO'))?.componentes.length === 5, r.error);

// 7
r = await guardar(ENC, 'TOSTADA', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 2 }], { ficha: 'F2' });
check('7a. otra ficha no pisa la receta del mismo producto', !r.ok && /producto_con_otra_receta/.test(r.error) && (await fila('TOSTADA')).ficha_id === 'F1', r.error);
r = await guardar(ENC, 'TOSTADA', 'AL_MOMENTO', 1, TOSTADA.slice(0, 2));
check('7b. sin ficha, se guarda y conserva la ficha que tenía', r.ok && (await fila('TOSTADA')).ficha_id === 'F1', r.error || JSON.stringify(await fila('TOSTADA')));

// 8
r = await como(CAJ, `select count(*)::int n from public.inv13_recetas where empresa_id = 'E1' and local_id = 'L1'`);
check('8a. Cajero/a ve las recetas de su local', r.ok && r.r === 4, r.error || JSON.stringify(r.rows));
r = await guardar(PROP, 'TOSTADA', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 1 }], { local: 'L2' });
const veL2 = await como(CAJ, `select count(*)::int n from public.inv13_recetas where local_id = 'L2'`);
check('8b. no ve las de un local que no tiene', r.ok && veL2.ok && veL2.r === 0, r.error || veL2.error || JSON.stringify(veL2.rows));
r = await como(ENC, `update public.inv13_recetas set rendimiento = 9 where producto_id = 'TOSTADA'`);
check('8c. nadie cambia las recetas a mano', !r.ok && /permission denied/i.test(r.error), r.error);
r = await como(PROP, `insert into public.inv13_recetas_local (empresa_id, local_id, activo, actualizado_por) values ('E1','L1',true,'${PROP}')`);
check('8d. nadie enciende el interruptor a mano', !r.ok && /permission denied/i.test(r.error), r.error);

// 9
r = await borrar(ENC, 'CHURROS');
check('9a. el Encargado borra una receta', r.ok && r.r.borrada === true && (await fila('CHURROS')) === undefined, r.error || JSON.stringify(r.r));
r = await borrar(ENC, 'CHURROS');
check('9b. borrarla otra vez no falla', r.ok && r.r.borrada === false, r.error || JSON.stringify(r.r));

// 10
const estado = (local) => como(CAJ, `select activo from public.inv13_recetas_local where empresa_id = 'E1' and local_id = $1`, [local]);
r = await estado('L1');
check('10a. apagado si nadie lo toca', r.ok && r.rows.length === 0, r.error || JSON.stringify(r.rows));
r = await interruptor(ENC, 'L1', true);
check('10b. el Encargado no lo enciende', !r.ok && /interruptor_no_autorizado/.test(r.error), r.error);
r = await interruptor(OTRO, 'L1', true);
check('10c. sin acceso al local tampoco', !r.ok && /interruptor_no_autorizado/.test(r.error), r.error);
r = await interruptor(PROP, 'L1', true);
const enc = await estado('L1');
check('10d. el Propietario lo enciende y Cajero/a lo ve encendido', r.ok && r.r.activo === true && enc.ok && enc.r === true, r.error || JSON.stringify([r.r, enc.rows]));
r = await interruptor(PROP, 'L2', true);
check('10e. no se enciende en un local con stock por espacios', !r.ok && /stock_espacial_no_soportado/.test(r.error), r.error);
r = await interruptor(PROP, 'L2', false);
check('10f. apagarlo en ese local sí se puede', r.ok && r.r.activo === false, r.error);
r = await interruptor(PROP, 'L1', null);
check('10g. hace falta decir encendido o apagado', !r.ok && /interruptor_invalido/.test(r.error), r.error);

// 11
const acl = (await db.query(`select
  has_function_privilege('anon','public.inv13_guardar_receta(text,text,text,text,numeric,jsonb,text)','execute') a1,
  has_function_privilege('authenticated','public.inv13_guardar_receta(text,text,text,text,numeric,jsonb,text)','execute') u1,
  has_function_privilege('anon','public.inv13_borrar_receta(text,text,text)','execute') a2,
  has_function_privilege('authenticated','public.inv13_borrar_receta(text,text,text)','execute') u2,
  has_function_privilege('anon','public.inv13_activar_recetas(text,text,boolean)','execute') a3,
  has_function_privilege('authenticated','public.inv13_activar_recetas(text,text,boolean)','execute') u3,
  has_table_privilege('anon','public.inv13_recetas','select') t1,
  has_table_privilege('anon','public.inv13_recetas_local','select') t2`)).rows[0];
check('11. permisos: anon nada; authenticated ejecuta las tres funciones', !acl.a1 && acl.u1 && !acl.a2 && acl.u2 && !acl.a3 && acl.u3 && !acl.t1 && !acl.t2, JSON.stringify(acl));

// 12
const d1 = await exec(db, DESHACER);
check('12a. con el interruptor encendido, el «deshacer» se niega', !d1.ok && /INV13_DESHACER:recetas_activas/.test(d1.error), d1.error);
await interruptor(PROP, 'L1', false);
const d2 = await exec(db, DESHACER);
const resto = (await db.query(`select to_regclass('public.inv13_recetas') t1, to_regclass('public.inv13_recetas_local') t2,
  to_regprocedure('public.inv13_guardar_receta(text,text,text,text,numeric,jsonb,text)') f1,
  to_regprocedure('public.inv13_borrar_receta(text,text,text)') f2,
  to_regprocedure('public.inv13_activar_recetas(text,text,boolean)') f3,
  (select count(*)::int from public.stock_ubicacion) s`)).rows[0];
check('12b. el «deshacer» lo quita todo y no toca el stock', d2.ok && !resto.t1 && !resto.t2 && !resto.f1 && !resto.f2 && !resto.f3 && resto.s === 5, d2.error || JSON.stringify(resto));
const m3 = await exec(db, MIG);
check('12c. después se puede volver a aplicar', m3.ok, m3.error);

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
