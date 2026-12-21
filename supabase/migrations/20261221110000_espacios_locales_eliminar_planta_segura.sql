-- Espacios por local · eliminación segura de plantas nunca utilizadas.
-- Corrección hacia delante: no borra plantas históricas ni cascada espacios.

begin;
set local lock_timeout = '10s';
set local statement_timeout = '30s';

do $preflight$
begin
  if to_regclass('public.local_plantas') is null
     or to_regclass('public.local_espacios') is null
     or to_regclass('public.auditoria_registro') is null
     or to_regprocedure('private.pm12_permiso_espacios(text,text,text,text,text)') is null then
    raise exception 'ESPACIOS_ELIMINAR_PLANTA_PREFLIGHT_FALLO';
  end if;
end $preflight$;

-- Las plantas existentes se consideran históricas: que hoy no tengan espacios
-- no demuestra que nunca se hayan utilizado. Las nuevas nacen eliminables y
-- quedan protegidas irrevocablemente cuando se les asigna un espacio.
alter table public.local_plantas
  add column if not exists tuvo_espacios boolean not null default true;

create or replace function private.pm12_marcar_planta_usada()
returns trigger
language plpgsql
security definer
set search_path = 'public','private','pg_temp'
as $$
begin
  if new.planta_id is not null then
    update public.local_plantas
       set tuvo_espacios = true, updated_at = now()
     where id = new.planta_id
       and empresa_id = new.empresa_id
       and local_id = new.local_id
       and tuvo_espacios is distinct from true;
  end if;
  return new;
end;
$$;
revoke all on function private.pm12_marcar_planta_usada() from public, anon, authenticated, service_role;
drop trigger if exists pm12_marcar_planta_usada on public.local_espacios;
create trigger pm12_marcar_planta_usada
after insert or update of planta_id on public.local_espacios
for each row execute function private.pm12_marcar_planta_usada();

create or replace function public.crear_planta_local(
  p_id text,
  p_empresa_id text,
  p_local_id text,
  p_nombre text,
  p_orden integer default 0,
  p_descripcion text default ''
) returns public.local_plantas
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare v public.local_plantas;
begin
  if not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_ESPACIOS_CREAR','CREAR','LOCAL') then
    raise exception 'espacios_no_autorizado';
  end if;
  if nullif(btrim(coalesce(p_id,'')),'') is null then raise exception 'id_requerido'; end if;
  if nullif(btrim(coalesce(p_nombre,'')),'') is null then raise exception 'nombre_requerido'; end if;
  insert into public.local_plantas(id,empresa_id,local_id,nombre,orden,descripcion,tuvo_espacios)
  values(btrim(p_id),p_empresa_id,p_local_id,btrim(p_nombre),coalesce(p_orden,0),btrim(coalesce(p_descripcion,'')),false)
  returning * into v;
  return v;
end;
$$;
revoke all on function public.crear_planta_local(text,text,text,text,integer,text) from public, anon;
grant execute on function public.crear_planta_local(text,text,text,text,integer,text) to authenticated;

create or replace function public.eliminar_planta_local(p_id text)
returns boolean
language plpgsql
security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v public.local_plantas;
  v_audit_id text := extensions.gen_random_uuid()::text;
begin
  select * into v
    from public.local_plantas
   where id = p_id
   for update;
  if not found then raise exception 'planta_no_encontrada'; end if;
  if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_ELIMINAR','ANULAR_ELIMINAR','LOCAL') then
    raise exception 'espacios_no_autorizado';
  end if;
  if v.activo then raise exception 'planta_activa_debe_desactivarse'; end if;
  if coalesce(v.tuvo_espacios,true) then raise exception 'planta_con_historial'; end if;
  if exists (
    select 1 from public.local_espacios e
     where e.empresa_id=v.empresa_id and e.local_id=v.local_id and e.planta_id=v.id
  ) then
    raise exception 'planta_con_espacios';
  end if;
  perform private.pm11_registrar_auditoria(
    v_audit_id, null, 'Espacios · eliminar planta',
    jsonb_build_object('plantaId',v.id,'nombre',v.nombre,'empresaId',v.empresa_id,'localId',v.local_id,'motivo','planta_nunca_utilizada')::text,
    current_date, to_char(clock_timestamp(),'HH24:MI'), v.empresa_id, v.local_id, null
  );
  delete from public.local_plantas where id=v.id;
  return true;
end;
$$;
revoke all on function public.eliminar_planta_local(text) from public, anon;
grant execute on function public.eliminar_planta_local(text) to authenticated;

commit;
