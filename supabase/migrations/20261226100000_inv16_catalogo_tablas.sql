-- INV-16, entrega 3 de la fase 4, paso 1: el catálogo en una tabla.
--
-- Hoy el catálogo de cada empresa es una sola lista JSON (almacen_kv, clave «productos»). Guardar un
-- producto reescribe la lista entera, y abc_productos_guardar_lista rechaza más de 2.000 productos.
--
-- Este paso crea public.catalogo_productos, una fila por producto, y la mantiene igual que la lista:
--   * copia inicial desde almacen_kv;
--   * un disparador AFTER en almacen_kv la pone al día en la misma operación cada vez que cambia la
--     lista. Así todo lo que hoy guarda productos escribe en los dos sitios sin cambiar esas funciones.
--
-- La lista sigue mandando: ninguna pantalla lee todavía la tabla.
-- El espejo NUNCA impide guardar. Un id repetido o vacío, o un error inesperado, se apuntan en
-- private.inv16_espejo_incidencias y el guardado de la lista sigue adelante.
-- private.inv16_catalogo_diferencias compara la lista con la tabla, para las comprobaciones.
--
-- La tabla no se expone: ni anon ni authenticated la leen ni la escriben.
--
-- Deshacer: supabase/production-migrations/inventario-fase4/R16_deshacer_inv16_catalogo_tablas.sql
-- (quita el disparador, las funciones y las tablas; almacen_kv no se toca).

begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

do $preflight$
begin
  if to_regclass('public.almacen_kv') is null then
    raise exception 'INV16_PREFLIGHT:falta_almacen_kv';
  end if;
  if to_regclass('public.catalogo_productos') is not null
     or to_regclass('private.inv16_espejo_incidencias') is not null
     or to_regprocedure('private.inv16_espejar_catalogo(text,jsonb)') is not null then
    raise exception 'INV16_PREFLIGHT:ya_aplicada';
  end if;
end
$preflight$;

create table public.catalogo_productos (
  empresa_id text not null,
  producto_id text not null,
  local_id text,
  nombre text,
  codigo_barras text,
  activo boolean not null default true,
  eliminado boolean not null default false,
  datos jsonb not null,
  actualizado_en timestamptz not null default now(),
  primary key (empresa_id, producto_id)
);
comment on table public.catalogo_productos is
  'INV-16: una fila por producto. Espejo de almacen_kv (clave productos) mantenido por disparador; la lista sigue mandando.';

create index catalogo_productos_local_idx on public.catalogo_productos (empresa_id, local_id);
create index catalogo_productos_nombre_idx on public.catalogo_productos (empresa_id, lower(nombre));
create index catalogo_productos_ean_idx on public.catalogo_productos (empresa_id, codigo_barras) where codigo_barras is not null;

alter table public.catalogo_productos enable row level security;
revoke all on table public.catalogo_productos from public, anon, authenticated;

create table private.inv16_espejo_incidencias (
  id bigint generated always as identity primary key,
  empresa_id text,
  motivo text not null,
  ocurrido_en timestamptz not null default now()
);
revoke all on table private.inv16_espejo_incidencias from public, anon, authenticated;

-- Pone la tabla igual que la lista de una empresa. Devuelve cuántas filas cambió.
create function private.inv16_espejar_catalogo(p_empresa text, p_lista jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_borradas integer := 0;
  v_escritas integer := 0;
  v_total integer;
  v_validos integer;
begin
  if p_empresa is null or p_lista is null or jsonb_typeof(p_lista) <> 'array' then
    return 0;
  end if;

  select count(*),
         count(distinct e->>'id') filter (where jsonb_typeof(e) = 'object' and nullif(btrim(e->>'id'), '') is not null)
    into v_total, v_validos
    from jsonb_array_elements(p_lista) e;
  if v_validos <> v_total then
    insert into private.inv16_espejo_incidencias (empresa_id, motivo)
    values (p_empresa, 'ids_repetidos_o_vacios:' || (v_total - v_validos));
  end if;

  -- Con un id repetido se queda la última aparición; la comparación lo seguirá señalando.
  with src as (
    select distinct on (e->>'id') e->>'id' as id
      from jsonb_array_elements(p_lista) with ordinality t(e, ord)
     where jsonb_typeof(e) = 'object' and nullif(btrim(e->>'id'), '') is not null
     order by e->>'id', ord desc
  )
  delete from public.catalogo_productos c
   where c.empresa_id = p_empresa
     and not exists (select 1 from src where src.id = c.producto_id);
  get diagnostics v_borradas = row_count;

  with src as (
    select distinct on (e->>'id') e->>'id' as id, e
      from jsonb_array_elements(p_lista) with ordinality t(e, ord)
     where jsonb_typeof(e) = 'object' and nullif(btrim(e->>'id'), '') is not null
     order by e->>'id', ord desc
  )
  insert into public.catalogo_productos as c
         (empresa_id, producto_id, local_id, nombre, codigo_barras, activo, eliminado, datos, actualizado_en)
  select p_empresa,
         src.id,
         nullif(src.e->>'localId', ''),
         src.e->>'nombre',
         nullif(btrim(coalesce(src.e->>'codigoBarras', '')), ''),
         coalesce(src.e->'activo', 'true'::jsonb) <> 'false'::jsonb,
         nullif(btrim(coalesce(src.e->>'eliminadoEn', '')), '') is not null,
         src.e,
         now()
    from src
  on conflict (empresa_id, producto_id) do update
     set local_id = excluded.local_id,
         nombre = excluded.nombre,
         codigo_barras = excluded.codigo_barras,
         activo = excluded.activo,
         eliminado = excluded.eliminado,
         datos = excluded.datos,
         actualizado_en = excluded.actualizado_en
   where c.datos is distinct from excluded.datos;
  get diagnostics v_escritas = row_count;

  return v_borradas + v_escritas;
end
$function$;
revoke all on function private.inv16_espejar_catalogo(text, jsonb) from public, anon, authenticated;

create function private.inv16_espejo_almacen_kv()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  begin
    perform private.inv16_espejar_catalogo(new.empresa_id, new.value);
  exception when others then
    -- El espejo nunca impide guardar la lista.
    insert into private.inv16_espejo_incidencias (empresa_id, motivo)
    values (new.empresa_id, 'error:' || sqlstate || ':' || left(sqlerrm, 200));
  end;
  return null;
end
$function$;
revoke all on function private.inv16_espejo_almacen_kv() from public, anon, authenticated;

create trigger inv16_catalogo_espejo
  after insert or update of value, key, empresa_id, local_id on public.almacen_kv
  for each row
  when (new.key = 'productos' and new.local_id is null)
  execute function private.inv16_espejo_almacen_kv();

-- Diferencias entre la lista y la tabla. Solo empresas con lista; sin filas = coinciden.
create function private.inv16_catalogo_diferencias(p_empresa text default null)
returns table (empresa_id text, producto_id text, motivo text)
language sql
stable
security definer
set search_path = ''
as $function$
  with lista as (
    select k.empresa_id, t.e, t.ord
      from public.almacen_kv k
      cross join lateral jsonb_array_elements(k.value) with ordinality t(e, ord)
     where k.key = 'productos' and k.local_id is null and jsonb_typeof(k.value) = 'array'
       and (p_empresa is null or k.empresa_id = p_empresa)
  ),
  empresas as (
    select k.empresa_id
      from public.almacen_kv k
     where k.key = 'productos' and k.local_id is null and jsonb_typeof(k.value) = 'array'
       and (p_empresa is null or k.empresa_id = p_empresa)
  ),
  validos as (
    select l.empresa_id, l.e->>'id' as id, l.e, l.ord,
           count(*) over (partition by l.empresa_id, l.e->>'id') as veces
      from lista l
     where jsonb_typeof(l.e) = 'object' and nullif(btrim(l.e->>'id'), '') is not null
  )
  select l.empresa_id, null::text, 'sin_id'
    from lista l
   where not (jsonb_typeof(l.e) = 'object' and nullif(btrim(l.e->>'id'), '') is not null)
  union all
  select distinct v.empresa_id, v.id, 'repetido'
    from validos v where v.veces > 1
  union all
  select v.empresa_id, v.id, 'falta_en_tabla'
    from validos v
   where v.veces = 1
     and not exists (select 1 from public.catalogo_productos c where c.empresa_id = v.empresa_id and c.producto_id = v.id)
  union all
  select v.empresa_id, v.id, 'distinto'
    from validos v
    join public.catalogo_productos c on c.empresa_id = v.empresa_id and c.producto_id = v.id
   where v.veces = 1 and c.datos is distinct from v.e
  union all
  select c.empresa_id, c.producto_id, 'sobra_en_tabla'
    from public.catalogo_productos c
    join empresas em on em.empresa_id = c.empresa_id
   where not exists (select 1 from validos v where v.empresa_id = c.empresa_id and v.id = c.producto_id)
$function$;
revoke all on function private.inv16_catalogo_diferencias(text) from public, anon, authenticated;

-- Copia inicial.
select private.inv16_espejar_catalogo(k.empresa_id, k.value)
  from public.almacen_kv k
 where k.key = 'productos' and k.local_id is null;

do $postflight$
begin
  if exists (select 1 from private.inv16_catalogo_diferencias(null) d where d.motivo in ('falta_en_tabla', 'distinto', 'sobra_en_tabla')) then
    raise exception 'INV16_POSTFLIGHT:la_copia_no_coincide';
  end if;
end
$postflight$;

select pg_notify('pgrst', 'reload schema');

commit;
