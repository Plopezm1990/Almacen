-- Día de trabajo al abrir la caja (21/12/2026).
--
-- Antes: abc_abrir_sesion_caja guardaba el día que mandaba el navegador (p_operating_day) sin comprobarlo.
-- Visto en QA-A2 el 21/12: con el navegador en otra zona horaria, a las 10:18 en Madrid la caja se abrió con
-- el día 20/12, mientras los pedidos de esa misma caja se guardaban con el 21/12.
--
-- Ahora: el servidor calcula el día con private.abc_resolver_operating_day_contexto (la misma regla que usan
-- abc_obtener_dia_operativo_local y el resto de operaciones) y rechaza la apertura si no coincide.
-- El resto de la función es idéntico a la versión de producción y QA (md5 c3d3fffb18c342d24842ed4c8168fac0,
-- leído el 21/12). La comprobación va después de la repetición idempotente: reintentar una apertura ya hecha
-- devuelve su resultado aunque haya cambiado el día.

CREATE OR REPLACE FUNCTION public.abc_abrir_sesion_caja(p_operation_id text, p_empresa_id text, p_local_id text, p_session_id uuid, p_caja_id uuid, p_responsable_user_id uuid, p_terminal_id uuid, p_currency_code text, p_fondo_inicial numeric, p_operating_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_request jsonb;
  v_cmd jsonb;
  v_currency text:=upper(btrim(coalesce(p_currency_code,'')));
  v_fondo numeric(24,8);
  v_cash_operation_id text;
  v_result jsonb;
  v_dia_servidor date;
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR') then
    raise exception 'abc_caja_no_autorizado';
  end if;

  if p_session_id is null or p_caja_id is null or p_responsable_user_id is null
     or p_terminal_id is null or p_operating_day is null then
    raise exception 'apertura_caja_parametros_requeridos';
  end if;
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'moneda_caja_invalida'; end if;
  if p_fondo_inicial is null or p_fondo_inicial<0 then raise exception 'fondo_inicial_invalido'; end if;
  if p_fondo_inicial<>round(p_fondo_inicial,8) then raise exception 'fondo_inicial_precision_invalida'; end if;
  if not private.abc_usuario_activo_local(p_empresa_id,p_local_id,p_responsable_user_id) then
    raise exception 'responsable_caja_no_pertenece_local';
  end if;

  v_fondo:=p_fondo_inicial::numeric(24,8);
  v_request:=jsonb_build_object(
    'session_id',p_session_id,
    'caja_id',p_caja_id,
    'responsable_user_id',p_responsable_user_id,
    'terminal_id',p_terminal_id,
    'currency_code',v_currency,
    'fondo_inicial',v_fondo,
    'operating_day',p_operating_day
  );

  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,
    'ABC_ABRIR_SESION_CAJA',v_request,p_terminal_id
  );
  if (v_cmd->>'replayed')::boolean then
    return coalesce(v_cmd->'resultado',v_cmd);
  end if;

  -- Día de trabajo (21/12/2026): lo decide el servidor con la regla del local (zona y hora de corte), no el
  -- reloj del navegador. Un equipo con la hora o la zona mal abría la caja en otro día.
  v_dia_servidor:=(private.abc_resolver_operating_day_contexto(p_empresa_id,p_local_id,now())->>'operating_day')::date;
  if p_operating_day is distinct from v_dia_servidor then
    raise exception 'operating_day_cliente_no_autoritativo'
      using detail=format('enviado=%s servidor=%s',p_operating_day,v_dia_servidor);
  end if;

  -- Limite de cajas abiertas a la vez por local (decision D03; ajuste `cajas_abiertas_max`, 10 por
  -- defecto). El cerrojo serializa las aperturas del mismo local para que dos aperturas simultaneas
  -- no superen el limite.
  perform pg_advisory_xact_lock(hashtext('abc_cajas_abiertas:'||p_empresa_id||'/'||p_local_id));

  perform 1
    from public.cajas_fisicas c
   where c.empresa_id=p_empresa_id
     and c.local_id=p_local_id
     and c.id=p_caja_id
     and c.activo=true
   for update;
  if not found then raise exception 'caja_fisica_no_disponible'; end if;

  if exists(
    select 1
      from public.caja_sesiones s
     where s.empresa_id=p_empresa_id
       and s.local_id=p_local_id
       and s.caja_id=p_caja_id
       and s.estado in ('PREPARANDO_APERTURA','ABIERTA','EN_CIERRE','CIERRE_PROVISIONAL')
  ) then
    raise exception 'caja_con_sesion_activa';
  end if;

  if (
    select count(*)
      from public.caja_sesiones s
     where s.empresa_id=p_empresa_id
       and s.local_id=p_local_id
       and s.estado in ('PREPARANDO_APERTURA','ABIERTA','EN_CIERRE','CIERRE_PROVISIONAL')
  ) >= private.abc_ajuste_cajas_max(p_empresa_id,p_local_id) then
    raise exception 'caja_limite_sesiones_alcanzado';
  end if;

  perform 1
    from public.terminales_tpv t
   where t.empresa_id=p_empresa_id
     and t.local_id=p_local_id
     and t.id=p_terminal_id
     and t.activo=true
   for update;
  if not found then raise exception 'terminal_no_disponible'; end if;

  if exists(
    select 1
      from public.caja_sesion_terminales st
     where st.terminal_id=p_terminal_id
       and st.hasta is null
  ) then
    raise exception 'terminal_ya_vinculado_otra_sesion';
  end if;

  insert into public.caja_sesiones(
    id,empresa_id,local_id,caja_id,estado,version,
    abierta_at,abierta_por
  ) values (
    p_session_id,p_empresa_id,p_local_id,p_caja_id,'ABIERTA',1,
    now(),auth.uid()
  );

  insert into public.caja_sesion_terminales(
    empresa_id,local_id,session_id,terminal_id,desde
  ) values (
    p_empresa_id,p_local_id,p_session_id,p_terminal_id,now()
  );

  insert into public.caja_sesion_responsables(
    empresa_id,local_id,session_id,user_id,desde,asignado_por,motivo
  ) values (
    p_empresa_id,p_local_id,p_session_id,p_responsable_user_id,
    now(),auth.uid(),'APERTURA'
  );

  if v_fondo>0 then
    v_cash_operation_id:='abc.cash.open.'||
      private.abc_request_hash(
        jsonb_build_object(
          'command',p_operation_id,
          'session_id',p_session_id,
          'currency_code',v_currency
        )
      );

    insert into public.caja_operaciones(
      operation_id,tipo,empresa_id,local_id,fecha,importe,efecto_efectivo,
      medio_pago,concepto,origen_tipo,origen_id,payload,actor_user_id,
      abc_command_id,caja_id,session_id,terminal_id,currency_code,
      operating_day,occurred_at,categoria
    ) values (
      v_cash_operation_id,'ENTRADA',p_empresa_id,p_local_id,p_operating_day,
      v_fondo,v_fondo,'EFECTIVO','Fondo inicial de sesion ABC',
      'ABC_CAJA_SESION',p_session_id::text,
      jsonb_build_object(
        'session_id',p_session_id,
        'responsable_user_id',p_responsable_user_id,
        'fondo_inicial',v_fondo,
        'currency_code',v_currency
      ),
      auth.uid(),p_operation_id,p_caja_id,p_session_id,p_terminal_id,
      v_currency,p_operating_day,now(),'FONDO_INICIAL'
    );
  end if;

  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,
    payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'CAJA_SESION',p_session_id::text,
    'CAJA_SESION_ABIERTA',
    jsonb_build_object(
      'caja_id',p_caja_id,
      'responsable_user_id',p_responsable_user_id,
      'terminal_id',p_terminal_id,
      'fondo_inicial',v_fondo,
      'currency_code',v_currency,
      'caja_operation_id',v_cash_operation_id
    ),
    auth.uid(),p_terminal_id,now(),p_operating_day
  );

  v_result:=jsonb_build_object(
    'ok',true,
    'session_id',p_session_id,
    'estado','ABIERTA',
    'caja_id',p_caja_id,
    'responsable_user_id',p_responsable_user_id,
    'terminal_id',p_terminal_id,
    'fondo_inicial',v_fondo,
    'currency_code',v_currency,
    'caja_operation_id',v_cash_operation_id
  );
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$;
