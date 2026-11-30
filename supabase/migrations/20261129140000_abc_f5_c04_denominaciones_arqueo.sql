-- Fase D QA: persistencia autoritativa del desglose de denominaciones en C04.
-- Es aditiva: conserva abc_confirmar_cierre_provisional(...) para clientes
-- históricos y añade un contrato versionado para conteos completos.

do $$
begin
  if to_regclass('public.caja_conteos') is null
     or to_regclass('public.caja_cierres') is null
     or to_regprocedure('private.abc_operacion_iniciar(text,text,text,text,jsonb,uuid)') is null
     or to_regprocedure('private.abc_operacion_completar(text,jsonb)') is null
     or to_regprocedure('private.abc_c04_bloqueos_cierre(text,text,uuid)') is null
     or to_regprocedure('private.abc_tiene_capacidad(text,text,text)') is null then
    raise exception 'ABC_F5_C04_D_PREFLIGHT_FALLO';
  end if;
end $$;

create or replace function public.abc_confirmar_cierre_provisional_v2(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_session_id uuid,
  p_terminal_id uuid,
  p_currency_code text,
  p_counted_amount numeric,
  p_operating_day date,
  p_modo_conteo text,
  p_denominaciones jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path=''
as $$
declare
  v_cmd jsonb;
  v_result jsonb;
  v_request jsonb;
  v_cierre public.caja_cierres%rowtype;
  v_conteo public.caja_conteos%rowtype;
  v_currency text:=upper(btrim(coalesce(p_currency_code,'')));
  v_modo text:=lower(btrim(coalesce(p_modo_conteo,'')));
  v_counted numeric(24,8);
  v_expected numeric(24,8);
  v_difference numeric(24,8);
  v_blockers jsonb;
  v_numero integer;
  v_units jsonb:='{}'::jsonb;
  v_input jsonb:=coalesce(p_denominaciones,'{}'::jsonb);
  v_item record;
  v_total_centimos numeric(24,0):=0;
  v_operating_day date;
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR') then
    raise exception 'abc_caja_no_autorizado';
  end if;
  if p_session_id is null or p_terminal_id is null or p_operating_day is null then
    raise exception 'cierre_provisional_parametros_requeridos';
  end if;
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'moneda_caja_invalida'; end if;
  if v_modo not in ('manual','denominaciones') then
    raise exception 'modo_conteo_invalido';
  end if;
  if p_counted_amount is null
     or p_counted_amount::text in ('NaN','Infinity','-Infinity')
     or p_counted_amount<0
     or p_counted_amount<>round(p_counted_amount,2) then
    raise exception 'efectivo_contado_invalido';
  end if;
  if v_modo='denominaciones' and v_currency<>'EUR' then
    raise exception 'denominaciones_moneda_no_eur';
  end if;
  v_counted:=p_counted_amount::numeric(24,2);
  if jsonb_typeof(v_input)<>'object' or pg_column_size(v_input)>4096 then
    raise exception 'denominaciones_caja_invalidas';
  end if;
  for v_item in select key,value from jsonb_each(v_input)
  loop
    if v_item.key !~ '^(500|200|100|50|20|10|5|2|1|0[.]5|0[.]2|0[.]1|0[.]05|0[.]02|0[.]01)$'
       or jsonb_typeof(v_item.value)<>'number'
       or (v_item.value #>> '{}') !~ '^[0-9]+$'
       or (v_item.value #>> '{}')::numeric>100000 then
      raise exception 'denominaciones_caja_invalidas';
    end if;
    if (v_item.value #>> '{}')::numeric>0 then
      v_units:=jsonb_set(v_units,array[v_item.key],to_jsonb((v_item.value #>> '{}')::integer),true);
    end if;
    v_total_centimos:=v_total_centimos+
      round(v_item.key::numeric*100)*(v_item.value #>> '{}')::numeric;
  end loop;
  if v_modo='manual' and v_units<>'{}'::jsonb then
    raise exception 'denominaciones_modo_incompatible';
  end if;
  if v_modo='denominaciones' and v_total_centimos<>(v_counted*100) then
    raise exception 'denominaciones_no_coinciden_contado';
  end if;
  v_operating_day:=p_operating_day;
  v_request:=jsonb_build_object(
    'session_id',p_session_id,
    'terminal_id',p_terminal_id,
    'currency_code',v_currency,
    'counted_amount',v_counted,
    'operating_day',v_operating_day,
    'modo_conteo',v_modo,
    'denominaciones',v_units
  );
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_CONFIRMAR_CIERRE_PROVISIONAL_V2',v_request,p_terminal_id
  );
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  select * into v_cierre from public.caja_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.session_id=p_session_id
     and c.estado='INICIADO' for update;
  if not found then raise exception 'cierre_sesion_no_iniciado'; end if;
  perform 1 from public.caja_sesiones s
   where s.empresa_id=p_empresa_id and s.local_id=p_local_id and s.id=p_session_id
     and s.estado='EN_CIERRE' for update;
  if not found then raise exception 'sesion_no_en_cierre'; end if;
  if not exists (
    select 1 from public.caja_sesion_terminales st
     where st.empresa_id=p_empresa_id and st.local_id=p_local_id
       and st.session_id=p_session_id and st.terminal_id=p_terminal_id and st.hasta is null
  ) then raise exception 'terminal_no_vinculado_sesion'; end if;

  v_expected:=round(coalesce((select sum(coalesce(co.efecto_efectivo,0)) from public.caja_operaciones co
    where co.empresa_id=p_empresa_id and co.local_id=p_local_id and co.session_id=p_session_id
      and upper(coalesce(co.currency_code,v_currency))=v_currency),0),8)::numeric(24,8);
  v_difference:=(v_counted-v_expected)::numeric(24,8);
  select coalesce(max(cc.numero),0)+1 into v_numero
    from public.caja_conteos cc where cc.cierre_id=v_cierre.id and cc.currency_code=v_currency;
  insert into public.caja_conteos(
    empresa_id,local_id,cierre_id,currency_code,numero,counted_amount,denominaciones,actor_user_id
  ) values (
    p_empresa_id,p_local_id,v_cierre.id,v_currency,v_numero,v_counted,
    jsonb_build_object('version',1,'modo',v_modo,'operating_day',v_operating_day,'unidades',v_units),
    auth.uid()
  ) returning * into v_conteo;
  v_blockers:=private.abc_c04_bloqueos_cierre(p_empresa_id,p_local_id,p_session_id);
  update public.caja_cierres set estado='PROVISIONAL',version=version+1,
    expected_snapshot=jsonb_build_object(
      'currency_code',v_currency,'expected_amount',v_expected,'counted_amount',v_counted,
      'difference',v_difference,'blockers',v_blockers,'operating_day',v_operating_day,
      'conteo_id',v_conteo.id,'conteo_numero',v_conteo.numero,'modo_conteo',v_modo,
      'denominaciones',v_units,'version_desglose',1
    ) where id=v_cierre.id;
  update public.caja_sesiones set estado='CIERRE_PROVISIONAL',version=version+1
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_session_id;
  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,
    payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'CAJA_SESION',p_session_id::text,
    'CAJA_SESION_CIERRE_PROVISIONAL',jsonb_build_object(
      'cierre_id',v_cierre.id,'conteo_id',v_conteo.id,'conteo_numero',v_conteo.numero,
      'expected_amount',v_expected,'counted_amount',v_counted,'difference',v_difference,
      'modo_conteo',v_modo,'denominaciones',v_units,'version_desglose',1,
      'blockers',v_blockers
    ),auth.uid(),p_terminal_id,now(),v_operating_day
  );
  v_result:=jsonb_build_object(
    'ok',true,'session_id',p_session_id,'cierre_id',v_cierre.id,
    'conteo_id',v_conteo.id,'conteo_numero',v_conteo.numero,
    'estado','CIERRE_PROVISIONAL','blockers',v_blockers,
    'expected_amount',v_expected,'counted_amount',v_counted,'difference',v_difference,
    'modo_conteo',v_modo,'denominaciones',v_units,'version_desglose',1,
    'operating_day',v_operating_day
  );
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin
    perform private.abc_operacion_fallar(
      p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm)
    );
  exception when others then null; end;
  raise;
end $$;

create or replace function public.abc_obtener_conteo_cierre(
  p_empresa_id text,
  p_local_id text,
  p_cierre_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_cierre public.caja_cierres%rowtype;
  v_conteo public.caja_conteos%rowtype;
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR') then
    raise exception 'abc_caja_no_autorizado';
  end if;
  if p_cierre_id is null then raise exception 'conteo_cierre_parametros_requeridos'; end if;
  select * into v_cierre from public.caja_cierres c
   where c.id=p_cierre_id and c.empresa_id=p_empresa_id and c.local_id=p_local_id;
  if not found then raise exception 'cierre_no_encontrado'; end if;
  select * into v_conteo from public.caja_conteos cc
   where cc.cierre_id=v_cierre.id
     and cc.currency_code=coalesce(nullif(upper(btrim(v_cierre.expected_snapshot->>'currency_code')), ''),'EUR')
   order by cc.numero desc,cc.created_at desc
   limit 1;
  if not found then
    return jsonb_build_object('ok',true,'cierre_id',v_cierre.id,'session_id',v_cierre.session_id,'conteo',null);
  end if;
  return jsonb_build_object(
    'ok',true,'cierre_id',v_cierre.id,'session_id',v_cierre.session_id,
    'currency_code',v_conteo.currency_code,
    'conteo',jsonb_build_object(
      'conteo_id',v_conteo.id,'conteo_numero',v_conteo.numero,
      'counted_amount',v_conteo.counted_amount,'denominaciones',v_conteo.denominaciones,
      'actor_user_id',v_conteo.actor_user_id,'created_at',v_conteo.created_at
    )
  );
end $$;

revoke all on function public.abc_confirmar_cierre_provisional_v2(
  text,text,text,uuid,uuid,text,numeric,date,text,jsonb
) from public,anon,authenticated,service_role;
grant execute on function public.abc_confirmar_cierre_provisional_v2(
  text,text,text,uuid,uuid,text,numeric,date,text,jsonb
) to authenticated;
revoke all on function public.abc_obtener_conteo_cierre(text,text,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.abc_obtener_conteo_cierre(text,text,uuid)
  to authenticated;

comment on function public.abc_confirmar_cierre_provisional_v2(
  text,text,text,uuid,uuid,text,numeric,date,text,jsonb
) is 'Fase D QA: confirma un cierre provisional con modo y desglose de denominaciones versionado, idempotente y persistido en caja_conteos.';
comment on function public.abc_obtener_conteo_cierre(text,text,uuid)
  is 'Fase D QA: recupera el último conteo persistido de un cierre sin reinterpretar históricos.';
