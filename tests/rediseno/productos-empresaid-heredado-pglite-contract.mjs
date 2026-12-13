/**
 * Contrato PGlite de la migración
 *   supabase/migrations/20261213100000_productos_empresaid_heredado_no_es_cambio_contexto.sql
 *
 *   node tests/rediseno/productos-empresaid-heredado-pglite-contract.mjs
 *
 * Hallazgo (revisión de salud de producción, 13/12/2026): la lista de productos dejó de guardarse
 * el 9/12. Un producto antiguo sin empresaId en su JSON recibía en el dispositivo el empresaId de
 * su propia lista y public.abc_productos_guardar_lista lo rechazaba como
 *   abc_productos_cambio_contexto_no_admitido
 *
 * Qué se fija:
 *   1. La migración solo hace CREATE OR REPLACE de la función de 4 argumentos y solo cambia esa condición.
 *   2. ANTES (definición anterior, md5 9aa23219591e98d136b3470d678d7a59): el caso se rechaza.
 *   3. DESPUÉS (md5 ef94da557d5c3d4cc8c671a97827e3b4): se guarda; otra empresa, cambiar una empresa
 *      ya puesta o cambiar de local siguen rechazados; el conflicto de alta sigue saltando.
 *   4. Idempotente y conserva el permiso de ejecución de `authenticated`.
 *
 * Las funciones auxiliares (empresa del llamante, local, catálogo) son dobles.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261213100000_productos_empresaid_heredado_no_es_cambio_contexto.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function intenta(db, sql, params) {
  try { return { ok: true, filas: (await db.query(sql, params)).rows }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}

// ---- 1. La migración: solo la función y solo esa condición ----
const NUEVA = `      if (coalesce(v_remoto->>'empresaId','')<>coalesce(v_final->>'empresaId','')
          and not (coalesce(v_remoto->>'empresaId','')=''
                   and v_final->>'empresaId' is not distinct from v_lista_empresa))
         or coalesce(v_remoto->>'localId','')<>coalesce(v_final->>'localId','') then`;
const VIEJA = `      if coalesce(v_remoto->>'empresaId','')<>coalesce(v_final->>'empresaId','')
         or coalesce(v_remoto->>'localId','')<>coalesce(v_final->>'localId','') then`;
const COMENTARIO = `      -- Un producto antiguo sin empresaId puede recibir el de la propia lista:
      -- no es un cambio de empresa (la comprobación de abajo exige que coincida).
`;
const mig = MIG.replace(/\r\n/g, '\n');
check('la migración contiene la condición nueva una vez', mig.split(NUEVA).length === 2);
const ANTERIOR = mig.replace(/^--[^\n]*\n/gm, '').replace(COMENTARIO, '').replace(NUEVA, VIEJA);
check('la definición anterior se reconstruye quitando solo esa condición', ANTERIOR !== mig && !ANTERIOR.includes('is not distinct from v_lista_empresa))'));
const codigo = mig.replace(/--[^\n]*/g, '').replace(/'(?:[^']|'')*'/g, "''");
check('solo hay un CREATE OR REPLACE, el de la función de 4 argumentos',
  (codigo.match(/create\s+or\s+replace\s+function/gi) || []).length === 1
  && /CREATE OR REPLACE FUNCTION public\.abc_productos_guardar_lista\(p_operation_id text, p_base jsonb, p_nuevo jsonb, p_venta jsonb\)/.test(mig));
check('no toca permisos ni borra nada', !/\b(drop|grant|revoke|alter|truncate)\b/i.test(codigo));

// ---- Andamio ----
const E = 'EMP-PX', L = 'LOC-PX', L2 = 'LOC-PX2', UID = '11111111-1111-4111-8111-111111111111';
const LEGADO = { id: 'P-LEGADO', nombre: 'Legado', localId: L, proveedor: 'a' };
const CON_EMPRESA = { id: 'P-EMPRESA', nombre: 'Con empresa', empresaId: E, localId: L, proveedor: 'a' };
const ANDAMIO = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  end $$;
  create function auth.uid() returns uuid language sql stable as $$ select '${UID}'::uuid $$;
  create function private.plataforma_kv_empresa_llamante(p text) returns text language sql stable as $$ select '${E}'::text $$;
  create function private.la_tiene_local(p text, l text) returns boolean language sql stable as $$ select p='${E}' and l in ('${L}','${L2}') $$;
  create function private.abc_catalogo_puede_gestionar(p text, l text) returns boolean language sql stable as $$ select true $$;
  create function public.abc_catalogo_guardar_productos(a text, b text, c text, d text, e jsonb) returns jsonb
    language sql as $$ select '{"ok":true,"productos":[]}'::jsonb $$;
  create table public.membresias_usuario (user_id uuid, empresa_id text, activo boolean);
  insert into public.membresias_usuario values ('${UID}','${E}',true);
  create table public.almacen_kv (key text, empresa_id text, value jsonb, updated_at timestamptz);
`;
const LISTA = JSON.stringify([LEGADO, CON_EMPRESA]);
const reinicia = (db) => db.exec(`delete from public.almacen_kv; insert into public.almacen_kv values ('productos','${E}','${LISTA}'::jsonb, now());`);
const LLAMADA = `select public.abc_productos_guardar_lista($1,$2::jsonb,$3::jsonb,$4::jsonb) r`;
const guarda = (db, op, nuevo, venta = []) => intenta(db, LLAMADA, [op, LISTA, JSON.stringify(nuevo), JSON.stringify(venta)]);
const nube = async (db, id) => (await db.query(`select e from public.almacen_kv k, jsonb_array_elements(k.value) e where k.key='productos' and e->>'id'=$1`, [id])).rows[0]?.e;
const huella = async (db) => (await db.query(`select md5(pg_get_functiondef('public.abc_productos_guardar_lista(text,jsonb,jsonb,jsonb)'::regprocedure)) h`)).rows[0].h;

const legadoConEmpresa = (empresa) => [{ ...LEGADO, empresaId: empresa, proveedor: 'b' }, CON_EMPRESA];

const db = new PGlite();
check('andamio', (await exec(db, ANDAMIO)).ok);

// ---- 2. ANTES ----
const a = await exec(db, ANTERIOR + ';\ngrant execute on function public.abc_productos_guardar_lista(text,jsonb,jsonb,jsonb) to authenticated;');
check('se carga la definición anterior', a.ok, a.error);
check('ANTES: huella 9aa23219…', (await huella(db)) === '9aa23219591e98d136b3470d678d7a59', await huella(db));
await reinicia(db);
const antes = await guarda(db, 'op-antes-1', legadoConEmpresa(E));
check('ANTES: añadir el empresaId de la propia lista se rechaza', !antes.ok && /cambio_contexto_no_admitido:P-LEGADO/.test(antes.error), antes.error);

// ---- 3. DESPUÉS ----
const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);
check('DESPUÉS: huella ef94da55…', (await huella(db)) === 'ef94da557d5c3d4cc8c671a97827e3b4', await huella(db));
await reinicia(db);
const r1 = await guarda(db, 'op-despues-1', legadoConEmpresa(E));
const g1 = await nube(db, 'P-LEGADO');
check('DESPUÉS: se guarda', r1.ok && r1.filas[0].r.ok === true, r1.error);
check('DESPUÉS: queda con la empresa de la lista y el cambio de proveedor', g1?.empresaId === E && g1?.proveedor === 'b');

await reinicia(db);
const r2 = await guarda(db, 'op-otra-1', legadoConEmpresa('OTRA-EMPRESA'));
check('otra empresa en un producto sin empresaId: rechazada', !r2.ok && /cambio_contexto_no_admitido:P-LEGADO/.test(r2.error), r2.error);

await reinicia(db);
const r3 = await guarda(db, 'op-otra-2', [LEGADO, { ...CON_EMPRESA, empresaId: 'OTRA-EMPRESA', proveedor: 'b' }]);
check('cambiar una empresa ya puesta: rechazado', !r3.ok && /cambio_contexto_no_admitido:P-EMPRESA/.test(r3.error), r3.error);

await reinicia(db);
const otroLocal = { ...CON_EMPRESA, localId: L2 };
const r4 = await guarda(db, 'op-local-1', [LEGADO, otroLocal], [otroLocal]);
check('cambiar de local: rechazado', !r4.ok && /cambio_contexto_no_admitido:P-EMPRESA/.test(r4.error), r4.error);

await reinicia(db);
const r5 = await intenta(db, LLAMADA, ['op-alta-1', JSON.stringify([LEGADO]), JSON.stringify([LEGADO, { ...CON_EMPRESA, proveedor: 'z' }]), '[]']);
check('el conflicto de alta sigue saltando', !r5.ok && /conflicto_alta:P-EMPRESA/.test(r5.error), r5.error);
check('los rechazos no cambian la lista', (await nube(db, 'P-EMPRESA'))?.proveedor === 'a' && (await nube(db, 'P-LEGADO'))?.empresaId === undefined);

// ---- 4. Idempotente y permisos ----
const m2 = await exec(db, MIG);
check('volver a aplicar la migración no falla', m2.ok, m2.error);
check('la huella no cambia al reaplicar', (await huella(db)) === 'ef94da557d5c3d4cc8c671a97827e3b4');
const acl = (await db.query(`select has_function_privilege('authenticated','public.abc_productos_guardar_lista(text,jsonb,jsonb,jsonb)','execute') p`)).rows[0].p;
check('authenticated conserva el permiso de ejecución', acl === true);

await db.close();
console.log(fallos ? `\n${fallos} comprobación(es) fallida(s)` : '\nProductos empresaId heredado: todas las comprobaciones OK');
process.exit(fallos ? 1 : 0);
