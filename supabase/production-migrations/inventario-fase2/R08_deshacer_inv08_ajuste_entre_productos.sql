-- Deshacer INV-08 (20261223140000_inv08_ajuste_entre_productos.sql): quita la función del ajuste.
--
-- Los ajustes ya registrados NO se borran: explican el stock actual. Si existe alguno, el tipo
-- AJUSTE_ENTRE_PRODUCTOS se conserva para que el historial siga siendo válido. Si no hay ninguno,
-- los tipos vuelven a quedar como estaban. Se niega si la migración no está instalada.

do $$
begin
  if to_regprocedure('public.inv08_ajustar_entre_productos(text,text,text,text,numeric,text,numeric,text)') is null then
    raise exception 'INV08_DESHACER:no_instalada';
  end if;
end $$;

drop function public.inv08_ajustar_entre_productos(text, text, text, text, numeric, text, numeric, text);

do $$
begin
  if exists (select 1 from public.stock_operaciones where tipo = 'AJUSTE_ENTRE_PRODUCTOS')
     or exists (select 1 from public.movimientos_stock where tipo = 'AJUSTE_ENTRE_PRODUCTOS') then
    raise notice 'INV08_DESHACER: hay ajustes registrados; se conserva el tipo AJUSTE_ENTRE_PRODUCTOS';
    return;
  end if;
  alter table public.stock_operaciones drop constraint stock_operaciones_tipo_check;
  alter table public.stock_operaciones add constraint stock_operaciones_tipo_check check (tipo = any (array[
    'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
    'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL',
    'CONSUMO_INTERNO']));
  alter table public.movimientos_stock drop constraint movimientos_stock_tipo_check;
  alter table public.movimientos_stock add constraint movimientos_stock_tipo_check check (tipo = any (array[
    'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
    'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL',
    'CONSUMO_INTERNO']));
end $$;
