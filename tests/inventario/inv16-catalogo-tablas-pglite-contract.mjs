/**
 * Contrato PGlite de supabase/migrations/20261226100000_inv16_catalogo_tablas.sql
 *
 *   node tests/inventario/inv16-catalogo-tablas-pglite-contract.mjs
 *
 * Entrega 3 de la fase 4, paso 1 (INV-16): el catálogo pasa a una tabla, catalogo_productos.
 * Mientras tanto, la lista almacen_kv → productos sigue siendo la que manda. Un disparador pone la
 * tabla al día cada vez que cambia la lista, dentro de la misma operación. Así todo lo que hoy
 * guarda productos escribe en los dos sitios sin tocar esas funciones.
 *
 * Qué se fija (almacen_kv copia las columnas de QA; los roles se simulan):
 *   1. La migración copia el catálogo que ya existe: una fila por producto, con el producto entero.
 *   2. Cambiar, añadir y quitar productos en la lista deja la tabla igual que la lista.
 *   3. Solo se copia la clave «productos» de la empresa; otras claves, listas de un local o un valor
 *      que no es una lista no tocan la tabla.
 *   4. El espejo nunca impide guardar: ids repetidos, productos sin id o un error inesperado dejan el
 *      guardado hecho, apuntan una incidencia y la comparación lo señala.
 *   5. Las empresas no se mezclan.
 *   6. Una fila sin cambios no se reescribe (su fecha no cambia).
 *   7. authenticated y anon no pueden leer ni escribir la tabla ni las incidencias, ni ejecutar las
 *      funciones del espejo.
 *   8. Borrar la fila de almacen_kv no borra la tabla (queda como copia).
 *   9. 5.000 productos: la copia es completa y rápida.
 *  10. Aplicarla dos veces falla en la comprobación previa.
 *  11. El «deshacer» quita todo sin tocar la lista, que se sigue guardando; después se puede volver
 *      a aplicar y la copia sale igual.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const RUTA_R16 = path.join(raiz, 'supabase/production-migrations/inventario-fase4/R16_deshacer_inv16_catalogo_tablas.sql');
const RUTA_MIG = path.join(raiz, 'supabase/migrations/20261226100000_inv16_catalogo_tablas.sql');
let MIG = '';
try { MIG = await readFile(RUTA_MIG, 'utf8'); } catch (e) { MIG = ''; }

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} try { await db.exec('reset role'); } catch (e3) {} return { ok: false, error: String(e && (e.message || e)) }; }
}

check('0. existe la migración', MIG.length > 0, RUTA_MIG);

const db = new PGlite();
const andamio = await exec(db, `
  create schema if not exists private;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  end $$;
  grant usage on schema public, private to authenticated, anon;
  -- Caso peor de Supabase: lo nuevo en public nace con permisos para anon y authenticated, y las
  -- funciones con EXECUTE para PUBLIC. La migración tiene que quitarlos ella misma.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema private grant all on tables to anon, authenticated;
  alter default privileges grant execute on functions to public;
  create table public.almacen_kv (key text not null, value jsonb not null, updated_at timestamptz not null default now(),
    empresa_id text not null, local_id text, primary key (empresa_id, key));
  -- Permisos de QA y producción sobre almacen_kv (la tabla nueva no debe heredarlos).
  grant select, insert, update, delete on public.almacen_kv to authenticated;
  insert into public.almacen_kv (key, empresa_id, value) values
    ('productos','E1','[
      {"id":"HARINA","nombre":"Harina","unidad":"kg","localId":"L1","costo":0.7,"codigoBarras":"8410000000011","activo":true,"stock":12},
      {"id":"CHOCO","nombre":"Chocolate","unidad":"kg","localId":"L1","costo":9,"activo":false},
      {"id":"AGUA","nombre":"Agua","unidad":"ud","localId":"L2","precioVenta":1.2,"eliminadoEn":"2026-12-01T10:00:00Z"}
    ]'::jsonb),
    ('productos','E2','[{"id":"HARINA","nombre":"Harina de E2","unidad":"kg","localId":"M1"}]'::jsonb),
    ('proveedores','E1','[{"id":"P1","nombre":"Proveedor"}]'::jsonb);
`);
check('andamio', andamio.ok, andamio.error);

const m1 = MIG ? await exec(db, MIG) : { ok: false, error: 'sin migración' };
check('se aplica la migración', m1.ok, m1.error);

const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const filas = async (emp) => q(`select producto_id, local_id, nombre, codigo_barras, activo, eliminado, datos, actualizado_en
  from public.catalogo_productos where empresa_id=$1 order by producto_id`, [emp]).catch(() => []);
const lista = async (emp) => (await q(`select value from public.almacen_kv where key='productos' and empresa_id=$1`, [emp]))[0]?.value;
const diferencias = async (emp) => q(`select * from private.inv16_catalogo_diferencias($1)`, [emp]).catch((e) => [{ error: String(e.message) }]);
const incidencias = async () => q(`select empresa_id, motivo from private.inv16_espejo_incidencias order by id`).catch(() => null);
const guardar = (emp, valor) => exec(db, `update public.almacen_kv set value='${JSON.stringify(valor).replace(/'/g, "''")}'::jsonb where key='productos' and empresa_id='${emp}'`);

// 1. copia inicial
let f1 = await filas('E1');
check('1a. copia inicial: una fila por producto de E1', f1.length === 3, JSON.stringify(f1.map((x) => x.producto_id)));
const harina = f1.find((x) => x.producto_id === 'HARINA');
const listaE1 = await lista('E1');
check('1b. la fila guarda el producto entero, igual que en la lista',
  harina && JSON.stringify(harina.datos) === JSON.stringify(listaE1.find((x) => x.id === 'HARINA')), JSON.stringify(harina?.datos));
check('1c. columnas para buscar: local, nombre, EAN y activo',
  harina && harina.local_id === 'L1' && harina.nombre === 'Harina' && harina.codigo_barras === '8410000000011' && harina.activo === true, JSON.stringify(harina));
const choco = f1.find((x) => x.producto_id === 'CHOCO'), agua = f1.find((x) => x.producto_id === 'AGUA');
check('1d. activo:false y eliminado se reflejan', choco?.activo === false && agua?.eliminado === true && harina?.eliminado === false, JSON.stringify({ choco, agua }));
check('1e. comparación sin diferencias tras la copia', JSON.stringify(await diferencias('E1')) === '[]' && JSON.stringify(await diferencias(null)) === '[]', JSON.stringify(await diferencias(null)));

// 2. cambiar, añadir y quitar
const fechaAgua = agua?.actualizado_en;
await new Promise((r) => setTimeout(r, 20));
const nueva = listaE1.filter((x) => x.id !== 'CHOCO').map((x) => (x.id === 'HARINA' ? { ...x, costo: 0.8, nombre: 'Harina T55' } : x));
nueva.push({ id: 'LECHE', nombre: 'Leche', unidad: 'l', localId: 'L1' });
let g = await guardar('E1', nueva);
f1 = await filas('E1');
check('2a. el guardado de la lista sigue funcionando', g.ok, g.error);
check('2b. la tabla queda igual que la lista (cambia, añade y quita)',
  JSON.stringify(f1.map((x) => x.producto_id)) === JSON.stringify(['AGUA', 'HARINA', 'LECHE'])
  && f1.find((x) => x.producto_id === 'HARINA')?.datos.costo === 0.8 && f1.find((x) => x.producto_id === 'HARINA')?.nombre === 'Harina T55',
  JSON.stringify(f1.map((x) => [x.producto_id, x.datos.costo, x.nombre])));
check('2c. sin diferencias', JSON.stringify(await diferencias('E1')) === '[]', JSON.stringify(await diferencias('E1')));

// 6. una fila sin cambios no se reescribe
const aguaDespues = f1.find((x) => x.producto_id === 'AGUA');
check('6. la fila sin cambios conserva su fecha', aguaDespues && new Date(aguaDespues.actualizado_en).getTime() === new Date(fechaAgua).getTime(),
  `${new Date(fechaAgua).toISOString()} → ${aguaDespues && new Date(aguaDespues.actualizado_en).toISOString()}`);

// 3. lo que no se copia
const antesE1 = JSON.stringify(await filas('E1'));
await exec(db, `update public.almacen_kv set value='[{"id":"P2","nombre":"Otro"}]'::jsonb where key='proveedores'`);
await exec(db, `insert into public.almacen_kv (key, empresa_id, local_id, value) values ('productos_local','E1','L1','[{"id":"X","nombre":"X"}]')`);
check('3a. otras claves no tocan la tabla', JSON.stringify(await filas('E1')) === antesE1);
g = await guardar('E1', { no: 'es una lista' });
check('3b. un valor que no es lista se guarda y la tabla no cambia', g.ok && JSON.stringify(await filas('E1')) === antesE1, g.error);
g = await guardar('E1', nueva);
check('3c. al volver a guardar la lista, la tabla sigue igual', g.ok && JSON.stringify(await diferencias('E1')) === '[]', g.error);

// 4. el espejo nunca impide guardar
const conRepetido = [...nueva, { id: 'LECHE', nombre: 'Leche repetida', unidad: 'l', localId: 'L1' }, { nombre: 'Sin id' }];
g = await guardar('E1', conRepetido);
const inc = await incidencias();
const dif4 = await diferencias('E1');
check('4a. con ids repetidos o sin id, el guardado de la lista se hace', g.ok && (await lista('E1')).length === 5, g.error);
check('4b. se apunta una incidencia', Array.isArray(inc) && inc.some((x) => x.empresa_id === 'E1'), JSON.stringify(inc));
check('4c. la comparación lo señala', dif4.length > 0 && !dif4[0].error, JSON.stringify(dif4));
g = await guardar('E1', nueva);
check('4d. con la lista corregida, la tabla vuelve a coincidir', g.ok && JSON.stringify(await diferencias('E1')) === '[]', JSON.stringify(await diferencias('E1')));

// 5. empresas separadas
const e2 = await filas('E2');
check('5. E2 conserva su producto con el mismo id que en E1', e2.length === 1 && e2[0].nombre === 'Harina de E2' && e2[0].local_id === 'M1', JSON.stringify(e2));

// 7. permisos
for (const rol of ['authenticated', 'anon']) {
  for (const [nombre, sql] of [
    ['leer la tabla', `select count(*) from public.catalogo_productos`],
    ['escribir la tabla', `insert into public.catalogo_productos (empresa_id, producto_id, datos) values ('E9','Z','{}')`],
    ['leer incidencias', `select count(*) from private.inv16_espejo_incidencias`],
    ['ejecutar la comparación', `select * from private.inv16_catalogo_diferencias(null)`],
    ['ejecutar el espejo', `select private.inv16_espejar_catalogo('E1', '[]'::jsonb)`],
  ]) {
    const r = await exec(db, `begin; set local role ${rol}; ${sql}; commit;`);
    check(`7. ${rol} no puede ${nombre}`, !r.ok, r.ok ? 'se pudo' : r.error.slice(0, 80));
  }
}
const rls = await q(`select relrowsecurity r from pg_class where oid='public.catalogo_productos'::regclass`).catch(() => []);
check('7. la tabla tiene RLS activada', rls[0]?.r === true);
const espejoAuth = await exec(db, `begin; set local role authenticated; update public.almacen_kv set value = value where key='productos' and empresa_id='E1'; commit;`);
check('7. quien ya podía guardar la lista sigue pudiendo (el espejo se ejecuta igual)', espejoAuth.ok, espejoAuth.error);

// 8. borrar la fila de almacen_kv no borra la tabla
await exec(db, `delete from public.almacen_kv where key='productos' and empresa_id='E2'`);
check('8. borrar la lista no borra la tabla', (await filas('E2')).length === 1);

// 9. 5.000 productos
const grande = Array.from({ length: 5000 }, (_, i) => ({ id: 'P' + i, nombre: 'Producto ' + i, unidad: 'ud', localId: 'L' + (i % 3), costo: i / 10, codigoBarras: String(8400000000000 + i) }));
await exec(db, `insert into public.almacen_kv (key, empresa_id, value) values ('productos','E3','[]')`);
let t0 = Date.now();
g = await guardar('E3', grande);
const tAlta = Date.now() - t0;
const n3 = (await q(`select count(*)::int n from public.catalogo_productos where empresa_id='E3'`).catch(() => [{ n: 0 }]))[0].n;
check('9a. 5.000 productos copiados', g.ok && n3 === 5000, `${n3} en ${tAlta} ms`);
const marca = (await q(`select max(actualizado_en) m from public.catalogo_productos where empresa_id='E3'`).catch(() => [{ m: null }]))[0].m;
await new Promise((r) => setTimeout(r, 20));
grande[42] = { ...grande[42], costo: 99.5 };
t0 = Date.now();
g = await guardar('E3', grande);
const tCambio = Date.now() - t0;
const cambiadas = (await q(`select count(*)::int n from public.catalogo_productos where empresa_id='E3' and actualizado_en > $1`, [marca]).catch(() => [{ n: 0 }]))[0].n;
const p42 = (await q(`select datos->>'costo' c from public.catalogo_productos where empresa_id='E3' and producto_id='P42'`).catch(() => [{}]))[0]?.c;
const dif9 = await diferencias('E3');
check('9b. cambiar uno de 5.000: solo se reescribe esa fila, coincide y tarda poco', g.ok && cambiadas === 1 && p42 === '99.5' && JSON.stringify(dif9) === '[]' && tCambio < 15000, `${tCambio} ms; cambiadas=${cambiadas}; dif=${JSON.stringify(dif9).slice(0, 120)}; ${g.error || ''}`);
console.log(`   tiempos PGlite: alta 5.000 = ${tAlta} ms; cambio de 1 = ${tCambio} ms`);

// 10. aplicar dos veces
const m2 = MIG ? await exec(db, MIG) : { ok: true };
check('10. aplicarla dos veces falla en la comprobación previa', !m2.ok && /INV16_PREFLIGHT/.test(m2.error || ''), m2.error);

// 11. deshacer
let R16 = '';
try { R16 = await readFile(RUTA_R16, 'utf8'); } catch (e) { R16 = ''; }
const listaAntes = JSON.stringify(await lista('E1'));
const r16 = R16 ? await exec(db, R16) : { ok: false, error: 'sin deshacer' };
const quedan = (await q(`select to_regclass('public.catalogo_productos') t, to_regclass('private.inv16_espejo_incidencias') i,
  (select count(*)::int from pg_trigger where tgname='inv16_catalogo_espejo') d,
  (select count(*)::int from pg_proc where proname like 'inv16_%') f`))[0];
check('11a. el deshacer se aplica y quita tablas, disparador y funciones', r16.ok && !quedan.t && !quedan.i && quedan.d === 0 && quedan.f === 0, r16.error || JSON.stringify(quedan));
g = await guardar('E1', [...nueva, { id: 'PAN', nombre: 'Pan', unidad: 'ud', localId: 'L1' }]);
check('11b. la lista queda igual y se sigue guardando', listaAntes === JSON.stringify(nueva) && g.ok && (await lista('E1')).length === 4, g.error);
const r16b = R16 ? await exec(db, R16) : { ok: true };
check('11c. deshacer dos veces falla sin tocar nada', !r16b.ok && /INV16_DESHACER:no_instalada/.test(r16b.error || ''), r16b.error);
const m3 = MIG ? await exec(db, MIG) : { ok: false };
check('11d. se puede volver a aplicar y la copia coincide', m3.ok && JSON.stringify(await diferencias(null)) === '[]' && (await filas('E1')).length === 4, m3.error);

console.log(fallos ? `INV16_CATALOGO_TABLAS=FAIL (${fallos})` : 'INV16_CATALOGO_TABLAS=PASS');
process.exit(fallos ? 1 : 0);
