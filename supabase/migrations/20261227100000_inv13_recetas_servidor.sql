-- INV-13 (fase 4 del inventario, entrega 4, paso 1): las recetas pasan al servidor y cada local tiene
-- un interruptor, apagado, para descontar los ingredientes al vender (eso llega en el paso 3).
--
-- Hasta ahora las fichas de coste solo vivían en el equipo (la colección fichasCosto) y ninguna
-- función del servidor las consultaba: al vender solo bajaba el producto vendido.
--
--   · public.inv13_recetas: una receta por producto y local. Modo FABRICADO («se fabrica antes»: al
--     vender baja el propio producto, como hoy) o AL_MOMENTO («se prepara al momento»: al vender bajarán
--     sus ingredientes). Rendimiento (unidades que salen de la receta) e ingredientes con su cantidad,
--     en la unidad del producto. Todos los del local la leen; nadie la escribe desde la web.
--   · public.inv13_guardar_receta: Propietario o Encargado con acceso al local. Valida los datos, no
--     deja anidar platos «al momento» (un solo nivel) ni que otra ficha pise la receta de un producto.
--     Guardar lo mismo no cambia la versión. Responde qué ingredientes no tienen stock en el local.
--   · public.inv13_borrar_receta: los mismos permisos. Borrar una receta que no existe no falla.
--   · public.inv13_recetas_local + public.inv13_activar_recetas: interruptor por local. Sin fila, está
--     apagado. Solo el Propietario lo cambia. No se enciende en locales con stock por espacios.
--   · Marcha atrás: supabase/production-migrations/inventario-fase4/R13_deshacer_inv13_recetas_servidor.sql

do $$
begin
  if to_regclass('public.inv13_recetas') is not null or to_regclass('public.inv13_recetas_local') is not null
     or to_regprocedure('public.inv13_guardar_receta(text,text,text,text,numeric,jsonb,text)') is not null then
    raise exception 'INV13_PREFLIGHT:ya_aplicada';
  end if;
  if to_regclass('public.stock_ubicacion') is null or to_regclass('public.stock_espacio_activacion') is null
     or to_regprocedure('private.la_tiene_local(text,text)') is null or to_regprocedure('private.la_rol()') is null
     or to_regprocedure('private.la_usuario_activo()') is null
     or to_regprocedure('private.pm07_puede_gestionar_stock()') is null then
    raise exception 'INV13_PREFLIGHT:faltan_dependencias';
  end if;
end $$;

create table public.inv13_recetas (
  empresa_id text not null,
  local_id text not null,
  producto_id text not null check (length(producto_id) between 1 and 200),
  ficha_id text check (ficha_id is null or length(ficha_id) between 1 and 200),
  modo text not null check (modo in ('FABRICADO','AL_MOMENTO')),
  rendimiento numeric(18,6) not null check (rendimiento > 0),
  componentes jsonb not null check (jsonb_typeof(componentes) = 'array'),
  version integer not null default 1 check (version >= 1),
  actualizado_por uuid not null,
  updated_at timestamptz not null default now(),
  primary key (empresa_id, local_id, producto_id)
);
alter table public.inv13_recetas enable row level security;
revoke all on table public.inv13_recetas from public, anon, authenticated;
grant select on table public.inv13_recetas to authenticated;
create policy inv13_recetas_select on public.inv13_recetas
  for select to authenticated using (private.la_tiene_local(empresa_id, local_id));

create table public.inv13_recetas_local (
  empresa_id text not null,
  local_id text not null,
  activo boolean not null default false,
  actualizado_por uuid not null,
  updated_at timestamptz not null default now(),
  primary key (empresa_id, local_id)
);
alter table public.inv13_recetas_local enable row level security;
revoke all on table public.inv13_recetas_local from public, anon, authenticated;
grant select on table public.inv13_recetas_local to authenticated;
create policy inv13_recetas_local_select on public.inv13_recetas_local
  for select to authenticated using (private.la_tiene_local(empresa_id, local_id));

create function public.inv13_guardar_receta(
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_modo text,
  p_rendimiento numeric,
  p_componentes jsonb,
  p_ficha_id text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_producto text := btrim(coalesce(p_producto_id, ''));
  v_modo text := upper(btrim(coalesce(p_modo, '')));
  v_ficha text := nullif(btrim(coalesce(p_ficha_id, '')), '');
  v_rendimiento numeric;
  v_componentes jsonb := '[]'::jsonb;
  v_ids text[] := '{}';
  v_c jsonb;
  v_id text;
  v_cantidad numeric;
  v_actual public.inv13_recetas%rowtype;
  v_replayed boolean := false;
  v_version integer;
  v_sin_stock jsonb;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(), false)
     or not coalesce(private.pm07_puede_gestionar_stock(), false)
     or not coalesce(private.la_tiene_local(p_empresa_id, p_local_id), false) then
    raise exception 'receta_no_autorizada';
  end if;
  if v_producto = '' or length(v_producto) > 200 then raise exception 'producto_invalido'; end if;
  if v_modo not in ('FABRICADO','AL_MOMENTO') then raise exception 'modo_invalido'; end if;
  if v_ficha is not null and length(v_ficha) > 200 then raise exception 'ficha_invalida'; end if;
  if p_rendimiento is null or p_rendimiento::text in ('NaN','Infinity','-Infinity')
     or p_rendimiento <= 0 or p_rendimiento > 100000 or round(p_rendimiento, 6) <= 0 then
    raise exception 'rendimiento_invalido';
  end if;
  v_rendimiento := trim_scale(round(p_rendimiento, 6));
  if p_componentes is null or jsonb_typeof(p_componentes) <> 'array'
     or jsonb_array_length(p_componentes) = 0 or jsonb_array_length(p_componentes) > 50 then
    raise exception 'componentes_invalidos';
  end if;
  for v_c in select e.value from jsonb_array_elements(p_componentes) e loop
    if jsonb_typeof(v_c) is distinct from 'object' or jsonb_typeof(v_c->'productoId') is distinct from 'string' then
      raise exception 'componentes_invalidos';
    end if;
    v_id := btrim(v_c->>'productoId');
    if v_id = '' or length(v_id) > 200 then raise exception 'componentes_invalidos'; end if;
    if jsonb_typeof(v_c->'cantidad') is distinct from 'number' then raise exception 'cantidad_invalida'; end if;
    v_cantidad := (v_c->>'cantidad')::numeric;
    if v_cantidad <= 0 or v_cantidad > 1000000 or round(v_cantidad, 6) <= 0 then raise exception 'cantidad_invalida'; end if;
    if v_id = v_producto then raise exception 'receta_circular'; end if;
    if v_id = any(v_ids) then raise exception 'ingrediente_repetido'; end if;
    v_ids := v_ids || v_id;
    v_componentes := v_componentes || jsonb_build_array(jsonb_build_object('productoId', v_id, 'cantidad', trim_scale(round(v_cantidad, 6))));
  end loop;

  -- Una receta a la vez por local: las comprobaciones de un solo nivel no se cruzan.
  perform pg_advisory_xact_lock(hashtextextended(format('inv13:%s:%s', p_empresa_id, p_local_id), 0));

  if v_modo = 'AL_MOMENTO' then
    select r.producto_id into v_id from public.inv13_recetas r
     where r.empresa_id = p_empresa_id and r.local_id = p_local_id and r.modo = 'AL_MOMENTO' and r.producto_id = any(v_ids)
     limit 1;
    if found then raise exception 'ingrediente_al_momento' using detail = v_id; end if;
    select r.producto_id into v_id from public.inv13_recetas r, jsonb_array_elements(r.componentes) e
     where r.empresa_id = p_empresa_id and r.local_id = p_local_id and r.modo = 'AL_MOMENTO'
       and r.producto_id <> v_producto and e.value->>'productoId' = v_producto
     limit 1;
    if found then raise exception 'producto_es_ingrediente' using detail = v_id; end if;
  end if;

  select * into v_actual from public.inv13_recetas
   where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_producto
   for update;
  if found then
    if v_ficha is not null and v_actual.ficha_id is not null and v_actual.ficha_id <> v_ficha then
      raise exception 'producto_con_otra_receta' using detail = v_actual.ficha_id;
    end if;
    if v_actual.modo = v_modo and v_actual.rendimiento = v_rendimiento and v_actual.componentes = v_componentes
       and (v_ficha is null or v_actual.ficha_id is not distinct from v_ficha) then
      v_replayed := true;
      v_version := v_actual.version;
    else
      update public.inv13_recetas
         set modo = v_modo, rendimiento = v_rendimiento, componentes = v_componentes,
             ficha_id = coalesce(v_ficha, v_actual.ficha_id), version = version + 1,
             actualizado_por = auth.uid(), updated_at = now()
       where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_producto
      returning version into v_version;
    end if;
  else
    insert into public.inv13_recetas (empresa_id, local_id, producto_id, ficha_id, modo, rendimiento, componentes, actualizado_por)
    values (p_empresa_id, p_local_id, v_producto, v_ficha, v_modo, v_rendimiento, v_componentes, auth.uid())
    returning version into v_version;
  end if;

  select coalesce(jsonb_agg(u.id order by u.orden), '[]'::jsonb) into v_sin_stock
    from unnest(v_ids) with ordinality as u(id, orden)
   where not exists (select 1 from public.stock_ubicacion s
                      where s.empresa_id = p_empresa_id and s.local_id = p_local_id and s.producto_id = u.id);
  return jsonb_build_object('ok', true, 'replayed', v_replayed, 'version', v_version, 'sinStock', v_sin_stock);
end;
$$;

create function public.inv13_borrar_receta(p_empresa_id text, p_local_id text, p_producto_id text) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_borradas integer;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(), false)
     or not coalesce(private.pm07_puede_gestionar_stock(), false)
     or not coalesce(private.la_tiene_local(p_empresa_id, p_local_id), false) then
    raise exception 'receta_no_autorizada';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(format('inv13:%s:%s', p_empresa_id, p_local_id), 0));
  delete from public.inv13_recetas
   where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = btrim(coalesce(p_producto_id, ''));
  get diagnostics v_borradas = row_count;
  return jsonb_build_object('ok', true, 'borrada', v_borradas > 0);
end;
$$;

create function public.inv13_activar_recetas(p_empresa_id text, p_local_id text, p_activo boolean) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(), false)
     or private.la_rol() is distinct from 'Propietario'
     or not coalesce(private.la_tiene_local(p_empresa_id, p_local_id), false) then
    raise exception 'interruptor_no_autorizado';
  end if;
  if p_activo is null then raise exception 'interruptor_invalido'; end if;
  if p_activo and exists (select 1 from public.stock_espacio_activacion a
                           where a.empresa_id = p_empresa_id and a.local_id = p_local_id and a.estado = 'ACTIVO') then
    raise exception 'stock_espacial_no_soportado';
  end if;
  insert into public.inv13_recetas_local (empresa_id, local_id, activo, actualizado_por)
  values (p_empresa_id, p_local_id, p_activo, auth.uid())
  on conflict (empresa_id, local_id) do update
    set activo = excluded.activo, actualizado_por = excluded.actualizado_por, updated_at = now();
  return jsonb_build_object('ok', true, 'activo', p_activo);
end;
$$;

revoke all on function public.inv13_guardar_receta(text,text,text,text,numeric,jsonb,text) from public, anon;
revoke all on function public.inv13_borrar_receta(text,text,text) from public, anon;
revoke all on function public.inv13_activar_recetas(text,text,boolean) from public, anon;
grant execute on function public.inv13_guardar_receta(text,text,text,text,numeric,jsonb,text) to authenticated;
grant execute on function public.inv13_borrar_receta(text,text,text) to authenticated;
grant execute on function public.inv13_activar_recetas(text,text,boolean) to authenticated;
