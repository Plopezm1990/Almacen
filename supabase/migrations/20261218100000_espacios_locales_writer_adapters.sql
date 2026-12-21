-- Espacios por local · fase 3 · adaptadores de recepción y salida manual.
-- Estos adaptadores no se conectan mientras el local esté PREPARADO. Cuando un
-- local se active, coordinan el resumen heredado y el ledger espacial dentro
-- de la misma transacción y conservan una sola identidad operation_id.

create or replace function public.registrar_entrada_stock_espacio(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_lineas jsonb,
  p_espacio_id text default null,
  p_datos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  elem jsonb;
  linea jsonb;
  lineas_norm jsonb := '[]'::jsonb;
  payload_norm jsonb;
  op public.stock_operaciones%rowtype;
  ubicacion public.stock_ubicacion%rowtype;
  saldo public.stock_espacio_saldo%rowtype;
  movimiento public.movimientos_stock%rowtype;
  movimiento_espacio public.stock_espacio_movimientos%rowtype;
  rec record;
  v_producto_id text;
  v_espacio_id text;
  v_cantidad numeric;
  v_minimo numeric;
  v_fraccionable boolean;
  v_precision smallint;
  v_unidad text;
  v_movimientos jsonb;
  v_saldos jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then
    raise exception 'recepcion_no_autorizada';
  end if;
  if not private.la_tiene_empresa(p_empresa_id)
     or not private.la_tiene_local(p_empresa_id,p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if nullif(btrim(p_operation_id),'') is null then
    raise exception 'operation_id_requerido';
  end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array'
     or jsonb_array_length(p_lineas)=0 then
    raise exception 'recepcion_vacia';
  end if;
  if not exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacio_no_activo';
  end if;

  perform private.pm09_bloquear_operation_id_stock(p_operation_id);

  for elem in select value from jsonb_array_elements(p_lineas) order by value->>'productoId', value->>'producto_id'
  loop
    v_producto_id := btrim(coalesce(elem->>'productoId',elem->>'producto_id',''));
    v_cantidad := coalesce((elem->>'cantidad')::numeric,0);
    v_minimo := greatest(0,coalesce((elem->>'minimo')::numeric,0));
    v_fraccionable := lower(coalesce(elem->>'fraccionable','false')) in ('true','t','1');
    v_precision := least(6,greatest(0,coalesce((elem->>'precisionCantidad')::int,0)))::smallint;
    v_unidad := coalesce(nullif(btrim(elem->>'unidad'),''),'ud');
    if v_producto_id='' or v_cantidad<=0 then raise exception 'recepcion_vacia'; end if;
    if not exists (
      select 1 from public.stock_producto_espacios pe
       where pe.empresa_id=p_empresa_id and pe.local_id=p_local_id
         and pe.producto_id=v_producto_id and pe.activo
         and (nullif(btrim(elem->>'espacioId'),'') is null or pe.espacio_id=nullif(btrim(elem->>'espacioId'),''))
    ) then
      raise exception 'producto_espacio_no_configurado:%',v_producto_id;
    end if;
    select pe.espacio_id into v_espacio_id
      from public.stock_producto_espacios pe
     where pe.empresa_id=p_empresa_id and pe.local_id=p_local_id
       and pe.producto_id=v_producto_id and pe.activo
       and (nullif(btrim(elem->>'espacioId'),'') is null or pe.espacio_id=nullif(btrim(elem->>'espacioId'),''))
     order by pe.es_principal desc, pe.prioridad, pe.espacio_id
     limit 1;
    select * into ubicacion from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id;
    if found then
      if not ubicacion.local_operable then raise exception 'local_inactivo'; end if;
      v_fraccionable := ubicacion.fraccionable;
      v_precision := ubicacion.precision_cantidad;
      v_minimo := ubicacion.minimo;
      v_unidad := ubicacion.unidad;
    end if;
    perform private.pm07_validar_cantidad(v_cantidad,v_fraccionable,v_precision);
    lineas_norm := lineas_norm || jsonb_build_array(jsonb_build_object(
      'productoId',v_producto_id,'cantidad',v_cantidad,'minimo',v_minimo,
      'fraccionable',v_fraccionable,'precisionCantidad',v_precision,
      'unidad',v_unidad,'espacioId',v_espacio_id
    ));
  end loop;

  select coalesce(jsonb_agg(value order by value->>'productoId',value->>'espacioId'),'[]'::jsonb)
    into lineas_norm from jsonb_array_elements(lineas_norm);
  payload_norm := jsonb_build_object(
    'modo','RECEPCION_ESPACIO','empresaId',p_empresa_id,'localId',p_local_id,
    'lineas',lineas_norm,'datos',coalesce(p_datos,'{}'::jsonb)
  );
  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo='RECEPCION' and op.empresa_id=p_empresa_id and op.local_id=p_local_id
       and op.producto_id='__RECEPCION__' and op.payload=payload_norm then
      select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb)
        into v_movimientos from public.stock_espacio_movimientos m where m.operation_id=p_operation_id;
      return jsonb_build_object('ok',true,'replayed',true,'movimientos',v_movimientos);
    end if;
    raise exception 'operation_id_conflict';
  end if;

  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
    values(p_operation_id,'RECEPCION',p_empresa_id,p_local_id,'__RECEPCION__',payload_norm,auth.uid());
  insert into public.stock_espacio_operacion_detalle(operation_id,solicitud_normalizada,asignacion_confirmada)
    values(p_operation_id,payload_norm,jsonb_build_object('lineas',lineas_norm));

  for rec in select value->>'productoId' producto_id,value->>'espacioId' espacio_id,
                    (value->>'cantidad')::numeric cantidad,
                    (value->>'minimo')::numeric minimo,
                    (value->>'fraccionable')::boolean fraccionable,
                    (value->>'precisionCantidad')::smallint precision_cantidad,
                    value->>'unidad' unidad
               from jsonb_array_elements(lineas_norm)
              order by value->>'productoId',value->>'espacioId'
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s:%s',p_empresa_id,p_local_id,rec.producto_id,rec.espacio_id),0));
    select * into ubicacion from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id for update;
    if not found then
      raise exception 'stock_no_configurado';
    end if;
    v_cantidad := private.pm07_validar_cantidad(rec.cantidad,ubicacion.fraccionable,ubicacion.precision_cantidad);
    saldo := private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,rec.espacio_id,rec.producto_id,v_cantidad,ubicacion.minimo,ubicacion.fraccionable,ubicacion.precision_cantidad);
    update public.stock_ubicacion set almacen=almacen+v_cantidad,updated_at=now()
      where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id
      returning * into ubicacion;
    insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
      values(p_operation_id,'RECEPCION',p_empresa_id,p_local_id,rec.producto_id,v_cantidad,0,v_cantidad,v_cantidad,
        coalesce(p_datos,'{}'::jsonb)||jsonb_build_object('espacioId',rec.espacio_id),auth.uid())
      returning * into movimiento;
    insert into public.stock_espacio_movimientos(operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id)
      values(p_operation_id,rec.producto_id||':'||rec.espacio_id,'RECEPCION',p_empresa_id,p_local_id,rec.producto_id,rec.espacio_id,v_cantidad,v_cantidad,movimiento.id,
        coalesce(p_datos,'{}'::jsonb),auth.uid()) returning * into movimiento_espacio;
  end loop;
  select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into v_movimientos
    from public.stock_espacio_movimientos m where m.operation_id=p_operation_id;
  select coalesce(jsonb_agg(jsonb_build_object('productoId',s.producto_id,'espacioId',s.espacio_id,'cantidad',s.cantidad) order by s.producto_id,s.espacio_id),'[]'::jsonb)
    into v_saldos from public.stock_espacio_saldo s where s.empresa_id=p_empresa_id and s.local_id=p_local_id
      and s.producto_id in (select value->>'productoId' from jsonb_array_elements(lineas_norm));
  return jsonb_build_object('ok',true,'replayed',false,'movimientos',v_movimientos,'saldos',v_saldos);
end;
$$;

create or replace function public.registrar_salida_stock_espacio(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_cantidad numeric,
  p_motivo text,
  p_referencia text default null,
  p_costo numeric default 0,
  p_lote_id text default null,
  p_espacio_id text default null
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  op public.stock_operaciones%rowtype;
  ubicacion public.stock_ubicacion%rowtype;
  saldo public.stock_espacio_saldo%rowtype;
  movimiento public.movimientos_stock%rowtype;
  movimiento_espacio public.stock_espacio_movimientos%rowtype;
  v_espacio_id text;
  v_tipo_espacio text;
  v_delta_almacen numeric := 0;
  v_delta_piso numeric := 0;
  v_payload jsonb;
  v_solicitud jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then raise exception 'salida_no_autorizada'; end if;
  if not private.la_tiene_empresa(p_empresa_id) or not private.la_tiene_local(p_empresa_id,p_local_id) then raise exception 'contexto_no_autorizado'; end if;
  if nullif(btrim(p_operation_id),'') is null or nullif(btrim(p_producto_id),'') is null or p_cantidad is null or p_cantidad<=0 then raise exception 'salida_datos_invalidos'; end if;
  if p_motivo not in ('Merma','Autoconsumo','Rotura','Producción','Caducidad','Merma / caducidad','Deterioro','Robo o pérdida','Error de registro','Devolución no registrada','Consumo interno','Degustación','Producto defectuoso','Otro') then raise exception 'salida_datos_invalidos'; end if;
  if p_costo is null or p_costo<0 then raise exception 'salida_datos_invalidos'; end if;
  if not exists (select 1 from public.stock_espacio_activacion a where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO') then raise exception 'stock_espacio_no_activo'; end if;
  perform private.pm09_bloquear_operation_id_stock(p_operation_id);
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_producto_id),0));
  select pe.espacio_id into v_espacio_id from public.stock_producto_espacios pe
   where pe.empresa_id=p_empresa_id and pe.local_id=p_local_id and pe.producto_id=p_producto_id and pe.activo
     and (nullif(btrim(p_espacio_id),'') is null or pe.espacio_id=p_espacio_id)
   order by pe.es_principal desc,pe.prioridad,pe.espacio_id limit 1;
  if v_espacio_id is null then raise exception 'producto_espacio_no_configurado'; end if;
  select e.tipo into v_tipo_espacio from public.local_espacios e where e.empresa_id=p_empresa_id and e.local_id=p_local_id and e.id=v_espacio_id and e.activo;
  if v_tipo_espacio not in ('ALMACEN','VENTA') then raise exception 'espacio_compatibilidad_requerida'; end if;
  v_solicitud := jsonb_build_object('cantidad',p_cantidad,'motivo',p_motivo,'referencia',nullif(btrim(p_referencia),''),'loteId',p_lote_id,'espacioId',v_espacio_id,'costoUnitario',p_costo);
  v_payload := jsonb_build_object('modo','SALIDA_MANUAL_ESPACIO','empresaId',p_empresa_id,'localId',p_local_id,'productoId',p_producto_id,'solicitud',v_solicitud);
  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo='SALIDA_MANUAL' and op.empresa_id=p_empresa_id and op.local_id=p_local_id and op.producto_id=p_producto_id and op.payload=v_payload then
      select * into movimiento_espacio from public.stock_espacio_movimientos where operation_id=p_operation_id limit 1;
      select * into ubicacion from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id;
      return jsonb_build_object('ok',true,'replayed',true,'total',ubicacion.almacen+ubicacion.piso,'movimiento',to_jsonb(movimiento_espacio));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  select * into ubicacion from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id for update;
  if not found then raise exception 'stock_no_configurado'; end if;
  if not ubicacion.local_operable then raise exception 'local_inactivo'; end if;
  perform private.pm07_validar_cantidad(p_cantidad,ubicacion.fraccionable,ubicacion.precision_cantidad);
  if v_tipo_espacio='ALMACEN' then v_delta_almacen := -p_cantidad; else v_delta_piso := -p_cantidad; end if;
  if (v_delta_almacen<0 and ubicacion.almacen+v_delta_almacen<0) or (v_delta_piso<0 and ubicacion.piso+v_delta_piso<0) then raise exception 'stock_insuficiente'; end if;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
    values(p_operation_id,'SALIDA_MANUAL',p_empresa_id,p_local_id,p_producto_id,v_payload,auth.uid());
  insert into public.stock_espacio_operacion_detalle(operation_id,solicitud_normalizada,asignacion_confirmada)
    values(p_operation_id,v_payload,jsonb_build_object('espacio_id',v_espacio_id,'delta',-p_cantidad));
  saldo := private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,v_espacio_id,p_producto_id,-p_cantidad);
  update public.stock_ubicacion set almacen=almacen+v_delta_almacen,piso=piso+v_delta_piso,updated_at=now()
    where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id returning * into ubicacion;
  insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
    values(p_operation_id,'SALIDA_MANUAL',p_empresa_id,p_local_id,p_producto_id,v_delta_almacen,v_delta_piso,-p_cantidad,p_cantidad,v_solicitud,auth.uid()) returning * into movimiento;
  insert into public.stock_espacio_movimientos(operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id)
    values(p_operation_id,'0','SALIDA_MANUAL',p_empresa_id,p_local_id,p_producto_id,v_espacio_id,-p_cantidad,p_cantidad,movimiento.id,v_solicitud,auth.uid()) returning * into movimiento_espacio;
  return jsonb_build_object('ok',true,'replayed',false,'total',ubicacion.almacen+ubicacion.piso,'movimiento',to_jsonb(movimiento_espacio));
end;
$$;

revoke all on function public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb) from public,anon;
revoke all on function public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text) from public,anon;
grant execute on function public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb) to authenticated;
grant execute on function public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text) to authenticated;
