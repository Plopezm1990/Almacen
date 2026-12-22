-- INV-03 (auditoría de Inventario, 22/12/2026): anular la entrada de un albarán en el servidor.
--
-- Antes, «Anular entrada» y «Eliminar» de un albarán confirmado solo restaban stock en el equipo;
-- al sincronizar volvía la cifra del servidor (simulación S11 y S14).
--
-- public.inv03_revertir_recepcion_stock(operación, recepción, motivo)
--   · Solo Propietario o Encargado con acceso al local de la recepción.
--   · Revierte una recepción hecha con registrar_entrada_stock (modo RECEPCION). Las recepciones por
--     espacios (RECEPCION_ESPACIO) se revierten con revertir_operacion_stock_espacio.
--   · Por cada movimiento original resta lo que entró, primero del almacén y después del piso, y
--     deja un REVERSO enlazado (movimiento_original_id). Si parte ya se consumió: stock_insuficiente.
--   · Idempotente: misma identidad y motivo devuelve lo hecho; otra identidad, «ya revertida».
-- No cambia ninguna función existente.

do $$
begin
  if to_regclass('public.stock_operaciones') is null or to_regclass('public.movimientos_stock') is null
     or to_regclass('public.stock_ubicacion') is null then
    raise exception 'INV03_PREFLIGHT:falta_tabla';
  end if;
  if to_regprocedure('private.pm07_puede_gestionar_stock()') is null
     or to_regprocedure('private.la_tiene_local(text,text)') is null then
    raise exception 'INV03_PREFLIGHT:faltan_funciones';
  end if;
  if to_regprocedure('public.inv03_revertir_recepcion_stock(text,text,text)') is not null then
    raise exception 'INV03_PREFLIGHT:ya_aplicada';
  end if;
end $$;

create function public.inv03_revertir_recepcion_stock(
  p_operation_id text,
  p_recepcion_operation_id text,
  p_motivo text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_op text := nullif(btrim(coalesce(p_operation_id, '')), '');
  v_rec text := nullif(btrim(coalesce(p_recepcion_operation_id, '')), '');
  v_motivo text := btrim(coalesce(p_motivo, ''));
  original public.stock_operaciones%rowtype;
  existente public.stock_operaciones%rowtype;
  s public.stock_ubicacion%rowtype;
  m record;
  payload_norm jsonb;
  quitar_almacen numeric;
  quitar_piso numeric;
  movimientos_json jsonb;
  saldos_json jsonb;
begin
  if auth.uid() is null or not coalesce(private.pm07_puede_gestionar_stock(), false) then
    raise exception 'reverso_no_autorizado' using errcode = '42501';
  end if;
  if v_op is null or v_rec is null or v_op = v_rec then
    raise exception 'operation_id_requerido' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('inv03:' || v_rec, 0));
  perform pg_advisory_xact_lock(hashtextextended(v_op, 0));

  select * into original from public.stock_operaciones where operation_id = v_rec and tipo = 'RECEPCION' for update;
  if not found then
    raise exception 'recepcion_no_encontrada' using errcode = 'P0002';
  end if;
  if not coalesce(private.la_tiene_local(original.empresa_id, original.local_id), false) then
    raise exception 'contexto_no_autorizado' using errcode = '42501';
  end if;
  if coalesce(original.payload->>'modo', '') <> 'RECEPCION' then
    raise exception 'recepcion_por_espacios' using errcode = '22023',
      hint = 'Esta recepción se hizo por espacios: se revierte con revertir_operacion_stock_espacio.';
  end if;

  payload_norm := jsonb_build_object('modo', 'REVERSO_RECEPCION', 'recepcionOperationId', v_rec, 'motivo', v_motivo);
  select * into existente from public.stock_operaciones where operation_id = v_op;
  if found then
    if existente.tipo = 'REVERSO' and existente.payload = payload_norm then
      select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb) into movimientos_json
        from public.movimientos_stock x where x.operation_id = v_op;
      return jsonb_build_object('ok', true, 'replayed', true, 'movimientos', movimientos_json);
    end if;
    raise exception 'operation_id_conflict' using errcode = '23505';
  end if;
  if exists (select 1 from public.stock_operaciones where tipo = 'REVERSO' and ref_operation_id = v_rec) then
    raise exception 'recepcion_ya_revertida' using errcode = '23505';
  end if;

  -- Bloquear en orden estable y comprobar que lo recibido sigue en stock antes de tocar nada.
  for m in
    select x.producto_id, sum(x.cantidad) as cantidad
      from public.movimientos_stock x
     where x.operation_id = v_rec and x.tipo = 'RECEPCION'
     group by x.producto_id
     order by x.producto_id
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s', original.empresa_id, original.local_id, m.producto_id), 0));
    select * into s from public.stock_ubicacion
     where empresa_id = original.empresa_id and local_id = original.local_id and producto_id = m.producto_id
     for update;
    if not found then raise exception 'stock_no_configurado:%', m.producto_id; end if;
    if not s.local_operable then raise exception 'local_inactivo'; end if;
    if round(s.almacen + s.piso, 6) < m.cantidad then
      raise exception 'stock_insuficiente:%', m.producto_id using errcode = '22023',
        hint = 'Parte de lo recibido ya se ha vendido o usado. Ajusta el stock con un conteo.';
    end if;
  end loop;

  insert into public.stock_operaciones(operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id, ref_operation_id)
  values (v_op, 'REVERSO', original.empresa_id, original.local_id, '__RECEPCION__', payload_norm, auth.uid(), v_rec);

  for m in
    select x.* from public.movimientos_stock x
     where x.operation_id = v_rec and x.tipo = 'RECEPCION'
     order by x.id
  loop
    select * into s from public.stock_ubicacion
     where empresa_id = m.empresa_id and local_id = m.local_id and producto_id = m.producto_id
     for update;
    quitar_almacen := least(s.almacen, m.cantidad);
    quitar_piso := m.cantidad - quitar_almacen;
    update public.stock_ubicacion
       set almacen = almacen - quitar_almacen, piso = piso - quitar_piso, updated_at = now()
     where empresa_id = m.empresa_id and local_id = m.local_id and producto_id = m.producto_id;
    insert into public.movimientos_stock(operation_id, tipo, empresa_id, local_id, producto_id,
      delta_almacen, delta_piso, delta_total, cantidad, movimiento_original_id, datos, actor_user_id)
    values (v_op, 'REVERSO', m.empresa_id, m.local_id, m.producto_id,
      -quitar_almacen, -quitar_piso, -m.cantidad, m.cantidad, m.id,
      coalesce(m.datos, '{}'::jsonb) || jsonb_build_object('motivo', v_motivo, 'anulaRecepcionId', v_rec),
      auth.uid());
  end loop;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb) into movimientos_json
    from public.movimientos_stock x where x.operation_id = v_op;
  select coalesce(jsonb_agg(jsonb_build_object('productoId', s2.producto_id, 'almacen', s2.almacen, 'piso', s2.piso,
           'total', round(s2.almacen + s2.piso, 6)) order by s2.producto_id), '[]'::jsonb) into saldos_json
    from public.stock_ubicacion s2
   where s2.empresa_id = original.empresa_id and s2.local_id = original.local_id
     and s2.producto_id in (select x.producto_id from public.movimientos_stock x where x.operation_id = v_rec);
  return jsonb_build_object('ok', true, 'replayed', false, 'movimientos', movimientos_json, 'saldos', saldos_json);
end;
$$;

revoke all on function public.inv03_revertir_recepcion_stock(text,text,text) from public, anon;
grant execute on function public.inv03_revertir_recepcion_stock(text,text,text) to authenticated;
