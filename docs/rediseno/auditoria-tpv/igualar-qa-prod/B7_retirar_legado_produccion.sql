-- B7 · Retirar funciones antiguas sin uso (opcional, producción)
-- Destino: producción.
-- anular_venta_tpv, descontar_stock y descontar_stock_carrito: sólo puede ejecutarlas postgres, no están en el repo
-- ni las usa la app.
-- Generado desde las definiciones vivas de QA y producción (2026-12-12). Ensayado sólo en copias locales:
-- NO se ha aplicado ni en QA ni en producción. Aplicar sólo con autorización expresa.
begin;
set local check_function_bodies = off;

drop function if exists public.anular_venta_tpv(text,text);
drop function if exists public.descontar_stock(text,numeric,text,jsonb);
drop function if exists public.descontar_stock_carrito(jsonb,text);

commit;
