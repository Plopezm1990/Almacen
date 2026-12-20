-- Instalación manual SOLO para QA. Nunca añadir este archivo a supabase/migrations.
-- Destino: qjqorixtkilwsndqayyx, QA-EMP-A / QA-A2. Sin llamadas a ningún proveedor real.
--
-- H-27b (auditoría del TPV, 13/12/2026): un reembolso con tarjeta deja un efecto
-- PROVIDER_REEMBOLSO PENDIENTE que solo puede resolver el proveedor de pagos
-- (public.abc_resolver_reembolso, concedida únicamente a service_role). En QA no hay
-- proveedor, así que el cierre de caja se quedaba bloqueado. Esta función hace en QA-A2
-- el papel del proveedor para los reembolsos de cobros que hizo el propio simulador
-- de tarjeta de QA-A2 (abc_qa_a2_resolver_tarjeta), con las mismas barreras.
begin;

create function public.abc_qa_a2_resolver_reembolso(
  p_empresa_id text, p_local_id text, p_reembolso_id uuid, p_importe numeric,
  p_resultado text default 'CONFIRMADO', p_motivo text default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $qa_a2_reembolso$
declare
  v_uid uuid := auth.uid();
  v_r public.reembolsos%rowtype;
  v_p public.pagos%rowtype;
  v_terminal uuid;
  v_dia date;
  v_op text := 'qa.a2.reembolso.' || p_reembolso_id::text;
  v_ref text := 'QA-A2-REFUND-' || p_reembolso_id::text;
  v_provider constant text := 'QA_A2_SIMULADO_TARJETA';
  v_result jsonb;
  v_effect public.efectos_pendientes%rowtype;
  v_lock_timeout text;
begin
  -- PostgREST valida la firma del JWT antes de llegar aquí. No se confía en
  -- parámetros del cliente, el nombre del host, user_metadata ni un interruptor de QA.
  if auth.jwt()->>'iss' is distinct from 'https://qjqorixtkilwsndqayyx.supabase.co/auth/v1'
     or auth.jwt()->>'role' is distinct from 'authenticated' then
    raise exception 'qa_a2_entorno_no_autorizado';
  end if;
  if v_uid is null then raise exception 'qa_a2_no_autenticado'; end if;
  if p_empresa_id is distinct from 'QA-EMP-A' or p_local_id is distinct from 'QA-A2' then
    raise exception 'qa_a2_ambito_invalido';
  end if;
  if p_reembolso_id is null then raise exception 'qa_a2_reembolso_no_encontrado'; end if;
  if p_importe is null or p_importe::text in ('NaN','Infinity','-Infinity')
     or p_importe <= 0 or p_importe > 5 or p_importe <> round(p_importe,2) then
    raise exception 'qa_a2_importe_invalido';
  end if;
  if p_resultado is null or p_resultado not in ('CONFIRMADO','RECHAZADO') then
    raise exception 'qa_a2_resultado_invalido';
  end if;
  if (p_resultado = 'CONFIRMADO' and p_motivo is not null)
     or (p_resultado = 'RECHAZADO' and
         (nullif(btrim(p_motivo),'') is null or length(p_motivo)>500)) then
    raise exception 'qa_a2_motivo_invalido';
  end if;
  if not exists (select 1 from public.locales
    where empresa_id='QA-EMP-A' and id='QA-A2' and activo=true) then
    raise exception 'qa_a2_local_inactivo';
  end if;
  if not exists (select 1 from public.membresias_usuario m
    where m.user_id=v_uid and m.empresa_id='QA-EMP-A' and m.activo=true
      and m.rol='Propietario'
      and ((m.todos_locales=true and m.local_id is null)
        or (m.todos_locales=false and m.local_id='QA-A2'))) then
    raise exception 'qa_a2_propietario_requerido';
  end if;
  if private.la_usuario_activo() is distinct from true then
    raise exception 'qa_a2_usuario_no_habilitado';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_op,0));
  select * into v_r from public.reembolsos
    where empresa_id='QA-EMP-A' and local_id='QA-A2' and id=p_reembolso_id;
  if not found then raise exception 'qa_a2_reembolso_no_encontrado'; end if;
  select * into v_p from public.pagos
    where empresa_id='QA-EMP-A' and local_id='QA-A2' and id=v_r.pago_id;
  if not found then raise exception 'qa_a2_pago_no_encontrado'; end if;
  if v_p.medio is distinct from 'TARJETA' then raise exception 'qa_a2_solo_tarjeta'; end if;
  if v_r.payment_currency_code is distinct from 'EUR'
     or v_p.payment_currency_code is distinct from 'EUR' then
    raise exception 'qa_a2_solo_eur';
  end if;
  -- Solo se reembolsa lo que cobró el propio simulador de QA-A2: nunca un cobro
  -- de otro proveedor (real o de otro simulador).
  if not exists (select 1 from public.pago_intentos i
    where i.empresa_id='QA-EMP-A' and i.local_id='QA-A2' and i.pago_id=v_p.id
      and i.estado='CONFIRMADO' and i.provider_code=v_provider) then
    raise exception 'qa_a2_cobro_no_simulado';
  end if;
  if p_importe is distinct from v_r.importe_solicitado then
    raise exception 'qa_a2_importe_distinto';
  end if;
  if (v_r.provider_code is not null or v_r.provider_reference is not null)
     and (v_r.provider_code is distinct from v_provider
       or v_r.provider_reference is distinct from v_ref) then
    raise exception 'qa_a2_proveedor_ajeno';
  end if;
  -- Debe estar aprobado (solo entonces existe el envío al proveedor) y pendiente,
  -- o ya resuelto por este simulador con el mismo resultado (repetición).
  if v_r.aprobado_at is null
     or not (v_r.estado='PENDIENTE'
       or (v_r.estado=p_resultado and v_r.provider_code=v_provider
         and v_r.provider_reference=v_ref)) then
    raise exception 'qa_a2_estado_incompatible';
  end if;
  select o.terminal_id into v_terminal from public.abc_operaciones o
    where o.empresa_id='QA-EMP-A' and o.local_id='QA-A2'
      and o.operation_id=v_r.abc_command_id;
  if v_terminal is null then raise exception 'qa_a2_terminal_no_encontrado'; end if;
  -- Igual que en el cobro: nunca simular un efecto que un trabajador haya tocado.
  select * into v_effect from public.efectos_pendientes
    where empresa_id='QA-EMP-A' and dedupe_key='reembolso:'||p_reembolso_id::text
    for update nowait;
  if not found then raise exception 'qa_a2_efecto_requerido'; end if;
  if v_effect.local_id is distinct from 'QA-A2'
     or v_effect.tipo is distinct from 'PROVIDER_REEMBOLSO'
     or v_effect.attempt_count is distinct from 0
     or v_effect.last_attempt_at is not null
     or v_effect.locked_at is not null or v_effect.lease_until is not null
     or v_effect.worker_ref is not null
     or not ((v_effect.estado='PENDIENTE' and v_r.estado='PENDIENTE')
       or (v_effect.estado='COMPLETADO' and v_r.estado=p_resultado
         and v_r.provider_code=v_provider and v_r.provider_reference=v_ref)) then
    raise exception 'qa_a2_efecto_no_seguro';
  end if;
  -- Día operativo del envío al proveedor (el de la aprobación), no el de hoy.
  v_dia := nullif(v_effect.payload->>'operating_day','')::date;
  if v_dia is null then raise exception 'qa_a2_efecto_no_seguro'; end if;

  v_lock_timeout := current_setting('lock_timeout');
  perform pg_catalog.set_config('lock_timeout','250ms',true);
  v_result := public.abc_resolver_reembolso(v_op,'QA-EMP-A','QA-A2',p_reembolso_id,
    p_resultado,v_provider,v_ref,
    jsonb_build_object('modo','QA_A2_SIMULADO','importe',p_importe,
      'currency_code','EUR','resultado',p_resultado,'motivo',p_motivo),
    v_dia);
  if v_result->>'ok' is distinct from 'true' then
    raise exception 'qa_a2_resolucion_no_confirmada';
  end if;
  insert into public.abc_eventos(empresa_id,local_id,operation_id,aggregate_type,
    aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,
    operating_day,executor_kind,executor_ref)
  select 'QA-EMP-A','QA-A2',v_op,'REEMBOLSO',p_reembolso_id::text,'QA_A2_REEMBOLSO_SIMULADO',
    jsonb_build_object('reembolso_id',p_reembolso_id,'pago_id',v_p.id,
      'importe',p_importe,'currency_code','EUR',
      'resultado',p_resultado,'motivo',p_motivo,'modo','QA_A2_SIMULADO'),
    v_uid,v_terminal,now(),v_dia,'SYSTEM_PROVIDER',v_provider
  where not exists (select 1 from public.abc_eventos e
    where e.empresa_id='QA-EMP-A' and e.local_id='QA-A2'
      and e.operation_id=v_op and e.event_type='QA_A2_REEMBOLSO_SIMULADO');
  perform pg_catalog.set_config('lock_timeout',v_lock_timeout,true);
  return v_result || jsonb_build_object('qa_simulado',true,
    'provider_code',v_provider,'provider_reference',v_ref,'resultado',p_resultado);
end;
$qa_a2_reembolso$;

revoke all on function public.abc_qa_a2_resolver_reembolso(text,text,uuid,numeric,text,text)
  from public, anon, service_role;
grant execute on function public.abc_qa_a2_resolver_reembolso(text,text,uuid,numeric,text,text)
  to authenticated;
comment on function public.abc_qa_a2_resolver_reembolso(text,text,uuid,numeric,text,text)
  is 'QA ONLY qjqorixtkilwsndqayyx / QA-EMP-A / QA-A2, Propietario, EUR <=5, solo cobros del simulador A2. No gateway.';
notify pgrst, 'reload schema';
commit;
