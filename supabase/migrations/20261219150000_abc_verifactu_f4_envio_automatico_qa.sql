-- D6 · VERI*FACTU propio · fase 4: envío automático al entorno de pruebas de la AEAT (QA).
--
-- Hasta la fase 3 una persona tenía que pulsar «Enviar a la AEAT (pruebas)». Desde esta fase, si el
-- envío automático está activado para el obligado:
--   * al entrar un registro en la cola (es decir, al cobrar una venta) la base de datos avisa al
--     trabajador verifactu-worker-qa con pg_net. La petición sale cuando la venta se confirma; si la
--     venta se deshace, no sale nada. Un fallo al avisar nunca bloquea la venta;
--   * cada minuto, pg_cron revisa los obligados con registros pendientes y vuelve a avisar cuando la
--     AEAT ya permite enviar (TiempoEsperaEnvio), el obligado no está detenido y no hay otro envío en
--     curso. Así se recuperan las esperas, los fallos de red y los envíos sin respuesta.
--
-- El trabajador sigue decidiendo el orden, los lotes y el control de flujo con las funciones de la
-- fase 3; aquí solo se decide CUÁNDO avisarle.
--
-- Seguridad:
--   * Está desactivado por defecto. Lo activa una persona con la capacidad ABC_EMISOR_CAMBIAR en el
--     local, y solo para una entidad fiscal con un NIF de 9 caracteres.
--   * El aviso lleva un token aleatorio que genera esta migración y guarda Vault
--     ('verifactu_qa_auto_token'). Nadie lo ve: ni el repositorio, ni el navegador, ni el chat. El
--     trabajador lo comprueba con abc_verifactu_qa_validar_auto (solo service_role).
--   * La puerta de las funciones de Supabase exige un JWT (verify_jwt): el aviso usa la clave pública
--     (anon) del proyecto, guardada en Vault como 'verifactu_qa_clave_publica' al aplicar la migración
--     en QA, nunca en el repositorio. Sin esa clave o sin el token no se avisa a nadie.
--   * La dirección del trabajador es la del proyecto QA; en otro proyecto no hay token válido allí.
--
-- No envía nada a la AEAT por sí misma, no guarda certificados. Idempotente.

do $$
begin
  if to_regclass('public.abc_verifactu_envio_estado') is null
     or to_regclass('public.abc_verifactu_flujo') is null
     or to_regprocedure('private.abc_tiene_capacidad(text,text,text)') is null
     or to_regprocedure('private.abc_c05_entidad_para_local(text,text)') is null then
    raise exception 'ABC_VERIFACTU_F4_PREFLIGHT_FALLO:falta_fase_3';
  end if;
end $$;

-- Extensiones del servidor (en Supabase existen; las pruebas locales las simulan).
do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
  end if;
  -- Por nombre: la firma exacta cambia entre versiones (vault.create_secret tiene un cuarto parámetro opcional).
  if (select count(distinct n.nspname || '.' || p.proname) from pg_catalog.pg_proc p
        join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where (n.nspname, p.proname) in (('net', 'http_post'), ('vault', 'create_secret'), ('cron', 'schedule'))) <> 3
     or to_regclass('vault.decrypted_secrets') is null then
    raise exception 'ABC_VERIFACTU_F4_PREFLIGHT_FALLO:faltan_pg_net_pg_cron_o_vault';
  end if;
end $$;

-- Activación por obligado ------------------------------------------------------------------------

create table if not exists private.abc_verifactu_auto_qa (
  empresa_id text not null,
  entidad_fiscal_id uuid not null,
  activo boolean not null default false,
  cambiado_por uuid,
  cambiado_at timestamptz not null default now(),
  ultimo_aviso_at timestamptz,
  ultimo_aviso_origen text,
  ultima_peticion_id bigint,
  primary key (empresa_id, entidad_fiscal_id),
  constraint abc_verifactu_auto_qa_origen_ck check (
    ultimo_aviso_origen is null or ultimo_aviso_origen in ('VENTA', 'BARRIDO', 'ACTIVACION'))
);

alter table private.abc_verifactu_auto_qa enable row level security;
revoke all on table private.abc_verifactu_auto_qa from public, anon, authenticated;

-- Token del aviso: aleatorio, generado aquí y guardado solo en Vault. Si ya existe, se conserva.
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets s where s.name = 'verifactu_qa_auto_token') then
    perform vault.create_secret(
      pg_catalog.replace(gen_random_uuid()::text, '-', '') || pg_catalog.replace(gen_random_uuid()::text, '-', ''),
      'verifactu_qa_auto_token',
      'D6 fase 4: token del aviso de la base de datos al trabajador VERI*FACTU de QA.');
  end if;
end $$;

-- Utilidades internas ----------------------------------------------------------------------------

create or replace function private.abc_verifactu_qa_url_trabajador()
returns text
language sql
immutable
set search_path = ''
as $$ select 'https://qjqorixtkilwsndqayyx.supabase.co/functions/v1/verifactu-worker-qa'::text $$;

create or replace function private.abc_verifactu_qa_auto_configurado()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select count(*) from vault.decrypted_secrets s
           where s.name in ('verifactu_qa_auto_token', 'verifactu_qa_clave_publica')
             and pg_catalog.length(coalesce(s.decrypted_secret, '')) >= 32) = 2
$$;

-- ¿Toca avisar al trabajador ahora? Activado, con algo pendiente, la AEAT ya permite enviar, el
-- obligado no está detenido, no hay un envío reciente en curso y no se avisó hace menos de 10 s.
create or replace function private.abc_verifactu_qa_auto_listo(p_empresa_id text, p_entidad_fiscal_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
           select 1 from private.abc_verifactu_auto_qa a
            where a.empresa_id = p_empresa_id and a.entidad_fiscal_id = p_entidad_fiscal_id and a.activo
              and (a.ultimo_aviso_at is null or a.ultimo_aviso_at < pg_catalog.clock_timestamp() - interval '10 seconds'))
     and exists (
           select 1 from public.abc_verifactu_envio_estado s
            where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
              and s.estado in ('PENDIENTE', 'DESCONOCIDO'))
     and not exists (
           select 1 from public.abc_verifactu_flujo f
            where f.empresa_id = p_empresa_id and f.entidad_fiscal_id = p_entidad_fiscal_id
              and (f.detenido_motivo is not null
                   or (f.no_antes_de is not null and f.no_antes_de > pg_catalog.clock_timestamp())
                   or exists (select 1 from public.abc_verifactu_envios e
                               where e.id = f.envio_en_curso
                                 and e.created_at > pg_catalog.clock_timestamp() - interval '5 minutes')))
$$;

-- Avisa al trabajador. La petición sale cuando se confirma la transacción que la pide.
create or replace function private.abc_verifactu_qa_avisar(p_empresa_id text, p_entidad_fiscal_id uuid, p_origen text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
  v_clave text;
  v_peticion bigint;
begin
  select s.decrypted_secret into v_token from vault.decrypted_secrets s where s.name = 'verifactu_qa_auto_token' limit 1;
  select s.decrypted_secret into v_clave from vault.decrypted_secrets s where s.name = 'verifactu_qa_clave_publica' limit 1;
  if pg_catalog.length(coalesce(v_token, '')) < 32 or pg_catalog.length(coalesce(v_clave, '')) < 32 then
    return null;
  end if;
  v_peticion := net.http_post(
    url := private.abc_verifactu_qa_url_trabajador(),
    body := pg_catalog.jsonb_build_object(
      'modo', 'AUTOMATICO', 'empresaId', p_empresa_id, 'entidadFiscalId', p_entidad_fiscal_id, 'origen', p_origen),
    params := '{}'::jsonb,
    headers := pg_catalog.jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_clave,
      'apikey', v_clave,
      'x-verifactu-auto', v_token),
    timeout_milliseconds := 60000);
  update private.abc_verifactu_auto_qa a
     set ultimo_aviso_at = pg_catalog.clock_timestamp(), ultimo_aviso_origen = p_origen, ultima_peticion_id = v_peticion
   where a.empresa_id = p_empresa_id and a.entidad_fiscal_id = p_entidad_fiscal_id;
  return v_peticion;
end $$;

-- Tras cada venta ---------------------------------------------------------------------------------

create or replace function private.abc_verifactu_qa_auto_tras_encolar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    if private.abc_verifactu_qa_auto_listo(new.empresa_id, new.entidad_fiscal_id) then
      perform private.abc_verifactu_qa_avisar(new.empresa_id, new.entidad_fiscal_id, 'VENTA');
    end if;
  exception when others then
    -- Nunca se bloquea una venta por el aviso: el barrido de cada minuto lo volverá a intentar.
    null;
  end;
  return null;
end $$;

drop trigger if exists abc_verifactu_qa_auto_tras_encolar on public.abc_verifactu_envio_estado;
create trigger abc_verifactu_qa_auto_tras_encolar
after insert on public.abc_verifactu_envio_estado
for each row execute function private.abc_verifactu_qa_auto_tras_encolar();

-- Barrido de cada minuto --------------------------------------------------------------------------

create or replace function private.abc_verifactu_qa_barrido()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fila record;
  v_avisos integer := 0;
begin
  for v_fila in
    select a.empresa_id, a.entidad_fiscal_id from private.abc_verifactu_auto_qa a where a.activo
  loop
    begin
      if private.abc_verifactu_qa_auto_listo(v_fila.empresa_id, v_fila.entidad_fiscal_id)
         and private.abc_verifactu_qa_avisar(v_fila.empresa_id, v_fila.entidad_fiscal_id, 'BARRIDO') is not null then
        v_avisos := v_avisos + 1;
      end if;
    exception when others then
      null;
    end;
  end loop;
  return v_avisos;
end $$;

select cron.schedule('verifactu-qa-barrido', '* * * * *', 'select private.abc_verifactu_qa_barrido()');

-- Comprobación del aviso en el trabajador (solo service_role) ---------------------------------------

create or replace function public.abc_verifactu_qa_validar_auto(p_token text, p_empresa_id text, p_entidad_fiscal_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_token text;
begin
  select s.decrypted_secret into v_token from vault.decrypted_secrets s where s.name = 'verifactu_qa_auto_token' limit 1;
  -- Se comparan resúmenes para no dar pistas por el tiempo de respuesta.
  if pg_catalog.length(coalesce(v_token, '')) < 32 or p_token is null
     or pg_catalog.md5(p_token) <> pg_catalog.md5(v_token) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'TOKEN_NO_VALIDO');
  end if;
  if p_empresa_id is null or p_entidad_fiscal_id is null or not exists (
       select 1 from private.abc_verifactu_auto_qa a
        where a.empresa_id = p_empresa_id and a.entidad_fiscal_id = p_entidad_fiscal_id and a.activo) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'DESACTIVADO');
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'empresa_id', p_empresa_id, 'entidad_fiscal_id', p_entidad_fiscal_id);
end $$;

-- Panel: leer y cambiar la activación (persona con ABC_EMISOR_CAMBIAR) ------------------------------

create or replace function public.abc_verifactu_qa_auto_estado(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entidad uuid;
  v_fila private.abc_verifactu_auto_qa%rowtype;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR') then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id, p_local_id);
  if v_entidad is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_ENTIDAD_FISCAL');
  end if;
  select * into v_fila from private.abc_verifactu_auto_qa a
   where a.empresa_id = p_empresa_id and a.entidad_fiscal_id = v_entidad;
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'activo', coalesce(v_fila.activo, false),
    'configurado', private.abc_verifactu_qa_auto_configurado(),
    'cambiado_at', v_fila.cambiado_at,
    'ultimo_aviso_at', v_fila.ultimo_aviso_at,
    'ultimo_aviso_origen', v_fila.ultimo_aviso_origen);
end $$;

create or replace function public.abc_verifactu_qa_configurar_auto(p_empresa_id text, p_local_id text, p_activo boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entidad uuid;
  v_nif text;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null or p_activo is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR') then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id, p_local_id);
  if v_entidad is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_ENTIDAD_FISCAL');
  end if;
  if p_activo then
    select pg_catalog.upper(pg_catalog.btrim(coalesce(e.identificador_fiscal, ''))) into v_nif
      from public.entidades_fiscales e where e.id = v_entidad;
    if coalesce(v_nif, '') !~ '^[A-Z0-9]{9}$' then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'NIF_NO_VALIDO');
    end if;
    if not private.abc_verifactu_qa_auto_configurado() then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_CONFIGURAR');
    end if;
  end if;

  insert into private.abc_verifactu_auto_qa(empresa_id, entidad_fiscal_id, activo, cambiado_por, cambiado_at)
  values (p_empresa_id, v_entidad, p_activo, auth.uid(), pg_catalog.clock_timestamp())
  on conflict (empresa_id, entidad_fiscal_id) do update
     set activo = excluded.activo, cambiado_por = excluded.cambiado_por, cambiado_at = excluded.cambiado_at;

  -- Al activar, si ya hay registros pendientes y la AEAT permite enviar, se avisa en el momento.
  if p_activo and private.abc_verifactu_qa_auto_listo(p_empresa_id, v_entidad) then
    perform private.abc_verifactu_qa_avisar(p_empresa_id, v_entidad, 'ACTIVACION');
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'activo', p_activo, 'entidad_fiscal_id', v_entidad);
end $$;

-- Permisos ---------------------------------------------------------------------------------------

revoke all on function private.abc_verifactu_qa_url_trabajador() from public, anon, authenticated;
revoke all on function private.abc_verifactu_qa_auto_configurado() from public, anon, authenticated;
revoke all on function private.abc_verifactu_qa_auto_listo(text, uuid) from public, anon, authenticated;
revoke all on function private.abc_verifactu_qa_avisar(text, uuid, text) from public, anon, authenticated;
revoke all on function private.abc_verifactu_qa_auto_tras_encolar() from public, anon, authenticated;
revoke all on function private.abc_verifactu_qa_barrido() from public, anon, authenticated;
revoke all on function public.abc_verifactu_qa_validar_auto(text, text, uuid) from public, anon, authenticated;
revoke all on function public.abc_verifactu_qa_auto_estado(text, text) from public, anon, authenticated;
revoke all on function public.abc_verifactu_qa_configurar_auto(text, text, boolean) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_validar_auto(text, text, uuid) to service_role;
grant execute on function public.abc_verifactu_qa_auto_estado(text, text) to authenticated;
grant execute on function public.abc_verifactu_qa_configurar_auto(text, text, boolean) to authenticated;
