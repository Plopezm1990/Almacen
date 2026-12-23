-- INV-06 (auditoría de Inventario, 22/12/2026): el conteo respeta las ventas hechas entre contar
-- y aplicar el ajuste.
--
-- Antes, el ajuste se calculaba contra el stock del momento de aplicar. Lo vendido después de contar
-- se «deshacía» (simulación S24: contar 133, vender 5, aplicar → volvía a 133).
--
-- Cambia solo private.pm12_confirmar_ajuste_stock (conteo por producto; el conteo por espacios tiene
-- su propia función y no cambia). Si una línea trae contadoEn:
--   · su base debe ser el stock de ese momento: stock actual menos los movimientos posteriores;
--     si no coincide, stock_base_obsoleto (como antes) y no cambia nada;
--   · el ajuste es conteo − base, y se suma a lo que ha pasado después.
-- Sin contadoEn se comporta exactamente igual que antes. Permisos y firma no cambian.

do $$
begin
  if to_regprocedure('private.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb)') is null then
    raise exception 'INV06_PREFLIGHT:falta_funcion';
  end if;
  if (select md5(p.prosrc) from pg_proc p
       where p.oid = 'private.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb)'::regprocedure)
     is distinct from '2723d31224a33c244a0b666e0bec14fa' then
    raise exception 'INV06_PREFLIGHT:definicion_distinta';
  end if;
end $$;

create or replace function private.pm12_confirmar_ajuste_stock(
  p_operation_id text, p_empresa_id text, p_local_id text,
  p_intencion jsonb, p_plan jsonb, p_bases jsonb
) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  op public.stock_operaciones%rowtype;
  s public.stock_ubicacion%rowtype;
  b jsonb; m jsonb; result jsonb; records jsonb := '[]'::jsonb;
  new_total numeric; new_piso numeric; dt numeric; dp numeric;
  adjusted integer; identity text; intent jsonb; target numeric; ambito text; expected_dt numeric; expected_dp numeric;
  -- INV-06: stock at the moment each line was counted.
  base_total numeric; base_piso numeric; after_t numeric; after_p numeric; contado_en timestamptz;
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
  -- The same global lock used by the existing stock RPCs, including cross-ledger checks.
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
  -- Lock all products in a stable order before validating or changing any stock.
  for b in select x from jsonb_array_elements(p_bases) x order by x->>'productoId' loop
    select * into s from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=b->>'productoId' for update;
    if not found then raise exception 'stock_no_configurado'; end if;
    if not s.local_operable then raise exception 'local_inactivo'; end if;
    if (b->>'conteo')::numeric>0 then perform private.pm07_validar_cantidad((b->>'conteo')::numeric,s.fraccionable,s.precision_cantidad); end if;
    -- INV-06: a line with contadoEn compares its base with the stock at that moment
    -- (current stock minus every movement recorded afterwards). Without contadoEn, as before.
    after_t := 0; after_p := 0;
    if nullif(b->>'contadoEn','') is not null then
      begin
        contado_en := (b->>'contadoEn')::timestamptz;
      exception when others then
        raise exception 'contado_en_invalido';
      end;
      if contado_en > now() + interval '5 minutes' then raise exception 'contado_en_invalido'; end if;
      select coalesce(sum(x.delta_total),0), coalesce(sum(x.delta_piso),0) into after_t, after_p
        from public.movimientos_stock x
       where x.empresa_id=p_empresa_id and x.local_id=p_local_id and x.producto_id=s.producto_id
         and x.created_at > contado_en;
    end if;
    if (b->>'stock')::numeric is distinct from s.almacen+s.piso-after_t
       or (b->>'stockPisoVenta')::numeric is distinct from s.piso-after_p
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
  -- Register the existing identity within this transaction. Any subsequent error rolls it back too.
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
    values(p_operation_id,'INVENTARIO_PM12',p_empresa_id,p_local_id,'__CONTEO__',jsonb_build_object('intencion',intent,'plan',p_plan),auth.uid());
  for b in select x from jsonb_array_elements(p_bases) x order by x->>'productoId' loop
    select * into s from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=b->>'productoId';
    select coalesce(sum(case when coalesce((x->>'afectaStockTotal')::boolean,true) then (x->>'cantidad')::numeric else 0 end),0),
           coalesce(sum(case when coalesce((x->>'afectaStockPisoVenta')::boolean,false) then (x->>'cantidad')::numeric else 0 end),0)
      into dt,dp from jsonb_array_elements(p_plan) x where x->>'productoId'=s.producto_id;
    new_total := s.almacen+s.piso+dt; new_piso := s.piso+dp;
    target := (b->>'conteo')::numeric;
    -- INV-06: the adjustment is the difference with the stock when counting (validated above);
    -- movements recorded afterwards stay applied. Without contadoEn the base is the current stock.
    base_total := (b->>'stock')::numeric; base_piso := (b->>'stockPisoVenta')::numeric;
    if ambito='total' then expected_dt:=target-base_total;expected_dp:=least(0,target-base_piso);
    elsif ambito='piso_venta' then expected_dt:=target-base_piso;expected_dp:=expected_dt;
    else expected_dt:=greatest(0,target-(base_total-base_piso));expected_dp:=abs(target-(base_total-base_piso));end if;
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
end $$;
