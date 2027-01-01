-- ============================================================================
-- AP-56 · Cargo técnico «Cocina» · Comprobación posterior · SOLO LECTURA
-- ----------------------------------------------------------------------------
-- Después de aplicar supabase/migrations/20261231100000_ap56_cargo_cocina.sql.
-- No cambia nada. Todas las columnas booleanas deben salir a true y
-- funciones_distintas debe salir vacío.
-- Huellas: md5 del cuerpo de las doce funciones ya cambiadas. Las calcula la
-- prueba tests/rediseno/ap56-cargo-cocina-pglite-contract.mjs, que también
-- ejecuta este archivo después de la migración y comprueba que todo sale a true.
-- ============================================================================
with funciones(firma, huella) as (values
  ('public.inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb)', 'a1eb29a24251cc73ff37adad10aaffa9'),
  ('public.inv28_registrar_merma(text,text,text,text,numeric,text,text,numeric,text)', 'c9a58470a99cd95ff12d9e4402b07b3c'),
  ('public.registrar_entrada_stock(text,text,text,jsonb,jsonb)', 'b6192beb3f6c01104eb08e0bc36e3b3e'),
  ('public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb)', 'bd6f9886aefcae29976245ecff7143b8'),
  ('public.obtener_contexto_operativo(text)', '223867a5ebf24cd9185d4f8914bcd430'),
  ('public.mfa_politica_guardar(text,boolean)', '4a4de5c4b50f60b598f07787ac74e529'),
  ('public.pm11_estado_cuentas_empleados(text,text,text[])', '1daa30c3491da0cd64b79ab4f921d423'),
  ('public.pm11_finalizar_creacion_cuenta_empleado(uuid,uuid,text,text,text,text,text)', '7e5b262500084c03f6ff6be244eabd73'),
  ('public.pm13_listar_pantallas_efectivas(text,text,text)', '6d7bef05517341bcb8863776f5c7756c'),
  ('private.abc_cap_efectiva(text,text,text,text,text)', '24b9375d7015088601bc61b73cccb691'),
  ('private.plataforma_kv_rol_puede(text,text)', 'b4a7e4b093ca504564bdbb78d4ed4b07'),
  ('private.pm13_p05_rol_alcanza(text,text)', 'e007c567e1d9a32f6d8d329b26b70fc0')
)
select
  (select md5(p.prosrc) = 'bb1f2f6cd8f20b577744d808dcbfffbc' from pg_proc p
    where p.oid = to_regprocedure('private.coc_puede_operar_stock_cocina()'))           as guarda_cocina_instalada,
  not has_function_privilege('authenticated', 'private.coc_puede_operar_stock_cocina()', 'execute')
    and not has_function_privilege('anon', 'private.coc_puede_operar_stock_cocina()', 'execute')
                                                                                        as guarda_no_ejecutable_desde_fuera,
  (select count(*) = 12 from funciones f
     join pg_proc p on p.oid = to_regprocedure(f.firma) and md5(p.prosrc) = f.huella)   as funciones_cambiadas_como_se_espera,
  (select string_agg(f.firma, ', ') from funciones f
     left join pg_proc p on p.oid = to_regprocedure(f.firma)
    where p.oid is null or md5(p.prosrc) <> f.huella)                                   as funciones_distintas,
  (select pg_get_constraintdef(c.oid) ~ 'Cocina'
     from pg_constraint c
    where c.conrelid = 'public.perfiles'::regclass and c.conname = 'perfiles_rol_check') as check_perfiles_con_cocina,
  (select count(*) from public.perfiles where rol = 'Cocina')                           as perfiles_cocina,
  (select count(*) from public.membresias_usuario where rol = 'Cocina')                 as membresias_cocina;
