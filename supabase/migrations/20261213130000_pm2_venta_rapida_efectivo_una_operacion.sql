-- PM-2 (13/12/2026): venta rápida en efectivo en UNA sola llamada al servidor.
--
-- «Cobrar ahora» en efectivo encadenaba 13 llamadas desde el navegador (abrir cuenta, crear pedido,
-- añadir y confirmar cada línea, completar la venta rápida, preparar el checkout, leer el saldo,
-- iniciar el cobro, confirmar el efectivo y cerrar la cuenta). Cada una cuesta entre 0,2 y 0,6 s de red.
--
-- Esta función no añade reglas nuevas: llama a las MISMAS funciones públicas, en el mismo orden, con los
-- mismos identificadores de operación que usa la pantalla. Cada una sigue comprobando por su cuenta el
-- usuario (auth.uid()), sus permisos, el terminal y la sesión de caja. Lo que cambia:
--
--   * Todo ocurre en una transacción: o la venta queda cobrada y cerrada, o no queda nada.
--   * La operación entera se anota en public.abc_operaciones (ABC_VENTA_RAPIDA_EFECTIVO). Si la red corta
--     la respuesta, repetir la llamada con los mismos datos devuelve el resultado guardado y no cobra dos veces.
--   * La marca interna de venta rápida (app.abc_venta_rapida) se apaga en cuanto las líneas quedan servidas,
--     igual que ocurría cuando cada paso era una transacción distinta.
--
-- Solo líneas sin opciones (las configuradas siguen por el camino de siempre) y solo efectivo.

create or replace function public.abc_venta_rapida_efectivo(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_terminal_id uuid,
  p_session_id uuid,
  p_cuenta_id uuid,
  p_pedido_id uuid,
  p_checkout_id uuid,
  p_pago_id uuid,
  p_intento_id uuid,
  p_lineas jsonb,
  p_importe_recibido numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_request jsonb;
  v_cmd jsonb;
  v_productos text[];
  v_monedas text[];
  v_encontrados integer;
  v_currency text;
  v_cuenta jsonb;
  v_pedido jsonb;
  v_operating_day date;
  v_pedido_version bigint;
  v_cuenta_version bigint;
  v_item record;
  v_linea_id uuid;
  v_nota text;
  v_linea jsonb;
  v_r jsonb;
  v_lineas jsonb := '[]'::jsonb;
  v_completar jsonb;
  v_preparado jsonb;
  v_checkout_id uuid;
  v_saldo numeric;
  v_cambio numeric;
  v_caja_id uuid;
  v_checkout_estado text;
  v_cierre jsonb;
  v_pedido_estado text;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'venta_rapida_no_autorizada';
  end if;
  if p_operation_id is null or p_empresa_id is null or p_local_id is null or p_terminal_id is null
     or p_session_id is null or p_cuenta_id is null or p_pedido_id is null or p_checkout_id is null
     or p_pago_id is null or p_intento_id is null or p_lineas is null or p_importe_recibido is null then
    raise exception 'venta_rapida_parametros_requeridos';
  end if;
  if jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) < 1 or jsonb_array_length(p_lineas) > 100 then
    raise exception 'venta_rapida_lineas_invalidas';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_lineas) e
     where jsonb_typeof(e) <> 'object'
        or nullif(btrim(coalesce(e->>'linea_id', '')), '') is null
        or nullif(btrim(coalesce(e->>'producto_id', '')), '') is null
        or (e->>'cantidad') is null
        or e ? 'configuracion'
  ) then
    raise exception 'venta_rapida_lineas_invalidas';
  end if;
  if p_importe_recibido <= 0 or p_importe_recibido <> round(p_importe_recibido, 2) then
    raise exception 'efectivo_recibido_cambio_inconsistente';
  end if;

  v_request := jsonb_build_object(
    'terminal_id', p_terminal_id, 'session_id', p_session_id, 'cuenta_id', p_cuenta_id,
    'pedido_id', p_pedido_id, 'checkout_id', p_checkout_id, 'pago_id', p_pago_id,
    'intento_id', p_intento_id, 'lineas', p_lineas, 'importe_recibido', p_importe_recibido
  );
  v_cmd := private.abc_operacion_iniciar(
    p_operation_id, p_empresa_id, p_local_id, 'ABC_VENTA_RAPIDA_EFECTIVO', v_request, p_terminal_id
  );
  if (v_cmd->>'replayed')::boolean then
    if v_cmd->>'status' = 'COMPLETADA' and v_cmd->'resultado' is not null then
      return (v_cmd->'resultado') || jsonb_build_object('replayed', true);
    end if;
    raise exception 'venta_rapida_operacion_en_curso';
  end if;

  -- Moneda y catálogo: las mismas comprobaciones que hace la pantalla antes de abrir la cuenta.
  select array_agg(distinct e->>'producto_id') into v_productos from jsonb_array_elements(p_lineas) e;
  select count(distinct c.producto_id), array_agg(distinct c.currency_code) filter (where c.currency_code is not null)
    into v_encontrados, v_monedas
    from public.catalogo_tpv_productos c
   where c.empresa_id = p_empresa_id and c.local_id = p_local_id and c.activo = true
     and c.producto_id = any(v_productos);
  if v_encontrados <> coalesce(array_length(v_productos, 1), 0) then
    raise exception 'catalogo_tpv_incompleto';
  end if;
  if coalesce(array_length(v_monedas, 1), 0) <> 1 then
    raise exception 'moneda_tpv_ambigua';
  end if;
  v_currency := v_monedas[1];

  -- 1. Cuenta de barra y pedido.
  v_cuenta := public.abc_abrir_cuenta(
    'a02.1.open.' || p_cuenta_id::text, p_empresa_id, p_local_id, p_cuenta_id, 'BARRA', v_currency,
    auth.uid(), p_terminal_id, p_session_id, null
  );
  v_operating_day := (v_cuenta->>'operating_day')::date;
  if v_operating_day is null then
    raise exception 'operating_day_servidor_ausente';
  end if;
  v_pedido := public.abc_crear_pedido(
    'a02.1.order.' || p_pedido_id::text, p_empresa_id, p_local_id, p_pedido_id, p_cuenta_id,
    (v_cuenta->>'version')::bigint, p_terminal_id, p_session_id, v_operating_day
  );
  v_pedido_version := (v_pedido->>'version')::bigint;

  -- 2. Líneas: añadir, nota si la hay, y confirmar.
  for v_item in select e.value, e.ordinality from jsonb_array_elements(p_lineas) with ordinality e(value, ordinality) order by e.ordinality loop
    v_linea_id := (v_item.value->>'linea_id')::uuid;
    v_linea := public.abc_agregar_linea_pedido(
      'a02.1.line.' || v_linea_id::text, p_empresa_id, p_local_id, v_linea_id, p_pedido_id,
      v_item.value->>'producto_id', (v_item.value->>'cantidad')::numeric, v_pedido_version,
      p_terminal_id, p_session_id, v_operating_day
    );
    v_pedido_version := (v_linea->>'pedido_version')::bigint;
    v_nota := nullif(btrim(coalesce(v_item.value->>'nota', '')), '');
    if v_nota is not null then
      v_r := public.abc_actualizar_nota_linea(
        'a02.1.line.' || v_linea_id::text || '.nota', p_empresa_id, p_local_id, v_linea_id, v_nota,
        (v_linea->>'linea_version')::bigint, v_pedido_version, p_terminal_id, p_session_id, v_operating_day
      );
      v_linea := v_linea || jsonb_build_object('linea_version', v_r->'linea_version', 'nota', v_nota);
      v_pedido_version := (v_r->>'pedido_version')::bigint;
    end if;
    v_r := public.abc_confirmar_linea_pedido(
      'a05.2.confirm.' || v_linea_id::text, p_empresa_id, p_local_id, v_linea_id,
      (v_linea->>'linea_version')::bigint, v_pedido_version, p_terminal_id, p_session_id, v_operating_day
    );
    v_pedido_version := (v_r->>'pedido_version')::bigint;
    v_linea := v_linea || jsonb_build_object('linea_version', v_r->'linea_version', 'estado', 'CONFIRMADA');
    v_lineas := v_lineas || jsonb_build_array(v_linea);
  end loop;

  -- 3. Servir todo sin cocina (F1-06 / H-37) y apagar la marca interna en cuanto termina.
  v_completar := public.abc_completar_venta_rapida(
    'a05.3.venta_rapida.' || p_pedido_id::text || '.' || v_pedido_version::text, p_empresa_id, p_local_id,
    p_pedido_id, v_pedido_version, p_terminal_id, p_session_id, v_operating_day
  );
  perform set_config('app.abc_venta_rapida', '', true);

  -- 4. Checkout, saldo y cobro en efectivo.
  select c.version into v_cuenta_version
    from public.cuentas_comerciales c
   where c.empresa_id = p_empresa_id and c.local_id = p_local_id and c.id = p_cuenta_id;
  v_preparado := public.abc_preparar_checkout_cuenta(
    'f4.b02b03.prepare.' || p_checkout_id::text, p_empresa_id, p_local_id, p_checkout_id, p_cuenta_id,
    v_cuenta_version, p_terminal_id, p_session_id, v_operating_day
  );
  v_checkout_id := coalesce((v_preparado->>'checkout_id')::uuid, p_checkout_id);

  v_saldo := (public.abc_estado_cobro_cuenta(p_empresa_id, p_local_id, p_cuenta_id)->>'saldo')::numeric;
  if v_saldo is null or v_saldo <= 0 then
    raise exception 'venta_rapida_sin_saldo';
  end if;
  if p_importe_recibido < v_saldo then
    raise exception 'efectivo_insuficiente';
  end if;
  v_cambio := p_importe_recibido - v_saldo;

  perform public.abc_iniciar_cobro(
    'f4.b02b03.pay.' || p_intento_id::text, p_empresa_id, p_local_id, v_checkout_id, p_pago_id, p_intento_id,
    'EFECTIVO', v_saldo, 'EUR', p_terminal_id, p_importe_recibido, v_cambio
  );

  select s.caja_id into v_caja_id
    from public.caja_sesiones s
   where s.empresa_id = p_empresa_id and s.local_id = p_local_id and s.id = p_session_id and s.estado = 'ABIERTA';
  if v_caja_id is null then
    raise exception 'sesion_caja_no_abierta';
  end if;
  perform public.abc_confirmar_efectivo(
    'f4.b02b03.cash.' || p_intento_id::text, p_empresa_id, p_local_id, p_intento_id, v_caja_id,
    p_session_id, p_terminal_id, v_operating_day
  );

  select upper(k.estado) into v_checkout_estado
    from public.checkouts k
   where k.empresa_id = p_empresa_id and k.local_id = p_local_id and k.id = v_checkout_id;
  if v_checkout_estado is distinct from 'COMPLETADO' then
    raise exception 'venta_rapida_checkout_no_completado';
  end if;

  -- 5. Cierre formal de la cuenta pagada.
  select c.version into v_cuenta_version
    from public.cuentas_comerciales c
   where c.empresa_id = p_empresa_id and c.local_id = p_local_id and c.id = p_cuenta_id;
  v_cierre := public.abc_cerrar_cuenta_pagada(
    'f4.cuenta.close.' || p_cuenta_id::text || '.' || v_checkout_id::text || '.' || v_cuenta_version::text,
    p_empresa_id, p_local_id, p_cuenta_id, v_checkout_id, v_cuenta_version,
    p_terminal_id, p_session_id, v_operating_day
  );

  select p.estado, p.version into v_pedido_estado, v_pedido_version
    from public.pedidos_tpv p
   where p.empresa_id = p_empresa_id and p.local_id = p_local_id and p.id = p_pedido_id;

  v_result := jsonb_build_object(
    'ok', true,
    'replayed', false,
    'cuenta_id', p_cuenta_id,
    'pedido_id', p_pedido_id,
    'checkout_id', v_checkout_id,
    'pago_id', p_pago_id,
    'intento_id', p_intento_id,
    'operating_day', v_operating_day,
    'currency_code', v_currency,
    'modalidad', 'BARRA',
    'importe', v_saldo,
    'importe_recibido', p_importe_recibido,
    'cambio', v_cambio,
    'cuenta_estado', 'CERRADA',
    'cuenta_version', v_cierre->'cuenta_version',
    'pedido_estado', v_pedido_estado,
    'pedido_version', v_pedido_version,
    'lineas', coalesce((
      select jsonb_agg(
        l.value || coalesce((
          select jsonb_build_object('estado', pl.estado, 'linea_version', pl.version)
            from public.pedido_lineas pl
           where pl.empresa_id = p_empresa_id and pl.local_id = p_local_id and pl.id = (l.value->>'linea_id')::uuid
        ), '{}'::jsonb)
        order by l.ordinality)
        from jsonb_array_elements(v_lineas) with ordinality l(value, ordinality)
    ), '[]'::jsonb),
    'cierre', v_cierre
  );
  perform private.abc_operacion_completar(p_operation_id, v_result);
  return v_result;
end
$function$;

revoke all on function public.abc_venta_rapida_efectivo(text, text, text, uuid, uuid, uuid, uuid, uuid, uuid, uuid, jsonb, numeric)
  from public, anon, authenticated, service_role;
grant execute on function public.abc_venta_rapida_efectivo(text, text, text, uuid, uuid, uuid, uuid, uuid, uuid, uuid, jsonb, numeric)
  to authenticated;

comment on function public.abc_venta_rapida_efectivo(text, text, text, uuid, uuid, uuid, uuid, uuid, uuid, uuid, jsonb, numeric) is
  'PM-2: venta rápida en efectivo en una sola transacción e idempotente. Llama a las funciones públicas de siempre (mismos permisos y mismos identificadores de operación).';
