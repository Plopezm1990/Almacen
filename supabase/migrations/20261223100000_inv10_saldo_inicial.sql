-- INV-10 (auditoría de Inventario, 22/12/2026): el stock con el que nace un producto deja movimiento.
--
-- Antes, el stock inicial se escribía directamente en stock_ubicacion, sin movimiento (simulación
-- S22: movimientos 0, stock 6), y el historial de un producto nunca cuadraba con su cifra.
--
--   · Nuevo tipo SALDO_INICIAL en stock_operaciones y movimientos_stock (los demás no cambian).
--   · Disparador inv10_saldo_inicial_alta (AFTER INSERT en stock_ubicacion): si la fila nace con
--     existencias y hay un usuario, registra una operación y un movimiento SALDO_INICIAL con lo de
--     almacén y lo de piso (datos.origen = ALTA_PRODUCTO). Cubre las dos vías que crean la fila con
--     stock (el catálogo y la lista heredada de productos) sin tocar esas funciones. Las filas que
--     nacen a cero (por ejemplo, la recepción) no dejan nada.
--   · public.inv10_registrar_apertura(empresa, local): asiento de apertura para lo que ya existe.
--     Solo Propietario o Encargado con acceso al local. Para cada producto cuyo stock no coincide con
--     la suma de sus movimientos, un movimiento SALDO_INICIAL con la diferencia (datos.apertura =
--     true, datos.origen = APERTURA). No cambia el stock. Repetirlo no añade nada.
--     Los locales con stock por espacios tienen su propio libro: stock_espacial_no_soportado.
--     Si hay un recuento abierto en el local, aplicar ese recuento dará stock_base_obsoleto
--     (el recuento cuenta los movimientos posteriores): conviene hacer la apertura sin recuentos abiertos.
--   · Marcha atrás: supabase/production-migrations/inventario-fase2/R10_deshacer_inv10_saldo_inicial.sql

do $$
begin
  if to_regclass('public.stock_operaciones') is null or to_regclass('public.movimientos_stock') is null
     or to_regclass('public.stock_ubicacion') is null or to_regclass('public.stock_espacio_activacion') is null then
    raise exception 'INV10_PREFLIGHT:falta_tabla';
  end if;
  if to_regprocedure('private.pm07_puede_gestionar_stock()') is null
     or to_regprocedure('private.la_tiene_local(text,text)') is null then
    raise exception 'INV10_PREFLIGHT:faltan_funciones';
  end if;
  if to_regprocedure('public.inv10_registrar_apertura(text,text)') is not null then
    raise exception 'INV10_PREFLIGHT:ya_aplicada';
  end if;
  if (select pg_get_constraintdef(c.oid) from pg_constraint c
       where c.conrelid = 'public.stock_operaciones'::regclass and c.conname = 'stock_operaciones_tipo_check') not like '%''PRODUCCION''%'
     or (select pg_get_constraintdef(c.oid) from pg_constraint c
       where c.conrelid = 'public.movimientos_stock'::regclass and c.conname = 'movimientos_stock_tipo_check') not like '%''PRODUCCION''%' then
    raise exception 'INV10_PREFLIGHT:tipos_distintos';
  end if;
end $$;

alter table public.stock_operaciones drop constraint stock_operaciones_tipo_check;
alter table public.stock_operaciones add constraint stock_operaciones_tipo_check check (tipo = any (array[
  'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL']));
alter table public.movimientos_stock drop constraint movimientos_stock_tipo_check;
alter table public.movimientos_stock add constraint movimientos_stock_tipo_check check (tipo = any (array[
  'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL']));

create function private.inv10_saldo_inicial_alta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_op text;
begin
  if v_actor is null or new.almacen + new.piso <= 0 then
    return new;
  end if;
  v_op := 'saldo_inicial:' || gen_random_uuid()::text;
  insert into public.stock_operaciones (operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id)
  values (v_op, 'SALDO_INICIAL', new.empresa_id, new.local_id, new.producto_id,
          jsonb_build_object('modo', 'ALTA_PRODUCTO', 'almacen', new.almacen, 'piso', new.piso), v_actor);
  insert into public.movimientos_stock (operation_id, tipo, empresa_id, local_id, producto_id,
    delta_almacen, delta_piso, delta_total, cantidad, datos, actor_user_id)
  values (v_op, 'SALDO_INICIAL', new.empresa_id, new.local_id, new.producto_id,
    new.almacen, new.piso, new.almacen + new.piso, new.almacen + new.piso,
    jsonb_build_object('origen', 'ALTA_PRODUCTO'), v_actor);
  return new;
end;
$$;

revoke all on function private.inv10_saldo_inicial_alta() from public;

create trigger inv10_saldo_inicial_alta
after insert on public.stock_ubicacion
for each row execute function private.inv10_saldo_inicial_alta();

create function public.inv10_registrar_apertura(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_op text := 'apertura:' || gen_random_uuid()::text;
  v_n integer := 0;
  r record;
begin
  if v_actor is null or not coalesce(private.pm07_puede_gestionar_stock(), false) then
    raise exception 'apertura_no_autorizada';
  end if;
  if not coalesce(private.la_tiene_local(p_empresa_id, p_local_id), false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if exists (select 1 from public.stock_espacio_activacion a
              where a.empresa_id = p_empresa_id and a.local_id = p_local_id and a.estado = 'ACTIVO') then
    raise exception 'stock_espacial_no_soportado';
  end if;

  -- Bloquea el stock del local para que ningún movimiento se cuele entre el cálculo y el asiento.
  perform 1 from public.stock_ubicacion s
   where s.empresa_id = p_empresa_id and s.local_id = p_local_id
   for update;

  for r in
    select s.producto_id,
           s.almacen - coalesce(sum(m.delta_almacen), 0) as da,
           s.piso - coalesce(sum(m.delta_piso), 0) as dp
      from public.stock_ubicacion s
      left join public.movimientos_stock m
        on m.empresa_id = s.empresa_id and m.local_id = s.local_id and m.producto_id = s.producto_id
     where s.empresa_id = p_empresa_id and s.local_id = p_local_id
     group by s.producto_id, s.almacen, s.piso
    having s.almacen - coalesce(sum(m.delta_almacen), 0) <> 0
        or s.piso - coalesce(sum(m.delta_piso), 0) <> 0
     order by s.producto_id
  loop
    if v_n = 0 then
      insert into public.stock_operaciones (operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id)
      values (v_op, 'SALDO_INICIAL', p_empresa_id, p_local_id, '__APERTURA__',
              jsonb_build_object('modo', 'APERTURA'), v_actor);
    end if;
    insert into public.movimientos_stock (operation_id, tipo, empresa_id, local_id, producto_id,
      delta_almacen, delta_piso, delta_total, cantidad, datos, actor_user_id)
    values (v_op, 'SALDO_INICIAL', p_empresa_id, p_local_id, r.producto_id,
      r.da, r.dp, r.da + r.dp, greatest(abs(r.da + r.dp), abs(r.da), abs(r.dp)),
      jsonb_build_object('origen', 'APERTURA', 'apertura', true), v_actor);
    v_n := v_n + 1;
  end loop;

  return jsonb_build_object('ok', true, 'productos', v_n,
                            'operationId', case when v_n > 0 then v_op end);
end;
$$;

revoke all on function public.inv10_registrar_apertura(text, text) from public, anon;
grant execute on function public.inv10_registrar_apertura(text, text) to authenticated;
