-- F6 · Resumen diario al móvil · Comprobación posterior (SOLO LECTURA). Todas las columnas lógicas deben salir a true.
-- Va después de 20270102100000_f6_avisos_diarios.sql y 20270102120000_f6_avisos_diarios_local_activo.sql.
-- Las huellas son md5 del cuerpo de cada función (prosrc) y deben ser las del README (las mismas que dio QA).
-- No lee el valor de ninguna clave de Vault: solo sus nombres.
with f as (
  select
    to_regprocedure('public.inv_avisos_diarios_leer(text, text)') as leer,
    to_regprocedure('public.inv_avisos_diarios_guardar(text, text, boolean, smallint)') as guardar,
    to_regprocedure('private.inv_avisos_resumen_local(text, text, date)') as resumen,
    to_regprocedure('private.inv_avisos_clave_valida(text)') as clave,
    to_regprocedure('public.inv_avisos_diarios_reclamar(text, timestamptz)') as reclamar,
    to_regprocedure('public.inv_avisos_diarios_resultado(text, text, text, date, jsonb)') as resultado,
    to_regprocedure('private.inv_avisos_diarios_barrido()') as barrido
), h as (
  select f.*,
    (select md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = f.leer) as h_leer,
    (select md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = f.guardar) as h_guardar,
    (select md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = f.resumen) as h_resumen,
    (select md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = f.clave) as h_clave,
    (select md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = f.reclamar) as h_reclamar,
    (select md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = f.resultado) as h_resultado,
    (select md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = f.barrido) as h_barrido
  from f
)
select
  to_regclass('public.inv_avisos_diarios') is not null as tabla_avisos_existe,
  coalesce((select c.relrowsecurity from pg_catalog.pg_class c where c.oid = to_regclass('public.inv_avisos_diarios')), false)
    as tabla_con_rls,
  case when to_regclass('public.inv_avisos_diarios') is null then false
       else not has_table_privilege('anon', to_regclass('public.inv_avisos_diarios'), 'select')
        and not has_table_privilege('authenticated', to_regclass('public.inv_avisos_diarios'), 'select')
        and not has_table_privilege('authenticated', to_regclass('public.inv_avisos_diarios'), 'insert') end
    as tabla_cerrada_a_sesiones,
  h.leer is not null and h.guardar is not null and h.resumen is not null and h.clave is not null
    and h.reclamar is not null and h.resultado is not null and h.barrido is not null as siete_funciones,
  h.h_leer = '678a7e2737a1bd3c979f5260f13c94a6' and h.h_guardar = 'ad92ed31ea6e6adf9df797c7efe7ec4f'
    and h.h_resumen = 'b0c095d0993602d7fddb12ef1b72fd1b' and h.h_clave = '355414deffaebbe4ecec531977938335'
    and h.h_resultado = 'e8780c885fc7b0c5c78139b90fe5d2e2' as cinco_funciones_de_la_migracion,
  h.h_reclamar = '2b3389f3087070d19c617d43d91d0702' and h.h_barrido = '7d453eb246f21e2e12995188aba2fa6e'
    as arreglo_de_locales_activos,
  (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""'])
     from pg_catalog.pg_proc p where p.proname like 'inv\_avisos\_%') is true as seguras_y_sin_ruta,
  coalesce(has_function_privilege('authenticated', h.leer, 'execute') and has_function_privilege('authenticated', h.guardar, 'execute')
    and not has_function_privilege('anon', h.leer, 'execute') and not has_function_privilege('anon', h.guardar, 'execute'), false)
    as pantalla_solo_con_sesion,
  coalesce(has_function_privilege('service_role', h.reclamar, 'execute') and has_function_privilege('service_role', h.resultado, 'execute')
    and not has_function_privilege('authenticated', h.reclamar, 'execute') and not has_function_privilege('anon', h.reclamar, 'execute')
    and not has_function_privilege('authenticated', h.resultado, 'execute') and not has_function_privilege('anon', h.resultado, 'execute'), false)
    as servidor_solo_service_role,
  coalesce(not has_function_privilege('authenticated', h.resumen, 'execute') and not has_function_privilege('authenticated', h.clave, 'execute')
    and not has_function_privilege('authenticated', h.barrido, 'execute') and not has_function_privilege('anon', h.barrido, 'execute')
    and not has_function_privilege('service_role', h.barrido, 'execute'), false)
    as internas_cerradas,
  exists (select 1 from cron.job j where j.jobname = 'inv-avisos-diarios' and j.schedule = '7 * * * *'
           and j.command = 'select private.inv_avisos_diarios_barrido()') as tarea_cada_hora,
  exists (select 1 from vault.secrets s where s.name = 'inv_avisos_diarios_token') as clave_del_aviso,
  case when exists (select 1 from vault.secrets s where s.name = 'inv_avisos_diarios_url') then 'si' else 'no' end as direccion_puesta,
  case when to_regclass('public.inv_avisos_diarios') is null then null
       else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.inv_avisos_diarios', false, true, '')))[1]::text::integer end
    as locales_configurados,
  h.h_leer as huella_leer, h.h_guardar as huella_guardar, h.h_resumen as huella_resumen, h.h_clave as huella_clave,
  h.h_reclamar as huella_reclamar, h.h_resultado as huella_resultado, h.h_barrido as huella_barrido
from h;
