-- Fase 4 del inventario · entrega 5 (INV-14, lotes). Comprobación previa: SOLO LECTURA.
-- Ejecutar en producción antes de la migración 20261229100000_inv14_lotes.sql.
-- Las columnas marcadas «true» deben salir true. Los recuentos se anotan para la posterior.
select
  to_regclass('public.inv14_lotes') is null
    and to_regclass('public.inv14_lote_consumos') is null
    and to_regclass('private.inv14_errores') is null
    and to_regprocedure('public.inv14_buscar_lote(text,text,text)') is null                       as entrega5_no_aplicada, -- true
  to_regclass('public.movimientos_stock') is not null and to_regclass('public.stock_operaciones') is not null
    and to_regclass('public.stock_ubicacion') is not null and to_regclass('public.albaranes_empresa') is not null
    and to_regprocedure('private.la_tiene_local(text,text)') is not null
    and to_regprocedure('private.la_usuario_activo()') is not null
    and to_regprocedure('private.pm07_puede_gestionar_stock()') is not null                        as dependencias,         -- true
  (select count(*) from pg_trigger t where not t.tgisinternal
     and t.tgrelid in (to_regclass('public.movimientos_stock'), to_regclass('public.albaranes_empresa'))
     and t.tgname like 'inv14%')                                                                   as disparadores_inv14,   -- 0
  (select count(*) from public.albaranes_empresa a where a.datos->>'estado' = 'confirmado')         as albaranes_confirmados, -- anotar
  -- Líneas que la carga inicial convertirá en lotes «estimado» (con producto, unidades y lote o caducidad).
  (select count(*) from public.albaranes_empresa a,
          jsonb_array_elements(case when jsonb_typeof(a.datos->'lineas') = 'array' then a.datos->'lineas' else '[]'::jsonb end) l
    where a.datos->>'estado' = 'confirmado' and coalesce(l->>'productoId', '') <> ''
      and (coalesce(trim(l->>'lote'), '') <> '' or coalesce(trim(l->>'caducidad'), '') <> ''))      as lineas_con_lote,      -- anotar
  (select count(*) from public.stock_operaciones)                                                  as operaciones,          -- anotar
  (select count(*) from public.movimientos_stock)                                                  as movimientos;          -- anotar
