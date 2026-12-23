-- Deshacer INV-09 (20261223110000_inv09_reconciliacion_servidor.sql): quita la función de consulta.
-- No hay datos que borrar. Se niega si la migración no está instalada.

do $$
begin
  if to_regprocedure('public.inv09_reconciliar_stock(text,text)') is null then
    raise exception 'INV09_DESHACER:no_instalada';
  end if;
end $$;

drop function public.inv09_reconciliar_stock(text, text);
