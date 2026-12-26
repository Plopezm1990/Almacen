-- ============================================================================
-- AP-56 · Cargo técnico «Cocina» · Comprobación previa · SOLO LECTURA
-- ----------------------------------------------------------------------------
-- Antes de aplicar supabase/migrations/20261231100000_ap56_cargo_cocina.sql.
-- No cambia nada. Todas las columnas booleanas deben salir a true y
-- funciones_distintas debe salir vacío.
-- Huellas: md5 del cuerpo de las doce funciones que cambia la migración, leídas
-- en QA y en producción el 26/12/2026 (eran iguales en los dos).
-- La prueba tests/rediseno/ap56-cargo-cocina-pglite-contract.mjs ejecuta este
-- archivo antes de la migración y comprueba que todo sale a true.
-- ============================================================================
with funciones(firma, huella) as (values
  ('public.inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb)', 'd4f3cb3531dafb0bcb5dfa3f51c542fc'),
  ('public.inv28_registrar_merma(text,text,text,text,numeric,text,text,numeric,text)', 'a242b3b3fd3fe4e4d8df858d4a632116'),
  ('public.registrar_entrada_stock(text,text,text,jsonb,jsonb)', '1a4d72f3704e4fa52c87e6f33c73fdbc'),
  ('public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb)', 'f79fa413c93aad95c3fa7e71ea8d53a7'),
  ('public.obtener_contexto_operativo(text)', '05661e8c3cec97e4d7245e45cd826471'),
  ('public.mfa_politica_guardar(text,boolean)', 'ba5b613aa44d6d7591cee9a1814820a5'),
  ('public.pm11_estado_cuentas_empleados(text,text,text[])', 'b4dcbdc5b0d1794e3f8330fe22c2f25b'),
  ('public.pm11_finalizar_creacion_cuenta_empleado(uuid,uuid,text,text,text,text,text)', 'd74623839ce8bd6d35e91d21c228b465'),
  ('public.pm13_listar_pantallas_efectivas(text,text,text)', 'a2af590ca290e5ef1457130351b2f935'),
  ('private.abc_cap_efectiva(text,text,text,text,text)', 'fec01bc8769b0ad0e212f757c3cd6ff6'),
  ('private.plataforma_kv_rol_puede(text,text)', '50a490db81b820d9b1f8ddd641d85503'),
  ('private.pm13_p05_rol_alcanza(text,text)', 'd8ceeda548d218aa010482bcbf7cd683')
)
select
  to_regprocedure('private.coc_puede_operar_stock_cocina()') is null                    as cocina_no_aplicada,
  (select count(*) = 12 from funciones f
     join pg_proc p on p.oid = to_regprocedure(f.firma) and md5(p.prosrc) = f.huella)   as funciones_iguales_a_las_esperadas,
  (select string_agg(f.firma, ', ') from funciones f
     left join pg_proc p on p.oid = to_regprocedure(f.firma)
    where p.oid is null or md5(p.prosrc) <> f.huella)                                   as funciones_distintas,
  (select pg_get_constraintdef(c.oid) !~ 'Cocina' and pg_get_constraintdef(c.oid) ~ 'Churrero/a'
     from pg_constraint c
    where c.conrelid = 'public.perfiles'::regclass and c.conname = 'perfiles_rol_check') as check_perfiles_sin_cocina,
  (select count(*) = 0 from public.membresias_usuario where rol = 'Cocina')              as ninguna_membresia_cocina;
