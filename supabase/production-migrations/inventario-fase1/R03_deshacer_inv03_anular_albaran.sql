-- Deshace INV-03 (20261222232000). Las anulaciones ya hechas quedan como operaciones REVERSO normales.
begin;
do $$ begin
  if to_regprocedure('public.inv03_revertir_recepcion_stock(text,text,text)') is null then raise exception 'R03:inv03_no_instalada'; end if;
end $$;
drop function public.inv03_revertir_recepcion_stock(text,text,text);
commit;
