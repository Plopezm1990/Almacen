-- INV-15 (auditoría de Inventario, 22/12/2026): proveedores solo los gestiona Propietario o Encargado.
--
-- Antes: cualquier cuenta activa de la empresa podía crear, cambiar o borrar proveedores llamando
-- al servidor. Ahora:
--   * borrar: Propietario o Encargado (regla de acceso);
--   * crear o cambiar: Propietario o Encargado (guardia antes de escribir).
-- La guardia deja pasar el reenvío de la lista SIN cambios, porque la aplicación sincroniza la
-- colección completa con upsert; así un Cajero/a no ve errores por guardar lo mismo que ya había.
-- Solo actúa con las cuentas de la aplicación; el servidor (postgres) no queda afectado.

do $$
begin
  if to_regclass('public.proveedores_empresa') is null then
    raise exception 'INV15_PREFLIGHT:falta_tabla';
  end if;
  if to_regprocedure('private.pm06_puede_gestionar_finanzas()') is null
     or to_regprocedure('private.la_tiene_empresa(text)') is null then
    raise exception 'INV15_PREFLIGHT:faltan_funciones';
  end if;
  if exists (select 1 from pg_trigger where tgname = 'inv15_proveedores_guardia'
              and tgrelid = 'public.proveedores_empresa'::regclass) then
    raise exception 'INV15_PREFLIGHT:ya_aplicada';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public'
                   and tablename = 'proveedores_empresa' and policyname = 'proveedores_empresa_delete') then
    raise exception 'INV15_PREFLIGHT:falta_regla_borrado';
  end if;
end $$;

create function private.inv15_proveedores_guardia()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_igual boolean;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if private.pm06_puede_gestionar_finanzas() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Un upsert de la lista sin cambios llega como INSERT con conflicto: se admite si la fila ya
    -- existe con el mismo contenido (la app puede añadir empresaId dentro de datos).
    select (p.datos - 'empresaId') = (new.datos - 'empresaId')
      into v_igual
      from public.proveedores_empresa p
     where p.id = new.id and p.empresa_id = new.empresa_id;
  else
    v_igual := new.id = old.id
       and new.empresa_id = old.empresa_id
       and (new.datos - 'empresaId') = (old.datos - 'empresaId');
  end if;
  if coalesce(v_igual, false) then
    return new;
  end if;
  raise exception 'proveedores_solo_gestion'
    using errcode = '42501',
          hint = 'Solo Propietario o Encargado pueden crear o cambiar proveedores.';
end
$$;

revoke all on function private.inv15_proveedores_guardia() from public;

create trigger inv15_proveedores_guardia
  before insert or update on public.proveedores_empresa
  for each row execute function private.inv15_proveedores_guardia();

drop policy proveedores_empresa_delete on public.proveedores_empresa;
create policy proveedores_empresa_delete on public.proveedores_empresa
  for delete to authenticated
  using (private.la_tiene_empresa(empresa_id) and private.pm06_puede_gestionar_finanzas());
