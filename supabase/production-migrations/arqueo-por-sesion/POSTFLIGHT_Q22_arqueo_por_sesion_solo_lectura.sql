-- Comprobación posterior de Q22 (solo lectura). Todas las columnas lógicas deben salir a true.
-- huella_funcion es informativa: debe coincidir con la del README.
with f as (
  select p.* from pg_proc p
   where p.oid = to_regprocedure('public.abc_registrar_arqueo_caja(text,text,text,uuid,uuid,uuid,text,numeric,jsonb,text,date)')
)
select
  (select (length(prosrc) - length(replace(prosrc, 'and a.fecha=p_operating_day and a.session_id=p_session_id', '')))
      = length('and a.fecha=p_operating_day and a.session_id=p_session_id')
      and (length(prosrc) - length(replace(prosrc, 'and a.fecha=p_operating_day', ''))) = length('and a.fecha=p_operating_day') from f)
    as funcion_comprueba_por_sesion_y_dia,
  (select prosecdef from f)
    as sigue_security_definer,
  (select coalesce(array_to_string(proconfig, ',') in ('search_path=""', 'search_path='), false) from f)
    as sigue_search_path_vacio,
  (select has_function_privilege('authenticated', oid, 'EXECUTE')
      and not has_function_privilege('anon', oid, 'EXECUTE') from f)
    as permisos_iguales,
  not exists(select 1 from pg_indexes where schemaname='public' and tablename='arqueos_caja'
              and indexname='pm08_un_arqueo_activo_dia_local')
    as indice_por_dia_quitado,
  exists(select 1 from pg_index i join pg_class c on c.oid=i.indexrelid
          where c.relname='q22_un_arqueo_activo_sesion' and i.indisunique
            and pg_get_expr(i.indpred, i.indrelid) = '((estado = ''ACTIVO''::text) AND (session_id IS NOT NULL))'
            and pg_get_indexdef(i.indexrelid) like '%(empresa_id, local_id, session_id, fecha)%')
    as indice_por_sesion_y_dia,
  exists(select 1 from pg_index i join pg_class c on c.oid=i.indexrelid
          where c.relname='q22_un_arqueo_activo_dia_sin_sesion' and i.indisunique
            and pg_get_expr(i.indpred, i.indrelid) = '((estado = ''ACTIVO''::text) AND (session_id IS NULL))')
    as indice_por_dia_sin_sesion,
  (select md5(prosrc) from f)
    as huella_funcion;
