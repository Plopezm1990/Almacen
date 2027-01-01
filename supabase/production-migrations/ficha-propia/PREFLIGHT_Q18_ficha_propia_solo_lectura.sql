-- Q18 · Comprobación previa (SOLO LECTURA). Todas las columnas deben salir a true.
select
  md5(p.prosrc) in ('05661e8c3cec97e4d7245e45cd826471', '223867a5ebf24cd9185d4f8914bcd430') as funcion_es_la_esperada,
  position('-- Q18: la ficha sale de public.empleados' in p.prosrc) = 0 as q18_no_aplicada,
  p.prosecdef as security_definer,
  to_regclass('public.empleados') is not null as tabla_empleados,
  (select count(*) from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'empleados'
      and c.column_name in ('id', 'empresa_id', 'local_id', 'estado', 'nombre', 'datos')) = 6 as columnas_empleados
from pg_proc p
where p.oid = 'public.obtener_contexto_operativo(text)'::regprocedure;
