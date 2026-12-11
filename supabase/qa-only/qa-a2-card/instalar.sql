-- Manual QA-only installation. Never add this file to supabase/migrations.
-- Target: qjqorixtkilwsndqayyx, QA-EMP-A / QA-A2. No external provider calls.
begin;

create function public.abc_qa_a2_resolver_tarjeta(
  p_empresa_id text, p_local_id text, p_intento_id uuid, p_importe numeric,
  p_resultado text default 'CONFIRMADO', p_motivo text default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $qa_a2$
declare
  v_uid uuid := auth.uid();
  v_i public.pago_intentos%rowtype;
  v_p public.pagos%rowtype;
  v_c public.checkouts%rowtype;
  v_terminal uuid;
  v_op text := 'qa.a2.tarjeta.' || p_intento_id::text;
  v_ref text := 'QA-A2-CARD-' || p_intento_id::text;
  v_provider constant text := 'QA_A2_SIMULADO_TARJETA';
  v_result jsonb;
  v_amount numeric;
  v_effect public.efectos_pendientes%rowtype;
  v_lock_timeout text;
begin
  -- PostgREST validates the JWT signature before this function. Do not trust a
  -- client parameter, hostname, user_metadata or an editable frontend QA flag.
  if auth.jwt()->>'iss' is distinct from 'https://qjqorixtkilwsndqayyx.supabase.co/auth/v1'
     or auth.jwt()->>'role' is distinct from 'authenticated' then
    raise exception 'qa_a2_entorno_no_autorizado';
  end if;
  if v_uid is null then raise exception 'qa_a2_no_autenticado'; end if;
  if p_empresa_id is distinct from 'QA-EMP-A' or p_local_id is distinct from 'QA-A2' then
    raise exception 'qa_a2_ambito_invalido';
  end if;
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

  -- Serializes only this simulator's calls for this attempt. The canonical
  -- resolver retains its own operation, attempt, payment and account locks.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_op,0));
  select * into v_i from public.pago_intentos
    where empresa_id='QA-EMP-A' and local_id='QA-A2' and id=p_intento_id;
  if not found then raise exception 'qa_a2_intento_no_encontrado'; end if;
  select * into v_p from public.pagos
    where empresa_id='QA-EMP-A' and local_id='QA-A2' and id=v_i.pago_id;
  if not found then raise exception 'qa_a2_pago_no_encontrado'; end if;
  if v_p.medio is distinct from 'TARJETA' then raise exception 'qa_a2_solo_tarjeta'; end if;
  select * into v_c from public.checkouts
    where empresa_id='QA-EMP-A' and local_id='QA-A2' and id=v_p.checkout_id;
  if not found then raise exception 'qa_a2_checkout_no_encontrado'; end if;
  if v_i.payment_currency_code is distinct from 'EUR'
     or v_p.payment_currency_code is distinct from 'EUR'
     or v_p.sale_currency_code is distinct from 'EUR'
     or v_c.currency_code is distinct from 'EUR' then
    raise exception 'qa_a2_solo_eur';
  end if;
  if p_importe is distinct from v_i.requested_amount
     or p_importe is distinct from v_p.importe_objetivo then
    raise exception 'qa_a2_importe_distinto';
  end if;
  -- Never take over an attempt already owned by a real/different provider.
  if (v_i.provider_code is not null or v_i.provider_reference is not null)
     and (v_i.provider_code is distinct from v_provider
       or v_i.provider_reference is distinct from v_ref) then
    raise exception 'qa_a2_proveedor_ajeno';
  end if;
  if not ((v_i.estado='PENDIENTE' and v_p.estado='PENDIENTE')
    or (v_i.estado=p_resultado and v_p.estado=p_resultado
      and v_i.provider_code=v_provider and v_i.provider_reference=v_ref)) then
    raise exception 'qa_a2_estado_incompatible';
  end if;
  select o.terminal_id into v_terminal from public.abc_operaciones o
    where o.empresa_id='QA-EMP-A' and o.local_id='QA-A2'
      and o.operation_id=v_i.abc_command_id;
  if v_terminal is null then raise exception 'qa_a2_terminal_no_encontrado'; end if;
  -- Conservative outbox gate: never simulate an effect ever claimed by a worker.
  -- NOWAIT avoids waiting for a current claim; SKIP LOCKED claimers cannot take
  -- this row until our transaction ends. An absent row cannot be protected.
  select * into v_effect from public.efectos_pendientes
    where empresa_id='QA-EMP-A' and dedupe_key='pago-intento:'||p_intento_id::text
    for update nowait;
  if not found then raise exception 'qa_a2_efecto_requerido'; end if;
  if v_effect.local_id is distinct from 'QA-A2'
     or v_effect.tipo is distinct from 'PROVIDER_COBRO'
     or v_effect.abc_command_id is distinct from v_i.abc_command_id
     or v_effect.attempt_count is distinct from 0
     or v_effect.last_attempt_at is not null
     or v_effect.locked_at is not null or v_effect.lease_until is not null
     or v_effect.worker_ref is not null
     or not ((v_effect.estado='PENDIENTE' and v_i.estado='PENDIENTE')
       or (v_effect.estado='COMPLETADO' and v_i.estado=p_resultado
         and v_i.provider_code=v_provider and v_i.provider_reference=v_ref)) then
    raise exception 'qa_a2_efecto_no_seguro';
  end if;
  -- This early effect lock reverses canonical ordering. No deadlock-freedom
  -- claim: fail/rollback on contention; use only with payment workers stopped.
  -- Bound subsequent lock waits and restore the caller's setting on success.
  -- Exceptions roll back the transaction-local setting and all economic writes.
  v_lock_timeout := current_setting('lock_timeout');
  perform pg_catalog.set_config('lock_timeout','250ms',true);
  v_amount := case when p_resultado='CONFIRMADO' then p_importe else null end;
  v_result := public.abc_resolver_intento(v_op,'QA-EMP-A','QA-A2',p_intento_id,
    p_resultado,v_provider,v_ref,v_amount,v_amount,v_amount,
    jsonb_build_object('modo','QA_A2_SIMULADO','importe',p_importe,
      'currency_code','EUR','resultado',p_resultado,'motivo',p_motivo));
  if v_result->>'ok' is distinct from 'true' then
    raise exception 'qa_a2_resolucion_no_confirmada';
  end if;
  -- Actor belongs in the audit, not the canonical request hash: a retry by
  -- another authorized owner must not duplicate the original operation.
  insert into public.abc_eventos(empresa_id,local_id,operation_id,aggregate_type,
    aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,
    operating_day,executor_kind,executor_ref)
  select 'QA-EMP-A','QA-A2',v_op,'PAGO',v_p.id::text,'QA_A2_TARJETA_SIMULADA',
    jsonb_build_object('intento_id',p_intento_id,'pago_id',v_p.id,
      'checkout_id',v_c.id,'importe',p_importe,'currency_code','EUR',
      'resultado',p_resultado,'motivo',p_motivo,'modo','QA_A2_SIMULADO'),
    v_uid,v_terminal,now(),v_c.operating_day,'SYSTEM_PROVIDER',v_provider
  where not exists (select 1 from public.abc_eventos e
    where e.empresa_id='QA-EMP-A' and e.local_id='QA-A2'
      and e.operation_id=v_op and e.event_type='QA_A2_TARJETA_SIMULADA');
  perform pg_catalog.set_config('lock_timeout',v_lock_timeout,true);
  return v_result || jsonb_build_object('qa_simulado',true,
    'provider_code',v_provider,'provider_reference',v_ref,'resultado',p_resultado);
end;
$qa_a2$;

revoke all on function public.abc_qa_a2_resolver_tarjeta(text,text,uuid,numeric,text,text)
  from public, anon, service_role;
grant execute on function public.abc_qa_a2_resolver_tarjeta(text,text,uuid,numeric,text,text)
  to authenticated;
comment on function public.abc_qa_a2_resolver_tarjeta(text,text,uuid,numeric,text,text)
  is 'QA ONLY qjqorixtkilwsndqayyx / QA-EMP-A / QA-A2, Propietario, EUR <=5. No gateway.';
notify pgrst, 'reload schema';
commit;
