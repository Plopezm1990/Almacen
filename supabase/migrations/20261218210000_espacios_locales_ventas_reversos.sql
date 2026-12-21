-- Espacios por local · ventas y reversos con proyección heredada.
-- QA primero. El local solo entra en esta ruta cuando su activación está
-- explícitamente en ACTIVO; PREPARADO conserva las RPC heredadas.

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
  if v_venta.id is null or v_almacen.id is null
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

create or replace function private.pm12_revertir_venta_espacial(
  p_operation_id text,
  p_venta_operation_id text,
  p_motivo text default null
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  original public.stock_espacio_movimientos%rowtype;
  legacy_reverse_id bigint;
  v_result jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from public.stock_espacio_movimientos where operation_id=p_venta_operation_id and tipo='VENTA') then
    return jsonb_build_object('activo',false,'reversos','[]'::jsonb);
  end if;
  if exists (select 1 from public.stock_espacio_movimientos where operation_id=p_operation_id and tipo='REVERSO') then
    select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into v_result
      from public.stock_espacio_movimientos m where m.operation_id=p_operation_id and m.tipo='REVERSO';
    return jsonb_build_object('activo',true,'replayed',true,'reversos',v_result);
  end if;
  insert into public.stock_espacio_operacion_detalle(operation_id,solicitud_normalizada,asignacion_confirmada)
  values(p_operation_id,jsonb_build_object('tipo','REVERSO','ventaOperationId',p_venta_operation_id,'motivo',coalesce(p_motivo,'')),jsonb_build_object('modelo','ESPACIOS','ventaOperationId',p_venta_operation_id));
  for original in
    select * from public.stock_espacio_movimientos
     where operation_id=p_venta_operation_id and tipo='VENTA'
     order by producto_id,espacio_id,id
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s:%s',original.empresa_id,original.local_id,original.producto_id,original.espacio_id),0));
    if exists (select 1 from public.stock_espacio_movimientos where movimiento_original_id=original.id and tipo='REVERSO') then
      raise exception 'venta_espacio_ya_revertida';
    end if;
    perform private.stock_espacio_aplicar_delta(original.empresa_id,original.local_id,original.espacio_id,original.producto_id,-original.delta_cantidad);
    select id into legacy_reverse_id from public.movimientos_stock
     where operation_id=p_operation_id and producto_id=original.producto_id and tipo='REVERSO'
     order by id desc limit 1;
    insert into public.stock_espacio_movimientos(operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,movimiento_original_id,datos,actor_user_id)
    values(p_operation_id,'reversa:'||original.linea_id,'REVERSO',original.empresa_id,original.local_id,original.producto_id,original.espacio_id,
      -original.delta_cantidad,original.cantidad,legacy_reverse_id,original.id,
      coalesce(original.datos,'{}'::jsonb)||jsonb_build_object('motivo',coalesce(p_motivo,''),'ventaOperationId',p_venta_operation_id),auth.uid());
  end loop;
  select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into v_result
    from public.stock_espacio_movimientos m where m.operation_id=p_operation_id and m.tipo='REVERSO';
  update public.stock_espacio_operacion_detalle set resultado_confirmado=jsonb_build_object('ok',true,'modelo','ESPACIOS','reversos',v_result),updated_at=now() where operation_id=p_operation_id;
  return jsonb_build_object('activo',true,'replayed',false,'reversos',v_result);
end;
$$;

-- Se conserva la firma pública y el contrato heredado. Solo se añade la
-- proyección espacial después de crear el movimiento heredado; cualquier
-- error espacial revierte toda la transacción.
create or replace function public.registrar_venta_stock(
  p_operation_id text,p_empresa_id text,p_local_id text,p_producto_id text,p_cantidad numeric,p_datos jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path='public','auth','private','pg_temp' as $function$
declare s public.stock_ubicacion%rowtype; op public.stock_operaciones%rowtype; payload_norm jsonb; cant numeric; tomar_piso numeric; tomar_almacen numeric; mov public.movimientos_stock%rowtype; v_operation_id text; spatial jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_vender() then raise exception 'stock_no_autorizado'; end if;
  if not private.la_tiene_empresa(p_empresa_id) or not private.la_tiene_local(p_empresa_id,p_local_id) then raise exception 'contexto_no_autorizado'; end if;
  v_operation_id:=private.pm09_bloquear_operation_id_stock(p_operation_id);
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_producto_id),0));
  select * into s from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id for update;
  if not found then raise exception 'stock_no_configurado'; end if;
  if not s.local_operable then raise exception 'local_inactivo'; end if;
  cant:=private.pm07_validar_cantidad(p_cantidad,s.fraccionable,s.precision_cantidad);
  payload_norm:=jsonb_build_object('empresaId',p_empresa_id,'localId',p_local_id,'productoId',p_producto_id,'cantidad',cant,'datos',coalesce(p_datos,'{}'::jsonb));
  select * into op from public.stock_operaciones where operation_id=v_operation_id;
  if found then
    if op.tipo='VENTA' and op.payload=payload_norm then
      select * into mov from public.movimientos_stock where operation_id=v_operation_id limit 1;
      return jsonb_build_object('ok',true,'replayed',true,'movimiento',to_jsonb(mov));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  if round(s.almacen+s.piso,6)<cant then raise exception 'stock_insuficiente'; end if;
  tomar_piso:=least(s.piso,cant); tomar_almacen:=cant-tomar_piso;
  update public.stock_ubicacion set piso=piso-tomar_piso,almacen=almacen-tomar_almacen,updated_at=now() where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id) values(v_operation_id,'VENTA',p_empresa_id,p_local_id,p_producto_id,payload_norm,auth.uid());
  insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
  values(v_operation_id,'VENTA',p_empresa_id,p_local_id,p_producto_id,-tomar_almacen,-tomar_piso,-cant,cant,coalesce(p_datos,'{}'::jsonb),auth.uid()) returning * into mov;
    spatial:=private.pm12_registrar_venta_espacial(v_operation_id,p_empresa_id,p_local_id,p_producto_id,cant,s.piso,s.almacen,mov.id,p_datos);
  return jsonb_build_object('ok',true,'replayed',false,'movimiento',to_jsonb(mov),'spatial',spatial,'saldo',jsonb_build_object('almacen',s.almacen-tomar_almacen,'piso',s.piso-tomar_piso,'total',s.almacen+s.piso-cant));
end;
$function$;

create or replace function public.revertir_venta_stock(
  p_operation_id text,p_venta_operation_id text,p_motivo text default null
) returns jsonb language plpgsql security definer set search_path='public','auth','private','pg_temp' as $function$
declare original_op public.stock_operaciones%rowtype; original public.movimientos_stock%rowtype; op public.stock_operaciones%rowtype; mov public.movimientos_stock%rowtype; payload_norm jsonb; datos_reverso jsonb; v_lineas integer; spatial jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then raise exception 'reverso_no_autorizado'; end if;
  p_operation_id:=private.pm08_validar_operation_id(p_operation_id); perform private.pm09_bloquear_operation_id_stock(p_operation_id);
  select * into original_op from public.stock_operaciones where operation_id=p_venta_operation_id and tipo='VENTA' for update;
  if not found then raise exception 'venta_stock_no_encontrada'; end if;
  if not private.la_tiene_local(original_op.empresa_id,original_op.local_id) then raise exception 'contexto_no_autorizado'; end if;
  payload_norm:=jsonb_build_object('ventaOperationId',p_venta_operation_id,'motivo',coalesce(p_motivo,''),'modo','INDIVIDUAL');
  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo='REVERSO' and op.payload=payload_norm then
      select * into mov from public.movimientos_stock where operation_id=p_operation_id limit 1;
      return jsonb_build_object('ok',true,'replayed',true,'movimiento',to_jsonb(mov),'localId',original_op.local_id);
    end if;
    raise exception 'operation_id_conflict';
  end if;
  if exists(select 1 from public.caja_operaciones where operation_id=p_operation_id)
     or exists(select 1 from public.arqueos_caja where operation_id=p_operation_id)
     or exists(select 1 from public.arqueos_caja_anulaciones where operation_id=p_operation_id) then
    raise exception 'operation_id_conflict';
  end if;
  if exists(select 1 from public.stock_operaciones where tipo='REVERSO' and ref_operation_id=p_venta_operation_id) then raise exception 'venta_stock_ya_revertida'; end if;
  if exists(select 1 from public.devoluciones_venta where venta_operation_id=p_venta_operation_id) then raise exception 'venta_con_devoluciones'; end if;
  select count(*)::integer into v_lineas from public.movimientos_stock where operation_id=p_venta_operation_id and tipo='VENTA';
  if v_lineas<>1 then raise exception 'usar_reverso_carrito'; end if;
  select * into original from public.movimientos_stock where operation_id=p_venta_operation_id and tipo='VENTA' for update;
  if exists(select 1 from public.movimientos_stock where tipo='REVERSO' and movimiento_original_id=original.id) then raise exception 'venta_stock_ya_revertida'; end if;
  if original.empresa_id is distinct from original_op.empresa_id
     or original.local_id is distinct from original_op.local_id
     or original.producto_id is distinct from original_op.producto_id
     or original_op.producto_id='__CARRITO__' then
    raise exception 'venta_stock_inconsistente';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',original.empresa_id,original.local_id,original.producto_id),0));
  perform 1 from public.stock_ubicacion where empresa_id=original.empresa_id and local_id=original.local_id and producto_id=original.producto_id for update;
  if not found then raise exception 'stock_no_configurado'; end if;
  update public.stock_ubicacion set almacen=almacen-original.delta_almacen,piso=piso-original.delta_piso,updated_at=now() where empresa_id=original.empresa_id and local_id=original.local_id and producto_id=original.producto_id;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id) values(p_operation_id,'REVERSO',original.empresa_id,original.local_id,original.producto_id,payload_norm,auth.uid(),p_venta_operation_id);
  datos_reverso:=coalesce(original.datos,'{}'::jsonb)||jsonb_build_object('motivo',coalesce(p_motivo,''),'anulaVentaId',p_venta_operation_id,'ventaId',p_venta_operation_id);
  if original.datos ? 'ingresoUnitario' and nullif(original.datos->>'ingresoUnitario','') is not null then datos_reverso:=datos_reverso||jsonb_build_object('ingresoUnitario',-abs((original.datos->>'ingresoUnitario')::numeric)); end if;
  insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,movimiento_original_id,datos,actor_user_id)
  values(p_operation_id,'REVERSO',original.empresa_id,original.local_id,original.producto_id,-original.delta_almacen,-original.delta_piso,-original.delta_total,original.cantidad,original.id,datos_reverso,auth.uid()) returning * into mov;
  spatial:=private.pm12_revertir_venta_espacial(p_operation_id,p_venta_operation_id,p_motivo);
  return jsonb_build_object('ok',true,'replayed',false,'movimiento',to_jsonb(mov),'spatial',spatial,'localId',original_op.local_id);
end;
$function$;

revoke all on function private.pm12_registrar_venta_espacial(text,text,text,text,numeric,numeric,numeric,bigint,jsonb) from public,anon,authenticated;
revoke all on function private.pm12_revertir_venta_espacial(text,text,text) from public,anon,authenticated;
revoke all on function public.registrar_venta_stock(text,text,text,text,numeric,jsonb) from public,anon;
revoke all on function public.revertir_venta_stock(text,text,text) from public,anon;
grant execute on function public.registrar_venta_stock(text,text,text,text,numeric,jsonb) to authenticated;
grant execute on function public.revertir_venta_stock(text,text,text) to authenticated;

create or replace function public.registrar_venta_stock_carrito(
  p_operation_id text,p_empresa_id text,p_local_id text,p_lineas jsonb,p_datos jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path='public','auth','private','pg_temp' as $function$
declare
  op public.stock_operaciones%rowtype; s public.stock_ubicacion%rowtype; mov public.movimientos_stock%rowtype; rec record;
  cant numeric; tomar_piso numeric; tomar_almacen numeric; payload_norm jsonb; lineas_norm jsonb; lineas_datos_norm jsonb; movimientos_datos_norm jsonb; movimientos_json jsonb; saldos_json jsonb; spatial_items jsonb:='[]'::jsonb; spatial jsonb; line_datos jsonb; v_operation_id text;
begin
  if auth.uid() is null or not private.pm07_puede_vender() then raise exception 'stock_no_autorizado'; end if;
  if not private.la_tiene_empresa(p_empresa_id) or not private.la_tiene_local(p_empresa_id,p_local_id) then raise exception 'contexto_no_autorizado'; end if;
  v_operation_id:=private.pm09_bloquear_operation_id_stock(p_operation_id);
  if p_lineas is null or jsonb_typeof(p_lineas)<>'array' or jsonb_array_length(p_lineas)=0 then raise exception 'carrito_vacio'; end if;
  select jsonb_agg(jsonb_build_object('productoId',producto_id,'cantidad',cantidad) order by producto_id) into lineas_norm
    from (select btrim(coalesce(elem->>'productoId',elem->>'producto_id')) producto_id,sum(coalesce((elem->>'cantidad')::numeric,0))::numeric cantidad from jsonb_array_elements(p_lineas) elem where btrim(coalesce(elem->>'productoId',elem->>'producto_id',''))<>'' and coalesce((elem->>'cantidad')::numeric,0)>0 group by btrim(coalesce(elem->>'productoId',elem->>'producto_id'))) q;
  if lineas_norm is null or jsonb_array_length(lineas_norm)=0 then raise exception 'carrito_vacio'; end if;
  payload_norm:=jsonb_build_object('modo','CARRITO','empresaId',p_empresa_id,'localId',p_local_id,'lineas',lineas_norm,'datos',coalesce(p_datos,'{}'::jsonb));
  select coalesce(jsonb_agg(jsonb_build_object('productoId',x->>'productoId','datos',coalesce((select elem from jsonb_array_elements(p_lineas) elem where coalesce(elem->>'productoId',elem->>'producto_id')=x->>'productoId' limit 1),'{}'::jsonb)) order by x->>'productoId'),'[]'::jsonb) into lineas_datos_norm from jsonb_array_elements(lineas_norm) x;
  select * into op from public.stock_operaciones where operation_id=v_operation_id;
  if found then
    select coalesce(jsonb_agg(jsonb_build_object('productoId',m.producto_id,'datos',m.datos) order by m.producto_id),'[]'::jsonb) into movimientos_datos_norm from public.movimientos_stock m where m.operation_id=v_operation_id and m.tipo='VENTA';
    if op.tipo='VENTA' and op.payload=payload_norm and movimientos_datos_norm=lineas_datos_norm then
      select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into movimientos_json from public.movimientos_stock m where m.operation_id=v_operation_id;
      return jsonb_build_object('ok',true,'replayed',true,'movimientos',movimientos_json);
    end if;
    raise exception 'operation_id_conflict';
  end if;
  for rec in select x->>'productoId' producto_id,(x->>'cantidad')::numeric cantidad from jsonb_array_elements(lineas_norm) x order by x->>'productoId' loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,rec.producto_id),0));
    select * into s from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id for update;
    if not found then raise exception 'stock_no_configurado:%',rec.producto_id; end if;
    if not s.local_operable then raise exception 'local_inactivo'; end if;
    cant:=private.pm07_validar_cantidad(rec.cantidad,s.fraccionable,s.precision_cantidad);
    if round(s.almacen+s.piso,6)<cant then raise exception 'stock_insuficiente:%',rec.producto_id; end if;
  end loop;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id) values(v_operation_id,'VENTA',p_empresa_id,p_local_id,'__CARRITO__',payload_norm,auth.uid());
  for rec in select x->>'productoId' producto_id,(x->>'cantidad')::numeric cantidad from jsonb_array_elements(lineas_norm) x order by x->>'productoId' loop
    select * into s from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id for update;
    cant:=private.pm07_validar_cantidad(rec.cantidad,s.fraccionable,s.precision_cantidad); tomar_piso:=least(s.piso,cant); tomar_almacen:=cant-tomar_piso;
    line_datos:=coalesce((select elem from jsonb_array_elements(p_lineas) elem where coalesce(elem->>'productoId',elem->>'producto_id')=rec.producto_id limit 1),'{}'::jsonb);
    update public.stock_ubicacion set piso=piso-tomar_piso,almacen=almacen-tomar_almacen,updated_at=now() where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id;
    insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id) values(v_operation_id,'VENTA',p_empresa_id,p_local_id,rec.producto_id,-tomar_almacen,-tomar_piso,-cant,cant,line_datos,auth.uid()) returning * into mov;
    spatial:=private.pm12_registrar_venta_espacial(v_operation_id,p_empresa_id,p_local_id,rec.producto_id,cant,s.piso,s.almacen,mov.id,line_datos);
    spatial_items:=spatial_items||jsonb_build_array(jsonb_build_object('productoId',rec.producto_id,'resultado',spatial));
  end loop;
  select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into movimientos_json from public.movimientos_stock m where m.operation_id=v_operation_id;
  select coalesce(jsonb_agg(jsonb_build_object('productoId',s2.producto_id,'almacen',s2.almacen,'piso',s2.piso,'total',round(s2.almacen+s2.piso,6)) order by s2.producto_id),'[]'::jsonb) into saldos_json from public.stock_ubicacion s2 where s2.empresa_id=p_empresa_id and s2.local_id=p_local_id and s2.producto_id in (select x->>'productoId' from jsonb_array_elements(lineas_norm) x);
  return jsonb_build_object('ok',true,'replayed',false,'movimientos',movimientos_json,'saldos',saldos_json,'spatial',spatial_items);
end;
$function$;

create or replace function public.revertir_venta_stock_carrito(
  p_operation_id text,p_venta_operation_id text,p_motivo text default null
) returns jsonb language plpgsql security definer set search_path='public','auth','private','pg_temp' as $function$
declare original_op public.stock_operaciones%rowtype; op public.stock_operaciones%rowtype; rec record; payload_norm jsonb; movimientos_json jsonb; datos_reverso jsonb; spatial jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then raise exception 'reverso_no_autorizado'; end if;
  p_operation_id:=private.pm08_validar_operation_id(p_operation_id); perform private.pm09_bloquear_operation_id_stock(p_operation_id);
  select * into original_op from public.stock_operaciones where operation_id=p_venta_operation_id and tipo='VENTA' for update;
  if not found then raise exception 'venta_stock_no_encontrada'; end if;
  if not private.la_tiene_local(original_op.empresa_id,original_op.local_id) then raise exception 'contexto_no_autorizado'; end if;
  payload_norm:=jsonb_build_object('ventaOperationId',p_venta_operation_id,'motivo',coalesce(p_motivo,''),'modo','CARRITO');
  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then if op.tipo='REVERSO' and op.payload=payload_norm then select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into movimientos_json from public.movimientos_stock m where m.operation_id=p_operation_id; return jsonb_build_object('ok',true,'replayed',true,'movimientos',movimientos_json,'lineasAnuladas',jsonb_array_length(movimientos_json)); end if; raise exception 'operation_id_conflict'; end if;
  if exists(select 1 from public.caja_operaciones where operation_id=p_operation_id)
     or exists(select 1 from public.arqueos_caja where operation_id=p_operation_id)
     or exists(select 1 from public.arqueos_caja_anulaciones where operation_id=p_operation_id) then
    raise exception 'operation_id_conflict';
  end if;
  if exists(select 1 from public.stock_operaciones where tipo='REVERSO' and ref_operation_id=p_venta_operation_id) then raise exception 'venta_stock_ya_revertida'; end if;
  if exists(select 1 from public.devoluciones_venta where venta_operation_id=p_venta_operation_id) then raise exception 'venta_con_devoluciones'; end if;
  for rec in select distinct m.producto_id from public.movimientos_stock m where m.operation_id=p_venta_operation_id and m.tipo='VENTA' order by m.producto_id loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',original_op.empresa_id,original_op.local_id,rec.producto_id),0));
    perform 1 from public.stock_ubicacion s where s.empresa_id=original_op.empresa_id and s.local_id=original_op.local_id and s.producto_id=rec.producto_id for update;
    if not found then raise exception 'stock_no_configurado:%',rec.producto_id; end if;
  end loop;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id) values(p_operation_id,'REVERSO',original_op.empresa_id,original_op.local_id,'__CARRITO__',payload_norm,auth.uid(),p_venta_operation_id);
  for rec in select m.* from public.movimientos_stock m where m.operation_id=p_venta_operation_id and m.tipo='VENTA' order by m.id loop
    if exists(select 1 from public.movimientos_stock where tipo='REVERSO' and movimiento_original_id=rec.id) then raise exception 'venta_stock_ya_revertida'; end if;
    update public.stock_ubicacion set almacen=almacen-rec.delta_almacen,piso=piso-rec.delta_piso,updated_at=now() where empresa_id=rec.empresa_id and local_id=rec.local_id and producto_id=rec.producto_id;
    datos_reverso:=coalesce(rec.datos,'{}'::jsonb)||jsonb_build_object('motivo',coalesce(p_motivo,''),'anulaVentaId',p_venta_operation_id,'ventaId',p_venta_operation_id);
    if rec.datos ? 'ingresoUnitario' and nullif(rec.datos->>'ingresoUnitario','') is not null then datos_reverso:=datos_reverso||jsonb_build_object('ingresoUnitario',-abs((rec.datos->>'ingresoUnitario')::numeric)); end if;
    insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,movimiento_original_id,datos,actor_user_id) values(p_operation_id,'REVERSO',rec.empresa_id,rec.local_id,rec.producto_id,-rec.delta_almacen,-rec.delta_piso,-rec.delta_total,rec.cantidad,rec.id,datos_reverso,auth.uid());
  end loop;
  spatial:=private.pm12_revertir_venta_espacial(p_operation_id,p_venta_operation_id,p_motivo);
  select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into movimientos_json from public.movimientos_stock m where m.operation_id=p_operation_id;
  return jsonb_build_object('ok',true,'replayed',false,'movimientos',movimientos_json,'lineasAnuladas',jsonb_array_length(movimientos_json),'localId',original_op.local_id,'spatial',spatial);
end;
$function$;

revoke all on function public.registrar_venta_stock_carrito(text,text,text,jsonb,jsonb) from public,anon;
revoke all on function public.revertir_venta_stock_carrito(text,text,text) from public,anon;
grant execute on function public.registrar_venta_stock_carrito(text,text,text,jsonb,jsonb) to authenticated;
grant execute on function public.revertir_venta_stock_carrito(text,text,text) to authenticated;

-- ABC consume las mismas RPC base. Se toma el bloqueo de producto antes de
-- bloquear stock_ubicacion para mantener el mismo orden que los traspasos.
create or replace function private.abc_stock_consumir_linea(
  p_linea public.pedido_lineas,p_modalidad text,p_motivo text
) returns void language plpgsql volatile security definer set search_path='' as $$
declare
  v_stock public.stock_ubicacion%rowtype; v_row public.abc_stock_lineas%rowtype; v_found boolean;
  v_op text:='abc.stock.consume.'||p_linea.id::text;
  v_iva numeric:=coalesce((p_linea.snapshot_comercial->>'impuesto_pct')::numeric,case when coalesce(p_linea.base,0)<>0 then (coalesce(p_linea.impuestos,0)/p_linea.base)*100 else 0 end,0);
begin
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_linea.empresa_id,p_linea.local_id,p_linea.producto_id),0));
  select * into v_stock from public.stock_ubicacion where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and producto_id=p_linea.producto_id for update;
  if not found then return; end if;
  select * into v_row from public.abc_stock_lineas where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id for update;
  v_found:=found;
  if v_found and v_row.estado in ('CONSUMIDA','MERMA','REVERTIDA','CANCELADA') then return; end if;
  perform public.registrar_venta_stock_pm09(v_op,p_linea.empresa_id,p_linea.local_id,p_linea.producto_id,p_linea.cantidad,p_linea.created_operating_day,
    jsonb_build_object('origen','ABC_PEDIDO_LINEA','linea_id',p_linea.id,'pedido_id',p_linea.pedido_id,'modalidad',upper(p_modalidad),'motivo',p_motivo,
      'precioUnitarioNeto',coalesce(p_linea.precio_unitario,0),'ingresoUnitario',coalesce(p_linea.precio_unitario,0),'ivaVentaAplicado',v_iva,
      'baseLinea',coalesce(p_linea.base,0),'impuestosLinea',coalesce(p_linea.impuestos,0),'importeLinea',coalesce(p_linea.total,0),
      'precioUnitarioConImpuesto',case when coalesce(p_linea.cantidad,0)<>0 then coalesce(p_linea.total,0)/p_linea.cantidad else 0 end));
  if v_found then
    update public.abc_stock_lineas set estado='CONSUMIDA',consume_operation_id=v_op,motivo=p_motivo,version=version+1,updated_at=now()
     where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id;
  else
    insert into public.abc_stock_lineas(empresa_id,local_id,linea_id,pedido_id,producto_id,modalidad,cantidad,estado,consume_operation_id,motivo)
    values(p_linea.empresa_id,p_linea.local_id,p_linea.id,p_linea.pedido_id,p_linea.producto_id,upper(p_modalidad),p_linea.cantidad,'CONSUMIDA',v_op,p_motivo);
  end if;
end $$;

create or replace function private.abc_stock_revertir_linea(
  p_linea public.pedido_lineas,p_motivo text
) returns void language plpgsql volatile security definer set search_path='' as $$
declare
  v_row public.abc_stock_lineas%rowtype; v_original public.stock_operaciones%rowtype; v_stock public.stock_ubicacion%rowtype;
  v_reverse_op text:='abc.stock.revert.'||p_linea.id::text; v_mov public.movimientos_stock%rowtype; v_spatial jsonb;
begin
  select * into v_row from public.abc_stock_lineas where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id for update;
  if not found or v_row.estado<>'CONSUMIDA' or v_row.consume_operation_id is null then return; end if;
  select * into v_original from public.stock_operaciones where operation_id=v_row.consume_operation_id and tipo='VENTA' for update;
  if not found then raise exception 'stock_consumo_no_encontrado'; end if;
  if exists(select 1 from public.stock_operaciones where tipo='REVERSO' and ref_operation_id=v_row.consume_operation_id) then
    update public.abc_stock_lineas set estado='REVERTIDA',revert_operation_id=v_reverse_op,motivo=p_motivo,version=version+1,updated_at=now()
     where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id;
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_linea.empresa_id,p_linea.local_id,p_linea.producto_id),0));
  select * into v_stock from public.stock_ubicacion where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and producto_id=p_linea.producto_id for update;
  if not found then raise exception 'stock_no_configurado'; end if;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id)
  values(v_reverse_op,'REVERSO',p_linea.empresa_id,p_linea.local_id,p_linea.producto_id,jsonb_build_object('origen','ABC_PEDIDO_LINEA','linea_id',p_linea.id,'motivo',p_motivo),auth.uid(),v_row.consume_operation_id);
  for v_mov in select * from public.movimientos_stock where operation_id=v_row.consume_operation_id order by id loop
    update public.stock_ubicacion set almacen=almacen-v_mov.delta_almacen,piso=piso-v_mov.delta_piso,updated_at=now()
     where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and producto_id=p_linea.producto_id;
    insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,movimiento_original_id,datos,actor_user_id)
    values(v_reverse_op,'REVERSO',p_linea.empresa_id,p_linea.local_id,p_linea.producto_id,-v_mov.delta_almacen,-v_mov.delta_piso,-v_mov.delta_total,v_mov.cantidad,v_mov.id,
      jsonb_build_object('origen','ABC_PEDIDO_LINEA','linea_id',p_linea.id,'motivo',p_motivo),auth.uid());
  end loop;
  select private.pm12_revertir_venta_espacial(v_reverse_op,v_row.consume_operation_id,p_motivo) into v_spatial;
  update public.abc_stock_lineas set estado='REVERTIDA',revert_operation_id=v_reverse_op,motivo=p_motivo,version=version+1,updated_at=now()
   where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id;
end $$;

-- Las devoluciones parciales todavía no tienen asignación espacial por pata.
-- Se bloquean antes de insertar la devolución para no reponer solo en piso.
create or replace function private.pm12_bloquear_devolucion_espacial()
returns trigger language plpgsql security definer set search_path='public','auth','private','pg_temp' as $$
begin
  if exists(select 1 from public.stock_espacio_movimientos where operation_id=NEW.venta_operation_id and tipo='VENTA') then
    raise exception 'devolucion_venta_espacial_no_soportada';
  end if;
  return NEW;
end;
$$;
drop trigger if exists pm12_rechazar_devolucion_espacial on public.devoluciones_venta;
create trigger pm12_rechazar_devolucion_espacial
before insert on public.devoluciones_venta
for each row execute function private.pm12_bloquear_devolucion_espacial();
