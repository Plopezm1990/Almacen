/**
 * INV-16 (fase 4, entrega 3, paso 3b): guardar un producto sin enviar la lista entera.
 *
 *   node tests/inventario/inv16d-guardado-parcial-pglite-contract.mjs
 *
 * El paso 3b no cambia la base: la función que ya está en QA y en producción
 * (abc_productos_guardar_lista, 6 argumentos → 4 argumentos) fusiona producto a producto y deja
 * intactos los productos que no vienen en el envío. Esta prueba carga esas funciones reales y fija
 * que un envío solo con los productos cambiados (y su versión anterior) es seguro:
 *   1. Con 5.000 productos, enviar la lista entera se rechaza (límite de 2.000); enviar solo el
 *      producto cambiado se guarda y no toca los otros 4.999.
 *   2. Dos personas con la misma base editan productos distintos a la vez: se guardan los dos.
 *   3. Si las dos tocan el mismo campo del mismo producto, el conflicto sigue saltando.
 *   4. Quitar un producto de la lista sigue sin admitirse.
 *   5. Un alta nueva se añade al final; un cambio de precio con su permiso de venta se aplica.
 *   6. Un envío vacío no cambia nada y devuelve la lista entera confirmada.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const leer = (f) => readFile(path.join(raiz, 'supabase/migrations', f), 'utf8');
const CUATRO = await leer('20261213100000_productos_empresaid_heredado_no_es_cambio_contexto.sql');
const SEIS = await leer('20261222210000_productos_guardar_lista_remoto_correcto.sql');
const SEIS_ANTERIOR = await leer('20261030143000_abc_p3c_stock_only_fast_path.sql');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + detalle : ''}`);
}
async function intenta(db, sql, params) {
  try { return { ok: true, filas: (await db.query(sql, params)).rows }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}

const E = 'EMP-P', L = 'LOC-P', UID = '44444444-4444-4444-8444-444444444444';
const db = new PGlite();
const andamio = await exec(db, `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  create function auth.uid() returns uuid language sql stable as $$ select '${UID}'::uuid $$;
  create function private.plataforma_kv_empresa_llamante(p text) returns text language sql stable as $$ select '${E}'::text $$;
  create function private.plataforma_kv_permitido(e text, l text, k text, a text) returns boolean language sql stable as $$ select e='${E}' and l='${L}' $$;
  create function private.la_tiene_local(p text, l text) returns boolean language sql stable as $$ select p='${E}' and l='${L}' $$;
  create function private.abc_catalogo_puede_gestionar(p text, l text) returns boolean language sql stable as $$ select true $$;
  create function public.abc_catalogo_guardar_productos(a text, b text, c text, d text, e jsonb) returns jsonb
    language sql as $$ select '{"ok":true,"productos":[]}'::jsonb $$;
  create table public.membresias_usuario (user_id uuid, empresa_id text, activo boolean);
  insert into public.membresias_usuario values ('${UID}','${E}',true);
  create table public.almacen_kv (key text, empresa_id text, value jsonb, updated_at timestamptz);
`);
check('andamio', andamio.ok, andamio.error);
check('se cargan las funciones reales del guardado', (await exec(db, CUATRO)).ok && (await exec(db, SEIS_ANTERIOR)).ok && (await exec(db, SEIS)).ok);
const huellas = (await db.query(`select md5(pg_get_functiondef('public.abc_productos_guardar_lista(text,jsonb,jsonb,jsonb,text,text)'::regprocedure)) h6,
  md5(pg_get_functiondef('public.abc_productos_guardar_lista(text,jsonb,jsonb,jsonb)'::regprocedure)) h4`)).rows[0];
check('son las mismas funciones que hay en QA y en producción', huellas.h4 === 'ef94da557d5c3d4cc8c671a97827e3b4', JSON.stringify(huellas));

const prod = (i, extra = {}) => ({ id: 'P' + i, nombre: 'Producto ' + i, empresaId: E, localId: L, precioVenta: 1 + (i % 7), costo: 0.5, stock: 10, categoria: 'C' + (i % 5), ...extra });
const reinicia = async (lista) => { await db.query('delete from public.almacen_kv'); await db.query(`insert into public.almacen_kv values ('productos',$1,$2::jsonb,now())`, [E, JSON.stringify(lista)]); };
let n = 0;
const guarda = (base, nuevo, venta = []) => intenta(db,
  `select public.abc_productos_guardar_lista($1,$2::jsonb,$3::jsonb,$4::jsonb,$5,$6) r`,
  ['op-inv16d-' + (++n), JSON.stringify(base), JSON.stringify(nuevo), JSON.stringify(venta), E, L]);
const nube = async () => (await db.query(`select value from public.almacen_kv where key='productos' and empresa_id=$1`, [E])).rows[0].value;
// jsonb reordena las claves de cada objeto: se compara con las claves ordenadas.
const canon = (x) => Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x;
const igual = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

// 1. 5.000 productos
const GRANDE = Array.from({ length: 5000 }, (_, i) => prod(i));
await reinicia(GRANDE);
const cambiado = { ...GRANDE[1234], costo: 0.75 };
const completa = await guarda(GRANDE, GRANDE.map((p) => (p.id === cambiado.id ? cambiado : p)));
check('1a. con 5.000 productos la lista entera se rechaza (límite de 2.000)', !completa.ok && /abc_productos_lista_invalida/.test(completa.error), completa.error);
const parcial = await guarda([GRANDE[1234]], [cambiado]);
const tras = await nube();
check('1b. enviando solo el producto cambiado se guarda', parcial.ok && parcial.filas[0].r.ok === true && parcial.filas[0].r.productos_cambiados === 1, parcial.error);
check('1c. los otros 4.999 quedan intactos y en su sitio', tras.length === 5000 && tras[1234].costo === 0.75
  && igual(tras.filter((p) => p.id !== 'P1234'), GRANDE.filter((p) => p.id !== 'P1234')));
check('1d. la respuesta trae la lista entera confirmada', parcial.ok && Array.isArray(parcial.filas[0].r.lista_confirmada) && parcial.filas[0].r.lista_confirmada.length === 5000);

// 2. dos personas, productos distintos, misma base
const LISTA = [prod(1), prod(2), prod(3)];
await reinicia(LISTA);
const a = await guarda([LISTA[0]], [{ ...LISTA[0], costo: 0.9 }]);
const b = await guarda([LISTA[1]], [{ ...LISTA[1], categoria: 'Nueva' }]);
let fin = await nube();
check('2. dos personas con productos distintos: ninguna pisa a la otra', a.ok && b.ok && fin[0].costo === 0.9 && fin[1].categoria === 'Nueva' && igual(fin[2], LISTA[2]), (a.error || '') + (b.error || ''));

// 3. mismo campo del mismo producto
await reinicia(LISTA);
const c1 = await guarda([LISTA[2]], [{ ...LISTA[2], costo: 0.6 }]);
const c2 = await guarda([LISTA[2]], [{ ...LISTA[2], costo: 0.7 }]);
check('3. el mismo campo del mismo producto sigue dando conflicto', c1.ok && !c2.ok && /conflicto_campo:P3:costo/.test(c2.error), c2.error);

// 4. quitar un producto
await reinicia(LISTA);
const q1 = await guarda([LISTA[0]], []);
check('4. quitar un producto de la lista sigue sin admitirse', !q1.ok && /borrado_fisico_no_admitido/.test(q1.error), q1.error);

// 5. alta y cambio de precio con permiso de venta
await reinicia(LISTA);
const alta = prod(9, { nombre: 'Alta nueva' });
const precio = { ...LISTA[1], precioVenta: 4.5 };
const a5 = await guarda([LISTA[1]], [precio, alta], [precio]);
fin = await nube();
check('5a. el alta se añade al final', a5.ok && fin.length === 4 && fin[3].id === 'P9', a5.error);
check('5b. el cambio de precio con permiso se aplica', a5.ok && fin[1].precioVenta === 4.5, JSON.stringify(fin[1]));
const sinPermiso = await guarda([fin[0]], [{ ...fin[0], precioVenta: 99 }]);
check('5c. sin permiso de venta, el precio no cambia (como con la lista entera)', sinPermiso.ok && (await nube())[0].precioVenta === fin[0].precioVenta);

// 6. envío vacío
await reinicia(LISTA);
const v = await guarda([], []);
check('6. un envío vacío no cambia nada y devuelve la lista entera', v.ok && v.filas[0].r.productos_cambiados === 0 && igual(v.filas[0].r.lista_confirmada, LISTA) && igual(await nube(), LISTA), v.error);

console.log(fallos ? `\nINV16D_GUARDADO_PARCIAL_PGLITE=FAIL (${fallos})` : '\nINV16D_GUARDADO_PARCIAL_PGLITE=PASS');
process.exit(fallos ? 1 : 0);
