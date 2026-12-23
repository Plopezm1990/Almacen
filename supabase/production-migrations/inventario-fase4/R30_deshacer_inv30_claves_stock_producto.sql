-- Deshacer INV-30 paso 4a (20261226130000_inv30_claves_stock_producto.sql).
-- Quita las tres claves, sus índices y el informe de huérfanas, y deja el espejo como en el paso 2.
-- No toca ninguna fila.

begin;

set local lock_timeout = '5s';

do $preflight$
begin
  if to_regprocedure('private.inv30_huerfanos()') is null then
    raise exception 'INV30_DESHACER:no_instalada';
  end if;
end
$preflight$;

alter table public.stock_ubicacion drop constraint if exists inv30_stock_ubicacion_producto;
alter table public.stock_espacio_saldo drop constraint if exists inv30_stock_espacio_saldo_producto;
alter table public.stock_producto_espacios drop constraint if exists inv30_stock_producto_espacios_producto;
drop index if exists public.inv30_stock_ubicacion_producto_idx;
drop index if exists public.inv30_stock_espacio_saldo_producto_idx;
drop index if exists public.inv30_stock_producto_espacios_producto_idx;
drop function private.inv30_huerfanos();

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

commit;
