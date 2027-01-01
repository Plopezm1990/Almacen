-- Q18 (prueba en QA de las fases 1 a 5): un empleado con cuenta propia no puede fichar.
--
-- public.obtener_contexto_operativo busca la ficha del empleado en almacen_kv (clave «empleados»).
-- Desde PM-11 las fichas viven en public.empleados y esa clave está vacía en QA y en producción.
-- El contexto llega sin ficha y la pantalla dice «No encontramos tu ficha de empleado».
--
-- Arreglo: justo antes del «return» final se añade un bloque que
--   - saca la ficha propia de public.empleados (solo id, nombre, puesto, cargo, activo y local;
--     nunca DNI, sueldo ni documentos);
--   - si la ficha existe pero está de baja o es de otro local, deja el contexto sin ficha;
--   - si no hay fila en public.empleados, deja el resultado de antes (almacen_kv);
--   - al Encargado le da además la lista de fichas activas del local.
-- No cambia quién puede llamar a la función, ni su dueño, ni sus permisos.
--
-- Cómo se aplica: NO se copia la función. Se lee la definición viva (pg_get_functiondef), se comprueba
-- que el punto de inserción «  return jsonb_build_object(» aparece una sola vez y se añade el bloque.
-- Si la función no es la esperada, se para antes de cambiar nada (Q18_SIN_COINCIDENCIA). Es idempotente.
-- Vale para la versión de producción (md5 del cuerpo 05661e8c…) y para la de QA con el cargo «Cocina»
-- de AP-56 (223867a5…), leídas el 01/01/2027.
--
-- Deshacer: supabase/production-migrations/ficha-propia/RQ18_deshacer_q18_ficha_propia.sql
-- Prueba:   tests/rediseno/q18-ficha-propia-pglite-contract.mjs

do $q18$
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
  v_veces int;
begin
  if to_regprocedure('public.obtener_contexto_operativo(text)') is null then
    raise exception 'Q18_FUNCION_NO_ENCONTRADA';
  end if;
  v_def := pg_get_functiondef('public.obtener_contexto_operativo(text)'::regprocedure);

  -- Ya aplicada: no se hace nada.
  if position(v_marca in v_def) > 0 then
    if position(v_bloque || v_ancla in v_def) = 0 then
      raise exception 'Q18_ESTADO_MIXTO: el bloque Q18 está pero no es el esperado';
    end if;
    return;
  end if;

  v_veces := (length(v_def) - length(replace(v_def, v_ancla, ''))) / length(v_ancla);
  if v_veces <> 1
     or position('v_empleado jsonb' in v_def) = 0
     or position('v_empleados_fichaje jsonb' in v_def) = 0
     or position('v_empleado_id text' in v_def) = 0 then
    raise exception 'Q18_SIN_COINCIDENCIA: la función no es la esperada (% puntos de inserción)', v_veces;
  end if;

  execute replace(v_def, v_ancla, v_bloque || v_ancla);
end $q18$;
