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
