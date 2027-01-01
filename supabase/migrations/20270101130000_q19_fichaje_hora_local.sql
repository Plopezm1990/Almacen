-- Q19 (prueba de fichar en QA-A2 tras Q18): la hora del fichaje sale en UTC.
--
-- public.pm13_fichar calcula la fecha con current_date y la hora con to_char(clock_timestamp(),'HH24:MI').
-- El servidor va en UTC, así que a las 12:18 de Madrid guarda «11:18», y cerca de medianoche también
-- guarda mal el día. pm13_fichaje_manual y pm13_corregir_fichaje comparan «la fecha no puede ser futura»
-- con current_date: entre las 00:00 y las 01:00/02:00 de Madrid rechazan el día de hoy.
--
-- Arreglo:
--   - private.pm13_fichaje_zona(local): la zona del día operativo vigente del local
--     (private.abc_operating_day_reglas, la misma que usa pm13_corte_dia_operativo). Si no hay regla
--     vigente o la zona no existe, Europe/Madrid.
--   - private.pm13_fichaje_hoy(local): el día de hoy en esa zona.
--   - En las tres funciones solo se cambian esas expresiones. El momento exacto («timestamp») se sigue
--     guardando igual, con su zona.
-- No cambia quién puede llamar a las funciones, ni su dueño, ni sus permisos. Las dos funciones nuevas
-- no las puede llamar nadie desde fuera (solo las funciones del servidor).
--
-- Cómo se aplica: NO se copian las funciones. Se lee la definición viva (pg_get_functiondef), se
-- comprueba que cada expresión aparece una sola vez en las tres y, solo entonces, se cambian. Si alguna
-- no es la esperada, se para antes de cambiar nada (Q19_SIN_COINCIDENCIA). Es idempotente.
-- Funciones de partida (QA y producción, idénticas, leídas el 01/01/2027): pm13_fichar 35657e0f…,
-- pm13_fichaje_manual f8282f62…, pm13_corregir_fichaje e9d4ab21….
--
-- Deshacer: supabase/production-migrations/fichaje-hora-local/RQ19_deshacer_q19_fichaje_hora_local.sql
-- Prueba:   tests/rediseno/q19-fichaje-hora-local-pglite-contract.mjs

begin;

create or replace function private.pm13_fichaje_zona(p_local_id text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_tz text;
begin
  select r.timezone_name into v_tz
    from private.abc_operating_day_reglas r
    join public.locales l on l.id = r.local_id and l.empresa_id = r.empresa_id
   where r.local_id = p_local_id
     and r.vigente_desde <= pg_catalog.now()
     and (r.vigente_hasta is null or r.vigente_hasta > pg_catalog.now())
   order by r.vigente_desde desc, r.version desc
   limit 1;
  v_tz := coalesce(nullif(btrim(coalesce(v_tz, '')), ''), 'Europe/Madrid');
  begin
    perform pg_catalog.now() at time zone v_tz;
  exception when others then
    v_tz := 'Europe/Madrid';
  end;
  return v_tz;
end
$fn$;

create or replace function private.pm13_fichaje_hoy(p_local_id text)
returns date
language sql
stable
security definer
set search_path = ''
as $fn$
  select (pg_catalog.clock_timestamp() at time zone private.pm13_fichaje_zona(p_local_id))::date
$fn$;

revoke all on function private.pm13_fichaje_zona(text) from public, anon, authenticated;
revoke all on function private.pm13_fichaje_hoy(text) from public, anon, authenticated;

do $q19$
declare
  v_cambios constant text[][] := array[
    array['public.pm13_fichar(text,text,text,text)',
          'v_fecha:=current_date;',
          'v_fecha:=(v_ahora at time zone private.pm13_fichaje_zona(v_emp.local_id))::date;'],
    array['public.pm13_fichar(text,text,text,text)',
          'v_hora:=to_char(v_ahora,''HH24:MI'');',
          'v_hora:=to_char(v_ahora at time zone private.pm13_fichaje_zona(v_emp.local_id),''HH24:MI'');'],
    array['public.pm13_fichaje_manual(text,text,date,text,text,text,text)',
          'p_fecha>current_date then raise exception ''fichaje_manual_fecha_invalida''',
          'p_fecha>private.pm13_fichaje_hoy(p_local_id) then raise exception ''fichaje_manual_fecha_invalida'''],
    array['public.pm13_corregir_fichaje(text,date,text,text,text,text)',
          'p_fecha>current_date then raise exception ''fichaje_correccion_datos_invalidos''',
          'p_fecha>private.pm13_fichaje_hoy((select f.datos->>''localId'' from public.fichajes_registro f where f.id=p_fichaje_id)) then raise exception ''fichaje_correccion_datos_invalidos''']
  ];
  v_funciones constant text[] := array[
    'public.pm13_fichar(text,text,text,text)',
    'public.pm13_fichaje_manual(text,text,date,text,text,text,text)',
    'public.pm13_corregir_fichaje(text,date,text,text,text,text)'
  ];
  v_def text;
  v_viejo int;
  v_nuevo int;
  v_hechos int := 0;
  v_pendientes int := 0;
  i int;
  f text;
begin
  -- 1. Comprobar todo antes de cambiar nada.
  for i in 1 .. array_length(v_cambios, 1) loop
    if to_regprocedure(v_cambios[i][1]) is null then
      raise exception 'Q19_FUNCION_NO_ENCONTRADA: %', v_cambios[i][1];
    end if;
    v_def := pg_get_functiondef(v_cambios[i][1]::regprocedure);
    v_viejo := (length(v_def) - length(replace(v_def, v_cambios[i][2], ''))) / length(v_cambios[i][2]);
    v_nuevo := (length(v_def) - length(replace(v_def, v_cambios[i][3], ''))) / length(v_cambios[i][3]);
    if v_viejo = 1 and v_nuevo = 0 then
      v_pendientes := v_pendientes + 1;
    elsif v_viejo = 0 and v_nuevo = 1 then
      v_hechos := v_hechos + 1;
    else
      raise exception 'Q19_SIN_COINCIDENCIA: % (antes % / después %)', v_cambios[i][1], v_viejo, v_nuevo;
    end if;
  end loop;

  if v_hechos = array_length(v_cambios, 1) then
    return; -- ya aplicada
  end if;
  if v_hechos > 0 then
    raise exception 'Q19_ESTADO_MIXTO: % cambios hechos y % pendientes', v_hechos, v_pendientes;
  end if;

  -- 2. Cambiar cada función una sola vez, con todas sus sustituciones.
  foreach f in array v_funciones loop
    v_def := pg_get_functiondef(f::regprocedure);
    for i in 1 .. array_length(v_cambios, 1) loop
      if v_cambios[i][1] = f then
        v_def := replace(v_def, v_cambios[i][2], v_cambios[i][3]);
      end if;
    end loop;
    execute v_def;
  end loop;
end
$q19$;

commit;
