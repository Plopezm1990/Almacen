/**
 * Contrato PGlite de la migración
 *   supabase/migrations/20261222210000_productos_guardar_lista_remoto_correcto.sql
 *
 *   node tests/rediseno/productos-guardar-lista-remoto-pglite-contract.mjs
 *
 * Hallazgo (22/12/2026, al probar el historial de precios en QA): el guardado de un producto se
 * rechazaba con abc_productos_conflicto_campo:<id>:stockMinimoPisoVenta. En la función de 6
 * argumentos, la subconsulta del producto remoto tomaba la columna exterior local_item.e y la
 * normalización de stock no hacía nada.
 *
 * Se cargan las funciones reales: la de 4 argumentos (20261213100000, huella de producción ef94…)
 * y la de 6 argumentos anterior (20261030143000, huella de QA y producción 2ffe5a02…). Qué se fija:
 *   1. ANTES: el caso del agua de QA se rechaza; y el stock enviado por el dispositivo se cuela
 *      en la lista (o choca) porque no se normaliza.
 *   2. DESPUÉS: el mismo caso se guarda; el stock de la lista sigue siendo el del servidor;
 *      el «mínimo en piso» que escribe una persona se guarda (también cuando es el único cambio);
 *      un cambio solo de stock sigue por la vía rápida; los conflictos reales siguen saltando.
 *   3. La migración solo reemplaza esa función, exige la huella anterior y conserva el permiso.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const leer = (f) => readFile(path.join(raiz, 'supabase/migrations', f), 'utf8');
const MIG = await leer('20261222210000_productos_guardar_lista_remoto_correcto.sql');
const CUATRO = await leer('20261213100000_productos_empresaid_heredado_no_es_cambio_contexto.sql');
const SEIS_ANTERIOR = await leer('20261030143000_abc_p3c_stock_only_fast_path.sql');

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

// ---- 3a. Forma de la migración ----
const codigo = MIG.replace(/--[^\n]*/g, '').replace(/'(?:[^']|'')*'/g, "''");
check('solo reemplaza la función de 6 argumentos',
  (codigo.match(/create\s+or\s+replace\s+function/gi) || []).length === 1
  && /create or replace function public\.abc_productos_guardar_lista\(\s*p_operation_id text,\s*p_base jsonb,\s*p_nuevo jsonb,\s*p_venta jsonb,\s*p_empresa_id text,\s*p_local_id text/i.test(MIG));
check('no borra ni altera tablas', !/\b(drop|alter|truncate)\b|\bdelete\s+from\b|\binsert\s+into\b|\bupdate\s+public\./i.test(codigo));
check('exige la huella anterior 2ffe5a02…', MIG.includes("'2ffe5a0244ed39881c66ab1bc8825d33'"));
// Fuera de los cambios declarados, la función es la misma que la anterior.
const cuerpo = (s) => s.slice(s.indexOf('create or replace function public.abc_productos_guardar_lista('), s.indexOf('$function$;') + 11);
const nueva = cuerpo(MIG)
  .replace(/      -- El elemento remoto se nombra[^\n]*\n      -- exterior[^\n]*\n/g, '')
  .replaceAll(`      select r.value as e\n        from jsonb_array_elements(v_actual) as r(value)\n       where r.value->>'id' = local_item.e->>'id'`,
    `      select e\n        from jsonb_array_elements(v_actual) e\n       where e->>'id' = local_item.e->>'id'`)
  .replaceAll(`'stock', 'stockPisoVenta', 'stockMinimo',\n`, `'stock', 'stockPisoVenta', 'stockMinimo', 'stockMinimoPisoVenta',\n`)
  .replaceAll(`           'stockMinimo', remoto.e->'stockMinimo',\n`, `           'stockMinimo', remoto.e->'stockMinimo',\n           'stockMinimoPisoVenta', remoto.e->'stockMinimoPisoVenta',\n`);
check('quitando los dos cambios queda exactamente la función anterior', nueva === cuerpo(SEIS_ANTERIOR));

// ---- Andamio ----
const E = 'EMP-R', L = 'LOC-R', UID = '33333333-3333-4333-8333-333333333333';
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
check('se carga la función de 4 argumentos (producción)', (await exec(db, CUATRO)).ok);
check('se carga la función de 6 argumentos anterior', (await exec(db, SEIS_ANTERIOR)).ok);
const huella6 = async () => (await db.query(`select md5(pg_get_functiondef('public.abc_productos_guardar_lista(text,jsonb,jsonb,jsonb,text,text)'::regprocedure)) h`)).rows[0].h;
const huella4 = async () => (await db.query(`select md5(pg_get_functiondef('public.abc_productos_guardar_lista(text,jsonb,jsonb,jsonb)'::regprocedure)) h`)).rows[0].h;
check('huellas iguales a las de QA y producción', (await huella6()) === '2ffe5a0244ed39881c66ab1bc8825d33' && (await huella4()) === 'ef94da557d5c3d4cc8c671a97827e3b4', `${await huella6()} / ${await huella4()}`);

// Agua como en QA: sin stockMinimoPisoVenta en el servidor ni en la base del dispositivo.
const AGUA_NUBE = { id: 'AGUA', nombre: 'Agua', empresaId: E, localId: L, precioVenta: 0.99, stock: 155, stockPisoVenta: 50, stockMinimo: 5, categoria: 'Bebidas' };
const OTRO = { id: 'OTRO', nombre: 'Otro', empresaId: E, localId: L, precioVenta: 2, stock: 10, stockMinimo: 1, stockMinimoPisoVenta: 2, categoria: 'X' };
const reinicia = async (lista = [AGUA_NUBE, OTRO]) => { await db.query('delete from public.almacen_kv'); await db.query(`insert into public.almacen_kv values ('productos',$1,$2::jsonb,now())`, [E, JSON.stringify(lista)]); };
const guarda = (op, base, nuevo, venta = []) => intenta(db,
  `select public.abc_productos_guardar_lista($1,$2::jsonb,$3::jsonb,$4::jsonb,$5,$6) r`,
  [op, JSON.stringify(base), JSON.stringify(nuevo), JSON.stringify(venta), E, L]);
const nube = async (id) => (await db.query(`select e from public.almacen_kv k, jsonb_array_elements(k.value) e where e->>'id'=$1`, [id])).rows[0]?.e;

// El dispositivo tiene stock viejo (160) en la base y otro (102) en lo nuevo; el servidor tiene 155.
const baseAgua = { ...AGUA_NUBE, stock: 160 };
const nuevoAgua = { ...AGUA_NUBE, stock: 102, precioVenta: 1, stockMinimoPisoVenta: '', codigoBarras: '' };

// ---- 1. ANTES ----
await reinicia();
const a1 = await guarda('op-antes-agua', [baseAgua, OTRO], [nuevoAgua, OTRO], [nuevoAgua]);
check('ANTES: el caso del agua de QA se rechaza', !a1.ok && /conflicto_campo:AGUA:stock/.test(a1.error), a1.error);
await reinicia();
const a2 = await guarda('op-antes-stock', [{ ...AGUA_NUBE, stock: 155 }, OTRO], [{ ...AGUA_NUBE, stock: 102, categoria: 'Agua' }, OTRO]);
check('ANTES: el stock del dispositivo se cuela en la lista', a2.ok && (await nube('AGUA'))?.stock === 102, a2.error || JSON.stringify(await nube('AGUA')));

// ---- 2. DESPUÉS ----
const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);
await reinicia();
const d1 = await guarda('op-despues-agua', [baseAgua, OTRO], [nuevoAgua, OTRO], [nuevoAgua]);
const g1 = await nube('AGUA');
check('DESPUÉS: el caso del agua se guarda', d1.ok && d1.filas[0].r.ok === true, d1.error);
check('DESPUÉS: precio nuevo y stock del servidor', g1?.precioVenta === 1 && g1?.stock === 155 && g1?.stockPisoVenta === 50, JSON.stringify(g1));

await reinicia();
const d2 = await guarda('op-despues-stock', [{ ...AGUA_NUBE, stock: 155 }, OTRO], [{ ...AGUA_NUBE, stock: 102, categoria: 'Agua' }, OTRO]);
const g2 = await nube('AGUA');
check('DESPUÉS: el stock del dispositivo ya no se cuela', d2.ok && g2?.stock === 155 && g2?.categoria === 'Agua', d2.error || JSON.stringify(g2));

await reinicia();
const d3 = await guarda('op-despues-minpiso', [AGUA_NUBE, OTRO], [AGUA_NUBE, { ...OTRO, stockMinimoPisoVenta: 6 }]);
check('DESPUÉS: el mínimo en piso escrito por una persona se guarda aunque sea el único cambio', d3.ok && (await nube('OTRO'))?.stockMinimoPisoVenta === 6, d3.error || JSON.stringify(await nube('OTRO')));

await reinicia();
const d4 = await guarda('op-despues-rapida', [AGUA_NUBE, OTRO], [{ ...AGUA_NUBE, stock: 140 }, OTRO]);
check('DESPUÉS: un cambio solo de stock sigue por la vía rápida y no toca la lista',
  d4.ok && d4.filas[0].r.productos_cambiados === 0 && (await nube('AGUA'))?.stock === 155, d4.error || JSON.stringify(d4.filas?.[0]?.r));

await reinicia([{ ...AGUA_NUBE, categoria: 'Otra en el servidor' }, OTRO]);
const d5 = await guarda('op-despues-conflicto', [AGUA_NUBE, OTRO], [{ ...AGUA_NUBE, categoria: 'Agua' }, OTRO]);
check('DESPUÉS: un conflicto real sigue saltando', !d5.ok && /conflicto_campo:AGUA:categoria/.test(d5.error), d5.error);

await reinicia([{ ...AGUA_NUBE, stockMinimoPisoVenta: 3 }, OTRO]);
const d6 = await guarda('op-despues-conflicto-min', [{ ...AGUA_NUBE, stockMinimoPisoVenta: 1 }, OTRO], [{ ...AGUA_NUBE, stockMinimoPisoVenta: 2 }, OTRO]);
check('DESPUÉS: dos personas cambiando el mínimo en piso a la vez chocan', !d6.ok && /conflicto_campo:AGUA:stockMinimoPisoVenta/.test(d6.error), d6.error);

// ---- 3b. Permisos y no reaplicar a ciegas ----
const acl = (await db.query(`select has_function_privilege('authenticated','public.abc_productos_guardar_lista(text,jsonb,jsonb,jsonb,text,text)','execute') a,
  has_function_privilege('anon','public.abc_productos_guardar_lista(text,jsonb,jsonb,jsonb,text,text)','execute') b`)).rows[0];
check('authenticated ejecuta y anon no', acl.a === true && acl.b === false, JSON.stringify(acl));
check('la de 4 argumentos no cambia', (await huella4()) === 'ef94da557d5c3d4cc8c671a97827e3b4');
const otra = await exec(db, MIG);
check('aplicarla otra vez falla en la comprobación previa', !otra.ok && /la_funcion_no_es_la_esperada/.test(otra.error), otra.error);
await exec(db, 'rollback');
console.log('huella nueva', await huella6());

// ---- 3c. Deshacer en producción (docs/plan-maestro/productos-produccion/DESHACER_P1_GUARDADO.sql) ----
const DESHACER = await readFile(path.join(raiz, 'docs/plan-maestro/productos-produccion/DESHACER_P1_GUARDADO.sql'), 'utf8');
const dh1 = await exec(db, DESHACER);
check('deshacer vuelve a la función anterior (huella 2ffe5a02…)', dh1.ok && (await huella6()) === '2ffe5a0244ed39881c66ab1bc8825d33', dh1.error);
const acl2 = (await db.query(`select has_function_privilege('authenticated','public.abc_productos_guardar_lista(text,jsonb,jsonb,jsonb,text,text)','execute') a,
  has_function_privilege('anon','public.abc_productos_guardar_lista(text,jsonb,jsonb,jsonb,text,text)','execute') b`)).rows[0];
check('tras deshacer, mismos permisos', acl2.a === true && acl2.b === false, JSON.stringify(acl2));
const dh2 = await exec(db, DESHACER);
check('deshacer dos veces se niega', !dh2.ok && /DESHACER_P1_PREFLIGHT/.test(dh2.error), dh2.error);
await exec(db, 'rollback');
const rh1 = await exec(db, MIG);
check('tras deshacer se puede volver a aplicar', rh1.ok && (await huella6()) === '0a74d9abbd33269801732da9abc6c801', rh1.error);

await db.close();
if (fallos) { console.log(`PRODUCTOS_GUARDAR_LISTA_REMOTO_PGLITE=FAIL (${fallos})`); process.exit(1); }
console.log('PRODUCTOS_GUARDAR_LISTA_REMOTO_PGLITE=PASS');
