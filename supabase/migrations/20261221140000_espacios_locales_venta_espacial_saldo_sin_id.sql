-- PR 260 · prueba autenticada en QA-A2 con el local en ACTIVO (21/12/2026).
-- private.pm12_registrar_venta_espacial comprobaba «v_venta.id is null», pero
-- stock_espacio_saldo no tiene columna id (su clave es empresa, local, espacio
-- y producto). Con el local en ACTIVO toda venta fallaba con
--   record "v_venta" has no field "id"
-- y el TPV mostraba «No se ha cobrado nada». En PREPARADO la función sale antes
-- y no se notaba. Esta migración redefine solo esa función y cambia solo esa
-- comprobación: un saldo que no existe se detecta por producto_id nulo.
-- El resto del cuerpo es idéntico a 20261218210000.

create or replace function private.pm12_registrar_venta_espacial(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_cantidad numeric,
  p_legacy_piso numeric,
  p_legacy_almacen numeric,
  p_movimiento_stock_id bigint,
  p_datos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v_venta_id text;
  v_almacen_id text;
  v_venta public.stock_espacio_saldo%rowtype;
  v_almacen public.stock_espacio_saldo%rowtype;
  v_tomar_venta numeric := 0;
  v_tomar_almacen numeric := 0;
  v_result jsonb := '[]'::jsonb;
  v_payload jsonb;
  v_estado text;
begin
  select a.estado into v_estado from public.stock_espacio_activacion a
   where a.empresa_id=p_empresa_id and a.local_id=p_local_id;
  if v_estado is null or v_estado='PREPARADO' then
    return jsonb_build_object('activo',false,'movimientos','[]'::jsonb);
  end if;
  if v_estado='PAUSADO' then raise exception 'stock_espacio_pausado'; end if;
  if v_estado<>'ACTIVO' then raise exception 'stock_espacio_estado_invalido'; end if;

  if p_cantidad <= 0 then raise exception 'cantidad_invalida'; end if;
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_producto_id),0));

  select c.espacio_id into v_venta_id
    from public.stock_espacio_cubeta_compatibilidad c
    join public.local_espacios e on e.empresa_id=c.empresa_id and e.local_id=c.local_id and e.id=c.espacio_id and e.activo
    join public.stock_producto_espacios pe on pe.empresa_id=c.empresa_id and pe.local_id=c.local_id and pe.producto_id=p_producto_id and pe.espacio_id=c.espacio_id and pe.activo
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.cubeta='VENTA' and c.activo
   order by pe.es_principal desc, pe.prioridad, c.espacio_id
   limit 1;

  select c.espacio_id into v_almacen_id
    from public.stock_espacio_cubeta_compatibilidad c
    join public.local_espacios e on e.empresa_id=c.empresa_id and e.local_id=c.local_id and e.id=c.espacio_id and e.activo
    join public.stock_producto_espacios pe on pe.empresa_id=c.empresa_id and pe.local_id=c.local_id and pe.producto_id=p_producto_id and pe.espacio_id=c.espacio_id and pe.activo
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.cubeta='ALMACEN' and c.activo
   order by pe.es_principal desc, pe.prioridad, c.espacio_id
   limit 1;

  if v_venta_id is null or v_almacen_id is null then
    raise exception 'producto_espacio_venta_no_configurado';
  end if;
  if v_venta_id is not null and v_venta_id=v_almacen_id then
    raise exception 'cubetas_espacio_ambiguas';
  end if;

  if v_venta_id is not null then
    select * into v_venta from public.stock_espacio_saldo
     where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=v_venta_id and producto_id=p_producto_id
     for update;
    v_tomar_venta:=least(coalesce(v_venta.cantidad,0),p_cantidad);
  end if;
  if v_almacen_id is not null then
    select * into v_almacen from public.stock_espacio_saldo
     where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=v_almacen_id and producto_id=p_producto_id
     for update;
    v_tomar_almacen:=p_cantidad-v_tomar_venta;
  end if;
  if v_venta.producto_id is null or v_almacen.producto_id is null
     or round(v_venta.cantidad,6)<>round(coalesce(p_legacy_piso,0),6)
     or round(v_almacen.cantidad,6)<>round(coalesce(p_legacy_almacen,0),6) then
    raise exception 'stock_espacio_reconciliacion_requerida';
  end if;
  if v_tomar_almacen > 0 and v_almacen_id is null then
    raise exception 'stock_insuficiente_espacio';
  end if;
  if coalesce(v_tomar_venta,0)+coalesce(v_almacen.cantidad,0) < p_cantidad then
    raise exception 'stock_insuficiente_espacio';
  end if;

  v_payload:=jsonb_build_object('modelo','ESPACIOS','productoId',p_producto_id,'cantidad',p_cantidad,
    'espacioVentaId',v_venta_id,'espacioAlmacenId',v_almacen_id,'movimientoStockId',p_movimiento_stock_id);
  insert into public.stock_espacio_operacion_detalle(operation_id,solicitud_normalizada,asignacion_confirmada)
  values(p_operation_id,
    jsonb_build_object('modelo','ESPACIOS','lineas',jsonb_build_array(jsonb_build_object('tipo','VENTA','empresaId',p_empresa_id,'localId',p_local_id,'productoId',p_producto_id,'cantidad',p_cantidad,'datos',coalesce(p_datos,'{}'::jsonb)))),
    jsonb_build_object('modelo','ESPACIOS','lineas',jsonb_build_array(v_payload)))
  on conflict (operation_id) do update set
    solicitud_normalizada=jsonb_set(stock_espacio_operacion_detalle.solicitud_normalizada,'{lineas}',coalesce(stock_espacio_operacion_detalle.solicitud_normalizada->'lineas','[]'::jsonb)||excluded.solicitud_normalizada->'lineas'),
    asignacion_confirmada=jsonb_set(stock_espacio_operacion_detalle.asignacion_confirmada,'{lineas}',coalesce(stock_espacio_operacion_detalle.asignacion_confirmada->'lineas','[]'::jsonb)||excluded.asignacion_confirmada->'lineas'),
    updated_at=now();

  if v_tomar_venta > 0 then
    perform private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,v_venta_id,p_producto_id,-v_tomar_venta);
    insert into public.stock_espacio_movimientos(operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id)
    values(p_operation_id,'VENTA:'||p_producto_id, 'VENTA',p_empresa_id,p_local_id,p_producto_id,v_venta_id,-v_tomar_venta,v_tomar_venta,p_movimiento_stock_id,coalesce(p_datos,'{}'::jsonb)||jsonb_build_object('cubeta','VENTA'),auth.uid());
    v_result:=v_result||jsonb_build_array(jsonb_build_object('espacioId',v_venta_id,'cubeta','VENTA','cantidad',v_tomar_venta));
  end if;
  if v_tomar_almacen > 0 then
    perform private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,v_almacen_id,p_producto_id,-v_tomar_almacen);
    insert into public.stock_espacio_movimientos(operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id)
    values(p_operation_id,'ALMACEN:'||p_producto_id, 'VENTA',p_empresa_id,p_local_id,p_producto_id,v_almacen_id,-v_tomar_almacen,v_tomar_almacen,p_movimiento_stock_id,coalesce(p_datos,'{}'::jsonb)||jsonb_build_object('cubeta','ALMACEN'),auth.uid());
    v_result:=v_result||jsonb_build_array(jsonb_build_object('espacioId',v_almacen_id,'cubeta','ALMACEN','cantidad',v_tomar_almacen));
  end if;
  update public.stock_espacio_operacion_detalle
     set resultado_confirmado=jsonb_set(
       coalesce(resultado_confirmado,'{}'::jsonb)||jsonb_build_object('ok',true,'modelo','ESPACIOS'),
       '{movimientos}',coalesce(resultado_confirmado->'movimientos','[]'::jsonb)||v_result
     ),updated_at=now()
   where operation_id=p_operation_id;
  return jsonb_build_object('activo',true,'movimientos',v_result);
end;
$$;

revoke all on function private.pm12_registrar_venta_espacial(text,text,text,text,numeric,numeric,numeric,bigint,jsonb) from public,anon,authenticated;
