-- D6 · VERI*FACTU propio · deshacer APLICAR_VERIFACTU_PRODUCCION.sql.
-- Solo mientras no haya ningún registro VERI*FACTU ni ningún negocio activado: un registro fiscal no se
-- borra nunca. Quita todo lo que añadió el paquete y deja las funciones de producción como antes
-- (se comprueba con la huella del ensayo). Las extensiones pg_net y pg_cron se dejan instaladas.
-- Una sola transacción: si cualquier comprobación falla, no se deshace nada.

begin;

do $$
begin
  if pg_catalog.to_regclass('public.abc_verifactu_registros') is null then
    raise exception 'VERIFACTU_DESHACER: el paquete no está aplicado';
  end if;
  if exists (select 1 from public.abc_verifactu_registros)
     or exists (select 1 from private.abc_verifactu_obligados_produccion)
     or coalesce((select p.activo from private.abc_verifactu_produccion p where p.id), false) then
    raise exception 'VERIFACTU_DESHACER: ya hay registros, negocios activados o el interruptor encendido; no se deshace';
  end if;
end $$;

do $$
begin
  if pg_catalog.to_regnamespace('cron') is not null then
    perform cron.unschedule(j.jobname) from cron.job j where j.jobname in ('verifactu-prod-barrido', 'verifactu-qa-barrido');
  end if;
end $$;

drop trigger if exists abc_verifactu_registrar_alta on public.abc_c07d_registros_fiscales;

drop table if exists
  public.abc_verifactu_envio_estado,
  public.abc_verifactu_envios,
  public.abc_verifactu_flujo,
  public.abc_verifactu_registros,
  private.abc_verifactu_auto_qa,
  private.abc_verifactu_declaraciones,
  private.abc_verifactu_fabricante_qa,
  private.abc_verifactu_instalaciones,
  private.abc_verifactu_obligados_produccion,
  private.abc_verifactu_produccion_eventos,
  private.abc_verifactu_produccion
  cascade;

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and p.proname like 'abc\_verifactu\_%'
  loop
    execute pg_catalog.format('drop function %s', f);
  end loop;
end $$;

delete from vault.secrets where name in ('verifactu_prod_auto_token', 'verifactu_prod_url_trabajador', 'verifactu_prod_clave_publica');

do $$
begin
  if (select pg_catalog.md5(pg_catalog.string_agg(pg_catalog.md5(pg_catalog.pg_get_functiondef(p.oid)), ',' order by p.oid::regprocedure::text collate "C"))
        from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'private') and p.prokind in ('f', 'p')) is distinct from 'e1825c6618dc2af870ba00680237a804'
     or exists (select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                 where n.nspname in ('public', 'private') and c.relname like 'abc\_verifactu\_%') then
    raise exception 'VERIFACTU_DESHACER: producción no queda como antes del paquete';
  end if;
end $$;

commit;
