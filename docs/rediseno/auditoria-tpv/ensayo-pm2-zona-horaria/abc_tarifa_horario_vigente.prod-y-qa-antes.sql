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
