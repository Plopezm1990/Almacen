-- ============================================================================
-- APAR-5 · Comprobación posterior en producción · SOLO LECTURA
-- ----------------------------------------------------------------------------
-- Después de aplicar supabase/migrations/20261230100000_apar5_apariencia_historial.sql.
-- No cambia nada. Las 10 filas deben dar ok = true.
-- Al final, los recuentos: deben ser los mismos que en la comprobación previa.
-- ============================================================================
with f as (
  select p.* from pg_proc p where p.oid = to_regprocedure('public.abc_apariencia_historial(text)')
), antes(firma, huella) as (values
  ('public.abc_apariencia_leer(text)',                          'bf132936fb9352b7768be9ad2f20be1f'),
  ('public.abc_apariencia_guardar(text,bigint,text,text,jsonb)', '54fc5b91afff7ab176d50b4a6d55b3b6'),
  ('public.abc_apariencia_restaurar(text,bigint)',              '2ca2b765b15124fd95f94cb15712fa10'),
  ('public.abc_apariencia_listar_delegaciones(text)',           'db0fe3553e77dbcbf20b1b21249dde28'),
  ('private.abc_apariencia_puede_aplicar(text)',                '771f8521d04ca52ab884a002e81cf79b')
), filas(n, comprobacion, ok) as (
  select 1, 'la función del historial existe', exists (select 1 from f)
  union all select 2, 'huella igual a QA y al repositorio', (select md5(prosrc) = '61eceea32824e7b276dc76856ad3d4ae' from f)
  union all select 3, 'con permisos del dueño', (select prosecdef from f)
  union all select 4, 'solo lee (stable)', (select provolatile = 's' from f)
  union all select 5, 'search_path vacío', (select proconfig = array['search_path=""'] from f)
  union all select 6, 'devuelve jsonb', (select prorettype = 'jsonb'::regtype from f)
  union all select 7, 'sin sesión no se puede llamar', (select not has_function_privilege('anon', oid, 'execute') from f)
  union all select 8, 'con sesión iniciada sí', (select has_function_privilege('authenticated', oid, 'execute') from f)
  union all select 9, 'nadie más tiene permiso (solo el dueño y authenticated)',
    (select proacl::text ~ '^\{[a-z_]+=X/[a-z_]+,authenticated=X/[a-z_]+\}$' from f)
  union all select 10, 'las otras funciones de apariencia no cambian',
    (select count(*) = 5 from antes a join pg_proc p on p.oid = to_regprocedure(a.firma) and md5(p.prosrc) = a.huella)
)
select n, comprobacion, coalesce(ok, false) as ok from filas
union all
select 100, 'recuentos: empresas con apariencia / con diseño propio / cambios guardados = '
  || (select count(*) from public.apariencia_empresa) || ' / '
  || (select count(*) from public.apariencia_empresa where paleta is not null or colores is not null or diseno <> 'orbita') || ' / '
  || (select count(*) from public.apariencia_revisiones), null
order by 1;
