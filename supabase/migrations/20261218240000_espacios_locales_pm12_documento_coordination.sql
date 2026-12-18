-- Espacios por local · coordinación transaccional del documento PM12.
-- QA primero. Cierra la carrera entre aplicar inventario y cancelar el documento.

create or replace function private.pm12_normalizar_intencion_conteo(p_conteo jsonb)
returns jsonb
language sql
immutable
set search_path='pg_catalog','public','pg_temp'
as $$
  with espacios as (
    select coalesce(jsonb_agg(to_jsonb(x) order by x), '[]'::jsonb) as ids
      from (select distinct value::text as x from jsonb_array_elements_text(coalesce(p_conteo->'espaciosIds','[]'::jsonb))) q
  ), items as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'productoId',i->>'productoId',
      'espacioId',i->>'espacioId',
      'conteo',case
        when nullif(btrim(i->>'conteo'),'') is null then null
        when replace(btrim(i->>'conteo'),',','.') ~ '^-?[0-9]+([.][0-9]+)?$' then to_jsonb((replace(btrim(i->>'conteo'),',','.'))::numeric)
        else to_jsonb(i->>'conteo')
      end,
      'cantidadBase',case
        when nullif(btrim(i->>'cantidadBase'),'') is null then null
        when replace(btrim(i->>'cantidadBase'),',','.') ~ '^-?[0-9]+([.][0-9]+)?$' then to_jsonb((replace(btrim(i->>'cantidadBase'),',','.'))::numeric)
        else to_jsonb(i->>'cantidadBase')
      end,
      'revisionBase',i->>'revisionBase'
    ) order by i->>'productoId',i->>'espacioId'), '[]'::jsonb) as filas
      from jsonb_array_elements(coalesce(p_conteo->'items','[]'::jsonb)) i
  )
  select jsonb_build_object(
    'id',p_conteo->>'id',
    'empresaId',p_conteo->>'empresaId',
    'localId',p_conteo->>'localId',
    'completado',coalesce((p_conteo->>'completado')::boolean,false),
    'estado',p_conteo->>'estado',
    'modeloStock',p_conteo->>'modeloStock',
    'espaciosIds',espacios.ids,
    'items',items.filas,
    'cerradoEn',p_conteo->>'cerradoEn',
    'motivoParcial',p_conteo->>'motivoParcial'
  ) from espacios,items;
$$;
revoke all on function private.pm12_normalizar_intencion_conteo(jsonb) from public,anon,authenticated,service_role;

create or replace function private.pm12_bloquear_conteo_documental(
  p_empresa_id text,
  p_local_id text,
  p_conteo_id text
) returns void
language plpgsql security definer
set search_path='pg_catalog','public','auth','private','pg_temp'
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_conteo_id),0));
end;
$$;
revoke all on function private.pm12_bloquear_conteo_documental(text,text,text) from public,anon,authenticated,service_role;

create or replace function private.pm12_rechazar_aplicacion_conteo_cancelado()
returns trigger
language plpgsql security definer
set search_path='pg_catalog','public','auth','private','pg_temp'
as $$
declare
  v_conteo_id text;
  v_documento jsonb;
  v_intencion jsonb;
begin
  if new.tipo='INVENTARIO_PM12' and new.producto_id='__CONTEO__' then
    v_conteo_id:=nullif(new.payload->'intencion'->>'id','');
    if v_conteo_id is not null then
      v_intencion:=new.payload->'intencion';
      perform private.pm12_bloquear_conteo_documental(new.empresa_id,new.local_id,v_conteo_id);
      select c.conteo into v_documento
        from public.pm12_conteo_cierres c
       where c.empresa_id=new.empresa_id and c.local_id=new.local_id and c.conteo_id=v_conteo_id
       for update;
      if v_documento is null then
        raise exception 'conteo_documento_no_encontrado';
      end if;
      if coalesce(v_documento->>'estado','')='CANCELADO' then
        raise exception 'conteo_cancelado';
      end if;
      if coalesce((v_documento->>'completado')::boolean,false) is not true
         or coalesce(v_documento->>'estado','') not in ('COMPLETADO','PARCIAL') then
        raise exception 'conteo_documento_no_cerrado';
      end if;
      if private.pm12_normalizar_intencion_conteo(v_documento)
         is distinct from private.pm12_normalizar_intencion_conteo(v_intencion) then
        raise exception 'conteo_documento_conflicto';
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.pm12_rechazar_aplicacion_conteo_cancelado() from public,anon,authenticated,service_role;
drop trigger if exists pm12_rechazar_aplicacion_conteo_cancelado on public.stock_operaciones;
create trigger pm12_rechazar_aplicacion_conteo_cancelado
before insert on public.stock_operaciones
for each row execute function private.pm12_rechazar_aplicacion_conteo_cancelado();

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
  v_empleado public.empleados%rowtype;
  v_existente public.pm12_conteo_cierres%rowtype;
  v_conteo jsonb;
  v_cierre jsonb;
  v_responsables jsonb;
  v_audit_id text;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) or coalesce(private.la_rol(),'') <> 'Propietario' then raise exception 'cierre_no_autorizado'; end if;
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
  values(v_audit_id,current_date,jsonb_build_object('accion','Finalizar conteo','conteoId',v_id,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en,'estado',v_conteo->>'estado'),p_empresa_id,p_local_id,auth.uid()) on conflict(id) do nothing;
  return jsonb_build_object('ok',true,'replayed',false,'conteo',v_conteo,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en);
end;
$$;
revoke all on function public.pm12_cerrar_conteo(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pm12_cerrar_conteo(text,text,jsonb) to authenticated;

create or replace function public.pm12_cancelar_conteo(p_empresa_id text, p_local_id text, p_conteo_id text, p_cancelacion jsonb)
returns jsonb
language plpgsql security definer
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
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos' or nullif(btrim(p_conteo_id),'') is null or not coalesce(private.la_tiene_empresa(p_empresa_id),false) or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then raise exception 'contexto_no_autorizado'; end if;
  if jsonb_typeof(p_cancelacion) is distinct from 'object' then raise exception 'cancelacion_incompleta'; end if;
  v_motivo:=nullif(btrim(p_cancelacion->>'motivo'),'');
  v_responsable:=nullif(btrim(p_cancelacion->>'responsable'),'');
  if v_motivo is null or v_responsable is null then raise exception 'cancelacion_incompleta'; end if;

  perform private.pm12_bloquear_conteo_documental(p_empresa_id,p_local_id,p_conteo_id);
  select * into v_existente from public.pm12_conteo_cierres where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_conteo_id for update;
  if not found then raise exception 'conteo_no_encontrado'; end if;
  v_documento:=v_existente.conteo;
  if coalesce(v_documento->>'estado','')='CANCELADO' then
    if v_documento->'cancelacion'->>'motivo' is distinct from v_motivo or v_documento->'cancelacion'->>'responsable' is distinct from v_responsable then raise exception 'operation_id_conflict'; end if;
    return jsonb_build_object('ok',true,'replayed',true,'cancelado',true,'conteo',v_documento);
  end if;
  if coalesce((v_documento->>'ajustesAplicados')::boolean,false) or nullif(v_documento->>'ajustesOperationId','') is not null
     or exists (select 1 from public.stock_operaciones o where o.empresa_id=p_empresa_id and o.local_id=p_local_id and o.tipo='INVENTARIO_PM12' and o.producto_id='__CONTEO__' and o.payload->'intencion'->>'id'=p_conteo_id) then
    raise exception 'conteo_ya_aplicado';
  end if;
  v_cancelado_en:=now();
  v_documento:=v_documento||jsonb_build_object('estado','CANCELADO','cancelado',true,'canceladoEn',v_cancelado_en,'motivoCancelacion',v_motivo,'responsableCancelacion',v_responsable,'cancelacion',p_cancelacion||jsonb_build_object('actorId',auth.uid(),'canceladoEn',v_cancelado_en));
  update public.pm12_conteo_cierres set conteo=v_documento,updated_at=v_cancelado_en where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_conteo_id;
  v_audit_id:='pm12-cancelar-conteo:'||p_empresa_id||':'||p_local_id||':'||p_conteo_id;
  insert into public.auditoria_registro(id,fecha,datos,empresa_id,local_id,actor_user_id)
  values(v_audit_id,current_date,jsonb_build_object('accion','Cancelar conteo','conteoId',p_conteo_id,'motivo',v_motivo,'responsable',v_responsable,'canceladoEn',v_cancelado_en),p_empresa_id,p_local_id,auth.uid()) on conflict(id) do nothing;
  return jsonb_build_object('ok',true,'replayed',false,'cancelado',true,'conteo',v_documento);
end;
$$;
revoke all on function public.pm12_cancelar_conteo(text,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pm12_cancelar_conteo(text,text,text,jsonb) to authenticated;
