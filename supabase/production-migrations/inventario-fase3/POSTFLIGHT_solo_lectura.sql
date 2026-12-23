-- Fase 3 del inventario: comprobación posterior en producción. SOLO LECTURA: no cambia nada.
-- Todas las filas deben dar ok = true. «valor» debe coincidir con el README (igual que en QA).
with f(nombre, oid) as (values
  ('public.inv28_registrar_merma', to_regprocedure('public.inv28_registrar_merma(text,text,text,text,numeric,text,text,numeric,text)')),
  ('public.inv28_resolver_merma', to_regprocedure('public.inv28_resolver_merma(text,boolean,text)')),
  ('public.inv28_fijar_limite_merma', to_regprocedure('public.inv28_fijar_limite_merma(text,numeric)')),
  ('private.inv28_ejecutar_salida', to_regprocedure('private.inv28_ejecutar_salida(text,text,text,text,numeric,text,text,numeric,text,text,jsonb)')),
  ('private.inv28_coste_servidor', to_regprocedure('private.inv28_coste_servidor(text,text,text)')),
  ('private.inv28_nombre', to_regprocedure('private.inv28_nombre(uuid)')),
  ('private.inv28_puede_ver_mermas', to_regprocedure('private.inv28_puede_ver_mermas(text,text)'))
), s(nombre, oid) as (values
  ('public.registrar_salida_stock', to_regprocedure('public.registrar_salida_stock(text,text,text,text,numeric,text,text,numeric,text)')),
  ('private.registrar_salida_stock', to_regprocedure('private.registrar_salida_stock(text,text,text,text,numeric,text,text,numeric,text)')),
  ('public.registrar_salida_stock_espacio', to_regprocedure('public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text)'))
)
select 'huella ' || f.nombre as comprobacion, md5(p.prosrc) as valor, p.oid is not null as ok
  from f left join pg_proc p on p.oid = f.oid
union all
select 'permiso ' || f.nombre,
       'anon=' || has_function_privilege('anon', f.oid, 'execute') || ' authenticated=' || has_function_privilege('authenticated', f.oid, 'execute'),
       not has_function_privilege('anon', f.oid, 'execute')
       and has_function_privilege('authenticated', f.oid, 'execute') = (f.nombre like 'public.%' or f.nombre = 'private.inv28_puede_ver_mermas')
  from f where f.oid is not null
union all
select 'salida antigua cerrada ' || s.nombre, 'authenticated=' || has_function_privilege('authenticated', s.oid, 'execute'),
       not has_function_privilege('authenticated', s.oid, 'execute') and not has_function_privilege('anon', s.oid, 'execute')
  from s
union all
select 'rls ' || c.relname, 'rls=' || c.relrowsecurity, c.relrowsecurity
  from pg_class c where c.oid in (to_regclass('public.inv28_mermas_pendientes'), to_regclass('public.inv28_limite_merma'))
union all
select 'regla de lectura de pendientes', pg_get_expr(polqual, polrelid),
       pg_get_expr(polqual, polrelid) = 'private.inv28_puede_ver_mermas(empresa_id, local_id)'
  from pg_policy where polrelid = to_regclass('public.inv28_mermas_pendientes')
union all
select 'filas nuevas', (select count(*) from public.inv28_mermas_pendientes where estado = 'PENDIENTE') || ' pendientes abiertas, ' || (select count(*) from public.inv28_limite_merma) || ' límites', true
union all
select 'operaciones y movimientos (comparar con la comprobación previa)',
       (select count(*) from public.stock_operaciones) || ' / ' || (select count(*) from public.movimientos_stock), true
order by 1;
