-- PR 260 · prueba autenticada en QA-A2 con el local en ACTIVO (21/12/2026).
-- Al cerrar un conteo, public.pm12_cerrar_conteo guardaba cerradoEn como timestamptz
-- dentro del documento jsonb, que sale como «2026-12-21T02:14:21.849+00:00». La pantalla
-- y el servidor construyen con esa hora el identificador del ajuste
-- (pm12-ajuste-conteo:<id>:<cerradoEn>) y el de cancelación, y pm08_validar_operation_id
-- no admite «+». Resultado: aplicar los ajustes de cualquier conteo cerrado fallaba con
-- operation_id_invalido. Esta migración redefine solo pm12_cerrar_conteo y cambia solo el
-- formato de cerradoEn dentro del documento: UTC con «Z» y milisegundos, el mismo que
-- Date.toISOString(). La columna cerrado_en sigue siendo timestamptz.
-- Documentos cerrados antes con «+00:00»: repetir su cierre da operation_id_conflict, como
-- cualquier cierre con contenido distinto; en producción hay 0 cierres (consulta 21/12/2026).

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
  v_cerrado_txt text;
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
  -- La hora de cierre forma parte de los identificadores de ajuste y de cancelación
  -- (pm12-ajuste-conteo:<id>:<cerradoEn>). Un timestamptz dentro de jsonb sale con
  -- «+00:00» y pm08_validar_operation_id no admite «+»; por eso se guarda en UTC con «Z»,
  -- igual que Date.toISOString() del navegador.
  v_cerrado_txt:=to_char(v_cerrado_en at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_responsables:=coalesce(p_conteo->'responsables','{}'::jsonb)||jsonb_build_object('contadoPorId',v_empleado.id,'contadoPor',v_empleado.nombre);
  v_cierre:=coalesce(p_conteo->'cierre','{}'::jsonb)||jsonb_build_object('actorId',v_empleado.id,'actorNombre',v_empleado.nombre,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_txt);
  v_conteo:=p_conteo||jsonb_build_object('empresaId',p_empresa_id,'localId',p_local_id,'completado',true,'cerradoEn',v_cerrado_txt,'responsables',v_responsables,'cierre',v_cierre);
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

revoke all on function public.pm12_cerrar_conteo(text,text,jsonb) from public,anon;
grant execute on function public.pm12_cerrar_conteo(text,text,jsonb) to authenticated;
