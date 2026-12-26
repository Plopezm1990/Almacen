-- ============================================================================
-- APAR-5 · Apariencia de la empresa: leer el historial de cambios (A19)
-- ----------------------------------------------------------------------------
-- El servidor ya guarda cada cambio en public.apariencia_revisiones
-- (20261113090000_rediseno_apariencia_empresa.sql), pero nadie podía leerlo.
-- Esta migración añade UNA lectura: los últimos 10 cambios de la empresa.
--
--   · Solo la usa quien puede cambiar la apariencia (el propietario o un cargo
--     con el permiso dado), y solo para su empresa.
--   · Devuelve estilo, paleta, colores, si fue «volver atrás», la fecha y el
--     nombre de quien lo cambió (el de su perfil o, si no tiene, su cargo).
--     Nunca el identificador del usuario.
--   · No escribe nada. Para volver a un cambio antiguo, el programa usa el
--     guardado de siempre (abc_apariencia_guardar), que comprueba la revisión
--     y apunta el cambio en el historial.
--
-- No crea ni cambia tablas. Deshacer:
-- supabase/production-migrations/apariencia/RAP5_deshacer_apar5_historial.sql
-- ============================================================================

create or replace function public.abc_apariencia_historial(p_empresa_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_vigente bigint;
  v_lista   jsonb;
begin
  if not private.abc_apariencia_puede_aplicar(p_empresa_id) then
    raise exception 'apariencia_no_autorizada';
  end if;

  select a.revision into v_vigente
    from public.apariencia_empresa a
   where a.empresa_id = p_empresa_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'revision', r.revision,
           'diseno', r.diseno,
           'paleta', r.paleta,
           'colores', r.colores,
           'accion', r.accion,
           'creado_en', r.creado_en,
           'actor_nombre', coalesce(
             (select nullif(btrim(p.nombre), '') from public.perfiles p
               where p.user_id = r.actor_user_id
               order by p.activo desc nulls last limit 1),
             (select m.rol from public.membresias_usuario m
               where m.user_id = r.actor_user_id and m.empresa_id = p_empresa_id
               order by m.activo desc, m.id desc limit 1),
             'Otra persona'),
           'vigente', v_vigente is not null and r.revision = v_vigente
         ) order by r.revision desc), '[]'::jsonb)
    into v_lista
    from (
      select * from public.apariencia_revisiones x
       where x.empresa_id = p_empresa_id
       order by x.revision desc
       limit 10
    ) r;

  return jsonb_build_object('ok', true, 'revisiones', v_lista);
end $$;

revoke all on function public.abc_apariencia_historial(text) from public, anon, authenticated, service_role;
grant execute on function public.abc_apariencia_historial(text) to authenticated;
