-- Fase 4 del inventario · entrega 4 (INV-13, recetas). Comprobación previa: SOLO LECTURA.
-- Ejecutar en producción antes de la primera migración de la entrega (20261227100000_inv13_recetas_servidor.sql).
-- Todas las columnas marcadas «true» deben salir true. Anotar movimientos y operaciones para la posterior.
select
  to_regclass('public.inv13_recetas') is null
    and to_regclass('public.inv13_recetas_local') is null
    and to_regclass('public.inv13_faltantes') is null
    and to_regprocedure('public.inv13_guardar_receta(text,text,text,text,numeric,jsonb,text)') is null
    and to_regprocedure('private.inv13_consumir_receta_linea(public.pedido_lineas,text,text,jsonb)') is null as entrega4_no_aplicada, -- true
  to_regclass('public.stock_ubicacion') is not null and to_regclass('public.stock_espacio_activacion') is not null
    and to_regclass('public.stock_operaciones') is not null and to_regclass('public.movimientos_stock') is not null
    and to_regclass('public.abc_stock_lineas') is not null and to_regclass('public.pedido_lineas') is not null
    and to_regprocedure('private.la_tiene_local(text,text)') is not null and to_regprocedure('private.la_rol()') is not null
    and to_regprocedure('private.la_usuario_activo()') is not null
    and to_regprocedure('private.pm07_puede_gestionar_stock()') is not null
    and to_regprocedure('private.pm09_bloquear_operation_id_stock(text)') is not null                 as dependencias,         -- true
  -- Las cuatro funciones de la venta del TPV que reescribe el paso 3 tienen que ser exactamente las de hoy
  -- (las mismas que en QA antes del paso 3). La propia migración lo vuelve a comprobar y falla si no.
  (select md5(prosrc) from pg_proc where oid = to_regprocedure('private.abc_stock_consumir_linea(public.pedido_lineas,text,text)'))
    = 'd961875b416ae6ee51781ee6e948a3cf'                                                              as venta_consumir,       -- true
  (select md5(prosrc) from pg_proc where oid = to_regprocedure('private.abc_stock_reservar_linea(public.pedido_lineas,text)'))
    = '34ea0aa88eb1f9e0bd293a4210a90404'                                                              as venta_reservar,       -- true
  (select md5(prosrc) from pg_proc where oid = to_regprocedure('private.abc_stock_revertir_linea(public.pedido_lineas,text)'))
    = 'ba97f14db58a59076ae087c9ad261e3d'                                                              as venta_revertir,       -- true
  (select md5(prosrc) from pg_proc where oid = to_regprocedure('private.abc_stock_registrar_merma_linea(public.pedido_lineas,text)'))
    = 'a97bdc295ab93664384c552901b50939'                                                              as venta_merma,          -- true
  (select count(*) from public.stock_espacio_activacion where estado = 'ACTIVO')                     as locales_con_espacios, -- producción 24/12: 0
  (select count(*) from public.stock_operaciones)                                                    as operaciones,          -- anotar (24/12: 9)
  (select count(*) from public.movimientos_stock)                                                    as movimientos,          -- anotar (24/12: 9)
  (select count(*) from public.abc_stock_lineas)                                                     as lineas_stock;         -- anotar (24/12: 8)
