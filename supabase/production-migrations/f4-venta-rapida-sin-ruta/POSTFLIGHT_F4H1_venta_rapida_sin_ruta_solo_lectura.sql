-- F4-H1 · Comprobación posterior (SOLO LECTURA). Todas las columnas lógicas deben salir a true.
-- Las huellas deben ser las mismas que dio QA después de aplicar la migración (02/01/2027).
with f as (
  select
    to_regprocedure('private.abc_a10_validar_rutas_envio(text,text,uuid,text)') as rutas,
    to_regprocedure('private.abc_a10_procesar_transiciones_linea()') as trig
)
select
  strpos(pg_get_functiondef(f.rutas), 'F4-H1') > 0 and strpos(pg_get_functiondef(f.trig), 'F4-H1') > 0 as f4h1_aplicada,
  md5(pg_get_functiondef(f.rutas)) = '0b247d58bd57adce93812b902ee06107' as rutas_como_en_qa,
  md5(pg_get_functiondef(f.trig)) = 'a4897739cccd3b67c15e2fe5a7c7bee4' as disparador_como_en_qa,
  exists (select 1 from pg_trigger t where t.tgfoid = f.trig and not t.tgisinternal) as disparador_puesto,
  not has_function_privilege('anon', f.rutas, 'execute')
    and not has_function_privilege('authenticated', f.rutas, 'execute')
    and not has_function_privilege('service_role', f.rutas, 'execute') as rutas_sin_permiso_externo,
  not has_function_privilege('anon', f.trig, 'execute')
    and not has_function_privilege('authenticated', f.trig, 'execute')
    and not has_function_privilege('service_role', f.trig, 'execute') as disparador_sin_permiso_externo,
  md5(pg_get_functiondef(f.rutas)) as huella_rutas,
  md5(pg_get_functiondef(f.trig)) as huella_disparador
from f;
