-- INV-17 (auditoría de Inventario, 22/12/2026): el consumo por producto se calcula en el servidor.
--
-- Antes, el ABC, la rotación y las sugerencias de compra se calculaban con los últimos 2.000
-- movimientos descargados. Con 150 líneas al día, «12 meses» eran unas dos semanas, sin aviso.
--
--   · public.inv17_resumen_consumo(empresa, local, días = 365): solo lectura. Para cada producto
--     del local, las unidades consumidas en la ventana, la primera y la última fecha con consumo
--     y cuántos días hubo consumo. Cualquier miembro con acceso al local puede leerlo.
--   · Qué es consumo:
--       - ventas, menos sus devoluciones y anulaciones (enlazadas con la venta original);
--       - salidas de uso: salida manual, merma, ingredientes de producción, consumo interno y
--         pérdidas de recuento; si se anulan, se restan.
--     No es consumo: recepciones, traslados, devoluciones a proveedor, ajustes entre productos,
--     saldo inicial, lo que sale de producción y las sobras de recuento.
--   · Una devolución o anulación cuenta en la fecha del movimiento original, así que la devolución
--     de una venta anterior a la ventana no resta nada dentro de ella.
--   · Las fechas son de Europe/Madrid. Los productos con consumo neto cero o negativo no salen.
--   · Marcha atrás: supabase/production-migrations/inventario-fase2/R17_deshacer_inv17_resumen_consumo.sql

do $$
begin
  if to_regclass('public.movimientos_stock') is null then
    raise exception 'INV17_PREFLIGHT:falta_tabla';
  end if;
  if to_regprocedure('private.la_tiene_local(text,text)') is null then
    raise exception 'INV17_PREFLIGHT:faltan_funciones';
  end if;
  if to_regprocedure('public.inv17_resumen_consumo(text,text,integer)') is not null then
    raise exception 'INV17_PREFLIGHT:ya_aplicada';
  end if;
end $$;

create function public.inv17_resumen_consumo(
  p_empresa_id text,
  p_local_id text,
  p_dias integer default 365
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_desde date;
  v_desde_ts timestamptz;
  v_movimientos integer;
  v_productos jsonb;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null or lower(p_local_id) = 'todos'
     or not coalesce(private.la_tiene_local(p_empresa_id, p_local_id), false) then
    raise exception 'contexto_no_autorizado' using errcode = '42501';
  end if;
  if p_dias is null or p_dias < 1 or p_dias > 730 then
    raise exception 'dias_invalidos' using errcode = '22023';
  end if;
  v_desde := v_hoy - (p_dias - 1);
  v_desde_ts := v_desde::timestamp at time zone 'Europe/Madrid';

  select count(*)::integer into v_movimientos
    from public.movimientos_stock m
   where m.empresa_id = p_empresa_id and m.local_id = p_local_id and m.created_at >= v_desde_ts;

  with filas as (
    select m.producto_id,
           (coalesce(o.created_at, m.created_at) at time zone 'Europe/Madrid')::date as fecha,
           case
             when m.tipo in ('VENTA','SALIDA_MANUAL','MERMA_COMANDA','PRODUCCION','CONSUMO_INTERNO','INVENTARIO_PM12')
                  and m.delta_total < 0 then -m.delta_total
             when m.tipo = 'DEVOLUCION_CLIENTE' and o.tipo = 'VENTA' then -m.delta_total
             when m.tipo = 'REVERSO' and o.delta_total < 0
                  and o.tipo in ('VENTA','SALIDA_MANUAL','MERMA_COMANDA','PRODUCCION','CONSUMO_INTERNO','INVENTARIO_PM12') then -m.delta_total
             else 0
           end as aporte
      from public.movimientos_stock m
      left join public.movimientos_stock o on o.id = m.movimiento_original_id
     where m.empresa_id = p_empresa_id and m.local_id = p_local_id and m.created_at >= v_desde_ts
  ),
  dias as (
    select producto_id, fecha, sum(aporte) as neto
      from filas
     where aporte <> 0 and fecha >= v_desde
     group by producto_id, fecha
  ),
  productos as (
    select producto_id,
           sum(neto) as unidades,
           min(fecha) filter (where neto > 0) as primera,
           max(fecha) filter (where neto > 0) as ultima,
           count(*) filter (where neto > 0) as dias_con_consumo
      from dias
     group by producto_id
    having sum(neto) > 0
  )
  select jsonb_object_agg(producto_id, jsonb_build_object(
           'unidades', trim_scale(unidades),
           'primeraFecha', to_char(primera, 'YYYY-MM-DD'),
           'ultimaFecha', to_char(ultima, 'YYYY-MM-DD'),
           'diasConConsumo', dias_con_consumo))
    into v_productos
    from productos;

  return jsonb_build_object(
    'ok', true,
    'empresaId', p_empresa_id,
    'localId', p_local_id,
    'dias', p_dias,
    'desde', to_char(v_desde, 'YYYY-MM-DD'),
    'hasta', to_char(v_hoy, 'YYYY-MM-DD'),
    'movimientos', v_movimientos,
    'productos', coalesce(v_productos, '{}'::jsonb));
end;
$$;

revoke all on function public.inv17_resumen_consumo(text, text, integer) from public, anon;
grant execute on function public.inv17_resumen_consumo(text, text, integer) to authenticated;
