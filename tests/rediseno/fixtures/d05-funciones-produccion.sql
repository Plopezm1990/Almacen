-- Copia de producción y QA (20/12/2026, idénticas). La prueba d05 compara el md5 de cada cuerpo.
CREATE OR REPLACE FUNCTION public.registrar_pago_encargo(p_id text, p_operation_id text, p_encargo_id text, p_empresa_id text, p_local_id text, p_concepto text, p_importe numeric, p_fecha date, p_medio_pago text DEFAULT NULL::text, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_operation_id text;
  v_concepto text;
  v_importe numeric;
  v_datos jsonb;
  v_total numeric;
  v_pagado numeric;
  v_pendiente numeric;
  v_ledger text;
  existente public.pagos_encargo%rowtype;
  nuevo public.pagos_encargo%rowtype;
begin
  if auth.uid() is null or not private.pm08_puede_operar_caja() then
    raise exception 'pago_encargo_no_autorizado';
  end if;
  if not private.la_tiene_empresa(p_empresa_id)
     or not private.la_tiene_local(p_empresa_id,p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if p_id is null or btrim(p_id)='' then raise exception 'id_requerido'; end if;
  if p_encargo_id is null or btrim(p_encargo_id)='' then raise exception 'encargo_id_requerido'; end if;
  if not private.pm08_local_operable(p_empresa_id,p_local_id) then raise exception 'local_inactivo'; end if;
  if p_fecha is null then raise exception 'fecha_requerida'; end if;

  v_operation_id := private.pm08_validar_operation_id(p_operation_id);
  v_concepto := upper(btrim(coalesce(p_concepto,'')));
  if v_concepto not in ('SEÑAL','RESTO_ENTREGA','OTRO') then
    raise exception 'concepto_pago_invalido';
  end if;
  v_importe := private.pm08_validar_dinero(p_importe,false,false);
  v_datos := coalesce(p_datos,'{}'::jsonb);

  perform private.pm08_bloquear_operation_id(v_operation_id);

  select * into existente
    from public.pagos_encargo
   where operation_id=v_operation_id;

  if found then
    if existente.id=p_id
       and existente.encargo_id=p_encargo_id
       and existente.empresa_id=p_empresa_id
       and existente.local_id=p_local_id
       and existente.concepto=v_concepto
       and existente.importe=v_importe
       and existente.fecha=p_fecha
       and existente.medio_pago is not distinct from p_medio_pago
       and existente.datos=v_datos
       and existente.estado='CONFIRMADO' then
      return jsonb_build_object('ok',true,'replayed',true,'pago',to_jsonb(existente));
    end if;
    raise exception 'operation_id_conflict';
  end if;

  select g.ledger into v_ledger
    from private.g1_operation_ids_global g
   where g.operation_id=v_operation_id;
  if found then
    raise exception 'operation_id_conflict';
  end if;

  perform 1
    from public.encargos_empresa
   where id=p_encargo_id
     and empresa_id=p_empresa_id
     and local_id=p_local_id
   for update;
  if not found then
    raise exception 'encargo_no_encontrado_o_no_autorizado';
  end if;

  v_total := private.pm14_total_encargo(p_empresa_id,p_local_id,p_encargo_id);
  if v_total is null then raise exception 'encargo_no_encontrado_o_no_autorizado'; end if;

  select round(coalesce(sum(
    case when estado='CONFIRMADO' then importe else -importe end
  ),0),2)
    into v_pagado
    from public.pagos_encargo
   where encargo_id=p_encargo_id
     and empresa_id=p_empresa_id
     and local_id=p_local_id;

  v_pendiente := round(v_total-v_pagado,2);
  if v_pendiente <= 0 then raise exception 'encargo_ya_liquidado'; end if;
  if v_importe > v_pendiente then raise exception 'pago_supera_saldo'; end if;

  insert into public.pagos_encargo(
    id,operation_id,encargo_id,empresa_id,local_id,concepto,importe,fecha,
    estado,medio_pago,datos,actor_user_id
  ) values (
    p_id,v_operation_id,p_encargo_id,p_empresa_id,p_local_id,v_concepto,v_importe,p_fecha,
    'CONFIRMADO',p_medio_pago,v_datos,auth.uid()
  )
  returning * into nuevo;

  return jsonb_build_object(
    'ok',true,'replayed',false,'pago',to_jsonb(nuevo),
    'total',v_total,'pagado',round(v_pagado+nuevo.importe,2),
    'pendiente',round(v_total-v_pagado-nuevo.importe,2)
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.revertir_pago_encargo(p_id text, p_operation_id text, p_pago_id text, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_operation_id text;
  v_motivo text;
  v_ledger text;
  existente public.pagos_encargo%rowtype;
  original public.pagos_encargo%rowtype;
  previo public.pagos_encargo%rowtype;
  nuevo public.pagos_encargo%rowtype;
begin
  if auth.uid() is null or not private.pm06_puede_gestionar_finanzas() then
    raise exception 'reverso_pago_encargo_no_autorizado';
  end if;
  if p_id is null or btrim(p_id)='' then raise exception 'id_requerido'; end if;
  v_operation_id := private.pm08_validar_operation_id(p_operation_id);
  v_motivo := btrim(coalesce(p_motivo,''));
  if v_motivo='' then raise exception 'motivo_requerido'; end if;

  perform private.pm08_bloquear_operation_id(v_operation_id);

  select * into existente
    from public.pagos_encargo
   where operation_id=v_operation_id;
  if found then
    if existente.id=p_id
       and existente.estado='REVERSO'
       and existente.revierte_pago_id=p_pago_id
       and coalesce(existente.datos->>'motivo','')=v_motivo then
      return jsonb_build_object('ok',true,'replayed',true,'pago',to_jsonb(existente));
    end if;
    raise exception 'operation_id_conflict';
  end if;

  select g.ledger into v_ledger
    from private.g1_operation_ids_global g
   where g.operation_id=v_operation_id;
  if found then
    raise exception 'operation_id_conflict';
  end if;

  select * into original
    from public.pagos_encargo
   where id=p_pago_id and estado='CONFIRMADO'
   for update;
  if not found then raise exception 'pago_original_no_encontrado'; end if;

  if not private.la_tiene_empresa(original.empresa_id)
     or not private.la_tiene_local(original.empresa_id,original.local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if not private.pm08_local_operable(original.empresa_id,original.local_id) then
    raise exception 'local_inactivo';
  end if;

  select * into previo
    from public.pagos_encargo
   where revierte_pago_id=p_pago_id
     and estado='REVERSO'
   limit 1;
  if found then raise exception 'pago_ya_revertido'; end if;

  insert into public.pagos_encargo(
    id,operation_id,encargo_id,empresa_id,local_id,concepto,importe,fecha,
    estado,revierte_pago_id,medio_pago,datos,actor_user_id
  ) values (
    p_id,v_operation_id,original.encargo_id,original.empresa_id,original.local_id,
    original.concepto,original.importe,current_date,
    'REVERSO',original.id,original.medio_pago,jsonb_build_object('motivo',v_motivo),auth.uid()
  )
  returning * into nuevo;

  return jsonb_build_object('ok',true,'replayed',false,'pago',to_jsonb(nuevo));
end
$function$;

CREATE OR REPLACE FUNCTION public.abc_previsualizar_arqueo_caja(p_empresa_id text, p_local_id text, p_session_id uuid, p_terminal_id uuid, p_currency_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_currency text:=upper(btrim(coalesce(p_currency_code,'')));
  v_estado text;
  v_fondo numeric(24,8);
  v_entradas numeric(24,8);
  v_salidas numeric(24,8);
  v_movimientos bigint;
begin
  if auth.uid() is null or
     not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR') then
    raise exception 'abc_caja_no_autorizado';
  end if;
  if p_session_id is null or p_terminal_id is null or v_currency !~ '^[A-Z]{3}$' then
    raise exception 'arqueo_parametros_invalidos';
  end if;

  select s.estado into v_estado
    from public.caja_sesiones s
   where s.empresa_id=p_empresa_id and s.local_id=p_local_id
     and s.id=p_session_id
     and s.estado in ('ABIERTA','EN_CIERRE','CIERRE_PROVISIONAL');
  if not found then raise exception 'sesion_caja_no_disponible'; end if;
  if not exists (
    select 1 from public.caja_sesion_terminales st
     where st.empresa_id=p_empresa_id and st.local_id=p_local_id
       and st.session_id=p_session_id and st.terminal_id=p_terminal_id
       and st.hasta is null
  ) then raise exception 'terminal_no_vinculado_sesion'; end if;

  -- El mismo filtro de moneda y sesion que C04. El fondo de apertura ya esta
  -- registrado como una operacion de caja y se cuenta una sola vez.
  select
    round(coalesce(sum(case when co.categoria='FONDO_INICIAL'
      then co.efecto_efectivo else 0 end),0),8),
    round(coalesce(sum(case when co.categoria is distinct from 'FONDO_INICIAL'
      and co.efecto_efectivo>0 then co.efecto_efectivo else 0 end),0),8),
    round(coalesce(sum(case when co.categoria is distinct from 'FONDO_INICIAL'
      and co.efecto_efectivo<0 then -co.efecto_efectivo else 0 end),0),8),
    count(*)
    into v_fondo,v_entradas,v_salidas,v_movimientos
    from public.caja_operaciones co
   where co.empresa_id=p_empresa_id and co.local_id=p_local_id
     and co.session_id=p_session_id
     and upper(coalesce(co.currency_code,v_currency))=v_currency;

  return jsonb_build_object(
    'ok',true,'session_id',p_session_id,'estado',v_estado,
    'currency_code',v_currency,'fondo_inicial',v_fondo,
    'entradas_efectivo',v_entradas,'salidas_efectivo',v_salidas,
    'expected_amount',(v_fondo+v_entradas-v_salidas)::numeric(24,8),
    'movimientos',v_movimientos
  );
end $function$;

CREATE OR REPLACE FUNCTION private.abc_c04_guard_movimiento_post_conteo()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.session_id is not null and exists (
    select 1
      from public.caja_sesiones s
     where s.empresa_id=new.empresa_id
       and s.local_id=new.local_id
       and s.id=new.session_id
       and s.estado='CIERRE_PROVISIONAL'
  ) then
    raise exception 'cierre_conteo_desactualizado';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.g1_claim_operation_id()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_ledger text;
begin
  if new.operation_id is null or btrim(new.operation_id)='' then raise exception 'operation_id_requerido'; end if;
  insert into private.g1_operation_ids_global(operation_id,ledger) values(new.operation_id,tg_table_name) on conflict(operation_id) do nothing;
  select g.ledger into v_ledger from private.g1_operation_ids_global g where g.operation_id=new.operation_id;
  if v_ledger is distinct from tg_table_name then raise exception 'operation_id_conflict'; end if;
  return new;
end; $function$;
