-- Hallazgo F1-06 (Fase 1, pruebas reales en QA-A2, 12/12/2026): la venta rápida manda a cocina y bloquea
-- el cierre de caja.
--
-- La venta rápida (barra, «cobrar ya») envía el pedido con public.abc_enviar_pedido igual que una mesa.
-- El paso a ENVIADA dispara private.abc_a10_procesar_transiciones_linea, que crea una comanda y un efecto
-- KITCHEN_COMANDA en public.efectos_pendientes. Nada consume esos efectos, así que quedan PENDIENTE y
-- private.abc_c04_bloqueos_cierre impide el cierre definitivo de la caja (EFECTOS_PENDIENTES). En QA-A2 la
-- sesión e47042fe… quedó en CIERRE_PROVISIONAL por 5 efectos así.
--
-- Corrección, en dos piezas, sobre las definiciones VIVAS (QA y producción tienen textos distintos):
--
--   1. private.abc_a10_procesar_transiciones_linea: si la transición ocurre dentro de una venta rápida
--      (private.abc_venta_rapida_interna(), la marca que pone abc_completar_venta_rapida para su propia
--      transacción), no crea comanda ni efecto. Fuera de la venta rápida no cambia nada.
--
--   2. public.abc_completar_venta_rapida: acepta también un pedido con líneas CONFIRMADA (aún sin enviar) y
--      hace ella misma el envío, con public.abc_enviar_pedido, DESPUÉS de poner la marca. Así el paso a
--      ENVIADA ocurre dentro de la venta rápida y la pieza 1 lo deja sin comanda. El resto (pasar las
--      líneas hasta SERVIDA) es el de siempre. La comprobación de versión cuenta también las CONFIRMADA.
--      El envío conserva todas sus comprobaciones (permiso ABC_PEDIDO_ENVIAR, versión, líneas
--      confirmadas y, donde está a10c, las rutas de preparación).
--
-- El cliente nuevo confirma las líneas y llama directamente a abc_completar_venta_rapida, sin enviar antes.
-- Si habla con un servidor sin esta migración, ve líneas CONFIRMADA en la respuesta y hace el envío de
-- siempre: el orden de despliegue (migración o web primero) da igual.
--
-- Idempotente: donde ya está (marca «F1-06»), no cambia nada. Falla en voz alta si la forma esperada no
-- está. Va DESPUÉS de cualquier migración que reescriba enteras estas funciones (a10, a10c, H-37): si una
-- de ellas se aplica más tarde, hay que volver a aplicar esta.
--
-- No toca las comandas ni los efectos que ya existen (los 5 de QA-A2): eso es una corrección de datos
-- aparte, que necesita su propia decisión.
--
-- Contrato: tests/rediseno/f1-06-venta-rapida-sin-cocina-pglite-contract.mjs

do $migracion$
declare
  v_oid oid;
  v_def text;
  v_nuevo text;
  v_patron text;
  v_n integer;

  c_trig_ancla constant text := E'  v_comanda_id uuid;\nbegin\n';
  c_trig_nuevo constant text := E'  v_comanda_id uuid;\nbegin\n'
    || E'  -- F1-06: la venta rápida se cobra y se sirve en el acto; no manda nada a cocina.\n'
    || E'  if private.abc_venta_rapida_interna() then\n'
    || E'    return null;\n'
    || E'  end if;\n\n';

  c_vr_version_old constant text := E'and estado in (''ENVIADA'', ''EN_PREPARACION'', ''PREPARADA'')) then\n    raise exception ''pedido_version_conflict'';';
  c_vr_version_new constant text := E'and estado in (''CONFIRMADA'', ''ENVIADA'', ''EN_PREPARACION'', ''PREPARADA'')) then\n    raise exception ''pedido_version_conflict'';';

  c_vr_marca constant text := E'  perform set_config(''app.abc_venta_rapida'', txid_current()::text, true);\n';
  c_vr_marca_new constant text := E'  perform set_config(''app.abc_venta_rapida'', txid_current()::text, true);\n\n'
    || E'  -- F1-06: si las líneas aún no se han enviado, se envían aquí, con la marca de venta rápida\n'
    || E'  -- puesta, para que el envío no genere comanda de cocina ni efecto pendiente.\n'
    || E'  if v_pedido.estado = ''ABIERTO''\n'
    || E'     and exists(select 1 from public.pedido_lineas\n'
    || E'                 where empresa_id = p_empresa_id and local_id = p_local_id and pedido_id = p_pedido_id\n'
    || E'                   and estado = ''CONFIRMADA'') then\n'
    || E'    v_r := public.abc_enviar_pedido(\n'
    || E'      p_operation_id || '':enviar'', p_empresa_id, p_local_id, p_pedido_id,\n'
    || E'      v_pedido_version, p_terminal_id, p_session_id, p_operating_day\n'
    || E'    );\n'
    || E'    v_pedido_version := (v_r->>''pedido_version'')::bigint;\n'
    || E'  end if;\n';
begin
  if to_regprocedure('private.abc_venta_rapida_interna()') is null then
    raise exception 'FUNCION_OBLIGATORIA_NO_ENCONTRADA: private.abc_venta_rapida_interna()';
  end if;
  if to_regprocedure('public.abc_enviar_pedido(text,text,text,uuid,bigint,uuid,uuid,date)') is null then
    raise exception 'FUNCION_OBLIGATORIA_NO_ENCONTRADA: public.abc_enviar_pedido';
  end if;

  -- 1. El disparador de comandas.
  v_oid := to_regprocedure('private.abc_a10_procesar_transiciones_linea()');
  if v_oid is null then
    raise exception 'FUNCION_OBLIGATORIA_NO_ENCONTRADA: private.abc_a10_procesar_transiciones_linea()';
  end if;
  v_def := pg_get_functiondef(v_oid);
  if strpos(v_def, 'F1-06') > 0 then
    raise notice 'F1-06 ya presente en %; no se cambia nada', v_oid::regprocedure;
  else
    v_n := (length(v_def) - length(replace(v_def, c_trig_ancla, ''))) / length(c_trig_ancla);
    if v_n <> 1 then
      raise exception 'ESTRUCTURA_NO_ENCONTRADA: % tiene % coincidencias de «%»', v_oid::regprocedure, v_n, c_trig_ancla;
    end if;
    execute replace(v_def, c_trig_ancla, c_trig_nuevo);
  end if;

  -- 2. La venta rápida.
  v_oid := to_regprocedure('public.abc_completar_venta_rapida(text,text,text,uuid,bigint,uuid,uuid,date)');
  if v_oid is null then
    raise exception 'FUNCION_OBLIGATORIA_NO_ENCONTRADA: public.abc_completar_venta_rapida';
  end if;
  v_def := pg_get_functiondef(v_oid);
  if strpos(v_def, 'F1-06') > 0 then
    raise notice 'F1-06 ya presente en %; no se cambia nada', v_oid::regprocedure;
  else
    if v_def !~ '\mv_r\s+jsonb\s*;' then
      raise exception 'ESTRUCTURA_NO_ENCONTRADA: % no declara v_r jsonb', v_oid::regprocedure;
    end if;
    foreach v_patron in array array[c_vr_version_old, c_vr_marca] loop
      v_n := (length(v_def) - length(replace(v_def, v_patron, ''))) / length(v_patron);
      if v_n <> 1 then
        raise exception 'ESTRUCTURA_NO_ENCONTRADA: % tiene % coincidencias de «%»', v_oid::regprocedure, v_n, v_patron;
      end if;
    end loop;
    v_nuevo := replace(v_def, c_vr_version_old, c_vr_version_new);
    v_nuevo := replace(v_nuevo, c_vr_marca, c_vr_marca_new);
    execute v_nuevo;
  end if;
end
$migracion$;

-- Se reafirman los permisos, igual que en H-37 y a10.
revoke all on function private.abc_a10_procesar_transiciones_linea()
  from public,anon,authenticated,service_role;
revoke all on function public.abc_completar_venta_rapida(text,text,text,uuid,bigint,uuid,uuid,date)
  from public,anon,authenticated,service_role;
grant execute on function public.abc_completar_venta_rapida(text,text,text,uuid,bigint,uuid,uuid,date)
  to authenticated;
