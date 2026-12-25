-- Fase 4 del inventario · entrega 3 (INV-16, INV-30, INV-35) e INV-35b. Comprobación previa: SOLO LECTURA.
-- Ejecutar en producción antes de la primera migración (20261226100000_inv16_catalogo_tablas.sql).
-- Las columnas marcadas «true» deben salir true y las marcadas «0», 0. Anotar operaciones y movimientos.
with lista as (
  select k.empresa_id, e->>'id' as id
    from public.almacen_kv k, jsonb_array_elements(k.value) e
   where k.key = 'productos' and k.local_id is null and jsonb_typeof(k.value) = 'array'
)
select
  -- Nada de la entrega 3 existe todavía.
  to_regclass('public.catalogo_productos') is null
    and to_regclass('private.inv16_espejo_incidencias') is null
    and to_regclass('private.inv16_lecturas_dobles') is null
    and to_regclass('private.inv16_lectura_tabla') is null
    and to_regclass('public.inv35_productos_fusionados') is null
    and to_regprocedure('private.inv16_espejar_catalogo(text,jsonb)') is null
    and to_regprocedure('private.inv16_espejo_almacen_kv()') is null
    and to_regprocedure('private.inv16_catalogo_diferencias(text)') is null
    and to_regprocedure('public.inv16_catalogo_lectura_doble(text,text)') is null
    and to_regprocedure('public.inv16_catalogo_leer(text,text)') is null
    and to_regprocedure('private.inv16_fijar_lectura_tabla(text,text,boolean)') is null
    and to_regprocedure('private.inv30_huerfanos()') is null
    and to_regprocedure('public.inv35_fusionar_productos(text,text,text,text,text,text)') is null
    and to_regprocedure('public.inv30_proveedor_en_uso(text,text)') is null
    and not exists (select 1 from pg_constraint where conname like 'inv30\_%')
    and not exists (select 1 from pg_trigger where tgname = 'inv16_catalogo_espejo')            as entrega3_no_aplicada,   -- true
  -- Lo que necesitan las siete migraciones.
  to_regclass('public.almacen_kv') is not null and to_regclass('public.stock_ubicacion') is not null
    and to_regclass('public.stock_espacio_saldo') is not null and to_regclass('public.stock_producto_espacios') is not null
    and to_regclass('public.stock_operaciones') is not null and to_regclass('public.movimientos_stock') is not null
    and to_regclass('public.stock_espacio_activacion') is not null and to_regclass('public.catalogo_tpv_productos') is not null
    and to_regclass('public.proveedores_empresa') is not null and to_regclass('public.albaranes_empresa') is not null
    and to_regclass('public.facturas_directas_empresa') is not null
    and to_regprocedure('private.la_tiene_local(text,text)') is not null
    and to_regprocedure('private.la_tiene_empresa(text)') is not null
    and to_regprocedure('private.pm07_puede_gestionar_stock()') is not null
    and to_regprocedure('private.pm08_validar_operation_id(text)') is not null                 as dependencias,           -- true
  -- INV-35b mira las recetas del servidor (entrega 4, en producción desde el 24/12/2026).
  to_regclass('public.inv13_recetas') is not null                                               as recetas_servidor,       -- true
  -- INV-35 añade FUSION_PRODUCTOS a los tipos de hoy (los de INV-08).
  (select bool_and(pg_get_constraintdef(c.oid) like '%''AJUSTE_ENTRE_PRODUCTOS''%'
                   and pg_get_constraintdef(c.oid) not like '%FUSION_PRODUCTOS%') and count(*) = 2
     from pg_constraint c
    where (c.conrelid = 'public.stock_operaciones'::regclass and c.conname = 'stock_operaciones_tipo_check')
       or (c.conrelid = 'public.movimientos_stock'::regclass and c.conname = 'movimientos_stock_tipo_check')) as tipos_movimiento,   -- true
  -- El catálogo que se copia a la tabla (la migración del paso 1 falla si no coincide).
  (select count(distinct empresa_id) from lista)                                                as empresas_con_catalogo,  -- producción 25/12: 1
  (select count(*) from lista)                                                                  as productos_en_listas,    -- producción 25/12: 11
  (select count(*) from (select empresa_id, id from lista group by 1, 2 having count(*) > 1) x) as ids_repetidos,          -- 0
  (select count(*) from lista where nullif(btrim(id), '') is null)                              as productos_sin_id,       -- 0
  (select count(*) from public.almacen_kv
    where key = 'productos' and local_id is null and jsonb_typeof(value) <> 'array')            as listas_que_no_son_lista, -- 0
  -- Stock que apunta a un producto que no está en la lista: con 0, las tres claves de INV-30 se validan.
  (select count(*) from public.stock_ubicacion s
    where not exists (select 1 from lista l where l.empresa_id = s.empresa_id and l.id = s.producto_id))
  + (select count(*) from public.stock_espacio_saldo s
    where not exists (select 1 from lista l where l.empresa_id = s.empresa_id and l.id = s.producto_id))
  + (select count(*) from public.stock_producto_espacios s
    where not exists (select 1 from lista l where l.empresa_id = s.empresa_id and l.id = s.producto_id)) as stock_huerfano,   -- 0
  -- Albaranes y facturas directas con un proveedor que no existe o es de otra empresa (INV-30b).
  (select count(*) from (select id from public.proveedores_empresa group by id having count(*) > 1) x) as proveedor_id_repetido, -- 0
  (select count(*) from public.albaranes_empresa a where a.proveedor_id is not null and not exists
     (select 1 from public.proveedores_empresa p where p.id = a.proveedor_id and p.empresa_id = a.empresa_id))
  + (select count(*) from public.facturas_directas_empresa f where f.proveedor_id is not null and not exists
     (select 1 from public.proveedores_empresa p where p.id = f.proveedor_id and p.empresa_id = f.empresa_id)) as proveedor_mal_ligado, -- 0
  (select count(*) from public.stock_espacio_activacion where estado in ('ACTIVO', 'PAUSADO'))   as locales_con_espacios,   -- producción 25/12: 0
  (select count(*) from public.inv13_recetas)                                                   as recetas,                -- producción 25/12: 0
  (select count(*) from public.stock_operaciones)                                               as operaciones,            -- anotar (25/12: 9)
  (select count(*) from public.movimientos_stock)                                               as movimientos;            -- anotar (25/12: 9)
