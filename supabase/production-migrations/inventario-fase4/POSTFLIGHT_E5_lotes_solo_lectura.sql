-- Fase 4 del inventario · entrega 5 (INV-14, lotes). Comprobación posterior: SOLO LECTURA.
-- Ejecutar en producción después de la migración 20261229100000_inv14_lotes.sql. Todas las filas deben dar ok = true.
-- Las huellas son las de QA (25/12/2026), donde está aplicada la misma migración.
with esperadas(firma, huella, web) as (values
  ('private.inv14_fecha(text)', 'b82315cab0c226613d9ef0852b5e3559', false),
  ('private.inv14_numero(text)', '932e2a88dd4c405de622c5c52bbf95bb', false),
  ('private.inv14_ficha(public.inv14_lotes)', 'f90edaf24a4f11f33792a21b2d3af866', false),
  ('private.inv14_crear_lotes_albaran(text,text)', 'a817a0c2f457e3319886c82049c823f5', false),
  ('private.inv14_consumir(public.movimientos_stock)', 'a97bb18c0f48106f9e2ecb47b2923334', false),
  ('private.inv14_devolver(public.movimientos_stock)', 'd6fac368fb02098088d040ce85a806dd', false),
  ('private.inv14_anular_lotes_recepcion(public.movimientos_stock,public.movimientos_stock)', '05b7b0d9799938f363d602e8b15a7a1e', false),
  ('private.inv14_movimiento_trigger()', '45b17fb086a9d9934b000d45ae91ea80', false),
  ('private.inv14_albaran_trigger()', 'ac5906404ffb35dc9adf39476482b773', false),
  ('private.inv14_cargar_existentes()', '57e266cc56a55b4c70ddd853a28a2414', false),
  ('private.inv14_comprobar_local(text,text)', 'c24103dc075c1577421c413645d3e220', false),
  ('public.inv14_lotes_local(text,text)', '7b4f719abc4a23495cec79a34fc9d77f', true),
  ('public.inv14_buscar_lote(text,text,text)', '94468ca697cf13e5cf49051cc770dd84', true),
  ('public.inv14_bloquear_lote(text,text,uuid,boolean,text)', '55717fcaf9e50a4af45f7d18dde4efc5', true)
), tablas(nombre) as (values ('public.inv14_lotes'), ('public.inv14_lote_consumos'), ('private.inv14_errores')),
disparadores(tabla, nombre) as (values ('public.movimientos_stock', 'inv14_lotes_movimiento'), ('public.albaranes_empresa', 'inv14_lotes_albaran'))
select 'huella ' || e.firma as comprobacion,
  coalesce((select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(e.firma)) = e.huella, false) as ok
from esperadas e
union all
select 'permisos ' || e.firma,
  coalesce(has_function_privilege('authenticated', to_regprocedure(e.firma), 'execute') = e.web
    and not has_function_privilege('anon', to_regprocedure(e.firma), 'execute'), false)
from esperadas e
union all
-- Nadie lee las tablas directamente: la pantalla usa las funciones.
select 'tabla con RLS y sin permisos para la web: ' || t.nombre,
  coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass(t.nombre)), false)
  and not exists (select 1 from information_schema.role_table_grants g
                   where g.table_schema || '.' || g.table_name = t.nombre and g.grantee in ('anon', 'authenticated', 'PUBLIC'))
from tablas t
union all
select 'disparador ' || d.nombre,
  exists (select 1 from pg_trigger g where g.tgrelid = to_regclass(d.tabla) and g.tgname = d.nombre and g.tgenabled = 'O')
from disparadores d
union all
select 'ningún error de reparto', (select count(*) from private.inv14_errores) = 0
union all
select 'ningún lote bloqueado', (select count(*) from public.inv14_lotes where bloqueado) = 0
union all
select 'los lotes creados por la carga inicial quedan «estimado» y con saldo dentro de lo recibido',
  not exists (select 1 from public.inv14_lotes where not estimado or saldo > cantidad_inicial);

-- Y aparte, para comparar con la comprobación previa (lotes = líneas con lote de la previa; operaciones y
-- movimientos iguales, salvo lo hecho entre medias):
select (select count(*) from public.inv14_lotes)            as lotes,
       (select count(*) from public.inv14_lote_consumos)    as consumos,
       (select count(*) from public.stock_operaciones)      as operaciones,
       (select count(*) from public.movimientos_stock)      as movimientos;
