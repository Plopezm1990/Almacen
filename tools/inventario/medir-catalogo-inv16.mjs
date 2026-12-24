// INV-16 (fase 4, entrega 3, paso 5): banco de tiempos con datos ficticios, solo en local (PGlite).
// Mide, con N productos en la lista de la empresa:
//   - guardar un producto con las funciones reales (abc_productos_guardar_lista), con o sin el espejo
//     del paso 1 hacia catalogo_productos;
//   - leer el catálogo entero desde la lista y desde la tabla (inv16_catalogo_leer);
//   - buscar un producto suelto en la lista y en la tabla.
// PGlite es más lento que el servidor real: sirve para comparar, no como tiempo absoluto.
//
//   node tools/inventario/medir-catalogo-inv16.mjs con 500,2000,5000,10000
//   node tools/inventario/medir-catalogo-inv16.mjs sin 500,2000,5000,10000
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js'));
const leer = (f) => readFile(path.join(raiz, 'supabase/migrations', f), 'utf8');
const CUATRO = await leer('20261213100000_productos_empresaid_heredado_no_es_cambio_contexto.sql');
const SEIS_ANTERIOR = await leer('20261030143000_abc_p3c_stock_only_fast_path.sql');
const SEIS = await leer('20261222210000_productos_guardar_lista_remoto_correcto.sql');
const M1 = await leer('20261226100000_inv16_catalogo_tablas.sql');
const M2 = await leer('20261226110000_inv16_lectura_doble.sql');
const M3 = await leer('20261226120000_inv16_lectura_tabla.sql');
const E = 'EMP-P', L = 'LOC-P', UID = '44444444-4444-4444-8444-444444444444';
const espejo = process.argv[2] !== 'sin';
const tamanos = (process.argv[3] || '500,2000,5000,10000').split(',').map(Number);
const db = new PGlite();
await db.exec(`
  create schema if not exists private; create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  create function auth.uid() returns uuid language sql stable as $$ select '${UID}'::uuid $$;
  create function private.plataforma_kv_empresa_llamante(p text) returns text language sql stable as $$ select '${E}'::text $$;
  create function private.plataforma_kv_permitido(e text, l text, k text, a text) returns boolean language sql stable as $$ select e='${E}' $$;
  create function private.la_tiene_local(p text, l text) returns boolean language sql stable as $$ select p='${E}' $$;
  create function private.abc_catalogo_puede_gestionar(p text, l text) returns boolean language sql stable as $$ select true $$;
  create function public.abc_catalogo_guardar_productos(a text, b text, c text, d text, e jsonb) returns jsonb
    language sql as $$ select '{"ok":true,"productos":[]}'::jsonb $$;
  create table public.membresias_usuario (user_id uuid, empresa_id text, activo boolean);
  insert into public.membresias_usuario values ('${UID}','${E}',true);
  create table public.almacen_kv (key text not null, value jsonb not null, updated_at timestamptz not null default now(),
    empresa_id text not null, local_id text, primary key (empresa_id, key));
`);
await db.exec(CUATRO); await db.exec(SEIS_ANTERIOR); await db.exec(SEIS);
// Producto de tamaño parecido a QA (unos 500 bytes).
const prod = (i, extra = {}) => ({ id: 'P' + i, nombre: 'Producto de prueba número ' + i, empresaId: E, localId: 'LOC-' + (i % 10),
  precioVenta: 1 + (i % 7), costo: 0.5, stock: 10, stockMinimo: 2, categoria: 'Categoría ' + (i % 5), unidad: 'ud', iva: 10,
  codigoBarras: String(8410000000000 + i), proveedorId: 'PRV' + (i % 20), activo: true, altaEl: '2026-12-01T10:00:00Z',
  descripcion: 'Descripción de prueba con algo de texto para ocupar un tamaño realista', tpv: { visible: true, color: '#aa3300' }, ...extra });
let n = 0;
const res = [];
let primera = true;
for (const N of tamanos) {
  const lista = Array.from({ length: N }, (_, i) => prod(i));
  await db.query('delete from public.almacen_kv');
  if (espejo && !primera) await db.query(`delete from public.catalogo_productos`);
  await db.query(`insert into public.almacen_kv (key, empresa_id, value) values ('productos',$1,$2::jsonb)`, [E, JSON.stringify(lista)]);
  if (espejo && primera) { await db.exec(M1); await db.exec(M2); await db.exec(M3); }
  if (espejo && !primera) await db.query(`update public.almacen_kv set value = value where key='productos'`);
  primera = false;
  const bytes = (await db.query(`select pg_column_size(value) b, length(value::text) t from public.almacen_kv where key='productos'`)).rows[0];
  const tiempos = [];
  for (let k = 0; k < 5; k++) {
    const base = lista[7 + k];
    const nuevo = { ...base, precioVenta: base.precioVenta, nombre: base.nombre + ' v' + (k + 1) };
    lista[7 + k] = nuevo;
    const t0 = performance.now();
    await db.query(`select public.abc_productos_guardar_lista($1,$2::jsonb,$3::jsonb,'[]'::jsonb,$4,$5) r`,
      ['op-bench-' + (++n), JSON.stringify([base]), JSON.stringify([nuevo]), E, 'LOC-7']);
    tiempos.push(performance.now() - t0);
  }
  let leerLista = '-', leerTabla = '-', unoLista = '-', unoTabla = '-';
  if (espejo) {
    const mide = async (sql, params) => { const ts = []; for (let k = 0; k < 5; k++) { const t0 = performance.now(); await db.query(sql, params); ts.push(performance.now() - t0); } ts.sort((a, b) => a - b); return Math.round(ts[2] * 10) / 10; };
    await db.query(`select private.inv16_fijar_lectura_tabla($1,'LOC-1',false)`, [E]);
    leerLista = await mide(`select length(public.inv16_catalogo_leer($1,'LOC-1')::text) l`, [E]);
    await db.query(`select private.inv16_fijar_lectura_tabla($1,'LOC-1',true)`, [E]);
    leerTabla = await mide(`select length(public.inv16_catalogo_leer($1,'LOC-1')::text) l`, [E]);
    const fuente = (await db.query(`select public.inv16_catalogo_leer($1,'LOC-1')->>'fuente' f`, [E])).rows[0].f;
    if (fuente !== 'tabla') throw new Error('no leyó de la tabla: ' + fuente);
    await db.query(`select private.inv16_fijar_lectura_tabla($1,'LOC-1',false)`, [E]);
    unoLista = await mide(`select e->>'costo' c from public.almacen_kv k, jsonb_array_elements(k.value) e where k.empresa_id=$1 and k.key='productos' and e->>'id'=$2 limit 1`, [E, 'P' + (N - 3)]);
    unoTabla = await mide(`select c.datos->>'costo' c from public.catalogo_productos c where c.empresa_id=$1 and c.producto_id=$2`, [E, 'P' + (N - 3)]);
  }
  const filas = espejo ? (await db.query(`select count(*)::int c from public.catalogo_productos`)).rows[0].c : '-';
  tiempos.sort((a, b) => a - b);
  res.push({ N, kb_disco: Math.round(bytes.b / 1024), kb_texto: Math.round(bytes.t / 1024), guardar1_ms: Math.round(tiempos[2]), filas_tabla: filas, leer_lista_ms: leerLista, leer_tabla_ms: leerTabla, uno_lista_ms: unoLista, uno_tabla_ms: unoTabla });
}
console.log(espejo ? 'CON espejo' : 'SIN espejo');
console.table(res);
