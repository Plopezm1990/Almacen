-- Hallazgo F4-H1 (ensayo del día completo en QA-A2, 02/01/2027): la venta rápida exige una ruta a cocina.
--
-- Una venta rápida de productos que «requieren preparación» pero no tienen estación de cocina (café con leche y
-- cruasán en QA-A2) falla con producto_preparacion_sin_ruta. Desde F1-06 la venta rápida se cobra y se sirve en el
-- acto y no manda nada a cocina, así que exigir la ruta ahí no tiene sentido. El pedido quedaba abierto y, al
-- cancelarlo, el disparador de comandas creaba una comanda de cancelación «Sin estación» para líneas que nunca
-- llegaron a cocina.
--
-- Corrección, en dos piezas, sobre las definiciones VIVAS (iguales en QA y producción el 02/01/2027; copias y md5
-- en docs/rediseno/auditoria-tpv/f4-fix/vivas/):
--
--   1. private.abc_a10_validar_rutas_envio: dentro de la venta rápida (private.abc_venta_rapida_interna(), la marca
--      que pone abc_completar_venta_rapida en su propia transacción) ya no se exige ruta. Fuera de ella (mesas) no
--      cambia nada. La comprobación de productos sin clasificar sigue igual en los dos casos.
--
--   2. private.abc_a10_procesar_transiciones_linea: cancelar una línea que nunca se envió (BORRADOR o CONFIRMADA)
--      ya no crea comanda de cancelación. Cancelar una línea que ya estaba en cocina (ENVIADA, EN_PREPARACION o
--      PREPARADA) sí, como siempre, con su decisión de merma.
--
-- No cambia ningún permiso por cargo.
--
-- Idempotente: donde ya está (marca «F4-H1»), no cambia nada. Falla en voz alta si la forma esperada no está, y
-- entonces no cambia nada (todo va en un solo bloque). Va DESPUÉS de cualquier migración que reescriba enteras estas
-- funciones (a10, a10c, F1-06): si una de ellas se aplica más tarde, hay que volver a aplicar esta.
--
-- Deshacer: supabase/production-migrations/f4-venta-rapida-sin-ruta/RF4H1_deshacer_f4_h1_venta_rapida_sin_ruta.sql
-- Contrato: tests/rediseno/f4-h1-venta-rapida-sin-ruta-pglite-contract.mjs

do $migracion$
declare
  v_oid_rutas oid;
  v_oid_trig oid;
  v_def_rutas text;
  v_def_trig text;
  v_n integer;

  c_rutas_ancla constant text := E'  if cardinality(v_sin_ruta)>0 then\n';
  c_rutas_nuevo constant text :=
       E'  -- F4-H1: la venta rápida no manda nada a cocina (F1-06), así que no necesita ruta de preparación.\n'
    || E'  if cardinality(v_sin_ruta)>0 and not private.abc_venta_rapida_interna() then\n';

  c_trig_ancla constant text := E'where n.estado_nuevo in (''ENVIADA'',''CANCELADA'')\n';
  c_trig_nuevo constant text :=
       E'where (n.estado_nuevo=''ENVIADA''\n'
    || E'              -- F4-H1: cancelar una línea que nunca llegó a cocina no crea comanda.\n'
    || E'              or (n.estado_nuevo=''CANCELADA'' and n.estado_anterior not in (''BORRADOR'',''CONFIRMADA'')))\n';
begin
  if to_regprocedure('private.abc_venta_rapida_interna()') is null then
    raise exception 'FUNCION_OBLIGATORIA_NO_ENCONTRADA: private.abc_venta_rapida_interna()';
  end if;
  v_oid_rutas := to_regprocedure('private.abc_a10_validar_rutas_envio(text,text,uuid,text)');
  if v_oid_rutas is null then
    raise exception 'FUNCION_OBLIGATORIA_NO_ENCONTRADA: private.abc_a10_validar_rutas_envio';
  end if;
  v_oid_trig := to_regprocedure('private.abc_a10_procesar_transiciones_linea()');
  if v_oid_trig is null then
    raise exception 'FUNCION_OBLIGATORIA_NO_ENCONTRADA: private.abc_a10_procesar_transiciones_linea()';
  end if;

  v_def_rutas := pg_get_functiondef(v_oid_rutas);
  v_def_trig := pg_get_functiondef(v_oid_trig);

  -- Primero se comprueban las dos formas; después se cambia.
  if strpos(v_def_rutas, 'F4-H1') = 0 then
    v_n := (length(v_def_rutas) - length(replace(v_def_rutas, c_rutas_ancla, ''))) / length(c_rutas_ancla);
    if v_n <> 1 then
      raise exception 'ESTRUCTURA_NO_ENCONTRADA: % tiene % coincidencias de «%»', v_oid_rutas::regprocedure, v_n, c_rutas_ancla;
    end if;
  end if;
  if strpos(v_def_trig, 'F4-H1') = 0 then
    v_n := (length(v_def_trig) - length(replace(v_def_trig, c_trig_ancla, ''))) / length(c_trig_ancla);
    if v_n <> 2 then
      raise exception 'ESTRUCTURA_NO_ENCONTRADA: % tiene % coincidencias de «%» (se esperaban 2)', v_oid_trig::regprocedure, v_n, c_trig_ancla;
    end if;
  end if;

  if strpos(v_def_rutas, 'F4-H1') > 0 then
    raise notice 'F4-H1 ya presente en %; no se cambia nada', v_oid_rutas::regprocedure;
  else
    execute replace(v_def_rutas, c_rutas_ancla, c_rutas_nuevo);
  end if;

  if strpos(v_def_trig, 'F4-H1') > 0 then
    raise notice 'F4-H1 ya presente en %; no se cambia nada', v_oid_trig::regprocedure;
  else
    execute replace(v_def_trig, c_trig_ancla, c_trig_nuevo);
  end if;
end
$migracion$;

-- Se reafirman los permisos: ninguna de las dos se llama desde fuera.
revoke all on function private.abc_a10_validar_rutas_envio(text,text,uuid,text)
  from public,anon,authenticated,service_role;
revoke all on function private.abc_a10_procesar_transiciones_linea()
  from public,anon,authenticated,service_role;
