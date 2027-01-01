-- Q19 · Comprobación posterior (SOLO LECTURA). Las columnas lógicas deben salir a true.
-- Las «huella_…» son el md5 del cuerpo de cada función: compararlas con el README.
select
  position('private.pm13_fichaje_zona(v_emp.local_id)' in f.prosrc) > 0 and position('current_date' in f.prosrc) = 0 as fichar_en_hora_local,
  position('private.pm13_fichaje_hoy(p_local_id)' in m.prosrc) > 0 and position('current_date' in m.prosrc) = 0 as manual_en_hora_local,
  position('private.pm13_fichaje_hoy(' in c.prosrc) > 0 and position('current_date' in c.prosrc) = 0 as corregir_en_hora_local,
  f.prosecdef and m.prosecdef and c.prosecdef as security_definer,
  not has_function_privilege('anon', f.oid, 'execute') as anon_sin_permiso_fichar,
  has_function_privilege('authenticated', f.oid, 'execute') as authenticated_con_permiso_fichar,
  not has_function_privilege('anon', 'private.pm13_fichaje_zona(text)', 'execute')
    and not has_function_privilege('authenticated', 'private.pm13_fichaje_zona(text)', 'execute')
    and not has_function_privilege('anon', 'private.pm13_fichaje_hoy(text)', 'execute')
    and not has_function_privilege('authenticated', 'private.pm13_fichaje_hoy(text)', 'execute') as auxiliares_cerradas,
  md5(f.prosrc) as huella_fichar,
  md5(m.prosrc) as huella_manual,
  md5(c.prosrc) as huella_corregir
from pg_proc f, pg_proc m, pg_proc c
where f.oid = 'public.pm13_fichar(text,text,text,text)'::regprocedure
  and m.oid = 'public.pm13_fichaje_manual(text,text,date,text,text,text,text)'::regprocedure
  and c.oid = 'public.pm13_corregir_fichaje(text,date,text,text,text,text)'::regprocedure;
