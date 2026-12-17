-- Espacios por local · endurecimiento de la administración
-- QA primero. No activa todavía el consumo de stock por espacio.
--
-- Corrige cuatro casos de la fase administrativa:
-- 1) una planta con espacios activos no se puede desactivar desde el servidor;
-- 2) un espacio puede quitarse de su planta enviando texto vacío;
-- 3) los espacios iniciales desactivados pueden reactivarse;
-- 4) un espacio sin saldo puede eliminarse aunque conserve filas de saldo a cero.

create or replace function public.actualizar_planta_local(
  p_id text,
  p_nombre text,
  p_orden integer default null,
  p_descripcion text default null,
  p_activo boolean default null
) returns public.local_plantas
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v public.local_plantas;
begin
  select * into v
    from public.local_plantas
   where id = p_id
   for update;
  if not found then
    raise exception 'planta_no_encontrada';
  end if;
  if not private.espacios_puede_gestionar(v.empresa_id, v.local_id) then
    raise exception 'espacios_no_autorizado';
  end if;
  if p_nombre is not null and nullif(btrim(p_nombre), '') is null then
    raise exception 'nombre_requerido';
  end if;
  if p_activo = false
     and exists (
       select 1
         from public.local_espacios e
        where e.empresa_id = v.empresa_id
          and e.local_id = v.local_id
          and e.planta_id = v.id
          and e.activo
     ) then
    raise exception 'planta_con_espacios_activos';
  end if;
  update public.local_plantas
     set nombre = coalesce(nullif(btrim(p_nombre), ''), nombre),
         orden = coalesce(p_orden, orden),
         descripcion = coalesce(btrim(p_descripcion), descripcion),
         activo = coalesce(p_activo, activo),
         updated_at = now()
   where id = p_id
   returning * into v;
  return v;
end;
$$;

create or replace function public.actualizar_espacio_local(
  p_id text,
  p_planta_id text default null,
  p_nombre text default null,
  p_tipo text default null,
  p_ubicacion_detalle text default null,
  p_descripcion text default null,
  p_orden integer default null,
  p_activo boolean default null
) returns public.local_espacios
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v public.local_espacios;
  v_planta_id text;
begin
  select * into v
    from public.local_espacios
   where id = p_id
   for update;
  if not found then
    raise exception 'espacio_no_encontrado';
  end if;
  if not private.espacios_puede_gestionar(v.empresa_id, v.local_id) then
    raise exception 'espacios_no_autorizado';
  end if;
  if p_nombre is not null and nullif(btrim(p_nombre), '') is null then
    raise exception 'nombre_requerido';
  end if;
  if p_tipo is not null and p_tipo not in ('ALMACEN','VENTA','PREPARACION') then
    raise exception 'tipo_invalido';
  end if;
  v_planta_id := nullif(btrim(coalesce(p_planta_id, '')), '');
  if v_planta_id is not null
     and not exists (
       select 1
         from public.local_plantas p
        where p.id = v_planta_id
          and p.empresa_id = v.empresa_id
          and p.local_id = v.local_id
          and p.activo
     ) then
    raise exception 'planta_no_disponible';
  end if;
  update public.local_espacios
     set planta_id = case when p_planta_id is null then planta_id else v_planta_id end,
         nombre = coalesce(nullif(btrim(p_nombre), ''), nombre),
         tipo = coalesce(p_tipo, tipo),
         ubicacion_detalle = coalesce(btrim(p_ubicacion_detalle), ubicacion_detalle),
         descripcion = coalesce(btrim(p_descripcion), descripcion),
         orden = coalesce(p_orden, orden),
         activo = coalesce(p_activo, activo),
         updated_at = now()
   where id = p_id
   returning * into v;
  return v;
end;
$$;

create or replace function public.eliminar_espacio_local(p_id text)
returns boolean
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v public.local_espacios;
begin
  select * into v
    from public.local_espacios
   where id = p_id
   for update;
  if not found then
    raise exception 'espacio_no_encontrado';
  end if;
  if not private.espacios_puede_gestionar(v.empresa_id, v.local_id) then
    raise exception 'espacios_no_autorizado';
  end if;
  if exists (
    select 1
      from public.stock_espacio_saldo s
     where s.empresa_id = v.empresa_id
       and s.local_id = v.local_id
       and s.espacio_id = v.id
       and s.cantidad <> 0
  ) then
    raise exception 'espacio_con_stock';
  end if;
  delete from public.stock_espacio_saldo
   where empresa_id = v.empresa_id
     and local_id = v.local_id
     and espacio_id = v.id;
  delete from public.local_espacios
   where id = v.id;
  return true;
end;
$$;

revoke all on function public.actualizar_planta_local(text,text,integer,text,boolean) from public, anon;
revoke all on function public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean) from public, anon;
revoke all on function public.eliminar_espacio_local(text) from public, anon;
grant execute on function public.actualizar_planta_local(text,text,integer,text,boolean) to authenticated;
grant execute on function public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean) to authenticated;
grant execute on function public.eliminar_espacio_local(text) to authenticated;
