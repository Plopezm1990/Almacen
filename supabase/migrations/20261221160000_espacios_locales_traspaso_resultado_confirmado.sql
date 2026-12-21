-- PR 260 · prueba autenticada en QA-A2 con el local en ACTIVO (21/12/2026).
-- Tras un traspaso interno hecho desde la pantalla, el diagnóstico de stock del cierre de caja
-- (abc_consultar_estado_stock_cierre) contaba 1 «operación espacial incompleta». Causa:
-- public.trasladar_stock_espacio escribe el detalle de la operación
-- (stock_espacio_operacion_detalle) pero nunca rellena resultado_confirmado, y el diagnóstico
-- considera incompleta toda operación con ese campo vacío. Era una falsa alarma: los movimientos,
-- los saldos y la proyección a stock_ubicacion sí se aplican.
-- Esta migración redefine la función con el cuerpo de 20261218260000 y solo añade, antes de la
-- respuesta sin repetición, la anotación del resultado (con la misma forma que la venta espacial).
-- Las repeticiones con el mismo operation_id siguen devolviendo replayed sin tocar nada.
-- (public.registrar_movimiento_stock_espacio no se toca: está desactivada y siempre responde
-- ruta_coordinada_requerida.)
-- Las operaciones antiguas sin resultado siguen apareciendo en el diagnóstico (informativo);
-- en producción el modelo por espacios aún no está instalado.

create or replace function public.trasladar_stock_espacio(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_espacio_origen_id text,
  p_espacio_destino_id text,
  p_cantidad numeric,
  p_linea_id text default '0',
  p_datos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v_origen public.stock_espacio_movimientos;
  v_destino public.stock_espacio_movimientos;
  existing_op public.stock_operaciones%rowtype;
  s_origen public.stock_espacio_saldo;
  s_destino public.stock_espacio_saldo;
  ubicacion public.stock_ubicacion%rowtype;
  movimiento_legacy public.movimientos_stock%rowtype;
  v_linea text := coalesce(nullif(btrim(p_linea_id),''),'0');
  v_payload jsonb;
  v_bucket_origen text;
  v_bucket_destino text;
  v_delta_almacen numeric := 0;
  v_delta_piso numeric := 0;
  v_datos jsonb := coalesce(p_datos,'{}'::jsonb);
  v_asignacion jsonb;
begin
  if auth.uid() is null or not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_TRASPASAR','CREAR','LOCAL') then
    raise exception 'traslado_no_autorizado';
  end if;
  if not private.la_tiene_local(p_empresa_id,p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if p_espacio_origen_id = p_espacio_destino_id or p_cantidad <= 0 then
    raise exception 'traslado_invalido';
  end if;
  v_payload := jsonb_build_object(
    'empresa_id',p_empresa_id,'local_id',p_local_id,'producto_id',p_producto_id,
    'espacio_origen_id',p_espacio_origen_id,'espacio_destino_id',p_espacio_destino_id,
    'cantidad',p_cantidad,'linea_id',v_linea,'datos',v_datos
  );
  perform pg_advisory_xact_lock(
    hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_producto_id),0)
  );
  select * into existing_op
    from public.stock_operaciones
   where operation_id=p_operation_id
   for update;
  if found then
    if existing_op.tipo <> 'TRASLADO_INTERNO'
       or existing_op.empresa_id <> p_empresa_id
       or existing_op.local_id <> p_local_id
       or existing_op.producto_id <> p_producto_id
       or existing_op.payload is distinct from v_payload then
      raise exception 'operation_id_conflict';
    end if;
    select * into v_origen from public.stock_espacio_movimientos
     where operation_id=p_operation_id and linea_id='origen:'||v_linea and espacio_id=p_espacio_origen_id
     for update;
    select * into v_destino from public.stock_espacio_movimientos
     where operation_id=p_operation_id and linea_id='destino:'||v_linea and espacio_id=p_espacio_destino_id
     for update;
    if v_origen.id is null or v_destino.id is null
       or v_origen.delta_cantidad is distinct from -p_cantidad
       or v_destino.delta_cantidad is distinct from p_cantidad then
      raise exception 'operation_id_conflict';
    end if;
    select d.asignacion_confirmada into v_asignacion
      from public.stock_espacio_operacion_detalle d
     where d.operation_id=p_operation_id;
    if jsonb_typeof(v_asignacion) is distinct from 'object'
       or v_asignacion->>'origen' is null
       or v_asignacion->>'destino' is null
       or not (v_asignacion ? 'delta_almacen')
       or not (v_asignacion ? 'delta_piso') then
      raise exception 'operation_id_conflict';
    end if;
    v_delta_almacen := coalesce((v_asignacion->>'delta_almacen')::numeric,0);
    v_delta_piso := coalesce((v_asignacion->>'delta_piso')::numeric,0);
    select * into movimiento_legacy
      from public.movimientos_stock
     where operation_id=p_operation_id and tipo='TRASLADO_INTERNO'
     order by id desc
     limit 1;
    if (v_delta_almacen <> 0 or v_delta_piso <> 0) and movimiento_legacy.id is null then
      raise exception 'operation_id_conflict';
    end if;
    if v_delta_almacen = 0 and v_delta_piso = 0
       and (v_origen.movimiento_stock_id is not null or v_destino.movimiento_stock_id is not null) then
      raise exception 'operation_id_conflict';
    end if;
    if movimiento_legacy.id is not null then
      if movimiento_legacy.empresa_id <> p_empresa_id
         or movimiento_legacy.local_id <> p_local_id
         or movimiento_legacy.producto_id <> p_producto_id
         or movimiento_legacy.delta_almacen is distinct from v_delta_almacen
         or movimiento_legacy.delta_piso is distinct from v_delta_piso
         or v_origen.movimiento_stock_id is distinct from movimiento_legacy.id
         or v_destino.movimiento_stock_id is distinct from movimiento_legacy.id then
        raise exception 'operation_id_conflict';
      end if;
    end if;
    select * into s_origen from public.stock_espacio_saldo
     where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=p_espacio_origen_id and producto_id=p_producto_id;
    select * into s_destino from public.stock_espacio_saldo
     where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=p_espacio_destino_id and producto_id=p_producto_id;
    return jsonb_build_object(
      'ok',true,'replayed',true,
      'origen',to_jsonb(v_origen),'destino',to_jsonb(v_destino),
      'saldo_origen',to_jsonb(s_origen),'saldo_destino',to_jsonb(s_destino),
      'proyeccion',jsonb_build_object(
        'delta_almacen',v_delta_almacen,'delta_piso',v_delta_piso,
        'movimiento_stock_id',nullif(movimiento_legacy.id,0)
      )
    );
  end if;
  if not exists (
    select 1 from public.local_espacios e
     where e.id in (p_espacio_origen_id,p_espacio_destino_id)
       and e.empresa_id=p_empresa_id and e.local_id=p_local_id and e.activo
     group by e.empresa_id,e.local_id
     having count(*)=2
  ) then
    raise exception 'espacio_no_disponible';
  end if;
  if not exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacio_no_activo';
  end if;
  if (
    select count(*) from public.stock_producto_espacios pe
     where pe.empresa_id=p_empresa_id
       and pe.local_id=p_local_id
       and pe.producto_id=p_producto_id
       and pe.espacio_id in (p_espacio_origen_id,p_espacio_destino_id)
       and pe.activo
  ) <> 2 then
    raise exception 'producto_espacio_no_configurado';
  end if;
  select c.cubeta into v_bucket_origen
    from public.stock_espacio_cubeta_compatibilidad c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id
     and c.espacio_id=p_espacio_origen_id and c.activo
     and c.cubeta in ('ALMACEN','VENTA')
   order by c.cubeta
   limit 1;
  select c.cubeta into v_bucket_destino
    from public.stock_espacio_cubeta_compatibilidad c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id
     and c.espacio_id=p_espacio_destino_id and c.activo
     and c.cubeta in ('ALMACEN','VENTA')
   order by c.cubeta
   limit 1;
  if v_bucket_origen is null or v_bucket_destino is null then
    raise exception 'traslado_proyeccion_ambigua';
  end if;
  if v_bucket_origen='ALMACEN' and v_bucket_destino='VENTA' then
    v_delta_almacen := -p_cantidad;
    v_delta_piso := p_cantidad;
  elsif v_bucket_origen='VENTA' and v_bucket_destino='ALMACEN' then
    v_delta_almacen := p_cantidad;
    v_delta_piso := -p_cantidad;
  end if;
  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id
  )
  values(
    p_operation_id,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,
    v_payload,
    auth.uid()
  )
  on conflict (operation_id) do nothing;
  if not exists (
    select 1 from public.stock_operaciones o
     where o.operation_id=p_operation_id and o.tipo='TRASLADO_INTERNO'
       and o.empresa_id=p_empresa_id and o.local_id=p_local_id
       and o.producto_id=p_producto_id and o.payload=v_payload
  ) then
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  )
  values(
    p_operation_id,
    v_payload,
    jsonb_build_object('origen',p_espacio_origen_id,'destino',p_espacio_destino_id,
      'cubeta_origen',v_bucket_origen,'cubeta_destino',v_bucket_destino,
      'delta_almacen',v_delta_almacen,'delta_piso',v_delta_piso)
  )
  on conflict (operation_id) do nothing;
  perform pg_advisory_xact_lock(
    hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_producto_id),0)
  );
  select * into v_origen from public.stock_espacio_movimientos
   where operation_id=p_operation_id and linea_id='origen:'||v_linea and espacio_id=p_espacio_origen_id
   for update;
  select * into v_destino from public.stock_espacio_movimientos
   where operation_id=p_operation_id and linea_id='destino:'||v_linea and espacio_id=p_espacio_destino_id
   for update;
  if v_origen.id is not null or v_destino.id is not null then
    if v_origen.id is not null and v_destino.id is not null
       and v_origen.delta_cantidad=-p_cantidad
       and v_destino.delta_cantidad=p_cantidad then
      select * into s_origen from public.stock_espacio_saldo
       where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=p_espacio_origen_id and producto_id=p_producto_id;
      select * into s_destino from public.stock_espacio_saldo
       where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=p_espacio_destino_id and producto_id=p_producto_id;
      select * into movimiento_legacy
        from public.movimientos_stock
       where operation_id=p_operation_id and tipo='TRASLADO_INTERNO'
       order by id desc
       limit 1;
      return jsonb_build_object(
        'ok',true,'replayed',true,
        'origen',to_jsonb(v_origen),'destino',to_jsonb(v_destino),
        'saldo_origen',to_jsonb(s_origen),'saldo_destino',to_jsonb(s_destino),
        'proyeccion',jsonb_build_object(
          'delta_almacen',v_delta_almacen,'delta_piso',v_delta_piso,
          'movimiento_stock_id',nullif(movimiento_legacy.id,0)
        )
      );
    end if;
    raise exception 'operation_id_conflict';
  end if;
  select * into ubicacion
    from public.stock_ubicacion
   where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id
   for update;
  if not found or not ubicacion.local_operable then
    raise exception 'stock_no_operable';
  end if;
  if ubicacion.almacen + v_delta_almacen < 0 or ubicacion.piso + v_delta_piso < 0 then
    raise exception 'stock_insuficiente_proyeccion';
  end if;
  select * into s_origen from public.stock_espacio_saldo
   where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=p_espacio_origen_id and producto_id=p_producto_id
   for update;
  if not found or s_origen.cantidad < p_cantidad then
    raise exception 'stock_insuficiente_espacio';
  end if;
  if v_delta_almacen <> 0 or v_delta_piso <> 0 then
    update public.stock_ubicacion
       set almacen=almacen+v_delta_almacen,piso=piso+v_delta_piso,updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id;
    insert into public.movimientos_stock(
      operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,
      delta_total,cantidad,datos,actor_user_id
    ) values (
      p_operation_id,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,
      v_delta_almacen,v_delta_piso,v_delta_almacen+v_delta_piso,p_cantidad,
      v_payload||jsonb_build_object('cubeta_origen',v_bucket_origen,'cubeta_destino',v_bucket_destino),auth.uid()
    ) returning * into movimiento_legacy;
  end if;
  insert into public.stock_espacio_saldo(
    empresa_id,local_id,espacio_id,producto_id,cantidad,minimo,fraccionable,precision_cantidad,es_principal
  )
  values(
    p_empresa_id,p_local_id,p_espacio_destino_id,p_producto_id,0,
    s_origen.minimo,s_origen.fraccionable,s_origen.precision_cantidad,false
  )
  on conflict (empresa_id,local_id,espacio_id,producto_id) do nothing;
  s_origen := private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,p_espacio_origen_id,p_producto_id,-p_cantidad);
  s_destino := private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,p_espacio_destino_id,p_producto_id,p_cantidad,s_origen.minimo,s_origen.fraccionable,s_origen.precision_cantidad);
  insert into public.stock_espacio_movimientos(
    operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id
  )
  values(
    p_operation_id,'origen:'||v_linea,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,p_espacio_origen_id,-p_cantidad,p_cantidad,nullif(movimiento_legacy.id,0),v_datos,auth.uid()
  )
  returning * into v_origen;
  insert into public.stock_espacio_movimientos(
    operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id
  )
  values(
    p_operation_id,'destino:'||v_linea,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,p_espacio_destino_id,p_cantidad,p_cantidad,nullif(movimiento_legacy.id,0),v_datos,auth.uid()
  )
  returning * into v_destino;
  -- Deja constancia del resultado en el detalle de la operación; sin esto el diagnóstico
  -- del cierre cuenta la operación como «incompleta» aunque esté aplicada.
  update public.stock_espacio_operacion_detalle
     set resultado_confirmado=jsonb_set(
       coalesce(resultado_confirmado,'{}'::jsonb)||jsonb_build_object('ok',true,'modelo','ESPACIOS'),
       '{movimientos}',coalesce(resultado_confirmado->'movimientos','[]'::jsonb)||jsonb_build_array(jsonb_build_object('lineaId',v_linea,'origen',p_espacio_origen_id,'destino',p_espacio_destino_id,'cantidad',p_cantidad,'deltaAlmacen',v_delta_almacen,'deltaPiso',v_delta_piso,'movimientoStockId',nullif(movimiento_legacy.id,0)))
     ),updated_at=now()
   where operation_id=p_operation_id;
  return jsonb_build_object('ok',true,'replayed',false,'origen',to_jsonb(v_origen),'destino',to_jsonb(v_destino),'saldo_origen',to_jsonb(s_origen),'saldo_destino',to_jsonb(s_destino), 'proyeccion',jsonb_build_object('delta_almacen',v_delta_almacen,'delta_piso',v_delta_piso,'movimiento_stock_id',nullif(movimiento_legacy.id,0)));
end;
$$;

revoke all on function public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb) from public,anon;
grant execute on function public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb) to authenticated;
