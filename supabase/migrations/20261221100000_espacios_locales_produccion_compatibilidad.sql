-- Espacios por local · compatibilidad de producción · correcciones hacia delante.
-- Esta migración no activa ningún local ni carga saldos. Corrige contratos que
-- afectan a la convivencia entre el modelo heredado y el modelo espacial.

begin;
set local lock_timeout = '10s';
set local statement_timeout = '30s';

do $preflight$
begin
  if to_regclass('public.local_espacios') is null
     or to_regclass('public.stock_espacio_saldo') is null
     or to_regclass('public.stock_espacio_movimientos') is null
     or to_regclass('public.stock_producto_espacios') is null
     or to_regclass('public.stock_espacio_cubeta_compatibilidad') is null
     or to_regclass('public.stock_espacio_activacion') is null then
    raise exception 'ESPACIOS_PRODUCCION_COMPATIBILIDAD_PREFLIGHT_FALLO';
  end if;
end $preflight$;

-- PAUSADO no puede volver silenciosamente al escritor agregado antiguo. Las
-- cancelaciones/reversos coordinados siguen gobernándose por su operación de
-- origen; las escrituras nuevas quedan bloqueadas por las rutas espaciales.
create or replace function public.pm12_confirmar_ajuste_stock(
  p_operation_id text, p_empresa_id text, p_local_id text,
  p_intencion jsonb, p_plan jsonb, p_bases jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
begin
  if exists (
    select 1
      from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id
       and a.local_id=p_local_id
       and a.estado in ('ACTIVO','PAUSADO')
  ) then
    raise exception 'stock_espacial_requiere_conteo_por_espacio';
  end if;
  return private.pm12_confirmar_ajuste_stock(
    p_operation_id,p_empresa_id,p_local_id,p_intencion,p_plan,p_bases
  );
end;
$$;
revoke all on function public.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb) from public, anon;
grant execute on function public.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb) to authenticated;

-- El trigger documental solo debe validar operaciones espaciales. Las
-- operaciones INVENTARIO_PM12 del cliente heredado no incluyen modeloStock=ESPACIOS
-- y conservan el contrato documental anterior.
create or replace function private.pm12_rechazar_aplicacion_conteo_cancelado()
returns trigger
language plpgsql security definer
set search_path='pg_catalog','public','auth','private','pg_temp'
as $$
declare
  v_conteo_id text;
  v_documento jsonb;
  v_intencion jsonb;
begin
  if new.tipo='INVENTARIO_PM12'
     and new.producto_id='__CONTEO__'
     and coalesce(new.payload->'intencion'->>'modeloStock','')='ESPACIOS' then
    v_conteo_id:=nullif(new.payload->'intencion'->>'id','');
    if v_conteo_id is not null then
      v_intencion:=new.payload->'intencion';
      perform private.pm12_bloquear_conteo_documental(new.empresa_id,new.local_id,v_conteo_id);
      select c.conteo into v_documento
        from public.pm12_conteo_cierres c
       where c.empresa_id=new.empresa_id
         and c.local_id=new.local_id
         and c.conteo_id=v_conteo_id
       for update;
      if v_documento is null then raise exception 'conteo_documento_no_encontrado'; end if;
      if coalesce(v_documento->>'estado','')='CANCELADO' then raise exception 'conteo_cancelado'; end if;
      if coalesce((v_documento->>'completado')::boolean,false) is not true
         or coalesce(v_documento->>'estado','') not in ('COMPLETADO','PARCIAL') then
        raise exception 'conteo_documento_no_cerrado';
      end if;
      if private.pm12_normalizar_intencion_conteo(v_documento)
         is distinct from private.pm12_normalizar_intencion_conteo(v_intencion) then
        raise exception 'conteo_documento_conflicto';
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.pm12_rechazar_aplicacion_conteo_cancelado() from public,anon,authenticated,service_role;
drop trigger if exists pm12_rechazar_aplicacion_conteo_cancelado on public.stock_operaciones;
create trigger pm12_rechazar_aplicacion_conteo_cancelado
before insert on public.stock_operaciones
for each row execute function private.pm12_rechazar_aplicacion_conteo_cancelado();

-- Eliminación segura: un espacio con saldo, referencias de configuración o
-- historial no se borra. Un espacio realmente vacío y sin historial sí puede
-- eliminarse limpiando sus filas dependientes en la misma transacción.
create or replace function public.eliminar_espacio_local(p_id text)
returns boolean
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v public.local_espacios;
begin
  select * into v from public.local_espacios where id=p_id for update;
  if not found then raise exception 'espacio_no_encontrado'; end if;
  if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_ELIMINAR','ANULAR_ELIMINAR','LOCAL') then
    raise exception 'espacios_no_autorizado';
  end if;
  if exists (
    select 1 from public.stock_espacio_saldo s
     where s.empresa_id=v.empresa_id and s.local_id=v.local_id
       and s.espacio_id=v.id and s.cantidad<>0
  ) then
    raise exception 'espacio_con_stock';
  end if;
  if exists (
    select 1 from public.stock_espacio_movimientos m
     where m.empresa_id=v.empresa_id and m.local_id=v.local_id and m.espacio_id=v.id
  ) then
    raise exception 'espacio_con_historial';
  end if;
  if exists (
    select 1 from public.stock_producto_espacios p
     where p.empresa_id=v.empresa_id and p.local_id=v.local_id and p.espacio_id=v.id
  ) then
    raise exception 'espacio_en_uso';
  end if;
  delete from public.stock_espacio_cubeta_compatibilidad
   where empresa_id=v.empresa_id and local_id=v.local_id and espacio_id=v.id;
  delete from public.stock_espacio_saldo
   where empresa_id=v.empresa_id and local_id=v.local_id and espacio_id=v.id;
  delete from public.local_espacios where id=v.id;
  return true;
end;
$$;
revoke all on function public.eliminar_espacio_local(text) from public, anon;
grant execute on function public.eliminar_espacio_local(text) to authenticated;

-- Diagnóstico por producto y cubeta. FULL OUTER JOIN hace visibles los
-- productos que solo están en el modelo heredado o solo en el ledger espacial;
-- comparar únicamente el total ocultaba intercambios entre ALMACEN y VENTA.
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

  select a.estado into v_estado from public.stock_espacio_activacion a
   where a.empresa_id=p_empresa_id and a.local_id=p_local_id;
  select count(*)::integer into v_conteos from public.pm12_conteo_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id;
  select count(*)::integer into v_aplicaciones from public.stock_operaciones o
   where o.empresa_id=p_empresa_id and o.local_id=p_local_id and o.tipo='INVENTARIO_PM12';
  select count(*)::integer into v_incompletas
    from public.stock_espacio_operacion_detalle d
    join public.stock_operaciones o on o.operation_id=d.operation_id
   where o.empresa_id=p_empresa_id and o.local_id=p_local_id
     and (d.resultado_confirmado is null or d.resultado_confirmado='{}'::jsonb);

  select jsonb_build_object(
    'modelo','STOCK_CIERRE_DIAGNOSTICO_V2',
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
      with heredado as (
        select u.producto_id,'ALMACEN'::text as cubeta,sum(coalesce(u.almacen,0))::numeric as cantidad
          from public.stock_ubicacion u
         where u.empresa_id=p_empresa_id and u.local_id=p_local_id
         group by u.producto_id
        union all
        select u.producto_id,'VENTA'::text,sum(coalesce(u.piso,0))::numeric
          from public.stock_ubicacion u
         where u.empresa_id=p_empresa_id and u.local_id=p_local_id
         group by u.producto_id
      ), espacial as (
        select s.producto_id,coalesce(c.cubeta,'SIN_CUBETA')::text as cubeta,sum(s.cantidad)::numeric as cantidad
          from public.stock_espacio_saldo s
          left join public.stock_espacio_cubeta_compatibilidad c
            on c.empresa_id=s.empresa_id and c.local_id=s.local_id
           and c.espacio_id=s.espacio_id and c.activo
         where s.empresa_id=p_empresa_id and s.local_id=p_local_id
         group by s.producto_id,coalesce(c.cubeta,'SIN_CUBETA')
      ), comparacion as (
        select coalesce(h.producto_id,e.producto_id) as producto_id,
               coalesce(h.cubeta,e.cubeta) as cubeta,
               coalesce(h.cantidad,0)::numeric as stock_heredado,
               coalesce(e.cantidad,0)::numeric as stock_espacial
          from heredado h
          full outer join espacial e
            on e.producto_id=h.producto_id and e.cubeta=h.cubeta
      )
      select jsonb_agg(jsonb_build_object(
        'productoId',producto_id,
        'cubeta',cubeta,
        'stockHeredado',round(stock_heredado,6),
        'stockEspacial',round(stock_espacial,6),
        'diferencia',round(stock_espacial-stock_heredado,6),
        'alcance','LOCAL'
      ) order by producto_id,cubeta)
      from comparacion
      where round(stock_espacial,6)<>round(stock_heredado,6)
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

commit;
