-- Fase 3 del inventario: comprobación previa en producción. SOLO LECTURA: no cambia nada.
-- Las casillas deben salir «true»; «dependencias», «permisos_salidas» y «columnas» deben coincidir con el README (iguales a QA).
select jsonb_build_object(
 'tablas', to_regclass('public.movimientos_stock') is not null and to_regclass('public.stock_operaciones') is not null
           and to_regclass('public.stock_espacio_activacion') is not null and to_regclass('public.almacen_kv') is not null
           and to_regclass('public.perfiles') is not null,
 'fase2_aplicada', to_regprocedure('public.inv17_resumen_consumo(text,text,integer)') is not null,
 'inv28_no_aplicada', to_regprocedure('public.inv28_registrar_merma(text,text,text,text,numeric,text,text,numeric,text)') is null
           and to_regclass('public.inv28_mermas_pendientes') is null and to_regclass('public.inv28_limite_merma') is null
           and to_regprocedure('private.inv28_puede_ver_mermas(text,text)') is null,
 'dependencias', (select jsonb_object_agg(p.oid::regprocedure::text, md5(p.prosrc)) from pg_proc p where p.oid in (
   to_regprocedure('private.registrar_salida_stock(text,text,text,text,numeric,text,text,numeric,text)'),
   to_regprocedure('public.registrar_salida_stock(text,text,text,text,numeric,text,text,numeric,text)'),
   to_regprocedure('public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text)'),
   to_regprocedure('private.la_tiene_local(text,text)'), to_regprocedure('private.la_tiene_empresa(text)'),
   to_regprocedure('private.pm07_puede_gestionar_stock()'), to_regprocedure('private.la_rol()'),
   to_regprocedure('private.la_usuario_activo()'), to_regprocedure('private.pm09_bloquear_operation_id_stock(text)'))),
 'permisos_salidas', (select jsonb_object_agg(p.oid::regprocedure::text, has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.oid in (
   to_regprocedure('private.registrar_salida_stock(text,text,text,text,numeric,text,text,numeric,text)'),
   to_regprocedure('public.registrar_salida_stock(text,text,text,text,numeric,text,text,numeric,text)'),
   to_regprocedure('public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text)'),
   to_regprocedure('private.pm07_puede_gestionar_stock()'))),
 'columnas', (select md5(string_agg(table_name||'.'||column_name||':'||data_type||':'||is_nullable, ',' order by table_name, column_name))
   from information_schema.columns where table_schema = 'public' and table_name in
   ('movimientos_stock','stock_espacio_activacion','almacen_kv','perfiles')),
 'operaciones', (select count(*) from public.stock_operaciones),
 'movimientos', (select count(*) from public.movimientos_stock)
) as preflight;
