-- Deshacer INV-10 (20261223100000_inv10_saldo_inicial.sql).
-- Quita los movimientos y operaciones SALDO_INICIAL (no cambian el stock: solo lo explicaban),
-- el disparador, las dos funciones, y deja los tipos como estaban tras INV-01.
-- Se niega si la migración no está instalada.

do $$
begin
  if to_regprocedure('public.inv10_registrar_apertura(text,text)') is null then
    raise exception 'INV10_DESHACER:no_instalada';
  end if;
end $$;

delete from public.movimientos_stock where tipo = 'SALDO_INICIAL';
delete from public.stock_operaciones where tipo = 'SALDO_INICIAL';

drop trigger inv10_saldo_inicial_alta on public.stock_ubicacion;
drop function private.inv10_saldo_inicial_alta();
drop function public.inv10_registrar_apertura(text, text);

alter table public.stock_operaciones drop constraint stock_operaciones_tipo_check;
alter table public.stock_operaciones add constraint stock_operaciones_tipo_check check (tipo = any (array[
  'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION']));
alter table public.movimientos_stock drop constraint movimientos_stock_tipo_check;
alter table public.movimientos_stock add constraint movimientos_stock_tipo_check check (tipo = any (array[
  'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION']));
