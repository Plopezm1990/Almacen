-- DESHACER P2: quita el historial de precios (disparador, funciones y tabla).
-- Se pierde lo apuntado en el historial desde que se activó. Generado por armar_paquete.py.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
begin
  if to_regclass('public.producto_precio_historial') is null then
    raise exception 'DESHACER_P2_PREFLIGHT:no_esta_aplicado';
  end if;
end
$preflight$;

drop trigger producto_precio_historial_trg on public.almacen_kv;
drop function public.abc_producto_precio_historial(text, text, integer);
drop function private.precio_historial_registrar();
drop function private.precio_historial_numero(jsonb);
drop table public.producto_precio_historial;

select pg_notify('pgrst', 'reload schema');

commit;
