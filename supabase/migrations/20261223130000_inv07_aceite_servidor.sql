-- INV-07 (auditoría de Inventario, 22/12/2026): el cambio y el relleno de aceite de las freidoras
-- descuentan el stock en el servidor.
--
-- Antes, el registro de aceite solo cambiaba el stock en el equipo; al recargar volvía la cifra del
-- servidor (simulación S08: de 5 a 6 garrafas). El aceite nunca bajaba y no avisaba de reponer.
--
--   · Nuevo tipo CONSUMO_INTERNO en stock_operaciones y movimientos_stock (los demás no cambian).
--   · public.inv07_registrar_consumo_aceite(operación, empresa, local, producto, cantidad, datos):
--     Propietario, Encargado o Churrero/a con acceso al local. Descuenta el aceite, primero del
--     almacén y después del piso. Si no hay bastante: stock_insuficiente y no cambia nada.
--     Idempotente por identidad y contenido.
--   · public.inv07_anular_consumo_aceite(operación, consumo, motivo): al eliminar el registro de
--     aceite devuelve lo descontado tal como salió, con un REVERSO enlazado. Una sola vez.
--   · Los locales con stock por espacios no están soportados todavía: stock_espacial_no_soportado.
--   · Marcha atrás: supabase/production-migrations/inventario-fase2/R07_deshacer_inv07_aceite_servidor.sql

do $$
begin
  if to_regclass('public.stock_operaciones') is null or to_regclass('public.movimientos_stock') is null
     or to_regclass('public.stock_ubicacion') is null or to_regclass('public.stock_espacio_activacion') is null then
    raise exception 'INV07_PREFLIGHT:falta_tabla';
  end if;
  if to_regprocedure('private.pm07_puede_gestionar_stock()') is null
     or to_regprocedure('private.la_tiene_local(text,text)') is null
     or to_regprocedure('private.la_rol()') is null
     or to_regprocedure('private.la_usuario_activo()') is null
     or to_regprocedure('private.plataforma_debe_cambiar_password(uuid)') is null
     or to_regprocedure('private.pm07_validar_cantidad(numeric,boolean,smallint)') is null
     or to_regprocedure('private.pm08_validar_operation_id(text)') is null then
    raise exception 'INV07_PREFLIGHT:faltan_funciones';
  end if;
  if to_regprocedure('public.inv07_registrar_consumo_aceite(text,text,text,text,numeric,jsonb)') is not null then
    raise exception 'INV07_PREFLIGHT:ya_aplicada';
  end if;
  if (select pg_get_constraintdef(c.oid) from pg_constraint c
       where c.conrelid = 'public.stock_operaciones'::regclass and c.conname = 'stock_operaciones_tipo_check') not like '%''SALDO_INICIAL''%'
     or (select pg_get_constraintdef(c.oid) from pg_constraint c
       where c.conrelid = 'public.movimientos_stock'::regclass and c.conname = 'movimientos_stock_tipo_check') not like '%''SALDO_INICIAL''%' then
    raise exception 'INV07_PREFLIGHT:tipos_distintos';
  end if;
end $$;

alter table public.stock_operaciones drop constraint stock_operaciones_tipo_check;
alter table public.stock_operaciones add constraint stock_operaciones_tipo_check check (tipo = any (array[
  'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL',
  'CONSUMO_INTERNO']));
alter table public.movimientos_stock drop constraint movimientos_stock_tipo_check;
alter table public.movimientos_stock add constraint movimientos_stock_tipo_check check (tipo = any (array[
  'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL',
  'CONSUMO_INTERNO']));

create function private.inv07_puede_registrar_aceite() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.pm07_puede_gestionar_stock(), false)
      or (coalesce(private.la_usuario_activo(), false)
          and not coalesce(private.plataforma_debe_cambiar_password(auth.uid()), false)
          and coalesce(private.la_rol(), '') = 'Churrero/a');
$$;
revoke all on function private.inv07_puede_registrar_aceite() from public, anon;
grant execute on function private.inv07_puede_registrar_aceite() to authenticated;

create function public.inv07_registrar_consumo_aceite(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_cantidad numeric,
  p_datos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_op text;
  v_producto text := nullif(btrim(coalesce(p_producto_id, '')), '');
  v_datos jsonb := (case when jsonb_typeof(p_datos) = 'object' then p_datos else '{}'::jsonb end) || jsonb_build_object('origen', 'ACEITE');
  payload_norm jsonb;
  existente public.stock_operaciones%rowtype;
  s public.stock_ubicacion%rowtype;
  quitar_almacen numeric;
  quitar_piso numeric;
  movimientos_json jsonb;
begin
  if auth.uid() is null or not coalesce(private.inv07_puede_registrar_aceite(), false) then
    raise exception 'aceite_no_autorizado' using errcode = '42501';
  end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id) = 'todos'
     or not coalesce(private.la_tiene_local(p_empresa_id, p_local_id), false) then
    raise exception 'contexto_no_autorizado' using errcode = '42501';
  end if;
  if exists (select 1 from public.stock_espacio_activacion a
              where a.empresa_id = p_empresa_id and a.local_id = p_local_id and a.estado in ('ACTIVO','PAUSADO')) then
    raise exception 'stock_espacial_no_soportado' using errcode = '22023';
  end if;
  v_op := private.pm08_validar_operation_id(p_operation_id);
  perform pg_advisory_xact_lock(hashtextextended(v_op, 0));
  if v_producto is null or p_cantidad is null or p_cantidad <= 0 then
    raise exception 'cantidad_invalida' using errcode = '22023';
  end if;

  payload_norm := jsonb_build_object('modo', 'ACEITE', 'productoId', v_producto, 'cantidad', p_cantidad, 'datos', v_datos);
  select * into existente from public.stock_operaciones where operation_id = v_op;
  if found then
    if existente.tipo = 'CONSUMO_INTERNO' and existente.empresa_id = p_empresa_id and existente.local_id = p_local_id
       and existente.payload = payload_norm then
      select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb) into movimientos_json
        from public.movimientos_stock x where x.operation_id = v_op;
      return jsonb_build_object('ok', true, 'replayed', true, 'operationId', v_op, 'movimientos', movimientos_json);
    end if;
    raise exception 'operation_id_conflict' using errcode = '23505';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s', p_empresa_id, p_local_id, v_producto), 0));
  select * into s from public.stock_ubicacion
   where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_producto for update;
  if not found then raise exception 'stock_no_configurado:%', v_producto; end if;
  if not s.local_operable then raise exception 'local_inactivo'; end if;
  perform private.pm07_validar_cantidad(p_cantidad, s.fraccionable, s.precision_cantidad);
  if round(s.almacen + s.piso, 6) < p_cantidad then
    raise exception 'stock_insuficiente:%', v_producto using errcode = '22023',
      hint = 'No hay bastante aceite en el stock. Registra la entrada del aceite o haz un recuento.';
  end if;

  insert into public.stock_operaciones(operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id)
  values (v_op, 'CONSUMO_INTERNO', p_empresa_id, p_local_id, v_producto, payload_norm, auth.uid());

  quitar_almacen := least(s.almacen, p_cantidad);
  quitar_piso := p_cantidad - quitar_almacen;
  update public.stock_ubicacion set almacen = almacen - quitar_almacen, piso = piso - quitar_piso, updated_at = now()
   where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_producto;
  insert into public.movimientos_stock(operation_id, tipo, empresa_id, local_id, producto_id,
    delta_almacen, delta_piso, delta_total, cantidad, datos, actor_user_id)
  values (v_op, 'CONSUMO_INTERNO', p_empresa_id, p_local_id, v_producto,
    -quitar_almacen, -quitar_piso, -p_cantidad, p_cantidad, v_datos, auth.uid());

  select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb) into movimientos_json
    from public.movimientos_stock x where x.operation_id = v_op;
  return jsonb_build_object('ok', true, 'replayed', false, 'operationId', v_op, 'movimientos', movimientos_json,
    'saldo', (select jsonb_build_object('productoId', s2.producto_id, 'almacen', trim_scale(s2.almacen), 'piso', trim_scale(s2.piso),
                                        'total', trim_scale(round(s2.almacen + s2.piso, 6)))
                from public.stock_ubicacion s2
               where s2.empresa_id = p_empresa_id and s2.local_id = p_local_id and s2.producto_id = v_producto));
end;
$$;

create function public.inv07_anular_consumo_aceite(
  p_operation_id text,
  p_consumo_operation_id text,
  p_motivo text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_op text;
  v_consumo text := nullif(btrim(coalesce(p_consumo_operation_id, '')), '');
  v_motivo text := btrim(coalesce(p_motivo, ''));
  original public.stock_operaciones%rowtype;
  existente public.stock_operaciones%rowtype;
  s public.stock_ubicacion%rowtype;
  m record;
  payload_norm jsonb;
  movimientos_json jsonb;
begin
  if auth.uid() is null or not coalesce(private.inv07_puede_registrar_aceite(), false) then
    raise exception 'aceite_no_autorizado' using errcode = '42501';
  end if;
  v_op := private.pm08_validar_operation_id(p_operation_id);
  if v_consumo is null or v_consumo = v_op then raise exception 'operation_id_requerido' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('inv07-anular:' || v_consumo, 0));
  perform pg_advisory_xact_lock(hashtextextended(v_op, 0));

  select * into original from public.stock_operaciones where operation_id = v_consumo and tipo = 'CONSUMO_INTERNO' for update;
  if not found then raise exception 'consumo_no_encontrado' using errcode = 'P0002'; end if;
  if not coalesce(private.la_tiene_local(original.empresa_id, original.local_id), false) then
    raise exception 'contexto_no_autorizado' using errcode = '42501';
  end if;

  payload_norm := jsonb_build_object('modo', 'REVERSO_ACEITE', 'consumoOperationId', v_consumo, 'motivo', v_motivo);
  select * into existente from public.stock_operaciones where operation_id = v_op;
  if found then
    if existente.tipo = 'REVERSO' and existente.payload = payload_norm then
      select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb) into movimientos_json
        from public.movimientos_stock x where x.operation_id = v_op;
      return jsonb_build_object('ok', true, 'replayed', true, 'operationId', v_op, 'movimientos', movimientos_json);
    end if;
    raise exception 'operation_id_conflict' using errcode = '23505';
  end if;
  if exists (select 1 from public.stock_operaciones where tipo = 'REVERSO' and ref_operation_id = v_consumo) then
    raise exception 'consumo_ya_anulado' using errcode = '23505';
  end if;

  insert into public.stock_operaciones(operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id, ref_operation_id)
  values (v_op, 'REVERSO', original.empresa_id, original.local_id, original.producto_id, payload_norm, auth.uid(), v_consumo);

  for m in select x.* from public.movimientos_stock x where x.operation_id = v_consumo and x.tipo = 'CONSUMO_INTERNO' order by x.id loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s', m.empresa_id, m.local_id, m.producto_id), 0));
    select * into s from public.stock_ubicacion
     where empresa_id = m.empresa_id and local_id = m.local_id and producto_id = m.producto_id for update;
    if not found then raise exception 'stock_no_configurado:%', m.producto_id; end if;
    -- El aceite vuelve tal como salió.
    update public.stock_ubicacion set almacen = almacen - m.delta_almacen, piso = piso - m.delta_piso, updated_at = now()
     where empresa_id = m.empresa_id and local_id = m.local_id and producto_id = m.producto_id;
    insert into public.movimientos_stock(operation_id, tipo, empresa_id, local_id, producto_id,
      delta_almacen, delta_piso, delta_total, cantidad, movimiento_original_id, datos, actor_user_id)
    values (v_op, 'REVERSO', m.empresa_id, m.local_id, m.producto_id,
      -m.delta_almacen, -m.delta_piso, -m.delta_total, m.cantidad, m.id,
      coalesce(m.datos, '{}'::jsonb) || jsonb_build_object('motivo', v_motivo, 'anulaConsumoId', v_consumo), auth.uid());
  end loop;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb) into movimientos_json
    from public.movimientos_stock x where x.operation_id = v_op;
  return jsonb_build_object('ok', true, 'replayed', false, 'operationId', v_op, 'movimientos', movimientos_json);
end;
$$;

revoke all on function public.inv07_registrar_consumo_aceite(text,text,text,text,numeric,jsonb) from public, anon;
grant execute on function public.inv07_registrar_consumo_aceite(text,text,text,text,numeric,jsonb) to authenticated;
revoke all on function public.inv07_anular_consumo_aceite(text,text,text) from public, anon;
grant execute on function public.inv07_anular_consumo_aceite(text,text,text) to authenticated;
