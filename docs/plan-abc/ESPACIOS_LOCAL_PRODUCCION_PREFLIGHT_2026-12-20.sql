-- Preflight de promoción de espacios/locales a producción.
-- SOLO LECTURA. No crea tablas, no llama RPC mutadoras y no activa locales.
-- Ejecutar con una identidad de mantenimiento que pueda leer el catálogo.
-- El resultado debe archivarse junto al acta de despliegue.

begin;
set local statement_timeout = '30s';
set transaction read only;

-- 1) Estado del esquema espacial y objetos que exige la última migración.
select jsonb_build_object(
  'space_tables', coalesce((
    select jsonb_agg(table_name order by table_name)
    from information_schema.tables
    where table_schema='public'
      and table_name in (
        'local_plantas','local_espacios','stock_espacio_saldo',
        'stock_espacio_activacion','stock_espacio_movimientos',
        'stock_espacio_operacion_detalle','stock_producto_espacios',
        'stock_estado_espacio','stock_espacio_cubeta_compatibilidad'
      )
  ), '[]'::jsonb),
  'preflight_objects', jsonb_build_object(
    'pm13_catalog', to_regclass('private.pm13_p05_acciones_catalogo') is not null,
    'pm13_resolver', to_regprocedure('public.pm13_resolver_cargo_permiso(text,text,text,text,text,text)') is not null,
    'abc_cargo_permisos', to_regclass('public.abc_cargo_permisos') is not null,
    'abc_cargo_pantallas', to_regclass('public.abc_cargo_pantallas') is not null,
    'pm12_cerrar_conteo', to_regprocedure('public.pm12_cerrar_conteo(text,text,jsonb)') is not null,
    'pm12_cancelar_conteo', to_regprocedure('public.pm12_cancelar_conteo(text,text,text,jsonb)') is not null
  )
) as esquema_espacios;

-- 2) Huella operativa existente. Estos datos no se deben tratar como una base
-- vacía ni modificar como parte del despliegue de estructura.
select jsonb_build_object(
  'empresas', (select count(*) from public.empresas),
  'locales', (select count(*) from public.locales),
  'stock_ubicacion', (select count(*) from public.stock_ubicacion),
  'stock_operaciones', (select count(*) from public.stock_operaciones),
  'movimientos_stock', (select count(*) from public.movimientos_stock),
  'pedidos_tpv', (select count(*) from public.pedidos_tpv),
  'ventas_fiscales', (select count(*) from public.ventas_fiscales),
  'caja_sesiones', (select count(*) from public.caja_sesiones)
) as huella_operativa;

-- 3) Contexto real de empresa/local y estado de caja. Nunca cerrar ni alterar
-- una sesión desde este preflight.
select id, nombre, activo, empresa_id
from public.locales
order by empresa_id, id;

select estado, count(*) as cantidad
from public.caja_sesiones
group by estado
order by estado;

-- 4) Triggers no internos sobre las tablas que podrían ser sustituidas por el
-- paquete espacial. Sirve para detectar interferencias antes de aplicar DDL.
select
  n.nspname as esquema,
  c.relname as tabla,
  t.tgname as trigger,
  pn.nspname as funcion_esquema,
  p.proname as funcion
from pg_trigger t
join pg_class c on c.oid=t.tgrelid
join pg_namespace n on n.oid=c.relnamespace
join pg_proc p on p.oid=t.tgfoid
join pg_namespace pn on pn.oid=p.pronamespace
where not t.tgisinternal
  and n.nspname='public'
  and c.relname in (
    'stock_operaciones','movimientos_stock','ventas_fiscales',
    'pm12_conteo_cierres','abc_c07_documentos_emitidos'
  )
order by c.relname, t.tgname;

-- 5) Huellas de QA que invalidarían el preflight de producción. La consulta no
-- borra ni corrige nada: solo informa.
select jsonb_build_object(
  'empresas_qa', (select count(*) from public.empresas where id ilike 'QA-%' or nombre ilike '%QA%'),
  'locales_qa', (select count(*) from public.locales where id ilike 'QA-%' or nombre ilike '%QA%'),
  'stock_qa', (select count(*) from public.stock_ubicacion where empresa_id ilike 'QA-%' or local_id ilike 'QA-%'),
  'operaciones_qa', (select count(*) from public.stock_operaciones where empresa_id ilike 'QA-%' or local_id ilike 'QA-%'),
  'sesiones_qa', (select count(*) from public.caja_sesiones where empresa_id ilike 'QA-%' or local_id ilike 'QA-%')
) as huellas_qa;

-- 6) Inventario exacto del paquete que se pretende evaluar. Es deliberadamente
-- informativo: no ejecuta ninguna migración.
select jsonb_build_object(
  'migration_count', 16,
  'migration_prefixes', jsonb_build_array(
    '20261217065626','20261217180000','20261217230000','20261218100000',
    '20261218130000','20261218150000','20261218170000','20261218180000',
    '20261218200000','20261218201000','20261218210000','20261218220000',
    '20261218230000','20261218240000','20261218250000','20261218260000'
  ),
  'mutates_database', false
) as paquete;

rollback;
