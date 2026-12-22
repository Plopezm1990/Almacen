/**
 * Contrato PGlite de supabase/migrations/20261222230000_inv15_proveedores_permisos.sql
 *
 *   node tests/inventario/inv15-proveedores-permisos-pglite-contract.mjs
 *
 * La tabla y sus reglas se copian de QA y producción (iguales el 22/12/2026). Las funciones
 * private.la_tiene_empresa y private.pm06_puede_gestionar_finanzas se simulan con tablas.
 *
 * Qué se fija:
 *   1. Propietario o Encargado crean, cambian y borran proveedores de su empresa.
 *   2. Cajero/a: no crea, no cambia y no borra.
 *   3. Cajero/a: la sincronización normal (reenviar la lista sin cambios, con o sin empresaId
 *      dentro de los datos) sigue funcionando, para no romper su pantalla.
 *   4. Otra empresa: ni lee ni escribe.
 *   5. El servidor (postgres) no queda afectado.
 *   6. Aplicarla dos veces falla en la comprobación previa.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261222230000_inv15_proveedores_permisos.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { try { await db.exec('rollback'); } catch (e2) {} try { await db.exec('reset role'); } catch (e3) {} return { ok: false, error: String(e && (e.message || e)) }; }
}

const db = new PGlite();
const andamio = await exec(db, `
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
  create table public.sim_miembro (uid uuid, empresa text, rol text);
  grant select on public.sim_miembro to authenticated;
  create function private.la_tiene_empresa(p_empresa text) returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.empresa = p_empresa) $$;
  create function private.pm06_puede_gestionar_finanzas() returns boolean language sql stable security definer as $$
    select exists (select 1 from public.sim_miembro m where m.uid = auth.uid() and m.rol in ('Propietario','Encargado')) $$;
  grant execute on all functions in schema private to authenticated;

  create table public.proveedores_empresa (
    id text primary key, empresa_id text not null, datos jsonb not null,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
    check (((datos ->> 'empresaId') is null) or ((datos ->> 'empresaId') = empresa_id)));
  alter table public.proveedores_empresa enable row level security;
  grant select, insert, update, delete on public.proveedores_empresa to authenticated;
  create policy proveedores_empresa_select on public.proveedores_empresa for select to authenticated using (private.la_tiene_empresa(empresa_id));
  create policy proveedores_empresa_insert on public.proveedores_empresa for insert to authenticated with check (private.la_tiene_empresa(empresa_id) and ((datos ->> 'empresaId') = empresa_id));
  create policy proveedores_empresa_update on public.proveedores_empresa for update to authenticated using (private.la_tiene_empresa(empresa_id)) with check (private.la_tiene_empresa(empresa_id) and ((datos ->> 'empresaId') = empresa_id));
  create policy proveedores_empresa_delete on public.proveedores_empresa for delete to authenticated using (private.la_tiene_empresa(empresa_id));

  insert into public.sim_miembro values
    ('11111111-1111-4111-8111-111111111111','E1','Propietario'),
    ('22222222-2222-4222-8222-222222222222','E1','Encargado'),
    ('33333333-3333-4333-8333-333333333333','E1','Cajero/a'),
    ('44444444-4444-4444-8444-444444444444','E2','Propietario');
  insert into public.proveedores_empresa (id, empresa_id, datos) values
    ('P1','E1','{"id":"P1","nombre":"Harinas Sur","empresaId":"E1"}'),
    ('P2','E1','{"id":"P2","nombre":"Lácteos Norte"}');
`);
check('andamio', andamio.ok, andamio.error);

const m1 = await exec(db, MIG);
check('se aplica la migración', m1.ok, m1.error);

const U = { prop: '11111111-1111-4111-8111-111111111111', enc: '22222222-2222-4222-8222-222222222222', caj: '33333333-3333-4333-8333-333333333333', otra: '44444444-4444-4444-8444-444444444444' };
async function como(uid, sql) {
  await db.exec(`update public.sim_usuario set uid = '${uid}'`);
  return exec(db, `begin; set local role authenticated; ${sql}; commit;`);
}
async function nombre(id) {
  const r = await db.query(`select datos->>'nombre' n from public.proveedores_empresa where id = $1`, [id]);
  return r.rows[0] ? r.rows[0].n : null;
}
async function upsertLista(uid, filas) {
  const valores = filas.map((f) => `('${f.id}','E1','${JSON.stringify(f.datos)}'::jsonb)`).join(',');
  return como(uid, `insert into public.proveedores_empresa (id, empresa_id, datos) values ${valores}
    on conflict (id) do update set empresa_id = excluded.empresa_id, datos = excluded.datos`);
}

// 1. Gestión
let r = await como(U.prop, `insert into public.proveedores_empresa (id, empresa_id, datos) values ('P3','E1','{"id":"P3","nombre":"Aceites","empresaId":"E1"}')`);
check('1a. Propietario crea un proveedor', r.ok && (await nombre('P3')) === 'Aceites', r.error);
r = await upsertLista(U.enc, [{ id: 'P3', datos: { id: 'P3', nombre: 'Aceites del Sur', empresaId: 'E1' } }]);
check('1b. Encargado lo cambia (como lo hace la app, con upsert)', r.ok && (await nombre('P3')) === 'Aceites del Sur', r.error);
r = await como(U.enc, `delete from public.proveedores_empresa where id = 'P3'`);
check('1c. Encargado lo borra', r.ok && (await nombre('P3')) === null, r.error);

// 2. Cajero/a no gestiona
r = await como(U.caj, `insert into public.proveedores_empresa (id, empresa_id, datos) values ('P4','E1','{"id":"P4","nombre":"Falso","empresaId":"E1"}')`);
check('2a. Cajero/a no crea', !r.ok && (await nombre('P4')) === null, r.error);
r = await como(U.caj, `update public.proveedores_empresa set datos = jsonb_set(datos,'{nombre}','"Cambiado"') where id = 'P1'`);
check('2b. Cajero/a no cambia con update', !r.ok && (await nombre('P1')) === 'Harinas Sur', r.error);
r = await upsertLista(U.caj, [{ id: 'P1', datos: { id: 'P1', nombre: 'Cambiado', empresaId: 'E1' } }]);
check('2c. Cajero/a no cambia con upsert', !r.ok && (await nombre('P1')) === 'Harinas Sur', r.error);
r = await como(U.caj, `delete from public.proveedores_empresa where id = 'P1'`);
const sigue = (await db.query(`select count(*)::int n from public.proveedores_empresa where id='P1'`)).rows[0].n;
check('2d. Cajero/a no borra', sigue === 1, r.error || 'sin error, pero no se borró nada');
r = await upsertLista(U.caj, [{ id: 'P1', datos: { id: 'P1', nombre: 'Harinas Sur', empresaId: 'E1' } }, { id: 'P5', datos: { id: 'P5', nombre: 'Colado', empresaId: 'E1' } }]);
check('2e. Cajero/a no cuela uno nuevo dentro de una lista sin cambios', !r.ok && (await nombre('P5')) === null, r.error);

// 3. Sincronización sin cambios
r = await upsertLista(U.caj, [
  { id: 'P1', datos: { id: 'P1', nombre: 'Harinas Sur', empresaId: 'E1' } },
  { id: 'P2', datos: { id: 'P2', nombre: 'Lácteos Norte', empresaId: 'E1' } }]);
check('3. Cajero/a reenvía la lista sin cambios (P2 con empresaId añadido por la app) sin error', r.ok, r.error);

// 4. Otra empresa
const vistos = await (async () => { await db.exec(`update public.sim_usuario set uid='${U.otra}'`); await db.exec('set role authenticated'); const q = await db.query('select count(*)::int n from public.proveedores_empresa'); await db.exec('reset role'); return q.rows[0].n; })();
check('4a. otra empresa no ve proveedores ajenos', vistos === 0, String(vistos));
r = await como(U.otra, `update public.proveedores_empresa set datos = jsonb_set(datos,'{nombre}','"X"') where id='P1'`);
check('4b. otra empresa no cambia', (await nombre('P1')) === 'Harinas Sur', r.error);

// 5. Servidor
r = await exec(db, `update public.proveedores_empresa set datos = jsonb_set(datos,'{nota}','"srv"') where id='P1'`);
check('5. postgres puede corregir datos', r.ok, r.error);

// 6. Dos veces
const m2 = await exec(db, MIG);
check('6. aplicarla dos veces falla en la comprobación previa', !m2.ok && /INV15_PREFLIGHT/.test(m2.error), m2.error);

// Paquete de producción: el «deshacer» deja la base como antes, se niega si no está instalada y la
// migración se puede volver a aplicar.
{
  const RB = await readFile(path.join(raiz, 'supabase/production-migrations/inventario-fase1/R15_deshacer_inv15_proveedores.sql'), 'utf8');
  const rb = await exec(db, RB);
  const tras = rb.ok ? (await db.query(`select (not exists (select 1 from pg_trigger where tgname='inv15_proveedores_guardia')) and (select pg_get_expr(polqual, polrelid) from pg_policy where polname='proveedores_empresa_delete') = 'private.la_tiene_empresa(empresa_id)' as ok`)).rows[0].ok : false;
  check('R15a. deshacer deja la base como antes', rb.ok && tras === true, rb.error);
  const rb2 = await exec(db, RB);
  check('R15b. deshacer sin la migración instalada se niega', !rb2.ok && /R15:/.test(rb2.error), rb2.error);
  const mr = await exec(db, MIG);
  check('R15c. tras deshacer, la migración se vuelve a aplicar', mr.ok, mr.error);
}

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
