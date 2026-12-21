-- Espacios por local · diagnóstico de stock para cierres.
-- Solo lectura: no ajusta existencias, no cambia caja y no bloquea el cierre.

create or replace function public.abc_consultar_estado_stock_cierre(
  p_empresa_id text,
  p_local_id text,
  p_session_id uuid default null
) returns jsonb
language plpgsql security definer
set search_path='public','auth','private','pg_temp'
as $$
declare
  v_estado text;
  v_conteos integer;
  v_aplicaciones integer;
  v_incompletas integer;
  v_result jsonb;
begin
  if auth.uid() is null
     or not private.la_tiene_empresa(p_empresa_id)
     or not private.la_tiene_local(p_empresa_id,p_local_id)
     or not (
       coalesce(private.pm07_puede_gestionar_stock(),false)
       or coalesce(private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR'),false)
     ) then
    raise exception 'stock_cierre_no_autorizado';
  end if;

  select a.estado into v_estado
    from public.stock_espacio_activacion a
   where a.empresa_id=p_empresa_id and a.local_id=p_local_id;

  select count(*)::integer into v_conteos
    from public.pm12_conteo_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id;

  select count(*)::integer into v_aplicaciones
    from public.stock_operaciones o
   where o.empresa_id=p_empresa_id and o.local_id=p_local_id
     and o.tipo='INVENTARIO_PM12';

  select count(*)::integer into v_incompletas
    from public.stock_espacio_operacion_detalle d
    join public.stock_operaciones o on o.operation_id=d.operation_id
   where o.empresa_id=p_empresa_id and o.local_id=p_local_id
     and (d.resultado_confirmado is null or d.resultado_confirmado='{}'::jsonb);

  select jsonb_build_object(
    'modelo','STOCK_CIERRE_DIAGNOSTICO_V1',
    'consultadoEn',now(),
    'empresaId',p_empresa_id,
    'localId',p_local_id,
    'sessionId',p_session_id,
    'alcance',case when p_session_id is null then 'LOCAL' else 'SESION_SIN_ATRIBUCION_COMPLETA' end,
    'activacion',coalesce(v_estado,'PREPARADO'),
    'conteosCerrados',v_conteos,
    'ajustesInventario',v_aplicaciones,
    'operacionesEspacialesIncompletas',v_incompletas,
    'discrepancias',coalesce((
      select jsonb_agg(jsonb_build_object(
        'productoId',q.producto_id,
        'stockHeredado',round(q.stock_heredado,6),
        'stockEspacial',round(q.stock_espacial,6),
        'diferencia',round(q.stock_espacial-q.stock_heredado,6),
        'alcance','LOCAL'
      ) order by q.producto_id)
      from (
        select s.producto_id,
               sum(s.cantidad)::numeric stock_espacial,
               max(u.almacen+u.piso)::numeric stock_heredado
          from public.stock_espacio_saldo s
          join public.stock_ubicacion u
            on u.empresa_id=s.empresa_id and u.local_id=s.local_id and u.producto_id=s.producto_id
         where s.empresa_id=p_empresa_id and s.local_id=p_local_id
         group by s.producto_id
        having round(sum(s.cantidad),6)<>round(max(u.almacen+u.piso),6)
      ) q
    ),'[]'::jsonb),
    'movimientosSinProyeccion',coalesce((
      select count(*)::integer from public.stock_espacio_movimientos m
       where m.empresa_id=p_empresa_id and m.local_id=p_local_id
         and m.tipo in ('VENTA','RECEPCION','SALIDA_MANUAL','INVENTARIO_PM12','TRASLADO_INTERNO')
         and m.movimiento_stock_id is null
    ),0),
    'advertencia','El diagnóstico es informativo y no modifica caja ni existencias.'
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.abc_consultar_estado_stock_cierre(text,text,uuid) from public,anon;
grant execute on function public.abc_consultar_estado_stock_cierre(text,text,uuid) to authenticated;
