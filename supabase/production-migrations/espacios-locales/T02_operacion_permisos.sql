-- Espacios por local · paquete productivo · T02: operación coordinada, inventario PM12, ventas/reversos, cierres y permisos por cargo
--
-- GENERADO por generar-paquete.mjs. No editar a mano: cambiar los originales y
-- regenerar. Fuera de supabase/migrations/ para que ningún «db push» lo aplique.
-- Solo se aplica en producción con autorización expresa del propietario y en
-- este orden: T01 → T02 → T03. Una sola transacción: si algo falla, no queda nada.
-- No activa ningún local, no carga saldos y no copia datos de QA.
--
-- Originales (orden cronológico, el mismo que QA):
--   20261218100000_espacios_locales_writer_adapters.sql  sha256=082f9c726f4494d994024b488a9d66e4e5110d05ae34757ed6a8971425d859ba  (begin/commit retirados: 0)
--   20261218130000_espacios_locales_cubeta_compatibilidad.sql  sha256=7be24e6726f12d98be3204084229eb99bf970f62ab2e7b4f1a4e9d6d95e3dab6  (begin/commit retirados: 0)
--   20261218150000_espacios_locales_traspaso_proyeccion.sql  sha256=6e943c98b1e812a3b55d1657088d0dcc30abd318fa37efb254dc9d5e983b12c9  (begin/commit retirados: 0)
--   20261218170000_espacios_locales_inventario_pm12.sql  sha256=143090f2a7e556d48524ad086f8ba1c055b7ca004fa3842269c76f0220fc68ac  (begin/commit retirados: 0)
--   20261218180000_espacios_locales_cancelacion_pm12.sql  sha256=aaf934f6880ef37f7f36670fd2882e7c2164757ceac013ff41c0bab168d4a7a5  (begin/commit retirados: 0)
--   20261218200000_espacios_locales_pm12_legacy_guard.sql  sha256=3bbca28d4622a73afa5fda717843ecc5ba54b899b5c81b793b7da2abc171e2a9  (begin/commit retirados: 0)
--   20261218201000_espacios_locales_pm12_inventario_hardening.sql  sha256=0f7da0433d131e6156d5d1938c92c44606aa5a0c4f178bf30c730ae8cbacd925  (begin/commit retirados: 0)
--   20261218210000_espacios_locales_ventas_reversos.sql  sha256=087d33e1980a4fa1c27a6e82d042b9abc5cf67dbe4627e31945fa013f857e69e  (begin/commit retirados: 0)
--   20261218220000_espacios_locales_cierres_diagnostico.sql  sha256=18f141a3c489256c26808ee5a02dd761f43123d700cbb5fa97904215c7c6a015  (begin/commit retirados: 0)
--   20261218230000_espacios_locales_pm12_documento_hardening.sql  sha256=e93e3010becfcc2a01fc6fe0435892242069d6b931283e416b6ec2c44739a745  (begin/commit retirados: 0)
--   20261218240000_espacios_locales_pm12_documento_coordination.sql  sha256=2d07a42d9f36a78fbd5fbe3e0feafb0e7ad55a72146343f7bfd7cb4e8985ea53  (begin/commit retirados: 0)
--   20261218250000_espacios_locales_pm12_p0_incremental.sql  sha256=fb23a165254920720c0febe91ef614341a66142c28c466934a14c6ed4554749b  (begin/commit retirados: 0)
--   20261218260000_espacios_locales_pm12_permisos_cargos.sql  sha256=1d9250a6dc3d82085ede3ced68aee5529b114f0928846d4c793b7f0108be6d8b  (begin/commit retirados: 2)

begin;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

do $preflight$
declare
  v_falta text[] := array[]::text[];
  v_sobra text[] := array[]::text[];
  r text;
begin
  -- Forma de la base: lo que el tramo necesita y ya debe existir.
  foreach r in array array['public.local_espacios','public.local_plantas','public.stock_espacio_activacion','public.stock_espacio_movimientos','public.stock_espacio_operacion_detalle','public.stock_espacio_saldo','public.stock_producto_espacios','public.registrar_movimiento_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb,bigint)','public.revertir_operacion_stock_espacio(text,text,jsonb)','public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb)']::text[] loop
    if to_regclass(r) is null and to_regprocedure(r) is null then v_falta := array_append(v_falta, r); end if;
  end loop;
  -- El tramo no puede haberse aplicado antes (ni total ni parcialmente).
  foreach r in array array['public.stock_espacio_cubeta_compatibilidad','private.pm12_bloquear_conteo_documental(text,text,text)','private.pm12_bloquear_devolucion_espacial()','private.pm12_normalizar_intencion_conteo(jsonb)','private.pm12_permiso_espacios(text,text,text,text,text)','private.pm12_rechazar_aplicacion_conteo_cancelado()','private.pm12_registrar_venta_espacial(text,text,text,text,numeric,numeric,numeric,bigint,jsonb)','private.pm12_resolver_permiso_espacios(text,text,text,text,text,text)','private.pm12_revertir_venta_espacial(text,text,text)','public.abc_consultar_estado_stock_cierre(text,text,uuid)','public.configurar_espacio_cubeta(text,text,text,text,boolean)','public.pm12_cancelar_conteo(text,text,text,jsonb)','public.pm12_cancelar_conteo_stock_espacios(text,text,jsonb,jsonb)','public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb)','public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb)','public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text)']::text[] loop
    if to_regclass(r) is not null or to_regprocedure(r) is not null then v_sobra := array_append(v_sobra, r); end if;
  end loop;
  if cardinality(v_falta) > 0 then
    raise exception 'ESPACIOS_PROD_T02_PREFLIGHT_FALTA:%', array_to_string(v_falta, ',');
  end if;
  if cardinality(v_sobra) > 0 then
    raise exception 'ESPACIOS_PROD_T02_PREFLIGHT_YA_APLICADO:%', array_to_string(v_sobra, ',');
  end if;
end $preflight$;

-- ===== BEGIN 20261218100000_espacios_locales_writer_adapters.sql =====
-- Espacios por local · fase 3 · adaptadores de recepción y salida manual.
-- Estos adaptadores no se conectan mientras el local esté PREPARADO. Cuando un
-- local se active, coordinan el resumen heredado y el ledger espacial dentro
-- de la misma transacción y conservan una sola identidad operation_id.

create or replace function public.registrar_entrada_stock_espacio(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_lineas jsonb,
  p_espacio_id text default null,
  p_datos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  elem jsonb;
  linea jsonb;
  lineas_norm jsonb := '[]'::jsonb;
  payload_norm jsonb;
  op public.stock_operaciones%rowtype;
  ubicacion public.stock_ubicacion%rowtype;
  saldo public.stock_espacio_saldo%rowtype;
  movimiento public.movimientos_stock%rowtype;
  movimiento_espacio public.stock_espacio_movimientos%rowtype;
  rec record;
  v_producto_id text;
  v_espacio_id text;
  v_cantidad numeric;
  v_minimo numeric;
  v_fraccionable boolean;
  v_precision smallint;
  v_unidad text;
  v_movimientos jsonb;
  v_saldos jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then
    raise exception 'recepcion_no_autorizada';
  end if;
  if not private.la_tiene_empresa(p_empresa_id)
     or not private.la_tiene_local(p_empresa_id,p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if nullif(btrim(p_operation_id),'') is null then
    raise exception 'operation_id_requerido';
  end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array'
     or jsonb_array_length(p_lineas)=0 then
    raise exception 'recepcion_vacia';
  end if;
  if not exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacio_no_activo';
  end if;

  perform private.pm09_bloquear_operation_id_stock(p_operation_id);

  for elem in select value from jsonb_array_elements(p_lineas) order by value->>'productoId', value->>'producto_id'
  loop
    v_producto_id := btrim(coalesce(elem->>'productoId',elem->>'producto_id',''));
    v_cantidad := coalesce((elem->>'cantidad')::numeric,0);
    v_minimo := greatest(0,coalesce((elem->>'minimo')::numeric,0));
    v_fraccionable := lower(coalesce(elem->>'fraccionable','false')) in ('true','t','1');
    v_precision := least(6,greatest(0,coalesce((elem->>'precisionCantidad')::int,0)))::smallint;
    v_unidad := coalesce(nullif(btrim(elem->>'unidad'),''),'ud');
    if v_producto_id='' or v_cantidad<=0 then raise exception 'recepcion_vacia'; end if;
    if not exists (
      select 1 from public.stock_producto_espacios pe
       where pe.empresa_id=p_empresa_id and pe.local_id=p_local_id
         and pe.producto_id=v_producto_id and pe.activo
         and (nullif(btrim(elem->>'espacioId'),'') is null or pe.espacio_id=nullif(btrim(elem->>'espacioId'),''))
    ) then
      raise exception 'producto_espacio_no_configurado:%',v_producto_id;
    end if;
    select pe.espacio_id into v_espacio_id
      from public.stock_producto_espacios pe
     where pe.empresa_id=p_empresa_id and pe.local_id=p_local_id
       and pe.producto_id=v_producto_id and pe.activo
       and (nullif(btrim(elem->>'espacioId'),'') is null or pe.espacio_id=nullif(btrim(elem->>'espacioId'),''))
     order by pe.es_principal desc, pe.prioridad, pe.espacio_id
     limit 1;
    select * into ubicacion from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id;
    if found then
      if not ubicacion.local_operable then raise exception 'local_inactivo'; end if;
      v_fraccionable := ubicacion.fraccionable;
      v_precision := ubicacion.precision_cantidad;
      v_minimo := ubicacion.minimo;
      v_unidad := ubicacion.unidad;
    end if;
    perform private.pm07_validar_cantidad(v_cantidad,v_fraccionable,v_precision);
    lineas_norm := lineas_norm || jsonb_build_array(jsonb_build_object(
      'productoId',v_producto_id,'cantidad',v_cantidad,'minimo',v_minimo,
      'fraccionable',v_fraccionable,'precisionCantidad',v_precision,
      'unidad',v_unidad,'espacioId',v_espacio_id
    ));
  end loop;

  select coalesce(jsonb_agg(value order by value->>'productoId',value->>'espacioId'),'[]'::jsonb)
    into lineas_norm from jsonb_array_elements(lineas_norm);
  payload_norm := jsonb_build_object(
    'modo','RECEPCION_ESPACIO','empresaId',p_empresa_id,'localId',p_local_id,
    'lineas',lineas_norm,'datos',coalesce(p_datos,'{}'::jsonb)
  );
  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo='RECEPCION' and op.empresa_id=p_empresa_id and op.local_id=p_local_id
       and op.producto_id='__RECEPCION__' and op.payload=payload_norm then
      select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb)
        into v_movimientos from public.stock_espacio_movimientos m where m.operation_id=p_operation_id;
      return jsonb_build_object('ok',true,'replayed',true,'movimientos',v_movimientos);
    end if;
    raise exception 'operation_id_conflict';
  end if;

  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
    values(p_operation_id,'RECEPCION',p_empresa_id,p_local_id,'__RECEPCION__',payload_norm,auth.uid());
  insert into public.stock_espacio_operacion_detalle(operation_id,solicitud_normalizada,asignacion_confirmada)
    values(p_operation_id,payload_norm,jsonb_build_object('lineas',lineas_norm));

  for rec in select value->>'productoId' producto_id,value->>'espacioId' espacio_id,
                    (value->>'cantidad')::numeric cantidad,
                    (value->>'minimo')::numeric minimo,
                    (value->>'fraccionable')::boolean fraccionable,
                    (value->>'precisionCantidad')::smallint precision_cantidad,
                    value->>'unidad' unidad
               from jsonb_array_elements(lineas_norm)
              order by value->>'productoId',value->>'espacioId'
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s:%s',p_empresa_id,p_local_id,rec.producto_id,rec.espacio_id),0));
    select * into ubicacion from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id for update;
    if not found then
      raise exception 'stock_no_configurado';
    end if;
    v_cantidad := private.pm07_validar_cantidad(rec.cantidad,ubicacion.fraccionable,ubicacion.precision_cantidad);
    saldo := private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,rec.espacio_id,rec.producto_id,v_cantidad,ubicacion.minimo,ubicacion.fraccionable,ubicacion.precision_cantidad);
    update public.stock_ubicacion set almacen=almacen+v_cantidad,updated_at=now()
      where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id
      returning * into ubicacion;
    insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
      values(p_operation_id,'RECEPCION',p_empresa_id,p_local_id,rec.producto_id,v_cantidad,0,v_cantidad,v_cantidad,
        coalesce(p_datos,'{}'::jsonb)||jsonb_build_object('espacioId',rec.espacio_id),auth.uid())
      returning * into movimiento;
    insert into public.stock_espacio_movimientos(operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id)
      values(p_operation_id,rec.producto_id||':'||rec.espacio_id,'RECEPCION',p_empresa_id,p_local_id,rec.producto_id,rec.espacio_id,v_cantidad,v_cantidad,movimiento.id,
        coalesce(p_datos,'{}'::jsonb),auth.uid()) returning * into movimiento_espacio;
  end loop;
  select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into v_movimientos
    from public.stock_espacio_movimientos m where m.operation_id=p_operation_id;
  select coalesce(jsonb_agg(jsonb_build_object('productoId',s.producto_id,'espacioId',s.espacio_id,'cantidad',s.cantidad) order by s.producto_id,s.espacio_id),'[]'::jsonb)
    into v_saldos from public.stock_espacio_saldo s where s.empresa_id=p_empresa_id and s.local_id=p_local_id
      and s.producto_id in (select value->>'productoId' from jsonb_array_elements(lineas_norm));
  return jsonb_build_object('ok',true,'replayed',false,'movimientos',v_movimientos,'saldos',v_saldos);
end;
$$;

create or replace function public.registrar_salida_stock_espacio(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_cantidad numeric,
  p_motivo text,
  p_referencia text default null,
  p_costo numeric default 0,
  p_lote_id text default null,
  p_espacio_id text default null
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  op public.stock_operaciones%rowtype;
  ubicacion public.stock_ubicacion%rowtype;
  saldo public.stock_espacio_saldo%rowtype;
  movimiento public.movimientos_stock%rowtype;
  movimiento_espacio public.stock_espacio_movimientos%rowtype;
  v_espacio_id text;
  v_tipo_espacio text;
  v_delta_almacen numeric := 0;
  v_delta_piso numeric := 0;
  v_payload jsonb;
  v_solicitud jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then raise exception 'salida_no_autorizada'; end if;
  if not private.la_tiene_empresa(p_empresa_id) or not private.la_tiene_local(p_empresa_id,p_local_id) then raise exception 'contexto_no_autorizado'; end if;
  if nullif(btrim(p_operation_id),'') is null or nullif(btrim(p_producto_id),'') is null or p_cantidad is null or p_cantidad<=0 then raise exception 'salida_datos_invalidos'; end if;
  if p_motivo not in ('Merma','Autoconsumo','Rotura','Producción','Caducidad','Merma / caducidad','Deterioro','Robo o pérdida','Error de registro','Devolución no registrada','Consumo interno','Degustación','Producto defectuoso','Otro') then raise exception 'salida_datos_invalidos'; end if;
  if p_costo is null or p_costo<0 then raise exception 'salida_datos_invalidos'; end if;
  if not exists (select 1 from public.stock_espacio_activacion a where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO') then raise exception 'stock_espacio_no_activo'; end if;
  perform private.pm09_bloquear_operation_id_stock(p_operation_id);
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_producto_id),0));
  select pe.espacio_id into v_espacio_id from public.stock_producto_espacios pe
   where pe.empresa_id=p_empresa_id and pe.local_id=p_local_id and pe.producto_id=p_producto_id and pe.activo
     and (nullif(btrim(p_espacio_id),'') is null or pe.espacio_id=p_espacio_id)
   order by pe.es_principal desc,pe.prioridad,pe.espacio_id limit 1;
  if v_espacio_id is null then raise exception 'producto_espacio_no_configurado'; end if;
  select e.tipo into v_tipo_espacio from public.local_espacios e where e.empresa_id=p_empresa_id and e.local_id=p_local_id and e.id=v_espacio_id and e.activo;
  if v_tipo_espacio not in ('ALMACEN','VENTA') then raise exception 'espacio_compatibilidad_requerida'; end if;
  v_solicitud := jsonb_build_object('cantidad',p_cantidad,'motivo',p_motivo,'referencia',nullif(btrim(p_referencia),''),'loteId',p_lote_id,'espacioId',v_espacio_id,'costoUnitario',p_costo);
  v_payload := jsonb_build_object('modo','SALIDA_MANUAL_ESPACIO','empresaId',p_empresa_id,'localId',p_local_id,'productoId',p_producto_id,'solicitud',v_solicitud);
  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo='SALIDA_MANUAL' and op.empresa_id=p_empresa_id and op.local_id=p_local_id and op.producto_id=p_producto_id and op.payload=v_payload then
      select * into movimiento_espacio from public.stock_espacio_movimientos where operation_id=p_operation_id limit 1;
      select * into ubicacion from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id;
      return jsonb_build_object('ok',true,'replayed',true,'total',ubicacion.almacen+ubicacion.piso,'movimiento',to_jsonb(movimiento_espacio));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  select * into ubicacion from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id for update;
  if not found then raise exception 'stock_no_configurado'; end if;
  if not ubicacion.local_operable then raise exception 'local_inactivo'; end if;
  perform private.pm07_validar_cantidad(p_cantidad,ubicacion.fraccionable,ubicacion.precision_cantidad);
  if v_tipo_espacio='ALMACEN' then v_delta_almacen := -p_cantidad; else v_delta_piso := -p_cantidad; end if;
  if (v_delta_almacen<0 and ubicacion.almacen+v_delta_almacen<0) or (v_delta_piso<0 and ubicacion.piso+v_delta_piso<0) then raise exception 'stock_insuficiente'; end if;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
    values(p_operation_id,'SALIDA_MANUAL',p_empresa_id,p_local_id,p_producto_id,v_payload,auth.uid());
  insert into public.stock_espacio_operacion_detalle(operation_id,solicitud_normalizada,asignacion_confirmada)
    values(p_operation_id,v_payload,jsonb_build_object('espacio_id',v_espacio_id,'delta',-p_cantidad));
  saldo := private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,v_espacio_id,p_producto_id,-p_cantidad);
  update public.stock_ubicacion set almacen=almacen+v_delta_almacen,piso=piso+v_delta_piso,updated_at=now()
    where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id returning * into ubicacion;
  insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
    values(p_operation_id,'SALIDA_MANUAL',p_empresa_id,p_local_id,p_producto_id,v_delta_almacen,v_delta_piso,-p_cantidad,p_cantidad,v_solicitud,auth.uid()) returning * into movimiento;
  insert into public.stock_espacio_movimientos(operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id)
    values(p_operation_id,'0','SALIDA_MANUAL',p_empresa_id,p_local_id,p_producto_id,v_espacio_id,-p_cantidad,p_cantidad,movimiento.id,v_solicitud,auth.uid()) returning * into movimiento_espacio;
  return jsonb_build_object('ok',true,'replayed',false,'total',ubicacion.almacen+ubicacion.piso,'movimiento',to_jsonb(movimiento_espacio));
end;
$$;

revoke all on function public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb) from public,anon;
revoke all on function public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text) from public,anon;
grant execute on function public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb) to authenticated;
grant execute on function public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text) to authenticated;
-- ===== END 20261218100000_espacios_locales_writer_adapters.sql =====

-- ===== BEGIN 20261218130000_espacios_locales_cubeta_compatibilidad.sql =====
-- Espacios por local · compatibilidad explícita con las cubetas heredadas.
-- La tabla no cambia saldos ni activa escritores; solo hace explícito qué
-- espacio representa cada cubeta operativa durante la transición.

create table if not exists public.stock_espacio_cubeta_compatibilidad (
  empresa_id text not null,
  local_id text not null,
  espacio_id text not null,
  cubeta text not null check (cubeta in ('ALMACEN','VENTA','PREPARACION','COCINA','PRODUCCION')),
  activo boolean not null default true,
  origen text not null default 'PROPIETARIO' check (origen in ('HEREDADO','PROPIETARIO','SISTEMA')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (empresa_id,local_id,espacio_id,cubeta),
  constraint stock_espacio_cubeta_scope_fk
    foreign key (empresa_id,local_id,espacio_id)
    references public.local_espacios(empresa_id,local_id,id)
    on delete restrict
);

create unique index if not exists stock_espacio_cubeta_active_uq
  on public.stock_espacio_cubeta_compatibilidad(empresa_id,local_id,cubeta)
  where activo;
create index if not exists stock_espacio_cubeta_lookup_idx
  on public.stock_espacio_cubeta_compatibilidad(empresa_id,local_id,cubeta,activo);

alter table public.stock_espacio_cubeta_compatibilidad enable row level security;
drop policy if exists espacios_cubeta_select on public.stock_espacio_cubeta_compatibilidad;
create policy espacios_cubeta_select on public.stock_espacio_cubeta_compatibilidad
  for select to authenticated
  using (private.la_tiene_local(empresa_id,local_id));
revoke insert,update,delete on public.stock_espacio_cubeta_compatibilidad from authenticated;
grant select on public.stock_espacio_cubeta_compatibilidad to authenticated;

create or replace function public.configurar_espacio_cubeta(
  p_empresa_id text,
  p_local_id text,
  p_espacio_id text,
  p_cubeta text,
  p_activo boolean default true
) returns public.stock_espacio_cubeta_compatibilidad
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  resultado public.stock_espacio_cubeta_compatibilidad;
begin
  if auth.uid() is null or not private.espacios_puede_gestionar(p_empresa_id,p_local_id) then
    raise exception 'espacio_cubeta_no_autorizado';
  end if;
  if p_cubeta not in ('ALMACEN','VENTA','PREPARACION','COCINA','PRODUCCION') then
    raise exception 'cubeta_invalida';
  end if;
  if not exists (
    select 1 from public.local_espacios e
     where e.empresa_id=p_empresa_id and e.local_id=p_local_id
       and e.id=p_espacio_id and e.activo
  ) then
    raise exception 'espacio_no_disponible';
  end if;
  if p_activo then
    update public.stock_espacio_cubeta_compatibilidad
       set activo=false,updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id
       and cubeta=p_cubeta and activo and espacio_id<>p_espacio_id;
  end if;
  insert into public.stock_espacio_cubeta_compatibilidad(
    empresa_id,local_id,espacio_id,cubeta,activo,origen
  ) values (
    p_empresa_id,p_local_id,p_espacio_id,p_cubeta,p_activo,'PROPIETARIO'
  )
  on conflict (empresa_id,local_id,espacio_id,cubeta)
  do update set activo=excluded.activo,updated_at=now(),origen='PROPIETARIO'
  returning * into resultado;
  return resultado;
end;
$$;

revoke all on function public.configurar_espacio_cubeta(text,text,text,text,boolean) from public,anon;
grant execute on function public.configurar_espacio_cubeta(text,text,text,text,boolean) to authenticated;
-- ===== END 20261218130000_espacios_locales_cubeta_compatibilidad.sql =====

-- ===== BEGIN 20261218150000_espacios_locales_traspaso_proyeccion.sql =====
-- Espacios por local · proyección heredada de traspasos espaciales.
--
-- El núcleo espacial es la fuente de la operación. Mientras exista el modelo
-- heredado stock_ubicacion, un traslado entre un espacio de ALMACEN y uno de
-- VENTA debe actualizar también sus columnas almacen/piso en la misma
-- transacción y enlazar el movimiento heredado con ambos movimientos
-- espaciales. Los espacios de PREPARACION, COCINA y PRODUCCION no se pueden
-- proyectar a las dos columnas heredadas sin una decisión explícita, por lo
-- que esta ruta los rechaza de forma segura.

create or replace function public.trasladar_stock_espacio(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_espacio_origen_id text,
  p_espacio_destino_id text,
  p_cantidad numeric,
  p_linea_id text default '0',
  p_datos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v_origen public.stock_espacio_movimientos;
  v_destino public.stock_espacio_movimientos;
  s_origen public.stock_espacio_saldo;
  s_destino public.stock_espacio_saldo;
  ubicacion public.stock_ubicacion%rowtype;
  movimiento_legacy public.movimientos_stock%rowtype;
  v_linea text := coalesce(nullif(btrim(p_linea_id),''),'0');
  v_payload jsonb;
  v_bucket_origen text;
  v_bucket_destino text;
  v_delta_almacen numeric := 0;
  v_delta_piso numeric := 0;
  v_datos jsonb := coalesce(p_datos,'{}'::jsonb);
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then
    raise exception 'traslado_no_autorizado';
  end if;
  if not private.la_tiene_local(p_empresa_id,p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if p_espacio_origen_id = p_espacio_destino_id or p_cantidad <= 0 then
    raise exception 'traslado_invalido';
  end if;
  if not exists (
    select 1 from public.local_espacios e
     where e.id in (p_espacio_origen_id,p_espacio_destino_id)
       and e.empresa_id=p_empresa_id and e.local_id=p_local_id and e.activo
     group by e.empresa_id,e.local_id
     having count(*)=2
  ) then
    raise exception 'espacio_no_disponible';
  end if;
  if not exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacio_no_activo';
  end if;
  if (
    select count(*) from public.stock_producto_espacios pe
     where pe.empresa_id=p_empresa_id
       and pe.local_id=p_local_id
       and pe.producto_id=p_producto_id
       and pe.espacio_id in (p_espacio_origen_id,p_espacio_destino_id)
       and pe.activo
  ) <> 2 then
    raise exception 'producto_espacio_no_configurado';
  end if;

  select c.cubeta into v_bucket_origen
    from public.stock_espacio_cubeta_compatibilidad c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id
     and c.espacio_id=p_espacio_origen_id and c.activo
     and c.cubeta in ('ALMACEN','VENTA')
   order by c.cubeta
   limit 1;
  select c.cubeta into v_bucket_destino
    from public.stock_espacio_cubeta_compatibilidad c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id
     and c.espacio_id=p_espacio_destino_id and c.activo
     and c.cubeta in ('ALMACEN','VENTA')
   order by c.cubeta
   limit 1;
  if v_bucket_origen is null or v_bucket_destino is null then
    raise exception 'traslado_proyeccion_ambigua';
  end if;
  if v_bucket_origen='ALMACEN' and v_bucket_destino='VENTA' then
    v_delta_almacen := -p_cantidad;
    v_delta_piso := p_cantidad;
  elsif v_bucket_origen='VENTA' and v_bucket_destino='ALMACEN' then
    v_delta_almacen := p_cantidad;
    v_delta_piso := -p_cantidad;
  end if;

  v_payload := jsonb_build_object(
    'empresa_id',p_empresa_id,'local_id',p_local_id,'producto_id',p_producto_id,
    'espacio_origen_id',p_espacio_origen_id,'espacio_destino_id',p_espacio_destino_id,
    'cantidad',p_cantidad,'linea_id',v_linea,'datos',v_datos
  );
  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id
  ) values (
    p_operation_id,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,
    v_payload,auth.uid()
  ) on conflict (operation_id) do nothing;
  if not exists (
    select 1 from public.stock_operaciones o
     where o.operation_id=p_operation_id and o.tipo='TRASLADO_INTERNO'
       and o.empresa_id=p_empresa_id and o.local_id=p_local_id
       and o.producto_id=p_producto_id and o.payload=v_payload
  ) then
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  ) values (
    p_operation_id,
    v_payload,
    jsonb_build_object(
      'origen',p_espacio_origen_id,'destino',p_espacio_destino_id,
      'cubeta_origen',v_bucket_origen,'cubeta_destino',v_bucket_destino,
      'delta_almacen',v_delta_almacen,'delta_piso',v_delta_piso
    )
  ) on conflict (operation_id) do nothing;

  -- Orden de bloqueo estable: primero operación/producto espacial y después
  -- la proyección heredada. Todo el lote se revierte si un bloqueo o una
  -- validación falla.
  perform pg_advisory_xact_lock(
    hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_producto_id),0)
  );
  select * into ubicacion
    from public.stock_ubicacion
   where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id
   for update;
  if not found or not ubicacion.local_operable then
    raise exception 'stock_no_operable';
  end if;
  if ubicacion.almacen + v_delta_almacen < 0 or ubicacion.piso + v_delta_piso < 0 then
    raise exception 'stock_insuficiente_proyeccion';
  end if;

  select * into v_origen from public.stock_espacio_movimientos
   where operation_id=p_operation_id and linea_id='origen:'||v_linea and espacio_id=p_espacio_origen_id
   for update;
  select * into v_destino from public.stock_espacio_movimientos
   where operation_id=p_operation_id and linea_id='destino:'||v_linea and espacio_id=p_espacio_destino_id
   for update;
  if v_origen.id is not null or v_destino.id is not null then
    if v_origen.id is not null and v_destino.id is not null
       and v_origen.delta_cantidad=-p_cantidad
       and v_destino.delta_cantidad=p_cantidad then
      select * into s_origen from public.stock_espacio_saldo
       where empresa_id=p_empresa_id and local_id=p_local_id
         and espacio_id=p_espacio_origen_id and producto_id=p_producto_id;
      select * into s_destino from public.stock_espacio_saldo
       where empresa_id=p_empresa_id and local_id=p_local_id
         and espacio_id=p_espacio_destino_id and producto_id=p_producto_id;
      return jsonb_build_object('ok',true,'replayed',true,
        'origen',to_jsonb(v_origen),'destino',to_jsonb(v_destino),
        'saldo_origen',to_jsonb(s_origen),'saldo_destino',to_jsonb(s_destino));
    end if;
    raise exception 'operation_id_conflict';
  end if;

  select * into s_origen from public.stock_espacio_saldo
   where empresa_id=p_empresa_id and local_id=p_local_id
     and espacio_id=p_espacio_origen_id and producto_id=p_producto_id
   for update;
  if not found or s_origen.cantidad < p_cantidad then
    raise exception 'stock_insuficiente_espacio';
  end if;
  insert into public.stock_espacio_saldo(
    empresa_id,local_id,espacio_id,producto_id,cantidad,minimo,fraccionable,precision_cantidad,es_principal
  ) values (
    p_empresa_id,p_local_id,p_espacio_destino_id,p_producto_id,0,
    s_origen.minimo,s_origen.fraccionable,s_origen.precision_cantidad,false
  ) on conflict (empresa_id,local_id,espacio_id,producto_id) do nothing;

  if v_delta_almacen <> 0 or v_delta_piso <> 0 then
    update public.stock_ubicacion
       set almacen=almacen+v_delta_almacen,piso=piso+v_delta_piso,updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id;
    insert into public.movimientos_stock(
      operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,
      delta_total,cantidad,datos,actor_user_id
    ) values (
      p_operation_id,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,
      v_delta_almacen,v_delta_piso,v_delta_almacen+v_delta_piso,p_cantidad,
      v_payload||jsonb_build_object('cubeta_origen',v_bucket_origen,'cubeta_destino',v_bucket_destino),auth.uid()
    ) returning * into movimiento_legacy;
  end if;

  s_origen := private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,p_espacio_origen_id,p_producto_id,-p_cantidad);
  s_destino := private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,p_espacio_destino_id,p_producto_id,p_cantidad,s_origen.minimo,s_origen.fraccionable,s_origen.precision_cantidad);
  insert into public.stock_espacio_movimientos(
    operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,
    delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id
  ) values (
    p_operation_id,'origen:'||v_linea,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,
    p_espacio_origen_id,-p_cantidad,p_cantidad,nullif(movimiento_legacy.id,0),v_datos,auth.uid()
  ) returning * into v_origen;
  insert into public.stock_espacio_movimientos(
    operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,
    delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id
  ) values (
    p_operation_id,'destino:'||v_linea,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,
    p_espacio_destino_id,p_cantidad,p_cantidad,nullif(movimiento_legacy.id,0),v_datos,auth.uid()
  ) returning * into v_destino;
  return jsonb_build_object('ok',true,'replayed',false,
    'origen',to_jsonb(v_origen),'destino',to_jsonb(v_destino),
    'saldo_origen',to_jsonb(s_origen),'saldo_destino',to_jsonb(s_destino),
    'proyeccion',jsonb_build_object('delta_almacen',v_delta_almacen,'delta_piso',v_delta_piso,
      'movimiento_stock_id',nullif(movimiento_legacy.id,0)));
end;
$$;

revoke all on function public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb) from public, anon;
grant execute on function public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb) to authenticated;
-- ===== END 20261218150000_espacios_locales_traspaso_proyeccion.sql =====

-- ===== BEGIN 20261218170000_espacios_locales_inventario_pm12.sql =====
-- Espacios por local · contrato servidor de inventario PM12 por espacio.
--
-- Esta RPC se prepara en QA pero no se conecta todavía a la interfaz ni
-- permite operar en PREPARADO/PAUSADO. El cliente envía bases por pareja
-- (producto, espacio); el servidor calcula los deltas y coordina el ledger
-- espacial con la proyección heredada.

create or replace function public.pm12_confirmar_ajuste_stock_espacios(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_intencion jsonb,
  p_bases jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  op public.stock_operaciones%rowtype;
  saldo public.stock_espacio_saldo%rowtype;
  ubicacion public.stock_ubicacion%rowtype;
  base jsonb;
  linea jsonb;
  intent jsonb;
  plan jsonb := '[]'::jsonb;
  records jsonb := '[]'::jsonb;
  result jsonb;
  v_id text;
  v_operation_id text;
  v_espacio_id text;
  v_producto_id text;
  v_cubeta text;
  v_cubetas integer;
  v_conteo numeric;
  v_delta numeric;
  v_delta_almacen numeric;
  v_delta_piso numeric;
  v_ajustados integer := 0;
  v_legacy_id bigint;
  v_revision text;
begin
  if auth.uid() is null or not coalesce(private.pm07_puede_gestionar_stock(),false) then
    raise exception 'ajuste_no_autorizado';
  end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos'
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false)
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if not exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacio_no_activo';
  end if;
  if jsonb_typeof(p_intencion) is distinct from 'object'
     or nullif(p_intencion->>'id','') is null
     or nullif(p_intencion->>'cerradoEn','') is null
     or p_intencion->>'empresaId' is distinct from p_empresa_id
     or p_intencion->>'localId' is distinct from p_local_id
     or coalesce(p_intencion->>'modeloStock','') <> 'ESPACIOS'
     or coalesce(p_intencion->>'estado','') not in ('PARCIAL','COMPLETADO')
     or jsonb_typeof(p_intencion->'espaciosIds') is distinct from 'array'
     or jsonb_array_length(p_intencion->'espaciosIds') = 0 then
    raise exception 'conteo_espacial_no_ajustable';
  end if;
  if p_intencion->>'estado'='PARCIAL' and nullif(btrim(p_intencion->>'motivoParcial'),'') is null then
    raise exception 'motivo_parcial_obligatorio';
  end if;
  if jsonb_typeof(p_bases) is distinct from 'array' or jsonb_array_length(p_bases)=0 then
    raise exception 'bases_espaciales_invalidas';
  end if;
  if exists (
    select 1
      from jsonb_array_elements(p_bases) b
     where not exists (
       select 1
         from jsonb_array_elements_text(p_intencion->'espaciosIds') s
        where s = b->>'espacioId'
     )
  ) then
    raise exception 'espacio_fuera_de_intencion';
  end if;

  v_operation_id := 'pm12-ajuste-conteo:'||(p_intencion->>'id')||':'||(p_intencion->>'cerradoEn');
  if p_operation_id is distinct from v_operation_id then
    raise exception 'operation_id_conflict';
  end if;
  perform private.pm08_bloquear_operation_id('pm12-conteo:'||p_empresa_id||':'||p_local_id||':'||(p_intencion->>'id'));
  perform private.pm09_bloquear_operation_id_stock(p_operation_id);
  intent := p_intencion - 'ajustesAplicados' - 'ajustesAplicadosEn' - 'ajustesOperationId';

  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo <> 'INVENTARIO_PM12' or op.empresa_id <> p_empresa_id or op.local_id <> p_local_id
       or op.payload->'intencion' is distinct from intent then
      raise exception 'operation_id_conflict';
    end if;
    if op.payload->'resultado' is null then raise exception 'replay_parcial_inconsistente'; end if;
    return op.payload->'resultado'||jsonb_build_object('replayed',true);
  end if;
  if exists (
    select 1 from public.stock_operaciones
     where tipo='INVENTARIO_PM12' and empresa_id=p_empresa_id and local_id=p_local_id
       and payload->'intencion'->>'id'=intent->>'id'
  ) then raise exception 'conteo_ya_procesado'; end if;

  if (select count(*) from jsonb_array_elements(p_bases) b where nullif(b->>'productoId','') is null or nullif(b->>'espacioId','') is null) > 0 then
    raise exception 'base_espacial_incompleta';
  end if;
  if (select count(*) <> count(distinct (b->>'productoId')||':'||(b->>'espacioId')) from jsonb_array_elements(p_bases) b) then
    raise exception 'identidad_espacial_duplicada';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_bases) b
    where not exists (
      select 1 from jsonb_array_elements(coalesce(p_intencion->'items','[]'::jsonb)) i
      where i->>'productoId'=b->>'productoId'
        and i->>'espacioId'=b->>'espacioId'
        and i->'conteo'=b->'conteo'
    )
  ) then raise exception 'base_fuera_del_conteo'; end if;
  if exists (
    select 1
      from jsonb_array_elements(coalesce(p_intencion->'items','[]'::jsonb)) i
     where nullif(btrim(i->>'conteo'),'') is not null
       and replace(btrim(i->>'conteo'),',','.') !~ '^-?[0-9]+([.][0-9]+)?$'
  ) then
    raise exception 'cantidad_contada_invalida';
  end if;
  if private.pm12_normalizar_intencion_conteo(jsonb_build_object(
       'items',coalesce((
         select jsonb_agg(i order by i->>'productoId',i->>'espacioId')
           from jsonb_array_elements(coalesce(p_intencion->'items','[]'::jsonb)) i
          where nullif(btrim(i->>'conteo'),'') is not null
       ),'[]'::jsonb)
     ))->'items'
     is distinct from
     private.pm12_normalizar_intencion_conteo(jsonb_build_object('items',p_bases))->'items' then
    raise exception 'cobertura_invalida';
  end if;

  -- Todas las rutas que coordinan stock general y espacial bloquean primero
  -- la identidad estable del producto, en orden determinista.
  for v_producto_id in
    select distinct x->>'productoId'
      from jsonb_array_elements(p_bases) x
     order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,v_producto_id),0));
  end loop;

  -- Primero se bloquean y validan todos los saldos espaciales en orden fijo.
  for base in select value from jsonb_array_elements(p_bases) order by value->>'productoId', value->>'espacioId' loop
    v_producto_id := base->>'productoId';
    v_espacio_id := base->>'espacioId';
    if not exists (
      select 1 from public.local_espacios e
       where e.empresa_id=p_empresa_id and e.local_id=p_local_id
         and e.id=v_espacio_id and e.activo
    ) then raise exception 'espacio_no_disponible'; end if;
    if not exists (
      select 1 from public.stock_producto_espacios pe
       where pe.empresa_id=p_empresa_id and pe.local_id=p_local_id
         and pe.producto_id=v_producto_id and pe.espacio_id=v_espacio_id and pe.activo
    ) then raise exception 'producto_espacio_no_configurado'; end if;
    select count(*), max(c.cubeta) into v_cubetas,v_cubeta
      from public.stock_espacio_cubeta_compatibilidad c
     where c.empresa_id=p_empresa_id and c.local_id=p_local_id
       and c.espacio_id=v_espacio_id and c.activo and c.cubeta in ('ALMACEN','VENTA');
    if v_cubetas <> 1 then raise exception 'espacio_proyeccion_ambigua'; end if;
    select * into saldo from public.stock_espacio_saldo
     where empresa_id=p_empresa_id and local_id=p_local_id
       and espacio_id=v_espacio_id and producto_id=v_producto_id
     for update;
    if not found then raise exception 'stock_espacio_no_configurado'; end if;
    if jsonb_typeof(base->'conteo') is distinct from 'number' or (base->>'conteo')::numeric < 0 then
      raise exception 'cantidad_contada_invalida';
    end if;
    if (base->>'conteo')::numeric > 0 then
      perform private.pm07_validar_cantidad((base->>'conteo')::numeric,saldo.fraccionable,saldo.precision_cantidad);
    end if;
    if jsonb_typeof(base->'cantidadBase') is distinct from 'number'
       or (base->>'cantidadBase')::numeric is distinct from saldo.cantidad then
      raise exception 'stock_base_obsoleto';
    end if;
    v_revision := nullif(base->>'revisionBase','');
    if v_revision is null then raise exception 'stock_revision_obligatoria'; end if;
    begin
      if saldo.updated_at is distinct from v_revision::timestamptz then
        raise exception 'stock_revision_obsoleta';
      end if;
    exception when invalid_datetime_format then
      raise exception 'stock_revision_invalida';
    end;
    v_conteo := (base->>'conteo')::numeric;
    v_delta := v_conteo - saldo.cantidad;
    if v_delta <> 0 then
      v_delta_almacen := case when v_cubeta='ALMACEN' then v_delta else 0 end;
      v_delta_piso := case when v_cubeta='VENTA' then v_delta else 0 end;
      plan := plan || jsonb_build_object(
        'productoId',v_producto_id,'espacioId',v_espacio_id,
        'cantidadBase',saldo.cantidad,'conteo',v_conteo,'delta',v_delta,
        'deltaAlmacen',v_delta_almacen,'deltaPiso',v_delta_piso,
        'cubeta',v_cubeta,
        'movimientoId',v_operation_id||':producto:'||v_producto_id||':espacio:'||v_espacio_id
      );
    end if;
  end loop;

  -- La proyección heredada se valida por producto antes de insertar ningún
  -- movimiento; si falla, la transacción completa queda sin efectos.
  for v_producto_id in
    select distinct x->>'productoId'
      from jsonb_array_elements(plan) x
     order by 1
  loop
    select * into ubicacion from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id
     for update;
    if not found or not ubicacion.local_operable then raise exception 'stock_no_operable'; end if;
    select coalesce(sum((x->>'deltaAlmacen')::numeric),0),coalesce(sum((x->>'deltaPiso')::numeric),0)
      into v_delta_almacen,v_delta_piso
      from jsonb_array_elements(plan) x where x->>'productoId'=v_producto_id;
    if ubicacion.almacen+v_delta_almacen < 0 or ubicacion.piso+v_delta_piso < 0 then
      raise exception 'stock_insuficiente_proyeccion';
    end if;
  end loop;

  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
  values(p_operation_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,'__CONTEO__',
    jsonb_build_object('intencion',intent,'plan',plan),auth.uid());
  insert into public.stock_espacio_operacion_detalle(operation_id,solicitud_normalizada,asignacion_confirmada)
  values(p_operation_id,intent,jsonb_build_object('modelo','ESPACIOS','lineas',plan));

  for v_producto_id in
    select distinct x->>'productoId'
      from jsonb_array_elements(plan) x
     order by 1
  loop
    select coalesce(sum((x->>'deltaAlmacen')::numeric),0),coalesce(sum((x->>'deltaPiso')::numeric),0)
      into v_delta_almacen,v_delta_piso
      from jsonb_array_elements(plan) x where x->>'productoId'=v_producto_id;
    if v_delta_almacen <> 0 or v_delta_piso <> 0 then
      update public.stock_ubicacion set almacen=almacen+v_delta_almacen,piso=piso+v_delta_piso,updated_at=now()
       where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id;
      insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
      values(p_operation_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,v_producto_id,v_delta_almacen,v_delta_piso,v_delta_almacen+v_delta_piso,abs(v_delta_almacen)+abs(v_delta_piso),jsonb_build_object('plan',plan),auth.uid())
      returning id into v_legacy_id;
      for base in select value from jsonb_array_elements(plan) x where x->>'productoId'=v_producto_id order by x->>'espacioId' loop
        v_delta := (base->>'delta')::numeric;
        perform private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,base->>'espacioId',v_producto_id,v_delta);
        insert into public.stock_espacio_movimientos(operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id)
        values(p_operation_id,base->>'movimientoId','INVENTARIO_PM12',p_empresa_id,p_local_id,v_producto_id,base->>'espacioId',v_delta,abs(v_delta),v_legacy_id,base,auth.uid());
        records := records || jsonb_build_array(base||jsonb_build_object('movimientoStockId',v_legacy_id));
      end loop;
    end if;
  end loop;
  select count(distinct (x->>'productoId')) into v_ajustados from jsonb_array_elements(plan) x;
  result := jsonb_build_object('ok',true,'replayed',false,'operationId',p_operation_id,
    'ajustados',coalesce(v_ajustados,0),'movimientos',records,'lineasAjustadas',jsonb_array_length(plan),
    'traspasados','[]'::jsonb,
    'conteo',intent||jsonb_build_object('ajustesAplicados',true,'ajustesAplicadosEn',now(),
      'ajustesOperationId',p_operation_id,'ajustesCantidad',coalesce(v_ajustados,0),
      'ajustesEmpresaId',p_empresa_id,'ajustesLocalId',p_local_id));
  update public.stock_operaciones set payload=payload||jsonb_build_object('resultado',result) where operation_id=p_operation_id;
  update public.stock_espacio_operacion_detalle set resultado_confirmado=result,updated_at=now() where operation_id=p_operation_id;
  update public.pm12_conteo_cierres
     set conteo=result->'conteo',updated_at=now()
   where empresa_id=p_empresa_id and local_id=p_local_id
     and conteo_id=p_intencion->>'id'
     and coalesce(conteo->>'estado','')<>'CANCELADO';
  return result;
end;
$$;

revoke all on function public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb) from public, anon;
grant execute on function public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb) to authenticated;
-- ===== END 20261218170000_espacios_locales_inventario_pm12.sql =====

-- ===== BEGIN 20261218180000_espacios_locales_cancelacion_pm12.sql =====
-- Espacios por local · cancelación atómica de inventario PM12 por espacio.
-- QA primero. Revierte en una sola transacción el ledger espacial y su
-- proyección heredada; no se conecta aún a la interfaz.

create or replace function public.pm12_cancelar_conteo_stock_espacios(
  p_empresa_id text,
  p_local_id text,
  p_conteo jsonb,
  p_cancelacion jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  original public.stock_operaciones%rowtype;
  previous public.stock_operaciones%rowtype;
  legacy public.movimientos_stock%rowtype;
  spatial public.stock_espacio_movimientos%rowtype;
  saldo public.stock_espacio_saldo%rowtype;
  ubicacion public.stock_ubicacion%rowtype;
  result jsonb;
  document jsonb;
  reversos jsonb := '[]'::jsonb;
  v_conteo_id text;
  v_corte text;
  v_original_id text;
  v_cancel_id text;
  v_documento_conteo_id text;
  v_reverse_legacy_id bigint;
  v_total numeric;
  v_producto_id text;
begin
  if auth.uid() is null or not coalesce(private.pm07_puede_gestionar_stock(),false) then
    raise exception 'cancelacion_no_autorizada';
  end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos'
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false)
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if jsonb_typeof(p_conteo) is distinct from 'object'
     or nullif(p_conteo->>'id','') is null
     or p_conteo->>'empresaId' is distinct from p_empresa_id
     or p_conteo->>'localId' is distinct from p_local_id
     or jsonb_typeof(p_cancelacion) is distinct from 'object'
     or nullif(btrim(p_cancelacion->>'motivo'),'') is null
     or nullif(btrim(p_cancelacion->>'responsable'),'') is null then
    raise exception 'cancelacion_incompleta';
  end if;

  v_conteo_id := p_conteo->>'id';
  v_corte := coalesce(nullif(p_conteo->>'cerradoEn',''),nullif(p_conteo->>'iniciadoEn',''),nullif(p_conteo->>'fecha',''),'sin-corte');
  v_original_id := coalesce(
    nullif(p_conteo->>'ajustesOperationId',''),
    'pm12-ajuste-conteo:'||v_conteo_id||':'||v_corte
  );
  v_cancel_id := 'pm12-cancelar-conteo:'||v_conteo_id||':'||v_corte;
  if p_cancelacion->>'operationId' is distinct from v_cancel_id then
    raise exception 'operation_id_conflict';
  end if;

  perform private.pm08_bloquear_operation_id('pm12-conteo:'||p_empresa_id||':'||p_local_id||':'||v_conteo_id);
  perform private.pm09_bloquear_operation_id_stock(v_cancel_id);

  select * into previous from public.stock_operaciones where operation_id=v_cancel_id;
  if found then
    if previous.tipo <> 'REVERSO' or previous.empresa_id <> p_empresa_id
       or previous.local_id <> p_local_id
       or previous.ref_operation_id <> v_original_id
       or previous.payload->'resultado' is null then
      raise exception 'operation_id_conflict';
    end if;
    return previous.payload->'resultado'||jsonb_build_object('replayed',true);
  end if;

  select * into original
    from public.stock_operaciones
   where operation_id=v_original_id
     and tipo='INVENTARIO_PM12'
     and empresa_id=p_empresa_id
     and local_id=p_local_id
   for update;
  if not found then raise exception 'conteo_espacial_no_procesado'; end if;
  v_documento_conteo_id:=nullif(original.payload->'intencion'->>'id','');
  if v_documento_conteo_id is null or v_documento_conteo_id is distinct from v_conteo_id then
    raise exception 'conteo_documento_conflicto';
  end if;
  if original.payload->'resultado' is null then raise exception 'conteo_espacial_incompleto'; end if;
  if original.payload->'resultado'->'conteo'->>'estado'='CANCELADO' then
    raise exception 'conteo_cancelado';
  end if;
  if not exists (select 1 from public.stock_espacio_operacion_detalle d where d.operation_id=v_original_id) then
    raise exception 'detalle_espacial_no_encontrado';
  end if;
  select c.conteo into document
    from public.pm12_conteo_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.conteo_id=v_documento_conteo_id
   for update;
  if document is null then raise exception 'conteo_documento_no_encontrado'; end if;
  if coalesce(document->>'estado','')='CANCELADO' then raise exception 'conteo_cancelado'; end if;

  -- Mantener el mismo orden de bloqueo que ventas y aplicación de inventario.
  for v_producto_id in
    select distinct m.producto_id
      from public.movimientos_stock m
     where m.operation_id=v_original_id
     order by m.producto_id
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,v_producto_id),0));
  end loop;

  -- Bloquear y validar las dos proyecciones antes de escribir ningún reverso.
  for v_producto_id in
    select distinct x.producto_id
      from public.movimientos_stock x
     where x.operation_id=v_original_id
     order by x.producto_id
  loop
    select * into ubicacion
      from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id
     for update;
    if not found or not ubicacion.local_operable then raise exception 'stock_no_operable'; end if;
    select coalesce(sum(m.delta_almacen),0)+coalesce(sum(m.delta_piso),0)
      into v_total
      from public.movimientos_stock m
     where m.operation_id=v_original_id and m.producto_id=v_producto_id;
    if ubicacion.almacen < (select coalesce(sum(m.delta_almacen),0) from public.movimientos_stock m where m.operation_id=v_original_id and m.producto_id=v_producto_id)
       or ubicacion.piso < (select coalesce(sum(m.delta_piso),0) from public.movimientos_stock m where m.operation_id=v_original_id and m.producto_id=v_producto_id) then
      raise exception 'reverso_sin_cobertura';
    end if;
  end loop;

  for spatial in
    select * from public.stock_espacio_movimientos
     where operation_id=v_original_id
     order by empresa_id,local_id,producto_id,espacio_id,id
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s:%s',spatial.empresa_id,spatial.local_id,spatial.producto_id,spatial.espacio_id),0));
    select * into saldo from public.stock_espacio_saldo
     where empresa_id=spatial.empresa_id and local_id=spatial.local_id
       and espacio_id=spatial.espacio_id and producto_id=spatial.producto_id
     for update;
    if not found or saldo.cantidad < spatial.delta_cantidad then
      raise exception 'reverso_sin_cobertura';
    end if;
    if exists (select 1 from public.stock_espacio_movimientos where tipo='REVERSO' and movimiento_original_id=spatial.id) then
      raise exception 'movimiento_ya_revertido';
    end if;
  end loop;

  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id
  ) values (
    v_cancel_id,'REVERSO',p_empresa_id,p_local_id,'__CONTEO__',
    jsonb_build_object('conteoId',v_conteo_id,'originalOperationId',v_original_id,'cancelacion',p_cancelacion),
    auth.uid(),v_original_id
  );
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  ) values (
    v_cancel_id,
    jsonb_build_object('conteoId',v_conteo_id,'originalOperationId',v_original_id,'cancelacion',p_cancelacion),
    jsonb_build_object('modelo','ESPACIOS','originalOperationId',v_original_id)
  );

  for legacy in
    select * from public.movimientos_stock
     where operation_id=v_original_id
     order by producto_id,id
  loop
    update public.stock_ubicacion
       set almacen=almacen-legacy.delta_almacen,
           piso=piso-legacy.delta_piso,
           updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=legacy.producto_id;
    insert into public.movimientos_stock(
      operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,
      cantidad,movimiento_original_id,datos,actor_user_id
    ) values (
      v_cancel_id,'REVERSO',p_empresa_id,p_local_id,legacy.producto_id,
      -legacy.delta_almacen,-legacy.delta_piso,-legacy.delta_total,legacy.cantidad,legacy.id,
      legacy.datos||jsonb_build_object('operationId',v_cancel_id,'origen','cancelarConteoEspacial','motivo',p_cancelacion->>'motivo'),auth.uid()
    ) returning id into v_reverse_legacy_id;
    reversos := reversos||jsonb_build_array(jsonb_build_object(
      'tipo','LEGACY','movimientoOriginalId',legacy.id,'movimientoReversoId',v_reverse_legacy_id,
      'productoId',legacy.producto_id,'cantidad',legacy.cantidad
    ));
  end loop;

  for spatial in
    select * from public.stock_espacio_movimientos
     where operation_id=v_original_id
     order by empresa_id,local_id,producto_id,espacio_id,id
  loop
    perform private.stock_espacio_aplicar_delta(
      spatial.empresa_id,spatial.local_id,spatial.espacio_id,spatial.producto_id,-spatial.delta_cantidad
    );
    select id into v_reverse_legacy_id
      from public.movimientos_stock
     where operation_id=v_cancel_id and producto_id=spatial.producto_id
     order by id desc limit 1;
    insert into public.stock_espacio_movimientos(
      operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,
      delta_cantidad,cantidad,movimiento_stock_id,movimiento_original_id,datos,actor_user_id
    ) values (
      v_cancel_id,'reversa:'||spatial.linea_id,'REVERSO',spatial.empresa_id,spatial.local_id,
      spatial.producto_id,spatial.espacio_id,-spatial.delta_cantidad,spatial.cantidad,
      v_reverse_legacy_id,spatial.id,
      spatial.datos||jsonb_build_object('operationId',v_cancel_id,'origen','cancelarConteoEspacial','motivo',p_cancelacion->>'motivo'),auth.uid()
    );
    reversos := reversos||jsonb_build_array(jsonb_build_object(
      'tipo','ESPACIAL','movimientoOriginalId',spatial.id,'productoId',spatial.producto_id,
      'espacioId',spatial.espacio_id,'cantidad',spatial.cantidad
    ));
  end loop;

  document := document||jsonb_build_object(
    'estado','CANCELADO','cancelado',true,'canceladoEn',now(),
    'motivoCancelacion',p_cancelacion->>'motivo','responsableCancelacion',p_cancelacion->>'responsable',
    'cancelacionOperationId',v_cancel_id,'reversosCancelacion',reversos,
    'cancelacion',p_cancelacion||jsonb_build_object('actorId',auth.uid())
  );
  result := jsonb_build_object('ok',true,'replayed',false,'cancelado',true,'operationId',v_cancel_id,
    'originalOperationId',v_original_id,'revertidos',jsonb_array_length(reversos),'reversos',reversos,
    'conteo',document);
  update public.stock_operaciones
     set payload=payload||jsonb_build_object('resultado',result)
   where operation_id=v_cancel_id;
  update public.stock_operaciones
     set payload=jsonb_set(payload,'{resultado}',coalesce(payload->'resultado','{}'::jsonb)||jsonb_build_object('conteo',document))
   where operation_id=v_original_id;
  update public.pm12_conteo_cierres
     set conteo=document,updated_at=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=v_documento_conteo_id;
  if not found then raise exception 'conteo_documento_no_encontrado'; end if;
  update public.stock_espacio_operacion_detalle
     set resultado_confirmado=result,updated_at=now()
   where operation_id=v_cancel_id;
  update public.stock_espacio_operacion_detalle
     set resultado_confirmado=resultado_confirmado||jsonb_build_object('cancelado',true,'cancelacionOperationId',v_cancel_id),updated_at=now()
   where operation_id=v_original_id;
  return result;
end;
$$;

revoke all on function public.pm12_cancelar_conteo_stock_espacios(text,text,jsonb,jsonb) from public, anon;
grant execute on function public.pm12_cancelar_conteo_stock_espacios(text,text,jsonb,jsonb) to authenticated;
-- ===== END 20261218180000_espacios_locales_cancelacion_pm12.sql =====

-- ===== BEGIN 20261218200000_espacios_locales_pm12_legacy_guard.sql =====
-- Endurecimiento PM12 para que un local ACTIVO no pueda escribir por el
-- recorrido agregado antiguo y dejar desincronizado el ledger espacial.

create or replace function public.pm12_confirmar_ajuste_stock(
  p_operation_id text, p_empresa_id text, p_local_id text,
  p_intencion jsonb, p_plan jsonb, p_bases jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
begin
  if exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id
       and a.estado='ACTIVO'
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
-- ===== END 20261218200000_espacios_locales_pm12_legacy_guard.sql =====

-- ===== BEGIN 20261218201000_espacios_locales_pm12_inventario_hardening.sql =====
-- Endurecimiento del contrato PM12 espacial ya instalado.
-- Se reconstruye desde la definición existente para conservar el contrato y
-- cambiar únicamente las validaciones que bloqueaban cero y revisión.

do $$
declare
  definicion text;
  viejo text;
  nuevo text;
begin
  select pg_get_functiondef(
    'public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb)'::regprocedure
  ) into definicion;

  viejo := '    perform private.pm07_validar_cantidad((base->>''conteo'')::numeric,saldo.fraccionable,saldo.precision_cantidad);';
  nuevo := '    if (base->>''conteo'')::numeric > 0 then perform private.pm07_validar_cantidad((base->>''conteo'')::numeric,saldo.fraccionable,saldo.precision_cantidad); end if;';
  if strpos(definicion, viejo) > 0 then
    definicion := replace(definicion, viejo, nuevo);
  elsif strpos(definicion, 'if (base->>''conteo'')::numeric > 0 then perform private.pm07_validar_cantidad') = 0 then
    raise exception 'pm12_hardening_validador_no_encontrado';
  end if;

  viejo := '    v_revision := nullif(base->>''revisionBase'','''');' || chr(10) || '    if v_revision is not null and saldo.updated_at::text is distinct from v_revision then' || chr(10) || '      raise exception ''stock_revision_obsoleta'';' || chr(10) || '    end if;';
  nuevo := '    v_revision := nullif(base->>''revisionBase'',''''); if v_revision is null then raise exception ''stock_revision_obligatoria''; end if; if saldo.updated_at is distinct from v_revision::timestamptz then raise exception ''stock_revision_obsoleta''; end if;';
  if strpos(definicion, viejo) > 0 then
    definicion := replace(definicion, viejo, nuevo);
  elsif strpos(definicion, 'stock_revision_obligatoria') = 0 or strpos(definicion, 'stock_revision_obsoleta') = 0 then
    raise exception 'pm12_hardening_revision_no_encontrada';
  end if;

  execute definicion;
end;
$$;
-- ===== END 20261218201000_espacios_locales_pm12_inventario_hardening.sql =====

-- ===== BEGIN 20261218210000_espacios_locales_ventas_reversos.sql =====
-- Espacios por local · ventas y reversos con proyección heredada.
-- QA primero. El local solo entra en esta ruta cuando su activación está
-- explícitamente en ACTIVO; PREPARADO conserva las RPC heredadas.

create or replace function private.pm12_registrar_venta_espacial(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_cantidad numeric,
  p_legacy_piso numeric,
  p_legacy_almacen numeric,
  p_movimiento_stock_id bigint,
  p_datos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v_venta_id text;
  v_almacen_id text;
  v_venta public.stock_espacio_saldo%rowtype;
  v_almacen public.stock_espacio_saldo%rowtype;
  v_tomar_venta numeric := 0;
  v_tomar_almacen numeric := 0;
  v_result jsonb := '[]'::jsonb;
  v_payload jsonb;
  v_estado text;
begin
  select a.estado into v_estado from public.stock_espacio_activacion a
   where a.empresa_id=p_empresa_id and a.local_id=p_local_id;
  if v_estado is null or v_estado='PREPARADO' then
    return jsonb_build_object('activo',false,'movimientos','[]'::jsonb);
  end if;
  if v_estado='PAUSADO' then raise exception 'stock_espacio_pausado'; end if;
  if v_estado<>'ACTIVO' then raise exception 'stock_espacio_estado_invalido'; end if;

  if p_cantidad <= 0 then raise exception 'cantidad_invalida'; end if;
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_producto_id),0));

  select c.espacio_id into v_venta_id
    from public.stock_espacio_cubeta_compatibilidad c
    join public.local_espacios e on e.empresa_id=c.empresa_id and e.local_id=c.local_id and e.id=c.espacio_id and e.activo
    join public.stock_producto_espacios pe on pe.empresa_id=c.empresa_id and pe.local_id=c.local_id and pe.producto_id=p_producto_id and pe.espacio_id=c.espacio_id and pe.activo
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.cubeta='VENTA' and c.activo
   order by pe.es_principal desc, pe.prioridad, c.espacio_id
   limit 1;

  select c.espacio_id into v_almacen_id
    from public.stock_espacio_cubeta_compatibilidad c
    join public.local_espacios e on e.empresa_id=c.empresa_id and e.local_id=c.local_id and e.id=c.espacio_id and e.activo
    join public.stock_producto_espacios pe on pe.empresa_id=c.empresa_id and pe.local_id=c.local_id and pe.producto_id=p_producto_id and pe.espacio_id=c.espacio_id and pe.activo
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.cubeta='ALMACEN' and c.activo
   order by pe.es_principal desc, pe.prioridad, c.espacio_id
   limit 1;

  if v_venta_id is null or v_almacen_id is null then
    raise exception 'producto_espacio_venta_no_configurado';
  end if;
  if v_venta_id is not null and v_venta_id=v_almacen_id then
    raise exception 'cubetas_espacio_ambiguas';
  end if;

  if v_venta_id is not null then
    select * into v_venta from public.stock_espacio_saldo
     where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=v_venta_id and producto_id=p_producto_id
     for update;
    v_tomar_venta:=least(coalesce(v_venta.cantidad,0),p_cantidad);
  end if;
  if v_almacen_id is not null then
    select * into v_almacen from public.stock_espacio_saldo
     where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=v_almacen_id and producto_id=p_producto_id
     for update;
    v_tomar_almacen:=p_cantidad-v_tomar_venta;
  end if;
  if v_venta.id is null or v_almacen.id is null
     or round(v_venta.cantidad,6)<>round(coalesce(p_legacy_piso,0),6)
     or round(v_almacen.cantidad,6)<>round(coalesce(p_legacy_almacen,0),6) then
    raise exception 'stock_espacio_reconciliacion_requerida';
  end if;
  if v_tomar_almacen > 0 and v_almacen_id is null then
    raise exception 'stock_insuficiente_espacio';
  end if;
  if coalesce(v_tomar_venta,0)+coalesce(v_almacen.cantidad,0) < p_cantidad then
    raise exception 'stock_insuficiente_espacio';
  end if;

  v_payload:=jsonb_build_object('modelo','ESPACIOS','productoId',p_producto_id,'cantidad',p_cantidad,
    'espacioVentaId',v_venta_id,'espacioAlmacenId',v_almacen_id,'movimientoStockId',p_movimiento_stock_id);
  insert into public.stock_espacio_operacion_detalle(operation_id,solicitud_normalizada,asignacion_confirmada)
  values(p_operation_id,
    jsonb_build_object('modelo','ESPACIOS','lineas',jsonb_build_array(jsonb_build_object('tipo','VENTA','empresaId',p_empresa_id,'localId',p_local_id,'productoId',p_producto_id,'cantidad',p_cantidad,'datos',coalesce(p_datos,'{}'::jsonb)))),
    jsonb_build_object('modelo','ESPACIOS','lineas',jsonb_build_array(v_payload)))
  on conflict (operation_id) do update set
    solicitud_normalizada=jsonb_set(stock_espacio_operacion_detalle.solicitud_normalizada,'{lineas}',coalesce(stock_espacio_operacion_detalle.solicitud_normalizada->'lineas','[]'::jsonb)||excluded.solicitud_normalizada->'lineas'),
    asignacion_confirmada=jsonb_set(stock_espacio_operacion_detalle.asignacion_confirmada,'{lineas}',coalesce(stock_espacio_operacion_detalle.asignacion_confirmada->'lineas','[]'::jsonb)||excluded.asignacion_confirmada->'lineas'),
    updated_at=now();

  if v_tomar_venta > 0 then
    perform private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,v_venta_id,p_producto_id,-v_tomar_venta);
    insert into public.stock_espacio_movimientos(operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id)
    values(p_operation_id,'VENTA:'||p_producto_id, 'VENTA',p_empresa_id,p_local_id,p_producto_id,v_venta_id,-v_tomar_venta,v_tomar_venta,p_movimiento_stock_id,coalesce(p_datos,'{}'::jsonb)||jsonb_build_object('cubeta','VENTA'),auth.uid());
    v_result:=v_result||jsonb_build_array(jsonb_build_object('espacioId',v_venta_id,'cubeta','VENTA','cantidad',v_tomar_venta));
  end if;
  if v_tomar_almacen > 0 then
    perform private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,v_almacen_id,p_producto_id,-v_tomar_almacen);
    insert into public.stock_espacio_movimientos(operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id)
    values(p_operation_id,'ALMACEN:'||p_producto_id, 'VENTA',p_empresa_id,p_local_id,p_producto_id,v_almacen_id,-v_tomar_almacen,v_tomar_almacen,p_movimiento_stock_id,coalesce(p_datos,'{}'::jsonb)||jsonb_build_object('cubeta','ALMACEN'),auth.uid());
    v_result:=v_result||jsonb_build_array(jsonb_build_object('espacioId',v_almacen_id,'cubeta','ALMACEN','cantidad',v_tomar_almacen));
  end if;
  update public.stock_espacio_operacion_detalle
     set resultado_confirmado=jsonb_set(
       coalesce(resultado_confirmado,'{}'::jsonb)||jsonb_build_object('ok',true,'modelo','ESPACIOS'),
       '{movimientos}',coalesce(resultado_confirmado->'movimientos','[]'::jsonb)||v_result
     ),updated_at=now()
   where operation_id=p_operation_id;
  return jsonb_build_object('activo',true,'movimientos',v_result);
end;
$$;

create or replace function private.pm12_revertir_venta_espacial(
  p_operation_id text,
  p_venta_operation_id text,
  p_motivo text default null
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  original public.stock_espacio_movimientos%rowtype;
  legacy_reverse_id bigint;
  v_result jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from public.stock_espacio_movimientos where operation_id=p_venta_operation_id and tipo='VENTA') then
    return jsonb_build_object('activo',false,'reversos','[]'::jsonb);
  end if;
  if exists (select 1 from public.stock_espacio_movimientos where operation_id=p_operation_id and tipo='REVERSO') then
    select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into v_result
      from public.stock_espacio_movimientos m where m.operation_id=p_operation_id and m.tipo='REVERSO';
    return jsonb_build_object('activo',true,'replayed',true,'reversos',v_result);
  end if;
  insert into public.stock_espacio_operacion_detalle(operation_id,solicitud_normalizada,asignacion_confirmada)
  values(p_operation_id,jsonb_build_object('tipo','REVERSO','ventaOperationId',p_venta_operation_id,'motivo',coalesce(p_motivo,'')),jsonb_build_object('modelo','ESPACIOS','ventaOperationId',p_venta_operation_id));
  for original in
    select * from public.stock_espacio_movimientos
     where operation_id=p_venta_operation_id and tipo='VENTA'
     order by producto_id,espacio_id,id
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s:%s',original.empresa_id,original.local_id,original.producto_id,original.espacio_id),0));
    if exists (select 1 from public.stock_espacio_movimientos where movimiento_original_id=original.id and tipo='REVERSO') then
      raise exception 'venta_espacio_ya_revertida';
    end if;
    perform private.stock_espacio_aplicar_delta(original.empresa_id,original.local_id,original.espacio_id,original.producto_id,-original.delta_cantidad);
    select id into legacy_reverse_id from public.movimientos_stock
     where operation_id=p_operation_id and producto_id=original.producto_id and tipo='REVERSO'
     order by id desc limit 1;
    insert into public.stock_espacio_movimientos(operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,movimiento_original_id,datos,actor_user_id)
    values(p_operation_id,'reversa:'||original.linea_id,'REVERSO',original.empresa_id,original.local_id,original.producto_id,original.espacio_id,
      -original.delta_cantidad,original.cantidad,legacy_reverse_id,original.id,
      coalesce(original.datos,'{}'::jsonb)||jsonb_build_object('motivo',coalesce(p_motivo,''),'ventaOperationId',p_venta_operation_id),auth.uid());
  end loop;
  select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into v_result
    from public.stock_espacio_movimientos m where m.operation_id=p_operation_id and m.tipo='REVERSO';
  update public.stock_espacio_operacion_detalle set resultado_confirmado=jsonb_build_object('ok',true,'modelo','ESPACIOS','reversos',v_result),updated_at=now() where operation_id=p_operation_id;
  return jsonb_build_object('activo',true,'replayed',false,'reversos',v_result);
end;
$$;

-- Se conserva la firma pública y el contrato heredado. Solo se añade la
-- proyección espacial después de crear el movimiento heredado; cualquier
-- error espacial revierte toda la transacción.
create or replace function public.registrar_venta_stock(
  p_operation_id text,p_empresa_id text,p_local_id text,p_producto_id text,p_cantidad numeric,p_datos jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path='public','auth','private','pg_temp' as $function$
declare s public.stock_ubicacion%rowtype; op public.stock_operaciones%rowtype; payload_norm jsonb; cant numeric; tomar_piso numeric; tomar_almacen numeric; mov public.movimientos_stock%rowtype; v_operation_id text; spatial jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_vender() then raise exception 'stock_no_autorizado'; end if;
  if not private.la_tiene_empresa(p_empresa_id) or not private.la_tiene_local(p_empresa_id,p_local_id) then raise exception 'contexto_no_autorizado'; end if;
  v_operation_id:=private.pm09_bloquear_operation_id_stock(p_operation_id);
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_producto_id),0));
  select * into s from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id for update;
  if not found then raise exception 'stock_no_configurado'; end if;
  if not s.local_operable then raise exception 'local_inactivo'; end if;
  cant:=private.pm07_validar_cantidad(p_cantidad,s.fraccionable,s.precision_cantidad);
  payload_norm:=jsonb_build_object('empresaId',p_empresa_id,'localId',p_local_id,'productoId',p_producto_id,'cantidad',cant,'datos',coalesce(p_datos,'{}'::jsonb));
  select * into op from public.stock_operaciones where operation_id=v_operation_id;
  if found then
    if op.tipo='VENTA' and op.payload=payload_norm then
      select * into mov from public.movimientos_stock where operation_id=v_operation_id limit 1;
      return jsonb_build_object('ok',true,'replayed',true,'movimiento',to_jsonb(mov));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  if round(s.almacen+s.piso,6)<cant then raise exception 'stock_insuficiente'; end if;
  tomar_piso:=least(s.piso,cant); tomar_almacen:=cant-tomar_piso;
  update public.stock_ubicacion set piso=piso-tomar_piso,almacen=almacen-tomar_almacen,updated_at=now() where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id) values(v_operation_id,'VENTA',p_empresa_id,p_local_id,p_producto_id,payload_norm,auth.uid());
  insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
  values(v_operation_id,'VENTA',p_empresa_id,p_local_id,p_producto_id,-tomar_almacen,-tomar_piso,-cant,cant,coalesce(p_datos,'{}'::jsonb),auth.uid()) returning * into mov;
    spatial:=private.pm12_registrar_venta_espacial(v_operation_id,p_empresa_id,p_local_id,p_producto_id,cant,s.piso,s.almacen,mov.id,p_datos);
  return jsonb_build_object('ok',true,'replayed',false,'movimiento',to_jsonb(mov),'spatial',spatial,'saldo',jsonb_build_object('almacen',s.almacen-tomar_almacen,'piso',s.piso-tomar_piso,'total',s.almacen+s.piso-cant));
end;
$function$;

create or replace function public.revertir_venta_stock(
  p_operation_id text,p_venta_operation_id text,p_motivo text default null
) returns jsonb language plpgsql security definer set search_path='public','auth','private','pg_temp' as $function$
declare original_op public.stock_operaciones%rowtype; original public.movimientos_stock%rowtype; op public.stock_operaciones%rowtype; mov public.movimientos_stock%rowtype; payload_norm jsonb; datos_reverso jsonb; v_lineas integer; spatial jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then raise exception 'reverso_no_autorizado'; end if;
  p_operation_id:=private.pm08_validar_operation_id(p_operation_id); perform private.pm09_bloquear_operation_id_stock(p_operation_id);
  select * into original_op from public.stock_operaciones where operation_id=p_venta_operation_id and tipo='VENTA' for update;
  if not found then raise exception 'venta_stock_no_encontrada'; end if;
  if not private.la_tiene_local(original_op.empresa_id,original_op.local_id) then raise exception 'contexto_no_autorizado'; end if;
  payload_norm:=jsonb_build_object('ventaOperationId',p_venta_operation_id,'motivo',coalesce(p_motivo,''),'modo','INDIVIDUAL');
  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo='REVERSO' and op.payload=payload_norm then
      select * into mov from public.movimientos_stock where operation_id=p_operation_id limit 1;
      return jsonb_build_object('ok',true,'replayed',true,'movimiento',to_jsonb(mov),'localId',original_op.local_id);
    end if;
    raise exception 'operation_id_conflict';
  end if;
  if exists(select 1 from public.caja_operaciones where operation_id=p_operation_id)
     or exists(select 1 from public.arqueos_caja where operation_id=p_operation_id)
     or exists(select 1 from public.arqueos_caja_anulaciones where operation_id=p_operation_id) then
    raise exception 'operation_id_conflict';
  end if;
  if exists(select 1 from public.stock_operaciones where tipo='REVERSO' and ref_operation_id=p_venta_operation_id) then raise exception 'venta_stock_ya_revertida'; end if;
  if exists(select 1 from public.devoluciones_venta where venta_operation_id=p_venta_operation_id) then raise exception 'venta_con_devoluciones'; end if;
  select count(*)::integer into v_lineas from public.movimientos_stock where operation_id=p_venta_operation_id and tipo='VENTA';
  if v_lineas<>1 then raise exception 'usar_reverso_carrito'; end if;
  select * into original from public.movimientos_stock where operation_id=p_venta_operation_id and tipo='VENTA' for update;
  if exists(select 1 from public.movimientos_stock where tipo='REVERSO' and movimiento_original_id=original.id) then raise exception 'venta_stock_ya_revertida'; end if;
  if original.empresa_id is distinct from original_op.empresa_id
     or original.local_id is distinct from original_op.local_id
     or original.producto_id is distinct from original_op.producto_id
     or original_op.producto_id='__CARRITO__' then
    raise exception 'venta_stock_inconsistente';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',original.empresa_id,original.local_id,original.producto_id),0));
  perform 1 from public.stock_ubicacion where empresa_id=original.empresa_id and local_id=original.local_id and producto_id=original.producto_id for update;
  if not found then raise exception 'stock_no_configurado'; end if;
  update public.stock_ubicacion set almacen=almacen-original.delta_almacen,piso=piso-original.delta_piso,updated_at=now() where empresa_id=original.empresa_id and local_id=original.local_id and producto_id=original.producto_id;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id) values(p_operation_id,'REVERSO',original.empresa_id,original.local_id,original.producto_id,payload_norm,auth.uid(),p_venta_operation_id);
  datos_reverso:=coalesce(original.datos,'{}'::jsonb)||jsonb_build_object('motivo',coalesce(p_motivo,''),'anulaVentaId',p_venta_operation_id,'ventaId',p_venta_operation_id);
  if original.datos ? 'ingresoUnitario' and nullif(original.datos->>'ingresoUnitario','') is not null then datos_reverso:=datos_reverso||jsonb_build_object('ingresoUnitario',-abs((original.datos->>'ingresoUnitario')::numeric)); end if;
  insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,movimiento_original_id,datos,actor_user_id)
  values(p_operation_id,'REVERSO',original.empresa_id,original.local_id,original.producto_id,-original.delta_almacen,-original.delta_piso,-original.delta_total,original.cantidad,original.id,datos_reverso,auth.uid()) returning * into mov;
  spatial:=private.pm12_revertir_venta_espacial(p_operation_id,p_venta_operation_id,p_motivo);
  return jsonb_build_object('ok',true,'replayed',false,'movimiento',to_jsonb(mov),'spatial',spatial,'localId',original_op.local_id);
end;
$function$;

revoke all on function private.pm12_registrar_venta_espacial(text,text,text,text,numeric,numeric,numeric,bigint,jsonb) from public,anon,authenticated;
revoke all on function private.pm12_revertir_venta_espacial(text,text,text) from public,anon,authenticated;
revoke all on function public.registrar_venta_stock(text,text,text,text,numeric,jsonb) from public,anon;
revoke all on function public.revertir_venta_stock(text,text,text) from public,anon;
grant execute on function public.registrar_venta_stock(text,text,text,text,numeric,jsonb) to authenticated;
grant execute on function public.revertir_venta_stock(text,text,text) to authenticated;

create or replace function public.registrar_venta_stock_carrito(
  p_operation_id text,p_empresa_id text,p_local_id text,p_lineas jsonb,p_datos jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path='public','auth','private','pg_temp' as $function$
declare
  op public.stock_operaciones%rowtype; s public.stock_ubicacion%rowtype; mov public.movimientos_stock%rowtype; rec record;
  cant numeric; tomar_piso numeric; tomar_almacen numeric; payload_norm jsonb; lineas_norm jsonb; lineas_datos_norm jsonb; movimientos_datos_norm jsonb; movimientos_json jsonb; saldos_json jsonb; spatial_items jsonb:='[]'::jsonb; spatial jsonb; line_datos jsonb; v_operation_id text;
begin
  if auth.uid() is null or not private.pm07_puede_vender() then raise exception 'stock_no_autorizado'; end if;
  if not private.la_tiene_empresa(p_empresa_id) or not private.la_tiene_local(p_empresa_id,p_local_id) then raise exception 'contexto_no_autorizado'; end if;
  v_operation_id:=private.pm09_bloquear_operation_id_stock(p_operation_id);
  if p_lineas is null or jsonb_typeof(p_lineas)<>'array' or jsonb_array_length(p_lineas)=0 then raise exception 'carrito_vacio'; end if;
  select jsonb_agg(jsonb_build_object('productoId',producto_id,'cantidad',cantidad) order by producto_id) into lineas_norm
    from (select btrim(coalesce(elem->>'productoId',elem->>'producto_id')) producto_id,sum(coalesce((elem->>'cantidad')::numeric,0))::numeric cantidad from jsonb_array_elements(p_lineas) elem where btrim(coalesce(elem->>'productoId',elem->>'producto_id',''))<>'' and coalesce((elem->>'cantidad')::numeric,0)>0 group by btrim(coalesce(elem->>'productoId',elem->>'producto_id'))) q;
  if lineas_norm is null or jsonb_array_length(lineas_norm)=0 then raise exception 'carrito_vacio'; end if;
  payload_norm:=jsonb_build_object('modo','CARRITO','empresaId',p_empresa_id,'localId',p_local_id,'lineas',lineas_norm,'datos',coalesce(p_datos,'{}'::jsonb));
  select coalesce(jsonb_agg(jsonb_build_object('productoId',x->>'productoId','datos',coalesce((select elem from jsonb_array_elements(p_lineas) elem where coalesce(elem->>'productoId',elem->>'producto_id')=x->>'productoId' limit 1),'{}'::jsonb)) order by x->>'productoId'),'[]'::jsonb) into lineas_datos_norm from jsonb_array_elements(lineas_norm) x;
  select * into op from public.stock_operaciones where operation_id=v_operation_id;
  if found then
    select coalesce(jsonb_agg(jsonb_build_object('productoId',m.producto_id,'datos',m.datos) order by m.producto_id),'[]'::jsonb) into movimientos_datos_norm from public.movimientos_stock m where m.operation_id=v_operation_id and m.tipo='VENTA';
    if op.tipo='VENTA' and op.payload=payload_norm and movimientos_datos_norm=lineas_datos_norm then
      select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into movimientos_json from public.movimientos_stock m where m.operation_id=v_operation_id;
      return jsonb_build_object('ok',true,'replayed',true,'movimientos',movimientos_json);
    end if;
    raise exception 'operation_id_conflict';
  end if;
  for rec in select x->>'productoId' producto_id,(x->>'cantidad')::numeric cantidad from jsonb_array_elements(lineas_norm) x order by x->>'productoId' loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,rec.producto_id),0));
    select * into s from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id for update;
    if not found then raise exception 'stock_no_configurado:%',rec.producto_id; end if;
    if not s.local_operable then raise exception 'local_inactivo'; end if;
    cant:=private.pm07_validar_cantidad(rec.cantidad,s.fraccionable,s.precision_cantidad);
    if round(s.almacen+s.piso,6)<cant then raise exception 'stock_insuficiente:%',rec.producto_id; end if;
  end loop;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id) values(v_operation_id,'VENTA',p_empresa_id,p_local_id,'__CARRITO__',payload_norm,auth.uid());
  for rec in select x->>'productoId' producto_id,(x->>'cantidad')::numeric cantidad from jsonb_array_elements(lineas_norm) x order by x->>'productoId' loop
    select * into s from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id for update;
    cant:=private.pm07_validar_cantidad(rec.cantidad,s.fraccionable,s.precision_cantidad); tomar_piso:=least(s.piso,cant); tomar_almacen:=cant-tomar_piso;
    line_datos:=coalesce((select elem from jsonb_array_elements(p_lineas) elem where coalesce(elem->>'productoId',elem->>'producto_id')=rec.producto_id limit 1),'{}'::jsonb);
    update public.stock_ubicacion set piso=piso-tomar_piso,almacen=almacen-tomar_almacen,updated_at=now() where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id;
    insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id) values(v_operation_id,'VENTA',p_empresa_id,p_local_id,rec.producto_id,-tomar_almacen,-tomar_piso,-cant,cant,line_datos,auth.uid()) returning * into mov;
    spatial:=private.pm12_registrar_venta_espacial(v_operation_id,p_empresa_id,p_local_id,rec.producto_id,cant,s.piso,s.almacen,mov.id,line_datos);
    spatial_items:=spatial_items||jsonb_build_array(jsonb_build_object('productoId',rec.producto_id,'resultado',spatial));
  end loop;
  select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into movimientos_json from public.movimientos_stock m where m.operation_id=v_operation_id;
  select coalesce(jsonb_agg(jsonb_build_object('productoId',s2.producto_id,'almacen',s2.almacen,'piso',s2.piso,'total',round(s2.almacen+s2.piso,6)) order by s2.producto_id),'[]'::jsonb) into saldos_json from public.stock_ubicacion s2 where s2.empresa_id=p_empresa_id and s2.local_id=p_local_id and s2.producto_id in (select x->>'productoId' from jsonb_array_elements(lineas_norm) x);
  return jsonb_build_object('ok',true,'replayed',false,'movimientos',movimientos_json,'saldos',saldos_json,'spatial',spatial_items);
end;
$function$;

create or replace function public.revertir_venta_stock_carrito(
  p_operation_id text,p_venta_operation_id text,p_motivo text default null
) returns jsonb language plpgsql security definer set search_path='public','auth','private','pg_temp' as $function$
declare original_op public.stock_operaciones%rowtype; op public.stock_operaciones%rowtype; rec record; payload_norm jsonb; movimientos_json jsonb; datos_reverso jsonb; spatial jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then raise exception 'reverso_no_autorizado'; end if;
  p_operation_id:=private.pm08_validar_operation_id(p_operation_id); perform private.pm09_bloquear_operation_id_stock(p_operation_id);
  select * into original_op from public.stock_operaciones where operation_id=p_venta_operation_id and tipo='VENTA' for update;
  if not found then raise exception 'venta_stock_no_encontrada'; end if;
  if not private.la_tiene_local(original_op.empresa_id,original_op.local_id) then raise exception 'contexto_no_autorizado'; end if;
  payload_norm:=jsonb_build_object('ventaOperationId',p_venta_operation_id,'motivo',coalesce(p_motivo,''),'modo','CARRITO');
  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then if op.tipo='REVERSO' and op.payload=payload_norm then select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into movimientos_json from public.movimientos_stock m where m.operation_id=p_operation_id; return jsonb_build_object('ok',true,'replayed',true,'movimientos',movimientos_json,'lineasAnuladas',jsonb_array_length(movimientos_json)); end if; raise exception 'operation_id_conflict'; end if;
  if exists(select 1 from public.caja_operaciones where operation_id=p_operation_id)
     or exists(select 1 from public.arqueos_caja where operation_id=p_operation_id)
     or exists(select 1 from public.arqueos_caja_anulaciones where operation_id=p_operation_id) then
    raise exception 'operation_id_conflict';
  end if;
  if exists(select 1 from public.stock_operaciones where tipo='REVERSO' and ref_operation_id=p_venta_operation_id) then raise exception 'venta_stock_ya_revertida'; end if;
  if exists(select 1 from public.devoluciones_venta where venta_operation_id=p_venta_operation_id) then raise exception 'venta_con_devoluciones'; end if;
  for rec in select distinct m.producto_id from public.movimientos_stock m where m.operation_id=p_venta_operation_id and m.tipo='VENTA' order by m.producto_id loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',original_op.empresa_id,original_op.local_id,rec.producto_id),0));
    perform 1 from public.stock_ubicacion s where s.empresa_id=original_op.empresa_id and s.local_id=original_op.local_id and s.producto_id=rec.producto_id for update;
    if not found then raise exception 'stock_no_configurado:%',rec.producto_id; end if;
  end loop;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id) values(p_operation_id,'REVERSO',original_op.empresa_id,original_op.local_id,'__CARRITO__',payload_norm,auth.uid(),p_venta_operation_id);
  for rec in select m.* from public.movimientos_stock m where m.operation_id=p_venta_operation_id and m.tipo='VENTA' order by m.id loop
    if exists(select 1 from public.movimientos_stock where tipo='REVERSO' and movimiento_original_id=rec.id) then raise exception 'venta_stock_ya_revertida'; end if;
    update public.stock_ubicacion set almacen=almacen-rec.delta_almacen,piso=piso-rec.delta_piso,updated_at=now() where empresa_id=rec.empresa_id and local_id=rec.local_id and producto_id=rec.producto_id;
    datos_reverso:=coalesce(rec.datos,'{}'::jsonb)||jsonb_build_object('motivo',coalesce(p_motivo,''),'anulaVentaId',p_venta_operation_id,'ventaId',p_venta_operation_id);
    if rec.datos ? 'ingresoUnitario' and nullif(rec.datos->>'ingresoUnitario','') is not null then datos_reverso:=datos_reverso||jsonb_build_object('ingresoUnitario',-abs((rec.datos->>'ingresoUnitario')::numeric)); end if;
    insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,movimiento_original_id,datos,actor_user_id) values(p_operation_id,'REVERSO',rec.empresa_id,rec.local_id,rec.producto_id,-rec.delta_almacen,-rec.delta_piso,-rec.delta_total,rec.cantidad,rec.id,datos_reverso,auth.uid());
  end loop;
  spatial:=private.pm12_revertir_venta_espacial(p_operation_id,p_venta_operation_id,p_motivo);
  select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into movimientos_json from public.movimientos_stock m where m.operation_id=p_operation_id;
  return jsonb_build_object('ok',true,'replayed',false,'movimientos',movimientos_json,'lineasAnuladas',jsonb_array_length(movimientos_json),'localId',original_op.local_id,'spatial',spatial);
end;
$function$;

revoke all on function public.registrar_venta_stock_carrito(text,text,text,jsonb,jsonb) from public,anon;
revoke all on function public.revertir_venta_stock_carrito(text,text,text) from public,anon;
grant execute on function public.registrar_venta_stock_carrito(text,text,text,jsonb,jsonb) to authenticated;
grant execute on function public.revertir_venta_stock_carrito(text,text,text) to authenticated;

-- ABC consume las mismas RPC base. Se toma el bloqueo de producto antes de
-- bloquear stock_ubicacion para mantener el mismo orden que los traspasos.
create or replace function private.abc_stock_consumir_linea(
  p_linea public.pedido_lineas,p_modalidad text,p_motivo text
) returns void language plpgsql volatile security definer set search_path='' as $$
declare
  v_stock public.stock_ubicacion%rowtype; v_row public.abc_stock_lineas%rowtype; v_found boolean;
  v_op text:='abc.stock.consume.'||p_linea.id::text;
  v_iva numeric:=coalesce((p_linea.snapshot_comercial->>'impuesto_pct')::numeric,case when coalesce(p_linea.base,0)<>0 then (coalesce(p_linea.impuestos,0)/p_linea.base)*100 else 0 end,0);
begin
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

create or replace function private.abc_stock_revertir_linea(
  p_linea public.pedido_lineas,p_motivo text
) returns void language plpgsql volatile security definer set search_path='' as $$
declare
  v_row public.abc_stock_lineas%rowtype; v_original public.stock_operaciones%rowtype; v_stock public.stock_ubicacion%rowtype;
  v_reverse_op text:='abc.stock.revert.'||p_linea.id::text; v_mov public.movimientos_stock%rowtype; v_spatial jsonb;
begin
  select * into v_row from public.abc_stock_lineas where empresa_id=p_linea.empresa_id and local_id=p_linea.local_id and linea_id=p_linea.id for update;
  if not found or v_row.estado<>'CONSUMIDA' or v_row.consume_operation_id is null then return; end if;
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

-- Las devoluciones parciales todavía no tienen asignación espacial por pata.
-- Se bloquean antes de insertar la devolución para no reponer solo en piso.
create or replace function private.pm12_bloquear_devolucion_espacial()
returns trigger language plpgsql security definer set search_path='public','auth','private','pg_temp' as $$
begin
  if exists(select 1 from public.stock_espacio_movimientos where operation_id=NEW.venta_operation_id and tipo='VENTA') then
    raise exception 'devolucion_venta_espacial_no_soportada';
  end if;
  return NEW;
end;
$$;
drop trigger if exists pm12_rechazar_devolucion_espacial on public.devoluciones_venta;
create trigger pm12_rechazar_devolucion_espacial
before insert on public.devoluciones_venta
for each row execute function private.pm12_bloquear_devolucion_espacial();
-- ===== END 20261218210000_espacios_locales_ventas_reversos.sql =====

-- ===== BEGIN 20261218220000_espacios_locales_cierres_diagnostico.sql =====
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
-- ===== END 20261218220000_espacios_locales_cierres_diagnostico.sql =====

-- ===== BEGIN 20261218230000_espacios_locales_pm12_documento_hardening.sql =====
-- Espacios por local · endurecimiento documental de PM12.
-- QA primero. El cierre documental y su cancelación no modifican existencias.

create or replace function public.pm12_cerrar_conteo(p_empresa_id text, p_local_id text, p_conteo jsonb)
returns jsonb
language plpgsql
security definer
set search_path='public','auth','private','pg_temp'
as $$
declare
  v_id text;
  v_responsable_id text;
  v_responsable_nombre text;
  v_cerrado_en timestamptz;
  v_empleado public.empleados%rowtype;
  v_existente public.pm12_conteo_cierres%rowtype;
  v_conteo jsonb;
  v_cierre jsonb;
  v_responsables jsonb;
  v_audit_id text;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) or coalesce(private.la_rol(),'') <> 'Propietario' then
    raise exception 'cierre_no_autorizado';
  end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos'
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false)
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if jsonb_typeof(p_conteo) is distinct from 'object' then raise exception 'conteo_invalido'; end if;
  v_id:=nullif(btrim(p_conteo->>'id'),'');
  if v_id is null or p_conteo->>'empresaId' is distinct from p_empresa_id or p_conteo->>'localId' is distinct from p_local_id
     or coalesce((p_conteo->>'completado')::boolean,false) is not true
     or coalesce(p_conteo->>'estado','') not in ('COMPLETADO','PARCIAL') then
    raise exception 'conteo_invalido';
  end if;
  v_responsable_id:=coalesce(nullif(btrim(p_conteo->'cierre'->>'responsableId'),''),nullif(btrim(p_conteo->'responsables'->>'contadoPorId'),''));
  if v_responsable_id is null then raise exception 'responsable_obligatorio'; end if;
  select * into v_empleado from public.empleados where id=v_responsable_id and empresa_id=p_empresa_id and local_id=p_local_id and estado='activo' for share;
  if not found then raise exception 'responsable_no_valido'; end if;
  v_responsable_nombre:=coalesce(nullif(btrim(p_conteo->'cierre'->>'responsableNombre'),''),v_empleado.nombre);
  if v_responsable_nombre is distinct from v_empleado.nombre then raise exception 'responsable_no_valido'; end if;

  -- Para un replay sin fecha enviada se reutiliza la fecha autoritativa existente.
  select * into v_existente from public.pm12_conteo_cierres
   where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=v_id for update;
  v_cerrado_en:=coalesce(nullif(p_conteo->>'cerradoEn','')::timestamptz, v_existente.cerrado_en, now());
  v_responsables:=coalesce(p_conteo->'responsables','{}'::jsonb)||jsonb_build_object('contadoPorId',v_empleado.id,'contadoPor',v_empleado.nombre);
  v_cierre:=coalesce(p_conteo->'cierre','{}'::jsonb)||jsonb_build_object('actorId',v_empleado.id,'actorNombre',v_empleado.nombre,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en);
  v_conteo:=p_conteo||jsonb_build_object('empresaId',p_empresa_id,'localId',p_local_id,'completado',true,'cerradoEn',v_cerrado_en,'responsables',v_responsables,'cierre',v_cierre);

  if found then
    if v_existente.conteo is distinct from v_conteo then raise exception 'operation_id_conflict'; end if;
    return jsonb_build_object('ok',true,'replayed',true,'conteo',v_existente.conteo,'responsableId',v_existente.responsable_id,'responsableNombre',v_existente.responsable_nombre,'cerradoEn',v_existente.cerrado_en);
  end if;

  insert into public.pm12_conteo_cierres(empresa_id,local_id,conteo_id,conteo,responsable_id,responsable_nombre,actor_user_id,cerrado_en)
  values(p_empresa_id,p_local_id,v_id,v_conteo,v_empleado.id,v_empleado.nombre,auth.uid(),v_cerrado_en);
  v_audit_id:='pm12-cierre-conteo:'||p_empresa_id||':'||p_local_id||':'||v_id;
  insert into public.auditoria_registro(id,fecha,datos,empresa_id,local_id,actor_user_id)
  values(v_audit_id,current_date,jsonb_build_object('accion','Finalizar conteo','conteoId',v_id,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en,'estado',v_conteo->>'estado'),p_empresa_id,p_local_id,auth.uid())
  on conflict(id) do nothing;
  return jsonb_build_object('ok',true,'replayed',false,'conteo',v_conteo,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en);
end;
$$;

create or replace function public.pm12_cancelar_conteo(p_empresa_id text, p_local_id text, p_conteo_id text, p_cancelacion jsonb)
returns jsonb
language plpgsql
security definer
set search_path='public','auth','private','pg_temp'
as $$
declare
  v_existente public.pm12_conteo_cierres%rowtype;
  v_documento jsonb;
  v_motivo text;
  v_responsable text;
  v_cancelado_en timestamptz;
  v_audit_id text;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) or coalesce(private.la_rol(),'') <> 'Propietario' then raise exception 'cancelacion_no_autorizada'; end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos' or nullif(btrim(p_conteo_id),'') is null
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false) or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then raise exception 'contexto_no_autorizado'; end if;
  if jsonb_typeof(p_cancelacion) is distinct from 'object' then raise exception 'cancelacion_incompleta'; end if;
  v_motivo:=nullif(btrim(p_cancelacion->>'motivo'),'');
  v_responsable:=nullif(btrim(p_cancelacion->>'responsable'),'');
  if v_motivo is null or v_responsable is null then raise exception 'cancelacion_incompleta'; end if;
  select * into v_existente from public.pm12_conteo_cierres where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_conteo_id for update;
  if not found then raise exception 'conteo_no_encontrado'; end if;
  v_documento:=v_existente.conteo;
  if coalesce(v_documento->>'estado','')='CANCELADO' then return jsonb_build_object('ok',true,'replayed',true,'cancelado',true,'conteo',v_documento); end if;
  if coalesce((v_documento->>'ajustesAplicados')::boolean,false) or nullif(v_documento->>'ajustesOperationId','') is not null then raise exception 'conteo_ya_aplicado'; end if;
  v_cancelado_en:=now();
  v_documento:=v_documento||jsonb_build_object('estado','CANCELADO','cancelado',true,'canceladoEn',v_cancelado_en,'motivoCancelacion',v_motivo,'responsableCancelacion',v_responsable,'cancelacion',p_cancelacion||jsonb_build_object('actorId',auth.uid(),'canceladoEn',v_cancelado_en));
  update public.pm12_conteo_cierres set conteo=v_documento where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_conteo_id;
  v_audit_id:='pm12-cancelar-conteo:'||p_empresa_id||':'||p_local_id||':'||p_conteo_id;
  insert into public.auditoria_registro(id,fecha,datos,empresa_id,local_id,actor_user_id)
  values(v_audit_id,current_date,jsonb_build_object('accion','Cancelar conteo','conteoId',p_conteo_id,'motivo',v_motivo,'responsable',v_responsable,'canceladoEn',v_cancelado_en),p_empresa_id,p_local_id,auth.uid())
  on conflict(id) do nothing;
  return jsonb_build_object('ok',true,'replayed',false,'cancelado',true,'conteo',v_documento);
end;
$$;

revoke all on function public.pm12_cerrar_conteo(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pm12_cerrar_conteo(text,text,jsonb) to authenticated;
revoke all on function public.pm12_cancelar_conteo(text,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pm12_cancelar_conteo(text,text,text,jsonb) to authenticated;
-- ===== END 20261218230000_espacios_locales_pm12_documento_hardening.sql =====

-- ===== BEGIN 20261218240000_espacios_locales_pm12_documento_coordination.sql =====
-- Espacios por local · coordinación transaccional del documento PM12.
-- QA primero. Cierra la carrera entre aplicar inventario y cancelar el documento.

create or replace function private.pm12_normalizar_intencion_conteo(p_conteo jsonb)
returns jsonb
language sql
immutable
set search_path='pg_catalog','public','pg_temp'
as $$
  with espacios as (
    select coalesce(jsonb_agg(to_jsonb(x) order by x), '[]'::jsonb) as ids
      from (select distinct value::text as x from jsonb_array_elements_text(coalesce(p_conteo->'espaciosIds','[]'::jsonb))) q
  ), items as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'productoId',i->>'productoId',
      'espacioId',i->>'espacioId',
      'conteo',case
        when nullif(btrim(i->>'conteo'),'') is null then null
        when replace(btrim(i->>'conteo'),',','.') ~ '^-?[0-9]+([.][0-9]+)?$' then to_jsonb((replace(btrim(i->>'conteo'),',','.'))::numeric)
        else to_jsonb(i->>'conteo')
      end,
      'cantidadBase',case
        when nullif(btrim(i->>'cantidadBase'),'') is null then null
        when replace(btrim(i->>'cantidadBase'),',','.') ~ '^-?[0-9]+([.][0-9]+)?$' then to_jsonb((replace(btrim(i->>'cantidadBase'),',','.'))::numeric)
        else to_jsonb(i->>'cantidadBase')
      end,
      'revisionBase',i->>'revisionBase'
    ) order by i->>'productoId',i->>'espacioId'), '[]'::jsonb) as filas
      from jsonb_array_elements(coalesce(p_conteo->'items','[]'::jsonb)) i
  )
  select jsonb_build_object(
    'id',p_conteo->>'id',
    'empresaId',p_conteo->>'empresaId',
    'localId',p_conteo->>'localId',
    'completado',coalesce((p_conteo->>'completado')::boolean,false),
    'estado',p_conteo->>'estado',
    'modeloStock',p_conteo->>'modeloStock',
    'espaciosIds',espacios.ids,
    'items',items.filas,
    'cerradoEn',p_conteo->>'cerradoEn',
    'motivoParcial',p_conteo->>'motivoParcial'
  ) from espacios,items;
$$;
revoke all on function private.pm12_normalizar_intencion_conteo(jsonb) from public,anon,authenticated,service_role;

create or replace function private.pm12_bloquear_conteo_documental(
  p_empresa_id text,
  p_local_id text,
  p_conteo_id text
) returns void
language plpgsql security definer
set search_path='pg_catalog','public','auth','private','pg_temp'
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_conteo_id),0));
end;
$$;
revoke all on function private.pm12_bloquear_conteo_documental(text,text,text) from public,anon,authenticated,service_role;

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
  if new.tipo='INVENTARIO_PM12' and new.producto_id='__CONTEO__' then
    v_conteo_id:=nullif(new.payload->'intencion'->>'id','');
    if v_conteo_id is not null then
      v_intencion:=new.payload->'intencion';
      perform private.pm12_bloquear_conteo_documental(new.empresa_id,new.local_id,v_conteo_id);
      select c.conteo into v_documento
        from public.pm12_conteo_cierres c
       where c.empresa_id=new.empresa_id and c.local_id=new.local_id and c.conteo_id=v_conteo_id
       for update;
      if v_documento is null then
        raise exception 'conteo_documento_no_encontrado';
      end if;
      if coalesce(v_documento->>'estado','')='CANCELADO' then
        raise exception 'conteo_cancelado';
      end if;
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

create or replace function public.pm12_cerrar_conteo(p_empresa_id text, p_local_id text, p_conteo jsonb)
returns jsonb
language plpgsql security definer
set search_path='public','auth','private','pg_temp'
as $$
declare
  v_id text;
  v_responsable_id text;
  v_responsable_nombre text;
  v_responsable_coincidencias integer;
  v_cerrado_en timestamptz;
  v_empleado public.empleados%rowtype;
  v_existente public.pm12_conteo_cierres%rowtype;
  v_conteo jsonb;
  v_cierre jsonb;
  v_responsables jsonb;
  v_audit_id text;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) or coalesce(private.la_rol(),'') <> 'Propietario' then raise exception 'cierre_no_autorizado'; end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos' or not coalesce(private.la_tiene_empresa(p_empresa_id),false) or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then raise exception 'contexto_no_autorizado'; end if;
  if jsonb_typeof(p_conteo) is distinct from 'object' then raise exception 'conteo_invalido'; end if;
  v_id:=nullif(btrim(p_conteo->>'id'),'');
  if v_id is null or p_conteo->>'empresaId' is distinct from p_empresa_id or p_conteo->>'localId' is distinct from p_local_id or coalesce((p_conteo->>'completado')::boolean,false) is not true or coalesce(p_conteo->>'estado','') not in ('COMPLETADO','PARCIAL') then raise exception 'conteo_invalido'; end if;
  v_responsable_id:=coalesce(nullif(btrim(p_conteo->'cierre'->>'responsableId'),''),nullif(btrim(p_conteo->'responsables'->>'contadoPorId'),''));
  v_responsable_nombre:=coalesce(nullif(btrim(p_conteo->'cierre'->>'responsableNombre'),''),nullif(btrim(p_conteo->'cierre'->>'actorNombre'),''),nullif(btrim(p_conteo->'responsables'->>'contadoPor'),''));
  if v_responsable_id is null and v_responsable_nombre is null then raise exception 'responsable_obligatorio'; end if;
  if v_responsable_id is null then
    select count(*) into v_responsable_coincidencias
      from public.empleados
     where empresa_id=p_empresa_id and local_id=p_local_id and estado='activo'
       and lower(btrim(nombre))=lower(btrim(v_responsable_nombre));
    if v_responsable_coincidencias <> 1 then raise exception 'responsable_no_valido'; end if;
    select id into v_responsable_id
      from public.empleados
     where empresa_id=p_empresa_id and local_id=p_local_id and estado='activo'
       and lower(btrim(nombre))=lower(btrim(v_responsable_nombre));
  end if;
  select * into v_empleado from public.empleados where id=v_responsable_id and empresa_id=p_empresa_id and local_id=p_local_id and estado='activo' for share;
  if not found then raise exception 'responsable_no_valido'; end if;
  v_responsable_nombre:=coalesce(v_responsable_nombre,v_empleado.nombre);
  if v_responsable_nombre is distinct from v_empleado.nombre then raise exception 'responsable_no_valido'; end if;

  perform private.pm12_bloquear_conteo_documental(p_empresa_id,p_local_id,v_id);
  select * into v_existente from public.pm12_conteo_cierres where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=v_id for update;
  v_cerrado_en:=coalesce(nullif(p_conteo->>'cerradoEn','')::timestamptz,v_existente.cerrado_en,now());
  v_responsables:=coalesce(p_conteo->'responsables','{}'::jsonb)||jsonb_build_object('contadoPorId',v_empleado.id,'contadoPor',v_empleado.nombre);
  v_cierre:=coalesce(p_conteo->'cierre','{}'::jsonb)||jsonb_build_object('actorId',v_empleado.id,'actorNombre',v_empleado.nombre,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en);
  v_conteo:=p_conteo||jsonb_build_object('empresaId',p_empresa_id,'localId',p_local_id,'completado',true,'cerradoEn',v_cerrado_en,'responsables',v_responsables,'cierre',v_cierre);
  if found then
    if v_existente.conteo is distinct from v_conteo then raise exception 'operation_id_conflict'; end if;
    return jsonb_build_object('ok',true,'replayed',true,'conteo',v_existente.conteo,'responsableId',v_existente.responsable_id,'responsableNombre',v_existente.responsable_nombre,'cerradoEn',v_existente.cerrado_en);
  end if;
  insert into public.pm12_conteo_cierres(empresa_id,local_id,conteo_id,conteo,responsable_id,responsable_nombre,actor_user_id,cerrado_en)
  values(p_empresa_id,p_local_id,v_id,v_conteo,v_empleado.id,v_empleado.nombre,auth.uid(),v_cerrado_en);
  v_audit_id:='pm12-cierre-conteo:'||p_empresa_id||':'||p_local_id||':'||v_id;
  insert into public.auditoria_registro(id,fecha,datos,empresa_id,local_id,actor_user_id)
  values(v_audit_id,current_date,jsonb_build_object('accion','Finalizar conteo','conteoId',v_id,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en,'estado',v_conteo->>'estado'),p_empresa_id,p_local_id,auth.uid()) on conflict(id) do nothing;
  return jsonb_build_object('ok',true,'replayed',false,'conteo',v_conteo,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en);
end;
$$;
revoke all on function public.pm12_cerrar_conteo(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pm12_cerrar_conteo(text,text,jsonb) to authenticated;

create or replace function public.pm12_cancelar_conteo(p_empresa_id text, p_local_id text, p_conteo_id text, p_cancelacion jsonb)
returns jsonb
language plpgsql security definer
set search_path='public','auth','private','pg_temp'
as $$
declare
  v_existente public.pm12_conteo_cierres%rowtype;
  v_documento jsonb;
  v_motivo text;
  v_responsable text;
  v_cancelado_en timestamptz;
  v_audit_id text;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) or coalesce(private.la_rol(),'') <> 'Propietario' then raise exception 'cancelacion_no_autorizada'; end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos' or nullif(btrim(p_conteo_id),'') is null or not coalesce(private.la_tiene_empresa(p_empresa_id),false) or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then raise exception 'contexto_no_autorizado'; end if;
  if jsonb_typeof(p_cancelacion) is distinct from 'object' then raise exception 'cancelacion_incompleta'; end if;
  v_motivo:=nullif(btrim(p_cancelacion->>'motivo'),'');
  v_responsable:=nullif(btrim(p_cancelacion->>'responsable'),'');
  if v_motivo is null or v_responsable is null then raise exception 'cancelacion_incompleta'; end if;

  perform private.pm12_bloquear_conteo_documental(p_empresa_id,p_local_id,p_conteo_id);
  select * into v_existente from public.pm12_conteo_cierres where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_conteo_id for update;
  if not found then raise exception 'conteo_no_encontrado'; end if;
  v_documento:=v_existente.conteo;
  if coalesce(v_documento->>'estado','')='CANCELADO' then
    if v_documento->'cancelacion'->>'motivo' is distinct from v_motivo or v_documento->'cancelacion'->>'responsable' is distinct from v_responsable then raise exception 'operation_id_conflict'; end if;
    return jsonb_build_object('ok',true,'replayed',true,'cancelado',true,'conteo',v_documento);
  end if;
  if coalesce((v_documento->>'ajustesAplicados')::boolean,false) or nullif(v_documento->>'ajustesOperationId','') is not null
     or exists (select 1 from public.stock_operaciones o where o.empresa_id=p_empresa_id and o.local_id=p_local_id and o.tipo='INVENTARIO_PM12' and o.producto_id='__CONTEO__' and o.payload->'intencion'->>'id'=p_conteo_id) then
    raise exception 'conteo_ya_aplicado';
  end if;
  v_cancelado_en:=now();
  v_documento:=v_documento||jsonb_build_object('estado','CANCELADO','cancelado',true,'canceladoEn',v_cancelado_en,'motivoCancelacion',v_motivo,'responsableCancelacion',v_responsable,'cancelacion',p_cancelacion||jsonb_build_object('actorId',auth.uid(),'canceladoEn',v_cancelado_en));
  update public.pm12_conteo_cierres set conteo=v_documento,updated_at=v_cancelado_en where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_conteo_id;
  v_audit_id:='pm12-cancelar-conteo:'||p_empresa_id||':'||p_local_id||':'||p_conteo_id;
  insert into public.auditoria_registro(id,fecha,datos,empresa_id,local_id,actor_user_id)
  values(v_audit_id,current_date,jsonb_build_object('accion','Cancelar conteo','conteoId',p_conteo_id,'motivo',v_motivo,'responsable',v_responsable,'canceladoEn',v_cancelado_en),p_empresa_id,p_local_id,auth.uid()) on conflict(id) do nothing;
  return jsonb_build_object('ok',true,'replayed',false,'cancelado',true,'conteo',v_documento);
end;
$$;
revoke all on function public.pm12_cancelar_conteo(text,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pm12_cancelar_conteo(text,text,text,jsonb) to authenticated;
-- ===== END 20261218240000_espacios_locales_pm12_documento_coordination.sql =====

-- ===== BEGIN 20261218250000_espacios_locales_pm12_p0_incremental.sql =====
-- Espacios por local · actualización incremental de los P0 de PM12.
-- QA primero. Reinstala las funciones ya aplicadas sin modificar datos.
-- No aplicar a ningún entorno hasta completar la revisión y autorización.

create or replace function private.pm12_normalizar_intencion_conteo(p_conteo jsonb)
returns jsonb
language sql
immutable
set search_path='pg_catalog','public','pg_temp'
as $$
  with espacios as (
    select coalesce(jsonb_agg(to_jsonb(x) order by x), '[]'::jsonb) as ids
      from (select distinct value::text as x from jsonb_array_elements_text(coalesce(p_conteo->'espaciosIds','[]'::jsonb))) q
  ), items as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'productoId',i->>'productoId',
      'espacioId',i->>'espacioId',
      'conteo',case
        when nullif(btrim(i->>'conteo'),'') is null then null
        when replace(btrim(i->>'conteo'),',','.') ~ '^-?[0-9]+([.][0-9]+)?$' then to_jsonb((replace(btrim(i->>'conteo'),',','.'))::numeric)
        else to_jsonb(i->>'conteo')
      end,
      'cantidadBase',case
        when nullif(btrim(i->>'cantidadBase'),'') is null then null
        when replace(btrim(i->>'cantidadBase'),',','.') ~ '^-?[0-9]+([.][0-9]+)?$' then to_jsonb((replace(btrim(i->>'cantidadBase'),',','.'))::numeric)
        else to_jsonb(i->>'cantidadBase')
      end,
      'revisionBase',i->>'revisionBase'
    ) order by i->>'productoId',i->>'espacioId'), '[]'::jsonb) as filas
      from jsonb_array_elements(coalesce(p_conteo->'items','[]'::jsonb)) i
  )
  select jsonb_build_object(
    'id',p_conteo->>'id',
    'empresaId',p_conteo->>'empresaId',
    'localId',p_conteo->>'localId',
    'completado',coalesce((p_conteo->>'completado')::boolean,false),
    'estado',p_conteo->>'estado',
    'modeloStock',p_conteo->>'modeloStock',
    'espaciosIds',espacios.ids,
    'items',items.filas,
    'cerradoEn',p_conteo->>'cerradoEn',
    'motivoParcial',p_conteo->>'motivoParcial'
  ) from espacios,items;
$$;
revoke all on function private.pm12_normalizar_intencion_conteo(jsonb) from public,anon,authenticated,service_role;

create or replace function private.pm12_bloquear_conteo_documental(
  p_empresa_id text,
  p_local_id text,
  p_conteo_id text
) returns void
language plpgsql security definer
set search_path='pg_catalog','public','auth','private','pg_temp'
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_conteo_id),0));
end;
$$;
revoke all on function private.pm12_bloquear_conteo_documental(text,text,text) from public,anon,authenticated,service_role;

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
  if new.tipo='INVENTARIO_PM12' and new.producto_id='__CONTEO__' then
    v_conteo_id:=nullif(new.payload->'intencion'->>'id','');
    if v_conteo_id is not null then
      v_intencion:=new.payload->'intencion';
      perform private.pm12_bloquear_conteo_documental(new.empresa_id,new.local_id,v_conteo_id);
      select c.conteo into v_documento
        from public.pm12_conteo_cierres c
       where c.empresa_id=new.empresa_id and c.local_id=new.local_id and c.conteo_id=v_conteo_id
       for update;
      if v_documento is null then
        raise exception 'conteo_documento_no_encontrado';
      end if;
      if coalesce(v_documento->>'estado','')='CANCELADO' then
        raise exception 'conteo_cancelado';
      end if;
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

create or replace function public.pm12_cancelar_conteo_stock_espacios(
  p_empresa_id text,
  p_local_id text,
  p_conteo jsonb,
  p_cancelacion jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  original public.stock_operaciones%rowtype;
  previous public.stock_operaciones%rowtype;
  legacy public.movimientos_stock%rowtype;
  spatial public.stock_espacio_movimientos%rowtype;
  saldo public.stock_espacio_saldo%rowtype;
  ubicacion public.stock_ubicacion%rowtype;
  result jsonb;
  document jsonb;
  reversos jsonb := '[]'::jsonb;
  v_conteo_id text;
  v_corte text;
  v_original_id text;
  v_cancel_id text;
  v_documento_conteo_id text;
  v_reverse_legacy_id bigint;
  v_total numeric;
  v_producto_id text;
begin
  if auth.uid() is null or not coalesce(private.pm07_puede_gestionar_stock(),false) then
    raise exception 'cancelacion_no_autorizada';
  end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos'
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false)
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if jsonb_typeof(p_conteo) is distinct from 'object'
     or nullif(p_conteo->>'id','') is null
     or p_conteo->>'empresaId' is distinct from p_empresa_id
     or p_conteo->>'localId' is distinct from p_local_id
     or jsonb_typeof(p_cancelacion) is distinct from 'object'
     or nullif(btrim(p_cancelacion->>'motivo'),'') is null
     or nullif(btrim(p_cancelacion->>'responsable'),'') is null then
    raise exception 'cancelacion_incompleta';
  end if;

  v_conteo_id := p_conteo->>'id';
  v_corte := coalesce(nullif(p_conteo->>'cerradoEn',''),nullif(p_conteo->>'iniciadoEn',''),nullif(p_conteo->>'fecha',''),'sin-corte');
  v_original_id := coalesce(
    nullif(p_conteo->>'ajustesOperationId',''),
    'pm12-ajuste-conteo:'||v_conteo_id||':'||v_corte
  );
  v_cancel_id := 'pm12-cancelar-conteo:'||v_conteo_id||':'||v_corte;
  if p_cancelacion->>'operationId' is distinct from v_cancel_id then
    raise exception 'operation_id_conflict';
  end if;

  perform private.pm08_bloquear_operation_id('pm12-conteo:'||p_empresa_id||':'||p_local_id||':'||v_conteo_id);
  perform private.pm09_bloquear_operation_id_stock(v_cancel_id);

  select * into previous from public.stock_operaciones where operation_id=v_cancel_id;
  if found then
    if previous.tipo <> 'REVERSO' or previous.empresa_id <> p_empresa_id
       or previous.local_id <> p_local_id
       or previous.ref_operation_id <> v_original_id
       or previous.payload->'resultado' is null then
      raise exception 'operation_id_conflict';
    end if;
    return previous.payload->'resultado'||jsonb_build_object('replayed',true);
  end if;

  select * into original
    from public.stock_operaciones
   where operation_id=v_original_id
     and tipo='INVENTARIO_PM12'
     and empresa_id=p_empresa_id
     and local_id=p_local_id
   for update;
  if not found then raise exception 'conteo_espacial_no_procesado'; end if;
  v_documento_conteo_id:=nullif(original.payload->'intencion'->>'id','');
  if v_documento_conteo_id is null or v_documento_conteo_id is distinct from v_conteo_id then
    raise exception 'conteo_documento_conflicto';
  end if;
  if original.payload->'resultado' is null then raise exception 'conteo_espacial_incompleto'; end if;
  if original.payload->'resultado'->'conteo'->>'estado'='CANCELADO' then
    raise exception 'conteo_cancelado';
  end if;
  if not exists (select 1 from public.stock_espacio_operacion_detalle d where d.operation_id=v_original_id) then
    raise exception 'detalle_espacial_no_encontrado';
  end if;
  select c.conteo into document
    from public.pm12_conteo_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.conteo_id=v_documento_conteo_id
   for update;
  if document is null then raise exception 'conteo_documento_no_encontrado'; end if;
  if coalesce(document->>'estado','')='CANCELADO' then raise exception 'conteo_cancelado'; end if;

  for v_producto_id in
    select distinct m.producto_id
      from public.movimientos_stock m
     where m.operation_id=v_original_id
     order by m.producto_id
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,v_producto_id),0));
  end loop;

  for v_producto_id in
    select distinct x.producto_id
      from public.movimientos_stock x
     where x.operation_id=v_original_id
     order by x.producto_id
  loop
    select * into ubicacion
      from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id
     for update;
    if not found or not ubicacion.local_operable then raise exception 'stock_no_operable'; end if;
    select coalesce(sum(m.delta_almacen),0)+coalesce(sum(m.delta_piso),0)
      into v_total
      from public.movimientos_stock m
     where m.operation_id=v_original_id and m.producto_id=v_producto_id;
    if ubicacion.almacen < (select coalesce(sum(m.delta_almacen),0) from public.movimientos_stock m where m.operation_id=v_original_id and m.producto_id=v_producto_id)
       or ubicacion.piso < (select coalesce(sum(m.delta_piso),0) from public.movimientos_stock m where m.operation_id=v_original_id and m.producto_id=v_producto_id) then
      raise exception 'reverso_sin_cobertura';
    end if;
  end loop;

  for spatial in
    select * from public.stock_espacio_movimientos
     where operation_id=v_original_id
     order by empresa_id,local_id,producto_id,espacio_id,id
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s:%s',spatial.empresa_id,spatial.local_id,spatial.producto_id,spatial.espacio_id),0));
    select * into saldo from public.stock_espacio_saldo
     where empresa_id=spatial.empresa_id and local_id=spatial.local_id
       and espacio_id=spatial.espacio_id and producto_id=spatial.producto_id
     for update;
    if not found or saldo.cantidad < spatial.delta_cantidad then
      raise exception 'reverso_sin_cobertura';
    end if;
    if exists (select 1 from public.stock_espacio_movimientos where tipo='REVERSO' and movimiento_original_id=spatial.id) then
      raise exception 'movimiento_ya_revertido';
    end if;
  end loop;

  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id
  ) values (
    v_cancel_id,'REVERSO',p_empresa_id,p_local_id,'__CONTEO__',
    jsonb_build_object('conteoId',v_conteo_id,'originalOperationId',v_original_id,'cancelacion',p_cancelacion),
    auth.uid(),v_original_id
  );
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  ) values (
    v_cancel_id,
    jsonb_build_object('conteoId',v_conteo_id,'originalOperationId',v_original_id,'cancelacion',p_cancelacion),
    jsonb_build_object('modelo','ESPACIOS','originalOperationId',v_original_id)
  );

  for legacy in
    select * from public.movimientos_stock
     where operation_id=v_original_id
     order by producto_id,id
  loop
    update public.stock_ubicacion
       set almacen=almacen-legacy.delta_almacen,
           piso=piso-legacy.delta_piso,
           updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=legacy.producto_id;
    insert into public.movimientos_stock(
      operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,
      cantidad,movimiento_original_id,datos,actor_user_id
    ) values (
      v_cancel_id,'REVERSO',p_empresa_id,p_local_id,legacy.producto_id,
      -legacy.delta_almacen,-legacy.delta_piso,-legacy.delta_total,legacy.cantidad,legacy.id,
      legacy.datos||jsonb_build_object('operationId',v_cancel_id,'origen','cancelarConteoEspacial','motivo',p_cancelacion->>'motivo'),auth.uid()
    ) returning id into v_reverse_legacy_id;
    reversos := reversos||jsonb_build_array(jsonb_build_object(
      'tipo','LEGACY','movimientoOriginalId',legacy.id,'movimientoReversoId',v_reverse_legacy_id,
      'productoId',legacy.producto_id,'cantidad',legacy.cantidad
    ));
  end loop;

  for spatial in
    select * from public.stock_espacio_movimientos
     where operation_id=v_original_id
     order by empresa_id,local_id,producto_id,espacio_id,id
  loop
    perform private.stock_espacio_aplicar_delta(
      spatial.empresa_id,spatial.local_id,spatial.espacio_id,spatial.producto_id,-spatial.delta_cantidad
    );
    select id into v_reverse_legacy_id
      from public.movimientos_stock
     where operation_id=v_cancel_id and producto_id=spatial.producto_id
     order by id desc limit 1;
    insert into public.stock_espacio_movimientos(
      operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,
      delta_cantidad,cantidad,movimiento_stock_id,movimiento_original_id,datos,actor_user_id
    ) values (
      v_cancel_id,'reversa:'||spatial.linea_id,'REVERSO',spatial.empresa_id,spatial.local_id,
      spatial.producto_id,spatial.espacio_id,-spatial.delta_cantidad,spatial.cantidad,
      v_reverse_legacy_id,spatial.id,
      spatial.datos||jsonb_build_object('operationId',v_cancel_id,'origen','cancelarConteoEspacial','motivo',p_cancelacion->>'motivo'),auth.uid()
    );
    reversos := reversos||jsonb_build_array(jsonb_build_object(
      'tipo','ESPACIAL','movimientoOriginalId',spatial.id,'productoId',spatial.producto_id,
      'espacioId',spatial.espacio_id,'cantidad',spatial.cantidad
    ));
  end loop;

  document := document||jsonb_build_object(
    'estado','CANCELADO','cancelado',true,'canceladoEn',now(),
    'motivoCancelacion',p_cancelacion->>'motivo','responsableCancelacion',p_cancelacion->>'responsable',
    'cancelacionOperationId',v_cancel_id,'reversosCancelacion',reversos,
    'cancelacion',p_cancelacion||jsonb_build_object('actorId',auth.uid())
  );
  result := jsonb_build_object('ok',true,'replayed',false,'cancelado',true,'operationId',v_cancel_id,
    'originalOperationId',v_original_id,'revertidos',jsonb_array_length(reversos),'reversos',reversos,
    'conteo',document);
  update public.stock_operaciones
     set payload=payload||jsonb_build_object('resultado',result)
   where operation_id=v_cancel_id;
  update public.stock_operaciones
     set payload=jsonb_set(payload,'{resultado}',coalesce(payload->'resultado','{}'::jsonb)||jsonb_build_object('conteo',document))
   where operation_id=v_original_id;
  update public.pm12_conteo_cierres
     set conteo=document,updated_at=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=v_documento_conteo_id;
  if not found then raise exception 'conteo_documento_no_encontrado'; end if;
  update public.stock_espacio_operacion_detalle
     set resultado_confirmado=result,updated_at=now()
   where operation_id=v_cancel_id;
  update public.stock_espacio_operacion_detalle
     set resultado_confirmado=resultado_confirmado||jsonb_build_object('cancelado',true,'cancelacionOperationId',v_cancel_id),updated_at=now()
   where operation_id=v_original_id;
  return result;
end;
$$;

revoke all on function public.pm12_cancelar_conteo_stock_espacios(text,text,jsonb,jsonb) from public, anon;
grant execute on function public.pm12_cancelar_conteo_stock_espacios(text,text,jsonb,jsonb) to authenticated;

-- Reinstala la confirmación espacial con sus bloqueos y proyección documental.
create or replace function public.pm12_confirmar_ajuste_stock_espacios(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_intencion jsonb,
  p_bases jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  op public.stock_operaciones%rowtype;
  saldo public.stock_espacio_saldo%rowtype;
  ubicacion public.stock_ubicacion%rowtype;
  base jsonb;
  intent jsonb;
  plan jsonb := '[]'::jsonb;
  records jsonb := '[]'::jsonb;
  result jsonb;
  v_operation_id text;
  v_espacio_id text;
  v_producto_id text;
  v_cubeta text;
  v_cubetas integer;
  v_conteo numeric;
  v_delta numeric;
  v_delta_almacen numeric;
  v_delta_piso numeric;
  v_ajustados integer := 0;
  v_legacy_id bigint;
  v_revision text;
begin
  if auth.uid() is null or not coalesce(private.pm07_puede_gestionar_stock(),false) then
    raise exception 'ajuste_no_autorizado';
  end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos'
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false)
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if not exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacio_no_activo';
  end if;
  if jsonb_typeof(p_intencion) is distinct from 'object'
     or nullif(p_intencion->>'id','') is null
     or nullif(p_intencion->>'cerradoEn','') is null
     or p_intencion->>'empresaId' is distinct from p_empresa_id
     or p_intencion->>'localId' is distinct from p_local_id
     or coalesce(p_intencion->>'modeloStock','') <> 'ESPACIOS'
     or coalesce(p_intencion->>'estado','') not in ('PARCIAL','COMPLETADO')
     or jsonb_typeof(p_intencion->'espaciosIds') is distinct from 'array'
     or jsonb_array_length(p_intencion->'espaciosIds') = 0 then
    raise exception 'conteo_espacial_no_ajustable';
  end if;
  if p_intencion->>'estado'='PARCIAL' and nullif(btrim(p_intencion->>'motivoParcial'),'') is null then
    raise exception 'motivo_parcial_obligatorio';
  end if;
  if jsonb_typeof(p_bases) is distinct from 'array' or jsonb_array_length(p_bases)=0 then
    raise exception 'bases_espaciales_invalidas';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_bases) b
     where not exists (
       select 1 from jsonb_array_elements_text(p_intencion->'espaciosIds') s
        where s = b->>'espacioId'
     )
  ) then
    raise exception 'espacio_fuera_de_intencion';
  end if;

  v_operation_id := 'pm12-ajuste-conteo:'||(p_intencion->>'id')||':'||(p_intencion->>'cerradoEn');
  if p_operation_id is distinct from v_operation_id then
    raise exception 'operation_id_conflict';
  end if;
  perform private.pm08_bloquear_operation_id('pm12-conteo:'||p_empresa_id||':'||p_local_id||':'||(p_intencion->>'id'));
  perform private.pm09_bloquear_operation_id_stock(p_operation_id);
  intent := p_intencion - 'ajustesAplicados' - 'ajustesAplicadosEn' - 'ajustesOperationId';

  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo <> 'INVENTARIO_PM12' or op.empresa_id <> p_empresa_id or op.local_id <> p_local_id
       or op.payload->'intencion' is distinct from intent then
      raise exception 'operation_id_conflict';
    end if;
    if op.payload->'resultado' is null then raise exception 'replay_parcial_inconsistente'; end if;
    return op.payload->'resultado'||jsonb_build_object('replayed',true);
  end if;
  if exists (
    select 1 from public.stock_operaciones
     where tipo='INVENTARIO_PM12' and empresa_id=p_empresa_id and local_id=p_local_id
       and payload->'intencion'->>'id'=intent->>'id'
  ) then raise exception 'conteo_ya_procesado'; end if;

  if (select count(*) from jsonb_array_elements(p_bases) b where nullif(b->>'productoId','') is null or nullif(b->>'espacioId','') is null) > 0 then
    raise exception 'base_espacial_incompleta';
  end if;
  if (select count(*) <> count(distinct (b->>'productoId')||':'||(b->>'espacioId')) from jsonb_array_elements(p_bases) b) then
    raise exception 'identidad_espacial_duplicada';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_bases) b
     where not exists (
       select 1 from jsonb_array_elements(coalesce(p_intencion->'items','[]'::jsonb)) i
        where i->>'productoId'=b->>'productoId'
          and i->>'espacioId'=b->>'espacioId'
          and private.pm12_normalizar_intencion_conteo(jsonb_build_object('items',jsonb_build_array(i)))->'items'
              = private.pm12_normalizar_intencion_conteo(jsonb_build_object('items',jsonb_build_array(b)))->'items'
     )
  ) then raise exception 'base_fuera_del_conteo'; end if;
  if exists (
    select 1
      from jsonb_array_elements(coalesce(p_intencion->'items','[]'::jsonb)) i
     where nullif(btrim(i->>'conteo'),'') is not null
       and replace(btrim(i->>'conteo'),',','.') !~ '^-?[0-9]+([.][0-9]+)?$'
  ) then
    raise exception 'cantidad_contada_invalida';
  end if;
  if private.pm12_normalizar_intencion_conteo(jsonb_build_object(
       'items',coalesce((
         select jsonb_agg(i order by i->>'productoId',i->>'espacioId')
           from jsonb_array_elements(coalesce(p_intencion->'items','[]'::jsonb)) i
          where nullif(btrim(i->>'conteo'),'') is not null
       ),'[]'::jsonb)
     ))->'items'
     is distinct from
     private.pm12_normalizar_intencion_conteo(jsonb_build_object('items',p_bases))->'items' then
    raise exception 'cobertura_invalida';
  end if;

  for v_producto_id in
    select distinct x->>'productoId' from jsonb_array_elements(p_bases) x order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,v_producto_id),0));
  end loop;

  for base in select value from jsonb_array_elements(p_bases) order by value->>'productoId', value->>'espacioId' loop
    v_producto_id := base->>'productoId';
    v_espacio_id := base->>'espacioId';
    if not exists (
      select 1 from public.local_espacios e
       where e.empresa_id=p_empresa_id and e.local_id=p_local_id and e.id=v_espacio_id and e.activo
    ) then raise exception 'espacio_no_disponible'; end if;
    if not exists (
      select 1 from public.stock_producto_espacios pe
       where pe.empresa_id=p_empresa_id and pe.local_id=p_local_id
         and pe.producto_id=v_producto_id and pe.espacio_id=v_espacio_id and pe.activo
    ) then raise exception 'producto_espacio_no_configurado'; end if;
    select count(*), max(c.cubeta) into v_cubetas,v_cubeta
      from public.stock_espacio_cubeta_compatibilidad c
     where c.empresa_id=p_empresa_id and c.local_id=p_local_id
       and c.espacio_id=v_espacio_id and c.activo and c.cubeta in ('ALMACEN','VENTA');
    if v_cubetas <> 1 then raise exception 'espacio_proyeccion_ambigua'; end if;
    select * into saldo from public.stock_espacio_saldo
     where empresa_id=p_empresa_id and local_id=p_local_id
       and espacio_id=v_espacio_id and producto_id=v_producto_id
     for update;
    if not found then raise exception 'stock_espacio_no_configurado'; end if;
    if jsonb_typeof(base->'conteo') is distinct from 'number' or (base->>'conteo')::numeric < 0 then
      raise exception 'cantidad_contada_invalida';
    end if;
    if (base->>'conteo')::numeric > 0 then
      perform private.pm07_validar_cantidad((base->>'conteo')::numeric,saldo.fraccionable,saldo.precision_cantidad);
    end if;
    if jsonb_typeof(base->'cantidadBase') is distinct from 'number'
       or (base->>'cantidadBase')::numeric is distinct from saldo.cantidad then
      raise exception 'stock_base_obsoleto';
    end if;
    v_revision := nullif(base->>'revisionBase','');
    if v_revision is null then raise exception 'stock_revision_obligatoria'; end if;
    begin
      if saldo.updated_at is distinct from v_revision::timestamptz then raise exception 'stock_revision_obsoleta'; end if;
    exception when invalid_datetime_format then raise exception 'stock_revision_invalida'; end;
    v_conteo := (base->>'conteo')::numeric;
    v_delta := v_conteo - saldo.cantidad;
    if v_delta <> 0 then
      v_delta_almacen := case when v_cubeta='ALMACEN' then v_delta else 0 end;
      v_delta_piso := case when v_cubeta='VENTA' then v_delta else 0 end;
      plan := plan || jsonb_build_object(
        'productoId',v_producto_id,'espacioId',v_espacio_id,'cantidadBase',saldo.cantidad,
        'conteo',v_conteo,'delta',v_delta,'deltaAlmacen',v_delta_almacen,'deltaPiso',v_delta_piso,
        'cubeta',v_cubeta,'movimientoId',v_operation_id||':producto:'||v_producto_id||':espacio:'||v_espacio_id
      );
    end if;
  end loop;

  for v_producto_id in
    select distinct x->>'productoId' from jsonb_array_elements(plan) x order by 1
  loop
    select * into ubicacion from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id for update;
    if not found or not ubicacion.local_operable then raise exception 'stock_no_operable'; end if;
    select coalesce(sum((x->>'deltaAlmacen')::numeric),0),coalesce(sum((x->>'deltaPiso')::numeric),0)
      into v_delta_almacen,v_delta_piso
      from jsonb_array_elements(plan) x where x->>'productoId'=v_producto_id;
    if ubicacion.almacen+v_delta_almacen < 0 or ubicacion.piso+v_delta_piso < 0 then
      raise exception 'stock_insuficiente_proyeccion';
    end if;
  end loop;

  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
  values(p_operation_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,'__CONTEO__',
    jsonb_build_object('intencion',intent,'plan',plan),auth.uid());
  insert into public.stock_espacio_operacion_detalle(operation_id,solicitud_normalizada,asignacion_confirmada)
  values(p_operation_id,intent,jsonb_build_object('modelo','ESPACIOS','lineas',plan));

  for v_producto_id in
    select distinct x->>'productoId' from jsonb_array_elements(plan) x order by 1
  loop
    select coalesce(sum((x->>'deltaAlmacen')::numeric),0),coalesce(sum((x->>'deltaPiso')::numeric),0)
      into v_delta_almacen,v_delta_piso
      from jsonb_array_elements(plan) x where x->>'productoId'=v_producto_id;
    if v_delta_almacen <> 0 or v_delta_piso <> 0 then
      update public.stock_ubicacion set almacen=almacen+v_delta_almacen,piso=piso+v_delta_piso,updated_at=now()
       where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id;
      insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
      values(p_operation_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,v_producto_id,v_delta_almacen,v_delta_piso,v_delta_almacen+v_delta_piso,abs(v_delta_almacen)+abs(v_delta_piso),jsonb_build_object('plan',plan),auth.uid())
      returning id into v_legacy_id;
      for base in select value from jsonb_array_elements(plan) x where x->>'productoId'=v_producto_id order by x->>'espacioId' loop
        v_delta := (base->>'delta')::numeric;
        perform private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,base->>'espacioId',v_producto_id,v_delta);
        insert into public.stock_espacio_movimientos(operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id)
        values(p_operation_id,base->>'movimientoId','INVENTARIO_PM12',p_empresa_id,p_local_id,v_producto_id,base->>'espacioId',v_delta,abs(v_delta),v_legacy_id,base,auth.uid());
        records := records || jsonb_build_array(base||jsonb_build_object('movimientoStockId',v_legacy_id));
      end loop;
    end if;
  end loop;
  select count(distinct (x->>'productoId')) into v_ajustados from jsonb_array_elements(plan) x;
  result := jsonb_build_object('ok',true,'replayed',false,'operationId',p_operation_id,
    'ajustados',coalesce(v_ajustados,0),'movimientos',records,'lineasAjustadas',jsonb_array_length(plan),
    'traspasados','[]'::jsonb,
    'conteo',intent||jsonb_build_object('ajustesAplicados',true,'ajustesAplicadosEn',now(),
      'ajustesOperationId',p_operation_id,'ajustesCantidad',coalesce(v_ajustados,0),
      'ajustesEmpresaId',p_empresa_id,'ajustesLocalId',p_local_id));
  update public.stock_operaciones set payload=payload||jsonb_build_object('resultado',result) where operation_id=p_operation_id;
  update public.stock_espacio_operacion_detalle set resultado_confirmado=result,updated_at=now() where operation_id=p_operation_id;
  update public.pm12_conteo_cierres set conteo=result->'conteo',updated_at=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_intencion->>'id'
     and coalesce(conteo->>'estado','')<>'CANCELADO';
  return result;
end;
$$;
revoke all on function public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb) from public, anon;
grant execute on function public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb) to authenticated;

-- Reinstala la reversión genérica conservadora; las operaciones con proyección
-- heredada deben pasar por la ruta coordinada de PM12.
create or replace function public.revertir_operacion_stock_espacio(
  p_operation_id text,
  p_original_operation_id text,
  p_datos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  original public.stock_espacio_movimientos;
  reverse_row public.stock_espacio_movimientos;
  first_original public.stock_espacio_movimientos;
  v_count integer;
  v_existing integer;
  v_saldo public.stock_espacio_saldo;
  v_datos jsonb := coalesce(p_datos,'{}'::jsonb);
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then
    raise exception 'reverso_no_autorizado';
  end if;
  if p_operation_id is null or p_original_operation_id is null
     or p_operation_id = p_original_operation_id then
    raise exception 'operation_id_invalido';
  end if;
  select count(*) into v_count from public.stock_espacio_movimientos
   where operation_id=p_original_operation_id;
  if v_count=0 then raise exception 'movimiento_no_encontrado'; end if;
  select * into first_original from public.stock_espacio_movimientos
   where operation_id=p_original_operation_id order by id limit 1;
  if not coalesce(private.la_tiene_empresa(first_original.empresa_id),false)
     or not coalesce(private.la_tiene_local(first_original.empresa_id,first_original.local_id),false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if exists (
    select 1
      from public.movimientos_stock m
      join public.stock_operaciones o on o.operation_id=m.operation_id
     where m.operation_id=p_original_operation_id
       and o.empresa_id=first_original.empresa_id
       and o.local_id=first_original.local_id
  ) then
    raise exception 'reverso_requiere_ruta_coordinada';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',first_original.empresa_id,first_original.local_id,first_original.producto_id),0));
  select count(*) into v_existing from public.stock_espacio_movimientos
   where operation_id=p_operation_id and tipo='REVERSO';
  if v_existing > 0 then
    if not exists (
      select 1
        from public.stock_operaciones o
       where o.operation_id=p_operation_id
         and o.tipo='REVERSO'
         and o.empresa_id=first_original.empresa_id
         and o.local_id=first_original.local_id
         and o.producto_id=first_original.producto_id
         and o.ref_operation_id=p_original_operation_id
         and o.payload->>'original_operation_id'=p_original_operation_id
         and o.payload->'datos' is not distinct from
             jsonb_build_object('original_operation_id',p_original_operation_id,'datos',v_datos)->'datos'
    ) then
      raise exception 'operation_id_conflict';
    end if;
    if v_existing=v_count then
      return jsonb_build_object('ok',true,'replayed',true,'movimientos',(
        select jsonb_agg(to_jsonb(m) order by m.id)
          from public.stock_espacio_movimientos m where m.operation_id=p_operation_id
      ));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id
  )
  values(
    p_operation_id,'REVERSO',first_original.empresa_id,first_original.local_id,
    first_original.producto_id,
    jsonb_build_object('original_operation_id',p_original_operation_id,'datos',v_datos),
    auth.uid(),p_original_operation_id
  )
  on conflict (operation_id) do nothing;
  if not exists (
    select 1 from public.stock_operaciones o
     where o.operation_id=p_operation_id and o.tipo='REVERSO'
       and o.ref_operation_id=p_original_operation_id
  ) then
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  )
  values(
    p_operation_id,
    jsonb_build_object('original_operation_id',p_original_operation_id,'datos',v_datos),
    jsonb_build_object('original_operation_id',p_original_operation_id)
  )
  on conflict (operation_id) do nothing;
  for original in
    select * from public.stock_espacio_movimientos
     where operation_id=p_original_operation_id
     order by empresa_id,local_id,producto_id,espacio_id,id
  loop
    perform pg_advisory_xact_lock(
      hashtextextended(format('%s:%s:%s:%s',original.empresa_id,original.local_id,original.producto_id,original.espacio_id),0)
    );
    if exists (
      select 1 from public.stock_espacio_movimientos
       where tipo='REVERSO' and movimiento_original_id=original.id
    ) then
      raise exception 'movimiento_ya_revertido';
    end if;
    v_saldo := private.stock_espacio_aplicar_delta(
      original.empresa_id,original.local_id,original.espacio_id,original.producto_id,-original.delta_cantidad
    );
    insert into public.stock_espacio_movimientos(
      operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,
      delta_cantidad,cantidad,movimiento_original_id,datos,actor_user_id
    )
    values(
      p_operation_id,'reversa:'||original.linea_id,'REVERSO',
      original.empresa_id,original.local_id,original.producto_id,original.espacio_id,
      -original.delta_cantidad,original.cantidad,original.id,v_datos,auth.uid()
    )
    returning * into reverse_row;
  end loop;
  return jsonb_build_object('ok',true,'replayed',false,'movimientos',(
    select jsonb_agg(to_jsonb(m) order by m.id)
      from public.stock_espacio_movimientos m where m.operation_id=p_operation_id
  ));
end;
$$;
revoke all on function public.revertir_operacion_stock_espacio(text,text,jsonb) from public, anon;
grant execute on function public.revertir_operacion_stock_espacio(text,text,jsonb) to authenticated;

-- La ruta heredada no puede revertir un conteo que tenga ledger espacial.
-- Esos movimientos deben pasar por pm12_cancelar_conteo_stock_espacios.
create or replace function private.pm12_cancelar_conteo_stock(
  p_empresa_id text,
  p_local_id text,
  p_conteo jsonb,
  p_cancelacion jsonb
) returns jsonb
language plpgsql security definer
set search_path='' as $$
declare
  original public.stock_operaciones%rowtype;
  previous public.stock_operaciones%rowtype;
  s public.stock_ubicacion%rowtype;
  rec record;
  m public.movimientos_stock%rowtype;
  original_id text;
  cancel_id text;
  corte text;
  reverse_id text;
  result jsonb;
  document jsonb;
  reversos jsonb := '[]'::jsonb;
  datos jsonb;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) then
    raise exception 'cancelacion_no_autorizada';
  end if;
  if p_local_id is null or lower(p_local_id)='todos'
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false)
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false)
     or p_conteo->>'empresaId' is distinct from p_empresa_id
     or p_conteo->>'localId' is distinct from p_local_id then
    raise exception 'contexto_no_autorizado';
  end if;
  if nullif(p_conteo->>'id','') is null
     or nullif(btrim(p_cancelacion->>'motivo'),'') is null
     or nullif(btrim(p_cancelacion->>'responsable'),'') is null then
    raise exception 'cancelacion_incompleta';
  end if;
  corte := coalesce(nullif(p_conteo->>'cerradoEn',''),nullif(p_conteo->>'iniciadoEn',''),nullif(p_conteo->>'fecha',''),'sin-corte');
  cancel_id := 'pm12-cancelar-conteo:'||(p_conteo->>'id')||':'||corte;
  if p_cancelacion->>'operationId' is distinct from cancel_id then
    raise exception 'operation_id_conflict';
  end if;
  -- Una vez que el local tiene el modelo espacial preparado, la ruta heredada
  -- no puede inventar una reversión únicamente sobre stock_ubicacion. La
  -- distribución histórica puede no ser recuperable y eso dejaría divergencia
  -- entre el saldo general y el ledger por espacio. La cancelación debe pasar
  -- por pm12_cancelar_conteo_stock_espacios, que conserva la distribución.
  if exists (
    select 1
      from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id
       and a.local_id=p_local_id
       and a.estado in ('ACTIVO','PAUSADO')
  ) then
    raise exception 'cancelacion_requiere_ruta_coordinada';
  end if;
  perform private.pm08_bloquear_operation_id('pm12-conteo:'||p_empresa_id||':'||p_local_id||':'||(p_conteo->>'id'));
  perform private.pm09_bloquear_operation_id_stock(cancel_id);
  select * into previous from public.stock_operaciones where operation_id=cancel_id;
  if found then
    if previous.tipo<>'REVERSO' or previous.empresa_id<>p_empresa_id
       or previous.local_id<>p_local_id
       or previous.payload->>'conteoId' is distinct from p_conteo->>'id'
       or previous.payload->'cancelacion'->>'motivo' is distinct from p_cancelacion->>'motivo'
       or previous.payload->'cancelacion'->>'responsable' is distinct from p_cancelacion->>'responsable'
       or previous.payload->'cancelacion'->>'actorId' is distinct from auth.uid()::text then
      raise exception 'operation_id_conflict';
    end if;
    if coalesce((previous.payload->'resultado'->>'revertidos')::integer,0)>0
       and not coalesce(private.pm07_puede_gestionar_stock(),false) then
      raise exception 'ajuste_no_autorizado';
    end if;
    return previous.payload->'resultado'||jsonb_build_object('replayed',true);
  end if;
  select * into original
    from public.stock_operaciones
   where tipo='INVENTARIO_PM12'
     and empresa_id=p_empresa_id
     and local_id=p_local_id
     and payload->'intencion'->>'id'=p_conteo->>'id'
   for update;
  if not found then
    if coalesce((p_conteo->>'ajustesAplicados')::boolean,false)
       or coalesce((p_conteo->>'ajustesPendientesRevision')::boolean,false) then
      raise exception 'conteo_legacy_requiere_revision';
    end if;
    original_id := 'pm12-ajuste-conteo:'||(p_conteo->>'id')||':'||corte;
    perform private.pm09_bloquear_operation_id_stock(original_id);
    insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
      values(original_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,'__CONTEO__',
        jsonb_build_object('intencion',p_conteo,'plan','[]'::jsonb),auth.uid())
      returning * into original;
  end if;
  if exists (
    select 1 from public.stock_espacio_operacion_detalle d
     where d.operation_id=original.operation_id
  ) or exists (
    select 1 from public.stock_espacio_movimientos sm
     where sm.operation_id=original.operation_id
  ) then
    raise exception 'cancelacion_requiere_ruta_coordinada';
  end if;
  if original.payload->'resultado'->'conteo'->>'estado'='CANCELADO' then
    raise exception 'conteo_cancelado';
  end if;
  if exists(select 1 from public.movimientos_stock where operation_id=original.operation_id)
     and not coalesce(private.pm07_puede_gestionar_stock(),false) then
    raise exception 'ajuste_no_autorizado';
  end if;
  for rec in
    select producto_id,sum(delta_almacen) da,sum(delta_piso) dp
      from public.movimientos_stock
     where operation_id=original.operation_id
     group by producto_id order by producto_id
  loop
    select * into s from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id for update;
    if not found or not s.local_operable then raise exception 'stock_no_operable'; end if;
    if s.almacen-rec.da<0 or s.piso-rec.dp<0 then raise exception 'reverso_sin_cobertura'; end if;
  end loop;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id)
    values(cancel_id,'REVERSO',p_empresa_id,p_local_id,'__CONTEO__',
      jsonb_build_object(
        'conteoId',p_conteo->>'id',
        'cancelacion',jsonb_build_object(
          'motivo',p_cancelacion->>'motivo',
          'responsable',p_cancelacion->>'responsable',
          'actorId',auth.uid()::text
        )
      ),auth.uid(),original.operation_id);
  for rec in
    select producto_id,sum(delta_almacen) da,sum(delta_piso) dp
      from public.movimientos_stock where operation_id=original.operation_id
     group by producto_id order by producto_id
  loop
    update public.stock_ubicacion
       set almacen=almacen-rec.da,piso=piso-rec.dp,updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id;
  end loop;
  for m in select * from public.movimientos_stock where operation_id=original.operation_id order by id loop
    reverse_id := 'pm12-cancelar-conteo:'||(p_conteo->>'id')||':'||(m.datos->>'movimientoId');
    datos := m.datos||jsonb_build_object(
      'movimientoId',reverse_id,'operationId',cancel_id,'origen','cancelarConteo',
      'revierteMovimientoId',m.datos->>'movimientoId','cantidad',-(m.datos->>'cantidad')::numeric,
      'motivo',p_cancelacion->>'motivo'
    );
    insert into public.movimientos_stock(
      operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,
      cantidad,movimiento_original_id,datos,actor_user_id
    ) values(
      cancel_id,'REVERSO',p_empresa_id,p_local_id,m.producto_id,
      -m.delta_almacen,-m.delta_piso,-m.delta_total,m.cantidad,m.id,datos,auth.uid()
    );
    reversos := reversos||jsonb_build_array(jsonb_build_object(
      'movimientoOriginalId',m.datos->>'movimientoId','movimientoReversoId',reverse_id,
      'productoId',m.producto_id,'cantidad',-(m.datos->>'cantidad')::numeric,'tipo',m.datos->>'tipo'
    ));
  end loop;
  document := coalesce(original.payload->'resultado'->'conteo',p_conteo)||jsonb_build_object(
    'estado','CANCELADO','cancelado',true,'canceladoEn',now(),
    'motivoCancelacion',p_cancelacion->>'motivo','responsableCancelacion',p_cancelacion->>'responsable',
    'estadoAnteriorCancelacion',p_conteo->>'estado','cancelacionOperationId',cancel_id,
    'reversosCancelacion',reversos,
    'cancelacion',p_cancelacion||jsonb_build_object('reversos',reversos,'actorId',auth.uid(),'rol',private.la_rol())
  );
  result := jsonb_build_object(
    'ok',true,'replayed',false,'cancelado',true,'eliminado',false,
    'operationId',cancel_id,'revertidos',jsonb_array_length(reversos),
    'reversos',reversos,'conteo',document
  );
  update public.stock_operaciones set payload=payload||jsonb_build_object('resultado',result)
   where operation_id=cancel_id;
  update public.stock_operaciones
     set payload=jsonb_set(payload,'{resultado}',coalesce(payload->'resultado','{}'::jsonb)||jsonb_build_object('conteo',document))
   where operation_id=original.operation_id;
  return result;
end;
$$;
revoke all on function private.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb) from public,anon;
grant execute on function private.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb) to authenticated;

create or replace function public.pm12_cancelar_conteo_stock(
  p_empresa_id text,
  p_local_id text,
  p_conteo jsonb,
  p_cancelacion jsonb
) returns jsonb
language sql security invoker
set search_path='' as $$
  select private.pm12_cancelar_conteo_stock(p_empresa_id,p_local_id,p_conteo,p_cancelacion);
$$;
revoke all on function public.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb) from public,anon;
grant execute on function public.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb) to authenticated;
-- ===== END 20261218250000_espacios_locales_pm12_p0_incremental.sql =====

-- ===== BEGIN 20261218260000_espacios_locales_pm12_permisos_cargos.sql =====
-- PM12/PM13 — permisos independientes para espacios, stock y cierres.
-- Ventana QA posterior a F7. No aplicar a QA ni producción sin autorización.
-- Esta migración amplía el catálogo común de cargos; la conexión de cada RPC
-- transaccional al permiso concreto se mantiene en la siguiente migración de
-- wiring para poder revisarla función por función.

set local lock_timeout = '10s';
set local statement_timeout = '30s';

do $preflight$
declare
  v_missing text[] := array[]::text[];
begin
  if to_regclass('private.pm13_p05_acciones_catalogo') is null then v_missing := array_append(v_missing, 'private.pm13_p05_acciones_catalogo'); end if;
  if to_regprocedure('public.pm13_resolver_cargo_permiso(text,text,text,text,text,text)') is null then v_missing := array_append(v_missing, 'public.pm13_resolver_cargo_permiso'); end if;
  if to_regclass('public.abc_cargo_permisos') is null then v_missing := array_append(v_missing, 'public.abc_cargo_permisos'); end if;
  if to_regclass('public.abc_cargo_pantallas') is null then v_missing := array_append(v_missing, 'public.abc_cargo_pantallas'); end if;
  if to_regclass('public.stock_espacio_activacion') is null then v_missing := array_append(v_missing, 'public.stock_espacio_activacion'); end if;
  if cardinality(v_missing) > 0 then
    raise exception 'PM12_PM13_PERMISOS_PREFLIGHT_FALLO:%', array_to_string(v_missing, ',');
  end if;
end $preflight$;

insert into private.pm13_p05_acciones_catalogo
  (clave, accion, alcance_maximo, modulo, requiere_consulta, consulta_clave, rol_minimo)
values
  ('PM12_ESPACIOS_CONSULTAR', 'CONSULTAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Camarero/a'),
  ('PM12_ESPACIOS_CREAR', 'CREAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_ESPACIOS_EDITAR', 'EDITAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_ESPACIOS_DESACTIVAR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_ESPACIOS_REACTIVAR', 'EDITAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_ESPACIOS_ELIMINAR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_CONSULTAR', 'CONSULTAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_MAPA_CONSULTAR', 'Camarero/a'),
  ('PM12_STOCK_CONTEO_CREAR', 'CREAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Cajero/a'),
  ('PM12_STOCK_CONTEO_CERRAR', 'EDITAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_AJUSTAR', 'EDITAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_CANCELAR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_REVERTIR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_TRASPASAR', 'CREAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_TRASPASOS_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_TRASPASO_CONFIRMAR', 'EDITAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_TRASPASOS_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_TRASPASO_CANCELAR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_TRASPASOS_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_DIFERENCIA_APROBAR', 'EDITAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_CIERRES_CONSULTAR', 'CONSULTAR', 'LOCAL', 'PM12_CIERRES', true, 'ABC_PANTALLA_DIAGNOSTICO_CONSULTAR', 'Encargado')
on conflict (clave) do update
  set accion = excluded.accion,
      alcance_maximo = excluded.alcance_maximo,
      modulo = excluded.modulo,
      requiere_consulta = excluded.requiere_consulta,
      consulta_clave = excluded.consulta_clave,
      rol_minimo = excluded.rol_minimo;

-- Punto único que usará el wiring de las RPC PM12. Fail-closed: un cargo sin
-- permiso explícito, sin pantalla de consulta o fuera de su local no opera.
create or replace function private.pm12_resolver_permiso_espacios(
  p_empresa_id text,
  p_local_id text,
  p_clave text,
  p_accion text,
  p_alcance text default 'LOCAL',
  p_empleado_id text default null
) returns jsonb
language sql
stable
security definer
set search_path = 'pg_catalog','public','private','auth','pg_temp'
as $$
  select public.pm13_resolver_cargo_permiso(
    p_empresa_id,
    p_local_id,
    p_clave,
    p_accion,
    p_alcance,
    p_empleado_id
  );
$$;

revoke all on function private.pm12_resolver_permiso_espacios(text,text,text,text,text,text) from public, anon, authenticated, service_role;

create or replace function private.pm12_permiso_espacios(
  p_empresa_id text,
  p_local_id text,
  p_clave text,
  p_accion text,
  p_alcance text default 'LOCAL'
) returns boolean
language sql
stable
security definer
set search_path = 'pg_catalog','public','private','auth','pg_temp'
as $$
  select case
    when not coalesce(private.la_usuario_activo(),false)
      or coalesce(private.plataforma_debe_cambiar_password(),false) then false
    else coalesce((private.pm12_resolver_permiso_espacios(
      p_empresa_id,
      p_local_id,
      p_clave,
      p_accion,
      p_alcance,
      null
    )->>'permitido')::boolean, false)
  end;
$$;

revoke all on function private.pm12_permiso_espacios(text,text,text,text,text) from public, anon, authenticated, service_role;

comment on table private.pm13_p05_acciones_catalogo is 'Catálogo común PM13; incluye acciones PM12 de espacios, stock, traspasos y cierres.';
comment on function private.pm12_resolver_permiso_espacios(text,text,text,text,text,text) is 'Resolver único fail-closed para el wiring transaccional de PM12; no concede permisos por sí mismo.';
comment on function private.pm12_permiso_espacios(text,text,text,text,text) is 'Guarda booleana fail-closed para las RPC PM12; cada mutación debe indicar su acción concreta.';

-- Wiring transaccional: la cancelación espacial ya no usa el rol técnico
-- global; exige la acción PM12 concreta y conserva todas las demás defensas.
create or replace function public.pm12_cancelar_conteo_stock_espacios(
  p_empresa_id text,
  p_local_id text,
  p_conteo jsonb,
  p_cancelacion jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  original public.stock_operaciones%rowtype;
  previous public.stock_operaciones%rowtype;
  legacy public.movimientos_stock%rowtype;
  spatial public.stock_espacio_movimientos%rowtype;
  saldo public.stock_espacio_saldo%rowtype;
  ubicacion public.stock_ubicacion%rowtype;
  result jsonb;
  document jsonb;
  reversos jsonb := '[]'::jsonb;
  v_conteo_id text;
  v_corte text;
  v_original_id text;
  v_cancel_id text;
  v_documento_conteo_id text;
  v_reverse_legacy_id bigint;
  v_total numeric;
  v_producto_id text;
begin
  if auth.uid() is null or not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_CANCELAR','ANULAR_ELIMINAR','LOCAL') then
    raise exception 'cancelacion_no_autorizada';
  end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos'
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false)
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if jsonb_typeof(p_conteo) is distinct from 'object'
     or nullif(p_conteo->>'id','') is null
     or p_conteo->>'empresaId' is distinct from p_empresa_id
     or p_conteo->>'localId' is distinct from p_local_id
     or jsonb_typeof(p_cancelacion) is distinct from 'object'
     or nullif(btrim(p_cancelacion->>'motivo'),'') is null
     or nullif(btrim(p_cancelacion->>'responsable'),'') is null then
    raise exception 'cancelacion_incompleta';
  end if;

  v_conteo_id := p_conteo->>'id';
  v_corte := coalesce(nullif(p_conteo->>'cerradoEn',''),nullif(p_conteo->>'iniciadoEn',''),nullif(p_conteo->>'fecha',''),'sin-corte');
  v_original_id := coalesce(
    nullif(p_conteo->>'ajustesOperationId',''),
    'pm12-ajuste-conteo:'||v_conteo_id||':'||v_corte
  );
  v_cancel_id := 'pm12-cancelar-conteo:'||v_conteo_id||':'||v_corte;
  if p_cancelacion->>'operationId' is distinct from v_cancel_id then
    raise exception 'operation_id_conflict';
  end if;

  perform private.pm08_bloquear_operation_id('pm12-conteo:'||p_empresa_id||':'||p_local_id||':'||v_conteo_id);
  perform private.pm09_bloquear_operation_id_stock(v_cancel_id);

  select * into previous from public.stock_operaciones where operation_id=v_cancel_id;
  if found then
    if previous.tipo <> 'REVERSO' or previous.empresa_id <> p_empresa_id
       or previous.local_id <> p_local_id
       or previous.ref_operation_id <> v_original_id
       or previous.payload->'resultado' is null then
      raise exception 'operation_id_conflict';
    end if;
    if previous.payload->'cancelacion' is null
       or previous.payload->'cancelacion'->>'motivo' is distinct from p_cancelacion->>'motivo'
       or previous.payload->'cancelacion'->>'responsable' is distinct from p_cancelacion->>'responsable'
       or (previous.payload->'cancelacion' ? 'actorId'
           and previous.payload->'cancelacion'->>'actorId' is distinct from auth.uid()::text)
       or previous.actor_user_id is distinct from auth.uid() then
      raise exception 'operation_id_conflict';
    end if;
    if (
         coalesce((previous.payload->'resultado'->'conteo'->>'ajustesAplicados')::boolean,false)
         or coalesce((previous.payload->'resultado'->>'revertidos')::integer,0) > 0
         or exists (select 1 from public.movimientos_stock m where m.operation_id=v_original_id)
         or exists (select 1 from public.stock_espacio_movimientos m where m.operation_id=v_original_id)
       )
       and not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_REVERTIR','ANULAR_ELIMINAR','LOCAL') then
      raise exception 'reversion_no_autorizada';
    end if;
    return previous.payload->'resultado'||jsonb_build_object('replayed',true);
  end if;

  select * into original
    from public.stock_operaciones
   where operation_id=v_original_id
     and tipo='INVENTARIO_PM12'
     and empresa_id=p_empresa_id
     and local_id=p_local_id
   for update;
  if not found then raise exception 'conteo_espacial_no_procesado'; end if;
  v_documento_conteo_id:=nullif(original.payload->'intencion'->>'id','');
  if v_documento_conteo_id is null or v_documento_conteo_id is distinct from v_conteo_id then
    raise exception 'conteo_documento_conflicto';
  end if;
  if original.payload->'resultado' is null then raise exception 'conteo_espacial_incompleto'; end if;
  if (
       coalesce((original.payload->'resultado'->'conteo'->>'ajustesAplicados')::boolean,false)
       or exists (select 1 from public.movimientos_stock m where m.operation_id=v_original_id)
       or exists (select 1 from public.stock_espacio_movimientos m where m.operation_id=v_original_id)
     )
     and not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_REVERTIR','ANULAR_ELIMINAR','LOCAL') then
    raise exception 'reversion_no_autorizada';
  end if;
  if original.payload->'resultado'->'conteo'->>'estado'='CANCELADO' then
    raise exception 'conteo_cancelado';
  end if;
  if not exists (select 1 from public.stock_espacio_operacion_detalle d where d.operation_id=v_original_id) then
    raise exception 'detalle_espacial_no_encontrado';
  end if;
  select c.conteo into document
    from public.pm12_conteo_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.conteo_id=v_documento_conteo_id
   for update;
  if document is null then raise exception 'conteo_documento_no_encontrado'; end if;
  if coalesce(document->>'estado','')='CANCELADO' then raise exception 'conteo_cancelado'; end if;

  for v_producto_id in
    select distinct m.producto_id
      from public.movimientos_stock m
     where m.operation_id=v_original_id
     order by m.producto_id
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,v_producto_id),0));
  end loop;

  for v_producto_id in
    select distinct x.producto_id
      from public.movimientos_stock x
     where x.operation_id=v_original_id
     order by x.producto_id
  loop
    select * into ubicacion
      from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id
     for update;
    if not found or not ubicacion.local_operable then raise exception 'stock_no_operable'; end if;
    select coalesce(sum(m.delta_almacen),0)+coalesce(sum(m.delta_piso),0)
      into v_total
      from public.movimientos_stock m
     where m.operation_id=v_original_id and m.producto_id=v_producto_id;
    if ubicacion.almacen < (select coalesce(sum(m.delta_almacen),0) from public.movimientos_stock m where m.operation_id=v_original_id and m.producto_id=v_producto_id)
       or ubicacion.piso < (select coalesce(sum(m.delta_piso),0) from public.movimientos_stock m where m.operation_id=v_original_id and m.producto_id=v_producto_id) then
      raise exception 'reverso_sin_cobertura';
    end if;
  end loop;

  for spatial in
    select * from public.stock_espacio_movimientos
     where operation_id=v_original_id
     order by empresa_id,local_id,producto_id,espacio_id,id
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s:%s',spatial.empresa_id,spatial.local_id,spatial.producto_id,spatial.espacio_id),0));
    select * into saldo from public.stock_espacio_saldo
     where empresa_id=spatial.empresa_id and local_id=spatial.local_id
       and espacio_id=spatial.espacio_id and producto_id=spatial.producto_id
     for update;
    if not found or saldo.cantidad < spatial.delta_cantidad then
      raise exception 'reverso_sin_cobertura';
    end if;
    if exists (select 1 from public.stock_espacio_movimientos where tipo='REVERSO' and movimiento_original_id=spatial.id) then
      raise exception 'movimiento_ya_revertido';
    end if;
  end loop;

  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id
  ) values (
    v_cancel_id,'REVERSO',p_empresa_id,p_local_id,'__CONTEO__',
     jsonb_build_object('conteoId',v_conteo_id,'originalOperationId',v_original_id,
       'cancelacion',p_cancelacion||jsonb_build_object('actorId',auth.uid())),
    auth.uid(),v_original_id
  );
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  ) values (
    v_cancel_id,
    jsonb_build_object('conteoId',v_conteo_id,'originalOperationId',v_original_id,'cancelacion',p_cancelacion),
    jsonb_build_object('modelo','ESPACIOS','originalOperationId',v_original_id)
  );

  for legacy in
    select * from public.movimientos_stock
     where operation_id=v_original_id
     order by producto_id,id
  loop
    update public.stock_ubicacion
       set almacen=almacen-legacy.delta_almacen,
           piso=piso-legacy.delta_piso,
           updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=legacy.producto_id;
    insert into public.movimientos_stock(
      operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,
      cantidad,movimiento_original_id,datos,actor_user_id
    ) values (
      v_cancel_id,'REVERSO',p_empresa_id,p_local_id,legacy.producto_id,
      -legacy.delta_almacen,-legacy.delta_piso,-legacy.delta_total,legacy.cantidad,legacy.id,
      legacy.datos||jsonb_build_object('operationId',v_cancel_id,'origen','cancelarConteoEspacial','motivo',p_cancelacion->>'motivo'),auth.uid()
    ) returning id into v_reverse_legacy_id;
    reversos := reversos||jsonb_build_array(jsonb_build_object(
      'tipo','LEGACY','movimientoOriginalId',legacy.id,'movimientoReversoId',v_reverse_legacy_id,
      'productoId',legacy.producto_id,'cantidad',legacy.cantidad
    ));
  end loop;

  for spatial in
    select * from public.stock_espacio_movimientos
     where operation_id=v_original_id
     order by empresa_id,local_id,producto_id,espacio_id,id
  loop
    perform private.stock_espacio_aplicar_delta(
      spatial.empresa_id,spatial.local_id,spatial.espacio_id,spatial.producto_id,-spatial.delta_cantidad
    );
    select id into v_reverse_legacy_id
      from public.movimientos_stock
     where operation_id=v_cancel_id and producto_id=spatial.producto_id
     order by id desc limit 1;
    insert into public.stock_espacio_movimientos(
      operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,
      delta_cantidad,cantidad,movimiento_stock_id,movimiento_original_id,datos,actor_user_id
    ) values (
      v_cancel_id,'reversa:'||spatial.linea_id,'REVERSO',spatial.empresa_id,spatial.local_id,
      spatial.producto_id,spatial.espacio_id,-spatial.delta_cantidad,spatial.cantidad,
      v_reverse_legacy_id,spatial.id,
      spatial.datos||jsonb_build_object('operationId',v_cancel_id,'origen','cancelarConteoEspacial','motivo',p_cancelacion->>'motivo'),auth.uid()
    );
    reversos := reversos||jsonb_build_array(jsonb_build_object(
      'tipo','ESPACIAL','movimientoOriginalId',spatial.id,'productoId',spatial.producto_id,
      'espacioId',spatial.espacio_id,'cantidad',spatial.cantidad
    ));
  end loop;

  document := document||jsonb_build_object(
    'estado','CANCELADO','cancelado',true,'canceladoEn',now(),
    'motivoCancelacion',p_cancelacion->>'motivo','responsableCancelacion',p_cancelacion->>'responsable',
    'cancelacionOperationId',v_cancel_id,'reversosCancelacion',reversos,
    'cancelacion',p_cancelacion||jsonb_build_object('actorId',auth.uid())
  );
  result := jsonb_build_object('ok',true,'replayed',false,'cancelado',true,'operationId',v_cancel_id,
    'originalOperationId',v_original_id,'revertidos',jsonb_array_length(reversos),'reversos',reversos,
    'conteo',document);
  update public.stock_operaciones
     set payload=payload||jsonb_build_object('resultado',result)
   where operation_id=v_cancel_id;
  update public.stock_operaciones
     set payload=jsonb_set(payload,'{resultado}',coalesce(payload->'resultado','{}'::jsonb)||jsonb_build_object('conteo',document))
   where operation_id=v_original_id;
  update public.pm12_conteo_cierres
     set conteo=document,updated_at=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=v_documento_conteo_id;
  if not found then raise exception 'conteo_documento_no_encontrado'; end if;
  update public.stock_espacio_operacion_detalle
     set resultado_confirmado=result,updated_at=now()
   where operation_id=v_cancel_id;
  update public.stock_espacio_operacion_detalle
     set resultado_confirmado=resultado_confirmado||jsonb_build_object('cancelado',true,'cancelacionOperationId',v_cancel_id),updated_at=now()
   where operation_id=v_original_id;
  return result;
end;
$$;



-- Wiring transaccional: el ajuste espacial usa la acción PM12 específica.
create or replace function public.pm12_confirmar_ajuste_stock_espacios(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_intencion jsonb,
  p_bases jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  op public.stock_operaciones%rowtype;
  saldo public.stock_espacio_saldo%rowtype;
  ubicacion public.stock_ubicacion%rowtype;
  base jsonb;
  intent jsonb;
  plan jsonb := '[]'::jsonb;
  records jsonb := '[]'::jsonb;
  result jsonb;
  v_operation_id text;
  v_espacio_id text;
  v_producto_id text;
  v_cubeta text;
  v_cubetas integer;
  v_conteo numeric;
  v_delta numeric;
  v_delta_almacen numeric;
  v_delta_piso numeric;
  v_ajustados integer := 0;
  v_legacy_id bigint;
  v_revision text;
begin
  if auth.uid() is null or not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_AJUSTAR','EDITAR','LOCAL') then
    raise exception 'ajuste_no_autorizado';
  end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos'
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false)
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if not exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacio_no_activo';
  end if;
  if jsonb_typeof(p_intencion) is distinct from 'object'
     or nullif(p_intencion->>'id','') is null
     or nullif(p_intencion->>'cerradoEn','') is null
     or p_intencion->>'empresaId' is distinct from p_empresa_id
     or p_intencion->>'localId' is distinct from p_local_id
     or coalesce(p_intencion->>'modeloStock','') <> 'ESPACIOS'
     or coalesce(p_intencion->>'estado','') not in ('PARCIAL','COMPLETADO')
     or jsonb_typeof(p_intencion->'espaciosIds') is distinct from 'array'
     or jsonb_array_length(p_intencion->'espaciosIds') = 0 then
    raise exception 'conteo_espacial_no_ajustable';
  end if;
  if p_intencion->>'estado'='PARCIAL' and nullif(btrim(p_intencion->>'motivoParcial'),'') is null then
    raise exception 'motivo_parcial_obligatorio';
  end if;
  if jsonb_typeof(p_bases) is distinct from 'array' or jsonb_array_length(p_bases)=0 then
    raise exception 'bases_espaciales_invalidas';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_bases) b
     where not exists (
       select 1 from jsonb_array_elements_text(p_intencion->'espaciosIds') s
        where s = b->>'espacioId'
     )
  ) then
    raise exception 'espacio_fuera_de_intencion';
  end if;

  v_operation_id := 'pm12-ajuste-conteo:'||(p_intencion->>'id')||':'||(p_intencion->>'cerradoEn');
  if p_operation_id is distinct from v_operation_id then
    raise exception 'operation_id_conflict';
  end if;
  perform private.pm08_bloquear_operation_id('pm12-conteo:'||p_empresa_id||':'||p_local_id||':'||(p_intencion->>'id'));
  perform private.pm09_bloquear_operation_id_stock(p_operation_id);
  intent := p_intencion - 'ajustesAplicados' - 'ajustesAplicadosEn' - 'ajustesOperationId';

  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo <> 'INVENTARIO_PM12' or op.empresa_id <> p_empresa_id or op.local_id <> p_local_id
       or op.payload->'intencion' is distinct from intent then
      raise exception 'operation_id_conflict';
    end if;
    if op.payload->'resultado' is null then raise exception 'replay_parcial_inconsistente'; end if;
    return op.payload->'resultado'||jsonb_build_object('replayed',true);
  end if;
  if exists (
    select 1 from public.stock_operaciones
     where tipo='INVENTARIO_PM12' and empresa_id=p_empresa_id and local_id=p_local_id
       and payload->'intencion'->>'id'=intent->>'id'
  ) then raise exception 'conteo_ya_procesado'; end if;

  if (select count(*) from jsonb_array_elements(p_bases) b where nullif(b->>'productoId','') is null or nullif(b->>'espacioId','') is null) > 0 then
    raise exception 'base_espacial_incompleta';
  end if;
  if (select count(*) <> count(distinct (b->>'productoId')||':'||(b->>'espacioId')) from jsonb_array_elements(p_bases) b) then
    raise exception 'identidad_espacial_duplicada';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_bases) b
     where not exists (
       select 1 from jsonb_array_elements(coalesce(p_intencion->'items','[]'::jsonb)) i
        where i->>'productoId'=b->>'productoId'
          and i->>'espacioId'=b->>'espacioId'
          and private.pm12_normalizar_intencion_conteo(jsonb_build_object('items',jsonb_build_array(i)))->'items'
              = private.pm12_normalizar_intencion_conteo(jsonb_build_object('items',jsonb_build_array(b)))->'items'
     )
  ) then raise exception 'base_fuera_del_conteo'; end if;
  if exists (
    select 1
      from jsonb_array_elements(coalesce(p_intencion->'items','[]'::jsonb)) i
     where nullif(btrim(i->>'conteo'),'') is not null
       and replace(btrim(i->>'conteo'),',','.') !~ '^-?[0-9]+([.][0-9]+)?$'
  ) then
    raise exception 'cantidad_contada_invalida';
  end if;
  if private.pm12_normalizar_intencion_conteo(jsonb_build_object(
       'items',coalesce((
         select jsonb_agg(i order by i->>'productoId',i->>'espacioId')
           from jsonb_array_elements(coalesce(p_intencion->'items','[]'::jsonb)) i
          where nullif(btrim(i->>'conteo'),'') is not null
       ),'[]'::jsonb)
     ))->'items'
     is distinct from
     private.pm12_normalizar_intencion_conteo(jsonb_build_object('items',p_bases))->'items' then
    raise exception 'cobertura_invalida';
  end if;

  for v_producto_id in
    select distinct x->>'productoId' from jsonb_array_elements(p_bases) x order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,v_producto_id),0));
  end loop;

  for base in select value from jsonb_array_elements(p_bases) order by value->>'productoId', value->>'espacioId' loop
    v_producto_id := base->>'productoId';
    v_espacio_id := base->>'espacioId';
    if not exists (
      select 1 from public.local_espacios e
       where e.empresa_id=p_empresa_id and e.local_id=p_local_id and e.id=v_espacio_id and e.activo
    ) then raise exception 'espacio_no_disponible'; end if;
    if not exists (
      select 1 from public.stock_producto_espacios pe
       where pe.empresa_id=p_empresa_id and pe.local_id=p_local_id
         and pe.producto_id=v_producto_id and pe.espacio_id=v_espacio_id and pe.activo
    ) then raise exception 'producto_espacio_no_configurado'; end if;
    select count(*), max(c.cubeta) into v_cubetas,v_cubeta
      from public.stock_espacio_cubeta_compatibilidad c
     where c.empresa_id=p_empresa_id and c.local_id=p_local_id
       and c.espacio_id=v_espacio_id and c.activo and c.cubeta in ('ALMACEN','VENTA');
    if v_cubetas <> 1 then raise exception 'espacio_proyeccion_ambigua'; end if;
    select * into saldo from public.stock_espacio_saldo
     where empresa_id=p_empresa_id and local_id=p_local_id
       and espacio_id=v_espacio_id and producto_id=v_producto_id
     for update;
    if not found then raise exception 'stock_espacio_no_configurado'; end if;
    if jsonb_typeof(base->'conteo') is distinct from 'number' or (base->>'conteo')::numeric < 0 then
      raise exception 'cantidad_contada_invalida';
    end if;
    if (base->>'conteo')::numeric > 0 then
      perform private.pm07_validar_cantidad((base->>'conteo')::numeric,saldo.fraccionable,saldo.precision_cantidad);
    end if;
    if jsonb_typeof(base->'cantidadBase') is distinct from 'number'
       or (base->>'cantidadBase')::numeric is distinct from saldo.cantidad then
      raise exception 'stock_base_obsoleto';
    end if;
    v_revision := nullif(base->>'revisionBase','');
    if v_revision is null then raise exception 'stock_revision_obligatoria'; end if;
    begin
      if saldo.updated_at is distinct from v_revision::timestamptz then raise exception 'stock_revision_obsoleta'; end if;
    exception when invalid_datetime_format then raise exception 'stock_revision_invalida'; end;
    v_conteo := (base->>'conteo')::numeric;
    v_delta := v_conteo - saldo.cantidad;
    if v_delta <> 0 then
      v_delta_almacen := case when v_cubeta='ALMACEN' then v_delta else 0 end;
      v_delta_piso := case when v_cubeta='VENTA' then v_delta else 0 end;
      plan := plan || jsonb_build_object(
        'productoId',v_producto_id,'espacioId',v_espacio_id,'cantidadBase',saldo.cantidad,
        'conteo',v_conteo,'delta',v_delta,'deltaAlmacen',v_delta_almacen,'deltaPiso',v_delta_piso,
        'cubeta',v_cubeta,'movimientoId',v_operation_id||':producto:'||v_producto_id||':espacio:'||v_espacio_id
      );
    end if;
  end loop;

  for v_producto_id in
    select distinct x->>'productoId' from jsonb_array_elements(plan) x order by 1
  loop
    select * into ubicacion from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id for update;
    if not found or not ubicacion.local_operable then raise exception 'stock_no_operable'; end if;
    select coalesce(sum((x->>'deltaAlmacen')::numeric),0),coalesce(sum((x->>'deltaPiso')::numeric),0)
      into v_delta_almacen,v_delta_piso
      from jsonb_array_elements(plan) x where x->>'productoId'=v_producto_id;
    if ubicacion.almacen+v_delta_almacen < 0 or ubicacion.piso+v_delta_piso < 0 then
      raise exception 'stock_insuficiente_proyeccion';
    end if;
  end loop;

  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
  values(p_operation_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,'__CONTEO__',
    jsonb_build_object('intencion',intent,'plan',plan),auth.uid());
  insert into public.stock_espacio_operacion_detalle(operation_id,solicitud_normalizada,asignacion_confirmada)
  values(p_operation_id,intent,jsonb_build_object('modelo','ESPACIOS','lineas',plan));

  for v_producto_id in
    select distinct x->>'productoId' from jsonb_array_elements(plan) x order by 1
  loop
    select coalesce(sum((x->>'deltaAlmacen')::numeric),0),coalesce(sum((x->>'deltaPiso')::numeric),0)
      into v_delta_almacen,v_delta_piso
      from jsonb_array_elements(plan) x where x->>'productoId'=v_producto_id;
    if v_delta_almacen <> 0 or v_delta_piso <> 0 then
      update public.stock_ubicacion set almacen=almacen+v_delta_almacen,piso=piso+v_delta_piso,updated_at=now()
       where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto_id;
      insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
      values(p_operation_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,v_producto_id,v_delta_almacen,v_delta_piso,v_delta_almacen+v_delta_piso,abs(v_delta_almacen)+abs(v_delta_piso),jsonb_build_object('plan',plan),auth.uid())
      returning id into v_legacy_id;
      for base in select value from jsonb_array_elements(plan) x where x->>'productoId'=v_producto_id order by x->>'espacioId' loop
        v_delta := (base->>'delta')::numeric;
        perform private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,base->>'espacioId',v_producto_id,v_delta);
        insert into public.stock_espacio_movimientos(operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id)
        values(p_operation_id,base->>'movimientoId','INVENTARIO_PM12',p_empresa_id,p_local_id,v_producto_id,base->>'espacioId',v_delta,abs(v_delta),v_legacy_id,base,auth.uid());
        records := records || jsonb_build_array(base||jsonb_build_object('movimientoStockId',v_legacy_id));
      end loop;
    end if;
  end loop;
  select count(distinct (x->>'productoId')) into v_ajustados from jsonb_array_elements(plan) x;
  result := jsonb_build_object('ok',true,'replayed',false,'operationId',p_operation_id,
    'ajustados',coalesce(v_ajustados,0),'movimientos',records,'lineasAjustadas',jsonb_array_length(plan),
    'traspasados','[]'::jsonb,
    'conteo',intent||jsonb_build_object('ajustesAplicados',true,'ajustesAplicadosEn',now(),
      'ajustesOperationId',p_operation_id,'ajustesCantidad',coalesce(v_ajustados,0),
      'ajustesEmpresaId',p_empresa_id,'ajustesLocalId',p_local_id));
  update public.stock_operaciones set payload=payload||jsonb_build_object('resultado',result) where operation_id=p_operation_id;
  update public.stock_espacio_operacion_detalle set resultado_confirmado=result,updated_at=now() where operation_id=p_operation_id;
  update public.pm12_conteo_cierres set conteo=result->'conteo',updated_at=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_intencion->>'id'
     and coalesce(conteo->>'estado','')<>'CANCELADO';
  return result;
end;
$$;


-- Wiring transaccional: la reversión espacial usa la acción PM12 específica.
create or replace function public.revertir_operacion_stock_espacio(
  p_operation_id text,
  p_original_operation_id text,
  p_datos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  original public.stock_espacio_movimientos;
  reverse_row public.stock_espacio_movimientos;
  first_original public.stock_espacio_movimientos;
  v_count integer;
  v_existing integer;
  v_saldo public.stock_espacio_saldo;
  v_datos jsonb := coalesce(p_datos,'{}'::jsonb);
begin
  if auth.uid() is null then
    raise exception 'reverso_no_autorizado';
  end if;
  if p_operation_id is null or p_original_operation_id is null
     or p_operation_id = p_original_operation_id then
    raise exception 'operation_id_invalido';
  end if;
  select count(*) into v_count from public.stock_espacio_movimientos
   where operation_id=p_original_operation_id;
  if v_count=0 then raise exception 'movimiento_no_encontrado'; end if;
  select * into first_original from public.stock_espacio_movimientos
   where operation_id=p_original_operation_id order by id limit 1;
  if not coalesce(private.la_tiene_empresa(first_original.empresa_id),false)
     or not coalesce(private.la_tiene_local(first_original.empresa_id,first_original.local_id),false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if not private.pm12_permiso_espacios(first_original.empresa_id,first_original.local_id,'PM12_STOCK_REVERTIR','ANULAR_ELIMINAR','LOCAL') then
    raise exception 'reverso_no_autorizado';
  end if;
  if exists (
    select 1
      from public.movimientos_stock m
      join public.stock_operaciones o on o.operation_id=m.operation_id
     where m.operation_id=p_original_operation_id
       and o.empresa_id=first_original.empresa_id
       and o.local_id=first_original.local_id
  ) then
    raise exception 'reverso_requiere_ruta_coordinada';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',first_original.empresa_id,first_original.local_id,first_original.producto_id),0));
  select count(*) into v_existing from public.stock_espacio_movimientos
   where operation_id=p_operation_id and tipo='REVERSO';
  if v_existing > 0 then
    if not exists (
      select 1
        from public.stock_operaciones o
       where o.operation_id=p_operation_id
         and o.tipo='REVERSO'
         and o.empresa_id=first_original.empresa_id
         and o.local_id=first_original.local_id
         and o.producto_id=first_original.producto_id
         and o.ref_operation_id=p_original_operation_id
         and o.payload->>'original_operation_id'=p_original_operation_id
         and o.payload->'datos' is not distinct from
             jsonb_build_object('original_operation_id',p_original_operation_id,'datos',v_datos)->'datos'
    ) then
      raise exception 'operation_id_conflict';
    end if;
    if v_existing=v_count then
      return jsonb_build_object('ok',true,'replayed',true,'movimientos',(
        select jsonb_agg(to_jsonb(m) order by m.id)
          from public.stock_espacio_movimientos m where m.operation_id=p_operation_id
      ));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id
  )
  values(
    p_operation_id,'REVERSO',first_original.empresa_id,first_original.local_id,
    first_original.producto_id,
    jsonb_build_object('original_operation_id',p_original_operation_id,'datos',v_datos),
    auth.uid(),p_original_operation_id
  )
  on conflict (operation_id) do nothing;
  if not exists (
    select 1 from public.stock_operaciones o
     where o.operation_id=p_operation_id and o.tipo='REVERSO'
       and o.ref_operation_id=p_original_operation_id
  ) then
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  )
  values(
    p_operation_id,
    jsonb_build_object('original_operation_id',p_original_operation_id,'datos',v_datos),
    jsonb_build_object('original_operation_id',p_original_operation_id)
  )
  on conflict (operation_id) do nothing;
  for original in
    select * from public.stock_espacio_movimientos
     where operation_id=p_original_operation_id
     order by empresa_id,local_id,producto_id,espacio_id,id
  loop
    perform pg_advisory_xact_lock(
      hashtextextended(format('%s:%s:%s:%s',original.empresa_id,original.local_id,original.producto_id,original.espacio_id),0)
    );
    if exists (
      select 1 from public.stock_espacio_movimientos
       where tipo='REVERSO' and movimiento_original_id=original.id
    ) then
      raise exception 'movimiento_ya_revertido';
    end if;
    v_saldo := private.stock_espacio_aplicar_delta(
      original.empresa_id,original.local_id,original.espacio_id,original.producto_id,-original.delta_cantidad
    );
    insert into public.stock_espacio_movimientos(
      operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,
      delta_cantidad,cantidad,movimiento_original_id,datos,actor_user_id
    )
    values(
      p_operation_id,'reversa:'||original.linea_id,'REVERSO',
      original.empresa_id,original.local_id,original.producto_id,original.espacio_id,
      -original.delta_cantidad,original.cantidad,original.id,v_datos,auth.uid()
    )
    returning * into reverse_row;
  end loop;
  return jsonb_build_object('ok',true,'replayed',false,'movimientos',(
    select jsonb_agg(to_jsonb(m) order by m.id)
      from public.stock_espacio_movimientos m where m.operation_id=p_operation_id
  ));
end;
$$;


-- Wiring transaccional: la cancelación heredada fuera de espacios usa la acción PM12 específica.
create or replace function private.pm12_cancelar_conteo_stock(
  p_empresa_id text,
  p_local_id text,
  p_conteo jsonb,
  p_cancelacion jsonb
) returns jsonb
language plpgsql security definer
set search_path='' as $$
declare
  original public.stock_operaciones%rowtype;
  previous public.stock_operaciones%rowtype;
  s public.stock_ubicacion%rowtype;
  rec record;
  m public.movimientos_stock%rowtype;
  original_id text;
  cancel_id text;
  corte text;
  reverse_id text;
  result jsonb;
  document jsonb;
  reversos jsonb := '[]'::jsonb;
  datos jsonb;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) then
    raise exception 'cancelacion_no_autorizada';
  end if;
  if p_local_id is null or lower(p_local_id)='todos'
     or not coalesce(private.la_tiene_empresa(p_empresa_id),false)
     or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false)
     or p_conteo->>'empresaId' is distinct from p_empresa_id
     or p_conteo->>'localId' is distinct from p_local_id then
    raise exception 'contexto_no_autorizado';
  end if;
  if nullif(p_conteo->>'id','') is null
     or nullif(btrim(p_cancelacion->>'motivo'),'') is null
     or nullif(btrim(p_cancelacion->>'responsable'),'') is null then
    raise exception 'cancelacion_incompleta';
  end if;
  corte := coalesce(nullif(p_conteo->>'cerradoEn',''),nullif(p_conteo->>'iniciadoEn',''),nullif(p_conteo->>'fecha',''),'sin-corte');
  cancel_id := 'pm12-cancelar-conteo:'||(p_conteo->>'id')||':'||corte;
  if p_cancelacion->>'operationId' is distinct from cancel_id then
    raise exception 'operation_id_conflict';
  end if;
  -- Una vez que el local tiene el modelo espacial preparado, la ruta heredada
  -- no puede inventar una reversión únicamente sobre stock_ubicacion. La
  -- distribución histórica puede no ser recuperable y eso dejaría divergencia
  -- entre el saldo general y el ledger por espacio. La cancelación debe pasar
  -- por pm12_cancelar_conteo_stock_espacios, que conserva la distribución.
  if exists (
    select 1
      from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id
       and a.local_id=p_local_id
       and a.estado in ('ACTIVO','PAUSADO')
  ) then
    raise exception 'cancelacion_requiere_ruta_coordinada';
  end if;
  perform private.pm08_bloquear_operation_id('pm12-conteo:'||p_empresa_id||':'||p_local_id||':'||(p_conteo->>'id'));
  perform private.pm09_bloquear_operation_id_stock(cancel_id);
  select * into previous from public.stock_operaciones where operation_id=cancel_id;
  if found then
    if previous.tipo<>'REVERSO' or previous.empresa_id<>p_empresa_id
       or previous.local_id<>p_local_id
       or previous.payload->>'conteoId' is distinct from p_conteo->>'id'
       or previous.payload->'cancelacion'->>'motivo' is distinct from p_cancelacion->>'motivo'
       or previous.payload->'cancelacion'->>'responsable' is distinct from p_cancelacion->>'responsable'
       or previous.payload->'cancelacion'->>'actorId' is distinct from auth.uid()::text then
      raise exception 'operation_id_conflict';
    end if;
    if coalesce((previous.payload->'resultado'->>'revertidos')::integer,0)>0
       and (not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_CANCELAR','ANULAR_ELIMINAR','LOCAL')
         or not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_REVERTIR','ANULAR_ELIMINAR','LOCAL')) then
      raise exception 'ajuste_no_autorizado';
    end if;
    return previous.payload->'resultado'||jsonb_build_object('replayed',true);
  end if;
  select * into original
    from public.stock_operaciones
   where tipo='INVENTARIO_PM12'
     and empresa_id=p_empresa_id
     and local_id=p_local_id
     and payload->'intencion'->>'id'=p_conteo->>'id'
   for update;
  if not found then
    if coalesce((p_conteo->>'ajustesAplicados')::boolean,false)
       or coalesce((p_conteo->>'ajustesPendientesRevision')::boolean,false) then
      raise exception 'conteo_legacy_requiere_revision';
    end if;
    original_id := 'pm12-ajuste-conteo:'||(p_conteo->>'id')||':'||corte;
    perform private.pm09_bloquear_operation_id_stock(original_id);
    insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
      values(original_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,'__CONTEO__',
        jsonb_build_object('intencion',p_conteo,'plan','[]'::jsonb),auth.uid())
      returning * into original;
  end if;
  if exists (
    select 1 from public.stock_espacio_operacion_detalle d
     where d.operation_id=original.operation_id
  ) or exists (
    select 1 from public.stock_espacio_movimientos sm
     where sm.operation_id=original.operation_id
  ) then
    raise exception 'cancelacion_requiere_ruta_coordinada';
  end if;
  if exists (select 1 from public.movimientos_stock where operation_id=original.operation_id) then
    if not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_CANCELAR','ANULAR_ELIMINAR','LOCAL')
       or not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_REVERTIR','ANULAR_ELIMINAR','LOCAL') then
      raise exception 'ajuste_no_autorizado';
    end if;
  elsif not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_CANCELAR','ANULAR_ELIMINAR','LOCAL') then
    raise exception 'cancelacion_no_autorizada';
  end if;
  if original.payload->'resultado'->'conteo'->>'estado'='CANCELADO' then
    raise exception 'conteo_cancelado';
  end if;
  for rec in
    select producto_id,sum(delta_almacen) da,sum(delta_piso) dp
      from public.movimientos_stock
     where operation_id=original.operation_id
     group by producto_id order by producto_id
  loop
    select * into s from public.stock_ubicacion
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id for update;
    if not found or not s.local_operable then raise exception 'stock_no_operable'; end if;
    if s.almacen-rec.da<0 or s.piso-rec.dp<0 then raise exception 'reverso_sin_cobertura'; end if;
  end loop;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id)
    values(cancel_id,'REVERSO',p_empresa_id,p_local_id,'__CONTEO__',
      jsonb_build_object(
        'conteoId',p_conteo->>'id',
        'cancelacion',jsonb_build_object(
          'motivo',p_cancelacion->>'motivo',
          'responsable',p_cancelacion->>'responsable',
          'actorId',auth.uid()::text
        )
      ),auth.uid(),original.operation_id);
  for rec in
    select producto_id,sum(delta_almacen) da,sum(delta_piso) dp
      from public.movimientos_stock where operation_id=original.operation_id
     group by producto_id order by producto_id
  loop
    update public.stock_ubicacion
       set almacen=almacen-rec.da,piso=piso-rec.dp,updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id;
  end loop;
  for m in select * from public.movimientos_stock where operation_id=original.operation_id order by id loop
    reverse_id := 'pm12-cancelar-conteo:'||(p_conteo->>'id')||':'||(m.datos->>'movimientoId');
    datos := m.datos||jsonb_build_object(
      'movimientoId',reverse_id,'operationId',cancel_id,'origen','cancelarConteo',
      'revierteMovimientoId',m.datos->>'movimientoId','cantidad',-(m.datos->>'cantidad')::numeric,
      'motivo',p_cancelacion->>'motivo'
    );
    insert into public.movimientos_stock(
      operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,
      cantidad,movimiento_original_id,datos,actor_user_id
    ) values(
      cancel_id,'REVERSO',p_empresa_id,p_local_id,m.producto_id,
      -m.delta_almacen,-m.delta_piso,-m.delta_total,m.cantidad,m.id,datos,auth.uid()
    );
    reversos := reversos||jsonb_build_array(jsonb_build_object(
      'movimientoOriginalId',m.datos->>'movimientoId','movimientoReversoId',reverse_id,
      'productoId',m.producto_id,'cantidad',-(m.datos->>'cantidad')::numeric,'tipo',m.datos->>'tipo'
    ));
  end loop;
  document := coalesce(original.payload->'resultado'->'conteo',p_conteo)||jsonb_build_object(
    'estado','CANCELADO','cancelado',true,'canceladoEn',now(),
    'motivoCancelacion',p_cancelacion->>'motivo','responsableCancelacion',p_cancelacion->>'responsable',
    'estadoAnteriorCancelacion',p_conteo->>'estado','cancelacionOperationId',cancel_id,
    'reversosCancelacion',reversos,
    'cancelacion',p_cancelacion||jsonb_build_object('reversos',reversos,'actorId',auth.uid(),'rol',private.la_rol())
  );
  result := jsonb_build_object(
    'ok',true,'replayed',false,'cancelado',true,'eliminado',false,
    'operationId',cancel_id,'revertidos',jsonb_array_length(reversos),
    'reversos',reversos,'conteo',document
  );
  update public.stock_operaciones set payload=payload||jsonb_build_object('resultado',result)
   where operation_id=cancel_id;
  update public.stock_operaciones
     set payload=jsonb_set(payload,'{resultado}',coalesce(payload->'resultado','{}'::jsonb)||jsonb_build_object('conteo',document))
   where operation_id=original.operation_id;
  return result;
end;
$$;


-- Wiring administrativo: crear plantas.
create or replace function public.crear_planta_local(
  p_id text,
  p_empresa_id text,
  p_local_id text,
  p_nombre text,
  p_orden integer default 0,
  p_descripcion text default ''
) returns public.local_plantas
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare v public.local_plantas;
begin
  if not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_ESPACIOS_CREAR','CREAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
  if nullif(btrim(coalesce(p_id,'')),'') is null then raise exception 'id_requerido'; end if;
  if nullif(btrim(coalesce(p_nombre,'')),'') is null then raise exception 'nombre_requerido'; end if;
  insert into public.local_plantas(id,empresa_id,local_id,nombre,orden,descripcion)
  values(btrim(p_id),p_empresa_id,p_local_id,btrim(p_nombre),coalesce(p_orden,0),btrim(coalesce(p_descripcion,'')))
  returning * into v;
  return v;
end;
$$;



-- Wiring administrativo: editar, desactivar y reactivar plantas.
create or replace function public.actualizar_planta_local(
  p_id text,
  p_nombre text,
  p_orden integer default null,
  p_descripcion text default null,
  p_activo boolean default null
) returns public.local_plantas
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v public.local_plantas;
begin
  select * into v
    from public.local_plantas
   where id = p_id
   for update;
  if not found then
    raise exception 'planta_no_encontrada';
  end if;
  if p_activo is false then
    if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_DESACTIVAR','ANULAR_ELIMINAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
  elsif p_activo is true then
    if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_REACTIVAR','EDITAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
  end if;
  if p_nombre is not null or p_orden is not null or p_descripcion is not null then
    if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_EDITAR','EDITAR','LOCAL') then
      raise exception 'espacios_no_autorizado';
    end if;
  elsif p_activo is null and not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_EDITAR','EDITAR','LOCAL') then
    raise exception 'espacios_no_autorizado';
  end if;
  if p_nombre is not null and nullif(btrim(p_nombre), '') is null then
    raise exception 'nombre_requerido';
  end if;
  if p_activo = false
     and exists (
       select 1
         from public.local_espacios e
        where e.empresa_id = v.empresa_id
          and e.local_id = v.local_id
          and e.planta_id = v.id
          and e.activo
     ) then
    raise exception 'planta_con_espacios_activos';
  end if;
  update public.local_plantas
     set nombre = coalesce(nullif(btrim(p_nombre), ''), nombre),
         orden = coalesce(p_orden, orden),
         descripcion = coalesce(btrim(p_descripcion), descripcion),
         activo = coalesce(p_activo, activo),
         updated_at = now()
   where id = p_id
   returning * into v;
  return v;
end;
$$;



-- Wiring administrativo: crear espacios.
create or replace function public.crear_espacio_local(
  p_id text,
  p_empresa_id text,
  p_local_id text,
  p_planta_id text default null,
  p_nombre text default null,
  p_tipo text default 'ALMACEN',
  p_ubicacion_detalle text default '',
  p_descripcion text default '',
  p_orden integer default 0
) returns public.local_espacios
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare v public.local_espacios;
begin
  if not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_ESPACIOS_CREAR','CREAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
  if nullif(btrim(coalesce(p_id,'')),'') is null then raise exception 'id_requerido'; end if;
  if nullif(btrim(coalesce(p_nombre,'')),'') is null then raise exception 'nombre_requerido'; end if;
  if p_tipo not in ('ALMACEN','VENTA','PREPARACION') then raise exception 'tipo_invalido'; end if;
  if p_planta_id is not null and not exists (
    select 1 from public.local_plantas p where p.id=p_planta_id and p.empresa_id=p_empresa_id and p.local_id=p_local_id and p.activo
  ) then raise exception 'planta_no_disponible'; end if;
  insert into public.local_espacios(id,empresa_id,local_id,planta_id,nombre,tipo,ubicacion_detalle,descripcion,orden)
  values(btrim(p_id),p_empresa_id,p_local_id,nullif(btrim(p_planta_id),''),btrim(p_nombre),p_tipo,btrim(coalesce(p_ubicacion_detalle,'')),btrim(coalesce(p_descripcion,'')),coalesce(p_orden,0))
  returning * into v;
  return v;
end;
$$;



-- Wiring administrativo: editar, desactivar y reactivar espacios.
create or replace function public.actualizar_espacio_local(
  p_id text,
  p_planta_id text default null,
  p_nombre text default null,
  p_tipo text default null,
  p_ubicacion_detalle text default null,
  p_descripcion text default null,
  p_orden integer default null,
  p_activo boolean default null
) returns public.local_espacios
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v public.local_espacios;
  v_planta_id text;
begin
  select * into v
    from public.local_espacios
   where id = p_id
   for update;
  if not found then
    raise exception 'espacio_no_encontrado';
  end if;
  if p_activo is false then
    if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_DESACTIVAR','ANULAR_ELIMINAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
  elsif p_activo is true then
    if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_REACTIVAR','EDITAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
  end if;
  if p_planta_id is not null or p_nombre is not null or p_tipo is not null
     or p_ubicacion_detalle is not null or p_descripcion is not null or p_orden is not null then
    if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_EDITAR','EDITAR','LOCAL') then
      raise exception 'espacios_no_autorizado';
    end if;
  elsif p_activo is null and not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_EDITAR','EDITAR','LOCAL') then
    raise exception 'espacios_no_autorizado';
  end if;
  if p_nombre is not null and nullif(btrim(p_nombre), '') is null then
    raise exception 'nombre_requerido';
  end if;
  if p_tipo is not null and p_tipo not in ('ALMACEN','VENTA','PREPARACION') then
    raise exception 'tipo_invalido';
  end if;
  v_planta_id := nullif(btrim(coalesce(p_planta_id, '')), '');
  if v_planta_id is not null
     and not exists (
       select 1
         from public.local_plantas p
        where p.id = v_planta_id
          and p.empresa_id = v.empresa_id
          and p.local_id = v.local_id
          and p.activo
     ) then
    raise exception 'planta_no_disponible';
  end if;
  update public.local_espacios
     set planta_id = case when p_planta_id is null then planta_id else v_planta_id end,
         nombre = coalesce(nullif(btrim(p_nombre), ''), nombre),
         tipo = coalesce(p_tipo, tipo),
         ubicacion_detalle = coalesce(btrim(p_ubicacion_detalle), ubicacion_detalle),
         descripcion = coalesce(btrim(p_descripcion), descripcion),
         orden = coalesce(p_orden, orden),
         activo = coalesce(p_activo, activo),
         updated_at = now()
   where id = p_id
   returning * into v;
  return v;
end;
$$;

-- Wiring administrativo: eliminar espacios.
create or replace function public.eliminar_espacio_local(p_id text)
returns boolean
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare v public.local_espacios;
begin
  select * into v from public.local_espacios where id=p_id for update;
  if not found then raise exception 'espacio_no_encontrado'; end if;
  if not private.pm12_permiso_espacios(v.empresa_id,v.local_id,'PM12_ESPACIOS_ELIMINAR','ANULAR_ELIMINAR','LOCAL') then raise exception 'espacios_no_autorizado'; end if;
  if exists(select 1 from public.stock_espacio_saldo s where s.empresa_id=v.empresa_id and s.local_id=v.local_id and s.espacio_id=v.id and s.cantidad<>0) then raise exception 'espacio_con_stock'; end if;
  delete from public.local_espacios where id=v.id;
  return true;
end;
$$;



-- Wiring documental: cerrar conteos.
create or replace function public.pm12_cerrar_conteo(p_empresa_id text, p_local_id text, p_conteo jsonb)
returns jsonb
language plpgsql security definer
set search_path='public','auth','private','pg_temp'
as $$
declare
  v_id text;
  v_responsable_id text;
  v_responsable_nombre text;
  v_responsable_coincidencias integer;
  v_cerrado_en timestamptz;
  v_empleado public.empleados%rowtype;
  v_existente public.pm12_conteo_cierres%rowtype;
  v_conteo jsonb;
  v_cierre jsonb;
  v_responsables jsonb;
  v_audit_id text;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) or not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_CONTEO_CERRAR','EDITAR','LOCAL') then raise exception 'cierre_no_autorizado'; end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos' or not coalesce(private.la_tiene_empresa(p_empresa_id),false) or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then raise exception 'contexto_no_autorizado'; end if;
  if jsonb_typeof(p_conteo) is distinct from 'object' then raise exception 'conteo_invalido'; end if;
  v_id:=nullif(btrim(p_conteo->>'id'),'');
  if v_id is null or p_conteo->>'empresaId' is distinct from p_empresa_id or p_conteo->>'localId' is distinct from p_local_id or coalesce((p_conteo->>'completado')::boolean,false) is not true or coalesce(p_conteo->>'estado','') not in ('COMPLETADO','PARCIAL') then raise exception 'conteo_invalido'; end if;
  v_responsable_id:=coalesce(nullif(btrim(p_conteo->'cierre'->>'responsableId'),''),nullif(btrim(p_conteo->'responsables'->>'contadoPorId'),''));
  v_responsable_nombre:=coalesce(nullif(btrim(p_conteo->'cierre'->>'responsableNombre'),''),nullif(btrim(p_conteo->'cierre'->>'actorNombre'),''),nullif(btrim(p_conteo->'responsables'->>'contadoPor'),''));
  if v_responsable_id is null and v_responsable_nombre is null then raise exception 'responsable_obligatorio'; end if;
  if v_responsable_id is null then
    select count(*) into v_responsable_coincidencias
      from public.empleados
     where empresa_id=p_empresa_id and local_id=p_local_id and estado='activo'
       and lower(btrim(nombre))=lower(btrim(v_responsable_nombre));
    if v_responsable_coincidencias <> 1 then raise exception 'responsable_no_valido'; end if;
    select id into v_responsable_id
      from public.empleados
     where empresa_id=p_empresa_id and local_id=p_local_id and estado='activo'
       and lower(btrim(nombre))=lower(btrim(v_responsable_nombre));
  end if;
  select * into v_empleado from public.empleados where id=v_responsable_id and empresa_id=p_empresa_id and local_id=p_local_id and estado='activo' for share;
  if not found then raise exception 'responsable_no_valido'; end if;
  v_responsable_nombre:=coalesce(v_responsable_nombre,v_empleado.nombre);
  if v_responsable_nombre is distinct from v_empleado.nombre then raise exception 'responsable_no_valido'; end if;

  perform private.pm12_bloquear_conteo_documental(p_empresa_id,p_local_id,v_id);
  select * into v_existente from public.pm12_conteo_cierres where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=v_id for update;
  v_cerrado_en:=coalesce(nullif(p_conteo->>'cerradoEn','')::timestamptz,v_existente.cerrado_en,now());
  v_responsables:=coalesce(p_conteo->'responsables','{}'::jsonb)||jsonb_build_object('contadoPorId',v_empleado.id,'contadoPor',v_empleado.nombre);
  v_cierre:=coalesce(p_conteo->'cierre','{}'::jsonb)||jsonb_build_object('actorId',v_empleado.id,'actorNombre',v_empleado.nombre,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en);
  v_conteo:=p_conteo||jsonb_build_object('empresaId',p_empresa_id,'localId',p_local_id,'completado',true,'cerradoEn',v_cerrado_en,'responsables',v_responsables,'cierre',v_cierre);
  if found then
    if v_existente.conteo is distinct from v_conteo then raise exception 'operation_id_conflict'; end if;
    return jsonb_build_object('ok',true,'replayed',true,'conteo',v_existente.conteo,'responsableId',v_existente.responsable_id,'responsableNombre',v_existente.responsable_nombre,'cerradoEn',v_existente.cerrado_en);
  end if;
  insert into public.pm12_conteo_cierres(empresa_id,local_id,conteo_id,conteo,responsable_id,responsable_nombre,actor_user_id,cerrado_en)
  values(p_empresa_id,p_local_id,v_id,v_conteo,v_empleado.id,v_empleado.nombre,auth.uid(),v_cerrado_en);
  v_audit_id:='pm12-cierre-conteo:'||p_empresa_id||':'||p_local_id||':'||v_id;
  insert into public.auditoria_registro(id,fecha,datos,empresa_id,local_id,actor_user_id)
  values(v_audit_id,current_date,jsonb_build_object('accion','Finalizar conteo','conteoId',v_id,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en,'estado',v_conteo->>'estado'),p_empresa_id,p_local_id,auth.uid()) on conflict(id) do nothing;
  return jsonb_build_object('ok',true,'replayed',false,'conteo',v_conteo,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en);
end;
$$;

-- Wiring documental: cancelar conteos documentales.
create or replace function public.pm12_cancelar_conteo(p_empresa_id text, p_local_id text, p_conteo_id text, p_cancelacion jsonb)
returns jsonb
language plpgsql security definer
set search_path='public','auth','private','pg_temp'
as $$
declare
  v_existente public.pm12_conteo_cierres%rowtype;
  v_documento jsonb;
  v_motivo text;
  v_responsable text;
  v_cancelado_en timestamptz;
  v_audit_id text;
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) or not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_CANCELAR','ANULAR_ELIMINAR','LOCAL') then raise exception 'cancelacion_no_autorizada'; end if;
  if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos' or nullif(btrim(p_conteo_id),'') is null or not coalesce(private.la_tiene_empresa(p_empresa_id),false) or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then raise exception 'contexto_no_autorizado'; end if;
  if jsonb_typeof(p_cancelacion) is distinct from 'object' then raise exception 'cancelacion_incompleta'; end if;
  v_motivo:=nullif(btrim(p_cancelacion->>'motivo'),'');
  v_responsable:=nullif(btrim(p_cancelacion->>'responsable'),'');
  if v_motivo is null or v_responsable is null then raise exception 'cancelacion_incompleta'; end if;

  perform private.pm12_bloquear_conteo_documental(p_empresa_id,p_local_id,p_conteo_id);
  select * into v_existente from public.pm12_conteo_cierres where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_conteo_id for update;
  if not found then raise exception 'conteo_no_encontrado'; end if;
  v_documento:=v_existente.conteo;
  if coalesce(v_documento->>'estado','')='CANCELADO' then
    if v_documento->'cancelacion'->>'motivo' is distinct from v_motivo or v_documento->'cancelacion'->>'responsable' is distinct from v_responsable then raise exception 'operation_id_conflict'; end if;
    return jsonb_build_object('ok',true,'replayed',true,'cancelado',true,'conteo',v_documento);
  end if;
  if coalesce((v_documento->>'ajustesAplicados')::boolean,false) or nullif(v_documento->>'ajustesOperationId','') is not null
     or exists (select 1 from public.stock_operaciones o where o.empresa_id=p_empresa_id and o.local_id=p_local_id and o.tipo='INVENTARIO_PM12' and o.producto_id='__CONTEO__' and o.payload->'intencion'->>'id'=p_conteo_id) then
    raise exception 'conteo_ya_aplicado';
  end if;
  v_cancelado_en:=now();
  v_documento:=v_documento||jsonb_build_object('estado','CANCELADO','cancelado',true,'canceladoEn',v_cancelado_en,'motivoCancelacion',v_motivo,'responsableCancelacion',v_responsable,'cancelacion',p_cancelacion||jsonb_build_object('actorId',auth.uid(),'canceladoEn',v_cancelado_en));
  update public.pm12_conteo_cierres set conteo=v_documento,updated_at=v_cancelado_en where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=p_conteo_id;
  v_audit_id:='pm12-cancelar-conteo:'||p_empresa_id||':'||p_local_id||':'||p_conteo_id;
  insert into public.auditoria_registro(id,fecha,datos,empresa_id,local_id,actor_user_id)
  values(v_audit_id,current_date,jsonb_build_object('accion','Cancelar conteo','conteoId',p_conteo_id,'motivo',v_motivo,'responsable',v_responsable,'canceladoEn',v_cancelado_en),p_empresa_id,p_local_id,auth.uid()) on conflict(id) do nothing;
  return jsonb_build_object('ok',true,'replayed',false,'cancelado',true,'conteo',v_documento);
end;
$$;

-- Wiring transaccional: los movimientos espaciales administrativos.
create or replace function public.registrar_movimiento_stock_espacio(
  p_operation_id text,
  p_tipo text,
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_espacio_id text,
  p_delta numeric,
  p_linea_id text default '0',
  p_datos jsonb default '{}'::jsonb,
  p_movimiento_original_id bigint default null
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v public.stock_espacio_movimientos;
  s public.stock_espacio_saldo;
  v_payload jsonb;
begin
  if auth.uid() is null then
    raise exception 'stock_no_autorizado';
  end if;
  if p_tipo not in ('RECEPCION','SALIDA_MANUAL','INVENTARIO_PM12','VENTA','REVERSO') then
    raise exception 'tipo_movimiento_invalido';
  end if;
  -- Esta RPC es un escritor de bajo nivel espacial. Las operaciones que
  -- conviven con stock_ubicacion y movimientos_stock deben pasar por sus
  -- rutas coordinadas (recepción, salida, inventario, venta o reversión);
  -- aceptar aquí solo el ledger espacial dejaría dos saldos divergentes.
  raise exception 'ruta_coordinada_requerida';
  if p_tipo = 'VENTA' then
    if not private.pm07_puede_vender() then raise exception 'stock_no_autorizado'; end if;
  elsif p_tipo in ('RECEPCION','SALIDA_MANUAL','INVENTARIO_PM12') then
    if not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_AJUSTAR','EDITAR','LOCAL') then
      raise exception 'stock_no_autorizado';
    end if;
  elsif p_tipo = 'REVERSO' then
    if not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_REVERTIR','ANULAR_ELIMINAR','LOCAL') then
      raise exception 'stock_no_autorizado';
    end if;
  else
    raise exception 'tipo_movimiento_invalido';
  end if;
  if not private.la_tiene_empresa(p_empresa_id)
     or not private.la_tiene_local(p_empresa_id, p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if p_operation_id is null or nullif(btrim(p_operation_id), '') is null then
    raise exception 'operation_id_requerido';
  end if;
  if p_delta = 0 then raise exception 'cantidad_invalida'; end if;
  if p_tipo = 'RECEPCION' and p_delta < 0 then raise exception 'sentido_invalido'; end if;
  if p_tipo in ('SALIDA_MANUAL','VENTA') and p_delta > 0 then raise exception 'sentido_invalido'; end if;
  if not exists (
    select 1 from public.local_espacios e
     where e.id = p_espacio_id
       and e.empresa_id = p_empresa_id
       and e.local_id = p_local_id
       and e.activo
  ) then
    raise exception 'espacio_no_disponible';
  end if;
  if not exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacio_no_activo';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(format('%s:%s:%s:%s',p_empresa_id,p_local_id,p_producto_id,p_espacio_id),0)
  );
  v_payload := jsonb_build_object(
    'tipo', p_tipo, 'empresa_id', p_empresa_id, 'local_id', p_local_id,
    'producto_id', p_producto_id, 'espacio_id', p_espacio_id,
    'delta', p_delta, 'linea_id', coalesce(p_linea_id,'0'),
    'datos', coalesce(p_datos,'{}'::jsonb),
    'movimiento_original_id', p_movimiento_original_id
  );
  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id
  )
  values(
    p_operation_id,p_tipo,p_empresa_id,p_local_id,p_producto_id,v_payload,auth.uid()
  )
  on conflict (operation_id) do nothing;
  if not exists (
    select 1 from public.stock_operaciones o
     where o.operation_id=p_operation_id
       and o.tipo=p_tipo
       and o.empresa_id=p_empresa_id
       and o.local_id=p_local_id
       and o.producto_id=p_producto_id
       and o.payload=v_payload
  ) then
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  )
  values(
    p_operation_id,v_payload,jsonb_build_object('espacio_id',p_espacio_id,'delta',p_delta)
  )
  on conflict (operation_id) do nothing;
  select * into v
    from public.stock_espacio_movimientos
   where operation_id = p_operation_id
     and linea_id = coalesce(nullif(btrim(p_linea_id),''),'0')
     and espacio_id = p_espacio_id
   for update;
  if found then
    if v.tipo = p_tipo and v.delta_cantidad = p_delta
       and v.datos = coalesce(p_datos,'{}'::jsonb)
       and v.movimiento_original_id is not distinct from p_movimiento_original_id then
      select * into s from public.stock_espacio_saldo
       where empresa_id=p_empresa_id and local_id=p_local_id
         and espacio_id=p_espacio_id and producto_id=p_producto_id;
      return jsonb_build_object('ok',true,'replayed',true,'movimiento',to_jsonb(v),'saldo',to_jsonb(s));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  s := private.stock_espacio_aplicar_delta(
    p_empresa_id,p_local_id,p_espacio_id,p_producto_id,p_delta
  );
  insert into public.stock_espacio_movimientos(
    operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,
    delta_cantidad,cantidad,movimiento_original_id,datos,actor_user_id
  )
  values(
    p_operation_id,coalesce(nullif(btrim(p_linea_id),''),'0'),p_tipo,
    p_empresa_id,p_local_id,p_producto_id,p_espacio_id,
    p_delta,abs(p_delta),p_movimiento_original_id,coalesce(p_datos,'{}'::jsonb),auth.uid()
  )
  returning * into v;
  return jsonb_build_object('ok',true,'replayed',false,'movimiento',to_jsonb(v),'saldo',to_jsonb(s));
end;
$$;



-- Wiring transaccional: los traspasos internos.
create or replace function public.trasladar_stock_espacio(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_espacio_origen_id text,
  p_espacio_destino_id text,
  p_cantidad numeric,
  p_linea_id text default '0',
  p_datos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v_origen public.stock_espacio_movimientos;
  v_destino public.stock_espacio_movimientos;
  existing_op public.stock_operaciones%rowtype;
  s_origen public.stock_espacio_saldo;
  s_destino public.stock_espacio_saldo;
  ubicacion public.stock_ubicacion%rowtype;
  movimiento_legacy public.movimientos_stock%rowtype;
  v_linea text := coalesce(nullif(btrim(p_linea_id),''),'0');
  v_payload jsonb;
  v_bucket_origen text;
  v_bucket_destino text;
  v_delta_almacen numeric := 0;
  v_delta_piso numeric := 0;
  v_datos jsonb := coalesce(p_datos,'{}'::jsonb);
  v_asignacion jsonb;
begin
  if auth.uid() is null or not private.pm12_permiso_espacios(p_empresa_id,p_local_id,'PM12_STOCK_TRASPASAR','CREAR','LOCAL') then
    raise exception 'traslado_no_autorizado';
  end if;
  if not private.la_tiene_local(p_empresa_id,p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if p_espacio_origen_id = p_espacio_destino_id or p_cantidad <= 0 then
    raise exception 'traslado_invalido';
  end if;
  v_payload := jsonb_build_object(
    'empresa_id',p_empresa_id,'local_id',p_local_id,'producto_id',p_producto_id,
    'espacio_origen_id',p_espacio_origen_id,'espacio_destino_id',p_espacio_destino_id,
    'cantidad',p_cantidad,'linea_id',v_linea,'datos',v_datos
  );
  perform pg_advisory_xact_lock(
    hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_producto_id),0)
  );
  select * into existing_op
    from public.stock_operaciones
   where operation_id=p_operation_id
   for update;
  if found then
    if existing_op.tipo <> 'TRASLADO_INTERNO'
       or existing_op.empresa_id <> p_empresa_id
       or existing_op.local_id <> p_local_id
       or existing_op.producto_id <> p_producto_id
       or existing_op.payload is distinct from v_payload then
      raise exception 'operation_id_conflict';
    end if;
    select * into v_origen from public.stock_espacio_movimientos
     where operation_id=p_operation_id and linea_id='origen:'||v_linea and espacio_id=p_espacio_origen_id
     for update;
    select * into v_destino from public.stock_espacio_movimientos
     where operation_id=p_operation_id and linea_id='destino:'||v_linea and espacio_id=p_espacio_destino_id
     for update;
    if v_origen.id is null or v_destino.id is null
       or v_origen.delta_cantidad is distinct from -p_cantidad
       or v_destino.delta_cantidad is distinct from p_cantidad then
      raise exception 'operation_id_conflict';
    end if;
    select d.asignacion_confirmada into v_asignacion
      from public.stock_espacio_operacion_detalle d
     where d.operation_id=p_operation_id;
    if jsonb_typeof(v_asignacion) is distinct from 'object'
       or v_asignacion->>'origen' is null
       or v_asignacion->>'destino' is null
       or not (v_asignacion ? 'delta_almacen')
       or not (v_asignacion ? 'delta_piso') then
      raise exception 'operation_id_conflict';
    end if;
    v_delta_almacen := coalesce((v_asignacion->>'delta_almacen')::numeric,0);
    v_delta_piso := coalesce((v_asignacion->>'delta_piso')::numeric,0);
    select * into movimiento_legacy
      from public.movimientos_stock
     where operation_id=p_operation_id and tipo='TRASLADO_INTERNO'
     order by id desc
     limit 1;
    if (v_delta_almacen <> 0 or v_delta_piso <> 0) and movimiento_legacy.id is null then
      raise exception 'operation_id_conflict';
    end if;
    if v_delta_almacen = 0 and v_delta_piso = 0
       and (v_origen.movimiento_stock_id is not null or v_destino.movimiento_stock_id is not null) then
      raise exception 'operation_id_conflict';
    end if;
    if movimiento_legacy.id is not null then
      if movimiento_legacy.empresa_id <> p_empresa_id
         or movimiento_legacy.local_id <> p_local_id
         or movimiento_legacy.producto_id <> p_producto_id
         or movimiento_legacy.delta_almacen is distinct from v_delta_almacen
         or movimiento_legacy.delta_piso is distinct from v_delta_piso
         or v_origen.movimiento_stock_id is distinct from movimiento_legacy.id
         or v_destino.movimiento_stock_id is distinct from movimiento_legacy.id then
        raise exception 'operation_id_conflict';
      end if;
    end if;
    select * into s_origen from public.stock_espacio_saldo
     where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=p_espacio_origen_id and producto_id=p_producto_id;
    select * into s_destino from public.stock_espacio_saldo
     where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=p_espacio_destino_id and producto_id=p_producto_id;
    return jsonb_build_object(
      'ok',true,'replayed',true,
      'origen',to_jsonb(v_origen),'destino',to_jsonb(v_destino),
      'saldo_origen',to_jsonb(s_origen),'saldo_destino',to_jsonb(s_destino),
      'proyeccion',jsonb_build_object(
        'delta_almacen',v_delta_almacen,'delta_piso',v_delta_piso,
        'movimiento_stock_id',nullif(movimiento_legacy.id,0)
      )
    );
  end if;
  if not exists (
    select 1 from public.local_espacios e
     where e.id in (p_espacio_origen_id,p_espacio_destino_id)
       and e.empresa_id=p_empresa_id and e.local_id=p_local_id and e.activo
     group by e.empresa_id,e.local_id
     having count(*)=2
  ) then
    raise exception 'espacio_no_disponible';
  end if;
  if not exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacio_no_activo';
  end if;
  if (
    select count(*) from public.stock_producto_espacios pe
     where pe.empresa_id=p_empresa_id
       and pe.local_id=p_local_id
       and pe.producto_id=p_producto_id
       and pe.espacio_id in (p_espacio_origen_id,p_espacio_destino_id)
       and pe.activo
  ) <> 2 then
    raise exception 'producto_espacio_no_configurado';
  end if;
  select c.cubeta into v_bucket_origen
    from public.stock_espacio_cubeta_compatibilidad c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id
     and c.espacio_id=p_espacio_origen_id and c.activo
     and c.cubeta in ('ALMACEN','VENTA')
   order by c.cubeta
   limit 1;
  select c.cubeta into v_bucket_destino
    from public.stock_espacio_cubeta_compatibilidad c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id
     and c.espacio_id=p_espacio_destino_id and c.activo
     and c.cubeta in ('ALMACEN','VENTA')
   order by c.cubeta
   limit 1;
  if v_bucket_origen is null or v_bucket_destino is null then
    raise exception 'traslado_proyeccion_ambigua';
  end if;
  if v_bucket_origen='ALMACEN' and v_bucket_destino='VENTA' then
    v_delta_almacen := -p_cantidad;
    v_delta_piso := p_cantidad;
  elsif v_bucket_origen='VENTA' and v_bucket_destino='ALMACEN' then
    v_delta_almacen := p_cantidad;
    v_delta_piso := -p_cantidad;
  end if;
  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id
  )
  values(
    p_operation_id,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,
    v_payload,
    auth.uid()
  )
  on conflict (operation_id) do nothing;
  if not exists (
    select 1 from public.stock_operaciones o
     where o.operation_id=p_operation_id and o.tipo='TRASLADO_INTERNO'
       and o.empresa_id=p_empresa_id and o.local_id=p_local_id
       and o.producto_id=p_producto_id and o.payload=v_payload
  ) then
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  )
  values(
    p_operation_id,
    v_payload,
    jsonb_build_object('origen',p_espacio_origen_id,'destino',p_espacio_destino_id,
      'cubeta_origen',v_bucket_origen,'cubeta_destino',v_bucket_destino,
      'delta_almacen',v_delta_almacen,'delta_piso',v_delta_piso)
  )
  on conflict (operation_id) do nothing;
  perform pg_advisory_xact_lock(
    hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_producto_id),0)
  );
  select * into v_origen from public.stock_espacio_movimientos
   where operation_id=p_operation_id and linea_id='origen:'||v_linea and espacio_id=p_espacio_origen_id
   for update;
  select * into v_destino from public.stock_espacio_movimientos
   where operation_id=p_operation_id and linea_id='destino:'||v_linea and espacio_id=p_espacio_destino_id
   for update;
  if v_origen.id is not null or v_destino.id is not null then
    if v_origen.id is not null and v_destino.id is not null
       and v_origen.delta_cantidad=-p_cantidad
       and v_destino.delta_cantidad=p_cantidad then
      select * into s_origen from public.stock_espacio_saldo
       where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=p_espacio_origen_id and producto_id=p_producto_id;
      select * into s_destino from public.stock_espacio_saldo
       where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=p_espacio_destino_id and producto_id=p_producto_id;
      select * into movimiento_legacy
        from public.movimientos_stock
       where operation_id=p_operation_id and tipo='TRASLADO_INTERNO'
       order by id desc
       limit 1;
      return jsonb_build_object(
        'ok',true,'replayed',true,
        'origen',to_jsonb(v_origen),'destino',to_jsonb(v_destino),
        'saldo_origen',to_jsonb(s_origen),'saldo_destino',to_jsonb(s_destino),
        'proyeccion',jsonb_build_object(
          'delta_almacen',v_delta_almacen,'delta_piso',v_delta_piso,
          'movimiento_stock_id',nullif(movimiento_legacy.id,0)
        )
      );
    end if;
    raise exception 'operation_id_conflict';
  end if;
  select * into ubicacion
    from public.stock_ubicacion
   where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id
   for update;
  if not found or not ubicacion.local_operable then
    raise exception 'stock_no_operable';
  end if;
  if ubicacion.almacen + v_delta_almacen < 0 or ubicacion.piso + v_delta_piso < 0 then
    raise exception 'stock_insuficiente_proyeccion';
  end if;
  select * into s_origen from public.stock_espacio_saldo
   where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=p_espacio_origen_id and producto_id=p_producto_id
   for update;
  if not found or s_origen.cantidad < p_cantidad then
    raise exception 'stock_insuficiente_espacio';
  end if;
  if v_delta_almacen <> 0 or v_delta_piso <> 0 then
    update public.stock_ubicacion
       set almacen=almacen+v_delta_almacen,piso=piso+v_delta_piso,updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id;
    insert into public.movimientos_stock(
      operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,
      delta_total,cantidad,datos,actor_user_id
    ) values (
      p_operation_id,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,
      v_delta_almacen,v_delta_piso,v_delta_almacen+v_delta_piso,p_cantidad,
      v_payload||jsonb_build_object('cubeta_origen',v_bucket_origen,'cubeta_destino',v_bucket_destino),auth.uid()
    ) returning * into movimiento_legacy;
  end if;
  insert into public.stock_espacio_saldo(
    empresa_id,local_id,espacio_id,producto_id,cantidad,minimo,fraccionable,precision_cantidad,es_principal
  )
  values(
    p_empresa_id,p_local_id,p_espacio_destino_id,p_producto_id,0,
    s_origen.minimo,s_origen.fraccionable,s_origen.precision_cantidad,false
  )
  on conflict (empresa_id,local_id,espacio_id,producto_id) do nothing;
  s_origen := private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,p_espacio_origen_id,p_producto_id,-p_cantidad);
  s_destino := private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,p_espacio_destino_id,p_producto_id,p_cantidad,s_origen.minimo,s_origen.fraccionable,s_origen.precision_cantidad);
  insert into public.stock_espacio_movimientos(
    operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id
  )
  values(
    p_operation_id,'origen:'||v_linea,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,p_espacio_origen_id,-p_cantidad,p_cantidad,nullif(movimiento_legacy.id,0),v_datos,auth.uid()
  )
  returning * into v_origen;
  insert into public.stock_espacio_movimientos(
    operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,movimiento_stock_id,datos,actor_user_id
  )
  values(
    p_operation_id,'destino:'||v_linea,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,p_espacio_destino_id,p_cantidad,p_cantidad,nullif(movimiento_legacy.id,0),v_datos,auth.uid()
  )
  returning * into v_destino;
  return jsonb_build_object('ok',true,'replayed',false,'origen',to_jsonb(v_origen),'destino',to_jsonb(v_destino),'saldo_origen',to_jsonb(s_origen),'saldo_destino',to_jsonb(s_destino), 'proyeccion',jsonb_build_object('delta_almacen',v_delta_almacen,'delta_piso',v_delta_piso,'movimiento_stock_id',nullif(movimiento_legacy.id,0)));
end;
$$;
-- ===== END 20261218260000_espacios_locales_pm12_permisos_cargos.sql =====

do $postflight$
declare
  v_mal text[] := array[]::text[];
  r record;
  v_md5 text;
begin
  -- Cada función que deja el tramo debe tener exactamente el cuerpo ensayado.
  for r in select * from (values
    ('private.abc_stock_consumir_linea(public.pedido_lineas,text,text)', 'd961875b416ae6ee51781ee6e948a3cf'),
    ('private.abc_stock_revertir_linea(public.pedido_lineas,text)', 'ba97f14db58a59076ae087c9ad261e3d'),
    ('private.pm12_bloquear_conteo_documental(text,text,text)', '59cf23dfecdf0bb5fbc999d67cd3741f'),
    ('private.pm12_bloquear_devolucion_espacial()', 'c253a24061182ed539e9a73e9fb40b17'),
    ('private.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb)', 'b354900143017865bd18009be21aab4d'),
    ('private.pm12_normalizar_intencion_conteo(jsonb)', '1077cb8caa0fc2d9fcefddceb64c60e6'),
    ('private.pm12_permiso_espacios(text,text,text,text,text)', 'b2adf8a47740d5f35aabcc2a1c975e04'),
    ('private.pm12_rechazar_aplicacion_conteo_cancelado()', '7c87a3bfb08bcccbb610d7d5896e3986'),
    ('private.pm12_registrar_venta_espacial(text,text,text,text,numeric,numeric,numeric,bigint,jsonb)', 'cfecd30438f136c77c780cd3f75184e3'),
    ('private.pm12_resolver_permiso_espacios(text,text,text,text,text,text)', '3d4e4faa567c36c8be39539dc333517f'),
    ('private.pm12_revertir_venta_espacial(text,text,text)', '3c190083f3317034e3adfe4741debebd'),
    ('public.abc_consultar_estado_stock_cierre(text,text,uuid)', 'e9ed95d5004f726ff1d14769f8f8afc8'),
    ('public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean)', 'caa09e3e758b5c8b57a97eacf5f78f65'),
    ('public.actualizar_planta_local(text,text,integer,text,boolean)', 'b098812d512202d4a183b03d9b507e57'),
    ('public.configurar_espacio_cubeta(text,text,text,text,boolean)', '2e5e0301f9c1c7d3bb4a3179c5c77bce'),
    ('public.crear_espacio_local(text,text,text,text,text,text,text,text,integer)', '64f8aab9d68ee60020470786ca9fe7ab'),
    ('public.crear_planta_local(text,text,text,text,integer,text)', '3214944c2b387ce5b7429f7b2e3de37a'),
    ('public.eliminar_espacio_local(text)', '6fd7bc5024e2c7eebf9f6fbeca752387'),
    ('public.pm12_cancelar_conteo_stock_espacios(text,text,jsonb,jsonb)', 'd9d7e7e5cbfdd5838ba6f849947a212c'),
    ('public.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb)', '7a9229d2c9d47897d7ca3e6b178bfa68'),
    ('public.pm12_cancelar_conteo(text,text,text,jsonb)', '225036f9738a339c50b78c4100c950df'),
    ('public.pm12_cerrar_conteo(text,text,jsonb)', 'b4d5bf76f186bf7c0d346b920fdc73c1'),
    ('public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb)', '68effb0e6baec48e6f772fd596101caa'),
    ('public.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb)', '168d18d3b77af096392521cbea3de876'),
    ('public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb)', 'f79fa413c93aad95c3fa7e71ea8d53a7'),
    ('public.registrar_movimiento_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb,bigint)', '4f450624a9b0ec6c372a3213031f60b0'),
    ('public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text)', '18544a7633262d17066c6c3f5512a669'),
    ('public.registrar_venta_stock_carrito(text,text,text,jsonb,jsonb)', 'a1c9604b9aca34541ee568a22a8daa5d'),
    ('public.registrar_venta_stock(text,text,text,text,numeric,jsonb)', '38c87c6bac903cc8372085964cdf780f'),
    ('public.revertir_operacion_stock_espacio(text,text,jsonb)', 'e79c56c3b6f82d61e59545d68660763b'),
    ('public.revertir_venta_stock_carrito(text,text,text)', 'f7202b70df34c71a20cf0c7b851e8add'),
    ('public.revertir_venta_stock(text,text,text)', '694ad65ad432b3725c47b9ca46ccdcee'),
    ('public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb)', '6953dc72cc051a47037654f3efcc106d')
  ) e(sig, md5) loop
    select md5(p.prosrc) into v_md5 from pg_proc p where p.oid = to_regprocedure(r.sig);
    if v_md5 is distinct from r.md5 then v_mal := array_append(v_mal, r.sig); end if;
  end loop;
  -- Tablas nuevas con RLS activo y sin permisos para anon.
  foreach v_md5 in array array['public.stock_espacio_cubeta_compatibilidad']::text[] loop
    if to_regclass(v_md5) is null then v_mal := array_append(v_mal, 'falta:' || v_md5);
    elsif not (select c.relrowsecurity from pg_class c where c.oid = to_regclass(v_md5)) then v_mal := array_append(v_mal, 'sin_rls:' || v_md5);
    elsif has_table_privilege('anon', v_md5, 'select,insert,update,delete') then v_mal := array_append(v_mal, 'anon:' || v_md5);
    end if;
  end loop;
  -- Ninguna función del tramo ejecutable por anon.
  for r in select x.sig from (values ('private.abc_stock_consumir_linea(public.pedido_lineas,text,text)'),('private.abc_stock_revertir_linea(public.pedido_lineas,text)'),('private.pm12_bloquear_conteo_documental(text,text,text)'),('private.pm12_bloquear_devolucion_espacial()'),('private.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb)'),('private.pm12_normalizar_intencion_conteo(jsonb)'),('private.pm12_permiso_espacios(text,text,text,text,text)'),('private.pm12_rechazar_aplicacion_conteo_cancelado()'),('private.pm12_registrar_venta_espacial(text,text,text,text,numeric,numeric,numeric,bigint,jsonb)'),('private.pm12_resolver_permiso_espacios(text,text,text,text,text,text)'),('private.pm12_revertir_venta_espacial(text,text,text)'),('public.abc_consultar_estado_stock_cierre(text,text,uuid)'),('public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean)'),('public.actualizar_planta_local(text,text,integer,text,boolean)'),('public.configurar_espacio_cubeta(text,text,text,text,boolean)'),('public.crear_espacio_local(text,text,text,text,text,text,text,text,integer)'),('public.crear_planta_local(text,text,text,text,integer,text)'),('public.eliminar_espacio_local(text)'),('public.pm12_cancelar_conteo_stock_espacios(text,text,jsonb,jsonb)'),('public.pm12_cancelar_conteo_stock(text,text,jsonb,jsonb)'),('public.pm12_cancelar_conteo(text,text,text,jsonb)'),('public.pm12_cerrar_conteo(text,text,jsonb)'),('public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb)'),('public.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb)'),('public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb)'),('public.registrar_movimiento_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb,bigint)'),('public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text)'),('public.registrar_venta_stock_carrito(text,text,text,jsonb,jsonb)'),('public.registrar_venta_stock(text,text,text,text,numeric,jsonb)'),('public.revertir_operacion_stock_espacio(text,text,jsonb)'),('public.revertir_venta_stock_carrito(text,text,text)'),('public.revertir_venta_stock(text,text,text)'),('public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb)')) x(sig) loop
    if has_function_privilege('anon', to_regprocedure(r.sig), 'execute') then v_mal := array_append(v_mal, 'anon_exec:' || r.sig); end if;
  end loop;
  if cardinality(v_mal) > 0 then
    raise exception 'ESPACIOS_PROD_T02_POSTFLIGHT_FALLO:%', array_to_string(v_mal, ',');
  end if;
end $postflight$;

commit;
