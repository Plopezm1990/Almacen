-- Fase 4 del inventario · entrega 3 (INV-16, INV-30, INV-35) e INV-35b. Comprobación posterior: SOLO LECTURA.
-- Ejecutar en producción después de las siete migraciones. Todas las filas deben dar ok = true.
-- Las huellas de las seis primeras son las de QA (23 y 24/12/2026); la de «Fusionar» es la de INV-35b.
with esperadas(firma, huella, web) as (values
  ('private.inv16_espejar_catalogo(text,jsonb)', '9f0edeef7aba75fcc679b3f5baa78f23', false),
  ('private.inv16_espejo_almacen_kv()', '2967c28a15c61df13264cfe1155796ba', false),
  ('private.inv16_catalogo_diferencias(text)', 'f5a0ac7c8b71974233623fe02501377a', false),
  ('public.inv16_catalogo_lectura_doble(text,text)', '61dccb8ff3ca1833a7554ae649537a0f', true),
  ('public.inv16_catalogo_leer(text,text)', '9fc2531226c78141bbdcfe5c83085365', true),
  ('private.inv16_fijar_lectura_tabla(text,text,boolean)', '096566f75623cdb8df9b536315d87e71', false),
  ('private.inv30_huerfanos()', 'f3ea07ee5f97d1a8a26ae6140aafd499', false),
  ('public.inv35_fusionar_productos(text,text,text,text,text,text)', 'aa736e1426d6b38ecd48fc6491abc3f5', true),
  ('public.inv30_proveedor_en_uso(text,text)', '18e61989f8f0444a5b3f24e94c415e91', true)
), claves(nombre) as (values
  ('inv30_stock_ubicacion_producto'), ('inv30_stock_espacio_saldo_producto'), ('inv30_stock_producto_espacios_producto'),
  ('inv30_proveedores_id_empresa'), ('inv30_albaranes_proveedor'), ('inv30_facturas_directas_proveedor')
), tablas(esquema, nombre, permisos_web) as (values
  ('public', 'catalogo_productos', ''),
  ('public', 'inv35_productos_fusionados', 'authenticated:SELECT'),
  ('private', 'inv16_espejo_incidencias', ''),
  ('private', 'inv16_lecturas_dobles', ''),
  ('private', 'inv16_lectura_tabla', '')
), lista as (
  select k.empresa_id, e->>'id' as id
    from public.almacen_kv k, jsonb_array_elements(k.value) e
   where k.key = 'productos' and k.local_id is null and jsonb_typeof(k.value) = 'array'
)
select 'huella ' || e.firma as comprobacion,
  coalesce((select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(e.firma)) = e.huella, false) as ok
from esperadas e
union all
select 'permisos y security definer ' || e.firma,
  coalesce(has_function_privilege('authenticated', to_regprocedure(e.firma), 'execute') = e.web
    and not has_function_privilege('anon', to_regprocedure(e.firma), 'execute')
    and (select p.prosecdef from pg_proc p where p.oid = to_regprocedure(e.firma)), false)
from esperadas e
union all
select 'tabla con RLS y permisos web «' || t.permisos_web || '»: ' || t.esquema || '.' || t.nombre,
  coalesce((select c.relrowsecurity or t.esquema = 'private' from pg_class c where c.oid = to_regclass(t.esquema || '.' || t.nombre)), false)
  and (select coalesce(string_agg(g.grantee || ':' || g.privilege_type, ',' order by g.grantee, g.privilege_type), '')
         from information_schema.role_table_grants g
        where g.table_schema = t.esquema and g.table_name = t.nombre and g.grantee in ('anon', 'authenticated', 'PUBLIC'))
      = t.permisos_web
from tablas t
union all
select 'clave existe y está validada: ' || c.nombre,
  coalesce((select x.convalidated from pg_constraint x where x.conname = c.nombre), false)
from claves c
union all
select 'la lista y la tabla coinciden', (select count(*) from private.inv16_catalogo_diferencias(null)) = 0
union all
select 'la tabla tiene los mismos productos que las listas', (select count(*) from public.catalogo_productos) = (select count(*) from lista)
union all
select 'el espejo no ha apuntado incidencias', (select count(*) from private.inv16_espejo_incidencias) = 0
union all
select 'el espejo está activo en almacen_kv',
  (select count(*) from pg_trigger where tgrelid = 'public.almacen_kv'::regclass and tgname = 'inv16_catalogo_espejo' and tgenabled = 'O') = 1
union all
select 'los interruptores de lectura de la tabla siguen apagados', (select count(*) from private.inv16_lectura_tabla where activo) = 0
union all
select 'ningún stock apunta a un producto que no está en el catálogo',
  (select count(*) from private.inv30_huerfanos()
    where tabla in ('stock_ubicacion', 'stock_espacio_saldo', 'stock_producto_espacios') and huerfanas > 0) = 0
union all
select 'los tipos de movimiento incluyen FUSION_PRODUCTOS',
  (select count(*) from pg_constraint c
    where ((c.conrelid = 'public.stock_operaciones'::regclass and c.conname = 'stock_operaciones_tipo_check')
        or (c.conrelid = 'public.movimientos_stock'::regclass and c.conname = 'movimientos_stock_tipo_check'))
      and pg_get_constraintdef(c.oid) like '%''FUSION_PRODUCTOS''%') = 2
union all
select 'ninguna fusión todavía', (select count(*) from public.inv35_productos_fusionados) = 0;

-- Y aparte, para comparar con la comprobación previa (deben ser iguales, salvo ventas hechas entre medias):
select (select count(*) from public.stock_operaciones) as operaciones,
       (select count(*) from public.movimientos_stock) as movimientos,
       (select count(*) from public.catalogo_productos) as filas_en_tabla;
