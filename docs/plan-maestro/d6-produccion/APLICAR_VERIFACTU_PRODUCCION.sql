-- D6 · VERI*FACTU propio · llevar el motor a producción con todo apagado (paso 6d-3 del plan).
-- Generado por armar_paquete.py a partir de las migraciones del repositorio; no editar a mano.
-- Una sola transacción: si cualquier comprobación falla, no se aplica nada.
-- No envía nada a la AEAT, no activa ningún negocio, no enciende el interruptor y no guarda
-- certificados ni datos de ningún negocio.

begin;

do $$
begin
  -- Candado: solo se aplica una vez y sobre la producción ensayada.
  if pg_catalog.to_regclass('public.abc_verifactu_registros') is not null then
    raise exception 'VERIFACTU_PRODUCCION: ya aplicado (existe public.abc_verifactu_registros)';
  end if;
  if (select pg_catalog.md5(pg_catalog.string_agg(pg_catalog.md5(pg_catalog.pg_get_functiondef(p.oid)), ',' order by p.oid::regprocedure::text collate "C"))
   from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind in ('f', 'p')) is distinct from 'e1825c6618dc2af870ba00680237a804' then
    raise exception 'VERIFACTU_PRODUCCION: las funciones de producción han cambiado desde el ensayo; repetir el ensayo';
  end if;
end $$;

-- ===== 20261219110000_abc_verifactu_f2_cadena_oficial_qa.sql =====
-- D6 · VERI*FACTU propio · fase 2: cadena oficial en QA.
--
-- Cada registro C07-D de EMISION genera, en la misma transacción, su registro VERI*FACTU con los
-- datos que exige la AEAT y la huella oficial (SHA-256, especificación de la huella v0.1.2) encadenada
-- por obligado (empresa_id, entidad_fiscal_id).
--
-- No toca abc_c07d_registros_fiscales (inmutable; su hash interno se conserva). No rellena histórico:
-- la cadena oficial empieza con la primera emisión posterior a esta migración. No envía nada a la AEAT,
-- no guarda certificados ni secretos. Si faltan datos, la fila queda BLOQUEADO con motivo y la venta
-- no se interrumpe (QA); en producción la puerta de activación (fase 6) exigirá datos completos.
--
-- Idempotente: se puede aplicar dos veces.

do $$
begin
  if to_regclass('public.abc_c07d_registros_fiscales') is null
     or to_regclass('public.abc_c05_documentos_emitidos') is null
     or to_regclass('public.ventas_fiscales') is null
     or to_regclass('public.venta_fiscal_lineas') is null
     or to_regclass('public.entidades_fiscales') is null then
    raise exception 'ABC_VERIFACTU_F2_PREFLIGHT_FALLO:dependencias_no_disponibles';
  end if;
end $$;

create table if not exists public.abc_verifactu_registros (
  id uuid primary key default gen_random_uuid(),
  registro_id uuid not null unique references public.abc_c07d_registros_fiscales(id) on delete restrict,
  empresa_id text not null,
  entidad_fiscal_id uuid not null,
  local_id text not null,
  documento_id uuid not null,
  tipo_registro text not null default 'ALTA',
  estado text not null,
  motivo_bloqueo text,
  secuencia bigint,
  id_emisor text,
  nombre_razon_emisor text,
  num_serie_factura text,
  fecha_expedicion text,
  tipo_factura text,
  cuota_total text,
  importe_total text,
  desglose jsonb,
  huella_anterior text,
  anterior jsonb,
  fecha_hora_huso_gen text,
  cadena text,
  huella text,
  created_at timestamptz not null default now(),
  constraint abc_verifactu_tipo_registro_ck check (tipo_registro in ('ALTA')),
  constraint abc_verifactu_estado_ck check (estado in ('ENCADENADO', 'BLOQUEADO')),
  constraint abc_verifactu_huella_ck check (huella is null or huella ~ '^[0-9A-F]{64}$'),
  constraint abc_verifactu_huella_anterior_ck check (huella_anterior is null or huella_anterior ~ '^[0-9A-F]{64}$'),
  constraint abc_verifactu_encadenado_completo_ck check (
    estado <> 'ENCADENADO' or (
      motivo_bloqueo is null and secuencia >= 1 and id_emisor ~ '^[A-Z0-9]{9}$'
      and nombre_razon_emisor is not null and num_serie_factura is not null and fecha_expedicion is not null
      and tipo_factura is not null and cuota_total is not null and importe_total is not null
      and desglose is not null and fecha_hora_huso_gen is not null and cadena is not null and huella is not null
      and (secuencia = 1) = (huella_anterior is null)
    )
  ),
  constraint abc_verifactu_bloqueado_ck check (
    estado <> 'BLOQUEADO' or (motivo_bloqueo is not null and secuencia is null and huella is null)
  ),
  constraint abc_verifactu_secuencia_uq unique (empresa_id, entidad_fiscal_id, secuencia)
);

create index if not exists abc_verifactu_registros_cadena_idx
  on public.abc_verifactu_registros(empresa_id, entidad_fiscal_id, secuencia desc)
  where estado = 'ENCADENADO';
create index if not exists abc_verifactu_registros_documento_idx
  on public.abc_verifactu_registros(documento_id);

alter table public.abc_verifactu_registros enable row level security;
revoke all on table public.abc_verifactu_registros from public, anon, authenticated;

-- Funciones puras ------------------------------------------------------------------------------

create or replace function private.abc_verifactu_importe(p numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when round(p, 2) = 0 then '0.00'
              else pg_catalog.to_char(round(p, 2), 'FM999999999990.00') end
$$;

create or replace function private.abc_verifactu_fecha_hora_huso(p timestamptz)
returns text
language sql
immutable
set search_path = ''
as $$
  with t as (
    select (p at time zone 'Europe/Madrid') as local,
           (p at time zone 'Europe/Madrid') - (p at time zone 'UTC') as desfase
  )
  select pg_catalog.to_char(t.local, 'YYYY-MM-DD"T"HH24:MI:SS')
         || case when t.desfase < interval '0' then '-' else '+' end
         || pg_catalog.to_char(abs(extract(hour from t.desfase))::int, 'FM00') || ':'
         || pg_catalog.to_char(abs(extract(minute from t.desfase))::int, 'FM00')
    from t
$$;

create or replace function private.abc_verifactu_cadena_alta(
  p_id_emisor text, p_num_serie text, p_fecha_expedicion text, p_tipo_factura text,
  p_cuota_total text, p_importe_total text, p_huella_anterior text, p_fecha_hora_huso text
)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'IDEmisorFactura=' || btrim(p_id_emisor)
      || '&NumSerieFactura=' || btrim(p_num_serie)
      || '&FechaExpedicionFactura=' || btrim(p_fecha_expedicion)
      || '&TipoFactura=' || btrim(p_tipo_factura)
      || '&CuotaTotal=' || btrim(p_cuota_total)
      || '&ImporteTotal=' || btrim(p_importe_total)
      || '&Huella=' || coalesce(btrim(p_huella_anterior), '')
      || '&FechaHoraHusoGenRegistro=' || btrim(p_fecha_hora_huso)
$$;

create or replace function private.abc_verifactu_huella(p_cadena text)
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.upper(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_cadena, 'UTF8')), 'hex'))
$$;

-- Disparador ------------------------------------------------------------------------------------

create or replace function private.abc_verifactu_registrar_alta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_motivo text;
  v_doc public.abc_c05_documentos_emitidos%rowtype;
  v_venta public.ventas_fiscales%rowtype;
  v_entidad public.entidades_fiscales%rowtype;
  v_anterior public.abc_verifactu_registros%rowtype;
  v_num_lineas integer;
  v_sin_pct integer;
  v_desglose jsonb;
  v_tipos integer;
  v_base numeric;
  v_cuota numeric;
  v_num_serie text;
  v_fecha_exp text;
  v_cuota_txt text;
  v_importe_txt text;
  v_fecha_hora text;
  v_cadena text;
  v_huella text;
begin
  if new.evento <> 'EMISION' then
    return null;
  end if;

  begin
    -- Cadena lineal por obligado, también con emisiones simultáneas.
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('verifactu:' || new.empresa_id || ':' || new.entidad_fiscal_id::text, 0)
    );

    select * into v_doc from public.abc_c05_documentos_emitidos d
     where d.id = new.documento_id and d.empresa_id = new.empresa_id;
    if found then
      select * into v_venta from public.ventas_fiscales v
       where v.empresa_id = new.empresa_id and v.id::text = v_doc.documento_origen_id;
    end if;
    select * into v_entidad from public.entidades_fiscales e
     where e.id = new.entidad_fiscal_id and e.empresa_id = new.empresa_id;

    if v_doc.id is null or v_venta.id is null then
      v_motivo := 'VENTA_NO_ENCONTRADA';
    elsif coalesce(v_venta.currency_code, '') <> 'EUR' then
      v_motivo := 'MONEDA_NO_EUR';
    elsif v_entidad.id is null or coalesce(v_entidad.identificador_fiscal, '') !~ '^[A-Z0-9]{9}$' then
      v_motivo := 'SIN_NIF';
    end if;

    if v_motivo is null then
      select count(*),
             count(*) filter (where coalesce(l.snapshot->>'impuesto_pct', '') !~ '^[0-9]+(\.[0-9]+)?$'
                                 or (l.snapshot->>'impuesto_pct')::numeric <= 0)
        into v_num_lineas, v_sin_pct
        from public.venta_fiscal_lineas l
       where l.empresa_id = new.empresa_id and l.venta_fiscal_id = v_venta.id;
      if v_num_lineas = 0 then
        v_motivo := 'SIN_LINEAS';
      elsif v_sin_pct > 0 then
        v_motivo := 'TIPO_IVA_NO_SOPORTADO';
      end if;
    end if;

    if v_motivo is null then
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'claveRegimen', '01',
               'calificacionOperacion', 'S1',
               'tipoImpositivo', private.abc_verifactu_importe(g.pct),
               'baseImponible', private.abc_verifactu_importe(g.base),
               'cuotaRepercutida', private.abc_verifactu_importe(g.cuota)) order by g.pct),
             count(*), sum(g.base), sum(g.cuota)
        into v_desglose, v_tipos, v_base, v_cuota
        from (
          select (l.snapshot->>'impuesto_pct')::numeric as pct,
                 sum(round(l.base, 2)) as base,
                 sum(round(l.impuesto, 2)) as cuota
            from public.venta_fiscal_lineas l
           where l.empresa_id = new.empresa_id and l.venta_fiscal_id = v_venta.id
           group by 1
        ) g;
      v_num_serie := v_doc.codigo_serie || '-' || pg_catalog.lpad(v_doc.numero::text, 6, '0');
      if v_tipos > 12 then
        v_motivo := 'DESGLOSE_DEMASIADO_GRANDE';
      elsif abs((v_base + v_cuota) - round(v_venta.total, 2)) > 0.01 then
        v_motivo := 'TOTALES_INCOHERENTES';
      elsif length(v_num_serie) > 60 or v_num_serie !~ '^[ -~]+$' then
        v_motivo := 'SERIE_DEMASIADO_LARGA';
      end if;
    end if;

    if v_motivo is not null then
      insert into public.abc_verifactu_registros(
        registro_id, empresa_id, entidad_fiscal_id, local_id, documento_id, estado, motivo_bloqueo
      ) values (
        new.id, new.empresa_id, new.entidad_fiscal_id, new.local_id, new.documento_id, 'BLOQUEADO', v_motivo
      );
      return null;
    end if;

    select * into v_anterior from public.abc_verifactu_registros r
     where r.empresa_id = new.empresa_id and r.entidad_fiscal_id = new.entidad_fiscal_id
       and r.estado = 'ENCADENADO'
     order by r.secuencia desc
     limit 1;

    v_fecha_exp := pg_catalog.to_char(coalesce(v_doc.emitido_at, new.created_at) at time zone 'Europe/Madrid', 'DD-MM-YYYY');
    v_cuota_txt := private.abc_verifactu_importe(v_cuota);
    v_importe_txt := private.abc_verifactu_importe(v_venta.total);
    v_fecha_hora := private.abc_verifactu_fecha_hora_huso(new.created_at);
    v_cadena := private.abc_verifactu_cadena_alta(
      v_entidad.identificador_fiscal, v_num_serie, v_fecha_exp, 'F2',
      v_cuota_txt, v_importe_txt, v_anterior.huella, v_fecha_hora
    );
    v_huella := private.abc_verifactu_huella(v_cadena);

    insert into public.abc_verifactu_registros(
      registro_id, empresa_id, entidad_fiscal_id, local_id, documento_id, estado, secuencia,
      id_emisor, nombre_razon_emisor, num_serie_factura, fecha_expedicion, tipo_factura,
      cuota_total, importe_total, desglose, huella_anterior, anterior, fecha_hora_huso_gen, cadena, huella
    ) values (
      new.id, new.empresa_id, new.entidad_fiscal_id, new.local_id, new.documento_id, 'ENCADENADO',
      coalesce(v_anterior.secuencia, 0) + 1,
      v_entidad.identificador_fiscal, v_entidad.nombre_legal, v_num_serie, v_fecha_exp, 'F2',
      v_cuota_txt, v_importe_txt, v_desglose, v_anterior.huella,
      case when v_anterior.id is null then null else pg_catalog.jsonb_build_object(
        'idEmisorFactura', v_anterior.id_emisor,
        'numSerieFactura', v_anterior.num_serie_factura,
        'fechaExpedicionFactura', v_anterior.fecha_expedicion) end,
      v_fecha_hora, v_cadena, v_huella
    );
  exception when others then
    -- Un fallo inesperado no impide la venta en QA: queda registrado para revisarlo.
    insert into public.abc_verifactu_registros(
      registro_id, empresa_id, entidad_fiscal_id, local_id, documento_id, estado, motivo_bloqueo
    ) values (
      new.id, new.empresa_id, new.entidad_fiscal_id, new.local_id, new.documento_id, 'BLOQUEADO',
      'ERROR_INTERNO:' || SQLSTATE
    );
  end;
  return null;
end $$;

drop trigger if exists abc_verifactu_registrar_alta on public.abc_c07d_registros_fiscales;
create trigger abc_verifactu_registrar_alta
after insert on public.abc_c07d_registros_fiscales
for each row execute function private.abc_verifactu_registrar_alta();

-- Inmutabilidad ---------------------------------------------------------------------------------

create or replace function private.abc_verifactu_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'verifactu_registro_inmutable';
end $$;

drop trigger if exists abc_verifactu_registros_inmutable on public.abc_verifactu_registros;
create trigger abc_verifactu_registros_inmutable
before update or delete on public.abc_verifactu_registros
for each row execute function private.abc_verifactu_guard();

-- Verificación de la cadena -------------------------------------------------------------------

create or replace function private.abc_verifactu_verificar_cadena(p_empresa_id text, p_entidad_fiscal_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.abc_verifactu_registros%rowtype;
  v_esperada bigint := 0;
  v_huella_prev text;
  v_cadena text;
  v_n integer := 0;
begin
  for r in
    select * from public.abc_verifactu_registros x
     where x.empresa_id = p_empresa_id and x.entidad_fiscal_id = p_entidad_fiscal_id and x.estado = 'ENCADENADO'
     order by x.secuencia
  loop
    v_esperada := v_esperada + 1;
    v_cadena := private.abc_verifactu_cadena_alta(
      r.id_emisor, r.num_serie_factura, r.fecha_expedicion, r.tipo_factura,
      r.cuota_total, r.importe_total, r.huella_anterior, r.fecha_hora_huso_gen
    );
    if r.secuencia <> v_esperada
       or r.huella_anterior is distinct from v_huella_prev
       or r.cadena <> v_cadena
       or r.huella <> private.abc_verifactu_huella(v_cadena) then
      return pg_catalog.jsonb_build_object('ok', false, 'encadenados', v_n, 'primera_rotura', r.secuencia);
    end if;
    v_huella_prev := r.huella;
    v_n := v_n + 1;
  end loop;
  return pg_catalog.jsonb_build_object('ok', true, 'encadenados', v_n, 'primera_rotura', null);
end $$;

revoke all on function private.abc_verifactu_importe(numeric) from public, anon, authenticated;
revoke all on function private.abc_verifactu_fecha_hora_huso(timestamptz) from public, anon, authenticated;
revoke all on function private.abc_verifactu_cadena_alta(text, text, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function private.abc_verifactu_huella(text) from public, anon, authenticated;
revoke all on function private.abc_verifactu_registrar_alta() from public, anon, authenticated;
revoke all on function private.abc_verifactu_guard() from public, anon, authenticated;
revoke all on function private.abc_verifactu_verificar_cadena(text, uuid) from public, anon, authenticated;

-- ===== 20261219120000_abc_verifactu_f3_cola_envio_qa.sql =====
-- D6 · VERI*FACTU propio · fase 3: cola de envío al entorno de pruebas de la AEAT (QA).
--
-- Cada registro VERI*FACTU ENCADENADO entra en la cola como PENDIENTE. El trabajador de servidor
-- (supabase/functions/verifactu-worker-qa) reclama lotes por obligado, los envía a la AEAT y anota el
-- resultado. Aquí se decide, de forma autoritativa:
--   * el orden: por secuencia de la cadena, como máximo 1000 registros por envío y un solo obligado;
--   * el control de flujo: no se envía antes del TiempoEsperaEnvio que devolvió la AEAT, salvo que haya
--     ya 1000 registros pendientes;
--   * un solo envío en curso por obligado; un envío sin respuesta durante más de 5 minutos queda
--     DESCONOCIDO y sus registros se reintentan (si la AEAT ya los tenía, responde «duplicado» y se dan
--     por aceptados);
--   * un rechazo del envío completo (error SOAP, certificado, HTTP 4xx) no marca los registros como
--     rechazados, porque la AEAT no los ha registrado: vuelven a PENDIENTE y el obligado queda DETENIDO
--     hasta que una persona lo revise (abc_verifactu_qa_reanudar).
--
-- Las funciones públicas solo las puede ejecutar service_role (el trabajador); nadie más.
-- No envía nada por sí misma, no guarda certificados ni secretos. Idempotente.

do $$
begin
  if to_regclass('public.abc_verifactu_registros') is null then
    raise exception 'ABC_VERIFACTU_F3_PREFLIGHT_FALLO:falta_fase_2';
  end if;
  if to_regprocedure('private.abc_tiene_capacidad(text,text,text)') is null
     or to_regprocedure('private.abc_c05_entidad_para_local(text,text)') is null then
    raise exception 'ABC_VERIFACTU_F3_PREFLIGHT_FALLO:faltan_funciones_de_permisos';
  end if;
end $$;

-- Tablas -----------------------------------------------------------------------------------------

create table if not exists public.abc_verifactu_envios (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null,
  entidad_fiscal_id uuid not null,
  entorno text not null default 'PRUEBAS',
  estado text not null default 'EN_CURSO',
  registros integer not null,
  outcome text,
  estado_envio_aeat text,
  csv text,
  tiempo_espera_segundos integer,
  http_status integer,
  error_resumen text,
  created_at timestamptz not null default now(),
  respondido_at timestamptz,
  constraint abc_verifactu_envios_entorno_ck check (entorno = 'PRUEBAS'),
  constraint abc_verifactu_envios_estado_ck check (estado in ('EN_CURSO', 'RESPONDIDO', 'SIN_RESPUESTA')),
  constraint abc_verifactu_envios_outcome_ck check (
    outcome is null or outcome in ('ACCEPTED', 'ACCEPTED_WITH_ERRORS', 'REJECTED', 'UNKNOWN', 'RETRYABLE')),
  constraint abc_verifactu_envios_registros_ck check (registros between 1 and 1000),
  constraint abc_verifactu_envios_espera_ck check (tiempo_espera_segundos is null or tiempo_espera_segundos between 0 and 86400),
  constraint abc_verifactu_envios_cierre_ck check ((estado = 'EN_CURSO') = (respondido_at is null))
);

create table if not exists public.abc_verifactu_envio_estado (
  registro_verifactu_id uuid primary key references public.abc_verifactu_registros(id) on delete restrict,
  empresa_id text not null,
  entidad_fiscal_id uuid not null,
  secuencia bigint not null,
  num_serie_factura text not null,
  estado text not null default 'PENDIENTE',
  intentos integer not null default 0,
  ultimo_envio_id uuid references public.abc_verifactu_envios(id) on delete restrict,
  codigo_error text,
  descripcion_error text,
  csv text,
  updated_at timestamptz not null default now(),
  constraint abc_verifactu_envio_estado_ck check (
    estado in ('PENDIENTE', 'EN_ENVIO', 'ACEPTADO', 'ACEPTADO_CON_ERRORES', 'RECHAZADO', 'DESCONOCIDO')),
  constraint abc_verifactu_envio_estado_envio_ck check (estado <> 'EN_ENVIO' or ultimo_envio_id is not null),
  constraint abc_verifactu_envio_estado_secuencia_uq unique (empresa_id, entidad_fiscal_id, secuencia)
);

create index if not exists abc_verifactu_envio_estado_cola_idx
  on public.abc_verifactu_envio_estado(empresa_id, entidad_fiscal_id, secuencia)
  where estado in ('PENDIENTE', 'DESCONOCIDO', 'EN_ENVIO');

create table if not exists public.abc_verifactu_flujo (
  empresa_id text not null,
  entidad_fiscal_id uuid not null,
  no_antes_de timestamptz,
  envio_en_curso uuid references public.abc_verifactu_envios(id) on delete restrict,
  detenido_motivo text,
  detenido_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (empresa_id, entidad_fiscal_id)
);

alter table public.abc_verifactu_envios enable row level security;
alter table public.abc_verifactu_envio_estado enable row level security;
alter table public.abc_verifactu_flujo enable row level security;
revoke all on table public.abc_verifactu_envios from public, anon, authenticated;
revoke all on table public.abc_verifactu_envio_estado from public, anon, authenticated;
revoke all on table public.abc_verifactu_flujo from public, anon, authenticated;

-- Entrada en la cola ----------------------------------------------------------------------------

create or replace function private.abc_verifactu_encolar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.estado = 'ENCADENADO' then
    insert into public.abc_verifactu_envio_estado(
      registro_verifactu_id, empresa_id, entidad_fiscal_id, secuencia, num_serie_factura
    ) values (new.id, new.empresa_id, new.entidad_fiscal_id, new.secuencia, new.num_serie_factura)
    on conflict (registro_verifactu_id) do nothing;
  end if;
  return null;
end $$;

drop trigger if exists abc_verifactu_encolar on public.abc_verifactu_registros;
create trigger abc_verifactu_encolar
after insert on public.abc_verifactu_registros
for each row execute function private.abc_verifactu_encolar();

-- Registros encadenados anteriores a esta migración (en QA había 0 al escribirla).
insert into public.abc_verifactu_envio_estado(registro_verifactu_id, empresa_id, entidad_fiscal_id, secuencia, num_serie_factura)
select r.id, r.empresa_id, r.entidad_fiscal_id, r.secuencia, r.num_serie_factura
  from public.abc_verifactu_registros r
 where r.estado = 'ENCADENADO'
on conflict (registro_verifactu_id) do nothing;

-- Reclamar un lote ------------------------------------------------------------------------------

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
declare
  v_flujo public.abc_verifactu_flujo%rowtype;
  v_envio uuid;
  v_pendientes integer;
  v_n integer;
  v_registros jsonb;
  v_ahora timestamptz := pg_catalog.clock_timestamp();
begin
  if p_empresa_id is null or p_entidad_fiscal_id is null or p_limite is null or p_limite < 1 or p_limite > 1000 then
    raise exception 'verifactu_parametros_invalidos';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('verifactu-envio:' || p_empresa_id || ':' || p_entidad_fiscal_id::text, 0));

  insert into public.abc_verifactu_flujo(empresa_id, entidad_fiscal_id)
  values (p_empresa_id, p_entidad_fiscal_id)
  on conflict do nothing;
  select * into v_flujo from public.abc_verifactu_flujo f
   where f.empresa_id = p_empresa_id and f.entidad_fiscal_id = p_entidad_fiscal_id
   for update;

  if v_flujo.detenido_motivo is not null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'DETENIDO', 'detalle', v_flujo.detenido_motivo);
  end if;

  if v_flujo.envio_en_curso is not null then
    if (select e.created_at from public.abc_verifactu_envios e where e.id = v_flujo.envio_en_curso) > v_ahora - interval '5 minutes' then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENVIO_EN_CURSO', 'envio_id', v_flujo.envio_en_curso);
    end if;
    -- Envío abandonado: no se sabe si la AEAT lo recibió.
    update public.abc_verifactu_envios
       set estado = 'SIN_RESPUESTA', outcome = 'UNKNOWN', respondido_at = v_ahora,
           error_resumen = 'Sin respuesta del trabajador en 5 minutos'
     where id = v_flujo.envio_en_curso and estado = 'EN_CURSO';
    update public.abc_verifactu_envio_estado
       set estado = 'DESCONOCIDO', updated_at = v_ahora
     where ultimo_envio_id = v_flujo.envio_en_curso and estado = 'EN_ENVIO';
    update public.abc_verifactu_flujo set envio_en_curso = null, updated_at = v_ahora
     where empresa_id = p_empresa_id and entidad_fiscal_id = p_entidad_fiscal_id;
  end if;

  select count(*) into v_pendientes from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
     and s.estado in ('PENDIENTE', 'DESCONOCIDO');
  if v_pendientes = 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PENDIENTES');
  end if;
  if v_flujo.no_antes_de is not null and v_ahora < v_flujo.no_antes_de and v_pendientes < 1000 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ESPERA', 'no_antes_de', v_flujo.no_antes_de,
                                         'pendientes', v_pendientes);
  end if;

  v_n := least(v_pendientes, p_limite);
  insert into public.abc_verifactu_envios(empresa_id, entidad_fiscal_id, registros)
  values (p_empresa_id, p_entidad_fiscal_id, v_n)
  returning id into v_envio;

  with elegidos as (
    select s.registro_verifactu_id
      from public.abc_verifactu_envio_estado s
     where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
       and s.estado in ('PENDIENTE', 'DESCONOCIDO')
     order by s.secuencia
     limit v_n
     for update
  )
  update public.abc_verifactu_envio_estado s
     set estado = 'EN_ENVIO', ultimo_envio_id = v_envio, intentos = s.intentos + 1, updated_at = v_ahora
    from elegidos
   where s.registro_verifactu_id = elegidos.registro_verifactu_id;

  update public.abc_verifactu_flujo set envio_en_curso = v_envio, updated_at = v_ahora
   where empresa_id = p_empresa_id and entidad_fiscal_id = p_entidad_fiscal_id;

  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'registro_verifactu_id', r.id,
           'secuencia', r.secuencia,
           'id_emisor', r.id_emisor,
           'nombre_razon_emisor', r.nombre_razon_emisor,
           'num_serie_factura', r.num_serie_factura,
           'fecha_expedicion', r.fecha_expedicion,
           'tipo_factura', r.tipo_factura,
           'cuota_total', r.cuota_total,
           'importe_total', r.importe_total,
           'desglose', r.desglose,
           'huella_anterior', r.huella_anterior,
           'anterior', r.anterior,
           'fecha_hora_huso_gen', r.fecha_hora_huso_gen,
           'huella', r.huella) order by r.secuencia)
    into v_registros
    from public.abc_verifactu_envio_estado s
    join public.abc_verifactu_registros r on r.id = s.registro_verifactu_id
   where s.ultimo_envio_id = v_envio and s.estado = 'EN_ENVIO';

  return pg_catalog.jsonb_build_object('ok', true, 'envio_id', v_envio, 'entorno', 'PRUEBAS', 'registros', v_registros);
end $$;

-- Anotar el resultado ---------------------------------------------------------------------------
--
-- p_resultado (lo prepara el trabajador con fiscal/verifactu/respuesta.mjs):
--   { "outcome": ACCEPTED | ACCEPTED_WITH_ERRORS | REJECTED | UNKNOWN | RETRYABLE,
--     "nivel": "LINEAS" (respuesta con líneas) | "ENVIO" (fallo del envío completo),
--     "estadoEnvio", "csv", "tiempoEsperaSegundos", "httpStatus", "error",
--     "lineas": [{ "numSerieFactura", "outcome", "codigoError", "descripcionError" }] }

create or replace function public.abc_verifactu_qa_registrar_resultado(p_envio_id uuid, p_resultado jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_envio public.abc_verifactu_envios%rowtype;
  v_outcome text := p_resultado->>'outcome';
  v_nivel text := coalesce(p_resultado->>'nivel', 'ENVIO');
  v_espera integer;
  v_ahora timestamptz := pg_catalog.clock_timestamp();
  v_resumen jsonb;
begin
  if p_envio_id is null or p_resultado is null
     or v_outcome is null or v_outcome not in ('ACCEPTED', 'ACCEPTED_WITH_ERRORS', 'REJECTED', 'UNKNOWN', 'RETRYABLE')
     or v_nivel not in ('LINEAS', 'ENVIO') then
    raise exception 'verifactu_resultado_invalido';
  end if;
  -- Mismo orden de bloqueos que reclamar_lote (primero el del obligado, después las filas) para no
  -- bloquearse mutuamente si un reclamo da por abandonado este mismo envío.
  select * into v_envio from public.abc_verifactu_envios e where e.id = p_envio_id;
  if not found then raise exception 'verifactu_envio_no_encontrado'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('verifactu-envio:' || v_envio.empresa_id || ':' || v_envio.entidad_fiscal_id::text, 0));
  select * into v_envio from public.abc_verifactu_envios e where e.id = p_envio_id for update;
  if v_envio.estado <> 'EN_CURSO' then
    return pg_catalog.jsonb_build_object('ok', true, 'replayed', true, 'estado', v_envio.estado);
  end if;

  v_espera := case when coalesce(p_resultado->>'tiempoEsperaSegundos', '') ~ '^[0-9]{1,5}$'
                   then least((p_resultado->>'tiempoEsperaSegundos')::integer, 86400) end;

  if v_nivel = 'LINEAS' then
    with lineas as (
      select l->>'numSerieFactura' as num, l->>'outcome' as outcome,
             pg_catalog.left(l->>'codigoError', 20) as codigo, pg_catalog.left(l->>'descripcionError', 500) as descripcion
        from pg_catalog.jsonb_array_elements(coalesce(p_resultado->'lineas', '[]'::jsonb)) l
    ), unicas as (
      select num, max(outcome) as outcome, max(codigo) as codigo, max(descripcion) as descripcion, count(*) as n
        from lineas group by num
    )
    update public.abc_verifactu_envio_estado s
       set estado = case
             when u.n is distinct from 1 then 'DESCONOCIDO'
             when u.outcome = 'ACCEPTED' then 'ACEPTADO'
             when u.outcome = 'ACCEPTED_WITH_ERRORS' then 'ACEPTADO_CON_ERRORES'
             when u.outcome = 'REJECTED' then 'RECHAZADO'
             else 'DESCONOCIDO' end,
           codigo_error = u.codigo,
           descripcion_error = u.descripcion,
           csv = case when u.outcome in ('ACCEPTED', 'ACCEPTED_WITH_ERRORS') then pg_catalog.left(p_resultado->>'csv', 100) end,
           updated_at = v_ahora
      from public.abc_verifactu_envio_estado s2
      left join unicas u on u.num = s2.num_serie_factura
     where s.registro_verifactu_id = s2.registro_verifactu_id
       and s.ultimo_envio_id = p_envio_id and s.estado = 'EN_ENVIO';
  else
    -- El envío completo no llegó a registrarse (RETRYABLE / REJECTED) o no se sabe (UNKNOWN).
    update public.abc_verifactu_envio_estado s
       set estado = case when v_outcome = 'UNKNOWN' then 'DESCONOCIDO' else 'PENDIENTE' end,
           codigo_error = null, descripcion_error = null, updated_at = v_ahora
     where s.ultimo_envio_id = p_envio_id and s.estado = 'EN_ENVIO';
  end if;

  update public.abc_verifactu_envios
     set estado = 'RESPONDIDO', outcome = v_outcome,
         estado_envio_aeat = pg_catalog.left(p_resultado->>'estadoEnvio', 40),
         csv = pg_catalog.left(p_resultado->>'csv', 100),
         tiempo_espera_segundos = v_espera,
         http_status = case when coalesce(p_resultado->>'httpStatus', '') ~ '^[0-9]{3}$' then (p_resultado->>'httpStatus')::integer end,
         error_resumen = pg_catalog.left(p_resultado->>'error', 500),
         respondido_at = v_ahora
   where id = p_envio_id;

  update public.abc_verifactu_flujo
     set envio_en_curso = null,
         -- Sin dato de la AEAT se esperan 60 s, que es el valor por defecto del control de flujo.
         no_antes_de = v_ahora + pg_catalog.make_interval(secs => coalesce(v_espera, 60)),
         detenido_motivo = case when v_nivel = 'ENVIO' and v_outcome = 'REJECTED'
                                then coalesce(pg_catalog.left(p_resultado->>'error', 500), 'Envío rechazado por la AEAT')
                                else detenido_motivo end,
         detenido_at = case when v_nivel = 'ENVIO' and v_outcome = 'REJECTED' then v_ahora else detenido_at end,
         updated_at = v_ahora
   where empresa_id = v_envio.empresa_id and entidad_fiscal_id = v_envio.entidad_fiscal_id
     and envio_en_curso = p_envio_id;

  select pg_catalog.jsonb_object_agg(x.estado, x.n) into v_resumen
    from (select s.estado, count(*) as n from public.abc_verifactu_envio_estado s
           where s.ultimo_envio_id = p_envio_id group by s.estado) x;
  return pg_catalog.jsonb_build_object('ok', true, 'replayed', false, 'envio_id', p_envio_id, 'outcome', v_outcome,
                                       'registros', coalesce(v_resumen, '{}'::jsonb));
end $$;

-- Reanudar un obligado detenido (decisión humana, tras revisar el motivo) ------------------------

create or replace function public.abc_verifactu_qa_reanudar(p_empresa_id text, p_entidad_fiscal_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.abc_verifactu_flujo f
     set detenido_motivo = null, detenido_at = null, updated_at = pg_catalog.clock_timestamp()
   where f.empresa_id = p_empresa_id and f.entidad_fiscal_id = p_entidad_fiscal_id
     and f.detenido_motivo is not null;
  return pg_catalog.jsonb_build_object('ok', true, 'reanudado', found);
end $$;

-- Quién puede pedir un envío ---------------------------------------------------------------------
--
-- La función de servidor la llama con la sesión de la persona: debe tener la capacidad
-- ABC_EMISOR_CAMBIAR en ese local. El obligado lo decide el servidor (entidad fiscal del local),
-- nunca el navegador.

create or replace function public.abc_verifactu_qa_autorizar_envio(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entidad uuid;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR') then
    raise exception 'verifactu_envio_no_autorizado';
  end if;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id, p_local_id);
  if v_entidad is null then raise exception 'verifactu_sin_entidad_fiscal'; end if;
  return pg_catalog.jsonb_build_object('ok', true, 'empresa_id', p_empresa_id, 'entidad_fiscal_id', v_entidad);
end $$;

revoke all on function public.abc_verifactu_qa_autorizar_envio(text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_autorizar_envio(text, text) to authenticated;

revoke all on function private.abc_verifactu_encolar() from public, anon, authenticated;
revoke all on function public.abc_verifactu_qa_reclamar_lote(text, uuid, integer) from public, anon, authenticated;
revoke all on function public.abc_verifactu_qa_registrar_resultado(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.abc_verifactu_qa_reanudar(text, uuid) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_reclamar_lote(text, uuid, integer) to service_role;
grant execute on function public.abc_verifactu_qa_registrar_resultado(uuid, jsonb) to service_role;
grant execute on function public.abc_verifactu_qa_reanudar(text, uuid) to service_role;

-- ===== 20261219130000_abc_verifactu_f3b_fabricante_reenvio_qa.sql =====
-- D6 · VERI*FACTU propio · fase 3b: fabricante de pruebas y reenvío de rechazados (QA).
--
-- Primer envío real al entorno de pruebas de la AEAT (18/12/2026): el certificado funcionó y la AEAT
-- rechazó el registro con el código 4109 porque el NIF del fabricante del programa era un marcador.
--
--   * private.abc_verifactu_fabricante_qa guarda el NIF y el nombre del fabricante que se usan en
--     PRUEBAS. La fila se escribe en QA, nunca en el repositorio. abc_verifactu_qa_reclamar_lote la
--     devuelve en `sistema_informatico`; el trabajador la pone en el bloque SistemaInformatico (que no
--     forma parte de la huella).
--   * public.abc_verifactu_qa_reintentar_rechazados devuelve a PENDIENTE los registros RECHAZADOS de un
--     obligado, una vez corregido el motivo. La AEAT no registra un registro rechazado, así que se
--     vuelve a enviar como alta. Es una decisión humana: solo service_role.
--
-- No envía nada, no guarda certificados ni secretos. Idempotente.

do $$
begin
  if to_regclass('public.abc_verifactu_envio_estado') is null
     or to_regprocedure('public.abc_verifactu_qa_reclamar_lote(text,uuid,integer)') is null then
    raise exception 'ABC_VERIFACTU_F3B_PREFLIGHT_FALLO:falta_fase_3';
  end if;
end $$;

create table if not exists private.abc_verifactu_fabricante_qa (
  entorno text primary key default 'PRUEBAS',
  nif text not null,
  nombre_razon text not null,
  updated_at timestamptz not null default now(),
  constraint abc_verifactu_fabricante_qa_entorno_ck check (entorno = 'PRUEBAS'),
  constraint abc_verifactu_fabricante_qa_nif_ck check (nif ~ '^[A-Z0-9]{9}$'),
  constraint abc_verifactu_fabricante_qa_nombre_ck check (pg_catalog.length(pg_catalog.btrim(nombre_razon)) between 1 and 120)
);
alter table private.abc_verifactu_fabricante_qa enable row level security;
revoke all on table private.abc_verifactu_fabricante_qa from public, anon, authenticated;

-- Reclamar un lote: igual que en la fase 3, y además devuelve el fabricante de pruebas -------------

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
declare
  v_flujo public.abc_verifactu_flujo%rowtype;
  v_envio uuid;
  v_pendientes integer;
  v_n integer;
  v_registros jsonb;
  v_ahora timestamptz := pg_catalog.clock_timestamp();
  v_fabricante jsonb;
begin
  if p_empresa_id is null or p_entidad_fiscal_id is null or p_limite is null or p_limite < 1 or p_limite > 1000 then
    raise exception 'verifactu_parametros_invalidos';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('verifactu-envio:' || p_empresa_id || ':' || p_entidad_fiscal_id::text, 0));

  insert into public.abc_verifactu_flujo(empresa_id, entidad_fiscal_id)
  values (p_empresa_id, p_entidad_fiscal_id)
  on conflict do nothing;
  select * into v_flujo from public.abc_verifactu_flujo f
   where f.empresa_id = p_empresa_id and f.entidad_fiscal_id = p_entidad_fiscal_id
   for update;

  if v_flujo.detenido_motivo is not null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'DETENIDO', 'detalle', v_flujo.detenido_motivo);
  end if;

  if v_flujo.envio_en_curso is not null then
    if (select e.created_at from public.abc_verifactu_envios e where e.id = v_flujo.envio_en_curso) > v_ahora - interval '5 minutes' then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENVIO_EN_CURSO', 'envio_id', v_flujo.envio_en_curso);
    end if;
    -- Envío abandonado: no se sabe si la AEAT lo recibió.
    update public.abc_verifactu_envios
       set estado = 'SIN_RESPUESTA', outcome = 'UNKNOWN', respondido_at = v_ahora,
           error_resumen = 'Sin respuesta del trabajador en 5 minutos'
     where id = v_flujo.envio_en_curso and estado = 'EN_CURSO';
    update public.abc_verifactu_envio_estado
       set estado = 'DESCONOCIDO', updated_at = v_ahora
     where ultimo_envio_id = v_flujo.envio_en_curso and estado = 'EN_ENVIO';
    update public.abc_verifactu_flujo set envio_en_curso = null, updated_at = v_ahora
     where empresa_id = p_empresa_id and entidad_fiscal_id = p_entidad_fiscal_id;
  end if;

  select count(*) into v_pendientes from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
     and s.estado in ('PENDIENTE', 'DESCONOCIDO');
  if v_pendientes = 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PENDIENTES');
  end if;
  if v_flujo.no_antes_de is not null and v_ahora < v_flujo.no_antes_de and v_pendientes < 1000 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ESPERA', 'no_antes_de', v_flujo.no_antes_de,
                                         'pendientes', v_pendientes);
  end if;

  v_n := least(v_pendientes, p_limite);
  insert into public.abc_verifactu_envios(empresa_id, entidad_fiscal_id, registros)
  values (p_empresa_id, p_entidad_fiscal_id, v_n)
  returning id into v_envio;

  with elegidos as (
    select s.registro_verifactu_id
      from public.abc_verifactu_envio_estado s
     where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
       and s.estado in ('PENDIENTE', 'DESCONOCIDO')
     order by s.secuencia
     limit v_n
     for update
  )
  update public.abc_verifactu_envio_estado s
     set estado = 'EN_ENVIO', ultimo_envio_id = v_envio, intentos = s.intentos + 1, updated_at = v_ahora
    from elegidos
   where s.registro_verifactu_id = elegidos.registro_verifactu_id;

  update public.abc_verifactu_flujo set envio_en_curso = v_envio, updated_at = v_ahora
   where empresa_id = p_empresa_id and entidad_fiscal_id = p_entidad_fiscal_id;

  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'registro_verifactu_id', r.id,
           'secuencia', r.secuencia,
           'id_emisor', r.id_emisor,
           'nombre_razon_emisor', r.nombre_razon_emisor,
           'num_serie_factura', r.num_serie_factura,
           'fecha_expedicion', r.fecha_expedicion,
           'tipo_factura', r.tipo_factura,
           'cuota_total', r.cuota_total,
           'importe_total', r.importe_total,
           'desglose', r.desglose,
           'huella_anterior', r.huella_anterior,
           'anterior', r.anterior,
           'fecha_hora_huso_gen', r.fecha_hora_huso_gen,
           'huella', r.huella) order by r.secuencia)
    into v_registros
    from public.abc_verifactu_envio_estado s
    join public.abc_verifactu_registros r on r.id = s.registro_verifactu_id
   where s.ultimo_envio_id = v_envio and s.estado = 'EN_ENVIO';

  select pg_catalog.jsonb_build_object('nif', f.nif, 'nombre_razon', f.nombre_razon)
    into v_fabricante
    from private.abc_verifactu_fabricante_qa f
   where f.entorno = 'PRUEBAS';

  return pg_catalog.jsonb_build_object('ok', true, 'envio_id', v_envio, 'entorno', 'PRUEBAS', 'registros', v_registros,
                                       'sistema_informatico', v_fabricante);
end $$;

-- Reenviar los rechazados de un obligado (decisión humana, tras corregir el motivo) ---------------

create or replace function public.abc_verifactu_qa_reintentar_rechazados(p_empresa_id text, p_entidad_fiscal_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if p_empresa_id is null or p_entidad_fiscal_id is null then
    raise exception 'verifactu_parametros_invalidos';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('verifactu-envio:' || p_empresa_id || ':' || p_entidad_fiscal_id::text, 0));
  update public.abc_verifactu_envio_estado s
     set estado = 'PENDIENTE', codigo_error = null, descripcion_error = null, csv = null,
         updated_at = pg_catalog.clock_timestamp()
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
     and s.estado = 'RECHAZADO';
  get diagnostics v_n = row_count;
  return pg_catalog.jsonb_build_object('ok', true, 'reintentados', v_n);
end $$;

revoke all on function public.abc_verifactu_qa_reclamar_lote(text, uuid, integer) from public, anon, authenticated;
revoke all on function public.abc_verifactu_qa_reintentar_rechazados(text, uuid) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_reclamar_lote(text, uuid, integer) to service_role;
grant execute on function public.abc_verifactu_qa_reintentar_rechazados(text, uuid) to service_role;

-- ===== 20261219140000_abc_verifactu_f3c_panel_qa.sql =====
-- D6 · VERI*FACTU propio · fase 3c: lectura para el panel «VERI*FACTU (pruebas)» (QA).
--
-- public.abc_verifactu_qa_estado_local(empresa, local) devuelve, para la entidad fiscal activa del
-- local, los últimos registros VERI*FACTU con su estado en la cola, los últimos envíos y el control
-- de flujo (próximo envío permitido, detención). Solo lectura.
--
--   * Mismo permiso que el envío: sesión y capacidad ABC_EMISOR_CAMBIAR en el local. Sin permiso
--     devuelve { ok: false, motivo: 'SIN_PERMISO' } y ningún dato.
--   * El NIF del obligado sale enmascarado (solo los 3 últimos caracteres). No devuelve la huella
--     completa, la cadena, el desglose ni el fabricante.
--
-- No envía nada, no guarda certificados ni secretos. Idempotente.

do $$
begin
  if to_regclass('public.abc_verifactu_envio_estado') is null
     or to_regprocedure('private.abc_tiene_capacidad(text,text,text)') is null
     or to_regprocedure('private.abc_c05_entidad_para_local(text,text)') is null then
    raise exception 'ABC_VERIFACTU_F3C_PREFLIGHT_FALLO:falta_fase_3';
  end if;
end $$;

create or replace function public.abc_verifactu_qa_estado_local(p_empresa_id text, p_local_id text, p_limite integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entidad uuid;
  v_limite integer := least(greatest(coalesce(p_limite, 20), 1), 100);
  v_emisor jsonb;
  v_flujo jsonb;
  v_registros jsonb;
  v_envios jsonb;
  v_resumen jsonb;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR') then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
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
           'simulada', e.simulada)
    into v_emisor
    from public.entidades_fiscales e
   where e.id = v_entidad;

  select pg_catalog.jsonb_build_object(
           'no_antes_de', f.no_antes_de,
           'envio_en_curso', f.envio_en_curso is not null,
           'detenido_motivo', f.detenido_motivo,
           'detenido_at', f.detenido_at)
    into v_flujo
    from public.abc_verifactu_flujo f
   where f.empresa_id = p_empresa_id and f.entidad_fiscal_id = v_entidad;

  select coalesce(pg_catalog.jsonb_agg(x.fila order by x.creado desc), '[]'::jsonb)
    into v_registros
    from (
      select r.created_at as creado,
             pg_catalog.jsonb_build_object(
               'id', r.id,
               'local_id', r.local_id,
               'secuencia', r.secuencia,
               'num_serie_factura', r.num_serie_factura,
               'fecha_expedicion', r.fecha_expedicion,
               'tipo_factura', r.tipo_factura,
               'importe_total', r.importe_total,
               'cuota_total', r.cuota_total,
               'huella_inicio', pg_catalog.left(r.huella, 16),
               'registro_estado', r.estado,
               'motivo_bloqueo', r.motivo_bloqueo,
               'creado_at', r.created_at,
               'estado', s.estado,
               'intentos', s.intentos,
               'csv', s.csv,
               'codigo_error', s.codigo_error,
               'descripcion_error', s.descripcion_error,
               'actualizado_at', s.updated_at) as fila
        from public.abc_verifactu_registros r
        left join public.abc_verifactu_envio_estado s on s.registro_verifactu_id = r.id
       where r.empresa_id = p_empresa_id and r.entidad_fiscal_id = v_entidad
       order by r.created_at desc
       limit v_limite
    ) x;

  select coalesce(pg_catalog.jsonb_agg(x.fila order by x.creado desc), '[]'::jsonb)
    into v_envios
    from (
      select e.created_at as creado,
             pg_catalog.jsonb_build_object(
               'id', e.id,
               'estado', e.estado,
               'outcome', e.outcome,
               'estado_envio_aeat', e.estado_envio_aeat,
               'csv', e.csv,
               'registros', e.registros,
               'tiempo_espera_segundos', e.tiempo_espera_segundos,
               'http_status', e.http_status,
               'error_resumen', e.error_resumen,
               'creado_at', e.created_at,
               'respondido_at', e.respondido_at) as fila
        from public.abc_verifactu_envios e
       where e.empresa_id = p_empresa_id and e.entidad_fiscal_id = v_entidad
       order by e.created_at desc
       limit 5
    ) x;

  select pg_catalog.jsonb_build_object(
           'pendientes', count(*) filter (where s.estado in ('PENDIENTE', 'DESCONOCIDO', 'EN_ENVIO')),
           'aceptados', count(*) filter (where s.estado in ('ACEPTADO', 'ACEPTADO_CON_ERRORES')),
           'rechazados', count(*) filter (where s.estado = 'RECHAZADO'))
    into v_resumen
    from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = v_entidad;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'entorno', 'PRUEBAS',
    'ahora', pg_catalog.clock_timestamp(),
    'emisor', v_emisor,
    'flujo', v_flujo,
    'resumen', v_resumen,
    'registros', v_registros,
    'envios', v_envios);
end $$;

revoke all on function public.abc_verifactu_qa_estado_local(text, text, integer) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_estado_local(text, text, integer) to authenticated;

-- ===== 20261219150000_abc_verifactu_f4_envio_automatico_qa.sql =====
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
-- producción: sin token del envío automático de pruebas.

-- Utilidades internas ----------------------------------------------------------------------------

create or replace function private.abc_verifactu_qa_url_trabajador()
returns text
language sql
immutable
set search_path = ''
as $$ select null::text $$; -- producción: no hay trabajador de pruebas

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

-- producción: sin barrido de pruebas.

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

-- ===== 20261219160000_abc_verifactu_f5_subsanacion_anulacion_qa.sql =====
-- D6 · VERI*FACTU propio · fase 5: subsanación y anulación de registros (QA).
--
-- Fuente: AEAT, «Validaciones y errores» v1.2.2, §3.1.3.2, §4.3.1 y anexo 6 (operativas de alta y
-- anulación admisibles).
--
-- Cada subsanación o anulación es un registro NUEVO de la cadena del obligado: su propia huella, su
-- propia fecha y hora de generación y el encadenamiento con el último registro. Nunca se modifica un
-- registro anterior (siguen siendo inmutables).
--
--   * Subsanación: un alta con la misma factura, Subsanacion S y los mismos importes. Solo corrige
--     datos que no exigen una factura rectificativa; los importes no se pueden cambiar aquí.
--   * Anulación: un RegistroAnulacion de la factura.
--   * Las marcas (RechazoPrevio, SinRegistroPrevio) las decide el servidor según lo que la AEAT tiene
--     de esa factura (private.abc_verifactu_qa_operativa), nunca el navegador.
--   * Solo se puede corregir o anular el último registro de una factura, y solo cuando la AEAT ya ha
--     respondido a todos los registros de esa factura.
--   * Un envío no lleva dos registros de la misma factura: la AEAT responde por factura.
--   * El reenvío tal cual de la fase 3b solo afecta a rechazados que siguen siendo el último registro
--     de su factura.
--
-- Mismo permiso que el resto del panel: sesión y capacidad ABC_EMISOR_CAMBIAR en el local.
-- No envía nada por sí misma (el envío automático de la fase 4, si está activado, avisa al
-- trabajador). No guarda certificados ni secretos. Idempotente.

do $$
begin
  if to_regclass('public.abc_verifactu_registros') is null
     or to_regclass('public.abc_verifactu_envio_estado') is null
     or to_regprocedure('public.abc_verifactu_qa_reclamar_lote(text,uuid,integer)') is null
     or to_regprocedure('public.abc_verifactu_qa_reintentar_rechazados(text,uuid)') is null
     or to_regprocedure('public.abc_verifactu_qa_estado_local(text,text,integer)') is null
     or to_regprocedure('private.abc_verifactu_fecha_hora_huso(timestamp with time zone)') is null
     or to_regprocedure('private.abc_tiene_capacidad(text,text,text)') is null
     or to_regprocedure('private.abc_c05_entidad_para_local(text,text)') is null then
    raise exception 'ABC_VERIFACTU_F5_PREFLIGHT_FALLO:faltan_fases_2_a_3c';
  end if;
end $$;

-- Registros de seguimiento ----------------------------------------------------------------------

alter table public.abc_verifactu_registros alter column registro_id drop not null;
alter table public.abc_verifactu_registros add column if not exists subsanacion text;
alter table public.abc_verifactu_registros add column if not exists rechazo_previo text;
alter table public.abc_verifactu_registros add column if not exists sin_registro_previo text;
alter table public.abc_verifactu_registros add column if not exists registro_corregido_id uuid
  references public.abc_verifactu_registros(id) on delete restrict;
alter table public.abc_verifactu_registros add column if not exists motivo_usuario text;
alter table public.abc_verifactu_registros add column if not exists solicitado_por uuid;

alter table public.abc_verifactu_registros drop constraint if exists abc_verifactu_tipo_registro_ck;
alter table public.abc_verifactu_registros add constraint abc_verifactu_tipo_registro_ck
  check (tipo_registro in ('ALTA', 'ANULACION'));

alter table public.abc_verifactu_registros drop constraint if exists abc_verifactu_encadenado_completo_ck;
alter table public.abc_verifactu_registros add constraint abc_verifactu_encadenado_completo_ck check (
  estado <> 'ENCADENADO' or (
    motivo_bloqueo is null and secuencia >= 1 and id_emisor ~ '^[A-Z0-9]{9}$'
    and nombre_razon_emisor is not null and num_serie_factura is not null and fecha_expedicion is not null
    and fecha_hora_huso_gen is not null and cadena is not null and huella is not null
    and (secuencia = 1) = (huella_anterior is null)
    and (
      (tipo_registro = 'ALTA' and tipo_factura is not null and cuota_total is not null
        and importe_total is not null and desglose is not null)
      or (tipo_registro = 'ANULACION' and tipo_factura is null and cuota_total is null
        and importe_total is null and desglose is null)
    )
  )
);

-- Un registro viene de una venta (registro C07-D) o corrige/anula otro registro, nunca las dos cosas.
alter table public.abc_verifactu_registros drop constraint if exists abc_verifactu_f5_origen_ck;
alter table public.abc_verifactu_registros add constraint abc_verifactu_f5_origen_ck
  check ((registro_id is null) = (registro_corregido_id is not null));

alter table public.abc_verifactu_registros drop constraint if exists abc_verifactu_f5_seguimiento_ck;
alter table public.abc_verifactu_registros add constraint abc_verifactu_f5_seguimiento_ck check (
  registro_corregido_id is null or (
    estado = 'ENCADENADO' and solicitado_por is not null
    and pg_catalog.length(pg_catalog.btrim(coalesce(motivo_usuario, ''))) between 3 and 200
  )
);

-- Marcas admitidas por la AEAT (§3.1.3.2 y anexo 6).
alter table public.abc_verifactu_registros drop constraint if exists abc_verifactu_f5_marcas_ck;
alter table public.abc_verifactu_registros add constraint abc_verifactu_f5_marcas_ck check (
  (subsanacion is null or subsanacion = 'S')
  and (rechazo_previo is null or rechazo_previo in ('S', 'X'))
  and (sin_registro_previo is null or sin_registro_previo = 'S')
  and (
    -- Alta de una venta: sin marcas.
    (registro_corregido_id is null and tipo_registro = 'ALTA'
      and subsanacion is null and rechazo_previo is null and sin_registro_previo is null)
    -- Subsanación: Subsanacion S; RechazoPrevio vacío, S o X.
    or (registro_corregido_id is not null and tipo_registro = 'ALTA'
      and subsanacion = 'S' and sin_registro_previo is null)
    -- Anulación: RechazoPrevio vacío o S; SinRegistroPrevio vacío o S.
    or (registro_corregido_id is not null and tipo_registro = 'ANULACION'
      and subsanacion is null and (rechazo_previo is null or rechazo_previo = 'S'))
  )
);

create index if not exists abc_verifactu_registros_factura_idx
  on public.abc_verifactu_registros(empresa_id, entidad_fiscal_id, id_emisor, num_serie_factura, fecha_expedicion, secuencia)
  where estado = 'ENCADENADO';

-- Huella de la anulación ------------------------------------------------------------------------

create or replace function private.abc_verifactu_cadena_anulacion(
  p_id_emisor text, p_num_serie text, p_fecha_expedicion text, p_huella_anterior text, p_fecha_hora_huso text
)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'IDEmisorFacturaAnulada=' || btrim(p_id_emisor)
      || '&NumSerieFacturaAnulada=' || btrim(p_num_serie)
      || '&FechaExpedicionFacturaAnulada=' || btrim(p_fecha_expedicion)
      || '&Huella=' || coalesce(btrim(p_huella_anterior), '')
      || '&FechaHoraHusoGenRegistro=' || btrim(p_fecha_hora_huso)
$$;

-- Verificación de la cadena, con altas y anulaciones -----------------------------------------------

create or replace function private.abc_verifactu_verificar_cadena(p_empresa_id text, p_entidad_fiscal_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.abc_verifactu_registros%rowtype;
  v_esperada bigint := 0;
  v_huella_prev text;
  v_cadena text;
  v_n integer := 0;
begin
  for r in
    select * from public.abc_verifactu_registros x
     where x.empresa_id = p_empresa_id and x.entidad_fiscal_id = p_entidad_fiscal_id and x.estado = 'ENCADENADO'
     order by x.secuencia
  loop
    v_esperada := v_esperada + 1;
    if r.tipo_registro = 'ANULACION' then
      v_cadena := private.abc_verifactu_cadena_anulacion(
        r.id_emisor, r.num_serie_factura, r.fecha_expedicion, r.huella_anterior, r.fecha_hora_huso_gen);
    else
      v_cadena := private.abc_verifactu_cadena_alta(
        r.id_emisor, r.num_serie_factura, r.fecha_expedicion, r.tipo_factura,
        r.cuota_total, r.importe_total, r.huella_anterior, r.fecha_hora_huso_gen);
    end if;
    if r.secuencia <> v_esperada
       or r.huella_anterior is distinct from v_huella_prev
       or r.cadena <> v_cadena
       or r.huella <> private.abc_verifactu_huella(v_cadena) then
      return pg_catalog.jsonb_build_object('ok', false, 'encadenados', v_n, 'primera_rotura', r.secuencia);
    end if;
    v_huella_prev := r.huella;
    v_n := v_n + 1;
  end loop;
  return pg_catalog.jsonb_build_object('ok', true, 'encadenados', v_n, 'primera_rotura', null);
end $$;

-- Qué se puede hacer con un registro y con qué marcas ----------------------------------------------
--
-- Historia de la factura = registros ENCADENADO del mismo obligado con el mismo IDEmisorFactura,
-- NumSerieFactura y FechaExpedicionFactura. «Existe en la AEAT» = alguno fue aceptado (con o sin
-- errores). «Anulada» = el último aceptado es una anulación.
--
--   Subsanar:  no existe en la AEAT                         → RechazoPrevio X (alta por rechazo)
--              el último es una subsanación rechazada       → RechazoPrevio S
--              en otro caso                                 → sin RechazoPrevio
--   Anular:    no existe en la AEAT                         → SinRegistroPrevio S
--              el último es una anulación rechazada         → RechazoPrevio S

create or replace function private.abc_verifactu_qa_operativa(p_empresa_id text, p_entidad_fiscal_id uuid, p_registro_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.abc_verifactu_registros%rowtype;
  v_ultimo record;
  v_aceptado record;
  v_sin_respuesta boolean;
  v_existe boolean;
  v_anulada boolean;
  v_nif_actual text;
  v_motivo text;
begin
  select * into r from public.abc_verifactu_registros x
   where x.id = p_registro_id and x.empresa_id = p_empresa_id and x.entidad_fiscal_id = p_entidad_fiscal_id
     and x.estado = 'ENCADENADO';
  if not found then
    return pg_catalog.jsonb_build_object('puede_subsanar', false, 'puede_anular', false, 'motivo', 'NO_ENCONTRADO');
  end if;

  select x.id, x.tipo_registro, x.subsanacion, s.estado
    into v_ultimo
    from public.abc_verifactu_registros x
    left join public.abc_verifactu_envio_estado s on s.registro_verifactu_id = x.id
   where x.empresa_id = r.empresa_id and x.entidad_fiscal_id = r.entidad_fiscal_id and x.estado = 'ENCADENADO'
     and x.id_emisor = r.id_emisor and x.num_serie_factura = r.num_serie_factura and x.fecha_expedicion = r.fecha_expedicion
   order by x.secuencia desc
   limit 1;

  select bool_or(s.estado is null or s.estado not in ('ACEPTADO', 'ACEPTADO_CON_ERRORES', 'RECHAZADO')),
         bool_or(s.estado in ('ACEPTADO', 'ACEPTADO_CON_ERRORES'))
    into v_sin_respuesta, v_existe
    from public.abc_verifactu_registros x
    left join public.abc_verifactu_envio_estado s on s.registro_verifactu_id = x.id
   where x.empresa_id = r.empresa_id and x.entidad_fiscal_id = r.entidad_fiscal_id and x.estado = 'ENCADENADO'
     and x.id_emisor = r.id_emisor and x.num_serie_factura = r.num_serie_factura and x.fecha_expedicion = r.fecha_expedicion;

  select x.tipo_registro into v_aceptado
    from public.abc_verifactu_registros x
    join public.abc_verifactu_envio_estado s on s.registro_verifactu_id = x.id
   where x.empresa_id = r.empresa_id and x.entidad_fiscal_id = r.entidad_fiscal_id and x.estado = 'ENCADENADO'
     and x.id_emisor = r.id_emisor and x.num_serie_factura = r.num_serie_factura and x.fecha_expedicion = r.fecha_expedicion
     and s.estado in ('ACEPTADO', 'ACEPTADO_CON_ERRORES')
   order by x.secuencia desc
   limit 1;
  v_existe := coalesce(v_existe, false);
  v_anulada := coalesce(v_aceptado.tipo_registro = 'ANULACION', false);

  select pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)) into v_nif_actual
    from public.entidades_fiscales e
   where e.id = r.entidad_fiscal_id and e.empresa_id = r.empresa_id;

  v_motivo := case
    when v_ultimo.id <> r.id then 'HAY_UN_REGISTRO_POSTERIOR'
    when v_sin_respuesta then 'ESPERANDO_RESPUESTA'
    when v_nif_actual is distinct from r.id_emisor then 'NIF_CAMBIADO'
    when v_anulada then 'ANULADA'
  end;

  return pg_catalog.jsonb_build_object(
    'puede_subsanar', v_motivo is null,
    'puede_anular', v_motivo is null,
    'motivo', v_motivo,
    'existe_en_aeat', v_existe,
    'anulada', v_anulada,
    'subsanar', pg_catalog.jsonb_build_object(
      'rechazo_previo', case
        when not v_existe then 'X'
        when v_ultimo.tipo_registro = 'ALTA' and v_ultimo.subsanacion = 'S' and v_ultimo.estado = 'RECHAZADO' then 'S'
      end),
    'anular', pg_catalog.jsonb_build_object(
      'sin_registro_previo', case when not v_existe then 'S' end,
      'rechazo_previo', case when v_ultimo.tipo_registro = 'ANULACION' and v_ultimo.estado = 'RECHAZADO' then 'S' end));
end $$;

-- Crear la subsanación o la anulación ------------------------------------------------------------

create or replace function private.abc_verifactu_qa_crear_seguimiento(
  p_empresa_id text, p_local_id text, p_registro_id uuid, p_operacion text, p_motivo text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_entidad uuid;
  v_motivo text := pg_catalog.btrim(coalesce(p_motivo, ''));
  v_op jsonb;
  r public.abc_verifactu_registros%rowtype;
  v_base public.abc_verifactu_registros%rowtype;
  v_anterior public.abc_verifactu_registros%rowtype;
  v_nombre text;
  v_fecha_hora text;
  v_cadena text;
  v_huella text;
  v_tipo text;
  v_subsanacion text;
  v_rechazo text;
  v_sin_previo text;
  v_id uuid;
  v_secuencia bigint;
begin
  if p_operacion not in ('SUBSANAR', 'ANULAR') then
    raise exception 'verifactu_operacion_invalida';
  end if;
  if v_uid is null or p_empresa_id is null or p_local_id is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR') then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id, p_local_id);
  if v_entidad is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_ENTIDAD_FISCAL');
  end if;
  if pg_catalog.length(v_motivo) not between 3 and 200 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'MOTIVO_NO_VALIDO');
  end if;

  -- Mismo orden de bloqueos en todo el flujo: primero el del envío, después el de la cadena.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('verifactu-envio:' || p_empresa_id || ':' || v_entidad::text, 0));
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('verifactu:' || p_empresa_id || ':' || v_entidad::text, 0));

  v_op := private.abc_verifactu_qa_operativa(p_empresa_id, v_entidad, p_registro_id);
  if (v_op->>'motivo') is not null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', v_op->>'motivo');
  end if;

  select * into r from public.abc_verifactu_registros x where x.id = p_registro_id;
  select * into v_anterior from public.abc_verifactu_registros x
   where x.empresa_id = p_empresa_id and x.entidad_fiscal_id = v_entidad and x.estado = 'ENCADENADO'
   order by x.secuencia desc
   limit 1;
  select pg_catalog.btrim(e.nombre_legal) into v_nombre
    from public.entidades_fiscales e where e.id = v_entidad and e.empresa_id = p_empresa_id;
  if v_nombre is null or pg_catalog.length(v_nombre) not between 1 and 120 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'NOMBRE_NO_VALIDO');
  end if;
  v_fecha_hora := private.abc_verifactu_fecha_hora_huso(pg_catalog.clock_timestamp());

  if p_operacion = 'SUBSANAR' then
    -- Los importes salen del último alta de la factura: una subsanación no cambia importes.
    select * into v_base from public.abc_verifactu_registros x
     where x.empresa_id = r.empresa_id and x.entidad_fiscal_id = r.entidad_fiscal_id and x.estado = 'ENCADENADO'
       and x.tipo_registro = 'ALTA'
       and x.id_emisor = r.id_emisor and x.num_serie_factura = r.num_serie_factura and x.fecha_expedicion = r.fecha_expedicion
     order by x.secuencia desc
     limit 1;
    v_tipo := 'ALTA';
    v_subsanacion := 'S';
    v_rechazo := v_op->'subsanar'->>'rechazo_previo';
    v_cadena := private.abc_verifactu_cadena_alta(
      v_base.id_emisor, v_base.num_serie_factura, v_base.fecha_expedicion, v_base.tipo_factura,
      v_base.cuota_total, v_base.importe_total, v_anterior.huella, v_fecha_hora);
  else
    v_base := r;
    v_tipo := 'ANULACION';
    v_rechazo := v_op->'anular'->>'rechazo_previo';
    v_sin_previo := v_op->'anular'->>'sin_registro_previo';
    v_cadena := private.abc_verifactu_cadena_anulacion(
      r.id_emisor, r.num_serie_factura, r.fecha_expedicion, v_anterior.huella, v_fecha_hora);
  end if;
  v_huella := private.abc_verifactu_huella(v_cadena);
  v_secuencia := v_anterior.secuencia + 1;

  insert into public.abc_verifactu_registros(
    registro_id, empresa_id, entidad_fiscal_id, local_id, documento_id, tipo_registro, estado, secuencia,
    id_emisor, nombre_razon_emisor, num_serie_factura, fecha_expedicion, tipo_factura,
    cuota_total, importe_total, desglose, huella_anterior, anterior, fecha_hora_huso_gen, cadena, huella,
    subsanacion, rechazo_previo, sin_registro_previo, registro_corregido_id, motivo_usuario, solicitado_por
  ) values (
    null, r.empresa_id, r.entidad_fiscal_id, r.local_id, r.documento_id, v_tipo, 'ENCADENADO', v_secuencia,
    r.id_emisor, v_nombre, r.num_serie_factura, r.fecha_expedicion,
    case when v_tipo = 'ALTA' then v_base.tipo_factura end,
    case when v_tipo = 'ALTA' then v_base.cuota_total end,
    case when v_tipo = 'ALTA' then v_base.importe_total end,
    case when v_tipo = 'ALTA' then v_base.desglose end,
    v_anterior.huella,
    pg_catalog.jsonb_build_object(
      'idEmisorFactura', v_anterior.id_emisor,
      'numSerieFactura', v_anterior.num_serie_factura,
      'fechaExpedicionFactura', v_anterior.fecha_expedicion),
    v_fecha_hora, v_cadena, v_huella,
    v_subsanacion, v_rechazo, v_sin_previo, r.id, v_motivo, v_uid
  )
  returning id into v_id;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'registro_id', v_id,
    'secuencia', v_secuencia,
    'tipo_registro', v_tipo,
    'num_serie_factura', r.num_serie_factura,
    'subsanacion', v_subsanacion,
    'rechazo_previo', v_rechazo,
    'sin_registro_previo', v_sin_previo);
end $$;

create or replace function public.abc_verifactu_qa_subsanar(
  p_empresa_id text, p_local_id text, p_registro_id uuid, p_motivo text
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.abc_verifactu_qa_crear_seguimiento(p_empresa_id, p_local_id, p_registro_id, 'SUBSANAR', p_motivo)
$$;

create or replace function public.abc_verifactu_qa_anular(
  p_empresa_id text, p_local_id text, p_registro_id uuid, p_motivo text
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.abc_verifactu_qa_crear_seguimiento(p_empresa_id, p_local_id, p_registro_id, 'ANULAR', p_motivo)
$$;

-- Reclamar un lote: como en la fase 3b, sin dos registros de la misma factura y con el tipo y las marcas --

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
declare
  v_flujo public.abc_verifactu_flujo%rowtype;
  v_envio uuid;
  v_pendientes integer;
  v_corte bigint;
  v_disponibles integer;
  v_n integer;
  v_registros jsonb;
  v_ahora timestamptz := pg_catalog.clock_timestamp();
  v_fabricante jsonb;
begin
  if p_empresa_id is null or p_entidad_fiscal_id is null or p_limite is null or p_limite < 1 or p_limite > 1000 then
    raise exception 'verifactu_parametros_invalidos';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('verifactu-envio:' || p_empresa_id || ':' || p_entidad_fiscal_id::text, 0));

  insert into public.abc_verifactu_flujo(empresa_id, entidad_fiscal_id)
  values (p_empresa_id, p_entidad_fiscal_id)
  on conflict do nothing;
  select * into v_flujo from public.abc_verifactu_flujo f
   where f.empresa_id = p_empresa_id and f.entidad_fiscal_id = p_entidad_fiscal_id
   for update;

  if v_flujo.detenido_motivo is not null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'DETENIDO', 'detalle', v_flujo.detenido_motivo);
  end if;

  if v_flujo.envio_en_curso is not null then
    if (select e.created_at from public.abc_verifactu_envios e where e.id = v_flujo.envio_en_curso) > v_ahora - interval '5 minutes' then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENVIO_EN_CURSO', 'envio_id', v_flujo.envio_en_curso);
    end if;
    -- Envío abandonado: no se sabe si la AEAT lo recibió.
    update public.abc_verifactu_envios
       set estado = 'SIN_RESPUESTA', outcome = 'UNKNOWN', respondido_at = v_ahora,
           error_resumen = 'Sin respuesta del trabajador en 5 minutos'
     where id = v_flujo.envio_en_curso and estado = 'EN_CURSO';
    update public.abc_verifactu_envio_estado
       set estado = 'DESCONOCIDO', updated_at = v_ahora
     where ultimo_envio_id = v_flujo.envio_en_curso and estado = 'EN_ENVIO';
    update public.abc_verifactu_flujo set envio_en_curso = null, updated_at = v_ahora
     where empresa_id = p_empresa_id and entidad_fiscal_id = p_entidad_fiscal_id;
  end if;

  select count(*) into v_pendientes from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
     and s.estado in ('PENDIENTE', 'DESCONOCIDO');
  if v_pendientes = 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PENDIENTES');
  end if;
  if v_flujo.no_antes_de is not null and v_ahora < v_flujo.no_antes_de and v_pendientes < 1000 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ESPERA', 'no_antes_de', v_flujo.no_antes_de,
                                         'pendientes', v_pendientes);
  end if;

  -- El lote se corta antes del segundo registro de una misma factura: ese irá en el envío siguiente.
  select min(c.secuencia) into v_corte
    from (
      select s.secuencia,
             pg_catalog.row_number() over (partition by s.num_serie_factura order by s.secuencia) as n
        from public.abc_verifactu_envio_estado s
       where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
         and s.estado in ('PENDIENTE', 'DESCONOCIDO')
    ) c
   where c.n > 1;
  select count(*) into v_disponibles from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
     and s.estado in ('PENDIENTE', 'DESCONOCIDO')
     and (v_corte is null or s.secuencia < v_corte);

  v_n := least(v_disponibles, p_limite);
  insert into public.abc_verifactu_envios(empresa_id, entidad_fiscal_id, registros)
  values (p_empresa_id, p_entidad_fiscal_id, v_n)
  returning id into v_envio;

  with elegidos as (
    select s.registro_verifactu_id
      from public.abc_verifactu_envio_estado s
     where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
       and s.estado in ('PENDIENTE', 'DESCONOCIDO')
       and (v_corte is null or s.secuencia < v_corte)
     order by s.secuencia
     limit v_n
     for update
  )
  update public.abc_verifactu_envio_estado s
     set estado = 'EN_ENVIO', ultimo_envio_id = v_envio, intentos = s.intentos + 1, updated_at = v_ahora
    from elegidos
   where s.registro_verifactu_id = elegidos.registro_verifactu_id;

  update public.abc_verifactu_flujo set envio_en_curso = v_envio, updated_at = v_ahora
   where empresa_id = p_empresa_id and entidad_fiscal_id = p_entidad_fiscal_id;

  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'registro_verifactu_id', r.id,
           'secuencia', r.secuencia,
           'tipo_registro', r.tipo_registro,
           'subsanacion', r.subsanacion,
           'rechazo_previo', r.rechazo_previo,
           'sin_registro_previo', r.sin_registro_previo,
           'id_emisor', r.id_emisor,
           'nombre_razon_emisor', r.nombre_razon_emisor,
           'num_serie_factura', r.num_serie_factura,
           'fecha_expedicion', r.fecha_expedicion,
           'tipo_factura', r.tipo_factura,
           'cuota_total', r.cuota_total,
           'importe_total', r.importe_total,
           'desglose', r.desglose,
           'huella_anterior', r.huella_anterior,
           'anterior', r.anterior,
           'fecha_hora_huso_gen', r.fecha_hora_huso_gen,
           'huella', r.huella) order by r.secuencia)
    into v_registros
    from public.abc_verifactu_envio_estado s
    join public.abc_verifactu_registros r on r.id = s.registro_verifactu_id
   where s.ultimo_envio_id = v_envio and s.estado = 'EN_ENVIO';

  select pg_catalog.jsonb_build_object('nif', f.nif, 'nombre_razon', f.nombre_razon)
    into v_fabricante
    from private.abc_verifactu_fabricante_qa f
   where f.entorno = 'PRUEBAS';

  return pg_catalog.jsonb_build_object('ok', true, 'envio_id', v_envio, 'entorno', 'PRUEBAS', 'registros', v_registros,
                                       'sistema_informatico', v_fabricante);
end $$;

-- Reenvío tal cual de la fase 3b: solo los rechazados que siguen siendo el último de su factura -------

create or replace function public.abc_verifactu_qa_reintentar_rechazados(p_empresa_id text, p_entidad_fiscal_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if p_empresa_id is null or p_entidad_fiscal_id is null then
    raise exception 'verifactu_parametros_invalidos';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('verifactu-envio:' || p_empresa_id || ':' || p_entidad_fiscal_id::text, 0));
  update public.abc_verifactu_envio_estado s
     set estado = 'PENDIENTE', codigo_error = null, descripcion_error = null, csv = null,
         updated_at = pg_catalog.clock_timestamp()
    from public.abc_verifactu_registros r
   where r.id = s.registro_verifactu_id
     and s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
     and s.estado = 'RECHAZADO'
     and not exists (
       select 1 from public.abc_verifactu_registros p
        where p.empresa_id = r.empresa_id and p.entidad_fiscal_id = r.entidad_fiscal_id and p.estado = 'ENCADENADO'
          and p.id_emisor = r.id_emisor and p.num_serie_factura = r.num_serie_factura
          and p.fecha_expedicion = r.fecha_expedicion and p.secuencia > r.secuencia);
  get diagnostics v_n = row_count;
  return pg_catalog.jsonb_build_object('ok', true, 'reintentados', v_n);
end $$;

-- Lectura para el panel: como en la fase 3c, con el tipo, las marcas y qué se puede hacer ------------

create or replace function public.abc_verifactu_qa_estado_local(p_empresa_id text, p_local_id text, p_limite integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entidad uuid;
  v_limite integer := least(greatest(coalesce(p_limite, 20), 1), 100);
  v_emisor jsonb;
  v_flujo jsonb;
  v_registros jsonb;
  v_envios jsonb;
  v_resumen jsonb;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR') then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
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
           'simulada', e.simulada)
    into v_emisor
    from public.entidades_fiscales e
   where e.id = v_entidad;

  select pg_catalog.jsonb_build_object(
           'no_antes_de', f.no_antes_de,
           'envio_en_curso', f.envio_en_curso is not null,
           'detenido_motivo', f.detenido_motivo,
           'detenido_at', f.detenido_at)
    into v_flujo
    from public.abc_verifactu_flujo f
   where f.empresa_id = p_empresa_id and f.entidad_fiscal_id = v_entidad;

  select coalesce(pg_catalog.jsonb_agg(x.fila order by x.creado desc, x.secuencia desc), '[]'::jsonb)
    into v_registros
    from (
      select r.created_at as creado,
             r.secuencia,
             pg_catalog.jsonb_build_object(
               'id', r.id,
               'local_id', r.local_id,
               'secuencia', r.secuencia,
               'tipo_registro', r.tipo_registro,
               'subsanacion', r.subsanacion,
               'rechazo_previo', r.rechazo_previo,
               'sin_registro_previo', r.sin_registro_previo,
               'corrige', r.registro_corregido_id is not null,
               'motivo_usuario', r.motivo_usuario,
               'num_serie_factura', r.num_serie_factura,
               'fecha_expedicion', r.fecha_expedicion,
               'tipo_factura', r.tipo_factura,
               'importe_total', r.importe_total,
               'cuota_total', r.cuota_total,
               'huella_inicio', pg_catalog.left(r.huella, 16),
               'registro_estado', r.estado,
               'motivo_bloqueo', r.motivo_bloqueo,
               'creado_at', r.created_at,
               'estado', s.estado,
               'intentos', s.intentos,
               'csv', s.csv,
               'codigo_error', s.codigo_error,
               'descripcion_error', s.descripcion_error,
               'actualizado_at', s.updated_at,
               'operativa', case when r.estado = 'ENCADENADO' then (
                 select pg_catalog.jsonb_build_object(
                          'puede_subsanar', (o->>'puede_subsanar')::boolean,
                          'puede_anular', (o->>'puede_anular')::boolean,
                          'motivo', o->>'motivo',
                          'existe_en_aeat', (o->>'existe_en_aeat')::boolean,
                          'anulada', (o->>'anulada')::boolean)
                   from (select private.abc_verifactu_qa_operativa(p_empresa_id, v_entidad, r.id) as o) op) end) as fila
        from public.abc_verifactu_registros r
        left join public.abc_verifactu_envio_estado s on s.registro_verifactu_id = r.id
       where r.empresa_id = p_empresa_id and r.entidad_fiscal_id = v_entidad
       order by r.created_at desc, r.secuencia desc nulls last
       limit v_limite
    ) x;

  select coalesce(pg_catalog.jsonb_agg(x.fila order by x.creado desc), '[]'::jsonb)
    into v_envios
    from (
      select e.created_at as creado,
             pg_catalog.jsonb_build_object(
               'id', e.id,
               'estado', e.estado,
               'outcome', e.outcome,
               'estado_envio_aeat', e.estado_envio_aeat,
               'csv', e.csv,
               'registros', e.registros,
               'tiempo_espera_segundos', e.tiempo_espera_segundos,
               'http_status', e.http_status,
               'error_resumen', e.error_resumen,
               'creado_at', e.created_at,
               'respondido_at', e.respondido_at) as fila
        from public.abc_verifactu_envios e
       where e.empresa_id = p_empresa_id and e.entidad_fiscal_id = v_entidad
       order by e.created_at desc
       limit 5
    ) x;

  select pg_catalog.jsonb_build_object(
           'pendientes', count(*) filter (where s.estado in ('PENDIENTE', 'DESCONOCIDO', 'EN_ENVIO')),
           'aceptados', count(*) filter (where s.estado in ('ACEPTADO', 'ACEPTADO_CON_ERRORES')),
           'rechazados', count(*) filter (where s.estado = 'RECHAZADO'))
    into v_resumen
    from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = v_entidad;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'entorno', 'PRUEBAS',
    'ahora', pg_catalog.clock_timestamp(),
    'emisor', v_emisor,
    'flujo', v_flujo,
    'resumen', v_resumen,
    'registros', v_registros,
    'envios', v_envios);
end $$;

-- Permisos ------------------------------------------------------------------------------------------

revoke all on function private.abc_verifactu_cadena_anulacion(text, text, text, text, text) from public, anon, authenticated;
revoke all on function private.abc_verifactu_verificar_cadena(text, uuid) from public, anon, authenticated;
revoke all on function private.abc_verifactu_qa_operativa(text, uuid, uuid) from public, anon, authenticated;
revoke all on function private.abc_verifactu_qa_crear_seguimiento(text, text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.abc_verifactu_qa_subsanar(text, text, uuid, text) from public, anon, authenticated;
revoke all on function public.abc_verifactu_qa_anular(text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_subsanar(text, text, uuid, text) to authenticated;
grant execute on function public.abc_verifactu_qa_anular(text, text, uuid, text) to authenticated;
revoke all on function public.abc_verifactu_qa_reclamar_lote(text, uuid, integer) from public, anon, authenticated;
revoke all on function public.abc_verifactu_qa_reintentar_rechazados(text, uuid) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_reclamar_lote(text, uuid, integer) to service_role;
grant execute on function public.abc_verifactu_qa_reintentar_rechazados(text, uuid) to service_role;
revoke all on function public.abc_verifactu_qa_estado_local(text, text, integer) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_estado_local(text, text, integer) to authenticated;

-- ===== 20261219170000_abc_verifactu_f5b_incidencias_exportacion_qa.sql =====
-- D6 · VERI*FACTU propio · fase 5b: incidencias y exportación (QA).
--
-- Fuente: Orden HAC/1177/2024.
--   * Art. 16.4: si una incidencia técnica impide remitir los registros, se remiten en cuanto sea
--     posible, en el orden en que se generaron; se reintenta al menos una vez cada hora; el envío
--     lleva la marca de incidencia (Cabecera/RemisionVoluntaria/Incidencia = S); y el sistema avisa
--     al usuario de la incidencia, indicando cuántos registros faltan por remitir, mientras quede
--     alguno.
--   * Art. 3 y 8: los artículos 8 y 9 (conservación, exportación y eventos del propio sistema) no se
--     aplican mientras el sistema actúa como VERI*FACTU, pero el obligado sigue teniendo que conservar
--     sus registros (art. 8.3). La exportación le da el XML oficial para hacerlo.
--
-- Qué cambia:
--   * Cada registro de la cola sabe si está afectado por una incidencia (incidencia, incidencia_desde).
--     Lo marcan un fallo técnico del envío (RETRYABLE / UNKNOWN), un envío abandonado y, con el envío
--     automático activado, el barrido para los registros que llevan más de 5 minutos sin remitirse.
--   * Tras fallos técnicos seguidos la espera crece (60, 120, 240, 480 s) hasta 15 minutos.
--   * Un lote no mezcla registros con y sin incidencia (la marca va en la cabecera del envío).
--   * abc_verifactu_qa_aviso_incidencia: lo que necesita el TPV para avisar, sin datos fiscales.
--   * abc_verifactu_qa_exportar: los registros de un periodo, en partes de 1.000, para que el
--     trabajador construya el XML oficial con las mismas huellas.
--
-- No envía nada por sí misma. No guarda certificados ni secretos. Idempotente.

do $$
begin
  if to_regclass('public.abc_verifactu_envio_estado') is null
     or to_regclass('public.abc_verifactu_flujo') is null
     or to_regclass('private.abc_verifactu_auto_qa') is null
     or to_regprocedure('public.abc_verifactu_qa_registrar_resultado(uuid,jsonb)') is null
     or to_regprocedure('public.abc_verifactu_qa_reclamar_lote(text,uuid,integer)') is null
     or to_regprocedure('private.abc_verifactu_qa_barrido()') is null
     or to_regprocedure('private.abc_verifactu_qa_operativa(text,uuid,uuid)') is null
     or to_regprocedure('public.abc_verifactu_qa_estado_local(text,text,integer)') is null
     or to_regprocedure('private.abc_tiene_capacidad(text,text,text)') is null
     or to_regprocedure('private.abc_c05_entidad_para_local(text,text)') is null then
    raise exception 'ABC_VERIFACTU_F5B_PREFLIGHT_FALLO:faltan_fases_3_a_5';
  end if;
end $$;

-- Columnas -----------------------------------------------------------------------------------------

alter table public.abc_verifactu_envio_estado add column if not exists incidencia boolean not null default false;
alter table public.abc_verifactu_envio_estado add column if not exists incidencia_desde timestamptz;
alter table public.abc_verifactu_envio_estado drop constraint if exists abc_verifactu_envio_estado_incidencia_ck;
alter table public.abc_verifactu_envio_estado add constraint abc_verifactu_envio_estado_incidencia_ck
  check (incidencia = (incidencia_desde is not null));

alter table public.abc_verifactu_flujo add column if not exists fallos_seguidos integer not null default 0;
alter table public.abc_verifactu_flujo drop constraint if exists abc_verifactu_flujo_fallos_ck;
alter table public.abc_verifactu_flujo add constraint abc_verifactu_flujo_fallos_ck check (fallos_seguidos >= 0);

-- Resultado de un envío ------------------------------------------------------------------------------

create or replace function public.abc_verifactu_qa_registrar_resultado(p_envio_id uuid, p_resultado jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_envio public.abc_verifactu_envios%rowtype;
  v_outcome text := p_resultado->>'outcome';
  v_nivel text := coalesce(p_resultado->>'nivel', 'ENVIO');
  v_espera integer;
  v_ahora timestamptz := pg_catalog.clock_timestamp();
  v_resumen jsonb;
begin
  if p_envio_id is null or p_resultado is null
     or v_outcome is null or v_outcome not in ('ACCEPTED', 'ACCEPTED_WITH_ERRORS', 'REJECTED', 'UNKNOWN', 'RETRYABLE')
     or v_nivel not in ('LINEAS', 'ENVIO') then
    raise exception 'verifactu_resultado_invalido';
  end if;
  -- Mismo orden de bloqueos que reclamar_lote (primero el del obligado, después las filas) para no
  -- bloquearse mutuamente si un reclamo da por abandonado este mismo envío.
  select * into v_envio from public.abc_verifactu_envios e where e.id = p_envio_id;
  if not found then raise exception 'verifactu_envio_no_encontrado'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('verifactu-envio:' || v_envio.empresa_id || ':' || v_envio.entidad_fiscal_id::text, 0));
  select * into v_envio from public.abc_verifactu_envios e where e.id = p_envio_id for update;
  if v_envio.estado <> 'EN_CURSO' then
    return pg_catalog.jsonb_build_object('ok', true, 'replayed', true, 'estado', v_envio.estado);
  end if;

  v_espera := case when coalesce(p_resultado->>'tiempoEsperaSegundos', '') ~ '^[0-9]{1,5}$'
                   then least((p_resultado->>'tiempoEsperaSegundos')::integer, 86400) end;

  if v_nivel = 'LINEAS' then
    with lineas as (
      select l->>'numSerieFactura' as num, l->>'outcome' as outcome,
             pg_catalog.left(l->>'codigoError', 20) as codigo, pg_catalog.left(l->>'descripcionError', 500) as descripcion
        from pg_catalog.jsonb_array_elements(coalesce(p_resultado->'lineas', '[]'::jsonb)) l
    ), unicas as (
      select num, max(outcome) as outcome, max(codigo) as codigo, max(descripcion) as descripcion, count(*) as n
        from lineas group by num
    )
    update public.abc_verifactu_envio_estado s
       set estado = case
             when u.n is distinct from 1 then 'DESCONOCIDO'
             when u.outcome = 'ACCEPTED' then 'ACEPTADO'
             when u.outcome = 'ACCEPTED_WITH_ERRORS' then 'ACEPTADO_CON_ERRORES'
             when u.outcome = 'REJECTED' then 'RECHAZADO'
             else 'DESCONOCIDO' end,
           codigo_error = u.codigo,
           descripcion_error = u.descripcion,
           csv = case when u.outcome in ('ACCEPTED', 'ACCEPTED_WITH_ERRORS') then pg_catalog.left(p_resultado->>'csv', 100) end,
           updated_at = v_ahora
      from public.abc_verifactu_envio_estado s2
      left join unicas u on u.num = s2.num_serie_factura
     where s.registro_verifactu_id = s2.registro_verifactu_id
       and s.ultimo_envio_id = p_envio_id and s.estado = 'EN_ENVIO';
  else
    -- El envío completo no llegó a registrarse (RETRYABLE / REJECTED) o no se sabe (UNKNOWN).
    -- Fase 5b: un fallo técnico (RETRYABLE / UNKNOWN) es una incidencia que impide remitir esos
    -- registros; se marcan para enviarlos después con Incidencia S (Orden HAC/1177/2024, art. 16.4).
    update public.abc_verifactu_envio_estado s
       set estado = case when v_outcome = 'UNKNOWN' then 'DESCONOCIDO' else 'PENDIENTE' end,
           codigo_error = null, descripcion_error = null, updated_at = v_ahora,
           incidencia = s.incidencia or v_outcome in ('RETRYABLE', 'UNKNOWN'),
           incidencia_desde = case when v_outcome in ('RETRYABLE', 'UNKNOWN')
                                   then coalesce(s.incidencia_desde, v_ahora) else s.incidencia_desde end
     where s.ultimo_envio_id = p_envio_id and s.estado = 'EN_ENVIO';
  end if;

  update public.abc_verifactu_envios
     set estado = 'RESPONDIDO', outcome = v_outcome,
         estado_envio_aeat = pg_catalog.left(p_resultado->>'estadoEnvio', 40),
         csv = pg_catalog.left(p_resultado->>'csv', 100),
         tiempo_espera_segundos = v_espera,
         http_status = case when coalesce(p_resultado->>'httpStatus', '') ~ '^[0-9]{3}$' then (p_resultado->>'httpStatus')::integer end,
         error_resumen = pg_catalog.left(p_resultado->>'error', 500),
         respondido_at = v_ahora
   where id = p_envio_id;

  update public.abc_verifactu_flujo
     set envio_en_curso = null,
         -- Sin dato de la AEAT se esperan 60 s, que es el valor por defecto del control de flujo.
         -- Fase 5b: tras fallos técnicos seguidos la espera crece (60, 120, 240, 480 s) hasta 15 min,
         -- por debajo de la hora que exige el art. 16.4. Una respuesta de la AEAT la devuelve a 60 s.
         no_antes_de = v_ahora + pg_catalog.make_interval(secs => coalesce(v_espera,
           case when v_nivel = 'ENVIO' and v_outcome in ('RETRYABLE', 'UNKNOWN')
                then least(60 * pg_catalog.power(2, least(fallos_seguidos, 10))::integer, 900)
                else 60 end)),
         fallos_seguidos = case when v_nivel = 'ENVIO' and v_outcome in ('RETRYABLE', 'UNKNOWN') then fallos_seguidos + 1
                                when v_nivel = 'LINEAS' then 0
                                else fallos_seguidos end,
         detenido_motivo = case when v_nivel = 'ENVIO' and v_outcome = 'REJECTED'
                                then coalesce(pg_catalog.left(p_resultado->>'error', 500), 'Envío rechazado por la AEAT')
                                else detenido_motivo end,
         detenido_at = case when v_nivel = 'ENVIO' and v_outcome = 'REJECTED' then v_ahora else detenido_at end,
         updated_at = v_ahora
   where empresa_id = v_envio.empresa_id and entidad_fiscal_id = v_envio.entidad_fiscal_id
     and envio_en_curso = p_envio_id;

  select pg_catalog.jsonb_object_agg(x.estado, x.n) into v_resumen
    from (select s.estado, count(*) as n from public.abc_verifactu_envio_estado s
           where s.ultimo_envio_id = p_envio_id group by s.estado) x;
  return pg_catalog.jsonb_build_object('ok', true, 'replayed', false, 'envio_id', p_envio_id, 'outcome', v_outcome,
                                       'registros', coalesce(v_resumen, '{}'::jsonb));
end $$;

-- Reclamar un lote -------------------------------------------------------------------------------------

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
declare
  v_flujo public.abc_verifactu_flujo%rowtype;
  v_envio uuid;
  v_pendientes integer;
  v_corte bigint;
  v_disponibles integer;
  v_n integer;
  v_registros jsonb;
  v_ahora timestamptz := pg_catalog.clock_timestamp();
  v_fabricante jsonb;
  v_incidencia boolean;
  v_corte_incidencia bigint;
begin
  if p_empresa_id is null or p_entidad_fiscal_id is null or p_limite is null or p_limite < 1 or p_limite > 1000 then
    raise exception 'verifactu_parametros_invalidos';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('verifactu-envio:' || p_empresa_id || ':' || p_entidad_fiscal_id::text, 0));

  insert into public.abc_verifactu_flujo(empresa_id, entidad_fiscal_id)
  values (p_empresa_id, p_entidad_fiscal_id)
  on conflict do nothing;
  select * into v_flujo from public.abc_verifactu_flujo f
   where f.empresa_id = p_empresa_id and f.entidad_fiscal_id = p_entidad_fiscal_id
   for update;

  if v_flujo.detenido_motivo is not null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'DETENIDO', 'detalle', v_flujo.detenido_motivo);
  end if;

  if v_flujo.envio_en_curso is not null then
    if (select e.created_at from public.abc_verifactu_envios e where e.id = v_flujo.envio_en_curso) > v_ahora - interval '5 minutes' then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENVIO_EN_CURSO', 'envio_id', v_flujo.envio_en_curso);
    end if;
    -- Envío abandonado: no se sabe si la AEAT lo recibió.
    update public.abc_verifactu_envios
       set estado = 'SIN_RESPUESTA', outcome = 'UNKNOWN', respondido_at = v_ahora,
           error_resumen = 'Sin respuesta del trabajador en 5 minutos'
     where id = v_flujo.envio_en_curso and estado = 'EN_CURSO';
    -- Fase 5b: el envío abandonado también es una incidencia para sus registros.
    update public.abc_verifactu_envio_estado
       set estado = 'DESCONOCIDO', updated_at = v_ahora,
           incidencia = true, incidencia_desde = coalesce(incidencia_desde, v_ahora)
     where ultimo_envio_id = v_flujo.envio_en_curso and estado = 'EN_ENVIO';
    update public.abc_verifactu_flujo set envio_en_curso = null, updated_at = v_ahora
     where empresa_id = p_empresa_id and entidad_fiscal_id = p_entidad_fiscal_id;
  end if;

  select count(*) into v_pendientes from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
     and s.estado in ('PENDIENTE', 'DESCONOCIDO');
  if v_pendientes = 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PENDIENTES');
  end if;
  if v_flujo.no_antes_de is not null and v_ahora < v_flujo.no_antes_de and v_pendientes < 1000 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ESPERA', 'no_antes_de', v_flujo.no_antes_de,
                                         'pendientes', v_pendientes);
  end if;

  -- El lote se corta antes del segundo registro de una misma factura: ese irá en el envío siguiente.
  select min(c.secuencia) into v_corte
    from (
      select s.secuencia,
             pg_catalog.row_number() over (partition by s.num_serie_factura order by s.secuencia) as n
        from public.abc_verifactu_envio_estado s
       where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
         and s.estado in ('PENDIENTE', 'DESCONOCIDO')
    ) c
   where c.n > 1;
  -- Fase 5b: la marca Incidencia va en la cabecera del envío, así que un lote no mezcla registros
  -- con y sin incidencia. Manda el más antiguo; el resto irá en el envío siguiente.
  select s.incidencia into v_incidencia
    from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
     and s.estado in ('PENDIENTE', 'DESCONOCIDO')
   order by s.secuencia
   limit 1;
  select min(s.secuencia) into v_corte_incidencia
    from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
     and s.estado in ('PENDIENTE', 'DESCONOCIDO')
     and s.incidencia is distinct from v_incidencia;
  if v_corte_incidencia is not null and (v_corte is null or v_corte_incidencia < v_corte) then
    v_corte := v_corte_incidencia;
  end if;
  select count(*) into v_disponibles from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
     and s.estado in ('PENDIENTE', 'DESCONOCIDO')
     and (v_corte is null or s.secuencia < v_corte);

  v_n := least(v_disponibles, p_limite);
  insert into public.abc_verifactu_envios(empresa_id, entidad_fiscal_id, registros)
  values (p_empresa_id, p_entidad_fiscal_id, v_n)
  returning id into v_envio;

  with elegidos as (
    select s.registro_verifactu_id
      from public.abc_verifactu_envio_estado s
     where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
       and s.estado in ('PENDIENTE', 'DESCONOCIDO')
       and (v_corte is null or s.secuencia < v_corte)
     order by s.secuencia
     limit v_n
     for update
  )
  update public.abc_verifactu_envio_estado s
     set estado = 'EN_ENVIO', ultimo_envio_id = v_envio, intentos = s.intentos + 1, updated_at = v_ahora
    from elegidos
   where s.registro_verifactu_id = elegidos.registro_verifactu_id;

  update public.abc_verifactu_flujo set envio_en_curso = v_envio, updated_at = v_ahora
   where empresa_id = p_empresa_id and entidad_fiscal_id = p_entidad_fiscal_id;

  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'registro_verifactu_id', r.id,
           'secuencia', r.secuencia,
           'tipo_registro', r.tipo_registro,
           'subsanacion', r.subsanacion,
           'rechazo_previo', r.rechazo_previo,
           'sin_registro_previo', r.sin_registro_previo,
           'id_emisor', r.id_emisor,
           'nombre_razon_emisor', r.nombre_razon_emisor,
           'num_serie_factura', r.num_serie_factura,
           'fecha_expedicion', r.fecha_expedicion,
           'tipo_factura', r.tipo_factura,
           'cuota_total', r.cuota_total,
           'importe_total', r.importe_total,
           'desglose', r.desglose,
           'huella_anterior', r.huella_anterior,
           'anterior', r.anterior,
           'fecha_hora_huso_gen', r.fecha_hora_huso_gen,
           'huella', r.huella) order by r.secuencia)
    into v_registros
    from public.abc_verifactu_envio_estado s
    join public.abc_verifactu_registros r on r.id = s.registro_verifactu_id
   where s.ultimo_envio_id = v_envio and s.estado = 'EN_ENVIO';

  select pg_catalog.jsonb_build_object('nif', f.nif, 'nombre_razon', f.nombre_razon)
    into v_fabricante
    from private.abc_verifactu_fabricante_qa f
   where f.entorno = 'PRUEBAS';

  return pg_catalog.jsonb_build_object('ok', true, 'envio_id', v_envio, 'entorno', 'PRUEBAS', 'registros', v_registros,
                                       'sistema_informatico', v_fabricante, 'incidencia', coalesce(v_incidencia, false));
end $$;

-- Barrido de cada minuto -------------------------------------------------------------------------------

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
  -- Fase 5b: con el envío automático activado, un registro que lleva más de 5 minutos sin poder
  -- remitirse (y no porque la AEAT haya pedido esperar) es una incidencia: el servidor del trabajador
  -- no responde, el obligado está detenido, etc.
  begin
    update public.abc_verifactu_envio_estado s
       set incidencia = true, incidencia_desde = pg_catalog.clock_timestamp(), updated_at = pg_catalog.clock_timestamp()
      from public.abc_verifactu_registros r, private.abc_verifactu_auto_qa a
     where r.id = s.registro_verifactu_id
       and a.empresa_id = s.empresa_id and a.entidad_fiscal_id = s.entidad_fiscal_id and a.activo
       and s.estado in ('PENDIENTE', 'DESCONOCIDO') and not s.incidencia
       and r.created_at < pg_catalog.clock_timestamp() - interval '5 minutes'
       and not exists (select 1 from public.abc_verifactu_flujo f
                        where f.empresa_id = s.empresa_id and f.entidad_fiscal_id = s.entidad_fiscal_id
                          and f.detenido_motivo is null and f.fallos_seguidos = 0
                          and f.no_antes_de > pg_catalog.clock_timestamp());
  exception when others then
    null;
  end;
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

-- Panel ---------------------------------------------------------------------------------------------------

create or replace function public.abc_verifactu_qa_estado_local(p_empresa_id text, p_local_id text, p_limite integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entidad uuid;
  v_limite integer := least(greatest(coalesce(p_limite, 20), 1), 100);
  v_emisor jsonb;
  v_flujo jsonb;
  v_registros jsonb;
  v_envios jsonb;
  v_resumen jsonb;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR') then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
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
           'simulada', e.simulada)
    into v_emisor
    from public.entidades_fiscales e
   where e.id = v_entidad;

  select pg_catalog.jsonb_build_object(
           'no_antes_de', f.no_antes_de,
           'envio_en_curso', f.envio_en_curso is not null,
           'detenido_motivo', f.detenido_motivo,
           'detenido_at', f.detenido_at,
           'fallos_seguidos', f.fallos_seguidos)
    into v_flujo
    from public.abc_verifactu_flujo f
   where f.empresa_id = p_empresa_id and f.entidad_fiscal_id = v_entidad;

  select coalesce(pg_catalog.jsonb_agg(x.fila order by x.creado desc, x.secuencia desc), '[]'::jsonb)
    into v_registros
    from (
      select r.created_at as creado,
             r.secuencia,
             pg_catalog.jsonb_build_object(
               'id', r.id,
               'local_id', r.local_id,
               'secuencia', r.secuencia,
               'tipo_registro', r.tipo_registro,
               'subsanacion', r.subsanacion,
               'rechazo_previo', r.rechazo_previo,
               'sin_registro_previo', r.sin_registro_previo,
               'corrige', r.registro_corregido_id is not null,
               'motivo_usuario', r.motivo_usuario,
               'num_serie_factura', r.num_serie_factura,
               'fecha_expedicion', r.fecha_expedicion,
               'tipo_factura', r.tipo_factura,
               'importe_total', r.importe_total,
               'cuota_total', r.cuota_total,
               'huella_inicio', pg_catalog.left(r.huella, 16),
               'registro_estado', r.estado,
               'motivo_bloqueo', r.motivo_bloqueo,
               'creado_at', r.created_at,
               'estado', s.estado,
               'intentos', s.intentos,
               'incidencia', s.incidencia,
               'csv', s.csv,
               'codigo_error', s.codigo_error,
               'descripcion_error', s.descripcion_error,
               'actualizado_at', s.updated_at,
               'operativa', case when r.estado = 'ENCADENADO' then (
                 select pg_catalog.jsonb_build_object(
                          'puede_subsanar', (o->>'puede_subsanar')::boolean,
                          'puede_anular', (o->>'puede_anular')::boolean,
                          'motivo', o->>'motivo',
                          'existe_en_aeat', (o->>'existe_en_aeat')::boolean,
                          'anulada', (o->>'anulada')::boolean)
                   from (select private.abc_verifactu_qa_operativa(p_empresa_id, v_entidad, r.id) as o) op) end) as fila
        from public.abc_verifactu_registros r
        left join public.abc_verifactu_envio_estado s on s.registro_verifactu_id = r.id
       where r.empresa_id = p_empresa_id and r.entidad_fiscal_id = v_entidad
       order by r.created_at desc, r.secuencia desc nulls last
       limit v_limite
    ) x;

  select coalesce(pg_catalog.jsonb_agg(x.fila order by x.creado desc), '[]'::jsonb)
    into v_envios
    from (
      select e.created_at as creado,
             pg_catalog.jsonb_build_object(
               'id', e.id,
               'estado', e.estado,
               'outcome', e.outcome,
               'estado_envio_aeat', e.estado_envio_aeat,
               'csv', e.csv,
               'registros', e.registros,
               'tiempo_espera_segundos', e.tiempo_espera_segundos,
               'http_status', e.http_status,
               'error_resumen', e.error_resumen,
               'creado_at', e.created_at,
               'respondido_at', e.respondido_at) as fila
        from public.abc_verifactu_envios e
       where e.empresa_id = p_empresa_id and e.entidad_fiscal_id = v_entidad
       order by e.created_at desc
       limit 5
    ) x;

  select pg_catalog.jsonb_build_object(
           'pendientes', count(*) filter (where s.estado in ('PENDIENTE', 'DESCONOCIDO', 'EN_ENVIO')),
           'aceptados', count(*) filter (where s.estado in ('ACEPTADO', 'ACEPTADO_CON_ERRORES')),
           'rechazados', count(*) filter (where s.estado = 'RECHAZADO'),
           'con_incidencia', count(*) filter (where s.estado in ('PENDIENTE', 'DESCONOCIDO', 'EN_ENVIO') and s.incidencia),
           'incidencia_desde', min(s.incidencia_desde) filter (where s.estado in ('PENDIENTE', 'DESCONOCIDO', 'EN_ENVIO') and s.incidencia))
    into v_resumen
    from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = v_entidad;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'entorno', 'PRUEBAS',
    'ahora', pg_catalog.clock_timestamp(),
    'emisor', v_emisor,
    'flujo', v_flujo,
    'resumen', v_resumen,
    'registros', v_registros,
    'envios', v_envios);
end $$;

-- Aviso de incidencia para el TPV ---------------------------------------------------------------------------
-- Cualquiera que cobre o abra caja en el local puede verlo. Solo cuenta registros; ningún dato fiscal.

create or replace function public.abc_verifactu_qa_aviso_incidencia(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entidad uuid;
  v_r record;
  v_flujo public.abc_verifactu_flujo%rowtype;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not (private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_COBRO_INICIAR')
             or private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_CAJA_OPERAR')
             or private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR')) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id, p_local_id);
  if v_entidad is null then
    return pg_catalog.jsonb_build_object('ok', true, 'incidencia', false, 'pendientes', 0);
  end if;

  select count(*) filter (where s.estado in ('PENDIENTE', 'DESCONOCIDO', 'EN_ENVIO')) as pendientes,
         count(*) filter (where s.estado in ('PENDIENTE', 'DESCONOCIDO', 'EN_ENVIO') and s.incidencia) as con_incidencia,
         min(s.incidencia_desde) filter (where s.estado in ('PENDIENTE', 'DESCONOCIDO', 'EN_ENVIO') and s.incidencia) as desde
    into v_r
    from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = v_entidad;
  select * into v_flujo from public.abc_verifactu_flujo f
   where f.empresa_id = p_empresa_id and f.entidad_fiscal_id = v_entidad;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'incidencia', v_r.con_incidencia > 0 or (v_flujo.detenido_motivo is not null and v_r.pendientes > 0),
    'pendientes', v_r.pendientes,
    'desde', v_r.desde,
    'detenido', v_flujo.detenido_motivo is not null,
    'proximo_intento', case when v_flujo.no_antes_de > pg_catalog.clock_timestamp() then v_flujo.no_antes_de end);
end $$;

-- Exportación ------------------------------------------------------------------------------------------------
-- Registros encadenados del obligado del local, por fecha de generación (hora de Madrid), en el orden
-- de la cadena y en partes de como mucho 1.000 (lo que admite un fichero RegFactuSistemaFacturacion).

create or replace function public.abc_verifactu_qa_exportar(
  p_empresa_id text,
  p_local_id text,
  p_desde date,
  p_hasta date,
  p_parte integer default 1
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entidad uuid;
  v_total integer;
  v_partes integer;
  v_registros jsonb;
  v_fabricante jsonb;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR') then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  if p_desde is null or p_hasta is null or p_desde > p_hasta or p_hasta - p_desde > 366
     or p_parte is null or p_parte < 1 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PERIODO_INVALIDO');
  end if;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id, p_local_id);
  if v_entidad is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_ENTIDAD_FISCAL');
  end if;

  select count(*) into v_total
    from public.abc_verifactu_registros r
   where r.empresa_id = p_empresa_id and r.entidad_fiscal_id = v_entidad and r.estado = 'ENCADENADO'
     and (r.created_at at time zone 'Europe/Madrid')::date between p_desde and p_hasta;
  if v_total = 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_REGISTROS');
  end if;
  v_partes := ((v_total + 999) / 1000)::integer;
  if p_parte > v_partes then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARTE_INEXISTENTE', 'partes', v_partes);
  end if;

  select pg_catalog.jsonb_agg(x.fila order by x.secuencia)
    into v_registros
    from (
      select r.secuencia,
             pg_catalog.jsonb_build_object(
               'registro_verifactu_id', r.id,
               'secuencia', r.secuencia,
               'tipo_registro', r.tipo_registro,
               'subsanacion', r.subsanacion,
               'rechazo_previo', r.rechazo_previo,
               'sin_registro_previo', r.sin_registro_previo,
               'id_emisor', r.id_emisor,
               'nombre_razon_emisor', r.nombre_razon_emisor,
               'num_serie_factura', r.num_serie_factura,
               'fecha_expedicion', r.fecha_expedicion,
               'tipo_factura', r.tipo_factura,
               'cuota_total', r.cuota_total,
               'importe_total', r.importe_total,
               'desglose', r.desglose,
               'huella_anterior', r.huella_anterior,
               'anterior', r.anterior,
               'fecha_hora_huso_gen', r.fecha_hora_huso_gen,
               'huella', r.huella,
               'estado', s.estado,
               'csv', s.csv,
               'codigo_error', s.codigo_error,
               'incidencia', s.incidencia) as fila
        from public.abc_verifactu_registros r
        left join public.abc_verifactu_envio_estado s on s.registro_verifactu_id = r.id
       where r.empresa_id = p_empresa_id and r.entidad_fiscal_id = v_entidad and r.estado = 'ENCADENADO'
         and (r.created_at at time zone 'Europe/Madrid')::date between p_desde and p_hasta
       order by r.secuencia
       offset (p_parte - 1) * 1000
       limit 1000
    ) x;

  select pg_catalog.jsonb_build_object('nif', f.nif, 'nombre_razon', f.nombre_razon)
    into v_fabricante
    from private.abc_verifactu_fabricante_qa f
   where f.entorno = 'PRUEBAS';

  return pg_catalog.jsonb_build_object(
    'ok', true, 'entorno', 'PRUEBAS', 'total', v_total, 'parte', p_parte, 'partes', v_partes,
    'desde', p_desde, 'hasta', p_hasta, 'registros', v_registros, 'sistema_informatico', v_fabricante);
end $$;

-- Permisos ------------------------------------------------------------------------------------------------

revoke all on function public.abc_verifactu_qa_registrar_resultado(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_registrar_resultado(uuid, jsonb) to service_role;
revoke all on function public.abc_verifactu_qa_reclamar_lote(text, uuid, integer) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_reclamar_lote(text, uuid, integer) to service_role;
revoke all on function private.abc_verifactu_qa_barrido() from public, anon, authenticated;
revoke all on function public.abc_verifactu_qa_estado_local(text, text, integer) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_estado_local(text, text, integer) to authenticated;
revoke all on function public.abc_verifactu_qa_aviso_incidencia(text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_aviso_incidencia(text, text) to authenticated;
revoke all on function public.abc_verifactu_qa_exportar(text, text, date, date, integer) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_exportar(text, text, date, date, integer) to authenticated;

-- ===== 20261219180000_abc_verifactu_f6a_qr_ticket_qa.sql =====
-- D6 · VERI*FACTU propio · fase 6a: datos del QR del ticket a partir del registro VERI*FACTU (QA).
--
-- Fuente: Orden HAC/1177/2024, arts. 20 y 21, y la especificación del QR de la AEAT (v0.5.0).
--   El QR lleva el NIF del obligado a expedir, la serie y número, la fecha de expedición y el importe
--   total de la factura. Para que el cotejo de la AEAT la encuentre, deben ser exactamente los del
--   registro de alta que se le remitió (IDEmisorFactura, NumSerieFactura, FechaExpedicionFactura e
--   ImporteTotal), no los que el navegador calcule por su cuenta.
--
-- Qué añade:
--   * abc_verifactu_qa_qr_ticket(empresa, local, venta fiscal): esos cuatro datos y el entorno de
--     envío (PRUEBAS) del alta original de la venta; además si la factura se anuló después y el
--     estado del envío. Si la venta no tiene registro VERI*FACTU encadenado (por ejemplo, porque la
--     entidad del local no tiene NIF válido) no hay QR VERI*FACTU.
--   * La pueden usar quienes cobran, operan la caja o gestionan el emisor del local.
--
-- Solo lee. No envía nada, no guarda certificados ni secretos. Idempotente.

do $$
begin
  if to_regclass('public.abc_verifactu_registros') is null
     or to_regclass('public.abc_verifactu_envio_estado') is null
     or to_regclass('public.abc_c05_documentos_emitidos') is null
     or to_regprocedure('private.abc_tiene_capacidad(text,text,text)') is null then
    raise exception 'f6a: faltan las fases anteriores de VERI*FACTU (2, 3 y 5b)';
  end if;
end $$;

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

  select s.estado into v_estado from public.abc_verifactu_envio_estado s where s.registro_verifactu_id = v_r.id;
  select exists (
    select 1 from public.abc_verifactu_registros a
     where a.empresa_id = p_empresa_id and a.documento_id = v_doc
       and a.tipo_registro = 'ANULACION' and a.estado = 'ENCADENADO'
  ) into v_anulada;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'entorno', 'PRUEBAS',
    'nif', v_r.id_emisor,
    'numserie', v_r.num_serie_factura,
    'fecha', v_r.fecha_expedicion,
    'importe', v_r.importe_total,
    'estado_envio', coalesce(v_estado, 'PENDIENTE'),
    'anulada', v_anulada);
end $$;

revoke all on function public.abc_verifactu_qa_qr_ticket(text, text, uuid) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_qr_ticket(text, text, uuid) to authenticated;

-- ===== 20261219190000_abc_verifactu_f6b_declaracion_responsable_qa.sql =====
-- D6 · VERI*FACTU propio · paso 6b: declaración responsable del sistema (QA).
--
-- Fuente: Orden HAC/1177/2024, art. 15.
--   * Una declaración por versión del sistema, con el título exacto y los apartados a) a l).
--   * Legible e individualizada dentro del propio sistema, y accesible de forma rápida y fácil
--     para el usuario (apartado 3).
--
-- Qué añade:
--   * private.abc_verifactu_sistema_actual(): nombre, código, versión y tipo de uso del sistema que
--     va en cada registro. Debe coincidir con SISTEMA_INFORMATICO_LA_SUITE (fiscal/verifactu/registro-xml.mjs).
--   * private.abc_verifactu_declaraciones: declaraciones firmadas, por entorno y versión, con
--     revisiones. Nunca se borran ni se cambian: una nueva revisión deja la anterior SUSTITUIDA.
--   * abc_verifactu_declaracion_leer(empresa, local): la declaración vigente de la versión en uso y el
--     historial. La puede leer quien cobra, opera la caja o gestiona el emisor del local.
--   * abc_verifactu_declaracion_firmar(empresa, local, entorno, datos, operación):
--       - PRUEBAS: con el permiso ABC_EMISOR_CAMBIAR del local (datos que pueden ser ficticios);
--       - PRODUCCION: solo el administrador de la plataforma (private.es_admin_plataforma()).
--     El sistema declarado (nombre, código, versión, solo VERI*FACTU, varios obligados) lo pone el
--     servidor: no se puede declarar otra versión que la que está en uso.
--   * private.abc_verifactu_declaracion_vigente(entorno): para el paso 6d, que bloqueará el envío a
--     producción si falta la declaración de la versión en uso.
--
-- No envía nada a la AEAT. No guarda ningún dato del productor: los escribe quien firma. Idempotente.

do $$
begin
  if to_regprocedure('private.abc_tiene_capacidad(text,text,text)') is null then
    raise exception 'f6b: falta private.abc_tiene_capacidad';
  end if;
end $$;

create or replace function private.abc_verifactu_sistema_actual()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'nombre', 'L&A Suite',
    'id', 'LA',
    'version', '1.0.0',
    'soloVerifactu', true,
    'multiOt', true);
$$;

create table if not exists private.abc_verifactu_declaraciones (
  id uuid primary key default gen_random_uuid(),
  entorno text not null,
  version_sistema text not null,
  revision integer not null,
  estado text not null default 'VIGENTE',
  datos jsonb not null,
  operation_id text not null,
  firmada_por uuid not null,
  firmada_at timestamptz not null default now(),
  sustituida_at timestamptz,
  constraint abc_verifactu_declaraciones_entorno_ck check (entorno in ('PRUEBAS', 'PRODUCCION')),
  constraint abc_verifactu_declaraciones_estado_ck check (estado in ('VIGENTE', 'SUSTITUIDA')),
  constraint abc_verifactu_declaraciones_sustituida_ck check ((estado = 'SUSTITUIDA') = (sustituida_at is not null)),
  constraint abc_verifactu_declaraciones_revision_ck check (revision >= 1),
  constraint abc_verifactu_declaraciones_revision_uq unique (entorno, version_sistema, revision),
  constraint abc_verifactu_declaraciones_operacion_uq unique (operation_id)
);
create unique index if not exists abc_verifactu_declaraciones_vigente_uq
  on private.abc_verifactu_declaraciones (entorno, version_sistema) where estado = 'VIGENTE';
alter table private.abc_verifactu_declaraciones enable row level security;
revoke all on table private.abc_verifactu_declaraciones from public, anon, authenticated;

-- Una declaración firmada no se cambia ni se borra: solo puede pasar de VIGENTE a SUSTITUIDA.
create or replace function private.abc_verifactu_declaraciones_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'abc_verifactu_declaracion_inmutable' using errcode = '42501';
  end if;
  if new.id is distinct from old.id or new.entorno is distinct from old.entorno
     or new.version_sistema is distinct from old.version_sistema or new.revision is distinct from old.revision
     or new.datos is distinct from old.datos or new.operation_id is distinct from old.operation_id
     or new.firmada_por is distinct from old.firmada_por or new.firmada_at is distinct from old.firmada_at
     or not (old.estado = 'VIGENTE' and new.estado = 'SUSTITUIDA') then
    raise exception 'abc_verifactu_declaracion_inmutable' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists abc_verifactu_declaraciones_inmutable on private.abc_verifactu_declaraciones;
create trigger abc_verifactu_declaraciones_inmutable
  before update or delete on private.abc_verifactu_declaraciones
  for each row execute function private.abc_verifactu_declaraciones_inmutable();

-- Texto limpio (espacios seguidos a uno) o nulo si no es texto.
create or replace function private.abc_verifactu_dr_texto(p jsonb, p_clave text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when pg_catalog.jsonb_typeof(p -> p_clave) = 'string'
              then pg_catalog.btrim(pg_catalog.regexp_replace(p ->> p_clave, '\s+', ' ', 'g')) end;
$$;

-- Normaliza y valida los datos que escribe quien firma. Devuelve { ok, datos } o { ok: false, campo }.
-- Mismas reglas que validarDeclaracion() en fiscal/verifactu/declaracion-responsable.mjs.
create or replace function private.abc_verifactu_declaracion_normalizar(p_entorno text, p_datos jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_sis jsonb := private.abc_verifactu_sistema_actual();
  v_s jsonb := coalesce(p_datos -> 'sistema', '{}'::jsonb);
  v_p jsonb := coalesce(p_datos -> 'productor', '{}'::jsonb);
  v_o jsonb := coalesce(p_datos -> 'productor' -> 'otroId', '{}'::jsonb);
  v_f jsonb := coalesce(p_datos -> 'firma', '{}'::jsonb);
  v_a jsonb := coalesce(p_datos -> 'anexo', '{}'::jsonb);
  v_componentes text := private.abc_verifactu_dr_texto(v_s, 'componentes');
  v_nombre text := private.abc_verifactu_dr_texto(v_p, 'nombre');
  v_nif text := pg_catalog.upper(coalesce(private.abc_verifactu_dr_texto(v_p, 'nif'), ''));
  v_direccion text := private.abc_verifactu_dr_texto(v_p, 'direccion');
  v_otro jsonb := null;
  v_fecha_txt text := private.abc_verifactu_dr_texto(v_f, 'fecha');
  v_fecha date;
  v_localidad text := private.abc_verifactu_dr_texto(v_f, 'localidad');
  v_pais text := private.abc_verifactu_dr_texto(v_f, 'pais');
  v_anexo jsonb := '{}'::jsonb;
  v_clave text;
  v_max integer;
  v_valor text;
begin
  if p_entorno is null or p_entorno not in ('PRUEBAS', 'PRODUCCION') or pg_catalog.jsonb_typeof(p_datos) is distinct from 'object' then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'entrada');
  end if;
  if v_componentes is null or pg_catalog.length(v_componentes) not between 20 and 4000 then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'd');
  end if;
  if v_nombre is null or pg_catalog.length(v_nombre) not between 3 and 120 then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'h');
  end if;
  if v_nif <> '' then
    if v_nif !~ '^[A-Z0-9]{9}$' then
      return pg_catalog.jsonb_build_object('ok', false, 'campo', 'i');
    end if;
  else
    if coalesce(v_o ->> 'tipo', '') not in ('02', '03', '04', '05', '06', '07')
       or pg_catalog.length(coalesce(private.abc_verifactu_dr_texto(v_o, 'numero'), '')) not between 1 and 20
       or pg_catalog.upper(coalesce(v_o ->> 'pais', '')) !~ '^[A-Z]{2}$'
       or pg_catalog.upper(v_o ->> 'pais') = 'ES' then
      return pg_catalog.jsonb_build_object('ok', false, 'campo', 'i');
    end if;
    v_otro := pg_catalog.jsonb_build_object('tipo', v_o ->> 'tipo', 'numero', private.abc_verifactu_dr_texto(v_o, 'numero'),
                                            'pais', pg_catalog.upper(v_o ->> 'pais'));
  end if;
  if v_direccion is null or pg_catalog.length(v_direccion) not between 10 and 300 then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'j');
  end if;
  if v_fecha_txt is null or v_fecha_txt !~ '^\d{4}-\d{2}-\d{2}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'l_fecha');
  end if;
  begin
    v_fecha := v_fecha_txt::date;
  exception when others then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'l_fecha');
  end;
  if pg_catalog.to_char(v_fecha, 'YYYY-MM-DD') <> v_fecha_txt or v_fecha < date '2024-10-29'
     or v_fecha > (pg_catalog.now() at time zone 'Europe/Madrid')::date then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'l_fecha');
  end if;
  if v_localidad is null or pg_catalog.length(v_localidad) not between 1 and 100
     or v_pais is null or pg_catalog.length(v_pais) not between 1 and 60 then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'l_lugar');
  end if;
  foreach v_clave in array array['contactos', 'web', 'especificaciones', 'otros'] loop
    v_max := case v_clave when 'contactos' then 500 when 'web' then 500 when 'especificaciones' then 4000 else 2000 end;
    v_valor := coalesce(private.abc_verifactu_dr_texto(v_a, v_clave), '');
    if pg_catalog.length(v_valor) > v_max then
      return pg_catalog.jsonb_build_object('ok', false, 'campo', 'anexo');
    end if;
    v_anexo := v_anexo || pg_catalog.jsonb_build_object(v_clave, v_valor);
  end loop;
  return pg_catalog.jsonb_build_object('ok', true, 'datos', pg_catalog.jsonb_build_object(
    'entorno', p_entorno,
    'sistema', pg_catalog.jsonb_build_object(
      'nombre', v_sis ->> 'nombre', 'id', v_sis ->> 'id', 'version', v_sis ->> 'version',
      'componentes', v_componentes,
      'soloVerifactu', (v_sis -> 'soloVerifactu'), 'multiOt', (v_sis -> 'multiOt'), 'tiposFirma', ''),
    'productor', pg_catalog.jsonb_build_object('nombre', v_nombre, 'nif', v_nif, 'otroId', v_otro, 'direccion', v_direccion),
    'firma', pg_catalog.jsonb_build_object('fecha', v_fecha_txt, 'localidad', v_localidad, 'pais', v_pais),
    'anexo', v_anexo));
end $$;

create or replace function private.abc_verifactu_dr_puede_firmar(p_empresa_id text, p_local_id text, p_entorno text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_admin boolean := false;
begin
  if auth.uid() is null then
    return false;
  end if;
  if p_entorno = 'PRUEBAS' then
    return p_empresa_id is not null and p_local_id is not null
       and private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR');
  end if;
  if p_entorno = 'PRODUCCION' and pg_catalog.to_regprocedure('private.es_admin_plataforma()') is not null then
    execute 'select private.es_admin_plataforma()' into v_admin;
    return coalesce(v_admin, false);
  end if;
  return false;
end $$;

create or replace function private.abc_verifactu_declaracion_vigente(p_entorno text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.abc_verifactu_declaraciones d
     where d.entorno = p_entorno and d.estado = 'VIGENTE'
       and d.version_sistema = private.abc_verifactu_sistema_actual() ->> 'version');
$$;

create or replace function public.abc_verifactu_declaracion_leer(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_sis jsonb := private.abc_verifactu_sistema_actual();
  v_vigentes jsonb := '{}'::jsonb;
  v_entorno text;
  v_fila jsonb;
  v_historial jsonb;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not (private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_COBRO_INICIAR')
             or private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_CAJA_OPERAR')
             or private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR')) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  foreach v_entorno in array array['PRUEBAS', 'PRODUCCION'] loop
    select pg_catalog.jsonb_build_object('id', d.id, 'revision', d.revision, 'version', d.version_sistema,
                                         'firmada_at', d.firmada_at, 'datos', d.datos)
      into v_fila
      from private.abc_verifactu_declaraciones d
     where d.entorno = v_entorno and d.estado = 'VIGENTE' and d.version_sistema = v_sis ->> 'version';
    v_vigentes := v_vigentes || pg_catalog.jsonb_build_object(v_entorno, v_fila);
    v_fila := null;
  end loop;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', h.id, 'entorno', h.entorno, 'version', h.version_sistema, 'revision', h.revision,
           'estado', h.estado, 'firmada_at', h.firmada_at, 'sustituida_at', h.sustituida_at, 'datos', h.datos)
           order by h.firmada_at desc, h.revision desc), '[]'::jsonb)
    into v_historial
    from (select * from private.abc_verifactu_declaraciones order by firmada_at desc, revision desc limit 50) h;
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'sistema', v_sis,
    'vigentes', v_vigentes,
    'historial', v_historial,
    'puede_firmar', pg_catalog.jsonb_build_object(
      'PRUEBAS', private.abc_verifactu_dr_puede_firmar(p_empresa_id, p_local_id, 'PRUEBAS'),
      'PRODUCCION', private.abc_verifactu_dr_puede_firmar(p_empresa_id, p_local_id, 'PRODUCCION')));
end $$;

create or replace function public.abc_verifactu_declaracion_firmar(
  p_empresa_id text, p_local_id text, p_entorno text, p_datos jsonb, p_operation_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_sis jsonb := private.abc_verifactu_sistema_actual();
  v_version text := v_sis ->> 'version';
  v_norm jsonb;
  v_previa private.abc_verifactu_declaraciones%rowtype;
  v_revision integer;
  v_id uuid;
begin
  if not private.abc_verifactu_dr_puede_firmar(p_empresa_id, p_local_id, p_entorno) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  if p_operation_id is null or pg_catalog.length(p_operation_id) not between 8 and 100 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  select * into v_previa from private.abc_verifactu_declaraciones d where d.operation_id = p_operation_id;
  if found then
    if v_previa.firmada_por = auth.uid() and v_previa.entorno = p_entorno then
      return pg_catalog.jsonb_build_object('ok', true, 'replayed', true, 'id', v_previa.id,
                                           'revision', v_previa.revision, 'version', v_previa.version_sistema, 'entorno', v_previa.entorno);
    end if;
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'OPERACION_DUPLICADA');
  end if;
  v_norm := private.abc_verifactu_declaracion_normalizar(p_entorno, p_datos);
  if not (v_norm ->> 'ok')::boolean then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'DATOS_INVALIDOS', 'campo', v_norm ->> 'campo');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('abc_verifactu_declaracion:' || p_entorno || ':' || v_version));
  update private.abc_verifactu_declaraciones d
     set estado = 'SUSTITUIDA', sustituida_at = pg_catalog.now()
   where d.entorno = p_entorno and d.version_sistema = v_version and d.estado = 'VIGENTE';
  select coalesce(max(d.revision), 0) + 1 into v_revision
    from private.abc_verifactu_declaraciones d
   where d.entorno = p_entorno and d.version_sistema = v_version;
  insert into private.abc_verifactu_declaraciones (entorno, version_sistema, revision, datos, operation_id, firmada_por)
  values (p_entorno, v_version, v_revision, v_norm -> 'datos', p_operation_id, auth.uid())
  returning id into v_id;
  return pg_catalog.jsonb_build_object('ok', true, 'replayed', false, 'id', v_id, 'revision', v_revision,
                                       'version', v_version, 'entorno', p_entorno);
end $$;

revoke all on function private.abc_verifactu_sistema_actual() from public, anon, authenticated;
revoke all on function private.abc_verifactu_declaraciones_inmutable() from public, anon, authenticated;
revoke all on function private.abc_verifactu_dr_texto(jsonb, text) from public, anon, authenticated;
revoke all on function private.abc_verifactu_declaracion_normalizar(text, jsonb) from public, anon, authenticated;
revoke all on function private.abc_verifactu_dr_puede_firmar(text, text, text) from public, anon, authenticated;
revoke all on function private.abc_verifactu_declaracion_vigente(text) from public, anon, authenticated;
grant execute on function private.abc_verifactu_declaracion_vigente(text) to service_role;
revoke all on function public.abc_verifactu_declaracion_leer(text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_declaracion_leer(text, text) to authenticated;
revoke all on function public.abc_verifactu_declaracion_firmar(text, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_declaracion_firmar(text, text, text, jsonb, text) to authenticated;

-- ===== 20261219200000_abc_verifactu_f6c_identidad_sistema_qa.sql =====
-- D6 · VERI*FACTU propio · paso 6c: identidad del sistema y del productor desde la configuración (QA).
--
-- Fuentes: Orden HAC/1177/2024, anexo, apartado 2.6 (datos del sistema informático en cada registro) y
-- art. 15.1.h)-i) (productor en la declaración responsable); XSD SuministroInformacion
-- (SistemaInformaticoType: NombreRazon, NIF, NombreSistemaInformatico ≤30, IdSistemaInformatico ≤2,
-- Version ≤50, NumeroInstalacion ≤100, TipoUsoPosibleSoloVerifactu, TipoUsoPosibleMultiOT, IndicadorMultiplesOT).
--
-- Qué añade:
--   * private.abc_verifactu_instalaciones: número de instalación por entorno (por defecto «1»).
--   * private.abc_verifactu_sistema_informatico(entorno): el bloque SistemaInformatico completo.
--       - Sistema: private.abc_verifactu_sistema_actual() (fase 6b) e instalación de la tabla anterior.
--       - Productor en PRUEBAS: private.abc_verifactu_fabricante_qa (fase 3b), como hasta ahora.
--       - Productor en PRODUCCION: el de la declaración responsable vigente de producción para la
--         versión en uso (fase 6b), solo si tiene NIF español. Sin ella devuelve nulo: el paso 6d no
--         enviará a producción sin identidad.
--   * abc_verifactu_qa_reclamar_lote y abc_verifactu_qa_exportar (definiciones de la fase 5b) devuelven
--     ese bloque completo en `sistema_informatico`. Nada más cambia en ellas.
--   * La declaración responsable guarda el tipo de productor (PERSONA_FISICA o ENTIDAD) para adaptar
--     el texto, como en el modelo de la AEAT.
--
-- La huella no incluye el bloque SistemaInformatico: la cadena no cambia. No guarda datos de ningún
-- productor. Idempotente.

do $$
begin
  if to_regclass('private.abc_verifactu_fabricante_qa') is null
     or to_regclass('private.abc_verifactu_declaraciones') is null
     or to_regprocedure('private.abc_verifactu_sistema_actual()') is null
     or to_regprocedure('public.abc_verifactu_qa_exportar(text,text,date,date,integer)') is null then
    raise exception 'f6c: faltan las fases 3b, 5b o 6b de VERI*FACTU';
  end if;
end $$;

create table if not exists private.abc_verifactu_instalaciones (
  entorno text primary key,
  numero_instalacion text not null,
  updated_at timestamptz not null default now(),
  constraint abc_verifactu_instalaciones_entorno_ck check (entorno in ('PRUEBAS', 'PRODUCCION')),
  constraint abc_verifactu_instalaciones_numero_ck check (pg_catalog.length(pg_catalog.btrim(numero_instalacion)) between 1 and 100)
);
alter table private.abc_verifactu_instalaciones enable row level security;
revoke all on table private.abc_verifactu_instalaciones from public, anon, authenticated;
insert into private.abc_verifactu_instalaciones (entorno, numero_instalacion)
values ('PRUEBAS', '1'), ('PRODUCCION', '1')
on conflict (entorno) do nothing;

create or replace function private.abc_verifactu_sistema_informatico(p_entorno text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_sis jsonb := private.abc_verifactu_sistema_actual();
  v_nif text;
  v_nombre text;
  v_instalacion text;
begin
  if p_entorno = 'PRUEBAS' then
    select f.nif, f.nombre_razon into v_nif, v_nombre
      from private.abc_verifactu_fabricante_qa f where f.entorno = 'PRUEBAS';
  elsif p_entorno = 'PRODUCCION' then
    select d.datos -> 'productor' ->> 'nif', d.datos -> 'productor' ->> 'nombre' into v_nif, v_nombre
      from private.abc_verifactu_declaraciones d
     where d.entorno = 'PRODUCCION' and d.estado = 'VIGENTE' and d.version_sistema = v_sis ->> 'version';
  else
    return null;
  end if;
  if v_nif is null or v_nif !~ '^[A-Z0-9]{9}$' or v_nombre is null or pg_catalog.btrim(v_nombre) = '' then
    return null;
  end if;
  select i.numero_instalacion into v_instalacion from private.abc_verifactu_instalaciones i where i.entorno = p_entorno;
  return pg_catalog.jsonb_build_object(
    'nif', v_nif,
    'nombre_razon', v_nombre,
    'nombre_sistema', v_sis ->> 'nombre',
    'id_sistema', v_sis ->> 'id',
    'version', v_sis ->> 'version',
    'numero_instalacion', coalesce(v_instalacion, '1'),
    'solo_verifactu', case when (v_sis ->> 'soloVerifactu')::boolean then 'S' else 'N' end,
    'multi_ot', case when (v_sis ->> 'multiOt')::boolean then 'S' else 'N' end,
    'indicador_multiples_ot', case when (v_sis ->> 'multiOt')::boolean then 'S' else 'N' end);
end $$;

-- Declaración responsable: también el tipo de productor (fase 6b + 6c). --------------------------------
create or replace function private.abc_verifactu_declaracion_normalizar(p_entorno text, p_datos jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_sis jsonb := private.abc_verifactu_sistema_actual();
  v_s jsonb := coalesce(p_datos -> 'sistema', '{}'::jsonb);
  v_p jsonb := coalesce(p_datos -> 'productor', '{}'::jsonb);
  v_o jsonb := coalesce(p_datos -> 'productor' -> 'otroId', '{}'::jsonb);
  v_f jsonb := coalesce(p_datos -> 'firma', '{}'::jsonb);
  v_a jsonb := coalesce(p_datos -> 'anexo', '{}'::jsonb);
  v_componentes text := private.abc_verifactu_dr_texto(v_s, 'componentes');
  v_nombre text := private.abc_verifactu_dr_texto(v_p, 'nombre');
  v_nif text := pg_catalog.upper(coalesce(private.abc_verifactu_dr_texto(v_p, 'nif'), ''));
  v_direccion text := private.abc_verifactu_dr_texto(v_p, 'direccion');
  v_tipo text := coalesce(v_p ->> 'tipo', '');
  v_otro jsonb := null;
  v_fecha_txt text := private.abc_verifactu_dr_texto(v_f, 'fecha');
  v_fecha date;
  v_localidad text := private.abc_verifactu_dr_texto(v_f, 'localidad');
  v_pais text := private.abc_verifactu_dr_texto(v_f, 'pais');
  v_anexo jsonb := '{}'::jsonb;
  v_clave text;
  v_max integer;
  v_valor text;
begin
  if p_entorno is null or p_entorno not in ('PRUEBAS', 'PRODUCCION') or pg_catalog.jsonb_typeof(p_datos) is distinct from 'object' then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'entrada');
  end if;
  if v_componentes is null or pg_catalog.length(v_componentes) not between 20 and 4000 then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'd');
  end if;
  if v_nombre is null or pg_catalog.length(v_nombre) not between 3 and 120 then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'h');
  end if;
  if v_tipo not in ('', 'PERSONA_FISICA', 'ENTIDAD') then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'h_tipo');
  end if;
  if v_nif <> '' then
    if v_nif !~ '^[A-Z0-9]{9}$' then
      return pg_catalog.jsonb_build_object('ok', false, 'campo', 'i');
    end if;
  else
    if coalesce(v_o ->> 'tipo', '') not in ('02', '03', '04', '05', '06', '07')
       or pg_catalog.length(coalesce(private.abc_verifactu_dr_texto(v_o, 'numero'), '')) not between 1 and 20
       or pg_catalog.upper(coalesce(v_o ->> 'pais', '')) !~ '^[A-Z]{2}$'
       or pg_catalog.upper(v_o ->> 'pais') = 'ES' then
      return pg_catalog.jsonb_build_object('ok', false, 'campo', 'i');
    end if;
    v_otro := pg_catalog.jsonb_build_object('tipo', v_o ->> 'tipo', 'numero', private.abc_verifactu_dr_texto(v_o, 'numero'),
                                            'pais', pg_catalog.upper(v_o ->> 'pais'));
  end if;
  if v_direccion is null or pg_catalog.length(v_direccion) not between 10 and 300 then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'j');
  end if;
  if v_fecha_txt is null or v_fecha_txt !~ '^\d{4}-\d{2}-\d{2}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'l_fecha');
  end if;
  begin
    v_fecha := v_fecha_txt::date;
  exception when others then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'l_fecha');
  end;
  if pg_catalog.to_char(v_fecha, 'YYYY-MM-DD') <> v_fecha_txt or v_fecha < date '2024-10-29'
     or v_fecha > (pg_catalog.now() at time zone 'Europe/Madrid')::date then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'l_fecha');
  end if;
  if v_localidad is null or pg_catalog.length(v_localidad) not between 1 and 100
     or v_pais is null or pg_catalog.length(v_pais) not between 1 and 60 then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'l_lugar');
  end if;
  foreach v_clave in array array['contactos', 'web', 'especificaciones', 'otros'] loop
    v_max := case v_clave when 'contactos' then 500 when 'web' then 500 when 'especificaciones' then 4000 else 2000 end;
    v_valor := coalesce(private.abc_verifactu_dr_texto(v_a, v_clave), '');
    if pg_catalog.length(v_valor) > v_max then
      return pg_catalog.jsonb_build_object('ok', false, 'campo', 'anexo');
    end if;
    v_anexo := v_anexo || pg_catalog.jsonb_build_object(v_clave, v_valor);
  end loop;
  return pg_catalog.jsonb_build_object('ok', true, 'datos', pg_catalog.jsonb_build_object(
    'entorno', p_entorno,
    'sistema', pg_catalog.jsonb_build_object(
      'nombre', v_sis ->> 'nombre', 'id', v_sis ->> 'id', 'version', v_sis ->> 'version',
      'componentes', v_componentes,
      'soloVerifactu', (v_sis -> 'soloVerifactu'), 'multiOt', (v_sis -> 'multiOt'), 'tiposFirma', ''),
    'productor', pg_catalog.jsonb_build_object('tipo', v_tipo, 'nombre', v_nombre, 'nif', v_nif, 'otroId', v_otro, 'direccion', v_direccion),
    'firma', pg_catalog.jsonb_build_object('fecha', v_fecha_txt, 'localidad', v_localidad, 'pais', v_pais),
    'anexo', v_anexo));
end $$;

-- Reclamar un lote y exportar: definiciones de la fase 5b con la identidad completa. -------------------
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
declare
  v_flujo public.abc_verifactu_flujo%rowtype;
  v_envio uuid;
  v_pendientes integer;
  v_corte bigint;
  v_disponibles integer;
  v_n integer;
  v_registros jsonb;
  v_ahora timestamptz := pg_catalog.clock_timestamp();
  v_fabricante jsonb;
  v_incidencia boolean;
  v_corte_incidencia bigint;
begin
  if p_empresa_id is null or p_entidad_fiscal_id is null or p_limite is null or p_limite < 1 or p_limite > 1000 then
    raise exception 'verifactu_parametros_invalidos';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('verifactu-envio:' || p_empresa_id || ':' || p_entidad_fiscal_id::text, 0));

  insert into public.abc_verifactu_flujo(empresa_id, entidad_fiscal_id)
  values (p_empresa_id, p_entidad_fiscal_id)
  on conflict do nothing;
  select * into v_flujo from public.abc_verifactu_flujo f
   where f.empresa_id = p_empresa_id and f.entidad_fiscal_id = p_entidad_fiscal_id
   for update;

  if v_flujo.detenido_motivo is not null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'DETENIDO', 'detalle', v_flujo.detenido_motivo);
  end if;

  if v_flujo.envio_en_curso is not null then
    if (select e.created_at from public.abc_verifactu_envios e where e.id = v_flujo.envio_en_curso) > v_ahora - interval '5 minutes' then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENVIO_EN_CURSO', 'envio_id', v_flujo.envio_en_curso);
    end if;
    -- Envío abandonado: no se sabe si la AEAT lo recibió.
    update public.abc_verifactu_envios
       set estado = 'SIN_RESPUESTA', outcome = 'UNKNOWN', respondido_at = v_ahora,
           error_resumen = 'Sin respuesta del trabajador en 5 minutos'
     where id = v_flujo.envio_en_curso and estado = 'EN_CURSO';
    -- Fase 5b: el envío abandonado también es una incidencia para sus registros.
    update public.abc_verifactu_envio_estado
       set estado = 'DESCONOCIDO', updated_at = v_ahora,
           incidencia = true, incidencia_desde = coalesce(incidencia_desde, v_ahora)
     where ultimo_envio_id = v_flujo.envio_en_curso and estado = 'EN_ENVIO';
    update public.abc_verifactu_flujo set envio_en_curso = null, updated_at = v_ahora
     where empresa_id = p_empresa_id and entidad_fiscal_id = p_entidad_fiscal_id;
  end if;

  select count(*) into v_pendientes from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
     and s.estado in ('PENDIENTE', 'DESCONOCIDO');
  if v_pendientes = 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PENDIENTES');
  end if;
  if v_flujo.no_antes_de is not null and v_ahora < v_flujo.no_antes_de and v_pendientes < 1000 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ESPERA', 'no_antes_de', v_flujo.no_antes_de,
                                         'pendientes', v_pendientes);
  end if;

  -- El lote se corta antes del segundo registro de una misma factura: ese irá en el envío siguiente.
  select min(c.secuencia) into v_corte
    from (
      select s.secuencia,
             pg_catalog.row_number() over (partition by s.num_serie_factura order by s.secuencia) as n
        from public.abc_verifactu_envio_estado s
       where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
         and s.estado in ('PENDIENTE', 'DESCONOCIDO')
    ) c
   where c.n > 1;
  -- Fase 5b: la marca Incidencia va en la cabecera del envío, así que un lote no mezcla registros
  -- con y sin incidencia. Manda el más antiguo; el resto irá en el envío siguiente.
  select s.incidencia into v_incidencia
    from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
     and s.estado in ('PENDIENTE', 'DESCONOCIDO')
   order by s.secuencia
   limit 1;
  select min(s.secuencia) into v_corte_incidencia
    from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
     and s.estado in ('PENDIENTE', 'DESCONOCIDO')
     and s.incidencia is distinct from v_incidencia;
  if v_corte_incidencia is not null and (v_corte is null or v_corte_incidencia < v_corte) then
    v_corte := v_corte_incidencia;
  end if;
  select count(*) into v_disponibles from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
     and s.estado in ('PENDIENTE', 'DESCONOCIDO')
     and (v_corte is null or s.secuencia < v_corte);

  v_n := least(v_disponibles, p_limite);
  insert into public.abc_verifactu_envios(empresa_id, entidad_fiscal_id, registros)
  values (p_empresa_id, p_entidad_fiscal_id, v_n)
  returning id into v_envio;

  with elegidos as (
    select s.registro_verifactu_id
      from public.abc_verifactu_envio_estado s
     where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = p_entidad_fiscal_id
       and s.estado in ('PENDIENTE', 'DESCONOCIDO')
       and (v_corte is null or s.secuencia < v_corte)
     order by s.secuencia
     limit v_n
     for update
  )
  update public.abc_verifactu_envio_estado s
     set estado = 'EN_ENVIO', ultimo_envio_id = v_envio, intentos = s.intentos + 1, updated_at = v_ahora
    from elegidos
   where s.registro_verifactu_id = elegidos.registro_verifactu_id;

  update public.abc_verifactu_flujo set envio_en_curso = v_envio, updated_at = v_ahora
   where empresa_id = p_empresa_id and entidad_fiscal_id = p_entidad_fiscal_id;

  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'registro_verifactu_id', r.id,
           'secuencia', r.secuencia,
           'tipo_registro', r.tipo_registro,
           'subsanacion', r.subsanacion,
           'rechazo_previo', r.rechazo_previo,
           'sin_registro_previo', r.sin_registro_previo,
           'id_emisor', r.id_emisor,
           'nombre_razon_emisor', r.nombre_razon_emisor,
           'num_serie_factura', r.num_serie_factura,
           'fecha_expedicion', r.fecha_expedicion,
           'tipo_factura', r.tipo_factura,
           'cuota_total', r.cuota_total,
           'importe_total', r.importe_total,
           'desglose', r.desglose,
           'huella_anterior', r.huella_anterior,
           'anterior', r.anterior,
           'fecha_hora_huso_gen', r.fecha_hora_huso_gen,
           'huella', r.huella) order by r.secuencia)
    into v_registros
    from public.abc_verifactu_envio_estado s
    join public.abc_verifactu_registros r on r.id = s.registro_verifactu_id
   where s.ultimo_envio_id = v_envio and s.estado = 'EN_ENVIO';

  -- Fase 6c: identidad completa del sistema desde la configuración (productor, versión, instalación…).
  v_fabricante := private.abc_verifactu_sistema_informatico('PRUEBAS');

  return pg_catalog.jsonb_build_object('ok', true, 'envio_id', v_envio, 'entorno', 'PRUEBAS', 'registros', v_registros,
                                       'sistema_informatico', v_fabricante, 'incidencia', coalesce(v_incidencia, false));
end $$;

create or replace function public.abc_verifactu_qa_exportar(
  p_empresa_id text,
  p_local_id text,
  p_desde date,
  p_hasta date,
  p_parte integer default 1
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entidad uuid;
  v_total integer;
  v_partes integer;
  v_registros jsonb;
  v_fabricante jsonb;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR') then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  if p_desde is null or p_hasta is null or p_desde > p_hasta or p_hasta - p_desde > 366
     or p_parte is null or p_parte < 1 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PERIODO_INVALIDO');
  end if;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id, p_local_id);
  if v_entidad is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_ENTIDAD_FISCAL');
  end if;

  select count(*) into v_total
    from public.abc_verifactu_registros r
   where r.empresa_id = p_empresa_id and r.entidad_fiscal_id = v_entidad and r.estado = 'ENCADENADO'
     and (r.created_at at time zone 'Europe/Madrid')::date between p_desde and p_hasta;
  if v_total = 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_REGISTROS');
  end if;
  v_partes := ((v_total + 999) / 1000)::integer;
  if p_parte > v_partes then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARTE_INEXISTENTE', 'partes', v_partes);
  end if;

  select pg_catalog.jsonb_agg(x.fila order by x.secuencia)
    into v_registros
    from (
      select r.secuencia,
             pg_catalog.jsonb_build_object(
               'registro_verifactu_id', r.id,
               'secuencia', r.secuencia,
               'tipo_registro', r.tipo_registro,
               'subsanacion', r.subsanacion,
               'rechazo_previo', r.rechazo_previo,
               'sin_registro_previo', r.sin_registro_previo,
               'id_emisor', r.id_emisor,
               'nombre_razon_emisor', r.nombre_razon_emisor,
               'num_serie_factura', r.num_serie_factura,
               'fecha_expedicion', r.fecha_expedicion,
               'tipo_factura', r.tipo_factura,
               'cuota_total', r.cuota_total,
               'importe_total', r.importe_total,
               'desglose', r.desglose,
               'huella_anterior', r.huella_anterior,
               'anterior', r.anterior,
               'fecha_hora_huso_gen', r.fecha_hora_huso_gen,
               'huella', r.huella,
               'estado', s.estado,
               'csv', s.csv,
               'codigo_error', s.codigo_error,
               'incidencia', s.incidencia) as fila
        from public.abc_verifactu_registros r
        left join public.abc_verifactu_envio_estado s on s.registro_verifactu_id = r.id
       where r.empresa_id = p_empresa_id and r.entidad_fiscal_id = v_entidad and r.estado = 'ENCADENADO'
         and (r.created_at at time zone 'Europe/Madrid')::date between p_desde and p_hasta
       order by r.secuencia
       offset (p_parte - 1) * 1000
       limit 1000
    ) x;

  -- Fase 6c: identidad completa del sistema desde la configuración (productor, versión, instalación…).
  v_fabricante := private.abc_verifactu_sistema_informatico('PRUEBAS');

  return pg_catalog.jsonb_build_object(
    'ok', true, 'entorno', 'PRUEBAS', 'total', v_total, 'parte', p_parte, 'partes', v_partes,
    'desde', p_desde, 'hasta', p_hasta, 'registros', v_registros, 'sistema_informatico', v_fabricante);
end $$;

revoke all on function private.abc_verifactu_sistema_informatico(text) from public, anon, authenticated;
grant execute on function private.abc_verifactu_sistema_informatico(text) to service_role;
revoke all on function private.abc_verifactu_declaracion_normalizar(text, jsonb) from public, anon, authenticated;
revoke all on function public.abc_verifactu_qa_reclamar_lote(text, uuid, integer) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_reclamar_lote(text, uuid, integer) to service_role;
revoke all on function public.abc_verifactu_qa_exportar(text, text, date, date, integer) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_exportar(text, text, date, date, integer) to authenticated;

-- ===== 20261219210000_abc_verifactu_f6d_produccion_barreras.sql =====
-- D6 · VERI*FACTU propio · paso 6d (parte 1): barreras para enviar a la AEAT de producción.
--
-- Decisión 2 del propietario (19/12): empezar con la opción A, certificado de cada negocio. El
-- certificado nunca entra en la base de datos: el propietario lo guarda como secretos del servidor
-- VERIFACTU_PROD_CERT_PEM_<REF> y VERIFACTU_PROD_KEY_PEM_<REF>; aquí solo se guarda <REF>.
--
-- Qué añade:
--   * private.abc_verifactu_produccion: interruptor general, APAGADO. Encenderlo exige al
--     administrador de la plataforma escribir «ACTIVAR PRODUCCION», un motivo y que exista la
--     identidad de producción (declaración responsable vigente de producción, paso 6c).
--   * private.abc_verifactu_obligados_produccion: cada negocio se activa por separado. Doble
--     confirmación: el administrador escribe a mano el NIF del negocio y debe coincidir con el de su
--     entidad fiscal. Si después cambia el NIF de la entidad, deja de enviarse.
--   * private.abc_verifactu_produccion_eventos: registro de cada cambio (quién, cuándo, motivo) e
--     idempotencia por operación.
--   * public.abc_verifactu_prod_reclamar_lote: el lote de producción. Comprueba todo lo anterior
--     ANTES de tocar la cola; si algo falla, no reclama nada. Reutiliza la cola de las fases 3 a 5b
--     y sustituye la identidad por la de producción.
--   * public.abc_verifactu_prod_autorizar_envio, _estado, _interruptor, _activar_obligado,
--     _desactivar_obligado: solo para el administrador de la plataforma.
--
-- No envía nada, no enciende nada y no guarda datos de ningún negocio ni del productor. Idempotente.

do $$
begin
  if to_regprocedure('private.abc_verifactu_sistema_informatico(text)') is null
     or to_regprocedure('public.abc_verifactu_qa_reclamar_lote(text,uuid,integer)') is null
     or to_regprocedure('private.es_admin_plataforma()') is null
     or to_regclass('public.entidades_fiscales') is null then
    raise exception 'f6d: faltan la fase 6c, la cola VERI*FACTU o el administrador de la plataforma';
  end if;
end $$;

create table if not exists private.abc_verifactu_produccion (
  id boolean primary key default true,
  activo boolean not null default false,
  cambiado_por uuid,
  cambiado_at timestamptz,
  motivo text,
  constraint abc_verifactu_produccion_unica_ck check (id)
);
alter table private.abc_verifactu_produccion enable row level security;
revoke all on table private.abc_verifactu_produccion from public, anon, authenticated;
insert into private.abc_verifactu_produccion (id, activo) values (true, false) on conflict (id) do nothing;

create table if not exists private.abc_verifactu_obligados_produccion (
  empresa_id text not null,
  entidad_fiscal_id uuid not null,
  nif text not null,
  certificado_ref text not null,
  estado text not null,
  activado_por uuid not null,
  activado_at timestamptz not null default now(),
  desactivado_por uuid,
  desactivado_at timestamptz,
  motivo text,
  primary key (empresa_id, entidad_fiscal_id),
  constraint abc_verifactu_obligados_produccion_nif_ck check (nif ~ '^[A-Z0-9]{9}$'),
  constraint abc_verifactu_obligados_produccion_ref_ck check (certificado_ref ~ '^[A-Z0-9_]{1,40}$'),
  constraint abc_verifactu_obligados_produccion_estado_ck check (estado in ('ACTIVO', 'DESACTIVADO'))
);
alter table private.abc_verifactu_obligados_produccion enable row level security;
revoke all on table private.abc_verifactu_obligados_produccion from public, anon, authenticated;

create table if not exists private.abc_verifactu_produccion_eventos (
  id bigint generated always as identity primary key,
  operation_id text not null unique,
  tipo text not null,
  empresa_id text,
  entidad_fiscal_id uuid,
  actor uuid not null,
  motivo text,
  resultado jsonb not null,
  created_at timestamptz not null default now(),
  constraint abc_verifactu_produccion_eventos_tipo_ck
    check (tipo in ('ENCENDER', 'APAGAR', 'ACTIVAR_OBLIGADO', 'DESACTIVAR_OBLIGADO'))
);
alter table private.abc_verifactu_produccion_eventos enable row level security;
revoke all on table private.abc_verifactu_produccion_eventos from public, anon, authenticated;

-- ¿Puede enviarse ya este obligado a producción? Lo usan reclamar y autorizar. -----------------------
create or replace function private.abc_verifactu_prod_listo(p_empresa_id text, p_entidad_fiscal_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_obligado private.abc_verifactu_obligados_produccion%rowtype;
  v_nif_entidad text;
begin
  if p_empresa_id is null or p_entidad_fiscal_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  if not coalesce((select p.activo from private.abc_verifactu_produccion p where p.id), false) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PRODUCCION_APAGADA');
  end if;
  select * into v_obligado from private.abc_verifactu_obligados_produccion o
   where o.empresa_id = p_empresa_id and o.entidad_fiscal_id = p_entidad_fiscal_id;
  if v_obligado.empresa_id is null or v_obligado.estado <> 'ACTIVO' then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'OBLIGADO_NO_ACTIVADO');
  end if;
  select pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)) into v_nif_entidad
    from public.entidades_fiscales e
   where e.id = p_entidad_fiscal_id and e.empresa_id = p_empresa_id;
  if v_nif_entidad is distinct from v_obligado.nif then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'NIF_CAMBIADO');
  end if;
  if private.abc_verifactu_sistema_informatico('PRODUCCION') is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_DECLARACION_PRODUCCION');
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'certificado_ref', v_obligado.certificado_ref);
end $$;

-- Lote de producción: primero las barreras, después la cola de siempre. ------------------------------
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
  v_lote := public.abc_verifactu_qa_reclamar_lote(p_empresa_id, p_entidad_fiscal_id, p_limite);
  if not coalesce((v_lote ->> 'ok')::boolean, false) then
    return v_lote;
  end if;
  return v_lote || pg_catalog.jsonb_build_object(
    'entorno', 'PRODUCCION',
    'sistema_informatico', private.abc_verifactu_sistema_informatico('PRODUCCION'),
    'certificado_ref', v_listo ->> 'certificado_ref');
end $$;

-- Envío manual pedido por el administrador desde su sesión. ------------------------------------------
create or replace function public.abc_verifactu_prod_autorizar_envio(p_empresa_id text, p_entidad_fiscal_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_listo jsonb;
begin
  if auth.uid() is null or not coalesce(private.es_admin_plataforma(), false) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  v_listo := private.abc_verifactu_prod_listo(p_empresa_id, p_entidad_fiscal_id);
  if not coalesce((v_listo ->> 'ok')::boolean, false) then
    return v_listo;
  end if;
  -- La referencia permite al trabajador comprobar que el certificado existe antes de tocar la cola.
  return pg_catalog.jsonb_build_object('ok', true, 'empresa_id', p_empresa_id, 'entidad_fiscal_id', p_entidad_fiscal_id,
                                       'certificado_ref', v_listo ->> 'certificado_ref');
end $$;

-- Estado para el administrador. Muestra solo el final del NIF. ---------------------------------------
create or replace function public.abc_verifactu_prod_estado()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not coalesce(private.es_admin_plataforma(), false) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'activo', coalesce((select p.activo from private.abc_verifactu_produccion p where p.id), false),
    'cambiado_at', (select p.cambiado_at from private.abc_verifactu_produccion p where p.id),
    'identidad_lista', private.abc_verifactu_sistema_informatico('PRODUCCION') is not null,
    'obligados', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'empresa_id', o.empresa_id,
               'entidad_fiscal_id', o.entidad_fiscal_id,
               'nombre_legal', e.nombre_legal,
               'nif_final', pg_catalog.right(o.nif, 3),
               'certificado_ref', o.certificado_ref,
               'estado', o.estado,
               'nif_coincide', pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)) is not distinct from o.nif,
               'activado_at', o.activado_at,
               'desactivado_at', o.desactivado_at) order by o.activado_at)
        from private.abc_verifactu_obligados_produccion o
        left join public.entidades_fiscales e on e.id = o.entidad_fiscal_id and e.empresa_id = o.empresa_id), '[]'::jsonb));
end $$;

-- Comprobaciones comunes de las operaciones del administrador. ---------------------------------------
create or replace function private.abc_verifactu_prod_operacion(p_operation_id text, p_motivo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_previo jsonb;
begin
  if auth.uid() is null or not coalesce(private.es_admin_plataforma(), false) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  if p_operation_id is null or pg_catalog.length(p_operation_id) not between 8 and 100 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  select ev.resultado into v_previo from private.abc_verifactu_produccion_eventos ev where ev.operation_id = p_operation_id;
  if v_previo is not null then
    return v_previo || pg_catalog.jsonb_build_object('replayed', true);
  end if;
  if p_motivo is null or pg_catalog.length(pg_catalog.btrim(p_motivo)) not between 3 and 300 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'MOTIVO_REQUERIDO');
  end if;
  return null;
end $$;

create or replace function public.abc_verifactu_prod_interruptor(
  p_activo boolean,
  p_confirmacion text,
  p_motivo text,
  p_operation_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_corte jsonb := private.abc_verifactu_prod_operacion(p_operation_id, p_motivo);
  v_resultado jsonb;
begin
  if v_corte is not null then return v_corte; end if;
  if p_activo is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  if p_activo then
    if p_confirmacion is distinct from 'ACTIVAR PRODUCCION' then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'CONFIRMACION_INCORRECTA');
    end if;
    if private.abc_verifactu_sistema_informatico('PRODUCCION') is null then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_DECLARACION_PRODUCCION');
    end if;
  end if;
  update private.abc_verifactu_produccion
     set activo = p_activo, cambiado_por = auth.uid(), cambiado_at = pg_catalog.now(), motivo = pg_catalog.btrim(p_motivo)
   where id;
  v_resultado := pg_catalog.jsonb_build_object('ok', true, 'activo', p_activo, 'replayed', false);
  insert into private.abc_verifactu_produccion_eventos(operation_id, tipo, actor, motivo, resultado)
  values (p_operation_id, case when p_activo then 'ENCENDER' else 'APAGAR' end, auth.uid(), pg_catalog.btrim(p_motivo), v_resultado);
  return v_resultado;
end $$;

create or replace function public.abc_verifactu_prod_activar_obligado(
  p_empresa_id text,
  p_entidad_fiscal_id uuid,
  p_nif_escrito text,
  p_certificado_ref text,
  p_motivo text,
  p_operation_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_corte jsonb := private.abc_verifactu_prod_operacion(p_operation_id, p_motivo);
  v_nif_entidad text;
  v_nif text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_nif_escrito, '')));
  v_ref text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_certificado_ref, '')));
  v_resultado jsonb;
begin
  if v_corte is not null then return v_corte; end if;
  if p_empresa_id is null or p_entidad_fiscal_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  select pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)) into v_nif_entidad
    from public.entidades_fiscales e
   where e.id = p_entidad_fiscal_id and e.empresa_id = p_empresa_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_NO_ENCONTRADA');
  end if;
  if v_nif_entidad is null or v_nif_entidad !~ '^[A-Z0-9]{9}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_SIN_NIF');
  end if;
  -- Segunda confirmación: el NIF se escribe a mano y tiene que ser el de la entidad.
  if v_nif <> v_nif_entidad then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'NIF_NO_COINCIDE');
  end if;
  if v_ref !~ '^[A-Z0-9_]{1,40}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'CERTIFICADO_REF_INVALIDA');
  end if;
  insert into private.abc_verifactu_obligados_produccion as o
    (empresa_id, entidad_fiscal_id, nif, certificado_ref, estado, activado_por, activado_at, motivo)
  values (p_empresa_id, p_entidad_fiscal_id, v_nif, v_ref, 'ACTIVO', auth.uid(), pg_catalog.now(), pg_catalog.btrim(p_motivo))
  on conflict (empresa_id, entidad_fiscal_id) do update
     set nif = excluded.nif, certificado_ref = excluded.certificado_ref, estado = 'ACTIVO',
         activado_por = excluded.activado_por, activado_at = excluded.activado_at,
         desactivado_por = null, desactivado_at = null, motivo = excluded.motivo;
  v_resultado := pg_catalog.jsonb_build_object('ok', true, 'estado', 'ACTIVO', 'certificado_ref', v_ref, 'replayed', false);
  insert into private.abc_verifactu_produccion_eventos(operation_id, tipo, empresa_id, entidad_fiscal_id, actor, motivo, resultado)
  values (p_operation_id, 'ACTIVAR_OBLIGADO', p_empresa_id, p_entidad_fiscal_id, auth.uid(), pg_catalog.btrim(p_motivo), v_resultado);
  return v_resultado;
end $$;

create or replace function public.abc_verifactu_prod_desactivar_obligado(
  p_empresa_id text,
  p_entidad_fiscal_id uuid,
  p_motivo text,
  p_operation_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_corte jsonb := private.abc_verifactu_prod_operacion(p_operation_id, p_motivo);
  v_resultado jsonb;
begin
  if v_corte is not null then return v_corte; end if;
  update private.abc_verifactu_obligados_produccion
     set estado = 'DESACTIVADO', desactivado_por = auth.uid(), desactivado_at = pg_catalog.now(), motivo = pg_catalog.btrim(p_motivo)
   where empresa_id = p_empresa_id and entidad_fiscal_id = p_entidad_fiscal_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'OBLIGADO_NO_ACTIVADO');
  end if;
  v_resultado := pg_catalog.jsonb_build_object('ok', true, 'estado', 'DESACTIVADO', 'replayed', false);
  insert into private.abc_verifactu_produccion_eventos(operation_id, tipo, empresa_id, entidad_fiscal_id, actor, motivo, resultado)
  values (p_operation_id, 'DESACTIVAR_OBLIGADO', p_empresa_id, p_entidad_fiscal_id, auth.uid(), pg_catalog.btrim(p_motivo), v_resultado);
  return v_resultado;
end $$;

revoke all on function private.abc_verifactu_prod_listo(text, uuid) from public, anon, authenticated;
revoke all on function private.abc_verifactu_prod_operacion(text, text) from public, anon, authenticated;
revoke all on function public.abc_verifactu_prod_reclamar_lote(text, uuid, integer) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_reclamar_lote(text, uuid, integer) to service_role;
revoke all on function public.abc_verifactu_prod_autorizar_envio(text, uuid) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_autorizar_envio(text, uuid) to authenticated;
revoke all on function public.abc_verifactu_prod_estado() from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_estado() to authenticated;
revoke all on function public.abc_verifactu_prod_interruptor(boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_interruptor(boolean, text, text, text) to authenticated;
revoke all on function public.abc_verifactu_prod_activar_obligado(text, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_activar_obligado(text, uuid, text, text, text, text) to authenticated;
revoke all on function public.abc_verifactu_prod_desactivar_obligado(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_desactivar_obligado(text, uuid, text, text) to authenticated;

-- ===== 20261219220000_abc_verifactu_f6d2_produccion_panel.sql =====
-- D6 · VERI*FACTU propio · paso 6d (parte 2): datos para la pantalla del administrador de producción.
--
-- Qué añade o cambia:
--   * public.abc_verifactu_prod_estado_local(empresa, local): para el administrador de la plataforma,
--     el estado de producción de la entidad fiscal activa de un local: interruptor, identidad de
--     producción, si el negocio está activado (con solo el final del NIF), si podría enviarse ya y
--     por qué no, cuántos registros esperan y los últimos cambios.
--   * private.abc_verifactu_prod_listo y public.abc_verifactu_prod_activar_obligado: una entidad
--     simulada (de pruebas) no se puede activar ni enviar a producción (ENTIDAD_SIMULADA). El resto
--     de las dos funciones no cambia.
--
-- No envía nada, no enciende nada y no guarda datos de ningún negocio ni del productor. Idempotente.

do $$
begin
  if to_regprocedure('private.abc_verifactu_prod_listo(text,uuid)') is null
     or to_regprocedure('public.abc_verifactu_prod_activar_obligado(text,uuid,text,text,text,text)') is null
     or to_regprocedure('private.abc_c05_entidad_para_local(text,text)') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'entidades_fiscales' and column_name = 'simulada') then
    raise exception 'f6d2: falta la parte 1 del paso 6d o la entidad fiscal C05';
  end if;
end $$;

-- ¿Puede enviarse ya este obligado a producción? (6d-2: añade ENTIDAD_SIMULADA) ------------------------
create or replace function private.abc_verifactu_prod_listo(p_empresa_id text, p_entidad_fiscal_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_obligado private.abc_verifactu_obligados_produccion%rowtype;
  v_nif_entidad text;
  v_simulada boolean;
begin
  if p_empresa_id is null or p_entidad_fiscal_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  if not coalesce((select p.activo from private.abc_verifactu_produccion p where p.id), false) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PRODUCCION_APAGADA');
  end if;
  select * into v_obligado from private.abc_verifactu_obligados_produccion o
   where o.empresa_id = p_empresa_id and o.entidad_fiscal_id = p_entidad_fiscal_id;
  if v_obligado.empresa_id is null or v_obligado.estado <> 'ACTIVO' then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'OBLIGADO_NO_ACTIVADO');
  end if;
  select pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)), coalesce(e.simulada, true) into v_nif_entidad, v_simulada
    from public.entidades_fiscales e
   where e.id = p_entidad_fiscal_id and e.empresa_id = p_empresa_id;
  if v_nif_entidad is distinct from v_obligado.nif then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'NIF_CAMBIADO');
  end if;
  -- 6d-2: una entidad simulada (de pruebas) nunca va a la AEAT de producción.
  if v_simulada then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_SIMULADA');
  end if;
  if private.abc_verifactu_sistema_informatico('PRODUCCION') is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_DECLARACION_PRODUCCION');
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'certificado_ref', v_obligado.certificado_ref);
end $$;

-- Activar un negocio (6d-2: añade ENTIDAD_SIMULADA) -------------------------------------------------
create or replace function public.abc_verifactu_prod_activar_obligado(
  p_empresa_id text,
  p_entidad_fiscal_id uuid,
  p_nif_escrito text,
  p_certificado_ref text,
  p_motivo text,
  p_operation_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_corte jsonb := private.abc_verifactu_prod_operacion(p_operation_id, p_motivo);
  v_nif_entidad text;
  v_simulada boolean;
  v_nif text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_nif_escrito, '')));
  v_ref text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_certificado_ref, '')));
  v_resultado jsonb;
begin
  if v_corte is not null then return v_corte; end if;
  if p_empresa_id is null or p_entidad_fiscal_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  select pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)), coalesce(e.simulada, true) into v_nif_entidad, v_simulada
    from public.entidades_fiscales e
   where e.id = p_entidad_fiscal_id and e.empresa_id = p_empresa_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_NO_ENCONTRADA');
  end if;
  -- 6d-2: una entidad simulada (de pruebas) no se puede activar para producción.
  if v_simulada then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_SIMULADA');
  end if;
  if v_nif_entidad is null or v_nif_entidad !~ '^[A-Z0-9]{9}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_SIN_NIF');
  end if;
  -- Segunda confirmación: el NIF se escribe a mano y tiene que ser el de la entidad.
  if v_nif <> v_nif_entidad then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'NIF_NO_COINCIDE');
  end if;
  if v_ref !~ '^[A-Z0-9_]{1,40}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'CERTIFICADO_REF_INVALIDA');
  end if;
  insert into private.abc_verifactu_obligados_produccion as o
    (empresa_id, entidad_fiscal_id, nif, certificado_ref, estado, activado_por, activado_at, motivo)
  values (p_empresa_id, p_entidad_fiscal_id, v_nif, v_ref, 'ACTIVO', auth.uid(), pg_catalog.now(), pg_catalog.btrim(p_motivo))
  on conflict (empresa_id, entidad_fiscal_id) do update
     set nif = excluded.nif, certificado_ref = excluded.certificado_ref, estado = 'ACTIVO',
         activado_por = excluded.activado_por, activado_at = excluded.activado_at,
         desactivado_por = null, desactivado_at = null, motivo = excluded.motivo;
  v_resultado := pg_catalog.jsonb_build_object('ok', true, 'estado', 'ACTIVO', 'certificado_ref', v_ref, 'replayed', false);
  insert into private.abc_verifactu_produccion_eventos(operation_id, tipo, empresa_id, entidad_fiscal_id, actor, motivo, resultado)
  values (p_operation_id, 'ACTIVAR_OBLIGADO', p_empresa_id, p_entidad_fiscal_id, auth.uid(), pg_catalog.btrim(p_motivo), v_resultado);
  return v_resultado;
end $$;

-- Estado de producción de un local, para la pantalla del administrador. ------------------------------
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
    'eventos', v_eventos);
end $$;

revoke all on function private.abc_verifactu_prod_listo(text, uuid) from public, anon, authenticated;
revoke all on function public.abc_verifactu_prod_activar_obligado(text, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_activar_obligado(text, uuid, text, text, text, text) to authenticated;
revoke all on function public.abc_verifactu_prod_estado_local(text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_estado_local(text, text) to authenticated;

-- ===== 20261219230000_abc_verifactu_f6d3_qr_auto_produccion.sql =====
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

-- ===== 20261219233000_abc_verifactu_f6d4_cadena_solo_activados.sql =====
-- D6 · VERI*FACTU propio · paso 6d (parte 4): la cadena solo para negocios activados en producción.
--
-- En una base solo de producción (private.abc_verifactu_produccion.solo_produccion), una emisión de un
-- negocio que no está activado para producción no genera registro VERI*FACTU. La cadena de cada negocio
-- empieza con la primera emisión después de activarlo: no se acumulan registros pendientes que se
-- enviarían de golpe a la AEAT al activarlo. En QA (solo_produccion falsa) no cambia nada.
--
-- Solo vuelve a crear private.abc_verifactu_registrar_alta (fase 2) con esa comprobación al principio;
-- el resto de la función es idéntico. No envía nada ni toca datos. Idempotente.

do $$
begin
  if to_regprocedure('private.abc_verifactu_registrar_alta()') is null
     or to_regprocedure('private.abc_verifactu_solo_produccion()') is null
     or to_regprocedure('private.abc_verifactu_en_produccion(text,uuid)') is null then
    raise exception 'f6d4: faltan la fase 2 o la parte 3 del paso 6d';
  end if;
end $$;

create or replace function private.abc_verifactu_registrar_alta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_motivo text;
  v_doc public.abc_c05_documentos_emitidos%rowtype;
  v_venta public.ventas_fiscales%rowtype;
  v_entidad public.entidades_fiscales%rowtype;
  v_anterior public.abc_verifactu_registros%rowtype;
  v_num_lineas integer;
  v_sin_pct integer;
  v_desglose jsonb;
  v_tipos integer;
  v_base numeric;
  v_cuota numeric;
  v_num_serie text;
  v_fecha_exp text;
  v_cuota_txt text;
  v_importe_txt text;
  v_fecha_hora text;
  v_cadena text;
  v_huella text;
begin
  if new.evento <> 'EMISION' then
    return null;
  end if;

  -- 6d-4: en una base solo de producción, un negocio sin activar no genera registros VERI*FACTU.
  -- Su cadena empieza al activarlo; así no se acumulan registros que saldrían de golpe a la AEAT.
  if private.abc_verifactu_solo_produccion()
     and not private.abc_verifactu_en_produccion(new.empresa_id, new.entidad_fiscal_id) then
    return null;
  end if;

  begin
    -- Cadena lineal por obligado, también con emisiones simultáneas.
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('verifactu:' || new.empresa_id || ':' || new.entidad_fiscal_id::text, 0)
    );

    select * into v_doc from public.abc_c05_documentos_emitidos d
     where d.id = new.documento_id and d.empresa_id = new.empresa_id;
    if found then
      select * into v_venta from public.ventas_fiscales v
       where v.empresa_id = new.empresa_id and v.id::text = v_doc.documento_origen_id;
    end if;
    select * into v_entidad from public.entidades_fiscales e
     where e.id = new.entidad_fiscal_id and e.empresa_id = new.empresa_id;

    if v_doc.id is null or v_venta.id is null then
      v_motivo := 'VENTA_NO_ENCONTRADA';
    elsif coalesce(v_venta.currency_code, '') <> 'EUR' then
      v_motivo := 'MONEDA_NO_EUR';
    elsif v_entidad.id is null or coalesce(v_entidad.identificador_fiscal, '') !~ '^[A-Z0-9]{9}$' then
      v_motivo := 'SIN_NIF';
    end if;

    if v_motivo is null then
      select count(*),
             count(*) filter (where coalesce(l.snapshot->>'impuesto_pct', '') !~ '^[0-9]+(\.[0-9]+)?$'
                                 or (l.snapshot->>'impuesto_pct')::numeric <= 0)
        into v_num_lineas, v_sin_pct
        from public.venta_fiscal_lineas l
       where l.empresa_id = new.empresa_id and l.venta_fiscal_id = v_venta.id;
      if v_num_lineas = 0 then
        v_motivo := 'SIN_LINEAS';
      elsif v_sin_pct > 0 then
        v_motivo := 'TIPO_IVA_NO_SOPORTADO';
      end if;
    end if;

    if v_motivo is null then
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'claveRegimen', '01',
               'calificacionOperacion', 'S1',
               'tipoImpositivo', private.abc_verifactu_importe(g.pct),
               'baseImponible', private.abc_verifactu_importe(g.base),
               'cuotaRepercutida', private.abc_verifactu_importe(g.cuota)) order by g.pct),
             count(*), sum(g.base), sum(g.cuota)
        into v_desglose, v_tipos, v_base, v_cuota
        from (
          select (l.snapshot->>'impuesto_pct')::numeric as pct,
                 sum(round(l.base, 2)) as base,
                 sum(round(l.impuesto, 2)) as cuota
            from public.venta_fiscal_lineas l
           where l.empresa_id = new.empresa_id and l.venta_fiscal_id = v_venta.id
           group by 1
        ) g;
      v_num_serie := v_doc.codigo_serie || '-' || pg_catalog.lpad(v_doc.numero::text, 6, '0');
      if v_tipos > 12 then
        v_motivo := 'DESGLOSE_DEMASIADO_GRANDE';
      elsif abs((v_base + v_cuota) - round(v_venta.total, 2)) > 0.01 then
        v_motivo := 'TOTALES_INCOHERENTES';
      elsif length(v_num_serie) > 60 or v_num_serie !~ '^[ -~]+$' then
        v_motivo := 'SERIE_DEMASIADO_LARGA';
      end if;
    end if;

    if v_motivo is not null then
      insert into public.abc_verifactu_registros(
        registro_id, empresa_id, entidad_fiscal_id, local_id, documento_id, estado, motivo_bloqueo
      ) values (
        new.id, new.empresa_id, new.entidad_fiscal_id, new.local_id, new.documento_id, 'BLOQUEADO', v_motivo
      );
      return null;
    end if;

    select * into v_anterior from public.abc_verifactu_registros r
     where r.empresa_id = new.empresa_id and r.entidad_fiscal_id = new.entidad_fiscal_id
       and r.estado = 'ENCADENADO'
     order by r.secuencia desc
     limit 1;

    v_fecha_exp := pg_catalog.to_char(coalesce(v_doc.emitido_at, new.created_at) at time zone 'Europe/Madrid', 'DD-MM-YYYY');
    v_cuota_txt := private.abc_verifactu_importe(v_cuota);
    v_importe_txt := private.abc_verifactu_importe(v_venta.total);
    v_fecha_hora := private.abc_verifactu_fecha_hora_huso(new.created_at);
    v_cadena := private.abc_verifactu_cadena_alta(
      v_entidad.identificador_fiscal, v_num_serie, v_fecha_exp, 'F2',
      v_cuota_txt, v_importe_txt, v_anterior.huella, v_fecha_hora
    );
    v_huella := private.abc_verifactu_huella(v_cadena);

    insert into public.abc_verifactu_registros(
      registro_id, empresa_id, entidad_fiscal_id, local_id, documento_id, estado, secuencia,
      id_emisor, nombre_razon_emisor, num_serie_factura, fecha_expedicion, tipo_factura,
      cuota_total, importe_total, desglose, huella_anterior, anterior, fecha_hora_huso_gen, cadena, huella
    ) values (
      new.id, new.empresa_id, new.entidad_fiscal_id, new.local_id, new.documento_id, 'ENCADENADO',
      coalesce(v_anterior.secuencia, 0) + 1,
      v_entidad.identificador_fiscal, v_entidad.nombre_legal, v_num_serie, v_fecha_exp, 'F2',
      v_cuota_txt, v_importe_txt, v_desglose, v_anterior.huella,
      case when v_anterior.id is null then null else pg_catalog.jsonb_build_object(
        'idEmisorFactura', v_anterior.id_emisor,
        'numSerieFactura', v_anterior.num_serie_factura,
        'fechaExpedicionFactura', v_anterior.fecha_expedicion) end,
      v_fecha_hora, v_cadena, v_huella
    );
  exception when others then
    -- Un fallo inesperado no impide la venta en QA: queda registrado para revisarlo.
    insert into public.abc_verifactu_registros(
      registro_id, empresa_id, entidad_fiscal_id, local_id, documento_id, estado, motivo_bloqueo
    ) values (
      new.id, new.empresa_id, new.entidad_fiscal_id, new.local_id, new.documento_id, 'BLOQUEADO',
      'ERROR_INTERNO:' || SQLSTATE
    );
  end;
  return null;
end $$;

revoke all on function private.abc_verifactu_registrar_alta() from public, anon, authenticated;

-- ===== 20261219236000_abc_verifactu_f6d5_exportar_produccion.sql =====
-- D6 · VERI*FACTU propio · paso 6d (parte 5): exportación de los registros de producción.
--
-- * public.abc_verifactu_prod_exportar: los registros VERI*FACTU de un negocio activado (o que lo estuvo)
--   para producción, con la identidad de producción del sistema (declaración responsable vigente), para
--   que el trabajador verifactu-worker construya el XML oficial de conservación. Lo puede pedir quien
--   puede cambiar el emisor fiscal del local, o el administrador de la plataforma.
-- * public.abc_verifactu_prod_negocio: si el negocio del local está activado para producción (para
--   mostrar la sección de exportación en la pantalla del negocio).
-- * public.abc_verifactu_qa_exportar: ya no exporta un negocio de producción ni en una base solo de
--   producción (lo haría con la identidad de pruebas).
--
-- No envía nada ni cambia datos. Idempotente.

do $$
begin
  if to_regprocedure('public.abc_verifactu_qa_exportar(text,text,date,date,integer)') is null
     or to_regprocedure('private.abc_verifactu_en_produccion(text,uuid)') is null
     or to_regprocedure('private.abc_verifactu_solo_produccion()') is null
     or to_regprocedure('private.abc_verifactu_sistema_informatico(text)') is null then
    raise exception 'f6d5: faltan la fase 6c o las partes 1 a 3 del paso 6d';
  end if;
end $$;

-- Exportación de pruebas (6d-5: nunca negocios de producción).
create or replace function public.abc_verifactu_qa_exportar(
  p_empresa_id text,
  p_local_id text,
  p_desde date,
  p_hasta date,
  p_parte integer default 1
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entidad uuid;
  v_total integer;
  v_partes integer;
  v_registros jsonb;
  v_fabricante jsonb;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR') then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  if p_desde is null or p_hasta is null or p_desde > p_hasta or p_hasta - p_desde > 366
     or p_parte is null or p_parte < 1 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PERIODO_INVALIDO');
  end if;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id, p_local_id);
  if v_entidad is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_ENTIDAD_FISCAL');
  end if;
  -- 6d-5: los registros de producción se exportan con su identidad de producción (abc_verifactu_prod_exportar).
  if private.abc_verifactu_solo_produccion() then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SOLO_PRODUCCION');
  end if;
  if private.abc_verifactu_en_produccion(p_empresa_id, v_entidad) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_EN_PRODUCCION');
  end if;

  select count(*) into v_total
    from public.abc_verifactu_registros r
   where r.empresa_id = p_empresa_id and r.entidad_fiscal_id = v_entidad and r.estado = 'ENCADENADO'
     and (r.created_at at time zone 'Europe/Madrid')::date between p_desde and p_hasta;
  if v_total = 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_REGISTROS');
  end if;
  v_partes := ((v_total + 999) / 1000)::integer;
  if p_parte > v_partes then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARTE_INEXISTENTE', 'partes', v_partes);
  end if;

  select pg_catalog.jsonb_agg(x.fila order by x.secuencia)
    into v_registros
    from (
      select r.secuencia,
             pg_catalog.jsonb_build_object(
               'registro_verifactu_id', r.id,
               'secuencia', r.secuencia,
               'tipo_registro', r.tipo_registro,
               'subsanacion', r.subsanacion,
               'rechazo_previo', r.rechazo_previo,
               'sin_registro_previo', r.sin_registro_previo,
               'id_emisor', r.id_emisor,
               'nombre_razon_emisor', r.nombre_razon_emisor,
               'num_serie_factura', r.num_serie_factura,
               'fecha_expedicion', r.fecha_expedicion,
               'tipo_factura', r.tipo_factura,
               'cuota_total', r.cuota_total,
               'importe_total', r.importe_total,
               'desglose', r.desglose,
               'huella_anterior', r.huella_anterior,
               'anterior', r.anterior,
               'fecha_hora_huso_gen', r.fecha_hora_huso_gen,
               'huella', r.huella,
               'estado', s.estado,
               'csv', s.csv,
               'codigo_error', s.codigo_error,
               'incidencia', s.incidencia) as fila
        from public.abc_verifactu_registros r
        left join public.abc_verifactu_envio_estado s on s.registro_verifactu_id = r.id
       where r.empresa_id = p_empresa_id and r.entidad_fiscal_id = v_entidad and r.estado = 'ENCADENADO'
         and (r.created_at at time zone 'Europe/Madrid')::date between p_desde and p_hasta
       order by r.secuencia
       offset (p_parte - 1) * 1000
       limit 1000
    ) x;

  -- Fase 6c: identidad completa del sistema desde la configuración (productor, versión, instalación…).
  v_fabricante := private.abc_verifactu_sistema_informatico('PRUEBAS');

  return pg_catalog.jsonb_build_object(
    'ok', true, 'entorno', 'PRUEBAS', 'total', v_total, 'parte', p_parte, 'partes', v_partes,
    'desde', p_desde, 'hasta', p_hasta, 'registros', v_registros, 'sistema_informatico', v_fabricante);
end $$;

-- Exportación de producción.
create or replace function public.abc_verifactu_prod_exportar(
  p_empresa_id text,
  p_local_id text,
  p_desde date,
  p_hasta date,
  p_parte integer default 1
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entidad uuid;
  v_total integer;
  v_partes integer;
  v_registros jsonb;
  v_fabricante jsonb;
  v_desde_activacion timestamptz;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not (private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR')
             or coalesce(private.es_admin_plataforma(), false)) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  if p_desde is null or p_hasta is null or p_desde > p_hasta or p_hasta - p_desde > 366
     or p_parte is null or p_parte < 1 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PERIODO_INVALIDO');
  end if;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id, p_local_id);
  if v_entidad is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_ENTIDAD_FISCAL');
  end if;
  -- Solo negocios que se han activado alguna vez para producción.
  select o.activado_at into v_desde_activacion
    from private.abc_verifactu_obligados_produccion o
   where o.empresa_id = p_empresa_id and o.entidad_fiscal_id = v_entidad;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'NO_PRODUCCION');
  end if;
  -- En una base solo de producción todos los registros son de producción (6d-4: solo se generan con el
  -- negocio activado). En QA, donde conviven con los de pruebas, solo los creados desde la activación.
  if private.abc_verifactu_solo_produccion() then
    v_desde_activacion := '-infinity';
  end if;
  v_fabricante := private.abc_verifactu_sistema_informatico('PRODUCCION');
  if v_fabricante is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_IDENTIDAD_PRODUCCION');
  end if;

  select count(*) into v_total
    from public.abc_verifactu_registros r
   where r.empresa_id = p_empresa_id and r.entidad_fiscal_id = v_entidad and r.estado = 'ENCADENADO'
     and (r.created_at at time zone 'Europe/Madrid')::date between p_desde and p_hasta
     and r.created_at >= v_desde_activacion;
  if v_total = 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_REGISTROS');
  end if;
  v_partes := ((v_total + 999) / 1000)::integer;
  if p_parte > v_partes then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARTE_INEXISTENTE', 'partes', v_partes);
  end if;

  select pg_catalog.jsonb_agg(x.fila order by x.secuencia)
    into v_registros
    from (
      select r.secuencia,
             pg_catalog.jsonb_build_object(
               'registro_verifactu_id', r.id,
               'secuencia', r.secuencia,
               'tipo_registro', r.tipo_registro,
               'subsanacion', r.subsanacion,
               'rechazo_previo', r.rechazo_previo,
               'sin_registro_previo', r.sin_registro_previo,
               'id_emisor', r.id_emisor,
               'nombre_razon_emisor', r.nombre_razon_emisor,
               'num_serie_factura', r.num_serie_factura,
               'fecha_expedicion', r.fecha_expedicion,
               'tipo_factura', r.tipo_factura,
               'cuota_total', r.cuota_total,
               'importe_total', r.importe_total,
               'desglose', r.desglose,
               'huella_anterior', r.huella_anterior,
               'anterior', r.anterior,
               'fecha_hora_huso_gen', r.fecha_hora_huso_gen,
               'huella', r.huella,
               'estado', s.estado,
               'csv', s.csv,
               'codigo_error', s.codigo_error,
               'incidencia', s.incidencia) as fila
        from public.abc_verifactu_registros r
        left join public.abc_verifactu_envio_estado s on s.registro_verifactu_id = r.id
       where r.empresa_id = p_empresa_id and r.entidad_fiscal_id = v_entidad and r.estado = 'ENCADENADO'
         and (r.created_at at time zone 'Europe/Madrid')::date between p_desde and p_hasta
         and r.created_at >= v_desde_activacion
       order by r.secuencia
       offset (p_parte - 1) * 1000
       limit 1000
    ) x;

  return pg_catalog.jsonb_build_object(
    'ok', true, 'entorno', 'PRODUCCION', 'total', v_total, 'parte', p_parte, 'partes', v_partes,
    'desde', p_desde, 'hasta', p_hasta, 'registros', v_registros, 'sistema_informatico', v_fabricante);
end $$;

create or replace function public.abc_verifactu_prod_negocio(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entidad uuid;
  v_o private.abc_verifactu_obligados_produccion%rowtype;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not (private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR')
             or coalesce(private.es_admin_plataforma(), false)) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id, p_local_id);
  if v_entidad is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_ENTIDAD_FISCAL');
  end if;
  select * into v_o from private.abc_verifactu_obligados_produccion o
   where o.empresa_id = p_empresa_id and o.entidad_fiscal_id = v_entidad;
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'en_produccion', coalesce(v_o.estado = 'ACTIVO', false),
    'alguna_vez', v_o.empresa_id is not null,
    'activado_at', v_o.activado_at,
    'desactivado_at', v_o.desactivado_at);
end $$;

revoke all on function public.abc_verifactu_qa_exportar(text, text, date, date, integer) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_exportar(text, text, date, date, integer) to authenticated;
revoke all on function public.abc_verifactu_prod_exportar(text, text, date, date, integer) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_exportar(text, text, date, date, integer) to authenticated;
revoke all on function public.abc_verifactu_prod_negocio(text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_negocio(text, text) to authenticated;

-- ===== Cierre: base solo de producción y comprobaciones =====
update private.abc_verifactu_produccion set solo_produccion = true where id;

do $$
begin
  if not coalesce((select p.solo_produccion and not p.activo from private.abc_verifactu_produccion p where p.id), false)
     or exists (select 1 from private.abc_verifactu_obligados_produccion)
     or exists (select 1 from public.abc_verifactu_registros)
     or exists (select 1 from vault.decrypted_secrets s where s.name in ('verifactu_qa_auto_token', 'verifactu_prod_url_trabajador', 'verifactu_prod_clave_publica'))
     or not exists (select 1 from vault.decrypted_secrets s where s.name = 'verifactu_prod_auto_token')
     or private.abc_verifactu_qa_url_trabajador() is not null
     or private.abc_verifactu_prod_auto_configurado() then
    raise exception 'VERIFACTU_PRODUCCION: el estado final no es el esperado (todo apagado y sin configurar)';
  end if;
  if (select pg_catalog.md5(pg_catalog.string_agg(pg_catalog.md5(pg_catalog.pg_get_functiondef(p.oid)), ',' order by p.oid::regprocedure::text collate "C"))
   from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind in ('f', 'p')) is distinct from '515ca49f9a43b5dd4595db0051f9c101' then
    raise exception 'VERIFACTU_PRODUCCION: las funciones no quedan como en el ensayo';
  end if;
end $$;

commit;
