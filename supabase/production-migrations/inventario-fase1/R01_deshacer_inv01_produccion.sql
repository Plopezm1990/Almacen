-- Deshace INV-01 (20261222234000). Solo si NO se ha registrado ninguna producción en el servidor:
-- con producciones registradas, quitar el tipo PRODUCCION rompería el historial (se corrige hacia delante).
begin;
do $$
begin
  if to_regprocedure('public.inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb)') is null then
    raise exception 'R01:inv01_no_instalada';
  end if;
  if exists (select 1 from public.stock_operaciones where tipo = 'PRODUCCION')
     or exists (select 1 from public.movimientos_stock where tipo = 'PRODUCCION') then
    raise exception 'R01:hay_producciones_registradas';
  end if;
end $$;
drop function public.inv01_anular_produccion(text,text,text);
drop function public.inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb);
alter table public.stock_operaciones drop constraint stock_operaciones_tipo_check;
alter table public.stock_operaciones add constraint stock_operaciones_tipo_check check (tipo = any (array[
  'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL']));
alter table public.movimientos_stock drop constraint movimientos_stock_tipo_check;
alter table public.movimientos_stock add constraint movimientos_stock_tipo_check check (tipo = any (array[
  'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL']));
commit;
