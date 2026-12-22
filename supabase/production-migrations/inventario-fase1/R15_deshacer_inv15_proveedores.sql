-- Deshace INV-15 (20261222230000): quita la guardia y deja la regla de borrado como estaba en producción.
begin;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'inv15_proveedores_guardia') then raise exception 'R15:inv15_no_instalada'; end if;
end $$;
drop trigger inv15_proveedores_guardia on public.proveedores_empresa;
drop function private.inv15_proveedores_guardia();
drop policy proveedores_empresa_delete on public.proveedores_empresa;
create policy proveedores_empresa_delete on public.proveedores_empresa
  for delete to authenticated
  using (private.la_tiene_empresa(empresa_id));
commit;
