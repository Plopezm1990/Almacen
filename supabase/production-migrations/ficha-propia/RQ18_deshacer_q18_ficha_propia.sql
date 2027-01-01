-- Deshacer de supabase/migrations/20270101120000_q18_ficha_propia_fichaje.sql
--
-- Quita el bloque Q18 de public.obtener_contexto_operativo y deja la función exactamente como estaba.
-- Si el bloque no está, no hace nada. Si está cambiado, se para (RQ18_BLOQUE_MODIFICADO).
-- Prueba: tests/rediseno/q18-ficha-propia-pglite-contract.mjs

do $rq18$
declare
  v_ancla constant text := '  return jsonb_build_object(';
  v_marca constant text := '-- Q18: la ficha sale de public.empleados';
  v_bloque constant text := $bloque$  -- Q18: la ficha sale de public.empleados, donde viven las fichas desde PM-11 (almacen_kv «empleados» está vacío).
  -- Solo id, nombre, puesto, cargo, activo y local: nunca DNI, sueldo ni documentos.
  -- Si la ficha existe pero está de baja o es de otro local, no hay ficha. Si no hay fila, queda lo de antes.
  declare
    v_q18_hay boolean := false;
    v_q18_ficha jsonb;
  begin
    if v_empresa_id is not null and v_local_id is not null and v_empleado_id is not null then
      select true,
             case when e.estado = 'activo' and e.empresa_id = v_empresa_id and e.local_id = v_local_id then
               jsonb_build_object('id', e.id, 'nombre', coalesce(e.nombre, e.datos->>'nombre'), 'puesto', e.datos->>'puesto',
                                  'rol', coalesce(e.datos->>'rol', v_rol), 'activo', true, 'localId', e.local_id)
             end
        into v_q18_hay, v_q18_ficha
        from public.empleados e
       where e.id = v_empleado_id;
      if coalesce(v_q18_hay, false) then
        v_empleado := v_q18_ficha;
        if v_rol <> 'Encargado' then
          v_empleados_fichaje := case when v_q18_ficha is null then '[]'::jsonb else jsonb_build_array(v_q18_ficha) end;
        end if;
      end if;
    end if;
    if v_rol = 'Encargado' and v_empresa_id is not null and v_local_id is not null
       and exists (select 1 from public.empleados e where e.empresa_id = v_empresa_id and e.local_id = v_local_id) then
      select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', coalesce(e.nombre, e.datos->>'nombre'), 'puesto', e.datos->>'puesto',
                                  'rol', e.datos->>'rol', 'activo', true, 'localId', e.local_id)
                                order by coalesce(e.nombre, e.datos->>'nombre'), e.id), '[]'::jsonb)
        into v_empleados_fichaje
        from public.empleados e
       where e.empresa_id = v_empresa_id and e.local_id = v_local_id and e.estado = 'activo';
    end if;
  end;
  -- Q18 fin.

$bloque$;
  v_def text;
begin
  if to_regprocedure('public.obtener_contexto_operativo(text)') is null then
    raise exception 'RQ18_FUNCION_NO_ENCONTRADA';
  end if;
  v_def := pg_get_functiondef('public.obtener_contexto_operativo(text)'::regprocedure);
  if position(v_bloque || v_ancla in v_def) = 0 then
    if position(v_marca in v_def) > 0 then
      raise exception 'RQ18_BLOQUE_MODIFICADO: el bloque Q18 no es el esperado; no se toca nada';
    end if;
    return;
  end if;
  execute replace(v_def, v_bloque || v_ancla, v_ancla);
end $rq18$;
