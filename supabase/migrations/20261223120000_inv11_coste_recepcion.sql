-- INV-11 (auditoría de Inventario, 22/12/2026): el coste medio se calcula en el servidor y solo
-- con una entrada de mercancía ya registrada.
--
-- Antes, el navegador mezclaba el coste nuevo con el anterior antes de preguntar al servidor y no
-- lo deshacía si la entrada fallaba (S15: 0,25 → 1,5075 con la recepción rechazada; tras
-- sincronizar seguía en 1,5075). Reintentar podía volver a mezclar el precio.
--
--   · private.inv11_costes_recepcion: un registro por recepción con los costes aplicados, para que
--     repetir la llamada no vuelva a mezclar (sin acceso directo desde la aplicación).
--   · public.inv11_aplicar_coste_recepcion(operación, empresa, local, costes): solo Propietario o
--     Encargado con acceso al local, y solo para una recepción registrada y no anulada. Para cada
--     producto de la recepción calcula el coste medio ponderado:
--       (stock anterior × coste anterior + unidades recibidas × coste de compra) / (stock anterior + unidades)
--     El stock anterior es el de justo antes de la entrada (stock actual menos todo lo movido desde
--     esa entrada, incluida). Sin stock o sin coste anterior, el coste nuevo es el de la compra.
--     Guarda el coste en la lista de productos (queda en el historial de precios). Repetir con lo
--     mismo devuelve lo ya aplicado; con otros costes, operation_id_conflict.
--   · Marcha atrás: supabase/production-migrations/inventario-fase2/R11_deshacer_inv11_coste_recepcion.sql

do $$
begin
  if to_regclass('public.almacen_kv') is null or to_regclass('public.stock_operaciones') is null
     or to_regclass('public.movimientos_stock') is null or to_regclass('public.stock_ubicacion') is null
     or to_regclass('public.stock_espacio_activacion') is null or to_regclass('public.stock_espacio_saldo') is null then
    raise exception 'INV11_PREFLIGHT:falta_tabla';
  end if;
  if to_regprocedure('private.pm07_puede_gestionar_stock()') is null
     or to_regprocedure('private.la_tiene_local(text,text)') is null then
    raise exception 'INV11_PREFLIGHT:faltan_funciones';
  end if;
  if to_regprocedure('public.inv11_aplicar_coste_recepcion(text,text,text,jsonb)') is not null
     or to_regclass('private.inv11_costes_recepcion') is not null then
    raise exception 'INV11_PREFLIGHT:ya_aplicada';
  end if;
end $$;

create table private.inv11_costes_recepcion (
  operation_id text primary key,
  empresa_id text not null,
  local_id text not null,
  costes jsonb not null,
  resultado jsonb not null,
  actor_user_id uuid not null,
  created_at timestamptz not null default now()
);
revoke all on table private.inv11_costes_recepcion from public, anon, authenticated;

create function public.inv11_aplicar_coste_recepcion(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_costes jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa text := nullif(btrim(coalesce(p_empresa_id, '')), '');
  v_local text := nullif(btrim(coalesce(p_local_id, '')), '');
  v_op text := nullif(btrim(coalesce(p_operation_id, '')), '');
  v_costes jsonb;
  v_previo private.inv11_costes_recepcion%rowtype;
  v_espacios boolean;
  v_lista jsonb;
  v_pos integer;
  v_item jsonb;
  c record;
  v_primero bigint;
  v_cantidad numeric;
  v_actual numeric;
  v_desde numeric;
  v_antes numeric;
  v_coste_ant numeric;
  v_coste_nuevo numeric;
  v_resultado jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or v_empresa is null or v_local is null
     or not coalesce(private.pm07_puede_gestionar_stock(), false)
     or not coalesce(private.la_tiene_local(v_empresa, v_local), false) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  -- Costes normalizados: uno por producto, ordenados, con coste > 0.
  if p_costes is null or jsonb_typeof(p_costes) <> 'array' or jsonb_array_length(p_costes) = 0 then
    raise exception 'coste_invalido' using errcode = '22023';
  end if;
  if exists (
       select 1 from jsonb_array_elements(p_costes) e
        where nullif(btrim(coalesce(e->>'productoId', '')), '') is null
           or jsonb_typeof(e->'costoUnitario') <> 'number'
           or (e->>'costoUnitario')::numeric <= 0
     ) then
    raise exception 'coste_invalido' using errcode = '22023';
  end if;
  select jsonb_agg(jsonb_build_object('productoId', x.p, 'costoUnitario', x.c) order by x.p) into v_costes
    from (select btrim(e->>'productoId') as p, max((e->>'costoUnitario')::numeric) as c
            from jsonb_array_elements(p_costes) e group by 1) x;

  if not exists (select 1 from public.stock_operaciones o
                  where o.operation_id = v_op and o.tipo = 'RECEPCION'
                    and o.empresa_id = v_empresa and o.local_id = v_local) then
    raise exception 'recepcion_no_encontrada' using errcode = 'P0002';
  end if;

  select * into v_previo from private.inv11_costes_recepcion where operation_id = v_op for update;
  if found then
    if v_previo.costes = v_costes and v_previo.empresa_id = v_empresa and v_previo.local_id = v_local then
      return v_previo.resultado || jsonb_build_object('replayed', true);
    end if;
    raise exception 'operation_id_conflict' using errcode = '23505';
  end if;

  if exists (select 1 from public.stock_operaciones o where o.tipo = 'REVERSO' and o.ref_operation_id = v_op) then
    raise exception 'recepcion_anulada' using errcode = '22023';
  end if;

  v_espacios := exists (select 1 from public.stock_espacio_activacion a
                         where a.empresa_id = v_empresa and a.local_id = v_local and a.estado = 'ACTIVO');

  select k.value into v_lista
    from public.almacen_kv k
   where k.empresa_id = v_empresa and k.key = 'productos'
   for update;

  for c in select e->>'productoId' as producto_id, (e->>'costoUnitario')::numeric as coste
             from jsonb_array_elements(v_costes) e
  loop
    perform 1 from public.stock_ubicacion s
     where s.empresa_id = v_empresa and s.local_id = v_local and s.producto_id = c.producto_id
     for update;

    select min(m.id), sum(m.delta_total) into v_primero, v_cantidad
      from public.movimientos_stock m
     where m.operation_id = v_op and m.empresa_id = v_empresa and m.local_id = v_local
       and m.producto_id = c.producto_id;
    if v_primero is null or coalesce(v_cantidad, 0) <= 0 then
      raise exception 'producto_no_en_recepcion:%', c.producto_id using errcode = '22023';
    end if;

    select (e.ord - 1)::integer, e.value into v_pos, v_item
      from jsonb_array_elements(case when jsonb_typeof(v_lista) = 'array' then v_lista else '[]'::jsonb end)
           with ordinality as e(value, ord)
     where e.value->>'id' = c.producto_id
       and coalesce(nullif(btrim(e.value->>'localId'), ''), v_local) = v_local
     limit 1;
    if v_pos is null then
      raise exception 'producto_no_encontrado:%', c.producto_id using errcode = 'P0002';
    end if;

    if v_espacios then
      select coalesce(sum(s.cantidad), 0) into v_actual from public.stock_espacio_saldo s
       where s.empresa_id = v_empresa and s.local_id = v_local and s.producto_id = c.producto_id;
    else
      select coalesce(sum(s.almacen + s.piso), 0) into v_actual from public.stock_ubicacion s
       where s.empresa_id = v_empresa and s.local_id = v_local and s.producto_id = c.producto_id;
    end if;
    select coalesce(sum(m.delta_total), 0) into v_desde from public.movimientos_stock m
     where m.empresa_id = v_empresa and m.local_id = v_local and m.producto_id = c.producto_id and m.id >= v_primero;
    v_antes := greatest(0, v_actual - v_desde);

    v_coste_ant := case when jsonb_typeof(v_item->'costo') = 'number' then (v_item->>'costo')::numeric
                        when coalesce(v_item->>'costo', '') ~ '^[0-9]+([.][0-9]+)?$' then (v_item->>'costo')::numeric
                        else 0 end;
    if v_antes <= 0 or v_coste_ant <= 0 then
      v_coste_nuevo := c.coste;
    else
      v_coste_nuevo := (v_antes * v_coste_ant + v_cantidad * c.coste) / (v_antes + v_cantidad);
    end if;
    v_coste_nuevo := round(v_coste_nuevo, 4);

    v_lista := jsonb_set(v_lista, array[v_pos::text], v_item || jsonb_build_object('costo', v_coste_nuevo), false);
    v_resultado := v_resultado || jsonb_build_array(jsonb_build_object(
      'productoId', c.producto_id,
      'stockAnterior', trim_scale(v_antes),
      'unidades', trim_scale(v_cantidad),
      'costoAnterior', trim_scale(v_coste_ant),
      'costoCompra', trim_scale(c.coste),
      'costoNuevo', trim_scale(v_coste_nuevo)));
  end loop;

  update public.almacen_kv k set value = v_lista
   where k.empresa_id = v_empresa and k.key = 'productos';

  insert into private.inv11_costes_recepcion (operation_id, empresa_id, local_id, costes, resultado, actor_user_id)
  values (v_op, v_empresa, v_local, v_costes,
          jsonb_build_object('ok', true, 'operationId', v_op, 'productos', v_resultado), auth.uid());

  return jsonb_build_object('ok', true, 'operationId', v_op, 'productos', v_resultado, 'replayed', false);
end;
$$;

revoke all on function public.inv11_aplicar_coste_recepcion(text, text, text, jsonb) from public, anon;
grant execute on function public.inv11_aplicar_coste_recepcion(text, text, text, jsonb) to authenticated;
