-- B1 · VERSIÓN CON CANDADOS PARA PRODUCCIÓN (generada por herramientas/armar_aplicar_b1_b2.py)
-- Copia literal de B1_tpv_caja_a_produccion.sql entre dos comprobaciones:
--   antes: producción tiene que estar exactamente como en el ensayo (producción con B8, tal como está el 12/12/2026);
--   después: tiene que quedar exactamente como quedó en el ensayo.
-- Si algo no cuadra, se lanza un error y NO se aplica nada (todo va en una transacción).
-- Aplicar sólo con autorización expresa. Orden: primero B1, después B2, seguidos.
-- Cabecera original:
-- B1 · TPV y caja (de QA a producción)
-- Destino: producción.
-- Arreglos F5 de caja, F1-06 (venta rápida sin cocina), BIZUM, cocina a10c, conteo de cierre, tarifas por horario,
-- bloqueo de datos de tarjeta (b10) y lectura de caja por capacidad. Incluye 2 fusiones (catálogo y reabrir cierre).
-- Generado desde las definiciones vivas de QA y producción (2026-12-12). Ensayado sólo en copias locales:
-- NO se ha aplicado ni en QA ni en producción. Aplicar sólo con autorización expresa.
begin;
do $candado$
declare h text[]; e text[] := array['b366c5f280f96384d7c11cc1b52e5576', '480', 'ed519747f642705bbdd9ef2e1b60d19a', 'bf6b1f84c27ec84ee50ebe2ed1fa38a6', 'b6007715ddb96641cdfb329a926865f1', 'ee2db442c512e362193b15a458995bfe', '1d1a3206040d2ee49126d861349b724c']::text[];
begin
  select array[
    (select md5(string_agg(p.oid::regprocedure::text||'='||md5(pg_get_functiondef(p.oid))||'/'||coalesce(p.proacl::text,''), ';' order by p.oid::regprocedure::text collate "C")) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p')),
    (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p')),
    (select md5(string_agg(table_schema||'.'||table_name||'.'||column_name||':'||data_type||':'||coalesce(numeric_precision::text,'')||':'||coalesce(numeric_scale::text,'')||':'||is_nullable||':'||coalesce(column_default,'')||':'||is_identity, ';' order by table_schema||'.'||table_name||'.'||column_name collate "C")) from information_schema.columns where table_schema in ('public','private')),
    (select md5(string_agg(schemaname||'.'||tablename||'.'||policyname||':'||cmd||':'||array_to_string(roles,',')||':'||coalesce(qual,'')||':'||coalesce(with_check,''), ';' order by schemaname||'.'||tablename||'.'||policyname collate "C")) from pg_policies where schemaname in ('public','private')),
    (select md5(string_agg(schemaname||'.'||indexname||':'||indexdef, ';' order by schemaname||'.'||indexname collate "C")) from pg_indexes where schemaname in ('public','private')),
    (select md5(string_agg(t.tgrelid::regclass::text||'.'||t.tgname||':'||pg_get_triggerdef(t.oid), ';' order by t.tgrelid::regclass::text||'.'||t.tgname collate "C")) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and n.nspname in ('public','private')),
    (select md5(string_agg(n.nspname||'.'||c.relname||':'||c.relkind::text||':'||coalesce(c.relacl::text,'')||':'||c.relrowsecurity::text, ';' order by n.nspname||'.'||c.relname collate "C")) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and c.relkind in ('r','v','m','S','p'))
  ]::text[] into h;
  if h is distinct from e then
    raise exception 'B1 (antes): la base no está como en el ensayo; no se aplica nada. huella=% esperada=%', h, e;
  end if;
  raise notice 'B1 (antes): huella correcta';
end
$candado$;

set local check_function_bodies = off;

alter table public.abc_c05_documentos_emitidos add column if not exists session_id uuid;
alter table public.catalogo_tpv_productos add column if not exists requiere_preparacion boolean default true not null;
alter table public.abc_c11_conciliaciones_documentales add column if not exists revision bigint generated always as identity not null;
alter table public.catalogo_tpv_tarifa_precios alter column precio_unitario type numeric(24,8);

CREATE OR REPLACE FUNCTION public.abc_confirmar_cierre_provisional_v2(p_operation_id text, p_empresa_id text, p_local_id text, p_session_id uuid, p_terminal_id uuid, p_currency_code text, p_counted_amount numeric, p_operating_day date, p_modo_conteo text, p_denominaciones jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;
revoke all on function public.abc_confirmar_cierre_provisional_v2(text,text,text,uuid,uuid,text,numeric,date,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.abc_confirmar_cierre_provisional_v2(text,text,text,uuid,uuid,text,numeric,date,text,jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_obtener_conteo_cierre(p_empresa_id text, p_local_id text, p_cierre_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cierre public.caja_cierres%rowtype;
  v_conteo public.caja_conteos%rowtype;
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_CAJA_OPERAR') then
    raise exception 'abc_caja_no_autorizado';
  end if;
  if p_cierre_id is null then
    raise exception 'conteo_cierre_parametros_requeridos';
  end if;
  select * into v_cierre
    from public.caja_cierres c
   where c.id = p_cierre_id
     and c.empresa_id = p_empresa_id
     and c.local_id = p_local_id;
  if not found then raise exception 'cierre_no_encontrado'; end if;
  select * into v_conteo
    from public.caja_conteos cc
   where cc.cierre_id = v_cierre.id
     and cc.currency_code = coalesce(nullif(upper(btrim(v_cierre.expected_snapshot->>'currency_code')), ''), 'EUR')
   order by cc.numero desc, cc.created_at desc
   limit 1;
  if not found then
    return jsonb_build_object(
      'ok', true,
      'cierre_id', v_cierre.id,
      'session_id', v_cierre.session_id,
      'operating_day', v_cierre.expected_snapshot->>'operating_day',
      'conteo', null
    );
  end if;
  return jsonb_build_object(
    'ok', true,
    'cierre_id', v_cierre.id,
    'session_id', v_cierre.session_id,
    'operating_day', coalesce(v_cierre.expected_snapshot->>'operating_day', v_cierre.created_at::date::text),
    'currency_code', v_conteo.currency_code,
    'conteo', jsonb_build_object(
      'conteo_id', v_conteo.id,
      'conteo_numero', v_conteo.numero,
      'counted_amount', v_conteo.counted_amount,
      'denominaciones', v_conteo.denominaciones,
      'operating_day', coalesce(v_cierre.expected_snapshot->>'operating_day', v_cierre.created_at::date::text),
      'actor_user_id', v_conteo.actor_user_id,
      'created_at', v_conteo.created_at
    )
  );
end
$function$;
revoke all on function public.abc_obtener_conteo_cierre(text,text,uuid) from public, anon, authenticated, service_role;
grant execute on function public.abc_obtener_conteo_cierre(text,text,uuid) to authenticated;

CREATE OR REPLACE FUNCTION private.abc_a10_producto_requiere_preparacion(p_empresa_id text, p_local_id text, p_producto_id text, p_currency_code text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.requiere_preparacion
    from public.catalogo_tpv_productos c
   where c.empresa_id=$1
     and c.local_id=$2
     and c.producto_id=$3
     and c.currency_code=$4
     and c.activo=true
   limit 1
$function$;
revoke all on function private.abc_a10_producto_requiere_preparacion(text,text,text,text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.abc_a10_requiere_preparacion(p_empresa_id text, p_local_id text, p_producto_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((
    select c.requiere_preparacion
      from public.catalogo_tpv_productos c
     where c.empresa_id=$1
       and c.local_id=$2
       and c.producto_id=$3
       and c.currency_code='EUR'
       and c.activo=true
     limit 1
  ),true)
$function$;
revoke all on function private.abc_a10_requiere_preparacion(text,text,text) from public, anon, authenticated, service_role;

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
end $function$;
revoke all on function private.abc_a10_validar_rutas_envio(text,text,uuid,text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.abc_b10_payload_sin_datos_tarjeta(p_payload jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_item record;
  v_key text;
begin
  if p_payload is null then return false; end if;
  if jsonb_typeof(p_payload) = 'object' then
    for v_item in select key, value from jsonb_each(p_payload) loop
      v_key := lower(replace(replace(v_item.key, '-', '_'), ' ', '_'));
      if v_key in (
        'pan','primary_account_number','cvv','cvc','cid',
        'card_number','cardnumber','numero_tarjeta',
        'security_code','track_data','magstripe','full_card',
        'card_data','payment_method_details','raw_card_data',
        'private_key','secret_value'
      ) then
        return false;
      end if;
      if jsonb_typeof(v_item.value) in ('object','array')
         and not private.abc_b10_payload_sin_datos_tarjeta(v_item.value) then
        return false;
      end if;
    end loop;
  elsif jsonb_typeof(p_payload) = 'array' then
    for v_item in select value from jsonb_array_elements(p_payload) loop
      if jsonb_typeof(v_item.value) in ('object','array')
         and not private.abc_b10_payload_sin_datos_tarjeta(v_item.value) then
        return false;
      end if;
    end loop;
  end if;
  return true;
end;
$function$;
revoke all on function private.abc_b10_payload_sin_datos_tarjeta(jsonb) from public, anon, authenticated, service_role;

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
revoke all on function private.abc_c04_guard_movimiento_post_conteo() from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.abc_puede_leer_caja(p_empresa_id text, p_local_id text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_member public.membresias_usuario%rowtype;
  v_profile public.perfiles%rowtype;
  v_pantalla boolean := false;
begin
  if auth.uid() is null
     or nullif(btrim(coalesce(p_empresa_id, '')), '') is null
     or nullif(btrim(coalesce(p_local_id, '')), '') is null
     or not private.la_tiene_local(p_empresa_id, p_local_id) then
    return false;
  end if;

  select * into v_member
    from public.membresias_usuario m
   where m.user_id = auth.uid()
     and m.empresa_id = p_empresa_id
     and m.activo = true
     and ((m.todos_locales = false and m.local_id = p_local_id)
       or (m.todos_locales = true and m.local_id is null))
   order by case when m.todos_locales = false then 0 else 1 end, m.id desc
   limit 1;
  if not found then return false; end if;
  if v_member.rol = 'Propietario' then return true; end if;

  select * into v_profile
    from public.perfiles p
   where p.user_id = auth.uid() and p.activo = true
   order by p.updated_at desc
   limit 1;

  -- Un cargo personalizado recibe lectura económica solo si el propietario
  -- le ha concedido explícitamente la pantalla de caja.
  if v_profile.empleado_id is not null and exists (
    select 1
      from public.abc_cargo_asignaciones a
      join public.abc_cargos c on c.id = a.cargo_id
      join public.abc_cargo_pantallas cp
        on cp.empresa_id = c.empresa_id and cp.cargo_id = c.id
       and cp.capacidad_consulta = 'ABC_PANTALLA_CAJA_CONSULTAR'
     where a.empresa_id = p_empresa_id
       and a.local_id = p_local_id
       and a.empleado_id = v_profile.empleado_id
       and a.activo = true
       and c.activo = true
  ) then
    return true;
  end if;

  -- Para roles técnicos se respeta la decisión local, luego la de empresa,
  -- y finalmente la plantilla segura de pantallas.
  select coalesce(
           lo.permitido,
           em.permitido,
           case v_member.rol
             when 'Encargado' then catalogo.encargado
             when 'Cajero/a' then catalogo.cajero
             when 'Camarero/a' then catalogo.camarero
             else false
           end
         )
    into v_pantalla
    from private.abc_rol_pantalla_catalogo() catalogo
    left join public.abc_pantallas_rol lo
      on lo.empresa_id = p_empresa_id
     and lo.local_id = p_local_id
     and lo.rol = v_member.rol
     and lo.capacidad = catalogo.capacidad
    left join public.abc_pantallas_rol em
      on em.empresa_id = p_empresa_id
     and em.local_id is null
     and em.rol = v_member.rol
     and em.capacidad = catalogo.capacidad
   where catalogo.capacidad = 'ABC_PANTALLA_CAJA_CONSULTAR';

  return coalesce(v_pantalla, false);
end
$function$;
revoke all on function private.abc_puede_leer_caja(text,text) from public, anon, authenticated, service_role;
grant execute on function private.abc_puede_leer_caja(text,text) to authenticated;

CREATE OR REPLACE FUNCTION private.abc_tarifa_horario_vigente(p_empresa_id text, p_local_id text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tz text;
  v_local_ts timestamp without time zone;
  v_dow smallint;
  v_hora time;
  v_tarifa_id uuid;
begin
  select r.timezone_name into v_tz
    from private.abc_operating_day_reglas r
   where r.empresa_id=p_empresa_id and r.local_id=p_local_id
     and r.vigente_desde<=now() and (r.vigente_hasta is null or now()<r.vigente_hasta)
   order by r.vigente_desde desc, r.version desc
   limit 1;

  if v_tz is null or not exists(select 1 from pg_catalog.pg_timezone_names tz where tz.name=v_tz) then
    v_tz:='Europe/Madrid';
  end if;

  v_local_ts:=now() at time zone v_tz;
  v_dow:=extract(isodow from v_local_ts)::smallint;
  v_hora:=v_local_ts::time;

  select t.id into v_tarifa_id
    from public.catalogo_tpv_tarifas_horario t
   where t.empresa_id=p_empresa_id and t.local_id=p_local_id and t.activo=true
     and v_dow=any(t.dias_semana)
     and v_hora>=t.hora_inicio and v_hora<t.hora_fin
   order by t.id
   limit 1;

  return v_tarifa_id;
exception when others then
  return null;
end $function$;
revoke all on function private.abc_tarifa_horario_vigente(text,text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.abc_asignar_producto_estacion(p_operation_id text, p_empresa_id text, p_local_id text, p_producto_id text, p_estacion_id uuid, p_prioridad smallint, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_producto text:=btrim(coalesce(p_producto_id,''));
  v_request jsonb;
  v_cmd jsonb;
  v_result jsonb;
begin
  if not private.abc_a10_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COMANDA_CONFIGURAR') then
    raise exception 'comanda_configurar_no_autorizado';
  end if;
  if v_producto='' or p_estacion_id is null or p_prioridad is null or p_prioridad<1 or p_prioridad>100
     or p_terminal_id is null or p_session_id is null or p_operating_day is null then
    raise exception 'producto_estacion_parametros_invalidos';
  end if;
  if not private.abc_terminal_sesion_operativa(p_empresa_id,p_local_id,p_terminal_id,p_session_id) then
    raise exception 'terminal_sesion_no_operativa';
  end if;
  if not exists(
    select 1 from public.catalogo_tpv_productos c
     where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.producto_id=v_producto and c.activo=true
  ) then raise exception 'producto_tpv_no_disponible'; end if;
  if not exists(
    select 1 from public.tpv_estaciones_preparacion e
     where e.empresa_id=p_empresa_id and e.local_id=p_local_id and e.id=p_estacion_id and e.activo=true
  ) then raise exception 'estacion_no_operativa'; end if;

  v_request:=jsonb_build_object('producto_id',v_producto,'estacion_id',p_estacion_id,'prioridad',p_prioridad);
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_ASIGNAR_PRODUCTO_ESTACION',v_request,p_terminal_id
  );
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  update public.tpv_producto_estaciones
     set activo=false,version=version+1,updated_at=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=v_producto
     and activo=true and estacion_id<>p_estacion_id;

  insert into public.tpv_producto_estaciones(
    empresa_id,local_id,producto_id,estacion_id,prioridad,activo,version,created_by
  ) values (
    p_empresa_id,p_local_id,v_producto,p_estacion_id,p_prioridad,true,1,auth.uid()
  )
  on conflict (empresa_id,local_id,producto_id,estacion_id)
  do update set prioridad=excluded.prioridad,activo=true,
                version=public.tpv_producto_estaciones.version+1,updated_at=now();

  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,
    payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'RUTA_PREPARACION',v_producto,
    'PRODUCTO_ESTACION_ASIGNADA',
    jsonb_build_object('producto_id',v_producto,'estacion_id',p_estacion_id,'prioridad',p_prioridad,'session_id',p_session_id),
    auth.uid(),p_terminal_id,clock_timestamp(),p_operating_day
  );

  v_result:=jsonb_build_object('ok',true,'producto_id',v_producto,'estacion_id',p_estacion_id);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$;
revoke all on function public.abc_asignar_producto_estacion(text,text,text,text,uuid,smallint,uuid,uuid,date) from public, anon, authenticated, service_role;
grant execute on function public.abc_asignar_producto_estacion(text,text,text,text,uuid,smallint,uuid,uuid,date) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_catalogo_guardar_productos(p_operation_id text, p_empresa_id text, p_local_id text, p_currency_code text, p_productos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_currency text:=upper(btrim(coalesce(p_currency_code,'')));
  v_n integer;
  v_ef_count integer;
  v_ef uuid;
  v_request jsonb;
  v_cmd jsonb;
  v_result jsonb;
  v_item jsonb;
  v_out jsonb:='[]'::jsonb;
  v_seen text[]:=array[]::text[];
  v_id text;
  v_loc text;
  v_emp text;
  v_nombre text;
  v_unidad text;
  v_tipo text;
  v_activo boolean;
  v_vendible boolean;
  v_requiere_preparacion boolean;
  v_frac boolean;
  v_prec integer;
  v_precio numeric;
  v_iva numeric;
  v_base numeric(24,8);
  v_stock numeric;
  v_piso numeric;
  v_minimo numeric;
  v_row public.catalogo_tpv_productos%rowtype;
  v_found boolean;
  v_rc integer;
  v_snapshot jsonb;
  v_estado text;
  v_motivo text;
  v_version bigint;
  c_creados integer:=0;
  c_actualizados integer:=0;
  c_sin_cambios integer:=0;
  c_desactivados integer:=0;
  c_omitidos integer:=0;
  c_stock integer:=0;
  v_espejo jsonb:='{}'::jsonb;
  v_patch jsonb;
  v_kv jsonb;
  v_kv_nuevo jsonb;
  v_lista text;
begin
  if auth.uid() is null
     or not private.abc_catalogo_puede_gestionar(p_empresa_id,p_local_id) then
    raise exception 'abc_catalogo_no_autorizado';
  end if;
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'moneda_catalogo_invalida'; end if;
  if p_productos is null or jsonb_typeof(p_productos)<>'array' then
    raise exception 'catalogo_productos_formato_invalido';
  end if;
  v_n:=jsonb_array_length(p_productos);
  if v_n=0 then raise exception 'catalogo_productos_vacio'; end if;
  if v_n>200 then raise exception 'catalogo_productos_demasiados'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_productos) e where jsonb_typeof(e)<>'object'
  ) then
    raise exception 'catalogo_producto_formato_invalido';
  end if;

  -- Contexto fiscal ya vinculado al local: exactamente uno activo con la moneda activa.
  select count(*), min(efl.entidad_fiscal_id::text)::uuid
    into v_ef_count, v_ef
    from public.entidad_fiscal_locales efl
    join public.entidades_fiscales ef
      on ef.empresa_id=efl.empresa_id and ef.id=efl.entidad_fiscal_id and ef.activa=true
    join public.entidad_fiscal_local_monedas elm
      on elm.empresa_id=efl.empresa_id and elm.local_id=efl.local_id
     and elm.entidad_fiscal_id=efl.entidad_fiscal_id
     and elm.currency_code=v_currency and elm.activa=true
   where efl.empresa_id=p_empresa_id
     and efl.local_id=p_local_id
     and efl.activa=true;
  if v_ef_count=0 then raise exception 'catalogo_contexto_fiscal_ausente'; end if;
  if v_ef_count>1 then raise exception 'catalogo_contexto_fiscal_ambiguo'; end if;

  v_request:=jsonb_build_object('currency_code',v_currency,'productos',p_productos);
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_CATALOGO_GUARDAR_PRODUCTOS',v_request,null
  );
  if (v_cmd->>'replayed')::boolean then
    return coalesce(v_cmd->'resultado',v_cmd);
  end if;

  -- Orden estable por id para que dos sincronizaciones simultaneas no se bloqueen entre si.
  for v_item in
    select e from jsonb_array_elements(p_productos) e order by e->>'id'
  loop
    v_estado:=null; v_motivo:=null; v_version:=null;
    v_id:=nullif(btrim(coalesce(v_item->>'id','')),'');
    v_loc:=nullif(btrim(coalesce(v_item->>'localId','')),'');
    v_emp:=nullif(btrim(coalesce(v_item->>'empresaId','')),'');

    if v_id is null or length(v_id)>200 then
      v_estado:='OMITIDO'; v_motivo:='id_invalido';
    elsif v_id=any(v_seen) then
      v_estado:='OMITIDO'; v_motivo:='id_duplicado';
    elsif v_emp is not null and v_emp<>p_empresa_id then
      v_estado:='OMITIDO'; v_motivo:='empresa_distinta';
    elsif v_loc is null then
      v_estado:='OMITIDO'; v_motivo:='sin_local';
    elsif v_loc<>p_local_id then
      v_estado:='OMITIDO'; v_motivo:='local_distinto';
    end if;
    if v_id is not null and not (v_id=any(v_seen)) then v_seen:=array_append(v_seen,v_id); end if;

    if v_estado is null then
      v_nombre:=nullif(btrim(coalesce(v_item->>'nombre','')),'');
      v_unidad:=coalesce(nullif(btrim(coalesce(v_item->>'unidad','')),''),'ud');
      v_tipo:=lower(btrim(coalesce(v_item->>'tipo','')));
      v_activo:=lower(btrim(coalesce(v_item->>'activo','true'))) not in ('false','f','0');
      v_frac:=lower(btrim(coalesce(v_item->>'fraccionable','false'))) in ('true','t','1');
      v_prec:=case
        when v_frac then least(6,greatest(0,coalesce(round(private.abc_catalogo_numero(v_item->>'precisionCantidad'))::integer,0)))
        else 0 end;
      v_vendible:=false;
      if v_activo then
        v_precio:=case
          when btrim(coalesce(v_item->>'precioVenta','')) = '' then 0
          else private.abc_catalogo_numero(v_item->>'precioVenta') end;
        v_iva:=round(private.abc_catalogo_numero(v_item->>'ivaVenta'),4);
        v_vendible:=(v_tipo='elaborado' or coalesce(v_precio,0)>0);
        v_requiere_preparacion:=lower(btrim(coalesce(
          nullif(v_item->>'requierePreparacion',''),
          nullif(v_item->>'requiere_preparacion',''),
          'true'
        ))) not in ('false','f','0');
        if v_precio is null then
          v_estado:='OMITIDO'; v_motivo:='precio_invalido';
        elsif v_vendible and (v_iva is null or v_iva>100) then
          v_estado:='OMITIDO'; v_motivo:='iva_invalido';
        end if;
      end if;
    end if;

    if v_estado is null then
      select * into v_row
        from public.catalogo_tpv_productos c
       where c.empresa_id=p_empresa_id and c.local_id=p_local_id
         and c.producto_id=v_id and c.currency_code=v_currency
       for update;
      v_found:=found;

      if not v_activo or not v_vendible then
        if v_found and v_row.activo then
          update public.catalogo_tpv_productos
             set activo=false, version=version+1, updated_at=now()
           where empresa_id=p_empresa_id and local_id=p_local_id
             and producto_id=v_id and currency_code=v_currency
          returning version into v_version;
          v_estado:='DESACTIVADO'; c_desactivados:=c_desactivados+1;
        elsif v_found then
          v_estado:='SIN_CAMBIOS'; v_version:=v_row.version; c_sin_cambios:=c_sin_cambios+1;
        else
          v_estado:='OMITIDO';
          v_motivo:=case when not v_activo then 'inactivo' else 'no_vendible' end;
        end if;
      elsif v_nombre is null then
        v_estado:='OMITIDO'; v_motivo:='nombre_requerido';
      else
        v_base:=round(v_precio/(1+v_iva/100),8);
        v_snapshot:=jsonb_build_object(
          'origen','ABC_P3_GUARDAR_PRODUCTOS',
          'operation_id',p_operation_id,
          'codigo',nullif(btrim(coalesce(v_item->>'codigo','')),''),
          'categoria',nullif(btrim(coalesce(v_item->>'categoria','')),''),
          'requiere_preparacion',v_requiere_preparacion
        );
        if not v_found then
          insert into public.catalogo_tpv_productos(
            empresa_id,local_id,producto_id,currency_code,entidad_fiscal_id,
            nombre,unidad,fraccionable,precision_cantidad,
            precio_unitario,precio_con_impuesto,impuesto_pct,requiere_preparacion,activo,version,snapshot_origen
          ) values (
            p_empresa_id,p_local_id,v_id,v_currency,v_ef,
            v_nombre,v_unidad,v_frac,v_prec,
            v_base,round(v_precio,8),v_iva,v_requiere_preparacion,true,1,v_snapshot
          );
          v_estado:='CREADO'; v_version:=1; c_creados:=c_creados+1;
        elsif v_row.nombre is distinct from v_nombre
           or v_row.unidad is distinct from v_unidad
           or v_row.fraccionable is distinct from v_frac
           or v_row.precision_cantidad::integer is distinct from v_prec
           or v_row.precio_con_impuesto is distinct from round(v_precio,8)
           or v_row.precio_unitario is distinct from v_base
           or v_row.impuesto_pct is distinct from v_iva
           or v_row.requiere_preparacion is distinct from v_requiere_preparacion
           or v_row.activo is distinct from true then
          update public.catalogo_tpv_productos
             set nombre=v_nombre, unidad=v_unidad, fraccionable=v_frac,
                 precision_cantidad=v_prec, precio_unitario=v_base,
                 precio_con_impuesto=round(v_precio,8), impuesto_pct=v_iva,
                 requiere_preparacion=v_requiere_preparacion,
                 activo=true, version=version+1, snapshot_origen=v_snapshot,
                 updated_at=now()
           where empresa_id=p_empresa_id and local_id=p_local_id
             and producto_id=v_id and currency_code=v_currency
          returning version into v_version;
          v_estado:='ACTUALIZADO'; c_actualizados:=c_actualizados+1;
        else
          v_estado:='SIN_CAMBIOS'; v_version:=v_row.version; c_sin_cambios:=c_sin_cambios+1;
        end if;

        -- Stock inicial solo si no existe fila: el stock vivo es del motor PM07.
        v_stock:=coalesce(private.abc_catalogo_numero(v_item->>'stock'),0);
        v_piso:=least(v_stock,coalesce(private.abc_catalogo_numero(v_item->>'stockPisoVenta'),0));
        v_minimo:=coalesce(private.abc_catalogo_numero(v_item->>'stockMinimo'),0);
        insert into public.stock_ubicacion(
          empresa_id,local_id,producto_id,almacen,piso,minimo,
          fraccionable,precision_cantidad,local_operable,unidad
        ) values (
          p_empresa_id,p_local_id,v_id,v_stock-v_piso,v_piso,v_minimo,
          v_frac,v_prec,true,v_unidad
        ) on conflict (empresa_id,local_id,producto_id) do nothing;
        get diagnostics v_rc = row_count;
        if v_rc>0 then c_stock:=c_stock+1; end if;
      end if;
    end if;

    -- Espejo (P3b): lo que el servidor acepta de cada producto recibido se refleja, solo en los
    -- campos de venta, en la copia de la lista heredada (bloque posterior al bucle).
    if v_estado is not null and v_estado<>'OMITIDO' then
      if v_activo then
        v_patch:=jsonb_strip_nulls(jsonb_build_object(
          'nombre',v_nombre,'unidad',v_unidad,'fraccionable',v_frac,
          'precioVenta',trim_scale(round(v_precio,8)),'ivaVenta',trim_scale(v_iva),
          'requierePreparacion',v_requiere_preparacion
        ));
        if v_frac then
          v_patch:=v_patch||jsonb_build_object('precisionCantidad',v_prec);
        end if;
        if v_item ? 'activo' then v_patch:=v_patch||jsonb_build_object('activo',true); end if;
      else
        v_patch:=jsonb_build_object('activo',false);
      end if;
      v_espejo:=v_espejo||jsonb_build_object(v_id,v_patch);
    end if;

    if v_estado='OMITIDO' then c_omitidos:=c_omitidos+1; end if;
    v_out:=v_out||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'id',v_id,'resultado',v_estado,'motivo',v_motivo,'version',v_version
    )));
  end loop;

  -- Espejo (P3b): la pantalla recarga la lista heredada de almacen_kv, y en QA la propia pantalla
  -- no puede escribirla (PM05). Sin este paso, tras recargar volvería el precio antiguo mientras el
  -- servidor cobra el nuevo. Solo se tocan, dentro de la fila `productos` de la empresa, los
  -- elementos recibidos de este local y solo sus campos de venta; no se crean ni se borran
  -- elementos, y el stock, el coste y el resto de campos no se modifican.
  v_lista:='sin_productos';
  if v_espejo<>'{}'::jsonb then
    v_lista:='sin_fila';
    select k.value into v_kv
      from public.almacen_kv k
     where k.key='productos' and k.empresa_id=p_empresa_id and jsonb_typeof(k.value)='array'
       for update;
    if found then
      select coalesce(jsonb_agg(
               case when v_espejo ? (t.e->>'id')
                     and coalesce(nullif(btrim(coalesce(t.e->>'localId','')),''),p_local_id)=p_local_id
                    then t.e||(v_espejo->(t.e->>'id'))
                    else t.e end
               order by t.ord),'[]'::jsonb)
        into v_kv_nuevo
        from jsonb_array_elements(v_kv) with ordinality as t(e,ord);
      if v_kv_nuevo is distinct from v_kv then
        update public.almacen_kv set value=v_kv_nuevo, updated_at=now() where key='productos' and empresa_id=p_empresa_id;
        v_lista:='actualizada';
      else
        v_lista:='sin_cambios';
      end if;
    end if;
  end if;

  v_result:=jsonb_build_object(
    'ok',true,
    'currency_code',v_currency,
    'resumen',jsonb_build_object(
      'creados',c_creados,'actualizados',c_actualizados,'sin_cambios',c_sin_cambios,
      'desactivados',c_desactivados,'omitidos',c_omitidos,'stock_inicial_creado',c_stock
    ),
    'productos',v_out,
    'lista_nube',v_lista
  );
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$;
revoke all on function public.abc_catalogo_guardar_productos(text,text,text,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.abc_catalogo_guardar_productos(text,text,text,text,jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_cerrar_cuenta_pagada(p_operation_id text, p_empresa_id text, p_local_id text, p_cuenta_id uuid, p_checkout_id uuid, p_expected_cuenta_version bigint, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cmd jsonb;
  v_request jsonb;
  v_result jsonb;
  v_cuenta public.cuentas_comerciales%rowtype;
  v_checkout public.checkouts%rowtype;
  v_total numeric(24,8) := 0;
  v_confirmado numeric(24,8) := 0;
  v_pedidos_cerrados integer := 0;
  v_ventas_selladas integer := 0;
  v_pedido record;
  v_pedido_ids uuid[] := array[]::uuid[];
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CUENTA_OPERAR') then
    raise exception 'cuenta_cierre_no_autorizado';
  end if;
  if nullif(btrim(coalesce(p_operation_id,'')),'') is null
     or p_empresa_id is null or p_local_id is null or p_cuenta_id is null
     or p_checkout_id is null or p_expected_cuenta_version is null
     or p_terminal_id is null or p_session_id is null or p_operating_day is null then
    raise exception 'cuenta_cierre_parametros_requeridos';
  end if;
  if not private.abc_terminal_sesion_operativa(
    p_empresa_id,p_local_id,p_terminal_id,p_session_id
  ) then
    raise exception 'terminal_sesion_no_operativa';
  end if;

  v_request := jsonb_build_object(
    'cuenta_id',p_cuenta_id,
    'checkout_id',p_checkout_id,
    'expected_cuenta_version',p_expected_cuenta_version,
    'terminal_id',p_terminal_id,
    'session_id',p_session_id,
    'operating_day',p_operating_day
  );
  v_cmd := private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_CERRAR_CUENTA_PAGADA',v_request,p_terminal_id
  );
  if (v_cmd->>'replayed')::boolean then
    return coalesce(v_cmd->'resultado',v_cmd);
  end if;

  select * into v_cuenta
    from public.cuentas_comerciales
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_cuenta_id
   for update;
  if not found then raise exception 'cuenta_no_encontrada'; end if;
  if v_cuenta.estado='CERRADA' then raise exception 'cuenta_ya_cerrada'; end if;
  if v_cuenta.estado<>'ABIERTA' then raise exception 'cuenta_no_cerrable'; end if;
  if v_cuenta.version<>p_expected_cuenta_version then raise exception 'cuenta_version_conflict'; end if;

  select * into v_checkout
    from public.checkouts
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_checkout_id
     and cuenta_id=p_cuenta_id and estado='COMPLETADO'
   for update;
  if not found then raise exception 'checkout_no_completado'; end if;
  if v_checkout.operating_day<>p_operating_day then raise exception 'operating_day_checkout_inconsistente'; end if;

  if exists(
    select 1 from public.checkouts c
     where c.empresa_id=p_empresa_id and c.local_id=p_local_id
       and c.cuenta_id=p_cuenta_id and c.estado in ('ABIERTO','EN_COBRO')
  ) then
    raise exception 'cuenta_checkout_abierto';
  end if;
  if not exists(
    select 1 from public.checkout_ventas cv
     where cv.empresa_id=p_empresa_id and cv.local_id=p_local_id
       and cv.checkout_id=p_checkout_id
  ) then
    raise exception 'checkout_sin_ventas';
  end if;

  select coalesce(sum(v.total),0)::numeric(24,8)
    into v_total
    from public.ventas_fiscales v
   where v.empresa_id=p_empresa_id and v.local_id=p_local_id
     and v.cuenta_id=p_cuenta_id and v.estado<>'CANCELADA';
  select coalesce(sum(a.sale_amount),0)::numeric(24,8)
    into v_confirmado
    from public.pago_aplicaciones a
    join public.pago_intentos i
      on i.empresa_id=a.empresa_id and i.local_id=a.local_id and i.id=a.intento_id
    join public.ventas_fiscales v
      on v.empresa_id=a.empresa_id and v.local_id=a.local_id and v.id=a.venta_fiscal_id
   where a.empresa_id=p_empresa_id and a.local_id=p_local_id
     and v.cuenta_id=p_cuenta_id and v.estado<>'CANCELADA' and i.estado='CONFIRMADO';
  if v_total<=0 then raise exception 'cuenta_sin_importe_cobrable'; end if;
  if abs(v_total-v_confirmado)>0.000001 then raise exception 'cuenta_saldo_pendiente'; end if;

  if exists(
    select 1 from public.pagos p
     where p.empresa_id=p_empresa_id and p.local_id=p_local_id
       and p.checkout_id=p_checkout_id
       and p.estado not in ('CONFIRMADO','REEMBOLSADO','RECHAZADO','CANCELADO')
  ) then
    raise exception 'cuenta_pago_no_resuelto';
  end if;
  if exists(
    select 1
      from public.reservas_saldo r
      join public.checkout_ventas cv
        on cv.empresa_id=r.empresa_id and cv.local_id=r.local_id and cv.id=r.checkout_venta_id
     where r.empresa_id=p_empresa_id and r.local_id=p_local_id
       and cv.checkout_id=p_checkout_id and r.estado='ACTIVA'
  ) then
    raise exception 'cuenta_reserva_saldo_activa';
  end if;
  if to_regclass('public.abc_cobro_incidencias') is not null and exists(
    select 1
      from public.abc_cobro_incidencias i
      join public.pago_intentos pi
        on pi.empresa_id=i.empresa_id and pi.local_id=i.local_id and pi.id=i.intento_id
      join public.pagos p
        on p.empresa_id=pi.empresa_id and p.local_id=pi.local_id and p.id=pi.pago_id
      join public.checkouts c
        on c.empresa_id=p.empresa_id and c.local_id=p.local_id and c.id=p.checkout_id
     where i.empresa_id=p_empresa_id and i.local_id=p_local_id
       and c.cuenta_id=p_cuenta_id and i.estado='ABIERTA'
  ) then
    raise exception 'cuenta_incidencia_cobro_abierta';
  end if;

  for v_pedido in
    select p.*
      from public.pedidos_tpv p
     where p.empresa_id=p_empresa_id and p.local_id=p_local_id and p.cuenta_id=p_cuenta_id
     order by p.created_at,p.id
     for update
  loop
    if v_pedido.estado not in ('SERVIDO','CERRADO','CANCELADO') then
      raise exception 'cuenta_pedido_no_cerrable';
    end if;
    if v_pedido.estado='SERVIDO' then
      update public.pedidos_tpv
         set estado='CERRADO',closed_at=now(),version=version+1
       where empresa_id=p_empresa_id and local_id=p_local_id and id=v_pedido.id;
      perform private.abc_registrar_transicion_pedido(
        p_empresa_id,p_local_id,v_pedido.id,p_operation_id,
        v_pedido.estado,'CERRADO',null,auth.uid(),p_terminal_id,p_session_id,
        p_operating_day,jsonb_build_object('cierre','CUENTA_PAGADA','checkout_id',p_checkout_id)
      );
      v_pedidos_cerrados:=v_pedidos_cerrados+1;
      v_pedido_ids:=array_append(v_pedido_ids,v_pedido.id);
    end if;
  end loop;

  update public.cuentas_comerciales
     set estado='CERRADA',closed_at=now(),version=version+1
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_cuenta_id
  returning version into v_cuenta.version;

  -- A-02: cerrar y sellar la venta fiscal de la cuenta. Hasta ahora nada en
  -- la base escribía `ventas_fiscales.estado` ni `locked_at`: toda venta
  -- quedaba ABIERTA para siempre, aunque estuviera cobrada y su cuenta
  -- cerrada. Se acota por cuenta, igual que el cálculo de importes de más
  -- arriba, y solo toca las ABIERTA, así que repetir el cierre es inocuo.
  update public.ventas_fiscales
     set estado='CERRADA',locked_at=now(),version=version+1
   where empresa_id=p_empresa_id and local_id=p_local_id
     and cuenta_id=p_cuenta_id and estado='ABIERTA';
  get diagnostics v_ventas_selladas = row_count;

  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,
    payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'CUENTA',p_cuenta_id::text,
    'CUENTA_CERRADA_PAGADA',
    jsonb_build_object(
      'checkout_id',p_checkout_id,
      'importe_total',v_total,
      'importe_confirmado',v_confirmado,
      'cuenta_version',v_cuenta.version,
      'pedidos_cerrados',v_pedidos_cerrados,'ventas_selladas',v_ventas_selladas,
      'pedido_ids',to_jsonb(v_pedido_ids)
    ),
    auth.uid(),p_terminal_id,now(),p_operating_day
  );

  v_result:=jsonb_build_object(
    'ok',true,'replayed',false,'cuenta_id',p_cuenta_id,
    'checkout_id',p_checkout_id,'estado','CERRADA',
    'cuenta_version',v_cuenta.version,'closed_at',now(),
    'importe_total',v_total,'importe_confirmado',v_confirmado,
    'pedidos_cerrados',v_pedidos_cerrados,'ventas_selladas',v_ventas_selladas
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
end $function$;
revoke all on function public.abc_cerrar_cuenta_pagada(text,text,text,uuid,uuid,bigint,uuid,uuid,date) from public, anon, authenticated, service_role;
grant execute on function public.abc_cerrar_cuenta_pagada(text,text,text,uuid,uuid,bigint,uuid,uuid,date) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_completar_venta_rapida(p_operation_id text, p_empresa_id text, p_local_id text, p_pedido_id uuid, p_expected_pedido_version bigint, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_pedido public.pedidos_tpv%rowtype;
  v_modalidad text;
  v_linea record;
  v_objetivos text[];
  v_objetivo text;
  v_linea_version bigint;
  v_pedido_version bigint;
  v_r jsonb;
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_COBRO_INICIAR') then
    raise exception 'venta_rapida_no_autorizada';
  end if;
  if p_pedido_id is null or p_expected_pedido_version is null or p_terminal_id is null
     or p_session_id is null or p_operating_day is null or p_operation_id is null then
    raise exception 'venta_rapida_parametros_requeridos';
  end if;
  if not private.abc_terminal_sesion_operativa(p_empresa_id, p_local_id, p_terminal_id, p_session_id) then
    raise exception 'terminal_sesion_no_operativa';
  end if;

  select * into v_pedido
    from public.pedidos_tpv
   where empresa_id = p_empresa_id and local_id = p_local_id and id = p_pedido_id
   for update;
  if not found then raise exception 'pedido_no_encontrado'; end if;

  select c.modalidad into v_modalidad
    from public.cuentas_comerciales c
   where c.empresa_id = p_empresa_id and c.local_id = p_local_id and c.id = v_pedido.cuenta_id;
  if v_modalidad is distinct from 'BARRA' then
    raise exception 'venta_rapida_modalidad_no_permitida';
  end if;
  if v_pedido.estado in ('CERRADO', 'CANCELADO') then raise exception 'pedido_no_operable'; end if;

  v_pedido_version := v_pedido.version;
  if v_pedido_version <> p_expected_pedido_version
     and exists(select 1 from public.pedido_lineas
                 where empresa_id = p_empresa_id and local_id = p_local_id and pedido_id = p_pedido_id
                   and estado in ('CONFIRMADA', 'ENVIADA', 'EN_PREPARACION', 'PREPARADA')) then
    raise exception 'pedido_version_conflict';
  end if;

  perform set_config('app.abc_venta_rapida', txid_current()::text, true);

  -- F1-06: si las líneas aún no se han enviado, se envían aquí, con la marca de venta rápida
  -- puesta, para que el envío no genere comanda de cocina ni efecto pendiente.
  if v_pedido.estado = 'ABIERTO'
     and exists(select 1 from public.pedido_lineas
                 where empresa_id = p_empresa_id and local_id = p_local_id and pedido_id = p_pedido_id
                   and estado = 'CONFIRMADA') then
    v_r := public.abc_enviar_pedido(
      p_operation_id || ':enviar', p_empresa_id, p_local_id, p_pedido_id,
      v_pedido_version, p_terminal_id, p_session_id, p_operating_day
    );
    v_pedido_version := (v_r->>'pedido_version')::bigint;
  end if;

  for v_linea in
    select l.id, l.estado, l.version
      from public.pedido_lineas l
     where l.empresa_id = p_empresa_id and l.local_id = p_local_id and l.pedido_id = p_pedido_id
       and l.estado in ('ENVIADA', 'EN_PREPARACION', 'PREPARADA')
     order by l.id
  loop
    v_linea_version := v_linea.version;
    v_objetivos := case v_linea.estado
      when 'ENVIADA' then array['EN_PREPARACION', 'PREPARADA', 'SERVIDA']
      when 'EN_PREPARACION' then array['PREPARADA', 'SERVIDA']
      else array['SERVIDA']
    end;
    foreach v_objetivo in array v_objetivos loop
      v_r := private.abc_transicionar_linea_operativa(
        v_objetivo,
        p_operation_id || ':' || v_linea.id::text || ':' || v_objetivo,
        p_empresa_id, p_local_id, v_linea.id,
        v_linea_version, v_pedido_version,
        p_terminal_id, p_session_id, p_operating_day
      );
      v_linea_version := (v_r->>'linea_version')::bigint;
      v_pedido_version := (v_r->>'pedido_version')::bigint;
    end loop;
  end loop;

  select * into v_pedido
    from public.pedidos_tpv
   where empresa_id = p_empresa_id and local_id = p_local_id and id = p_pedido_id;

  return jsonb_build_object(
    'ok', true,
    'pedido_id', p_pedido_id,
    'pedido_estado', v_pedido.estado,
    'pedido_version', v_pedido.version,
    'lineas', coalesce((
      select jsonb_agg(jsonb_build_object('linea_id', l.id, 'estado', l.estado, 'linea_version', l.version) order by l.id)
        from public.pedido_lineas l
       where l.empresa_id = p_empresa_id and l.local_id = p_local_id and l.pedido_id = p_pedido_id
    ), '[]'::jsonb)
  );
end
$function$;
revoke all on function public.abc_completar_venta_rapida(text,text,text,uuid,bigint,uuid,uuid,date) from public, anon, authenticated, service_role;
grant execute on function public.abc_completar_venta_rapida(text,text,text,uuid,bigint,uuid,uuid,date) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_confirmar_cierre_provisional(p_operation_id text, p_empresa_id text, p_local_id text, p_session_id uuid, p_terminal_id uuid, p_currency_code text, p_counted_amount numeric, p_operating_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  return public.abc_confirmar_cierre_provisional_v2(
    p_operation_id,
    p_empresa_id,
    p_local_id,
    p_session_id,
    p_terminal_id,
    p_currency_code,
    p_counted_amount,
    p_operating_day,
    'manual',
    '{}'::jsonb
  );
end
$function$;
revoke all on function public.abc_confirmar_cierre_provisional(text,text,text,uuid,uuid,text,numeric,date) from public, anon, authenticated, service_role;
grant execute on function public.abc_confirmar_cierre_provisional(text,text,text,uuid,uuid,text,numeric,date) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_ensayar_cierre_sesion_caja(p_operation_id text, p_empresa_id text, p_local_id text, p_session_id uuid, p_terminal_id uuid, p_operating_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cmd jsonb;
  v_result jsonb;
  v_request jsonb;
  v_informe jsonb;
  v_session public.caja_sesiones%rowtype;
  v_currency text:='EUR';
  v_expected numeric(24,8);
  v_counted numeric(24,8);
  v_difference numeric(24,8);
  v_c04_blockers jsonb;
  v_blockers jsonb:='[]'::jsonb;
  v_documentos_conciliados integer:=0;
  v_documentos_pendientes integer:=0;
  v_conciliaciones_registradas integer:=0;
  v_resultado text;
  v_explicacion text;
  v_ensayo_id uuid;
  v_informe_hash text;
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR') then
    raise exception 'ensayo_cierre_no_autorizado';
  end if;
  if p_operation_id is null or p_session_id is null or p_terminal_id is null or p_operating_day is null then
    raise exception 'ensayo_cierre_parametros_invalidos';
  end if;

  v_request:=jsonb_build_object(
    'session_id',p_session_id,
    'terminal_id',p_terminal_id,
    'operating_day',p_operating_day
  );
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_ENSAYAR_CIERRE_SESION_CAJA',v_request,p_terminal_id
  );
  if (v_cmd->>'replayed')::boolean then
    return coalesce(v_cmd->'resultado',v_cmd);
  end if;

  select * into v_session
    from public.caja_sesiones s
   where s.empresa_id=p_empresa_id
     and s.local_id=p_local_id
     and s.id=p_session_id;
  if not found then raise exception 'sesion_caja_no_encontrada'; end if;
  if not exists (
    select 1 from public.caja_sesion_terminales st
     where st.empresa_id=p_empresa_id
       and st.local_id=p_local_id
       and st.session_id=p_session_id
       and st.terminal_id=p_terminal_id
       and st.hasta is null
  ) then
    raise exception 'terminal_no_vinculado_sesion';
  end if;

  if v_session.estado not in ('ABIERTA','EN_CIERRE','CIERRE_PROVISIONAL') then
    v_blockers:=v_blockers||jsonb_build_array('SESION_NO_REVISABLE');
  end if;

  v_c04_blockers:=private.abc_c04_bloqueos_cierre(p_empresa_id,p_local_id,p_session_id);
  v_blockers:=v_blockers||v_c04_blockers;

  select round(coalesce(sum(coalesce(co.efecto_efectivo,0)),0),8)::numeric(24,8)
    into v_expected
    from public.caja_operaciones co
   where co.empresa_id=p_empresa_id
     and co.local_id=p_local_id
     and co.session_id=p_session_id
     and upper(coalesce(co.currency_code,v_currency))=v_currency;

  select cc.counted_amount
    into v_counted
    from public.caja_conteos cc
    join public.caja_cierres c on c.id=cc.cierre_id
   where cc.empresa_id=p_empresa_id
     and cc.local_id=p_local_id
     and c.session_id=p_session_id
     and cc.currency_code=v_currency
   order by cc.created_at desc,cc.numero desc
   limit 1;
  if v_counted is null then
    v_blockers:=v_blockers||jsonb_build_array('CONTEO_FALTANTE');
    v_difference:=null;
  else
    v_difference:=(v_counted-v_expected)::numeric(24,8);
    if v_difference<>0 then v_blockers:=v_blockers||jsonb_build_array('DIFERENCIA_EFECTIVO'); end if;
  end if;

  select count(*)::integer,
         count(*) filter (where latest.resultado='CONCILIADO')::integer,
         count(*) filter (where latest.resultado in ('PENDIENTE_ENTREGA','INCONSISTENTE'))::integer
    into v_conciliaciones_registradas,v_documentos_conciliados,v_documentos_pendientes
    from (
      select distinct on (r.documento_id) r.documento_id,r.resultado
        from public.abc_c11_conciliaciones_documentales r
       where r.empresa_id=p_empresa_id and r.local_id=p_local_id
       order by r.documento_id,r.revision desc
    ) latest
    join public.abc_c05_documentos_emitidos d
      on d.empresa_id=p_empresa_id and d.local_id=p_local_id
     and d.id=latest.documento_id
   where d.session_id=p_session_id;
  if v_documentos_pendientes>0 then
    v_blockers:=v_blockers||jsonb_build_array('CONCILIACIONES_DOCUMENTALES_PENDIENTES');
  end if;

  v_resultado:=case
    when v_blockers ? 'PAGOS_PENDIENTES'
      or v_blockers ? 'EFECTOS_PENDIENTES'
      or v_blockers ? 'SESION_NO_REVISABLE'
      or v_blockers ? 'VENTAS_SIN_DOCUMENTO' then 'BLOQUEADO'
    when jsonb_array_length(v_blockers)=0 then 'APTO_CIERRE'
    else 'PENDIENTE'
  end;
  v_explicacion:=case v_resultado
    when 'APTO_CIERRE' then 'La sesion tiene conteo, efectivo conciliado y cadena documental sin bloqueos; el ensayo no cierra la sesion.'
    when 'BLOQUEADO' then 'La sesion no puede avanzar al cierre porque existe un bloqueo operativo que debe resolverse.'
    else 'El cierre puede revisarse, pero quedan comprobaciones pendientes antes de considerarlo apto.'
  end;
  v_informe:=jsonb_build_object(
    'tipo','ENSAYO_CIERRE',
    'sin_cambios',true,
    'mutaciones',jsonb_build_object('caja_sesiones',false,'caja_cierres',false,'caja_conteos',false,'pagos',false,'efectos_pendientes',false,'documentos',false),
    'sesion',jsonb_build_object('id',p_session_id,'estado',v_session.estado,'version',v_session.version,'operating_day',p_operating_day,'terminal_id',p_terminal_id),
    'caja',jsonb_build_object('currency_code',v_currency,'expected_amount',v_expected,'counted_amount',v_counted,'difference',v_difference),
    'documentos',jsonb_build_object('conciliaciones_registradas',v_conciliaciones_registradas,'documentos_conciliados',v_documentos_conciliados,'documentos_pendientes',v_documentos_pendientes),
    'bloqueos',v_blockers,
    'resultado',v_resultado,
    'explicacion',v_explicacion
  );
  v_informe_hash:=private.abc_request_hash(v_informe);
  insert into public.abc_c12_ensayos_cierre(
    empresa_id,local_id,session_id,terminal_id,operating_day,resultado,informe,informe_hash,operation_id
  ) values (
    p_empresa_id,p_local_id,p_session_id,p_terminal_id,p_operating_day,v_resultado,v_informe,v_informe_hash,p_operation_id
  ) returning id into v_ensayo_id;
  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'CAJA_SESION',p_session_id::text,'CIERRE_ENSAYADO',
    jsonb_build_object('ensayo_id',v_ensayo_id,'resultado',v_resultado,'informe_hash',v_informe_hash,'bloqueos',v_blockers),
    auth.uid(),p_terminal_id,now(),p_operating_day
  );
  v_result:=jsonb_build_object('ok',true,'ensayo_id',v_ensayo_id,'session_id',p_session_id,'resultado',v_resultado,'informe_hash',v_informe_hash,'informe',v_informe);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin perform private.abc_operacion_fallar(p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm)); exception when others then null; end;
  raise;
end $function$;
revoke all on function public.abc_ensayar_cierre_sesion_caja(text,text,text,uuid,uuid,date) from public, anon, authenticated, service_role;
grant execute on function public.abc_ensayar_cierre_sesion_caja(text,text,text,uuid,uuid,date) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_enviar_pedido(p_operation_id text, p_empresa_id text, p_local_id text, p_pedido_id uuid, p_expected_pedido_version bigint, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_pedido public.pedidos_tpv%rowtype;
  v_cmd jsonb;
  v_request jsonb;
  v_result jsonb;
  v_lineas integer;
  v_new_version bigint;
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_PEDIDO_ENVIAR') then
    raise exception 'pedido_enviar_no_autorizado';
  end if;
  if p_pedido_id is null or p_expected_pedido_version is null
     or p_terminal_id is null or p_session_id is null or p_operating_day is null then
    raise exception 'pedido_enviar_parametros_requeridos';
  end if;
  if not private.abc_terminal_sesion_operativa(
    p_empresa_id,p_local_id,p_terminal_id,p_session_id
  ) then
    raise exception 'terminal_sesion_no_operativa';
  end if;

  v_request:=jsonb_build_object(
    'pedido_id',p_pedido_id,'expected_pedido_version',p_expected_pedido_version,
    'terminal_id',p_terminal_id,'session_id',p_session_id,'operating_day',p_operating_day
  );
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_ENVIAR_PEDIDO',v_request,p_terminal_id
  );
  if (v_cmd->>'replayed')::boolean then
    return coalesce(v_cmd->'resultado',v_cmd);
  end if;

  select *
    into v_pedido
    from public.pedidos_tpv
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_pedido_id
   for update;
  if not found then raise exception 'pedido_no_encontrado'; end if;
  if v_pedido.estado<>'ABIERTO' then raise exception 'pedido_no_enviable'; end if;
  if v_pedido.version<>p_expected_pedido_version then raise exception 'pedido_version_conflict'; end if;
  if v_pedido.created_operating_day<>p_operating_day then raise exception 'operating_day_pedido_inconsistente'; end if;

  perform 1
    from public.pedido_lineas
   where empresa_id=p_empresa_id and local_id=p_local_id and pedido_id=p_pedido_id
   order by id
   for update;

  select count(*) filter (where estado<>'CANCELADA')
    into v_lineas
    from public.pedido_lineas
   where empresa_id=p_empresa_id and local_id=p_local_id and pedido_id=p_pedido_id;

  if v_lineas=0 then raise exception 'pedido_sin_lineas_enviables'; end if;
  if exists(
    select 1 from public.pedido_lineas
     where empresa_id=p_empresa_id and local_id=p_local_id and pedido_id=p_pedido_id
       and estado<>'CANCELADA'
       and estado<>'CONFIRMADA'
  ) then
    raise exception 'pedido_lineas_no_confirmadas';
  end if;

  -- Se ejecuta después de bloquear el pedido y las líneas, y antes de
  -- insertar cualquier transición. Un cambio de ruta concurrente no puede
  -- producir un falso éxito del envío.
  perform private.abc_a10_validar_rutas_envio(
    p_empresa_id,p_local_id,p_pedido_id,v_pedido.currency_code
  );

  insert into public.pedido_linea_transiciones(
    empresa_id,local_id,pedido_id,linea_id,operation_id,
    estado_anterior,estado_nuevo,motivo,actor_user_id,
    terminal_id,session_id,occurred_at,operating_day,metadata
  )
  select empresa_id,local_id,pedido_id,id,p_operation_id,
         estado,'ENVIADA',null,auth.uid(),p_terminal_id,p_session_id,
         now(),p_operating_day,
         jsonb_build_object('origen','ENVIO_PEDIDO','linea_version',version+1)
    from public.pedido_lineas
   where empresa_id=p_empresa_id and local_id=p_local_id and pedido_id=p_pedido_id
     and estado='CONFIRMADA';

  update public.pedido_lineas
     set estado='ENVIADA',
         version=version+1
   where empresa_id=p_empresa_id and local_id=p_local_id and pedido_id=p_pedido_id
     and estado='CONFIRMADA';

  update public.pedidos_tpv
     set estado='ENVIADO',
         version=version+1
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_pedido_id
  returning version into v_new_version;

  perform private.abc_registrar_transicion_pedido(
    p_empresa_id,p_local_id,p_pedido_id,p_operation_id,
    v_pedido.estado,'ENVIADO',null,auth.uid(),p_terminal_id,p_session_id,
    p_operating_day,jsonb_build_object('lineas_enviadas',v_lineas)
  );

  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,
    payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'PEDIDO',p_pedido_id::text,'PEDIDO_ENVIADO',
    jsonb_build_object(
      'estado_anterior',v_pedido.estado,'estado','ENVIADO',
      'pedido_version',v_new_version,'lineas_enviadas',v_lineas,'session_id',p_session_id
    ),
    auth.uid(),p_terminal_id,now(),p_operating_day
  );

  v_result:=jsonb_build_object(
    'ok',true,'pedido_id',p_pedido_id,'estado','ENVIADO',
    'pedido_version',v_new_version,'lineas_enviadas',v_lineas
  );
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$;
revoke all on function public.abc_enviar_pedido(text,text,text,uuid,bigint,uuid,uuid,date) from public, anon, authenticated, service_role;
grant execute on function public.abc_enviar_pedido(text,text,text,uuid,bigint,uuid,uuid,date) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_finalizar_cierre_sesion_caja(p_operation_id text, p_empresa_id text, p_local_id text, p_session_id uuid, p_terminal_id uuid, p_currency_code text, p_operating_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cmd jsonb;
  v_result jsonb;
  v_cierre public.caja_cierres%rowtype;
  v_counted numeric(24,8);
  v_expected numeric(24,8);
  v_difference numeric(24,8);
  v_blockers jsonb;
  v_currency text:=upper(btrim(coalesce(p_currency_code,'')));
  v_terminales_liberados integer:=0;
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR') then
    raise exception 'abc_caja_no_autorizado';
  end if;
  if v_currency !~ '^[A-Z]{3}$' or p_session_id is null or p_terminal_id is null or p_operating_day is null then
    raise exception 'cierre_final_parametros_invalidos';
  end if;
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_FINALIZAR_CIERRE_SESION',
    jsonb_build_object('session_id',p_session_id,'terminal_id',p_terminal_id,'currency_code',v_currency,'operating_day',p_operating_day),p_terminal_id
  );
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;
  if not exists (
    select 1 from public.caja_sesion_terminales st
     where st.empresa_id=p_empresa_id and st.local_id=p_local_id
       and st.session_id=p_session_id and st.terminal_id=p_terminal_id and st.hasta is null
  ) then raise exception 'terminal_no_vinculado_sesion'; end if;
  select * into v_cierre from public.caja_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.session_id=p_session_id and c.estado='PROVISIONAL' for update;
  if not found then raise exception 'cierre_provisional_no_encontrado'; end if;
  perform 1 from public.caja_sesiones s
   where s.empresa_id=p_empresa_id and s.local_id=p_local_id and s.id=p_session_id and s.estado='CIERRE_PROVISIONAL' for update;
  if not found then raise exception 'sesion_no_provisional'; end if;
  v_blockers:=private.abc_c04_bloqueos_cierre(p_empresa_id,p_local_id,p_session_id);
  if jsonb_array_length(v_blockers)>0 then raise exception 'cierre_definitivo_bloqueado:%',v_blockers::text; end if;
  select cc.counted_amount into v_counted from public.caja_conteos cc
   where cc.cierre_id=v_cierre.id and cc.currency_code=v_currency order by cc.numero desc limit 1;
  if v_counted is null then raise exception 'conteo_cierre_faltante'; end if;
  v_expected:=round(coalesce((select sum(coalesce(co.efecto_efectivo,0)) from public.caja_operaciones co
    where co.empresa_id=p_empresa_id and co.local_id=p_local_id and co.session_id=p_session_id
      and upper(coalesce(co.currency_code,v_currency))=v_currency),0),8)::numeric(24,8);
  v_difference:=(v_counted-v_expected)::numeric(24,8);
  update public.caja_cierres set estado='FINAL',version=version+1,finalizado_por=auth.uid(),completed_at=now(),
    expected_snapshot=expected_snapshot||jsonb_build_object('expected_amount',v_expected,'counted_amount',v_counted,'difference',v_difference,'finalized_at',now())
   where id=v_cierre.id;
  update public.caja_sesiones set estado='CERRADA_FINAL',cerrada_at=now(),version=version+1
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_session_id;
  update public.caja_sesion_terminales set hasta=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and session_id=p_session_id and hasta is null;
  get diagnostics v_terminales_liberados = row_count;
  update public.caja_sesion_responsables set hasta=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and session_id=p_session_id and hasta is null;
  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'CAJA_SESION',p_session_id::text,'CAJA_SESION_CERRADA',
    jsonb_build_object('cierre_id',v_cierre.id,'expected_amount',v_expected,'counted_amount',v_counted,'difference',v_difference,
      'terminales_liberados',v_terminales_liberados),auth.uid(),p_terminal_id,now(),p_operating_day
  );
  v_result:=jsonb_build_object('ok',true,'session_id',p_session_id,'cierre_id',v_cierre.id,'estado','CERRADA_FINAL',
    'expected_amount',v_expected,'counted_amount',v_counted,'difference',v_difference,'terminales_liberados',v_terminales_liberados);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin
    perform private.abc_operacion_fallar(p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm));
  exception when others then null; end;
  raise;
end $function$;
revoke all on function public.abc_finalizar_cierre_sesion_caja(text,text,text,uuid,uuid,text,date) from public, anon, authenticated, service_role;
grant execute on function public.abc_finalizar_cierre_sesion_caja(text,text,text,uuid,uuid,text,date) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_iniciar_cobro(p_operation_id text, p_empresa_id text, p_local_id text, p_checkout_id uuid, p_pago_id uuid, p_intento_id uuid, p_medio text, p_importe_objetivo numeric, p_payment_currency_code text, p_terminal_id uuid, p_importe_recibido numeric DEFAULT NULL::numeric, p_cambio_entregado numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cmd jsonb; v_request jsonb; v_medio text:=upper(btrim(coalesce(p_medio,'')));
  v_payment_currency text:=upper(btrim(coalesce(p_payment_currency_code,'')));
  v_sale_currency text; v_operating_day date; v_cuenta_id uuid; v_total numeric(24,8):=0;
  v_restante numeric(24,8); v_disponible numeric(24,8); v_asignado numeric(24,8);
  v_ids uuid[]; r record; v_result jsonb;
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_INICIAR') then
    raise exception 'abc_cobro_no_autorizado';
  end if;
  if v_medio='EFECTIVO'
     and not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_EFECTIVO') then
    raise exception 'abc_efectivo_no_autorizado';
  end if;
  if p_checkout_id is null or p_pago_id is null or p_intento_id is null or p_terminal_id is null then
    raise exception 'cobro_parametros_requeridos';
  end if;
  if v_medio not in ('EFECTIVO','TARJETA','TRANSFERENCIA','OTRO','BIZUM') then raise exception 'medio_pago_invalido'; end if;
  if p_importe_objetivo is null or p_importe_objetivo<=0 then raise exception 'importe_pago_invalido'; end if;
  if v_payment_currency !~ '^[A-Z]{3}$' then raise exception 'moneda_pago_invalida'; end if;

  v_request:=jsonb_build_object(
    'checkout_id',p_checkout_id,'pago_id',p_pago_id,'intento_id',p_intento_id,
    'medio',v_medio,'importe_objetivo',p_importe_objetivo,
    'payment_currency_code',v_payment_currency,'terminal_id',p_terminal_id,
    'importe_recibido',p_importe_recibido,'cambio_entregado',p_cambio_entregado
  );
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_INICIAR_COBRO',v_request,p_terminal_id
  );
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  select c.currency_code,c.operating_day,c.cuenta_id into v_sale_currency,v_operating_day,v_cuenta_id
    from public.checkouts c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.id=p_checkout_id
     and c.estado in ('ABIERTO','EN_COBRO') for update;
  if not found then raise exception 'checkout_no_cobrable'; end if;
  if v_payment_currency<>v_sale_currency then raise exception 'conversion_divisa_no_habilitada'; end if;
  perform private.abc_bloquear_cuenta_cobro_interlock(p_empresa_id,p_local_id,v_cuenta_id);

  select array_agg(cv.venta_fiscal_id order by cv.venta_fiscal_id) into v_ids
    from public.checkout_ventas cv
   where cv.empresa_id=p_empresa_id and cv.local_id=p_local_id and cv.checkout_id=p_checkout_id;
  if v_ids is null then raise exception 'checkout_sin_ventas'; end if;
  perform private.abc_bloquear_ventas(p_empresa_id,p_local_id,v_ids);

  for r in select cv.id,cv.venta_fiscal_id from public.checkout_ventas cv
    where cv.empresa_id=p_empresa_id and cv.local_id=p_local_id and cv.checkout_id=p_checkout_id
    order by cv.venta_fiscal_id,cv.id
  loop
    v_total:=v_total+private.abc_saldo_disponible(p_empresa_id,p_local_id,r.venta_fiscal_id);
  end loop;
  if p_importe_objetivo>v_total then raise exception 'saldo_insuficiente'; end if;

  if v_medio='EFECTIVO' then
    if p_importe_recibido is null or p_cambio_entregado is null
       or p_importe_recibido<p_importe_objetivo or p_cambio_entregado<0
       or p_importe_recibido-p_cambio_entregado<>p_importe_objetivo then
      raise exception 'efectivo_recibido_cambio_inconsistente';
    end if;
  elsif p_importe_recibido is not null or p_cambio_entregado is not null then
    raise exception 'efectivo_solo_para_medio_efectivo';
  end if;

  insert into public.pagos(
    id,empresa_id,local_id,checkout_id,medio,estado,sale_currency_code,payment_currency_code,
    importe_objetivo,importe_recibido,cambio_entregado,version,created_by
  ) values (
    p_pago_id,p_empresa_id,p_local_id,p_checkout_id,v_medio,'PENDIENTE',
    v_sale_currency,v_payment_currency,p_importe_objetivo,p_importe_recibido,p_cambio_entregado,1,auth.uid()
  );
  insert into public.pago_intentos(
    id,empresa_id,local_id,pago_id,abc_command_id,estado,requested_amount,payment_currency_code,
    authorization_status,capture_status,settlement_status
  ) values (
    p_intento_id,p_empresa_id,p_local_id,p_pago_id,p_operation_id,'PENDIENTE',
    p_importe_objetivo,v_payment_currency,
    case when v_medio='EFECTIVO' then 'NO_APLICA' else 'PENDIENTE' end,
    case when v_medio='EFECTIVO' then 'NO_APLICA' else 'PENDIENTE' end,
    case when v_medio='EFECTIVO' then 'NO_APLICA' else 'PENDIENTE' end
  );

  v_restante:=p_importe_objetivo;
  for r in select cv.id,cv.venta_fiscal_id from public.checkout_ventas cv
    where cv.empresa_id=p_empresa_id and cv.local_id=p_local_id and cv.checkout_id=p_checkout_id
    order by cv.venta_fiscal_id,cv.id
  loop
    exit when v_restante<=0;
    v_disponible:=private.abc_saldo_disponible(p_empresa_id,p_local_id,r.venta_fiscal_id);
    if v_disponible>0 then
      v_asignado:=least(v_restante,v_disponible);
      insert into public.reservas_saldo(
        id,empresa_id,local_id,intento_id,checkout_venta_id,venta_fiscal_id,
        sale_currency_code,importe_reservado,estado
      ) values (
        gen_random_uuid(),p_empresa_id,p_local_id,p_intento_id,r.id,
        r.venta_fiscal_id,v_sale_currency,v_asignado,'ACTIVA'
      );
      v_restante:=v_restante-v_asignado;
    end if;
  end loop;
  if v_restante<>0 then raise exception 'reserva_incompleta'; end if;

  update public.checkouts set estado='EN_COBRO',
    version=case when estado='ABIERTO' then version+1 else version end
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_checkout_id;

  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,
    payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'PAGO',p_pago_id::text,'PAGO_INTENTO_INICIADO',
    jsonb_build_object('checkout_id',p_checkout_id,'intento_id',p_intento_id,
      'medio',v_medio,'importe',p_importe_objetivo,'currency_code',v_payment_currency),
    auth.uid(),p_terminal_id,now(),v_operating_day
  );


  if v_medio<>'EFECTIVO' then
    perform private.abc_encolar_efecto(
      p_empresa_id,p_local_id,p_operation_id,
      'PROVIDER_COBRO',
      'pago-intento:'||p_intento_id::text,
      jsonb_build_object(
        'pago_id',p_pago_id,
        'intento_id',p_intento_id,
        'checkout_id',p_checkout_id,
        'medio',v_medio,
        'importe',p_importe_objetivo,
        'currency_code',v_payment_currency,
        'terminal_id',p_terminal_id,
        'operating_day',v_operating_day
      )
    );
  end if;

  v_result:=jsonb_build_object('ok',true,'pago_id',p_pago_id,'intento_id',p_intento_id,
    'estado','PENDIENTE','importe_reservado',p_importe_objetivo);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$;
revoke all on function public.abc_iniciar_cobro(text,text,text,uuid,uuid,uuid,text,numeric,text,uuid,numeric,numeric) from public, anon, authenticated, service_role;
grant execute on function public.abc_iniciar_cobro(text,text,text,uuid,uuid,uuid,text,numeric,text,uuid,numeric,numeric) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_reabrir_cierre_provisional(p_operation_id text, p_empresa_id text, p_local_id text, p_session_id uuid, p_terminal_id uuid, p_motivo text, p_operating_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cmd jsonb;
  v_result jsonb;
  v_cierre public.caja_cierres%rowtype;
  v_motivo text:=nullif(btrim(coalesce(p_motivo,'')), '');
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CIERRE_REABRIR') then
    raise exception 'abc_caja_no_autorizado';
  end if;
  if v_motivo is null or p_session_id is null or p_terminal_id is null or p_operating_day is null then
    raise exception 'reapertura_motivo_requerido';
  end if;
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_REABRIR_CIERRE_PROVISIONAL',
    jsonb_build_object('session_id',p_session_id,'terminal_id',p_terminal_id,'motivo',v_motivo,'operating_day',p_operating_day),p_terminal_id
  );
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;
  if not exists (
    select 1 from public.caja_sesion_terminales st
     where st.empresa_id=p_empresa_id and st.local_id=p_local_id
       and st.session_id=p_session_id and st.terminal_id=p_terminal_id and st.hasta is null
  ) then raise exception 'terminal_no_vinculado_sesion'; end if;
  select * into v_cierre from public.caja_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.session_id=p_session_id and c.estado='PROVISIONAL' for update;
  if not found then raise exception 'cierre_provisional_no_encontrado'; end if;
  perform 1 from public.caja_sesiones s
   where s.empresa_id=p_empresa_id and s.local_id=p_local_id and s.id=p_session_id and s.estado='CIERRE_PROVISIONAL' for update;
  if not found then raise exception 'sesion_no_provisional'; end if;
  update public.caja_cierres set estado='CANCELADO',version=version+1,finalizado_por=auth.uid(),completed_at=now(),
    expected_snapshot=expected_snapshot||jsonb_build_object('reopened',true,'reopen_reason',v_motivo,'reopened_at',now())
   where id=v_cierre.id;
  update public.caja_sesiones set estado='ABIERTA',version=version+1
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_session_id;
  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'CAJA_SESION',p_session_id::text,'CAJA_SESION_REABIERTA',
    jsonb_build_object('cierre_id',v_cierre.id,'motivo',v_motivo),auth.uid(),p_terminal_id,now(),p_operating_day
  );
  v_result:=jsonb_build_object('ok',true,'session_id',p_session_id,'cierre_id',v_cierre.id,'estado','ABIERTA','motivo',v_motivo);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin
    perform private.abc_operacion_fallar(p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm));
  exception when others then null; end;
  raise;
end $function$;
revoke all on function public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date) from public, anon, authenticated, service_role;
grant execute on function public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date) to authenticated;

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
end $function$;
revoke all on function private.abc_a10_procesar_transiciones_linea() from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.abc_c05_guard_documento()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if old.empresa_id<>new.empresa_id
     or old.local_id<>new.local_id
     or old.serie_id<>new.serie_id
     or old.tipo_documento<>new.tipo_documento
     or old.codigo_serie<>new.codigo_serie
     or old.numero<>new.numero
     or old.operation_id<>new.operation_id
     or old.session_id is distinct from new.session_id then
    raise exception 'documento_identidad_inmutable';
  end if;
  if old.estado='EMITIDO' and (new.estado<>old.estado or new.resultado<>old.resultado) then
    raise exception 'documento_emitido_inmutable';
  end if;
  return new;
end $function$;
revoke all on function private.abc_c05_guard_documento() from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.abc_calcular_linea_tpv(p_empresa_id text, p_local_id text, p_producto_id text, p_currency_code text, p_cantidad numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_catalog public.catalogo_tpv_productos%rowtype;
  v_currency text:=upper(btrim(coalesce(p_currency_code,'')));
  v_cantidad numeric(24,8);
  v_bruto numeric(24,8);
  v_descuento numeric(24,8):=0;
  v_base numeric(24,8);
  v_impuestos numeric(24,8);
  v_total numeric(24,8);
  v_tarifa_id uuid;
  v_tarifa_precio public.catalogo_tpv_tarifa_precios%rowtype;
begin
  if nullif(btrim(coalesce(p_producto_id,'')),'') is null then
    raise exception 'producto_id_requerido';
  end if;
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'moneda_linea_invalida'; end if;
  if p_cantidad is null or p_cantidad<=0 then raise exception 'cantidad_invalida'; end if;
  if p_cantidad<>round(p_cantidad,8) then raise exception 'cantidad_precision_maxima_excedida'; end if;

  select c.*
    into v_catalog
    from public.catalogo_tpv_productos c
    join public.entidad_fiscal_local_monedas elm
      on elm.empresa_id=c.empresa_id
     and elm.local_id=c.local_id
     and elm.entidad_fiscal_id=c.entidad_fiscal_id
     and elm.currency_code=c.currency_code
    join public.entidades_fiscales ef
      on ef.empresa_id=c.empresa_id
     and ef.id=c.entidad_fiscal_id
   where c.empresa_id=p_empresa_id
     and c.local_id=p_local_id
     and c.producto_id=btrim(p_producto_id)
     and c.currency_code=v_currency
     and c.activo=true
     and elm.activa=true
     and ef.activa=true;

  if not found then raise exception 'producto_tpv_no_disponible'; end if;

  v_tarifa_id:=private.abc_tarifa_horario_vigente(p_empresa_id,p_local_id);
  if v_tarifa_id is not null then
    select * into v_tarifa_precio
      from public.catalogo_tpv_tarifa_precios tp
     where tp.empresa_id=p_empresa_id and tp.local_id=p_local_id and tp.tarifa_id=v_tarifa_id
       and tp.producto_id=v_catalog.producto_id and tp.currency_code=v_catalog.currency_code
       and tp.activo=true;
    if found then
      v_catalog.precio_unitario:=v_tarifa_precio.precio_unitario;
      v_catalog.precio_con_impuesto:=null;
    end if;
  end if;

  if not v_catalog.fraccionable and p_cantidad<>trunc(p_cantidad) then
    raise exception 'cantidad_no_fraccionable';
  end if;
  if round(p_cantidad,v_catalog.precision_cantidad::integer)<>p_cantidad then
    raise exception 'cantidad_precision_invalida';
  end if;

  v_cantidad:=p_cantidad::numeric(24,8);
  if v_catalog.precio_con_impuesto is null then
    v_bruto:=round(v_cantidad*v_catalog.precio_unitario,8);
    v_base:=(v_bruto-v_descuento)::numeric(24,8);
    v_impuestos:=round(v_base*v_catalog.impuesto_pct/100,8);
    v_total:=round(v_base+v_impuestos,8);
  else
    -- D31: precio de carta con impuesto incluido. El total sale exacto de
    -- cantidad x precio con impuesto; base e impuesto se derivan de ese total
    -- y siempre suman exactamente el total.
    v_total:=round(v_cantidad*v_catalog.precio_con_impuesto,8);
    v_base:=round(v_total/(1+v_catalog.impuesto_pct/100),8);
    v_impuestos:=round(v_total-v_base,8);
    v_bruto:=round(v_base+v_descuento,8);
  end if;

  return jsonb_build_object(
    'producto_id',v_catalog.producto_id,
    'nombre',v_catalog.nombre,
    'unidad',v_catalog.unidad,
    'cantidad',v_cantidad,
    'currency_code',v_catalog.currency_code,
    'entidad_fiscal_id',v_catalog.entidad_fiscal_id,
    'precio_unitario',v_catalog.precio_unitario,
    'descuento_total',v_descuento,
    'base',v_base,
    'impuesto_pct',v_catalog.impuesto_pct,
    'impuestos',v_impuestos,
    'total',v_total,
    'catalog_version',v_catalog.version,
    'tarifa_horario_aplicada',v_tarifa_id,
    'snapshot_comercial',jsonb_build_object(
      'producto_id',v_catalog.producto_id,
      'nombre',v_catalog.nombre,
      'unidad',v_catalog.unidad,
      'fraccionable',v_catalog.fraccionable,
      'precision_cantidad',v_catalog.precision_cantidad,
      'currency_code',v_catalog.currency_code,
      'entidad_fiscal_id',v_catalog.entidad_fiscal_id,
      'precio_unitario',v_catalog.precio_unitario,
      'impuesto_pct',v_catalog.impuesto_pct,
      'catalog_version',v_catalog.version,
      'catalog_snapshot',v_catalog.snapshot_origen,
      'precio_con_impuesto',v_catalog.precio_con_impuesto
    ),
    'snapshot_calculo',jsonb_build_object(
      'modo','SERVER_AUTHORITY_A03',
      'cantidad',v_cantidad,
      'precio_unitario',v_catalog.precio_unitario,
      'bruto',v_bruto,
      'descuento_total',v_descuento,
      'base',v_base,
      'impuesto_pct',v_catalog.impuesto_pct,
      'impuestos',v_impuestos,
      'total',v_total,
      'round_scale',8,
      'precio_con_impuesto',v_catalog.precio_con_impuesto,
      'tarifa_horario_aplicada',v_tarifa_id
    )
  );
end $function$;
revoke all on function private.abc_calcular_linea_tpv(text,text,text,text,numeric) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.pm06_total_factura(p_origen text, p_factura_id text, p_empresa text, p_local text)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  d jsonb;
  total numeric;
begin
  if p_origen = 'directa' then
    select datos into d from public.facturas_directas_empresa
      where id=p_factura_id and empresa_id=p_empresa and local_id=p_local;
    if d is null or coalesce(d->>'estado','ACTIVA') in ('ANULADA','CANCELADA') then return null; end if;
    total := coalesce(nullif(d->>'importeTotal','')::numeric, 0);
    return round(total,2);
  elsif p_origen = 'albaran' then
    select datos into d from public.albaranes_empresa
      where id=p_factura_id and empresa_id=p_empresa and local_id=p_local;
    if d is null or coalesce(d->>'estado','') <> 'confirmado' or coalesce((d->>'esFactura')::boolean,true)=false then return null; end if;
    select coalesce(sum(
      (coalesce(nullif(x->>'importe','')::numeric,0) + coalesce(nullif(x->>'canon','')::numeric,0)) *
      (1 + coalesce(nullif(x->>'ivaPct','')::numeric,0)/100)
    ),0)
    into total
    from jsonb_array_elements(coalesce(d->'lineas','[]'::jsonb)) x;
    total := total + coalesce(nullif(d->>'cargos','')::numeric,0) * (1 + coalesce(nullif(d->>'cargosIva','')::numeric,0)/100);
    return round(total,2);
  end if;
  return null;
end;
$function$;
revoke all on function private.pm06_total_factura(text,text,text,text) from public, anon, authenticated, service_role;

alter table public.abc_c05_documentos_emitidos add constraint abc_c05_documento_session_fk FOREIGN KEY (empresa_id, local_id, session_id) REFERENCES caja_sesiones(empresa_id, local_id, id) ON DELETE RESTRICT;
alter table public.pagos drop constraint abc_pago_medio;
alter table public.pagos add constraint abc_pago_medio CHECK ((medio = ANY (ARRAY['EFECTIVO'::text, 'TARJETA'::text, 'TRANSFERENCIA'::text, 'OTRO'::text, 'BIZUM'::text])));
alter table public.abc_eventos add constraint abc_b10_evento_payload_sin_tarjeta_ck CHECK (private.abc_b10_payload_sin_datos_tarjeta(payload));
alter table public.efectos_pendientes add constraint abc_b10_efecto_payload_sin_tarjeta_ck CHECK (private.abc_b10_payload_sin_datos_tarjeta(payload));
alter table public.pago_intentos add constraint abc_b10_pago_intento_snapshot_sin_tarjeta_ck CHECK (private.abc_b10_payload_sin_datos_tarjeta(provider_snapshot));
alter table public.reembolsos add constraint abc_b10_reembolso_snapshot_sin_tarjeta_ck CHECK (private.abc_b10_payload_sin_datos_tarjeta(provider_snapshot));
CREATE INDEX abc_c05_documento_session_idx ON public.abc_c05_documentos_emitidos USING btree (empresa_id, local_id, session_id, created_at DESC) WHERE (session_id IS NOT NULL);
CREATE INDEX abc_c11_conciliacion_documento_revision_idx ON public.abc_c11_conciliaciones_documentales USING btree (empresa_id, local_id, documento_id, revision DESC);
CREATE UNIQUE INDEX abc_c11_conciliacion_revision_uq ON public.abc_c11_conciliaciones_documentales USING btree (revision);
CREATE INDEX abc_catalogo_preparacion_idx ON public.catalogo_tpv_productos USING btree (empresa_id, local_id, requiere_preparacion, activo, producto_id);
drop trigger if exists abc_f5_c04_guard_movimiento_post_conteo on public.caja_operaciones;
CREATE TRIGGER abc_f5_c04_guard_movimiento_post_conteo BEFORE INSERT ON public.caja_operaciones FOR EACH ROW EXECUTE FUNCTION private.abc_c04_guard_movimiento_post_conteo();
drop policy if exists "pm08_arqueos_select" on public.arqueos_caja;
create policy "pm08_arqueos_select" on public.arqueos_caja as permissive for select to authenticated using (private.abc_puede_leer_caja(empresa_id, local_id));
drop policy if exists "pm08_arqueos_anulaciones_select" on public.arqueos_caja_anulaciones;
create policy "pm08_arqueos_anulaciones_select" on public.arqueos_caja_anulaciones as permissive for select to authenticated using (private.abc_puede_leer_caja(empresa_id, local_id));
drop policy if exists "abc_caja_cierre_select" on public.caja_cierres;
create policy "abc_caja_cierre_select" on public.caja_cierres as permissive for select to authenticated using (private.abc_puede_leer_caja(empresa_id, local_id));
drop policy if exists "abc_caja_conteo_select" on public.caja_conteos;
create policy "abc_caja_conteo_select" on public.caja_conteos as permissive for select to authenticated using (private.abc_puede_leer_caja(empresa_id, local_id));
drop policy if exists "pm08_caja_select" on public.caja_operaciones;
create policy "pm08_caja_select" on public.caja_operaciones as permissive for select to authenticated using (private.abc_puede_leer_caja(empresa_id, local_id));


do $candado$
declare h text[]; e text[] := array['74e890e2e4cf76c178508fc423bb079b', '489', '92e2d95191dc50cbc9b3c08007a38f2a', '3dda91a682e148b9219712cd924aed0c', '2f3b4f56b026ae8e12d3434bb2f6aec5', '0f93e61ee0e22fb597d3a8b230ed5f6e', '951fe9b2013018f3cf5fa08cc7edad36']::text[];
begin
  select array[
    (select md5(string_agg(p.oid::regprocedure::text||'='||md5(pg_get_functiondef(p.oid))||'/'||coalesce(p.proacl::text,''), ';' order by p.oid::regprocedure::text collate "C")) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p')),
    (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p')),
    (select md5(string_agg(table_schema||'.'||table_name||'.'||column_name||':'||data_type||':'||coalesce(numeric_precision::text,'')||':'||coalesce(numeric_scale::text,'')||':'||is_nullable||':'||coalesce(column_default,'')||':'||is_identity, ';' order by table_schema||'.'||table_name||'.'||column_name collate "C")) from information_schema.columns where table_schema in ('public','private')),
    (select md5(string_agg(schemaname||'.'||tablename||'.'||policyname||':'||cmd||':'||array_to_string(roles,',')||':'||coalesce(qual,'')||':'||coalesce(with_check,''), ';' order by schemaname||'.'||tablename||'.'||policyname collate "C")) from pg_policies where schemaname in ('public','private')),
    (select md5(string_agg(schemaname||'.'||indexname||':'||indexdef, ';' order by schemaname||'.'||indexname collate "C")) from pg_indexes where schemaname in ('public','private')),
    (select md5(string_agg(t.tgrelid::regclass::text||'.'||t.tgname||':'||pg_get_triggerdef(t.oid), ';' order by t.tgrelid::regclass::text||'.'||t.tgname collate "C")) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and n.nspname in ('public','private')),
    (select md5(string_agg(n.nspname||'.'||c.relname||':'||c.relkind::text||':'||coalesce(c.relacl::text,'')||':'||c.relrowsecurity::text, ';' order by n.nspname||'.'||c.relname collate "C")) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and c.relkind in ('r','v','m','S','p'))
  ]::text[] into h;
  if h is distinct from e then
    raise exception 'B1 (después): la base no está como en el ensayo; no se aplica nada. huella=% esperada=%', h, e;
  end if;
  raise notice 'B1 (después): huella correcta';
end
$candado$;

commit;
