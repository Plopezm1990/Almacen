-- Deshacer INV-11 (20261223120000_inv11_coste_recepcion.sql): quita la función y su registro.
-- Los costes ya guardados en la lista de productos se quedan como están (son el coste vigente y
-- su cambio consta en el historial de precios). Se niega si la migración no está instalada.

do $$
begin
  if to_regprocedure('public.inv11_aplicar_coste_recepcion(text,text,text,jsonb)') is null then
    raise exception 'INV11_DESHACER:no_instalada';
  end if;
end $$;

drop function public.inv11_aplicar_coste_recepcion(text, text, text, jsonb);
drop table private.inv11_costes_recepcion;
