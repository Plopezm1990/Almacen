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
