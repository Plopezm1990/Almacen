-- B4 · Mismos objetos con distinto nombre (se renombran en QA)
-- Destino: QA.
-- Sólo cambia el nombre; producción no se toca.
-- Generado desde las definiciones vivas de QA y producción (2026-12-12). Ensayado sólo en copias locales:
-- NO se ha aplicado ni en QA ni en producción. Aplicar sólo con autorización expresa.
begin;
set local check_function_bodies = off;

alter index public.pm07_mov_stock_scope rename to pm12_prod_mov_stock_scope;
alter index public.pm07_un_reverso_por_movimiento rename to pm12_prod_un_reverso_por_movimiento;
alter index public.idx_suscripciones_push_user_id rename to suscripciones_push_user_id_idx;
alter table public.prefiltro_limites rename constraint prefiltro_limites_clave_check to prefiltro_limites_clave_formato;
alter table public.prefiltro_limites rename constraint prefiltro_limites_intentos_check to prefiltro_limites_intentos_positivos;
alter policy pm07_movimientos_select on public.movimientos_stock rename to pm12_prod_movimientos_select;
alter policy pm07_operaciones_select on public.stock_operaciones rename to pm12_prod_operaciones_select;
alter policy pm07_stock_select on public.stock_ubicacion rename to pm12_prod_stock_select;

commit;
