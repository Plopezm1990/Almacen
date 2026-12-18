-- Espacios por local · actualización incremental de los P0 de PM12.
-- QA primero. Reinstala las funciones ya aplicadas sin modificar datos.
-- No aplicar a ningún entorno hasta completar la revisión y autorización.

create or replace function private.pm12_normalizar_intencion_conteo(p_conteo jsonb)
returns jsonb
language sql
immutable
set search_path='pg_catalog','public','pg_temp'
as $$
  with espacios as (
    select coalesce(jsonb_agg(to_jsonb(x) order by x), '[]'::jsonb) as ids
      from (select distinct value::text as x from jsonb_array_elements_text(coalesce(p_conteo->'espaciosIds','[]'::jsonb))) q
  ), items as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'productoId',i->>'productoId',
      'espacioId',i->>'espacioId',
      'conteo',case
        when nullif(btrim(i->>'conteo'),'') is null then null
        when replace(i->>'conteo',',','.') ~ '^-?[0-9]+(\.[0-9]+)?$' then to_jsonb((replace(i->>'conteo',',','.'))::numeric)
        else to_jsonb(i->>'conteo')
      end,
      'cantidadBase',case
        when nullif(btrim(i->>'cantidadBase'),'') is null then null
        when replace(i->>'cantidadBase',',','.') ~ '^-?[0-9]+(\.[0-9]+)?$' then to_jsonb((replace(i->>'cantidadBase',',','.'))::numeric)
        else to_jsonb(i->>'cantidadBase')
      end,
      'revisionBase',i->>'revisionBase'
    ) order by i->>'productoId',i->>'espacioId'), '[]'::jsonb) as filas
      from jsonb_array_elements(coalesce(p_conteo->'items','[]'::jsonb)) i
  )
  select jsonb_build_object(
    'id',p_conteo->>'id',
    'empresaId',p_conteo->>'empresaId',
    'localId',p_conteo->>'localId',
    'completado',coalesce((p_conteo->>'completado')::boolean,false),
    'estado',p_conteo->>'estado',
    'modeloStock',p_conteo->>'modeloStock',
    'espaciosIds',espacios.ids,
    'items',items.filas,
    'cerradoEn',p_conteo->>'cerradoEn',
    'motivoParcial',p_conteo->>'motivoParcial'
  ) from espacios,items;
$$;
revoke all on function private.pm12_normalizar_intencion_conteo(jsonb) from public,anon,authenticated,service_role;

create or replace function private.pm12_bloquear_conteo_documental(
  p_empresa_id text,
  p_local_id text,
  p_conteo_id text
) returns void
language plpgsql security definer
set search_path='pg_catalog','public','auth','private','pg_temp'
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_conteo_id),0));
end;
$$;
revoke all on function private.pm12_bloquear_conteo_documental(text,text,text) from public,anon,authenticated,service_role;

create or replace function private.pm12_rechazar_aplicacion_conteo_cancelado()
returns trigger
language plpgsql security definer
set search_path='pg_catalog','public','auth','private','pg_temp'
as $$
declare
  v_conteo_id text;
  v_documento jsonb;
  v_intencion jsonb;
begin
  if new.tipo='INVENTARIO_PM12' and new.producto_id='__CONTEO__' then
    v_conteo_id:=nullif(new.payload->'intencion'->>'id','');
    if v_conteo_id is not null then
      v_intencion:=new.payload->'intencion';
      perform private.pm12_bloquear_conteo_documental(new.empresa_id,new.local_id,v_conteo_id);
      select c.conteo into v_documento
        from public.pm12_conteo_cierres c
       where c.empresa_id=new.empresa_id and c.local_id=new.local_id and c.conteo_id=v_conteo_id
       for update;
      if v_documento is null then
        raise exception 'conteo_documento_no_encontrado';
      end if;
      if coalesce(v_documento->>'estado','')='CANCELADO' then
        raise exception 'conteo_cancelado';
      end if;
      if coalesce((v_documento->>'completado')::boolean,false) is not true
         or coalesce(v_documento->>'estado','') not in ('COMPLETADO','PARCIAL') then
        raise exception 'conteo_documento_no_cerrado';
      end if;
      if private.pm12_normalizar_intencion_conteo(v_documento)
         is distinct from private.pm12_normalizar_intencion_conteo(v_intencion) then
        raise exception 'conteo_documento_conflicto';
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.pm12_rechazar_aplicacion_conteo_cancelado() from public,anon,authenticated,service_role;

create or replace function public.pm12_cancelar_conteo_stock_espacios(
  p_empresa_id text,
  p_local_id text,
  p_conteo jsonb,
  p_cancelacion jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  original public.stock_operaciones%rowtype;
  previous public.stock_operaciones%rowtype;
  legacy public.movimientos_stock%rowtype;
  spatial public.stock_espacio_movimientos%rowtype;
  saldo public.stock_espacio_saldo%rowtype;
  ubicacion public.stock_ubicacion%rowtype;
  result jsonb;
  document jsonb;
  reversos jsonb := '[]'::jsonb;
  v_conteo_id text;
  v_corte text;
  v_original_id text;
  v_cancel_id text;
  v_documento_conteo_id text;
  v_reverse_legacy_id bigint;
  v_total numeric;
  v_producto_id text;
begin
  if auth.uid() is null or not coalesce(private.pm07_puede_gestionar_stock(),false) then
    raise exception 'cancelacion_no_autorizada';
  end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos'
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false)
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if jsonb_typeof(p_conteo) is distinct from 'object'
     or nullif(p_conteo->>'id','') is null
     or p_conteo->>'empresaId' is distinct from p_empresa_id
     or p_conteo->>'localId' is distinct from p_local_id
     or jsonb_typeof(p_cancelacion) is distinct from 'object'
     or nullif(btrim(p_cancelacion->>'motivo'),'') is null
     or nullif(btrim(p_cancelacion->>'responsable'),'') is null then
    raise exception 'cancelacion_incompleta';
  end if;

  v_conteo_id := p_conteo->>'id';
  v_corte := coalesce(nullif(p_conteo->>'cerradoEn',''),nullif(p_conteo->>'iniciadoEn',''),nullif(p_conteo->>'fecha',''),'sin-corte');
  v_original_id := coalesce(
    nullif(p_conteo->>'ajustesOperationId',''),
    'pm12-ajuste-conteo:'||v_conteo_id||':'||v_corte
  );
  v_cancel_id := 'pm12-cancelar-conteo:'||v_conteo_id||':'||v_corte;
  if p_cancelacion->>'operationId' is distinct from v_cancel_id then
    raise exception 'operation_id_conflict';
  end if;

  perform private.pm08_bloquear_operation_id('pm12-conteo:'||p_empresa_id||':'||p_local_id||':'||v_conteo_id);
  perform private.pm09_bloquear_operation_id_stock(v_cancel_id);

  select * into previous from public.stock_operaciones where operation_id=v_cancel_id;
  if found then
    if previous.tipo <> 'REVERSO' or previous.empresa_id <> p_empresa_id
       or previous.local_id <> p_local_id
       or previous.ref_operation_id <> v_original_id
       or previous.payload->'resultado' is null then
      raise exception 'operation_id_conflict';
    end if;
    return previous.payload->'resultado'||jsonb_build_object('replayed',true);
  end if;

  select * into original
    from public.stock_operaciones
   where operation_id=v_original_id
     and tipo='INVENTARIO_PM12'
     and empresa_id=p_empresa_id
     and local_id=p_local_id
   for update;
  if not found then raise exception 'conteo_espacial_no_procesado'; end if;
  v_documento_conteo_id:=nullif(original.payload->'intencion'->>'id','');
  if v_documento_conteo_id is null or v_documento_conteo_id is distinct from v_conteo_id then
    raise exception 'conteo_documento_conflicto';
  end if;
  if original.payload->'resultado' is null then raise exception 'conteo_espacial_incompleto'; end if;
  if original.payload->'resultado'->'conteo'->>'estado'='CANCELADO' then
    raise exception 'conteo_cancelado';
  end if;
  if not exists (select 1 from public.stock_espacio_operacion_detalle d where d.operation_id=v_original_id) then
    raise exception 'detalle_espacial_no_encontrado';
  end if;
  select c.conteo into document
    from public.pm12_conteo_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.conteo_id=v_documento_conteo_id
   for update;
  if document is null then raise exception 'conteo_documento_no_encontrado'; end if;
  if coalesce(document->>'estado','')='CANCELADO' then raise exception 'conteo_cancelado'; end if;

  for v_producto_id in
    select distinct m.producto_id
      from public.movimientos_stock m
     where m.operation_id=v_original_id
     order by m.producto_id
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,v_producto_id),0));
  end loop;

  for v_producto_id in
    select distinct x.producto_id
      from public.movimientos_stock x
     where x.operation_id=v_original_id
     order by x.producto_id
  loop
    select * into ubicacion
      from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id
     for update;
    if not found or not ubicacion.local_operable then raise exception 'stock_no_operable'; end if;
    select coalesce(sum(m.delta_almacen),0)+coalesce(sum(m.delta_piso),0)
      into v_total
      from public.movimientos_stock m
     where m.operation_id=v_original_id and m.producto_id=v_producto_id;
    if ubicacion.almacen < (select coalesce(sum(m.delta_almacen),0) from public.movimientos_stock m where m.operation_id=v_original_id and m.producto_id=v_producto_id)
       or ubicacion.piso < (select coalesce(sum(m.delta_piso),0) from public.movimientos_stock m where m.operation_id=v_original_id and m.producto_id=v_producto_id) then
      raise exception 'reverso_sin_cobertura';
    end if;
  end loop;

  for spatial in
    select * from public.stock_espacio_movimientos
     where operation_id=v_original_id
     order by empresa_id,local_id,producto_id,espacio_id,id
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s:%s',spatial.empresa_id,spatial.local_id,spatial.producto_id,spatial.espacio_id),0));
    select * into saldo from public.stock_espacio_saldo
     where empresa_id=spatial.empresa_id and local_id=spatial.local_id
       and espacio_id=spatial.espacio_id and producto_id=spatial.producto_id
     for update;
    if not found or saldo.cantidad < spatial.delta_cantidad then
      raise exception 'reverso_sin_cobertura';
    end if;
    if exists (select 1 from public.stock_espacio_movimientos where tipo='REVERSO' and movimiento_original_id=spatial.id) then
      raise exception 'movimiento_ya_revertido';
    end if;
  end loop;

  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id
  ) values (
    v_cancel_id,'REVERSO',p_empresa_id,p_local_id,'__CONTEO__',
    jsonb_build_object('conteoId',v_conteo_id,'originalOperationId',v_original_id,'cancelacion',p_cancelacion),
    auth.uid(),v_original_id
  );
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  ) values (
    v_cancel_id,
    jsonb_build_object('conteoId',v_conteo_id,'originalOperationId',v_original_id,'cancelacion',p_cancelacion),
    jsonb_build_object('modelo','ESPACIOS','originalOperationId',v_original_id)
  );

  for legacy in
    select * from public.movimientos_stock
     where operation_id=v_original_id
     order by producto_id,id
  loop
    update public.stock_ubicacion
       set almacen=almacen-legacy.delta_almacen,
           piso=piso-legacy.delta_piso,
           updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=legacy.producto_id;
    insert into public.movimientos_stock(
      operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,
      cantidad,movimiento_original_id,datos,actor_user_id
    ) values (
      v_cancel_id,'REVERSO',p_empresa_id,p_local_id,legacy.producto_id,
      -legacy.delta_almacen,-legacy.delta_piso,-legacy.delta_total,legacy.cantidad,legacy.id,
      legacy.datos||jsonb_build_object('operationId',v_cancel_id,'origen','cancelarConteoEspacial','motivo',p_cancelacion->>'motivo'),auth.uid()
    ) returning id into v_reverse_legacy_id;
    reversos := reversos||jsonb_build_array(jsonb_build_object(
      'tipo','LEGACY','movimientoOriginalId',legacy.id,'movimientoReversoId',v_reverse_legacy_id,
      'productoId',legacy.producto_id,'cantidad',legacy.cantidad
    ));
  end loop;

  for spatial in
    select * from public.stock_espacio_movimientos
     where operation_id=v_original_id
     order by empresa_id,local_id,producto_id,espacio_id,id
  loop
    perform private.stock_espacio_aplicar_delta(
      spatial.empresa_id,spatial.local_id,spatial.espacio_id,spatial.producto_id,-spatial.delta_cantidad
    );
    select id into v_reverse_legacy_id
      from public.movimientos_stock
     where operation_id=v_cancel_id and producto_id=spatial.producto_id
     order by id desc limit 1;
    insert into public.stock_espacio_movimientos(
      operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,
      delta_cantidad,cantidad,movimiento_stock_id,movimiento_original_id,datos,actor_user_id
    ) values (
      v_cancel_id,'reversa:'||spatial.linea_id,'REVERSO',spatial.empresa_id,spatial.local_id,
      spatial.producto_id,spatial.espacio_id,-spatial.delta_cantidad,spatial.cantidad,
      v_reverse_legacy_id,spatial.id,
      spatial.datos||jsonb_build_object('operationId',v_cancel_id,'origen','cancelarConteoEspacial','motivo',p_cancelacion->>'motivo'),auth.uid()
    );
    reversos := reversos||jsonb_build_array(jsonb_build_object(
      'tipo','ESPACIAL','movimientoOriginalId',spatial.id,'productoId',spatial.producto_id,
      'espacioId',spatial.espacio_id,'cantidad',spatial.cantidad
    ));
  end loop;

  document := document||jsonb_build_object(
    'estado','CANCELADO','cancelado',true,'canceladoEn',now(),
    'motivoCancelacion',p_cancelacion->>'motivo','responsableCancelacion',p_cancelacion->>'responsable',
    'cancelacionOperationId',v_cancel_id,'reversosCancelacion',reversos,
    'cancelacion',p_cancelacion||jsonb_build_object('actorId',auth.uid())
  );
  result := jsonb_build_object('ok',true,'replayed',false,'cancelado',true,'operationId',v_cancel_id,
    'originalOperationId',v_original_id,'revertidos',jsonb_array_length(reversos),'reversos',reversos,
    'conteo',document);
  update public.stock_operaciones
     set payload=payload||jsonb_build_object('resultado',result)
   where operation_id=v_cancel_id;
  update public.stock_operaciones
     set payload=jsonb_set(payload,'{resultado}',coalesce(payload->'resultado','{}'::jsonb)||jsonb_build_object('conteo',document))
   where operation_id=v_original_id;
  update public.pm12_conteo_cierres
     set conteo=document,updated_at=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=v_documento_conteo_id;
  if not found then raise exception 'conteo_documento_no_encontrado'; end if;
  update public.stock_espacio_operacion_detalle
     set resultado_confirmado=result,updated_at=now()
   where operation_id=v_cancel_id;
  update public.stock_espacio_operacion_detalle
     set resultado_confirmado=resultado_confirmado||jsonb_build_object('cancelado',true,'cancelacionOperationId',v_cancel_id),updated_at=now()
   where operation_id=v_original_id;
  return result;
end;
$$;

revoke all on function public.pm12_cancelar_conteo_stock_espacios(text,text,jsonb,jsonb) from public, anon;
grant execute on function public.pm12_cancelar_conteo_stock_espacios(text,text,jsonb,jsonb) to authenticated;
