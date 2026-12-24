-- INV-13 (fase 4 del inventario, entrega 4, paso 3): al vender en el TPV un producto cuya receta dice
-- «se prepara al momento», con el interruptor del local encendido, bajan sus ingredientes en vez del
-- producto. Nunca se impide cobrar (opción A, decidida por el propietario el 24/12/2026): si un
-- ingrediente no llega, baja hasta cero y lo que falta se apunta como faltante.
--
--   · public.inv13_faltantes: lo que faltó al vender, por venta e ingrediente. Todos los del local lo
--     leen; nadie lo escribe desde la web. Anular la venta anula sus faltantes.
--   · private.inv13_receta_venta: dice si la venta de un producto usa su receta: interruptor encendido,
--     local sin stock por espacios y receta «al momento». Si no, todo sigue como hoy.
--   · private.inv13_consumir_receta_linea: baja los ingredientes de una línea del pedido, una sola vez.
--     La operación (CONSUMO_INTERNO del plato) guarda la copia de la receta usada y lo que se necesitaba,
--     se tomó y faltó de cada ingrediente. Cada ingrediente tomado deja un movimiento CONSUMO_INTERNO sin
--     línea, pedido ni precio: la pantalla no lo toma como una venta ni como un ticket, y el resumen de
--     consumo (INV-17) y el recuento (INV-06) lo cuentan como cualquier otra salida.
--   · Un ingrediente que se cuenta por unidades no baja con decimales: al vender se redondea hacia
--     arriba a lo que admite. Guardar una receta «al momento» que lo necesitaría se rechaza.
--   · private.inv13_revertir_receta_linea y private.inv13_merma_receta_linea: anular antes de preparar
--     devuelve lo que se tomó; cancelar después de preparar lo apunta como merma. Usan los movimientos de
--     la venta, no la receta de ahora, aunque se haya cambiado o se haya apagado el interruptor.
--   · private.abc_stock_consumir_linea, _reservar_linea, _revertir_linea y _registrar_merma_linea: el
--     texto de hoy, con una llamada a lo anterior al principio. Un producto que se prepara al momento no
--     se reserva en mesa.
--   · public.inv13_guardar_receta: el del paso 1 con la comprobación de cantidades que se pueden contar.
--   · Marcha atrás: supabase/production-migrations/inventario-fase4/R13b_deshacer_inv13b_recetas_venta.sql

do $$
declare
  v_esperadas text[] := array[
    ['private.abc_stock_consumir_linea(public.pedido_lineas,text,text)', 'd961875b416ae6ee51781ee6e948a3cf'],
    ['private.abc_stock_reservar_linea(public.pedido_lineas,text)', '34ea0aa88eb1f9e0bd293a4210a90404'],
    ['private.abc_stock_revertir_linea(public.pedido_lineas,text)', 'ba97f14db58a59076ae087c9ad261e3d'],
    ['private.abc_stock_registrar_merma_linea(public.pedido_lineas,text)', 'a97bdc295ab93664384c552901b50939'],
    ['public.inv13_guardar_receta(text,text,text,text,numeric,jsonb,text)', '6ee514746e605fdf9f00a77f7c592977']
  ];
  v_huella text;
  i integer;
begin
  if to_regclass('public.inv13_faltantes') is not null then
    raise exception 'INV13B_PREFLIGHT:ya_aplicada';
  end if;
  if to_regclass('public.inv13_recetas') is null or to_regclass('public.inv13_recetas_local') is null
     or to_regprocedure('public.inv13_guardar_receta(text,text,text,text,numeric,jsonb,text)') is null then
    raise exception 'INV13B_PREFLIGHT:falta_paso1';
  end if;
  if to_regclass('public.stock_ubicacion') is null or to_regclass('public.stock_operaciones') is null
     or to_regclass('public.movimientos_stock') is null or to_regclass('public.abc_stock_lineas') is null
     or to_regclass('public.pedido_lineas') is null or to_regclass('public.stock_espacio_activacion') is null
     or to_regprocedure('private.pm09_bloquear_operation_id_stock(text)') is null
     or to_regprocedure('private.la_tiene_local(text,text)') is null then
    raise exception 'INV13B_PREFLIGHT:faltan_dependencias';
  end if;
  -- Las funciones que se cambian tienen que ser exactamente las de hoy (QA y producción, 24/12/2026).
  for i in 1 .. array_length(v_esperadas, 1) loop
    select md5(p.prosrc) into v_huella from pg_proc p where p.oid = to_regprocedure(v_esperadas[i][1]);
    if v_huella is distinct from v_esperadas[i][2] then
      raise exception 'INV13B_PREFLIGHT:funcion_distinta:%', v_esperadas[i][1];
    end if;
  end loop;
end $$;

create table public.inv13_faltantes (
  id bigint generated always as identity primary key,
  empresa_id text not null,
  local_id text not null,
  producto_id text not null,
  plato_id text not null,
  linea_id uuid,
  operation_id text not null,
  cantidad numeric(18,6) not null check (cantidad > 0),
  causa text not null check (causa in ('SIN_STOCK','SIN_CONFIGURAR','NO_OPERABLE')),
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE','ANULADO')),
  anulado_operation_id text,
  anulado_at timestamptz,
  created_at timestamptz not null default now(),
  unique (operation_id, producto_id)
);
create index inv13_faltantes_local_idx on public.inv13_faltantes (empresa_id, local_id, estado, created_at desc);
alter table public.inv13_faltantes enable row level security;
revoke all on table public.inv13_faltantes from public, anon, authenticated;
grant select on table public.inv13_faltantes to authenticated;
create policy inv13_faltantes_select on public.inv13_faltantes
  for select to authenticated using (private.la_tiene_local(empresa_id, local_id));
comment on table public.inv13_faltantes is
  'INV-13: lo que faltó de cada ingrediente al vender un producto que se prepara al momento (opción A: se cobra siempre).';

create function private.inv13_receta_venta(p_empresa_id text, p_local_id text, p_producto_id text) returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(r)
    from public.inv13_recetas r
   where r.empresa_id = p_empresa_id and r.local_id = p_local_id and r.producto_id = p_producto_id
     and r.modo = 'AL_MOMENTO'
     and exists (select 1 from public.inv13_recetas_local l
                  where l.empresa_id = p_empresa_id and l.local_id = p_local_id and l.activo)
     and not exists (select 1 from public.stock_espacio_activacion a
                      where a.empresa_id = p_empresa_id and a.local_id = p_local_id and a.estado = 'ACTIVO')
$$;

create function private.inv13_redondear_arriba(p_valor numeric, p_decimales integer) returns numeric
language sql
immutable
set search_path = ''
as $$
  select ceil(p_valor * power(10::numeric, p_decimales)) / power(10::numeric, p_decimales)
$$;

create function private.inv13_consumir_receta_linea(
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

create function private.inv13_revertir_receta_linea(p_linea public.pedido_lineas, p_motivo text, p_consumo_op text) returns void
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

create function private.inv13_merma_receta_linea(p_linea public.pedido_lineas, p_motivo text, p_consumo_op text) returns void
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

-- ── Funciones de venta: solo se añade la llamada a lo anterior ──────────────────────────────────

create or replace function private.abc_stock_consumir_linea(
  p_linea public.pedido_lineas,p_modalidad text,p_motivo text
) returns void language plpgsql volatile security definer set search_path='' as $$
declare
  v_receta jsonb := private.inv13_receta_venta(p_linea.empresa_id,p_linea.local_id,p_linea.producto_id);
  v_stock public.stock_ubicacion%rowtype; v_row public.abc_stock_lineas%rowtype; v_found boolean;
  v_op text:='abc.stock.consume.'||p_linea.id::text;
  v_iva numeric:=coalesce((p_linea.snapshot_comercial->>'impuesto_pct')::numeric,case when coalesce(p_linea.base,0)<>0 then (coalesce(p_linea.impuestos,0)/p_linea.base)*100 else 0 end,0);
begin
  -- INV-13 (paso 3): con receta «al momento» y el interruptor encendido bajan los ingredientes.
  if v_receta is not null then
    perform private.inv13_consumir_receta_linea(p_linea,p_modalidad,p_motivo,v_receta);
    return;
  end if;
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
  -- INV-13 (paso 3): un producto que se prepara al momento no se reserva; sus ingredientes bajan al preparar.
  if private.inv13_receta_venta(p_linea.empresa_id,p_linea.local_id,p_linea.producto_id) is not null then
    return;
  end if;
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
  -- INV-13 (paso 3): una venta con receta devuelve los ingredientes que tomó, no el producto.
  if exists(select 1 from public.stock_operaciones o where o.operation_id=v_row.consume_operation_id
            and o.tipo='CONSUMO_INTERNO' and o.payload->>'origen'='INV13_RECETA') then
    perform private.inv13_revertir_receta_linea(p_linea,p_motivo,v_row.consume_operation_id);
    return;
  end if;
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
  -- INV-13 (paso 3): una venta con receta apunta como merma los ingredientes que tomó.
  if exists(select 1 from public.stock_operaciones o where o.operation_id=v_row.consume_operation_id
            and o.tipo='CONSUMO_INTERNO' and o.payload->>'origen'='INV13_RECETA') then
    perform private.inv13_merma_receta_linea(p_linea,p_motivo,v_row.consume_operation_id);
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

-- ── Guardar receta: además, la cantidad por venta tiene que poder contarse ─────────────────────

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
    -- INV-13 (paso 3): cada venta gasta cantidad / rendimiento de cada ingrediente. Si el local lleva
    -- stock del ingrediente, esa cantidad tiene que poder contarse (unidades enteras o los decimales
    -- que admite); si no, el recuento no podría cuadrarlo. El ingrediente que no se lleva no se comprueba.
    select u.id into v_id
      from unnest(v_ids) with ordinality as u(id, orden)
      join public.stock_ubicacion s on s.empresa_id = p_empresa_id and s.local_id = p_local_id and s.producto_id = u.id
      join lateral (select (c.value->>'cantidad')::numeric / v_rendimiento as por_venta
                      from jsonb_array_elements(v_componentes) c where c.value->>'productoId' = u.id) q on true
     where q.por_venta <> round(q.por_venta, case when s.fraccionable then greatest(0, least(6, s.precision_cantidad)) else 0 end)
     order by u.orden
     limit 1;
    if found then raise exception 'cantidad_indivisible' using detail = v_id; end if;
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

-- Las funciones nuevas solo las llaman las de venta (como dueño). Desde la web, ninguna.
revoke all on function private.inv13_receta_venta(text, text, text) from public, anon, authenticated;
revoke all on function private.inv13_redondear_arriba(numeric, integer) from public, anon, authenticated;
revoke all on function private.inv13_consumir_receta_linea(public.pedido_lineas, text, text, jsonb) from public, anon, authenticated;
revoke all on function private.inv13_revertir_receta_linea(public.pedido_lineas, text, text) from public, anon, authenticated;
revoke all on function private.inv13_merma_receta_linea(public.pedido_lineas, text, text) from public, anon, authenticated;
