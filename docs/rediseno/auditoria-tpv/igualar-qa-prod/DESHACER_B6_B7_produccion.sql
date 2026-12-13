-- DESHACER B6 y B7 en PRODUCCIÓN: vuelve a dejar las 110 funciones y las 3 funciones antiguas como estaban
-- el 13/12 tras B5 (definiciones sacadas de la copia local fiel de producción). Sólo con autorización.
-- B6/B7 se aplicó en producción el 13/12: este archivo sigue valiendo para deshacerlo si hiciera falta.
-- Contiene CR a propósito; no lo conviertas. Candado ANTES: estado tras APLICAR_B6_B7. Candado DESPUÉS: huella tras B5.
begin;
do $candado$ declare h text; begin h := (select (select md5(string_agg(p.oid::regprocedure::text||'='||md5(pg_get_functiondef(p.oid))||'/'||coalesce(p.proacl::text,''), ';' order by p.oid::regprocedure::text collate "C")) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p'))||'|'||(select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p'))||'|'||(select md5(string_agg(table_schema||'.'||table_name||'.'||column_name||':'||data_type||':'||coalesce(numeric_precision::text,'')||':'||coalesce(numeric_scale::text,'')||':'||is_nullable||':'||coalesce(column_default,'')||':'||is_identity, ';' order by table_schema||'.'||table_name||'.'||column_name collate "C")) from information_schema.columns where table_schema in ('public','private'))||'|'||(select md5(string_agg(schemaname||'.'||tablename||'.'||policyname||':'||cmd||':'||array_to_string(roles,',')||':'||coalesce(qual,'')||':'||coalesce(with_check,''), ';' order by schemaname||'.'||tablename||'.'||policyname collate "C")) from pg_policies where schemaname in ('public','private'))||'|'||(select md5(string_agg(schemaname||'.'||indexname||':'||indexdef, ';' order by schemaname||'.'||indexname collate "C")) from pg_indexes where schemaname in ('public','private'))||'|'||(select md5(string_agg(t.tgrelid::regclass::text||'.'||t.tgname||':'||pg_get_triggerdef(t.oid), ';' order by t.tgrelid::regclass::text||'.'||t.tgname collate "C")) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and n.nspname in ('public','private'))||'|'||(select md5(string_agg(n.nspname||'.'||c.relname||':'||c.relkind::text||':'||coalesce(c.relacl::text,'')||':'||c.relrowsecurity::text, ';' order by n.nspname||'.'||c.relname collate "C")) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and c.relkind in ('r','v','m','S','p'))); if h <> '3858e93c58a51fb7f627d66673b11f86|527|5af0aab3962a940baacbb39fe8b936ac|2769d5b65867dca0e02f978a5edbbc39|82393bc219450da981425dba5df25cf3|c1fff4f13b4bccc0c1b69bed3a9f7c63|98752998b0f17a889d6e2b71464ccf42' then raise exception 'DESHACER B6/B7 candado ANTES: %', h; end if; end $candado$;
set local check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.anular_venta_tpv(p_venta_id text, p_motivo text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_fila public.almacen_kv%rowtype;
  v_productos jsonb;
  v_linea record;
  v_producto jsonb;
  v_producto_id text;
  v_cantidad numeric;
  v_stock numeric;
  v_deficit numeric;
  v_stock_piso numeric;
  v_teorico_antes numeric;
  v_teorico_despues numeric;
  v_afecta_piso boolean;
  v_movimiento_id text;
  v_operacion_anulacion text;
  v_movimientos jsonb := '[]'::jsonb;
  v_resultado jsonb := '{}'::jsonb;
  v_num_lineas integer := 0;
  v_local_id text := null;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', 'No autenticado');
  end if;

  if not exists (
    select 1
    from public.perfiles p
    where p.user_id = auth.uid()
      and p.activo = true
      and p.rol in ('Propietario', 'Encargado')
  ) then
    return jsonb_build_object('ok', false, 'error', 'No tienes permiso para anular ventas');
  end if;

  if p_venta_id is null or btrim(p_venta_id) = '' then
    return jsonb_build_object('ok', false, 'error', 'Identificador de venta inválido');
  end if;

  v_operacion_anulacion := 'ANULA:' || p_venta_id;

  -- Serializa cambios de stock con ventas concurrentes.
  select *
    into v_fila
  from public.almacen_kv
  where key = 'productos'
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'No se encontró la colección de productos');
  end if;

  v_productos := v_fila.value;

  -- La venta original debe existir y tener al menos una salida real.
  if not exists (
    select 1
    from public.movimientos_registro mr
    where coalesce(mr.datos->>'operationId', mr.datos->>'ventaId', mr.datos->>'documentoOrigenId') = p_venta_id
      and upper(coalesce(mr.datos->>'tipo','')) in ('VENTA','SALIDA')
      and coalesce((mr.datos->>'cantidad')::numeric, 0) < 0
      and not (mr.datos ? 'anulaVentaId')
  ) then
    return jsonb_build_object('ok', false, 'error', 'No se han encontrado líneas activas de esa venta');
  end if;

  -- Idempotencia semántica: no admite una segunda reversión aunque cambie el cliente.
  if exists (
    select 1
    from public.movimientos_registro mr
    where mr.datos->>'anulaVentaId' = p_venta_id
       or exists (
         select 1
         from public.movimientos_registro orig
         where coalesce(orig.datos->>'operationId', orig.datos->>'ventaId', orig.datos->>'documentoOrigenId') = p_venta_id
           and mr.datos->>'revierteMovimientoId' = orig.id
       )
  ) then
    return jsonb_build_object('ok', false, 'error', 'Esa venta ya estaba anulada', 'yaExistia', true);
  end if;

  -- Calcula todos los cambios antes de reservar la operación.
  for v_linea in
    select mr.id, mr.fecha, mr.datos
    from public.movimientos_registro mr
    where coalesce(mr.datos->>'operationId', mr.datos->>'ventaId', mr.datos->>'documentoOrigenId') = p_venta_id
      and upper(coalesce(mr.datos->>'tipo','')) in ('VENTA','SALIDA')
      and coalesce((mr.datos->>'cantidad')::numeric, 0) < 0
      and not (mr.datos ? 'anulaVentaId')
    order by mr.creado_en, mr.id
  loop
    v_producto_id := v_linea.datos->>'productoId';
    v_cantidad := abs(coalesce((v_linea.datos->>'cantidad')::numeric, 0));
    if v_producto_id is null or btrim(v_producto_id) = '' or v_cantidad <= 0 then
      return jsonb_build_object('ok', false, 'error', 'La venta contiene una línea inválida');
    end if;

    select elem
      into v_producto
    from jsonb_array_elements(v_productos) elem
    where elem->>'id' = v_producto_id;

    if v_producto is null then
      return jsonb_build_object('ok', false, 'error', 'Producto de la venta no encontrado', 'productoId', v_producto_id);
    end if;

    if v_resultado ? v_producto_id then
      v_stock := coalesce((v_resultado->v_producto_id->>'stock')::numeric, 0);
      v_deficit := coalesce((v_resultado->v_producto_id->>'deficitPendiente')::numeric, 0);
      v_stock_piso := coalesce((v_resultado->v_producto_id->>'stockPisoVenta')::numeric, 0);
    else
      v_stock := coalesce((v_producto->>'stock')::numeric, 0);
      v_deficit := coalesce((v_producto->>'deficitPendiente')::numeric, 0);
      v_stock_piso := coalesce((v_producto->>'stockPisoVenta')::numeric, 0);
    end if;

    v_teorico_antes := v_stock - v_deficit;
    v_teorico_despues := v_teorico_antes + v_cantidad;
    v_afecta_piso := coalesce((v_linea.datos->>'afectaStockPisoVenta')::boolean, true);

    v_resultado := jsonb_set(
      v_resultado,
      array[v_producto_id],
      jsonb_build_object(
        'stock', greatest(0, v_teorico_despues),
        'deficitPendiente', greatest(0, -v_teorico_despues),
        'stockPisoVenta', case when v_afecta_piso then greatest(0, v_stock_piso + v_cantidad) else v_stock_piso end
      ),
      true
    );

    v_movimiento_id := gen_random_uuid()::text;
    if v_local_id is null then v_local_id := nullif(v_linea.datos->>'localId',''); end if;

    v_movimientos := v_movimientos || jsonb_build_array(
      jsonb_build_object(
        'id', v_movimiento_id,
        'operationId', v_operacion_anulacion,
        'productoId', v_producto_id,
        'localId', nullif(v_linea.datos->>'localId',''),
        'cantidad', v_cantidad,
        'tipo', 'VENTA',
        'fecha', current_date::text,
        'origen', 'anularVentaAtomica',
        'documentoOrigenId', p_venta_id,
        'afectaStockTotal', true,
        'afectaStockPisoVenta', v_afecta_piso,
        'stockAnterior', greatest(0, v_teorico_antes),
        'stockPosterior', greatest(0, v_teorico_despues),
        'revierteMovimientoId', v_linea.id,
        'anulaVentaId', p_venta_id,
        'motivo', 'Anulación de venta' || case when btrim(coalesce(p_motivo,'')) <> '' then ' · ' || btrim(p_motivo) else '' end,
        'costoUnitario', v_linea.datos->'costoUnitario',
        'ingresoUnitario', case when v_linea.datos ? 'ingresoUnitario' then to_jsonb(-abs(coalesce((v_linea.datos->>'ingresoUnitario')::numeric,0))) else 'null'::jsonb end,
        'ivaVentaAplicado', v_linea.datos->'ivaVentaAplicado',
        'medioPago', nullif(v_linea.datos->>'medioPago',''),
        'detallePago', v_linea.datos->'detallePago',
        'referencia', 'Anulación ' || p_venta_id
      )
    );
    v_num_lineas := v_num_lineas + 1;
  end loop;

  if v_num_lineas = 0 then
    return jsonb_build_object('ok', false, 'error', 'No hay líneas que anular');
  end if;

  begin
    insert into public.operaciones_procesadas(operation_id)
    values (v_operacion_anulacion);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'Esa venta ya estaba anulada', 'yaExistia', true);
  end;

  select jsonb_agg(
    case when v_resultado ? (elem->>'id') then elem || (v_resultado->(elem->>'id')) else elem end
  )
  into v_productos
  from jsonb_array_elements(v_productos) elem;

  update public.almacen_kv
  set value = v_productos
  where key = 'productos';

  for v_linea in select null::text as id, null::date as fecha, elem as datos from jsonb_array_elements(v_movimientos) elem
  loop
    insert into public.movimientos_registro(id, fecha, datos)
    values (v_linea.datos->>'id', current_date, v_linea.datos);
  end loop;

  return jsonb_build_object(
    'ok', true,
    'yaExistia', false,
    'ventaId', p_venta_id,
    'operationId', v_operacion_anulacion,
    'lineasAnuladas', v_num_lineas,
    'localId', v_local_id
  );
end;
$function$
;
revoke all on function anular_venta_tpv(text,text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.descontar_stock(p_producto_id text, p_cantidad numeric, p_venta_id text, p_movimiento jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
        declare
          v_fila almacen_kv%rowtype;
            v_productos jsonb;
              v_producto jsonb;
                v_stock_actual numeric;
                  v_nuevo_stock numeric;
                    v_nuevos_productos jsonb;
                    begin
                      if p_cantidad is null or p_cantidad <= 0 then
                          return jsonb_build_object('ok', false, 'error', 'Cantidad inválida');
                            end if;

                              select * into v_fila from almacen_kv where key = 'productos' for update;
                                if not found then
                                    return jsonb_build_object('ok', false, 'error', 'No se encontró la colección de productos');
                                      end if;

                                        v_productos := v_fila.value;
                                          select elem into v_producto
                                              from jsonb_array_elements(v_productos) elem
                                                  where elem->>'id' = p_producto_id;

                                                    if v_producto is null then
                                                        return jsonb_build_object('ok', false, 'error', 'Producto no encontrado');
                                                          end if;

                                                            v_stock_actual := coalesce((v_producto->>'stock')::numeric, 0);

                                                              if v_stock_actual < p_cantidad then
                                                                  return jsonb_build_object('ok', false, 'error', 'Stock insuficiente', 'disponible', v_stock_actual);
                                                                    end if;

                                                                      v_nuevo_stock := v_stock_actual - p_cantidad;

                                                                        select jsonb_agg(
                                                                            case when elem->>'id' = p_producto_id
                                                                                  then jsonb_set(elem, '{stock}', to_jsonb(v_nuevo_stock))
                                                                                        else elem
                                                                                            end
                                                                                              ) into v_nuevos_productos
                                                                                                from jsonb_array_elements(v_productos) elem;

                                                                                                  update almacen_kv set value = v_nuevos_productos where key = 'productos';

                                                                                                    insert into movimientos_registro (id, fecha, datos)
                                                                                                      values (
                                                                                                          gen_random_uuid()::text,
                                                                                                              current_date,
                                                                                                                  p_movimiento || jsonb_build_object(
                                                                                                                        'id', gen_random_uuid()::text,
                                                                                                                              'productoId', p_producto_id,
                                                                                                                                    'tipo', 'salida',
                                                                                                                                          'cantidad', p_cantidad,
                                                                                                                                                'ventaId', p_venta_id,
                                                                                                                                                      'fecha', current_date::text
                                                                                                                                                          )
                                                                                                                                                            );

                                                                                                                                                              return jsonb_build_object('ok', true, 'nuevoStock', v_nuevo_stock);
                                                                                                                                                              end;
                                                                                                                                                              $function$
;
revoke all on function descontar_stock(text,numeric,text,jsonb) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.descontar_stock_carrito(p_lineas jsonb, p_venta_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
      declare
        v_fila public.almacen_kv%rowtype;
          v_productos jsonb;
            v_linea jsonb;
              v_producto jsonb;
                v_stock numeric;
                  v_deficit numeric;
                    v_stock_piso numeric;
                      v_teorico_antes numeric;
                        v_teorico_despues numeric;
                          v_cantidad numeric;
                            v_producto_id text;
                              v_movimiento_id text;
                                v_resultado jsonb := '{}'::jsonb;
                                  v_movimientos jsonb := '[]'::jsonb;
                                  begin
                                    -- 1. Autenticación y autorización real dentro del SECURITY DEFINER
                                      if auth.uid() is null then
                                          return jsonb_build_object(
                                                'ok', false,
                                                      'error', 'No autenticado'
                                                          );
                                                            end if;

                                                              if not exists (
                                                                  select 1
                                                                      from public.perfiles p
                                                                          where p.user_id = auth.uid()
                                                                                and p.activo = true
                                                                                      and p.rol in (
                                                                                              'Propietario',
                                                                                                      'Encargado',
                                                                                                              'Básico',
                                                                                                                      'Camarero/a',
                                                                                                                              'Cajero/a'
                                                                                                                                    )
                                                                                                                                      ) then
                                                                                                                                          return jsonb_build_object(
                                                                                                                                                'ok', false,
                                                                                                                                                      'error', 'No tienes permiso para registrar ventas'
                                                                                                                                                          );
                                                                                                                                                            end if;

                                                                                                                                                              -- 2. Validación básica
                                                                                                                                                                if p_venta_id is null or btrim(p_venta_id) = '' then
                                                                                                                                                                    return jsonb_build_object(
                                                                                                                                                                          'ok', false,
                                                                                                                                                                                'error', 'Identificador de venta inválido'
                                                                                                                                                                                    );
                                                                                                                                                                                      end if;

                                                                                                                                                                                        if p_lineas is null
                                                                                                                                                                                             or jsonb_typeof(p_lineas) <> 'array'
                                                                                                                                                                                                  or jsonb_array_length(p_lineas) = 0 then
                                                                                                                                                                                                      return jsonb_build_object(
                                                                                                                                                                                                            'ok', false,
                                                                                                                                                                                                                  'error', 'La venta no contiene productos'
                                                                                                                                                                                                                      );
                                                                                                                                                                                                                        end if;

                                                                                                                                                                                                                          -- Bloqueo de productos durante el cálculo
                                                                                                                                                                                                                            select *
                                                                                                                                                                                                                              into v_fila
                                                                                                                                                                                                                                from public.almacen_kv
                                                                                                                                                                                                                                  where key = 'productos'
                                                                                                                                                                                                                                    for update;

                                                                                                                                                                                                                                      if not found then
                                                                                                                                                                                                                                          return jsonb_build_object(
                                                                                                                                                                                                                                                'ok', false,
                                                                                                                                                                                                                                                      'error', 'No se encontró la colección de productos'
                                                                                                                                                                                                                                                          );
                                                                                                                                                                                                                                                            end if;

                                                                                                                                                                                                                                                              v_productos := v_fila.value;

                                                                                                                                                                                                                                                                -- 3. Validar y calcular TODO antes de marcar la operación como procesada
                                                                                                                                                                                                                                                                  for v_linea in
                                                                                                                                                                                                                                                                      select * from jsonb_array_elements(p_lineas)
                                                                                                                                                                                                                                                                        loop
                                                                                                                                                                                                                                                                            v_producto_id := v_linea->>'productoId';

                                                                                                                                                                                                                                                                                if v_producto_id is null or btrim(v_producto_id) = '' then
                                                                                                                                                                                                                                                                                      return jsonb_build_object(
                                                                                                                                                                                                                                                                                              'ok', false,
                                                                                                                                                                                                                                                                                                      'error', 'Producto inválido'
                                                                                                                                                                                                                                                                                                            );
                                                                                                                                                                                                                                                                                                                end if;

                                                                                                                                                                                                                                                                                                                    begin
                                                                                                                                                                                                                                                                                                                          v_cantidad := (v_linea->>'cantidad')::numeric;
                                                                                                                                                                                                                                                                                                                              exception
                                                                                                                                                                                                                                                                                                                                    when invalid_text_representation then
                                                                                                                                                                                                                                                                                                                                            return jsonb_build_object(
                                                                                                                                                                                                                                                                                                                                                      'ok', false,
                                                                                                                                                                                                                                                                                                                                                                'error', 'Cantidad inválida',
                                                                                                                                                                                                                                                                                                                                                                          'productoId', v_producto_id
                                                                                                                                                                                                                                                                                                                                                                                  );
                                                                                                                                                                                                                                                                                                                                                                                      end;

                                                                                                                                                                                                                                                                                                                                                                                          if v_cantidad is null or v_cantidad <= 0 then
                                                                                                                                                                                                                                                                                                                                                                                                return jsonb_build_object(
                                                                                                                                                                                                                                                                                                                                                                                                        'ok', false,
                                                                                                                                                                                                                                                                                                                                                                                                                'error', 'Cantidad inválida',
                                                                                                                                                                                                                                                                                                                                                                                                                        'productoId', v_producto_id
                                                                                                                                                                                                                                                                                                                                                                                                                              );
                                                                                                                                                                                                                                                                                                                                                                                                                                  end if;

                                                                                                                                                                                                                                                                                                                                                                                                                                      select elem
                                                                                                                                                                                                                                                                                                                                                                                                                                          into v_producto
                                                                                                                                                                                                                                                                                                                                                                                                                                              from jsonb_array_elements(v_productos) elem
                                                                                                                                                                                                                                                                                                                                                                                                                                                  where elem->>'id' = v_producto_id;

                                                                                                                                                                                                                                                                                                                                                                                                                                                      if v_producto is null then
                                                                                                                                                                                                                                                                                                                                                                                                                                                            return jsonb_build_object(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                    'ok', false,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                            'error', 'Producto no encontrado',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    'productoId', v_producto_id
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          );
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              end if;

                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  if v_resultado ? v_producto_id then
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        v_stock :=
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                (v_resultado->v_producto_id->>'stock')::numeric;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      v_deficit :=
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              (v_resultado->v_producto_id->>'deficitPendiente')::numeric;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    v_stock_piso :=
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            (v_resultado->v_producto_id->>'stockPisoVenta')::numeric;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                else
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      v_stock := coalesce((v_producto->>'stock')::numeric, 0);
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            v_deficit := coalesce((v_producto->>'deficitPendiente')::numeric, 0);
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  v_stock_piso := coalesce((v_producto->>'stockPisoVenta')::numeric, 0);
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      end if;

                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          v_teorico_antes := v_stock - v_deficit;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              v_teorico_despues := v_teorico_antes - v_cantidad;

                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  v_resultado := jsonb_set(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        v_resultado,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              array[v_producto_id],
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    jsonb_build_object(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            'stock', greatest(0, v_teorico_despues),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    'deficitPendiente', greatest(0, -v_teorico_despues),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            'stockPisoVenta', greatest(0, v_stock_piso - v_cantidad)
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  ),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        true
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            );

                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                v_movimiento_id := gen_random_uuid()::text;

                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    v_movimientos := v_movimientos || jsonb_build_array(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          jsonb_build_object(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  'id', v_movimiento_id,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          'operationId', p_venta_id,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  'productoId', v_producto_id,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          'cantidad', -v_cantidad,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  'tipo', 'VENTA',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          'fecha', current_date::text,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  'origen', 'venderCarrito',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          'documentoOrigenId', p_venta_id,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  'afectaStockTotal', true,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          'afectaStockPisoVenta', true,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  'stockAnterior', greatest(0, v_teorico_antes),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          'stockPosterior', greatest(0, v_teorico_despues),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  'motivo', 'Venta rápida (online)',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          'localId', nullif(v_linea->>'localId', ''),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          'costoUnitario', v_linea->'costoUnitario',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          'ingresoUnitario', v_linea->'ingresoUnitario',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          'ivaVentaAplicado', v_linea->'ivaVentaAplicado',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          'medioPago', nullif(v_linea->>'medioPago', ''),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          'detallePago', v_linea->'detallePago',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          'referencia', nullif(v_linea->>'referencia', '')
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        )
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            );
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              end loop;

                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                -- 4. Solo después de validar todo se reserva el ID de operación
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  begin
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      insert into public.operaciones_procesadas(operation_id)
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          values (p_venta_id);
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            exception
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                when unique_violation then
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      return jsonb_build_object(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              'ok', true,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      'yaExistia', true
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            );
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              end;

                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                -- 5. Aplicar el nuevo stock
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  select jsonb_agg(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      case
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            when v_resultado ? (elem->>'id')
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    then elem || (v_resultado->(elem->>'id'))
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          else elem
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              end
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                )
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  into v_productos
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    from jsonb_array_elements(v_productos) elem;

                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      update public.almacen_kv
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        set value = v_productos
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          where key = 'productos';

                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            -- 6. Registrar movimientos
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              for v_linea in
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  select * from jsonb_array_elements(v_movimientos)
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    loop
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        insert into public.movimientos_registro(id, fecha, datos)
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            values (
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  v_linea->>'id',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        current_date,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              v_linea
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  );
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    end loop;

                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      return jsonb_build_object(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          'ok', true,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              'yaExistia', false
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                );
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                end;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                $function$
;
revoke all on function descontar_stock_carrito(jsonb,text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.abc_abrir_incidencia_cobro(p_operation_id text, p_empresa_id text, p_local_id text, p_intento_id uuid, p_motivo text, p_provider_code text DEFAULT NULL::text, p_provider_reference text DEFAULT NULL::text, p_evidencia jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_operation text:=btrim(coalesce(p_operation_id,''));
  v_motivo text:=btrim(coalesce(p_motivo,''));
  v_provider text:=nullif(btrim(coalesce(p_provider_code,'')),'');
  v_reference text:=nullif(btrim(coalesce(p_provider_reference,'')),'');
  v_evidence jsonb:=coalesce(p_evidencia,'{}'::jsonb);
  v_request jsonb; v_cmd jsonb; v_result jsonb;
  v_estado text; v_provider_db text; v_reference_db text; v_p603 uuid;
  v_medio text; v_pago_estado text; v_checkout_id uuid; v_cuenta_id uuid;
  v_importe numeric; v_operating_day date; v_terminal uuid;
  v_incident public.abc_cobro_incidencias%rowtype;
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_INICIAR') then
    raise exception 'abc_cobro_no_autorizado';
  end if;
  if v_operation='' then raise exception 'operation_id_requerido'; end if;
  if p_intento_id is null then raise exception 'intento_id_requerido'; end if;
  if v_motivo='' then raise exception 'motivo_requerido'; end if;
  if jsonb_typeof(v_evidence)<>'object' then raise exception 'evidencia_invalida'; end if;
  if v_evidence ?| array['pan','PAN','cvv','CVV','card_number','numero_tarjeta'] then
    raise exception 'evidencia_datos_tarjeta_prohibidos';
  end if;

  select i.estado,i.provider_code,i.provider_reference,i.pago_id,
         p.medio,p.estado,p.checkout_id,p.importe_objetivo,
         c.cuenta_id,c.operating_day
    into v_estado,v_provider_db,v_reference_db,v_p603,
         v_medio,v_pago_estado,v_checkout_id,v_importe,
         v_cuenta_id,v_operating_day
    from public.pago_intentos i
    join public.pagos p on p.empresa_id=i.empresa_id and p.local_id=i.local_id and p.id=i.pago_id
    join public.checkouts c on c.empresa_id=p.empresa_id and c.local_id=p.local_id and c.id=p.checkout_id
   where i.empresa_id=p_empresa_id and i.local_id=p_local_id and i.id=p_intento_id
   for update;
  if not found then raise exception 'intento_no_encontrado'; end if;
  if v_medio='EFECTIVO' then raise exception 'efectivo_usa_confirmacion_local'; end if;
  if v_estado not in ('PENDIENTE','AUTORIZADO','DESCONOCIDO')
     or v_pago_estado not in ('PENDIENTE','AUTORIZADO','DESCONOCIDO') then
    raise exception 'cobro_no_incierto';
  end if;
  if v_provider_db is not null and v_provider is not null and v_provider_db<>v_provider then
    raise exception 'provider_reference_conflict';
  end if;
  if v_reference_db is not null and v_reference is not null and v_reference_db<>v_reference then
    raise exception 'provider_reference_conflict';
  end if;
  v_provider:=coalesce(v_provider,v_provider_db);
  v_reference:=coalesce(v_reference,v_reference_db);

  select terminal_id into v_terminal from public.abc_operaciones where operation_id=(select abc_command_id from public.pago_intentos where id=p_intento_id);
  v_request:=jsonb_build_object('intento_id',p_intento_id,'motivo',v_motivo,
    'provider_code',v_provider,'provider_reference',v_reference,'evidencia',v_evidence);
  v_cmd:=private.abc_operacion_iniciar(v_operation,p_empresa_id,p_local_id,'ABC_ABRIR_INCIDENCIA_COBRO',v_request,v_terminal);
  if coalesce((v_cmd->>'replayed')::boolean,false) then return coalesce(v_cmd->'resultado',v_cmd); end if;

  select * into v_incident
    from public.abc_cobro_incidencias
   where empresa_id=p_empresa_id and local_id=p_local_id and intento_id=p_intento_id and estado='ABIERTA'
   for update;
  if found then raise exception 'cobro_incidencia_ya_abierta'; end if;

  insert into public.abc_cobro_incidencias(
    empresa_id,local_id,intento_id,operation_id,motivo,provider_code,provider_reference,evidencia,created_by
  ) values (
    p_empresa_id,p_local_id,p_intento_id,v_operation,v_motivo,v_provider,v_reference,v_evidence,auth.uid()
  ) returning * into v_incident;

  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,
    actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,v_operation,'PAGO',v_p603::text,'COBRO_INCIDENCIA_ABIERTA',
    jsonb_build_object('incidencia_id',v_incident.id,'intento_id',p_intento_id,
      'motivo',v_motivo,'provider_code',v_provider,'provider_reference',v_reference),
    auth.uid(),v_terminal,now(),v_operating_day
  );

  v_result:=jsonb_build_object('ok',true,'incidencia_id',v_incident.id,'intento_id',p_intento_id,
    'pago_id',v_p603,'cuenta_id',v_cuenta_id,'estado','ABIERTA','importe',v_importe,
    'provider_code',v_provider,'provider_reference',v_reference);
  perform private.abc_operacion_completar(v_operation,v_result);
  return v_result;
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_apariencia_delegar(p_empresa_id text, p_rol text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_rol text := nullif(btrim(coalesce(p_rol, '')), '');
begin
  if not private.abc_apariencia_es_propietario(p_empresa_id) then
    raise exception 'apariencia_no_autorizada';
  end if;
  if v_rol is null then raise exception 'apariencia_rol_requerido'; end if;
  if v_rol = 'Propietario' then raise exception 'apariencia_rol_no_delegable'; end if;
  if not private.abc_apariencia_rol_existe(p_empresa_id, v_rol) then
    raise exception 'apariencia_rol_inexistente';
  end if;

  insert into public.apariencia_delegaciones(empresa_id, rol, concedido_por)
  values (p_empresa_id, v_rol, auth.uid())
  on conflict (empresa_id, rol) do nothing;

  if found then
    insert into public.apariencia_delegacion_eventos(empresa_id, rol, accion, actor_user_id)
    values (p_empresa_id, v_rol, 'ALTA', auth.uid());
  end if;

  return public.abc_apariencia_listar_delegaciones(p_empresa_id);
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_apariencia_guardar(p_empresa_id text, p_revision_leida bigint, p_diseno text, p_paleta text, p_colores jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actual   public.apariencia_empresa%rowtype;
  v_siguiente bigint;
  v_anterior jsonb;
begin
  if not private.abc_apariencia_puede_aplicar(p_empresa_id) then
    raise exception 'apariencia_no_autorizada';
  end if;
  if p_diseno not in ('oliva','claro','pulso','patio','rumbo','sello','orbita','ascua','pase') then
    raise exception 'apariencia_diseno_no_registrado';
  end if;
  if not private.abc_apariencia_colores_validos(p_colores) then
    raise exception 'apariencia_colores_invalidos';
  end if;

  select * into v_actual from public.apariencia_empresa
   where empresa_id = p_empresa_id for update;

  if found then
    if p_revision_leida is null or p_revision_leida <> v_actual.revision then
      raise exception 'apariencia_revision_obsoleta'
        using detail = 'revision_vigente=' || v_actual.revision;
    end if;
    v_siguiente := v_actual.revision + 1;
    v_anterior := jsonb_build_object(
      'diseno', v_actual.diseno, 'paleta', v_actual.paleta, 'colores', v_actual.colores,
      'revision', v_actual.revision, 'actualizado_por', v_actual.actualizado_por,
      'actualizado_en', v_actual.actualizado_en
    );
    update public.apariencia_empresa
       set diseno = p_diseno, paleta = p_paleta, colores = p_colores,
           revision = v_siguiente, anterior = v_anterior,
           actualizado_por = auth.uid(), actualizado_en = now()
     where empresa_id = p_empresa_id;
  else
    if p_revision_leida is not null then
      raise exception 'apariencia_revision_obsoleta' using detail = 'sin_configuracion_previa';
    end if;
    v_siguiente := 1;
    v_anterior := null;
    insert into public.apariencia_empresa(
      empresa_id, diseno, paleta, colores, revision, anterior, actualizado_por, actualizado_en)
    values (p_empresa_id, p_diseno, p_paleta, p_colores, 1, null, auth.uid(), now());
  end if;

  insert into public.apariencia_revisiones(
    empresa_id, revision, diseno, paleta, colores, accion, actor_user_id)
  values (p_empresa_id, v_siguiente, p_diseno, p_paleta, p_colores, 'APLICAR', auth.uid());

  return public.abc_apariencia_leer(p_empresa_id);
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_apariencia_leer(p_empresa_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_fila public.apariencia_empresa%rowtype;
begin
  if auth.uid() is null or private.abc_apariencia_rol(p_empresa_id) is null then
    raise exception 'apariencia_no_autorizada';
  end if;

  select * into v_fila from public.apariencia_empresa where empresa_id = p_empresa_id;
  if not found then
    return jsonb_build_object(
      'ok', true, 'existe', false,
      'puede_aplicar', private.abc_apariencia_puede_aplicar(p_empresa_id)
    );
  end if;

  return jsonb_build_object(
    'ok', true, 'existe', true,
    'diseno', v_fila.diseno, 'paleta', v_fila.paleta, 'colores', v_fila.colores,
    'revision', v_fila.revision, 'anterior', v_fila.anterior,
    'actualizado_por', v_fila.actualizado_por, 'actualizado_en', v_fila.actualizado_en,
    'puede_aplicar', private.abc_apariencia_puede_aplicar(p_empresa_id)
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_apariencia_listar_delegaciones(p_empresa_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_filas jsonb;
begin
  if not private.abc_apariencia_es_propietario(p_empresa_id) then
    raise exception 'apariencia_no_autorizada';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'rol', d.rol,
           'concedido_por', d.concedido_por,
           'concedido_en', d.concedido_en
         ) order by d.rol), '[]'::jsonb)
    into v_filas
    from public.apariencia_delegaciones d
   where d.empresa_id = p_empresa_id;

  return jsonb_build_object(
    'ok', true,
    'delegaciones', v_filas,
    'cargos', coalesce((
      select jsonb_agg(distinct m.rol order by m.rol)
        from public.membresias_usuario m
       where m.empresa_id = p_empresa_id and m.activo = true and m.rol <> 'Propietario'
    ), '[]'::jsonb)
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_apariencia_restaurar(p_empresa_id text, p_revision_leida bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actual public.apariencia_empresa%rowtype;
  v_prev   jsonb;
  v_sig    bigint;
begin
  if not private.abc_apariencia_puede_aplicar(p_empresa_id) then
    raise exception 'apariencia_no_autorizada';
  end if;

  select * into v_actual from public.apariencia_empresa
   where empresa_id = p_empresa_id for update;
  if not found then raise exception 'apariencia_sin_configuracion'; end if;
  if p_revision_leida is null or p_revision_leida <> v_actual.revision then
    raise exception 'apariencia_revision_obsoleta'
      using detail = 'revision_vigente=' || v_actual.revision;
  end if;

  v_prev := v_actual.anterior;
  if v_prev is null then raise exception 'apariencia_sin_revision_anterior'; end if;
  v_sig := v_actual.revision + 1;

  update public.apariencia_empresa
     set diseno = v_prev->>'diseno',
         paleta = nullif(v_prev->>'paleta',''),
         colores = case when jsonb_typeof(v_prev->'colores')='object' then v_prev->'colores' else null end,
         revision = v_sig,
         anterior = jsonb_build_object(
           'diseno', v_actual.diseno, 'paleta', v_actual.paleta, 'colores', v_actual.colores,
           'revision', v_actual.revision, 'actualizado_por', v_actual.actualizado_por,
           'actualizado_en', v_actual.actualizado_en),
         actualizado_por = auth.uid(),
         actualizado_en = now()
   where empresa_id = p_empresa_id;

  insert into public.apariencia_revisiones(
    empresa_id, revision, diseno, paleta, colores, accion, actor_user_id)
  values (p_empresa_id, v_sig, v_prev->>'diseno', nullif(v_prev->>'paleta',''),
          case when jsonb_typeof(v_prev->'colores')='object' then v_prev->'colores' else null end,
          'RESTAURAR', auth.uid());

  return public.abc_apariencia_leer(p_empresa_id);
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_apariencia_retirar_delegacion(p_empresa_id text, p_rol text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_rol text := nullif(btrim(coalesce(p_rol, '')), '');
begin
  if not private.abc_apariencia_es_propietario(p_empresa_id) then
    raise exception 'apariencia_no_autorizada';
  end if;
  if v_rol is null then raise exception 'apariencia_rol_requerido'; end if;

  delete from public.apariencia_delegaciones
   where empresa_id = p_empresa_id and rol = v_rol;

  if found then
    insert into public.apariencia_delegacion_eventos(empresa_id, rol, accion, actor_user_id)
    values (p_empresa_id, v_rol, 'BAJA', auth.uid());
  end if;

  return public.abc_apariencia_listar_delegaciones(p_empresa_id);
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_asignar_cargo(p_operation_id text, p_empresa_id text, p_local_id text, p_empleado_id text, p_cargo_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empleado public.empleados%rowtype;
  v_cargo public.abc_cargos%rowtype;
  v_asignacion public.abc_cargo_asignaciones%rowtype;
begin
  perform private.pm13_cargo_validar_contexto(p_empresa_id, p_local_id);
  select * into v_empleado
    from public.empleados e
   where e.id = p_empleado_id
     and e.empresa_id = p_empresa_id
     and e.local_id = p_local_id
     and e.estado = 'activo'
   for share;
  if not found then raise exception 'cargo_empleado_no_disponible'; end if;
  select * into v_cargo
    from public.abc_cargos c
   where c.id = p_cargo_id
     and c.empresa_id = p_empresa_id
     and c.activo = true
   for share;
  if not found then raise exception 'cargo_no_disponible'; end if;

  if exists (
    select 1 from public.abc_cargo_asignaciones a
     where a.empresa_id = p_empresa_id and a.local_id = p_local_id
       and a.empleado_id = p_empleado_id and a.cargo_id = p_cargo_id and a.activo = true
  ) then
    select * into v_asignacion
      from public.abc_cargo_asignaciones a
     where a.empresa_id = p_empresa_id and a.local_id = p_local_id
       and a.empleado_id = p_empleado_id and a.cargo_id = p_cargo_id and a.activo = true
     order by a.created_at desc limit 1;
    return jsonb_build_object('ok', true, 'ya_asignado', true, 'asignacion', to_jsonb(v_asignacion));
  end if;

  update public.abc_cargo_asignaciones
     set activo = false, asignado_hasta = now(), updated_by = auth.uid(), updated_at = now()
   where empresa_id = p_empresa_id and local_id = p_local_id and empleado_id = p_empleado_id and activo = true;

  insert into public.abc_cargo_asignaciones(empresa_id, local_id, empleado_id, cargo_id, created_by, updated_by)
  values (p_empresa_id, p_local_id, p_empleado_id, p_cargo_id, auth.uid(), auth.uid())
  returning * into v_asignacion;
  perform private.pm13_cargo_auditar('CARGO_ASIGNADO', p_empresa_id, p_local_id, jsonb_build_object('asignacionId', v_asignacion.id, 'empleadoId', p_empleado_id, 'cargoId', p_cargo_id, 'operationId', p_operation_id));
  return jsonb_build_object('ok', true, 'asignacion', to_jsonb(v_asignacion));
exception
  when unique_violation then raise exception 'cargo_asignacion_ya_existe';
end
$function$
;

CREATE OR REPLACE FUNCTION public.abc_cerrar_cuentas_sin_actividad(p_operation_id text, p_empresa_id text, p_local_id text, p_sin_pedido_minutos integer DEFAULT 60)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_minutos integer := greatest(coalesce(p_sin_pedido_minutos, 60), 15);
  v_dia date;
  v_cmd jsonb;
  v_cuenta record;
  v_cerradas uuid[] := array[]::uuid[];
  v_omitidas integer := 0;
  v_version bigint;
  v_motivo text;
  v_resultado jsonb;
begin
  if auth.uid() is null then raise exception 'abc_no_autenticado'; end if;
  if nullif(btrim(coalesce(p_operation_id, '')), '') is null
     or nullif(btrim(coalesce(p_empresa_id, '')), '') is null
     or nullif(btrim(coalesce(p_local_id, '')), '') is null then
    raise exception 'cuentas_limpieza_parametros_invalidos';
  end if;
  -- Revision de codigo de #226: la comprobacion anterior (rol global + pertenecer al local) no estaba ligada al local pedido.
  if not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_PEDIDO_CANCELAR') then
    raise exception 'cuentas_limpieza_no_autorizada';
  end if;

  v_dia := private.abc_config_dia_evento(p_empresa_id, p_local_id);
  v_cmd := private.abc_operacion_iniciar(
    p_operation_id, p_empresa_id, p_local_id, 'ABC_CERRAR_CUENTAS_SIN_ACTIVIDAD',
    jsonb_build_object('sin_pedido_minutos', v_minutos), null
  );
  if coalesce((v_cmd->>'replayed')::boolean, false) then
    return coalesce(v_cmd->'resultado', v_cmd);
  end if;

  for v_cuenta in
    select c.id, c.opened_operating_day, c.created_at
      from public.cuentas_comerciales c
     where c.empresa_id = p_empresa_id and c.local_id = p_local_id and c.estado = 'ABIERTA'
     order by c.created_at, c.id
       for update skip locked
  loop
    -- Un pedido vivo (enviado y sin cobrar, por ejemplo) es dinero pendiente: lo resuelve una persona.
    if exists (
      select 1 from public.pedidos_tpv o
       where o.empresa_id = p_empresa_id and o.local_id = p_local_id
         and o.cuenta_id = v_cuenta.id and o.estado <> 'CANCELADO'
    ) then v_omitidas := v_omitidas + 1; continue; end if;

    -- Dinero en juego (mismo criterio que H-49).
    if exists (
      select 1 from public.checkouts k
       where k.empresa_id = p_empresa_id and k.local_id = p_local_id and k.cuenta_id = v_cuenta.id
         and (k.estado = 'COMPLETADO'
              or exists (
                select 1 from public.pagos g
                 where g.empresa_id = k.empresa_id and g.local_id = k.local_id
                   and g.checkout_id = k.id and g.estado not in ('RECHAZADO', 'CANCELADO'))
              or exists (
                select 1 from public.pagos g
                  join public.pago_intentos pi on pi.empresa_id = g.empresa_id
                   and pi.local_id = g.local_id and pi.pago_id = g.id
                  join public.abc_cobro_incidencias i on i.empresa_id = pi.empresa_id
                   and i.local_id = pi.local_id and i.intento_id = pi.id
                 where g.empresa_id = k.empresa_id and g.local_id = k.local_id
                   and g.checkout_id = k.id and i.estado = 'ABIERTA'))
    ) then v_omitidas := v_omitidas + 1; continue; end if;

    -- Venta fiscal distinta de la foto del cobro.
    if exists (
      select 1 from public.ventas_fiscales v
       where v.empresa_id = p_empresa_id and v.local_id = p_local_id
         and v.cuenta_id = v_cuenta.id and v.estado <> 'CANCELADA'
         and not (v.estado = 'ABIERTA' and v.locked_at is null
                  and exists (
                    select 1 from public.checkout_ventas cv
                     where cv.empresa_id = v.empresa_id and cv.local_id = v.local_id
                       and cv.venta_fiscal_id = v.id))
    ) then v_omitidas := v_omitidas + 1; continue; end if;

    -- Repartos y cuotas por importe vivos, como origen o como destino.
    if exists (
      select 1 from public.cuenta_linea_repartos r
       where r.empresa_id = p_empresa_id and r.local_id = p_local_id
         and r.estado not in ('CERRADO', 'CANCELADO', 'CANCELADA')
         -- H-50: un reparto sobre una linea cancelada no es dinero en juego.
         and not exists (select 1 from public.pedido_lineas lc
                          where lc.empresa_id = r.empresa_id and lc.local_id = r.local_id
                            and lc.id = r.source_line_id and lc.estado = 'CANCELADA')
         and (r.cuenta_id = v_cuenta.id
              or r.source_line_id in (
                select l.id from public.pedido_lineas l
                  join public.pedidos_tpv o on o.empresa_id = l.empresa_id
                   and o.local_id = l.local_id and o.id = l.pedido_id
                 where l.empresa_id = p_empresa_id and l.local_id = p_local_id
                   and o.cuenta_id = v_cuenta.id))
    ) or exists (
      select 1 from public.cuenta_cuotas_importe q
       where q.empresa_id = p_empresa_id and q.local_id = p_local_id
         and q.estado not in ('CERRADO', 'CANCELADO', 'CANCELADA')
         and (q.cuenta_origen_id = v_cuenta.id or q.cuenta_destino_id = v_cuenta.id)
    ) then v_omitidas := v_omitidas + 1; continue; end if;

    -- Sin actividad: de un día operativo ya cerrado, o sin ningún pedido ni cobro y con más de N minutos.
    if v_cuenta.opened_operating_day < v_dia then
      v_motivo := 'DIA_OPERATIVO_CERRADO';
    elsif not exists (
            select 1 from public.pedidos_tpv o
             where o.empresa_id = p_empresa_id and o.local_id = p_local_id and o.cuenta_id = v_cuenta.id)
          and not exists (
            select 1 from public.checkouts k
             where k.empresa_id = p_empresa_id and k.local_id = p_local_id and k.cuenta_id = v_cuenta.id)
          and v_cuenta.created_at < now() - make_interval(mins => v_minutos) then
      v_motivo := 'SIN_PEDIDO';
    else
      v_omitidas := v_omitidas + 1; continue;
    end if;

    update public.checkouts
       set estado = 'CANCELADO', cancelled_at = now(), version = version + 1
     where empresa_id = p_empresa_id and local_id = p_local_id
       and cuenta_id = v_cuenta.id and estado in ('ABIERTO', 'EN_COBRO');
    update public.ventas_fiscales
       set estado = 'CANCELADA', version = version + 1
     where empresa_id = p_empresa_id and local_id = p_local_id
       and cuenta_id = v_cuenta.id and estado = 'ABIERTA' and locked_at is null;
    update public.cuentas_comerciales
       set estado = 'CERRADA', closed_at = now(), version = version + 1
     where empresa_id = p_empresa_id and local_id = p_local_id
       and id = v_cuenta.id and estado = 'ABIERTA'
    returning version into v_version;

    insert into public.abc_eventos(
      empresa_id, local_id, operation_id, aggregate_type, aggregate_id, event_type,
      payload, actor_user_id, terminal_id, occurred_at, operating_day
    ) values (
      p_empresa_id, p_local_id, p_operation_id, 'CUENTA', v_cuenta.id::text, 'CUENTA_CERRADA_SIN_ACTIVIDAD',
      jsonb_build_object('motivo', v_motivo, 'cuenta_version', v_version, 'opened_operating_day', v_cuenta.opened_operating_day),
      auth.uid(), null, now(), v_dia
    );
    v_cerradas := array_append(v_cerradas, v_cuenta.id);
  end loop;

  v_resultado := jsonb_build_object(
    'ok', true, 'replayed', false, 'dia_operativo', v_dia,
    'cerradas', cardinality(v_cerradas), 'omitidas', v_omitidas, 'cuentas', to_jsonb(v_cerradas)
  );
  perform private.abc_operacion_completar(p_operation_id, v_resultado);
  return v_resultado;
end
$function$
;

CREATE OR REPLACE FUNCTION public.abc_configurar_ajuste(p_operation_id text, p_empresa_id text, p_local_id text, p_clave text, p_valor jsonb, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_clave text:=btrim(coalesce(p_clave,''));
  v_motivo text:=nullif(btrim(coalesce(p_motivo,'')),'');
  v_valor numeric;
  v_valor_json jsonb;
  v_request jsonb;
  v_cmd jsonb;
  v_prev public.abc_config_ajustes%rowtype;
  v_found boolean;
  v_version bigint;
  v_result jsonb;
begin
  if auth.uid() is null
     or not private.abc_config_puede_configurar(p_empresa_id,p_local_id) then
    raise exception 'abc_config_no_autorizado';
  end if;
  if v_clave not in ('cajas_abiertas_max','caja_diferencia_umbral') then raise exception 'ajuste_clave_invalida'; end if;
  if p_valor is null or jsonb_typeof(p_valor)<>'number' then raise exception 'ajuste_valor_invalido'; end if;
  v_valor:=(p_valor#>>'{}')::numeric;
  if v_clave='cajas_abiertas_max' then
    if v_valor<>trunc(v_valor) or v_valor<1 or v_valor>10 then raise exception 'ajuste_valor_fuera_de_rango'; end if;
    v_valor:=v_valor::integer;
    v_valor_json:=to_jsonb(v_valor::integer);
  else
    if v_valor<0 or v_valor>10000 or v_valor<>round(v_valor,2) then raise exception 'ajuste_valor_fuera_de_rango'; end if;
    v_valor:=round(v_valor,2);
    v_valor_json:=to_jsonb(v_valor);
  end if;
  if v_motivo is null then raise exception 'ajuste_motivo_requerido'; end if;

  v_request:=jsonb_build_object('clave',v_clave,'valor',v_valor,'motivo',v_motivo);
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_CONFIGURAR_AJUSTE',v_request,null
  );
  if (v_cmd->>'replayed')::boolean then
    return coalesce(v_cmd->'resultado',v_cmd);
  end if;

  perform pg_advisory_xact_lock(hashtext('abc_ajuste:'||p_empresa_id||'/'||p_local_id||'/'||v_clave));

  select * into v_prev
    from public.abc_config_ajustes a
   where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.clave=v_clave
   for update;
  v_found:=found;

  if v_found and (v_prev.valor#>>'{}')::numeric=v_valor then
    v_result:=jsonb_build_object('ok',true,'clave',v_clave,'valor',v_valor_json,
      'version',v_prev.version,'cambio',false,'origen','local');
  else
    if v_found then
      update public.abc_config_ajustes
         set valor=v_valor_json, version=version+1, motivo=v_motivo,
             updated_by=auth.uid(), updated_at=now()
       where id=v_prev.id
      returning version into v_version;
    else
      insert into public.abc_config_ajustes(empresa_id,local_id,clave,valor,version,motivo,updated_by)
      values (p_empresa_id,p_local_id,v_clave,v_valor_json,1,v_motivo,auth.uid());
      v_version:=1;
    end if;

    insert into public.abc_eventos(
      empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,
      payload,actor_user_id,terminal_id,occurred_at,operating_day
    ) values (
      p_empresa_id,p_local_id,p_operation_id,'LOCAL_CONFIG',v_clave,'AJUSTE_CONFIGURADO',
      jsonb_build_object(
        'clave',v_clave,
        'anterior',case when v_found then v_prev.valor else null end,
        'nuevo',v_valor_json,
        'version',v_version,
        'motivo',v_motivo
      ),
      auth.uid(),null,now(),private.abc_config_dia_evento(p_empresa_id,p_local_id)
    );

    v_result:=jsonb_build_object('ok',true,'clave',v_clave,'valor',v_valor_json,
      'version',v_version,'cambio',true,'origen','local');
  end if;

  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_configurar_caja_fisica(p_operation_id text, p_empresa_id text, p_local_id text, p_caja_id uuid, p_nombre text, p_activo boolean, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_nombre text:=nullif(btrim(coalesce(p_nombre,'')), '');
  v_motivo text:=nullif(btrim(coalesce(p_motivo,'')), '');
  v_request jsonb;
  v_cmd jsonb;
  v_prev public.cajas_fisicas%rowtype;
  v_found boolean;
  v_cambio boolean;
  v_creado boolean;
  v_anterior jsonb;
  v_nuevo jsonb;
  v_result jsonb;
begin
  if auth.uid() is null or not private.abc_config_puede_configurar(p_empresa_id,p_local_id) then raise exception 'abc_config_no_autorizado'; end if;
  if p_caja_id is null then raise exception 'caja_id_requerido'; end if;
  if v_nombre is null or char_length(v_nombre)>80 then raise exception 'caja_nombre_invalido'; end if;
  if p_activo is null then raise exception 'caja_estado_requerido'; end if;
  if v_motivo is null then raise exception 'caja_motivo_requerido'; end if;
  if not exists(select 1 from public.locales l where l.empresa_id=p_empresa_id and l.id=p_local_id and l.activo=true) then raise exception 'caja_local_no_disponible'; end if;

  v_request:=jsonb_build_object('caja_id',p_caja_id,'nombre',v_nombre,'activo',p_activo,'motivo',v_motivo);
  v_cmd:=private.abc_operacion_iniciar(p_operation_id,p_empresa_id,p_local_id,'ABC_CONFIGURAR_CAJA_FISICA',v_request,null);
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('abc_cajas:'||p_empresa_id||'/'||p_local_id));
  select * into v_prev from public.cajas_fisicas c where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.id=p_caja_id for update;
  v_found:=found;
  if not v_found and exists(select 1 from public.cajas_fisicas c where c.id=p_caja_id) then raise exception 'caja_id_en_uso'; end if;
  if v_found and v_prev.activo=true and p_activo=false and exists(select 1 from public.caja_sesiones s where s.empresa_id=p_empresa_id and s.local_id=p_local_id and s.caja_id=p_caja_id and s.estado in ('PREPARANDO_APERTURA','ABIERTA','EN_CIERRE','CIERRE_PROVISIONAL')) then raise exception 'caja_sesion_abierta'; end if;

  v_nuevo:=jsonb_build_object('nombre',v_nombre,'activo',p_activo);
  if not v_found then
    v_creado:=true; v_cambio:=true;
    insert into public.cajas_fisicas(id,empresa_id,local_id,nombre,activo) values(p_caja_id,p_empresa_id,p_local_id,v_nombre,p_activo);
    insert into public.abc_eventos(empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day)
    values(p_empresa_id,p_local_id,p_operation_id,'CAJA_FISICA',p_caja_id::text,'CAJA_FISICA_REGISTRADA',jsonb_build_object('caja',v_nuevo,'motivo',v_motivo),auth.uid(),null,now(),private.abc_config_dia_evento(p_empresa_id,p_local_id));
  else
    v_creado:=false;
    v_anterior:=jsonb_build_object('nombre',v_prev.nombre,'activo',v_prev.activo);
    v_cambio:=v_anterior is distinct from v_nuevo;
    if v_cambio then
      update public.cajas_fisicas set nombre=v_nombre,activo=p_activo where empresa_id=p_empresa_id and local_id=p_local_id and id=p_caja_id;
      insert into public.abc_eventos(empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day)
      values(p_empresa_id,p_local_id,p_operation_id,'CAJA_FISICA',p_caja_id::text,'CAJA_FISICA_ACTUALIZADA',jsonb_build_object('anterior',v_anterior,'nuevo',v_nuevo,'motivo',v_motivo),auth.uid(),null,now(),private.abc_config_dia_evento(p_empresa_id,p_local_id));
    end if;
  end if;

  v_result:=jsonb_build_object('ok',true,'caja_id',p_caja_id,'creado',v_creado,'cambio',v_cambio,'caja',v_nuevo);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_configurar_pantalla_rol(p_operation_id text, p_empresa_id text, p_local_id text, p_ambito text, p_rol text, p_capacidad text, p_permitido boolean, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_ambito text:=upper(btrim(coalesce(p_ambito,'')));
  v_rol text:=btrim(coalesce(p_rol,''));
  v_cap text:=upper(btrim(coalesce(p_capacidad,'')));
  v_motivo text:=nullif(btrim(coalesce(p_motivo,'')), '');
  v_cat record;
  v_destino text;
  v_request jsonb;
  v_cmd jsonb;
  v_prev public.abc_pantallas_rol%rowtype;
  v_antes boolean;
  v_version bigint;
  v_ef_antes boolean;
  v_ef_despues boolean;
  v_result jsonb;
begin
  if auth.uid() is null then raise exception 'abc_config_no_autorizado'; end if;
  if v_ambito not in ('LOCAL','EMPRESA') then raise exception 'capacidad_ambito_invalido'; end if;
  if v_rol not in ('Encargado','Cajero/a','Camarero/a') then raise exception 'capacidad_rol_invalido'; end if;
  if v_motivo is null then raise exception 'capacidad_motivo_requerido'; end if;
  if v_ambito='EMPRESA' then
    if not coalesce(private.abc_config_puede_configurar_empresa(p_empresa_id,p_local_id),false) then raise exception 'abc_config_no_autorizado'; end if;
  elsif not coalesce(private.abc_config_puede_configurar(p_empresa_id,p_local_id),false) then
    raise exception 'abc_config_no_autorizado';
  end if;
  select * into v_cat from private.abc_rol_pantalla_catalogo() where capacidad=v_cap;
  if not found then raise exception 'capacidad_invalida'; end if;
  if not exists(select 1 from public.locales where empresa_id=p_empresa_id and id=p_local_id and activo=true) then
    raise exception 'capacidad_local_no_disponible';
  end if;

  v_destino:=case when v_ambito='EMPRESA' then null else p_local_id end;
  v_request:=jsonb_build_object(
    'ambito',v_ambito,'local_id',p_local_id,'rol',v_rol,'capacidad',v_cap,
    'permitido',p_permitido,'motivo',v_motivo
  );
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_CONFIGURAR_PANTALLA_ROL',v_request,null
  );
  if (v_cmd->>'replayed')::boolean then
    return coalesce(v_cmd->'resultado',v_cmd);
  end if;

  perform pg_advisory_xact_lock(hashtext('abc_pantallas_rol:'||p_empresa_id));
  select * into v_prev from public.abc_pantallas_rol
   where empresa_id=p_empresa_id and local_id is not distinct from v_destino
     and rol=v_rol and capacidad=v_cap for update;
  v_antes:=case when found then v_prev.permitido else null end;
  v_ef_antes:=case
    when v_rol='Encargado' then coalesce(
      (select permitido from public.abc_pantallas_rol where empresa_id=p_empresa_id and local_id=p_local_id and rol=v_rol and capacidad=v_cap),
      (select permitido from public.abc_pantallas_rol where empresa_id=p_empresa_id and local_id is null and rol=v_rol and capacidad=v_cap),
      v_cat.encargado)
    when v_rol='Cajero/a' then coalesce(
      (select permitido from public.abc_pantallas_rol where empresa_id=p_empresa_id and local_id=p_local_id and rol=v_rol and capacidad=v_cap),
      (select permitido from public.abc_pantallas_rol where empresa_id=p_empresa_id and local_id is null and rol=v_rol and capacidad=v_cap),
      v_cat.cajero)
    else coalesce(
      (select permitido from public.abc_pantallas_rol where empresa_id=p_empresa_id and local_id=p_local_id and rol=v_rol and capacidad=v_cap),
      (select permitido from public.abc_pantallas_rol where empresa_id=p_empresa_id and local_id is null and rol=v_rol and capacidad=v_cap),
      v_cat.camarero)
  end;
  if found then
    update public.abc_pantallas_rol
       set permitido=p_permitido,version=version+1,motivo=v_motivo,
           updated_by=auth.uid(),updated_at=now()
     where id=v_prev.id
     returning version into v_version;
  else
    insert into public.abc_pantallas_rol(
      empresa_id,local_id,rol,capacidad,permitido,version,motivo,created_by,updated_by
    ) values(
      p_empresa_id,v_destino,v_rol,v_cap,p_permitido,1,v_motivo,auth.uid(),auth.uid()
    ) returning version into v_version;
  end if;

  v_ef_despues:=case when p_permitido is null then
    case when v_rol='Encargado' then v_cat.encargado when v_rol='Cajero/a' then v_cat.cajero else v_cat.camarero end
    else p_permitido end;
  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,
    actor_user_id,terminal_id,occurred_at,operating_day
  ) values(
    p_empresa_id,p_local_id,p_operation_id,'PANTALLA_ROL',
    coalesce(v_destino,'*')||'/'||v_rol||'/'||v_cap,'PANTALLA_ROL_CONFIGURADA',
    jsonb_build_object(
      'ambito',v_ambito,'local_destino',v_destino,'rol',v_rol,'capacidad',v_cap,
      'anterior',v_antes,'nuevo',p_permitido,'version',v_version,'motivo',v_motivo,
      'efectivo_antes',v_ef_antes,'efectivo_despues',v_ef_despues
    ),auth.uid(),null,now(),private.abc_config_dia_evento(p_empresa_id,p_local_id)
  );
  v_result:=jsonb_build_object(
    'ok',true,'ambito',v_ambito,'local_id',v_destino,'rol',v_rol,'capacidad',v_cap,
    'permitido',p_permitido,'version',v_version,'efectivo_en_local',v_ef_despues
  );
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_configurar_serie_documental(p_operation_id text, p_empresa_id text, p_local_id text, p_tipo_documento text, p_codigo_serie text, p_nombre text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cmd jsonb;
  v_result jsonb;
  v_request jsonb;
  v_tipo text := upper(btrim(coalesce(p_tipo_documento, '')));
  v_codigo text := upper(btrim(coalesce(p_codigo_serie, '')));
  v_nombre text := nullif(btrim(coalesce(p_nombre, '')), '');
  v_serie public.abc_c05_series_documentales%rowtype;
  v_entidad uuid;
  v_nueva boolean;
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR') then
    raise exception 'abc_serie_no_autorizada';
  end if;
  if p_operation_id is null
     or v_tipo !~ '^[A-Z][A-Z0-9_]{1,39}$'
     or v_codigo !~ '^[A-Z0-9][A-Z0-9._/-]{0,19}$' then
    raise exception 'serie_documental_parametros_invalidos';
  end if;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id, p_local_id);
  v_request := jsonb_build_object(
    'tipo_documento', v_tipo,
    'codigo_serie', v_codigo,
    'nombre', v_nombre,
    'entidad_fiscal_id', v_entidad
  );
  v_cmd := private.abc_operacion_iniciar(
    p_operation_id, p_empresa_id, p_local_id,
    'ABC_CONFIGURAR_SERIE_DOCUMENTAL', v_request, null
  );
  if (v_cmd->>'replayed')::boolean then
    return coalesce(v_cmd->'resultado', v_cmd);
  end if;

  select * into v_serie
    from public.abc_c05_series_documentales s
   where s.empresa_id = p_empresa_id
     and s.entidad_fiscal_id = v_entidad
     and s.tipo_documento = v_tipo
     and s.codigo_serie = v_codigo
   for update;
  v_nueva := not found;
  if v_nueva then
    insert into public.abc_c05_series_documentales(
      empresa_id, local_id, entidad_fiscal_id, tipo_documento,
      codigo_serie, nombre, autoridad, siguiente_numero, activa
    ) values (
      p_empresa_id, p_local_id, v_entidad, v_tipo,
      v_codigo, v_nombre, 'INTERNA', 1, true
    ) returning * into v_serie;
  elsif v_serie.local_id <> p_local_id then
    raise exception 'serie_documental_ya_configurada_en_otro_local';
  elsif not v_serie.activa then
    update public.abc_c05_series_documentales
       set activa = true, nombre = coalesce(v_nombre, nombre), updated_at = now()
     where id = v_serie.id
     returning * into v_serie;
  end if;

  v_result := jsonb_build_object(
    'ok', true,
    'serie_id', v_serie.id,
    'nueva', v_nueva,
    'entidad_fiscal_id', v_serie.entidad_fiscal_id,
    'tipo_documento', v_serie.tipo_documento,
    'codigo_serie', v_serie.codigo_serie,
    'siguiente_numero', v_serie.siguiente_numero,
    'activa', v_serie.activa
  );
  perform private.abc_operacion_completar(p_operation_id, v_result);
  return v_result;
exception when others then
  begin
    perform private.abc_operacion_fallar(
      p_operation_id,
      jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm)
    );
  exception when others then null;
  end;
  raise;
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_configurar_terminal_tpv(p_operation_id text, p_empresa_id text, p_local_id text, p_terminal_id uuid, p_nombre text, p_device_key text, p_capacidades jsonb, p_activo boolean, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_nombre text:=nullif(btrim(coalesce(p_nombre,'')), '');
  v_device_key text:=nullif(btrim(coalesce(p_device_key,'')), '');
  v_device_key_efectiva text;
  v_capacidades jsonb:=coalesce(p_capacidades,'{}'::jsonb);
  v_motivo text:=nullif(btrim(coalesce(p_motivo,'')), '');
  v_request jsonb;
  v_cmd jsonb;
  v_prev public.terminales_tpv%rowtype;
  v_found boolean;
  v_cambio boolean;
  v_creado boolean;
  v_anterior jsonb;
  v_nuevo jsonb;
  v_result jsonb;
begin
  if auth.uid() is null or not private.abc_config_puede_configurar(p_empresa_id,p_local_id) then raise exception 'abc_config_no_autorizado'; end if;
  if p_terminal_id is null then raise exception 'terminal_id_requerido'; end if;
  if v_nombre is null or char_length(v_nombre)>80 then raise exception 'terminal_nombre_invalido'; end if;
  if v_device_key is not null and char_length(v_device_key)>120 then raise exception 'terminal_device_key_invalida'; end if;
  if jsonb_typeof(v_capacidades)<>'object' then raise exception 'terminal_capacidades_invalidas'; end if;
  if p_activo is null then raise exception 'terminal_estado_requerido'; end if;
  if v_motivo is null then raise exception 'terminal_motivo_requerido'; end if;
  if not exists(select 1 from public.locales l where l.empresa_id=p_empresa_id and l.id=p_local_id and l.activo=true) then raise exception 'terminal_local_no_disponible'; end if;

  v_request:=jsonb_build_object('terminal_id',p_terminal_id,'nombre',v_nombre,'device_key_present',v_device_key is not null,'capacidades',v_capacidades,'activo',p_activo,'motivo',v_motivo);
  v_cmd:=private.abc_operacion_iniciar(p_operation_id,p_empresa_id,p_local_id,'ABC_CONFIGURAR_TERMINAL_TPV',v_request,p_terminal_id);
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('abc_terminales:'||p_empresa_id||'/'||p_local_id));
  select * into v_prev from public.terminales_tpv t where t.empresa_id=p_empresa_id and t.local_id=p_local_id and t.id=p_terminal_id for update;
  v_found:=found;
  v_device_key_efectiva:=case when v_found and p_device_key is null then v_prev.device_key else v_device_key end;

  if not v_found and exists(select 1 from public.terminales_tpv t where t.id=p_terminal_id) then raise exception 'terminal_id_en_uso'; end if;
  if v_device_key_efectiva is not null and exists(select 1 from public.terminales_tpv t where t.empresa_id=p_empresa_id and t.local_id=p_local_id and t.device_key=v_device_key_efectiva and t.id<>p_terminal_id) then raise exception 'terminal_device_key_duplicada'; end if;
  if v_found and v_prev.activo=true and p_activo=false and exists(
    select 1 from public.caja_sesion_terminales st join public.caja_sesiones s on s.empresa_id=st.empresa_id and s.local_id=st.local_id and s.id=st.session_id
    where st.empresa_id=p_empresa_id and st.local_id=p_local_id and st.terminal_id=p_terminal_id and st.hasta is null and s.estado in ('PREPARANDO_APERTURA','ABIERTA','EN_CIERRE','CIERRE_PROVISIONAL')
  ) then raise exception 'terminal_sesion_abierta'; end if;

  v_nuevo:=jsonb_build_object('nombre',v_nombre,'device_key_present',v_device_key_efectiva is not null,'capacidades',v_capacidades,'activo',p_activo);
  if not v_found then
    v_creado:=true; v_cambio:=true;
    insert into public.terminales_tpv(id,empresa_id,local_id,nombre,device_key,activo,capacidades) values(p_terminal_id,p_empresa_id,p_local_id,v_nombre,v_device_key_efectiva,p_activo,v_capacidades);
    insert into public.abc_eventos(empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day)
    values(p_empresa_id,p_local_id,p_operation_id,'TERMINAL_TPV',p_terminal_id::text,'TERMINAL_TPV_REGISTRADO',jsonb_build_object('terminal',v_nuevo,'motivo',v_motivo),auth.uid(),p_terminal_id,now(),private.abc_config_dia_evento(p_empresa_id,p_local_id));
  else
    v_creado:=false;
    v_anterior:=jsonb_build_object('nombre',v_prev.nombre,'device_key_present',v_prev.device_key is not null,'capacidades',v_prev.capacidades,'activo',v_prev.activo);
    v_cambio:=v_anterior is distinct from v_nuevo;
    if v_cambio then
      update public.terminales_tpv set nombre=v_nombre,device_key=v_device_key_efectiva,activo=p_activo,capacidades=v_capacidades where empresa_id=p_empresa_id and local_id=p_local_id and id=p_terminal_id;
      insert into public.abc_eventos(empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day)
      values(p_empresa_id,p_local_id,p_operation_id,'TERMINAL_TPV',p_terminal_id::text,'TERMINAL_TPV_ACTUALIZADO',jsonb_build_object('anterior',v_anterior,'nuevo',v_nuevo,'motivo',v_motivo),auth.uid(),p_terminal_id,now(),private.abc_config_dia_evento(p_empresa_id,p_local_id));
    end if;
  end if;

  v_result:=jsonb_build_object('ok',true,'terminal_id',p_terminal_id,'creado',v_creado,'cambio',v_cambio,'terminal',v_nuevo);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_decidir_diferencia_caja(p_operation_id text, p_empresa_id text, p_local_id text, p_session_id uuid, p_decision text, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_decision text:=upper(btrim(coalesce(p_decision,'')));
  v_motivo text:=nullif(btrim(coalesce(p_motivo,'')),'');
  v_cmd jsonb;
  v_cierre public.caja_cierres%rowtype;
  v_est jsonb;
  v_diff numeric(24,8);
  v_umbral numeric;
  v_reg public.caja_cierre_diferencias%rowtype;
  v_estado text;
  v_version bigint;
  v_dia date;
  v_result jsonb;
begin
  if auth.uid() is null or not private.abc_config_puede_configurar(p_empresa_id,p_local_id) then
    raise exception 'abc_diferencia_caja_no_autorizada';
  end if;
  if p_session_id is null then raise exception 'diferencia_caja_parametros_requeridos'; end if;
  if v_decision not in ('APROBAR','RECHAZAR') then raise exception 'diferencia_caja_decision_invalida'; end if;
  if v_motivo is null then raise exception 'diferencia_caja_motivo_requerido'; end if;
  if char_length(v_motivo)>500 then raise exception 'diferencia_caja_motivo_invalido'; end if;

  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_DECIDIR_DIFERENCIA_CAJA',
    jsonb_build_object('session_id',p_session_id,'decision',v_decision,'motivo',v_motivo),null
  );
  if (v_cmd->>'replayed')::boolean then
    return coalesce(v_cmd->'resultado',v_cmd);
  end if;

  select * into v_cierre from public.caja_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.session_id=p_session_id
     and c.estado='PROVISIONAL' for update;
  if not found then raise exception 'cierre_provisional_no_encontrado'; end if;
  perform 1 from public.caja_sesiones s
   where s.empresa_id=p_empresa_id and s.local_id=p_local_id and s.id=p_session_id
     and s.estado='CIERRE_PROVISIONAL' for update;
  if not found then raise exception 'sesion_no_provisional'; end if;

  select * into v_reg from public.caja_cierre_diferencias d where d.cierre_id=v_cierre.id for update;
  if not found then raise exception 'diferencia_caja_sin_registro'; end if;
  if v_reg.estado<>'REGISTRADA' then raise exception 'diferencia_caja_ya_decidida'; end if;

  v_est:=private.abc_cfg2_diferencia_estado(p_empresa_id,p_local_id,p_session_id);
  v_diff:=(v_est->>'difference')::numeric(24,8);
  if v_diff is null or v_diff<>v_reg.difference then raise exception 'diferencia_caja_cambiada'; end if;
  v_umbral:=(v_est->>'umbral')::numeric;
  if not (abs(v_diff)>v_umbral) then raise exception 'diferencia_caja_no_requiere_aprobacion'; end if;

  v_estado:=case v_decision when 'APROBAR' then 'APROBADA' else 'RECHAZADA' end;
  update public.caja_cierre_diferencias
     set estado=v_estado,requiere_aprobacion=true,umbral_aplicado=v_umbral,
         decidido_por=auth.uid(),decidido_at=now(),decision_motivo=v_motivo,
         version=version+1,updated_at=now()
   where id=v_reg.id
  returning version into v_version;

  v_dia:=coalesce((v_cierre.expected_snapshot->>'operating_day')::date,
                  private.abc_config_dia_evento(p_empresa_id,p_local_id));
  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,
    payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'CAJA_SESION',p_session_id::text,
    case v_decision when 'APROBAR' then 'CAJA_DIFERENCIA_APROBADA' else 'CAJA_DIFERENCIA_RECHAZADA' end,
    jsonb_build_object(
      'cierre_id',v_cierre.id,
      'difference',v_diff,
      'umbral',v_umbral,
      'motivo_diferencia',v_reg.motivo,
      'motivo_decision',v_motivo,
      'version',v_version
    ),
    auth.uid(),null,now(),v_dia
  );

  v_result:=jsonb_build_object(
    'ok',true,'session_id',p_session_id,'cierre_id',v_cierre.id,'estado',v_estado,
    'difference',v_diff,'umbral',v_umbral,'version',v_version,
    'bloqueos',private.abc_cfg2_diferencia_estado(p_empresa_id,p_local_id,p_session_id)->'bloqueos'
  );
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_desasignar_cargo(p_operation_id text, p_empresa_id text, p_local_id text, p_empleado_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_count integer;
begin
  perform private.pm13_cargo_validar_contexto(p_empresa_id, p_local_id);
  update public.abc_cargo_asignaciones
     set activo = false, asignado_hasta = now(), updated_by = auth.uid(), updated_at = now()
   where empresa_id = p_empresa_id and local_id = p_local_id and empleado_id = p_empleado_id and activo = true;
  get diagnostics v_count = row_count;
  perform private.pm13_cargo_auditar('CARGO_DESASIGNADO', p_empresa_id, p_local_id, jsonb_build_object('empleadoId', p_empleado_id, 'operacionId', p_operation_id, 'cambios', v_count));
  return jsonb_build_object('ok', true, 'cambios', v_count);
end
$function$
;

CREATE OR REPLACE FUNCTION public.abc_estado_pago_mixto_cuenta(p_empresa_id text, p_local_id text, p_cuenta_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_resumen jsonb;
  v_pagos jsonb;
  v_intentos jsonb;
  v_cajas jsonb;
  v_reservado numeric(24,8);
  v_efectivo_recibido numeric(24,8);
  v_cambio numeric(24,8);
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CUENTA_OPERAR') then
    raise exception 'estado_cobro_no_autorizado';
  end if;

  v_resumen:=public.abc_estado_cobro_cuenta(p_empresa_id,p_local_id,p_cuenta_id);

  if not exists(
    select 1 from public.cuentas_comerciales c
     where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.id=p_cuenta_id
  ) then
    raise exception 'cuenta_no_encontrada';
  end if;

  select coalesce(sum(r.importe_reservado),0)::numeric(24,8)
    into v_reservado
    from public.reservas_saldo r
    join public.checkout_ventas cv
      on cv.empresa_id=r.empresa_id and cv.local_id=r.local_id
     and cv.id=r.checkout_venta_id and cv.venta_fiscal_id=r.venta_fiscal_id
    join public.checkouts c
      on c.empresa_id=cv.empresa_id and c.local_id=cv.local_id
     and c.id=cv.checkout_id
   where r.empresa_id=p_empresa_id and r.local_id=p_local_id
     and c.cuenta_id=p_cuenta_id and r.estado='ACTIVA';

  select coalesce(sum(case when p.medio='EFECTIVO' then p.importe_recibido else 0 end),0)::numeric(24,8),
         coalesce(sum(case when p.medio='EFECTIVO' then p.cambio_entregado else 0 end),0)::numeric(24,8)
    into v_efectivo_recibido,v_cambio
    from public.pagos p
    join public.checkouts c
      on c.empresa_id=p.empresa_id and c.local_id=p.local_id and c.id=p.checkout_id
   where p.empresa_id=p_empresa_id and p.local_id=p_local_id
     and c.cuenta_id=p_cuenta_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'checkout_id',p.checkout_id,'medio',p.medio,'estado',p.estado,
    'importe_objetivo',p.importe_objetivo,'importe_recibido',p.importe_recibido,
    'cambio_entregado',p.cambio_entregado,'payment_currency_code',p.payment_currency_code,
    'created_at',p.created_at,'resolved_at',p.resolved_at
  ) order by p.created_at desc),'[]'::jsonb)
    into v_pagos
    from public.pagos p
    join public.checkouts c
      on c.empresa_id=p.empresa_id and c.local_id=p.local_id and c.id=p.checkout_id
   where p.empresa_id=p_empresa_id and p.local_id=p_local_id and c.cuenta_id=p_cuenta_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',i.id,'pago_id',i.pago_id,'estado',i.estado,'provider_code',i.provider_code,
    'provider_reference',i.provider_reference,'requested_amount',i.requested_amount,
    'authorized_amount',i.authorized_amount,'captured_amount',i.captured_amount,
    'settled_amount',i.settled_amount,'authorization_status',i.authorization_status,
    'capture_status',i.capture_status,'settlement_status',i.settlement_status,
    'started_at',i.started_at,'resolved_at',i.resolved_at
  ) order by i.started_at desc),'[]'::jsonb)
    into v_intentos
    from public.pago_intentos i
    join public.pagos p
      on p.empresa_id=i.empresa_id and p.local_id=i.local_id and p.id=i.pago_id
    join public.checkouts c
      on c.empresa_id=p.empresa_id and c.local_id=p.local_id and c.id=p.checkout_id
   where i.empresa_id=p_empresa_id and i.local_id=p_local_id and c.cuenta_id=p_cuenta_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'pago_id',o.origen_id,'caja_id',o.caja_id,'session_id',o.session_id,
    'terminal_id',o.terminal_id,'importe',o.importe,'efecto_efectivo',o.efecto_efectivo,
    'payload',o.payload,'created_at',o.created_at
  ) order by o.created_at desc),'[]'::jsonb)
    into v_cajas
    from public.caja_operaciones o
   where o.empresa_id=p_empresa_id and o.local_id=p_local_id
     and o.origen_tipo='ABC_PAGO'
     and exists(
       select 1 from public.pagos p
       join public.checkouts c
         on c.empresa_id=p.empresa_id and c.local_id=p.local_id and c.id=p.checkout_id
        and c.cuenta_id=p_cuenta_id
       where p.empresa_id=o.empresa_id and p.local_id=o.local_id and p.id::text=o.origen_id
     );

  return v_resumen || jsonb_build_object(
    'reservado',v_reservado,
    'disponible_para_nuevo_cobro',greatest(0,(v_resumen->>'saldo')::numeric-v_reservado),
    'efectivo_recibido',v_efectivo_recibido,
    'cambio_entregado',v_cambio,
    'pagos',v_pagos,
    'intentos',v_intentos,
    'cajas',v_cajas
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_guardar_cargo_pantallas(p_operation_id text, p_empresa_id text, p_local_id text, p_cargo_id uuid, p_capacidades text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_antes jsonb;
  v_despues jsonb;
  v_capacidades text[] := coalesce(p_capacidades, '{}'::text[]);
begin
  perform private.pm13_cargo_validar_contexto(p_empresa_id, p_local_id);
  if nullif(btrim(coalesce(p_operation_id, '')), '') is null then
    raise exception 'cargo_operation_id_requerido';
  end if;
  if not exists (select 1 from public.abc_cargos c where c.id = p_cargo_id and c.empresa_id = p_empresa_id and c.activo = true) then
    raise exception 'cargo_no_disponible';
  end if;
  if exists (
    select 1
      from (select distinct capacidad from unnest(v_capacidades) as u(capacidad)) entrada
     where not exists (
       select 1
         from private.pm13_p04_catalogo_consulta() catalogo
        where catalogo.capacidad_consulta = entrada.capacidad
          and catalogo.modulo_activo = true
     )
  ) then
    raise exception 'capacidad_invalida';
  end if;

  select coalesce(jsonb_agg(cp.capacidad_consulta order by cp.capacidad_consulta), '[]'::jsonb)
    into v_antes
    from public.abc_cargo_pantallas cp
   where cp.empresa_id = p_empresa_id and cp.cargo_id = p_cargo_id;

  select coalesce(jsonb_agg(entrada.capacidad order by entrada.capacidad), '[]'::jsonb)
    into v_despues
    from (select distinct capacidad from unnest(v_capacidades) as u(capacidad)) entrada;

  delete from public.abc_cargo_pantallas
   where empresa_id = p_empresa_id and cargo_id = p_cargo_id;

  insert into public.abc_cargo_pantallas(empresa_id, cargo_id, capacidad_consulta, created_by, updated_by)
  select p_empresa_id, p_cargo_id, entrada.capacidad, auth.uid(), auth.uid()
    from (select distinct capacidad from unnest(v_capacidades) as u(capacidad)) entrada;

  perform private.pm13_cargo_auditar(
    'CARGO_PANTALLAS_GUARDADAS',
    p_empresa_id,
    p_local_id,
    jsonb_build_object(
      'cargoId', p_cargo_id,
      'antes', v_antes,
      'despues', v_despues,
      'operationId', p_operation_id,
      'momento', clock_timestamp()
    )
  );

  return jsonb_build_object('ok', true, 'cargo_id', p_cargo_id, 'pantallas_consulta', v_despues);
end
$function$
;

CREATE OR REPLACE FUNCTION public.abc_listar_cargo_pantallas(p_empresa_id text, p_local_id text, p_cargo_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform private.pm13_cargo_validar_contexto(p_empresa_id, p_local_id);
  if not exists (select 1 from public.abc_cargos c where c.id = p_cargo_id and c.empresa_id = p_empresa_id) then
    raise exception 'cargo_no_encontrado';
  end if;
  return jsonb_build_object(
    'ok', true,
    'empresa_id', p_empresa_id,
    'local_id', p_local_id,
    'cargo_id', p_cargo_id,
    'pantallas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'capacidad_consulta', catalogo.capacidad_consulta,
        'modulo_activo', catalogo.modulo_activo,
        'permitida', exists (
          select 1
            from public.abc_cargo_pantallas cp
           where cp.empresa_id = p_empresa_id
             and cp.cargo_id = p_cargo_id
             and cp.capacidad_consulta = catalogo.capacidad_consulta
        )
      ) order by catalogo.capacidad_consulta)
      from private.pm13_p04_catalogo_consulta() catalogo
    ), '[]'::jsonb)
  );
end
$function$
;

CREATE OR REPLACE FUNCTION public.abc_listar_incidencias_cobro(p_empresa_id text, p_local_id text, p_cuenta_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, intento_id uuid, pago_id uuid, checkout_id uuid, cuenta_id uuid, estado text, motivo text, provider_code text, provider_reference text, evidencia jsonb, resultado_estado text, resultado jsonb, created_at timestamp with time zone, resolved_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_INICIAR') then
    raise exception 'abc_cobro_no_autorizado';
  end if;
  return query
  select i.id,i.intento_id,p.id,p.checkout_id,c.cuenta_id,i.estado,i.motivo,
         i.provider_code,i.provider_reference,i.evidencia,i.resultado_estado,i.resultado,
         i.created_at,i.resolved_at
    from public.abc_cobro_incidencias i
    join public.pago_intentos pi on pi.empresa_id=i.empresa_id and pi.local_id=i.local_id and pi.id=i.intento_id
    join public.pagos p on p.empresa_id=pi.empresa_id and p.local_id=pi.local_id and p.id=pi.pago_id
    join public.checkouts c on c.empresa_id=p.empresa_id and c.local_id=p.local_id and c.id=p.checkout_id
   where i.empresa_id=p_empresa_id and i.local_id=p_local_id
     and (p_cuenta_id is null or c.cuenta_id=p_cuenta_id)
   order by i.created_at desc,i.id;
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_listar_responsables_caja(p_empresa_id text, p_local_id text, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_responsables jsonb;
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(
       p_empresa_id,p_local_id,'ABC_CAJA_OPERAR'
     ) then
    raise exception 'responsables_caja_listar_no_autorizado';
  end if;

  if p_terminal_id is null or p_session_id is null or p_operating_day is null then
    raise exception 'responsables_caja_listar_parametros_requeridos';
  end if;

  if not private.abc_terminal_sesion_operativa(
    p_empresa_id,p_local_id,p_terminal_id,p_session_id
  ) then
    raise exception 'terminal_sesion_no_operativa';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'user_id',x.user_id,
        'nombre',x.nombre,
        'rol',x.rol,
        'todos_locales',x.todos_locales
      )
      order by x.nombre nulls last,x.rol,x.user_id
    ),
    '[]'::jsonb
  )
  into v_responsables
  from (
    select distinct on (m.user_id)
      m.user_id,
      coalesce(nullif(btrim(p.nombre),''),'Usuario '||right(m.user_id::text,8)) as nombre,
      m.rol,
      m.todos_locales
    from public.membresias_usuario m
    left join public.perfiles p
      on p.user_id=m.user_id
     and coalesce(p.activo,true)=true
    where m.empresa_id=p_empresa_id
      and m.activo=true
      and (
        (m.todos_locales=false and m.local_id=p_local_id)
        or
        (m.todos_locales=true and m.local_id is null)
      )
    order by
      m.user_id,
      case when m.todos_locales=false and m.local_id=p_local_id then 0 else 1 end,
      m.updated_at desc,
      m.id desc
  ) x;

  return jsonb_build_object(
    'ok',true,
    'empresa_id',p_empresa_id,
    'local_id',p_local_id,
    'terminal_id',p_terminal_id,
    'session_id',p_session_id,
    'operating_day',p_operating_day,
    'responsables',v_responsables
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_listar_terminales_cajas_local(p_empresa_id text, p_local_id text, p_incluir_inactivos boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or nullif(btrim(coalesce(p_empresa_id,'')),'') is null or nullif(btrim(coalesce(p_local_id,'')),'') is null or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then
    raise exception 'abc_config_no_autorizado';
  end if;
  return jsonb_build_object(
    'terminales',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'nombre',t.nombre,'activo',t.activo,'capacidades',t.capacidades,'device_key_present',t.device_key is not null) order by t.activo desc,lower(btrim(t.nombre)),t.id) from public.terminales_tpv t where t.empresa_id=p_empresa_id and t.local_id=p_local_id and (coalesce(p_incluir_inactivos,false) or t.activo=true)),'[]'::jsonb),
    'cajas',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'nombre',c.nombre,'activo',c.activo) order by c.activo desc,lower(btrim(c.nombre)),c.id) from public.cajas_fisicas c where c.empresa_id=p_empresa_id and c.local_id=p_local_id and (coalesce(p_incluir_inactivos,false) or c.activo=true)),'[]'::jsonb)
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_obtener_ajustes(p_empresa_id text, p_local_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null
     or nullif(btrim(coalesce(p_empresa_id,'')),'') is null
     or nullif(btrim(coalesce(p_local_id,'')),'') is null
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then
    raise exception 'abc_config_no_autorizado';
  end if;

  return jsonb_build_object(
    'cajas_abiertas_max',
    coalesce(
      (select jsonb_build_object('valor',a.valor,'origen','local','version',a.version)
         from public.abc_config_ajustes a
        where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.clave='cajas_abiertas_max'),
      jsonb_build_object('valor',10,'origen','defecto','version',0)
    ),
    'caja_diferencia_umbral',
    coalesce(
      (select jsonb_build_object('valor',a.valor,'origen','local','version',a.version)
         from public.abc_config_ajustes a
        where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.clave='caja_diferencia_umbral'),
      jsonb_build_object('valor',0,'origen','defecto','version',0)
    ),
    'dia_operativo',
    (select jsonb_build_object(
              'timezone_name',r.timezone_name,'cutoff_time',r.cutoff_time,
              'vigente_desde',r.vigente_desde,'version',r.version)
       from private.abc_operating_day_reglas r
      where r.empresa_id=p_empresa_id and r.local_id=p_local_id and r.vigente_hasta is null)
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_obtener_diferencia_caja(p_empresa_id text, p_local_id text, p_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR') then
    raise exception 'abc_caja_no_autorizado';
  end if;
  if p_session_id is null then raise exception 'diferencia_caja_parametros_requeridos'; end if;

  return private.abc_cfg2_diferencia_estado(p_empresa_id,p_local_id,p_session_id)
    || jsonb_build_object('session_estado',
         (select s.estado from public.caja_sesiones s
           where s.empresa_id=p_empresa_id and s.local_id=p_local_id and s.id=p_session_id));
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_productos_guardar_lista(p_operation_id text, p_base jsonb, p_nuevo jsonb, p_venta jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid:=auth.uid();
  v_base jsonb:=coalesce(p_base,'[]'::jsonb);
  v_actual jsonb;
  v_fusion jsonb;
  v_lista_empresa text;
  v_item jsonb;
  v_previo jsonb;
  v_remoto jsonb;
  v_final jsonb;
  v_id text;
  v_empresa text;
  v_local text;
  v_campo text;
  v_antes jsonb;
  v_despues jsonb;
  v_en_nube jsonb;
  v_pos bigint;
  v_cambios integer:=0;
  v_venta jsonb:=coalesce(p_venta,'[]'::jsonb);
  v_venta_autorizada boolean;
  v_solicitado jsonb;
  v_grupo record;
  v_grupo_n integer:=0;
  v_rpc jsonb;
  v_sin_fiscal boolean:=false;
begin
  if v_actor is null then raise exception 'abc_productos_no_autorizado' using errcode='42501'; end if;
  if p_operation_id is null or length(p_operation_id)<8 or length(p_operation_id)>150 then
    raise exception 'abc_productos_operation_id_invalido';
  end if;
  if jsonb_typeof(v_base)<>'array' or jsonb_typeof(p_nuevo)<>'array'
     or jsonb_typeof(v_venta)<>'array'
     or jsonb_array_length(v_base)>2000 or jsonb_array_length(p_nuevo)>2000
     or jsonb_array_length(v_venta)>200 then
    raise exception 'abc_productos_lista_invalida';
  end if;
  if exists (select 1 from jsonb_array_elements(v_base) e
              where jsonb_typeof(e)<>'object'
                 or nullif(btrim(coalesce(e->>'id','')),'') is null)
     or exists (select 1 from jsonb_array_elements(p_nuevo) e
                  where jsonb_typeof(e)<>'object'
                     or nullif(btrim(coalesce(e->>'id','')),'') is null)
     or (select count(*) from jsonb_array_elements(v_base))
         <> (select count(distinct e->>'id') from jsonb_array_elements(v_base) e)
     or (select count(*) from jsonb_array_elements(p_nuevo))
         <> (select count(distinct e->>'id') from jsonb_array_elements(p_nuevo) e)
     or exists (select 1 from jsonb_array_elements(v_venta) e
                  where jsonb_typeof(e)<>'object'
                     or nullif(btrim(coalesce(e->>'id','')),'') is null
                     or not exists (select 1 from jsonb_array_elements(p_nuevo) n
                                      where n->>'id'=e->>'id'))
     or (select count(*) from jsonb_array_elements(v_venta))
         <> (select count(distinct e->>'id') from jsonb_array_elements(v_venta) e) then
    raise exception 'abc_productos_ids_invalidos';
  end if;

  v_lista_empresa:=private.plataforma_kv_empresa_llamante('productos');
  select k.value into v_actual
    from public.almacen_kv k where k.key='productos' and k.empresa_id=v_lista_empresa for update;
  if not found or jsonb_typeof(v_actual)<>'array' then
    raise exception 'abc_productos_lista_nube_ausente';
  end if;
  if exists (select 1 from jsonb_array_elements(v_actual) e
              where jsonb_typeof(e)<>'object'
                 or nullif(btrim(coalesce(e->>'id','')),'') is null)
     or (select count(*) from jsonb_array_elements(v_actual))
         <> (select count(distinct e->>'id') from jsonb_array_elements(v_actual) e) then
    raise exception 'abc_productos_lista_nube_invalida';
  end if;
  if v_lista_empresa is null
     or not exists (
       select 1 from public.membresias_usuario m
        where m.user_id=v_actor and m.empresa_id=v_lista_empresa and m.activo=true
     )
     or exists (
       select 1 from jsonb_array_elements(v_actual) e
        where coalesce(e->>'empresaId',v_lista_empresa)<>v_lista_empresa
     ) then
    raise exception 'abc_productos_no_autorizado' using errcode='42501';
  end if;
  v_fusion:=v_actual;

  if exists (
    select 1 from jsonb_array_elements(v_base) b
    where not exists (select 1 from jsonb_array_elements(p_nuevo) n
                       where n->>'id'=b->>'id')
  ) then
    raise exception 'abc_productos_borrado_fisico_no_admitido';
  end if;

  for v_item in select e from jsonb_array_elements(p_nuevo) e order by e->>'id' loop
    v_id:=v_item->>'id';
    select e into v_previo from jsonb_array_elements(v_base) e where e->>'id'=v_id;
    select e,ord into v_remoto,v_pos
      from jsonb_array_elements(v_fusion) with ordinality as t(e,ord)
     where e->>'id'=v_id;
    select e into v_solicitado from jsonb_array_elements(v_venta) e where e->>'id'=v_id;
    v_venta_autorizada:=v_solicitado is not null;
    if v_venta_autorizada and exists (
      select 1 from unnest(array[
        'nombre','unidad','fraccionable','precisionCantidad',
        'precioVenta','ivaVenta','activo','tipo','localId'
      ]) as x(campo) where v_solicitado->x.campo is distinct from v_item->x.campo
    ) then
      raise exception 'abc_productos_venta_no_coincide:%',v_id;
    end if;

    if v_previo is null then
      if v_remoto is not null then
        if v_remoto is distinct from v_item then
          raise exception 'abc_productos_conflicto_alta:%',v_id;
        end if;
        continue;
      end if;
      v_final:=v_item;
    elsif v_remoto is null then
      raise exception 'abc_productos_conflicto_ausente:%',v_id;
    else
      v_final:=v_remoto;
      for v_campo in
        select x.campo from jsonb_object_keys(v_previo||v_item) as x(campo) order by x.campo
      loop
        if v_campo='id' then continue; end if;
        v_antes:=v_previo->v_campo;
        v_despues:=v_item->v_campo;
        if v_antes is not distinct from v_despues then continue; end if;
        if not v_venta_autorizada and v_campo=any(array[
          'nombre','unidad','fraccionable','precisionCantidad',
          'precioVenta','ivaVenta','activo','tipo','localId'
        ]) then continue; end if;
        v_en_nube:=v_remoto->v_campo;
        if v_en_nube is distinct from v_antes
           and v_en_nube is distinct from v_despues then
          raise exception 'abc_productos_conflicto_campo:%:%',v_id,v_campo;
        end if;
        if v_item ? v_campo then
          v_final:=jsonb_set(v_final,array[v_campo],v_despues,true);
        else
          v_final:=v_final-v_campo;
        end if;
      end loop;
      if v_final is not distinct from v_remoto then continue; end if;
      if coalesce(v_remoto->>'empresaId','')<>coalesce(v_final->>'empresaId','')
         or coalesce(v_remoto->>'localId','')<>coalesce(v_final->>'localId','') then
        raise exception 'abc_productos_cambio_contexto_no_admitido:%',v_id;
      end if;
    end if;

    v_empresa:=nullif(btrim(coalesce(v_final->>'empresaId',v_lista_empresa,'')),'');
    v_local:=nullif(btrim(coalesce(v_final->>'localId','')),'');
    if v_empresa is null or v_local is null
       or (v_lista_empresa is not null and v_lista_empresa<>v_empresa)
       or not private.la_tiene_local(v_empresa,v_local) then
      raise exception 'abc_productos_no_autorizado' using errcode='42501';
    end if;
    if v_venta_autorizada and not private.abc_catalogo_puede_gestionar(v_empresa,v_local) then
      raise exception 'abc_catalogo_no_autorizado' using errcode='42501';
    end if;

    if v_remoto is null then
      v_fusion:=v_fusion||jsonb_build_array(v_final);
    else
      v_fusion:=jsonb_set(v_fusion,array[(v_pos-1)::text],v_final,false);
    end if;
    v_cambios:=v_cambios+1;
  end loop;

  if v_fusion is distinct from v_actual then
    update public.almacen_kv set value=v_fusion,updated_at=now() where key='productos' and empresa_id=v_lista_empresa;
  end if;

  if jsonb_array_length(v_venta)>0 then
    for v_grupo in
      select coalesce(e->>'empresaId',v_lista_empresa) as empresa_id,
             e->>'localId' as local_id,
             jsonb_agg(e order by e->>'id') as productos
        from jsonb_array_elements(v_fusion) e
       where exists (select 1 from jsonb_array_elements(v_venta) v
                      where v->>'id'=e->>'id')
       group by coalesce(e->>'empresaId',v_lista_empresa),e->>'localId'
       order by coalesce(e->>'empresaId',v_lista_empresa),e->>'localId'
    loop
      v_grupo_n:=v_grupo_n+1;
      if v_lista_empresa is not null and v_lista_empresa<>v_grupo.empresa_id then
        raise exception 'abc_productos_empresa_lista_distinta' using errcode='42501';
      end if;
      if not private.abc_catalogo_puede_gestionar(v_grupo.empresa_id,v_grupo.local_id) then
        raise exception 'abc_catalogo_no_autorizado' using errcode='42501';
      end if;
      begin
        v_rpc:=public.abc_catalogo_guardar_productos(
          p_operation_id||'.'||v_grupo_n,v_grupo.empresa_id,
          v_grupo.local_id,'EUR',v_grupo.productos
        );
      exception when raise_exception then
        -- Sin contexto fiscal el catálogo del TPV aún no se puede guardar; la lista sí.
        if sqlerrm='catalogo_contexto_fiscal_ausente' then
          v_sin_fiscal:=true;
          continue;
        end if;
        raise;
      end;
      if coalesce((v_rpc->>'ok')::boolean,false) is not true then
        raise exception 'abc_productos_catalogo_no_confirmado';
      end if;
      if v_rpc->>'lista_nube'='sin_fila' or exists (
        select 1 from jsonb_array_elements(coalesce(v_rpc->'productos','[]'::jsonb)) e
         where e->>'resultado'='OMITIDO'
           and coalesce(e->>'motivo','') not in ('inactivo','no_vendible')
      ) then
        raise exception 'abc_productos_catalogo_omitido';
      end if;
    end loop;
  end if;

  select k.value into v_fusion from public.almacen_kv k where k.key='productos' and k.empresa_id=v_lista_empresa;
  return jsonb_build_object(
    'ok',true,'productos_cambiados',v_cambios,
    'venta_cambiada',jsonb_array_length(v_venta),
    'catalogo_ya_sincronizado',not v_sin_fiscal,
    'catalogo_pendiente_contexto_fiscal',v_sin_fiscal,
    'lista_confirmada',v_fusion
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_registrar_diferencia_caja(p_operation_id text, p_empresa_id text, p_local_id text, p_session_id uuid, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_motivo text:=nullif(btrim(coalesce(p_motivo,'')),'');
  v_cmd jsonb;
  v_cierre public.caja_cierres%rowtype;
  v_est jsonb;
  v_diff numeric(24,8);
  v_umbral numeric;
  v_req boolean;
  v_prev public.caja_cierre_diferencias%rowtype;
  v_found boolean;
  v_version bigint;
  v_dia date;
  v_result jsonb;
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR') then
    raise exception 'abc_caja_no_autorizado';
  end if;
  if p_session_id is null then raise exception 'diferencia_caja_parametros_requeridos'; end if;
  if v_motivo is null then raise exception 'diferencia_caja_motivo_requerido'; end if;
  if char_length(v_motivo)>500 then raise exception 'diferencia_caja_motivo_invalido'; end if;

  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_REGISTRAR_DIFERENCIA_CAJA',
    jsonb_build_object('session_id',p_session_id,'motivo',v_motivo),null
  );
  if (v_cmd->>'replayed')::boolean then
    return coalesce(v_cmd->'resultado',v_cmd);
  end if;

  -- Mismo orden de bloqueo que C04: primero el cierre, luego la sesión.
  select * into v_cierre from public.caja_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.session_id=p_session_id
     and c.estado='PROVISIONAL' for update;
  if not found then raise exception 'cierre_provisional_no_encontrado'; end if;
  perform 1 from public.caja_sesiones s
   where s.empresa_id=p_empresa_id and s.local_id=p_local_id and s.id=p_session_id
     and s.estado='CIERRE_PROVISIONAL' for update;
  if not found then raise exception 'sesion_no_provisional'; end if;

  v_est:=private.abc_cfg2_diferencia_estado(p_empresa_id,p_local_id,p_session_id);
  v_diff:=(v_est->>'difference')::numeric(24,8);
  if v_diff is null or v_diff=0 then raise exception 'diferencia_caja_inexistente'; end if;
  v_umbral:=(v_est->>'umbral')::numeric;
  v_req:=abs(v_diff)>v_umbral;

  select * into v_prev from public.caja_cierre_diferencias d where d.cierre_id=v_cierre.id for update;
  v_found:=found;
  if v_found and v_prev.estado in ('APROBADA','RECHAZADA') then raise exception 'diferencia_caja_ya_decidida'; end if;

  if v_found then
    update public.caja_cierre_diferencias
       set expected_amount=(v_est->>'expected_amount')::numeric,
           counted_amount=(v_est->>'counted_amount')::numeric,
           difference=v_diff,umbral_aplicado=v_umbral,requiere_aprobacion=v_req,
           motivo=v_motivo,motivo_por=auth.uid(),motivo_at=now(),
           version=version+1,updated_at=now()
     where id=v_prev.id
    returning version into v_version;
  else
    insert into public.caja_cierre_diferencias(
      empresa_id,local_id,session_id,cierre_id,currency_code,
      expected_amount,counted_amount,difference,umbral_aplicado,requiere_aprobacion,
      motivo,motivo_por
    ) values (
      p_empresa_id,p_local_id,p_session_id,v_cierre.id,v_est->>'currency_code',
      (v_est->>'expected_amount')::numeric,(v_est->>'counted_amount')::numeric,v_diff,v_umbral,v_req,
      v_motivo,auth.uid()
    );
    v_version:=1;
  end if;

  v_dia:=coalesce((v_cierre.expected_snapshot->>'operating_day')::date,
                  private.abc_config_dia_evento(p_empresa_id,p_local_id));
  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,
    payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'CAJA_SESION',p_session_id::text,
    'CAJA_DIFERENCIA_REGISTRADA',
    jsonb_build_object(
      'cierre_id',v_cierre.id,
      'currency_code',v_est->>'currency_code',
      'expected_amount',(v_est->>'expected_amount')::numeric,
      'counted_amount',(v_est->>'counted_amount')::numeric,
      'difference',v_diff,
      'umbral',v_umbral,
      'requiere_aprobacion',v_req,
      'motivo',v_motivo,
      'version',v_version
    ),
    auth.uid(),null,now(),v_dia
  );

  v_result:=jsonb_build_object(
    'ok',true,'session_id',p_session_id,'cierre_id',v_cierre.id,'estado','REGISTRADA',
    'difference',v_diff,'umbral',v_umbral,'requiere_aprobacion',v_req,'version',v_version,
    'bloqueos',private.abc_cfg2_diferencia_estado(p_empresa_id,p_local_id,p_session_id)->'bloqueos'
  );
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_registrar_movimiento_anticipo(p_operation_id text, p_empresa_id text, p_local_id text, p_anticipo_id uuid, p_movimiento text, p_importe numeric, p_currency_code text, p_venta_fiscal_id uuid DEFAULT NULL::uuid, p_caja_operation_id text DEFAULT NULL::text, p_motivo text DEFAULT NULL::text, p_operating_day date DEFAULT NULL::date, p_terminal_id uuid DEFAULT NULL::uuid, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_movimiento text := upper(btrim(coalesce(p_movimiento,'')));
  v_currency text := upper(btrim(coalesce(p_currency_code,'')));
  v_importe numeric(24,8);
  v_motivo text := btrim(coalesce(p_motivo,''));
  v_request jsonb;
  v_cmd jsonb;
  v_anticipo public.abc_cobros_no_venta%rowtype;
  v_mov public.abc_anticipo_movimientos%rowtype;
  v_consumido numeric(24,8);
  v_disponible numeric(24,8);
  v_resultado jsonb;
begin
  if auth.uid() is null then raise exception 'abc_no_autenticado'; end if;
  if p_anticipo_id is null or p_operating_day is null then
    raise exception 'b06_parametros_requeridos';
  end if;
  if v_movimiento not in ('APLICACION','DEVOLUCION') then
    raise exception 'b06_movimiento_invalido';
  end if;
  if v_currency !~ '^[A-Z]{3}$' then
    raise exception 'b06_moneda_invalida';
  end if;
  if p_importe is null or p_importe <= 0 or p_importe <> round(p_importe,8) then
    raise exception 'b06_importe_invalido';
  end if;
  v_importe := p_importe::numeric(24,8);

  if v_movimiento='APLICACION' then
    if not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_INICIAR') then
      raise exception 'b06_aplicacion_no_autorizada';
    end if;
    if p_venta_fiscal_id is null or p_caja_operation_id is not null then
      raise exception 'b06_destino_aplicacion_invalido';
    end if;
  else
    if not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_REEMBOLSO_SOLICITAR') then
      raise exception 'b06_devolucion_no_autorizada';
    end if;
    if p_venta_fiscal_id is not null
       or nullif(btrim(coalesce(p_caja_operation_id,'')),'') is null
       or v_motivo='' then
      raise exception 'b06_destino_devolucion_invalido';
    end if;
  end if;

  v_request := jsonb_build_object(
    'anticipo_id',p_anticipo_id,
    'movimiento',v_movimiento,
    'importe',v_importe,
    'currency_code',v_currency,
    'venta_fiscal_id',p_venta_fiscal_id,
    'caja_operation_id',p_caja_operation_id,
    'motivo',v_motivo,
    'operating_day',p_operating_day,
    'terminal_id',p_terminal_id,
    'datos',coalesce(p_datos,'{}'::jsonb)
  );

  v_cmd := private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,
    case when v_movimiento='APLICACION' then 'ABC_APLICAR_ANTICIPO' else 'ABC_DEVOLVER_ANTICIPO' end,
    v_request,p_terminal_id
  );
  if coalesce((v_cmd->>'replayed')::boolean,false) then
    v_resultado := coalesce(v_cmd->'resultado',v_cmd);
    return jsonb_set(v_resultado,'{replayed}','true'::jsonb,true);
  end if;

  -- La unicidad de abc_command_id es la última barrera de replay del ledger.
  -- Se consulta después del lock de operación para devolver el resultado
  -- existente incluso si una operación anterior ya materializó el movimiento.
  select * into v_mov
    from public.abc_anticipo_movimientos
   where abc_command_id=p_operation_id
   for update;
  if found then
    select * into v_anticipo
      from public.abc_cobros_no_venta
     where empresa_id=p_empresa_id
       and local_id=p_local_id
       and id=p_anticipo_id
     for update;
    select coalesce(sum(m.importe),0)::numeric(24,8)
      into v_consumido
      from public.abc_anticipo_movimientos m
     where m.empresa_id=p_empresa_id
       and m.local_id=p_local_id
       and m.anticipo_id=p_anticipo_id;
    return jsonb_build_object(
      'ok',true,
      'replayed',true,
      'movimiento',to_jsonb(v_mov),
      'importe_anticipo',v_anticipo.importe,
      'importe_consumido',v_consumido,
      'saldo_disponible',round(v_anticipo.importe-v_consumido,8)
    );
  end if;

  select * into v_anticipo
    from public.abc_cobros_no_venta
   where empresa_id=p_empresa_id
     and local_id=p_local_id
     and id=p_anticipo_id
   for update;
  if not found then raise exception 'b06_anticipo_no_encontrado'; end if;
  if v_anticipo.concepto<>'ANTICIPO' then
    raise exception 'b06_fuente_no_es_anticipo';
  end if;
  if v_anticipo.currency_code<>v_currency then
    raise exception 'b06_moneda_anticipo_incompatible';
  end if;

  if v_movimiento='APLICACION'
     and not exists (
       select 1 from public.ventas_fiscales v
        where v.empresa_id=p_empresa_id
          and v.local_id=p_local_id
          and v.id=p_venta_fiscal_id
          and v.currency_code=v_currency
          and v.estado<>'CANCELADA'
     ) then
    raise exception 'b06_venta_destino_no_encontrada';
  end if;

  if v_movimiento='DEVOLUCION'
     and not exists (
       select 1 from public.caja_operaciones c
        where c.operation_id=p_caja_operation_id
          and c.empresa_id=p_empresa_id
          and c.local_id=p_local_id
     ) then
    raise exception 'b06_caja_devolucion_no_encontrada';
  end if;

  select coalesce(sum(m.importe),0)::numeric(24,8)
    into v_consumido
    from public.abc_anticipo_movimientos m
   where m.empresa_id=p_empresa_id
     and m.local_id=p_local_id
     and m.anticipo_id=p_anticipo_id;

  v_disponible := round(v_anticipo.importe-v_consumido,8);
  if v_disponible < v_importe then
    raise exception 'b06_saldo_insuficiente';
  end if;

  insert into public.abc_anticipo_movimientos(
    empresa_id,local_id,abc_command_id,anticipo_id,movimiento,importe,
    currency_code,venta_fiscal_id,caja_operation_id,motivo,responsable_user_id,
    datos,operating_day,created_by
  ) values (
    p_empresa_id,p_local_id,p_operation_id,p_anticipo_id,v_movimiento,v_importe,
    v_currency,p_venta_fiscal_id,p_caja_operation_id,nullif(v_motivo,''),auth.uid(),
    coalesce(p_datos,'{}'::jsonb),p_operating_day,auth.uid()
  )
  on conflict (abc_command_id) do nothing
  returning * into v_mov;

  if not found then
    select * into v_mov
      from public.abc_anticipo_movimientos
     where abc_command_id=p_operation_id
     for update;
    if not found then
      raise exception 'b06_replay_movimiento_no_encontrado';
    end if;
    if v_mov.empresa_id is distinct from p_empresa_id
       or v_mov.local_id is distinct from p_local_id
       or v_mov.anticipo_id is distinct from p_anticipo_id
       or v_mov.movimiento is distinct from v_movimiento
       or v_mov.importe is distinct from v_importe
       or v_mov.currency_code is distinct from v_currency
       or v_mov.venta_fiscal_id is distinct from p_venta_fiscal_id
       or v_mov.caja_operation_id is distinct from p_caja_operation_id
       or v_mov.motivo is distinct from nullif(v_motivo,'')
       or v_mov.operating_day is distinct from p_operating_day then
      raise exception 'operation_id_conflict';
    end if;
    select coalesce(sum(m.importe),0)::numeric(24,8)
      into v_consumido
      from public.abc_anticipo_movimientos m
     where m.empresa_id=p_empresa_id
       and m.local_id=p_local_id
       and m.anticipo_id=p_anticipo_id;
    return jsonb_build_object(
      'ok',true,
      'replayed',true,
      'movimiento',to_jsonb(v_mov),
      'importe_anticipo',v_anticipo.importe,
      'importe_consumido',v_consumido,
      'saldo_disponible',round(v_anticipo.importe-v_consumido,8)
    );
  end if;

  v_resultado := jsonb_build_object(
    'ok',true,
    'replayed',false,
    'movimiento',to_jsonb(v_mov),
    'importe_anticipo',v_anticipo.importe,
    'importe_consumido',round(v_consumido+v_importe,8),
    'saldo_disponible',round(v_disponible-v_importe,8)
  );
  perform private.abc_operacion_completar(p_operation_id,v_resultado);
  return v_resultado;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.abc_reservar_numero_documental(p_operation_id text, p_empresa_id text, p_local_id text, p_tipo_documento text, p_codigo_serie text, p_documento_origen_id text, p_metadata jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cmd jsonb;
  v_result jsonb;
  v_request jsonb;
  v_serie public.abc_c05_series_documentales%rowtype;
  v_documento public.abc_c05_documentos_emitidos%rowtype;
  v_tipo text := upper(btrim(coalesce(p_tipo_documento, '')));
  v_codigo text := upper(btrim(coalesce(p_codigo_serie, '')));
  v_numero bigint;
  v_entidad uuid;
  v_session_id uuid;
begin
  if auth.uid() is null
     or not (private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR') or private.abc_emision_cobro_interna()) then
    raise exception 'abc_documento_no_autorizado';
  end if;
  if p_operation_id is null or p_empresa_id is null or p_local_id is null
     or v_tipo !~ '^[A-Z][A-Z0-9_]{1,39}$'
     or v_codigo !~ '^[A-Z0-9][A-Z0-9._/-]{0,19}$' then
    raise exception 'reserva_documental_parametros_invalidos';
  end if;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id, p_local_id);
  if coalesce(p_metadata, '{}'::jsonb) ? 'session_id' then
    begin
      v_session_id := nullif(p_metadata->>'session_id', '')::uuid;
    exception when invalid_text_representation then
      raise exception 'sesion_documental_invalida';
    end;
    if v_session_id is null or not exists (
      select 1 from public.caja_sesiones s
       where s.empresa_id = p_empresa_id
         and s.local_id = p_local_id
         and s.id = v_session_id
    ) then
      raise exception 'sesion_documental_no_encontrada';
    end if;
  end if;
  v_request := jsonb_build_object(
    'tipo_documento', v_tipo,
    'codigo_serie', v_codigo,
    'documento_origen_id', p_documento_origen_id,
    'metadata', coalesce(p_metadata, '{}'::jsonb),
    'entidad_fiscal_id', v_entidad
  );
  v_cmd := private.abc_operacion_iniciar(
    p_operation_id, p_empresa_id, p_local_id,
    'ABC_RESERVAR_NUMERO_DOCUMENTAL', v_request, null
  );
  if (v_cmd->>'replayed')::boolean then
    return coalesce(v_cmd->'resultado', v_cmd);
  end if;

  select * into v_serie
    from public.abc_c05_series_documentales s
   where s.empresa_id = p_empresa_id
     and s.entidad_fiscal_id = v_entidad
     and s.tipo_documento = v_tipo
     and s.codigo_serie = v_codigo
     and s.activa = true
   for update;
  if not found then raise exception 'serie_documental_no_activa'; end if;
  if v_serie.siguiente_numero = 9223372036854775807 then
    raise exception 'serie_documental_agotada';
  end if;
  v_numero := v_serie.siguiente_numero;
  update public.abc_c05_series_documentales
     set siguiente_numero = v_numero + 1, updated_at = now()
   where id = v_serie.id;
  insert into public.abc_c05_documentos_emitidos(
    empresa_id, local_id, entidad_fiscal_id, serie_id,
    tipo_documento, codigo_serie, numero, estado, operation_id,
    documento_origen_id, session_id, resultado
  ) values (
    p_empresa_id, p_local_id, v_entidad, v_serie.id,
    v_tipo, v_codigo, v_numero, 'RESERVADO', p_operation_id,
    p_documento_origen_id, v_session_id, v_request
  ) returning * into v_documento;
  insert into public.abc_eventos(
    empresa_id, local_id, operation_id, aggregate_type, aggregate_id,
    event_type, payload, actor_user_id, terminal_id, occurred_at, operating_day
  ) values (
    p_empresa_id, p_local_id, p_operation_id, 'DOCUMENTO', v_documento.id::text,
    'DOCUMENTO_NUMERO_RESERVADO',
    jsonb_build_object(
      'tipo_documento', v_tipo, 'codigo_serie', v_codigo,
      'numero', v_numero, 'documento_origen_id', p_documento_origen_id,
      'entidad_fiscal_id', v_entidad, 'session_id', v_session_id
    ),
    auth.uid(), null, now(), current_date
  );
  v_result := jsonb_build_object(
    'ok', true, 'documento_id', v_documento.id, 'estado', 'RESERVADO',
    'entidad_fiscal_id', v_entidad, 'tipo_documento', v_tipo,
    'codigo_serie', v_codigo, 'numero', v_numero,
    'autoridad', v_serie.autoridad, 'session_id', v_session_id
  );
  perform private.abc_operacion_completar(p_operation_id, v_result);
  return v_result;
exception when others then
  begin
    perform private.abc_operacion_fallar(
      p_operation_id,
      jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm)
    );
  exception when others then null;
  end;
  raise;
end $function$
;

CREATE OR REPLACE FUNCTION public.abc_resolver_incidencia_cobro(p_operation_id text, p_empresa_id text, p_local_id text, p_incidencia_id uuid, p_estado text, p_provider_code text, p_provider_reference text, p_authorized_amount numeric, p_captured_amount numeric, p_settled_amount numeric, p_evidencia jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_estado text:=upper(btrim(coalesce(p_estado,'')));
  v_provider text:=nullif(btrim(coalesce(p_provider_code,'')),'');
  v_reference text:=nullif(btrim(coalesce(p_provider_reference,'')),'');
  v_evidence jsonb:=coalesce(p_evidencia,'{}'::jsonb);
  v_incident public.abc_cobro_incidencias%rowtype;
  v_result jsonb; v_request jsonb;
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_RESOLVER_INCIERTO') then
    raise exception 'abc_cobro_resolver_no_autorizado';
  end if;
  if v_estado not in ('CONFIRMADO','RECHAZADO','CANCELADO') then raise exception 'estado_resolucion_invalido'; end if;
  if v_provider is null or v_reference is null then raise exception 'provider_requerido'; end if;
  if jsonb_typeof(v_evidence)<>'object' then raise exception 'evidencia_invalida'; end if;
  if v_evidence ?| array['pan','PAN','cvv','CVV','card_number','numero_tarjeta'] then
    raise exception 'evidencia_datos_tarjeta_prohibidos';
  end if;
  if nullif(btrim(coalesce(p_operation_id,'')),'') is null then raise exception 'operation_id_requerido'; end if;

  select * into v_incident
    from public.abc_cobro_incidencias
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_incidencia_id
   for update;
  if not found then raise exception 'cobro_incidencia_no_encontrada'; end if;
  if v_incident.estado='RESUELTA' and v_incident.resolution_operation_id=p_operation_id then
    return coalesce(v_incident.resultado,'{}'::jsonb)||jsonb_build_object('ok',true,'replayed',true,'incidencia_id',v_incident.id,'estado_incidencia','RESUELTA');
  end if;
  if v_incident.estado<>'ABIERTA' then raise exception 'cobro_incidencia_no_abierta'; end if;

  v_request:=jsonb_build_object('incidencia_id',p_incidencia_id,'intento_id',v_incident.intento_id,
    'estado',v_estado,'provider_code',v_provider,'provider_reference',v_reference,'evidencia',v_evidence);
  v_result:=public.abc_resolver_intento(
    p_operation_id,p_empresa_id,p_local_id,v_incident.intento_id,v_estado,
    v_provider,v_reference,p_authorized_amount,p_captured_amount,p_settled_amount,
    v_evidence
  );

  update public.abc_cobro_incidencias
     set estado='RESUELTA',resultado_estado=v_estado,provider_code=v_provider,
         provider_reference=v_reference,evidencia=evidencia||jsonb_build_object('resolucion',v_evidence),
         resultado=v_result,resolved_by=auth.uid(),resolved_at=now(),
         resolution_operation_id=p_operation_id,version=version+1
   where id=v_incident.id and estado='ABIERTA';
  if not found then raise exception 'cobro_incidencia_actualizacion_fallida'; end if;

  return coalesce(v_result,'{}'::jsonb)||jsonb_build_object(
    'ok',true,'incidencia_id',v_incident.id,'estado_incidencia','RESUELTA','resultado_estado',v_estado
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.appcc_cancelar_lectura(p_cancelacion_id uuid, p_lectura_id uuid, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_empleado_id text;
  v_actor_nombre text;
  v_lectura public.appcc_lecturas%rowtype;
  v_cancelacion public.appcc_lectura_cancelaciones%rowtype;
  v_existente public.appcc_lectura_cancelaciones%rowtype;
  v_insertados integer := 0;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  if v_uid is null or not private.la_usuario_activo() then
    raise exception 'usuario_inactivo_o_no_autenticado';
  end if;
  if p_cancelacion_id is null or p_lectura_id is null or v_motivo is null then
    raise exception 'cancelacion_parametros_invalidos';
  end if;

  select * into v_lectura
    from public.appcc_lecturas
   where id = p_lectura_id
   for update;
  if not found then raise exception 'lectura_no_encontrada'; end if;
  if not private.la_tiene_local(v_lectura.empresa_id, v_lectura.local_id) then
    raise exception 'contexto_no_autorizado';
  end if;

  select * into v_existente
    from public.appcc_lectura_cancelaciones
   where id = p_cancelacion_id;
  if found then
    if v_existente.lectura_id is distinct from p_lectura_id
       or v_existente.motivo is distinct from v_motivo
       or v_existente.actor_user_id is distinct from v_uid then
      raise exception 'cancelacion_id_conflict';
    end if;
    return jsonb_build_object('ok', true, 'replayed', true, 'cancelacion', to_jsonb(v_existente));
  end if;

  if exists (
    select 1 from public.appcc_lectura_cancelaciones c
     where c.lectura_id = p_lectura_id
  ) then
    raise exception 'lectura_ya_cancelada';
  end if;

  select p.empleado_id, p.nombre into v_empleado_id, v_actor_nombre
    from public.perfiles p
   where p.user_id = v_uid and p.activo = true;

  insert into public.appcc_lectura_cancelaciones (
    id, lectura_id, empresa_id, local_id, motivo,
    actor_user_id, actor_empleado_id, actor_nombre
  ) values (
    p_cancelacion_id, p_lectura_id, v_lectura.empresa_id, v_lectura.local_id,
    v_motivo, v_uid, v_empleado_id, v_actor_nombre
  ) on conflict (id) do nothing
  returning * into v_cancelacion;
  get diagnostics v_insertados = row_count;

  if v_insertados = 0 then
    select * into v_cancelacion
      from public.appcc_lectura_cancelaciones
     where id = p_cancelacion_id;
    if not found then raise exception 'cancelacion_replay_no_resuelto'; end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'replayed', v_insertados = 0,
    'cancelacion', to_jsonb(v_cancelacion),
    'lectura', to_jsonb(v_lectura)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.appcc_corregir_lectura(p_correccion_id uuid, p_lectura_original_id uuid, p_valor text, p_conforme boolean, p_observaciones text, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_empleado_id text;
  v_actor_nombre text;
  v_original public.appcc_lecturas%rowtype;
  v_nueva public.appcc_lecturas%rowtype;
  v_existente public.appcc_lectura_correcciones%rowtype;
  v_nueva_id uuid := gen_random_uuid();
begin
  if v_uid is null or not private.la_usuario_activo() then
    raise exception 'usuario_inactivo_o_no_autenticado';
  end if;
  if p_correccion_id is null or p_lectura_original_id is null then
    raise exception 'correccion_id_requerido';
  end if;
  if p_valor is null or btrim(p_valor) = '' then raise exception 'valor_requerido'; end if;
  if p_motivo is null or btrim(p_motivo) = '' then raise exception 'motivo_requerido'; end if;

  select * into v_existente
  from public.appcc_lectura_correcciones
  where id = p_correccion_id;
  if found then
    select * into v_nueva
    from public.appcc_lecturas
    where id = v_existente.lectura_correccion_id;
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'correccion', to_jsonb(v_existente),
      'lectura', to_jsonb(v_nueva)
    );
  end if;

  select * into v_original
  from public.appcc_lecturas
  where id = p_lectura_original_id
  for update;
  if not found then raise exception 'lectura_original_no_encontrada'; end if;
  if not private.la_tiene_local(v_original.empresa_id, v_original.local_id) then
    raise exception 'contexto_no_autorizado';
  end if;

  select p.empleado_id, p.nombre into v_empleado_id, v_actor_nombre
  from public.perfiles p where p.user_id = v_uid and p.activo = true;

  insert into public.appcc_lecturas (
    id, punto_control_id, empresa_id, local_id, punto_nombre, tipo, valor,
    conforme, observaciones, actor_user_id, actor_empleado_id, actor_nombre
  ) values (
    v_nueva_id, v_original.punto_control_id, v_original.empresa_id,
    v_original.local_id, v_original.punto_nombre, v_original.tipo, p_valor,
    p_conforme, coalesce(p_observaciones, ''), v_uid, v_empleado_id, v_actor_nombre
  ) returning * into v_nueva;

  insert into public.appcc_lectura_correcciones (
    id, lectura_original_id, lectura_correccion_id, empresa_id, local_id,
    valor_anterior, conforme_anterior, observaciones_anterior, motivo,
    actor_user_id, actor_empleado_id, actor_nombre
  ) values (
    p_correccion_id, v_original.id, v_nueva.id, v_original.empresa_id,
    v_original.local_id, v_original.valor, v_original.conforme,
    v_original.observaciones, btrim(p_motivo), v_uid, v_empleado_id,
    v_actor_nombre
  ) returning * into v_existente;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'correccion', to_jsonb(v_existente),
    'lectura', to_jsonb(v_nueva)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.appcc_desactivar_punto(p_id text, p_empresa_id text, p_local_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_row public.appcc_puntos_control%rowtype;
begin
  if v_uid is null or not private.la_usuario_activo() then
    raise exception 'usuario_inactivo_o_no_autenticado';
  end if;
  if not private.la_tiene_local(p_empresa_id, p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  update public.appcc_puntos_control
     set activo = false, updated_at = clock_timestamp()
   where id = p_id and empresa_id = p_empresa_id and local_id = p_local_id
   returning * into v_row;
  if not found then raise exception 'punto_control_no_encontrado'; end if;
  return jsonb_build_object('ok', true, 'punto', to_jsonb(v_row));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.appcc_guardar_punto(p_id text, p_empresa_id text, p_local_id text, p_nombre text, p_tipo text, p_frecuencia text, p_temp_min numeric DEFAULT NULL::numeric, p_temp_max numeric DEFAULT NULL::numeric, p_activo boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_id text := nullif(btrim(coalesce(p_id, '')), '');
  v_empresa text := nullif(btrim(coalesce(p_empresa_id, '')), '');
  v_local text := nullif(btrim(coalesce(p_local_id, '')), '');
  v_nombre text := nullif(btrim(coalesce(p_nombre, '')), '');
  v_tipo text := lower(nullif(btrim(coalesce(p_tipo, '')), ''));
  v_frecuencia text := nullif(btrim(coalesce(p_frecuencia, '')), '');
  v_existente public.appcc_puntos_control%rowtype;
  v_row public.appcc_puntos_control%rowtype;
begin
  if v_uid is null or not private.la_usuario_activo() then
    raise exception 'usuario_inactivo_o_no_autenticado';
  end if;
  if v_id is null or v_empresa is null or v_local is null or v_nombre is null or v_frecuencia is null
     or v_tipo not in ('temperatura', 'limpieza', 'recepcion', 'otro') then
    raise exception 'punto_control_parametros_invalidos';
  end if;
  if not private.la_tiene_local(v_empresa, v_local) then
    raise exception 'contexto_no_autorizado';
  end if;
  if p_temp_min is not null and p_temp_max is not null and p_temp_min > p_temp_max then
    raise exception 'rango_temperatura_invalido';
  end if;

  select * into v_existente from public.appcc_puntos_control where id = v_id;
  if found and (v_existente.empresa_id is distinct from v_empresa
                or v_existente.local_id is distinct from v_local) then
    raise exception 'punto_control_fuera_de_contexto';
  end if;

  insert into public.appcc_puntos_control (
    id, empresa_id, local_id, nombre, tipo, frecuencia, temp_min, temp_max,
    activo, created_by, created_at, updated_at
  ) values (
    v_id, v_empresa, v_local, v_nombre, v_tipo, v_frecuencia,
    p_temp_min, p_temp_max, coalesce(p_activo, true), v_uid,
    clock_timestamp(), clock_timestamp()
  ) on conflict (id) do update set
    nombre = excluded.nombre,
    tipo = excluded.tipo,
    frecuencia = excluded.frecuencia,
    temp_min = excluded.temp_min,
    temp_max = excluded.temp_max,
    activo = excluded.activo,
    updated_at = clock_timestamp()
  returning * into v_row;

  return jsonb_build_object('ok', true, 'punto', to_jsonb(v_row));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.appcc_registrar_lectura(p_lectura_id uuid, p_punto_control_id text, p_empresa_id text, p_local_id text, p_valor text, p_conforme boolean, p_observaciones text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_empleado_id text;
  v_actor_nombre text;
  v_punto public.appcc_puntos_control%rowtype;
  v_existente public.appcc_lecturas%rowtype;
  v_insertados integer := 0;
begin
  if v_uid is null or not private.la_usuario_activo() then
    raise exception 'usuario_inactivo_o_no_autenticado';
  end if;
  if p_lectura_id is null then raise exception 'lectura_id_requerido'; end if;
  if p_valor is null or btrim(p_valor) = '' then raise exception 'valor_requerido'; end if;
  if not private.la_tiene_local(p_empresa_id, p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;

  select * into v_punto
  from public.appcc_puntos_control p
  where p.id = p_punto_control_id
    and p.empresa_id = p_empresa_id
    and (p.local_id is null or p.local_id = p_local_id)
    and p.activo = true;
  if not found then raise exception 'punto_control_no_encontrado'; end if;

  select p.empleado_id, p.nombre
    into v_empleado_id, v_actor_nombre
  from public.perfiles p
  where p.user_id = v_uid and p.activo = true;

  insert into public.appcc_lecturas (
    id, punto_control_id, empresa_id, local_id, punto_nombre, tipo, valor,
    conforme, observaciones, actor_user_id, actor_empleado_id, actor_nombre
  ) values (
    p_lectura_id, v_punto.id, p_empresa_id, p_local_id, v_punto.nombre,
    v_punto.tipo, p_valor, p_conforme, coalesce(p_observaciones, ''),
    v_uid, v_empleado_id, v_actor_nombre
  ) on conflict (id) do nothing;
  get diagnostics v_insertados = row_count;

  select * into v_existente from public.appcc_lecturas where id = p_lectura_id;
  if not found then raise exception 'lectura_replay_no_resuelto'; end if;
  if v_existente.punto_control_id is distinct from v_punto.id
     or v_existente.empresa_id is distinct from p_empresa_id
     or v_existente.local_id is distinct from p_local_id
     or v_existente.valor is distinct from p_valor
     or v_existente.conforme is distinct from p_conforme
     or v_existente.observaciones is distinct from coalesce(p_observaciones, '')
     or v_existente.actor_user_id is distinct from v_uid then
    raise exception 'lectura_id_conflict';
  end if;

  return jsonb_build_object(
    'ok', true,
    'replayed', v_insertados = 0,
    'lectura', to_jsonb(v_existente)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.completar_local_movimiento()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_local_id text;
  v_empresa text;
begin
  if coalesce(new.datos->>'localId','') <> '' then
    return new;
  end if;

  -- F4e: solo se consulta la lista de productos de la empresa del movimiento.
  v_empresa := coalesce(
    nullif(btrim(coalesce(new.empresa_id,'')),''),
    nullif(btrim(coalesce(new.datos->>'empresaId','')),''),
    case when auth.uid() is null then null else private.plataforma_empresa_del_llamante() end
  );
  if v_empresa is null then
    return new;
  end if;

  select elem->>'localId'
    into v_local_id
  from public.almacen_kv k,
       lateral jsonb_array_elements(coalesce(k.value,'[]'::jsonb)) elem
  where k.key='productos'
    and k.empresa_id = v_empresa
    and elem->>'id' = new.datos->>'productoId'
    and coalesce(elem->>'localId','') <> ''
  limit 1;

  if v_local_id is not null then
    new.datos := jsonb_set(new.datos, '{localId}', to_jsonb(v_local_id), true);
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.estampar_propiedad_suscripcion_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_rol text;
  v_activo boolean;
  v_empleado_id text;
  v_local_empleado text;
  v_local_unico text;
  v_num_locales integer := 0;
  v_local_valido boolean := false;
  v_empresa text;
begin
  -- Las operaciones internas con service_role no tienen auth.uid(). En ese
  -- caso no se inventa identidad y se conserva lo que ya traiga la fila.
  if v_uid is null then
    return new;
  end if;

  select p.rol, p.activo, p.empleado_id
    into v_rol, v_activo, v_empleado_id
  from public.perfiles p
  where p.user_id = v_uid
  limit 1;

  if not found or v_activo is distinct from true then
    raise exception 'Perfil no activo' using errcode = '42501';
  end if;

  -- F4e: las listas de empleados, productos y locales que se consultan son las
  -- de la empresa de la cuenta (con varias empresas activas falla cerrado).
  v_empresa := private.plataforma_empresa_del_llamante();

  if tg_op = 'UPDATE' and new.endpoint is distinct from old.endpoint then
    raise exception 'No se puede cambiar el endpoint de una suscripción' using errcode = '42501';
  end if;

  -- Para reclamar una fila antigua sin propietario, el navegador debe aportar
  -- exactamente las mismas claves criptográficas que ya estaban guardadas.
  if tg_op = 'UPDATE' and old.user_id is null then
    if new.p256dh is distinct from old.p256dh or new.auth is distinct from old.auth then
      raise exception 'No se puede reclamar una suscripción antigua con claves distintas' using errcode = '42501';
    end if;
  end if;

  -- La identidad nunca se confía al JSON enviado por el navegador.
  new.user_id := v_uid;

  -- Para cuentas ligadas a un empleado, el local se deriva del propio registro
  -- del empleado. El cliente no puede elegir otro local.
  if v_empleado_id is not null then
    select elem->>'localId'
      into v_local_empleado
    from jsonb_array_elements(
      coalesce((select value from public.almacen_kv where key = 'empleados' and empresa_id = v_empresa), '[]'::jsonb)
    ) elem
    where elem->>'id' = v_empleado_id
    limit 1;

    new.local_id := nullif(v_local_empleado, '');
    return new;
  end if;

  -- Propietario/Encargado: si el futuro frontend envía un local, se acepta
  -- únicamente si existe entre los locales de productos o en la lista de
  -- locales. Si no envía ninguno y toda la empresa usa un único local, se
  -- infiere automáticamente.
  if new.local_id is not null and btrim(new.local_id) <> '' then
    select exists (
      select 1
      from jsonb_array_elements(
        coalesce((select value from public.almacen_kv where key = 'productos' and empresa_id = v_empresa), '[]'::jsonb)
      ) elem
      where elem->>'localId' = new.local_id
    ) or exists (
      select 1
      from jsonb_array_elements(
        coalesce((select value from public.almacen_kv where key = 'locales' and empresa_id = v_empresa), '[]'::jsonb)
      ) elem
      where elem->>'id' = new.local_id
    ) into v_local_valido;

    if not v_local_valido then
      raise exception 'Local de suscripción no válido' using errcode = '42501';
    end if;
  else
    select count(*), min(local_id)
      into v_num_locales, v_local_unico
    from (
      select distinct nullif(elem->>'localId', '') as local_id
      from jsonb_array_elements(
        coalesce((select value from public.almacen_kv where key = 'productos' and empresa_id = v_empresa), '[]'::jsonb)
      ) elem
      where nullif(elem->>'localId', '') is not null
    ) s;

    new.local_id := case when v_num_locales = 1 then v_local_unico else null end;
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.guardar_contexto_instalacion_ui(p_clave text, p_valor jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_clave text := btrim(coalesce(p_clave, ''));
  v_item jsonb;
  v_id text;
  v_empresa_id text;
  v_nombre text;
  v_activo boolean;
  v_membresia_id bigint;
  v_datos jsonb;
begin
  if v_uid is null then
    raise exception 'Sesión requerida' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.perfiles p
    where p.user_id = v_uid
      and p.activo = true
      and p.rol = 'Propietario'
  ) then
    raise exception 'Propietario requerido' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('la-suite:ui-context:' || v_uid::text, 0));

  if v_clave = 'empresas' then
    if jsonb_typeof(p_valor) <> 'array' then
      raise exception 'empresas debe ser una lista' using errcode = '22023';
    end if;

    for v_item in select value from jsonb_array_elements(p_valor)
    loop
      if jsonb_typeof(v_item) <> 'object' or octet_length(v_item::text) > 131072 then
        raise exception 'Empresa inválida' using errcode = '22023';
      end if;

      v_id := btrim(coalesce(v_item->>'id', ''));
      v_nombre := nullif(btrim(coalesce(v_item->>'razonSocial', v_item->>'marca', v_item->>'nombre', '')), '');
      if v_id !~ '^[A-Za-z0-9._:-]{1,120}$' or v_nombre is null or char_length(v_nombre) > 160 then
        raise exception 'Identidad de empresa inválida' using errcode = '22023';
      end if;

      -- PM29: omitir 'activo' conserva el valor ya guardado. Antes se descartaba
      -- el campo entero, asi que una baja logica se aceptaba y se ignoraba en
      -- silencio; con este coalesce tampoco se reactiva nada sin pedirlo.
      v_activo := case
        when v_item ? 'activo' then (v_item->>'activo')::boolean
        else coalesce((select e.activo from public.empresas e where e.id = v_id), true)
      end;

      if exists (select 1 from public.empresas e where e.id = v_id) then
        if not exists (
          select 1 from public.membresias_usuario m
          where m.user_id = v_uid and m.empresa_id = v_id
            and m.activo = true and m.rol = 'Propietario'
        ) then
          raise exception 'Empresa fuera del alcance del Propietario' using errcode = '42501';
        end if;

        -- PM29: la baja de una empresa es logica (la fila nunca se borra) y
        -- arrastra sus locales en la misma operacion.
        --
        -- Se intento lo contrario: bloquear la baja mientras la empresa tuviera
        -- locales activos. No funciona. Como ademas no se puede quitar a una
        -- empresa activa su ultimo local, una empresa de un solo local no se
        -- habria podido dar de baja jamas. Y relajar aquel freno para romper el
        -- bloqueo dejaba algo peor: empresas activas sin ningun local, y la
        -- lectura del contexto emparejando una empresa con el local de otra.
        -- Arrastrar los locales es lo que "dar de baja la empresa" significa.
        if v_activo = false
           and exists (select 1 from public.empresas e where e.id = v_id and e.activo = true) then
          if not exists (
            select 1
            from public.membresias_usuario m
            join public.empresas e on e.id = m.empresa_id and e.activo = true
            where m.user_id = v_uid
              and m.activo = true
              and e.id <> v_id
          ) then
            raise exception 'No se puede desactivar la ultima empresa activa' using errcode = '22023';
          end if;

          update public.locales
          set activo = false
          where empresa_id = v_id
            and activo = true;
        end if;
      else
        -- PLATAFORMA F1: en cuanto existe un administrador de plataforma, solo un
        -- administrador puede crear empresas. Mientras no haya ninguno
        -- registrado, todo funciona como hasta ahora (instalaciones y pruebas sin
        -- administrador no cambian).
        if exists (select 1 from private.plataforma_admins)
           and not private.es_admin_plataforma() then
          raise exception 'Solo el administrador de la plataforma puede crear empresas' using errcode = '42501';
        end if;

        if v_activo = false then
          raise exception 'Una empresa nueva debe crearse activa' using errcode = '22023';
        end if;

        insert into public.empresas(id, nombre, activo, datos)
        values (v_id, v_nombre, true, '{}'::jsonb);

        v_membresia_id := hashtextextended(
          'la-suite-owner-membership:' || v_uid::text || ':' || v_id, 0
        ) & 9223372036854775807::bigint;

        insert into public.membresias_usuario(
          id, user_id, empresa_id, local_id, todos_locales, rol, activo
        ) values (
          v_membresia_id, v_uid, v_id, null, true, 'Propietario', true
        );
      end if;

      v_datos := v_item - 'id' - 'activo' - 'created_at' - 'createdAt';
      update public.empresas
      set nombre = v_nombre,
          activo = v_activo,
          datos = v_datos
      where id = v_id;
    end loop;

  elsif v_clave = 'locales' then
    if jsonb_typeof(p_valor) <> 'array' then
      raise exception 'locales debe ser una lista' using errcode = '22023';
    end if;

    for v_item in select value from jsonb_array_elements(p_valor)
    loop
      if jsonb_typeof(v_item) <> 'object' or octet_length(v_item::text) > 131072 then
        raise exception 'Local inválido' using errcode = '22023';
      end if;

      v_id := btrim(coalesce(v_item->>'id', ''));
      v_empresa_id := btrim(coalesce(v_item->>'empresaId', v_item->>'empresa_id', ''));
      v_nombre := nullif(btrim(coalesce(v_item->>'nombre', '')), '');
      v_activo := case
        when v_item ? 'activo' then (v_item->>'activo')::boolean
        else true
      end;

      if v_id !~ '^[A-Za-z0-9._:-]{1,120}$'
         or v_empresa_id !~ '^[A-Za-z0-9._:-]{1,120}$'
         or v_nombre is null or char_length(v_nombre) > 160 then
        raise exception 'Identidad de local inválida' using errcode = '22023';
      end if;

      -- La pertenencia se exige siempre: el local tiene que ser de una empresa
      -- del propietario.
      if not exists (
        select 1
        from public.membresias_usuario m
        where m.user_id = v_uid
          and m.empresa_id = v_empresa_id
          and m.activo = true
          and m.rol = 'Propietario'
      ) then
        raise exception 'Empresa del local fuera del alcance del Propietario' using errcode = '42501';
      end if;

      -- Que la empresa este activa solo se exige para tener el local ACTIVO. Un
      -- local ya inactivo de una empresa dada de baja tiene que poder seguir en
      -- la lista sin tumbar el guardado de todos los demas.
      if v_activo = true
         and not exists (
           select 1 from public.empresas e
           where e.id = v_empresa_id and e.activo = true
         ) then
        raise exception 'La empresa del local esta dada de baja: reactivala antes' using errcode = '22023';
      end if;

      if exists (select 1 from public.locales l where l.id = v_id) then
        if not exists (
          select 1 from public.locales l
          where l.id = v_id and l.empresa_id = v_empresa_id
        ) then
          raise exception 'El local pertenece a otra empresa' using errcode = '42501';
        end if;

        if v_activo = false
           and exists (select 1 from public.locales l where l.id = v_id and l.activo = true)
           and not exists (
             select 1 from public.locales l
             where l.empresa_id = v_empresa_id and l.activo = true and l.id <> v_id
           ) then
          raise exception 'No se puede desactivar el último local activo de la empresa' using errcode = '22023';
        end if;
      elsif v_activo = false then
        raise exception 'Un local nuevo debe crearse activo' using errcode = '22023';
      end if;

      v_datos := v_item - 'id' - 'empresaId' - 'empresa_id' - 'nombre' - 'activo' - 'created_at' - 'createdAt';

      insert into public.locales(id, empresa_id, nombre, activo, datos)
      values (v_id, v_empresa_id, v_nombre, v_activo, v_datos)
      on conflict (id) do update
      set nombre = excluded.nombre,
          activo = excluded.activo,
          datos = excluded.datos
      where public.locales.empresa_id = excluded.empresa_id;
    end loop;

  elsif v_clave = 'localActivoId' then
    if p_valor is null or jsonb_typeof(p_valor) = 'null' then
      if not exists (
        select 1
        from public.membresias_usuario m
        where m.user_id = v_uid
          and m.activo = true
          and m.rol = 'Propietario'
          and m.todos_locales = true
      ) then
        raise exception 'Vista consolidada no permitida' using errcode = '42501';
      end if;
    elsif jsonb_typeof(p_valor) = 'string' then
      v_id := p_valor #>> '{}';
      if not exists (
        select 1
        from public.membresias_usuario m
        join public.locales l
          on l.empresa_id = m.empresa_id
         and l.id = v_id
         and l.activo = true
         and (m.todos_locales = true or m.local_id = l.id)
        where m.user_id = v_uid
          and m.activo = true
          and m.rol = 'Propietario'
      ) then
        raise exception 'Local activo fuera del alcance del Propietario' using errcode = '42501';
      end if;
    else
      raise exception 'localActivoId inválido' using errcode = '22023';
    end if;
  else
    raise exception 'Clave de contexto UI no permitida' using errcode = '22023';
  end if;

  return public.obtener_contexto_instalacion_ui();
end;
$function$
;

CREATE OR REPLACE FUNCTION public.plataforma_crear_empresa(p_operation_id text, p_nombre text, p_local_nombre text, p_cif text DEFAULT NULL::text, p_propietario_user_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_nombre text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_local text := regexp_replace(btrim(coalesce(p_local_nombre, '')), '\s+', ' ', 'g');
  v_cif text := nullif(upper(regexp_replace(coalesce(p_cif, ''), '[\s.-]', '', 'g')), '');
  v_peticion text;
  v_prev record;
  v_empresa_id text;
  v_local_id text;
  v_res jsonb;
begin
  perform private.plataforma_exigir_admin();
  perform private.plataforma_validar_operation_id(p_operation_id);

  if char_length(v_nombre) < 2 or char_length(v_nombre) > 160 then
    raise exception 'Nombre de empresa inválido' using errcode = '22023';
  end if;
  if char_length(v_local) < 2 or char_length(v_local) > 160 then
    raise exception 'Nombre de local inválido' using errcode = '22023';
  end if;
  if v_cif is not null and v_cif !~ '^[A-Z0-9]{5,20}$' then
    raise exception 'CIF/NIF no válido' using errcode = '22023';
  end if;

  v_peticion := jsonb_build_object('n', v_nombre, 'l', v_local, 'c', v_cif, 'u', p_propietario_user_id)::text;

  perform pg_advisory_xact_lock(hashtextextended('la-suite:plataforma:op:' || p_operation_id, 0));
  select a.accion, a.peticion, a.resultado into v_prev
    from private.plataforma_auditoria a where a.operation_id = p_operation_id;
  if found then
    if v_prev.accion <> 'crear_empresa' or v_prev.peticion is distinct from v_peticion then
      raise exception 'operation_id reutilizado con otra petición' using errcode = '22023';
    end if;
    return v_prev.resultado || jsonb_build_object('idempotente', true);
  end if;

  perform pg_advisory_xact_lock(hashtextextended('la-suite:plataforma:alta', 0));
  if exists (select 1 from public.empresas e where lower(btrim(e.nombre)) = lower(v_nombre)) then
    raise exception 'Ya existe una empresa con ese nombre' using errcode = '23505';
  end if;
  if v_cif is not null and exists (select 1 from public.empresas e where upper(e.datos ->> 'nif') = v_cif) then
    raise exception 'Ya existe una empresa con ese CIF/NIF' using errcode = '23505';
  end if;

  v_empresa_id := 'empresa-' || substr(md5(gen_random_uuid()::text), 1, 16);
  v_local_id := 'local-' || substr(md5(gen_random_uuid()::text), 1, 16);

  insert into public.empresas(id, nombre, activo, datos)
  values (
    v_empresa_id, v_nombre, true,
    jsonb_strip_nulls(jsonb_build_object('razonSocial', v_nombre, 'marca', v_nombre, 'nif', v_cif))
  );

  insert into public.locales(id, empresa_id, nombre, activo, datos)
  values (v_local_id, v_empresa_id, v_local, true, '{}'::jsonb);

  if p_propietario_user_id is not null then
    perform private.plataforma_vincular_propietario(v_empresa_id, p_propietario_user_id, null);
  end if;

  v_res := jsonb_build_object(
    'ok', true,
    'empresa_id', v_empresa_id,
    'local_id', v_local_id,
    'propietario_vinculado', p_propietario_user_id is not null
  );

  insert into private.plataforma_auditoria(actor, accion, empresa_id, operation_id, peticion, detalle, resultado)
  values (auth.uid(), 'crear_empresa', v_empresa_id, p_operation_id, v_peticion,
          jsonb_build_object('local_id', v_local_id, 'propietario_vinculado', p_propietario_user_id is not null), v_res);

  return v_res;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.plataforma_desactivar_empresa(p_operation_id text, p_empresa_id text, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_empresa public.empresas%rowtype;
  v_motivo text := left(nullif(btrim(coalesce(p_motivo, '')), ''), 500);
  v_peticion text;
  v_prev record;
  v_mems bigint[];
  v_locs text[];
  v_res jsonb;
begin
  perform private.plataforma_exigir_admin();
  perform private.plataforma_validar_operation_id(p_operation_id);

  v_peticion := jsonb_build_object('e', p_empresa_id, 'm', v_motivo)::text;

  perform pg_advisory_xact_lock(hashtextextended('la-suite:plataforma:op:' || p_operation_id, 0));
  select a.accion, a.peticion, a.resultado into v_prev
    from private.plataforma_auditoria a where a.operation_id = p_operation_id;
  if found then
    if v_prev.accion <> 'desactivar_empresa' or v_prev.peticion is distinct from v_peticion then
      raise exception 'operation_id reutilizado con otra petición' using errcode = '22023';
    end if;
    return v_prev.resultado || jsonb_build_object('idempotente', true);
  end if;

  select * into v_empresa from public.empresas e where e.id = p_empresa_id for update;
  if not found then
    raise exception 'Empresa no encontrada' using errcode = 'P0002';
  end if;

  if v_empresa.activo is not true then
    if not exists (select 1 from private.plataforma_bajas b where b.empresa_id = p_empresa_id and b.reactivada_en is null) then
      insert into private.plataforma_bajas(empresa_id, motivo, por_user, membresias_desactivadas, locales_desactivados, reactivada_en)
      values (p_empresa_id, v_motivo, auth.uid(), '{}', '{}', null)
      on conflict (empresa_id) do update
        set baja_en = now(), motivo = excluded.motivo, por_user = excluded.por_user,
            membresias_desactivadas = '{}', locales_desactivados = '{}', reactivada_en = null;
      v_res := jsonb_build_object('ok', true, 'empresa_id', p_empresa_id, 'ya_estaba_desactivada', true, 'baja_registrada_ahora', true);
    else
      v_res := jsonb_build_object('ok', true, 'empresa_id', p_empresa_id, 'ya_estaba_desactivada', true);
    end if;
  else
    select coalesce(array_agg(m.id order by m.id), '{}'::bigint[]) into v_mems
      from public.membresias_usuario m
     where m.empresa_id = p_empresa_id and m.activo = true;
    select coalesce(array_agg(l.id order by l.id), '{}'::text[]) into v_locs
      from public.locales l
     where l.empresa_id = p_empresa_id and l.activo = true;

    update public.membresias_usuario set activo = false where id = any(v_mems);
    update public.locales set activo = false where empresa_id = p_empresa_id and id = any(v_locs);
    update public.empresas set activo = false where id = p_empresa_id;

    insert into private.plataforma_bajas(empresa_id, motivo, por_user, membresias_desactivadas, locales_desactivados, reactivada_en)
    values (p_empresa_id, v_motivo, auth.uid(), v_mems, v_locs, null)
    on conflict (empresa_id) do update
      set baja_en = now(),
          motivo = excluded.motivo,
          por_user = excluded.por_user,
          membresias_desactivadas = excluded.membresias_desactivadas,
          locales_desactivados = excluded.locales_desactivados,
          reactivada_en = null;

    v_res := jsonb_build_object(
      'ok', true,
      'empresa_id', p_empresa_id,
      'ya_estaba_desactivada', false,
      'membresias_desactivadas', cardinality(v_mems),
      'locales_desactivados', cardinality(v_locs)
    );
  end if;

  insert into private.plataforma_auditoria(actor, accion, empresa_id, operation_id, peticion, detalle, resultado)
  values (auth.uid(), 'desactivar_empresa', p_empresa_id, p_operation_id, v_peticion,
          jsonb_build_object('motivo', v_motivo), v_res);

  return v_res;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.plataforma_eliminar_empresa(p_operation_id text, p_empresa_id text, p_nombre_confirmado text, p_codigo text, p_sin_copia_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_empresa public.empresas%rowtype;
  v_baja private.plataforma_bajas%rowtype;
  v_peticion text;
  v_prev record;
  v_motivo_sin_copia text := left(nullif(btrim(coalesce(p_sin_copia_motivo, '')), ''), 500);
  v_bloqueos jsonb;
  v_codigo_id bigint;
  v_filas jsonb;
  v_total bigint;
  v_locales text[];
  v_cuentas uuid[];
  v_bloq text;
  r record;
  v_n bigint;
  v_restos bigint;
  v_huella_copia text;
  v_triggers text[] := array[]::text[];
  v_tg record;
  v_res jsonb;
  v_huella text;
begin
  perform private.plataforma_exigir_admin();
  perform private.plataforma_validar_operation_id(p_operation_id);

  v_peticion := jsonb_build_object('e', p_empresa_id, 'n', p_nombre_confirmado, 'm', v_motivo_sin_copia)::text;

  perform pg_advisory_xact_lock(hashtextextended('la-suite:plataforma:op:' || p_operation_id, 0));
  select a.accion, a.peticion, a.resultado into v_prev
    from private.plataforma_auditoria a where a.operation_id = p_operation_id;
  if found then
    if v_prev.accion <> 'eliminar_empresa' or v_prev.peticion is distinct from v_peticion then
      raise exception 'operation_id reutilizado con otra petición' using errcode = '22023';
    end if;
    return v_prev.resultado || jsonb_build_object('idempotente', true);
  end if;

  perform pg_advisory_xact_lock(hashtextextended('la-suite:plataforma:alta', 0));

  select * into v_empresa from public.empresas e where e.id = p_empresa_id for update;
  if not found then
    raise exception 'Empresa no encontrada' using errcode = 'P0002';
  end if;

  if btrim(coalesce(p_nombre_confirmado, '')) is distinct from v_empresa.nombre then
    raise exception 'plataforma_nombre_no_coincide' using errcode = '22023';
  end if;

  v_bloqueos := (private.plataforma_bloqueos_eliminacion(p_empresa_id)) -> 'bloqueos';
  for v_bloq in select jsonb_array_elements_text(v_bloqueos) loop
    if v_bloq = 'sin_copia' then
      if v_motivo_sin_copia is null or char_length(v_motivo_sin_copia) < 10 then
        raise exception 'plataforma_bloqueada: sin_copia (hace falta una copia o un motivo escrito de al menos 10 caracteres)' using errcode = '22023';
      end if;
    else
      raise exception 'plataforma_bloqueada: %', v_bloq using errcode = '22023';
    end if;
  end loop;

  select c.id into v_codigo_id
    from private.plataforma_codigos c
   where c.empresa_id = p_empresa_id
     and c.usado_en is null
     and c.expira_en > now()
     and c.codigo_hash = encode(sha256(convert_to(upper(btrim(coalesce(p_codigo, ''))) || ':' || p_empresa_id, 'utf8')), 'hex')
   order by c.id desc
   limit 1;
  if v_codigo_id is null then
    raise exception 'plataforma_codigo_no_valido' using errcode = '22023';
  end if;
  update private.plataforma_codigos set usado_en = now() where id = v_codigo_id;

  select * into v_baja from private.plataforma_bajas b where b.empresa_id = p_empresa_id and b.reactivada_en is null;
  select x.huella into v_huella_copia
    from private.plataforma_exportaciones x
   where x.empresa_id = p_empresa_id and x.exportado_en >= v_baja.baja_en
   order by x.id desc limit 1;

  select coalesce(array_agg(l.id), '{}'::text[]) into v_locales from public.locales l where l.empresa_id = p_empresa_id;
  v_filas := private.plataforma_contar_empresa(p_empresa_id);
  select coalesce(sum((value)::bigint), 0) into v_total from jsonb_each_text(v_filas);
  v_cuentas := private.plataforma_cuentas_huerfanas(p_empresa_id);

  -- Desbloqueo controlado de los disparadores de inmutabilidad (lista cerrada; se reactivan al terminar).
  for v_tg in
    select format('%I.%I', n.nspname, c.relname) as tabla, t.tgname
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and not t.tgisinternal and t.tgenabled <> 'D'
       and t.tgname in ('abc_f5_c09_guard_print', 'abc_f5_c10_guard_delivery', 'abc_f5_c11_guard_reconciliation', 'abc_f5_c12_guard_rehearsal')
  loop
    execute format('alter table %s disable trigger %I', v_tg.tabla, v_tg.tgname);
    v_triggers := v_triggers || (v_tg.tabla || '|' || v_tg.tgname);
  end loop;

  -- Los perfiles de las cuentas que se van a borrar van PRIMERO: un perfil puede apuntar a su empleado
  -- (clave ajena con RESTRICT) y bloquearía el borrado de la tabla de empleados.
  if cardinality(v_cuentas) > 0 then
    delete from public.perfiles where user_id = any(v_cuentas);
  end if;

  for r in select * from private.plataforma_plan_purga() order by orden loop
    execute format('delete from %I.%I where %s', r.esquema, r.tabla, private.plataforma_condicion(r.modo, r.columna))
      using p_empresa_id, v_locales;
  end loop;

  -- Las cuentas de acceso se borran DESPUÉS: muchas tablas guardan quién hizo cada cosa (RESTRICT) y ya no existen.
  if cardinality(v_cuentas) > 0 then
    delete from auth.users where id = any(v_cuentas);
  end if;

  delete from public.empresas where id = p_empresa_id;

  -- Se vuelven a activar los disparadores desbloqueados.
  for v_tg in select split_part(x, '|', 1) as tabla, split_part(x, '|', 2) as tgname from unnest(v_triggers) as x loop
    execute format('alter table %s enable trigger %I', v_tg.tabla, v_tg.tgname);
  end loop;

  -- Comprobación final: no queda nada de la empresa.
  v_restos := 0;
  for r in select * from private.plataforma_plan_purga() order by orden loop
    execute format('select count(*) from %I.%I where %s', r.esquema, r.tabla, private.plataforma_condicion(r.modo, r.columna))
      into v_n using p_empresa_id, v_locales;
    v_restos := v_restos + v_n;
  end loop;
  if v_restos > 0 or exists (select 1 from public.empresas e where e.id = p_empresa_id)
     or exists (select 1 from auth.users u where u.id = any(v_cuentas)) then
    raise exception 'plataforma_restos_tras_borrado' using errcode = 'P0001';
  end if;

  v_huella := encode(sha256(convert_to(
    jsonb_build_object('e', p_empresa_id, 'f', v_filas, 'c', cardinality(v_cuentas), 'copia', v_huella_copia)::text, 'utf8')), 'hex');

  insert into private.plataforma_eliminaciones(
    actor, operation_id, empresa_id, nombre, motivo_baja, baja_en, filas_por_tabla, filas_total,
    cuentas_eliminadas, sin_copia_motivo, huella_copia, huella)
  values (
    auth.uid(), p_operation_id, p_empresa_id, v_empresa.nombre, v_baja.motivo, v_baja.baja_en, v_filas, v_total,
    cardinality(v_cuentas), v_motivo_sin_copia, v_huella_copia, v_huella);

  v_res := jsonb_build_object(
    'ok', true,
    'empresa_id', p_empresa_id,
    'nombre', v_empresa.nombre,
    'filas_total', v_total,
    'filas_por_tabla', v_filas,
    'cuentas_eliminadas', cardinality(v_cuentas),
    'huella', v_huella
  );

  insert into private.plataforma_auditoria(actor, accion, empresa_id, operation_id, peticion, detalle, resultado)
  values (auth.uid(), 'eliminar_empresa', p_empresa_id, p_operation_id, v_peticion,
          jsonb_build_object('filas_total', v_total, 'cuentas_eliminadas', cardinality(v_cuentas), 'sin_copia', v_motivo_sin_copia is not null), v_res);

  return v_res;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.plataforma_estado()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_admin boolean;
begin
  if auth.uid() is null then
    raise exception 'Sesión requerida' using errcode = '42501';
  end if;
  v_admin := private.es_admin_plataforma();
  if not v_admin then
    -- Quien no es administrador solo averigua si la plataforma está activa (hay algún administrador
    -- registrado): la pantalla de Empresas lo usa para no ofrecer «Añadir empresa» a un dueño cliente.
    return jsonb_build_object(
      'es_admin', false,
      'plataforma_activa', exists (select 1 from private.plataforma_admins)
    );
  end if;
  return jsonb_build_object(
    'es_admin', true,
    'plataforma_activa', true,
    'mis_empresas', (
      select count(distinct m.empresa_id)
        from public.membresias_usuario m
        join public.empresas e on e.id = m.empresa_id and e.activo = true
       where m.user_id = auth.uid() and m.activo = true
    ),
    'empresas_activas', (select count(*) from public.empresas e where e.activo = true),
    'empresas_desactivadas', (select count(*) from public.empresas e where e.activo = false)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.plataforma_exportar_empresa(p_operation_id text, p_empresa_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_empresa public.empresas%rowtype;
  v_peticion text;
  v_prev record;
  v_locales text[];
  r record;
  v_filas jsonb;
  v_datos jsonb := '{}'::jsonb;
  v_por_tabla jsonb := '{}'::jsonb;
  v_total bigint := 0;
  v_n int;
  v_cuentas jsonb;
  v_export jsonb;
  v_huella text;
begin
  perform private.plataforma_exigir_admin();
  perform private.plataforma_validar_operation_id(p_operation_id);

  v_peticion := jsonb_build_object('e', p_empresa_id)::text;

  perform pg_advisory_xact_lock(hashtextextended('la-suite:plataforma:op:' || p_operation_id, 0));
  select a.accion, a.peticion, a.resultado into v_prev
    from private.plataforma_auditoria a where a.operation_id = p_operation_id;
  if found then
    if v_prev.accion <> 'exportar_empresa' or v_prev.peticion is distinct from v_peticion then
      raise exception 'operation_id reutilizado con otra petición' using errcode = '22023';
    end if;
    -- La copia no se guarda en el servidor: para volver a descargarla hay que usar otro operation_id.
    return v_prev.resultado || jsonb_build_object('idempotente', true, 'datos_omitidos', true);
  end if;

  select * into v_empresa from public.empresas e where e.id = p_empresa_id;
  if not found then
    raise exception 'Empresa no encontrada' using errcode = 'P0002';
  end if;

  select coalesce(array_agg(l.id), '{}'::text[]) into v_locales from public.locales l where l.empresa_id = p_empresa_id;

  for r in select * from private.plataforma_plan_purga() order by orden loop
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from %I.%I t where %s',
                   r.esquema, r.tabla, private.plataforma_condicion(r.modo, r.columna))
      into v_filas using p_empresa_id, v_locales;
    v_n := jsonb_array_length(v_filas);
    if v_n > 0 then
      v_datos := v_datos || jsonb_build_object(r.tabla, v_filas);
      v_por_tabla := v_por_tabla || jsonb_build_object(r.tabla, v_n);
      v_total := v_total + v_n;
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('user_id', u.id, 'email', u.email, 'nombre', p.nombre, 'rol', p.rol) order by u.id), '[]'::jsonb)
    into v_cuentas
    from auth.users u
    left join public.perfiles p on p.user_id = u.id
   where u.id in (select m.user_id from public.membresias_usuario m where m.empresa_id = p_empresa_id);

  v_export := jsonb_build_object(
    'version', 1,
    'empresa', to_jsonb(v_empresa),
    'exportado_en', now(),
    'cuentas', v_cuentas,
    'filas_por_tabla', v_por_tabla,
    'datos', v_datos
  );
  v_huella := encode(sha256(convert_to(v_export::text, 'utf8')), 'hex');

  insert into private.plataforma_exportaciones(empresa_id, actor, filas_total, por_tabla, huella)
  values (p_empresa_id, auth.uid(), v_total, v_por_tabla, v_huella);

  insert into private.plataforma_auditoria(actor, accion, empresa_id, operation_id, peticion, detalle, resultado)
  values (auth.uid(), 'exportar_empresa', p_empresa_id, p_operation_id, v_peticion,
          jsonb_build_object('filas_total', v_total),
          jsonb_build_object('ok', true, 'empresa_id', p_empresa_id, 'filas_total', v_total, 'huella', v_huella));

  return jsonb_build_object('ok', true, 'empresa_id', p_empresa_id, 'filas_total', v_total, 'huella', v_huella, 'copia', v_export);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.plataforma_listar_empresas()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
begin
  perform private.plataforma_exigir_admin();

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'nombre', e.nombre,
        'activa', e.activo,
        'creada_en', e.created_at,
        'baja_en', b.baja_en,
        'baja_motivo', b.motivo,
        'locales_activos', (select count(*) from public.locales l where l.empresa_id = e.id and l.activo = true),
        'locales_total', (select count(*) from public.locales l where l.empresa_id = e.id),
        'usuarios_activos', (select count(distinct m.user_id) from public.membresias_usuario m where m.empresa_id = e.id and m.activo = true),
        'usuarios_total', (select count(distinct m.user_id) from public.membresias_usuario m where m.empresa_id = e.id),
        'propietarios', coalesce((
          select jsonb_agg(
                   jsonb_build_object('user_id', m.user_id, 'nombre', p.nombre, 'email', u.email, 'activo', m.activo)
                   order by m.user_id)
            from public.membresias_usuario m
            left join public.perfiles p on p.user_id = m.user_id
            left join auth.users u on u.id = m.user_id
           where m.empresa_id = e.id and m.rol = 'Propietario'
        ), '[]'::jsonb)
      )
      order by e.created_at, e.id
    )
    from public.empresas e
    left join private.plataforma_bajas b on b.empresa_id = e.id and b.reactivada_en is null
  ), '[]'::jsonb);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.plataforma_preparar_eliminacion(p_operation_id text, p_empresa_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_peticion text;
  v_prev record;
  v_resumen jsonb;
  v_bloqueos jsonb;
  v_codigo text;
  v_expira timestamptz;
  v_res jsonb;
begin
  perform private.plataforma_exigir_admin();
  perform private.plataforma_validar_operation_id(p_operation_id);

  v_peticion := jsonb_build_object('e', p_empresa_id)::text;

  perform pg_advisory_xact_lock(hashtextextended('la-suite:plataforma:op:' || p_operation_id, 0));
  select a.accion, a.peticion, a.resultado into v_prev
    from private.plataforma_auditoria a where a.operation_id = p_operation_id;
  if found then
    if v_prev.accion <> 'preparar_eliminacion' or v_prev.peticion is distinct from v_peticion then
      raise exception 'operation_id reutilizado con otra petición' using errcode = '22023';
    end if;
    -- El código no se repite: para obtener otro hay que usar otro operation_id.
    return v_prev.resultado || jsonb_build_object('idempotente', true, 'codigo_omitido', true);
  end if;

  v_resumen := public.plataforma_resumen_eliminacion(p_empresa_id);
  v_bloqueos := v_resumen -> 'bloqueos';

  -- 'sin_copia' se puede salvar al eliminar con un motivo escrito; cualquier otro bloqueo no.
  if (v_bloqueos - 'sin_copia') <> '[]'::jsonb then
    v_res := jsonb_build_object('ok', false, 'empresa_id', p_empresa_id, 'resumen', v_resumen);
    insert into private.plataforma_auditoria(actor, accion, empresa_id, operation_id, peticion, detalle, resultado)
    values (auth.uid(), 'preparar_eliminacion', p_empresa_id, p_operation_id, v_peticion,
            jsonb_build_object('bloqueos', v_bloqueos), v_res);
    return v_res;
  end if;

  update private.plataforma_codigos set usado_en = now()
   where empresa_id = p_empresa_id and usado_en is null;

  v_codigo := upper(substr(md5(gen_random_uuid()::text), 1, 8));
  v_expira := now() + interval '15 minutes';
  insert into private.plataforma_codigos(empresa_id, codigo_hash, expira_en)
  values (p_empresa_id, encode(sha256(convert_to(v_codigo || ':' || p_empresa_id, 'utf8')), 'hex'), v_expira);

  v_res := jsonb_build_object('ok', true, 'empresa_id', p_empresa_id, 'expira_en', v_expira, 'resumen', v_resumen);
  insert into private.plataforma_auditoria(actor, accion, empresa_id, operation_id, peticion, detalle, resultado)
  values (auth.uid(), 'preparar_eliminacion', p_empresa_id, p_operation_id, v_peticion,
          jsonb_build_object('filas_total', v_resumen -> 'filas_total'), v_res);

  return v_res || jsonb_build_object('codigo', v_codigo);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.plataforma_reactivar_empresa(p_operation_id text, p_empresa_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_empresa public.empresas%rowtype;
  v_baja private.plataforma_bajas%rowtype;
  v_hay_baja boolean := false;
  v_peticion text;
  v_prev record;
  v_locs int := 0;
  v_mems int := 0;
  v_res jsonb;
begin
  perform private.plataforma_exigir_admin();
  perform private.plataforma_validar_operation_id(p_operation_id);

  v_peticion := jsonb_build_object('e', p_empresa_id)::text;

  perform pg_advisory_xact_lock(hashtextextended('la-suite:plataforma:op:' || p_operation_id, 0));
  select a.accion, a.peticion, a.resultado into v_prev
    from private.plataforma_auditoria a where a.operation_id = p_operation_id;
  if found then
    if v_prev.accion <> 'reactivar_empresa' or v_prev.peticion is distinct from v_peticion then
      raise exception 'operation_id reutilizado con otra petición' using errcode = '22023';
    end if;
    return v_prev.resultado || jsonb_build_object('idempotente', true);
  end if;

  select * into v_empresa from public.empresas e where e.id = p_empresa_id for update;
  if not found then
    raise exception 'Empresa no encontrada' using errcode = 'P0002';
  end if;

  if v_empresa.activo is true then
    v_res := jsonb_build_object('ok', true, 'empresa_id', p_empresa_id, 'ya_estaba_activa', true);
  else
    select * into v_baja from private.plataforma_bajas b where b.empresa_id = p_empresa_id and b.reactivada_en is null;
    v_hay_baja := found;

    update public.empresas set activo = true where id = p_empresa_id;

    if v_hay_baja then
      update public.locales set activo = true
       where empresa_id = p_empresa_id and id = any(v_baja.locales_desactivados);
      get diagnostics v_locs = row_count;

      update public.membresias_usuario set activo = true
       where empresa_id = p_empresa_id and id = any(v_baja.membresias_desactivadas);
      get diagnostics v_mems = row_count;
    else
      -- Baja hecha por otra vía (pantalla de Empresas): no hay registro de qué
      -- se desactivó. Se reactiva la empresa y su local más antiguo, para no
      -- dejar una empresa activa sin ningún local activo.
      update public.locales set activo = true
       where id = (
         select l.id from public.locales l
          where l.empresa_id = p_empresa_id
          order by l.created_at, l.id
          limit 1
       );
      get diagnostics v_locs = row_count;
    end if;

    update private.plataforma_bajas set reactivada_en = now()
     where empresa_id = p_empresa_id and reactivada_en is null;

    v_res := jsonb_build_object(
      'ok', true,
      'empresa_id', p_empresa_id,
      'ya_estaba_activa', false,
      'sin_registro_de_baja', not v_hay_baja,
      'locales_reactivados', v_locs,
      'membresias_reactivadas', v_mems
    );
  end if;

  insert into private.plataforma_auditoria(actor, accion, empresa_id, operation_id, peticion, detalle, resultado)
  values (auth.uid(), 'reactivar_empresa', p_empresa_id, p_operation_id, v_peticion, '{}'::jsonb, v_res);

  return v_res;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.plataforma_resumen_eliminacion(p_empresa_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_b jsonb;
  v_filas jsonb;
  v_total bigint;
  v_cuentas uuid[];
begin
  perform private.plataforma_exigir_admin();
  v_b := private.plataforma_bloqueos_eliminacion(p_empresa_id);
  v_filas := private.plataforma_contar_empresa(p_empresa_id);
  select coalesce(sum((value)::bigint), 0) into v_total from jsonb_each_text(v_filas);
  v_cuentas := private.plataforma_cuentas_huerfanas(p_empresa_id);

  return jsonb_build_object(
    'empresa_id', p_empresa_id,
    'puede_borrarse', (v_b -> 'bloqueos') = '[]'::jsonb,
    'bloqueos', v_b -> 'bloqueos',
    'plazo_hasta', v_b -> 'plazo_hasta',
    'copia_hecha', (v_b -> 'copia_hecha'),
    'dias_gracia', private.plataforma_dias_gracia(),
    'filas_por_tabla', v_filas,
    'filas_total', v_total,
    'cuentas_a_borrar', cardinality(v_cuentas)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.pm11_alta_empleado(p_empresa_id text, p_local_id text, p_empleado_id text, p_nombre text, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empleado public.empleados%rowtype;
  v_datos jsonb;
  v_datos_entrada jsonb := coalesce(p_datos, '{}'::jsonb);
  v_pin text := nullif(btrim(coalesce(p_datos->>'pin', '')), '');
  v_operation_id text := nullif(btrim(coalesce(p_datos->>'pm13AltaOperationId', '')), '');
begin
  if auth.uid() is null or not private.pm11_puede_mutar_personal(p_empresa_id, p_local_id) then
    raise exception 'personal_contexto_no_autorizado';
  end if;
  if nullif(btrim(p_empleado_id), '') is null then raise exception 'empleado_id_requerido'; end if;
  if upper(btrim(p_local_id)) in ('TODOS', 'TODOS LOS LOCALES') then raise exception 'personal_local_concreto_requerido'; end if;
  if nullif(btrim(p_nombre), '') is null then raise exception 'empleado_nombre_requerido'; end if;
  if v_pin is not null and v_pin !~ '^[0-9]{4,6}$' then raise exception 'empleado_pin_invalido'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('pm13:empleado:alta:' || p_empresa_id || ':' || p_local_id || ':' || p_empleado_id, 0)
  );

  select * into v_empleado
    from public.empleados e
   where e.id = p_empleado_id
   for update;

  if found then
    if v_operation_id is not null
       and v_empleado.empresa_id = p_empresa_id
       and v_empleado.local_id = p_local_id
       and v_empleado.datos->>'pm13AltaOperationId' = v_operation_id then
      return jsonb_build_object('ok', true, 'yaCreado', true, 'empleado', private.pm11_empleado_publico(v_empleado));
    end if;
    raise exception 'empleado_id_ya_existe';
  end if;

  v_datos_entrada := v_datos_entrada - 'pin';
  perform private.pm11_validar_datos_laborales(v_datos_entrada);
  v_datos := v_datos_entrada || jsonb_build_object(
    'id', p_empleado_id, 'empresaId', p_empresa_id, 'localId', p_local_id,
    'nombre', btrim(p_nombre), 'activo', true, 'estado', 'activo'
  );

  insert into public.empleados(id, empresa_id, local_id, estado, nombre, datos)
  values (p_empleado_id, p_empresa_id, p_local_id, 'activo', btrim(p_nombre), v_datos)
  returning * into v_empleado;

  if v_pin is not null then
    insert into private.pm11_empleado_pin(empleado_id, pin_hash)
    values (v_empleado.id, extensions.crypt(v_pin, extensions.gen_salt('bf', 12)));
  end if;

  perform private.pm11_auditar_empleado(
    'Personal · alta empleado', p_empleado_id, p_empresa_id, p_local_id,
    jsonb_build_object('estadoNuevo', 'activo', 'operationIdInformado', v_operation_id is not null, 'pinConfigurado', v_pin is not null)
  );
  return jsonb_build_object('ok', true, 'yaCreado', false, 'empleado', private.pm11_empleado_publico(v_empleado));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.pm11_baja_empleado(p_empresa_id text, p_local_id text, p_empleado_id text, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empleado public.empleados%rowtype;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_datos jsonb;
  v_revocadas bigint[];
begin
  if (select auth.uid()) is null or not private.pm13_p05_accion_autorizada(p_empresa_id, p_local_id, 'PM13_PERSONAL_ANULAR', 'ANULAR_ELIMINAR', 'LOCAL') then
    raise exception 'personal_contexto_no_autorizado';
  end if;
  select * into v_empleado from public.empleados e where e.id = p_empleado_id for update;
  if not found then raise exception 'empleado_no_encontrado'; end if;
  if v_empleado.empresa_id <> p_empresa_id or v_empleado.local_id <> p_local_id then raise exception 'empleado_contexto_no_coincide'; end if;
  if v_empleado.estado = 'inactivo' then return jsonb_build_object('ok', true, 'yaBaja', true, 'empleado', to_jsonb(v_empleado)); end if;
  if v_empleado.estado <> 'activo' then raise exception 'empleado_baja_estado_invalido'; end if;

  -- A-01: retirar el acceso, no solo marcar la ficha. Se anotan primero las
  -- que estaban activas, y se desactivan esas mismas: así lo guardado para la
  -- reactivación es exactamente lo que esta baja quitó.
  select coalesce(array_agg(m.id), array[]::bigint[])
    into v_revocadas
    from public.membresias_usuario m
   where m.id in (select membresia_id from private.pm11_membresias_del_empleado(v_empleado.id))
     and m.activo = true;

  if array_length(v_revocadas, 1) is not null then
    update public.membresias_usuario set activo = false, updated_at = now() where id = any(v_revocadas);
  end if;

  v_datos := v_empleado.datos || jsonb_build_object('activo', false, 'estado', 'inactivo', 'fechaBaja', current_date::text);
  if v_motivo is not null then v_datos := v_datos || jsonb_build_object('motivoBaja', v_motivo); end if;
  v_datos := v_datos || jsonb_build_object('membresiasRevocadasEnBaja', to_jsonb(v_revocadas));

  update public.empleados set estado = 'inactivo', baja_at = now(), datos = v_datos where id = v_empleado.id returning * into v_empleado;
  perform private.pm11_auditar_empleado(
    'Personal · baja empleado', v_empleado.id, v_empleado.empresa_id, v_empleado.local_id,
    jsonb_build_object('estadoAnterior', 'activo', 'estadoNuevo', 'inactivo', 'motivoInformado', v_motivo is not null,
                       'membresiasRevocadas', coalesce(array_length(v_revocadas, 1), 0)));
  return jsonb_build_object('ok', true, 'yaBaja', false, 'empleado', to_jsonb(v_empleado));
end
$function$
;

CREATE OR REPLACE FUNCTION public.pm11_editar_empleado(p_empresa_id text, p_local_id text, p_empleado_id text, p_cambios jsonb DEFAULT '{}'::jsonb, p_nombre text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empleado public.empleados%rowtype;
  v_nombre text;
  v_datos jsonb;
  v_cambios jsonb := coalesce(p_cambios, '{}'::jsonb);
  v_campos jsonb;
  v_pin text := nullif(btrim(coalesce(p_cambios->>'pin', '')), '');
  v_cambio_datos boolean;
begin
  if auth.uid() is null or not private.pm11_puede_mutar_personal(p_empresa_id, p_local_id) then raise exception 'personal_contexto_no_autorizado'; end if;
  if p_cambios is null or jsonb_typeof(p_cambios) <> 'object' then raise exception 'empleado_cambios_invalidos'; end if;
  if v_pin is not null and v_pin !~ '^[0-9]{4,6}$' then raise exception 'empleado_pin_invalido'; end if;
  select * into v_empleado from public.empleados e where e.id = p_empleado_id for update;
  if not found then raise exception 'empleado_no_encontrado'; end if;
  if v_empleado.empresa_id <> p_empresa_id or v_empleado.local_id <> p_local_id then raise exception 'empleado_contexto_no_coincide'; end if;
  if v_empleado.estado <> 'activo' then raise exception 'empleado_no_activo'; end if;
  v_nombre := case when p_nombre is null then v_empleado.nombre else btrim(p_nombre) end;
  if nullif(v_nombre, '') is null then raise exception 'empleado_nombre_requerido'; end if;

  v_cambios := v_cambios - 'pin';
  v_datos := (v_empleado.datos - 'pin') || v_cambios || jsonb_build_object(
    'id', v_empleado.id, 'empresaId', v_empleado.empresa_id, 'localId', v_empleado.local_id,
    'nombre', v_nombre, 'activo', true, 'estado', 'activo'
  );
  perform private.pm11_validar_datos_laborales(v_datos);
  v_cambio_datos := v_nombre is distinct from v_empleado.nombre or v_datos is distinct from v_empleado.datos;

  if v_cambio_datos then
    update public.empleados set nombre = v_nombre, datos = v_datos where id = v_empleado.id returning * into v_empleado;
  end if;
  if v_pin is not null then
    insert into private.pm11_empleado_pin(empleado_id, pin_hash)
    values (v_empleado.id, extensions.crypt(v_pin, extensions.gen_salt('bf', 12)))
    on conflict (empleado_id) do update set pin_hash = excluded.pin_hash, updated_at = now();
  end if;
  if not v_cambio_datos and v_pin is null then
    return jsonb_build_object('ok', true, 'yaSinCambios', true, 'empleado', private.pm11_empleado_publico(v_empleado));
  end if;
  select coalesce(jsonb_agg(k order by k), '[]'::jsonb) into v_campos from jsonb_object_keys(v_cambios) k;
  perform private.pm11_auditar_empleado(
    'Personal · editar empleado', v_empleado.id, v_empleado.empresa_id, v_empleado.local_id,
    jsonb_build_object('campos', v_campos, 'nombreModificado', p_nombre is not null, 'pinConfigurado', v_pin is not null)
  );
  return jsonb_build_object('ok', true, 'yaSinCambios', false, 'empleado', private.pm11_empleado_publico(v_empleado));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.pm11_listar_empleados_modo(p_empresa_id text, p_local_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not private.pm11_puede_ver_personal(p_empresa_id, p_local_id) then
    return jsonb_build_object('ok', false, 'empleados', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'ok', true,
    'empleados', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'nombre', e.nombre, 'empresaId', e.empresa_id, 'localId', e.local_id,
        'activo', true,
        'pinConfigurado', exists(select 1 from private.pm11_empleado_pin h where h.empleado_id = e.id)
      ) order by e.nombre, e.id)
      from public.empleados e
      where e.empresa_id = p_empresa_id and e.local_id = p_local_id and e.estado = 'activo'
    ), '[]'::jsonb)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.pm11_reactivar_empleado(p_empresa_id text, p_local_id text, p_empleado_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empleado public.empleados%rowtype;
  v_revocadas bigint[];
  v_restauradas integer := 0;
begin
  if (select auth.uid()) is null or not private.pm13_p05_accion_autorizada(p_empresa_id, p_local_id, 'PM13_PERSONAL_ANULAR', 'ANULAR_ELIMINAR', 'LOCAL') then
    raise exception 'personal_contexto_no_autorizado';
  end if;
  select * into v_empleado from public.empleados e where e.id = p_empleado_id for update;
  if not found then raise exception 'empleado_no_encontrado'; end if;
  if v_empleado.empresa_id <> p_empresa_id or v_empleado.local_id <> p_local_id then raise exception 'empleado_contexto_no_coincide'; end if;
  if v_empleado.estado = 'activo' then return jsonb_build_object('ok', true, 'yaActivo', true, 'empleado', to_jsonb(v_empleado)); end if;
  if v_empleado.estado <> 'inactivo' then raise exception 'empleado_reactivacion_estado_invalido'; end if;

  -- A-01: devolver solo las membresías que esta baja desactivó.
  select coalesce(array_agg((value #>> '{}')::bigint), array[]::bigint[])
    into v_revocadas
    from jsonb_array_elements(coalesce(v_empleado.datos->'membresiasRevocadasEnBaja', '[]'::jsonb));

  if array_length(v_revocadas, 1) is not null then
    update public.membresias_usuario m
       set activo = true,
           updated_at = now()
     where m.id = any(v_revocadas)
       and m.activo = false;
    get diagnostics v_restauradas = row_count;
  end if;

  update public.empleados
     set estado = 'activo',
         reactivado_at = now(),
         datos = (datos - 'fechaBaja' - 'motivoBaja' - 'membresiasRevocadasEnBaja') || jsonb_build_object('activo', true, 'estado', 'activo')
   where id = v_empleado.id
  returning * into v_empleado;

  perform private.pm11_auditar_empleado(
    'Personal · reactivar empleado', v_empleado.id, v_empleado.empresa_id, v_empleado.local_id,
    jsonb_build_object('estadoAnterior', 'inactivo', 'estadoNuevo', 'activo', 'membresiasRestauradas', v_restauradas));
  return jsonb_build_object('ok', true, 'yaActivo', false, 'empleado', to_jsonb(v_empleado));
end
$function$
;

CREATE OR REPLACE FUNCTION public.pm11_verificar_pin_empleado(p_empresa_id text, p_local_id text, p_empleado_id text, p_pin text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_hash text;
begin
  if auth.uid() is null or not private.pm11_puede_ver_personal(p_empresa_id, p_local_id) then
    return jsonb_build_object('ok', false, 'verificado', false, 'codigo', 'no_autorizado');
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4,6}$' then
    return jsonb_build_object('ok', true, 'verificado', false);
  end if;
  if not exists(select 1 from public.empleados e where e.id = p_empleado_id and e.empresa_id = p_empresa_id and e.local_id = p_local_id and e.estado = 'activo') then
    return jsonb_build_object('ok', true, 'verificado', false);
  end if;
  select h.pin_hash into v_hash from private.pm11_empleado_pin h where h.empleado_id = p_empleado_id;
  return jsonb_build_object('ok', true, 'verificado', v_hash is not null and extensions.crypt(p_pin, v_hash) = v_hash);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.pm13_configurar_cargo_permiso(p_operation_id text, p_empresa_id text, p_local_id text, p_cargo_id uuid, p_clave text, p_accion text, p_alcance text, p_permitido boolean, p_motivo text)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.pm13_p05_configurar_cargo_permiso_controlado(
    p_operation_id, p_empresa_id, p_local_id, p_cargo_id, p_clave,
    p_accion, p_alcance, p_permitido, p_motivo, null
  )
$function$
;

CREATE OR REPLACE FUNCTION public.pm13_configurar_cargo_permiso_base(p_operation_id text, p_empresa_id text, p_local_id text, p_cargo_id uuid, p_clave text, p_accion text, p_alcance text, p_permitido boolean, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cat private.pm13_p05_acciones_catalogo%rowtype;
  v_prev public.abc_cargo_permisos%rowtype;
  v_row public.abc_cargo_permisos%rowtype;
  v_found boolean;
  v_version bigint;
  v_clave text := upper(btrim(coalesce(p_clave, '')));
  v_accion text := upper(btrim(coalesce(p_accion, '')));
  v_alcance text := upper(btrim(coalesce(p_alcance, '')));
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  perform private.pm13_cargo_validar_contexto(p_empresa_id, p_local_id);
  if nullif(btrim(coalesce(p_operation_id, '')), '') is null then raise exception 'cargo_permiso_operation_id_requerido'; end if;
  if p_cargo_id is null or not exists (
    select 1 from public.abc_cargos c
     where c.id = p_cargo_id and c.empresa_id = p_empresa_id and c.activo = true
  ) then raise exception 'cargo_no_disponible'; end if;
  if v_motivo is null then raise exception 'cargo_permiso_motivo_requerido'; end if;
  select * into v_cat
    from private.pm13_p05_acciones_catalogo c
   where c.clave = v_clave and c.accion = v_accion;
  if not found then raise exception 'cargo_permiso_clave_invalida'; end if;
  if v_alcance not in ('PROPIO','LOCAL','EMPRESA') then raise exception 'cargo_permiso_alcance_invalido'; end if;
  if not private.pm13_p05_alcance_cubre(v_cat.alcance_maximo, v_alcance) then raise exception 'cargo_permiso_alcance_fuera_de_catalogo'; end if;

  perform pg_advisory_xact_lock(hashtext('pm13_p05_permiso:' || p_empresa_id || ':' || p_cargo_id::text || ':' || v_clave || ':' || v_accion || ':' || v_alcance));
  select * into v_prev
    from public.abc_cargo_permisos cp
   where cp.empresa_id = p_empresa_id and cp.cargo_id = p_cargo_id
     and cp.clave = v_clave and cp.accion = v_accion and cp.alcance = v_alcance
   for update;
  v_found := found;
  if v_found then
    update public.abc_cargo_permisos
       set permitido = p_permitido, activo = true, version = v_prev.version + 1,
           motivo = v_motivo, updated_by = auth.uid(), updated_at = now()
     where id = v_prev.id
     returning * into v_row;
  else
    insert into public.abc_cargo_permisos(
      empresa_id, cargo_id, clave, accion, alcance, permitido, activo, version, motivo, created_by, updated_by
    ) values (
      p_empresa_id, p_cargo_id, v_clave, v_accion, v_alcance, p_permitido, true, 1, v_motivo, auth.uid(), auth.uid()
    ) returning * into v_row;
  end if;
  perform private.pm13_cargo_auditar(
    'CARGO_PERMISO_CONFIGURADO', p_empresa_id, p_local_id,
    jsonb_build_object(
      'cargoId', p_cargo_id,
      'clave', v_clave,
      'accion', v_accion,
      'alcance', v_alcance,
      'anterior', case when v_found then jsonb_build_object('permitido', v_prev.permitido, 'activo', v_prev.activo, 'version', v_prev.version) else null end,
      'nuevo', jsonb_build_object('permitido', p_permitido, 'activo', true, 'version', v_row.version),
      'motivo', v_motivo,
      'operationId', p_operation_id
    )
  );
  return jsonb_build_object(
    'ok', true, 'cargo_id', p_cargo_id, 'clave', v_clave, 'accion', v_accion,
    'alcance', v_alcance, 'permitido', p_permitido, 'version', v_row.version
  );
end
$function$
;

CREATE OR REPLACE FUNCTION public.pm13_configurar_cargo_permiso_v2(p_operation_id text, p_empresa_id text, p_local_id text, p_cargo_id uuid, p_clave text, p_accion text, p_alcance text, p_permitido boolean, p_motivo text, p_version_esperada bigint)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.pm13_p05_configurar_cargo_permiso_controlado(
    p_operation_id, p_empresa_id, p_local_id, p_cargo_id, p_clave,
    p_accion, p_alcance, p_permitido, p_motivo, p_version_esperada
  )
$function$
;

CREATE OR REPLACE FUNCTION public.pm13_configurar_excepcion_permiso(p_empresa_id text, p_local_id text, p_empleado_id text, p_clave text, p_accion text, p_alcance text, p_efecto text, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cat private.pm13_p05_acciones_catalogo%rowtype;
  v_member public.membresias_usuario%rowtype;
  v_employee public.empleados%rowtype;
  v_clave text := upper(btrim(coalesce(p_clave, '')));
  v_accion text := upper(btrim(coalesce(p_accion, '')));
  v_alcance text := upper(btrim(coalesce(p_alcance, '')));
  v_efecto text := lower(btrim(coalesce(p_efecto, '')));
  v_permitido boolean;
  v_version bigint;
begin
  if auth.uid() is null
     or nullif(btrim(coalesce(p_empresa_id,'')),'') is null
     or nullif(btrim(coalesce(p_local_id,'')),'') is null
     or nullif(btrim(coalesce(p_empleado_id,'')),'') is null then
    return jsonb_build_object('ok', false, 'codigo', 'contexto_no_autorizado');
  end if;
  if v_efecto not in ('heredar','permitir','denegar') then
    return jsonb_build_object('ok', false, 'codigo', 'efecto_no_valido');
  end if;
  if v_alcance not in ('PROPIO','LOCAL','EMPRESA') then
    return jsonb_build_object('ok', false, 'codigo', 'alcance_no_valido');
  end if;
  -- Solo el Propietario de la empresa gestiona excepciones.
  select * into v_member
    from public.membresias_usuario m
   where m.user_id = auth.uid() and m.empresa_id = p_empresa_id and m.activo = true
     and m.rol = 'Propietario'
     and ((m.todos_locales = false and m.local_id = p_local_id) or m.todos_locales = true)
   order by case when m.todos_locales = false then 0 else 1 end, m.id desc
   limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'membresia_no_autorizada');
  end if;
  -- El empleado debe existir en la empresa+local y estar activo.
  select * into v_employee from public.empleados e
   where e.id = p_empleado_id and e.empresa_id = p_empresa_id and e.local_id = p_local_id and e.estado = 'activo';
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'empleado_no_disponible');
  end if;
  -- La acción debe estar catalogada y el alcance dentro del máximo del catálogo.
  select * into v_cat from private.pm13_p05_acciones_catalogo c where c.clave = v_clave and c.accion = v_accion;
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'clave_no_catalogada');
  end if;
  if not private.pm13_p05_alcance_cubre(v_cat.alcance_maximo, v_alcance) then
    return jsonb_build_object('ok', false, 'codigo', 'alcance_fuera_de_catalogo');
  end if;

  if v_efecto = 'heredar' then
    update public.abc_permiso_excepciones
       set activo = false, updated_by = auth.uid(), updated_at = now()
     where empresa_id = p_empresa_id and empleado_id = p_empleado_id
       and clave = v_cat.clave and accion = v_cat.accion and alcance = v_alcance and activo = true;
    return jsonb_build_object('ok', true, 'efecto', 'heredar');
  end if;

  v_permitido := (v_efecto = 'permitir');
  select coalesce(max(version), 0) + 1 into v_version
    from public.abc_permiso_excepciones
   where empresa_id = p_empresa_id and empleado_id = p_empleado_id
     and clave = v_cat.clave and accion = v_cat.accion and alcance = v_alcance;
  -- Desactiva la anterior y escribe la nueva versión (transaccional, auditable).
  update public.abc_permiso_excepciones
     set activo = false, updated_by = auth.uid(), updated_at = now()
   where empresa_id = p_empresa_id and empleado_id = p_empleado_id
     and clave = v_cat.clave and accion = v_cat.accion and alcance = v_alcance and activo = true;
  insert into public.abc_permiso_excepciones
    (empresa_id, empleado_id, clave, accion, alcance, permitido, activo, version, motivo, created_by, updated_by)
  values
    (p_empresa_id, p_empleado_id, v_cat.clave, v_cat.accion, v_alcance, v_permitido, true, v_version,
     nullif(btrim(coalesce(p_motivo,'')),''), auth.uid(), auth.uid());
  return jsonb_build_object('ok', true, 'efecto', v_efecto, 'version', v_version);
end
$function$
;

CREATE OR REPLACE FUNCTION public.pm13_corte_dia_operativo(p_empresa_id text, p_local_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_regla private.abc_operating_day_reglas%rowtype;
begin
  if auth.uid() is null
     or nullif(btrim(coalesce(p_empresa_id,'')),'') is null
     or nullif(btrim(coalesce(p_local_id,'')),'') is null then
    return jsonb_build_object('ok', false, 'codigo', 'contexto_no_autorizado');
  end if;
  -- Cualquier miembro ACTIVO de la empresa+local (sin filtro de rol).
  if not exists (
    select 1 from public.membresias_usuario m
     where m.user_id = auth.uid() and m.empresa_id = p_empresa_id and m.activo = true
       and ((m.todos_locales = false and m.local_id = p_local_id) or m.todos_locales = true)
  ) then
    return jsonb_build_object('ok', false, 'codigo', 'membresia_no_autorizada');
  end if;
  if not exists (
    select 1 from public.locales l
     where l.id = p_local_id and l.empresa_id = p_empresa_id and l.activo = true
  ) then
    return jsonb_build_object('ok', false, 'codigo', 'local_no_disponible');
  end if;
  select * into v_regla
    from private.abc_operating_day_reglas r
   where r.empresa_id = p_empresa_id and r.local_id = p_local_id
     and r.vigente_desde <= now() and (r.vigente_hasta is null or r.vigente_hasta > now())
   order by r.vigente_desde desc, r.version desc
   limit 1;
  if not found then
    return jsonb_build_object('ok', true, 'cutoff_time', '00:00:00', 'timezone_name', 'Europe/Madrid', 'origen', 'defecto');
  end if;
  return jsonb_build_object('ok', true,
    'cutoff_time', to_char(v_regla.cutoff_time, 'HH24:MI:SS'),
    'timezone_name', v_regla.timezone_name,
    'version', v_regla.version,
    'origen', 'regla');
end
$function$
;

CREATE OR REPLACE FUNCTION public.pm13_listar_cargo_permisos(p_empresa_id text, p_local_id text, p_cargo_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform private.pm13_cargo_validar_contexto(p_empresa_id, p_local_id);
  if p_cargo_id is null or not exists (
    select 1 from public.abc_cargos c
     where c.id = p_cargo_id and c.empresa_id = p_empresa_id
  ) then
    raise exception 'cargo_no_encontrado';
  end if;
  return jsonb_build_object(
    'ok', true,
    'empresa_id', p_empresa_id,
    'local_id', p_local_id,
    'cargo_id', p_cargo_id,
    'permisos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'clave', cat.clave,
        'accion', cat.accion,
        'alcance_maximo', cat.alcance_maximo,
        'modulo', cat.modulo,
        'requiere_consulta', cat.requiere_consulta,
        'permitido', coalesce(cp.permitido, false),
        'alcance', cp.alcance,
        'activo', coalesce(cp.activo, false),
        'version', cp.version,
        'motivo', cp.motivo
      ) order by cat.clave, cat.accion)
      from private.pm13_p05_acciones_catalogo cat
      left join public.abc_cargo_permisos cp
        on cp.empresa_id = p_empresa_id
       and cp.cargo_id = p_cargo_id
       and cp.clave = cat.clave
       and cp.accion = cat.accion
       and cp.activo = true
    ), '[]'::jsonb)
  );
end
$function$
;

CREATE OR REPLACE FUNCTION public.pm13_listar_excepciones_empleado(p_empresa_id text, p_local_id text, p_empleado_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_member public.membresias_usuario%rowtype;
  v_employee public.empleados%rowtype;
  v_items jsonb;
begin
  if auth.uid() is null
     or nullif(btrim(coalesce(p_empresa_id,'')),'') is null
     or nullif(btrim(coalesce(p_local_id,'')),'') is null
     or nullif(btrim(coalesce(p_empleado_id,'')),'') is null then
    return jsonb_build_object('ok', false, 'codigo', 'contexto_no_autorizado');
  end if;
  -- Solo el Propietario de la empresa (mismo criterio que configurar).
  select * into v_member
    from public.membresias_usuario m
   where m.user_id = auth.uid() and m.empresa_id = p_empresa_id and m.activo = true
     and m.rol = 'Propietario'
     and ((m.todos_locales = false and m.local_id = p_local_id) or m.todos_locales = true)
   order by case when m.todos_locales = false then 0 else 1 end, m.id desc
   limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'membresia_no_autorizada');
  end if;
  -- El empleado debe existir en la empresa+local y estar activo.
  select * into v_employee from public.empleados e
   where e.id = p_empleado_id and e.empresa_id = p_empresa_id and e.local_id = p_local_id and e.estado = 'activo';
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'empleado_no_disponible');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'clave', ex.clave,
           'accion', ex.accion,
           'alcance', ex.alcance,
           'permitido', ex.permitido,
           'efecto', case when ex.permitido then 'permitir' else 'denegar' end,
           'version', ex.version,
           'motivo', ex.motivo,
           'updated_at', ex.updated_at
         ) order by ex.clave, ex.accion, ex.alcance), '[]'::jsonb)
    into v_items
    from public.abc_permiso_excepciones ex
   where ex.empresa_id = p_empresa_id and ex.empleado_id = p_empleado_id and ex.activo = true;
  return jsonb_build_object('ok', true, 'excepciones', v_items);
end
$function$
;

CREATE OR REPLACE FUNCTION private.abc_ajuste_caja_umbral(p_empresa_id text, p_local_id text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    (select (a.valor#>>'{}')::numeric
       from public.abc_config_ajustes a
      where a.empresa_id=p_empresa_id
        and a.local_id=p_local_id
        and a.clave='caja_diferencia_umbral'),
    0
  )
$function$
;

CREATE OR REPLACE FUNCTION private.abc_apariencia_colores_validos(p_colores jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select coalesce(
    p_colores is null
    or (
      jsonb_typeof(p_colores) = 'object'
      and (select count(*) from jsonb_object_keys(p_colores)) = 6
      and (
        select coalesce(bool_and(
                 p_colores ? k
                 and jsonb_typeof(p_colores -> k) = 'string'
                 and p_colores ->> k ~ '^#[0-9A-Fa-f]{6}$'
               ), false)
          from unnest(array['fondo','tarjetas','texto','enlaces','boton','detalle']) k
      )
    ),
    false);
$function$
;

CREATE OR REPLACE FUNCTION private.abc_apariencia_es_propietario(p_empresa_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(
    select 1 from public.membresias_usuario m
     where m.user_id = auth.uid()
       and m.empresa_id = p_empresa_id
       and m.activo = true
       and m.rol = 'Propietario'
  );
$function$
;

CREATE OR REPLACE FUNCTION private.abc_apariencia_puede_aplicar(p_empresa_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and exists(
    select 1
      from public.membresias_usuario m
     where m.user_id = auth.uid()
       and m.empresa_id = p_empresa_id
       and m.activo = true
       and (
         m.rol = 'Propietario'
         or exists(
           select 1 from public.apariencia_delegaciones d
            where d.empresa_id = p_empresa_id and d.rol = m.rol
         )
       )
  );
$function$
;

CREATE OR REPLACE FUNCTION private.abc_apariencia_rol(p_empresa_id text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select m.rol
    from public.membresias_usuario m
   where m.user_id = auth.uid()
     and m.empresa_id = p_empresa_id
     and m.activo = true
   order by case when m.todos_locales then 0 else 1 end, m.id desc
   limit 1;
$function$
;

CREATE OR REPLACE FUNCTION private.abc_apariencia_rol_existe(p_empresa_id text, p_rol text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(
    select 1 from public.membresias_usuario m
     where m.empresa_id = p_empresa_id
       and m.activo = true
       and m.rol = p_rol
  );
$function$
;

CREATE OR REPLACE FUNCTION private.abc_b06_validar_anticipo_movimiento()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_concepto text;
  v_moneda text;
begin
  select concepto,currency_code
    into v_concepto,v_moneda
    from public.abc_cobros_no_venta
   where empresa_id=new.empresa_id
     and local_id=new.local_id
     and id=new.anticipo_id;

  if v_concepto is distinct from 'ANTICIPO' then
    raise exception 'b06_fuente_no_es_anticipo';
  end if;
  if v_moneda is distinct from new.currency_code then
    raise exception 'b06_moneda_anticipo_incompatible';
  end if;
  if new.caja_operation_id is not null
     and not exists (
       select 1 from public.caja_operaciones
        where operation_id=new.caja_operation_id
          and empresa_id=new.empresa_id
          and local_id=new.local_id
     ) then
    raise exception 'b06_devolucion_caja_fuera_contexto';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.abc_c05_entidad_para_local(p_empresa_id text, p_local_id text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_entidad uuid;
  v_count integer;
begin
  select count(*)::integer into v_count
    from public.entidad_fiscal_locales efl
   where efl.empresa_id = p_empresa_id
     and efl.local_id = p_local_id
     and efl.activa = true;
  if v_count <> 1 then
    raise exception 'emisor_fiscal_ambiguo';
  end if;
  select efl.entidad_fiscal_id into v_entidad
    from public.entidad_fiscal_locales efl
   where efl.empresa_id = p_empresa_id
     and efl.local_id = p_local_id
     and efl.activa = true;
  return v_entidad;
end $function$
;

CREATE OR REPLACE FUNCTION private.abc_c07d_normalize_registro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_anterior public.abc_c07d_registros_fiscales%rowtype;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      new.empresa_id || ':' || new.entidad_fiscal_id::text, 0
    )
  );
  if new.evento = 'EMISION' and not exists (
    select 1
      from public.abc_c05_documentos_emitidos d
     where d.id = new.documento_id
       and d.empresa_id = new.empresa_id
       and d.entidad_fiscal_id = new.entidad_fiscal_id
       and d.estado = 'EMITIDO'
  ) then
    raise exception 'registro_fiscal_requiere_documento_emitido';
  end if;
  select * into v_anterior
    from public.abc_c07d_registros_fiscales r
   where r.empresa_id = new.empresa_id
     and r.entidad_fiscal_id = new.entidad_fiscal_id
   order by r.secuencia desc
   limit 1
   for update;
  new.secuencia := coalesce(v_anterior.secuencia, 0) + 1;
  new.hash_anterior_sha256 := v_anterior.hash_sha256;
  new.hash_sha256 := encode(
    extensions.digest(coalesce(v_anterior.hash_sha256, '') || new.snapshot::text, 'sha256'),
    'hex'
  );
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION private.abc_calcular_linea_tpv_configurada(p_empresa_id text, p_local_id text, p_producto_id text, p_currency_code text, p_cantidad numeric, p_expected_product_version bigint, p_selecciones jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_catalog public.catalogo_tpv_productos%rowtype;
  v_currency text:=upper(btrim(coalesce(p_currency_code,'')));
  v_cantidad numeric(24,8);
  v_norm jsonb;
  v_pg record;
  v_sel jsonb;
  v_opt public.catalogo_tpv_opciones%rowtype;
  v_group_count integer;
  v_seen integer:=0;
  v_option_unit_delta numeric(24,8):=0;
  v_option_base numeric(24,8):=0;
  v_option_tax numeric(24,8):=0;
  v_option_total numeric(24,8):=0;
  v_component_base numeric(24,8);
  v_component_tax numeric(24,8);
  v_component_total numeric(24,8);
  v_component_tax_pct numeric(9,4);
  v_configured_unit numeric(24,8);
  v_base_product_base numeric(24,8);
  v_base_product_tax numeric(24,8);
  v_base_product_total numeric(24,8);
  v_base numeric(24,8);
  v_impuestos numeric(24,8);
  v_total numeric(24,8);
  v_options jsonb:='[]'::jsonb;
begin
  if nullif(btrim(coalesce(p_producto_id,'')),'') is null then
    raise exception 'producto_id_requerido';
  end if;
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'moneda_linea_invalida'; end if;
  if p_cantidad is null or p_cantidad<=0 then raise exception 'cantidad_invalida'; end if;
  if p_cantidad<>round(p_cantidad,8) then raise exception 'cantidad_precision_maxima_excedida'; end if;
  if p_expected_product_version is null or p_expected_product_version<1 then
    raise exception 'catalogo_producto_version_requerida';
  end if;

  v_norm:=private.abc_normalizar_selecciones_tpv(p_selecciones);

  select c.*
    into v_catalog
    from public.catalogo_tpv_productos c
    join public.entidad_fiscal_local_monedas elm
      on elm.empresa_id=c.empresa_id
     and elm.local_id=c.local_id
     and elm.entidad_fiscal_id=c.entidad_fiscal_id
     and elm.currency_code=c.currency_code
    join public.entidades_fiscales ef
      on ef.empresa_id=c.empresa_id
     and ef.id=c.entidad_fiscal_id
   where c.empresa_id=p_empresa_id
     and c.local_id=p_local_id
     and c.producto_id=btrim(p_producto_id)
     and c.currency_code=v_currency
     and c.activo=true
     and elm.activa=true
     and ef.activa=true
   for share of c;

  if not found then raise exception 'producto_tpv_no_disponible'; end if;
  if v_catalog.version<>p_expected_product_version then
    raise exception 'catalogo_producto_version_conflict';
  end if;

  if not v_catalog.fraccionable and p_cantidad<>trunc(p_cantidad) then
    raise exception 'cantidad_no_fraccionable';
  end if;
  if round(p_cantidad,v_catalog.precision_cantidad::integer)<>p_cantidad then
    raise exception 'cantidad_precision_invalida';
  end if;
  v_cantidad:=p_cantidad::numeric(24,8);

  for v_pg in
    select
      pg.grupo_id,pg.min_selecciones,pg.max_selecciones,
      pg.version as product_group_version,
      g.nombre as grupo_nombre,g.tipo_grupo,g.version as group_version
    from public.catalogo_tpv_producto_grupos pg
    join public.catalogo_tpv_grupos_opciones g
      on g.empresa_id=pg.empresa_id
     and g.local_id=pg.local_id
     and g.id=pg.grupo_id
    where pg.empresa_id=p_empresa_id
      and pg.local_id=p_local_id
      and pg.producto_id=v_catalog.producto_id
      and pg.currency_code=v_currency
      and pg.activo=true
      and g.activo=true
    order by pg.orden,g.orden,pg.grupo_id
    for share of pg,g
  loop
    if v_pg.tipo_grupo='VARIANTE' and v_pg.max_selecciones<>1 then
      raise exception 'grupo_variante_config_invalida';
    end if;

    select coalesce(sum((x->>'cantidad')::integer),0)::integer
      into v_group_count
      from jsonb_array_elements(v_norm) x
     where (x->>'grupo_id')::uuid=v_pg.grupo_id;

    if v_group_count<v_pg.min_selecciones then
      raise exception 'grupo_min_selecciones_incumplido:%',v_pg.grupo_id;
    end if;
    if v_group_count>v_pg.max_selecciones then
      raise exception 'grupo_max_selecciones_excedido:%',v_pg.grupo_id;
    end if;

    for v_sel in
      select value
        from jsonb_array_elements(v_norm)
       where (value->>'grupo_id')::uuid=v_pg.grupo_id
       order by value->>'opcion_id'
    loop
      if (v_sel->>'expected_group_version')::bigint<>v_pg.group_version then
        raise exception 'catalogo_grupo_version_conflict';
      end if;
      if (v_sel->>'expected_product_group_version')::bigint<>v_pg.product_group_version then
        raise exception 'catalogo_producto_grupo_version_conflict';
      end if;

      select o.*
        into v_opt
        from public.catalogo_tpv_opciones o
       where o.empresa_id=p_empresa_id
         and o.local_id=p_local_id
         and o.grupo_id=v_pg.grupo_id
         and o.id=(v_sel->>'opcion_id')::uuid
         and o.currency_code=v_currency
         and o.activo=true
       for share;

      if not found then raise exception 'opcion_tpv_no_disponible'; end if;
      if v_opt.version<>(v_sel->>'expected_option_version')::bigint then
        raise exception 'catalogo_opcion_version_conflict';
      end if;
      if (v_sel->>'cantidad')::integer>v_opt.max_cantidad then
        raise exception 'opcion_max_cantidad_excedida';
      end if;
      if v_pg.tipo_grupo='VARIANTE' and v_opt.tipo_opcion<>'VARIANTE' then
        raise exception 'opcion_incompatible_con_grupo_variante';
      end if;
      if v_pg.tipo_grupo='MODIFICADOR' and v_opt.tipo_opcion='VARIANTE' then
        raise exception 'opcion_variante_en_grupo_modificador';
      end if;

      v_component_tax_pct:=case
        when v_opt.hereda_impuesto then v_catalog.impuesto_pct
        else v_opt.impuesto_pct
      end;
      v_component_base:=round(
        v_cantidad*(v_sel->>'cantidad')::integer*v_opt.delta_precio,8
      );
      v_component_tax:=round(v_component_base*v_component_tax_pct/100,8);
      v_component_total:=round(v_component_base+v_component_tax,8);

      v_option_unit_delta:=v_option_unit_delta+
        ((v_sel->>'cantidad')::integer*v_opt.delta_precio);
      v_option_base:=v_option_base+v_component_base;
      v_option_tax:=v_option_tax+v_component_tax;
      v_option_total:=v_option_total+v_component_total;
      v_seen:=v_seen+1;

      v_options:=v_options||jsonb_build_array(jsonb_build_object(
        'grupo_id',v_pg.grupo_id,
        'grupo_nombre',v_pg.grupo_nombre,
        'tipo_grupo',v_pg.tipo_grupo,
        'opcion_id',v_opt.id,
        'opcion_nombre',v_opt.nombre,
        'tipo_opcion',v_opt.tipo_opcion,
        'cantidad',(v_sel->>'cantidad')::integer,
        'delta_precio_unitario',v_opt.delta_precio,
        'impuesto_pct',v_component_tax_pct,
        'base',v_component_base,
        'impuestos',v_component_tax,
        'total',v_component_total,
        'catalog_group_version',v_pg.group_version,
        'catalog_product_group_version',v_pg.product_group_version,
        'catalog_option_version',v_opt.version,
        'snapshot',jsonb_build_object(
          'hereda_impuesto',v_opt.hereda_impuesto,
          'catalog_snapshot',v_opt.snapshot_origen
        )
      ));
    end loop;
  end loop;

  if v_seen<>jsonb_array_length(v_norm) then
    raise exception 'seleccion_no_pertenece_producto';
  end if;

  v_configured_unit:=round(v_catalog.precio_unitario+v_option_unit_delta,8);
  if v_configured_unit<0 then raise exception 'precio_configurado_negativo'; end if;

  if v_catalog.precio_con_impuesto is null then
    v_base_product_base:=round(v_cantidad*v_catalog.precio_unitario,8);
    v_base_product_tax:=round(v_base_product_base*v_catalog.impuesto_pct/100,8);
  else
    -- D31: el componente del producto sale exacto de cantidad x precio con
    -- impuesto; base e impuesto se derivan del total. Las opciones mantienen
    -- su propia base de calculo.
    v_base_product_total:=round(v_cantidad*v_catalog.precio_con_impuesto,8);
    v_base_product_base:=round(v_base_product_total/(1+v_catalog.impuesto_pct/100),8);
    v_base_product_tax:=round(v_base_product_total-v_base_product_base,8);
  end if;
  v_base:=round(v_base_product_base+v_option_base,8);
  v_impuestos:=round(v_base_product_tax+v_option_tax,8);
  v_total:=round(v_base+v_impuestos,8);

  if v_base<0 or v_impuestos<0 or v_total<0 then
    raise exception 'importe_configurado_negativo';
  end if;

  return jsonb_build_object(
    'producto_id',v_catalog.producto_id,
    'nombre',v_catalog.nombre,
    'unidad',v_catalog.unidad,
    'cantidad',v_cantidad,
    'currency_code',v_catalog.currency_code,
    'entidad_fiscal_id',v_catalog.entidad_fiscal_id,
    'precio_unitario',v_configured_unit,
    'descuento_total',0,
    'base',v_base,
    'impuesto_base_pct',v_catalog.impuesto_pct,
    'impuestos',v_impuestos,
    'total',v_total,
    'catalog_version',v_catalog.version,
    'opciones',v_options,
    'snapshot_comercial',jsonb_build_object(
      'producto_id',v_catalog.producto_id,
      'nombre',v_catalog.nombre,
      'unidad',v_catalog.unidad,
      'currency_code',v_catalog.currency_code,
      'entidad_fiscal_id',v_catalog.entidad_fiscal_id,
      'precio_base_unitario',v_catalog.precio_unitario,
      'precio_configurado_unitario',v_configured_unit,
      'impuesto_base_pct',v_catalog.impuesto_pct,
      'precio_con_impuesto',v_catalog.precio_con_impuesto,
      'catalog_version',v_catalog.version,
      'catalog_snapshot',v_catalog.snapshot_origen,
      'opciones',v_options
    ),
    'snapshot_calculo',jsonb_build_object(
      'modo','SERVER_AUTHORITY_A04',
      'cantidad',v_cantidad,
      'precio_base_unitario',v_catalog.precio_unitario,
      'delta_opciones_unitario',v_option_unit_delta,
      'precio_configurado_unitario',v_configured_unit,
      'base_producto',v_base_product_base,
      'impuesto_producto',v_base_product_tax,
      'base_opciones',v_option_base,
      'impuesto_opciones',v_option_tax,
      'descuento_total',0,
      'base',v_base,
      'impuestos',v_impuestos,
      'total',v_total,
      'round_scale',8,
      'precio_con_impuesto',v_catalog.precio_con_impuesto,
      'opciones',v_options
    )
  );
end $function$
;

CREATE OR REPLACE FUNCTION private.abc_catalogo_numero(p_texto text)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
    when btrim(coalesce(p_texto,'')) ~ '^[0-9]{1,15}(\.[0-9]{1,20})?$' then round(btrim(p_texto)::numeric,8)
    else null
  end
$function$
;

CREATE OR REPLACE FUNCTION private.abc_catalogo_puede_gestionar(p_empresa_id text, p_local_id text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_rol text;
begin
  if auth.uid() is null then return false; end if;
  if nullif(btrim(coalesce(p_empresa_id,'')),'') is null
     or nullif(btrim(coalesce(p_local_id,'')),'') is null then
    return false;
  end if;
  if not private.la_tiene_local(p_empresa_id,p_local_id) then return false; end if;

  select m.rol
    into v_rol
    from public.membresias_usuario m
   where m.user_id=auth.uid()
     and m.empresa_id=p_empresa_id
     and m.activo=true
     and (
       (m.todos_locales=false and m.local_id=p_local_id)
       or (m.todos_locales=true and m.local_id is null)
     )
   order by
     case when m.todos_locales=false and m.local_id=p_local_id then 0 else 1 end,
     m.id desc
   limit 1;

  return coalesce(v_rol,'') in ('Propietario','Encargado');
end $function$
;

CREATE OR REPLACE FUNCTION private.abc_cfg2_diferencia_estado(p_empresa_id text, p_local_id text, p_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cierre public.caja_cierres%rowtype;
  v_currency text;
  v_counted numeric(24,8);
  v_expected numeric(24,8);
  v_diff numeric(24,8);
  v_umbral numeric;
  v_req boolean;
  v_reg public.caja_cierre_diferencias%rowtype;
  v_found boolean;
  v_bloq jsonb:='[]'::jsonb;
begin
  select * into v_cierre
    from public.caja_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.session_id=p_session_id
     and c.estado in ('PROVISIONAL','FINAL')
   order by c.started_at desc, c.created_at desc
   limit 1;
  if not found then
    return jsonb_build_object('cierre_id',null,'difference',null,'bloqueos','[]'::jsonb);
  end if;

  v_currency:=nullif(upper(btrim(coalesce(v_cierre.expected_snapshot->>'currency_code',''))),'');
  if v_currency is null then
    return jsonb_build_object('cierre_id',v_cierre.id,'cierre_estado',v_cierre.estado,'difference',null,'bloqueos','[]'::jsonb);
  end if;
  select cc.counted_amount into v_counted
    from public.caja_conteos cc
   where cc.cierre_id=v_cierre.id and cc.currency_code=v_currency
   order by cc.numero desc
   limit 1;
  if v_counted is null then
    return jsonb_build_object('cierre_id',v_cierre.id,'cierre_estado',v_cierre.estado,'difference',null,'bloqueos','[]'::jsonb);
  end if;

  v_expected:=round(coalesce((
    select sum(coalesce(co.efecto_efectivo,0)) from public.caja_operaciones co
     where co.empresa_id=p_empresa_id and co.local_id=p_local_id and co.session_id=p_session_id
       and upper(coalesce(co.currency_code,v_currency))=v_currency),0),8)::numeric(24,8);
  v_diff:=(v_counted-v_expected)::numeric(24,8);
  v_umbral:=private.abc_ajuste_caja_umbral(p_empresa_id,p_local_id);
  v_req:=abs(v_diff)>v_umbral;

  select * into v_reg from public.caja_cierre_diferencias d where d.cierre_id=v_cierre.id;
  v_found:=found;

  if v_diff<>0 then
    if not v_found then
      v_bloq:=jsonb_build_array('DIFERENCIA_SIN_MOTIVO');
    elsif v_reg.difference<>v_diff then
      v_bloq:=jsonb_build_array('DIFERENCIA_CAMBIADA');
    elsif v_reg.estado='RECHAZADA' then
      v_bloq:=jsonb_build_array('DIFERENCIA_RECHAZADA');
    elsif v_reg.estado='REGISTRADA' and v_req then
      v_bloq:=jsonb_build_array('DIFERENCIA_PENDIENTE_APROBACION');
    end if;
  end if;

  return jsonb_build_object(
    'cierre_id',v_cierre.id,
    'cierre_estado',v_cierre.estado,
    'currency_code',v_currency,
    'expected_amount',v_expected,
    'counted_amount',v_counted,
    'difference',v_diff,
    'umbral',v_umbral,
    'requiere_aprobacion',v_diff<>0 and v_req,
    'registro',case when v_found then jsonb_build_object(
      'estado',v_reg.estado,'motivo',v_reg.motivo,'motivo_por',v_reg.motivo_por,'motivo_at',v_reg.motivo_at,
      'difference',v_reg.difference,'umbral_aplicado',v_reg.umbral_aplicado,
      'requiere_aprobacion',v_reg.requiere_aprobacion,'version',v_reg.version,
      'decidido_por',v_reg.decidido_por,'decidido_at',v_reg.decidido_at,'decision_motivo',v_reg.decision_motivo
    ) else null end,
    'bloqueos',v_bloq
  );
end $function$
;

CREATE OR REPLACE FUNCTION private.abc_cfg2_guard_diferencia_caja()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_bloq jsonb;
begin
  if new.estado='CERRADA_FINAL' and old.estado='CIERRE_PROVISIONAL' then
    v_bloq:=private.abc_cfg2_diferencia_estado(new.empresa_id,new.local_id,new.id)->'bloqueos';
    if jsonb_array_length(v_bloq)>0 then
      raise exception 'cierre_definitivo_diferencia_pendiente:%',v_bloq::text;
    end if;
  end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION private.es_admin_plataforma()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
  select auth.uid() is not null
     and exists (
       select 1 from private.plataforma_admins a where a.user_id = auth.uid()
     )
     and exists (
       select 1
         from public.perfiles p
        where p.user_id = auth.uid()
          and p.activo = true
          and p.rol = 'Propietario'
     );
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_bloqueos_eliminacion(p_empresa_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_empresa public.empresas%rowtype;
  v_baja private.plataforma_bajas%rowtype;
  v_hay_baja boolean;
  v_bloqueos jsonb := '[]'::jsonb;
  v_hasta timestamptz;
  v_copia boolean := false;
begin
  select * into v_empresa from public.empresas e where e.id = p_empresa_id;
  if not found then
    raise exception 'Empresa no encontrada' using errcode = 'P0002';
  end if;

  select * into v_baja from private.plataforma_bajas b where b.empresa_id = p_empresa_id and b.reactivada_en is null;
  v_hay_baja := found;

  if v_empresa.activo is true then
    v_bloqueos := v_bloqueos || to_jsonb('empresa_activa'::text);
  end if;
  if not v_hay_baja then
    v_bloqueos := v_bloqueos || to_jsonb('sin_registro_de_baja'::text);
  else
    v_hasta := v_baja.baja_en + make_interval(days => private.plataforma_dias_gracia());
    if now() < v_hasta then
      v_bloqueos := v_bloqueos || to_jsonb('plazo_de_gracia'::text);
    end if;
    v_copia := exists (
      select 1 from private.plataforma_exportaciones x
       where x.empresa_id = p_empresa_id and x.exportado_en >= v_baja.baja_en
    );
    if not v_copia then
      v_bloqueos := v_bloqueos || to_jsonb('sin_copia'::text);
    end if;
  end if;

  return jsonb_build_object('bloqueos', v_bloqueos, 'plazo_hasta', v_hasta, 'copia_hecha', v_copia);
end;
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_condicion(p_modo text, p_columna text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
  select case p_modo
    when 'empresa_id' then format('%I = $1', p_columna)
    when 'local_id' then 'local_id = any($2)'
    when 'datos_localid' then '(datos ->> ''localId'') = any($2)'
  end;
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_contar_empresa(p_empresa_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_locales text[];
  r record;
  v_n bigint;
  v_res jsonb := '{}'::jsonb;
begin
  select coalesce(array_agg(l.id), '{}'::text[]) into v_locales from public.locales l where l.empresa_id = p_empresa_id;
  for r in select * from private.plataforma_plan_purga() order by orden loop
    execute format('select count(*) from %I.%I where %s', r.esquema, r.tabla, private.plataforma_condicion(r.modo, r.columna))
      into v_n using p_empresa_id, v_locales;
    if v_n > 0 then
      v_res := v_res || jsonb_build_object(r.tabla, v_n);
    end if;
  end loop;
  return v_res;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_cuentas_huerfanas(p_empresa_id text)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
  select coalesce(array_agg(distinct m.user_id), '{}'::uuid[])
    from public.membresias_usuario m
   where m.empresa_id = p_empresa_id
     and not exists (select 1 from public.membresias_usuario m2 where m2.user_id = m.user_id and m2.empresa_id <> p_empresa_id)
     and not exists (select 1 from private.plataforma_admins a where a.user_id = m.user_id);
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_dias_gracia()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'private'
AS $function$
  select coalesce((select (a.valor #>> '{}')::int from private.plataforma_ajustes a where a.clave = 'dias_gracia_borrado'), 30);
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_empresa_del_llamante()
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_n integer;
  v_empresa text;
begin
  select count(distinct m.empresa_id), min(m.empresa_id)
    into v_n, v_empresa
    from public.membresias_usuario m
    join public.empresas e on e.id = m.empresa_id and e.activo = true
   where m.user_id = auth.uid() and m.activo = true;
  if v_n = 0 then return null; end if;
  if v_n > 1 then
    raise exception 'almacen_kv_empresa_ambigua' using errcode = '42501';
  end if;
  return v_empresa;
end
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_exigir_admin()
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
begin
  if auth.uid() is null then
    raise exception 'Sesión requerida' using errcode = '42501';
  end if;
  if not private.es_admin_plataforma() then
    raise exception 'Administrador de plataforma requerido' using errcode = '42501';
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_f4_kv_empresa()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_n integer;
  v_empresa text;
begin
  if tg_op = 'INSERT' then
    if nullif(btrim(coalesce(new.empresa_id, '')), '') is not null then
      return new;
    end if;
    new.empresa_id := null;
    if jsonb_typeof(new.value) = 'object'
       and nullif(btrim(coalesce(new.value->>'empresaId', '')), '') is not null then
      new.empresa_id := btrim(new.value->>'empresaId');
      return new;
    end if;
    if v_uid is null then
      return new; -- sin usuario (servicio, migración): lo resuelve NOT NULL
    end if;
    select count(distinct m.empresa_id), min(m.empresa_id)
      into v_n, v_empresa
      from public.membresias_usuario m
      join public.empresas e on e.id = m.empresa_id and e.activo = true
     where m.user_id = v_uid and m.activo = true;
    if v_n = 1 then
      new.empresa_id := v_empresa;
      return new;
    end if;
    raise exception 'almacen_kv_empresa_no_determinada' using errcode = '42501';
  end if;

  if v_uid is not null and new.empresa_id is distinct from old.empresa_id then
    raise exception 'almacen_kv_empresa_inmutable' using errcode = '42501';
  end if;
  return new;
end
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_f4b_lista_productos_inicial()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into public.almacen_kv (empresa_id, key, value)
  values (new.id, 'productos', '[]'::jsonb)
  on conflict (empresa_id, key) do nothing;
  return new;
end
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_f4e_movimientos_empresa()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_empresa text;
  v_local text;
begin
  if tg_op = 'UPDATE' then
    if v_uid is not null
       and (new.empresa_id is distinct from old.empresa_id or new.local_id is distinct from old.local_id) then
      raise exception 'movimientos_empresa_inmutable' using errcode = '42501';
    end if;
    return new;
  end if;

  v_local := nullif(btrim(coalesce(new.local_id, '')), '');
  if v_local is null then
    v_local := nullif(btrim(coalesce(new.datos->>'localId', '')), '');
  end if;
  v_empresa := nullif(btrim(coalesce(new.empresa_id, '')), '');
  if v_empresa is null then
    v_empresa := nullif(btrim(coalesce(new.datos->>'empresaId', '')), '');
  end if;
  if v_empresa is null and v_local is not null then
    select l.empresa_id into v_empresa from public.locales l where l.id = v_local;
  end if;
  if v_empresa is null and v_uid is not null then
    v_empresa := private.plataforma_empresa_del_llamante();
  end if;
  if v_empresa is null and v_uid is not null then
    raise exception 'movimientos_empresa_no_determinada' using errcode = '42501';
  end if;
  new.empresa_id := v_empresa;
  new.local_id := v_local;
  return new;
end
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_perfil_gestionable(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null
     and p_user is not null
     and exists (
       select 1 from public.perfiles pc
        where pc.user_id = auth.uid() and pc.activo = true and pc.rol = 'Propietario')
     and exists (
       select 1
         from public.membresias_usuario mc
         join public.empresas e on e.id = mc.empresa_id and e.activo = true
         join public.membresias_usuario mo on mo.empresa_id = mc.empresa_id and mo.user_id = p_user and mo.activo = true
        where mc.user_id = auth.uid() and mc.activo = true and mc.rol = 'Propietario')
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_plan_purga()
 RETURNS TABLE(orden integer, esquema text, tabla text, modo text, columna text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_pend oid[];
  v_hojas oid[];
  v_n int := 0;
  v_oid oid;
begin
  select coalesce(array_agg(c.oid), '{}'::oid[]) into v_pend
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where c.relkind = 'r'
     and (
       -- tablas de la aplicación
       (n.nspname = 'public' and c.relname not in ('empresas', 'perfiles')
         and (
           exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'empresa_id' and not a.attisdropped and a.attnum > 0)
           or c.relname in ('suscripciones_push', 'fichajes_registro', 'movimientos_registro')
         ))
       -- tablas internas con datos de empresa (menos las propias de plataforma: actas, copias, bajas...)
       or (n.nspname = 'private' and c.relname not like 'plataforma\_%'
         and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'empresa_id' and not a.attisdropped and a.attnum > 0))
     );

  loop
    exit when cardinality(v_pend) = 0;

    select coalesce(array_agg(t.oid order by t.relname), '{}'::oid[]) into v_hojas
      from (
        select p.oid, c.relname
          from unnest(v_pend) as p(oid)
          join pg_class c on c.oid = p.oid
         where not exists (
           select 1 from pg_constraint k
            where k.contype = 'f'
              and k.confrelid = p.oid
              and k.conrelid = any(v_pend)
              and k.conrelid <> k.confrelid
         )
      ) t;

    if cardinality(v_hojas) = 0 then
      raise exception 'plataforma_ciclo_de_claves_ajenas' using errcode = 'P0001';
    end if;

    foreach v_oid in array v_hojas loop
      v_n := v_n + 1;
      orden := v_n;
      select n.nspname, c.relname into esquema, tabla
        from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.oid = v_oid;
      if exists (select 1 from pg_attribute a where a.attrelid = v_oid and a.attname = 'empresa_id' and not a.attisdropped and a.attnum > 0) then
        modo := 'empresa_id'; columna := 'empresa_id';
      elsif exists (select 1 from pg_attribute a where a.attrelid = v_oid and a.attname = 'local_id' and not a.attisdropped and a.attnum > 0) then
        modo := 'local_id'; columna := 'local_id';
      elsif exists (select 1 from pg_attribute a where a.attrelid = v_oid and a.attname = 'datos' and not a.attisdropped and a.attnum > 0) then
        modo := 'datos_localid'; columna := 'datos';
      else
        raise exception 'plataforma_tabla_sin_forma_de_atribuir: %', tabla using errcode = 'P0001';
      end if;
      return next;
    end loop;

    v_pend := coalesce(array(select x from unnest(v_pend) as x where x <> all(v_hojas)), '{}'::oid[]);
  end loop;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_registrar_admin(p_user_id uuid, p_nota text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
begin
  if not exists (
    select 1 from public.perfiles p
     where p.user_id = p_user_id and p.activo = true and p.rol = 'Propietario'
  ) then
    raise exception 'La cuenta debe tener un perfil Propietario activo' using errcode = '22023';
  end if;
  insert into private.plataforma_admins(user_id, nota)
  values (p_user_id, left(nullif(btrim(coalesce(p_nota, '')), ''), 200))
  on conflict (user_id) do nothing;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_tablas_sin_alcance()
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
  select coalesce(array_agg(n.nspname || '.' || c.relname order by n.nspname, c.relname), '{}'::text[])
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'private')
     and c.relkind = 'r'
     and (n.nspname, c.relname) not in (select p.esquema, p.tabla from private.plataforma_plan_purga() p)
     and not (n.nspname = 'private' and c.relname like 'plataforma\_%')
     and (n.nspname || '.' || c.relname) not in (
       'public.empresas', 'public.perfiles',
       'public.abc_b06_politica_conceptos', 'public.operaciones_procesadas', 'public.pm29_res', 'public.prefiltro_limites',
       'private.abc_b07_proveedores', 'private.g1_operation_ids_global', 'private.la_instalacion_estado',
       'private.pm27_prod_recovery_20260914'
     );
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_validar_operation_id(p_operation_id text)
 RETURNS void
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
begin
  if p_operation_id is null or p_operation_id !~ '^[A-Za-z0-9._:-]{8,120}$' then
    raise exception 'operation_id inválido' using errcode = '22023';
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.plataforma_vincular_propietario(p_empresa_id text, p_user_id uuid, p_nombre text DEFAULT NULL::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_rol text;
  v_activo boolean;
  v_empleado text;
  v_perfil_existe boolean := false;
  v_membresia_id bigint;
begin
  if not exists (
    select 1 from auth.users u where u.id = p_user_id and u.deleted_at is null
  ) then
    raise exception 'La cuenta indicada no existe' using errcode = '22023';
  end if;

  select true, p.rol, p.activo, p.empleado_id
    into v_perfil_existe, v_rol, v_activo, v_empleado
    from public.perfiles p
   where p.user_id = p_user_id;

  if not coalesce(v_perfil_existe, false) then
    insert into public.perfiles(user_id, rol, empleado_id, nombre, activo)
    values (p_user_id, 'Propietario', null, left(nullif(btrim(coalesce(p_nombre, '')), ''), 160), true);
  else
    if v_rol <> 'Propietario' or v_empleado is not null then
      raise exception 'La cuenta ya tiene otro rol y no puede ser Propietario de una empresa' using errcode = '22023';
    end if;
    if v_activo is not true then
      raise exception 'La cuenta está desactivada' using errcode = '22023';
    end if;
  end if;

  v_membresia_id := hashtextextended(
    'la-suite-owner-membership:' || p_user_id::text || ':' || p_empresa_id, 0
  ) & 9223372036854775807::bigint;

  insert into public.membresias_usuario(id, user_id, empresa_id, local_id, todos_locales, rol, activo)
  values (v_membresia_id, p_user_id, p_empresa_id, null, true, 'Propietario', true)
  on conflict (id) do update set activo = true;

  return v_membresia_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.pm06_proteger_identidad_y_total()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  origen text := case when tg_table_name='facturas_directas_empresa' then 'directa' else 'albaran' end;
  pagado numeric; total_old numeric; total_new numeric;
begin
  if new.empresa_id is distinct from old.empresa_id or new.local_id is distinct from old.local_id then raise exception 'identidad_documental_inmutable'; end if;
  select coalesce(sum(case when estado='CONFIRMADO' then importe else -importe end),0) into pagado
    from public.pagos_factura where factura_id=old.id and origen_factura=origen and empresa_id=old.empresa_id and local_id=old.local_id;
  if pagado > 0 then
    total_old := private.pm06_total_datos(origen,old.datos);
    total_new := private.pm06_total_datos(origen,new.datos);
    if total_new is distinct from total_old then raise exception 'factura_con_pagos_no_admite_cambio_importe'; end if;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.pm06_proyectar_gasto_factura()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  gid text := 'fdg:' || new.id;
  estado_doc text := coalesce(new.datos->>'estado','ACTIVA');
  concepto text := coalesce(nullif(new.datos->>'concepto',''),'Factura directa');
  importe numeric := round(coalesce(nullif(new.datos->>'importeTotal','')::numeric,0),2);
  fecha_doc text := coalesce(nullif(new.datos->>'fecha',''),current_date::text);
  categoria text := coalesce(new.datos->>'categoria','');
begin
  insert into public.gastos_empresa(id,empresa_id,local_id,factura_directa_id,datos,created_at,updated_at)
  values(gid,new.empresa_id,new.local_id,new.id,
    jsonb_build_object('id',gid,'empresaId',new.empresa_id,'localId',new.local_id,'facturaDirectaId',new.id,'concepto',concepto,'importe',importe,'fecha',fecha_doc,'categoria',categoria,'origen','factura_directa','estado',case when estado_doc in ('ANULADA','CANCELADA') then 'ANULADO' else 'ACTIVO' end),now(),now())
  on conflict (id) do update set empresa_id=excluded.empresa_id,local_id=excluded.local_id,factura_directa_id=excluded.factura_directa_id,datos=excluded.datos,updated_at=now();
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.pm06_puede_gestionar_finanzas()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
  select private.la_usuario_activo() and not private.plataforma_debe_cambiar_password()
     and coalesce(private.la_rol() in ('Propietario','Encargado'), false);
$function$
;

CREATE OR REPLACE FUNCTION private.pm06_total_datos(p_origen text, d jsonb)
 RETURNS numeric
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_temp'
AS $function$
declare total numeric;
begin
  if p_origen='directa' then return round(coalesce(nullif(d->>'importeTotal','')::numeric,0),2); end if;
  if p_origen='albaran' then
    select coalesce(sum((coalesce(nullif(x->>'importe','')::numeric,0)+coalesce(nullif(x->>'canon','')::numeric,0))*(1+coalesce(nullif(x->>'ivaPct','')::numeric,0)/100)),0)
      into total from jsonb_array_elements(coalesce(d->'lineas','[]'::jsonb)) x;
    total := total + coalesce(nullif(d->>'cargos','')::numeric,0)*(1+coalesce(nullif(d->>'cargosIva','')::numeric,0)/100);
    return round(total,2);
  end if;
  return null;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.pm06_validar_proveedor_compatible()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
begin
  if new.proveedor_id is not null and not exists (
    select 1 from public.proveedores_empresa p
    where p.id = new.proveedor_id and p.empresa_id = new.empresa_id
  ) then raise exception 'proveedor_empresa_incompatible'; end if;
  new.updated_at := now();
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.pm07_inicializar_stock_desde_productos_kv()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_catalog', 'pg_temp'
AS $function$
declare
  producto jsonb;
  v_empresa_id text;
  v_local_id text;
  v_producto_id text;
  v_total numeric;
  v_piso numeric;
  v_minimo numeric;
  v_precision smallint;
  v_fraccionable boolean;
  v_unidad text;
begin
  if new.key <> 'productos' then return new; end if;
  if auth.uid() is null or not coalesce(private.pm07_puede_gestionar_stock(),false) then
    return new;
  end if;

  for producto in
    select value from jsonb_array_elements(case when jsonb_typeof(new.value)='array' then new.value else '[]'::jsonb end)
  loop
    v_producto_id := nullif(btrim(producto->>'id'),'');
    v_empresa_id := nullif(btrim(coalesce(nullif(btrim(producto->>'empresaId'),''), nullif(btrim(new.empresa_id),''))),'');
    v_local_id := nullif(btrim(coalesce(nullif(btrim(producto->>'localId'),''), nullif(btrim(new.local_id),''))),'');
    if v_producto_id is null or v_empresa_id is null or v_local_id is null then continue; end if;
    if not private.la_tiene_empresa(v_empresa_id) or not private.la_tiene_local(v_empresa_id,v_local_id) then continue; end if;

    v_total := private.pm07_numero_catalogo(producto->>'stock');
    v_piso := least(v_total, private.pm07_numero_catalogo(producto->>'stockPisoVenta'));
    v_minimo := private.pm07_numero_catalogo(producto->>'stockMinimo');
    v_precision := least(6,greatest(0,round(private.pm07_numero_catalogo(coalesce(producto->>'precisionCantidad',producto->>'precision_cantidad')))::smallint));
    v_fraccionable := lower(coalesce(producto->>'fraccionable','false')) in ('true','t','1');
    v_unidad := coalesce(nullif(btrim(producto->>'unidad'),''),'ud');

    insert into public.stock_ubicacion(
      empresa_id,local_id,producto_id,almacen,piso,minimo,fraccionable,precision_cantidad,unidad,local_operable
    ) values (
      v_empresa_id,v_local_id,v_producto_id,v_total-v_piso,v_piso,v_minimo,v_fraccionable,v_precision,v_unidad,true
    ) on conflict (empresa_id,local_id,producto_id) do nothing;
  end loop;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.pm11_empleado_publico(p_empleado empleados)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select to_jsonb(p_empleado)
    || jsonb_build_object('datos', coalesce(p_empleado.datos, '{}'::jsonb) - 'pin');
$function$
;

CREATE OR REPLACE FUNCTION private.pm11_membresias_del_empleado(p_empleado_id text)
 RETURNS TABLE(membresia_id bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select m.id
    from public.empleados e
    join public.perfiles p on p.empleado_id = e.id
    join public.membresias_usuario m
      on m.user_id = p.user_id
     and m.empresa_id = e.empresa_id
     and (m.todos_locales = true or m.local_id = e.local_id)
   where e.id = p_empleado_id;
$function$
;

CREATE OR REPLACE FUNCTION private.pm12_confirmar_ajuste_stock(p_operation_id text, p_empresa_id text, p_local_id text, p_intencion jsonb, p_plan jsonb, p_bases jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  op public.stock_operaciones%rowtype;
  s public.stock_ubicacion%rowtype;
  b jsonb; m jsonb; result jsonb; records jsonb := '[]'::jsonb;
  new_total numeric; new_piso numeric; dt numeric; dp numeric;
  adjusted integer; identity text; intent jsonb; target numeric; ambito text; expected_dt numeric; expected_dp numeric;
begin
  if auth.uid() is null or not coalesce(private.pm07_puede_gestionar_stock(),false) then raise exception 'ajuste_no_autorizado'; end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos'
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false)
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then raise exception 'contexto_no_autorizado'; end if;
  if jsonb_typeof(p_intencion) is distinct from 'object'
     or nullif(p_intencion->>'id','') is null or nullif(p_intencion->>'cerradoEn','') is null
     or p_intencion->>'empresaId' is distinct from p_empresa_id or p_intencion->>'localId' is distinct from p_local_id
     or coalesce(p_intencion->>'estado','') not in ('PARCIAL','COMPLETADO') then raise exception 'conteo_no_ajustable'; end if;
  identity := 'pm12-ajuste-conteo:'||(p_intencion->>'id')||':'||(p_intencion->>'cerradoEn');
  if p_operation_id is distinct from identity then raise exception 'operation_id_conflict'; end if;
  perform private.pm08_bloquear_operation_id('pm12-conteo:'||p_empresa_id||':'||p_local_id||':'||(p_intencion->>'id'));
  perform private.pm09_bloquear_operation_id_stock(p_operation_id);
  intent := p_intencion - 'ajustesAplicados' - 'ajustesAplicadosEn' - 'ajustesOperationId';
  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo <> 'INVENTARIO_PM12' or op.empresa_id <> p_empresa_id or op.local_id <> p_local_id
       or op.payload->'intencion' is distinct from intent then raise exception 'operation_id_conflict'; end if;
    if op.payload->'resultado' is null then raise exception 'replay_parcial_inconsistente'; end if;
    if op.payload->'resultado'->'conteo'->>'estado'='CANCELADO' then raise exception 'conteo_cancelado'; end if;
    return op.payload->'resultado' || jsonb_build_object('replayed',true);
  end if;
  if exists(select 1 from public.stock_operaciones where tipo='INVENTARIO_PM12' and empresa_id=p_empresa_id and local_id=p_local_id and payload->'intencion'->>'id'=intent->>'id') then raise exception 'conteo_ya_procesado'; end if;
  if coalesce((p_intencion->>'ajustesPendientesRevision')::boolean,false) then raise exception 'conteo_legacy_requiere_revision'; end if;
  if jsonb_typeof(p_plan) is distinct from 'array' or jsonb_typeof(p_bases) is distinct from 'array'
     or jsonb_array_length(p_bases)=0 then raise exception 'plan_invalido'; end if;
  if jsonb_typeof(intent->'items') is distinct from 'array' or jsonb_array_length(intent->'items')=0 then raise exception 'conteo_vacio'; end if;
  ambito := coalesce(intent->>'ambito','total');
  if ambito not in ('total','almacen','piso_venta') then raise exception 'ambito_invalido'; end if;
  if exists(select 1 from jsonb_array_elements(p_bases) x where jsonb_typeof(x->'conteo') is distinct from 'number' or (x->>'conteo')::numeric<0
    or not exists(select 1 from jsonb_array_elements(intent->'items') i where i->>'productoId'=x->>'productoId' and i->'conteo'=x->'conteo')) then raise exception 'cantidad_contada_invalida'; end if;
  if (select count(*) from jsonb_array_elements(intent->'items') i where jsonb_typeof(i->'conteo')='number') <> jsonb_array_length(p_bases)
     or (select count(*)<>count(distinct i->>'productoId') from jsonb_array_elements(intent->'items') i) then raise exception 'cobertura_invalida'; end if;
  if exists(select 1 from jsonb_array_elements(intent->'items') i where jsonb_typeof(i->'conteo') not in ('number','null') and coalesce(btrim(i->>'conteo'),'')<>'') then raise exception 'cantidad_contada_invalida'; end if;
  if intent->>'estado'='COMPLETADO' and jsonb_array_length(p_bases)<>jsonb_array_length(intent->'items') then raise exception 'cobertura_invalida'; end if;
  if intent->>'estado'='PARCIAL' and nullif(btrim(intent->>'motivoParcial'),'') is null then raise exception 'motivo_parcial_obligatorio'; end if;
  if (select count(*) <> count(distinct x->>'productoId') from jsonb_array_elements(p_bases) x)
     or (select count(*) <> count(distinct x->>'movimientoId') from jsonb_array_elements(p_plan) x) then raise exception 'identidad_duplicada'; end if;
  if exists(select 1 from jsonb_array_elements(p_plan) x where not exists(select 1 from jsonb_array_elements(p_bases) y where y->>'productoId'=x->>'productoId')) then raise exception 'producto_sin_base'; end if;
  for b in select x from jsonb_array_elements(p_bases) x order by x->>'productoId' loop
    select * into s from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=b->>'productoId' for update;
    if not found then raise exception 'stock_no_configurado'; end if;
    if not s.local_operable then raise exception 'local_inactivo'; end if;
    if (b->>'conteo')::numeric>0 then perform private.pm07_validar_cantidad((b->>'conteo')::numeric,s.fraccionable,s.precision_cantidad); end if;
    if (b->>'stock')::numeric is distinct from s.almacen+s.piso
       or (b->>'stockPisoVenta')::numeric is distinct from s.piso
       or coalesce((b->>'deficitPendiente')::numeric,0)<>0 then raise exception 'stock_base_obsoleto'; end if;
  end loop;
  for m in select x from jsonb_array_elements(p_plan) x loop
    if m->>'operationId' is distinct from p_operation_id or m->>'origen' is distinct from 'aplicarAjustes'
       or m->>'documentoOrigenId' is distinct from intent->>'id'
       or m->>'movimientoId' is distinct from p_operation_id||':producto:'||(m->>'productoId')||':'||(m->'camposExtra'->>'pm12PlanLeg')
       or coalesce(m->>'tipo','') not in ('INVENTARIO','TRASPASO_A_PISO')
       or nullif(m->>'cantidad','') is null or m->>'cantidad' in ('NaN','Infinity','-Infinity')
       or (m->>'cantidad')::numeric=0 then raise exception 'movimiento_invalido'; end if;
    if not ((ambito='total' and m->'camposExtra'->>'pm12PlanLeg' in ('inventario-total','total-limite-piso'))
       or (ambito='piso_venta' and m->'camposExtra'->>'pm12PlanLeg'='inventario-piso')
       or (ambito='almacen' and m->'camposExtra'->>'pm12PlanLeg' in ('almacen-falta-a-piso','inventario-almacen','almacen-sobra-a-piso'))) then raise exception 'plan_leg_invalido'; end if;
    select * into s from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=m->>'productoId';
    perform private.pm07_validar_cantidad(abs((m->>'cantidad')::numeric),s.fraccionable,s.precision_cantidad);
  end loop;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
    values(p_operation_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,'__CONTEO__',jsonb_build_object('intencion',intent,'plan',p_plan),auth.uid());
  for b in select x from jsonb_array_elements(p_bases) x order by x->>'productoId' loop
    select * into s from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=b->>'productoId';
    select coalesce(sum(case when coalesce((x->>'afectaStockTotal')::boolean,true) then (x->>'cantidad')::numeric else 0 end),0),
           coalesce(sum(case when coalesce((x->>'afectaStockPisoVenta')::boolean,false) then (x->>'cantidad')::numeric else 0 end),0)
      into dt,dp from jsonb_array_elements(p_plan) x where x->>'productoId'=s.producto_id;
    new_total := s.almacen+s.piso+dt; new_piso := s.piso+dp;
    target := (b->>'conteo')::numeric;
    if ambito='total' then expected_dt:=target-(s.almacen+s.piso);expected_dp:=least(0,target-s.piso);
    elsif ambito='piso_venta' then expected_dt:=target-s.piso;expected_dp:=expected_dt;
    else expected_dt:=greatest(0,target-s.almacen);expected_dp:=abs(target-s.almacen);end if;
    if dt<>expected_dt or dp<>expected_dp then raise exception 'plan_no_coincide_con_conteo'; end if;
    if new_total<0 or new_piso<0 or new_piso>new_total then raise exception 'saldo_invalido'; end if;
    update public.stock_ubicacion set almacen=new_total-new_piso,piso=new_piso,updated_at=now()
      where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=s.producto_id;
  end loop;
  for m in select x from jsonb_array_elements(p_plan) x loop
    dt := case when coalesce((m->>'afectaStockTotal')::boolean,true) then (m->>'cantidad')::numeric else 0 end;
    dp := case when coalesce((m->>'afectaStockPisoVenta')::boolean,false) then (m->>'cantidad')::numeric else 0 end;
    insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
      values(p_operation_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,m->>'productoId',dt-dp,dp,dt,abs((m->>'cantidad')::numeric),m,auth.uid());
    records := records || jsonb_build_array(m || jsonb_build_object('id',m->>'movimientoId'));
  end loop;
  select count(distinct x->>'productoId') into adjusted from jsonb_array_elements(p_plan) x;
  result := jsonb_build_object('ok',true,'replayed',false,'operationId',p_operation_id,'ajustados',adjusted,'movimientos',records,
    'traspasados',coalesce(p_plan->0->'camposExtra'->'pm12Resultado'->'traspasados','[]'::jsonb),
    'conteo',intent||jsonb_build_object('ajustesAplicados',true,'ajustesAplicadosEn',now(),'ajustesOperationId',p_operation_id,'ajustesCantidad',adjusted,'ajustesActor',jsonb_build_object('id',auth.uid(),'rol',private.la_rol()),'ajustesEmpresaId',p_empresa_id,'ajustesLocalId',p_local_id));
  update public.stock_operaciones set payload=payload||jsonb_build_object('resultado',result) where operation_id=p_operation_id;
  return result;
end $function$
;

CREATE OR REPLACE FUNCTION private.pm13_cargo_auditar(p_accion text, p_empresa_id text, p_local_id text, p_detalle jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := auth.uid();
  v_id text := gen_random_uuid()::text;
begin
  if v_actor is null then raise exception 'cargo_actor_requerido'; end if;
  insert into public.auditoria_registro(id, fecha, datos, empresa_id, local_id, actor_user_id)
  values (v_id, current_date, jsonb_build_object('accion', p_accion, 'empresaId', p_empresa_id, 'localId', p_local_id, 'actorUserId', v_actor) || coalesce(p_detalle, '{}'::jsonb), p_empresa_id, p_local_id, v_actor);
end
$function$
;

CREATE OR REPLACE FUNCTION private.pm13_cargo_autorizado(p_empresa_id text, p_local_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(private.abc_config_puede_configurar(p_empresa_id, p_local_id), false)
$function$
;

CREATE OR REPLACE FUNCTION private.pm13_cargo_guard_propietario()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if exists (
    select 1
      from public.perfiles p
      join public.membresias_usuario m on m.user_id = p.user_id
     where p.empleado_id = new.empleado_id
       and p.activo = true
       and p.rol = 'Propietario'
       and m.empresa_id = new.empresa_id
       and m.activo = true
       and m.rol = 'Propietario'
       and (m.todos_locales = true or m.local_id = new.local_id)
  ) then
    raise exception 'cargo_propietario_no_asignable';
  end if;
  return new;
end
$function$
;

CREATE OR REPLACE FUNCTION private.pm13_cargo_normalizar_nombre(p_nombre text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  select lower(regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g'))
$function$
;

CREATE OR REPLACE FUNCTION private.pm13_cargo_validar_contexto(p_empresa_id text, p_local_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not private.pm13_cargo_autorizado(p_empresa_id, p_local_id) then
    raise exception 'cargo_no_autorizado';
  end if;
  if not exists (
    select 1 from public.locales l
     where l.empresa_id = p_empresa_id and l.id = p_local_id and l.activo = true
  ) then
    raise exception 'cargo_local_no_disponible';
  end if;
end
$function$
;

CREATE OR REPLACE FUNCTION private.pm13_p04_capacidad_consulta_valida(p_capacidad text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
      from private.pm13_p04_catalogo_consulta() c
     where c.capacidad_consulta = p_capacidad
       and c.modulo_activo = true
  )
$function$
;

CREATE OR REPLACE FUNCTION private.pm13_p04_catalogo_consulta()
 RETURNS TABLE(capacidad_consulta text, modulo_activo boolean)
 LANGUAGE sql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select capacidad, true
    from unnest(array[
      'ABC_PANTALLA_DASHBOARD_CONSULTAR', 'ABC_PANTALLA_DIRECCION_CONSULTAR', 'ABC_PANTALLA_BUSCAR_CONSULTAR',
      'ABC_PANTALLA_PROVEEDORES_CONSULTAR', 'ABC_PANTALLA_PEDIDOS_CONSULTAR', 'ABC_PANTALLA_RECEPCION_CONSULTAR', 'ABC_PANTALLA_ALBARANES_CONSULTAR', 'ABC_PANTALLA_FACTURAS_CONSULTAR',
      'ABC_PANTALLA_RESUMEN_ALMACEN_CONSULTAR', 'ABC_PANTALLA_PRODUCTOS_CONSULTAR', 'ABC_PANTALLA_HISTORIAL_PRODUCTO_CONSULTAR', 'ABC_PANTALLA_CONTEO_CONSULTAR', 'ABC_PANTALLA_SALDO_CONSULTAR', 'ABC_PANTALLA_MAPA_CONSULTAR', 'ABC_PANTALLA_TRASPASOS_CONSULTAR', 'ABC_PANTALLA_DIAGNOSTICO_CONSULTAR', 'ABC_PANTALLA_ETIQUETAS_CONSULTAR',
      'ABC_PANTALLA_VENTA_CONSULTAR', 'ABC_PANTALLA_COCINA_CONSULTAR', 'ABC_PANTALLA_ENCARGOS_CONSULTAR', 'ABC_PANTALLA_CLIENTES_CONSULTAR', 'ABC_PANTALLA_DEVOLUCIONES_CONSULTAR', 'ABC_PANTALLA_DESCUENTOS_CONSULTAR',
      'ABC_PANTALLA_FICHAS_CONSULTAR', 'ABC_PANTALLA_PRODUCCION_CONSULTAR', 'ABC_PANTALLA_MERMAS_CONSULTAR',
      'ABC_PANTALLA_PAGOS_CONSULTAR', 'ABC_PANTALLA_RESULTADOS_CONSULTAR', 'ABC_PANTALLA_REPORTES_CONSULTAR', 'ABC_PANTALLA_LIBROIVA_CONSULTAR', 'ABC_PANTALLA_CAJA_CONSULTAR', 'ABC_PANTALLA_TESORERIA_CONSULTAR', 'ABC_PANTALLA_ESTACIONALIDAD_CONSULTAR',
      'ABC_PANTALLA_PERSONAL_CONSULTAR', 'ABC_PANTALLA_FICHAJE_CONSULTAR', 'ABC_PANTALLA_TURNOS_CONSULTAR', 'ABC_PANTALLA_NOMINAS_CONSULTAR',
      'ABC_PANTALLA_APPCC_CONSULTAR', 'ABC_PANTALLA_ACEITE_CONSULTAR',
      'ABC_PANTALLA_AUDITORIA_CONSULTAR', 'ABC_PANTALLA_RESPALDOS_CONSULTAR', 'ABC_PANTALLA_NOTIFICACIONES_CONSULTAR', 'ABC_PANTALLA_LOCALES_CONSULTAR', 'ABC_PANTALLA_CONFIGURACION_CONSULTAR', 'ABC_PANTALLA_ERRORES_SISTEMA_CONSULTAR'
    ]::text[]) as t(capacidad)
$function$
;

CREATE OR REPLACE FUNCTION private.pm13_p05_alcance_cubre(p_concedido text, p_solicitado text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  select case p_concedido
    when 'EMPRESA' then 3
    when 'LOCAL' then 2
    when 'PROPIO' then 1
    else 0
  end >= case p_solicitado
    when 'EMPRESA' then 3
    when 'LOCAL' then 2
    when 'PROPIO' then 1
    else 99
  end
$function$
;

CREATE OR REPLACE FUNCTION private.pm13_p05_configurar_cargo_permiso_controlado(p_operation_id text, p_empresa_id text, p_local_id text, p_cargo_id uuid, p_clave text, p_accion text, p_alcance text, p_permitido boolean, p_motivo text, p_version_esperada bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_operation_id text := nullif(btrim(coalesce(p_operation_id, '')), '');
  v_empresa_id text := nullif(btrim(coalesce(p_empresa_id, '')), '');
  v_local_id text := nullif(btrim(coalesce(p_local_id, '')), '');
  v_clave text := upper(btrim(coalesce(p_clave, '')));
  v_accion text := upper(btrim(coalesce(p_accion, '')));
  v_alcance text := upper(btrim(coalesce(p_alcance, '')));
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_hash text;
  v_existing private.pm13_p05_permiso_operaciones%rowtype;
  v_current_version bigint;
  v_result jsonb;
begin
  perform private.pm13_cargo_validar_contexto(v_empresa_id, v_local_id);

  if v_operation_id is null then raise exception 'cargo_permiso_operation_id_requerido'; end if;

  v_hash := md5(jsonb_build_object(
    'empresa_id', v_empresa_id,
    'local_id', v_local_id,
    'cargo_id', p_cargo_id,
    'clave', v_clave,
    'accion', v_accion,
    'alcance', v_alcance,
    'permitido', p_permitido,
    'motivo', v_motivo,
    'version_esperada', p_version_esperada,
    'actor_user_id', auth.uid()
  )::text);

  perform pg_advisory_xact_lock(hashtext('pm13_p05_operation:' || v_operation_id));

  select * into v_existing
    from private.pm13_p05_permiso_operaciones
   where operation_id = v_operation_id
   for update;

  if found then
    if v_existing.request_hash <> v_hash then
      raise exception 'cargo_permiso_operation_id_conflict';
    end if;
    return v_existing.resultado;
  end if;

  if p_version_esperada is not null then
    select cp.version into v_current_version
      from public.abc_cargo_permisos cp
     where cp.empresa_id = v_empresa_id
       and cp.cargo_id = p_cargo_id
       and cp.clave = v_clave
       and cp.accion = v_accion
       and cp.alcance = v_alcance
     for update;

    if coalesce(v_current_version, 0) <> p_version_esperada then
      raise exception 'cargo_permiso_version_conflict';
    end if;
  end if;

  v_result := public.pm13_configurar_cargo_permiso_base(
    v_operation_id,
    v_empresa_id,
    v_local_id,
    p_cargo_id,
    v_clave,
    v_accion,
    v_alcance,
    p_permitido,
    v_motivo
  );

  insert into private.pm13_p05_permiso_operaciones(
    operation_id, request_hash, resultado, actor_user_id
  ) values (
    v_operation_id, v_hash, v_result, auth.uid()
  );

  return v_result;
end
$function$
;

CREATE OR REPLACE FUNCTION public.registrar_pago_factura(p_id text, p_operation_id text, p_factura_id text, p_origen_factura text, p_empresa_id text, p_local_id text, p_importe numeric, p_fecha date, p_medio_pago text DEFAULT NULL::text, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  existente public.pagos_factura%rowtype; total_doc numeric; pagado numeric; pendiente numeric; nuevo public.pagos_factura%rowtype;
  v_importe numeric; v_fecha date; v_datos jsonb;
begin
  if auth.uid() is null or not private.pm06_puede_gestionar_finanzas() then raise exception 'pago_no_autorizado'; end if;
  if not private.la_tiene_empresa(p_empresa_id) or not private.la_tiene_local(p_empresa_id,p_local_id) then raise exception 'contexto_no_autorizado'; end if;
  if p_operation_id is null or btrim(p_operation_id)='' or p_id is null or btrim(p_id)='' then raise exception 'operation_id_requerido'; end if;
  if p_origen_factura not in ('directa','albaran') then raise exception 'origen_factura_invalido'; end if;
  v_importe := round(coalesce(p_importe,0),2); v_fecha := coalesce(p_fecha,current_date); v_datos := coalesce(p_datos,'{}'::jsonb);
  if v_importe <= 0 then raise exception 'importe_pago_invalido'; end if;
  perform private.pm08_bloquear_operation_id(p_operation_id);
  select * into existente from public.pagos_factura where operation_id=p_operation_id;
  if found then
    if existente.id=p_id and existente.factura_id=p_factura_id and existente.origen_factura=p_origen_factura and existente.empresa_id=p_empresa_id and existente.local_id=p_local_id and existente.importe=v_importe and existente.fecha=v_fecha and existente.medio_pago is not distinct from p_medio_pago and existente.datos=v_datos and existente.estado='CONFIRMADO' then
      return jsonb_build_object('ok',true,'replayed',true,'pago',to_jsonb(existente));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  if p_origen_factura='directa' then
    perform 1 from public.facturas_directas_empresa where id=p_factura_id and empresa_id=p_empresa_id and local_id=p_local_id for update;
  else
    perform 1 from public.albaranes_empresa where id=p_factura_id and empresa_id=p_empresa_id and local_id=p_local_id for update;
  end if;
  total_doc := private.pm06_total_factura(p_origen_factura,p_factura_id,p_empresa_id,p_local_id);
  if total_doc is null or total_doc <= 0 then raise exception 'factura_no_valida_o_no_autorizada'; end if;
  select coalesce(sum(case when estado='CONFIRMADO' then importe else -importe end),0) into pagado
    from public.pagos_factura where factura_id=p_factura_id and origen_factura=p_origen_factura and empresa_id=p_empresa_id and local_id=p_local_id;
  pendiente := round(total_doc-pagado,2);
  if pendiente <= 0 then raise exception 'factura_ya_pagada'; end if;
  if v_importe > pendiente then raise exception 'pago_supera_saldo'; end if;
  insert into public.pagos_factura(id,operation_id,factura_id,origen_factura,empresa_id,local_id,importe,fecha,estado,medio_pago,datos,actor_user_id)
  values(p_id,p_operation_id,p_factura_id,p_origen_factura,p_empresa_id,p_local_id,v_importe,v_fecha,'CONFIRMADO',p_medio_pago,v_datos,auth.uid()) returning * into nuevo;
  return jsonb_build_object('ok',true,'replayed',false,'pago',to_jsonb(nuevo),'total',total_doc,'pagado',round(pagado+nuevo.importe,2),'pendiente',round(total_doc-pagado-nuevo.importe,2));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.revertir_pago_factura(p_id text, p_operation_id text, p_pago_id text, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  existente public.pagos_factura%rowtype; original public.pagos_factura%rowtype; previo public.pagos_factura%rowtype; nuevo public.pagos_factura%rowtype; v_motivo text;
begin
  if auth.uid() is null or not private.pm06_puede_gestionar_finanzas() then raise exception 'reverso_no_autorizado'; end if;
  if p_operation_id is null or btrim(p_operation_id)='' or p_id is null or btrim(p_id)='' then raise exception 'operation_id_requerido'; end if;
  v_motivo := coalesce(p_motivo,'');
  perform private.pm08_bloquear_operation_id(p_operation_id);
  select * into existente from public.pagos_factura where operation_id=p_operation_id;
  if found then
    if existente.id=p_id and existente.estado='REVERSO' and existente.revierte_pago_id=p_pago_id and coalesce(existente.datos->>'motivo','')=v_motivo then
      return jsonb_build_object('ok',true,'replayed',true,'pago',to_jsonb(existente));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  select * into original from public.pagos_factura where id=p_pago_id and estado='CONFIRMADO' for update;
  if not found then raise exception 'pago_original_no_encontrado'; end if;
  if not private.la_tiene_empresa(original.empresa_id) or not private.la_tiene_local(original.empresa_id,original.local_id) then raise exception 'contexto_no_autorizado'; end if;
  select * into previo from public.pagos_factura where revierte_pago_id=p_pago_id and estado='REVERSO' limit 1;
  if found then raise exception 'pago_ya_revertido'; end if;
  insert into public.pagos_factura(id,operation_id,factura_id,origen_factura,empresa_id,local_id,importe,fecha,estado,revierte_pago_id,medio_pago,datos,actor_user_id)
  values(p_id,p_operation_id,original.factura_id,original.origen_factura,original.empresa_id,original.local_id,original.importe,current_date,'REVERSO',original.id,original.medio_pago,jsonb_build_object('motivo',v_motivo),auth.uid()) returning * into nuevo;
  return jsonb_build_object('ok',true,'replayed',false,'pago',to_jsonb(nuevo));
end;
$function$
;

do $candado$ declare h text; begin h := (select (select md5(string_agg(p.oid::regprocedure::text||'='||md5(pg_get_functiondef(p.oid))||'/'||coalesce(p.proacl::text,''), ';' order by p.oid::regprocedure::text collate "C")) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p'))||'|'||(select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p'))||'|'||(select md5(string_agg(table_schema||'.'||table_name||'.'||column_name||':'||data_type||':'||coalesce(numeric_precision::text,'')||':'||coalesce(numeric_scale::text,'')||':'||is_nullable||':'||coalesce(column_default,'')||':'||is_identity, ';' order by table_schema||'.'||table_name||'.'||column_name collate "C")) from information_schema.columns where table_schema in ('public','private'))||'|'||(select md5(string_agg(schemaname||'.'||tablename||'.'||policyname||':'||cmd||':'||array_to_string(roles,',')||':'||coalesce(qual,'')||':'||coalesce(with_check,''), ';' order by schemaname||'.'||tablename||'.'||policyname collate "C")) from pg_policies where schemaname in ('public','private'))||'|'||(select md5(string_agg(schemaname||'.'||indexname||':'||indexdef, ';' order by schemaname||'.'||indexname collate "C")) from pg_indexes where schemaname in ('public','private'))||'|'||(select md5(string_agg(t.tgrelid::regclass::text||'.'||t.tgname||':'||pg_get_triggerdef(t.oid), ';' order by t.tgrelid::regclass::text||'.'||t.tgname collate "C")) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and n.nspname in ('public','private'))||'|'||(select md5(string_agg(n.nspname||'.'||c.relname||':'||c.relkind::text||':'||coalesce(c.relacl::text,'')||':'||c.relrowsecurity::text, ';' order by n.nspname||'.'||c.relname collate "C")) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and c.relkind in ('r','v','m','S','p'))); if h <> 'aae20edad7f7c8aee61aa0058004f52a|530|5af0aab3962a940baacbb39fe8b936ac|2769d5b65867dca0e02f978a5edbbc39|82393bc219450da981425dba5df25cf3|c1fff4f13b4bccc0c1b69bed3a9f7c63|98752998b0f17a889d6e2b71464ccf42' then raise exception 'DESHACER B6/B7 candado DESPUES: %', h; end if; end $candado$;
commit;
