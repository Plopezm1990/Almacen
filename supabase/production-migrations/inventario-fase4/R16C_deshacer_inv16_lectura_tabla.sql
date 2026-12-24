-- Marcha atrás de 20261226120000_inv16_lectura_tabla.sql (INV-16, entrega 3, paso 3a).
-- Para dejar de leer la tabla basta con apagar el interruptor:
--   select private.inv16_fijar_lectura_tabla('<empresa>', '<local>', false);
-- Este archivo además quita la función de lectura, el interruptor y su tabla, y vuelve al paso 2.
-- La pantalla sigue funcionando sin la función: carga la lista como antes.
begin;
do $$
begin
  if to_regprocedure('public.inv16_catalogo_leer(text,text)') is null then
    raise exception 'INV16C_DESHACER:no_instalada';
  end if;
end $$;

drop function public.inv16_catalogo_leer(text, text);
drop function private.inv16_fijar_lectura_tabla(text, text, boolean);
drop table private.inv16_lectura_tabla;

select pg_notify('pgrst', 'reload schema');
commit;
