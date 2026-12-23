-- Fase 4 del inventario · entrega 3, paso 1 (INV-16). Comprobación posterior: SOLO LECTURA.
select
  (select count(*) from public.catalogo_productos)                                    as filas_en_tabla,         -- = productos_en_listas de la previa
  (select count(*) from private.inv16_catalogo_diferencias(null))                     as diferencias,            -- 0
  (select count(*) from private.inv16_espejo_incidencias)                             as incidencias,            -- 0
  (select relrowsecurity from pg_class where oid = 'public.catalogo_productos'::regclass) as rls_activa,          -- true
  (select count(*) from information_schema.role_table_grants
    where table_schema in ('public', 'private') and table_name in ('catalogo_productos', 'inv16_espejo_incidencias')
      and grantee in ('anon', 'authenticated', 'PUBLIC'))                              as permisos_web,           -- 0
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname like 'inv16_%'
      and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))) as funciones_web, -- 0
  (select count(*) from pg_trigger where tgrelid = 'public.almacen_kv'::regclass
     and tgname = 'inv16_catalogo_espejo' and tgenabled = 'O')                        as disparador_activo;      -- 1
