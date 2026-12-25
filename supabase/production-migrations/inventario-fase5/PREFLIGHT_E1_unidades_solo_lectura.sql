-- Fase 5 del inventario · entrega 1 (INV-33, unidades). Comprobación previa: SOLO LECTURA.
-- Ejecutar en producción antes de la migración de la entrega (20261228100000_inv33_unidades_equivalentes.sql).
-- Todas las columnas marcadas «true» deben salir true. Anotar operaciones y movimientos para la posterior.
select
  to_regprocedure('private.inv33_unidad_canonica(text)') is null                                     as inv33_no_aplicada,    -- true
  -- «Fusionar» tiene que ser exactamente la de INV-35b (la de producción desde el 25/12/2026).
  -- La propia migración lo vuelve a comprobar y falla sin cambiar nada si no.
  (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.inv35_fusionar_productos(text,text,text,text,text,text)'))
    = 'aa736e1426d6b38ecd48fc6491abc3f5'                                                              as fusionar_inv35b,      -- true
  to_regclass('public.almacen_kv') is not null and to_regclass('public.catalogo_tpv_productos') is not null
    and to_regclass('public.inv13_recetas') is not null and to_regclass('public.inv35_productos_fusionados') is not null
    and to_regclass('public.movimientos_stock') is not null and to_regclass('public.stock_espacio_activacion') is not null
    and to_regclass('public.stock_operaciones') is not null and to_regclass('public.stock_ubicacion') is not null
    and to_regprocedure('private.la_tiene_local(text,text)') is not null
    and to_regprocedure('private.pm07_puede_gestionar_stock()') is not null
    and to_regprocedure('private.pm08_validar_operation_id(text)') is not null                        as dependencias,         -- true
  (select count(*) from public.inv35_productos_fusionados)                                           as fusiones,             -- anotar (25/12: 0)
  (select count(*) from public.stock_operaciones)                                                    as operaciones,          -- anotar (25/12: 9)
  (select count(*) from public.movimientos_stock)                                                    as movimientos;          -- anotar (25/12: 9)
