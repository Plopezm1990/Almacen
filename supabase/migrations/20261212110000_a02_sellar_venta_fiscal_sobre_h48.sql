-- Hallazgo E-2 (ensayo de la promoción F5, 12/12/2026): A-02 sobre la definición viva, sin perder H-48.
--
-- 20261108170000_a02_cerrar_y_sellar_venta_fiscal.sql reescribe entera public.abc_cerrar_cuenta_pagada
-- con el texto de antes de H-48. En QA se aplicó antes de H-48 (20261127120000) y no pasa nada; en
-- producción A-02 falta y H-48 ya está, así que aplicar A-02 tal cual QUITARÍA H-48: una cuenta cobrada
-- que conserva una tarjeta RECHAZADA o un pago CANCELADO volvería a no poder cerrarse
-- (`cuenta_pago_no_resuelto`).
--
-- Corrección: se añade a la función viva solo lo que aporta A-02 (la variable, el UPDATE que cierra y
-- sella las ventas fiscales de la cuenta y `ventas_selladas` en el evento y en la respuesta). El texto
-- resultante es idéntico al de A-02 + H-48, que es el que ya funciona en QA. En producción, el archivo
-- 20261108170000 NO se aplica: esta migración lo sustituye.
--
-- Idempotente: donde A-02 ya está (QA, o una base reconstruida desde el repositorio), no cambia nada.
-- Falla en voz alta si la función no lleva H-48 o si la forma esperada no está.
--
-- No sella las ventas fiscales que ya estaban ABIERTA (8 en producción el 12/12/2026): eso es una
-- corrección de datos aparte, que necesita su propia decisión.
--
-- Ensayo: docs/rediseno/auditoria-tpv/ENSAYO_MIGRACIONES_F5_2026-12-12.md
-- Contrato: tests/rediseno/e2-a02-sellado-sobre-h48-pglite-contract.mjs

do $migracion$
declare
  v_oid oid;
  v_def text;
  v_nuevo text;
  v_patron text;
  v_n integer;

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

  foreach v_patron in array array[c_decl_old, c_ancla, c_evento_old, c_result_old] loop
    v_n := (length(v_def) - length(replace(v_def, v_patron, ''))) / length(v_patron);
    if v_n <> 1 then
      raise exception 'ESTRUCTURA_NO_ENCONTRADA: % tiene % coincidencias de «%»', v_oid::regprocedure, v_n, v_patron;
    end if;
  end loop;

  v_nuevo := replace(v_def, c_decl_old, c_decl_new);
  v_nuevo := replace(v_nuevo, c_ancla, c_ancla_new);
  v_nuevo := replace(v_nuevo, c_evento_old, c_evento_new);
  v_nuevo := replace(v_nuevo, c_result_old, c_result_new);
  execute v_nuevo;
end
$migracion$;

-- Se reafirman los permisos, igual que en A-02.
revoke all on function public.abc_cerrar_cuenta_pagada(text,text,text,uuid,uuid,bigint,uuid,uuid,date)
  from public,anon,authenticated,service_role;
grant execute on function public.abc_cerrar_cuenta_pagada(text,text,text,uuid,uuid,bigint,uuid,uuid,date)
  to authenticated;
