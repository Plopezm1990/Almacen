-- PROPUESTA (no está en supabase/migrations): A-02 como parche de la definición VIVA.
--
-- Por qué: 20261108170000_a02_cerrar_y_sellar_venta_fiscal.sql reescribe entera
-- public.abc_cerrar_cuenta_pagada con el texto de antes de H-48. En producción la función ya lleva
-- H-48 (20261127120000), así que aplicar A-02 tal cual quitaría esa corrección: las cuentas con una
-- tarjeta RECHAZADA o un pago CANCELADO volverían a no poder cerrarse (`cuenta_pago_no_resuelto`).
--
-- Qué hace: añade a la función viva solo lo que aporta A-02 (la variable, el UPDATE que cierra y sella
-- las ventas fiscales de la cuenta, y `ventas_selladas` en el evento y en la respuesta). Comprobado en
-- el ensayo: el texto resultante es idéntico al que ya funciona en QA.
--
-- Es idempotente (si ya está sellando, no hace nada) y falla en voz alta si la forma esperada no está.
-- No sella las 8 ventas ABIERTA que ya hay en producción: eso sería una corrección de datos aparte,
-- que necesita su propia decisión.

do $migracion$
declare
  v_oid oid;
  v_def text;
  v_nuevo text;

  c_decl_old constant text := E'  v_pedidos_cerrados integer := 0;\n  v_pedido record;';
  c_decl_new constant text := E'  v_pedidos_cerrados integer := 0;\n  v_ventas_selladas integer := 0;\n  v_pedido record;';

  c_ancla constant text := E'  returning version into v_cuenta.version;\n\n  insert into public.abc_eventos(';
  c_ancla_new constant text := E'  returning version into v_cuenta.version;\n\n'
    || E'  -- A-02: cerrar y sellar la venta fiscal de la cuenta. Hasta ahora nada en\n'
    || E'  -- la base escribía `ventas_fiscales.estado` ni `locked_at`: toda venta\n'
    || E'  -- quedaba ABIERTA para siempre, aunque estuviera cobrada y su cuenta\n'
    || E'  -- cerrada. Se acota por cuenta, igual que el cálculo de importes de más\n'
    || E'  -- arriba, y solo toca las ABIERTA, así que repetir el cierre es inocuo.\n'
    || E'  update public.ventas_fiscales\n'
    || E'     set estado=''CERRADA'',locked_at=now(),version=version+1\n'
    || E'   where empresa_id=p_empresa_id and local_id=p_local_id\n'
    || E'     and cuenta_id=p_cuenta_id and estado=''ABIERTA'';\n'
    || E'  get diagnostics v_ventas_selladas = row_count;\n\n'
    || E'  insert into public.abc_eventos(';

  c_evento_old constant text := E'''pedidos_cerrados'',v_pedidos_cerrados,\n      ''pedido_ids''';
  c_evento_new constant text := E'''pedidos_cerrados'',v_pedidos_cerrados,''ventas_selladas'',v_ventas_selladas,\n      ''pedido_ids''';

  c_result_old constant text := E'''pedidos_cerrados'',v_pedidos_cerrados\n  );';
  c_result_new constant text := E'''pedidos_cerrados'',v_pedidos_cerrados,''ventas_selladas'',v_ventas_selladas\n  );';

  function_count integer;
begin
  select p.oid into v_oid
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'abc_cerrar_cuenta_pagada' and p.prokind = 'f';
  if v_oid is null then
    raise exception 'FUNCION_OBLIGATORIA_NO_ENCONTRADA: public.abc_cerrar_cuenta_pagada';
  end if;
  v_def := pg_get_functiondef(v_oid);

  if strpos(v_def, 'v_ventas_selladas') > 0 then
    raise notice 'A-02 ya presente en %; no se cambia nada', v_oid::regprocedure;
    return;
  end if;
  -- H-48 debe estar: si no, este parche no es el que toca.
  if v_def !~ 'p\.estado\s+not\s+in\s*\(\s*''CONFIRMADO''\s*,\s*''REEMBOLSADO''\s*,\s*''RECHAZADO''\s*,\s*''CANCELADO''\s*\)' then
    raise exception 'ESTRUCTURA_NO_ENCONTRADA: % no lleva H-48', v_oid::regprocedure;
  end if;

  foreach v_nuevo in array array[c_decl_old, c_ancla, c_evento_old, c_result_old] loop
    function_count := (length(v_def) - length(replace(v_def, v_nuevo, ''))) / length(v_nuevo);
    if function_count <> 1 then
      raise exception 'ESTRUCTURA_NO_ENCONTRADA: % tiene % coincidencias de «%»', v_oid::regprocedure, function_count, v_nuevo;
    end if;
  end loop;

  v_nuevo := replace(v_def, c_decl_old, c_decl_new);
  v_nuevo := replace(v_nuevo, c_ancla, c_ancla_new);
  v_nuevo := replace(v_nuevo, c_evento_old, c_evento_new);
  v_nuevo := replace(v_nuevo, c_result_old, c_result_new);
  execute v_nuevo;
end
$migracion$;

-- CREATE OR REPLACE conserva los permisos; se reafirman igual que en A-02.
revoke all on function public.abc_cerrar_cuenta_pagada(text,text,text,uuid,uuid,bigint,uuid,uuid,date)
  from public,anon,authenticated,service_role;
grant execute on function public.abc_cerrar_cuenta_pagada(text,text,text,uuid,uuid,bigint,uuid,uuid,date)
  to authenticated;
