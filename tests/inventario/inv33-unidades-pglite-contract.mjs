/**
 * Contrato PGlite de supabase/migrations/20261228100000_inv33_unidades_equivalentes.sql
 *
 *   node tests/inventario/inv33-unidades-pglite-contract.mjs
 *
 * INV-33 (fase 5, entrega 1). «Fusionar» comparaba la unidad letra a letra: un producto en «KGR» y su
 * repetido en «kg», o «ud» y «unidad», no se podían juntar.
 *
 *   1. El hueco, sin este arreglo: KGR y kg son «unidades_distintas».
 *   2. Comprobación previa: necesita INV-35b sin cambios; no se aplica dos veces.
 *   3. private.inv33_unidad_canonica da lo mismo que unidadCanonicaINV33 del programa (misma lista).
 *   4. Se fusionan KGR → kg y ud → unidad, con el stock junto. kg y g, y CA y caja, siguen sin fusionarse.
 *      Un stock con decimales no entra en un producto que no los admite (destino_sin_decimales) y no cambia nada.
 *   5. Lo demás de «Fusionar» no cambia: recetas y permisos.
 *   6. La función nueva no se puede llamar desde la web.
 *   7. «Deshacer» deja la función exactamente como la de INV-35b y se puede volver a aplicar.
 */
import { leer, leerSiExiste, md5, cargarFunciones, exec, montar, sembrarStock, como, utilidades, PROP, ENC } from '../helpers/inv13-venta-andamio.mjs';

const MIG = await leerSiExiste('supabase/migrations/20261228100000_inv33_unidades_equivalentes.sql');
const DESHACER = await leerSiExiste('supabase/production-migrations/inventario-fase5/R33_deshacer_inv33_unidades_equivalentes.sql');
const PREVIAS = [];
for (const f of ['20261227100000_inv13_recetas_servidor', '20261227110000_inv13b_recetas_venta', '20261227120000_inv13c_recetas_venta_importe']) {
  PREVIAS.push(await leer(`supabase/migrations/${f}.sql`));
}
const MIG_INV35 = await leer('supabase/migrations/20261226140000_inv35_fusionar_productos.sql');
const MIG_INV35B = await leer('supabase/migrations/20261227130000_inv35b_fusionar_recetas_servidor.sql');
const FIRMA = 'public.inv35_fusionar_productos(text,text,text,text,text,text)';
const HUELLA_INV35B = 'aa736e1426d6b38ecd48fc6491abc3f5';

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle && !ok ? ' — ' + detalle : ''}`);
}
const FUNCIONES = await cargarFunciones(check);

const p = (id, unidad) => ({ id, localId: 'L1', nombre: id, ...(unidad === null ? {} : { unidad }) });
const LISTA = [p('HARINA', 'KGR'), p('HARINA2', 'kg'), p('VASO', 'ud'), p('VASO2', 'unidad'), p('SINU', null), p('SINU2', 'UDS.'),
  p('SAL', 'kg'), p('SALG', 'g'), p('AGUA', 'CA'), p('AGUA2', 'caja'), p('PAN', 'ud'), p('PAN2', 'unidad'), p('CARNE', 'kg'), p('CARNE2', 'KGR'), p('BOC', 'unidad'), p('JAMON', 'kg')];
const extra = `
  create table public.catalogo_tpv_productos (empresa_id text, local_id text, producto_id text, currency_code text, activo boolean,
    version bigint not null default 1, updated_at timestamptz not null default now(), primary key (empresa_id, local_id, producto_id, currency_code));
  create table public.almacen_kv (empresa_id text, local_id text, key text, value jsonb, updated_at timestamptz default now(), primary key (empresa_id, key));
  insert into public.almacen_kv (empresa_id, local_id, key, value) values ('E1', null, 'productos', '${JSON.stringify(LISTA)}');
  create function private.pm08_validar_operation_id(p text) returns text language plpgsql immutable as $$
    begin if p is null or p !~ '^[A-Za-z0-9:._-]{8,200}$' then raise exception 'operation_id_invalido'; end if; return p; end $$;
  create function private.abc_productos_solo_rpc() returns trigger language plpgsql as $$ begin return new; end $$;
  create trigger abc_productos_solo_rpc before insert or update on public.almacen_kv for each row execute function private.abc_productos_solo_rpc();
`;
const { db, error } = await montar(FUNCIONES);
check('base', !error, error);
const correr = async (sql, nombre) => { const r = await exec(db, sql); if (!r.ok) check(nombre, false, r.error); };
for (const [i, m] of PREVIAS.entries()) await correr(m, `INV-13 (${i})`);
await correr(extra, 'extra');
await correr(MIG_INV35, 'INV-35');
await sembrarStock(db);
await sembrarStock(db, [['L1', 'HARINA', 2, 0, false, 0], ['L1', 'HARINA2', 1.5, 0, true, 3], ['L1', 'VASO', 4, 0, false, 0], ['L1', 'VASO2', 3, 0, false, 0],
  ['L1', 'SINU', 1, 0, false, 0], ['L1', 'SINU2', 1, 0, false, 0], ['L1', 'SAL', 1, 0, true, 3], ['L1', 'SALG', 1, 0, true, 3],
  ['L1', 'AGUA', 1, 0, false, 0], ['L1', 'AGUA2', 1, 0, false, 0], ['L1', 'PAN2', 1, 0, false, 0], ['L1', 'CARNE', 1, 0.5, true, 3], ['L1', 'CARNE2', 2, 0, false, 0]]);
const { guardar, stock } = utilidades(db);
let r = await guardar(ENC, 'BOC', 'AL_MOMENTO', 1, [{ productoId: 'PAN', cantidad: 1 }]);
check('receta del bocadillo', r.ok, r.error);

let n = 0;
const fusionar = (uid, o, d) => como(db, uid, 'select public.inv35_fusionar_productos($1,$2,$3,$4,$5,$6) r', [`fusion.inv33.${++n}00`, 'E1', 'L1', o, d, '']);
const huella = async () => md5((await db.query('select prosrc from pg_proc where oid = to_regprocedure($1)', [FIRMA])).rows[0]?.prosrc || '');
const permisos = async (f) => (await db.query(`select prosecdef d, proconfig c, has_function_privilege('anon', oid, 'execute') an, has_function_privilege('authenticated', oid, 'execute') au
  from pg_proc where oid = to_regprocedure($1)`, [f])).rows[0];

// 2. Comprobación previa
let x = await exec(db, MIG || 'select 1/0');
check('2a. sin INV-35b se niega', !x.ok && /INV33_PREFLIGHT:funcion_distinta/.test(x.error), x.error);
await correr(MIG_INV35B, 'INV-35b');
x = await exec(db, DESHACER || 'select 1/0');
check('2b. el «deshacer» se niega si no está', !x.ok && /INV33_DESHACER:no_instalada/.test(x.error), x.error);

// 1. El hueco
let f = await fusionar(PROP, 'HARINA', 'HARINA2');
check('1. hoy KGR y kg no se pueden fusionar (el hueco)', !f.ok && /unidades_distintas/.test(f.error), f.error);

x = await exec(db, MIG || 'select 1/0');
check('2c. se aplica', x.ok, x.error);
if (!x.ok) { console.log('\nINV33_UNIDADES_PGLITE=FAIL'); process.exit(1); }
const HUELLA_NUEVA = await huella();
x = await exec(db, MIG);
check('2d. no se aplica dos veces', !x.ok && /INV33_PREFLIGHT:ya_aplicada/.test(x.error), x.error);

// 3. Misma lista que el programa
{
  const src = (await leer('fuente.js')).replace(/\r\n/g, '\n');
  const i = src.indexOf('var EQUIVALENCIAS_UNIDAD_INV33 = '), j = src.indexOf('\n}\n', src.indexOf('function unidadCanonicaINV33('));
  const M = new Function(src.slice(i, j + 3) + '\nreturn { EQUIVALENCIAS_UNIDAD_INV33, unidadCanonicaINV33 };')();
  const formas = Object.entries(M.EQUIVALENCIAS_UNIDAD_INV33).flatMap(([k, v]) => [k, ...v]);
  const casos = [...new Set([...formas, ...formas.map((u) => ` ${u.toUpperCase()}. `), 'CA', 'Bandeja', 'media caja', '\tkg\n', '...', 'k.g'])];
  const filas = (await db.query('select u, private.inv33_unidad_canonica(u) c from unnest($1::text[]) u', [casos])).rows;
  const mal = filas.filter((y) => y.c !== M.unidadCanonicaINV33(y.u));
  check(`3a. ${casos.length} formas: el servidor y el programa coinciden`, filas.length === casos.length && mal.length === 0, JSON.stringify(mal));
  check('3b. sin unidad es «unidad»', (await db.query('select private.inv33_unidad_canonica(null) c')).rows[0].c === 'unidad');
  const def = (await db.query(`select prosrc from pg_proc where proname = 'inv33_unidad_canonica'`)).rows[0].prosrc;
  const enServidor = [...def.matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
  const deMas = enServidor.filter((u) => !formas.includes(u));
  check('3c. el servidor no acepta formas que el programa no conoce', deMas.length === 0, deMas.join());
}

// 4. Fusiones
f = await fusionar(PROP, 'HARINA', 'HARINA2');
check('4a. KGR se fusiona en kg y junta el stock', f.ok && (await stock('HARINA2'))?.t === 3.5 && (await stock('HARINA'))?.t === 0, f.error || JSON.stringify(await stock('HARINA2')));
f = await fusionar(ENC, 'VASO', 'VASO2');
check('4b. ud se fusiona en unidad', f.ok && (await stock('VASO2'))?.t === 7, f.error);
f = await fusionar(ENC, 'SINU', 'SINU2');
check('4c. sin unidad y «UDS.», también', f.ok && (await stock('SINU2'))?.t === 2, f.error);
f = await fusionar(PROP, 'SAL', 'SALG');
check('4d. kg y g no se fusionan: habría que convertir', !f.ok && /unidades_distintas/.test(f.error), f.error);
f = await fusionar(PROP, 'AGUA', 'AGUA2');
check('4e. «CA» y «caja» tampoco: primero se aclara', !f.ok && /unidades_distintas/.test(f.error), f.error);

f = await fusionar(PROP, 'CARNE', 'CARNE2');
check('4f. 1,5 kg no entran en un producto sin decimales, y no cambia nada', !f.ok && /destino_sin_decimales/.test(f.error)
  && (await stock('CARNE'))?.t === 1.5 && (await stock('CARNE2'))?.t === 2, f.error || JSON.stringify(await stock('CARNE2')));
await exec(db, "update public.stock_ubicacion set fraccionable = true, precision_cantidad = 3 where producto_id = 'CARNE2'");
f = await fusionar(PROP, 'CARNE', 'CARNE2');
check('4g. con los decimales activados, sí', f.ok && (await stock('CARNE2'))?.t === 3.5, f.error);

// 5. Lo demás no cambia
f = await fusionar(PROP, 'PAN', 'PAN2');
check('5. un ingrediente de una receta sigue sin fusionarse', !f.ok && /producto_en_uso:recetas(\s|$)/.test(f.error), f.error);
let q = await permisos(FIRMA);
check('5b. mismos permisos', q.d === true && JSON.stringify(q.c) === '["search_path=\\"\\""]' && !q.an && q.au, JSON.stringify(q));

// 6.
q = await permisos('private.inv33_unidad_canonica(text)');
check('6. la función auxiliar no se llama desde la web', q && !q.an && !q.au && q.d === false, JSON.stringify(q));

// 7. Deshacer
x = await exec(db, DESHACER);
check('7a. el «deshacer» deja la función como la de INV-35b y quita la auxiliar',
  x.ok && (await huella()) === HUELLA_INV35B && !(await permisos('private.inv33_unidad_canonica(text)')), x.error);
q = await permisos(FIRMA);
check('7b. con los mismos permisos', q.d && !q.an && q.au, JSON.stringify(q));
x = await exec(db, MIG);
check('7c. se puede volver a aplicar', x.ok && (await huella()) === HUELLA_NUEVA, x.error);

console.log(`\nINV33_UNIDADES_PGLITE=${fallos ? 'FAIL' : 'PASS'}`);
process.exit(fallos ? 1 : 0);
