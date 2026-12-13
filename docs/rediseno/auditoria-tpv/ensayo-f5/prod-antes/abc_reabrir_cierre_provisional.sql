-- Definición VIVA en producción (flqercbgpgmmfaakrwkc), leída con pg_get_functiondef el 12/12/2026.
-- md5(pg_get_functiondef) = 61e879c48a872921b50c6e47313be063
-- Ojo: exige ABC_CIERRE_REABRIR (permiso configurable de pieza 5; por defecto solo Propietario).
CREATE OR REPLACE FUNCTION public.abc_reabrir_cierre_provisional(p_operation_id text, p_empresa_id text, p_local_id text, p_session_id uuid, p_terminal_id uuid, p_motivo text, p_operating_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cmd jsonb;
  v_result jsonb;
  v_cierre public.caja_cierres%rowtype;
  v_motivo text:=nullif(btrim(coalesce(p_motivo,'')),'');
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CIERRE_REABRIR') then raise exception 'abc_caja_no_autorizado'; end if;
  if v_motivo is null or p_session_id is null or p_terminal_id is null or p_operating_day is null then raise exception 'reapertura_motivo_requerido'; end if;
  v_cmd:=private.abc_operacion_iniciar(p_operation_id,p_empresa_id,p_local_id,'ABC_REABRIR_CIERRE_PROVISIONAL',jsonb_build_object('session_id',p_session_id,'terminal_id',p_terminal_id,'motivo',v_motivo,'operating_day',p_operating_day),p_terminal_id);
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;
  select * into v_cierre from public.caja_cierres c where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.session_id=p_session_id and c.estado='PROVISIONAL' for update;
  if not found then raise exception 'cierre_provisional_no_encontrado'; end if;
  perform 1 from public.caja_sesiones s where s.empresa_id=p_empresa_id and s.local_id=p_local_id and s.id=p_session_id and s.estado='CIERRE_PROVISIONAL' for update;
  if not found then raise exception 'sesion_no_provisional'; end if;
  update public.caja_cierres set estado='CANCELADO',version=version+1,finalizado_por=auth.uid(),completed_at=now(),expected_snapshot=expected_snapshot||jsonb_build_object('reopened',true,'reopen_reason',v_motivo,'reopened_at',now()) where id=v_cierre.id;
  update public.caja_sesiones set estado='ABIERTA',version=version+1 where empresa_id=p_empresa_id and local_id=p_local_id and id=p_session_id;
  insert into public.abc_eventos(empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day)
  values(p_empresa_id,p_local_id,p_operation_id,'CAJA_SESION',p_session_id::text,'CAJA_SESION_REABIERTA',jsonb_build_object('cierre_id',v_cierre.id,'motivo',v_motivo),auth.uid(),p_terminal_id,now(),p_operating_day);
  v_result:=jsonb_build_object('ok',true,'session_id',p_session_id,'cierre_id',v_cierre.id,'estado','ABIERTA','motivo',v_motivo);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin perform private.abc_operacion_fallar(p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm)); exception when others then null; end;
  raise;
end $function$;

-- Permisos vivos en producción: {postgres=X, authenticated=X}
revoke all on function public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date) from public,anon,authenticated,service_role;
grant execute on function public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date) to authenticated;
