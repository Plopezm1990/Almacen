-- INV-28 (corrección): el Encargado y el Propietario deben poder leer las mermas pendientes.
-- La regla de lectura llamaba a private.pm07_puede_gestionar_stock(), que authenticated no puede
-- ejecutar: la lectura fallaba con «permission denied» y la pantalla no mostraba las pendientes.
-- Se sustituye por una función propia (security definer) que solo responde sí/no.

do $$
begin
  if to_regclass('public.inv28_mermas_pendientes') is null then
    raise exception 'INV28B_PREFLIGHT:falta_inv28';
  end if;
  if to_regprocedure('private.inv28_puede_ver_mermas(text,text)') is not null then
    raise exception 'INV28B_PREFLIGHT:ya_aplicada';
  end if;
end $$;

create function private.inv28_puede_ver_mermas(p_empresa text, p_local text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
     and coalesce(private.la_tiene_local(p_empresa, p_local), false)
     and coalesce(private.pm07_puede_gestionar_stock(), false);
$$;
revoke all on function private.inv28_puede_ver_mermas(text, text) from public, anon;
grant execute on function private.inv28_puede_ver_mermas(text, text) to authenticated;

drop policy inv28_mermas_pendientes_select on public.inv28_mermas_pendientes;
create policy inv28_mermas_pendientes_select on public.inv28_mermas_pendientes
  for select to authenticated
  using (private.inv28_puede_ver_mermas(empresa_id, local_id));
