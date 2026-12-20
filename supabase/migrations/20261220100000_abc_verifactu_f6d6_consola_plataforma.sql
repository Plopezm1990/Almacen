-- D6 paso 6d (parte 6): la sección VERI*FACTU de producción, también desde la consola de la plataforma.
--
-- El administrador de la plataforma no pertenece a ningún negocio, así que no puede abrir «Configuración del local».
-- Para que maneje producción desde su consola hacen falta dos cosas, y nada más:
--   1. plataforma_listar_locales(empresa): los locales de una empresa (identificador, nombre y si está activo),
--      solo para el administrador. No devuelve datos de la operativa del negocio.
--   2. abc_verifactu_declaracion_leer: el administrador puede leer las declaraciones responsables (son del productor
--      del programa, no de un negocio) aunque no tenga permisos en el local. Para los demás, igual que antes.
-- Las funciones que encienden, activan, firman y envían ya aceptaban al administrador y no cambian.

do $$
begin
  if pg_catalog.to_regprocedure('private.es_admin_plataforma()') is null then
    raise exception 'f6d6: falta private.es_admin_plataforma()';
  end if;
  if pg_catalog.to_regclass('public.locales') is null then
    raise exception 'f6d6: falta public.locales';
  end if;
end $$;

create or replace function public.plataforma_listar_locales(p_empresa_id text)
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
begin
  if auth.uid() is null or not coalesce(private.es_admin_plataforma(), false) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  if p_empresa_id is null or pg_catalog.length(p_empresa_id) not between 1 and 200 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'empresa_id', p_empresa_id,
    'locales', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', l.id, 'nombre', l.nombre, 'activo', coalesce(l.activo, false))
                                  order by coalesce(l.activo, false) desc, l.nombre, l.id)
        from public.locales l
       where l.empresa_id = p_empresa_id), '[]'::jsonb));
end $function$;

revoke all on function public.plataforma_listar_locales(text) from public, anon;
grant execute on function public.plataforma_listar_locales(text) to authenticated;

create or replace function public.abc_verifactu_declaracion_leer(p_empresa_id text, p_local_id text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_sis jsonb := private.abc_verifactu_sistema_actual();
  v_vigentes jsonb := '{}'::jsonb;
  v_entorno text;
  v_fila jsonb;
  v_historial jsonb;
begin
  -- 6d-6: el administrador de la plataforma puede leerlas sin permisos en el local (las firma él, para producción).
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not (private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_COBRO_INICIAR')
             or private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_CAJA_OPERAR')
             or private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR')
             or coalesce(private.es_admin_plataforma(), false)) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  foreach v_entorno in array array['PRUEBAS', 'PRODUCCION'] loop
    select pg_catalog.jsonb_build_object('id', d.id, 'revision', d.revision, 'version', d.version_sistema,
                                         'firmada_at', d.firmada_at, 'datos', d.datos)
      into v_fila
      from private.abc_verifactu_declaraciones d
     where d.entorno = v_entorno and d.estado = 'VIGENTE' and d.version_sistema = v_sis ->> 'version';
    v_vigentes := v_vigentes || pg_catalog.jsonb_build_object(v_entorno, v_fila);
    v_fila := null;
  end loop;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', h.id, 'entorno', h.entorno, 'version', h.version_sistema, 'revision', h.revision,
           'estado', h.estado, 'firmada_at', h.firmada_at, 'sustituida_at', h.sustituida_at, 'datos', h.datos)
           order by h.firmada_at desc, h.revision desc), '[]'::jsonb)
    into v_historial
    from (select * from private.abc_verifactu_declaraciones order by firmada_at desc, revision desc limit 50) h;
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'sistema', v_sis,
    'vigentes', v_vigentes,
    'historial', v_historial,
    'puede_firmar', pg_catalog.jsonb_build_object(
      'PRUEBAS', private.abc_verifactu_dr_puede_firmar(p_empresa_id, p_local_id, 'PRUEBAS'),
      'PRODUCCION', private.abc_verifactu_dr_puede_firmar(p_empresa_id, p_local_id, 'PRODUCCION')));
end $function$;
