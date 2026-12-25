-- Fase 5 del inventario · entrega 1 (INV-33, unidades). Comprobación posterior: SOLO LECTURA.
-- Ejecutar en producción después de la migración de la entrega. Todas las filas deben dar ok = true.
-- Las huellas son las de QA (25/12/2026), donde está aplicada la misma migración.
with esperadas(firma, huella, web) as (values
  ('private.inv33_unidad_canonica(text)', '7f571560fc5c0f3dd6290398ccf5717d', false),
  ('public.inv35_fusionar_productos(text,text,text,text,text,text)', 'a32e17242beae780be0c0baddc6c6a18', true)
), unidades(escrita, comun) as (values
  ('KGR', 'kg'), ('kgs', 'kg'), ('Kilo', 'kg'), ('ud', 'unidad'), ('UDS', 'unidad'), (null, 'unidad'),
  ('lt', 'litro'), ('l', 'litro'), ('gr', 'g'), ('cajas', 'caja'), ('docena', 'docena')
)
select 'huella ' || e.firma as comprobacion,
  coalesce((select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(e.firma)) = e.huella, false) as ok
from esperadas e
union all
select 'permisos ' || e.firma,
  coalesce(has_function_privilege('authenticated', to_regprocedure(e.firma), 'execute') = e.web
    and not has_function_privilege('anon', to_regprocedure(e.firma), 'execute'), false)
from esperadas e
union all
select '«Fusionar» sigue con los permisos del dueño (security definer)',
  coalesce((select p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.inv35_fusionar_productos(text,text,text,text,text,text)')), false)
union all
select 'la unidad ' || coalesce(u.escrita, '(vacía)') || ' se trata como ' || u.comun,
  coalesce(private.inv33_unidad_canonica(u.escrita) = u.comun, false)
from unidades u;

-- Y aparte, para comparar con la comprobación previa (deben ser iguales, salvo trabajo hecho entre medias):
select (select count(*) from public.inv35_productos_fusionados) as fusiones,
       (select count(*) from public.stock_operaciones)          as operaciones,
       (select count(*) from public.movimientos_stock)          as movimientos;
