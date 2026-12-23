-- Deshacer INV-17 (20261223150000_inv17_resumen_consumo.sql): quita la función del resumen de consumo.
--
-- Es solo de lectura: no guarda nada, así que no hay datos que conservar. Sin ella, la pantalla
-- vuelve a calcular el consumo con los movimientos descargados y avisa si pueden quedarse cortos.
-- Se niega si la migración no está instalada.

do $$
begin
  if to_regprocedure('public.inv17_resumen_consumo(text,text,integer)') is null then
    raise exception 'INV17_DESHACER:no_instalada';
  end if;
end $$;

drop function public.inv17_resumen_consumo(text, text, integer);
