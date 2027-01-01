-- Comprobación previa de Q22 (solo lectura). Todas las columnas deben salir a true.
select
  to_regprocedure('public.abc_registrar_arqueo_caja(text,text,text,uuid,uuid,uuid,text,numeric,jsonb,text,date)') is not null
    as funcion_existe,
  coalesce((select md5(p.prosrc) = 'c066ae69ec3fd49ce9037841c5af65b9' from pg_proc p
     where p.oid = to_regprocedure('public.abc_registrar_arqueo_caja(text,text,text,uuid,uuid,uuid,text,numeric,jsonb,text,date)')), false)
    as funcion_es_la_esperada,
  exists(select 1 from pg_indexes where schemaname='public' and tablename='arqueos_caja'
          and indexname='pm08_un_arqueo_activo_dia_local')
    as indice_por_dia_presente,
  not exists(select 1 from pg_indexes where schemaname='public' and tablename='arqueos_caja'
              and indexname in ('q22_un_arqueo_activo_sesion','q22_un_arqueo_activo_dia_sin_sesion'))
    as q22_no_aplicada,
  not exists(select 1 from public.arqueos_caja where estado='ACTIVO' and session_id is not null
              group by empresa_id, local_id, session_id, fecha having count(*) > 1)
    as sin_duplicados_por_sesion_y_dia;
