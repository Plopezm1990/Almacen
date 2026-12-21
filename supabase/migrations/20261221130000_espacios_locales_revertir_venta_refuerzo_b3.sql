-- PR 260 · revisión de producción (21/12/2026).
-- La versión espacial de revertir_venta_stock (20261218210000) partió del cuerpo de las migraciones, pero producción
-- tiene la «base reforzada B3» aplicada al igualar QA y producción (docs/rediseno/auditoria-tpv/igualar-qa-prod/
-- B3_base_reforzada_a_qa.sql). Ese refuerzo añadía dos cosas que la versión espacial perdía:
--   1) un «ingresoUnitario» no numérico no hace fallar la anulación (solo se copia si es un número);
--   2) repetir la misma anulación exige que sea de la misma venta y que su movimiento exista («reverso_incompleto»).
-- Esta migración recupera los dos refuerzos sin quitar nada de lo espacial. Solo redefine la función.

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
    if op.tipo='REVERSO' and op.payload=payload_norm and op.ref_operation_id=p_venta_operation_id then
      select * into mov from public.movimientos_stock where operation_id=p_operation_id and tipo='REVERSO' limit 1;
      if not found then raise exception 'reverso_incompleto'; end if;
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
  if coalesce(original.datos->>'ingresoUnitario','') ~ '^-?[0-9]+([.][0-9]+)?$' then datos_reverso:=datos_reverso||jsonb_build_object('ingresoUnitario',-abs((original.datos->>'ingresoUnitario')::numeric)); end if;
  insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,movimiento_original_id,datos,actor_user_id)
  values(p_operation_id,'REVERSO',original.empresa_id,original.local_id,original.producto_id,-original.delta_almacen,-original.delta_piso,-original.delta_total,original.cantidad,original.id,datos_reverso,auth.uid()) returning * into mov;
  spatial:=private.pm12_revertir_venta_espacial(p_operation_id,p_venta_operation_id,p_motivo);
  return jsonb_build_object('ok',true,'replayed',false,'movimiento',to_jsonb(mov),'spatial',spatial,'localId',original_op.local_id);
end;
$function$;

revoke all on function public.revertir_venta_stock(text,text,text) from public,anon;
grant execute on function public.revertir_venta_stock(text,text,text) to authenticated;
