-- Q18 · Comprobación posterior (SOLO LECTURA). Las columnas lógicas deben salir a true.
-- «huella» es el md5 del cuerpo: compararlo con el README (uno para producción y otro para QA).
select
  position('-- Q18: la ficha sale de public.empleados' in p.prosrc) > 0 as q18_aplicada,
  md5(p.prosrc) as huella,
  p.prosecdef as security_definer,
  not has_function_privilege('anon', p.oid, 'execute') as anon_sin_permiso,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_con_permiso
from pg_proc p
where p.oid = 'public.obtener_contexto_operativo(text)'::regprocedure;
