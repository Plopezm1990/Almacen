-- Espacios por local · contrato servidor de inventario PM12 por espacio.
--
-- Esta RPC se prepara en QA pero no se conecta todavía a la interfaz ni
-- permite operar en PREPARADO/PAUSADO. El cliente envía bases por pareja
-- (producto, espacio); el servidor calcula los deltas y coordina el ledger
-- espacial con la proyección heredada.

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
  linea jsonb;
  intent jsonb;
  plan jsonb := '[]'::jsonb;
  records jsonb := '[]'::jsonb;
  result jsonb;
  v_id text;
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
    select 1
      from jsonb_array_elements(p_bases) b
     where not exists (
       select 1
         from jsonb_array_elements_text(p_intencion->'espaciosIds') s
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
        and i->'conteo'=b->'conteo'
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

  -- Todas las rutas que coordinan stock general y espacial bloquean primero
  -- la identidad estable del producto, en orden determinista.
  for v_producto_id in
    select distinct x->>'productoId'
      from jsonb_array_elements(p_bases) x
     order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,v_producto_id),0));
  end loop;

  -- Primero se bloquean y validan todos los saldos espaciales en orden fijo.
  for base in select value from jsonb_array_elements(p_bases) order by value->>'productoId', value->>'espacioId' loop
    v_producto_id := base->>'productoId';
    v_espacio_id := base->>'espacioId';
    if not exists (
      select 1 from public.local_espacios e
       where e.empresa_id=p_empresa_id and e.local_id=p_local_id
         and e.id=v_espacio_id and e.activo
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
      if saldo.updated_at is distinct from v_revision::timestamptz then
        raise exception 'stock_revision_obsoleta';
      end if;
    exception when invalid_datetime_format then
      raise exception 'stock_revision_invalida';
    end;
    v_conteo := (base->>'conteo')::numeric;
    v_delta := v_conteo - saldo.cantidad;
    if v_delta <> 0 then
      v_delta_almacen := case when v_cubeta='ALMACEN' then v_delta else 0 end;
      v_delta_piso := case when v_cubeta='VENTA' then v_delta else 0 end;
      plan := plan || jsonb_build_object(
        'productoId',v_producto_id,'espacioId',v_espacio_id,
        'cantidadBase',saldo.cantidad,'conteo',v_conteo,'delta',v_delta,
        'deltaAlmacen',v_delta_almacen,'deltaPiso',v_delta_piso,
        'cubeta',v_cubeta,
        'movimientoId',v_operation_id||':producto:'||v_producto_id||':espacio:'||v_espacio_id
      );
    end if;
  end loop;

  -- La proyección heredada se valida por producto antes de insertar ningún
  -- movimiento; si falla, la transacción completa queda sin efectos.
  for v_producto_id in
    select distinct x->>'productoId'
      from jsonb_array_elements(plan) x
     order by 1
  loop
    select * into ubicacion from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id
     for update;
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
    select distinct x->>'productoId'
      from jsonb_array_elements(plan) x
     order by 1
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
  update public.pm12_conteo_cierres
     set conteo=result->'conteo',updated_at=now()
   where empresa_id=p_empresa_id and local_id=p_local_id
     and conteo_id=p_intencion->>'id'
     and coalesce(conteo->>'estado','')<>'CANCELADO';
  return result;
end;
$$;

revoke all on function public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb) from public, anon;
grant execute on function public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb) to authenticated;
