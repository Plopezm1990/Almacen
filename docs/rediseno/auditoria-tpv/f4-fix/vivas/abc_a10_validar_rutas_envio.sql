CREATE OR REPLACE FUNCTION private.abc_a10_validar_rutas_envio(p_empresa_id text, p_local_id text, p_pedido_id uuid, p_currency_code text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sin_clasificar text[];
  v_sin_ruta text[];
begin
  select
    coalesce(
      array_agg(distinct l.producto_id order by l.producto_id)
        filter (where c.producto_id is null or c.requiere_preparacion is null),
      '{}'::text[]
    ),
    coalesce(
      array_agg(distinct l.producto_id order by l.producto_id)
        filter (
          where c.requiere_preparacion=true
            and not exists(
              select 1
                from public.tpv_producto_estaciones pe
                join public.tpv_estaciones_preparacion e
                  on e.empresa_id=pe.empresa_id
                 and e.local_id=pe.local_id
                 and e.id=pe.estacion_id
               where pe.empresa_id=l.empresa_id
                 and pe.local_id=l.local_id
                 and pe.producto_id=l.producto_id
                 and pe.activo=true
                 and e.activo=true
            )
        ),
      '{}'::text[]
    )
    into v_sin_clasificar,v_sin_ruta
    from public.pedido_lineas l
    left join public.catalogo_tpv_productos c
      on c.empresa_id=l.empresa_id
     and c.local_id=l.local_id
     and c.producto_id=l.producto_id
     and c.currency_code=p_currency_code
     and c.activo=true
   where l.empresa_id=p_empresa_id
     and l.local_id=p_local_id
     and l.pedido_id=p_pedido_id
     and l.estado<>'CANCELADA';

  if cardinality(v_sin_clasificar)>0 then
    raise exception 'producto_preparacion_clasificacion_pendiente'
      using detail='productos='||array_to_string(v_sin_clasificar,',');
  end if;

  if cardinality(v_sin_ruta)>0 then
    raise exception 'producto_preparacion_sin_ruta'
      using detail='productos='||array_to_string(v_sin_ruta,',');
  end if;
end $function$
