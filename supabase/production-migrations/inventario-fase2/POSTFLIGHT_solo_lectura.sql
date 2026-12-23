-- Fase 2 del inventario: comprobación posterior en producción. SOLO LECTURA: no cambia nada.
-- Todas las filas deben dar ok = true. Lo esperado es lo que tiene QA con las mismas migraciones.
with f as (
  select p.oid::regprocedure::text as firma,
         md5(p.prosrc) || '|' || has_function_privilege('anon', p.oid, 'execute') || '|'
           || has_function_privilege('authenticated', p.oid, 'execute') || '|' || p.prosecdef as huella
  from pg_proc p where p.proname ~ '^inv(10|09|11|07|08|17)_'
), esperado(firma, huella) as (values
  ('inv10_registrar_apertura(text,text)', '687d64dd587dee7689d1b98f5562e44f|false|true|true'),
  ('private.inv10_saldo_inicial_alta()', '62d980f28295a9ee9ca9af380948dcd2|false|false|true'),
  ('inv09_reconciliar_stock(text,text)', '4201248bfd22cf0192abbc40dbeadd7f|false|true|true'),
  ('inv11_aplicar_coste_recepcion(text,text,text,jsonb)', 'a26f013189254de95896db41aa8796b1|false|true|true'),
  ('private.inv07_puede_registrar_aceite()', '05edf50c4bd6f8842eea7224cb05b6f8|false|true|true'),
  ('inv07_registrar_consumo_aceite(text,text,text,text,numeric,jsonb)', '23bd75bfe08017c2583d63320d824487|false|true|true'),
  ('inv07_anular_consumo_aceite(text,text,text)', '438ea7fd2a6dafeac940f96141c8723b|false|true|true'),
  ('inv08_ajustar_entre_productos(text,text,text,text,numeric,text,numeric,text)', '76e2a885fc9ffe0cf9d2627cff489ddd|false|true|true'),
  ('inv17_resumen_consumo(text,text,integer)', '83d94679b1b7063c7ce165adc1fa706f|false|true|true')
)
select 'funcion ' || e.firma as comprobacion, f.huella = e.huella as ok from esperado e left join f on f.firma = e.firma
union all select 'sin funciones de mas', (select count(*) from f) = 9
union all select 'tipos movimientos', (select md5(pg_get_constraintdef(oid)) from pg_constraint where conname = 'movimientos_stock_tipo_check') = '71fd9336a559cff803b37ffb6f9a98c1'
union all select 'tipos operaciones', (select md5(pg_get_constraintdef(oid)) from pg_constraint where conname = 'stock_operaciones_tipo_check') = '71fd9336a559cff803b37ffb6f9a98c1'
union all select 'disparador inv10', (select tgenabled::text || ':' || md5(pg_get_triggerdef(oid)) from pg_trigger where tgname = 'inv10_saldo_inicial_alta') = 'O:bb7c0a88d52cfbec864e690a77088a2f'
union all select 'tabla inv11', (select md5(string_agg(column_name || ':' || data_type, ',' order by column_name)) from information_schema.columns
                                  where table_schema = 'private' and table_name = 'inv11_costes_recepcion') = 'd8b7e16f4c1ecf28ead948d5aff4ee32';
-- Aparte, anotar: select count(*) from public.stock_operaciones; select count(*) from public.movimientos_stock;
-- Deben seguir como antes (9 y 9 el 23/12/2026): aplicar no crea operaciones ni movimientos.
