-- PR #260 — endurece la frontera autenticada de eliminar_planta_local.
-- Hacia delante: conserva la firma, ACL y reglas de negocio de la migración
-- anterior; rechaza explícitamente sesiones anónimas o inactivas antes de
-- consultar/bloquear la planta.

create or replace function public.eliminar_planta_local(p_id text)
returns boolean
language plpgsql
security definer
set search_path = public, auth, private, pg_temp
as $$
declare
  v public.local_plantas;
  v_audit_id text := extensions.gen_random_uuid()::text;
begin
  if auth.uid() is null
     or not coalesce(private.la_usuario_activo(), false) then
    raise exception 'espacios_no_autorizado' using errcode = '42501';
  end if;

  select * into v
    from public.local_plantas
   where id = p_id
   for update;
  if not found then raise exception 'planta_no_encontrada'; end if;

  if private.pm12_permiso_espacios(
       v.empresa_id,
       v.local_id,
       'PM12_ESPACIOS_ELIMINAR',
       'ANULAR_ELIMINAR',
       'LOCAL'
     ) is not true then
    raise exception 'espacios_no_autorizado' using errcode = '42501';
  end if;
  if v.activo then raise exception 'planta_activa_debe_desactivarse'; end if;
  if coalesce(v.tuvo_espacios, true) then raise exception 'planta_con_historial'; end if;
  if exists (
    select 1 from public.local_espacios e
     where e.empresa_id = v.empresa_id
       and e.local_id = v.local_id
       and e.planta_id = v.id
  ) then
    raise exception 'planta_con_espacios';
  end if;

  perform private.pm11_registrar_auditoria(
    v_audit_id, null, 'Espacios · eliminar planta',
    jsonb_build_object(
      'plantaId', v.id,
      'nombre', v.nombre,
      'empresaId', v.empresa_id,
      'localId', v.local_id,
      'motivo', 'planta_nunca_utilizada'
    )::text,
    current_date, to_char(clock_timestamp(), 'HH24:MI'),
    v.empresa_id, v.local_id, null
  );
  delete from public.local_plantas where id = v.id;
  return true;
end;
$$;

revoke all on function public.eliminar_planta_local(text) from anon;
revoke all on function public.eliminar_planta_local(text) from public;
grant execute on function public.eliminar_planta_local(text) to authenticated;
