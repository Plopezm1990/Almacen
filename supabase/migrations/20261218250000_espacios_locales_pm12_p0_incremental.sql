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
        when replace(btrim(i->>'conteo'),',','.') ~ '^-?[0-9]+([.][0-9]+)?$' then to_jsonb((replace(btrim(i->>'conteo'),',','.'))::numeric)
        else to_jsonb(i->>'conteo')
      end,
      'cantidadBase',case
        when nullif(btrim(i->>'cantidadBase'),'') is null then null
        when replace(btrim(i->>'cantidadBase'),',','.') ~ '^-?[0-9]+([.][0-9]+)?$' then to_jsonb((replace(btrim(i->>'cantidadBase'),',','.'))::numeric)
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
drop trigger if exists pm12_rechazar_aplicacion_conteo_cancelado on public.stock_operaciones;
create trigger pm12_rechazar_aplicacion_conteo_cancelado
before insert on public.stock_operaciones
for each row execute function private.pm12_rechazar_aplicacion_conteo_cancelado();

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

-- Reinstala la confirmación espacial con sus bloqueos y proyección documental.
create or replace function public.pm12_confirmar_ajuste_stock_espacios(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_intencion jsonb,
  p_bases jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  op public.stock_operaciones%rowtype;
  saldo public.stock_espacio_saldo%rowtype;
  ubicacion public.stock_ubicacion%rowtype;
  base jsonb;
  intent jsonb;
  plan jsonb := '[]'::jsonb;
  records jsonb := '[]'::jsonb;
  result jsonb;
  v_operation_id text;
  v_espacio_id text;
  v_producto_id text;
  v_cubeta text;
  v_cubetas integer;
  v_conteo numeric;
  v_delta numeric;
  v_delta_almacen numeric;
  v_delta_piso numeric;
  v_ajustados integer := 0;
  v_legacy_id bigint;
  v_revision text;
begin
  if auth.uid() is null or not coalesce(private.pm07_puede_gestionar_stock(),false) then
    raise exception 'ajuste_no_autorizado';
  end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos'
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false)
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if not exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacio_no_activo';
  end if;
  if jsonb_typeof(p_intencion) is distinct from 'object'
     or nullif(p_intencion->>'id','') is null
     or nullif(p_intencion->>'cerradoEn','') is null
     or p_intencion->>'empresaId' is distinct from p_empresa_id
     or p_intencion->>'localId' is distinct from p_local_id
     or coalesce(p_intencion->>'modeloStock','') <> 'ESPACIOS'
     or coalesce(p_intencion->>'estado','') not in ('PARCIAL','COMPLETADO')
     or jsonb_typeof(p_intencion->'espaciosIds') is distinct from 'array'
     or jsonb_array_length(p_intencion->'espaciosIds') = 0 then
    raise exception 'conteo_espacial_no_ajustable';
  end if;
  if p_intencion->>'estado'='PARCIAL' and nullif(btrim(p_intencion->>'motivoParcial'),'') is null then
    raise exception 'motivo_parcial_obligatorio';
  end if;
  if jsonb_typeof(p_bases) is distinct from 'array' or jsonb_array_length(p_bases)=0 then
    raise exception 'bases_espaciales_invalidas';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_bases) b
     where not exists (
       select 1 from jsonb_array_elements_text(p_intencion->'espaciosIds') s
        where s = b->>'espacioId'
     )
  ) then
    raise exception 'espacio_fuera_de_intencion';
  end if;

  v_operation_id := 'pm12-ajuste-conteo:'||(p_intencion->>'id')||':'||(p_intencion->>'cerradoEn');
  if p_operation_id is distinct from v_operation_id then
    raise exception 'operation_id_conflict';
  end if;
  perform private.pm08_bloquear_operation_id('pm12-conteo:'||p_empresa_id||':'||p_local_id||':'||(p_intencion->>'id'));
  perform private.pm09_bloquear_operation_id_stock(p_operation_id);
  intent := p_intencion - 'ajustesAplicados' - 'ajustesAplicadosEn' - 'ajustesOperationId';

  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo <> 'INVENTARIO_PM12' or op.empresa_id <> p_empresa_id or op.local_id <> p_local_id
       or op.payload->'intencion' is distinct from intent then
      raise exception 'operation_id_conflict';
    end if;
    if op.payload->'resultado' is null then raise exception 'replay_parcial_inconsistente'; end if;
    return op.payload->'resultado'||jsonb_build_object('replayed',true);
  end if;
  if exists (
    select 1 from public.stock_operaciones
     where tipo='INVENTARIO_PM12' and empresa_id=p_empresa_id and local_id=p_local_id
       and payload->'intencion'->>'id'=intent->>'id'
  ) then raise exception 'conteo_ya_procesado'; end if;

  if (select count(*) from jsonb_array_elements(p_bases) b where nullif(b->>'productoId','') is null or nullif(b->>'espacioId','') is null) > 0 then
    raise exception 'base_espacial_incompleta';
  end if;
  if (select count(*) <> count(distinct (b->>'productoId')||':'||(b->>'espacioId')) from jsonb_array_elements(p_bases) b) then
    raise exception 'identidad_espacial_duplicada';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_bases) b
     where not exists (
       select 1 from jsonb_array_elements(coalesce(p_intencion->'items','[]'::jsonb)) i
        where i->>'productoId'=b->>'productoId'
          and i->>'espacioId'=b->>'espacioId'
          and private.pm12_normalizar_intencion_conteo(jsonb_build_object('items',jsonb_build_array(i)))->'items'
              = private.pm12_normalizar_intencion_conteo(jsonb_build_object('items',jsonb_build_array(b)))->'items'
     )
  ) then raise exception 'base_fuera_del_conteo'; end if;
  if exists (
    select 1
      from jsonb_array_elements(coalesce(p_intencion->'items','[]'::jsonb)) i
     where nullif(btrim(i->>'conteo'),'') is not null
       and replace(btrim(i->>'conteo'),',','.') !~ '^-?[0-9]+([.][0-9]+)?$'
  ) then
    raise exception 'cantidad_contada_invalida';
  end if;
  if private.pm12_normalizar_intencion_conteo(jsonb_build_object(
       'items',coalesce((
         select jsonb_agg(i order by i->>'productoId',i->>'espacioId')
           from jsonb_array_elements(coalesce(p_intencion->'items','[]'::jsonb)) i
          where nullif(btrim(i->>'conteo'),'') is not null
       ),'[]'::jsonb)
     ))->'items'
     is distinct from
     private.pm12_normalizar_intencion_conteo(jsonb_build_object('items',p_bases))->'items' then
    raise exception 'cobertura_invalida';
  end if;

  for v_producto_id in
    select distinct x->>'productoId' from jsonb_array_elements(p_bases) x order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,v_producto_id),0));
  end loop;

  for base in select value from jsonb_array_elements(p_bases) order by value->>'productoId', value->>'espacioId' loop
    v_producto_id := base->>'productoId';
    v_espacio_id := base->>'espacioId';
    if not exists (
      select 1 from public.local_espacios e
       where e.empresa_id=p_empresa_id and e.local_id=p_local_id and e.id=v_espacio_id and e.activo
    ) then raise exception 'espacio_no_disponible'; end if;
    if not exists (
      select 1 from public.stock_producto_espacios pe
       where pe.empresa_id=p_empresa_id and pe.local_id=p_local_id
         and pe.producto_id=v_producto_id and pe.espacio_id=v_espacio_id and pe.activo
    ) then raise exception 'producto_espacio_no_configurado'; end if;
    select count(*), max(c.cubeta) into v_cubetas,v_cubeta
      from public.stock_espacio_cubeta_compatibilidad c
     where c.empresa_id=p_empresa_id and c.local_id=p_local_id
       and c.espacio_id=v_espacio_id and c.activo and c.cubeta in ('ALMACEN','VENTA');
    if v_cubetas <> 1 then raise exception 'espacio_proyeccion_ambigua'; end if;
    select * into saldo from public.stock_espacio_saldo
     where empresa_id=p_empresa_id and local_id=p_local_id
       and espacio_id=v_espacio_id and producto_id=v_producto_id
     for update;
    if not found then raise exception 'stock_espacio_no_configurado'; end if;
    if jsonb_typeof(base->'conteo') is distinct from 'number' or (base->>'conteo')::numeric < 0 then
      raise exception 'cantidad_contada_invalida';
    end if;
    if (base->>'conteo')::numeric > 0 then
      perform private.pm07_validar_cantidad((base->>'conteo')::numeric,saldo.fraccionable,saldo.precision_cantidad);
    end if;
    if jsonb_typeof(base->'cantidadBase') is distinct from 'number'
       or (base->>'cantidadBase')::numeric is distinct from saldo.cantidad then
      raise exception 'stock_base_obsoleto';
    end if;
    v_revision := nullif(base->>'revisionBase','');
    if v_revision is null then raise exception 'stock_revision_obligatoria'; end if;
    begin
      if saldo.updated_at is distinct from v_revision::timestamptz then raise exception 'stock_revision_obsoleta'; end if;
    exception when invalid_datetime_format then raise exception 'stock_revision_invalida'; end;
    v_conteo := (base->>'conteo')::numeric;
    v_delta := v_conteo - saldo.cantidad;
    if v_delta <> 0 then
      v_delta_almacen := case when v_cubeta='ALMACEN' then v_delta else 0 end;
      v_delta_piso := case when v_cubeta='VENTA' then v_delta else 0 end;
      plan := plan || jsonb_build_object(
        'productoId',v_producto_id,'espacioId',v_espacio_id,'cantidadBase',saldo.cantidad,
        'conteo',v_conteo,'delta',v_delta,'deltaAlmacen',v_delta_almacen,'deltaPiso',v_delta_piso,
        'cubeta',v_cubeta,'movimientoId',v_operation_id||':producto:'||v_producto_id||':espacio:'||v_espacio_id
      );
    end if;
  end loop;

  for v_producto_id in
    select distinct x->>'productoId' from jsonb_array_elements(plan) x order by 1
  loop
    select * into ubicacion from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id for update;
    if not found or not ubicacion.local_operable then raise exception 'stock_no_operable'; end if;
    select coalesce(sum((x->>'deltaAlmacen')::numeric),0),coalesce(sum((x->>'deltaPiso')::numeric),0)
      into v_delta_almacen,v_delta_piso
      from jsonb_array_elements(plan) x where x->>'productoId'=v_producto_id;
    if ubicacion.almacen+v_delta_almacen < 0 or ubicacion.piso+v_delta_piso < 0 then
      raise exception 'stock_insuficiente_proyeccion';
    end if;
  end loop;

  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
  values(p_operation_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,'__CONTEO__',
    jsonb_build_object('intencion',intent,'plan',plan),auth.uid());
  insert into public.stock_espacio_operacion_detalle(operation_id,solicitud_normalizada,asignacion_confirmada)
  values(p_operation_id,intent,jsonb_build_object('modelo','ESPACIOS','lineas',plan));

  for v_producto_id in
    select distinct x->>'productoId' from jsonb_array_elements(plan) x order by 1
  loop
    select coalesce(sum((x->>'deltaAlmacen')::numeric),0),coalesce(sum((x->>'deltaPiso')::numeric),0)
      into v_delta_almacen,v_delta_piso
      from jsonb_array_elements(plan) x where x->>'productoId'=v_producto_id;
    if v_delta_almacen <> 0 or v_delta_piso <> 0 then
      update public.stock_ubicacion set almacen=almacen+v_delta_almacen,piso=piso+v_delta_piso,updated_at=now()
       where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id;
      insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
      values(p_operation_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,v_producto_id,v_delta_almacen,v_delta_piso,v_delta_almacen+v_delta_piso,abs(v_delta_almacen)+abs(v_delta_piso),jsonb_build_object('plan',plan),auth.uid())
      returning id into v_legacy_id;
      for base in select value from jsonb_array_elements(plan) x where x->>'productoId'=v_producto_id order by x->>'espacioId' loop
        v_delta := (base->>'delta')::numeric;
        perform private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,base->>'espacioId',v_producto_id,v_delta);
        insert into public.stock_espacio_movimientos(operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id)
        values(p_operation_id,base->>'movimientoId','INVENTARIO_PM12',p_empresa_id,p_local_id,v_producto_id,base->>'espacioId',v_delta,abs(v_delta),v_legacy_id,base,auth.uid());
        records := records || jsonb_build_array(base||jsonb_build_object('movimientoStockId',v_legacy_id));
      end loop;
    end if;
  end loop;
  select count(distinct (x->>'productoId')) into v_ajustados from jsonb_array_elements(plan) x;
  result := jsonb_build_object('ok',true,'replayed',false,'operationId',p_operation_id,
    'ajustados',coalesce(v_ajustados,0),'movimientos',records,'lineasAjustadas',jsonb_array_length(plan),
    'traspasados','[]'::jsonb,
    'conteo',intent||jsonb_build_object('ajustesAplicados',true,'ajustesAplicadosEn',now(),
      'ajustesOperationId',p_operation_id,'ajustesCantidad',coalesce(v_ajustados,0),
      'ajustesEmpresaId',p_empresa_id,'ajustesLocalId',p_local_id));
  update public.stock_operaciones set payload=payload||jsonb_build_object('resultado',result) where operation_id=p_operation_id;
  update public.stock_espacio_operacion_detalle set resultado_confirmado=result,updated_at=now() where operation_id=p_operation_id;
  update public.pm12_conteo_cierres set conteo=result->'conteo',updated_at=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_intencion->>'id'
     and coalesce(conteo->>'estado','')<>'CANCELADO';
  return result;
end;
$$;
revoke all on function public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb) from public, anon;
grant execute on function public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb) to authenticated;

-- Reinstala la reversión genérica conservadora; las operaciones con proyección
-- heredada deben pasar por la ruta coordinada de PM12.
create or replace function public.revertir_operacion_stock_espacio(
  p_operation_id text,
  p_original_operation_id text,
  p_datos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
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
  select count(*) into v_count from public.stock_espacio_movimientos
   where operation_id=p_original_operation_id;
  if v_count=0 then raise exception 'movimiento_no_encontrado'; end if;
  select * into first_original from public.stock_espacio_movimientos
   where operation_id=p_original_operation_id order by id limit 1;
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
  select count(*) into v_existing from public.stock_espacio_movimientos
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
    jsonb_build_object('original_operation_id',p_original_operation_id,'datos',v_datos),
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
$$;
revoke all on function public.revertir_operacion_stock_espacio(text,text,jsonb) from public, anon;
grant execute on function public.revertir_operacion_stock_espacio(text,text,jsonb) to authenticated;

-- La ruta heredada no puede revertir un conteo que tenga ledger espacial.
-- Esos movimientos deben pasar por pm12_cancelar_conteo_stock_espacios.
create or replace function private.pm12_cancelar_conteo_stock(
  p_empresa_id text,
  p_local_id text,
  p_conteo jsonb,
  p_cancelacion jsonb
) returns jsonb
language plpgsql security definer
set search_path='' as $$
declare
  original public.stock_operaciones%rowtype;
  previous public.stock_operaciones%rowtype;
  s public.stock_ubicacion%rowtype;
  rec record;
  m public.movimientos_stock%rowtype;
  original_id text;
  cancel_id text;
  corte text;
  reverse_id text;
  result jsonb;
  document jsonb;
  reversos jsonb := '[]'::jsonb;
  datos jsonb;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) then
    raise exception 'cancelacion_no_autorizada';
  end if;
  if p_local_id is null or lower(p_local_id)='todos'
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false)
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false)
     or p_conteo->>'empresaId' is distinct from p_empresa_id
     or p_conteo->>'localId' is distinct from p_local_id then
    raise exception 'contexto_no_autorizado';
  end if;
  if nullif(p_conteo->>'id','') is null
     or nullif(btrim(p_cancelacion->>'motivo'),'') is null
     or nullif(btrim(p_cancelacion->>'responsable'),'') is null then
    raise exception 'cancelacion_incompleta';
  end if;
  corte := coalesce(nullif(p_conteo->>'cerradoEn',''),nullif(p_conteo->>'iniciadoEn',''),nullif(p_conteo->>'fecha',''),'sin-corte');
  cancel_id := 'pm12-cancelar-conteo:'||(p_conteo->>'id')||':'||corte;
  if p_cancelacion->>'operationId' is distinct from cancel_id then
    raise exception 'operation_id_conflict';
  end if;
  -- Una vez que el local tiene el modelo espacial preparado, la ruta heredada
  -- no puede inventar una reversión únicamente sobre stock_ubicacion. La
  -- distribución histórica puede no ser recuperable y eso dejaría divergencia
  -- entre el saldo general y el ledger por espacio. La cancelación debe pasar
  -- por pm12_cancelar_conteo_stock_espacios, que conserva la distribución.
  if exists (
    select 1
      from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id
       and a.local_id=p_local_id
       and a.estado in ('ACTIVO','PAUSADO')
  ) then
    raise exception 'cancelacion_requiere_ruta_coordinada';
  end if;
  perform private.pm08_bloquear_operation_id('pm12-conteo:'||p_empresa_id||':'||p_local_id||':'||(p_conteo->>'id'));
  perform private.pm09_bloquear_operation_id_stock(cancel_id);
  select * into previous from public.stock_operaciones where operation_id=cancel_id;
  if found then
    if previous.tipo<>'REVERSO' or previous.empresa_id<>p_empresa_id
       or previous.local_id<>p_local_id
       or previous.payload->>'conteoId' is distinct from p_conteo->>'id'
       or previous.payload->'cancelacion'->>'motivo' is distinct from p_cancelacion->>'motivo'
       or previous.payload->'cancelacion'->>'responsable' is distinct from p_cancelacion->>'responsable'
       or previous.payload->'cancelacion'->>'actorId' is distinct from auth.uid()::text then
      raise exception 'operation_id_conflict';
    end if;
    if coalesce((previous.payload->'resultado'->>'revertidos')::integer,0)>0
       and not coalesce(private.pm07_puede_gestionar_stock(),false) then
      raise exception 'ajuste_no_autorizado';
    end if;
    return previous.payload->'resultado'||jsonb_build_object('replayed',true);
  end if;
  select * into original
    from public.stock_operaciones
   where tipo='INVENTARIO_PM12'
     and empresa_id=p_empresa_id
     and local_id=p_local_id
     and payload->'intencion'->>'id'=p_conteo->>'id'
   for update;
  if not found then
    if coalesce((p_conteo->>'ajustesAplicados')::boolean,false)
       or coalesce((p_conteo->>'ajustesPendientesRevision')::boolean,false) then
      raise exception 'conteo_legacy_requiere_revision';
    end if;
    original_id := 'pm12-ajuste-conteo:'||(p_conteo->>'id')||':'||corte;
    perform private.pm09_bloquear_operation_id_stock(original_id);
    insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
      values(original_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,'__CONTEO__',
        jsonb_build_object('intencion',p_conteo,'plan','[]'::jsonb),auth.uid())
      returning * into original;
  end if;
  if exists (
    select 1 from public.stock_espacio_operacion_detalle d
     where d.operation_id=original.operation_id
  ) or exists (
    select 1 from public.stock_espacio_movimientos sm
     where sm.operation_id=original.operation_id
  ) then
    raise exception 'cancelacion_requiere_ruta_coordinada';
  end if;
  if original.payload->'resultado'->'conteo'->>'estado'='CANCELADO' then
    raise exception 'conteo_cancelado';
  end if;
  if exists(select 1 from public.movimientos_stock where operation_id=original.operation_id)
     and not coalesce(private.pm07_puede_gestionar_stock(),false) then
    raise exception 'ajuste_no_autorizado';
  end if;
  for rec in
    select producto_id,sum(delta_almacen) da,sum(delta_piso) dp
      from public.movimientos_stock
     where operation_id=original.operation_id
     group by producto_id order by producto_id
  loop
    select * into s from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id for update;
    if not found or not s.local_operable then raise exception 'stock_no_operable'; end if;
    if s.almacen-rec.da<0 or s.piso-rec.dp<0 then raise exception 'reverso_sin_cobertura'; end if;
  end loop;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id)
    values(cancel_id,'REVERSO',p_empresa_id,p_local_id,'__CONTEO__',
      jsonb_build_object(
        'conteoId',p_conteo->>'id',
        'cancelacion',jsonb_build_object(
          'motivo',p_cancelacion->>'motivo',
          'responsable',p_cancelacion->>'responsable',
          'actorId',auth.uid()::text
        )
      ),auth.uid(),original.operation_id);
  for rec in
    select producto_id,sum(delta_almacen) da,sum(delta_piso) dp
      from public.movimientos_stock where operation_id=original.operation_id
     group by producto_id order by producto_id
  loop
    update public.stock_ubicacion
       set almacen=almacen-rec.da,piso=piso-rec.dp,updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id;
  end loop;
  for m in select * from public.movimientos_stock where operation_id=original.operation_id order by id loop
    reverse_id := 'pm12-cancelar-conteo:'||(p_conteo->>'id')||':'||(m.datos->>'movimientoId');
    datos := m.datos||jsonb_build_object(
      'movimientoId',reverse_id,'operationId',cancel_id,'origen','cancelarConteo',
      'revierteMovimientoId',m.datos->>'movimientoId','cantidad',-(m.datos->>'cantidad')::numeric,
      'motivo',p_cancelacion->>'motivo'
    );
    insert into public.movimientos_stock(
      operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,
      cantidad,movimiento_original_id,datos,actor_user_id
    ) values(
      cancel_id,'REVERSO',p_empresa_id,p_local_id,m.producto_id,
      -m.delta_almacen,-m.delta_piso,-m.delta_total,m.cantidad,m.id,datos,auth.uid()
    );
    reversos := reversos||jsonb_build_array(jsonb_build_object(
      'movimientoOriginalId',m.datos->>'movimientoId','movimientoReversoId',reverse_id,
      'productoId',m.producto_id,'cantidad',-(m.datos->>'cantidad')::numeric,'tipo',m.datos->>'tipo'
    ));
  end loop;
  document := coalesce(original.payload->'resultado'->'conteo',p_conteo)||jsonb_build_object(
    'estado','CANCELADO','cancelado',true,'canceladoEn',now(),
    'motivoCancelacion',p_cancelacion->>'motivo','responsableCancelacion',p_cancelacion->>'responsable',
    'estadoAnteriorCancelacion',p_conteo->>'estado','cancelacionOperationId',cancel_id,
    'reversosCancelacion',reversos,
    'cancelacion',p_cancelacion||jsonb_build_object('reversos',reversos,'actorId',auth.uid(),'rol',private.la_rol())
  );
  result := jsonb_build_object(
    'ok',true,'replayed',false,'cancelado',true,'eliminado',false,
    'operationId',cancel_id,'revertidos',jsonb_array_length(reversos),
    'reversos',reversos,'conteo',document
  );
  update public.stock_operaciones set payload=payload||jsonb_build_object('resultado',result)
   where operation_id=cancel_id;
  update public.stock_operaciones
     set payload=jsonb_set(payload,'{resultado}',coalesce(payload->'resultado','{}'::jsonb)||jsonb_build_object('conteo',document))
   where operation_id=original.operation_id;
  return result;
end;
$$;
revoke all on function private.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb) from public,anon;
grant execute on function private.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb) to authenticated;

create or replace function public.pm12_cancelar_conteo_stock(
  p_empresa_id text,
  p_local_id text,
  p_conteo jsonb,
  p_cancelacion jsonb
) returns jsonb
language sql security invoker
set search_path='' as $$
  select private.pm12_cancelar_conteo_stock(p_empresa_id,p_local_id,p_conteo,p_cancelacion);
$$;
revoke all on function public.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb) from public,anon;
grant execute on function public.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb) to authenticated;
