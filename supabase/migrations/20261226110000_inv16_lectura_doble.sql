-- INV-16, entrega 3 de la fase 4, paso 2: lectura doble.
--
-- Se aplica encima del paso 1 (20261226100000_inv16_catalogo_tablas.sql).
--   * catalogo_productos guarda la posición de cada producto en la lista (orden), para que en el
--     paso 3 la tabla pueda sustituir a la lista sin cambiar el orden en pantalla.
--   * La comparación lista/tabla también señala un orden distinto.
--   * public.inv16_catalogo_lectura_doble(empresa, local): la pantalla la llama para comparar lista y
--     tabla en el mismo instante. Pide el mismo permiso que leer la lista y no devuelve productos,
--     solo el resultado. Cada comprobación queda en private.inv16_lecturas_dobles, para ver por
--     empresa y local que coinciden antes de encender el interruptor del paso 3.
--
-- La lista sigue mandando: la tabla sigue sin leerse desde la web.
-- Deshacer: supabase/production-migrations/inventario-fase4/R16B_deshacer_inv16_lectura_doble.sql

begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

do $preflight$
begin
  if to_regclass('public.catalogo_productos') is null
     or to_regprocedure('private.inv16_espejar_catalogo(text,jsonb)') is null
     or to_regprocedure('private.inv16_catalogo_diferencias(text)') is null then
    raise exception 'INV16B_PREFLIGHT:falta_el_paso_1';
  end if;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'catalogo_productos' and column_name = 'orden')
     or to_regclass('private.inv16_lecturas_dobles') is not null
     or to_regprocedure('public.inv16_catalogo_lectura_doble(text,text)') is not null then
    raise exception 'INV16B_PREFLIGHT:ya_aplicada';
  end if;
end
$preflight$;

alter table public.catalogo_productos add column orden integer;

create or replace function private.inv16_espejar_catalogo(p_empresa text, p_lista jsonb)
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
    select distinct on (e->>'id') e->>'id' as id, e, ord::integer as orden
      from jsonb_array_elements(p_lista) with ordinality t(e, ord)
     where jsonb_typeof(e) = 'object' and nullif(btrim(e->>'id'), '') is not null
     order by e->>'id', ord desc
  )
  insert into public.catalogo_productos as c
         (empresa_id, producto_id, local_id, nombre, codigo_barras, activo, eliminado, datos, orden, actualizado_en)
  select p_empresa,
         src.id,
         nullif(src.e->>'localId', ''),
         src.e->>'nombre',
         nullif(btrim(coalesce(src.e->>'codigoBarras', '')), ''),
         coalesce(src.e->'activo', 'true'::jsonb) <> 'false'::jsonb,
         nullif(btrim(coalesce(src.e->>'eliminadoEn', '')), '') is not null,
         src.e,
         src.orden,
         now()
    from src
  on conflict (empresa_id, producto_id) do update
     set local_id = excluded.local_id,
         nombre = excluded.nombre,
         codigo_barras = excluded.codigo_barras,
         activo = excluded.activo,
         eliminado = excluded.eliminado,
         datos = excluded.datos,
         orden = excluded.orden,
         actualizado_en = excluded.actualizado_en
   where c.datos is distinct from excluded.datos or c.orden is distinct from excluded.orden;
  get diagnostics v_escritas = row_count;

  return v_borradas + v_escritas;
end
$function$;
revoke all on function private.inv16_espejar_catalogo(text, jsonb) from public, anon, authenticated;

create or replace function private.inv16_catalogo_diferencias(p_empresa text default null)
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
  select v.empresa_id, v.id, 'orden'
    from validos v
    join public.catalogo_productos c on c.empresa_id = v.empresa_id and c.producto_id = v.id
   where v.veces = 1 and c.datos is not distinct from v.e and c.orden is distinct from v.ord::integer
  union all
  select c.empresa_id, c.producto_id, 'sobra_en_tabla'
    from public.catalogo_productos c
    join empresas em on em.empresa_id = c.empresa_id
   where not exists (select 1 from validos v where v.empresa_id = c.empresa_id and v.id = c.producto_id)
$function$;
revoke all on function private.inv16_catalogo_diferencias(text) from public, anon, authenticated;

create table private.inv16_lecturas_dobles (
  id bigint generated always as identity primary key,
  empresa_id text not null,
  local_id text,
  usuario uuid,
  productos_lista integer not null,
  filas_tabla integer not null,
  diferencias integer not null,
  coincide boolean not null,
  comprobado_en timestamptz not null default now()
);
create index inv16_lecturas_dobles_empresa_idx on private.inv16_lecturas_dobles (empresa_id, local_id, comprobado_en desc);
revoke all on table private.inv16_lecturas_dobles from public, anon, authenticated;

create function public.inv16_catalogo_lectura_doble(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $function$
declare
  v_empresa text := nullif(btrim(p_empresa_id), '');
  v_local text := nullif(btrim(p_local_id), '');
  v_lista integer;
  v_tabla integer;
  v_diferencias integer;
  v_detalle jsonb;
begin
  if auth.uid() is null then
    raise exception 'inv16_no_autorizado' using errcode = '42501';
  end if;
  if v_empresa is null or not private.plataforma_kv_permitido(v_empresa, null, 'productos', 'leer') then
    raise exception 'inv16_no_autorizado' using errcode = '42501';
  end if;

  select coalesce((select jsonb_array_length(k.value) from public.almacen_kv k
                    where k.key = 'productos' and k.empresa_id = v_empresa and k.local_id is null
                      and jsonb_typeof(k.value) = 'array'), 0)
    into v_lista;
  select count(*) into v_tabla from public.catalogo_productos c where c.empresa_id = v_empresa;
  select count(*),
         coalesce(jsonb_agg(jsonb_build_object('producto_id', x.producto_id, 'motivo', x.motivo)) filter (where x.n <= 20), '[]'::jsonb)
    into v_diferencias, v_detalle
    from (select d.producto_id, d.motivo, row_number() over (order by d.motivo, d.producto_id) as n
            from private.inv16_catalogo_diferencias(v_empresa) d) x;

  insert into private.inv16_lecturas_dobles (empresa_id, local_id, usuario, productos_lista, filas_tabla, diferencias, coincide)
  values (v_empresa, v_local, auth.uid(), v_lista, v_tabla, v_diferencias, v_diferencias = 0);

  return jsonb_build_object(
    'ok', true,
    'coincide', v_diferencias = 0,
    'productos_lista', v_lista,
    'filas_tabla', v_tabla,
    'diferencias', v_diferencias,
    'detalle', v_detalle
  );
end
$function$;
revoke all on function public.inv16_catalogo_lectura_doble(text, text) from public, anon;
grant execute on function public.inv16_catalogo_lectura_doble(text, text) to authenticated;

-- Copia del orden actual.
select private.inv16_espejar_catalogo(k.empresa_id, k.value)
  from public.almacen_kv k
 where k.key = 'productos' and k.local_id is null;

do $postflight$
begin
  if exists (select 1 from private.inv16_catalogo_diferencias(null) d where d.motivo in ('falta_en_tabla', 'distinto', 'sobra_en_tabla', 'orden')) then
    raise exception 'INV16B_POSTFLIGHT:la_copia_no_coincide';
  end if;
end
$postflight$;

select pg_notify('pgrst', 'reload schema');

commit;
