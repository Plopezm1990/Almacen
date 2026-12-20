-- Definición VIVA en producción (flqercbgpgmmfaakrwkc), leída con pg_get_functiondef el 12/12/2026.
-- md5(pg_get_functiondef) = ae982356942889a3a3679a56425fbd70
-- Es la de H-37 (20261127110000). En QA es la misma salvo un comentario.
CREATE OR REPLACE FUNCTION public.abc_completar_venta_rapida(p_operation_id text, p_empresa_id text, p_local_id text, p_pedido_id uuid, p_expected_pedido_version bigint, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_pedido public.pedidos_tpv%rowtype;
  v_modalidad text;
  v_linea record;
  v_objetivos text[];
  v_objetivo text;
  v_linea_version bigint;
  v_pedido_version bigint;
  v_r jsonb;
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_COBRO_INICIAR') then
    raise exception 'venta_rapida_no_autorizada';
  end if;
  if p_pedido_id is null or p_expected_pedido_version is null or p_terminal_id is null
     or p_session_id is null or p_operating_day is null or p_operation_id is null then
    raise exception 'venta_rapida_parametros_requeridos';
  end if;
  if not private.abc_terminal_sesion_operativa(p_empresa_id, p_local_id, p_terminal_id, p_session_id) then
    raise exception 'terminal_sesion_no_operativa';
  end if;

  select * into v_pedido
    from public.pedidos_tpv
   where empresa_id = p_empresa_id and local_id = p_local_id and id = p_pedido_id
   for update;
  if not found then raise exception 'pedido_no_encontrado'; end if;

  select c.modalidad into v_modalidad
    from public.cuentas_comerciales c
   where c.empresa_id = p_empresa_id and c.local_id = p_local_id and c.id = v_pedido.cuenta_id;
  if v_modalidad is distinct from 'BARRA' then
    raise exception 'venta_rapida_modalidad_no_permitida';
  end if;
  if v_pedido.estado in ('CERRADO', 'CANCELADO') then raise exception 'pedido_no_operable'; end if;

  v_pedido_version := v_pedido.version;
  -- Un pedido ya servido (repetir la operacion) no cambia nada: la version esperada es la actual.
  if v_pedido_version <> p_expected_pedido_version
     and exists(select 1 from public.pedido_lineas
                 where empresa_id = p_empresa_id and local_id = p_local_id and pedido_id = p_pedido_id
                   and estado in ('ENVIADA', 'EN_PREPARACION', 'PREPARADA')) then
    raise exception 'pedido_version_conflict';
  end if;

  perform set_config('app.abc_venta_rapida', txid_current()::text, true);

  for v_linea in
    select l.id, l.estado, l.version
      from public.pedido_lineas l
     where l.empresa_id = p_empresa_id and l.local_id = p_local_id and l.pedido_id = p_pedido_id
       and l.estado in ('ENVIADA', 'EN_PREPARACION', 'PREPARADA')
     order by l.id
  loop
    v_linea_version := v_linea.version;
    v_objetivos := case v_linea.estado
      when 'ENVIADA' then array['EN_PREPARACION', 'PREPARADA', 'SERVIDA']
      when 'EN_PREPARACION' then array['PREPARADA', 'SERVIDA']
      else array['SERVIDA']
    end;
    foreach v_objetivo in array v_objetivos loop
      v_r := private.abc_transicionar_linea_operativa(
        v_objetivo,
        p_operation_id || ':' || v_linea.id::text || ':' || v_objetivo,
        p_empresa_id, p_local_id, v_linea.id,
        v_linea_version, v_pedido_version,
        p_terminal_id, p_session_id, p_operating_day
      );
      v_linea_version := (v_r->>'linea_version')::bigint;
      v_pedido_version := (v_r->>'pedido_version')::bigint;
    end loop;
  end loop;

  select * into v_pedido
    from public.pedidos_tpv
   where empresa_id = p_empresa_id and local_id = p_local_id and id = p_pedido_id;

  return jsonb_build_object(
    'ok', true,
    'pedido_id', p_pedido_id,
    'pedido_estado', v_pedido.estado,
    'pedido_version', v_pedido.version,
    'lineas', coalesce((
      select jsonb_agg(jsonb_build_object('linea_id', l.id, 'estado', l.estado, 'linea_version', l.version) order by l.id)
        from public.pedido_lineas l
       where l.empresa_id = p_empresa_id and l.local_id = p_local_id and l.pedido_id = p_pedido_id
    ), '[]'::jsonb)
  );
end
$function$
;
