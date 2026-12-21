-- D-cocina (decisión aceptada por el propietario, 20/12/2026): la cocina confirma en la tablet que ha recibido una
-- comanda con un botón «Recibida» en «Cocina y comandas».
--
-- Hasta ahora la comanda solo pasaba a RECIBIDA desde el servidor (abc_confirmar_entrega_comanda, solo service_role,
-- pensada para un puente de impresora de cocina que todavía no existe). Sin ese puente las comandas se quedaban
-- PENDIENTE para siempre.
--
-- Función nueva abc_confirmar_recepcion_comanda (authenticated), hecha como abc_reimprimir_comanda:
--   * permiso ABC_COMANDA_VER (quien trabaja en la pantalla de cocina; el propietario puede quitarlo por rol);
--   * terminal con sesión de caja abierta, como el resto de acciones de cocina;
--   * operation_id idempotente (repetir la misma petición devuelve el mismo resultado);
--   * comanda PENDIENTE -> RECIBIDA (received_at, received_worker_ref = 'cocina:<usuario>', version + 1);
--     si ya estaba RECIBIDA no cambia nada; si está BLOQUEADA (sin estación) se rechaza;
--   * los avisos de cocina de esa comanda que seguían esperando (PENDIENTE o ERROR) quedan COMPLETADOS, porque la
--     cocina ya la tiene; los que un trabajador tiene en curso (EN_PROCESO) no se tocan: ese trabajador los cierra
--     como siempre (abc_confirmar_entrega_comanda acepta una comanda ya RECIBIDA). Las reimpresiones no se tocan;
--   * evento COMANDA_ENTREGA_CONFIRMADA con origen COCINA_PANTALLA.
-- No cambia ninguna función existente.
--
-- Contrato: tests/rediseno/dcocina-recibida-pglite-contract.mjs

do $pre$
begin
  if to_regprocedure('private.abc_a10_tiene_capacidad(text,text,text)') is null
     or to_regprocedure('private.abc_terminal_sesion_operativa(text,text,uuid,uuid)') is null
     or to_regprocedure('private.abc_operacion_iniciar(text,text,text,text,jsonb,uuid)') is null
     or to_regprocedure('private.abc_operacion_completar(text,jsonb)') is null
     or to_regclass('public.comandas_preparacion') is null
     or to_regclass('public.efectos_pendientes') is null
     or to_regclass('public.abc_eventos') is null then
    raise exception 'DCOCINA_PREFLIGHT_FALLO: falta una dependencia';
  end if;
  if to_regprocedure('public.abc_confirmar_recepcion_comanda(text,text,text,uuid,uuid,uuid,date)') is not null then
    raise exception 'DCOCINA_PREFLIGHT_FALLO: la función ya existe';
  end if;
end $pre$;

create function public.abc_confirmar_recepcion_comanda(
  p_operation_id text, p_empresa_id text, p_local_id text, p_comanda_id uuid,
  p_terminal_id uuid, p_session_id uuid, p_operating_day date
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_comanda public.comandas_preparacion%rowtype;
  v_request jsonb;
  v_cmd jsonb;
  v_efectos integer:=0;
  v_result jsonb;
begin
  if not private.abc_a10_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COMANDA_VER') then
    raise exception 'comanda_recibir_no_autorizado';
  end if;
  if p_comanda_id is null or p_terminal_id is null or p_session_id is null or p_operating_day is null then
    raise exception 'comanda_recibir_parametros_invalidos';
  end if;
  if not private.abc_terminal_sesion_operativa(p_empresa_id,p_local_id,p_terminal_id,p_session_id) then
    raise exception 'terminal_sesion_no_operativa';
  end if;

  v_request:=jsonb_build_object('comanda_id',p_comanda_id,'terminal_id',p_terminal_id,'session_id',p_session_id);
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_CONFIRMAR_RECEPCION_COMANDA',v_request,p_terminal_id
  );
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  select * into v_comanda from public.comandas_preparacion
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_comanda_id
   for update;
  if not found then raise exception 'comanda_no_encontrada'; end if;
  if v_comanda.estacion_id is null or v_comanda.estado='BLOQUEADA' then raise exception 'comanda_sin_estacion'; end if;

  if v_comanda.estado='RECIBIDA' then
    v_result:=jsonb_build_object('ok',true,'comanda_id',p_comanda_id,'estado','RECIBIDA','ya_recibida',true,'efectos_completados',0);
    perform private.abc_operacion_completar(p_operation_id,v_result);
    return v_result;
  end if;

  update public.comandas_preparacion
     set estado='RECIBIDA',
         received_at=now(),
         received_worker_ref='cocina:'||auth.uid()::text,
         version=version+1
   where id=p_comanda_id and empresa_id=p_empresa_id and local_id=p_local_id and estado='PENDIENTE';

  update public.efectos_pendientes
     set estado='COMPLETADO',completed_at=now(),locked_at=null,lease_until=null,
         worker_ref=null,next_attempt_at=null,last_error=null
   where empresa_id=p_empresa_id and local_id=p_local_id
     and tipo in ('KITCHEN_COMANDA','KITCHEN_COMANDA_CAMBIO','KITCHEN_COMANDA_CANCELACION')
     and payload->>'comanda_id'=p_comanda_id::text
     and estado in ('PENDIENTE','ERROR');
  get diagnostics v_efectos = row_count;

  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,
    payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'COMANDA_PREPARACION',p_comanda_id::text,
    'COMANDA_ENTREGA_CONFIRMADA',
    jsonb_build_object('origen','COCINA_PANTALLA','pedido_id',v_comanda.pedido_id,'estacion_id',v_comanda.estacion_id,
      'tipo_comanda',v_comanda.tipo,'session_id',p_session_id,'efectos_completados',v_efectos),
    auth.uid(),p_terminal_id,clock_timestamp(),p_operating_day
  );

  v_result:=jsonb_build_object('ok',true,'comanda_id',p_comanda_id,'estado','RECIBIDA','ya_recibida',false,'efectos_completados',v_efectos);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$;

revoke all on function public.abc_confirmar_recepcion_comanda(text,text,text,uuid,uuid,uuid,date) from public, anon, authenticated, service_role;
grant execute on function public.abc_confirmar_recepcion_comanda(text,text,text,uuid,uuid,uuid,date) to authenticated;
