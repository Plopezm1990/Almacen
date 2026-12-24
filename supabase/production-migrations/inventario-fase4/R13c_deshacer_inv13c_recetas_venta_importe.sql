-- Deshacer INV-13, entrega 4, paso 4 (20261227120000_inv13c_recetas_venta_importe.sql).
-- Deja las tres funciones de receta exactamente como en el paso 3. No toca el stock, los movimientos, los
-- faltantes, las recetas ni el interruptor.
-- Se niega si ya hay ventas que dejaron la venta del plato: anularlas con las funciones del paso 3 trataría
-- esa venta como un ingrediente (y fallaría si el plato no tiene stock en el local). En ese caso hay que
-- decidir antes qué hacer con ellas.

begin;

set local lock_timeout = '5s';

do $comprobar$
begin
  if (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('private.inv13_consumir_receta_linea(public.pedido_lineas,text,text,jsonb)'))
     is distinct from '40b78ca27f41fe8fb70e6ba372cc2f16' then
    raise exception 'INV13C_DESHACER:no_instalada';
  end if;
  if exists (select 1 from public.movimientos_stock
              where tipo = 'VENTA' and datos->>'origen' = 'INV13_RECETA') then
    raise exception 'INV13C_DESHACER:hay_ventas_con_importe';
  end if;
end
$comprobar$;

-- Las tres funciones de receta exactamente como en el paso 3 (misma huella que QA).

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
    select * from public.movimientos_stock where operation_id = p_consumo_op order by producto_id, id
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

revoke all on function private.inv13_consumir_receta_linea(public.pedido_lineas, text, text, jsonb) from public, anon, authenticated;
revoke all on function private.inv13_revertir_receta_linea(public.pedido_lineas, text, text) from public, anon, authenticated;
revoke all on function private.inv13_merma_receta_linea(public.pedido_lineas, text, text) from public, anon, authenticated;

commit;
