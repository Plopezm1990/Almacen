-- Deshacer de supabase/migrations/20270102110000_f4_h1_venta_rapida_sin_ruta.sql (F4-H1).
--
-- Vuelve a poner, tal cual, las dos definiciones vivas de QA y producción del 02/01/2027 (copias y md5 en
-- docs/rediseno/auditoria-tpv/f4-fix/vivas/). Después, la venta rápida vuelve a exigir ruta a cocina y cancelar una
-- línea sin enviar vuelve a crear comanda de cancelación. No toca datos.
--
-- Contrato: tests/rediseno/f4-h1-venta-rapida-sin-ruta-pglite-contract.mjs (sección 3).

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
;

CREATE OR REPLACE FUNCTION private.abc_a10_procesar_transiciones_linea()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  g record;
  v_comanda_id uuid;
begin
  -- F1-06: la venta rápida se cobra y se sirve en el acto; no manda nada a cocina.
  if private.abc_venta_rapida_interna() then
    return null;
  end if;

  for g in
    with routed as (
      select n.empresa_id,n.local_id,n.operation_id,n.pedido_id,n.linea_id,
             n.estado_anterior,n.estado_nuevo,n.actor_user_id,
             l.producto_id,l.cantidad,l.version,
             private.abc_a10_estacion_producto(n.empresa_id,n.local_id,l.producto_id) estacion_id,
             private.abc_a10_snapshot_linea(n.empresa_id,n.local_id,n.linea_id) snapshot
        from a10_new_transitions n
        join public.pedido_lineas l
          on l.empresa_id=n.empresa_id and l.local_id=n.local_id and l.id=n.linea_id
        join public.pedidos_tpv p
          on p.empresa_id=n.empresa_id and p.local_id=n.local_id and p.id=n.pedido_id
       where n.estado_nuevo in ('ENVIADA','CANCELADA')
         and private.abc_a10_producto_requiere_preparacion(
               n.empresa_id,n.local_id,l.producto_id,p.currency_code
             ) is true
    )
    select empresa_id,local_id,operation_id,pedido_id,actor_user_id,estacion_id,
           case when estado_nuevo='ENVIADA' then 'NUEVA' else 'CANCELACION' end tipo,
           coalesce(estacion_id::text,'SIN_RUTA') route_key
      from routed
     group by empresa_id,local_id,operation_id,pedido_id,actor_user_id,estacion_id,
              case when estado_nuevo='ENVIADA' then 'NUEVA' else 'CANCELACION' end
  loop
    insert into public.comandas_preparacion(
      empresa_id,local_id,pedido_id,estacion_id,operation_id,tipo,route_key,
      estado,version,created_by
    ) values (
      g.empresa_id,g.local_id,g.pedido_id,g.estacion_id,g.operation_id,g.tipo,g.route_key,
      case when g.estacion_id is null then 'BLOQUEADA' else 'PENDIENTE' end,
      1,g.actor_user_id
    )
    on conflict (empresa_id,operation_id,route_key,tipo) do nothing
    returning id into v_comanda_id;

    if v_comanda_id is null then
      select id into v_comanda_id
        from public.comandas_preparacion
       where empresa_id=g.empresa_id
         and operation_id=g.operation_id
         and route_key=g.route_key
         and tipo=g.tipo;
    end if;

    insert into public.comanda_lineas(
      empresa_id,local_id,comanda_id,pedido_id,linea_id,accion,
      estado_anterior,estado_objetivo,linea_version,producto_id,cantidad,
      nota,decision_merma,snapshot
    )
    select r.empresa_id,r.local_id,v_comanda_id,r.pedido_id,r.linea_id,
           case when r.estado_nuevo='ENVIADA' then 'ALTA' else 'CANCELACION' end,
           r.estado_anterior,r.estado_nuevo,r.version,r.producto_id,r.cantidad,
           null,
           case when r.estado_nuevo='CANCELADA' and r.estado_anterior='PREPARADA'
                then 'PENDIENTE' else 'NO_APLICA' end,
           r.snapshot
      from (
        select n.empresa_id,n.local_id,n.operation_id,n.pedido_id,n.linea_id,
               n.estado_anterior,n.estado_nuevo,
               l.producto_id,l.cantidad,l.version,
               private.abc_a10_estacion_producto(n.empresa_id,n.local_id,l.producto_id) estacion_id,
               private.abc_a10_snapshot_linea(n.empresa_id,n.local_id,n.linea_id) snapshot
          from a10_new_transitions n
          join public.pedido_lineas l
            on l.empresa_id=n.empresa_id and l.local_id=n.local_id and l.id=n.linea_id
          join public.pedidos_tpv p
            on p.empresa_id=n.empresa_id and p.local_id=n.local_id and p.id=n.pedido_id
         where n.estado_nuevo in ('ENVIADA','CANCELADA')
           and private.abc_a10_producto_requiere_preparacion(
                 n.empresa_id,n.local_id,l.producto_id,p.currency_code
               ) is true
      ) r
     where r.empresa_id=g.empresa_id and r.local_id=g.local_id
       and r.operation_id=g.operation_id and r.pedido_id=g.pedido_id
       and r.estacion_id is not distinct from g.estacion_id
       and (case when r.estado_nuevo='ENVIADA' then 'NUEVA' else 'CANCELACION' end)=g.tipo
    on conflict (comanda_id,linea_id,accion) do nothing;

    perform private.abc_a10_encolar_comanda(v_comanda_id);
  end loop;

  return null;
end $function$
;

revoke all on function private.abc_a10_validar_rutas_envio(text,text,uuid,text)
  from public,anon,authenticated,service_role;
revoke all on function private.abc_a10_procesar_transiciones_linea()
  from public,anon,authenticated,service_role;
