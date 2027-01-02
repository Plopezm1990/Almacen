-- Ejecutar después de la fixture y de todas las migraciones CUADRA PRO.
do $assertions$
declare
  v_tablas integer;
  v_rls integer;
  v_directas integer;
  v_anon_rpc integer;
begin
  select count(*) into v_tablas
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname like 'cp_%' and c.relkind='r';
  -- 16 del paquete inicial + 2 de la fase 2B (cualificaciones y su historial)
  -- + 2 de la fase 3 (solicitudes de ausencia y sus eventos)
  -- + 2 de la fase 4 (marco laboral del local e historial de reglas laborales)
  -- + 2 de la fase 5 (registro de publicaciones y avisos al equipo)
  -- + 1 de la fase 6A (tolerancia de fichaje del local)
  -- + 1 de la fase 7A (registro de exportaciones).
  if v_tablas <> 26 then raise exception 'cuadra_test_tablas_esperadas_26_recibidas_%',v_tablas; end if;

  select count(*) into v_rls
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname like 'cp_%' and c.relkind='r' and c.relrowsecurity;
  if v_rls <> v_tablas then raise exception 'cuadra_test_rls_incompleto_%_de_%',v_rls,v_tablas; end if;

  select count(*) into v_directas
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname like 'cp_%' and c.relkind='r'
      and has_table_privilege('authenticated',format('%I.%I',n.nspname,c.relname),'SELECT');
  if v_directas <> 0 then raise exception 'cuadra_test_select_directo_detectado_%',v_directas; end if;

  select count(*) into v_anon_rpc
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname like 'cp_guardar_%'
      and has_function_privilege('anon',p.oid,'EXECUTE');
  if v_anon_rpc <> 0 then raise exception 'cuadra_test_rpc_escritura_anon_detectada_%',v_anon_rpc; end if;

  if to_regprocedure('private.pm11_puede_ver_personal(text,text)') is null
     or to_regprocedure('private.pm11_puede_mutar_personal(text,text)') is null then
    raise exception 'cuadra_test_helpers_pm11_ausentes';
  end if;
end;
$assertions$;

