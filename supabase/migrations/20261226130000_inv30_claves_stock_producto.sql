-- INV-30, entrega 3 de la fase 4, paso 4a: el stock no puede apuntar a un producto que no existe.
--
-- Se aplica encima de los pasos 1 y 2 de INV-16 (tabla public.catalogo_productos y su espejo).
--   * Claves foráneas (empresa_id, producto_id) -> catalogo_productos en stock_ubicacion,
--     stock_espacio_saldo y stock_producto_espacios, con ON DELETE RESTRICT.
--     Se crean NOT VALID: las filas huérfanas que ya existen (en QA, sobre todo en QA-A1) no se tocan
--     y se pueden seguir actualizando, pero ninguna fila nueva puede apuntar a un producto inexistente.
--     Si una tabla no tiene huérfanas, la clave se valida entera aquí mismo.
--   * El espejo de la lista ya no borra de la tabla un producto que aún tiene stock: lo deja y apunta
--     la incidencia «quitado_con_stock:N». Así guardar la lista nunca falla por las claves.
--   * private.inv30_huerfanos(): cuenta por tabla, empresa y local las filas que apuntan a un
--     producto que no está en el catálogo (stock y también historial, solo para informar).
--   * Índices (empresa_id, producto_id) en las tres tablas, para que comprobar las claves al quitar
--     un producto no recorra la tabla entera.
--
-- No se ponen claves en el historial (movimientos, operaciones, devoluciones, pedidos): son registros
-- de lo que pasó y deben quedarse aunque el producto se fusione con otro (INV-35).
-- Deshacer: supabase/production-migrations/inventario-fase4/R30_deshacer_inv30_claves_stock_producto.sql

begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

do $preflight$
begin
  if to_regclass('public.catalogo_productos') is null
     or to_regprocedure('private.inv16_espejar_catalogo(text,jsonb)') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'catalogo_productos' and column_name = 'orden')
     or to_regclass('public.stock_ubicacion') is null
     or to_regclass('public.stock_espacio_saldo') is null
     or to_regclass('public.stock_producto_espacios') is null then
    raise exception 'INV30_PREFLIGHT:falta_el_paso_2';
  end if;
  if exists (select 1 from pg_constraint where conname like 'inv30\_%')
     or to_regprocedure('private.inv30_huerfanos()') is not null then
    raise exception 'INV30_PREFLIGHT:ya_aplicada';
  end if;
  if md5(pg_get_functiondef('private.inv16_espejar_catalogo(text,jsonb)'::regprocedure))
     <> '290460380c57ee98db500d4dcfa3d23c' then
    raise exception 'INV30_PREFLIGHT:el_espejo_no_es_el_esperado';
  end if;
end
$preflight$;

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
  v_con_stock integer := 0;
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
  -- INV-30: un producto que aún tiene stock no se borra de la tabla (las claves foráneas lo
  -- impedirían y el guardado de la lista no debe fallar nunca). Se queda y se apunta la incidencia.
  , quitados as (
    select c.producto_id
      from public.catalogo_productos c
     where c.empresa_id = p_empresa
       and not exists (select 1 from src where src.id = c.producto_id)
  ), con_stock as (
    select q.producto_id from quitados q
     where exists (select 1 from public.stock_ubicacion s where s.empresa_id = p_empresa and s.producto_id = q.producto_id)
        or exists (select 1 from public.stock_espacio_saldo s where s.empresa_id = p_empresa and s.producto_id = q.producto_id)
        or exists (select 1 from public.stock_producto_espacios s where s.empresa_id = p_empresa and s.producto_id = q.producto_id)
  ), borradas as (
    delete from public.catalogo_productos c
     where c.empresa_id = p_empresa
       and c.producto_id in (select producto_id from quitados)
       and c.producto_id not in (select producto_id from con_stock)
    returning 1
  )
  select (select count(*) from borradas), (select count(*) from con_stock)
    into v_borradas, v_con_stock;
  if v_con_stock > 0 then
    insert into private.inv16_espejo_incidencias (empresa_id, motivo)
    values (p_empresa, 'quitado_con_stock:' || v_con_stock);
  end if;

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

create index if not exists inv30_stock_ubicacion_producto_idx on public.stock_ubicacion (empresa_id, producto_id);
create index if not exists inv30_stock_espacio_saldo_producto_idx on public.stock_espacio_saldo (empresa_id, producto_id);
create index if not exists inv30_stock_producto_espacios_producto_idx on public.stock_producto_espacios (empresa_id, producto_id);

alter table public.stock_ubicacion
  add constraint inv30_stock_ubicacion_producto foreign key (empresa_id, producto_id)
  references public.catalogo_productos (empresa_id, producto_id) on delete restrict not valid;
alter table public.stock_espacio_saldo
  add constraint inv30_stock_espacio_saldo_producto foreign key (empresa_id, producto_id)
  references public.catalogo_productos (empresa_id, producto_id) on delete restrict not valid;
alter table public.stock_producto_espacios
  add constraint inv30_stock_producto_espacios_producto foreign key (empresa_id, producto_id)
  references public.catalogo_productos (empresa_id, producto_id) on delete restrict not valid;

-- Donde no hay huérfanas, la clave se valida entera (solo lee).
do $validar$
declare
  r record;
  n bigint;
begin
  for r in select * from (values
    ('stock_ubicacion', 'inv30_stock_ubicacion_producto'),
    ('stock_espacio_saldo', 'inv30_stock_espacio_saldo_producto'),
    ('stock_producto_espacios', 'inv30_stock_producto_espacios_producto')) v(tabla, clave)
  loop
    execute format(
      'select count(*) from public.%I x where not exists (select 1 from public.catalogo_productos c
          where c.empresa_id = x.empresa_id and c.producto_id = x.producto_id)', r.tabla) into n;
    if n = 0 then
      execute format('alter table public.%I validate constraint %I', r.tabla, r.clave);
    end if;
  end loop;
end
$validar$;

create function private.inv30_huerfanos()
returns table (tabla text, empresa_id text, local_id text, huerfanas bigint)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_tabla text;
  v_local boolean;
begin
  foreach v_tabla in array array[
    'stock_ubicacion', 'stock_espacio_saldo', 'stock_producto_espacios',
    'movimientos_stock', 'stock_operaciones', 'stock_espacio_movimientos',
    'devoluciones_venta', 'devoluciones_proveedor', 'pedido_lineas', 'comanda_lineas',
    'catalogo_tpv_productos', 'producto_precio_historial'
  ] loop
    if to_regclass('public.' || v_tabla) is null
       or not exists (select 1 from information_schema.columns c
                       where c.table_schema = 'public' and c.table_name = v_tabla and c.column_name = 'producto_id')
       or not exists (select 1 from information_schema.columns c
                       where c.table_schema = 'public' and c.table_name = v_tabla and c.column_name = 'empresa_id') then
      continue;
    end if;
    v_local := exists (select 1 from information_schema.columns c
                        where c.table_schema = 'public' and c.table_name = v_tabla and c.column_name = 'local_id');
    return query execute format(
      'select %L::text, x.empresa_id::text, %s, count(*)::bigint
         from public.%I x
        where x.producto_id is not null
          and not exists (select 1 from public.catalogo_productos c
                           where c.empresa_id = x.empresa_id and c.producto_id = x.producto_id)
        group by 2, 3',
      v_tabla, case when v_local then 'x.local_id::text' else 'null::text' end, v_tabla);
  end loop;
end
$function$;
revoke all on function private.inv30_huerfanos() from public, anon, authenticated;

do $postflight$
begin
  if (select count(*) from pg_constraint where conname in (
        'inv30_stock_ubicacion_producto', 'inv30_stock_espacio_saldo_producto',
        'inv30_stock_producto_espacios_producto')) <> 3 then
    raise exception 'INV30_POSTFLIGHT:faltan_claves';
  end if;
  if exists (select 1 from private.inv16_catalogo_diferencias(null)) then
    raise exception 'INV30_POSTFLIGHT:la_copia_no_coincide';
  end if;
end
$postflight$;

commit;
