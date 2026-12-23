-- Deshacer INV-07 (20261223130000_inv07_aceite_servidor.sql): quita las funciones del aceite.
--
-- Los consumos de aceite ya registrados NO se borran: el aceite se gastó de verdad y esos
-- movimientos explican el stock actual. Si existe alguno, el tipo CONSUMO_INTERNO se conserva en
-- las tablas para que el historial siga siendo válido. Si no hay ninguno, los tipos vuelven a
-- quedar como estaban. Se niega si la migración no está instalada.

do $$
begin
  if to_regprocedure('public.inv07_registrar_consumo_aceite(text,text,text,text,numeric,jsonb)') is null then
    raise exception 'INV07_DESHACER:no_instalada';
  end if;
end $$;

drop function public.inv07_anular_consumo_aceite(text, text, text);
drop function public.inv07_registrar_consumo_aceite(text, text, text, text, numeric, jsonb);
drop function private.inv07_puede_registrar_aceite();

do $$
begin
  if exists (select 1 from public.stock_operaciones where tipo = 'CONSUMO_INTERNO')
     or exists (select 1 from public.movimientos_stock where tipo = 'CONSUMO_INTERNO') then
    raise notice 'INV07_DESHACER: hay consumos de aceite registrados; se conserva el tipo CONSUMO_INTERNO';
    return;
  end if;
  alter table public.stock_operaciones drop constraint stock_operaciones_tipo_check;
  alter table public.stock_operaciones add constraint stock_operaciones_tipo_check check (tipo = any (array[
    'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
    'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL']));
  alter table public.movimientos_stock drop constraint movimientos_stock_tipo_check;
  alter table public.movimientos_stock add constraint movimientos_stock_tipo_check check (tipo = any (array[
    'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
    'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL']));
end $$;
