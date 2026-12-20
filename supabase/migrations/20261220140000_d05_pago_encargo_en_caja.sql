-- D-05 (decisión del propietario, 20/12/2026): la señal de un encargo cobrada en efectivo, y su devolución en
-- efectivo, entran en el arqueo de la caja.
--
-- Hasta ahora registrar_pago_encargo y revertir_pago_encargo solo escribían en pagos_encargo; el arqueo suma
-- únicamente caja_operaciones de la sesión, así que el dinero de la señal estaba en el cajón pero no en el arqueo.
--
-- Dos funciones nuevas envuelven a las existentes SIN cambiarlas (las demás llamadas siguen igual):
--   * abc_cobrar_pago_encargo_caja: si el medio es efectivo, exige una sesión de caja ABIERTA vinculada al terminal y,
--     en la misma transacción, registra el pago (registrar_pago_encargo) y una ENTRADA de caja (categoría COBRO_ENCARGO).
--     Con otro medio solo registra el pago, como antes.
--   * abc_revertir_pago_encargo_caja: si el pago original fue en efectivo, exige la sesión abierta y, en la misma
--     transacción, registra el reverso (revertir_pago_encargo) y un REEMBOLSO en efectivo (categoría DEVOLUCION_ENCARGO)
--     en la sesión actual: el dinero sale del cajón de hoy aunque la señal se cobrara otro día o antes de este cambio.
--     Con otro medio solo registra el reverso.
-- O se registran las dos cosas o ninguna. Repetir la misma petición no duplica nada: el pago y el reverso ya son
-- idempotentes por operation_id, y el movimiento de caja es uno por pago (origen PAGO_ENCARGO + id del pago).
-- La devolución parcial queda para después (D-05, segunda parte).
--
-- Contrato: tests/rediseno/d05-pago-encargo-caja-pglite-contract.mjs

do $pre$
begin
  if to_regprocedure('public.registrar_pago_encargo(text,text,text,text,text,text,numeric,date,text,jsonb)') is null
     or to_regprocedure('public.revertir_pago_encargo(text,text,text,text)') is null
     or to_regprocedure('private.abc_tiene_capacidad(text,text,text)') is null
     or to_regprocedure('private.la_tiene_local(text,text)') is null
     or to_regclass('public.caja_operaciones') is null
     or to_regclass('public.caja_sesiones') is null
     or to_regclass('public.caja_sesion_terminales') is null
     or to_regclass('public.pagos_encargo') is null then
    raise exception 'D05_PREFLIGHT_FALLO: falta una dependencia';
  end if;
  if to_regprocedure('public.abc_cobrar_pago_encargo_caja(text,text,text,text,text,text,numeric,date,text,jsonb,uuid)') is not null
     or to_regprocedure('public.abc_revertir_pago_encargo_caja(text,text,text,text,uuid)') is not null then
    raise exception 'D05_PREFLIGHT_FALLO: las funciones ya existen';
  end if;
end $pre$;

-- Sesión ABIERTA del terminal en el local, con su caja, moneda y día operativo (los del fondo inicial).
create function private.d05_sesion_caja_terminal(p_empresa_id text, p_local_id text, p_terminal_id uuid)
returns table(session_id uuid, caja_id uuid, currency_code text, operating_day date)
language plpgsql
security definer
set search_path to ''
as $fn$
begin
  if p_terminal_id is null then raise exception 'sesion_caja_no_abierta'; end if;
  return query
  select s.id, s.caja_id,
         coalesce(f.currency_code,'EUR')::text,
         coalesce(f.operating_day,current_date)
    from public.caja_sesion_terminales st
    join public.caja_sesiones s
      on s.empresa_id=st.empresa_id and s.local_id=st.local_id and s.id=st.session_id
    left join lateral (
      select co.currency_code, co.operating_day
        from public.caja_operaciones co
       where co.empresa_id=s.empresa_id and co.local_id=s.local_id and co.session_id=s.id
         and co.categoria='FONDO_INICIAL'
       order by co.created_at
       limit 1
    ) f on true
   where st.empresa_id=p_empresa_id and st.local_id=p_local_id
     and st.terminal_id=p_terminal_id and st.hasta is null
     and s.estado='ABIERTA'
   order by st.desde desc
   limit 1
   for update of s;
  if not found then raise exception 'sesion_caja_no_abierta'; end if;
end $fn$;

revoke all on function private.d05_sesion_caja_terminal(text,text,uuid) from public, anon, authenticated, service_role;

create function private.d05_es_efectivo(p_medio text)
returns boolean
language sql
immutable
set search_path to ''
as $fn$ select upper(btrim(coalesce(p_medio,''))) = 'EFECTIVO' $fn$;

revoke all on function private.d05_es_efectivo(text) from public, anon, authenticated, service_role;

create function public.abc_cobrar_pago_encargo_caja(
  p_id text, p_operation_id text, p_encargo_id text, p_empresa_id text, p_local_id text,
  p_concepto text, p_importe numeric, p_fecha date, p_medio_pago text, p_datos jsonb, p_terminal_id uuid
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_res jsonb;
  v_pago jsonb;
  v_ses record;
  v_importe numeric;
  v_caja_op text;
  v_existente public.caja_operaciones%rowtype;
begin
  if auth.uid() is null then raise exception 'pago_encargo_no_autorizado'; end if;

  if not private.d05_es_efectivo(p_medio_pago) then
    v_res := public.registrar_pago_encargo(p_id,p_operation_id,p_encargo_id,p_empresa_id,p_local_id,
                                           p_concepto,p_importe,p_fecha,p_medio_pago,p_datos);
    return v_res || jsonb_build_object('caja_operation_id',null);
  end if;

  if not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_INICIAR') then
    raise exception 'pago_encargo_no_autorizado';
  end if;

  -- Repetición: el movimiento de caja ya existe (aunque la sesión se haya cerrado después). El pago repite su resultado.
  select * into v_existente from public.caja_operaciones co
   where co.empresa_id=p_empresa_id and co.local_id=p_local_id
     and co.origen_tipo='PAGO_ENCARGO' and co.origen_id=p_id;
  if found then
    v_res := public.registrar_pago_encargo(p_id,p_operation_id,p_encargo_id,p_empresa_id,p_local_id,
                                           p_concepto,p_importe,p_fecha,p_medio_pago,p_datos);
    return v_res || jsonb_build_object('caja_operation_id',v_existente.operation_id,
                                       'caja_session_id',v_existente.session_id,'caja_replayed',true);
  end if;

  select * into v_ses from private.d05_sesion_caja_terminal(p_empresa_id,p_local_id,p_terminal_id);

  v_res := public.registrar_pago_encargo(p_id,p_operation_id,p_encargo_id,p_empresa_id,p_local_id,
                                         p_concepto,p_importe,p_fecha,p_medio_pago,p_datos);
  v_pago := v_res->'pago';
  v_importe := (v_pago->>'importe')::numeric;

  v_caja_op := 'abc.encargo.cobro.'||md5(p_empresa_id||'|'||p_local_id||'|'||p_id);
  insert into public.caja_operaciones(
    operation_id,tipo,empresa_id,local_id,fecha,importe,efecto_efectivo,medio_pago,
    concepto,origen_tipo,origen_id,payload,actor_user_id,caja_id,
    session_id,terminal_id,currency_code,operating_day,occurred_at,categoria
  ) values (
    v_caja_op,'ENTRADA',p_empresa_id,p_local_id,v_ses.operating_day,
    v_importe,v_importe,'EFECTIVO',
    case upper(coalesce(v_pago->>'concepto','')) when 'SEÑAL' then 'Señal de encargo'
      when 'RESTO_ENTREGA' then 'Resto de encargo' else 'Cobro de encargo' end,
    'PAGO_ENCARGO',p_id,
    jsonb_build_object('encargo_id',p_encargo_id,'pago_id',p_id,'concepto',v_pago->>'concepto'),
    auth.uid(),v_ses.caja_id,v_ses.session_id,p_terminal_id,v_ses.currency_code,v_ses.operating_day,now(),
    'COBRO_ENCARGO'
  );

  return v_res || jsonb_build_object('caja_operation_id',v_caja_op,'caja_session_id',v_ses.session_id,
                                     'caja_replayed',false);
end $fn$;

create function public.abc_revertir_pago_encargo_caja(
  p_id text, p_operation_id text, p_pago_id text, p_motivo text, p_terminal_id uuid
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_original public.pagos_encargo%rowtype;
  v_res jsonb;
  v_ses record;
  v_caja_op text;
  v_existente public.caja_operaciones%rowtype;
begin
  if auth.uid() is null then raise exception 'reverso_pago_encargo_no_autorizado'; end if;

  select * into v_original from public.pagos_encargo where id=p_pago_id and estado='CONFIRMADO';
  if not found or not private.d05_es_efectivo(v_original.medio_pago)
     or not private.la_tiene_local(v_original.empresa_id,v_original.local_id) then
    -- Sin pago, no en efectivo o de un local ajeno: el reverso de siempre decide y da sus propios errores.
    v_res := public.revertir_pago_encargo(p_id,p_operation_id,p_pago_id,p_motivo);
    return v_res || jsonb_build_object('caja_operation_id',null);
  end if;

  select * into v_existente from public.caja_operaciones co
   where co.empresa_id=v_original.empresa_id and co.local_id=v_original.local_id
     and co.origen_tipo='PAGO_ENCARGO_REVERSO' and co.origen_id=p_id;
  if found then
    v_res := public.revertir_pago_encargo(p_id,p_operation_id,p_pago_id,p_motivo);
    return v_res || jsonb_build_object('caja_operation_id',v_existente.operation_id,
                                       'caja_session_id',v_existente.session_id,'caja_replayed',true);
  end if;

  select * into v_ses from private.d05_sesion_caja_terminal(v_original.empresa_id,v_original.local_id,p_terminal_id);

  v_res := public.revertir_pago_encargo(p_id,p_operation_id,p_pago_id,p_motivo);

  v_caja_op := 'abc.encargo.devolucion.'||md5(v_original.empresa_id||'|'||v_original.local_id||'|'||p_id);
  insert into public.caja_operaciones(
    operation_id,tipo,empresa_id,local_id,fecha,importe,efecto_efectivo,medio_pago,
    concepto,origen_tipo,origen_id,payload,actor_user_id,caja_id,
    session_id,terminal_id,currency_code,operating_day,occurred_at,categoria
  ) values (
    v_caja_op,'REEMBOLSO',v_original.empresa_id,v_original.local_id,v_ses.operating_day,
    v_original.importe,-v_original.importe,'EFECTIVO',
    case upper(v_original.concepto) when 'SEÑAL' then 'Devolución de señal de encargo'
      else 'Devolución de cobro de encargo' end,
    'PAGO_ENCARGO_REVERSO',p_id,
    jsonb_build_object('encargo_id',v_original.encargo_id,'pago_id',p_pago_id,'reverso_id',p_id,
                       'motivo',btrim(coalesce(p_motivo,''))),
    auth.uid(),v_ses.caja_id,v_ses.session_id,p_terminal_id,v_ses.currency_code,v_ses.operating_day,now(),
    'DEVOLUCION_ENCARGO'
  );

  return v_res || jsonb_build_object('caja_operation_id',v_caja_op,'caja_session_id',v_ses.session_id,
                                     'caja_replayed',false);
end $fn$;

revoke all on function public.abc_cobrar_pago_encargo_caja(text,text,text,text,text,text,numeric,date,text,jsonb,uuid) from public, anon, authenticated, service_role;
revoke all on function public.abc_revertir_pago_encargo_caja(text,text,text,text,uuid) from public, anon, authenticated, service_role;
grant execute on function public.abc_cobrar_pago_encargo_caja(text,text,text,text,text,text,numeric,date,text,jsonb,uuid) to authenticated;
grant execute on function public.abc_revertir_pago_encargo_caja(text,text,text,text,uuid) to authenticated;
