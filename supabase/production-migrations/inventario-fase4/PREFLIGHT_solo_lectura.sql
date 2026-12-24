-- Fase 4 del inventario · entrega 3, paso 1 (INV-16). Comprobación previa: SOLO LECTURA.
-- Todo debe salir como se indica antes de aplicar 20261226100000_inv16_catalogo_tablas.sql.
select
  to_regclass('public.catalogo_productos') is null                                   as tabla_aun_no_existe,      -- true
  to_regclass('private.inv16_espejo_incidencias') is null                            as incidencias_aun_no_existe, -- true
  (select count(*) from pg_trigger where tgrelid = 'public.almacen_kv'::regclass
     and tgname = 'inv16_catalogo_espejo') = 0                                        as disparador_aun_no_existe, -- true
  (select count(*) from public.almacen_kv where key = 'productos' and local_id is null
     and jsonb_typeof(value) = 'array')                                              as empresas_con_catalogo,    -- producción: 1
  (select count(*) from public.almacen_kv k, jsonb_array_elements(k.value) e
    where k.key = 'productos' and k.local_id is null and jsonb_typeof(k.value) = 'array') as productos_en_listas,  -- producción: 11
  (select count(*) from (select k.empresa_id, e->>'id' from public.almacen_kv k, jsonb_array_elements(k.value) e
    where k.key = 'productos' and k.local_id is null and jsonb_typeof(k.value) = 'array'
    group by 1, 2 having count(*) > 1) x)                                            as ids_repetidos,            -- 0
  (select count(*) from public.almacen_kv k, jsonb_array_elements(k.value) e
    where k.key = 'productos' and k.local_id is null and jsonb_typeof(k.value) = 'array'
      and nullif(btrim(e->>'id'), '') is null)                                       as productos_sin_id;         -- 0
