-- Q29 · D-05, segunda parte (decisión del propietario, 20/12/2026: «la devolución parcial, después»).
-- Devolver solo una parte de un cobro de encargo (normalmente la señal), con su salida de caja si fue en efectivo.
--
-- Hasta ahora solo había reverso completo (revertir_pago_encargo, un único reverso por cobro). Esta función nueva:
--   * Apunta en pagos_encargo un REVERSO por el importe pedido (o por lo que queda, si p_importe es nulo), con
--     datos.parcial = true. Puede haber varios reversos parciales de un mismo cobro; su suma nunca supera el cobro.
--   * Si el cobro fue en efectivo, exige una caja ABIERTA en el terminal y, en la misma transacción, apunta un
--     REEMBOLSO en efectivo (DEVOLUCION_ENCARGO) en la sesión actual, como el reverso completo de D-05.
--   * Mismos permisos que el reverso completo: solo quien gestiona finanzas (Propietario y Encargado).
--   * Repetir la misma petición (mismo operation_id) repite el resultado y no duplica nada.
-- No cambia ninguna función ya publicada. El reverso completo sigue igual: tras una devolución parcial responde
-- pago_ya_revertido, y la pantalla devuelve entonces «lo que queda» con esta función.
-- Los saldos del encargo (pendiente, total inferior a lo pagado, estado) ya restan cualquier REVERSO.
--
-- Contrato: tests/rediseno/q29-devolucion-parcial-senal-pglite-contract.mjs

do $pre$
begin
  if to_regprocedure('public.abc_revertir_pago_encargo_caja(text,text,text,text,uuid)') is null
     or to_regprocedure('private.d05_sesion_caja_terminal(text,text,uuid)') is null
     or to_regprocedure('private.d05_es_efectivo(text)') is null
     or to_regprocedure('private.pm06_puede_gestionar_finanzas()') is null
     or to_regprocedure('private.pm08_validar_operation_id(text)') is null
     or to_regprocedure('private.pm08_validar_dinero(numeric,boolean,boolean)') is null
     or to_regprocedure('private.pm08_bloquear_operation_id(text)') is null
     or to_regprocedure('private.pm08_local_operable(text,text)') is null
     or to_regprocedure('private.la_tiene_empresa(text)') is null
     or to_regprocedure('private.la_tiene_local(text,text)') is null
     or to_regclass('private.g1_operation_ids_global') is null
     or to_regclass('public.pagos_encargo') is null
     or to_regclass('public.caja_operaciones') is null then
    raise exception 'Q29_PREFLIGHT_FALLO: falta una dependencia (¿está aplicada D-05?)';
  end if;
  if to_regprocedure('public.abc_devolver_parte_pago_encargo_caja(text,text,text,numeric,text,uuid)') is not null then
    raise exception 'Q29_PREFLIGHT_FALLO: la función ya existe';
  end if;
end $pre$;

create function public.abc_devolver_parte_pago_encargo_caja(
  p_id text, p_operation_id text, p_pago_id text, p_importe numeric, p_motivo text, p_terminal_id uuid
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_operation_id text;
  v_motivo text;
  v_importe numeric;
  v_devuelto numeric;
  v_restante numeric;
  v_ledger text;
  v_ses record;
  v_session uuid;
  v_caja_op text;
  v_existente public.pagos_encargo%rowtype;
  v_original public.pagos_encargo%rowtype;
  v_nuevo public.pagos_encargo%rowtype;
  v_caja public.caja_operaciones%rowtype;
begin
  if auth.uid() is null or not private.pm06_puede_gestionar_finanzas() then
    raise exception 'reverso_pago_encargo_no_autorizado';
  end if;
  if p_id is null or btrim(p_id)='' then raise exception 'id_requerido'; end if;
  v_operation_id := private.pm08_validar_operation_id(p_operation_id);
  v_motivo := btrim(coalesce(p_motivo,''));
  if v_motivo='' then raise exception 'motivo_requerido'; end if;
  if p_importe is not null then
    v_importe := private.pm08_validar_dinero(p_importe,false,false);
  end if;

  perform private.pm08_bloquear_operation_id(v_operation_id);

  -- Repetición: el mismo reverso ya existe. Se devuelve tal cual (aunque la caja ya se haya cerrado).
  select * into v_existente from public.pagos_encargo where operation_id=v_operation_id;
  if found then
    if v_existente.id=p_id and v_existente.estado='REVERSO' and v_existente.revierte_pago_id=p_pago_id
       and coalesce(v_existente.datos->>'motivo','')=v_motivo
       and (v_importe is null or v_existente.importe=v_importe) then
      select * into v_caja from public.caja_operaciones co
       where co.empresa_id=v_existente.empresa_id and co.local_id=v_existente.local_id
         and co.origen_tipo='PAGO_ENCARGO_REVERSO' and co.origen_id=v_existente.id;
      select round(coalesce(sum(p.importe),0),2) into v_devuelto from public.pagos_encargo p
       where p.revierte_pago_id=p_pago_id and p.estado='REVERSO';
      select round(o.importe - v_devuelto,2) into v_restante from public.pagos_encargo o where o.id=p_pago_id;
      return jsonb_build_object('ok',true,'replayed',true,'pago',to_jsonb(v_existente),
        'devuelto',v_devuelto,'restante',v_restante,
        'caja_operation_id',v_caja.operation_id,'caja_session_id',v_caja.session_id,'caja_replayed',v_caja.operation_id is not null);
    end if;
    raise exception 'operation_id_conflict';
  end if;

  select g.ledger into v_ledger from private.g1_operation_ids_global g where g.operation_id=v_operation_id;
  if found then raise exception 'operation_id_conflict'; end if;

  select * into v_original from public.pagos_encargo
   where id=p_pago_id and estado='CONFIRMADO'
   for update;
  if not found then raise exception 'pago_original_no_encontrado'; end if;
  if not private.la_tiene_empresa(v_original.empresa_id)
     or not private.la_tiene_local(v_original.empresa_id,v_original.local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if not private.pm08_local_operable(v_original.empresa_id,v_original.local_id) then
    raise exception 'local_inactivo';
  end if;

  select round(coalesce(sum(p.importe),0),2) into v_devuelto from public.pagos_encargo p
   where p.revierte_pago_id=p_pago_id and p.estado='REVERSO';
  v_restante := round(v_original.importe - v_devuelto,2);
  if v_restante <= 0 then raise exception 'pago_ya_revertido'; end if;
  if v_importe is null then v_importe := v_restante; end if;
  if v_importe > v_restante then raise exception 'devolucion_supera_cobrado'; end if;

  -- En efectivo hace falta la caja abierta ANTES de apuntar nada.
  if private.d05_es_efectivo(v_original.medio_pago) then
    select * into v_ses from private.d05_sesion_caja_terminal(v_original.empresa_id,v_original.local_id,p_terminal_id);
    v_session := v_ses.session_id;
  end if;

  insert into public.pagos_encargo(
    id,operation_id,encargo_id,empresa_id,local_id,concepto,importe,fecha,
    estado,revierte_pago_id,medio_pago,datos,actor_user_id
  ) values (
    p_id,v_operation_id,v_original.encargo_id,v_original.empresa_id,v_original.local_id,
    v_original.concepto,v_importe,current_date,
    'REVERSO',v_original.id,v_original.medio_pago,
    jsonb_build_object('motivo',v_motivo,'parcial',true),auth.uid()
  )
  returning * into v_nuevo;

  if private.d05_es_efectivo(v_original.medio_pago) then
    v_caja_op := 'abc.encargo.devolucion.'||md5(v_original.empresa_id||'|'||v_original.local_id||'|'||p_id);
    insert into public.caja_operaciones(
      operation_id,tipo,empresa_id,local_id,fecha,importe,efecto_efectivo,medio_pago,
      concepto,origen_tipo,origen_id,payload,actor_user_id,caja_id,
      session_id,terminal_id,currency_code,operating_day,occurred_at,categoria
    ) values (
      v_caja_op,'REEMBOLSO',v_original.empresa_id,v_original.local_id,v_ses.operating_day,
      v_importe,-v_importe,'EFECTIVO',
      case upper(v_original.concepto) when 'SEÑAL' then 'Devolución parcial de señal de encargo'
        else 'Devolución parcial de cobro de encargo' end,
      'PAGO_ENCARGO_REVERSO',p_id,
      jsonb_build_object('encargo_id',v_original.encargo_id,'pago_id',p_pago_id,'reverso_id',p_id,
                         'motivo',v_motivo,'parcial',true),
      auth.uid(),v_ses.caja_id,v_ses.session_id,p_terminal_id,v_ses.currency_code,v_ses.operating_day,now(),
      'DEVOLUCION_ENCARGO'
    );
  end if;

  return jsonb_build_object('ok',true,'replayed',false,'pago',to_jsonb(v_nuevo),
    'devuelto',round(v_devuelto+v_importe,2),'restante',round(v_restante-v_importe,2),
    'caja_operation_id',v_caja_op,'caja_session_id',v_session,'caja_replayed',false);
end $fn$;

revoke all on function public.abc_devolver_parte_pago_encargo_caja(text,text,text,numeric,text,uuid) from public, anon, authenticated, service_role;
grant execute on function public.abc_devolver_parte_pago_encargo_caja(text,text,text,numeric,text,uuid) to authenticated;
