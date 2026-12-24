-- INV-35, entrega 3 de la fase 4, paso 4b-2: «Fusionar» un producto repetido con el que se queda.
--
--   · Nuevo tipo FUSION_PRODUCTOS en stock_operaciones y movimientos_stock.
--   · Tabla public.inv35_productos_fusionados: qué producto se fusionó con cuál, cuándo, quién y por
--     qué. La web la lee (con acceso al local) y no puede escribir en ella.
--   · public.inv35_fusionar_productos(operación, empresa, local, origen, destino, motivo): solo
--     Propietario o Encargado con acceso al local. En una sola operación:
--       - pasa todo el stock del origen al destino (almacén con almacén, piso con piso) con dos
--         movimientos FUSION_PRODUCTOS; si el destino no tenía fila de stock, se crea;
--       - en la lista de productos, el origen queda eliminado con fusionadoEn = destino, y el stock
--         de los dos en la lista queda igual que en el servidor;
--       - el origen deja de venderse en el TPV de ese local;
--       - el historial del origen no se toca: la pantalla lo junta con el del destino.
--     No fusiona si las unidades son distintas, si algún producto no está o está eliminado, en
--     locales con stock por espacios, ni si el origen se usa en recetas, pedidos pendientes,
--     encargos pendientes o freidoras (producto_en_uso:<dónde>). Idempotente.
--   · Marcha atrás: supabase/production-migrations/inventario-fase4/R35_deshacer_inv35_fusionar_productos.sql

begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

do $preflight$
begin
  if to_regclass('public.stock_operaciones') is null or to_regclass('public.movimientos_stock') is null
     or to_regclass('public.stock_ubicacion') is null or to_regclass('public.stock_espacio_activacion') is null
     or to_regclass('public.almacen_kv') is null or to_regclass('public.catalogo_tpv_productos') is null then
    raise exception 'INV35_PREFLIGHT:falta_tabla';
  end if;
  if to_regprocedure('private.pm07_puede_gestionar_stock()') is null
     or to_regprocedure('private.la_tiene_local(text,text)') is null
     or to_regprocedure('private.pm08_validar_operation_id(text)') is null then
    raise exception 'INV35_PREFLIGHT:faltan_funciones';
  end if;
  if to_regprocedure('public.inv35_fusionar_productos(text,text,text,text,text,text)') is not null
     or to_regclass('public.inv35_productos_fusionados') is not null then
    raise exception 'INV35_PREFLIGHT:ya_aplicada';
  end if;
  if (select pg_get_constraintdef(c.oid) from pg_constraint c
       where c.conrelid = 'public.stock_operaciones'::regclass and c.conname = 'stock_operaciones_tipo_check') not like '%''AJUSTE_ENTRE_PRODUCTOS''%'
     or (select pg_get_constraintdef(c.oid) from pg_constraint c
       where c.conrelid = 'public.movimientos_stock'::regclass and c.conname = 'movimientos_stock_tipo_check') not like '%''AJUSTE_ENTRE_PRODUCTOS''%' then
    raise exception 'INV35_PREFLIGHT:tipos_distintos';
  end if;
end
$preflight$;

alter table public.stock_operaciones drop constraint stock_operaciones_tipo_check;
alter table public.stock_operaciones add constraint stock_operaciones_tipo_check check (tipo = any (array[
  'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL',
  'CONSUMO_INTERNO','AJUSTE_ENTRE_PRODUCTOS','FUSION_PRODUCTOS']));
alter table public.movimientos_stock drop constraint movimientos_stock_tipo_check;
alter table public.movimientos_stock add constraint movimientos_stock_tipo_check check (tipo = any (array[
  'VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION','SALDO_INICIAL',
  'CONSUMO_INTERNO','AJUSTE_ENTRE_PRODUCTOS','FUSION_PRODUCTOS']));

create table public.inv35_productos_fusionados (
  empresa_id text not null,
  local_id text not null,
  origen_id text not null,
  destino_id text not null,
  operation_id text not null unique,
  cantidad numeric not null default 0,
  motivo text not null default '',
  actor_user_id uuid not null,
  creado_en timestamptz not null default now(),
  primary key (empresa_id, origen_id),
  check (origen_id <> destino_id)
);
alter table public.inv35_productos_fusionados enable row level security;
revoke all on table public.inv35_productos_fusionados from public, anon, authenticated;
grant select on table public.inv35_productos_fusionados to authenticated;
create policy inv35_productos_fusionados_leer on public.inv35_productos_fusionados
  for select to authenticated using (coalesce(private.la_tiene_local(empresa_id, local_id), false));

create function public.inv35_fusionar_productos(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_origen_id text,
  p_destino_id text,
  p_motivo text default ''
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_op text;
  v_origen text := nullif(btrim(coalesce(p_origen_id, '')), '');
  v_destino text := nullif(btrim(coalesce(p_destino_id, '')), '');
  v_motivo text := left(btrim(coalesce(p_motivo, '')), 300);
  payload_norm jsonb;
  existente public.stock_operaciones%rowtype;
  v_lista jsonb;
  v_po jsonb;
  v_pd jsonb;
  v_usos text[] := array[]::text[];
  so public.stock_ubicacion%rowtype;
  sd public.stock_ubicacion%rowtype;
  v_hay_so boolean;
  v_hay_sd boolean;
  v_mover_almacen numeric := 0;
  v_mover_piso numeric := 0;
  v_cantidad numeric := 0;
  v_total_destino numeric;
  v_piso_destino numeric;
  v_resultado jsonb;
begin
  if auth.uid() is null or not coalesce(private.pm07_puede_gestionar_stock(), false) then
    raise exception 'fusion_no_autorizada' using errcode = '42501';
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
  if v_origen is null or v_destino is null then
    raise exception 'producto_no_encontrado' using errcode = '22023';
  end if;
  if v_origen = v_destino then
    raise exception 'producto_repetido' using errcode = '22023';
  end if;

  payload_norm := jsonb_build_object('modo', 'FUSION_PRODUCTOS', 'origen', v_origen, 'destino', v_destino, 'motivo', v_motivo);
  select * into existente from public.stock_operaciones where operation_id = v_op;
  if found then
    if existente.tipo = 'FUSION_PRODUCTOS' and existente.empresa_id = p_empresa_id and existente.local_id = p_local_id
       and existente.payload - 'resultado' = payload_norm then
      return (existente.payload->'resultado') || jsonb_build_object('replayed', true);
    end if;
    raise exception 'operation_id_conflict' using errcode = '23505';
  end if;

  -- La lista de productos de la empresa, bloqueada hasta el final.
  select k.value into v_lista from public.almacen_kv k
   where k.empresa_id = p_empresa_id and k.key = 'productos' and k.local_id is null
   for update;
  if v_lista is null or jsonb_typeof(v_lista) <> 'array' then
    raise exception 'producto_no_encontrado:%', v_origen using errcode = '22023';
  end if;
  select e into v_po from jsonb_array_elements(v_lista) e
   where e->>'id' = v_origen and coalesce(nullif(btrim(e->>'localId'), ''), p_local_id) = p_local_id limit 1;
  if v_po is null then raise exception 'producto_no_encontrado:%', v_origen using errcode = '22023'; end if;
  select e into v_pd from jsonb_array_elements(v_lista) e
   where e->>'id' = v_destino and coalesce(nullif(btrim(e->>'localId'), ''), p_local_id) = p_local_id limit 1;
  if v_pd is null then raise exception 'producto_no_encontrado:%', v_destino using errcode = '22023'; end if;
  if v_po->'activo' = 'false'::jsonb or nullif(btrim(coalesce(v_po->>'eliminadoEn', '')), '') is not null then
    raise exception 'producto_eliminado:%', v_origen using errcode = '22023';
  end if;
  if v_pd->'activo' = 'false'::jsonb or nullif(btrim(coalesce(v_pd->>'eliminadoEn', '')), '') is not null then
    raise exception 'producto_eliminado:%', v_destino using errcode = '22023';
  end if;
  if lower(btrim(coalesce(nullif(btrim(v_po->>'unidad'), ''), 'unidad')))
     <> lower(btrim(coalesce(nullif(btrim(v_pd->>'unidad'), ''), 'unidad'))) then
    raise exception 'unidades_distintas' using errcode = '22023',
      hint = 'Los dos productos tienen que contarse en la misma unidad.';
  end if;

  -- Dónde se usa todavía el origen (si se usa, no se fusiona).
  if exists (select 1 from public.almacen_kv k, jsonb_array_elements(case when jsonb_typeof(k.value) = 'array' then k.value else '[]'::jsonb end) f
              where k.empresa_id = p_empresa_id and k.key = 'fichasCosto'
                and (f->>'productoVinculadoId' = v_origen
                     or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(f->'componentes') = 'array' then f->'componentes' else '[]'::jsonb end) c
                                 where c->>'productoId' = v_origen))) then
    v_usos := v_usos || 'recetas'::text;
  end if;
  if exists (select 1 from public.almacen_kv k, jsonb_array_elements(case when jsonb_typeof(k.value) = 'array' then k.value else '[]'::jsonb end) f
              where k.empresa_id = p_empresa_id and k.key = 'pedidos'
                and lower(coalesce(f->>'estado', '')) not in ('recibido', 'completado', 'cancelado', 'anulado')
                and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(f->'items') = 'array' then f->'items' else '[]'::jsonb end) i
                             where i->>'productoId' = v_origen)) then
    v_usos := v_usos || 'pedidos'::text;
  end if;
  if exists (select 1 from public.almacen_kv k, jsonb_array_elements(case when jsonb_typeof(k.value) = 'array' then k.value else '[]'::jsonb end) f
              where k.empresa_id = p_empresa_id and k.key = 'encargos'
                and lower(coalesce(f->>'estado', '')) not in ('entregado', 'cancelado', 'devuelto')
                and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(f->'lineas') = 'array' then f->'lineas' else '[]'::jsonb end) l
                             where l->>'productoId' = v_origen)) then
    v_usos := v_usos || 'encargos'::text;
  end if;
  if exists (select 1 from public.almacen_kv k, jsonb_array_elements(case when jsonb_typeof(k.value) = 'array' then k.value else '[]'::jsonb end) f
              where k.empresa_id = p_empresa_id and k.key = 'freidoras' and f->>'productoAceiteId' = v_origen) then
    v_usos := v_usos || 'freidoras'::text;
  end if;
  if cardinality(v_usos) > 0 then
    raise exception 'producto_en_uso:%', array_to_string(v_usos, ',') using errcode = '22023',
      hint = 'Cambia primero el producto en esos sitios por el que se queda.';
  end if;

  -- Stock: los dos productos bloqueados en orden estable.
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s', p_empresa_id, p_local_id, least(v_origen, v_destino)), 0));
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s', p_empresa_id, p_local_id, greatest(v_origen, v_destino)), 0));
  select * into so from public.stock_ubicacion
   where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_origen for update;
  v_hay_so := found;
  select * into sd from public.stock_ubicacion
   where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_destino for update;
  v_hay_sd := found;
  if v_hay_so then
    v_mover_almacen := so.almacen;
    v_mover_piso := so.piso;
    v_cantidad := so.almacen + so.piso;
  end if;

  v_resultado := jsonb_build_object('ok', true, 'operationId', v_op, 'origen', v_origen, 'destino', v_destino,
                                    'cantidad', trim_scale(v_cantidad));
  insert into public.stock_operaciones(operation_id, tipo, empresa_id, local_id, producto_id, payload, actor_user_id)
  values (v_op, 'FUSION_PRODUCTOS', p_empresa_id, p_local_id, '__FUSION__',
          payload_norm || jsonb_build_object('resultado', v_resultado), auth.uid());

  if v_cantidad > 0 then
    if not v_hay_sd then
      insert into public.stock_ubicacion (empresa_id, local_id, producto_id, almacen, piso, minimo, fraccionable,
                                          precision_cantidad, local_operable, unidad)
      values (p_empresa_id, p_local_id, v_destino, 0, 0, 0, so.fraccionable, so.precision_cantidad, so.local_operable, so.unidad);
    end if;
    update public.stock_ubicacion set almacen = 0, piso = 0, updated_at = now()
     where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_origen;
    insert into public.movimientos_stock(operation_id, tipo, empresa_id, local_id, producto_id,
      delta_almacen, delta_piso, delta_total, cantidad, datos, actor_user_id)
    values (v_op, 'FUSION_PRODUCTOS', p_empresa_id, p_local_id, v_origen,
      -v_mover_almacen, -v_mover_piso, -v_cantidad, v_cantidad,
      jsonb_build_object('rol', 'sale', 'contraparte', v_destino, 'motivo', v_motivo), auth.uid());
    update public.stock_ubicacion set almacen = almacen + v_mover_almacen, piso = piso + v_mover_piso, updated_at = now()
     where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_destino;
    insert into public.movimientos_stock(operation_id, tipo, empresa_id, local_id, producto_id,
      delta_almacen, delta_piso, delta_total, cantidad, datos, actor_user_id)
    values (v_op, 'FUSION_PRODUCTOS', p_empresa_id, p_local_id, v_destino,
      v_mover_almacen, v_mover_piso, v_cantidad, v_cantidad,
      jsonb_build_object('rol', 'entra', 'contraparte', v_origen, 'motivo', v_motivo), auth.uid());
  end if;

  select almacen + piso, piso into v_total_destino, v_piso_destino from public.stock_ubicacion
   where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_destino;

  -- El origen deja de venderse en el TPV de este local (igual que al desactivar un producto).
  update public.catalogo_tpv_productos set activo = false, version = version + 1, updated_at = now()
   where empresa_id = p_empresa_id and local_id = p_local_id and producto_id = v_origen and activo;

  -- Lista de productos: el origen eliminado y apuntando al destino; stock como en el servidor.
  update public.almacen_kv k
     set value = (
       select jsonb_agg(
                case
                  when e->>'id' = v_origen and coalesce(nullif(btrim(e->>'localId'), ''), p_local_id) = p_local_id
                    then e || jsonb_build_object('activo', false, 'eliminadoEn', to_char(current_date, 'YYYY-MM-DD'),
                                                 'fusionadoEn', v_destino, 'stock', 0, 'stockPisoVenta', 0)
                  when e->>'id' = v_destino and coalesce(nullif(btrim(e->>'localId'), ''), p_local_id) = p_local_id
                       and v_total_destino is not null
                    then e || jsonb_build_object('stock', trim_scale(v_total_destino), 'stockPisoVenta', trim_scale(v_piso_destino))
                  else e
                end order by ord)
         from jsonb_array_elements(v_lista) with ordinality t(e, ord))
   where k.empresa_id = p_empresa_id and k.key = 'productos' and k.local_id is null;

  insert into public.inv35_productos_fusionados (empresa_id, local_id, origen_id, destino_id, operation_id, cantidad, motivo, actor_user_id)
  values (p_empresa_id, p_local_id, v_origen, v_destino, v_op, v_cantidad, v_motivo, auth.uid());

  return v_resultado || jsonb_build_object('replayed', false);
end;
$$;

revoke all on function public.inv35_fusionar_productos(text,text,text,text,text,text) from public, anon;
grant execute on function public.inv35_fusionar_productos(text,text,text,text,text,text) to authenticated;

do $postflight$
begin
  if to_regprocedure('public.inv35_fusionar_productos(text,text,text,text,text,text)') is null
     or to_regclass('public.inv35_productos_fusionados') is null then
    raise exception 'INV35_POSTFLIGHT:falta_algo';
  end if;
end
$postflight$;

commit;
