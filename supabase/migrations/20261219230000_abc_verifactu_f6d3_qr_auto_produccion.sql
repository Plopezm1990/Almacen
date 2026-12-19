-- D6 · VERI*FACTU propio · paso 6d (parte 3): QR y envío automático de producción.
--
-- Qué añade o cambia:
--   * Separación entre pruebas y producción, por negocio. Un negocio activado para producción
--     (private.abc_verifactu_en_produccion) nunca se envía a la AEAT de pruebas: la entrada de la cola
--     de pruebas (public.abc_verifactu_qa_reclamar_lote) lo rechaza (ENTIDAD_EN_PRODUCCION) y el aviso
--     automático de pruebas no lo avisa. El núcleo de la cola pasa a private.abc_verifactu_cola_reclamar_lote,
--     sin cambios; lo usan la entrada de pruebas y el lote de producción.
--   * private.abc_verifactu_produccion.solo_produccion (falsa en QA): en la base de producción se pondrá
--     a verdadero al llevar el motor (paso 6d-3); entonces nada va a pruebas y un negocio sin activar no
--     imprime QR VERI*FACTU.
--   * QR del ticket (public.abc_verifactu_qa_qr_ticket): entorno PRODUCCION para un negocio activado;
--     PRODUCCION_NO_LISTA si su activación no cuadra; SIN_ACTIVAR_PRODUCCION en una base solo de producción.
--   * Envío automático de producción, obligatorio y sin interruptor propio: tras cada venta (disparador)
--     y en un barrido cada minuto, para los negocios listos. Avisa al trabajador verifactu-worker
--     (modo AUTOMATICO) con un token que solo conoce Vault. La dirección del trabajador y la clave
--     pública se guardan en Vault al llevar el motor a producción: sin ellas (QA) no avisa a nadie.
--   * public.abc_verifactu_prod_validar_auto: el trabajador comprueba el token y que el negocio esté listo.
--   * public.abc_verifactu_prod_estado_local: añade el estado del envío automático.
--
-- No envía nada por sí misma, no enciende nada y no guarda datos de ningún negocio ni certificados.
-- Idempotente.

do $$
begin
  if to_regprocedure('private.abc_verifactu_prod_listo(text,uuid)') is null
     or to_regprocedure('public.abc_verifactu_prod_estado_local(text,text)') is null
     or to_regprocedure('public.abc_verifactu_qa_qr_ticket(text,text,uuid)') is null
     or to_regprocedure('private.abc_verifactu_qa_auto_listo(text,uuid)') is null
     or (to_regprocedure('public.abc_verifactu_qa_reclamar_lote(text,uuid,integer)') is null
         and to_regprocedure('private.abc_verifactu_cola_reclamar_lote(text,uuid,integer)') is null)
     or to_regclass('vault.decrypted_secrets') is null
     or (to_regprocedure('vault.create_secret(text,text,text,uuid)') is null
         and to_regprocedure('vault.create_secret(text,text,text)') is null) then
    raise exception 'f6d3: faltan las partes 1 y 2 del paso 6d, la cola VERI*FACTU o Vault';
  end if;
end $$;

alter table private.abc_verifactu_produccion add column if not exists solo_produccion boolean not null default false;
alter table private.abc_verifactu_obligados_produccion add column if not exists ultimo_aviso_at timestamptz;
alter table private.abc_verifactu_obligados_produccion add column if not exists ultimo_aviso_origen text;
alter table private.abc_verifactu_obligados_produccion add column if not exists ultima_peticion_id bigint;

-- Token del aviso de la base de datos al trabajador de producción (solo en Vault).
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets s where s.name = 'verifactu_prod_auto_token') then
    perform vault.create_secret(
      pg_catalog.replace(gen_random_uuid()::text, '-', '') || pg_catalog.replace(gen_random_uuid()::text, '-', ''),
      'verifactu_prod_auto_token',
      'D6 paso 6d: token del aviso de la base de datos al trabajador VERI*FACTU de producción.');
  end if;
end $$;

-- Separación pruebas / producción ---------------------------------------------------------------------
create or replace function private.abc_verifactu_solo_produccion()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce((select p.solo_produccion from private.abc_verifactu_produccion p where p.id), false) $$;

create or replace function private.abc_verifactu_en_produccion(p_empresa_id text, p_entidad_fiscal_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.abc_verifactu_obligados_produccion o
                  where o.empresa_id = p_empresa_id and o.entidad_fiscal_id = p_entidad_fiscal_id and o.estado = 'ACTIVO')
$$;

-- QR de producción: lo mismo que «listo», salvo el interruptor (sus registros solo pueden ir a producción).
create or replace function private.abc_verifactu_qr_produccion_listo(p_empresa_id text, p_entidad_fiscal_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from private.abc_verifactu_obligados_produccion o
      join public.entidades_fiscales e on e.id = o.entidad_fiscal_id and e.empresa_id = o.empresa_id
     where o.empresa_id = p_empresa_id and o.entidad_fiscal_id = p_entidad_fiscal_id and o.estado = 'ACTIVO'
       and pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)) = o.nif
       and not coalesce(e.simulada, true))
    and private.abc_verifactu_sistema_informatico('PRODUCCION') is not null
$$;

-- El núcleo de la cola (sin cambios) pasa a private; la entrada pública queda solo para pruebas.
do $$
begin
  if to_regprocedure('private.abc_verifactu_cola_reclamar_lote(text,uuid,integer)') is null then
    alter function public.abc_verifactu_qa_reclamar_lote(text, uuid, integer) set schema private;
    alter function private.abc_verifactu_qa_reclamar_lote(text, uuid, integer) rename to abc_verifactu_cola_reclamar_lote;
  end if;
end $$;

create or replace function public.abc_verifactu_qa_reclamar_lote(
  p_empresa_id text,
  p_entidad_fiscal_id uuid,
  p_limite integer default 1000
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.abc_verifactu_solo_produccion() then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SOLO_PRODUCCION');
  end if;
  if private.abc_verifactu_en_produccion(p_empresa_id, p_entidad_fiscal_id) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_EN_PRODUCCION');
  end if;
  return private.abc_verifactu_cola_reclamar_lote(p_empresa_id, p_entidad_fiscal_id, p_limite);
end $$;

-- Lote de producción (6d-3: usa el núcleo de la cola) ---------------------------------------------------
create or replace function public.abc_verifactu_prod_reclamar_lote(
  p_empresa_id text,
  p_entidad_fiscal_id uuid,
  p_limite integer default 1000
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_listo jsonb := private.abc_verifactu_prod_listo(p_empresa_id, p_entidad_fiscal_id);
  v_lote jsonb;
begin
  if not coalesce((v_listo ->> 'ok')::boolean, false) then
    return v_listo;
  end if;
  -- 6d-3: el núcleo de la cola; la entrada de pruebas rechaza los negocios activados para producción.
  v_lote := private.abc_verifactu_cola_reclamar_lote(p_empresa_id, p_entidad_fiscal_id, p_limite);
  if not coalesce((v_lote ->> 'ok')::boolean, false) then
    return v_lote;
  end if;
  return v_lote || pg_catalog.jsonb_build_object(
    'entorno', 'PRODUCCION',
    'sistema_informatico', private.abc_verifactu_sistema_informatico('PRODUCCION'),
    'certificado_ref', v_listo ->> 'certificado_ref');
end $$;

-- Aviso automático de pruebas (6d-3: nunca para negocios de producción) ---------------------------------
create or replace function private.abc_verifactu_qa_auto_listo(p_empresa_id text, p_entidad_fiscal_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- 6d-3: un negocio activado para producción, o una base solo de producción, nunca se avisa a pruebas.
  select not private.abc_verifactu_solo_produccion()
     and not private.abc_verifactu_en_produccion(p_empresa_id, p_entidad_fiscal_id)
     and exists (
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

-- QR del ticket (6d-3: entorno según el negocio) ----------------------------------------------------------
create or replace function public.abc_verifactu_qa_qr_ticket(p_empresa_id text, p_local_id text, p_venta_fiscal_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_doc uuid;
  v_r public.abc_verifactu_registros%rowtype;
  v_estado text;
  v_anulada boolean;
  v_entorno text;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not (private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_COBRO_INICIAR')
             or private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_CAJA_OPERAR')
             or private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR')) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  if p_venta_fiscal_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;

  select d.id into v_doc
    from public.abc_c05_documentos_emitidos d
   where d.empresa_id = p_empresa_id and d.local_id = p_local_id
     and d.tipo_documento = 'FACTURA' and d.documento_origen_id = p_venta_fiscal_id::text
   order by d.emitido_at desc nulls last, d.id
   limit 1;
  if v_doc is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_DOCUMENTO');
  end if;

  -- El alta original es la que nace de la venta (registro_id); las subsanaciones repiten los mismos
  -- datos de la factura, así que el QR impreso al cobrar sigue siendo válido.
  select * into v_r
    from public.abc_verifactu_registros r
   where r.empresa_id = p_empresa_id and r.local_id = p_local_id and r.documento_id = v_doc
     and r.registro_id is not null and r.tipo_registro = 'ALTA'
   limit 1;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_REGISTRO');
  end if;
  if v_r.estado <> 'ENCADENADO' then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'NO_VERIFACTU');
  end if;

  -- 6d-3: el QR apunta a donde irá el registro. Un negocio activado para producción, a la AEAT real
  -- (aunque el interruptor esté apagado un momento, sus registros solo pueden ir allí); si algo de su
  -- activación no cuadra (NIF cambiado, entidad simulada, sin declaración), no se imprime QR hasta
  -- arreglarlo. En una base solo de producción, un negocio sin activar no tiene QR VERI*FACTU.
  if private.abc_verifactu_en_produccion(p_empresa_id, v_r.entidad_fiscal_id) then
    if not private.abc_verifactu_qr_produccion_listo(p_empresa_id, v_r.entidad_fiscal_id) then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PRODUCCION_NO_LISTA');
    end if;
    v_entorno := 'PRODUCCION';
  elsif private.abc_verifactu_solo_produccion() then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_ACTIVAR_PRODUCCION');
  else
    v_entorno := 'PRUEBAS';
  end if;

  select s.estado into v_estado from public.abc_verifactu_envio_estado s where s.registro_verifactu_id = v_r.id;
  select exists (
    select 1 from public.abc_verifactu_registros a
     where a.empresa_id = p_empresa_id and a.documento_id = v_doc
       and a.tipo_registro = 'ANULACION' and a.estado = 'ENCADENADO'
  ) into v_anulada;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'entorno', v_entorno,
    'nif', v_r.id_emisor,
    'numserie', v_r.num_serie_factura,
    'fecha', v_r.fecha_expedicion,
    'importe', v_r.importe_total,
    'estado_envio', coalesce(v_estado, 'PENDIENTE'),
    'anulada', v_anulada);
end $$;

-- Envío automático de producción ------------------------------------------------------------------------
create or replace function private.abc_verifactu_prod_auto_configurado()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from vault.decrypted_secrets s where s.name = 'verifactu_prod_url_trabajador'
                    and s.decrypted_secret ~ '^https://[a-z0-9]{20}\.supabase\.co/functions/v1/verifactu-worker$')
     and (select count(*) from vault.decrypted_secrets s
           where s.name in ('verifactu_prod_auto_token', 'verifactu_prod_clave_publica')
             and pg_catalog.length(coalesce(s.decrypted_secret, '')) >= 32) = 2
$$;

create or replace function private.abc_verifactu_prod_auto_listo(p_empresa_id text, p_entidad_fiscal_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((private.abc_verifactu_prod_listo(p_empresa_id, p_entidad_fiscal_id) ->> 'ok')::boolean, false)
     and exists (
           select 1 from private.abc_verifactu_obligados_produccion o
            where o.empresa_id = p_empresa_id and o.entidad_fiscal_id = p_entidad_fiscal_id
              and (o.ultimo_aviso_at is null or o.ultimo_aviso_at < pg_catalog.clock_timestamp() - interval '10 seconds'))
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

create or replace function private.abc_verifactu_prod_avisar(p_empresa_id text, p_entidad_fiscal_id uuid, p_origen text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_token text;
  v_clave text;
  v_peticion bigint;
begin
  if not private.abc_verifactu_prod_auto_configurado() or pg_catalog.to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    return null;
  end if;
  select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'verifactu_prod_url_trabajador' limit 1;
  select s.decrypted_secret into v_token from vault.decrypted_secrets s where s.name = 'verifactu_prod_auto_token' limit 1;
  select s.decrypted_secret into v_clave from vault.decrypted_secrets s where s.name = 'verifactu_prod_clave_publica' limit 1;
  execute 'select net.http_post(url := $1, body := $2, params := ''{}''::jsonb, headers := $3, timeout_milliseconds := 60000)'
     into v_peticion
    using v_url,
          pg_catalog.jsonb_build_object('modo', 'AUTOMATICO', 'empresaId', p_empresa_id, 'entidadFiscalId', p_entidad_fiscal_id, 'origen', p_origen),
          pg_catalog.jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_clave,
                                        'apikey', v_clave, 'x-verifactu-auto', v_token);
  update private.abc_verifactu_obligados_produccion o
     set ultimo_aviso_at = pg_catalog.clock_timestamp(), ultimo_aviso_origen = p_origen, ultima_peticion_id = v_peticion
   where o.empresa_id = p_empresa_id and o.entidad_fiscal_id = p_entidad_fiscal_id;
  return v_peticion;
end $$;

-- Tras cada registro nuevo en la cola: si el negocio está listo para producción, se avisa al trabajador.
-- Un fallo aquí nunca impide la venta.
create or replace function private.abc_verifactu_prod_auto_tras_encolar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    if private.abc_verifactu_prod_auto_listo(new.empresa_id, new.entidad_fiscal_id) then
      perform private.abc_verifactu_prod_avisar(new.empresa_id, new.entidad_fiscal_id, 'VENTA');
    end if;
  exception when others then
    null;
  end;
  return null;
end $$;

drop trigger if exists abc_verifactu_prod_auto_tras_encolar on public.abc_verifactu_envio_estado;
create trigger abc_verifactu_prod_auto_tras_encolar
after insert on public.abc_verifactu_envio_estado
for each row execute function private.abc_verifactu_prod_auto_tras_encolar();

-- Barrido de cada minuto: reintentos, esperas de la AEAT y registros que quedaron sin aviso.
create or replace function private.abc_verifactu_prod_barrido()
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
    select o.empresa_id, o.entidad_fiscal_id from private.abc_verifactu_obligados_produccion o where o.estado = 'ACTIVO'
  loop
    begin
      if private.abc_verifactu_prod_auto_listo(v_fila.empresa_id, v_fila.entidad_fiscal_id)
         and private.abc_verifactu_prod_avisar(v_fila.empresa_id, v_fila.entidad_fiscal_id, 'BARRIDO') is not null then
        v_avisos := v_avisos + 1;
      end if;
    exception when others then
      null;
    end;
  end loop;
  return v_avisos;
end $$;

do $$
begin
  if pg_catalog.to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('verifactu-prod-barrido', '* * * * *', 'select private.abc_verifactu_prod_barrido()');
  end if;
end $$;

-- El trabajador de producción comprueba el aviso: token de Vault y negocio listo.
create or replace function public.abc_verifactu_prod_validar_auto(p_token text, p_empresa_id text, p_entidad_fiscal_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_token text;
  v_listo jsonb;
begin
  select s.decrypted_secret into v_token from vault.decrypted_secrets s where s.name = 'verifactu_prod_auto_token' limit 1;
  if pg_catalog.length(coalesce(v_token, '')) < 32 or p_token is null
     or pg_catalog.md5(p_token) <> pg_catalog.md5(v_token) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'TOKEN_NO_VALIDO');
  end if;
  v_listo := private.abc_verifactu_prod_listo(p_empresa_id, p_entidad_fiscal_id);
  if not coalesce((v_listo ->> 'ok')::boolean, false) then
    return v_listo;
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'empresa_id', p_empresa_id, 'entidad_fiscal_id', p_entidad_fiscal_id,
                                       'certificado_ref', v_listo ->> 'certificado_ref');
end $$;

-- Estado del local para la pantalla (6d-3: añade el envío automático) -------------------------------------
create or replace function public.abc_verifactu_prod_estado_local(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entidad uuid;
  v_ent jsonb;
  v_obligado jsonb;
  v_resumen jsonb;
  v_eventos jsonb;
begin
  if auth.uid() is null or not coalesce(private.es_admin_plataforma(), false) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  if p_empresa_id is null or p_local_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id, p_local_id);
  if v_entidad is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_ENTIDAD_FISCAL');
  end if;

  select pg_catalog.jsonb_build_object(
           'entidad_fiscal_id', e.id,
           'nombre', e.nombre_legal,
           'nif_final', case when pg_catalog.length(pg_catalog.btrim(coalesce(e.identificador_fiscal, ''))) >= 3
                             then pg_catalog.right(pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)), 3) end,
           'tiene_nif', coalesce(pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)) ~ '^[A-Z0-9]{9}$', false),
           'simulada', coalesce(e.simulada, true))
    into v_ent
    from public.entidades_fiscales e
   where e.id = v_entidad and e.empresa_id = p_empresa_id;

  select pg_catalog.jsonb_build_object(
           'estado', o.estado,
           'certificado_ref', o.certificado_ref,
           'nif_final', pg_catalog.right(o.nif, 3),
           'nif_coincide', (select pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)) from public.entidades_fiscales e
                             where e.id = o.entidad_fiscal_id and e.empresa_id = o.empresa_id) is not distinct from o.nif,
           'activado_at', o.activado_at,
           'desactivado_at', o.desactivado_at)
    into v_obligado
    from private.abc_verifactu_obligados_produccion o
   where o.empresa_id = p_empresa_id and o.entidad_fiscal_id = v_entidad;

  select pg_catalog.jsonb_build_object(
           'pendientes', count(*) filter (where s.estado in ('PENDIENTE', 'DESCONOCIDO', 'EN_ENVIO')),
           'aceptados', count(*) filter (where s.estado in ('ACEPTADO', 'ACEPTADO_CON_ERRORES')),
           'rechazados', count(*) filter (where s.estado = 'RECHAZADO'))
    into v_resumen
    from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = v_entidad;

  select coalesce(pg_catalog.jsonb_agg(x.fila order by x.id desc), '[]'::jsonb)
    into v_eventos
    from (
      select ev.id,
             pg_catalog.jsonb_build_object('tipo', ev.tipo, 'motivo', ev.motivo, 'creado_at', ev.created_at) as fila
        from private.abc_verifactu_produccion_eventos ev
       where ev.tipo in ('ENCENDER', 'APAGAR')
          or (ev.empresa_id = p_empresa_id and ev.entidad_fiscal_id = v_entidad)
       order by ev.id desc
       limit 5
    ) x;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'activo', coalesce((select p.activo from private.abc_verifactu_produccion p where p.id), false),
    'cambiado_at', (select p.cambiado_at from private.abc_verifactu_produccion p where p.id),
    'identidad_lista', private.abc_verifactu_sistema_informatico('PRODUCCION') is not null,
    'entidad', v_ent,
    'obligado', v_obligado,
    'listo', private.abc_verifactu_prod_listo(p_empresa_id, v_entidad),
    'resumen', v_resumen,
    'eventos', v_eventos,
    -- 6d-3: envío automático (sin configurar en QA: falta la dirección del trabajador y la clave).
    'auto', pg_catalog.jsonb_build_object(
      'configurado', private.abc_verifactu_prod_auto_configurado(),
      'ultimo_aviso_at', (select o.ultimo_aviso_at from private.abc_verifactu_obligados_produccion o
                           where o.empresa_id = p_empresa_id and o.entidad_fiscal_id = v_entidad),
      'ultimo_aviso_origen', (select o.ultimo_aviso_origen from private.abc_verifactu_obligados_produccion o
                               where o.empresa_id = p_empresa_id and o.entidad_fiscal_id = v_entidad)));
end $$;

revoke all on function private.abc_verifactu_solo_produccion() from public, anon, authenticated;
revoke all on function private.abc_verifactu_en_produccion(text, uuid) from public, anon, authenticated;
revoke all on function private.abc_verifactu_qr_produccion_listo(text, uuid) from public, anon, authenticated;
revoke all on function private.abc_verifactu_cola_reclamar_lote(text, uuid, integer) from public, anon, authenticated, service_role;
revoke all on function public.abc_verifactu_qa_reclamar_lote(text, uuid, integer) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_reclamar_lote(text, uuid, integer) to service_role;
revoke all on function public.abc_verifactu_prod_reclamar_lote(text, uuid, integer) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_reclamar_lote(text, uuid, integer) to service_role;
revoke all on function private.abc_verifactu_qa_auto_listo(text, uuid) from public, anon, authenticated;
revoke all on function public.abc_verifactu_qa_qr_ticket(text, text, uuid) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_qr_ticket(text, text, uuid) to authenticated;
revoke all on function private.abc_verifactu_prod_auto_configurado() from public, anon, authenticated;
revoke all on function private.abc_verifactu_prod_auto_listo(text, uuid) from public, anon, authenticated;
revoke all on function private.abc_verifactu_prod_avisar(text, uuid, text) from public, anon, authenticated;
revoke all on function private.abc_verifactu_prod_auto_tras_encolar() from public, anon, authenticated;
revoke all on function private.abc_verifactu_prod_barrido() from public, anon, authenticated;
revoke all on function public.abc_verifactu_prod_validar_auto(text, text, uuid) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_validar_auto(text, text, uuid) to service_role;
revoke all on function public.abc_verifactu_prod_estado_local(text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_estado_local(text, text) to authenticated;
