-- INV-09 (auditoría de Inventario, 22/12/2026): reconciliación de stock calculada en el servidor.
--
-- Antes, para los productos del servidor la pantalla «Reconciliación» comparaba el stock consigo
-- mismo y siempre decía «OK, diferencia 0», aunque hubiera movimientos que no cuadraban (S23).
--
--   · public.inv09_reconciliar_stock(empresa, local): solo lectura. Para cada producto del local,
--     el stock frente a la suma de todos sus movimientos (diferencia = movimientos − stock), separado
--     en almacén y piso, con el número de movimientos, la fecha del último y si tiene asiento de
--     apertura (INV-10). En locales con stock por espacios compara la suma de los saldos por espacio
--     con su propio libro de movimientos.
--   · Cualquier miembro con acceso al local puede consultarla: solo muestra cantidades de stock.
--   · Marcha atrás: supabase/production-migrations/inventario-fase2/R09_deshacer_inv09_reconciliacion.sql

do $$
begin
  if to_regclass('public.stock_ubicacion') is null or to_regclass('public.movimientos_stock') is null
     or to_regclass('public.stock_espacio_activacion') is null or to_regclass('public.stock_espacio_saldo') is null
     or to_regclass('public.stock_espacio_movimientos') is null then
    raise exception 'INV09_PREFLIGHT:falta_tabla';
  end if;
  if to_regprocedure('private.la_tiene_local(text,text)') is null then
    raise exception 'INV09_PREFLIGHT:faltan_funciones';
  end if;
  if to_regprocedure('public.inv09_reconciliar_stock(text,text)') is not null then
    raise exception 'INV09_PREFLIGHT:ya_aplicada';
  end if;
end $$;

create function public.inv09_reconciliar_stock(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_espacios boolean;
  v_productos jsonb;
begin
  if auth.uid() is null or not coalesce(private.la_tiene_local(p_empresa_id, p_local_id), false) then
    raise exception 'contexto_no_autorizado';
  end if;

  v_espacios := exists (select 1 from public.stock_espacio_activacion a
                         where a.empresa_id = p_empresa_id and a.local_id = p_local_id and a.estado = 'ACTIVO');

  if v_espacios then
    with s as (
      select producto_id, sum(cantidad) as stock
        from public.stock_espacio_saldo
       where empresa_id = p_empresa_id and local_id = p_local_id
       group by producto_id
    ), m as (
      select producto_id, sum(delta_cantidad) as total, count(*) as n, max(created_at) as ultimo
        from public.stock_espacio_movimientos
       where empresa_id = p_empresa_id and local_id = p_local_id
       group by producto_id
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'productoId', coalesce(s.producto_id, m.producto_id),
             'stock', trim_scale(coalesce(s.stock, 0)),
             'movimientos', trim_scale(coalesce(m.total, 0)),
             'diferencia', trim_scale(coalesce(m.total, 0) - coalesce(s.stock, 0)),
             'numMovimientos', coalesce(m.n, 0),
             'ultimoMovimiento', m.ultimo,
             'conApertura', false)
           order by coalesce(s.producto_id, m.producto_id)), '[]'::jsonb)
      into v_productos
      from s full join m on m.producto_id = s.producto_id;
  else
    with m as (
      select producto_id, sum(delta_almacen) as da, sum(delta_piso) as dp, count(*) as n, max(created_at) as ultimo,
             bool_or(tipo = 'SALDO_INICIAL' and coalesce(datos->>'apertura', '') = 'true') as apertura
        from public.movimientos_stock
       where empresa_id = p_empresa_id and local_id = p_local_id
       group by producto_id
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'productoId', s.producto_id,
             'almacen', trim_scale(s.almacen),
             'piso', trim_scale(s.piso),
             'stock', trim_scale(s.almacen + s.piso),
             'movimientos', trim_scale(coalesce(m.da, 0) + coalesce(m.dp, 0)),
             'diferencia', trim_scale(coalesce(m.da, 0) + coalesce(m.dp, 0) - (s.almacen + s.piso)),
             'diferenciaAlmacen', trim_scale(coalesce(m.da, 0) - s.almacen),
             'diferenciaPiso', trim_scale(coalesce(m.dp, 0) - s.piso),
             'numMovimientos', coalesce(m.n, 0),
             'ultimoMovimiento', m.ultimo,
             'conApertura', coalesce(m.apertura, false))
           order by s.producto_id), '[]'::jsonb)
      into v_productos
      from public.stock_ubicacion s
      left join m on m.producto_id = s.producto_id
     where s.empresa_id = p_empresa_id and s.local_id = p_local_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'modelo', case when v_espacios then 'ESPACIOS' else 'UBICACION' end,
    'calculadoEn', now(),
    'revisados', jsonb_array_length(v_productos),
    'descuadres', (select count(*) from jsonb_array_elements(v_productos) x where (x->>'diferencia')::numeric <> 0),
    'productos', v_productos);
end;
$$;

revoke all on function public.inv09_reconciliar_stock(text, text) from public, anon;
grant execute on function public.inv09_reconciliar_stock(text, text) to authenticated;
