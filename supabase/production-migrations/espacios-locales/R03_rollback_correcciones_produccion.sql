-- Espacios por local · ROLLBACK del tramo T03 (solo antes de activar ningún local)
-- GENERADO desde el ensayo en la copia local de producción: deja la base exactamente
-- como estaba antes del tramo. Se niega si existe cualquier dato espacial.
begin;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

do $guard$
declare r text; n bigint;
begin
  if to_regclass('public.local_espacios') is not null then execute 'select count(*) from public.local_espacios' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T03_HAY_DATOS:public.local_espacios=%', n; end if; end if;
  if to_regclass('public.local_plantas') is not null then execute 'select count(*) from public.local_plantas' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T03_HAY_DATOS:public.local_plantas=%', n; end if; end if;
  if to_regclass('public.stock_espacio_activacion') is not null then execute 'select count(*) from public.stock_espacio_activacion' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T03_HAY_DATOS:public.stock_espacio_activacion=%', n; end if; end if;
  if to_regclass('public.stock_espacio_cubeta_compatibilidad') is not null then execute 'select count(*) from public.stock_espacio_cubeta_compatibilidad' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T03_HAY_DATOS:public.stock_espacio_cubeta_compatibilidad=%', n; end if; end if;
  if to_regclass('public.stock_espacio_movimientos') is not null then execute 'select count(*) from public.stock_espacio_movimientos' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T03_HAY_DATOS:public.stock_espacio_movimientos=%', n; end if; end if;
  if to_regclass('public.stock_espacio_operacion_detalle') is not null then execute 'select count(*) from public.stock_espacio_operacion_detalle' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T03_HAY_DATOS:public.stock_espacio_operacion_detalle=%', n; end if; end if;
  if to_regclass('public.stock_espacio_saldo') is not null then execute 'select count(*) from public.stock_espacio_saldo' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T03_HAY_DATOS:public.stock_espacio_saldo=%', n; end if; end if;
  if to_regclass('public.stock_producto_espacios') is not null then execute 'select count(*) from public.stock_producto_espacios' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T03_HAY_DATOS:public.stock_producto_espacios=%', n; end if; end if;
  foreach r in array array['private.pm12_marcar_planta_usada()','public.eliminar_planta_local(text)']::text[] loop
    if to_regclass(r) is null and to_regprocedure(r) is null then raise exception 'ESPACIOS_ROLLBACK_T03_TRAMO_NO_INSTALADO:%', r; end if;
  end loop;
end $guard$;

drop trigger if exists pm12_marcar_planta_usada on public.local_espacios;
drop function private.pm12_marcar_planta_usada();
drop function public.eliminar_planta_local(text);
CREATE OR REPLACE FUNCTION private.pm12_rechazar_aplicacion_conteo_cancelado()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth', 'private', 'pg_temp'
AS $function$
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
$function$;
revoke all on function private.pm12_rechazar_aplicacion_conteo_cancelado() from public, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION private.pm12_registrar_venta_espacial(p_operation_id text, p_empresa_id text, p_local_id text, p_producto_id text, p_cantidad numeric, p_legacy_piso numeric, p_legacy_almacen numeric, p_movimiento_stock_id bigint, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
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
$function$;
revoke all on function private.pm12_registrar_venta_espacial(text,text,text,text,numeric,numeric,numeric,bigint,jsonb) from public, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.abc_consultar_estado_stock_cierre(p_empresa_id text, p_local_id text, p_session_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_estado text;
  v_conteos integer;
  v_aplicaciones integer;
  v_incompletas integer;
  v_result jsonb;
begin
  if auth.uid() is null
     or not private.la_tiene_empresa(p_empresa_id)
     or not private.la_tiene_local(p_empresa_id,p_local_id)
     or not (
       coalesce(private.pm07_puede_gestionar_stock(),false)
       or coalesce(private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR'),false)
     ) then
    raise exception 'stock_cierre_no_autorizado';
  end if;

  select a.estado into v_estado
    from public.stock_espacio_activacion a
   where a.empresa_id=p_empresa_id and a.local_id=p_local_id;

  select count(*)::integer into v_conteos
    from public.pm12_conteo_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id;

  select count(*)::integer into v_aplicaciones
    from public.stock_operaciones o
   where o.empresa_id=p_empresa_id and o.local_id=p_local_id
     and o.tipo='INVENTARIO_PM12';

  select count(*)::integer into v_incompletas
    from public.stock_espacio_operacion_detalle d
    join public.stock_operaciones o on o.operation_id=d.operation_id
   where o.empresa_id=p_empresa_id and o.local_id=p_local_id
     and (d.resultado_confirmado is null or d.resultado_confirmado='{}'::jsonb);

  select jsonb_build_object(
    'modelo','STOCK_CIERRE_DIAGNOSTICO_V1',
    'consultadoEn',now(),
    'empresaId',p_empresa_id,
    'localId',p_local_id,
    'sessionId',p_session_id,
    'alcance',case when p_session_id is null then 'LOCAL' else 'SESION_SIN_ATRIBUCION_COMPLETA' end,
    'activacion',coalesce(v_estado,'PREPARADO'),
    'conteosCerrados',v_conteos,
    'ajustesInventario',v_aplicaciones,
    'operacionesEspacialesIncompletas',v_incompletas,
    'discrepancias',coalesce((
      select jsonb_agg(jsonb_build_object(
        'productoId',q.producto_id,
        'stockHeredado',round(q.stock_heredado,6),
        'stockEspacial',round(q.stock_espacial,6),
        'diferencia',round(q.stock_espacial-q.stock_heredado,6),
        'alcance','LOCAL'
      ) order by q.producto_id)
      from (
        select s.producto_id,
               sum(s.cantidad)::numeric stock_espacial,
               max(u.almacen+u.piso)::numeric stock_heredado
          from public.stock_espacio_saldo s
          join public.stock_ubicacion u
            on u.empresa_id=s.empresa_id and u.local_id=s.local_id and u.producto_id=s.producto_id
         where s.empresa_id=p_empresa_id and s.local_id=p_local_id
         group by s.producto_id
        having round(sum(s.cantidad),6)<>round(max(u.almacen+u.piso),6)
      ) q
    ),'[]'::jsonb),
    'movimientosSinProyeccion',coalesce((
      select count(*)::integer from public.stock_espacio_movimientos m
       where m.empresa_id=p_empresa_id and m.local_id=p_local_id
         and m.tipo in ('VENTA','RECEPCION','SALIDA_MANUAL','INVENTARIO_PM12','TRASLADO_INTERNO')
         and m.movimiento_stock_id is null
    ),0),
    'advertencia','El diagnóstico es informativo y no modifica caja ni existencias.'
  ) into v_result;
  return v_result;
end;
$function$;
revoke all on function public.abc_consultar_estado_stock_cierre(text,text,uuid) from public, anon, authenticated, service_role;
grant EXECUTE on function public.abc_consultar_estado_stock_cierre(text,text,uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.crear_planta_local(p_id text, p_empresa_id text, p_local_id text, p_nombre text, p_orden integer DEFAULT 0, p_descripcion text DEFAULT ''::text)
 RETURNS public.local_plantas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare v public.local_plantas;
begin
  if not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_ESPACIOS_CREAR','CREAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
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
declare v public.local_espacios;
begin
  select * into v from public.local_espacios where id=p_id for update;
  if not found then raise exception 'espacio_no_encontrado'; end if;
  if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_ELIMINAR','ANULAR_ELIMINAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
  if exists(select 1 from public.stock_espacio_saldo s where s.empresa_id=v.empresa_id and s.local_id=v.local_id and s.espacio_id=v.id and s.cantidad<>0) then raise exception 'espacio_con_stock'; end if;
  delete from public.local_espacios where id=v.id;
  return true;
end;
$function$;
revoke all on function public.eliminar_espacio_local(text) from public, anon, authenticated, service_role;
grant EXECUTE on function public.eliminar_espacio_local(text) to authenticated;
CREATE OR REPLACE FUNCTION public.pm12_cerrar_conteo(p_empresa_id text, p_local_id text, p_conteo jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_id text;
  v_responsable_id text;
  v_responsable_nombre text;
  v_responsable_coincidencias integer;
  v_cerrado_en timestamptz;
  v_empleado public.empleados%rowtype;
  v_existente public.pm12_conteo_cierres%rowtype;
  v_conteo jsonb;
  v_cierre jsonb;
  v_responsables jsonb;
  v_audit_id text;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) or not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_CONTEO_CERRAR','EDITAR','LOCAL') then raise exception 'cierre_no_autorizado'; end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos' or not coalesce(private.la_tiene_empresa(p_empresa_id),false) or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then raise exception 'contexto_no_autorizado'; end if;
  if jsonb_typeof(p_conteo) is distinct from 'object' then raise exception 'conteo_invalido'; end if;
  v_id:=nullif(btrim(p_conteo->>'id'),'');
  if v_id is null or p_conteo->>'empresaId' is distinct from p_empresa_id or p_conteo->>'localId' is distinct from p_local_id or coalesce((p_conteo->>'completado')::boolean,false) is not true or coalesce(p_conteo->>'estado','') not in ('COMPLETADO','PARCIAL') then raise exception 'conteo_invalido'; end if;
  v_responsable_id:=coalesce(nullif(btrim(p_conteo->'cierre'->>'responsableId'),''),nullif(btrim(p_conteo->'responsables'->>'contadoPorId'),''));
  v_responsable_nombre:=coalesce(nullif(btrim(p_conteo->'cierre'->>'responsableNombre'),''),nullif(btrim(p_conteo->'cierre'->>'actorNombre'),''),nullif(btrim(p_conteo->'responsables'->>'contadoPor'),''));
  if v_responsable_id is null and v_responsable_nombre is null then raise exception 'responsable_obligatorio'; end if;
  if v_responsable_id is null then
    select count(*) into v_responsable_coincidencias
      from public.empleados
     where empresa_id=p_empresa_id and local_id=p_local_id and estado='activo'
       and lower(btrim(nombre))=lower(btrim(v_responsable_nombre));
    if v_responsable_coincidencias <> 1 then raise exception 'responsable_no_valido'; end if;
    select id into v_responsable_id
      from public.empleados
     where empresa_id=p_empresa_id and local_id=p_local_id and estado='activo'
       and lower(btrim(nombre))=lower(btrim(v_responsable_nombre));
  end if;
  select * into v_empleado from public.empleados where id=v_responsable_id and empresa_id=p_empresa_id and local_id=p_local_id and estado='activo' for share;
  if not found then raise exception 'responsable_no_valido'; end if;
  v_responsable_nombre:=coalesce(v_responsable_nombre,v_empleado.nombre);
  if v_responsable_nombre is distinct from v_empleado.nombre then raise exception 'responsable_no_valido'; end if;

  perform private.pm12_bloquear_conteo_documental(p_empresa_id,p_local_id,v_id);
  select * into v_existente from public.pm12_conteo_cierres where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=v_id for update;
  v_cerrado_en:=coalesce(nullif(p_conteo->>'cerradoEn','')::timestamptz,v_existente.cerrado_en,now());
  v_responsables:=coalesce(p_conteo->'responsables','{}'::jsonb)||jsonb_build_object('contadoPorId',v_empleado.id,'contadoPor',v_empleado.nombre);
  v_cierre:=coalesce(p_conteo->'cierre','{}'::jsonb)||jsonb_build_object('actorId',v_empleado.id,'actorNombre',v_empleado.nombre,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en);
  v_conteo:=p_conteo||jsonb_build_object('empresaId',p_empresa_id,'localId',p_local_id,'completado',true,'cerradoEn',v_cerrado_en,'responsables',v_responsables,'cierre',v_cierre);
  if found then
    if v_existente.conteo is distinct from v_conteo then raise exception 'operation_id_conflict'; end if;
    return jsonb_build_object('ok',true,'replayed',true,'conteo',v_existente.conteo,'responsableId',v_existente.responsable_id,'responsableNombre',v_existente.responsable_nombre,'cerradoEn',v_existente.cerrado_en);
  end if;
  insert into public.pm12_conteo_cierres(empresa_id,local_id,conteo_id,conteo,responsable_id,responsable_nombre,actor_user_id,cerrado_en)
  values(p_empresa_id,p_local_id,v_id,v_conteo,v_empleado.id,v_empleado.nombre,auth.uid(),v_cerrado_en);
  v_audit_id:='pm12-cierre-conteo:'||p_empresa_id||':'||p_local_id||':'||v_id;
  insert into public.auditoria_registro(id,fecha,datos,empresa_id,local_id,actor_user_id)
  values(v_audit_id,current_date,jsonb_build_object('accion','Finalizar conteo','conteoId',v_id,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en,'estado',v_conteo->>'estado'),p_empresa_id,p_local_id,auth.uid()) on conflict(id) do nothing;
  return jsonb_build_object('ok',true,'replayed',false,'conteo',v_conteo,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en);
end;
$function$;
revoke all on function public.pm12_cerrar_conteo(text,text,jsonb) from public, anon, authenticated, service_role;
grant EXECUTE on function public.pm12_cerrar_conteo(text,text,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.pm12_confirmar_ajuste_stock(p_operation_id text, p_empresa_id text, p_local_id text, p_intencion jsonb, p_plan jsonb, p_bases jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
begin
  if exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id
       and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacial_requiere_conteo_por_espacio';
  end if;
  return private.pm12_confirmar_ajuste_stock(
    p_operation_id,p_empresa_id,p_local_id,p_intencion,p_plan,p_bases
  );
end;
$function$;
revoke all on function public.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb) from public, anon, authenticated, service_role;
grant EXECUTE on function public.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.revertir_venta_stock(p_operation_id text, p_venta_operation_id text, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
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
revoke all on function public.revertir_venta_stock(text,text,text) from public, anon, authenticated, service_role;
grant EXECUTE on function public.revertir_venta_stock(text,text,text) to authenticated;
CREATE OR REPLACE FUNCTION public.trasladar_stock_espacio(p_operation_id text, p_empresa_id text, p_local_id text, p_producto_id text, p_espacio_origen_id text, p_espacio_destino_id text, p_cantidad numeric, p_linea_id text DEFAULT '0'::text, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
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
  return jsonb_build_object('ok',true,'replayed',false,'origen',to_jsonb(v_origen),'destino',to_jsonb(v_destino),'saldo_origen',to_jsonb(s_origen),'saldo_destino',to_jsonb(s_destino), 'proyeccion',jsonb_build_object('delta_almacen',v_delta_almacen,'delta_piso',v_delta_piso,'movimiento_stock_id',nullif(movimiento_legacy.id,0)));
end;
$function$;
revoke all on function public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb) from public, anon, authenticated, service_role;
grant EXECUTE on function public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb) to authenticated;
alter table public.local_plantas drop column tuvo_espacios;

commit;
