-- Marcha atrás de 20261224100000_inv28_merma_aprobacion.sql (INV-28).
-- Quita el límite, las mermas pendientes y las funciones nuevas, y devuelve al navegador las
-- salidas antiguas. Los movimientos de stock ya hechos se conservan (con el responsable en datos).
-- No se deshace si queda alguna merma PENDIENTE: primero hay que aprobarla o rechazarla.
do $$
begin
  if to_regclass('public.inv28_mermas_pendientes') is null then
    raise exception 'INV28_DESHACER:no_instalada';
  end if;
  if exists (select 1 from public.inv28_mermas_pendientes where estado = 'PENDIENTE') then
    raise exception 'INV28_DESHACER:hay_pendientes';
  end if;
end $$;

drop function public.inv28_registrar_merma(text,text,text,text,numeric,text,text,numeric,text);
drop function public.inv28_resolver_merma(text,boolean,text);
drop function public.inv28_fijar_limite_merma(text,numeric);
drop function private.inv28_ejecutar_salida(text,text,text,text,numeric,text,text,numeric,text,text,jsonb);
drop function private.inv28_coste_servidor(text,text,text);
drop function private.inv28_nombre(uuid);
drop table public.inv28_mermas_pendientes;
drop function private.inv28_puede_ver_mermas(text,text);
drop table public.inv28_limite_merma;

grant execute on function public.registrar_salida_stock(text,text,text,text,numeric,text,text,numeric,text) to authenticated;
grant execute on function private.registrar_salida_stock(text,text,text,text,numeric,text,text,numeric,text) to authenticated;
grant execute on function public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text) to authenticated;
