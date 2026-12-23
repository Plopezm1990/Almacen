-- INV-01 (auditoría de Inventario, 22/12/2026): la producción descuenta ingredientes y suma el
-- elaborado en el servidor, en una sola operación.
--
-- Antes, «Producir» solo cambiaba el stock en el equipo; al sincronizar volvían las cifras del
-- servidor (simulación S05: harina 100 y churros 0 otra vez).
--
--   · Nuevo tipo PRODUCCION en stock_operaciones y movimientos_stock (los tipos existentes no cambian).
--   · public.inv01_registrar_produccion(operación, empresa, local, consumos, elaborado, datos):
--     solo Propietario o Encargado con acceso al local; descuenta cada ingrediente (primero del
--     almacén, después del piso) y suma el elaborado al piso de venta. Si falta algún ingrediente:
--     stock_insuficiente y no cambia nada. Idempotente por identidad y contenido.
--   · public.inv01_anular_produccion(operación, producción, motivo): devuelve los ingredientes como
--     salieron y retira el elaborado (primero del piso, después del almacén), con REVERSO enlazado.
--     Si el elaborado ya se vendió: stock_insuficiente.
--   · Los locales con stock por espacios no están soportados todavía: stock_espacial_no_soportado.

do $$
begin
  if to_regclass('public.stock_operaciones') is null or to_regclass('public.movimientos_stock') is null
     or to_regclass('public.stock_ubicacion') is null or to_regclass('public.stock_espacio_activacion') is null then
    raise exception 'INV01_PREFLIGHT:falta_tabla';
  end if;
  if to_regprocedure('private.pm07_puede_gestionar_stock()') is null
     or to_regprocedure('private.la_tiene_local(text,text)') is null
     or to_regprocedure('private.pm07_validar_cantidad(numeric,boolean,smallint)') is null
     or to_regprocedure('private.pm08_validar_operation_id(text)') is null then
    raise exception 'INV01_PREFLIGHT:faltan_funciones';
  end if;
  if to_regprocedure('public.inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb)') is not null then
    raise exception 'INV01_PREFLIGHT:ya_aplicada';
  end if;
  if (select pg_get_constraintdef(c.oid) from pg_constraint c
       where c.conrelid = 'public.stock_operaciones'::regclass and c.conname = 'stock_operaciones_tipo_check') not like '%''SALIDA_MANUAL''%'
     or (select pg_get_constraintdef(c.oid) from pg_constraint c
       where c.conrelid = 'public.movimientos_stock'::regclass and c.conname = 'movimientos_stock_tipo_check') not like '%''SALIDA_MANUAL''%' then
    raise exception 'INV01_PREFLIGHT:tipos_distintos';
  end if;
end $$;

alter table public.stock_operaciones drop constraint stock_operaciones_tipo_check;
alter table public.stock_operaciones add constraint stock_operaciones_tipo_check check (tipo = any (array[
  'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION']));
alter table public.movimientos_stock drop constraint movimientos_stock_tipo_check;
alter table public.movimientos_stock add constraint movimientos_stock_tipo_check check (tipo = any (array[
  'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION']));

create function public.inv01_registrar_produccion(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_consumos jsonb,
  p_elaborado jsonb,
  p_datos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_op text;
  v_consumos jsonb;
  v_elaborado jsonb;
  v_datos jsonb := case when jsonb_typeof(p_datos) = 'object' then p_datos else '{}'::jsonb end;
  payload_norm jsonb;
  existente public.stock_operaciones%rowtype;
  s public.stock_ubicacion%rowtype;
  l record;
  quitar_almacen numeric;
  quitar_piso numeric;
  movimientos_json jsonb;
  saldos_json jsonb;
begin
  if auth.uid() is null or not coalesce(private.pm07_puede_gestionar_stock(), false) then
    raise exception 'produccion_no_autorizada' using errcode = '42501';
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

  if jsonb_typeof(p_elaborado) is distinct from 'object' or nullif(btrim(coalesce(p_elaborado->>'productoId', '')), '') is null
     or jsonb_typeof(p_elaborado->'cantidad') is distinct from 'number' or (p_elaborado->>'cantidad')::numeric <= 0 then
    raise exception 'cantidad_invalida' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_consumos, '[]'::jsonb)) is distinct from 'array' then
    raise exception 'consumos_invalidos' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_consumos, '[]'::jsonb)) x
              where jsonb_typeof(x) is distinct from 'object' or nullif(btrim(coalesce(x->>'productoId', '')), '') is null
                 or jsonb_typeof(x->'cantidad') is distinct from 'number' or (x->>'cantidad')::numeric <= 0) then
    raise exception 'cantidad_invalida' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('productoId', x->>'productoId', 'cantidad', (x->>'cantidad')::numeric)
           order by x->>'productoId'), '[]'::jsonb)
    into v_consumos from jsonb_array_elements(coalesce(p_consumos, '[]'::jsonb)) x;
  v_elaborado := jsonb_build_object('productoId', p_elaborado->>'productoId', 'cantidad', (p_elaborado->>'cantidad')::numeric);
  if (select count(*) <> count(distinct x->>'productoId') from jsonb_array_elements(v_consumos) x)
     or exists (select 1 from jsonb_array_elements(v_consumos) x where x->>'productoId' = v_elaborado->>'productoId') then
    raise exception 'producto_repetido' using errcode = '22023';
  end if;

  payload_norm := jsonb_build_object('modo', 'PRODUCCION', 'consumos', v_consumos, 'elaborado', v_elaborado, 'datos', v_datos);
  select * into existente from public.stock_operaciones where operation_id = v_op;
  if found then
    if existente.tipo = 'PRODUCCION' and existente.empresa_id = p_empresa_id and existente.local_id = p_local_id
       and existente.payload = payload_norm then
      select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb) into movimientos_json
        from public.movimientos_stock x where x.operation_id = v_op;
      return jsonb_build_object('ok', true, 'replayed', true, 'operationId', v_op, 'movimientos', movimientos_json);
    end if;
    raise exception 'operation_id_conflict' using errcode = '23505';
  end if;

  -- Bloquear todos los productos en orden estable y validar antes de tocar nada.
  for l in
    select x->>'productoId' as producto_id, (x->>'cantidad')::numeric as cantidad, 'consumo' as rol from jsonb_array_elements(v_consumos) x
    union all
    select v_elaborado->>'productoId', (v_elaborado->>'cantidad')::numeric, 'elaborado'
    order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s', p_empresa_id, p_local_id, l.producto_id), 0));
    select * into s from public.stock_ubicacion
     where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = l.producto_id for update;
    if not found then raise exception 'stock_no_configurado:%', l.producto_id; end if;
    if not s.local_operable then raise exception 'local_inactivo'; end if;
    perform private.pm07_validar_cantidad(l.cantidad, s.fraccionable, s.precision_cantidad);
    if l.rol = 'consumo' and round(s.almacen + s.piso, 6) < l.cantidad then
      raise exception 'stock_insuficiente:%', l.producto_id using errcode = '22023',
        hint = 'No hay bastante stock de este ingrediente para la producción.';
    end if;
  end loop;

  insert into public.stock_operaciones(operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id)
  values (v_op, 'PRODUCCION', p_empresa_id, p_local_id, '__PRODUCCION__', payload_norm, auth.uid());

  for l in select x->>'productoId' as producto_id, (x->>'cantidad')::numeric as cantidad from jsonb_array_elements(v_consumos) x order by 1 loop
    select * into s from public.stock_ubicacion
     where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = l.producto_id for update;
    quitar_almacen := least(s.almacen, l.cantidad);
    quitar_piso := l.cantidad - quitar_almacen;
    update public.stock_ubicacion set almacen = almacen - quitar_almacen, piso = piso - quitar_piso, updated_at = now()
     where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = l.producto_id;
    insert into public.movimientos_stock(operation_id, tipo, empresa_id, local_id, producto_id,
      delta_almacen, delta_piso, delta_total, cantidad, datos, actor_user_id)
    values (v_op, 'PRODUCCION', p_empresa_id, p_local_id, l.producto_id,
      -quitar_almacen, -quitar_piso, -l.cantidad, l.cantidad, v_datos || jsonb_build_object('rol', 'consumo'), auth.uid());
  end loop;

  update public.stock_ubicacion set piso = piso + (v_elaborado->>'cantidad')::numeric, updated_at = now()
   where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_elaborado->>'productoId';
  insert into public.movimientos_stock(operation_id, tipo, empresa_id, local_id, producto_id,
    delta_almacen, delta_piso, delta_total, cantidad, datos, actor_user_id)
  values (v_op, 'PRODUCCION', p_empresa_id, p_local_id, v_elaborado->>'productoId',
    0, (v_elaborado->>'cantidad')::numeric, (v_elaborado->>'cantidad')::numeric, (v_elaborado->>'cantidad')::numeric,
    v_datos || jsonb_build_object('rol', 'elaborado'), auth.uid());

  select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb) into movimientos_json
    from public.movimientos_stock x where x.operation_id = v_op;
  select coalesce(jsonb_agg(jsonb_build_object('productoId', s2.producto_id, 'almacen', s2.almacen, 'piso', s2.piso,
           'total', round(s2.almacen + s2.piso, 6)) order by s2.producto_id), '[]'::jsonb) into saldos_json
    from public.stock_ubicacion s2
   where s2.empresa_id = p_empresa_id and s2.local_id = p_local_id
     and s2.producto_id in (select x.producto_id from public.movimientos_stock x where x.operation_id = v_op);
  return jsonb_build_object('ok', true, 'replayed', false, 'operationId', v_op, 'movimientos', movimientos_json, 'saldos', saldos_json);
end;
$$;

create function public.inv01_anular_produccion(
  p_operation_id text,
  p_produccion_operation_id text,
  p_motivo text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_op text;
  v_prod text := nullif(btrim(coalesce(p_produccion_operation_id, '')), '');
  v_motivo text := btrim(coalesce(p_motivo, ''));
  original public.stock_operaciones%rowtype;
  existente public.stock_operaciones%rowtype;
  s public.stock_ubicacion%rowtype;
  m record;
  payload_norm jsonb;
  quitar_piso numeric;
  quitar_almacen numeric;
  movimientos_json jsonb;
begin
  if auth.uid() is null or not coalesce(private.pm07_puede_gestionar_stock(), false) then
    raise exception 'produccion_no_autorizada' using errcode = '42501';
  end if;
  v_op := private.pm08_validar_operation_id(p_operation_id);
  if v_prod is null or v_prod = v_op then raise exception 'operation_id_requerido' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('inv01-anular:' || v_prod, 0));
  perform pg_advisory_xact_lock(hashtextextended(v_op, 0));

  select * into original from public.stock_operaciones where operation_id = v_prod and tipo = 'PRODUCCION' for update;
  if not found then raise exception 'produccion_no_encontrada' using errcode = 'P0002'; end if;
  if not coalesce(private.la_tiene_local(original.empresa_id, original.local_id), false) then
    raise exception 'contexto_no_autorizado' using errcode = '42501';
  end if;

  payload_norm := jsonb_build_object('modo', 'REVERSO_PRODUCCION', 'produccionOperationId', v_prod, 'motivo', v_motivo);
  select * into existente from public.stock_operaciones where operation_id = v_op;
  if found then
    if existente.tipo = 'REVERSO' and existente.payload = payload_norm then
      select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb) into movimientos_json
        from public.movimientos_stock x where x.operation_id = v_op;
      return jsonb_build_object('ok', true, 'replayed', true, 'operationId', v_op, 'movimientos', movimientos_json);
    end if;
    raise exception 'operation_id_conflict' using errcode = '23505';
  end if;
  if exists (select 1 from public.stock_operaciones where tipo = 'REVERSO' and ref_operation_id = v_prod) then
    raise exception 'produccion_ya_anulada' using errcode = '23505';
  end if;

  for m in
    select x.producto_id, sum(x.delta_total) filter (where x.delta_total > 0) as entra
      from public.movimientos_stock x where x.operation_id = v_prod and x.tipo = 'PRODUCCION'
     group by x.producto_id order by x.producto_id
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s', original.empresa_id, original.local_id, m.producto_id), 0));
    select * into s from public.stock_ubicacion
     where empresa_id = original.empresa_id and local_id = original.local_id and producto_id = m.producto_id for update;
    if not found then raise exception 'stock_no_configurado:%', m.producto_id; end if;
    if not s.local_operable then raise exception 'local_inactivo'; end if;
    if m.entra is not null and round(s.almacen + s.piso, 6) < m.entra then
      raise exception 'stock_insuficiente:%', m.producto_id using errcode = '22023',
        hint = 'Parte de lo producido ya se ha vendido o usado. Ajusta el stock con un conteo.';
    end if;
  end loop;

  insert into public.stock_operaciones(operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id, ref_operation_id)
  values (v_op, 'REVERSO', original.empresa_id, original.local_id, '__PRODUCCION__', payload_norm, auth.uid(), v_prod);

  for m in select x.* from public.movimientos_stock x where x.operation_id = v_prod and x.tipo = 'PRODUCCION' order by x.id loop
    select * into s from public.stock_ubicacion
     where empresa_id = m.empresa_id and local_id = m.local_id and producto_id = m.producto_id for update;
    if m.delta_total < 0 then
      -- Ingrediente: vuelve como salió.
      quitar_almacen := m.delta_almacen;
      quitar_piso := m.delta_piso;
    else
      -- Elaborado: se retira primero del piso y después del almacén.
      quitar_piso := least(s.piso, m.delta_total);
      quitar_almacen := m.delta_total - quitar_piso;
    end if;
    update public.stock_ubicacion set almacen = almacen - quitar_almacen, piso = piso - quitar_piso, updated_at = now()
     where empresa_id = m.empresa_id and local_id = m.local_id and producto_id = m.producto_id;
    insert into public.movimientos_stock(operation_id, tipo, empresa_id, local_id, producto_id,
      delta_almacen, delta_piso, delta_total, cantidad, movimiento_original_id, datos, actor_user_id)
    values (v_op, 'REVERSO', m.empresa_id, m.local_id, m.producto_id,
      -quitar_almacen, -quitar_piso, -m.delta_total, m.cantidad, m.id,
      coalesce(m.datos, '{}'::jsonb) || jsonb_build_object('motivo', v_motivo, 'anulaProduccionId', v_prod), auth.uid());
  end loop;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb) into movimientos_json
    from public.movimientos_stock x where x.operation_id = v_op;
  return jsonb_build_object('ok', true, 'replayed', false, 'operationId', v_op, 'movimientos', movimientos_json);
end;
$$;

revoke all on function public.inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb) from public, anon;
grant execute on function public.inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb) to authenticated;
revoke all on function public.inv01_anular_produccion(text,text,text) from public, anon;
grant execute on function public.inv01_anular_produccion(text,text,text) to authenticated;
