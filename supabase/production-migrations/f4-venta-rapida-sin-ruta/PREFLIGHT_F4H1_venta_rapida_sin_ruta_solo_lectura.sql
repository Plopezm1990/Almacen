-- F4-H1 · Comprobación previa (SOLO LECTURA). Todas las columnas lógicas deben salir a true.
-- Las dos funciones deben ser las vivas del 02/01/2027 (copias en docs/rediseno/auditoria-tpv/f4-fix/vivas/).
with f as (
  select
    to_regprocedure('private.abc_a10_validar_rutas_envio(text,text,uuid,text)') as rutas,
    to_regprocedure('private.abc_a10_procesar_transiciones_linea()') as trig
)
select
  to_regprocedure('private.abc_venta_rapida_interna()') is not null as marca_venta_rapida_existe,
  f.rutas is not null as funcion_rutas_existe,
  f.trig is not null as funcion_disparador_existe,
  md5(pg_get_functiondef(f.rutas)) = '430890be3347b6cd856ebcb2a16dd384' as rutas_es_la_esperada,
  md5(pg_get_functiondef(f.trig)) = '40efc1affa19796cf7b3cea932ff7820' as disparador_es_el_esperado,
  strpos(pg_get_functiondef(f.rutas), 'F4-H1') = 0 and strpos(pg_get_functiondef(f.trig), 'F4-H1') = 0 as f4h1_no_aplicada,
  exists (select 1 from pg_trigger t where t.tgfoid = f.trig and not t.tgisinternal) as disparador_puesto,
  md5(pg_get_functiondef(f.rutas)) as huella_rutas,
  md5(pg_get_functiondef(f.trig)) as huella_disparador
from f;
