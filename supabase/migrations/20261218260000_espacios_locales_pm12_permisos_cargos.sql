-- PM12/PM13 — permisos independientes para espacios, stock y cierres.
-- Ventana QA posterior a F7. No aplicar a QA ni producción sin autorización.
-- Esta migración amplía el catálogo común de cargos; la conexión de cada RPC
-- transaccional al permiso concreto se mantiene en la siguiente migración de
-- wiring para poder revisarla función por función.

begin;
set local lock_timeout = '10s';
set local statement_timeout = '30s';

do $preflight$
declare
  v_missing text[] := array[]::text[];
begin
  if to_regclass('private.pm13_p05_acciones_catalogo') is null then v_missing := array_append(v_missing, 'private.pm13_p05_acciones_catalogo'); end if;
  if to_regprocedure('public.pm13_resolver_cargo_permiso(text,text,text,text,text,text)') is null then v_missing := array_append(v_missing, 'public.pm13_resolver_cargo_permiso'); end if;
  if to_regclass('public.abc_cargo_permisos') is null then v_missing := array_append(v_missing, 'public.abc_cargo_permisos'); end if;
  if to_regclass('public.abc_cargo_pantallas') is null then v_missing := array_append(v_missing, 'public.abc_cargo_pantallas'); end if;
  if to_regclass('public.stock_espacio_activacion') is null then v_missing := array_append(v_missing, 'public.stock_espacio_activacion'); end if;
  if cardinality(v_missing) > 0 then
    raise exception 'PM12_PM13_PERMISOS_PREFLIGHT_FALLO:%', array_to_string(v_missing, ',');
  end if;
end $preflight$;

insert into private.pm13_p05_acciones_catalogo
  (clave, accion, alcance_maximo, modulo, requiere_consulta, consulta_clave, rol_minimo)
values
  ('PM12_ESPACIOS_CONSULTAR', 'CONSULTAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Camarero/a'),
  ('PM12_ESPACIOS_CREAR', 'CREAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_ESPACIOS_EDITAR', 'EDITAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_ESPACIOS_DESACTIVAR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_ESPACIOS_REACTIVAR', 'EDITAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_ESPACIOS_ELIMINAR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_CONSULTAR', 'CONSULTAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_MAPA_CONSULTAR', 'Camarero/a'),
  ('PM12_STOCK_CONTEO_CREAR', 'CREAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Cajero/a'),
  ('PM12_STOCK_CONTEO_CERRAR', 'EDITAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_AJUSTAR', 'EDITAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_CANCELAR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_REVERTIR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_TRASPASAR', 'CREAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_TRASPASOS_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_TRASPASO_CONFIRMAR', 'EDITAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_TRASPASOS_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_TRASPASO_CANCELAR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_TRASPASOS_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_DIFERENCIA_APROBAR', 'EDITAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_CIERRES_CONSULTAR', 'CONSULTAR', 'LOCAL', 'PM12_CIERRES', true, 'ABC_PANTALLA_DIAGNOSTICO_CONSULTAR', 'Encargado')
on conflict (clave) do update
  set accion = excluded.accion,
      alcance_maximo = excluded.alcance_maximo,
      modulo = excluded.modulo,
      requiere_consulta = excluded.requiere_consulta,
      consulta_clave = excluded.consulta_clave,
      rol_minimo = excluded.rol_minimo;

-- Punto único que usará el wiring de las RPC PM12. Fail-closed: un cargo sin
-- permiso explícito, sin pantalla de consulta o fuera de su local no opera.
create or replace function private.pm12_resolver_permiso_espacios(
  p_empresa_id text,
  p_local_id text,
  p_clave text,
  p_accion text,
  p_alcance text default 'LOCAL',
  p_empleado_id text default null
) returns jsonb
language sql
stable
security definer
set search_path = 'pg_catalog','public','private','auth','pg_temp'
as $$
  select public.pm13_resolver_cargo_permiso(
    p_empresa_id,
    p_local_id,
    p_clave,
    p_accion,
    p_alcance,
    p_empleado_id
  );
$$;

revoke all on function private.pm12_resolver_permiso_espacios(text,text,text,text,text,text) from public, anon, authenticated, service_role;

create or replace function private.pm12_permiso_espacios(
  p_empresa_id text,
  p_local_id text,
  p_clave text,
  p_accion text,
  p_alcance text default 'LOCAL'
) returns boolean
language sql
stable
security definer
set search_path = 'pg_catalog','public','private','auth','pg_temp'
as $$
  select case
    when not coalesce(private.la_usuario_activo(),false)
      or coalesce(private.plataforma_debe_cambiar_password(),false) then false
    else coalesce((private.pm12_resolver_permiso_espacios(
      p_empresa_id,
      p_local_id,
      p_clave,
      p_accion,
      p_alcance,
      null
    )->>'permitido')::boolean, false)
  end;
$$;

revoke all on function private.pm12_permiso_espacios(text,text,text,text,text) from public, anon, authenticated, service_role;

comment on table private.pm13_p05_acciones_catalogo is 'Catálogo común PM13; incluye acciones PM12 de espacios, stock, traspasos y cierres.';
comment on function private.pm12_resolver_permiso_espacios(text,text,text,text,text,text) is 'Resolver único fail-closed para el wiring transaccional de PM12; no concede permisos por sí mismo.';
comment on function private.pm12_permiso_espacios(text,text,text,text,text) is 'Guarda booleana fail-closed para las RPC PM12; cada mutación debe indicar su acción concreta.';

-- Wiring transaccional: la cancelación espacial ya no usa el rol técnico
-- global; exige la acción PM12 concreta y conserva todas las demás defensas.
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
  if auth.uid() is null or not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_CANCELAR','ANULAR_ELIMINAR','LOCAL') then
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
    if previous.payload->'cancelacion' is null
       or previous.payload->'cancelacion'->>'motivo' is distinct from p_cancelacion->>'motivo'
       or previous.payload->'cancelacion'->>'responsable' is distinct from p_cancelacion->>'responsable'
       or (previous.payload->'cancelacion' ? 'actorId'
           and previous.payload->'cancelacion'->>'actorId' is distinct from auth.uid()::text)
       or previous.actor_user_id is distinct from auth.uid() then
      raise exception 'operation_id_conflict';
    end if;
    if (
         coalesce((previous.payload->'resultado'->'conteo'->>'ajustesAplicados')::boolean,false)
         or coalesce((previous.payload->'resultado'->>'revertidos')::integer,0) > 0
         or exists (select 1 from public.movimientos_stock m where m.operation_id=v_original_id)
         or exists (select 1 from public.stock_espacio_movimientos m where m.operation_id=v_original_id)
       )
       and not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_REVERTIR','ANULAR_ELIMINAR','LOCAL') then
      raise exception 'reversion_no_autorizada';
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
  if (
       coalesce((original.payload->'resultado'->'conteo'->>'ajustesAplicados')::boolean,false)
       or exists (select 1 from public.movimientos_stock m where m.operation_id=v_original_id)
       or exists (select 1 from public.stock_espacio_movimientos m where m.operation_id=v_original_id)
     )
     and not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_REVERTIR','ANULAR_ELIMINAR','LOCAL') then
    raise exception 'reversion_no_autorizada';
  end if;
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
     jsonb_build_object('conteoId',v_conteo_id,'originalOperationId',v_original_id,
       'cancelacion',p_cancelacion||jsonb_build_object('actorId',auth.uid())),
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



-- Wiring transaccional: el ajuste espacial usa la acción PM12 específica.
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
  if auth.uid() is null or not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_AJUSTAR','EDITAR','LOCAL') then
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


-- Wiring transaccional: la reversión espacial usa la acción PM12 específica.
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
  if auth.uid() is null then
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
  if not private.pm12_permiso_espacios(first_original.empresa_id,first_original.local_id,'PM12_STOCK_REVERTIR','ANULAR_ELIMINAR','LOCAL') then
    raise exception 'reverso_no_autorizado';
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


-- Wiring transaccional: la cancelación heredada fuera de espacios usa la acción PM12 específica.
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
       and (not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_CANCELAR','ANULAR_ELIMINAR','LOCAL')
         or not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_REVERTIR','ANULAR_ELIMINAR','LOCAL')) then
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
  if exists (select 1 from public.movimientos_stock where operation_id=original.operation_id) then
    if not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_CANCELAR','ANULAR_ELIMINAR','LOCAL')
       or not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_REVERTIR','ANULAR_ELIMINAR','LOCAL') then
      raise exception 'ajuste_no_autorizado';
    end if;
  elsif not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_CANCELAR','ANULAR_ELIMINAR','LOCAL') then
    raise exception 'cancelacion_no_autorizada';
  end if;
  if original.payload->'resultado'->'conteo'->>'estado'='CANCELADO' then
    raise exception 'conteo_cancelado';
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


-- Wiring administrativo: crear plantas.
create or replace function public.crear_planta_local(
  p_id text,
  p_empresa_id text,
  p_local_id text,
  p_nombre text,
  p_orden integer default 0,
  p_descripcion text default ''
) returns public.local_plantas
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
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
$$;



-- Wiring administrativo: editar, desactivar y reactivar plantas.
create or replace function public.actualizar_planta_local(
  p_id text,
  p_nombre text,
  p_orden integer default null,
  p_descripcion text default null,
  p_activo boolean default null
) returns public.local_plantas
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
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
  if p_activo is false then
    if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_DESACTIVAR','ANULAR_ELIMINAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
  elsif p_activo is true then
    if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_REACTIVAR','EDITAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
  end if;
  if p_nombre is not null or p_orden is not null or p_descripcion is not null then
    if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_EDITAR','EDITAR','LOCAL') then
      raise exception 'espacios_no_autorizado';
    end if;
  elsif p_activo is null and not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_EDITAR','EDITAR','LOCAL') then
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
$$;



-- Wiring administrativo: crear espacios.
create or replace function public.crear_espacio_local(
  p_id text,
  p_empresa_id text,
  p_local_id text,
  p_planta_id text default null,
  p_nombre text default null,
  p_tipo text default 'ALMACEN',
  p_ubicacion_detalle text default '',
  p_descripcion text default '',
  p_orden integer default 0
) returns public.local_espacios
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare v public.local_espacios;
begin
  if not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_ESPACIOS_CREAR','CREAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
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
$$;



-- Wiring administrativo: editar, desactivar y reactivar espacios.
create or replace function public.actualizar_espacio_local(
  p_id text,
  p_planta_id text default null,
  p_nombre text default null,
  p_tipo text default null,
  p_ubicacion_detalle text default null,
  p_descripcion text default null,
  p_orden integer default null,
  p_activo boolean default null
) returns public.local_espacios
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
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
  if p_activo is false then
    if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_DESACTIVAR','ANULAR_ELIMINAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
  elsif p_activo is true then
    if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_REACTIVAR','EDITAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
  end if;
  if p_planta_id is not null or p_nombre is not null or p_tipo is not null
     or p_ubicacion_detalle is not null or p_descripcion is not null or p_orden is not null then
    if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_EDITAR','EDITAR','LOCAL') then
      raise exception 'espacios_no_autorizado';
    end if;
  elsif p_activo is null and not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_EDITAR','EDITAR','LOCAL') then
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
$$;

-- Wiring administrativo: eliminar espacios.
create or replace function public.eliminar_espacio_local(p_id text)
returns boolean
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare v public.local_espacios;
begin
  select * into v from public.local_espacios where id=p_id for update;
  if not found then raise exception 'espacio_no_encontrado'; end if;
  if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_ELIMINAR','ANULAR_ELIMINAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
  if exists(select 1 from public.stock_espacio_saldo s where s.empresa_id=v.empresa_id and s.local_id=v.local_id and s.espacio_id=v.id and s.cantidad<>0) then raise exception 'espacio_con_stock'; end if;
  delete from public.local_espacios where id=v.id;
  return true;
end;
$$;



-- Wiring documental: cerrar conteos.
create or replace function public.pm12_cerrar_conteo(p_empresa_id text, p_local_id text, p_conteo jsonb)
returns jsonb
language plpgsql security definer
set search_path='public','auth','private','pg_temp'
as $$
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
$$;

-- Wiring documental: cancelar conteos documentales.
create or replace function public.pm12_cancelar_conteo(p_empresa_id text, p_local_id text, p_conteo_id text, p_cancelacion jsonb)
returns jsonb
language plpgsql security definer
set search_path='public','auth','private','pg_temp'
as $$
declare
  v_existente public.pm12_conteo_cierres%rowtype;
  v_documento jsonb;
  v_motivo text;
  v_responsable text;
  v_cancelado_en timestamptz;
  v_audit_id text;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) or not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_CANCELAR','ANULAR_ELIMINAR','LOCAL') then raise exception 'cancelacion_no_autorizada'; end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos' or nullif(btrim(p_conteo_id),'') is null or not coalesce(private.la_tiene_empresa(p_empresa_id),false) or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then raise exception 'contexto_no_autorizado'; end if;
  if jsonb_typeof(p_cancelacion) is distinct from 'object' then raise exception 'cancelacion_incompleta'; end if;
  v_motivo:=nullif(btrim(p_cancelacion->>'motivo'),'');
  v_responsable:=nullif(btrim(p_cancelacion->>'responsable'),'');
  if v_motivo is null or v_responsable is null then raise exception 'cancelacion_incompleta'; end if;

  perform private.pm12_bloquear_conteo_documental(p_empresa_id,p_local_id,p_conteo_id);
  select * into v_existente from public.pm12_conteo_cierres where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_conteo_id for update;
  if not found then raise exception 'conteo_no_encontrado'; end if;
  v_documento:=v_existente.conteo;
  if coalesce(v_documento->>'estado','')='CANCELADO' then
    if v_documento->'cancelacion'->>'motivo' is distinct from v_motivo or v_documento->'cancelacion'->>'responsable' is distinct from v_responsable then raise exception 'operation_id_conflict'; end if;
    return jsonb_build_object('ok',true,'replayed',true,'cancelado',true,'conteo',v_documento);
  end if;
  if coalesce((v_documento->>'ajustesAplicados')::boolean,false) or nullif(v_documento->>'ajustesOperationId','') is not null
     or exists (select 1 from public.stock_operaciones o where o.empresa_id=p_empresa_id and o.local_id=p_local_id and o.tipo='INVENTARIO_PM12' and o.producto_id='__CONTEO__' and o.payload->'intencion'->>'id'=p_conteo_id) then
    raise exception 'conteo_ya_aplicado';
  end if;
  v_cancelado_en:=now();
  v_documento:=v_documento||jsonb_build_object('estado','CANCELADO','cancelado',true,'canceladoEn',v_cancelado_en,'motivoCancelacion',v_motivo,'responsableCancelacion',v_responsable,'cancelacion',p_cancelacion||jsonb_build_object('actorId',auth.uid(),'canceladoEn',v_cancelado_en));
  update public.pm12_conteo_cierres set conteo=v_documento,updated_at=v_cancelado_en where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_conteo_id;
  v_audit_id:='pm12-cancelar-conteo:'||p_empresa_id||':'||p_local_id||':'||p_conteo_id;
  insert into public.auditoria_registro(id,fecha,datos,empresa_id,local_id,actor_user_id)
  values(v_audit_id,current_date,jsonb_build_object('accion','Cancelar conteo','conteoId',p_conteo_id,'motivo',v_motivo,'responsable',v_responsable,'canceladoEn',v_cancelado_en),p_empresa_id,p_local_id,auth.uid()) on conflict(id) do nothing;
  return jsonb_build_object('ok',true,'replayed',false,'cancelado',true,'conteo',v_documento);
end;
$$;

-- Wiring transaccional: los movimientos espaciales administrativos.
create or replace function public.registrar_movimiento_stock_espacio(
  p_operation_id text,
  p_tipo text,
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_espacio_id text,
  p_delta numeric,
  p_linea_id text default '0',
  p_datos jsonb default '{}'::jsonb,
  p_movimiento_original_id bigint default null
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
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
  -- Esta RPC es un escritor de bajo nivel espacial. Las operaciones que
  -- conviven con stock_ubicacion y movimientos_stock deben pasar por sus
  -- rutas coordinadas (recepción, salida, inventario, venta o reversión);
  -- aceptar aquí solo el ledger espacial dejaría dos saldos divergentes.
  raise exception 'ruta_coordinada_requerida';
  if p_tipo = 'VENTA' then
    if not private.pm07_puede_vender() then raise exception 'stock_no_autorizado'; end if;
  elsif p_tipo in ('RECEPCION','SALIDA_MANUAL','INVENTARIO_PM12') then
    if not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_AJUSTAR','EDITAR','LOCAL') then
      raise exception 'stock_no_autorizado';
    end if;
  elsif p_tipo = 'REVERSO' then
    if not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_REVERTIR','ANULAR_ELIMINAR','LOCAL') then
      raise exception 'stock_no_autorizado';
    end if;
  else
    raise exception 'tipo_movimiento_invalido';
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
$$;



-- Wiring transaccional: los traspasos internos.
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
  return jsonb_build_object('ok',true,'replayed',false,'origen',to_jsonb(v_origen),'destino',to_jsonb(v_destino),'saldo_origen',to_jsonb(s_origen),'saldo_destino',to_jsonb(s_destino), 'proyeccion',jsonb_build_object('delta_almacen',v_delta_almacen,'delta_piso',v_delta_piso,'movimiento_stock_id',nullif(movimiento_legacy.id,0)));
end;
$$;



commit;
