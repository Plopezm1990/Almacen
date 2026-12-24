-- Deshacer INV-35 paso 4b-2 (20261226140000_inv35_fusionar_productos.sql).
--   · Quita la función public.inv35_fusionar_productos.
--   · Si no hay ninguna fusión hecha: quita también la tabla y el tipo FUSION_PRODUCTOS.
--   · Si ya hay fusiones: conserva la tabla y el tipo, porque son el historial de lo que pasó.
--     Las fusiones hechas no se deshacen: el stock ya está en el producto que se quedó.

begin;

set local lock_timeout = '5s';

do $deshacer$
begin
  if to_regprocedure('public.inv35_fusionar_productos(text,text,text,text,text,text)') is null then
    raise exception 'INV35_DESHACER:no_instalada';
  end if;
end
$deshacer$;

drop function public.inv35_fusionar_productos(text,text,text,text,text,text);

do $limpiar$
begin
  if not exists (select 1 from public.inv35_productos_fusionados)
     and not exists (select 1 from public.stock_operaciones where tipo = 'FUSION_PRODUCTOS')
     and not exists (select 1 from public.movimientos_stock where tipo = 'FUSION_PRODUCTOS') then
    drop table public.inv35_productos_fusionados;
    alter table public.stock_operaciones drop constraint stock_operaciones_tipo_check;
    alter table public.stock_operaciones add constraint stock_operaciones_tipo_check check (tipo = any (array[
      'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
      'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL',
      'CONSUMO_INTERNO','AJUSTE_ENTRE_PRODUCTOS']));
    alter table public.movimientos_stock drop constraint movimientos_stock_tipo_check;
    alter table public.movimientos_stock add constraint movimientos_stock_tipo_check check (tipo = any (array[
      'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
      'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL',
      'CONSUMO_INTERNO','AJUSTE_ENTRE_PRODUCTOS']));
  end if;
end
$limpiar$;

commit;
