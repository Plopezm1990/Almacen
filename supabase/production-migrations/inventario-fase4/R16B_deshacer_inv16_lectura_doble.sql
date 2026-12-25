-- Marcha atrás de 20261226110000_inv16_lectura_doble.sql (INV-16, entrega 3, paso 2).
-- Vuelve al paso 1 tal cual: quita la función de lectura doble, el registro de comprobaciones y la
-- columna orden, y deja el espejo y la comparación como estaban. La lista no se toca y el espejo del
-- paso 1 sigue funcionando. Para quitar también el paso 1: R16_deshacer_inv16_catalogo_tablas.sql.
begin;
do $$
begin
  if to_regprocedure('public.inv16_catalogo_lectura_doble(text,text)') is null then
    raise exception 'INV16B_DESHACER:no_instalada';
  end if;
  -- Primero hay que deshacer lo que va encima (R16C para el 3a, R30 para el 4a): el 3a lee la columna
  -- orden y el 4a cambió el espejo para no borrar productos con stock.
  if to_regprocedure('public.inv16_catalogo_leer(text,text)') is not null or to_regclass('private.inv16_lectura_tabla') is not null then
    raise exception 'INV16B_DESHACER:paso3a_instalado';
  end if;
  if to_regprocedure('private.inv30_huerfanos()') is not null
     or exists (select 1 from pg_constraint where conname in ('inv30_stock_ubicacion_producto', 'inv30_stock_espacio_saldo_producto', 'inv30_stock_producto_espacios_producto')) then
    raise exception 'INV16B_DESHACER:paso4a_instalado';
  end if;
end $$;

drop function public.inv16_catalogo_lectura_doble(text, text);
drop table private.inv16_lecturas_dobles;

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
  select c.empresa_id, c.producto_id, 'sobra_en_tabla'
    from public.catalogo_productos c
    join empresas em on em.empresa_id = c.empresa_id
   where not exists (select 1 from validos v where v.empresa_id = c.empresa_id and v.id = c.producto_id)
$function$;
revoke all on function private.inv16_catalogo_diferencias(text) from public, anon, authenticated;

alter table public.catalogo_productos drop column orden;

select pg_notify('pgrst', 'reload schema');
commit;
