-- Fase 4 del inventario · entrega 4 (INV-13, recetas). Comprobación posterior: SOLO LECTURA.
-- Ejecutar en producción después de las tres migraciones de la entrega. Todas las filas deben dar ok = true.
-- Las huellas son las de QA (24/12/2026), donde están aplicadas las mismas tres migraciones.
with esperadas(firma, huella, web) as (values
  ('public.inv13_guardar_receta(text,text,text,text,numeric,jsonb,text)', 'be22141bc7baf511259561e74f45c13b', true),
  ('public.inv13_borrar_receta(text,text,text)', 'f8708b53c23630a4925f4e06c38b99ae', true),
  ('public.inv13_activar_recetas(text,text,boolean)', 'f3612460dc6f22a89e8cc50fba3f2852', true),
  ('private.inv13_receta_venta(text,text,text)', 'c5d448e10865793fb8dea3b5e8cec447', false),
  ('private.inv13_redondear_arriba(numeric,integer)', '27ca9909983d1f571c06ac2f7141ff36', false),
  ('private.inv13_consumir_receta_linea(public.pedido_lineas,text,text,jsonb)', '40b78ca27f41fe8fb70e6ba372cc2f16', false),
  ('private.inv13_revertir_receta_linea(public.pedido_lineas,text,text)', 'f0b8a7d493f72800232b4c4afbb2960f', false),
  ('private.inv13_merma_receta_linea(public.pedido_lineas,text,text)', 'd78eabd1598c5a03f33a140591d24608', false),
  ('private.abc_stock_consumir_linea(public.pedido_lineas,text,text)', '156779827cc5dc0fbc470c1616717ac1', false),
  ('private.abc_stock_reservar_linea(public.pedido_lineas,text)', '162aea63ab5dba805404ada756c94cbc', false),
  ('private.abc_stock_revertir_linea(public.pedido_lineas,text)', '336ad995cecf8c1d61ee1777096e0226', false),
  ('private.abc_stock_registrar_merma_linea(public.pedido_lineas,text)', 'a35bcdc6c7d32e4f7dcd0ec0ddb82a49', false)
), tablas(nombre) as (values ('inv13_recetas'), ('inv13_recetas_local'), ('inv13_faltantes'))
select 'huella ' || e.firma as comprobacion,
  coalesce((select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(e.firma)) = e.huella, false) as ok
from esperadas e
union all
select 'permisos ' || e.firma,
  coalesce(has_function_privilege('authenticated', to_regprocedure(e.firma), 'execute') = e.web
    and not has_function_privilege('anon', to_regprocedure(e.firma), 'execute'), false)
from esperadas e
union all
select 'tabla con RLS y solo lectura para authenticated: ' || t.nombre,
  coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.' || t.nombre)), false)
  and (select coalesce(string_agg(g.grantee || ':' || g.privilege_type, ',' order by g.grantee, g.privilege_type), '')
         from information_schema.role_table_grants g
        where g.table_schema = 'public' and g.table_name = t.nombre and g.grantee in ('anon', 'authenticated', 'PUBLIC'))
      = 'authenticated:SELECT'
from tablas t
union all
select 'ningún local con el interruptor de recetas encendido', (select count(*) from public.inv13_recetas_local where activo) = 0
union all
select 'ninguna receta guardada todavía', (select count(*) from public.inv13_recetas) = 0
union all
select 'ningún faltante', (select count(*) from public.inv13_faltantes) = 0
union all
select 'ninguna venta con receta', (select count(*) from public.stock_operaciones where payload->>'origen' = 'INV13_RECETA') = 0
  and (select count(*) from public.movimientos_stock where datos->>'origen' = 'INV13_RECETA') = 0;

-- Y aparte, para comparar con la comprobación previa (deben ser iguales, salvo ventas hechas entre medias):
select (select count(*) from public.stock_operaciones) as operaciones,
       (select count(*) from public.movimientos_stock) as movimientos,
       (select count(*) from public.abc_stock_lineas)  as lineas_stock;
