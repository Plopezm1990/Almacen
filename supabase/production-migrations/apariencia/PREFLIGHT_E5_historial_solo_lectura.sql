-- ============================================================================
-- APAR-5 · Comprobación previa en producción · SOLO LECTURA
-- ----------------------------------------------------------------------------
-- Antes de aplicar supabase/migrations/20261230100000_apar5_apariencia_historial.sql.
-- No cambia nada. Todas las columnas booleanas deben salir a true.
-- Los recuentos se anotan y no deben cambiar con la migración.
-- ============================================================================
with funciones(firma, huella) as (values
  ('public.abc_apariencia_leer(text)',                          'bf132936fb9352b7768be9ad2f20be1f'),
  ('public.abc_apariencia_guardar(text,bigint,text,text,jsonb)', '54fc5b91afff7ab176d50b4a6d55b3b6'),
  ('public.abc_apariencia_restaurar(text,bigint)',              '2ca2b765b15124fd95f94cb15712fa10'),
  ('public.abc_apariencia_listar_delegaciones(text)',           'db0fe3553e77dbcbf20b1b21249dde28'),
  ('private.abc_apariencia_puede_aplicar(text)',                '771f8521d04ca52ab884a002e81cf79b')
), columnas(tabla, columna) as (values
  ('apariencia_empresa','empresa_id'), ('apariencia_empresa','revision'),
  ('apariencia_revisiones','empresa_id'), ('apariencia_revisiones','revision'), ('apariencia_revisiones','diseno'),
  ('apariencia_revisiones','paleta'), ('apariencia_revisiones','colores'), ('apariencia_revisiones','accion'),
  ('apariencia_revisiones','creado_en'), ('apariencia_revisiones','actor_user_id'),
  ('perfiles','user_id'), ('perfiles','nombre'), ('perfiles','activo'),
  ('membresias_usuario','id'), ('membresias_usuario','user_id'), ('membresias_usuario','empresa_id'),
  ('membresias_usuario','rol'), ('membresias_usuario','activo')
)
select
  to_regprocedure('public.abc_apariencia_historial(text)') is null                          as historial_no_aplicada,
  (select count(*) = 5 from funciones f
     join pg_proc p on p.oid = to_regprocedure(f.firma) and md5(p.prosrc) = f.huella)       as funciones_iguales_a_qa,
  (select count(*) = 18 from columnas c
     join information_schema.columns i
       on i.table_schema = 'public' and i.table_name = c.tabla and i.column_name = c.columna) as columnas,
  (select string_agg(f.firma, ', ') from funciones f
     left join pg_proc p on p.oid = to_regprocedure(f.firma)
    where p.oid is null or md5(p.prosrc) <> f.huella)                                       as funciones_distintas,
  (select count(*) from public.apariencia_empresa)                                          as empresas_con_apariencia,
  (select count(*) from public.apariencia_empresa where paleta is not null or colores is not null or diseno <> 'orbita')
                                                                                            as empresas_con_diseno_propio,
  (select count(*) from public.apariencia_revisiones)                                       as cambios_guardados;
