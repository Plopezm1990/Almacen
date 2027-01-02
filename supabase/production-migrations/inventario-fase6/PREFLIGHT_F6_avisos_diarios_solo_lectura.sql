-- F6 · Resumen diario al móvil · Comprobación previa (SOLO LECTURA). Todas las columnas lógicas deben salir a true.
-- Va antes de 20270102100000_f6_avisos_diarios.sql y 20270102120000_f6_avisos_diarios_local_activo.sql.
-- No lee el valor de ninguna clave de Vault: solo sus nombres.
select
  (select count(distinct n.nspname || '.' || p.proname) from pg_catalog.pg_proc p
     join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('net', 'http_post'), ('vault', 'create_secret'), ('cron', 'schedule'), ('cron', 'unschedule'))) = 4
    as pg_net_pg_cron_y_vault,
  to_regclass('vault.secrets') is not null and to_regclass('vault.decrypted_secrets') is not null and to_regclass('cron.job') is not null
    as tablas_de_vault_y_cron,
  to_regclass('public.stock_estado') is not null and to_regclass('public.inv14_lotes') is not null
    and to_regclass('public.inv28_mermas_pendientes') is not null and to_regclass('public.almacen_kv') is not null
    as tablas_de_inventario,
  (select count(*) from pg_catalog.pg_attribute a
    where not a.attisdropped and a.attnum > 0 and (a.attrelid, a.attname) in (
      ('public.stock_estado'::regclass, 'empresa_id'), ('public.stock_estado'::regclass, 'local_id'),
      ('public.stock_estado'::regclass, 'producto_id'), ('public.stock_estado'::regclass, 'bajo_minimo'),
      ('public.inv14_lotes'::regclass, 'empresa_id'), ('public.inv14_lotes'::regclass, 'local_id'),
      ('public.inv14_lotes'::regclass, 'caducidad'), ('public.inv14_lotes'::regclass, 'saldo'), ('public.inv14_lotes'::regclass, 'anulado'),
      ('public.inv28_mermas_pendientes'::regclass, 'empresa_id'), ('public.inv28_mermas_pendientes'::regclass, 'local_id'),
      ('public.inv28_mermas_pendientes'::regclass, 'estado'),
      ('public.almacen_kv'::regclass, 'empresa_id'), ('public.almacen_kv'::regclass, 'key'), ('public.almacen_kv'::regclass, 'value'),
      ('public.locales'::regclass, 'id'), ('public.locales'::regclass, 'empresa_id'), ('public.locales'::regclass, 'activo'))) = 18
    as columnas_que_lee,
  to_regprocedure('private.la_tiene_local(text, text)') is not null and to_regprocedure('private.la_rol()') is not null
    and to_regprocedure('auth.uid()') is not null
    as funciones_de_acceso,
  (select count(*) from pg_catalog.pg_roles where rolname in ('anon', 'authenticated', 'service_role')) = 3 as roles,
  to_regclass('public.suscripciones_push') is not null as tabla_de_suscripciones,
  to_regclass('public.inv_avisos_diarios') is null as tabla_avisos_no_existe,
  not exists (select 1 from pg_catalog.pg_proc p where p.proname like 'inv\_avisos\_%') as funciones_avisos_no_existen,
  not exists (select 1 from cron.job j where j.jobname = 'inv-avisos-diarios') as tarea_no_existe,
  not exists (select 1 from vault.secrets s where s.name in ('inv_avisos_diarios_token', 'inv_avisos_diarios_url')) as claves_no_existen,
  (select count(*) from cron.job) as tareas_programadas,
  (select count(*) from public.suscripciones_push) as suscripciones_push;
