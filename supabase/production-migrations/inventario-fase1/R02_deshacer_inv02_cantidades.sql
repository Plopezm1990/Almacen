-- Deshace INV-02 (20261222231000). La configuración de decimales ya guardada en los productos se queda.
begin;
do $$ begin
  if to_regprocedure('public.inv02_configurar_cantidades_producto(text,text,text,boolean,numeric)') is null then raise exception 'R02:inv02_no_instalada'; end if;
end $$;
drop function public.inv02_configurar_cantidades_producto(text,text,text,boolean,numeric);
commit;
