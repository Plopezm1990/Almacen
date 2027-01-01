-- Q19 · Comprobación previa (SOLO LECTURA). Todas las columnas deben salir a true.
select
  (select md5(prosrc) from pg_proc where oid = 'public.pm13_fichar(text,text,text,text)'::regprocedure)
    = '35657e0fdd3ea76c8b26ed46054704d9' as fichar_es_la_esperada,
  (select md5(prosrc) from pg_proc where oid = 'public.pm13_fichaje_manual(text,text,date,text,text,text,text)'::regprocedure)
    = 'f8282f62a319bc775632793283fa1438' as manual_es_la_esperada,
  (select md5(prosrc) from pg_proc where oid = 'public.pm13_corregir_fichaje(text,date,text,text,text,text)'::regprocedure)
    = 'e9d4ab21ef91cbe325d49e0048283a01' as corregir_es_la_esperada,
  to_regprocedure('private.pm13_fichaje_zona(text)') is null as q19_no_aplicada,
  to_regclass('private.abc_operating_day_reglas') is not null as tabla_reglas_dia,
  (select count(*) from information_schema.columns c
    where c.table_schema = 'private' and c.table_name = 'abc_operating_day_reglas'
      and c.column_name in ('empresa_id', 'local_id', 'timezone_name', 'vigente_desde', 'vigente_hasta', 'version')) = 6 as columnas_reglas_dia,
  to_regclass('public.locales') is not null as tabla_locales;
