-- INV-13 (fase 4 del inventario, entrega 4, paso 4): con el paso 3, una venta con receta baja los
-- ingredientes pero el plato no deja ningún movimiento de venta. La pantalla saca de esos movimientos el
-- importe de los tickets, de «Resultados», del panel y del desglose de la caja: esas ventas no se verían.
--
--   · private.inv13_consumir_receta_linea: además de los ingredientes, el plato deja un movimiento VENTA
--     con los mismos datos que cualquier venta del TPV (línea, pedido, precio, IVA, importe) más
--     «conReceta». No mueve su stock (todo a cero). Va dentro de la operación de consumo, así que las
--     devoluciones antiguas, que buscan una operación VENTA, siguen respondiendo «venta no encontrada».
--   · private.inv13_revertir_receta_linea: anular antes de preparar devuelve los ingredientes, como en el
--     paso 3, y deja un REVERSO del plato ligado a su venta, también sin stock.
--   · private.inv13_merma_receta_linea: cancelar después de preparar apunta como merma solo los
--     ingredientes. El informe de mermas valora cada movimiento: con el plato contaría dos veces.
--   · Las ventas hechas con el paso 3 (sin venta del plato) se anulan y se merman igual que antes.
--   · No cambia nada más: ni las funciones de venta del TPV, ni la tabla de faltantes, ni los permisos.
--   · Marcha atrás: supabase/production-migrations/inventario-fase4/R13c_deshacer_inv13c_recetas_venta_importe.sql

do $$
declare
  v_esperadas text[] := array[
    ['private.inv13_consumir_receta_linea(public.pedido_lineas,text,text,jsonb)', '965fb062cf039f6b0e04461bde68551e'],
    ['private.inv13_revertir_receta_linea(public.pedido_lineas,text,text)', 'c4c8ae8da67faecc5826406c1997624a'],
    ['private.inv13_merma_receta_linea(public.pedido_lineas,text,text)', 'c15530bb9fbc6815126bccd710d88a4a']
  ];
  v_huella text;
  i integer;
begin
  if (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('private.inv13_consumir_receta_linea(public.pedido_lineas,text,text,jsonb)'))
     = '40b78ca27f41fe8fb70e6ba372cc2f16' then
    raise exception 'INV13C_PREFLIGHT:ya_aplicada';
  end if;
  if to_regclass('public.inv13_faltantes') is null
     or to_regprocedure('private.inv13_consumir_receta_linea(public.pedido_lineas,text,text,jsonb)') is null
     or to_regprocedure('private.inv13_revertir_receta_linea(public.pedido_lineas,text,text)') is null
     or to_regprocedure('private.inv13_merma_receta_linea(public.pedido_lineas,text,text)') is null then
    raise exception 'INV13C_PREFLIGHT:falta_paso3';
  end if;
  -- Las funciones que se cambian tienen que ser exactamente las del paso 3 (QA, 24/12/2026).
  for i in 1 .. array_length(v_esperadas, 1) loop
    select md5(p.prosrc) into v_huella from pg_proc p where p.oid = to_regprocedure(v_esperadas[i][1]);
    if v_huella is distinct from v_esperadas[i][2] then
      raise exception 'INV13C_PREFLIGHT:funcion_distinta:%', v_esperadas[i][1];
    end if;
  end loop;
end $$;

create or replace function private.inv13_consumir_receta_linea(
  p_linea public.pedido_lineas,
  p_modalidad text,
  p_motivo text,
  p_receta jsonb
) returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_op text := 'abc.stock.consume.' || p_linea.id::text;
  v_actor uuid := auth.uid();
  v_row public.abc_stock_lineas%rowtype;
  v_found boolean;
  v_rendimiento numeric := (p_receta->>'rendimiento')::numeric;
  v_c record;
  v_s public.stock_ubicacion%rowtype;
  v_hay_stock boolean;
  v_decimales integer;
  v_exacto numeric;
  v_necesario numeric;
  v_piso numeric;
  v_almacen numeric;
  v_causa text;
  v_consumo jsonb := '[]'::jsonb;
  v_x jsonb;
  v_iva numeric := coalesce((p_linea.snapshot_comercial->>'impuesto_pct')::numeric,
    case when coalesce(p_linea.base, 0) <> 0 then (coalesce(p_linea.impuestos, 0) / p_linea.base) * 100 else 0 end, 0);
begin
  select * into v_row from public.abc_stock_lineas
   where empresa_id = p_linea.empresa_id and local_id = p_linea.local_id and linea_id = p_linea.id
   for update;
  v_found := found;
  if v_found and v_row.estado in ('CONSUMIDA','MERMA','REVERTIDA','CANCELADA') then return; end if;
  if v_actor is null then raise exception 'stock_no_autorizado'; end if;
  v_op := private.pm09_bloquear_operation_id_stock(v_op);
  if exists (select 1 from public.stock_operaciones where operation_id = v_op) then
    raise exception 'operation_id_conflict';
  end if;

  -- Cada ingrediente, en orden de producto y con la misma clave que el resto del stock: dos ventas a la
  -- vez esperan una a otra y no se cruzan.
  for v_c in
    select e.value->>'productoId' as producto_id, (e.value->>'cantidad')::numeric as cantidad, e.ordinality as orden
      from jsonb_array_elements(p_receta->'componentes') with ordinality as e
     order by e.value->>'productoId'
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s', p_linea.empresa_id, p_linea.local_id, v_c.producto_id), 0));
    select * into v_s from public.stock_ubicacion
     where empresa_id = p_linea.empresa_id and local_id = p_linea.local_id and producto_id = v_c.producto_id
     for update;
    v_hay_stock := found;
    v_exacto := p_linea.cantidad * v_c.cantidad / v_rendimiento;
    v_decimales := case when not v_hay_stock then 6
                        when v_s.fraccionable then greatest(0, least(6, v_s.precision_cantidad))
                        else 0 end;
    v_necesario := round(private.inv13_redondear_arriba(v_exacto, v_decimales), 6);
    v_piso := 0;
    v_almacen := 0;
    v_causa := null;
    if not v_hay_stock then
      v_causa := 'SIN_CONFIGURAR';
    elsif not v_s.local_operable then
      v_causa := 'NO_OPERABLE';
    else
      v_piso := least(v_s.piso, v_necesario);
      v_almacen := least(v_s.almacen, v_necesario - v_piso);
      if v_piso + v_almacen > 0 then
        update public.stock_ubicacion
           set piso = piso - v_piso, almacen = almacen - v_almacen, updated_at = now()
         where empresa_id = p_linea.empresa_id and local_id = p_linea.local_id and producto_id = v_c.producto_id;
      end if;
      if v_piso + v_almacen < v_necesario then v_causa := 'SIN_STOCK'; end if;
    end if;
    v_consumo := v_consumo || jsonb_build_array(jsonb_build_object(
      'productoId', v_c.producto_id,
      'orden', v_c.orden,
      'necesarioExacto', trim_scale(round(v_exacto, 6)),
      'necesario', trim_scale(v_necesario),
      'tomado', trim_scale(v_piso + v_almacen),
      'tomadoPiso', trim_scale(v_piso),
      'tomadoAlmacen', trim_scale(v_almacen),
      'faltante', trim_scale(v_necesario - v_piso - v_almacen),
      'causa', v_causa));
  end loop;

  insert into public.stock_operaciones (operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id)
  values (v_op, 'CONSUMO_INTERNO', p_linea.empresa_id, p_linea.local_id, p_linea.producto_id,
    jsonb_build_object(
      'origen', 'INV13_RECETA',
      'linea_id', p_linea.id,
      'pedido_id', p_linea.pedido_id,
      'platoId', p_linea.producto_id,
      'cantidad', trim_scale(p_linea.cantidad),
      'modalidad', upper(p_modalidad),
      'motivo', p_motivo,
      'fechaOperacion', p_linea.created_operating_day,
      'receta', jsonb_build_object(
        'version', (p_receta->>'version')::integer,
        'fichaId', p_receta->>'ficha_id',
        'rendimiento', trim_scale((p_receta->>'rendimiento')::numeric),
        'componentes', p_receta->'componentes'),
      'consumo', v_consumo),
    v_actor);

  for v_x in select e.value from jsonb_array_elements(v_consumo) as e loop
    if (v_x->>'tomado')::numeric > 0 then
      insert into public.movimientos_stock (operation_id, tipo, empresa_id, local_id, producto_id,
        delta_almacen, delta_piso, delta_total, cantidad, datos, actor_user_id)
      values (v_op, 'CONSUMO_INTERNO', p_linea.empresa_id, p_linea.local_id, v_x->>'productoId',
        0 - (v_x->>'tomadoAlmacen')::numeric, 0 - (v_x->>'tomadoPiso')::numeric, 0 - (v_x->>'tomado')::numeric,
        (v_x->>'tomado')::numeric,
        jsonb_build_object(
          'origen', 'INV13_RECETA',
          'motivo', 'RECETA_AL_VENDER',
          'platoId', p_linea.producto_id,
          'recetaLineaId', p_linea.id,
          'recetaVersion', (p_receta->>'version')::integer,
          'necesario', v_x->'necesario',
          'faltante', v_x->'faltante',
          'fechaOperacion', p_linea.created_operating_day),
        v_actor);
    end if;
    if (v_x->>'faltante')::numeric > 0 then
      insert into public.inv13_faltantes (empresa_id, local_id, producto_id, plato_id, linea_id, operation_id, cantidad, causa)
      values (p_linea.empresa_id, p_linea.local_id, v_x->>'productoId', p_linea.producto_id, p_linea.id, v_op,
        (v_x->>'faltante')::numeric, v_x->>'causa')
      on conflict (operation_id, producto_id) do nothing;
    end if;
  end loop;

  -- INV-13 (paso 4): el plato deja su venta con los mismos datos que cualquier venta del TPV, sin mover su
  -- stock. La pantalla saca de aquí el importe de tickets, resultados y caja. Va en la operación de
  -- consumo, así que las devoluciones antiguas (que buscan una operación VENTA) siguen sin aceptarla.
  insert into public.movimientos_stock (operation_id, tipo, empresa_id, local_id, producto_id,
    delta_almacen, delta_piso, delta_total, cantidad, datos, actor_user_id)
  values (v_op, 'VENTA', p_linea.empresa_id, p_linea.local_id, p_linea.producto_id, 0, 0, 0, p_linea.cantidad,
    jsonb_build_object(
      'origen', 'INV13_RECETA', 'conReceta', true, 'recetaVersion', (p_receta->>'version')::integer,
      'linea_id', p_linea.id, 'pedido_id', p_linea.pedido_id, 'modalidad', upper(p_modalidad), 'motivo', p_motivo,
      'precioUnitarioNeto', coalesce(p_linea.precio_unitario, 0), 'ingresoUnitario', coalesce(p_linea.precio_unitario, 0),
      'ivaVentaAplicado', v_iva, 'baseLinea', coalesce(p_linea.base, 0), 'impuestosLinea', coalesce(p_linea.impuestos, 0),
      'importeLinea', coalesce(p_linea.total, 0),
      'precioUnitarioConImpuesto', case when coalesce(p_linea.cantidad, 0) <> 0 then coalesce(p_linea.total, 0) / p_linea.cantidad else 0 end,
      'fechaOperacion', p_linea.created_operating_day),
    v_actor);

  if v_found then
    update public.abc_stock_lineas
       set estado = 'CONSUMIDA', consume_operation_id = v_op, motivo = p_motivo, version = version + 1, updated_at = now()
     where empresa_id = p_linea.empresa_id and local_id = p_linea.local_id and linea_id = p_linea.id;
  else
    insert into public.abc_stock_lineas (empresa_id, local_id, linea_id, pedido_id, producto_id, modalidad, cantidad, estado,
      consume_operation_id, motivo)
    values (p_linea.empresa_id, p_linea.local_id, p_linea.id, p_linea.pedido_id, p_linea.producto_id, upper(p_modalidad),
      p_linea.cantidad, 'CONSUMIDA', v_op, p_motivo);
  end if;
end;
$$;

create or replace function private.inv13_revertir_receta_linea(p_linea public.pedido_lineas, p_motivo text, p_consumo_op text) returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rev text := 'abc.stock.revert.' || p_linea.id::text;
  v_actor uuid := auth.uid();
  v_mov public.movimientos_stock%rowtype;
begin
  -- Quien llama ya tiene bloqueada la línea y ha visto que está consumida.
  if exists (select 1 from public.stock_operaciones where tipo = 'REVERSO' and ref_operation_id = p_consumo_op) then
    update public.abc_stock_lineas
       set estado = 'REVERTIDA', revert_operation_id = v_rev, motivo = p_motivo, version = version + 1, updated_at = now()
     where empresa_id = p_linea.empresa_id and local_id = p_linea.local_id and linea_id = p_linea.id;
    return;
  end if;
  if v_actor is null then raise exception 'stock_no_autorizado'; end if;
  insert into public.stock_operaciones (operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id, ref_operation_id)
  values (v_rev, 'REVERSO', p_linea.empresa_id, p_linea.local_id, p_linea.producto_id,
    jsonb_build_object('origen', 'INV13_RECETA', 'linea_id', p_linea.id, 'platoId', p_linea.producto_id, 'motivo', p_motivo),
    v_actor, p_consumo_op);
  for v_mov in
    select * from public.movimientos_stock where operation_id = p_consumo_op order by producto_id, id
  loop
    -- INV-13 (paso 4): la venta del plato (sin stock) se anula con un movimiento ligado, también sin stock.
    if v_mov.tipo = 'VENTA' then
      insert into public.movimientos_stock (operation_id, tipo, empresa_id, local_id, producto_id,
        delta_almacen, delta_piso, delta_total, cantidad, movimiento_original_id, datos, actor_user_id)
      values (v_rev, 'REVERSO', p_linea.empresa_id, p_linea.local_id, v_mov.producto_id, 0, 0, 0, v_mov.cantidad, v_mov.id,
        jsonb_build_object('origen', 'INV13_RECETA', 'conReceta', true, 'linea_id', p_linea.id, 'motivo', p_motivo),
        v_actor);
      continue;
    end if;
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s', p_linea.empresa_id, p_linea.local_id, v_mov.producto_id), 0));
    update public.stock_ubicacion
       set almacen = almacen - v_mov.delta_almacen, piso = piso - v_mov.delta_piso, updated_at = now()
     where empresa_id = p_linea.empresa_id and local_id = p_linea.local_id and producto_id = v_mov.producto_id;
    if not found then raise exception 'stock_no_configurado'; end if;
    insert into public.movimientos_stock (operation_id, tipo, empresa_id, local_id, producto_id,
      delta_almacen, delta_piso, delta_total, cantidad, movimiento_original_id, datos, actor_user_id)
    values (v_rev, 'REVERSO', p_linea.empresa_id, p_linea.local_id, v_mov.producto_id,
      0 - v_mov.delta_almacen, 0 - v_mov.delta_piso, 0 - v_mov.delta_total, v_mov.cantidad, v_mov.id,
      jsonb_build_object('origen', 'INV13_RECETA', 'motivo', p_motivo, 'platoId', p_linea.producto_id, 'recetaLineaId', p_linea.id),
      v_actor);
  end loop;
  update public.inv13_faltantes
     set estado = 'ANULADO', anulado_operation_id = v_rev, anulado_at = now()
   where operation_id = p_consumo_op and estado = 'PENDIENTE';
  update public.abc_stock_lineas
     set estado = 'REVERTIDA', revert_operation_id = v_rev, motivo = p_motivo, version = version + 1, updated_at = now()
   where empresa_id = p_linea.empresa_id and local_id = p_linea.local_id and linea_id = p_linea.id;
end;
$$;

create or replace function private.inv13_merma_receta_linea(p_linea public.pedido_lineas, p_motivo text, p_consumo_op text) returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_merma text := 'abc.stock.merma.' || p_linea.id::text;
  v_actor uuid := auth.uid();
  v_mov public.movimientos_stock%rowtype;
begin
  -- Quien llama ya tiene bloqueada la línea y ha visto que está consumida. El stock no cambia: los
  -- ingredientes ya salieron al vender; se apunta que acabaron en merma.
  if v_actor is null then raise exception 'stock_no_autorizado'; end if;
  insert into public.stock_operaciones (operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id, ref_operation_id)
  values (v_merma, 'MERMA_COMANDA', p_linea.empresa_id, p_linea.local_id, p_linea.producto_id,
    jsonb_build_object('origen', 'INV13_RECETA', 'linea_id', p_linea.id, 'platoId', p_linea.producto_id, 'motivo', p_motivo),
    v_actor, p_consumo_op)
  on conflict (operation_id) do nothing;
  for v_mov in
    -- INV-13 (paso 4): solo los ingredientes; la venta del plato no es merma.
    select * from public.movimientos_stock where operation_id = p_consumo_op and tipo = 'CONSUMO_INTERNO'
     order by producto_id, id
  loop
    insert into public.movimientos_stock (operation_id, tipo, empresa_id, local_id, producto_id,
      delta_almacen, delta_piso, delta_total, cantidad, datos, actor_user_id)
    values (v_merma, 'MERMA_COMANDA', p_linea.empresa_id, p_linea.local_id, v_mov.producto_id, 0, 0, 0, v_mov.cantidad,
      jsonb_build_object('origen', 'INV13_RECETA', 'motivo', p_motivo, 'platoId', p_linea.producto_id, 'recetaLineaId', p_linea.id),
      v_actor);
  end loop;
  update public.abc_stock_lineas
     set estado = 'MERMA', merma_operation_id = v_merma, motivo = p_motivo, version = version + 1, updated_at = now()
   where empresa_id = p_linea.empresa_id and local_id = p_linea.local_id and linea_id = p_linea.id;
end;
$$;

-- Siguen sin poder llamarse desde la web: solo las usan las funciones de venta (como dueño).
revoke all on function private.inv13_consumir_receta_linea(public.pedido_lineas, text, text, jsonb) from public, anon, authenticated;
revoke all on function private.inv13_revertir_receta_linea(public.pedido_lineas, text, text) from public, anon, authenticated;
revoke all on function private.inv13_merma_receta_linea(public.pedido_lineas, text, text) from public, anon, authenticated;
