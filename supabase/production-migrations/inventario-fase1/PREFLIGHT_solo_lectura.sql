-- Fase 1 del inventario: comprobación previa en producción. SOLO LECTURA: no cambia nada.
-- Todas las columnas deben salir «true» y las huellas deben coincidir con el README.
select jsonb_build_object(
 'inv15_tabla', to_regclass('public.proveedores_empresa') is not null,
 'inv15_funciones', to_regprocedure('private.pm06_puede_gestionar_finanzas()') is not null and to_regprocedure('private.la_tiene_empresa(text)') is not null,
 'inv15_no_aplicada', not exists (select 1 from pg_trigger where tgname = 'inv15_proveedores_guardia'),
 'inv15_politica_borrado_original', (select pg_get_expr(polqual, polrelid) from pg_policy where polname = 'proveedores_empresa_delete') = 'private.la_tiene_empresa(empresa_id)',
 'inv02_tablas', to_regclass('public.almacen_kv') is not null and to_regclass('public.stock_ubicacion') is not null
                 and to_regclass('public.stock_espacio_saldo') is not null and to_regclass('public.catalogo_tpv_productos') is not null,
 'stock_funciones', to_regprocedure('private.pm07_puede_gestionar_stock()') is not null and to_regprocedure('private.la_tiene_local(text,text)') is not null
                 and to_regprocedure('private.pm07_validar_cantidad(numeric,boolean,smallint)') is not null and to_regprocedure('private.pm08_validar_operation_id(text)') is not null,
 'inv02_no_aplicada', to_regprocedure('public.inv02_configurar_cantidades_producto(text,text,text,boolean,numeric)') is null,
 'inv03_tablas', to_regclass('public.stock_operaciones') is not null and to_regclass('public.movimientos_stock') is not null,
 'inv03_no_aplicada', to_regprocedure('public.inv03_revertir_recepcion_stock(text,text,text)') is null,
 'inv06_definicion_original', (select md5(prosrc) from pg_proc where oid = to_regprocedure('private.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb)')) = '2723d31224a33c244a0b666e0bec14fa',
 'inv01_tabla_activacion', to_regclass('public.stock_espacio_activacion') is not null,
 'inv01_no_aplicada', to_regprocedure('public.inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb)') is null,
 'inv01_tipos_originales', (select md5(pg_get_constraintdef(oid)) from pg_constraint where conname = 'stock_operaciones_tipo_check') = 'dde13d7f52d8cd764ea2a2062ab52174'
                 and (select md5(pg_get_constraintdef(oid)) from pg_constraint where conname = 'movimientos_stock_tipo_check') = 'dde13d7f52d8cd764ea2a2062ab52174',
 'dependencias', (select jsonb_object_agg(p.oid::regprocedure::text, md5(p.prosrc)) from pg_proc p where p.oid in (
   to_regprocedure('private.pm07_validar_cantidad(numeric,boolean,smallint)'), to_regprocedure('private.pm08_validar_operation_id(text)'),
   to_regprocedure('private.la_tiene_local(text,text)'), to_regprocedure('private.pm07_puede_gestionar_stock()'),
   to_regprocedure('private.pm06_puede_gestionar_finanzas()'), to_regprocedure('private.la_tiene_empresa(text)')))
) as preflight;
