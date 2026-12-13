CREATE OR REPLACE FUNCTION private.abc_resolver_operating_day_contexto(p_empresa_id text, p_local_id text, p_occurred_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_count integer;
  v_rule private.abc_operating_day_reglas%rowtype;
  v_local_ts timestamp without time zone;
  v_local_date date;
  v_cutoff_instant timestamptz;
  v_operating_day date;
begin
  if nullif(btrim(coalesce(p_empresa_id,'')),'') is null
     or nullif(btrim(coalesce(p_local_id,'')),'') is null
     or p_occurred_at is null then
    raise exception 'operating_day_parametros_requeridos';
  end if;

  if not exists(
    select 1
      from public.locales l
     where l.empresa_id=p_empresa_id
       and l.id=p_local_id
       and l.activo=true
  ) then
    raise exception 'operating_day_local_no_disponible';
  end if;

  select count(*)
    into v_count
    from private.abc_operating_day_reglas r
   where r.empresa_id=p_empresa_id
     and r.local_id=p_local_id
     and r.vigente_desde<=p_occurred_at
     and (r.vigente_hasta is null or p_occurred_at<r.vigente_hasta);

  if v_count=0 then
    raise exception 'operating_day_configuracion_ausente';
  end if;
  if v_count>1 then
    raise exception 'operating_day_configuracion_ambigua';
  end if;

  select r.*
    into v_rule
    from private.abc_operating_day_reglas r
   where r.empresa_id=p_empresa_id
     and r.local_id=p_local_id
     and r.vigente_desde<=p_occurred_at
     and (r.vigente_hasta is null or p_occurred_at<r.vigente_hasta)
   order by r.vigente_desde desc,r.version desc
   limit 1;

  if not exists(
    select 1
      from pg_catalog.pg_timezone_names tz
     where tz.name=v_rule.timezone_name
  ) then
    raise exception 'operating_day_timezone_invalida';
  end if;

  v_local_ts:=p_occurred_at at time zone v_rule.timezone_name;
  v_local_date:=v_local_ts::date;

  -- Convertir la pared local del corte a un instante absoluto evita depender
  -- de la zona del navegador. PostgreSQL aplica las reglas TZ de su catálogo;
  -- si una hora local no existe por DST, el instante se normaliza al primer
  -- instante válido posterior.
  v_cutoff_instant:=(v_local_date+v_rule.cutoff_time) at time zone v_rule.timezone_name;

  if p_occurred_at>=v_cutoff_instant then
    v_operating_day:=v_local_date;
  else
    v_operating_day:=v_local_date-1;
  end if;

  return jsonb_build_object(
    'operating_day',v_operating_day,
    'occurred_at',p_occurred_at,
    'local_timezone',v_rule.timezone_name,
    'local_wall_time',v_local_ts,
    'cutoff_time',v_rule.cutoff_time,
    'cutoff_instant',v_cutoff_instant,
    'cutoff_rule_id',v_rule.id,
    'cutoff_rule_version',v_rule.version
  );
end $function$;
