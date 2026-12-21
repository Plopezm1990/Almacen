-- Espacios por local · endurecimiento documental de PM12.
-- QA primero. El cierre documental y su cancelación no modifican existencias.

create or replace function public.pm12_cerrar_conteo(p_empresa_id text, p_local_id text, p_conteo jsonb)
returns jsonb
language plpgsql
security definer
set search_path='public','auth','private','pg_temp'
as $$
declare
  v_id text;
  v_responsable_id text;
  v_responsable_nombre text;
  v_cerrado_en timestamptz;
  v_empleado public.empleados%rowtype;
  v_existente public.pm12_conteo_cierres%rowtype;
  v_conteo jsonb;
  v_cierre jsonb;
  v_responsables jsonb;
  v_audit_id text;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) or coalesce(private.la_rol(),'') <> 'Propietario' then
    raise exception 'cierre_no_autorizado';
  end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos'
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false)
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if jsonb_typeof(p_conteo) is distinct from 'object' then raise exception 'conteo_invalido'; end if;
  v_id:=nullif(btrim(p_conteo->>'id'),'');
  if v_id is null or p_conteo->>'empresaId' is distinct from p_empresa_id or p_conteo->>'localId' is distinct from p_local_id
     or coalesce((p_conteo->>'completado')::boolean,false) is not true
     or coalesce(p_conteo->>'estado','') not in ('COMPLETADO','PARCIAL') then
    raise exception 'conteo_invalido';
  end if;
  v_responsable_id:=coalesce(nullif(btrim(p_conteo->'cierre'->>'responsableId'),''),nullif(btrim(p_conteo->'responsables'->>'contadoPorId'),''));
  if v_responsable_id is null then raise exception 'responsable_obligatorio'; end if;
  select * into v_empleado from public.empleados where id=v_responsable_id and empresa_id=p_empresa_id and local_id=p_local_id and estado='activo' for share;
  if not found then raise exception 'responsable_no_valido'; end if;
  v_responsable_nombre:=coalesce(nullif(btrim(p_conteo->'cierre'->>'responsableNombre'),''),v_empleado.nombre);
  if v_responsable_nombre is distinct from v_empleado.nombre then raise exception 'responsable_no_valido'; end if;

  -- Para un replay sin fecha enviada se reutiliza la fecha autoritativa existente.
  select * into v_existente from public.pm12_conteo_cierres
   where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=v_id for update;
  v_cerrado_en:=coalesce(nullif(p_conteo->>'cerradoEn','')::timestamptz, v_existente.cerrado_en, now());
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
  values(v_audit_id,current_date,jsonb_build_object('accion','Finalizar conteo','conteoId',v_id,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en,'estado',v_conteo->>'estado'),p_empresa_id,p_local_id,auth.uid())
  on conflict(id) do nothing;
  return jsonb_build_object('ok',true,'replayed',false,'conteo',v_conteo,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en);
end;
$$;

create or replace function public.pm12_cancelar_conteo(p_empresa_id text, p_local_id text, p_conteo_id text, p_cancelacion jsonb)
returns jsonb
language plpgsql
security definer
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
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) or coalesce(private.la_rol(),'') <> 'Propietario' then raise exception 'cancelacion_no_autorizada'; end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos' or nullif(btrim(p_conteo_id),'') is null
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false) or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then raise exception 'contexto_no_autorizado'; end if;
  if jsonb_typeof(p_cancelacion) is distinct from 'object' then raise exception 'cancelacion_incompleta'; end if;
  v_motivo:=nullif(btrim(p_cancelacion->>'motivo'),'');
  v_responsable:=nullif(btrim(p_cancelacion->>'responsable'),'');
  if v_motivo is null or v_responsable is null then raise exception 'cancelacion_incompleta'; end if;
  select * into v_existente from public.pm12_conteo_cierres where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_conteo_id for update;
  if not found then raise exception 'conteo_no_encontrado'; end if;
  v_documento:=v_existente.conteo;
  if coalesce(v_documento->>'estado','')='CANCELADO' then return jsonb_build_object('ok',true,'replayed',true,'cancelado',true,'conteo',v_documento); end if;
  if coalesce((v_documento->>'ajustesAplicados')::boolean,false) or nullif(v_documento->>'ajustesOperationId','') is not null then raise exception 'conteo_ya_aplicado'; end if;
  v_cancelado_en:=now();
  v_documento:=v_documento||jsonb_build_object('estado','CANCELADO','cancelado',true,'canceladoEn',v_cancelado_en,'motivoCancelacion',v_motivo,'responsableCancelacion',v_responsable,'cancelacion',p_cancelacion||jsonb_build_object('actorId',auth.uid(),'canceladoEn',v_cancelado_en));
  update public.pm12_conteo_cierres set conteo=v_documento where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_conteo_id;
  v_audit_id:='pm12-cancelar-conteo:'||p_empresa_id||':'||p_local_id||':'||p_conteo_id;
  insert into public.auditoria_registro(id,fecha,datos,empresa_id,local_id,actor_user_id)
  values(v_audit_id,current_date,jsonb_build_object('accion','Cancelar conteo','conteoId',p_conteo_id,'motivo',v_motivo,'responsable',v_responsable,'canceladoEn',v_cancelado_en),p_empresa_id,p_local_id,auth.uid())
  on conflict(id) do nothing;
  return jsonb_build_object('ok',true,'replayed',false,'cancelado',true,'conteo',v_documento);
end;
$$;

revoke all on function public.pm12_cerrar_conteo(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pm12_cerrar_conteo(text,text,jsonb) to authenticated;
revoke all on function public.pm12_cancelar_conteo(text,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pm12_cancelar_conteo(text,text,text,jsonb) to authenticated;
