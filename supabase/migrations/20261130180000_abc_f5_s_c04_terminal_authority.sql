-- ABC F5 Fase S. Refuerza la autoridad del servidor en operaciones de cierre.
-- QA candidate: el terminal que finaliza o reabre debe seguir vinculado a la
-- sesión. No aplicar a producción en este PR.

do $$
begin
  if to_regclass('public.caja_sesiones') is null
     or to_regclass('public.caja_cierres') is null
     or to_regclass('public.caja_conteos') is null
     or to_regclass('public.caja_sesion_terminales') is null
     or to_regprocedure('private.abc_tiene_capacidad(text,text,text)') is null
     or to_regprocedure('private.abc_operacion_iniciar(text,text,text,text,jsonb,uuid)') is null
     or to_regprocedure('private.abc_operacion_completar(text,jsonb)') is null
     or to_regprocedure('private.abc_operacion_fallar(text,jsonb)') is null
     or to_regprocedure('private.abc_c04_bloqueos_cierre(text,text,uuid)') is null then
    raise exception 'ABC_F5_S_C04_TERMINAL_PREFLIGHT_FALLO';
  end if;
end $$;

create or replace function public.abc_finalizar_cierre_sesion_caja(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_session_id uuid,
  p_terminal_id uuid,
  p_currency_code text,
  p_operating_day date
)
returns jsonb
language plpgsql
volatile
security definer
set search_path=''
as $$
declare
  v_cmd jsonb;
  v_result jsonb;
  v_cierre public.caja_cierres%rowtype;
  v_counted numeric(24,8);
  v_expected numeric(24,8);
  v_difference numeric(24,8);
  v_blockers jsonb;
  v_currency text:=upper(btrim(coalesce(p_currency_code,'')));
  v_terminales_liberados integer:=0;
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR') then
    raise exception 'abc_caja_no_autorizado';
  end if;
  if v_currency !~ '^[A-Z]{3}$' or p_session_id is null or p_terminal_id is null or p_operating_day is null then
    raise exception 'cierre_final_parametros_invalidos';
  end if;
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_FINALIZAR_CIERRE_SESION',
    jsonb_build_object('session_id',p_session_id,'terminal_id',p_terminal_id,'currency_code',v_currency,'operating_day',p_operating_day),p_terminal_id
  );
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;
  if not exists (
    select 1 from public.caja_sesion_terminales st
     where st.empresa_id=p_empresa_id and st.local_id=p_local_id
       and st.session_id=p_session_id and st.terminal_id=p_terminal_id and st.hasta is null
  ) then raise exception 'terminal_no_vinculado_sesion'; end if;
  select * into v_cierre from public.caja_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.session_id=p_session_id and c.estado='PROVISIONAL' for update;
  if not found then raise exception 'cierre_provisional_no_encontrado'; end if;
  perform 1 from public.caja_sesiones s
   where s.empresa_id=p_empresa_id and s.local_id=p_local_id and s.id=p_session_id and s.estado='CIERRE_PROVISIONAL' for update;
  if not found then raise exception 'sesion_no_provisional'; end if;
  v_blockers:=private.abc_c04_bloqueos_cierre(p_empresa_id,p_local_id,p_session_id);
  if jsonb_array_length(v_blockers)>0 then raise exception 'cierre_definitivo_bloqueado:%',v_blockers::text; end if;
  select cc.counted_amount into v_counted from public.caja_conteos cc
   where cc.cierre_id=v_cierre.id and cc.currency_code=v_currency order by cc.numero desc limit 1;
  if v_counted is null then raise exception 'conteo_cierre_faltante'; end if;
  v_expected:=round(coalesce((select sum(coalesce(co.efecto_efectivo,0)) from public.caja_operaciones co
    where co.empresa_id=p_empresa_id and co.local_id=p_local_id and co.session_id=p_session_id
      and upper(coalesce(co.currency_code,v_currency))=v_currency),0),8)::numeric(24,8);
  v_difference:=(v_counted-v_expected)::numeric(24,8);
  update public.caja_cierres set estado='FINAL',version=version+1,finalizado_por=auth.uid(),completed_at=now(),
    expected_snapshot=expected_snapshot||jsonb_build_object('expected_amount',v_expected,'counted_amount',v_counted,'difference',v_difference,'finalized_at',now())
   where id=v_cierre.id;
  update public.caja_sesiones set estado='CERRADA_FINAL',cerrada_at=now(),version=version+1
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_session_id;
  update public.caja_sesion_terminales set hasta=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and session_id=p_session_id and hasta is null;
  get diagnostics v_terminales_liberados = row_count;
  update public.caja_sesion_responsables set hasta=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and session_id=p_session_id and hasta is null;
  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'CAJA_SESION',p_session_id::text,'CAJA_SESION_CERRADA',
    jsonb_build_object('cierre_id',v_cierre.id,'expected_amount',v_expected,'counted_amount',v_counted,'difference',v_difference,
      'terminales_liberados',v_terminales_liberados),auth.uid(),p_terminal_id,now(),p_operating_day
  );
  v_result:=jsonb_build_object('ok',true,'session_id',p_session_id,'cierre_id',v_cierre.id,'estado','CERRADA_FINAL',
    'expected_amount',v_expected,'counted_amount',v_counted,'difference',v_difference,'terminales_liberados',v_terminales_liberados);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin
    perform private.abc_operacion_fallar(p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm));
  exception when others then null; end;
  raise;
end $$;

create or replace function public.abc_reabrir_cierre_provisional(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_session_id uuid,
  p_terminal_id uuid,
  p_motivo text,
  p_operating_day date
)
returns jsonb
language plpgsql
volatile
security definer
set search_path=''
as $$
declare
  v_cmd jsonb;
  v_result jsonb;
  v_cierre public.caja_cierres%rowtype;
  v_motivo text:=nullif(btrim(coalesce(p_motivo,'')), '');
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR') then
    raise exception 'abc_caja_no_autorizado';
  end if;
  if v_motivo is null or p_session_id is null or p_terminal_id is null or p_operating_day is null then
    raise exception 'reapertura_motivo_requerido';
  end if;
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_REABRIR_CIERRE_PROVISIONAL',
    jsonb_build_object('session_id',p_session_id,'terminal_id',p_terminal_id,'motivo',v_motivo,'operating_day',p_operating_day),p_terminal_id
  );
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;
  if not exists (
    select 1 from public.caja_sesion_terminales st
     where st.empresa_id=p_empresa_id and st.local_id=p_local_id
       and st.session_id=p_session_id and st.terminal_id=p_terminal_id and st.hasta is null
  ) then raise exception 'terminal_no_vinculado_sesion'; end if;
  select * into v_cierre from public.caja_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.session_id=p_session_id and c.estado='PROVISIONAL' for update;
  if not found then raise exception 'cierre_provisional_no_encontrado'; end if;
  perform 1 from public.caja_sesiones s
   where s.empresa_id=p_empresa_id and s.local_id=p_local_id and s.id=p_session_id and s.estado='CIERRE_PROVISIONAL' for update;
  if not found then raise exception 'sesion_no_provisional'; end if;
  update public.caja_cierres set estado='CANCELADO',version=version+1,finalizado_por=auth.uid(),completed_at=now(),
    expected_snapshot=expected_snapshot||jsonb_build_object('reopened',true,'reopen_reason',v_motivo,'reopened_at',now())
   where id=v_cierre.id;
  update public.caja_sesiones set estado='ABIERTA',version=version+1
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_session_id;
  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'CAJA_SESION',p_session_id::text,'CAJA_SESION_REABIERTA',
    jsonb_build_object('cierre_id',v_cierre.id,'motivo',v_motivo),auth.uid(),p_terminal_id,now(),p_operating_day
  );
  v_result:=jsonb_build_object('ok',true,'session_id',p_session_id,'cierre_id',v_cierre.id,'estado','ABIERTA','motivo',v_motivo);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin
    perform private.abc_operacion_fallar(p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm));
  exception when others then null; end;
  raise;
end $$;

revoke all on function public.abc_finalizar_cierre_sesion_caja(text,text,text,uuid,uuid,text,date)
  from public,anon,authenticated,service_role;
grant execute on function public.abc_finalizar_cierre_sesion_caja(text,text,text,uuid,uuid,text,date) to authenticated;
revoke all on function public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date)
  from public,anon,authenticated,service_role;
grant execute on function public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date) to authenticated;

comment on function public.abc_finalizar_cierre_sesion_caja(text,text,text,uuid,uuid,text,date)
  is 'F5 Fase S QA: finaliza de forma idempotente y solo desde un terminal activo de la sesión; libera todos los terminales.';
comment on function public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date)
  is 'F5 Fase S QA: reabre con motivo, idempotencia y terminal activo vinculado a la sesión.';
