-- INV-08 (auditoría de Inventario, 22/12/2026): el «Ajuste entre productos» se hace en el servidor,
-- en una sola operación.
--
-- Antes, el ajuste hacía dos movimientos solo en el equipo y creaba un gasto; al recargar volvía el
-- stock, pero el gasto se quedaba (simulación S09: stock restaurado, gasto de 2 € creado).
--
--   · Nuevo tipo AJUSTE_ENTRE_PRODUCTOS en stock_operaciones y movimientos_stock.
--   · public.inv08_ajustar_entre_productos(operación, empresa, local, origen, cantidad origen,
--     destino, cantidad destino, motivo): solo Propietario o Encargado con acceso al local. En una
--     sola operación descuenta el origen (primero del almacén y después del piso) y suma el destino al
--     almacén. Si no hay bastante del origen: stock_insuficiente y no cambia nada. Idempotente.
--     Devuelve el valor que sale, el que entra y la diferencia, con los costes del servidor (lista de
--     productos); si a alguno le falta el coste, la diferencia es null.
--   · El gasto por la diferencia lo crea la pantalla solo después de que el servidor confirme, con
--     una identidad ligada a la operación (un reintento no lo duplica).
--   · Los locales con stock por espacios no están soportados todavía: stock_espacial_no_soportado.
--   · Marcha atrás: supabase/production-migrations/inventario-fase2/R08_deshacer_inv08_ajuste_entre_productos.sql

do $$
begin
  if to_regclass('public.stock_operaciones') is null or to_regclass('public.movimientos_stock') is null
     or to_regclass('public.stock_ubicacion') is null or to_regclass('public.stock_espacio_activacion') is null
     or to_regclass('public.almacen_kv') is null then
    raise exception 'INV08_PREFLIGHT:falta_tabla';
  end if;
  if to_regprocedure('private.pm07_puede_gestionar_stock()') is null
     or to_regprocedure('private.la_tiene_local(text,text)') is null
     or to_regprocedure('private.pm07_validar_cantidad(numeric,boolean,smallint)') is null
     or to_regprocedure('private.pm08_validar_operation_id(text)') is null then
    raise exception 'INV08_PREFLIGHT:faltan_funciones';
  end if;
  if to_regprocedure('public.inv08_ajustar_entre_productos(text,text,text,text,numeric,text,numeric,text)') is not null then
    raise exception 'INV08_PREFLIGHT:ya_aplicada';
  end if;
  if (select pg_get_constraintdef(c.oid) from pg_constraint c
       where c.conrelid = 'public.stock_operaciones'::regclass and c.conname = 'stock_operaciones_tipo_check') not like '%''CONSUMO_INTERNO''%'
     or (select pg_get_constraintdef(c.oid) from pg_constraint c
       where c.conrelid = 'public.movimientos_stock'::regclass and c.conname = 'movimientos_stock_tipo_check') not like '%''CONSUMO_INTERNO''%' then
    raise exception 'INV08_PREFLIGHT:tipos_distintos';
  end if;
end $$;

alter table public.stock_operaciones drop constraint stock_operaciones_tipo_check;
alter table public.stock_operaciones add constraint stock_operaciones_tipo_check check (tipo = any (array[
  'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL',
  'CONSUMO_INTERNO','AJUSTE_ENTRE_PRODUCTOS']));
alter table public.movimientos_stock drop constraint movimientos_stock_tipo_check;
alter table public.movimientos_stock add constraint movimientos_stock_tipo_check check (tipo = any (array[
  'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL',
  'CONSUMO_INTERNO','AJUSTE_ENTRE_PRODUCTOS']));

create function public.inv08_ajustar_entre_productos(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_origen_id text,
  p_cantidad_origen numeric,
  p_destino_id text,
  p_cantidad_destino numeric,
  p_motivo text default ''
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_op text;
  v_origen text := nullif(btrim(coalesce(p_origen_id, '')), '');
  v_destino text := nullif(btrim(coalesce(p_destino_id, '')), '');
  v_motivo text := left(btrim(coalesce(p_motivo, '')), 300);
  payload_norm jsonb;
  existente public.stock_operaciones%rowtype;
  so public.stock_ubicacion%rowtype;
  sd public.stock_ubicacion%rowtype;
  quitar_almacen numeric;
  quitar_piso numeric;
  v_lista jsonb;
  v_coste_origen numeric;
  v_coste_destino numeric;
  v_valor_sale numeric;
  v_valor_entra numeric;
  v_resultado jsonb;
begin
  if auth.uid() is null or not coalesce(private.pm07_puede_gestionar_stock(), false) then
    raise exception 'ajuste_no_autorizado' using errcode = '42501';
  end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id) = 'todos'
     or not coalesce(private.la_tiene_local(p_empresa_id, p_local_id), false) then
    raise exception 'contexto_no_autorizado' using errcode = '42501';
  end if;
  if exists (select 1 from public.stock_espacio_activacion a
              where a.empresa_id = p_empresa_id and a.local_id = p_local_id and a.estado in ('ACTIVO','PAUSADO')) then
    raise exception 'stock_espacial_no_soportado' using errcode = '22023';
  end if;
  v_op := private.pm08_validar_operation_id(p_operation_id);
  perform pg_advisory_xact_lock(hashtextextended(v_op, 0));
  if v_origen is null or v_destino is null or p_cantidad_origen is null or p_cantidad_origen <= 0
     or p_cantidad_destino is null or p_cantidad_destino <= 0 then
    raise exception 'cantidad_invalida' using errcode = '22023';
  end if;
  if v_origen = v_destino then
    raise exception 'producto_repetido' using errcode = '22023';
  end if;

  payload_norm := jsonb_build_object('modo', 'AJUSTE_ENTRE_PRODUCTOS', 'origen', v_origen, 'cantidadOrigen', p_cantidad_origen,
                                     'destino', v_destino, 'cantidadDestino', p_cantidad_destino, 'motivo', v_motivo);
  select * into existente from public.stock_operaciones where operation_id = v_op;
  if found then
    if existente.tipo = 'AJUSTE_ENTRE_PRODUCTOS' and existente.empresa_id = p_empresa_id and existente.local_id = p_local_id
       and existente.payload - 'resultado' = payload_norm then
      return (existente.payload->'resultado') || jsonb_build_object('replayed', true);
    end if;
    raise exception 'operation_id_conflict' using errcode = '23505';
  end if;

  -- Bloquear los dos productos en orden estable y validar antes de tocar nada.
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s', p_empresa_id, p_local_id, least(v_origen, v_destino)), 0));
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s', p_empresa_id, p_local_id, greatest(v_origen, v_destino)), 0));
  select * into so from public.stock_ubicacion
   where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_origen for update;
  if not found then raise exception 'stock_no_configurado:%', v_origen; end if;
  select * into sd from public.stock_ubicacion
   where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_destino for update;
  if not found then raise exception 'stock_no_configurado:%', v_destino; end if;
  if not so.local_operable or not sd.local_operable then raise exception 'local_inactivo'; end if;
  perform private.pm07_validar_cantidad(p_cantidad_origen, so.fraccionable, so.precision_cantidad);
  perform private.pm07_validar_cantidad(p_cantidad_destino, sd.fraccionable, sd.precision_cantidad);
  if round(so.almacen + so.piso, 6) < p_cantidad_origen then
    raise exception 'stock_insuficiente:%', v_origen using errcode = '22023',
      hint = 'No hay tanto stock del producto que sale.';
  end if;

  -- Valor con los costes del servidor (lista de productos de la empresa).
  select k.value into v_lista from public.almacen_kv k where k.empresa_id = p_empresa_id and k.key = 'productos';
  select case when jsonb_typeof(e->'costo') = 'number' and (e->>'costo')::numeric > 0 then (e->>'costo')::numeric end into v_coste_origen
    from jsonb_array_elements(case when jsonb_typeof(v_lista) = 'array' then v_lista else '[]'::jsonb end) e
   where e->>'id' = v_origen and coalesce(nullif(btrim(e->>'localId'), ''), p_local_id) = p_local_id limit 1;
  select case when jsonb_typeof(e->'costo') = 'number' and (e->>'costo')::numeric > 0 then (e->>'costo')::numeric end into v_coste_destino
    from jsonb_array_elements(case when jsonb_typeof(v_lista) = 'array' then v_lista else '[]'::jsonb end) e
   where e->>'id' = v_destino and coalesce(nullif(btrim(e->>'localId'), ''), p_local_id) = p_local_id limit 1;
  v_valor_sale := round(p_cantidad_origen * v_coste_origen, 2);
  v_valor_entra := round(p_cantidad_destino * v_coste_destino, 2);

  v_resultado := jsonb_build_object(
    'ok', true, 'operationId', v_op,
    'valorSale', trim_scale(v_valor_sale), 'valorEntra', trim_scale(v_valor_entra),
    'diferencia', trim_scale(v_valor_entra - v_valor_sale),
    'costesCompletos', v_coste_origen is not null and v_coste_destino is not null);

  insert into public.stock_operaciones(operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id)
  values (v_op, 'AJUSTE_ENTRE_PRODUCTOS', p_empresa_id, p_local_id, '__AJUSTE__',
          payload_norm || jsonb_build_object('resultado', v_resultado), auth.uid());

  quitar_almacen := least(so.almacen, p_cantidad_origen);
  quitar_piso := p_cantidad_origen - quitar_almacen;
  update public.stock_ubicacion set almacen = almacen - quitar_almacen, piso = piso - quitar_piso, updated_at = now()
   where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_origen;
  insert into public.movimientos_stock(operation_id, tipo, empresa_id, local_id, producto_id,
    delta_almacen, delta_piso, delta_total, cantidad, datos, actor_user_id)
  values (v_op, 'AJUSTE_ENTRE_PRODUCTOS', p_empresa_id, p_local_id, v_origen,
    -quitar_almacen, -quitar_piso, -p_cantidad_origen, p_cantidad_origen,
    jsonb_build_object('rol', 'sale', 'contraparte', v_destino, 'motivo', v_motivo), auth.uid());

  update public.stock_ubicacion set almacen = almacen + p_cantidad_destino, updated_at = now()
   where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_destino;
  insert into public.movimientos_stock(operation_id, tipo, empresa_id, local_id, producto_id,
    delta_almacen, delta_piso, delta_total, cantidad, datos, actor_user_id)
  values (v_op, 'AJUSTE_ENTRE_PRODUCTOS', p_empresa_id, p_local_id, v_destino,
    p_cantidad_destino, 0, p_cantidad_destino, p_cantidad_destino,
    jsonb_build_object('rol', 'entra', 'contraparte', v_origen, 'motivo', v_motivo), auth.uid());

  return v_resultado || jsonb_build_object('replayed', false);
end;
$$;

revoke all on function public.inv08_ajustar_entre_productos(text,text,text,text,numeric,text,numeric,text) from public, anon;
grant execute on function public.inv08_ajustar_entre_productos(text,text,text,text,numeric,text,numeric,text) to authenticated;
