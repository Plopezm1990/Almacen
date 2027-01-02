-- Fase 6 de inventario, entrega 2: resumen diario al móvil.
--
-- Un aviso al día por local, a la hora que elija el Propietario o el Encargado (hora de Madrid), con:
--   · productos bajo mínimo (recuento y hasta 3 nombres),
--   · lotes caducados y lotes que caducan en 3 días o menos,
--   · mermas por aprobar.
-- Si no hay nada que contar, no se envía nada. Apagado por defecto.
--
-- Cómo llega al móvil:
--   1. pg_cron llama cada hora (minuto 7) a private.inv_avisos_diarios_barrido().
--   2. Si hay algún local pendiente, pg_net avisa a la función de servidor avisos-diarios con la clave del aviso.
--   3. La función pide los resúmenes con public.inv_avisos_diarios_reclamar (solo service_role), los envía con
--      web push a los Propietarios y Encargados del local, y guarda el resultado.
--
-- Claves en Vault:
--   · inv_avisos_diarios_token: la crea esta migración si falta (64 caracteres). La tarea la manda en la
--     cabecera x-avisos-token; la función la pasa tal cual al reclamar, y allí se comprueba. Nadie con
--     sesión puede leerla.
--   · inv_avisos_diarios_url: dirección de la función en cada entorno. Se pone a mano. Sin ella la tarea
--     responde SIN_CONFIGURAR y no llama a nada.
--
-- Deshacer: supabase/production-migrations/inventario-fase6/R26_deshacer_f6_avisos_diarios.sql

-- Comprobación previa ---------------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
  end if;
  if (select count(distinct n.nspname || '.' || p.proname) from pg_catalog.pg_proc p
        join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where (n.nspname, p.proname) in (('net', 'http_post'), ('vault', 'create_secret'), ('cron', 'schedule'))) <> 3
     or to_regclass('vault.decrypted_secrets') is null then
    raise exception 'F6_AVISOS_PREFLIGHT_FALLO:faltan_pg_net_pg_cron_o_vault';
  end if;
  if to_regclass('public.stock_estado') is null or to_regclass('public.inv14_lotes') is null
     or to_regclass('public.inv28_mermas_pendientes') is null or to_regclass('public.almacen_kv') is null then
    raise exception 'F6_AVISOS_PREFLIGHT_FALLO:faltan_tablas_de_inventario';
  end if;
end $$;

-- Configuración por local ---------------------------------------------------------------------------------

create table if not exists public.inv_avisos_diarios (
  empresa_id text not null,
  local_id text not null,
  activo boolean not null default false,
  hora smallint not null default 8,
  ultimo_envio date,
  ultimo_resultado jsonb,
  actualizado_por uuid,
  actualizado_en timestamptz not null default now(),
  primary key (empresa_id, local_id),
  constraint inv_avisos_diarios_hora_ck check (hora between 0 and 23)
);

alter table public.inv_avisos_diarios enable row level security;
revoke all on table public.inv_avisos_diarios from public, anon, authenticated;

-- Clave del aviso: aleatoria, solo en Vault. Si ya existe, se conserva.
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets s where s.name = 'inv_avisos_diarios_token') then
    perform vault.create_secret(
      pg_catalog.replace(gen_random_uuid()::text, '-', '') || pg_catalog.replace(gen_random_uuid()::text, '-', ''),
      'inv_avisos_diarios_token',
      'Fase 6 de inventario: clave del aviso de la base de datos a la función avisos-diarios.');
  end if;
end $$;

-- Leer y guardar (pantalla) ------------------------------------------------------------------------------------

create or replace function public.inv_avisos_diarios_leer(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_fila public.inv_avisos_diarios%rowtype;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not private.la_tiene_local(p_empresa_id, p_local_id) then
    raise exception 'INV_AVISOS:sin_acceso' using errcode = '42501';
  end if;
  select * into v_fila from public.inv_avisos_diarios a where a.empresa_id = p_empresa_id and a.local_id = p_local_id;
  return pg_catalog.jsonb_build_object(
    'activo', coalesce(v_fila.activo, false),
    'hora', coalesce(v_fila.hora, 8),
    'ultimo_envio', v_fila.ultimo_envio,
    'puede_cambiar', coalesce(private.la_rol() in ('Propietario', 'Encargado'), false));
end $$;

create or replace function public.inv_avisos_diarios_guardar(p_empresa_id text, p_local_id text, p_activo boolean, p_hora smallint)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not private.la_tiene_local(p_empresa_id, p_local_id) then
    raise exception 'INV_AVISOS:sin_acceso' using errcode = '42501';
  end if;
  if private.la_rol() is null or private.la_rol() not in ('Propietario', 'Encargado') then
    raise exception 'INV_AVISOS:sin_permiso' using errcode = '42501';
  end if;
  if p_activo is null or p_hora is null or p_hora < 0 or p_hora > 23 then
    raise exception 'INV_AVISOS:hora_invalida' using errcode = '22023';
  end if;
  insert into public.inv_avisos_diarios as a (empresa_id, local_id, activo, hora, actualizado_por, actualizado_en)
  values (p_empresa_id, p_local_id, p_activo, p_hora, auth.uid(), pg_catalog.now())
  on conflict (empresa_id, local_id) do update
    set activo = excluded.activo, hora = excluded.hora,
        actualizado_por = excluded.actualizado_por, actualizado_en = excluded.actualizado_en;
  return public.inv_avisos_diarios_leer(p_empresa_id, p_local_id);
end $$;

revoke all on function public.inv_avisos_diarios_leer(text, text) from public, anon;
revoke all on function public.inv_avisos_diarios_guardar(text, text, boolean, smallint) from public, anon;
grant execute on function public.inv_avisos_diarios_leer(text, text) to authenticated;
grant execute on function public.inv_avisos_diarios_guardar(text, text, boolean, smallint) to authenticated;

-- Resumen de un local ----------------------------------------------------------------------------------------------

create or replace function private.inv_avisos_resumen_local(p_empresa_id text, p_local_id text, p_hoy date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_bajo integer;
  v_nombres text[];
  v_caducados integer;
  v_pronto integer;
  v_mermas integer;
  v_partes text[] := '{}';
begin
  with bajo as (
    select s.producto_id,
           coalesce((select nullif(pg_catalog.btrim(e->>'nombre'), '')
                       from public.almacen_kv k, pg_catalog.jsonb_array_elements(
                              case when pg_catalog.jsonb_typeof(k.value) = 'array' then k.value else '[]'::jsonb end) e
                      where k.empresa_id = p_empresa_id and k.key = 'productos'
                        and e->>'id' = s.producto_id
                        and (e->>'localId' is null or e->>'localId' = p_local_id)
                      order by (e->>'localId' = p_local_id) desc nulls last
                      limit 1), s.producto_id) as nombre
      from public.stock_estado s
     where s.empresa_id = p_empresa_id and s.local_id = p_local_id and s.bajo_minimo is true
  )
  select pg_catalog.count(*)::integer,
         (pg_catalog.array_agg(b.nombre order by b.nombre collate "C"))[1:3]
    into v_bajo, v_nombres
    from bajo b;

  select pg_catalog.count(*) filter (where l.caducidad < p_hoy)::integer,
         pg_catalog.count(*) filter (where l.caducidad >= p_hoy and l.caducidad <= p_hoy + 3)::integer
    into v_caducados, v_pronto
    from public.inv14_lotes l
   where l.empresa_id = p_empresa_id and l.local_id = p_local_id
     and l.anulado is not true and l.saldo > 0 and l.caducidad is not null;

  select pg_catalog.count(*)::integer into v_mermas
    from public.inv28_mermas_pendientes m
   where m.empresa_id = p_empresa_id and m.local_id = p_local_id and m.estado = 'PENDIENTE';

  if v_bajo > 0 then
    v_partes := v_partes || (v_bajo || case when v_bajo = 1 then ' producto' else ' productos' end || ' bajo mínimo: '
      || pg_catalog.array_to_string(v_nombres, ', ')
      || case when v_bajo > 3 then ' y ' || (v_bajo - 3) || ' más' else '' end || '.');
  end if;
  if v_caducados > 0 then
    v_partes := v_partes || (v_caducados || case when v_caducados = 1 then ' lote caducado.' else ' lotes caducados.' end);
  end if;
  if v_pronto > 0 then
    v_partes := v_partes || (v_pronto || case when v_pronto = 1 then ' lote caduca' else ' lotes caducan' end || ' en 3 días o menos.');
  end if;
  if v_mermas > 0 then
    v_partes := v_partes || (v_mermas || case when v_mermas = 1 then ' merma por aprobar.' else ' mermas por aprobar.' end);
  end if;

  return pg_catalog.jsonb_build_object(
    'bajo_minimo', v_bajo,
    'nombres_bajo_minimo', pg_catalog.to_jsonb(coalesce(v_nombres, '{}'::text[])),
    'caducados', v_caducados,
    'caducan_pronto', v_pronto,
    'mermas_pendientes', v_mermas,
    'total', v_bajo + v_caducados + v_pronto + v_mermas,
    'cuerpo', pg_catalog.array_to_string(v_partes, ' '));
end $$;

revoke all on function private.inv_avisos_resumen_local(text, text, date) from public, anon, authenticated;

-- Para la función de servidor (solo service_role) ------------------------------------------------------------------

create or replace function private.inv_avisos_clave_valida(p_token text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_token text;
begin
  select s.decrypted_secret into v_token from vault.decrypted_secrets s where s.name = 'inv_avisos_diarios_token' limit 1;
  -- Se comparan resúmenes para no dar pistas por el tiempo de respuesta.
  return pg_catalog.length(coalesce(v_token, '')) >= 32 and p_token is not null
     and pg_catalog.md5(p_token) = pg_catalog.md5(v_token);
end $$;

revoke all on function private.inv_avisos_clave_valida(text) from public, anon, authenticated;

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
  for v_fila in
    select a.empresa_id, a.local_id from public.inv_avisos_diarios a
     where a.activo and a.hora <= v_hora and (a.ultimo_envio is null or a.ultimo_envio < v_hoy)
     order by a.empresa_id, a.local_id
     for update skip locked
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

create or replace function public.inv_avisos_diarios_resultado(p_token text, p_empresa_id text, p_local_id text, p_fecha date, p_resultado jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.inv_avisos_clave_valida(p_token) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'TOKEN_NO_VALIDO');
  end if;
  update public.inv_avisos_diarios a
     set ultimo_resultado = coalesce(p_resultado, '{}'::jsonb)
   where a.empresa_id = p_empresa_id and a.local_id = p_local_id and a.ultimo_envio = p_fecha;
  return pg_catalog.jsonb_build_object('ok', found);
end $$;

revoke all on function public.inv_avisos_diarios_reclamar(text, timestamptz) from public, anon, authenticated;
revoke all on function public.inv_avisos_diarios_resultado(text, text, text, date, jsonb) from public, anon, authenticated;
grant execute on function public.inv_avisos_diarios_reclamar(text, timestamptz) to service_role;
grant execute on function public.inv_avisos_diarios_resultado(text, text, text, date, jsonb) to service_role;

-- Tarea programada -----------------------------------------------------------------------------------------------------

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

select cron.schedule('inv-avisos-diarios', '7 * * * *', 'select private.inv_avisos_diarios_barrido()');
