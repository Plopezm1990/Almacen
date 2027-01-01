-- Comprobación posterior de Q29 (solo lectura). Todas las columnas deben salir a true.
select
  to_regprocedure('public.abc_devolver_parte_pago_encargo_caja(text,text,text,numeric,text,uuid)') is not null
    as funcion_existe,
  coalesce((select p.prosecdef from pg_proc p
     where p.oid = to_regprocedure('public.abc_devolver_parte_pago_encargo_caja(text,text,text,numeric,text,uuid)')), false)
    as security_definer,
  coalesce((select p.proconfig::text like '%search_path=%' and p.proconfig::text not like '%public%' from pg_proc p
     where p.oid = to_regprocedure('public.abc_devolver_parte_pago_encargo_caja(text,text,text,numeric,text,uuid)')), false)
    as search_path_vacio,
  has_function_privilege('authenticated', 'public.abc_devolver_parte_pago_encargo_caja(text,text,text,numeric,text,uuid)', 'EXECUTE')
    as authenticated_puede_ejecutar,
  not has_function_privilege('anon', 'public.abc_devolver_parte_pago_encargo_caja(text,text,text,numeric,text,uuid)', 'EXECUTE')
    as anon_no_puede_ejecutar,
  to_regprocedure('public.abc_revertir_pago_encargo_caja(text,text,text,text,uuid)') is not null
    and to_regprocedure('public.revertir_pago_encargo(text,text,text,text)') is not null
    as reverso_completo_intacto;
