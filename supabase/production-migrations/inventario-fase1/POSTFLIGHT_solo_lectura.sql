-- Fase 1 del inventario: comprobación posterior en producción. SOLO LECTURA.
-- Cada fila debe tener ok = true (las huellas son las de QA tras aplicar las mismas migraciones).
with esperado(objeto, huella, acl, definer) as (values
  ('private.inv15_proveedores_guardia()', 'e9a15e6debfd067007148e781c755547', '{postgres=X/postgres}', false),
  ('inv02_configurar_cantidades_producto(text,text,text,boolean,numeric)', 'f7d30dece3b7345f1a94a72d102eb92a', '{postgres=X/postgres,authenticated=X/postgres}', true),
  ('inv03_revertir_recepcion_stock(text,text,text)', '0fba0060c554376414aef2c434b67aa7', '{postgres=X/postgres,authenticated=X/postgres}', true),
  ('private.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb)', 'd3bf09e4a48d19a7c1d1b0dd8a355a92', '{postgres=X/postgres,authenticated=X/postgres}', true),
  ('inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb)', 'd4f3cb3531dafb0bcb5dfa3f51c542fc', '{postgres=X/postgres,authenticated=X/postgres}', true),
  ('inv01_anular_produccion(text,text,text)', '641ea2d7e5b00cd64639cd5b1d281ad0', '{postgres=X/postgres,authenticated=X/postgres}', true)
), real as (
  select p.oid::regprocedure::text objeto, md5(p.prosrc) huella, p.proacl::text acl, p.prosecdef definer from pg_proc p
)
select e.objeto, (r.huella = e.huella and r.acl = e.acl and r.definer = e.definer) as ok, r.huella, r.acl
  from esperado e left join real r on r.objeto = e.objeto
union all
select 'politica proveedores_empresa_delete', md5(pg_get_expr(polqual, polrelid)) = 'c4e19483512ae45719c956850833296e', md5(pg_get_expr(polqual, polrelid)), null
  from pg_policy where polname = 'proveedores_empresa_delete'
union all
select 'disparador inv15_proveedores_guardia', md5(pg_get_triggerdef(oid)) = '120bee4301f6cc3febe1c4e1e0f8fdfc', md5(pg_get_triggerdef(oid)), null
  from pg_trigger where tgname = 'inv15_proveedores_guardia'
union all
select conname, md5(pg_get_constraintdef(oid)) = '1d4726d77e413f1fd86444eed60f77e7', md5(pg_get_constraintdef(oid)), null
  from pg_constraint where conname in ('stock_operaciones_tipo_check', 'movimientos_stock_tipo_check')
order by 1;
