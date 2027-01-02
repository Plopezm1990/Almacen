-- Fase 6 de inventario, entrega 2: arreglo del resumen diario al móvil (02/01/2027).
--
-- En la prueba en QA, la función avisos-diarios dio QA-A2 por inactivo («LOCAL_INACTIVO») sin estarlo: leía
-- public.locales con service_role, y service_role no tiene permiso de lectura sobre esa tabla (ni en QA ni en
-- producción). No se le da ese permiso. La base, que sí puede leerla, comprueba ahora que el local está activo y es
-- de su empresa antes de dar el resumen, y la tarea programada no llama a la función por locales así.
-- La función deja de leer public.locales.
--
-- Cambia solo public.inv_avisos_diarios_reclamar y private.inv_avisos_diarios_barrido. Los permisos no cambian.
-- Deshacer: supabase/production-migrations/inventario-fase6/R26_deshacer_f6_avisos_diarios.sql (lo quita todo).

do $$
begin
  if to_regclass('public.inv_avisos_diarios') is null
     or to_regprocedure('public.inv_avisos_diarios_reclamar(text, timestamptz)') is null
     or to_regprocedure('private.inv_avisos_diarios_barrido()') is null then
    raise exception 'F6_AVISOS_LOCAL_PREFLIGHT_FALLO:falta_20270102100000_f6_avisos_diarios';
  end if;
  if to_regclass('public.locales') is null then
    raise exception 'F6_AVISOS_LOCAL_PREFLIGHT_FALLO:falta_public_locales';
  end if;
end $$;

create or replace function public.inv_avisos_diarios_reclamar(p_token text, p_ahora timestamptz default now())
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_local timestamp := p_ahora at time zone 'Europe/Madrid';
  v_hoy date := (p_ahora at time zone 'Europe/Madrid')::date;
  v_hora integer := pg_catalog.date_part('hour', p_ahora at time zone 'Europe/Madrid')::integer;
  v_fila record;
  v_res jsonb;
  v_avisos jsonb := '[]'::jsonb;
begin
  if not private.inv_avisos_clave_valida(p_token) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'TOKEN_NO_VALIDO');
  end if;
  -- Solo locales activos y de la misma empresa que la fila.
  for v_fila in
    select a.empresa_id, a.local_id from public.inv_avisos_diarios a
      join public.locales l on l.id = a.local_id and l.empresa_id = a.empresa_id and l.activo is true
     where a.activo and a.hora <= v_hora and (a.ultimo_envio is null or a.ultimo_envio < v_hoy)
     order by a.empresa_id, a.local_id
     for update of a skip locked
  loop
    v_res := private.inv_avisos_resumen_local(v_fila.empresa_id, v_fila.local_id, v_hoy);
    if (v_res->>'total')::integer = 0 then
      update public.inv_avisos_diarios a
         set ultimo_envio = v_hoy, ultimo_resultado = pg_catalog.jsonb_build_object('nada', true, 'a', v_local)
       where a.empresa_id = v_fila.empresa_id and a.local_id = v_fila.local_id;
    else
      update public.inv_avisos_diarios a
         set ultimo_envio = v_hoy, ultimo_resultado = pg_catalog.jsonb_build_object('reclamado', true, 'a', v_local)
       where a.empresa_id = v_fila.empresa_id and a.local_id = v_fila.local_id;
      v_avisos := v_avisos || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'empresa_id', v_fila.empresa_id, 'local_id', v_fila.local_id, 'fecha', v_hoy,
        'titulo', 'Resumen del día', 'cuerpo', v_res->>'cuerpo', 'resumen', v_res));
    end if;
  end loop;
  return pg_catalog.jsonb_build_object('ok', true, 'fecha', v_hoy, 'avisos', v_avisos);
end $$;

revoke all on function public.inv_avisos_diarios_reclamar(text, timestamptz) from public, anon, authenticated;
grant execute on function public.inv_avisos_diarios_reclamar(text, timestamptz) to service_role;

create or replace function private.inv_avisos_diarios_barrido()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_token text;
  v_ahora timestamp := pg_catalog.now() at time zone 'Europe/Madrid';
begin
  select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'inv_avisos_diarios_url' limit 1;
  select s.decrypted_secret into v_token from vault.decrypted_secrets s where s.name = 'inv_avisos_diarios_token' limit 1;
  if coalesce(v_url, '') !~ '^https://[a-z0-9.-]+/functions/v1/avisos-diarios$' or pg_catalog.length(coalesce(v_token, '')) < 32 then
    return 'SIN_CONFIGURAR';
  end if;
  if not exists (
    select 1 from public.inv_avisos_diarios a
      join public.locales l on l.id = a.local_id and l.empresa_id = a.empresa_id and l.activo is true
     where a.activo and a.hora <= pg_catalog.date_part('hour', v_ahora)
       and (a.ultimo_envio is null or a.ultimo_envio < v_ahora::date)) then
    return 'NADA';
  end if;
  perform net.http_post(
    url := v_url,
    body := pg_catalog.jsonb_build_object('origen', 'CRON'),
    params := '{}'::jsonb,
    headers := pg_catalog.jsonb_build_object('Content-Type', 'application/json', 'x-avisos-token', v_token),
    timeout_milliseconds := 30000);
  return 'LLAMADO';
end $$;

revoke all on function private.inv_avisos_diarios_barrido() from public, anon, authenticated;
