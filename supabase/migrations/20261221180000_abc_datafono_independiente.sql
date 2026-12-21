-- Tarjeta con datáfono independiente (21/12/2026). Decisiones D20 y D23.
--
-- El negocio cobra con su propio datáfono, que no está conectado al programa. Hasta ahora «Tarjeta» dejaba el pago
-- PENDIENTE y solo podía resolverlo un proveedor conectado (abc_resolver_intento / abc_resolver_reembolso, solo
-- service_role): en producción no había forma de completarlo y además bloqueaba el cierre de caja.
--
-- Aquí el personal declara el resultado:
--   abc_datafono_resolver_cobro      COBRADO / NO_COBRADO      (quien puede cobrar)
--   abc_datafono_resolver_reembolso  DEVUELTO / NO_DEVUELTO    (quien puede confirmar devoluciones, ya aprobadas)
--   abc_datafono_resumen_dia         total declarado del día para cuadrarlo con el cierre del datáfono
--
-- Es una DECLARACIÓN, no una comprobación: queda con proveedor DATAFONO_INDEPENDIENTE, `verificado=false`, sin importe
-- liquidado y con quién lo declaró. No se guarda ningún dato de tarjeta. Los importes, reservas, checkout y aviso
-- pendiente los sigue resolviendo la función de siempre; esta migración no cambia ninguna función existente.

create or replace function private.abc_datafono_texto_seguro(p_texto text, p_max integer)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  -- Admite vacío. Rechaza textos largos, saltos de línea y cualquier cosa que pueda ser un número de tarjeta
  -- (13 o más dígitos seguidos, aunque lleven espacios, puntos o guiones).
  select p_texto is null
      or (length(p_texto) <= p_max
          and p_texto !~ '[[:cntrl:]]'
          and p_texto !~ '([0-9][ .\-]*){13,}');
$function$;
revoke all on function private.abc_datafono_texto_seguro(text,integer) from public, anon, authenticated, service_role;

create or replace function public.abc_datafono_resolver_cobro(
  p_empresa_id text, p_local_id text, p_intento_id uuid, p_importe numeric,
  p_resultado text, p_referencia text default null, p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_provider constant text := 'DATAFONO_INDEPENDIENTE';
  v_resultado text := upper(btrim(coalesce(p_resultado,'')));
  v_referencia text := nullif(btrim(coalesce(p_referencia,'')),'');
  v_motivo text := nullif(btrim(coalesce(p_motivo,'')),'');
  v_estado text;
  v_op text := 'datafono.cobro.'||p_intento_id::text;
  v_intento public.pago_intentos%rowtype;
  v_pago public.pagos%rowtype;
  v_efecto public.efectos_pendientes%rowtype;
  v_terminal uuid;
  v_dia date;
  v_importe numeric;
  v_result jsonb;
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_INICIAR') then
    raise exception 'abc_cobro_no_autorizado';
  end if;
  if p_intento_id is null then raise exception 'datafono_intento_no_encontrado'; end if;
  v_estado := case v_resultado when 'COBRADO' then 'CONFIRMADO' when 'NO_COBRADO' then 'RECHAZADO' end;
  if v_estado is null then raise exception 'datafono_resultado_invalido'; end if;
  if not private.abc_datafono_texto_seguro(v_referencia,40) then raise exception 'datafono_referencia_invalida'; end if;
  if not private.abc_datafono_texto_seguro(v_motivo,200) then raise exception 'datafono_motivo_invalido'; end if;

  -- Dos pulsaciones a la vez: la segunda espera y encuentra el cobro ya resuelto.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_op,0));

  select * into v_intento from public.pago_intentos
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_intento_id;
  if not found then raise exception 'datafono_intento_no_encontrado'; end if;
  select * into v_pago from public.pagos
   where empresa_id=p_empresa_id and local_id=p_local_id and id=v_intento.pago_id;
  if v_pago.medio is distinct from 'TARJETA' then raise exception 'datafono_solo_tarjeta'; end if;
  if p_importe is null or p_importe is distinct from v_intento.requested_amount then
    raise exception 'datafono_importe_distinto';
  end if;

  if v_intento.estado=v_estado and v_intento.provider_code=v_provider then
    return jsonb_build_object('ok',true,'already_resolved',true,'intento_id',p_intento_id,
      'pago_id',v_pago.id,'estado',v_estado,'resultado',v_resultado);
  end if;
  if v_intento.estado<>'PENDIENTE' or v_pago.estado<>'PENDIENTE' then
    raise exception 'datafono_estado_incompatible';
  end if;

  if exists (select 1 from public.abc_cobro_incidencias x
    where x.empresa_id=p_empresa_id and x.local_id=p_local_id and x.intento_id=p_intento_id and x.estado='ABIERTA') then
    raise exception 'datafono_incidencia_abierta';
  end if;

  -- Si un proveedor conectado ha llegado a tocar este cobro, el resultado lo da él, no una declaración.
  select * into v_efecto from public.efectos_pendientes
   where empresa_id=p_empresa_id and dedupe_key='pago-intento:'||p_intento_id::text
   for update;
  if v_intento.provider_code is not null or not found
     or v_efecto.local_id is distinct from p_local_id or v_efecto.estado is distinct from 'PENDIENTE'
     or v_efecto.attempt_count is distinct from 0 or v_efecto.worker_ref is not null then
    raise exception 'datafono_cobro_en_proveedor';
  end if;

  v_importe := case when v_estado='CONFIRMADO' then v_intento.requested_amount end;
  v_result := public.abc_resolver_intento(
    v_op,p_empresa_id,p_local_id,p_intento_id,v_estado,v_provider,'DATAFONO-'||p_intento_id::text,
    v_importe,v_importe,null,
    jsonb_strip_nulls(jsonb_build_object('modo','DECLARADO','verificado',false,'resultado',v_resultado,
      'referencia',v_referencia,'motivo',v_motivo,'declarado_por',auth.uid()))
  );

  select o.terminal_id into v_terminal from public.abc_operaciones o where o.operation_id=v_intento.abc_command_id;
  v_dia := (private.abc_resolver_operating_day_contexto(p_empresa_id,p_local_id,now())->>'operating_day')::date;
  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,
    actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,v_op,'PAGO',v_pago.id::text,'DATAFONO_COBRO_DECLARADO',
    jsonb_strip_nulls(jsonb_build_object('intento_id',p_intento_id,'importe',v_intento.requested_amount,
      'currency_code',v_intento.payment_currency_code,'resultado',v_resultado,
      'referencia',v_referencia,'motivo',v_motivo)),
    auth.uid(),v_terminal,now(),v_dia
  );
  return v_result||jsonb_build_object('resultado',v_resultado);
end $function$;

create or replace function public.abc_datafono_resolver_reembolso(
  p_empresa_id text, p_local_id text, p_reembolso_id uuid, p_importe numeric,
  p_resultado text, p_referencia text default null, p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_provider constant text := 'DATAFONO_INDEPENDIENTE';
  v_resultado text := upper(btrim(coalesce(p_resultado,'')));
  v_referencia text := nullif(btrim(coalesce(p_referencia,'')),'');
  v_motivo text := nullif(btrim(coalesce(p_motivo,'')),'');
  v_estado text;
  v_op text := 'datafono.reembolso.'||p_reembolso_id::text;
  v_reembolso public.reembolsos%rowtype;
  v_pago public.pagos%rowtype;
  v_efecto public.efectos_pendientes%rowtype;
  v_terminal uuid;
  v_dia date;
  v_result jsonb;
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_REEMBOLSO_CONFIRMAR') then
    raise exception 'abc_confirmar_reembolso_no_autorizado';
  end if;
  if p_reembolso_id is null then raise exception 'reembolso_no_encontrado'; end if;
  v_estado := case v_resultado when 'DEVUELTO' then 'CONFIRMADO' when 'NO_DEVUELTO' then 'RECHAZADO' end;
  if v_estado is null then raise exception 'datafono_resultado_invalido'; end if;
  if not private.abc_datafono_texto_seguro(v_referencia,40) then raise exception 'datafono_referencia_invalida'; end if;
  if not private.abc_datafono_texto_seguro(v_motivo,200) then raise exception 'datafono_motivo_invalido'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_op,0));

  select * into v_reembolso from public.reembolsos
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_reembolso_id;
  if not found then raise exception 'reembolso_no_encontrado'; end if;
  select * into v_pago from public.pagos
   where empresa_id=p_empresa_id and local_id=p_local_id and id=v_reembolso.pago_id;
  if v_pago.medio is distinct from 'TARJETA' then raise exception 'datafono_solo_tarjeta'; end if;
  if p_importe is null or p_importe is distinct from v_reembolso.importe_solicitado then
    raise exception 'datafono_importe_distinto';
  end if;

  if v_reembolso.estado=v_estado and v_reembolso.provider_code=v_provider then
    return jsonb_build_object('ok',true,'already_resolved',true,'reembolso_id',p_reembolso_id,
      'estado',v_estado,'resultado',v_resultado);
  end if;
  if v_reembolso.estado<>'PENDIENTE' then raise exception 'datafono_estado_incompatible'; end if;
  if v_reembolso.aprobado_at is null then raise exception 'datafono_reembolso_sin_aprobar'; end if;

  -- Solo se devuelve por el datáfono lo que se cobró por el datáfono.
  if not exists (select 1 from public.pago_intentos i
    where i.empresa_id=p_empresa_id and i.local_id=p_local_id and i.pago_id=v_pago.id
      and i.estado='CONFIRMADO' and i.provider_code=v_provider) then
    raise exception 'datafono_cobro_no_declarado';
  end if;

  select * into v_efecto from public.efectos_pendientes
   where empresa_id=p_empresa_id and dedupe_key='reembolso:'||p_reembolso_id::text
   for update;
  if v_reembolso.provider_code is not null or not found
     or v_efecto.local_id is distinct from p_local_id or v_efecto.estado is distinct from 'PENDIENTE'
     or v_efecto.attempt_count is distinct from 0 or v_efecto.worker_ref is not null then
    raise exception 'datafono_cobro_en_proveedor';
  end if;

  v_dia := (private.abc_resolver_operating_day_contexto(p_empresa_id,p_local_id,now())->>'operating_day')::date;
  v_result := public.abc_resolver_reembolso(
    v_op,p_empresa_id,p_local_id,p_reembolso_id,v_estado,v_provider,'DATAFONO-'||p_reembolso_id::text,
    jsonb_strip_nulls(jsonb_build_object('modo','DECLARADO','verificado',false,'resultado',v_resultado,
      'referencia',v_referencia,'motivo',v_motivo,'declarado_por',auth.uid())),
    v_dia
  );

  select o.terminal_id into v_terminal from public.abc_operaciones o where o.operation_id=v_reembolso.abc_command_id;
  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,
    actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,v_op,'REEMBOLSO',p_reembolso_id::text,'DATAFONO_REEMBOLSO_DECLARADO',
    jsonb_strip_nulls(jsonb_build_object('pago_id',v_pago.id,'importe',v_reembolso.importe_solicitado,
      'currency_code',v_reembolso.payment_currency_code,'resultado',v_resultado,
      'referencia',v_referencia,'motivo',v_motivo)),
    auth.uid(),v_terminal,now(),v_dia
  );
  return v_result||jsonb_build_object('resultado',v_resultado);
end $function$;

create or replace function public.abc_datafono_resumen_dia(
  p_empresa_id text, p_local_id text, p_operating_day date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_dia date;
  v_result jsonb;
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR') then
    raise exception 'abc_caja_no_autorizado';
  end if;
  v_dia := coalesce(p_operating_day,
    (private.abc_resolver_operating_day_contexto(p_empresa_id,p_local_id,now())->>'operating_day')::date);

  -- El día es el de la declaración (cuando pasó por el datáfono), no el de la venta: así cuadra con su cierre.
  select jsonb_build_object(
      'ok',true,'operating_day',v_dia,
      'cobrado',coalesce(sum(x.importe) filter (where x.tipo='COBRADO'),0),
      'cobros',count(*) filter (where x.tipo='COBRADO'),
      'devuelto',coalesce(sum(x.importe) filter (where x.tipo='DEVUELTO'),0),
      'devoluciones',count(*) filter (where x.tipo='DEVUELTO'),
      'neto',coalesce(sum(case x.tipo when 'COBRADO' then x.importe when 'DEVUELTO' then -x.importe end),0))
    into v_result
    from (
      select e.payload->>'resultado' tipo,(e.payload->>'importe')::numeric importe
        from public.abc_eventos e
       where e.empresa_id=p_empresa_id and e.local_id=p_local_id and e.operating_day=v_dia
         and e.event_type in ('DATAFONO_COBRO_DECLARADO','DATAFONO_REEMBOLSO_DECLARADO')
    ) x;

  return v_result||jsonb_build_object('pendientes',(
    select count(*) from public.pagos p
     where p.empresa_id=p_empresa_id and p.local_id=p_local_id
       and p.medio='TARJETA' and p.estado='PENDIENTE'));
end $function$;

revoke all on function public.abc_datafono_resolver_cobro(text,text,uuid,numeric,text,text,text) from public, anon, service_role;
revoke all on function public.abc_datafono_resolver_reembolso(text,text,uuid,numeric,text,text,text) from public, anon, service_role;
revoke all on function public.abc_datafono_resumen_dia(text,text,date) from public, anon, service_role;
grant execute on function public.abc_datafono_resolver_cobro(text,text,uuid,numeric,text,text,text) to authenticated;
grant execute on function public.abc_datafono_resolver_reembolso(text,text,uuid,numeric,text,text,text) to authenticated;
grant execute on function public.abc_datafono_resumen_dia(text,text,date) to authenticated;

notify pgrst, 'reload schema';
