-- Deshacer INV-13, entrega 4, paso 3 (20261227110000_inv13b_recetas_venta.sql).
-- Deja las cuatro funciones de venta y la de guardar receta exactamente como estaban, y quita la tabla
-- de faltantes y las funciones nuevas. No toca el stock, las recetas ni el interruptor del paso 1.
-- Se niega mientras esté el paso 4 (R13c va antes).
-- Se niega si ya hay ventas con receta: anularlas con las funciones de antes fallaría, porque esas
-- buscan una venta del propio producto. En ese caso hay que decidir antes qué hacer con ellas.

begin;

set local lock_timeout = '5s';

do $comprobar$
begin
  if to_regclass('public.inv13_faltantes') is null then
    raise exception 'INV13B_DESHACER:no_instalada';
  end if;
  if (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('private.inv13_consumir_receta_linea(public.pedido_lineas,text,text,jsonb)'))
     is distinct from '965fb062cf039f6b0e04461bde68551e' then
    raise exception 'INV13B_DESHACER:paso4_instalado';
  end if;
  if exists (select 1 from public.stock_operaciones
              where tipo = 'CONSUMO_INTERNO' and payload->>'origen' = 'INV13_RECETA') then
    raise exception 'INV13B_DESHACER:hay_ventas_con_receta';
  end if;
end
$comprobar$;

-- Funciones de venta y guardar receta exactamente como estaban (misma huella que QA y producción).

create or replace function private.abc_stock_consumir_linea(
  p_linea public.pedido_lineas,p_modalidad text,p_motivo text
) returns void language plpgsql volatile security definer set search_path='' as $$
declare
  v_stock public.stock_ubicacion%rowtype; v_row public.abc_stock_lineas%rowtype; v_found boolean;
  v_op text:='abc.stock.consume.'||p_linea.id::text;
  v_iva numeric:=coalesce((p_linea.snapshot_comercial->>'impuesto_pct')::numeric,case when coalesce(p_linea.base,0)<>0 then (coalesce(p_linea.impuestos,0)/p_linea.base)*100 else 0 end,0);
begin
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_linea.empresa_id,p_linea.local_id,p_linea.producto_id),0));
  select * into v_stock from public.stock_ubicacion where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and producto_id=p_linea.producto_id for update;
  if not found then return; end if;
  select * into v_row from public.abc_stock_lineas where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id for update;
  v_found:=found;
  if v_found and v_row.estado in ('CONSUMIDA','MERMA','REVERTIDA','CANCELADA') then return; end if;
  perform public.registrar_venta_stock_pm09(v_op,p_linea.empresa_id,p_linea.local_id,p_linea.producto_id,p_linea.cantidad,p_linea.created_operating_day,
    jsonb_build_object('origen','ABC_PEDIDO_LINEA','linea_id',p_linea.id,'pedido_id',p_linea.pedido_id,'modalidad',upper(p_modalidad),'motivo',p_motivo,
      'precioUnitarioNeto',coalesce(p_linea.precio_unitario,0),'ingresoUnitario',coalesce(p_linea.precio_unitario,0),'ivaVentaAplicado',v_iva,
      'baseLinea',coalesce(p_linea.base,0),'impuestosLinea',coalesce(p_linea.impuestos,0),'importeLinea',coalesce(p_linea.total,0),
      'precioUnitarioConImpuesto',case when coalesce(p_linea.cantidad,0)<>0 then coalesce(p_linea.total,0)/p_linea.cantidad else 0 end));
  if v_found then
    update public.abc_stock_lineas set estado='CONSUMIDA',consume_operation_id=v_op,motivo=p_motivo,version=version+1,updated_at=now()
     where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id;
  else
    insert into public.abc_stock_lineas(empresa_id,local_id,linea_id,pedido_id,producto_id,modalidad,cantidad,estado,consume_operation_id,motivo)
    values(p_linea.empresa_id,p_linea.local_id,p_linea.id,p_linea.pedido_id,p_linea.producto_id,upper(p_modalidad),p_linea.cantidad,'CONSUMIDA',v_op,p_motivo);
  end if;
end $$;

create or replace function private.abc_stock_reservar_linea(
  p_linea public.pedido_lineas,
  p_modalidad text
)
returns void
language plpgsql
volatile
security definer
set search_path=''
as $$
declare
  v_stock public.stock_ubicacion%rowtype;
  v_row public.abc_stock_lineas%rowtype;
  v_reservado numeric;
  v_found boolean;
begin
  select * into v_stock
    from public.stock_ubicacion
   where empresa_id=p_linea.empresa_id
     and local_id=p_linea.local_id
     and producto_id=p_linea.producto_id
   for update;
  if not found then
    return;
  end if;
  if not v_stock.local_operable then
    raise exception 'stock_local_no_operable';
  end if;

  select * into v_row
    from public.abc_stock_lineas
   where empresa_id=p_linea.empresa_id
     and local_id=p_linea.local_id
     and linea_id=p_linea.id
   for update;
  v_found:=found;
  if v_found and v_row.estado in ('RESERVADA','CONSUMIDA','MERMA','REVERTIDA','CANCELADA') then
    return;
  end if;

  select coalesce(sum(cantidad),0)
    into v_reservado
    from public.abc_stock_lineas
   where empresa_id=p_linea.empresa_id
     and local_id=p_linea.local_id
     and producto_id=p_linea.producto_id
     and estado='RESERVADA'
     and linea_id<>p_linea.id;

  if round(v_stock.almacen+v_stock.piso-v_reservado,6)<p_linea.cantidad then
    raise exception 'stock_reserva_insuficiente';
  end if;

  if v_found then
    update public.abc_stock_lineas
       set estado='RESERVADA',modalidad=upper(p_modalidad),cantidad=p_linea.cantidad,
           version=version+1,updated_at=now()
     where empresa_id=p_linea.empresa_id
       and local_id=p_linea.local_id
       and linea_id=p_linea.id;
  else
    insert into public.abc_stock_lineas(
      empresa_id,local_id,linea_id,pedido_id,producto_id,modalidad,cantidad,estado
    ) values (
      p_linea.empresa_id,p_linea.local_id,p_linea.id,p_linea.pedido_id,
      p_linea.producto_id,upper(p_modalidad),p_linea.cantidad,'RESERVADA'
    );
  end if;
end $$;

create or replace function private.abc_stock_revertir_linea(
  p_linea public.pedido_lineas,p_motivo text
) returns void language plpgsql volatile security definer set search_path='' as $$
declare
  v_row public.abc_stock_lineas%rowtype; v_original public.stock_operaciones%rowtype; v_stock public.stock_ubicacion%rowtype;
  v_reverse_op text:='abc.stock.revert.'||p_linea.id::text; v_mov public.movimientos_stock%rowtype; v_spatial jsonb;
begin
  select * into v_row from public.abc_stock_lineas where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id for update;
  if not found or v_row.estado<>'CONSUMIDA' or v_row.consume_operation_id is null then return; end if;
  select * into v_original from public.stock_operaciones where operation_id=v_row.consume_operation_id and tipo='VENTA' for update;
  if not found then raise exception 'stock_consumo_no_encontrado'; end if;
  if exists(select 1 from public.stock_operaciones where tipo='REVERSO' and ref_operation_id=v_row.consume_operation_id) then
    update public.abc_stock_lineas set estado='REVERTIDA',revert_operation_id=v_reverse_op,motivo=p_motivo,version=version+1,updated_at=now()
     where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id;
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_linea.empresa_id,p_linea.local_id,p_linea.producto_id),0));
  select * into v_stock from public.stock_ubicacion where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and producto_id=p_linea.producto_id for update;
  if not found then raise exception 'stock_no_configurado'; end if;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id)
  values(v_reverse_op,'REVERSO',p_linea.empresa_id,p_linea.local_id,p_linea.producto_id,jsonb_build_object('origen','ABC_PEDIDO_LINEA','linea_id',p_linea.id,'motivo',p_motivo),auth.uid(),v_row.consume_operation_id);
  for v_mov in select * from public.movimientos_stock where operation_id=v_row.consume_operation_id order by id loop
    update public.stock_ubicacion set almacen=almacen-v_mov.delta_almacen,piso=piso-v_mov.delta_piso,updated_at=now()
     where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and producto_id=p_linea.producto_id;
    insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,movimiento_original_id,datos,actor_user_id)
    values(v_reverse_op,'REVERSO',p_linea.empresa_id,p_linea.local_id,p_linea.producto_id,-v_mov.delta_almacen,-v_mov.delta_piso,-v_mov.delta_total,v_mov.cantidad,v_mov.id,
      jsonb_build_object('origen','ABC_PEDIDO_LINEA','linea_id',p_linea.id,'motivo',p_motivo),auth.uid());
  end loop;
  select private.pm12_revertir_venta_espacial(v_reverse_op,v_row.consume_operation_id,p_motivo) into v_spatial;
  update public.abc_stock_lineas set estado='REVERTIDA',revert_operation_id=v_reverse_op,motivo=p_motivo,version=version+1,updated_at=now()
   where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id;
end $$;

create or replace function private.abc_stock_registrar_merma_linea(
  p_linea public.pedido_lineas,
  p_motivo text
)
returns void
language plpgsql
volatile
security definer
set search_path=''
as $$
declare
  v_row public.abc_stock_lineas%rowtype;
  v_merma_op text := 'abc.stock.merma.'||p_linea.id::text;
begin
  select * into v_row
    from public.abc_stock_lineas
   where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id
   for update;
  if not found or v_row.estado in ('MERMA','REVERTIDA','CANCELADA') then
    return;
  end if;
  if v_row.estado<>'CONSUMIDA' then
    update public.abc_stock_lineas
       set estado='CANCELADA',motivo=p_motivo,version=version+1,updated_at=now()
     where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id;
    return;
  end if;

  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id
  ) values (
    v_merma_op,'MERMA_COMANDA',p_linea.empresa_id,p_linea.local_id,p_linea.producto_id,
    jsonb_build_object('origen','ABC_COMANDA','linea_id',p_linea.id,'motivo',p_motivo),
    auth.uid(),v_row.consume_operation_id
  ) on conflict (operation_id) do nothing;

  insert into public.movimientos_stock(
    operation_id,tipo,empresa_id,local_id,producto_id,
    delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id
  ) values (
    v_merma_op,'MERMA_COMANDA',p_linea.empresa_id,p_linea.local_id,p_linea.producto_id,
    0,0,0,p_linea.cantidad,
    jsonb_build_object('origen','ABC_COMANDA','linea_id',p_linea.id,'motivo',p_motivo),auth.uid()
  ) on conflict do nothing;

  update public.abc_stock_lineas
     set estado='MERMA',merma_operation_id=v_merma_op,motivo=p_motivo,
         version=version+1,updated_at=now()
   where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id;
end $$;

create or replace function public.inv13_guardar_receta(
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_modo text,
  p_rendimiento numeric,
  p_componentes jsonb,
  p_ficha_id text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_producto text := btrim(coalesce(p_producto_id, ''));
  v_modo text := upper(btrim(coalesce(p_modo, '')));
  v_ficha text := nullif(btrim(coalesce(p_ficha_id, '')), '');
  v_rendimiento numeric;
  v_componentes jsonb := '[]'::jsonb;
  v_ids text[] := '{}';
  v_c jsonb;
  v_id text;
  v_cantidad numeric;
  v_actual public.inv13_recetas%rowtype;
  v_replayed boolean := false;
  v_version integer;
  v_sin_stock jsonb;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(), false)
     or not coalesce(private.pm07_puede_gestionar_stock(), false)
     or not coalesce(private.la_tiene_local(p_empresa_id, p_local_id), false) then
    raise exception 'receta_no_autorizada';
  end if;
  if v_producto = '' or length(v_producto) > 200 then raise exception 'producto_invalido'; end if;
  if v_modo not in ('FABRICADO','AL_MOMENTO') then raise exception 'modo_invalido'; end if;
  if v_ficha is not null and length(v_ficha) > 200 then raise exception 'ficha_invalida'; end if;
  if p_rendimiento is null or p_rendimiento::text in ('NaN','Infinity','-Infinity')
     or p_rendimiento <= 0 or p_rendimiento > 100000 or round(p_rendimiento, 6) <= 0 then
    raise exception 'rendimiento_invalido';
  end if;
  v_rendimiento := trim_scale(round(p_rendimiento, 6));
  if p_componentes is null or jsonb_typeof(p_componentes) <> 'array'
     or jsonb_array_length(p_componentes) = 0 or jsonb_array_length(p_componentes) > 50 then
    raise exception 'componentes_invalidos';
  end if;
  for v_c in select e.value from jsonb_array_elements(p_componentes) e loop
    if jsonb_typeof(v_c) is distinct from 'object' or jsonb_typeof(v_c->'productoId') is distinct from 'string' then
      raise exception 'componentes_invalidos';
    end if;
    v_id := btrim(v_c->>'productoId');
    if v_id = '' or length(v_id) > 200 then raise exception 'componentes_invalidos'; end if;
    if jsonb_typeof(v_c->'cantidad') is distinct from 'number' then raise exception 'cantidad_invalida'; end if;
    v_cantidad := (v_c->>'cantidad')::numeric;
    if v_cantidad <= 0 or v_cantidad > 1000000 or round(v_cantidad, 6) <= 0 then raise exception 'cantidad_invalida'; end if;
    if v_id = v_producto then raise exception 'receta_circular'; end if;
    if v_id = any(v_ids) then raise exception 'ingrediente_repetido'; end if;
    v_ids := v_ids || v_id;
    v_componentes := v_componentes || jsonb_build_array(jsonb_build_object('productoId', v_id, 'cantidad', trim_scale(round(v_cantidad, 6))));
  end loop;

  -- Una receta a la vez por local: las comprobaciones de un solo nivel no se cruzan.
  perform pg_advisory_xact_lock(hashtextextended(format('inv13:%s:%s', p_empresa_id, p_local_id), 0));

  if v_modo = 'AL_MOMENTO' then
    select r.producto_id into v_id from public.inv13_recetas r
     where r.empresa_id = p_empresa_id and r.local_id = p_local_id and r.modo = 'AL_MOMENTO' and r.producto_id = any(v_ids)
     limit 1;
    if found then raise exception 'ingrediente_al_momento' using detail = v_id; end if;
    select r.producto_id into v_id from public.inv13_recetas r, jsonb_array_elements(r.componentes) e
     where r.empresa_id = p_empresa_id and r.local_id = p_local_id and r.modo = 'AL_MOMENTO'
       and r.producto_id <> v_producto and e.value->>'productoId' = v_producto
     limit 1;
    if found then raise exception 'producto_es_ingrediente' using detail = v_id; end if;
  end if;

  select * into v_actual from public.inv13_recetas
   where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_producto
   for update;
  if found then
    if v_ficha is not null and v_actual.ficha_id is not null and v_actual.ficha_id <> v_ficha then
      raise exception 'producto_con_otra_receta' using detail = v_actual.ficha_id;
    end if;
    if v_actual.modo = v_modo and v_actual.rendimiento = v_rendimiento and v_actual.componentes = v_componentes
       and (v_ficha is null or v_actual.ficha_id is not distinct from v_ficha) then
      v_replayed := true;
      v_version := v_actual.version;
    else
      update public.inv13_recetas
         set modo = v_modo, rendimiento = v_rendimiento, componentes = v_componentes,
             ficha_id = coalesce(v_ficha, v_actual.ficha_id), version = version + 1,
             actualizado_por = auth.uid(), updated_at = now()
       where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_producto
      returning version into v_version;
    end if;
  else
    insert into public.inv13_recetas (empresa_id, local_id, producto_id, ficha_id, modo, rendimiento, componentes, actualizado_por)
    values (p_empresa_id, p_local_id, v_producto, v_ficha, v_modo, v_rendimiento, v_componentes, auth.uid())
    returning version into v_version;
  end if;

  select coalesce(jsonb_agg(u.id order by u.orden), '[]'::jsonb) into v_sin_stock
    from unnest(v_ids) with ordinality as u(id, orden)
   where not exists (select 1 from public.stock_ubicacion s
                      where s.empresa_id = p_empresa_id and s.local_id = p_local_id and s.producto_id = u.id);
  return jsonb_build_object('ok', true, 'replayed', v_replayed, 'version', v_version, 'sinStock', v_sin_stock);
end;
$$;

drop function if exists private.inv13_merma_receta_linea(public.pedido_lineas, text, text);
drop function if exists private.inv13_revertir_receta_linea(public.pedido_lineas, text, text);
drop function if exists private.inv13_consumir_receta_linea(public.pedido_lineas, text, text, jsonb);
drop function if exists private.inv13_redondear_arriba(numeric, integer);
drop function if exists private.inv13_receta_venta(text, text, text);
drop table if exists public.inv13_faltantes;

commit;
