-- Espacios por local · ROLLBACK del tramo T02 (solo antes de activar ningún local)
-- GENERADO desde el ensayo en la copia local de producción: deja la base exactamente
-- como estaba antes del tramo. Se niega si existe cualquier dato espacial.
begin;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

do $guard$
declare r text; n bigint;
begin
  if to_regclass('public.local_espacios') is not null then execute 'select count(*) from public.local_espacios' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T02_HAY_DATOS:public.local_espacios=%', n; end if; end if;
  if to_regclass('public.local_plantas') is not null then execute 'select count(*) from public.local_plantas' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T02_HAY_DATOS:public.local_plantas=%', n; end if; end if;
  if to_regclass('public.stock_espacio_activacion') is not null then execute 'select count(*) from public.stock_espacio_activacion' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T02_HAY_DATOS:public.stock_espacio_activacion=%', n; end if; end if;
  if to_regclass('public.stock_espacio_cubeta_compatibilidad') is not null then execute 'select count(*) from public.stock_espacio_cubeta_compatibilidad' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T02_HAY_DATOS:public.stock_espacio_cubeta_compatibilidad=%', n; end if; end if;
  if to_regclass('public.stock_espacio_movimientos') is not null then execute 'select count(*) from public.stock_espacio_movimientos' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T02_HAY_DATOS:public.stock_espacio_movimientos=%', n; end if; end if;
  if to_regclass('public.stock_espacio_operacion_detalle') is not null then execute 'select count(*) from public.stock_espacio_operacion_detalle' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T02_HAY_DATOS:public.stock_espacio_operacion_detalle=%', n; end if; end if;
  if to_regclass('public.stock_espacio_saldo') is not null then execute 'select count(*) from public.stock_espacio_saldo' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T02_HAY_DATOS:public.stock_espacio_saldo=%', n; end if; end if;
  if to_regclass('public.stock_producto_espacios') is not null then execute 'select count(*) from public.stock_producto_espacios' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T02_HAY_DATOS:public.stock_producto_espacios=%', n; end if; end if;
  select count(*) into n from public.abc_cargo_permisos where clave in ('PM12_CIERRES_CONSULTAR','PM12_ESPACIOS_CONSULTAR','PM12_ESPACIOS_CREAR','PM12_ESPACIOS_DESACTIVAR','PM12_ESPACIOS_EDITAR','PM12_ESPACIOS_ELIMINAR','PM12_ESPACIOS_REACTIVAR','PM12_STOCK_AJUSTAR','PM12_STOCK_CANCELAR','PM12_STOCK_CONSULTAR','PM12_STOCK_CONTEO_CERRAR','PM12_STOCK_CONTEO_CREAR','PM12_STOCK_DIFERENCIA_APROBAR','PM12_STOCK_REVERTIR','PM12_STOCK_TRASPASAR','PM12_STOCK_TRASPASO_CANCELAR','PM12_STOCK_TRASPASO_CONFIRMAR');
  if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T02_PERMISOS_ASIGNADOS:%', n; end if;
  foreach r in array array['public.stock_espacio_cubeta_compatibilidad','private.pm12_bloquear_conteo_documental(text,text,text)','private.pm12_bloquear_devolucion_espacial()','private.pm12_normalizar_intencion_conteo(jsonb)','private.pm12_permiso_espacios(text,text,text,text,text)','private.pm12_rechazar_aplicacion_conteo_cancelado()','private.pm12_registrar_venta_espacial(text,text,text,text,numeric,numeric,numeric,bigint,jsonb)','private.pm12_resolver_permiso_espacios(text,text,text,text,text,text)','private.pm12_revertir_venta_espacial(text,text,text)','public.abc_consultar_estado_stock_cierre(text,text,uuid)','public.configurar_espacio_cubeta(text,text,text,text,boolean)','public.pm12_cancelar_conteo(text,text,text,jsonb)','public.pm12_cancelar_conteo_stock_espacios(text,text,jsonb,jsonb)','public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb)','public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb)','public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text)']::text[] loop
    if to_regclass(r) is null and to_regprocedure(r) is null then raise exception 'ESPACIOS_ROLLBACK_T02_TRAMO_NO_INSTALADO:%', r; end if;
  end loop;
  foreach r in array array['private.pm12_marcar_planta_usada()','public.eliminar_planta_local(text)']::text[] loop
    if to_regclass(r) is not null or to_regprocedure(r) is not null then raise exception 'ESPACIOS_ROLLBACK_T02_DESHACER_ANTES_T03:%', r; end if;
  end loop;
end $guard$;

drop trigger if exists pm12_rechazar_devolucion_espacial on public.devoluciones_venta;
drop trigger if exists pm12_rechazar_aplicacion_conteo_cancelado on public.stock_operaciones;
drop policy if exists espacios_cubeta_select on public.stock_espacio_cubeta_compatibilidad;
drop function private.pm12_bloquear_conteo_documental(text,text,text);
drop function private.pm12_bloquear_devolucion_espacial();
drop function private.pm12_normalizar_intencion_conteo(jsonb);
drop function private.pm12_permiso_espacios(text,text,text,text,text);
drop function private.pm12_rechazar_aplicacion_conteo_cancelado();
drop function private.pm12_registrar_venta_espacial(text,text,text,text,numeric,numeric,numeric,bigint,jsonb);
drop function private.pm12_resolver_permiso_espacios(text,text,text,text,text,text);
drop function private.pm12_revertir_venta_espacial(text,text,text);
drop function public.abc_consultar_estado_stock_cierre(text,text,uuid);
drop function public.configurar_espacio_cubeta(text,text,text,text,boolean);
drop function public.pm12_cancelar_conteo(text,text,text,jsonb);
drop function public.pm12_cancelar_conteo_stock_espacios(text,text,jsonb,jsonb);
drop function public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb);
drop function public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb);
drop function public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text);
CREATE OR REPLACE FUNCTION private.abc_stock_consumir_linea(p_linea public.pedido_lineas, p_modalidad text, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_stock public.stock_ubicacion%rowtype;
  v_row public.abc_stock_lineas%rowtype;
  v_found boolean;
  v_op text := 'abc.stock.consume.'||p_linea.id::text;
  v_iva numeric := coalesce(
    (p_linea.snapshot_comercial->>'impuesto_pct')::numeric,
    case
      when coalesce(p_linea.base,0) <> 0
        then (coalesce(p_linea.impuestos,0) / p_linea.base) * 100
      else 0
    end,
    0
  );
begin
  select * into v_stock
    from public.stock_ubicacion
   where empresa_id=p_linea.empresa_id
     and local_id=p_linea.local_id
     and producto_id=p_linea.producto_id
   for update;
  if not found then
    return;
  end if;

  select * into v_row
    from public.abc_stock_lineas
   where empresa_id=p_linea.empresa_id
     and local_id=p_linea.local_id
     and linea_id=p_linea.id
   for update;
  v_found:=found;

  if v_found and v_row.estado in ('CONSUMIDA','MERMA','REVERTIDA','CANCELADA') then
    return;
  end if;

  perform public.registrar_venta_stock_pm09(
    v_op,
    p_linea.empresa_id,
    p_linea.local_id,
    p_linea.producto_id,
    p_linea.cantidad,
    p_linea.created_operating_day,
    jsonb_build_object(
      'origen','ABC_PEDIDO_LINEA',
      'linea_id',p_linea.id,
      'pedido_id',p_linea.pedido_id,
      'modalidad',upper(p_modalidad),
      'motivo',p_motivo,
      'precioUnitarioNeto',coalesce(p_linea.precio_unitario,0),
      'ingresoUnitario',coalesce(p_linea.precio_unitario,0),
      'ivaVentaAplicado',v_iva,
      'baseLinea',coalesce(p_linea.base,0),
      'impuestosLinea',coalesce(p_linea.impuestos,0),
      'importeLinea',coalesce(p_linea.total,0),
      'precioUnitarioConImpuesto',case
        when coalesce(p_linea.cantidad,0) <> 0
          then coalesce(p_linea.total,0) / p_linea.cantidad
        else 0
      end
    )
  );

  if v_found then
    update public.abc_stock_lineas
       set estado='CONSUMIDA',
           consume_operation_id=v_op,
           motivo=p_motivo,
           version=version+1,
           updated_at=now()
     where empresa_id=p_linea.empresa_id
       and local_id=p_linea.local_id
       and linea_id=p_linea.id;
  else
    insert into public.abc_stock_lineas(
      empresa_id,local_id,linea_id,pedido_id,producto_id,modalidad,cantidad,
      estado,consume_operation_id,motivo
    ) values (
      p_linea.empresa_id,p_linea.local_id,p_linea.id,p_linea.pedido_id,
      p_linea.producto_id,upper(p_modalidad),p_linea.cantidad,
      'CONSUMIDA',v_op,p_motivo
    );
  end if;
end $function$;
revoke all on function private.abc_stock_consumir_linea(public.pedido_lineas,text,text) from public, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION private.abc_stock_revertir_linea(p_linea public.pedido_lineas, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_row public.abc_stock_lineas%rowtype;
  v_original public.stock_operaciones%rowtype;
  v_stock public.stock_ubicacion%rowtype;
  v_reverse_op text := 'abc.stock.revert.'||p_linea.id::text;
  v_mov public.movimientos_stock%rowtype;
begin
  select * into v_row
    from public.abc_stock_lineas
   where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id
   for update;
  if not found or v_row.estado<>'CONSUMIDA' or v_row.consume_operation_id is null then
    return;
  end if;

  select * into v_original
    from public.stock_operaciones
   where operation_id=v_row.consume_operation_id and tipo='VENTA'
   for update;
  if not found then raise exception 'stock_consumo_no_encontrado'; end if;

  if exists(
    select 1 from public.stock_operaciones
     where tipo='REVERSO' and ref_operation_id=v_row.consume_operation_id
  ) then
    update public.abc_stock_lineas
       set estado='REVERTIDA',revert_operation_id=v_reverse_op,
           motivo=p_motivo,version=version+1,updated_at=now()
     where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id;
    return;
  end if;

  select * into v_stock
    from public.stock_ubicacion
   where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and producto_id=p_linea.producto_id
   for update;
  if not found then raise exception 'stock_no_configurado'; end if;

  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id
  ) values (
    v_reverse_op,'REVERSO',p_linea.empresa_id,p_linea.local_id,p_linea.producto_id,
    jsonb_build_object('origen','ABC_PEDIDO_LINEA','linea_id',p_linea.id,'motivo',p_motivo),
    auth.uid(),v_row.consume_operation_id
  );

  for v_mov in
    select * from public.movimientos_stock where operation_id=v_row.consume_operation_id order by id
  loop
    update public.stock_ubicacion
       set almacen=almacen-v_mov.delta_almacen,
           piso=piso-v_mov.delta_piso,
           updated_at=now()
     where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and producto_id=p_linea.producto_id;

    insert into public.movimientos_stock(
      operation_id,tipo,empresa_id,local_id,producto_id,
      delta_almacen,delta_piso,delta_total,cantidad,movimiento_original_id,datos,actor_user_id
    ) values (
      v_reverse_op,'REVERSO',p_linea.empresa_id,p_linea.local_id,p_linea.producto_id,
      -v_mov.delta_almacen,-v_mov.delta_piso,-v_mov.delta_total,v_mov.cantidad,
      v_mov.id,jsonb_build_object('origen','ABC_PEDIDO_LINEA','linea_id',p_linea.id,'motivo',p_motivo),auth.uid()
    );
  end loop;

  update public.abc_stock_lineas
     set estado='REVERTIDA',revert_operation_id=v_reverse_op,
         motivo=p_motivo,version=version+1,updated_at=now()
   where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id;
end $function$;
revoke all on function private.abc_stock_revertir_linea(public.pedido_lineas,text) from public, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION private.pm12_cancelar_conteo_stock(p_empresa_id text, p_local_id text, p_conteo jsonb, p_cancelacion jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  original public.stock_operaciones%rowtype; previous public.stock_operaciones%rowtype;
  s public.stock_ubicacion%rowtype; rec record; m public.movimientos_stock%rowtype;
  original_id text; cancel_id text; corte text; reverse_id text; result jsonb; document jsonb;
  reversos jsonb := '[]'::jsonb; datos jsonb;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) then raise exception 'cancelacion_no_autorizada'; end if;
  if p_local_id is null or lower(p_local_id)='todos' or not coalesce(private.la_tiene_empresa(p_empresa_id),false) or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false)
     or p_conteo->>'empresaId' is distinct from p_empresa_id or p_conteo->>'localId' is distinct from p_local_id then raise exception 'contexto_no_autorizado'; end if;
  if nullif(p_conteo->>'id','') is null or nullif(btrim(p_cancelacion->>'motivo'),'') is null or nullif(btrim(p_cancelacion->>'responsable'),'') is null then raise exception 'cancelacion_incompleta'; end if;
  corte := coalesce(nullif(p_conteo->>'cerradoEn',''),nullif(p_conteo->>'iniciadoEn',''),nullif(p_conteo->>'fecha',''),'sin-corte');
  cancel_id := 'pm12-cancelar-conteo:'||(p_conteo->>'id')||':'||corte;
  if p_cancelacion->>'operationId' is distinct from cancel_id then raise exception 'operation_id_conflict'; end if;
  perform private.pm08_bloquear_operation_id('pm12-conteo:'||p_empresa_id||':'||p_local_id||':'||(p_conteo->>'id'));
  perform private.pm09_bloquear_operation_id_stock(cancel_id);
  select * into previous from public.stock_operaciones where operation_id=cancel_id;
  if found then
    if previous.tipo<>'REVERSO' or previous.empresa_id<>p_empresa_id or previous.local_id<>p_local_id or previous.payload->>'conteoId' is distinct from p_conteo->>'id' then raise exception 'operation_id_conflict'; end if;
    if coalesce((previous.payload->'resultado'->>'revertidos')::integer,0)>0 and not coalesce(private.pm07_puede_gestionar_stock(),false) then raise exception 'ajuste_no_autorizado'; end if;
    return previous.payload->'resultado'||jsonb_build_object('replayed',true);
  end if;
  select * into original from public.stock_operaciones where tipo='INVENTARIO_PM12' and empresa_id=p_empresa_id and local_id=p_local_id and payload->'intencion'->>'id'=p_conteo->>'id' for update;
  if not found then
    if coalesce((p_conteo->>'ajustesAplicados')::boolean,false) or coalesce((p_conteo->>'ajustesPendientesRevision')::boolean,false) then raise exception 'conteo_legacy_requiere_revision'; end if;
    original_id := 'pm12-ajuste-conteo:'||(p_conteo->>'id')||':'||corte;
    perform private.pm09_bloquear_operation_id_stock(original_id);
    insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
      values(original_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,'__CONTEO__',jsonb_build_object('intencion',p_conteo,'plan','[]'::jsonb),auth.uid()) returning * into original;
  end if;
  if original.payload->'resultado'->'conteo'->>'estado'='CANCELADO' then raise exception 'conteo_cancelado'; end if;
  if exists(select 1 from public.movimientos_stock where operation_id=original.operation_id) and not coalesce(private.pm07_puede_gestionar_stock(),false) then raise exception 'ajuste_no_autorizado'; end if;
  for rec in select producto_id,sum(delta_almacen) da,sum(delta_piso) dp from public.movimientos_stock where operation_id=original.operation_id group by producto_id order by producto_id loop
    select * into s from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id for update;
    if not found or not s.local_operable then raise exception 'stock_no_operable'; end if;
    if s.almacen-rec.da<0 or s.piso-rec.dp<0 then raise exception 'reverso_sin_cobertura'; end if;
  end loop;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id)
    values(cancel_id,'REVERSO',p_empresa_id,p_local_id,'__CONTEO__',jsonb_build_object('conteoId',p_conteo->>'id'),auth.uid(),original.operation_id);
  for rec in select producto_id,sum(delta_almacen) da,sum(delta_piso) dp from public.movimientos_stock where operation_id=original.operation_id group by producto_id order by producto_id loop
    update public.stock_ubicacion set almacen=almacen-rec.da,piso=piso-rec.dp,updated_at=now() where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id;
  end loop;
  for m in select * from public.movimientos_stock where operation_id=original.operation_id order by id loop
    reverse_id := 'pm12-cancelar-conteo:'||(p_conteo->>'id')||':'||(m.datos->>'movimientoId');
    datos := m.datos||jsonb_build_object('movimientoId',reverse_id,'operationId',cancel_id,'origen','cancelarConteo','revierteMovimientoId',m.datos->>'movimientoId','cantidad',-(m.datos->>'cantidad')::numeric,'motivo',p_cancelacion->>'motivo');
    insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,movimiento_original_id,datos,actor_user_id)
      values(cancel_id,'REVERSO',p_empresa_id,p_local_id,m.producto_id,-m.delta_almacen,-m.delta_piso,-m.delta_total,m.cantidad,m.id,datos,auth.uid());
    reversos := reversos||jsonb_build_array(jsonb_build_object('movimientoOriginalId',m.datos->>'movimientoId','movimientoReversoId',reverse_id,'productoId',m.producto_id,'cantidad',-(m.datos->>'cantidad')::numeric,'tipo',m.datos->>'tipo'));
  end loop;
  document := coalesce(original.payload->'resultado'->'conteo',p_conteo)||jsonb_build_object('estado','CANCELADO','cancelado',true,'canceladoEn',now(),'motivoCancelacion',p_cancelacion->>'motivo','responsableCancelacion',p_cancelacion->>'responsable','estadoAnteriorCancelacion',p_conteo->>'estado','cancelacionOperationId',cancel_id,'reversosCancelacion',reversos,'cancelacion',p_cancelacion||jsonb_build_object('reversos',reversos,'actorId',auth.uid(),'rol',private.la_rol()));
  result := jsonb_build_object('ok',true,'replayed',false,'cancelado',true,'eliminado',false,'operationId',cancel_id,'revertidos',jsonb_array_length(reversos),'reversos',reversos,'conteo',document);
  update public.stock_operaciones set payload=payload||jsonb_build_object('resultado',result) where operation_id=cancel_id;
  update public.stock_operaciones set payload=jsonb_set(payload,'{resultado}',coalesce(payload->'resultado','{}'::jsonb)||jsonb_build_object('conteo',document)) where operation_id=original.operation_id;
  return result;
end $function$;
revoke all on function private.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb) from public, anon, authenticated, service_role;
grant EXECUTE on function private.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.actualizar_espacio_local(p_id text, p_planta_id text DEFAULT NULL::text, p_nombre text DEFAULT NULL::text, p_tipo text DEFAULT NULL::text, p_ubicacion_detalle text DEFAULT NULL::text, p_descripcion text DEFAULT NULL::text, p_orden integer DEFAULT NULL::integer, p_activo boolean DEFAULT NULL::boolean)
 RETURNS public.local_espacios
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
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
$function$;
revoke all on function public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean) from public, anon, authenticated, service_role;
grant EXECUTE on function public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean) to authenticated;
CREATE OR REPLACE FUNCTION public.actualizar_planta_local(p_id text, p_nombre text, p_orden integer DEFAULT NULL::integer, p_descripcion text DEFAULT NULL::text, p_activo boolean DEFAULT NULL::boolean)
 RETURNS public.local_plantas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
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
$function$;
revoke all on function public.actualizar_planta_local(text,text,integer,text,boolean) from public, anon, authenticated, service_role;
grant EXECUTE on function public.actualizar_planta_local(text,text,integer,text,boolean) to authenticated;
CREATE OR REPLACE FUNCTION public.crear_espacio_local(p_id text, p_empresa_id text, p_local_id text, p_planta_id text DEFAULT NULL::text, p_nombre text DEFAULT NULL::text, p_tipo text DEFAULT 'ALMACEN'::text, p_ubicacion_detalle text DEFAULT ''::text, p_descripcion text DEFAULT ''::text, p_orden integer DEFAULT 0)
 RETURNS public.local_espacios
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare v public.local_espacios;
begin
  if not private.espacios_puede_gestionar(p_empresa_id,p_local_id) then raise exception 'espacios_no_autorizado'; end if;
  if nullif(btrim(coalesce(p_id,'')),'') is null then raise exception 'id_requerido'; end if;
  if nullif(btrim(coalesce(p_nombre,'')),'') is null then raise exception 'nombre_requerido'; end if;
  if p_tipo not in ('ALMACEN','VENTA','PREPARACION') then raise exception 'tipo_invalido'; end if;
  if p_planta_id is not null and not exists (
    select 1 from public.local_plantas p where p.id=p_planta_id and p.empresa_id=p_empresa_id and p.local_id=p_local_id and p.activo
  ) then raise exception 'planta_no_disponible'; end if;
  insert into public.local_espacios(id,empresa_id,local_id,planta_id,nombre,tipo,ubicacion_detalle,descripcion,orden)
  values(btrim(p_id),p_empresa_id,p_local_id,nullif(btrim(p_planta_id),''),btrim(p_nombre),p_tipo,btrim(coalesce(p_ubicacion_detalle,'')),btrim(coalesce(p_descripcion,'')),coalesce(p_orden,0))
  returning * into v;
  return v;
end;
$function$;
revoke all on function public.crear_espacio_local(text,text,text,text,text,text,text,text,integer) from public, anon, authenticated, service_role;
grant EXECUTE on function public.crear_espacio_local(text,text,text,text,text,text,text,text,integer) to authenticated;
CREATE OR REPLACE FUNCTION public.crear_planta_local(p_id text, p_empresa_id text, p_local_id text, p_nombre text, p_orden integer DEFAULT 0, p_descripcion text DEFAULT ''::text)
 RETURNS public.local_plantas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare v public.local_plantas;
begin
  if not private.espacios_puede_gestionar(p_empresa_id,p_local_id) then raise exception 'espacios_no_autorizado'; end if;
  if nullif(btrim(coalesce(p_id,'')),'') is null then raise exception 'id_requerido'; end if;
  if nullif(btrim(coalesce(p_nombre,'')),'') is null then raise exception 'nombre_requerido'; end if;
  insert into public.local_plantas(id,empresa_id,local_id,nombre,orden,descripcion)
  values(btrim(p_id),p_empresa_id,p_local_id,btrim(p_nombre),coalesce(p_orden,0),btrim(coalesce(p_descripcion,'')))
  returning * into v;
  return v;
end;
$function$;
revoke all on function public.crear_planta_local(text,text,text,text,integer,text) from public, anon, authenticated, service_role;
grant EXECUTE on function public.crear_planta_local(text,text,text,text,integer,text) to authenticated;
CREATE OR REPLACE FUNCTION public.eliminar_espacio_local(p_id text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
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
$function$;
revoke all on function public.eliminar_espacio_local(text) from public, anon, authenticated, service_role;
grant EXECUTE on function public.eliminar_espacio_local(text) to authenticated;
CREATE OR REPLACE FUNCTION public.pm12_cancelar_conteo_stock(p_empresa_id text, p_local_id text, p_conteo jsonb, p_cancelacion jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select private.pm12_cancelar_conteo_stock(p_empresa_id,p_local_id,p_conteo,p_cancelacion);$function$;
revoke all on function public.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb) from public, anon, authenticated, service_role;
grant EXECUTE on function public.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.pm12_cerrar_conteo(p_empresa_id text, p_local_id text, p_conteo jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare v_id text; v_responsable_id text; v_responsable_nombre text; v_cerrado_en timestamptz; v_empleado public.empleados%rowtype; v_existente public.pm12_conteo_cierres%rowtype; v_conteo jsonb; v_cierre jsonb; v_responsables jsonb; v_audit_id text;
begin
 if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) or coalesce(private.la_rol(),'') <> 'Propietario' then raise exception 'cierre_no_autorizado'; end if;
 if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos' or not coalesce(private.la_tiene_empresa(p_empresa_id),false) or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then raise exception 'contexto_no_autorizado'; end if;
 if jsonb_typeof(p_conteo) is distinct from 'object' then raise exception 'conteo_invalido'; end if;
 v_id:=nullif(btrim(p_conteo->>'id'),'');
 if v_id is null or p_conteo->>'empresaId' is distinct from p_empresa_id or p_conteo->>'localId' is distinct from p_local_id or coalesce((p_conteo->>'completado')::boolean,false) is not true or coalesce(p_conteo->>'estado','') not in ('COMPLETADO','PARCIAL') then raise exception 'conteo_invalido'; end if;
 v_responsable_id:=coalesce(nullif(btrim(p_conteo->'cierre'->>'responsableId'),''),nullif(btrim(p_conteo->'responsables'->>'contadoPorId'),''));
 if v_responsable_id is null then raise exception 'responsable_obligatorio'; end if;
 select * into v_empleado from public.empleados where id=v_responsable_id and empresa_id=p_empresa_id and local_id=p_local_id and estado='activo' for share;
 if not found then raise exception 'responsable_no_valido'; end if;
 v_responsable_nombre:=coalesce(nullif(btrim(p_conteo->'cierre'->>'responsableNombre'),''),v_empleado.nombre);
 if v_responsable_nombre is distinct from v_empleado.nombre then raise exception 'responsable_no_valido'; end if;
 v_cerrado_en:=coalesce(nullif(p_conteo->>'cerradoEn','')::timestamptz,now());
 select * into v_existente from public.pm12_conteo_cierres where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=v_id for update;
 if found then return jsonb_build_object('ok',true,'replayed',true,'conteo',v_existente.conteo,'responsableId',v_existente.responsable_id,'responsableNombre',v_existente.responsable_nombre,'cerradoEn',v_existente.cerrado_en); end if;
 v_responsables:=coalesce(p_conteo->'responsables','{}'::jsonb)||jsonb_build_object('contadoPorId',v_empleado.id,'contadoPor',v_empleado.nombre);
 v_cierre:=coalesce(p_conteo->'cierre','{}'::jsonb)||jsonb_build_object('actorId',v_empleado.id,'actorNombre',v_empleado.nombre,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en);
 v_conteo:=p_conteo||jsonb_build_object('empresaId',p_empresa_id,'localId',p_local_id,'completado',true,'cerradoEn',v_cerrado_en,'responsables',v_responsables,'cierre',v_cierre);
 insert into public.pm12_conteo_cierres(empresa_id,local_id,conteo_id,conteo,responsable_id,responsable_nombre,actor_user_id,cerrado_en) values(p_empresa_id,p_local_id,v_id,v_conteo,v_empleado.id,v_empleado.nombre,auth.uid(),v_cerrado_en);
 v_audit_id:='pm12-cierre-conteo:'||p_empresa_id||':'||p_local_id||':'||v_id;
 insert into public.auditoria_registro(id,fecha,datos,empresa_id,local_id,actor_user_id) values(v_audit_id,current_date,jsonb_build_object('accion','Finalizar conteo','conteoId',v_id,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en,'estado',v_conteo->>'estado'),p_empresa_id,p_local_id,auth.uid()) on conflict(id) do nothing;
 return jsonb_build_object('ok',true,'replayed',false,'conteo',v_conteo,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en);
end;$function$;
revoke all on function public.pm12_cerrar_conteo(text,text,jsonb) from public, anon, authenticated, service_role;
grant EXECUTE on function public.pm12_cerrar_conteo(text,text,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.pm12_confirmar_ajuste_stock(p_operation_id text, p_empresa_id text, p_local_id text, p_intencion jsonb, p_plan jsonb, p_bases jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.pm12_confirmar_ajuste_stock(p_operation_id,p_empresa_id,p_local_id,p_intencion,p_plan,p_bases); $function$;
revoke all on function public.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb) from public, anon, authenticated, service_role;
grant EXECUTE on function public.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.registrar_movimiento_stock_espacio(p_operation_id text, p_tipo text, p_empresa_id text, p_local_id text, p_producto_id text, p_espacio_id text, p_delta numeric, p_linea_id text DEFAULT '0'::text, p_datos jsonb DEFAULT '{}'::jsonb, p_movimiento_original_id bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v public.stock_espacio_movimientos;
  s public.stock_espacio_saldo;
  v_payload jsonb;
begin
  if auth.uid() is null then
    raise exception 'stock_no_autorizado';
  end if;
  if p_tipo not in ('RECEPCION','SALIDA_MANUAL','INVENTARIO_PM12','VENTA','REVERSO') then
    raise exception 'tipo_movimiento_invalido';
  end if;
  if p_tipo = 'VENTA' then
    if not private.pm07_puede_vender() then raise exception 'stock_no_autorizado'; end if;
  elsif not private.pm07_puede_gestionar_stock() then
    raise exception 'stock_no_autorizado';
  end if;
  if not private.la_tiene_empresa(p_empresa_id)
     or not private.la_tiene_local(p_empresa_id, p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if p_operation_id is null or nullif(btrim(p_operation_id), '') is null then
    raise exception 'operation_id_requerido';
  end if;
  if p_delta = 0 then raise exception 'cantidad_invalida'; end if;
  if p_tipo = 'RECEPCION' and p_delta < 0 then raise exception 'sentido_invalido'; end if;
  if p_tipo in ('SALIDA_MANUAL','VENTA') and p_delta > 0 then raise exception 'sentido_invalido'; end if;
  if not exists (
    select 1 from public.local_espacios e
     where e.id = p_espacio_id
       and e.empresa_id = p_empresa_id
       and e.local_id = p_local_id
       and e.activo
  ) then
    raise exception 'espacio_no_disponible';
  end if;
  if not exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacio_no_activo';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(format('%s:%s:%s:%s',p_empresa_id,p_local_id,p_producto_id,p_espacio_id),0)
  );
  v_payload := jsonb_build_object(
    'tipo', p_tipo, 'empresa_id', p_empresa_id, 'local_id', p_local_id,
    'producto_id', p_producto_id, 'espacio_id', p_espacio_id,
    'delta', p_delta, 'linea_id', coalesce(p_linea_id,'0'),
    'datos', coalesce(p_datos,'{}'::jsonb),
    'movimiento_original_id', p_movimiento_original_id
  );
  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id
  )
  values(
    p_operation_id,p_tipo,p_empresa_id,p_local_id,p_producto_id,v_payload,auth.uid()
  )
  on conflict (operation_id) do nothing;
  if not exists (
    select 1 from public.stock_operaciones o
     where o.operation_id=p_operation_id
       and o.tipo=p_tipo
       and o.empresa_id=p_empresa_id
       and o.local_id=p_local_id
       and o.producto_id=p_producto_id
       and o.payload=v_payload
  ) then
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  )
  values(
    p_operation_id,v_payload,jsonb_build_object('espacio_id',p_espacio_id,'delta',p_delta)
  )
  on conflict (operation_id) do nothing;
  select * into v
    from public.stock_espacio_movimientos
   where operation_id = p_operation_id
     and linea_id = coalesce(nullif(btrim(p_linea_id),''),'0')
     and espacio_id = p_espacio_id
   for update;
  if found then
    if v.tipo = p_tipo and v.delta_cantidad = p_delta
       and v.datos = coalesce(p_datos,'{}'::jsonb)
       and v.movimiento_original_id is not distinct from p_movimiento_original_id then
      select * into s from public.stock_espacio_saldo
       where empresa_id=p_empresa_id and local_id=p_local_id
         and espacio_id=p_espacio_id and producto_id=p_producto_id;
      return jsonb_build_object('ok',true,'replayed',true,'movimiento',to_jsonb(v),'saldo',to_jsonb(s));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  s := private.stock_espacio_aplicar_delta(
    p_empresa_id,p_local_id,p_espacio_id,p_producto_id,p_delta
  );
  insert into public.stock_espacio_movimientos(
    operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,
    delta_cantidad,cantidad,movimiento_original_id,datos,actor_user_id
  )
  values(
    p_operation_id,coalesce(nullif(btrim(p_linea_id),''),'0'),p_tipo,
    p_empresa_id,p_local_id,p_producto_id,p_espacio_id,
    p_delta,abs(p_delta),p_movimiento_original_id,coalesce(p_datos,'{}'::jsonb),auth.uid()
  )
  returning * into v;
  return jsonb_build_object('ok',true,'replayed',false,'movimiento',to_jsonb(v),'saldo',to_jsonb(s));
end;
$function$;
revoke all on function public.registrar_movimiento_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb,bigint) from public, anon, authenticated, service_role;
grant EXECUTE on function public.registrar_movimiento_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb,bigint) to authenticated;
CREATE OR REPLACE FUNCTION public.registrar_venta_stock(p_operation_id text, p_empresa_id text, p_local_id text, p_producto_id text, p_cantidad numeric, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  s public.stock_ubicacion%rowtype;
  op public.stock_operaciones%rowtype;
  payload_norm jsonb;
  cant numeric;
  tomar_piso numeric;
  tomar_almacen numeric;
  mov public.movimientos_stock%rowtype;
  v_operation_id text;
begin
  if auth.uid() is null or not private.pm07_puede_vender() then raise exception 'stock_no_autorizado'; end if;
  if not private.la_tiene_empresa(p_empresa_id) or not private.la_tiene_local(p_empresa_id,p_local_id) then raise exception 'contexto_no_autorizado'; end if;

  v_operation_id := private.pm09_bloquear_operation_id_stock(p_operation_id);

  select * into s from public.stock_ubicacion
   where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id
   for update;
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
  tomar_piso:=least(s.piso,cant);
  tomar_almacen:=cant-tomar_piso;

  update public.stock_ubicacion
     set piso=piso-tomar_piso, almacen=almacen-tomar_almacen, updated_at=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id;

  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
  values(v_operation_id,'VENTA',p_empresa_id,p_local_id,p_producto_id,payload_norm,auth.uid());

  insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
  values(v_operation_id,'VENTA',p_empresa_id,p_local_id,p_producto_id,-tomar_almacen,-tomar_piso,-cant,cant,coalesce(p_datos,'{}'::jsonb),auth.uid())
  returning * into mov;

  return jsonb_build_object('ok',true,'replayed',false,'movimiento',to_jsonb(mov),'saldo',jsonb_build_object('almacen',s.almacen-tomar_almacen,'piso',s.piso-tomar_piso,'total',s.almacen+s.piso-cant));
end;
$function$;
revoke all on function public.registrar_venta_stock(text,text,text,text,numeric,jsonb) from public, anon, authenticated, service_role;
grant EXECUTE on function public.registrar_venta_stock(text,text,text,text,numeric,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.registrar_venta_stock_carrito(p_operation_id text, p_empresa_id text, p_local_id text, p_lineas jsonb, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  op public.stock_operaciones%rowtype;
  s public.stock_ubicacion%rowtype;
  rec record;
  cant numeric;
  tomar_piso numeric;
  tomar_almacen numeric;
  payload_norm jsonb;
  lineas_norm jsonb;
  lineas_datos_norm jsonb;
  movimientos_datos_norm jsonb;
  movimientos_json jsonb;
  saldos_json jsonb;
  v_operation_id text;
begin
  if auth.uid() is null or not private.pm07_puede_vender() then raise exception 'stock_no_autorizado'; end if;
  if not private.la_tiene_empresa(p_empresa_id) or not private.la_tiene_local(p_empresa_id,p_local_id) then raise exception 'contexto_no_autorizado'; end if;

  v_operation_id := private.pm09_bloquear_operation_id_stock(p_operation_id);

  if p_lineas is null or jsonb_typeof(p_lineas)<>'array' or jsonb_array_length(p_lineas)=0 then raise exception 'carrito_vacio'; end if;

  select jsonb_agg(jsonb_build_object('productoId',producto_id,'cantidad',cantidad) order by producto_id)
    into lineas_norm
    from (
      select btrim(coalesce(elem->>'productoId',elem->>'producto_id')) producto_id,
             sum(coalesce((elem->>'cantidad')::numeric,0))::numeric cantidad
      from jsonb_array_elements(p_lineas) elem
      where btrim(coalesce(elem->>'productoId',elem->>'producto_id',''))<>''
        and coalesce((elem->>'cantidad')::numeric,0)>0
      group by btrim(coalesce(elem->>'productoId',elem->>'producto_id'))
    ) q;
  if lineas_norm is null or jsonb_array_length(lineas_norm)=0 then raise exception 'carrito_vacio'; end if;

  payload_norm:=jsonb_build_object(
    'modo','CARRITO','empresaId',p_empresa_id,'localId',p_local_id,
    'lineas',lineas_norm,'datos',coalesce(p_datos,'{}'::jsonb)
  );

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'productoId', x->>'productoId',
               'datos', coalesce((
                 select elem
                   from jsonb_array_elements(p_lineas) elem
                  where coalesce(elem->>'productoId',elem->>'producto_id')=x->>'productoId'
                  limit 1
               ), '{}'::jsonb)
             )
             order by x->>'productoId'
           ),
           '[]'::jsonb
         )
    into lineas_datos_norm
    from jsonb_array_elements(lineas_norm) x;

  select * into op from public.stock_operaciones where operation_id=v_operation_id;
  if found then
    select coalesce(
             jsonb_agg(
               jsonb_build_object('productoId',m.producto_id,'datos',m.datos)
               order by m.producto_id
             ),
             '[]'::jsonb
           )
      into movimientos_datos_norm
      from public.movimientos_stock m
     where m.operation_id=v_operation_id
       and m.tipo='VENTA';

    if op.tipo='VENTA'
       and op.payload=payload_norm
       and movimientos_datos_norm=lineas_datos_norm then
      select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb)
        into movimientos_json
        from public.movimientos_stock m
       where m.operation_id=v_operation_id;
      return jsonb_build_object('ok',true,'replayed',true,'movimientos',movimientos_json);
    end if;
    raise exception 'operation_id_conflict';
  end if;

  for rec in
    select x->>'productoId' producto_id, (x->>'cantidad')::numeric cantidad
    from jsonb_array_elements(lineas_norm) x
    order by x->>'productoId'
  loop
    select * into s from public.stock_ubicacion
      where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id
      for update;
    if not found then raise exception 'stock_no_configurado:%',rec.producto_id; end if;
    if not s.local_operable then raise exception 'local_inactivo'; end if;
    cant:=private.pm07_validar_cantidad(rec.cantidad,s.fraccionable,s.precision_cantidad);
    if round(s.almacen+s.piso,6)<cant then raise exception 'stock_insuficiente:%',rec.producto_id; end if;
  end loop;

  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
  values(v_operation_id,'VENTA',p_empresa_id,p_local_id,'__CARRITO__',payload_norm,auth.uid());

  for rec in
    select x->>'productoId' producto_id, (x->>'cantidad')::numeric cantidad
    from jsonb_array_elements(lineas_norm) x
    order by x->>'productoId'
  loop
    select * into s from public.stock_ubicacion
      where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id
      for update;
    cant:=private.pm07_validar_cantidad(rec.cantidad,s.fraccionable,s.precision_cantidad);
    tomar_piso:=least(s.piso,cant);
    tomar_almacen:=cant-tomar_piso;
    update public.stock_ubicacion
       set piso=piso-tomar_piso, almacen=almacen-tomar_almacen, updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id;
    insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
    values(
      v_operation_id,'VENTA',p_empresa_id,p_local_id,rec.producto_id,
      -tomar_almacen,-tomar_piso,-cant,cant,
      coalesce((
        select elem
          from jsonb_array_elements(p_lineas) elem
         where coalesce(elem->>'productoId',elem->>'producto_id')=rec.producto_id
         limit 1
      ),'{}'::jsonb),
      auth.uid()
    );
  end loop;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb)
    into movimientos_json
    from public.movimientos_stock m
   where m.operation_id=v_operation_id;
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'productoId',s2.producto_id,'almacen',s2.almacen,'piso',s2.piso,
               'total',round(s2.almacen+s2.piso,6)
             ) order by s2.producto_id
           ),
           '[]'::jsonb
         )
    into saldos_json
    from public.stock_ubicacion s2
   where s2.empresa_id=p_empresa_id and s2.local_id=p_local_id
     and s2.producto_id in (
       select x->>'productoId' from jsonb_array_elements(lineas_norm) x
     );
  return jsonb_build_object(
    'ok',true,'replayed',false,'movimientos',movimientos_json,'saldos',saldos_json
  );
end;
$function$;
revoke all on function public.registrar_venta_stock_carrito(text,text,text,jsonb,jsonb) from public, anon, authenticated, service_role;
grant EXECUTE on function public.registrar_venta_stock_carrito(text,text,text,jsonb,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.revertir_operacion_stock_espacio(p_operation_id text, p_original_operation_id text, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  original public.stock_espacio_movimientos;
  reverse_row public.stock_espacio_movimientos;
  first_original public.stock_espacio_movimientos;
  v_count integer;
  v_existing integer;
  v_saldo public.stock_espacio_saldo;
  v_datos jsonb := coalesce(p_datos,'{}'::jsonb);
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then
    raise exception 'reverso_no_autorizado';
  end if;
  if p_operation_id is null or p_original_operation_id is null
     or p_operation_id = p_original_operation_id then
    raise exception 'operation_id_invalido';
  end if;
  select count(*) into v_count
    from public.stock_espacio_movimientos
   where operation_id=p_original_operation_id;
  if v_count=0 then raise exception 'movimiento_no_encontrado'; end if;
  select * into first_original
    from public.stock_espacio_movimientos
   where operation_id=p_original_operation_id
   order by id
   limit 1;
  if not coalesce(private.la_tiene_empresa(first_original.empresa_id),false)
     or not coalesce(private.la_tiene_local(first_original.empresa_id,first_original.local_id),false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if exists (
    select 1
      from public.movimientos_stock m
      join public.stock_operaciones o on o.operation_id=m.operation_id
     where m.operation_id=p_original_operation_id
       and o.empresa_id=first_original.empresa_id
       and o.local_id=first_original.local_id
  ) then
    raise exception 'reverso_requiere_ruta_coordinada';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',first_original.empresa_id,first_original.local_id,first_original.producto_id),0));
  select count(*) into v_existing
    from public.stock_espacio_movimientos
   where operation_id=p_operation_id and tipo='REVERSO';
  if v_existing > 0 then
    if not exists (
      select 1
        from public.stock_operaciones o
       where o.operation_id=p_operation_id
         and o.tipo='REVERSO'
         and o.empresa_id=first_original.empresa_id
         and o.local_id=first_original.local_id
         and o.producto_id=first_original.producto_id
         and o.ref_operation_id=p_original_operation_id
         and o.payload->>'original_operation_id'=p_original_operation_id
         and o.payload->'datos' is not distinct from
             jsonb_build_object('original_operation_id',p_original_operation_id,'datos',v_datos)->'datos'
    ) then
      raise exception 'operation_id_conflict';
    end if;
    if v_existing=v_count then
      return jsonb_build_object('ok',true,'replayed',true,'movimientos',(
        select jsonb_agg(to_jsonb(m) order by m.id)
          from public.stock_espacio_movimientos m where m.operation_id=p_operation_id
      ));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id
  )
  values(
    p_operation_id,'REVERSO',first_original.empresa_id,first_original.local_id,
    first_original.producto_id,
    jsonb_build_object(
      'original_operation_id',p_original_operation_id,
      'datos',v_datos
    ),
    auth.uid(),p_original_operation_id
  )
  on conflict (operation_id) do nothing;
  if not exists (
    select 1 from public.stock_operaciones o
     where o.operation_id=p_operation_id and o.tipo='REVERSO'
       and o.ref_operation_id=p_original_operation_id
  ) then
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  )
  values(
    p_operation_id,
    jsonb_build_object('original_operation_id',p_original_operation_id,'datos',v_datos),
    jsonb_build_object('original_operation_id',p_original_operation_id)
  )
  on conflict (operation_id) do nothing;
  for original in
    select * from public.stock_espacio_movimientos
     where operation_id=p_original_operation_id
     order by empresa_id,local_id,producto_id,espacio_id,id
  loop
    perform pg_advisory_xact_lock(
      hashtextextended(format('%s:%s:%s:%s',original.empresa_id,original.local_id,original.producto_id,original.espacio_id),0)
    );
    if exists (
      select 1 from public.stock_espacio_movimientos
       where tipo='REVERSO' and movimiento_original_id=original.id
    ) then
      raise exception 'movimiento_ya_revertido';
    end if;
    v_saldo := private.stock_espacio_aplicar_delta(
      original.empresa_id,original.local_id,original.espacio_id,original.producto_id,-original.delta_cantidad
    );
    insert into public.stock_espacio_movimientos(
      operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,
      delta_cantidad,cantidad,movimiento_original_id,datos,actor_user_id
    )
    values(
      p_operation_id,'reversa:'||original.linea_id,'REVERSO',
      original.empresa_id,original.local_id,original.producto_id,original.espacio_id,
      -original.delta_cantidad,original.cantidad,original.id,v_datos,auth.uid()
    )
    returning * into reverse_row;
  end loop;
  return jsonb_build_object('ok',true,'replayed',false,'movimientos',(
    select jsonb_agg(to_jsonb(m) order by m.id)
      from public.stock_espacio_movimientos m where m.operation_id=p_operation_id
  ));
end;
$function$;
revoke all on function public.revertir_operacion_stock_espacio(text,text,jsonb) from public, anon, authenticated, service_role;
grant EXECUTE on function public.revertir_operacion_stock_espacio(text,text,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.revertir_venta_stock(p_operation_id text, p_venta_operation_id text, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_operation_id text; original_op public.stock_operaciones%rowtype; original public.movimientos_stock%rowtype; op public.stock_operaciones%rowtype; mov public.movimientos_stock%rowtype; payload_norm jsonb; datos_reverso jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then raise exception 'reverso_no_autorizado'; end if;
  v_operation_id := private.pm09_bloquear_operation_id_stock(p_operation_id);
  select * into original_op from public.stock_operaciones where operation_id=p_venta_operation_id and tipo='VENTA' for update;
  if not found then raise exception 'venta_stock_no_encontrada'; end if;
  if not private.la_tiene_local(original_op.empresa_id,original_op.local_id) then raise exception 'contexto_no_autorizado'; end if;
  if original_op.producto_id='__CARRITO__' then raise exception 'reverso_carrito_requiere_rpc_carrito'; end if;
  select * into original from public.movimientos_stock where operation_id=p_venta_operation_id and tipo='VENTA' for update;
  if not found then raise exception 'venta_stock_no_encontrada'; end if;
  if (select count(*) from public.movimientos_stock where operation_id=p_venta_operation_id and tipo='VENTA') <> 1 then raise exception 'reverso_carrito_requiere_rpc_carrito'; end if;
  if original.empresa_id<>original_op.empresa_id or original.local_id<>original_op.local_id or original.producto_id<>original_op.producto_id then raise exception 'venta_stock_inconsistente'; end if;
  payload_norm := jsonb_build_object('ventaOperationId',p_venta_operation_id,'motivo',coalesce(p_motivo,''),'modo','INDIVIDUAL');
  select * into op from public.stock_operaciones where operation_id=v_operation_id;
  if found then
    if op.tipo='REVERSO' and op.payload=payload_norm and op.ref_operation_id=p_venta_operation_id then
      select * into mov from public.movimientos_stock where operation_id=v_operation_id and tipo='REVERSO' limit 1;
      if not found then raise exception 'reverso_incompleto'; end if;
      return jsonb_build_object('ok',true,'replayed',true,'movimiento',to_jsonb(mov));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  if exists(select 1 from public.stock_operaciones where tipo='REVERSO' and ref_operation_id=p_venta_operation_id) then raise exception 'venta_stock_ya_revertida'; end if;
  if exists(select 1 from public.devoluciones_venta where venta_operation_id=p_venta_operation_id) then raise exception 'venta_con_devoluciones'; end if;
  perform 1 from public.stock_ubicacion where empresa_id=original.empresa_id and local_id=original.local_id and producto_id=original.producto_id for update;
  if not found then raise exception 'stock_no_configurado'; end if;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id) values (v_operation_id,'REVERSO',original.empresa_id,original.local_id,original.producto_id,payload_norm,auth.uid(),p_venta_operation_id);
  update public.stock_ubicacion set almacen=almacen-original.delta_almacen,piso=piso-original.delta_piso,updated_at=now() where empresa_id=original.empresa_id and local_id=original.local_id and producto_id=original.producto_id;
  datos_reverso := coalesce(original.datos,'{}'::jsonb) || jsonb_build_object('motivo',coalesce(p_motivo,''),'anulaVentaId',p_venta_operation_id,'ventaId',p_venta_operation_id);
  if coalesce(original.datos->>'ingresoUnitario','') ~ '^-?[0-9]+([.][0-9]+)?$' then datos_reverso := datos_reverso || jsonb_build_object('ingresoUnitario',-abs((original.datos->>'ingresoUnitario')::numeric)); end if;
  insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,movimiento_original_id,datos,actor_user_id) values (v_operation_id,'REVERSO',original.empresa_id,original.local_id,original.producto_id,-original.delta_almacen,-original.delta_piso,-original.delta_total,original.cantidad,original.id,datos_reverso,auth.uid()) returning * into mov;
  return jsonb_build_object('ok',true,'replayed',false,'movimiento',to_jsonb(mov),'localId',original.local_id);
end;
$function$;
revoke all on function public.revertir_venta_stock(text,text,text) from public, anon, authenticated, service_role;
grant EXECUTE on function public.revertir_venta_stock(text,text,text) to authenticated;
CREATE OR REPLACE FUNCTION public.revertir_venta_stock_carrito(p_operation_id text, p_venta_operation_id text, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  original_op public.stock_operaciones%rowtype; op public.stock_operaciones%rowtype; rec record;
  payload_norm jsonb; movimientos_json jsonb; datos_reverso jsonb; v_operation_id text;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then raise exception 'reverso_no_autorizado'; end if;
  v_operation_id:=private.pm09_bloquear_operation_id_stock(p_operation_id);
  select * into original_op from public.stock_operaciones where operation_id=p_venta_operation_id and tipo='VENTA' for update;
  if not found then raise exception 'venta_stock_no_encontrada'; end if;
  if not private.la_tiene_local(original_op.empresa_id,original_op.local_id) then raise exception 'contexto_no_autorizado'; end if;
  payload_norm:=jsonb_build_object('ventaOperationId',p_venta_operation_id,'motivo',coalesce(p_motivo,''),'modo','CARRITO');
  select * into op from public.stock_operaciones where operation_id=v_operation_id;
  if found then
    if op.tipo='REVERSO' and op.payload=payload_norm then
      select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into movimientos_json from public.movimientos_stock m where m.operation_id=v_operation_id;
      return jsonb_build_object('ok',true,'replayed',true,'movimientos',movimientos_json,'lineasAnuladas',jsonb_array_length(movimientos_json));
    end if; raise exception 'operation_id_conflict';
  end if;
  if exists(select 1 from public.stock_operaciones where tipo='REVERSO' and ref_operation_id=p_venta_operation_id) then raise exception 'venta_stock_ya_revertida'; end if;
  if exists(select 1 from public.devoluciones_venta where venta_operation_id=p_venta_operation_id) then raise exception 'venta_con_devoluciones'; end if;
  for rec in select distinct m.producto_id from public.movimientos_stock m where m.operation_id=p_venta_operation_id and m.tipo='VENTA' order by m.producto_id loop
    perform 1 from public.stock_ubicacion s where s.empresa_id=original_op.empresa_id and s.local_id=original_op.local_id and s.producto_id=rec.producto_id for update;
    if not found then raise exception 'stock_no_configurado:%',rec.producto_id; end if;
  end loop;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id)
  values(v_operation_id,'REVERSO',original_op.empresa_id,original_op.local_id,'__CARRITO__',payload_norm,auth.uid(),p_venta_operation_id);
  for rec in select m.* from public.movimientos_stock m where m.operation_id=p_venta_operation_id and m.tipo='VENTA' order by m.id loop
    if exists(select 1 from public.movimientos_stock where tipo='REVERSO' and movimiento_original_id=rec.id) then raise exception 'venta_stock_ya_revertida'; end if;
    update public.stock_ubicacion set almacen=almacen-rec.delta_almacen,piso=piso-rec.delta_piso,updated_at=now() where empresa_id=rec.empresa_id and local_id=rec.local_id and producto_id=rec.producto_id;
    datos_reverso:=coalesce(rec.datos,'{}'::jsonb)||jsonb_build_object('motivo',coalesce(p_motivo,''),'anulaVentaId',p_venta_operation_id,'ventaId',p_venta_operation_id);
    if rec.datos ? 'ingresoUnitario' and nullif(rec.datos->>'ingresoUnitario','') is not null then datos_reverso:=datos_reverso||jsonb_build_object('ingresoUnitario',-abs((rec.datos->>'ingresoUnitario')::numeric)); end if;
    insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,movimiento_original_id,datos,actor_user_id)
    values(v_operation_id,'REVERSO',rec.empresa_id,rec.local_id,rec.producto_id,-rec.delta_almacen,-rec.delta_piso,-rec.delta_total,rec.cantidad,rec.id,datos_reverso,auth.uid());
  end loop;
  select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into movimientos_json from public.movimientos_stock m where m.operation_id=v_operation_id;
  return jsonb_build_object('ok',true,'replayed',false,'movimientos',movimientos_json,'lineasAnuladas',jsonb_array_length(movimientos_json),'localId',original_op.local_id);
end;
$function$;
revoke all on function public.revertir_venta_stock_carrito(text,text,text) from public, anon, authenticated, service_role;
grant EXECUTE on function public.revertir_venta_stock_carrito(text,text,text) to authenticated;
CREATE OR REPLACE FUNCTION public.trasladar_stock_espacio(p_operation_id text, p_empresa_id text, p_local_id text, p_producto_id text, p_espacio_origen_id text, p_espacio_destino_id text, p_cantidad numeric, p_linea_id text DEFAULT '0'::text, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_origen public.stock_espacio_movimientos;
  v_destino public.stock_espacio_movimientos;
  s_origen public.stock_espacio_saldo;
  s_destino public.stock_espacio_saldo;
  v_linea text := coalesce(nullif(btrim(p_linea_id),''),'0');
  v_payload jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then
    raise exception 'traslado_no_autorizado';
  end if;
  if not private.la_tiene_local(p_empresa_id,p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if p_espacio_origen_id = p_espacio_destino_id or p_cantidad <= 0 then
    raise exception 'traslado_invalido';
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
  v_payload := jsonb_build_object(
    'empresa_id',p_empresa_id,'local_id',p_local_id,'producto_id',p_producto_id,
    'espacio_origen_id',p_espacio_origen_id,'espacio_destino_id',p_espacio_destino_id,
    'cantidad',p_cantidad,'linea_id',v_linea,'datos',coalesce(p_datos,'{}'::jsonb)
  );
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
    jsonb_build_object('origen',p_espacio_origen_id,'destino',p_espacio_destino_id)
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
      return jsonb_build_object('ok',true,'replayed',true,'origen',to_jsonb(v_origen),'destino',to_jsonb(v_destino),'saldo_origen',to_jsonb(s_origen),'saldo_destino',to_jsonb(s_destino));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  select * into s_origen from public.stock_espacio_saldo
   where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=p_espacio_origen_id and producto_id=p_producto_id
   for update;
  if not found or s_origen.cantidad < p_cantidad then
    raise exception 'stock_insuficiente_espacio';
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
    operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,datos,actor_user_id
  )
  values(
    p_operation_id,'origen:'||v_linea,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,p_espacio_origen_id,-p_cantidad,p_cantidad,coalesce(p_datos,'{}'::jsonb),auth.uid()
  )
  returning * into v_origen;
  insert into public.stock_espacio_movimientos(
    operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,datos,actor_user_id
  )
  values(
    p_operation_id,'destino:'||v_linea,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,p_espacio_destino_id,p_cantidad,p_cantidad,coalesce(p_datos,'{}'::jsonb),auth.uid()
  )
  returning * into v_destino;
  return jsonb_build_object('ok',true,'replayed',false,'origen',to_jsonb(v_origen),'destino',to_jsonb(v_destino),'saldo_origen',to_jsonb(s_origen),'saldo_destino',to_jsonb(s_destino));
end;
$function$;
revoke all on function public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb) from public, anon, authenticated, service_role;
grant EXECUTE on function public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb) to authenticated;
drop table public.stock_espacio_cubeta_compatibilidad;
comment on table private.pm13_p05_acciones_catalogo is null;
delete from private.pm13_p05_acciones_catalogo where clave in ('PM12_CIERRES_CONSULTAR','PM12_ESPACIOS_CONSULTAR','PM12_ESPACIOS_CREAR','PM12_ESPACIOS_DESACTIVAR','PM12_ESPACIOS_EDITAR','PM12_ESPACIOS_ELIMINAR','PM12_ESPACIOS_REACTIVAR','PM12_STOCK_AJUSTAR','PM12_STOCK_CANCELAR','PM12_STOCK_CONSULTAR','PM12_STOCK_CONTEO_CERRAR','PM12_STOCK_CONTEO_CREAR','PM12_STOCK_DIFERENCIA_APROBAR','PM12_STOCK_REVERTIR','PM12_STOCK_TRASPASAR','PM12_STOCK_TRASPASO_CANCELAR','PM12_STOCK_TRASPASO_CONFIRMAR');

commit;
