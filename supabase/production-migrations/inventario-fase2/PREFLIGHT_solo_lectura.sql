-- Fase 2 del inventario: comprobación previa en producción. SOLO LECTURA: no cambia nada.
-- Las casillas deben salir «true»; «dependencias» y «columnas» deben coincidir con el README (iguales a QA).
select jsonb_build_object(
 'tablas', to_regclass('public.stock_operaciones') is not null and to_regclass('public.movimientos_stock') is not null
           and to_regclass('public.stock_ubicacion') is not null and to_regclass('public.stock_espacio_activacion') is not null
           and to_regclass('public.stock_espacio_saldo') is not null and to_regclass('public.stock_espacio_movimientos') is not null
           and to_regclass('public.almacen_kv') is not null,
 'fase1_aplicada', to_regprocedure('public.inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb)') is not null,
 'tipos_fase1', (select md5(pg_get_constraintdef(oid)) from pg_constraint where conname = 'stock_operaciones_tipo_check')
              = (select md5(pg_get_constraintdef(oid)) from pg_constraint where conname = 'movimientos_stock_tipo_check')
           and (select pg_get_constraintdef(oid) from pg_constraint where conname = 'movimientos_stock_tipo_check') like '%''PRODUCCION''%'
           and (select pg_get_constraintdef(oid) from pg_constraint where conname = 'movimientos_stock_tipo_check') not like '%''SALDO_INICIAL''%',
 'tipos_md5', (select md5(pg_get_constraintdef(oid)) from pg_constraint where conname = 'movimientos_stock_tipo_check'),
 'inv10_no_aplicada', to_regprocedure('public.inv10_registrar_apertura(text,text)') is null
           and not exists (select 1 from pg_trigger where tgname = 'inv10_saldo_inicial_alta'),
 'inv09_no_aplicada', to_regprocedure('public.inv09_reconciliar_stock(text,text)') is null,
 'inv11_no_aplicada', to_regprocedure('public.inv11_aplicar_coste_recepcion(text,text,text,jsonb)') is null
           and to_regclass('private.inv11_costes_recepcion') is null,
 'inv07_no_aplicada', to_regprocedure('public.inv07_registrar_consumo_aceite(text,text,text,text,numeric,jsonb)') is null,
 'inv08_no_aplicada', to_regprocedure('public.inv08_ajustar_entre_productos(text,text,text,text,numeric,text,numeric,text)') is null,
 'inv17_no_aplicada', to_regprocedure('public.inv17_resumen_consumo(text,text,integer)') is null,
 'disparadores_stock_ubicacion', (select string_agg(tgname, ',' order by tgname) from pg_trigger where tgrelid = 'public.stock_ubicacion'::regclass and not tgisinternal),
 'dependencias', (select jsonb_object_agg(p.oid::regprocedure::text, md5(p.prosrc)) from pg_proc p where p.oid in (
   to_regprocedure('private.la_tiene_local(text,text)'), to_regprocedure('private.pm07_puede_gestionar_stock()'),
   to_regprocedure('private.pm07_validar_cantidad(numeric,boolean,smallint)'), to_regprocedure('private.pm08_validar_operation_id(text)'),
   to_regprocedure('private.la_rol()'), to_regprocedure('private.la_usuario_activo()'),
   to_regprocedure('private.plataforma_debe_cambiar_password(uuid)'))),
 'columnas', (select md5(string_agg(table_name||'.'||column_name||':'||data_type||':'||is_nullable, ',' order by table_name, column_name))
   from information_schema.columns where table_schema = 'public' and table_name in
   ('stock_operaciones','movimientos_stock','stock_ubicacion','stock_espacio_activacion','stock_espacio_saldo','stock_espacio_movimientos','almacen_kv')),
 'operaciones', (select count(*) from public.stock_operaciones),
 'movimientos', (select count(*) from public.movimientos_stock)
) as preflight;
