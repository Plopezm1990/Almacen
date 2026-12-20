-- B2 · Funciones y tablas nuevas (igualar producción con QA)
--
-- YA APLICADA en producción el 12/12/2026, con autorización del propietario, desde APLICAR_B2_produccion.sql
-- (docs/rediseno/auditoria-tpv/igualar-qa-prod/). En QA todo esto ya existía. Texto aplicado: md5 869a3f97c1da1cd55f615b71e006ead7.
-- Esta migración es ese mismo texto, sin los dos candados de huella (solo valían para producción del 12/12),
-- sin los SET del volcado de pg_dump y con guardas para poder ejecutarse otra vez sin efecto:
-- IF NOT EXISTS en tablas e índices, y las restricciones y la identidad solo se añaden si faltan.
-- Generada por docs/rediseno/auditoria-tpv/igualar-qa-prod/herramientas/armar_migraciones_b1_b2.mjs.
-- Contrato: tests/rediseno/b1-b2-migraciones-produccion-contract.mjs.

set local check_function_bodies = off;

alter table public.empresas add column if not exists tipo_negocio text;

-- tablas nuevas (volcado de la estructura de QA)
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.12 (Ubuntu 17.12-1.pgdg24.04+1)
-- Dumped by pg_dump version 17.12 (Ubuntu 17.12-1.pgdg24.04+1)
















--
-- Name: abc_b07_cuentas_comerciales; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE IF NOT EXISTS private.abc_b07_cuentas_comerciales (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    provider_code text NOT NULL,
    provider_account_id text NOT NULL,
    empresa_id text NOT NULL,
    local_id text NOT NULL,
    secret_ref text NOT NULL,
    enabled boolean DEFAULT false NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT abc_b07_account_id_ck CHECK (((char_length(btrim(provider_account_id)) >= 1) AND (char_length(btrim(provider_account_id)) <= 240))),
    CONSTRAINT abc_b07_account_metadata_ck CHECK ((jsonb_typeof(metadata) = 'object'::text)),
    CONSTRAINT abc_b07_cuentas_comerciales_version_check CHECK ((version >= 1)),
    CONSTRAINT abc_b07_secret_ref_ck CHECK (((secret_ref ~ '^[A-Z][A-Z0-9_]{2,127}$'::text) AND (secret_ref !~~ 'SUPABASE_%'::text)))
);


--
-- Name: abc_b07_proveedores; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE IF NOT EXISTS private.abc_b07_proveedores (
    provider_code text NOT NULL,
    display_name text NOT NULL,
    adapter_key text DEFAULT 'GENERIC_HMAC'::text NOT NULL,
    signature_config jsonb NOT NULL,
    normalization_config jsonb NOT NULL,
    enabled boolean DEFAULT false NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    capture_mode text DEFAULT 'EXTERNAL_TERMINAL'::text NOT NULL,
    pci_review_status text DEFAULT 'PENDING_ACQUIRER'::text NOT NULL,
    CONSTRAINT abc_b07_adapter_key_ck CHECK ((adapter_key ~ '^[A-Z][A-Z0-9_]{1,63}$'::text)),
    CONSTRAINT abc_b07_normalization_config_ck CHECK (((jsonb_typeof(normalization_config) = 'object'::text) AND (normalization_config ?& ARRAY['event_id'::text, 'account_id'::text, 'reference'::text, 'amount'::text, 'currency'::text, 'status'::text]))),
    CONSTRAINT abc_b07_proveedores_version_check CHECK ((version >= 1)),
    CONSTRAINT abc_b07_provider_code_ck CHECK ((provider_code ~ '^[A-Z][A-Z0-9_]{1,63}$'::text)),
    CONSTRAINT abc_b07_provider_name_ck CHECK (((char_length(btrim(display_name)) >= 1) AND (char_length(btrim(display_name)) <= 160))),
    CONSTRAINT abc_b07_signature_config_ck CHECK (((jsonb_typeof(signature_config) = 'object'::text) AND (signature_config ?& ARRAY['location'::text, 'algorithm'::text, 'encoding'::text]) AND ((signature_config ->> 'location'::text) = ANY (ARRAY['HEADER'::text, 'QUERY'::text])) AND ((signature_config ->> 'algorithm'::text) = ANY (ARRAY['HMAC_SHA256'::text, 'HMAC_SHA512'::text, 'ASYMMETRIC'::text])) AND ((signature_config ->> 'encoding'::text) = ANY (ARRAY['HEX'::text, 'BASE64'::text, 'BASE64URL'::text])))),
    CONSTRAINT abc_b10_capture_mode_ck CHECK ((capture_mode = ANY (ARRAY['EXTERNAL_TERMINAL'::text, 'HOSTED_FIELDS'::text, 'HOSTED_REDIRECT'::text]))),
    CONSTRAINT abc_b10_pci_review_enable_ck CHECK (((enabled = false) OR (pci_review_status = 'APPROVED'::text))),
    CONSTRAINT abc_b10_pci_review_status_ck CHECK ((pci_review_status = ANY (ARRAY['PENDING_ACQUIRER'::text, 'APPROVED'::text])))
);


--
-- Name: abc_b07_eventos_proveedor; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS public.abc_b07_eventos_proveedor (
    id bigint NOT NULL,
    provider_code text NOT NULL,
    provider_account_id text NOT NULL,
    provider_event_id text NOT NULL,
    event_fingerprint text NOT NULL,
    provider_reference text NOT NULL,
    event_type text NOT NULL,
    status text NOT NULL,
    amount numeric(24,8) NOT NULL,
    currency text NOT NULL,
    occurred_at timestamp with time zone,
    payload jsonb NOT NULL,
    empresa_id text NOT NULL,
    local_id text NOT NULL,
    intento_id uuid,
    operation_id text NOT NULL,
    processing_status text DEFAULT 'RECIBIDO'::text NOT NULL,
    result jsonb,
    error_code text,
    conflict_count integer DEFAULT 0 NOT NULL,
    last_conflict_fingerprint text,
    last_conflict_payload jsonb,
    last_conflict_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    processed_at timestamp with time zone,
    CONSTRAINT abc_b07_event_account_ck CHECK (((char_length(btrim(provider_account_id)) >= 1) AND (char_length(btrim(provider_account_id)) <= 240))),
    CONSTRAINT abc_b07_event_fingerprint_ck CHECK ((event_fingerprint ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT abc_b07_event_id_ck CHECK (((char_length(btrim(provider_event_id)) >= 1) AND (char_length(btrim(provider_event_id)) <= 512))),
    CONSTRAINT abc_b07_event_operation_ck CHECK ((operation_id ~ '^abc\.b07\.[A-Za-z0-9]{64}$'::text)),
    CONSTRAINT abc_b07_event_payload_conflict_ck CHECK (((last_conflict_payload IS NULL) OR (jsonb_typeof(last_conflict_payload) = 'object'::text))),
    CONSTRAINT abc_b07_event_processing_ck CHECK ((((processing_status = 'RECIBIDO'::text) AND (processed_at IS NULL)) OR ((processing_status <> 'RECIBIDO'::text) AND (processed_at IS NOT NULL)))),
    CONSTRAINT abc_b07_event_provider_ck CHECK ((provider_code ~ '^[A-Z][A-Z0-9_]{1,63}$'::text)),
    CONSTRAINT abc_b07_event_reference_ck CHECK (((char_length(btrim(provider_reference)) >= 1) AND (char_length(btrim(provider_reference)) <= 240))),
    CONSTRAINT abc_b07_event_status_ck CHECK (((char_length(btrim(status)) >= 1) AND (char_length(btrim(status)) <= 96))),
    CONSTRAINT abc_b07_event_type_ck CHECK (((char_length(btrim(event_type)) >= 1) AND (char_length(btrim(event_type)) <= 96))),
    CONSTRAINT abc_b07_eventos_proveedor_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT abc_b07_eventos_proveedor_conflict_count_check CHECK ((conflict_count >= 0)),
    CONSTRAINT abc_b07_eventos_proveedor_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT abc_b07_eventos_proveedor_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text)),
    CONSTRAINT abc_b07_eventos_proveedor_processing_status_check CHECK ((processing_status = ANY (ARRAY['RECIBIDO'::text, 'APLICADO'::text, 'RECHAZADO'::text, 'IGNORADO'::text]))),
    CONSTRAINT abc_b10_b07_payload_sin_tarjeta_ck CHECK ((private.abc_b10_payload_sin_datos_tarjeta(payload) AND ((last_conflict_payload IS NULL) OR private.abc_b10_payload_sin_datos_tarjeta(last_conflict_payload))))
);


--
-- Name: abc_b07_eventos_proveedor_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

do $guarda$ begin
  if (select attidentity from pg_attribute where attrelid = 'public.abc_b07_eventos_proveedor'::regclass and attname = 'id') = '' then
    execute $ddl$ALTER TABLE public.abc_b07_eventos_proveedor ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.abc_b07_eventos_proveedor_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_disputas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS public.abc_b09_disputas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id text NOT NULL,
    local_id text NOT NULL,
    provider_code text NOT NULL,
    provider_account_id text NOT NULL,
    provider_dispute_reference text NOT NULL,
    provider_reason_code text,
    provider_line_reference text,
    liquidacion_linea_id uuid,
    pago_id uuid,
    intento_id uuid,
    payment_currency_code text NOT NULL,
    importe_disputado numeric(24,8) NOT NULL,
    estado text DEFAULT 'ABIERTA'::text NOT NULL,
    responsable_user_id uuid,
    documentacion jsonb DEFAULT '{}'::jsonb NOT NULL,
    provider_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    resolution_note text,
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    due_at timestamp with time zone,
    resolved_at timestamp with time zone,
    created_by uuid,
    CONSTRAINT abc_b09_disputa_account_ck CHECK (((char_length(btrim(provider_account_id)) >= 1) AND (char_length(btrim(provider_account_id)) <= 240))),
    CONSTRAINT abc_b09_disputa_amount_ck CHECK ((importe_disputado > (0)::numeric)),
    CONSTRAINT abc_b09_disputa_currency_ck CHECK ((payment_currency_code ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT abc_b09_disputa_docs_ck CHECK ((jsonb_typeof(documentacion) = 'object'::text)),
    CONSTRAINT abc_b09_disputa_link_pair_ck CHECK ((((pago_id IS NULL) AND (intento_id IS NULL)) OR ((pago_id IS NOT NULL) AND (intento_id IS NOT NULL)))),
    CONSTRAINT abc_b09_disputa_provider_ck CHECK ((provider_code ~ '^[A-Z][A-Z0-9_]{1,63}$'::text)),
    CONSTRAINT abc_b09_disputa_reference_ck CHECK (((char_length(btrim(provider_dispute_reference)) >= 1) AND (char_length(btrim(provider_dispute_reference)) <= 240))),
    CONSTRAINT abc_b09_disputa_resolution_ck CHECK ((((estado = ANY (ARRAY['CERRADA'::text, 'CANCELADA'::text, 'ACEPTADA'::text, 'RECHAZADA'::text])) AND (resolved_at IS NOT NULL)) OR ((estado = ANY (ARRAY['ABIERTA'::text, 'EN_INVESTIGACION'::text, 'REPRESENTADA'::text])) AND (resolved_at IS NULL)))),
    CONSTRAINT abc_b09_disputa_snapshot_ck CHECK ((jsonb_typeof(provider_snapshot) = 'object'::text)),
    CONSTRAINT abc_b09_disputa_state_ck CHECK ((estado = ANY (ARRAY['ABIERTA'::text, 'EN_INVESTIGACION'::text, 'ACEPTADA'::text, 'RECHAZADA'::text, 'REPRESENTADA'::text, 'CERRADA'::text, 'CANCELADA'::text])))
);


--
-- Name: abc_b09_liquidacion_lineas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS public.abc_b09_liquidacion_lineas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id text NOT NULL,
    local_id text NOT NULL,
    liquidacion_id uuid NOT NULL,
    provider_line_reference text NOT NULL,
    commercial_reference text,
    pago_id uuid,
    intento_id uuid,
    payment_currency_code text NOT NULL,
    importe_vendido numeric(24,8) DEFAULT 0 NOT NULL,
    importe_cobrado numeric(24,8) DEFAULT 0 NOT NULL,
    importe_devuelto numeric(24,8) DEFAULT 0 NOT NULL,
    importe_comision numeric(24,8) DEFAULT 0 NOT NULL,
    importe_liquidado numeric(24,8) DEFAULT 0 NOT NULL,
    estado text DEFAULT 'RECIBIDA'::text NOT NULL,
    provider_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT abc_b09_linea_amounts_ck CHECK (((importe_vendido >= (0)::numeric) AND (importe_cobrado >= (0)::numeric) AND (importe_devuelto >= (0)::numeric) AND (importe_comision >= (0)::numeric) AND (importe_liquidado >= (0)::numeric) AND (importe_devuelto <= importe_cobrado))),
    CONSTRAINT abc_b09_linea_currency_ck CHECK ((payment_currency_code ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT abc_b09_linea_link_pair_ck CHECK ((((pago_id IS NULL) AND (intento_id IS NULL)) OR ((pago_id IS NOT NULL) AND (intento_id IS NOT NULL)))),
    CONSTRAINT abc_b09_linea_reference_ck CHECK (((char_length(btrim(provider_line_reference)) >= 1) AND (char_length(btrim(provider_line_reference)) <= 240))),
    CONSTRAINT abc_b09_linea_snapshot_ck CHECK ((jsonb_typeof(provider_snapshot) = 'object'::text)),
    CONSTRAINT abc_b09_linea_state_ck CHECK ((estado = ANY (ARRAY['RECIBIDA'::text, 'VINCULADA'::text, 'NO_VINCULADA'::text, 'DISCREPANCIA'::text, 'EXCLUIDA'::text])))
);


--
-- Name: abc_b09_liquidaciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS public.abc_b09_liquidaciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id text NOT NULL,
    local_id text NOT NULL,
    provider_code text NOT NULL,
    provider_account_id text NOT NULL,
    settlement_reference text NOT NULL,
    currency_code text NOT NULL,
    periodo_desde date,
    periodo_hasta date,
    importe_vendido numeric(24,8) DEFAULT 0 NOT NULL,
    importe_cobrado numeric(24,8) DEFAULT 0 NOT NULL,
    importe_devuelto numeric(24,8) DEFAULT 0 NOT NULL,
    importe_comision numeric(24,8) DEFAULT 0 NOT NULL,
    importe_liquidado numeric(24,8) DEFAULT 0 NOT NULL,
    estado text DEFAULT 'RECIBIDA'::text NOT NULL,
    origen text DEFAULT 'SIMULADOR'::text NOT NULL,
    provider_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    source_operation_id text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    import_request_hash text,
    CONSTRAINT abc_b09_liq_account_ck CHECK (((char_length(btrim(provider_account_id)) >= 1) AND (char_length(btrim(provider_account_id)) <= 240))),
    CONSTRAINT abc_b09_liq_amounts_ck CHECK (((importe_vendido >= (0)::numeric) AND (importe_cobrado >= (0)::numeric) AND (importe_devuelto >= (0)::numeric) AND (importe_comision >= (0)::numeric) AND (importe_liquidado >= (0)::numeric) AND (importe_devuelto <= importe_cobrado))),
    CONSTRAINT abc_b09_liq_currency_ck CHECK ((currency_code ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT abc_b09_liq_import_hash_ck CHECK (((import_request_hash IS NULL) OR (import_request_hash ~ '^[0-9a-f]{64}$'::text))),
    CONSTRAINT abc_b09_liq_origin_ck CHECK ((origen = ANY (ARRAY['SIMULADOR'::text, 'PROVEEDOR'::text, 'IMPORTACION_AUTORIZADA'::text]))),
    CONSTRAINT abc_b09_liq_period_ck CHECK (((periodo_hasta IS NULL) OR (periodo_desde IS NULL) OR (periodo_hasta >= periodo_desde))),
    CONSTRAINT abc_b09_liq_provider_ck CHECK ((provider_code ~ '^[A-Z][A-Z0-9_]{1,63}$'::text)),
    CONSTRAINT abc_b09_liq_reference_ck CHECK (((char_length(btrim(settlement_reference)) >= 1) AND (char_length(btrim(settlement_reference)) <= 240))),
    CONSTRAINT abc_b09_liq_snapshot_ck CHECK ((jsonb_typeof(provider_snapshot) = 'object'::text)),
    CONSTRAINT abc_b09_liq_state_ck CHECK ((estado = ANY (ARRAY['RECIBIDA'::text, 'EN_CONCILIACION'::text, 'CONCILIADA'::text, 'CON_DISCREPANCIA'::text, 'CERRADA'::text, 'CANCELADA'::text])))
);


--
-- Name: abc_b09_operaciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS public.abc_b09_operaciones (
    operation_id text NOT NULL,
    empresa_id text NOT NULL,
    local_id text NOT NULL,
    command_type text NOT NULL,
    request_hash text NOT NULL,
    status text DEFAULT 'PROCESANDO'::text NOT NULL,
    resultado jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT abc_b09_op_hash_ck CHECK ((request_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT abc_b09_op_id_ck CHECK ((operation_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{7,199}$'::text)),
    CONSTRAINT abc_b09_op_state_ck CHECK ((((status = 'PROCESANDO'::text) AND (completed_at IS NULL) AND (resultado IS NULL)) OR ((status = 'COMPLETADA'::text) AND (completed_at IS NOT NULL) AND (resultado IS NOT NULL)))),
    CONSTRAINT abc_b09_op_status_ck CHECK ((status = ANY (ARRAY['PROCESANDO'::text, 'COMPLETADA'::text])))
);


--
-- Name: abc_fiscal_qr_documentos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS public.abc_fiscal_qr_documentos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id text NOT NULL,
    local_id text NOT NULL,
    venta_fiscal_id uuid NOT NULL,
    checkout_id uuid NOT NULL,
    documento_id uuid NOT NULL,
    operation_id text NOT NULL,
    modo text DEFAULT 'SIMULADOR'::text NOT NULL,
    estado text DEFAULT 'PREPARADO_SIMULADOR'::text NOT NULL,
    nif_emisor text NOT NULL,
    codigo_serie text NOT NULL,
    numero bigint NOT NULL,
    fecha_expedicion date NOT NULL,
    importe_total numeric(24,8) NOT NULL,
    qr_url text NOT NULL,
    qr_payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    registro_hash text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT abc_p18_qr_estado CHECK ((estado = ANY (ARRAY['PREPARADO_SIMULADOR'::text, 'ANULADO'::text]))),
    CONSTRAINT abc_p18_qr_hash CHECK ((registro_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT abc_p18_qr_importe CHECK ((importe_total >= (0)::numeric)),
    CONSTRAINT abc_p18_qr_modo CHECK ((modo = 'SIMULADOR'::text)),
    CONSTRAINT abc_p18_qr_nif CHECK ((NULLIF(btrim(nif_emisor), ''::text) IS NOT NULL)),
    CONSTRAINT abc_p18_qr_numero CHECK (((numero >= 1) AND (numero <= '9223372036854775807'::bigint))),
    CONSTRAINT abc_p18_qr_payload CHECK ((jsonb_typeof(qr_payload) = 'object'::text)),
    CONSTRAINT abc_p18_qr_serie CHECK ((codigo_serie ~ '^[A-Z0-9][A-Z0-9._/-]{0,19}$'::text))
);


--
-- Name: abc_vales_regalo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS public.abc_vales_regalo (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id text NOT NULL,
    local_id text NOT NULL,
    codigo text NOT NULL,
    importe_inicial numeric(24,8) NOT NULL,
    saldo_actual numeric(24,8) NOT NULL,
    estado text DEFAULT 'ACTIVO'::text NOT NULL,
    currency_code text DEFAULT 'EUR'::text NOT NULL,
    emitido_por uuid NOT NULL,
    emitido_operation_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT abc_vale_regalo_estado CHECK ((estado = ANY (ARRAY['ACTIVO'::text, 'AGOTADO'::text, 'ANULADO'::text]))),
    CONSTRAINT abc_vale_regalo_importe CHECK ((importe_inicial > (0)::numeric)),
    CONSTRAINT abc_vale_regalo_moneda CHECK ((currency_code ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT abc_vale_regalo_saldo CHECK (((saldo_actual >= (0)::numeric) AND (saldo_actual <= importe_inicial)))
);


--
-- Name: pm12_conteo_cierres; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS public.pm12_conteo_cierres (
    empresa_id text NOT NULL,
    local_id text NOT NULL,
    conteo_id text NOT NULL,
    conteo jsonb NOT NULL,
    responsable_id text NOT NULL,
    responsable_nombre text NOT NULL,
    actor_user_id uuid NOT NULL,
    cerrado_en timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: abc_b07_cuentas_comerciales abc_b07_account_provider_uq; Type: CONSTRAINT; Schema: private; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b07_account_provider_uq' and conrelid = 'private.abc_b07_cuentas_comerciales'::regclass) then
    execute $ddl$ALTER TABLE ONLY private.abc_b07_cuentas_comerciales
    ADD CONSTRAINT abc_b07_account_provider_uq UNIQUE (provider_code, provider_account_id)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b07_cuentas_comerciales abc_b07_cuentas_comerciales_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b07_cuentas_comerciales_pkey' and conrelid = 'private.abc_b07_cuentas_comerciales'::regclass) then
    execute $ddl$ALTER TABLE ONLY private.abc_b07_cuentas_comerciales
    ADD CONSTRAINT abc_b07_cuentas_comerciales_pkey PRIMARY KEY (id)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b07_proveedores abc_b07_proveedores_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b07_proveedores_pkey' and conrelid = 'private.abc_b07_proveedores'::regclass) then
    execute $ddl$ALTER TABLE ONLY private.abc_b07_proveedores
    ADD CONSTRAINT abc_b07_proveedores_pkey PRIMARY KEY (provider_code)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b07_eventos_proveedor abc_b07_eventos_proveedor_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b07_eventos_proveedor_pkey' and conrelid = 'public.abc_b07_eventos_proveedor'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b07_eventos_proveedor
    ADD CONSTRAINT abc_b07_eventos_proveedor_pkey PRIMARY KEY (id)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_disputas abc_b09_disputas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_disputas_pkey' and conrelid = 'public.abc_b09_disputas'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_disputas
    ADD CONSTRAINT abc_b09_disputas_pkey PRIMARY KEY (id)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_liquidacion_lineas abc_b09_liquidacion_lineas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_liquidacion_lineas_pkey' and conrelid = 'public.abc_b09_liquidacion_lineas'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_liquidacion_lineas
    ADD CONSTRAINT abc_b09_liquidacion_lineas_pkey PRIMARY KEY (id)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_liquidaciones abc_b09_liquidaciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_liquidaciones_pkey' and conrelid = 'public.abc_b09_liquidaciones'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_liquidaciones
    ADD CONSTRAINT abc_b09_liquidaciones_pkey PRIMARY KEY (id)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_operaciones abc_b09_operaciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_operaciones_pkey' and conrelid = 'public.abc_b09_operaciones'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_operaciones
    ADD CONSTRAINT abc_b09_operaciones_pkey PRIMARY KEY (operation_id)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_fiscal_qr_documentos abc_fiscal_qr_documentos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_fiscal_qr_documentos_pkey' and conrelid = 'public.abc_fiscal_qr_documentos'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_fiscal_qr_documentos
    ADD CONSTRAINT abc_fiscal_qr_documentos_pkey PRIMARY KEY (id)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_fiscal_qr_documentos abc_p18_qr_document_uq; Type: CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_p18_qr_document_uq' and conrelid = 'public.abc_fiscal_qr_documentos'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_fiscal_qr_documentos
    ADD CONSTRAINT abc_p18_qr_document_uq UNIQUE (empresa_id, local_id, documento_id)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_fiscal_qr_documentos abc_p18_qr_operation_uq; Type: CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_p18_qr_operation_uq' and conrelid = 'public.abc_fiscal_qr_documentos'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_fiscal_qr_documentos
    ADD CONSTRAINT abc_p18_qr_operation_uq UNIQUE (empresa_id, local_id, operation_id)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_fiscal_qr_documentos abc_p18_qr_sale_uq; Type: CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_p18_qr_sale_uq' and conrelid = 'public.abc_fiscal_qr_documentos'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_fiscal_qr_documentos
    ADD CONSTRAINT abc_p18_qr_sale_uq UNIQUE (empresa_id, local_id, venta_fiscal_id)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_vales_regalo abc_vale_regalo_codigo_uq; Type: CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_vale_regalo_codigo_uq' and conrelid = 'public.abc_vales_regalo'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_vales_regalo
    ADD CONSTRAINT abc_vale_regalo_codigo_uq UNIQUE (empresa_id, codigo)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_vales_regalo abc_vales_regalo_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_vales_regalo_pkey' and conrelid = 'public.abc_vales_regalo'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_vales_regalo
    ADD CONSTRAINT abc_vales_regalo_pkey PRIMARY KEY (id)$ddl$;
  end if;
end $guarda$;


--
-- Name: pm12_conteo_cierres pm12_conteo_cierres_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'pm12_conteo_cierres_pkey' and conrelid = 'public.pm12_conteo_cierres'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.pm12_conteo_cierres
    ADD CONSTRAINT pm12_conteo_cierres_pkey PRIMARY KEY (empresa_id, local_id, conteo_id)$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b07_cuentas_enabled_scope_idx; Type: INDEX; Schema: private; Owner: -
--

CREATE INDEX IF NOT EXISTS abc_b07_cuentas_enabled_scope_idx ON private.abc_b07_cuentas_comerciales USING btree (provider_code, empresa_id, local_id) WHERE enabled;


--
-- Name: abc_b07_proveedores_enabled_idx; Type: INDEX; Schema: private; Owner: -
--

CREATE INDEX IF NOT EXISTS abc_b07_proveedores_enabled_idx ON private.abc_b07_proveedores USING btree (provider_code) WHERE enabled;


--
-- Name: abc_b07_event_attempt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS abc_b07_event_attempt_idx ON public.abc_b07_eventos_proveedor USING btree (empresa_id, local_id, intento_id, created_at DESC);


--
-- Name: abc_b07_event_key_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS abc_b07_event_key_uq ON public.abc_b07_eventos_proveedor USING btree (provider_code, provider_account_id, provider_event_id);


--
-- Name: abc_b07_event_operation_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS abc_b07_event_operation_uq ON public.abc_b07_eventos_proveedor USING btree (empresa_id, local_id, operation_id);


--
-- Name: abc_b09_disputa_business_key_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS abc_b09_disputa_business_key_uq ON public.abc_b09_disputas USING btree (empresa_id, local_id, provider_code, provider_account_id, provider_dispute_reference);


--
-- Name: abc_b09_disputa_pago_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS abc_b09_disputa_pago_idx ON public.abc_b09_disputas USING btree (empresa_id, local_id, pago_id, intento_id, estado);


--
-- Name: abc_b09_disputa_scope_id_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS abc_b09_disputa_scope_id_uq ON public.abc_b09_disputas USING btree (empresa_id, local_id, id);


--
-- Name: abc_b09_disputa_state_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS abc_b09_disputa_state_idx ON public.abc_b09_disputas USING btree (empresa_id, local_id, estado, due_at);


--
-- Name: abc_b09_linea_pago_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS abc_b09_linea_pago_idx ON public.abc_b09_liquidacion_lineas USING btree (empresa_id, local_id, pago_id, intento_id);


--
-- Name: abc_b09_linea_provider_key_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS abc_b09_linea_provider_key_uq ON public.abc_b09_liquidacion_lineas USING btree (empresa_id, local_id, liquidacion_id, provider_line_reference);


--
-- Name: abc_b09_linea_scope_id_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS abc_b09_linea_scope_id_uq ON public.abc_b09_liquidacion_lineas USING btree (empresa_id, local_id, id);


--
-- Name: abc_b09_linea_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS abc_b09_linea_status_idx ON public.abc_b09_liquidacion_lineas USING btree (empresa_id, local_id, estado, created_at DESC);


--
-- Name: abc_b09_liq_business_key_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS abc_b09_liq_business_key_uq ON public.abc_b09_liquidaciones USING btree (empresa_id, local_id, provider_code, provider_account_id, settlement_reference, currency_code);


--
-- Name: abc_b09_liq_scope_id_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS abc_b09_liq_scope_id_uq ON public.abc_b09_liquidaciones USING btree (empresa_id, local_id, id);


--
-- Name: abc_b09_liq_source_operation_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS abc_b09_liq_source_operation_uq ON public.abc_b09_liquidaciones USING btree (empresa_id, local_id, source_operation_id) WHERE (source_operation_id IS NOT NULL);


--
-- Name: abc_b09_liq_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS abc_b09_liq_status_idx ON public.abc_b09_liquidaciones USING btree (empresa_id, local_id, estado, created_at DESC);


--
-- Name: abc_b09_op_scope_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS abc_b09_op_scope_created_idx ON public.abc_b09_operaciones USING btree (empresa_id, local_id, created_at DESC);


--
-- Name: abc_p18_qr_scope_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS abc_p18_qr_scope_created_idx ON public.abc_fiscal_qr_documentos USING btree (empresa_id, local_id, created_at DESC);


--
-- Name: abc_b07_cuentas_comerciales abc_b07_account_scope_fk; Type: FK CONSTRAINT; Schema: private; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b07_account_scope_fk' and conrelid = 'private.abc_b07_cuentas_comerciales'::regclass) then
    execute $ddl$ALTER TABLE ONLY private.abc_b07_cuentas_comerciales
    ADD CONSTRAINT abc_b07_account_scope_fk FOREIGN KEY (empresa_id, local_id) REFERENCES public.locales(empresa_id, id) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b07_cuentas_comerciales abc_b07_cuentas_comerciales_provider_code_fkey; Type: FK CONSTRAINT; Schema: private; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b07_cuentas_comerciales_provider_code_fkey' and conrelid = 'private.abc_b07_cuentas_comerciales'::regclass) then
    execute $ddl$ALTER TABLE ONLY private.abc_b07_cuentas_comerciales
    ADD CONSTRAINT abc_b07_cuentas_comerciales_provider_code_fkey FOREIGN KEY (provider_code) REFERENCES private.abc_b07_proveedores(provider_code) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b07_eventos_proveedor abc_b07_event_scope_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b07_event_scope_fk' and conrelid = 'public.abc_b07_eventos_proveedor'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b07_eventos_proveedor
    ADD CONSTRAINT abc_b07_event_scope_fk FOREIGN KEY (empresa_id, local_id) REFERENCES public.locales(empresa_id, id) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_disputas abc_b09_disputa_intento_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_disputa_intento_fk' and conrelid = 'public.abc_b09_disputas'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_disputas
    ADD CONSTRAINT abc_b09_disputa_intento_fk FOREIGN KEY (empresa_id, local_id, pago_id, intento_id, payment_currency_code) REFERENCES public.pago_intentos(empresa_id, local_id, pago_id, id, payment_currency_code) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_disputas abc_b09_disputa_linea_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_disputa_linea_fk' and conrelid = 'public.abc_b09_disputas'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_disputas
    ADD CONSTRAINT abc_b09_disputa_linea_fk FOREIGN KEY (empresa_id, local_id, liquidacion_linea_id) REFERENCES public.abc_b09_liquidacion_lineas(empresa_id, local_id, id) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_disputas abc_b09_disputa_pago_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_disputa_pago_fk' and conrelid = 'public.abc_b09_disputas'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_disputas
    ADD CONSTRAINT abc_b09_disputa_pago_fk FOREIGN KEY (empresa_id, local_id, pago_id, payment_currency_code) REFERENCES public.pagos(empresa_id, local_id, id, payment_currency_code) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_disputas abc_b09_disputa_scope_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_disputa_scope_fk' and conrelid = 'public.abc_b09_disputas'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_disputas
    ADD CONSTRAINT abc_b09_disputa_scope_fk FOREIGN KEY (empresa_id, local_id) REFERENCES public.locales(empresa_id, id) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_disputas abc_b09_disputas_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_disputas_created_by_fkey' and conrelid = 'public.abc_b09_disputas'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_disputas
    ADD CONSTRAINT abc_b09_disputas_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_disputas abc_b09_disputas_responsable_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_disputas_responsable_user_id_fkey' and conrelid = 'public.abc_b09_disputas'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_disputas
    ADD CONSTRAINT abc_b09_disputas_responsable_user_id_fkey FOREIGN KEY (responsable_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_liquidacion_lineas abc_b09_linea_intento_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_linea_intento_fk' and conrelid = 'public.abc_b09_liquidacion_lineas'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_liquidacion_lineas
    ADD CONSTRAINT abc_b09_linea_intento_fk FOREIGN KEY (empresa_id, local_id, pago_id, intento_id, payment_currency_code) REFERENCES public.pago_intentos(empresa_id, local_id, pago_id, id, payment_currency_code) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_liquidacion_lineas abc_b09_linea_liq_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_linea_liq_fk' and conrelid = 'public.abc_b09_liquidacion_lineas'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_liquidacion_lineas
    ADD CONSTRAINT abc_b09_linea_liq_fk FOREIGN KEY (empresa_id, local_id, liquidacion_id) REFERENCES public.abc_b09_liquidaciones(empresa_id, local_id, id) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_liquidacion_lineas abc_b09_linea_pago_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_linea_pago_fk' and conrelid = 'public.abc_b09_liquidacion_lineas'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_liquidacion_lineas
    ADD CONSTRAINT abc_b09_linea_pago_fk FOREIGN KEY (empresa_id, local_id, pago_id, payment_currency_code) REFERENCES public.pagos(empresa_id, local_id, id, payment_currency_code) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_liquidacion_lineas abc_b09_linea_scope_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_linea_scope_fk' and conrelid = 'public.abc_b09_liquidacion_lineas'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_liquidacion_lineas
    ADD CONSTRAINT abc_b09_linea_scope_fk FOREIGN KEY (empresa_id, local_id) REFERENCES public.locales(empresa_id, id) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_liquidaciones abc_b09_liq_scope_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_liq_scope_fk' and conrelid = 'public.abc_b09_liquidaciones'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_liquidaciones
    ADD CONSTRAINT abc_b09_liq_scope_fk FOREIGN KEY (empresa_id, local_id) REFERENCES public.locales(empresa_id, id) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_liquidaciones abc_b09_liquidaciones_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_liquidaciones_created_by_fkey' and conrelid = 'public.abc_b09_liquidaciones'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_liquidaciones
    ADD CONSTRAINT abc_b09_liquidaciones_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b09_operaciones abc_b09_op_scope_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_b09_op_scope_fk' and conrelid = 'public.abc_b09_operaciones'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_b09_operaciones
    ADD CONSTRAINT abc_b09_op_scope_fk FOREIGN KEY (empresa_id, local_id) REFERENCES public.locales(empresa_id, id) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_fiscal_qr_documentos abc_fiscal_qr_documentos_documento_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_fiscal_qr_documentos_documento_id_fkey' and conrelid = 'public.abc_fiscal_qr_documentos'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_fiscal_qr_documentos
    ADD CONSTRAINT abc_fiscal_qr_documentos_documento_id_fkey FOREIGN KEY (documento_id) REFERENCES public.abc_c05_documentos_emitidos(id) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_fiscal_qr_documentos abc_p18_qr_scope_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_p18_qr_scope_fk' and conrelid = 'public.abc_fiscal_qr_documentos'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.abc_fiscal_qr_documentos
    ADD CONSTRAINT abc_p18_qr_scope_fk FOREIGN KEY (empresa_id, local_id) REFERENCES public.locales(empresa_id, id) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: pm12_conteo_cierres pm12_conteo_cierres_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'pm12_conteo_cierres_actor_user_id_fkey' and conrelid = 'public.pm12_conteo_cierres'::regclass) then
    execute $ddl$ALTER TABLE ONLY public.pm12_conteo_cierres
    ADD CONSTRAINT pm12_conteo_cierres_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;


--
-- Name: abc_b07_cuentas_comerciales; Type: ROW SECURITY; Schema: private; Owner: -
--

ALTER TABLE private.abc_b07_cuentas_comerciales ENABLE ROW LEVEL SECURITY;

--
-- Name: abc_b07_proveedores; Type: ROW SECURITY; Schema: private; Owner: -
--

ALTER TABLE private.abc_b07_proveedores ENABLE ROW LEVEL SECURITY;

--
-- Name: abc_b07_eventos_proveedor; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.abc_b07_eventos_proveedor ENABLE ROW LEVEL SECURITY;

--
-- Name: abc_b09_disputas; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.abc_b09_disputas ENABLE ROW LEVEL SECURITY;

--
-- Name: abc_b09_liquidacion_lineas; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.abc_b09_liquidacion_lineas ENABLE ROW LEVEL SECURITY;

--
-- Name: abc_b09_liquidaciones; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.abc_b09_liquidaciones ENABLE ROW LEVEL SECURITY;

--
-- Name: abc_b09_operaciones; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.abc_b09_operaciones ENABLE ROW LEVEL SECURITY;

--
-- Name: abc_fiscal_qr_documentos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.abc_fiscal_qr_documentos ENABLE ROW LEVEL SECURITY;

--
-- Name: abc_fiscal_qr_documentos abc_p18_qr_select; Type: POLICY; Schema: public; Owner: -
--

drop policy if exists abc_p18_qr_select on public.abc_fiscal_qr_documentos;
CREATE POLICY abc_p18_qr_select ON public.abc_fiscal_qr_documentos FOR SELECT USING (private.la_tiene_local(empresa_id, local_id));


--
-- Name: abc_vales_regalo; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.abc_vales_regalo ENABLE ROW LEVEL SECURITY;

--
-- Name: pm12_conteo_cierres; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pm12_conteo_cierres ENABLE ROW LEVEL SECURITY;

--
-- Name: TABLE abc_b09_disputas; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.abc_b09_disputas TO service_role;


--
-- Name: TABLE abc_b09_liquidacion_lineas; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.abc_b09_liquidacion_lineas TO service_role;


--
-- Name: TABLE abc_b09_liquidaciones; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.abc_b09_liquidaciones TO service_role;


--
-- Name: TABLE abc_b09_operaciones; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.abc_b09_operaciones TO service_role;


--
-- Name: TABLE abc_fiscal_qr_documentos; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.abc_fiscal_qr_documentos TO authenticated;


--
-- PostgreSQL database dump complete
--



CREATE OR REPLACE FUNCTION public.abc_b07_obtener_configuracion(p_provider_code text, p_provider_account_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_provider_code text := upper(btrim(coalesce(p_provider_code, '')));
  v_provider_account_id text := btrim(coalesce(p_provider_account_id, ''));
  v_config jsonb;
begin
  if v_provider_code = '' or v_provider_account_id = '' then
    raise exception 'ABC_F4_B07_CONFIG_INVALIDA';
  end if;

  select jsonb_build_object(
    'provider_code', p.provider_code,
    'provider_account_id', c.provider_account_id,
    'adapter_key', p.adapter_key,
    'capture_mode', p.capture_mode,
    'signature_config', p.signature_config,
    'normalization_config', p.normalization_config,
    'secret_ref', c.secret_ref,
    'empresa_id', c.empresa_id,
    'local_id', c.local_id,
    'version', greatest(p.version, c.version)
  )
    into v_config
    from private.abc_b07_proveedores p
    join private.abc_b07_cuentas_comerciales c
      on c.provider_code = p.provider_code
   where p.provider_code = v_provider_code
     and c.provider_account_id = v_provider_account_id
     and p.enabled
     and c.enabled;

  return coalesce(v_config, '{}'::jsonb);
end;
$function$;
revoke all on function public.abc_b07_obtener_configuracion(text,text) from public, anon, authenticated, service_role;
grant execute on function public.abc_b07_obtener_configuracion(text,text) to service_role;

CREATE OR REPLACE FUNCTION public.abc_b07_procesar_evento(p_provider_code text, p_provider_account_id text, p_provider_event_id text, p_provider_reference text, p_event_type text, p_status text, p_amount numeric, p_currency text, p_occurred_at timestamp with time zone, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_provider_code text := upper(btrim(coalesce(p_provider_code, '')));
  v_account_id text := btrim(coalesce(p_provider_account_id, ''));
  v_event_id text := btrim(coalesce(p_provider_event_id, ''));
  v_reference text := btrim(coalesce(p_provider_reference, ''));
  v_event_type text := upper(btrim(coalesce(p_event_type, '')));
  v_status text := upper(btrim(coalesce(p_status, '')));
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_config jsonb;
  v_empresa_id text;
  v_local_id text;
  v_fingerprint text;
  v_operation_id text;
  v_intento public.pago_intentos%rowtype;
  v_event public.abc_b07_eventos_proveedor%rowtype;
  v_result jsonb;
  v_estado text;
  v_sqlstate text;
begin
  if v_provider_code = '' or v_account_id = '' or v_event_id = '' or v_reference = ''
     or v_event_type = '' or v_status = '' then
    raise exception 'abc_b07_evento_requerido';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'abc_b07_importe_invalido'; end if;
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'abc_b07_moneda_invalida'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or not private.abc_b07_payload_sin_tarjeta(p_payload) then
    raise exception 'abc_b07_payload_invalido';
  end if;

  v_config := public.abc_b07_obtener_configuracion(v_provider_code, v_account_id);
  if v_config = '{}'::jsonb then raise exception 'abc_b07_configuracion_no_encontrada'; end if;
  v_empresa_id := nullif(btrim(v_config->>'empresa_id'), '');
  v_local_id := nullif(btrim(v_config->>'local_id'), '');
  if v_empresa_id is null or v_local_id is null then
    raise exception 'abc_b07_ambito_servidor_invalido';
  end if;

  v_fingerprint := private.abc_request_hash(jsonb_build_object(
    'provider_code', v_provider_code,
    'provider_account_id', v_account_id,
    'provider_event_id', v_event_id,
    'provider_reference', v_reference,
    'event_type', v_event_type,
    'status', v_status,
    'amount', p_amount,
    'currency', v_currency,
    'occurred_at', p_occurred_at,
    'payload', p_payload
  ));
  v_operation_id := 'abc.b07.' || private.abc_request_hash(jsonb_build_object(
    'provider_code', v_provider_code,
    'provider_account_id', v_account_id,
    'provider_event_id', v_event_id
  ));

  insert into public.abc_b07_eventos_proveedor(
    provider_code,provider_account_id,provider_event_id,event_fingerprint,
    provider_reference,event_type,status,amount,currency,occurred_at,payload,
    empresa_id,local_id,operation_id
  ) values (
    v_provider_code,v_account_id,v_event_id,v_fingerprint,
    v_reference,v_event_type,v_status,p_amount,v_currency,p_occurred_at,p_payload,
    v_empresa_id,v_local_id,v_operation_id
  ) on conflict (provider_code,provider_account_id,provider_event_id) do nothing;

  select * into v_event
    from public.abc_b07_eventos_proveedor
   where provider_code=v_provider_code
     and provider_account_id=v_account_id
     and provider_event_id=v_event_id
   for update;
  if v_event.event_fingerprint <> v_fingerprint then
    update public.abc_b07_eventos_proveedor
       set conflict_count=conflict_count+1,
           last_conflict_fingerprint=v_fingerprint,
           last_conflict_payload=p_payload,
           last_conflict_at=now()
     where id=v_event.id;
    return jsonb_build_object(
      'ok',false,'conflict',true,'effect_applied',false,
      'error','provider_event_key_conflict','provider_event_id',v_event_id
    );
  end if;
  if v_event.processing_status <> 'RECIBIDO' then
    return coalesce(v_event.result, jsonb_build_object(
      'ok',true,'effect_applied',false,'provider_event_id',v_event_id
    )) || jsonb_build_object('replayed',true);
  end if;

  select i.* into v_intento
    from public.pago_intentos i
   where i.empresa_id=v_empresa_id
     and i.local_id=v_local_id
     and (i.provider_code is null or i.provider_code=v_provider_code)
     and i.provider_reference=v_reference
   order by i.started_at desc, i.id desc
   limit 1
   for update;
  if not found then
    v_result := jsonb_build_object(
      'ok',false,'effect_applied',false,'error','payment_attempt_not_linked',
      'provider_event_id',v_event_id
    );
    update public.abc_b07_eventos_proveedor
       set processing_status='RECHAZADO',result=v_result,error_code='PAYMENT_ATTEMPT_NOT_LINKED',processed_at=now()
     where id=v_event.id;
    return v_result;
  end if;

  if v_intento.payment_currency_code <> v_currency
     or v_intento.requested_amount <> p_amount then
    v_result := jsonb_build_object(
      'ok',false,'effect_applied',false,'error','payment_amount_or_currency_mismatch',
      'provider_event_id',v_event_id,'intento_id',v_intento.id
    );
    update public.abc_b07_eventos_proveedor
       set intento_id=v_intento.id,processing_status='RECHAZADO',result=v_result,
           error_code='PAYMENT_AMOUNT_OR_CURRENCY_MISMATCH',processed_at=now()
     where id=v_event.id;
    return v_result;
  end if;

  v_estado := case v_status
    when 'CONFIRMADO' then 'CONFIRMADO'
    when 'CAPTURED' then 'CONFIRMADO'
    when 'PAID' then 'CONFIRMADO'
    when 'SETTLED' then 'CONFIRMADO'
    when 'AUTORIZADO' then 'AUTORIZADO'
    when 'AUTHORIZED' then 'AUTORIZADO'
    when 'RECHAZADO' then 'RECHAZADO'
    when 'FAILED' then 'RECHAZADO'
    when 'DECLINED' then 'RECHAZADO'
    when 'CANCELADO' then 'CANCELADO'
    when 'CANCELLED' then 'CANCELADO'
    when 'VOIDED' then 'CANCELADO'
    else null
  end;
  if v_estado is null then
    v_result := jsonb_build_object(
      'ok',true,'effect_applied',false,'ignored',true,
      'error','provider_status_not_terminal','provider_event_id',v_event_id,
      'intento_id',v_intento.id
    );
    update public.abc_b07_eventos_proveedor
       set intento_id=v_intento.id,processing_status='IGNORADO',result=v_result,processed_at=now()
     where id=v_event.id;
    return v_result;
  end if;

  begin
    v_result := public.abc_resolver_intento(
      v_operation_id,v_empresa_id,v_local_id,v_intento.id,v_estado,
      v_provider_code,v_reference,
      case when v_estado in ('AUTORIZADO','CONFIRMADO') then p_amount else null end,
      case when v_estado='CONFIRMADO' then p_amount else null end,
      case when v_estado='CONFIRMADO' then p_amount else null end,
      jsonb_build_object('provider_event_id',v_event_id,'event_type',v_event_type,'payload',p_payload)
    );
  exception when others then
    get stacked diagnostics v_sqlstate = returned_sqlstate;
    v_result := jsonb_build_object(
      'ok',false,'effect_applied',false,'error','payment_transition_rejected',
      'provider_event_id',v_event_id,'intento_id',v_intento.id
    );
    update public.abc_b07_eventos_proveedor
       set intento_id=v_intento.id,processing_status='RECHAZADO',result=v_result,
           error_code='PAYMENT_TRANSITION_REJECTED_' || coalesce(v_sqlstate,'UNKNOWN'),processed_at=now()
     where id=v_event.id;
    return v_result;
  end;

  v_result := coalesce(v_result,'{}'::jsonb) || jsonb_build_object(
    'ok',true,'effect_applied',true,'provider_event_id',v_event_id,
    'intento_id',v_intento.id
  );
  update public.abc_b07_eventos_proveedor
     set intento_id=v_intento.id,processing_status='APLICADO',result=v_result,processed_at=now()
   where id=v_event.id;
  return v_result;
end;
$function$;
revoke all on function public.abc_b07_procesar_evento(text,text,text,text,text,text,numeric,text,timestamp with time zone,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.abc_b07_procesar_evento(text,text,text,text,text,text,numeric,text,timestamp with time zone,jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.abc_b09_importar_liquidacion(p_operation_id text, p_empresa_id text, p_local_id text, p_provider_code text, p_provider_account_id text, p_settlement_reference text, p_currency_code text, p_periodo_desde date, p_periodo_hasta date, p_importe_vendido numeric, p_importe_cobrado numeric, p_importe_devuelto numeric, p_importe_comision numeric, p_importe_liquidado numeric, p_origen text, p_provider_snapshot jsonb, p_source_operation_id text, p_lineas jsonb, p_disputas jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_claim jsonb;
  v_request jsonb;
  v_hash text;
  v_liquidacion public.abc_b09_liquidaciones%rowtype;
  v_linea jsonb;
  v_disputa jsonb;
  v_linea_id uuid;
  v_linked_linea public.abc_b09_liquidacion_lineas%rowtype;
  v_pago_id uuid;
  v_intento_id uuid;
  v_currency text;
  v_line_ref text;
  v_dispute_ref text;
  v_dispute_currency text;
  v_lineas_count integer := 0;
  v_disputas_count integer := 0;
  v_estado text;
begin
  perform private.abc_b09_requerir_service_role();
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array'
     or p_disputas is null or jsonb_typeof(p_disputas) <> 'array' then
    raise exception 'abc_b09_detalle_invalido';
  end if;
  if not exists (
    select 1 from public.locales l
     where l.empresa_id=p_empresa_id and l.id=p_local_id
  ) then
    raise exception 'abc_b09_contexto_no_encontrado';
  end if;

  v_request := jsonb_build_object(
    'empresa_id',p_empresa_id,'local_id',p_local_id,
    'provider_code',upper(btrim(coalesce(p_provider_code,''))),
    'provider_account_id',btrim(coalesce(p_provider_account_id,'')),
    'settlement_reference',btrim(coalesce(p_settlement_reference,'')),
    'currency_code',upper(btrim(coalesce(p_currency_code,''))),
    'periodo_desde',p_periodo_desde,'periodo_hasta',p_periodo_hasta,
    'importe_vendido',p_importe_vendido,'importe_cobrado',p_importe_cobrado,
    'importe_devuelto',p_importe_devuelto,'importe_comision',p_importe_comision,
    'importe_liquidado',p_importe_liquidado,'origen',p_origen,
    'provider_snapshot',coalesce(p_provider_snapshot,'{}'::jsonb),
    'source_operation_id',p_source_operation_id,
    'lineas',p_lineas,'disputas',p_disputas
  );
  v_hash := private.abc_request_hash(v_request);
  v_claim := private.abc_b09_iniciar_operacion(
    p_operation_id,p_empresa_id,p_local_id,'B09_IMPORTAR_LIQUIDACION',v_request
  );
  if (v_claim->>'replayed')::boolean then
    return coalesce(v_claim->'resultado','{}'::jsonb) || jsonb_build_object('replayed',true);
  end if;

  if p_source_operation_id is null or btrim(p_source_operation_id)='' then
    raise exception 'abc_b09_source_operation_requerido';
  end if;
  if exists (
    select 1 from public.abc_b09_liquidaciones
     where empresa_id=p_empresa_id and local_id=p_local_id
       and provider_code=upper(btrim(p_provider_code))
       and provider_account_id=btrim(p_provider_account_id)
       and settlement_reference=btrim(p_settlement_reference)
       and currency_code=upper(btrim(p_currency_code))
  ) then
    raise exception 'abc_b09_liquidacion_duplicada';
  end if;

  insert into public.abc_b09_liquidaciones(
    empresa_id,local_id,provider_code,provider_account_id,settlement_reference,
    currency_code,periodo_desde,periodo_hasta,importe_vendido,importe_cobrado,
    importe_devuelto,importe_comision,importe_liquidado,estado,origen,
    provider_snapshot,source_operation_id,import_request_hash
  ) values (
    p_empresa_id,p_local_id,upper(btrim(p_provider_code)),btrim(p_provider_account_id),
    btrim(p_settlement_reference),upper(btrim(p_currency_code)),p_periodo_desde,
    p_periodo_hasta,p_importe_vendido,p_importe_cobrado,p_importe_devuelto,
    p_importe_comision,p_importe_liquidado,'RECIBIDA',upper(btrim(p_origen)),
    coalesce(p_provider_snapshot,'{}'::jsonb),btrim(p_source_operation_id),v_hash
  ) returning * into v_liquidacion;

  for v_linea in select value from jsonb_array_elements(p_lineas) loop
    v_line_ref := nullif(btrim(v_linea->>'provider_line_reference'),'');
    if v_line_ref is null then raise exception 'abc_b09_linea_referencia_requerida'; end if;
    v_currency := upper(btrim(coalesce(nullif(v_linea->>'payment_currency_code',''),p_currency_code)));
    v_pago_id := nullif(v_linea->>'pago_id','')::uuid;
    v_intento_id := nullif(v_linea->>'intento_id','')::uuid;
    if (v_pago_id is null) <> (v_intento_id is null) then
      raise exception 'abc_b09_vinculo_incompleto';
    end if;
    if v_pago_id is not null then
      if not exists (
        select 1 from public.pagos p
         where p.empresa_id=p_empresa_id and p.local_id=p_local_id
           and p.id=v_pago_id and p.payment_currency_code=v_currency
      ) then raise exception 'abc_b09_pago_no_encontrado'; end if;
      if not exists (
        select 1 from public.pago_intentos i
         where i.empresa_id=p_empresa_id and i.local_id=p_local_id
           and i.id=v_intento_id and i.pago_id=v_pago_id
           and i.payment_currency_code=v_currency
      ) then raise exception 'abc_b09_intento_no_encontrado'; end if;
    end if;
    if jsonb_typeof(coalesce(v_linea->'provider_snapshot','{}'::jsonb)) <> 'object' then
      raise exception 'abc_b09_snapshot_linea_invalido';
    end if;
    insert into public.abc_b09_liquidacion_lineas(
      empresa_id,local_id,liquidacion_id,provider_line_reference,commercial_reference,
      pago_id,intento_id,payment_currency_code,importe_vendido,importe_cobrado,
      importe_devuelto,importe_comision,importe_liquidado,estado,provider_snapshot
    ) values (
      p_empresa_id,p_local_id,v_liquidacion.id,v_line_ref,
      nullif(btrim(v_linea->>'commercial_reference'),''),v_pago_id,v_intento_id,v_currency,
      coalesce(nullif(v_linea->>'importe_vendido',''),'0')::numeric,
      coalesce(nullif(v_linea->>'importe_cobrado',''),'0')::numeric,
      coalesce(nullif(v_linea->>'importe_devuelto',''),'0')::numeric,
      coalesce(nullif(v_linea->>'importe_comision',''),'0')::numeric,
      coalesce(nullif(v_linea->>'importe_liquidado',''),'0')::numeric,
      case when v_pago_id is null then 'NO_VINCULADA' else 'VINCULADA' end,
      coalesce(v_linea->'provider_snapshot','{}'::jsonb)
    ) returning id into v_linea_id;
    v_lineas_count := v_lineas_count + 1;
  end loop;

  for v_disputa in select value from jsonb_array_elements(p_disputas) loop
    v_dispute_ref := nullif(btrim(v_disputa->>'provider_dispute_reference'),'');
    if v_dispute_ref is null then raise exception 'abc_b09_disputa_referencia_requerida'; end if;
    v_dispute_currency := upper(btrim(coalesce(nullif(v_disputa->>'payment_currency_code',''),p_currency_code)));
    if jsonb_typeof(coalesce(v_disputa->'documentacion','{}'::jsonb)) <> 'object'
       or jsonb_typeof(coalesce(v_disputa->'provider_snapshot','{}'::jsonb)) <> 'object' then
      raise exception 'abc_b09_documentacion_invalida';
    end if;
    v_linked_linea := null;
    if nullif(btrim(v_disputa->>'provider_line_reference'),'') is not null then
      select * into v_linked_linea
        from public.abc_b09_liquidacion_lineas
       where liquidacion_id=v_liquidacion.id
         and provider_line_reference=btrim(v_disputa->>'provider_line_reference');
      if not found then raise exception 'abc_b09_linea_disputa_no_encontrada'; end if;
    end if;
    v_pago_id := nullif(v_disputa->>'pago_id','')::uuid;
    v_intento_id := nullif(v_disputa->>'intento_id','')::uuid;
    v_pago_id := coalesce(v_pago_id,v_linked_linea.pago_id);
    v_intento_id := coalesce(v_intento_id,v_linked_linea.intento_id);
    if (v_pago_id is null) <> (v_intento_id is null) then
      raise exception 'abc_b09_vinculo_disputa_incompleto';
    end if;
    if v_pago_id is not null and not exists (
      select 1 from public.pago_intentos i
       where i.empresa_id=p_empresa_id and i.local_id=p_local_id
         and i.id=v_intento_id and i.pago_id=v_pago_id
         and i.payment_currency_code=v_dispute_currency
    ) then raise exception 'abc_b09_intento_disputa_no_encontrado'; end if;
    v_estado := upper(coalesce(nullif(btrim(v_disputa->>'estado'),''),'ABIERTA'));
    insert into public.abc_b09_disputas(
      empresa_id,local_id,provider_code,provider_account_id,provider_dispute_reference,
      provider_reason_code,provider_line_reference,liquidacion_linea_id,pago_id,intento_id,
      payment_currency_code,importe_disputado,estado,responsable_user_id,documentacion,
      provider_snapshot,resolution_note,resolved_at
    ) values (
      p_empresa_id,p_local_id,upper(btrim(p_provider_code)),btrim(p_provider_account_id),
      v_dispute_ref,
      nullif(btrim(v_disputa->>'provider_reason_code'),''),
      nullif(btrim(v_disputa->>'provider_line_reference'),''),
      nullif(v_linked_linea.id::text,'')::uuid,v_pago_id,v_intento_id,v_dispute_currency,
      coalesce(nullif(v_disputa->>'importe_disputado',''),'0')::numeric,v_estado,
      nullif(v_disputa->>'responsable_user_id','')::uuid,
      coalesce(v_disputa->'documentacion','{}'::jsonb),
      coalesce(v_disputa->'provider_snapshot','{}'::jsonb),
      nullif(v_disputa->>'resolution_note',''),
      nullif(v_disputa->>'resolved_at','')::timestamptz
    );
    v_disputas_count := v_disputas_count + 1;
  end loop;

  return private.abc_b09_completar_operacion(
    p_operation_id,
    jsonb_build_object(
      'ok',true,'replayed',false,'liquidacion',to_jsonb(v_liquidacion),
      'lineas_importadas',v_lineas_count,'disputas_importadas',v_disputas_count
    )
  );
end;
$function$;
revoke all on function public.abc_b09_importar_liquidacion(text,text,text,text,text,text,text,date,date,numeric,numeric,numeric,numeric,numeric,text,jsonb,text,jsonb,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.abc_b09_importar_liquidacion(text,text,text,text,text,text,text,date,date,numeric,numeric,numeric,numeric,numeric,text,jsonb,text,jsonb,jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.abc_b09_resolver_disputa(p_operation_id text, p_empresa_id text, p_local_id text, p_disputa_id uuid, p_estado text, p_responsable_user_id uuid, p_resolution_note text, p_documentacion jsonb, p_resolved_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_claim jsonb;
  v_disputa public.abc_b09_disputas%rowtype;
  v_estado text := upper(btrim(coalesce(p_estado,'')));
begin
  perform private.abc_b09_requerir_service_role();
  if v_estado not in ('ABIERTA','EN_INVESTIGACION','ACEPTADA','RECHAZADA','REPRESENTADA','CERRADA','CANCELADA') then
    raise exception 'abc_b09_estado_disputa_invalido';
  end if;
  if p_documentacion is null or jsonb_typeof(p_documentacion) <> 'object' then
    raise exception 'abc_b09_documentacion_invalida';
  end if;
  if v_estado in ('CERRADA','CANCELADA','ACEPTADA','RECHAZADA') and p_resolved_at is null then
    raise exception 'abc_b09_resolved_at_requerido';
  end if;
  if v_estado in ('ABIERTA','EN_INVESTIGACION','REPRESENTADA') and p_resolved_at is not null then
    raise exception 'abc_b09_resolved_at_no_permitido';
  end if;
  if p_responsable_user_id is null then raise exception 'abc_b09_responsable_requerido'; end if;
  v_claim := private.abc_b09_iniciar_operacion(
    p_operation_id,p_empresa_id,p_local_id,'B09_RESOLVER_DISPUTA',
    jsonb_build_object(
      'disputa_id',p_disputa_id,'estado',v_estado,'responsable_user_id',p_responsable_user_id,
      'resolution_note',p_resolution_note,'documentacion',p_documentacion,'resolved_at',p_resolved_at
    )
  );
  if (v_claim->>'replayed')::boolean then
    return coalesce(v_claim->'resultado','{}'::jsonb) || jsonb_build_object('replayed',true);
  end if;
  select * into v_disputa
    from public.abc_b09_disputas
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_disputa_id
   for update;
  if not found then raise exception 'abc_b09_disputa_no_encontrada'; end if;
  update public.abc_b09_disputas
     set estado=v_estado,responsable_user_id=p_responsable_user_id,
         resolution_note=nullif(btrim(coalesce(p_resolution_note,'')),''),
         documentacion=p_documentacion,resolved_at=p_resolved_at
   where id=p_disputa_id;
  update public.abc_b09_liquidaciones l
     set estado=case when exists (
       select 1 from public.abc_b09_disputas d
        where d.liquidacion_linea_id in (
          select id from public.abc_b09_liquidacion_lineas where liquidacion_id=l.id
        ) and d.estado in ('ABIERTA','EN_INVESTIGACION','REPRESENTADA')
     ) then 'CON_DISCREPANCIA' else 'EN_CONCILIACION' end,
         updated_at=now()
   where l.id in (
     select liquidacion_id from public.abc_b09_liquidacion_lineas
      where id=v_disputa.liquidacion_linea_id
   );
  return private.abc_b09_completar_operacion(
    p_operation_id,jsonb_build_object('ok',true,'replayed',false,'disputa_id',p_disputa_id,'estado',v_estado)
  );
end;
$function$;
revoke all on function public.abc_b09_resolver_disputa(text,text,text,uuid,text,uuid,text,jsonb,timestamp with time zone) from public, anon, authenticated, service_role;
grant execute on function public.abc_b09_resolver_disputa(text,text,text,uuid,text,uuid,text,jsonb,timestamp with time zone) to service_role;

CREATE OR REPLACE FUNCTION public.abc_b09_vincular_linea(p_operation_id text, p_empresa_id text, p_local_id text, p_linea_id uuid, p_pago_id uuid, p_intento_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_claim jsonb;
  v_linea public.abc_b09_liquidacion_lineas%rowtype;
begin
  perform private.abc_b09_requerir_service_role();
  if p_pago_id is null or p_intento_id is null then raise exception 'abc_b09_vinculo_requerido'; end if;
  v_claim := private.abc_b09_iniciar_operacion(
    p_operation_id,p_empresa_id,p_local_id,'B09_VINCULAR_LINEA',
    jsonb_build_object('linea_id',p_linea_id,'pago_id',p_pago_id,'intento_id',p_intento_id)
  );
  if (v_claim->>'replayed')::boolean then
    return coalesce(v_claim->'resultado','{}'::jsonb) || jsonb_build_object('replayed',true);
  end if;
  select * into v_linea
    from public.abc_b09_liquidacion_lineas
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_linea_id
   for update;
  if not found then raise exception 'abc_b09_linea_no_encontrada'; end if;
  if v_linea.estado='EXCLUIDA' then raise exception 'abc_b09_linea_excluida'; end if;
  if v_linea.pago_id is not null and (v_linea.pago_id<>p_pago_id or v_linea.intento_id<>p_intento_id) then
    raise exception 'abc_b09_linea_ya_vinculada';
  end if;
  if not exists (
    select 1 from public.pagos p
     where p.empresa_id=p_empresa_id and p.local_id=p_local_id
       and p.id=p_pago_id and p.payment_currency_code=v_linea.payment_currency_code
  ) then raise exception 'abc_b09_pago_no_encontrado'; end if;
  if not exists (
    select 1 from public.pago_intentos i
     where i.empresa_id=p_empresa_id and i.local_id=p_local_id
       and i.id=p_intento_id and i.pago_id=p_pago_id
       and i.payment_currency_code=v_linea.payment_currency_code
  ) then raise exception 'abc_b09_intento_no_encontrado'; end if;
  update public.abc_b09_liquidacion_lineas
     set pago_id=p_pago_id,intento_id=p_intento_id,estado='VINCULADA'
   where id=p_linea_id;
  update public.abc_b09_liquidaciones
     set estado='EN_CONCILIACION',updated_at=now()
   where id=v_linea.liquidacion_id;
  return private.abc_b09_completar_operacion(
    p_operation_id,jsonb_build_object('ok',true,'replayed',false,'linea_id',p_linea_id,'estado','VINCULADA')
  );
end;
$function$;
revoke all on function public.abc_b09_vincular_linea(text,text,text,uuid,uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.abc_b09_vincular_linea(text,text,text,uuid,uuid,uuid) to service_role;

CREATE OR REPLACE FUNCTION public.abc_config_actualizar_mesa(p_operation_id text, p_empresa_id text, p_local_id text, p_mesa_id uuid, p_zona_id uuid, p_codigo text, p_nombre text, p_capacidad integer, p_orden integer, p_activo boolean, p_notas text, p_expected_version bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_mesa public.tpv_mesas%rowtype;
  v_codigo text:=upper(btrim(coalesce(p_codigo,'')));
  v_nombre text:=btrim(coalesce(p_nombre,''));
  v_notas text:=nullif(btrim(coalesce(p_notas,'')),'');
  v_dia date:=private.abc_config_dia_evento(p_empresa_id,p_local_id);
  v_request jsonb; v_cmd jsonb; v_result jsonb; v_new bigint;
begin
  if auth.uid() is null
     or not private.abc_config_puede_configurar(p_empresa_id,p_local_id)
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_SALA_CONFIGURAR') then
    raise exception 'sala_configurar_no_autorizada';
  end if;
  if p_mesa_id is null or p_zona_id is null or p_activo is null or p_expected_version is null then raise exception 'mesa_parametros_requeridos'; end if;
  if v_codigo='' or v_nombre='' or p_capacidad is null or p_capacidad<1 or p_capacidad>999 or p_orden is null or p_orden<0 then raise exception 'mesa_datos_invalidos'; end if;
  if not exists(select 1 from public.tpv_zonas z where z.empresa_id=p_empresa_id and z.local_id=p_local_id and z.id=p_zona_id and z.activo) then raise exception 'zona_no_activa'; end if;

  v_request:=jsonb_build_object('origen','CONFIG_SALA','mesa_id',p_mesa_id,'zona_id',p_zona_id,'codigo',v_codigo,'nombre',v_nombre,'capacidad',p_capacidad,'orden',p_orden,'activo',p_activo,'notas',v_notas,'expected_version',p_expected_version);
  v_cmd:=private.abc_operacion_iniciar(p_operation_id,p_empresa_id,p_local_id,'ABC_CONFIG_ACTUALIZAR_MESA',v_request,null);
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  select * into v_mesa from public.tpv_mesas
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_mesa_id for update;
  if not found then raise exception 'mesa_no_encontrada'; end if;
  if v_mesa.version<>p_expected_version then raise exception 'mesa_version_conflict'; end if;
  if (not p_activo or v_mesa.zona_id<>p_zona_id) and exists(
    select 1 from public.cuenta_mesa_asignaciones a
    where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.mesa_id=p_mesa_id and a.hasta is null
  ) then raise exception 'mesa_ocupada_no_reconfigurable'; end if;

  update public.tpv_mesas
     set zona_id=p_zona_id,codigo=v_codigo,nombre=v_nombre,capacidad=p_capacidad,orden=p_orden,activo=p_activo,notas=v_notas,version=version+1,updated_at=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_mesa_id
  returning version into v_new;

  insert into public.abc_eventos(empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day)
  values(p_empresa_id,p_local_id,p_operation_id,'MESA',p_mesa_id::text,'MESA_CONFIGURADA',
    jsonb_build_object('origen','CONFIG_SALA','accion','ACTUALIZAR','zona_anterior',v_mesa.zona_id,'zona_actual',p_zona_id,'codigo',v_codigo,'nombre',v_nombre,'capacidad',p_capacidad,'orden',p_orden,'activo',p_activo,'notas',v_notas,'version',v_new),
    auth.uid(),null,now(),v_dia);

  v_result:=jsonb_build_object('ok',true,'mesa_id',p_mesa_id,'version',v_new,'activo',p_activo);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$;
revoke all on function public.abc_config_actualizar_mesa(text,text,text,uuid,uuid,text,text,integer,integer,boolean,text,bigint) from public, anon, authenticated, service_role;
grant execute on function public.abc_config_actualizar_mesa(text,text,text,uuid,uuid,text,text,integer,integer,boolean,text,bigint) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_config_actualizar_zona(p_operation_id text, p_empresa_id text, p_local_id text, p_zona_id uuid, p_codigo text, p_nombre text, p_tipo text, p_orden integer, p_activo boolean, p_expected_version bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_zona public.tpv_zonas%rowtype;
  v_codigo text:=upper(btrim(coalesce(p_codigo,'')));
  v_nombre text:=btrim(coalesce(p_nombre,''));
  v_tipo text:=upper(btrim(coalesce(p_tipo,'')));
  v_dia date:=private.abc_config_dia_evento(p_empresa_id,p_local_id);
  v_request jsonb; v_cmd jsonb; v_result jsonb; v_new bigint;
begin
  if auth.uid() is null
     or not private.abc_config_puede_configurar(p_empresa_id,p_local_id)
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_SALA_CONFIGURAR') then
    raise exception 'sala_configurar_no_autorizada';
  end if;
  if p_zona_id is null or p_activo is null or p_expected_version is null then raise exception 'zona_parametros_requeridos'; end if;
  if v_codigo='' or v_nombre='' or p_orden is null or p_orden<0 then raise exception 'zona_datos_invalidos'; end if;
  if v_tipo not in ('SALA','TERRAZA','BARRA','EXTERIOR','OTRO') then raise exception 'zona_tipo_invalido'; end if;

  v_request:=jsonb_build_object('origen','CONFIG_SALA','zona_id',p_zona_id,'codigo',v_codigo,'nombre',v_nombre,'tipo',v_tipo,'orden',p_orden,'activo',p_activo,'expected_version',p_expected_version);
  v_cmd:=private.abc_operacion_iniciar(p_operation_id,p_empresa_id,p_local_id,'ABC_CONFIG_ACTUALIZAR_ZONA',v_request,null);
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  select * into v_zona from public.tpv_zonas
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_zona_id for update;
  if not found then raise exception 'zona_no_encontrada'; end if;
  if v_zona.version<>p_expected_version then raise exception 'zona_version_conflict'; end if;
  if (not p_activo or v_zona.tipo<>v_tipo) and exists(
    select 1 from public.tpv_mesas m
    join public.cuenta_mesa_asignaciones a on a.empresa_id=m.empresa_id and a.local_id=m.local_id and a.mesa_id=m.id and a.hasta is null
    where m.empresa_id=p_empresa_id and m.local_id=p_local_id and m.zona_id=p_zona_id
  ) then raise exception 'zona_con_ocupacion_activa'; end if;
  if not p_activo and exists(
    select 1 from public.tpv_mesas m
    where m.empresa_id=p_empresa_id and m.local_id=p_local_id and m.zona_id=p_zona_id and m.activo
  ) then raise exception 'zona_con_mesas_activas'; end if;

  update public.tpv_zonas
     set codigo=v_codigo,nombre=v_nombre,tipo=v_tipo,orden=p_orden,activo=p_activo,version=version+1,updated_at=now()
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_zona_id
  returning version into v_new;

  insert into public.abc_eventos(empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day)
  values(p_empresa_id,p_local_id,p_operation_id,'ZONA',p_zona_id::text,'ZONA_CONFIGURADA',
    jsonb_build_object('origen','CONFIG_SALA','accion','ACTUALIZAR','codigo',v_codigo,'nombre',v_nombre,'tipo',v_tipo,'orden',p_orden,'activo',p_activo,'version',v_new),
    auth.uid(),null,now(),v_dia);

  v_result:=jsonb_build_object('ok',true,'zona_id',p_zona_id,'version',v_new,'activo',p_activo);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$;
revoke all on function public.abc_config_actualizar_zona(text,text,text,uuid,text,text,text,integer,boolean,bigint) from public, anon, authenticated, service_role;
grant execute on function public.abc_config_actualizar_zona(text,text,text,uuid,text,text,text,integer,boolean,bigint) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_config_crear_mesa(p_operation_id text, p_empresa_id text, p_local_id text, p_mesa_id uuid, p_zona_id uuid, p_codigo text, p_nombre text, p_capacidad integer, p_orden integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_codigo text:=upper(btrim(coalesce(p_codigo,'')));
  v_nombre text:=btrim(coalesce(p_nombre,''));
  v_dia date:=private.abc_config_dia_evento(p_empresa_id,p_local_id);
  v_request jsonb; v_cmd jsonb; v_result jsonb;
begin
  if auth.uid() is null
     or not private.abc_config_puede_configurar(p_empresa_id,p_local_id)
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_SALA_CONFIGURAR') then
    raise exception 'sala_configurar_no_autorizada';
  end if;
  if p_mesa_id is null or p_zona_id is null then raise exception 'mesa_parametros_requeridos'; end if;
  if v_codigo='' or v_nombre='' or p_capacidad is null or p_capacidad<1 or p_capacidad>999 or p_orden is null or p_orden<0 then raise exception 'mesa_datos_invalidos'; end if;
  if not exists(select 1 from public.tpv_zonas z where z.empresa_id=p_empresa_id and z.local_id=p_local_id and z.id=p_zona_id and z.activo) then raise exception 'zona_no_activa'; end if;

  v_request:=jsonb_build_object('origen','CONFIG_SALA','mesa_id',p_mesa_id,'zona_id',p_zona_id,'codigo',v_codigo,'nombre',v_nombre,'capacidad',p_capacidad,'orden',p_orden);
  v_cmd:=private.abc_operacion_iniciar(p_operation_id,p_empresa_id,p_local_id,'ABC_CONFIG_CREAR_MESA',v_request,null);
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  insert into public.tpv_mesas(id,empresa_id,local_id,zona_id,codigo,nombre,capacidad,orden,created_by)
  values(p_mesa_id,p_empresa_id,p_local_id,p_zona_id,v_codigo,v_nombre,p_capacidad,p_orden,auth.uid());

  insert into public.abc_eventos(empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day)
  values(p_empresa_id,p_local_id,p_operation_id,'MESA',p_mesa_id::text,'MESA_CONFIGURADA',
    jsonb_build_object('origen','CONFIG_SALA','accion','CREAR','zona_id',p_zona_id,'codigo',v_codigo,'nombre',v_nombre,'capacidad',p_capacidad,'orden',p_orden,'version',1),
    auth.uid(),null,now(),v_dia);

  v_result:=jsonb_build_object('ok',true,'mesa_id',p_mesa_id,'zona_id',p_zona_id,'version',1,'activo',true);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$;
revoke all on function public.abc_config_crear_mesa(text,text,text,uuid,uuid,text,text,integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.abc_config_crear_mesa(text,text,text,uuid,uuid,text,text,integer,integer) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_config_crear_zona(p_operation_id text, p_empresa_id text, p_local_id text, p_zona_id uuid, p_codigo text, p_nombre text, p_tipo text, p_orden integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_codigo text:=upper(btrim(coalesce(p_codigo,'')));
  v_nombre text:=btrim(coalesce(p_nombre,''));
  v_tipo text:=upper(btrim(coalesce(p_tipo,'')));
  v_dia date:=private.abc_config_dia_evento(p_empresa_id,p_local_id);
  v_request jsonb; v_cmd jsonb; v_result jsonb;
begin
  if auth.uid() is null
     or not private.abc_config_puede_configurar(p_empresa_id,p_local_id)
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_SALA_CONFIGURAR') then
    raise exception 'sala_configurar_no_autorizada';
  end if;
  if p_zona_id is null then raise exception 'zona_parametros_requeridos'; end if;
  if v_codigo='' or v_nombre='' then raise exception 'zona_codigo_nombre_requeridos'; end if;
  if v_tipo not in ('SALA','TERRAZA','BARRA','EXTERIOR','OTRO') then raise exception 'zona_tipo_invalido'; end if;
  if p_orden is null or p_orden<0 then raise exception 'zona_orden_invalido'; end if;

  v_request:=jsonb_build_object('origen','CONFIG_SALA','zona_id',p_zona_id,'codigo',v_codigo,'nombre',v_nombre,'tipo',v_tipo,'orden',p_orden);
  v_cmd:=private.abc_operacion_iniciar(p_operation_id,p_empresa_id,p_local_id,'ABC_CONFIG_CREAR_ZONA',v_request,null);
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  insert into public.tpv_zonas(id,empresa_id,local_id,codigo,nombre,tipo,orden,created_by)
  values(p_zona_id,p_empresa_id,p_local_id,v_codigo,v_nombre,v_tipo,p_orden,auth.uid());

  insert into public.abc_eventos(empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day)
  values(p_empresa_id,p_local_id,p_operation_id,'ZONA',p_zona_id::text,'ZONA_CONFIGURADA',
    jsonb_build_object('origen','CONFIG_SALA','accion','CREAR','codigo',v_codigo,'nombre',v_nombre,'tipo',v_tipo,'orden',p_orden,'version',1),
    auth.uid(),null,now(),v_dia);

  v_result:=jsonb_build_object('ok',true,'zona_id',p_zona_id,'version',1,'codigo',v_codigo,'tipo',v_tipo,'activo',true);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$;
revoke all on function public.abc_config_crear_zona(text,text,text,uuid,text,text,text,integer) from public, anon, authenticated, service_role;
grant execute on function public.abc_config_crear_zona(text,text,text,uuid,text,text,text,integer) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_config_listar_plano_sala(p_empresa_id text, p_local_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_zonas jsonb;
begin
  if auth.uid() is null
     or not private.abc_config_puede_configurar(p_empresa_id,p_local_id)
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_SALA_CONFIGURAR') then
    raise exception 'sala_configurar_no_autorizada';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'zona_id',z.id,
      'codigo',z.codigo,
      'nombre',z.nombre,
      'tipo',z.tipo,
      'orden',z.orden,
      'version',z.version,
      'activo',z.activo,
      'mesas',coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'mesa_id',m.id,
            'codigo',m.codigo,
            'nombre',m.nombre,
            'capacidad',m.capacidad,
            'orden',m.orden,
            'version',m.version,
            'activo',m.activo,
            'estado_manual',m.estado_manual,
            'notas',m.notas
          ) order by m.orden,m.codigo,m.id
        )
        from public.tpv_mesas m
        where m.empresa_id=z.empresa_id
          and m.local_id=z.local_id
          and m.zona_id=z.id
      ),'[]'::jsonb)
    ) order by z.orden,z.codigo,z.id
  ),'[]'::jsonb)
    into v_zonas
    from public.tpv_zonas z
   where z.empresa_id=p_empresa_id
     and z.local_id=p_local_id;

  return jsonb_build_object(
    'ok',true,
    'configurable',true,
    'operating_day',private.abc_config_dia_evento(p_empresa_id,p_local_id),
    'zonas',v_zonas
  );
end $function$;
revoke all on function public.abc_config_listar_plano_sala(text,text) from public, anon, authenticated, service_role;
grant execute on function public.abc_config_listar_plano_sala(text,text) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_confirmar_pago_vale_regalo(p_operation_id text, p_empresa_id text, p_local_id text, p_intento_id uuid, p_codigo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_request jsonb; v_cmd jsonb; v_result jsonb; v_resolucion jsonb;
  v_intento public.pago_intentos%rowtype;
  v_pago public.pagos%rowtype;
  v_vale public.abc_vales_regalo%rowtype;
  v_codigo text := upper(btrim(coalesce(p_codigo,'')));
  v_nuevo_saldo numeric(24,8);
  v_reference text;
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_INICIAR') then
    raise exception 'abc_vale_regalo_no_autorizado';
  end if;
  if p_intento_id is null or v_codigo = '' then raise exception 'vale_regalo_pago_parametros_invalidos'; end if;

  v_request:=jsonb_build_object('intento_id',p_intento_id,'codigo',v_codigo);
  v_cmd:=private.abc_operacion_iniciar(p_operation_id,p_empresa_id,p_local_id,'ABC_CONFIRMAR_PAGO_VALE_REGALO',v_request,null);
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  select * into v_intento from public.pago_intentos
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_intento_id for update;
  if not found then raise exception 'vale_regalo_intento_no_encontrado'; end if;
  select * into v_pago from public.pagos
   where empresa_id=p_empresa_id and local_id=p_local_id and id=v_intento.pago_id for update;
  if not found then raise exception 'vale_regalo_pago_no_encontrado'; end if;
  if v_pago.medio <> 'OTRO' then raise exception 'vale_regalo_medio_incorrecto'; end if;
  if v_intento.estado <> 'PENDIENTE' then raise exception 'vale_regalo_intento_ya_resuelto'; end if;

  select * into v_vale from public.abc_vales_regalo v
   where v.empresa_id=p_empresa_id and v.local_id=p_local_id and v.codigo=v_codigo for update;
  if not found then raise exception 'vale_regalo_no_encontrado'; end if;
  if v_vale.estado <> 'ACTIVO' then raise exception 'vale_regalo_no_activo'; end if;
  if v_vale.saldo_actual < v_pago.importe_objetivo then raise exception 'vale_regalo_saldo_insuficiente'; end if;

  v_nuevo_saldo := v_vale.saldo_actual - v_pago.importe_objetivo;
  update public.abc_vales_regalo
     set saldo_actual = v_nuevo_saldo,
         estado = case when v_nuevo_saldo = 0 then 'AGOTADO' else estado end,
         updated_at = now()
   where id = v_vale.id;

  v_reference := 'VALE-REGALO-' || replace(p_intento_id::text,'-','');
  v_resolucion := public.abc_resolver_intento(
    'vale.regalo.resolver.' || replace(p_intento_id::text,'-',''),
    p_empresa_id, p_local_id, p_intento_id, 'CONFIRMADO',
    'VALE_REGALO', v_reference,
    v_pago.importe_objetivo, v_pago.importe_objetivo, v_pago.importe_objetivo,
    jsonb_build_object('vale_id', v_vale.id, 'codigo', v_vale.codigo, 'modo', 'VALE_REGALO')
  );

  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'VALE_REGALO',v_vale.id::text,'VALE_REGALO_CANJEADO',
    jsonb_build_object('pago_id',v_pago.id,'intento_id',p_intento_id,'importe',v_pago.importe_objetivo,'saldo_restante',v_nuevo_saldo),
    auth.uid(),null,now(),current_date
  );

  v_result:=jsonb_build_object('ok',true,'vale_id',v_vale.id,'codigo',v_vale.codigo,'importe_aplicado',v_pago.importe_objetivo,'saldo_restante',v_nuevo_saldo,'resolucion',v_resolucion);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin perform private.abc_operacion_fallar(p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm)); exception when others then null; end;
  raise;
end $function$;
revoke all on function public.abc_confirmar_pago_vale_regalo(text,text,text,uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.abc_confirmar_pago_vale_regalo(text,text,text,uuid,text) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_consultar_vale_regalo(p_empresa_id text, p_local_id text, p_codigo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_vale public.abc_vales_regalo%rowtype;
  v_codigo text := upper(btrim(coalesce(p_codigo,'')));
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_INICIAR') then
    raise exception 'abc_vale_regalo_no_autorizado';
  end if;
  if v_codigo = '' then raise exception 'vale_regalo_codigo_requerido'; end if;

  select * into v_vale from public.abc_vales_regalo v
   where v.empresa_id=p_empresa_id and v.local_id=p_local_id and v.codigo=v_codigo;
  if not found then raise exception 'vale_regalo_no_encontrado'; end if;

  return jsonb_build_object(
    'ok',true,'vale_id',v_vale.id,'codigo',v_vale.codigo,'estado',v_vale.estado,
    'saldo',v_vale.saldo_actual,'importe_inicial',v_vale.importe_inicial
  );
end $function$;
revoke all on function public.abc_consultar_vale_regalo(text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.abc_consultar_vale_regalo(text,text,text) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_datos_ticket_correo(p_empresa_id text, p_local_id text, p_checkout_id uuid, p_email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_checkout public.checkouts%rowtype;
  v_empresa_nombre text;
  v_medios jsonb;
  v_total numeric(24,8);
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_INICIAR') then
    raise exception 'abc_ticket_correo_no_autorizado';
  end if;
  if p_checkout_id is null or p_email is null
     or p_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(p_email) > 254 then
    raise exception 'ticket_correo_email_invalido';
  end if;

  select * into v_checkout
    from public.checkouts c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.id=p_checkout_id;
  if not found then raise exception 'ticket_correo_checkout_no_encontrado'; end if;

  select coalesce(sum(p.importe_objetivo),0) into v_total
    from public.pagos p
   where p.empresa_id=p_empresa_id and p.local_id=p_local_id
     and p.checkout_id=p_checkout_id and p.estado='CONFIRMADO';

  select coalesce(jsonb_agg(jsonb_build_object('medio',t.medio,'importe',t.importe) order by t.medio),'[]'::jsonb)
    into v_medios
  from (
    select p.medio, sum(p.importe_objetivo) as importe
      from public.pagos p
     where p.empresa_id=p_empresa_id and p.local_id=p_local_id
       and p.checkout_id=p_checkout_id and p.estado='CONFIRMADO'
     group by p.medio
  ) t;

  select e.nombre into v_empresa_nombre from public.empresas e where e.id=p_empresa_id;

  return jsonb_build_object(
    'ok',true,
    'checkoutId',v_checkout.id,
    'cuentaId',v_checkout.cuenta_id,
    'empresaNombre',coalesce(v_empresa_nombre,''),
    'moneda',v_checkout.currency_code,
    'fecha',coalesce(v_checkout.completed_at,v_checkout.created_at),
    'total',v_total,
    'medios',v_medios
  );
end $function$;
revoke all on function public.abc_datos_ticket_correo(text,text,uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.abc_datos_ticket_correo(text,text,uuid,text) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_emitir_vale_regalo(p_operation_id text, p_empresa_id text, p_local_id text, p_importe numeric, p_caja_id uuid, p_session_id uuid, p_terminal_id uuid, p_operating_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cmd jsonb; v_request jsonb; v_result jsonb;
  v_vale public.abc_vales_regalo%rowtype;
  v_codigo text; v_intentos int := 0;
  v_caja_operation_id text;
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_INICIAR')
     or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_EFECTIVO') then
    raise exception 'abc_vale_regalo_no_autorizado';
  end if;
  if p_importe is null or p_importe <= 0 or p_importe <> round(p_importe,8) then
    raise exception 'vale_regalo_importe_invalido';
  end if;
  if p_caja_id is null or p_session_id is null or p_terminal_id is null or p_operating_day is null then
    raise exception 'vale_regalo_parametros_requeridos';
  end if;

  v_request:=jsonb_build_object('importe',p_importe,'caja_id',p_caja_id,'session_id',p_session_id,'terminal_id',p_terminal_id,'operating_day',p_operating_day);
  v_cmd:=private.abc_operacion_iniciar(p_operation_id,p_empresa_id,p_local_id,'ABC_EMITIR_VALE_REGALO',v_request,p_terminal_id);
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  perform 1 from public.caja_sesiones s where s.empresa_id=p_empresa_id and s.local_id=p_local_id and s.id=p_session_id and s.caja_id=p_caja_id and s.estado='ABIERTA' for update;
  if not found then raise exception 'sesion_caja_no_abierta'; end if;
  if not exists(select 1 from public.caja_sesion_terminales st where st.empresa_id=p_empresa_id and st.local_id=p_local_id and st.session_id=p_session_id and st.terminal_id=p_terminal_id and st.hasta is null) then
    raise exception 'terminal_no_vinculado_sesion';
  end if;

  loop
    v_intentos := v_intentos + 1;
    v_codigo := 'VALE-' || upper(substr(encode(extensions.gen_random_bytes(4),'hex'),1,6));
    begin
      insert into public.abc_vales_regalo(
        empresa_id,local_id,codigo,importe_inicial,saldo_actual,estado,currency_code,emitido_por,emitido_operation_id
      ) values (
        p_empresa_id,p_local_id,v_codigo,p_importe,p_importe,'ACTIVO','EUR',auth.uid(),p_operation_id
      ) returning * into v_vale;
      exit;
    exception when unique_violation then
      if v_intentos >= 5 then raise exception 'vale_regalo_codigo_no_generado'; end if;
    end;
  end loop;

  v_caja_operation_id:='abc.vale.emitir.'||private.abc_request_hash(jsonb_build_object('command',p_operation_id,'vale_id',v_vale.id));
  insert into public.caja_operaciones(
    operation_id,tipo,empresa_id,local_id,fecha,importe,efecto_efectivo,medio_pago,concepto,origen_tipo,origen_id,payload,actor_user_id,abc_command_id,caja_id,session_id,terminal_id,currency_code,operating_day,occurred_at,categoria
  ) values (
    v_caja_operation_id,'ENTRADA',p_empresa_id,p_local_id,p_operating_day,p_importe,p_importe,'EFECTIVO','Vale regalo vendido','VALE_REGALO_EMITIDO',v_vale.id::text,
    jsonb_build_object('vale_id',v_vale.id,'codigo',v_vale.codigo),auth.uid(),p_operation_id,p_caja_id,p_session_id,p_terminal_id,'EUR',p_operating_day,now(),'VALE_REGALO'
  );

  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'VALE_REGALO',v_vale.id::text,'VALE_REGALO_EMITIDO',
    jsonb_build_object('codigo',v_vale.codigo,'importe',p_importe,'caja_operation_id',v_caja_operation_id),auth.uid(),p_terminal_id,now(),p_operating_day
  );

  v_result:=jsonb_build_object('ok',true,'vale_id',v_vale.id,'codigo',v_vale.codigo,'importe',p_importe,'saldo',v_vale.saldo_actual);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin perform private.abc_operacion_fallar(p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm)); exception when others then null; end;
  raise;
end $function$;
revoke all on function public.abc_emitir_vale_regalo(text,text,text,numeric,uuid,uuid,uuid,date) from public, anon, authenticated, service_role;
grant execute on function public.abc_emitir_vale_regalo(text,text,text,numeric,uuid,uuid,uuid,date) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_guardar_grupo_opciones(p_operation_id text, p_empresa_id text, p_local_id text, p_grupo_id uuid, p_nombre text, p_tipo_grupo text, p_orden integer, p_activo boolean, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tipo text:=upper(btrim(coalesce(p_tipo_grupo,'')));
  v_nombre text:=nullif(btrim(coalesce(p_nombre,'')),'');
  v_motivo text:=nullif(btrim(coalesce(p_motivo,'')),'');
  v_orden integer:=coalesce(p_orden,0);
  v_request jsonb;
  v_cmd jsonb;
  v_prev public.catalogo_tpv_grupos_opciones%rowtype;
  v_found boolean;
  v_version bigint;
  v_result jsonb;
begin
  if auth.uid() is null or not private.abc_catalogo_puede_gestionar(p_empresa_id,p_local_id) then
    raise exception 'abc_catalogo_no_autorizado';
  end if;
  if p_grupo_id is null then raise exception 'grupo_id_requerido'; end if;
  if v_tipo not in ('VARIANTE','MODIFICADOR') then raise exception 'grupo_tipo_invalido'; end if;
  if v_nombre is null or char_length(v_nombre)>80 then raise exception 'grupo_nombre_invalido'; end if;
  if p_activo is null then raise exception 'grupo_estado_requerido'; end if;
  if v_motivo is null then raise exception 'grupo_motivo_requerido'; end if;

  v_request:=jsonb_build_object(
    'grupo_id',p_grupo_id,'nombre',v_nombre,'tipo_grupo',v_tipo,'orden',v_orden,'activo',p_activo,'motivo',v_motivo
  );
  v_cmd:=private.abc_operacion_iniciar(p_operation_id,p_empresa_id,p_local_id,'ABC_GUARDAR_GRUPO_OPCIONES',v_request,null);
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  perform pg_advisory_xact_lock(hashtext('abc_grupos_opciones:'||p_empresa_id||'/'||p_local_id));

  select * into v_prev from public.catalogo_tpv_grupos_opciones g
   where g.empresa_id=p_empresa_id and g.local_id=p_local_id and g.id=p_grupo_id
   for update;
  v_found:=found;

  if not v_found and exists(select 1 from public.catalogo_tpv_grupos_opciones g where g.id=p_grupo_id) then
    raise exception 'grupo_id_en_uso';
  end if;
  if exists(
    select 1 from public.catalogo_tpv_grupos_opciones g
     where g.empresa_id=p_empresa_id and g.local_id=p_local_id
       and lower(btrim(g.nombre))=lower(v_nombre) and g.id<>p_grupo_id
  ) then
    raise exception 'grupo_nombre_duplicado';
  end if;

  if not v_found then
    insert into public.catalogo_tpv_grupos_opciones(
      id,empresa_id,local_id,nombre,tipo_grupo,orden,activo,version
    ) values (
      p_grupo_id,p_empresa_id,p_local_id,v_nombre,v_tipo,v_orden,p_activo,1
    );
    v_version:=1;
  else
    if v_prev.tipo_grupo<>v_tipo then raise exception 'grupo_tipo_inmutable'; end if;
    update public.catalogo_tpv_grupos_opciones
       set nombre=v_nombre,orden=v_orden,activo=p_activo,version=version+1,updated_at=now()
     where id=v_prev.id
    returning version into v_version;
  end if;

  v_result:=jsonb_build_object(
    'ok',true,'grupo_id',p_grupo_id,'creado',not v_found,'version',v_version,
    'grupo',jsonb_build_object('nombre',v_nombre,'tipo_grupo',v_tipo,'orden',v_orden,'activo',p_activo)
  );
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin perform private.abc_operacion_fallar(p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm)); exception when others then null; end;
  raise;
end $function$;
revoke all on function public.abc_guardar_grupo_opciones(text,text,text,uuid,text,text,integer,boolean,text) from public, anon, authenticated, service_role;
grant execute on function public.abc_guardar_grupo_opciones(text,text,text,uuid,text,text,integer,boolean,text) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_guardar_opcion(p_operation_id text, p_empresa_id text, p_local_id text, p_opcion_id uuid, p_grupo_id uuid, p_currency_code text, p_nombre text, p_tipo_opcion text, p_delta_precio numeric, p_hereda_impuesto boolean, p_impuesto_pct numeric, p_max_cantidad smallint, p_orden integer, p_activo boolean, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_currency text:=upper(btrim(coalesce(p_currency_code,'')));
  v_nombre text:=nullif(btrim(coalesce(p_nombre,'')),'');
  v_tipo text:=upper(btrim(coalesce(p_tipo_opcion,'')));
  v_motivo text:=nullif(btrim(coalesce(p_motivo,'')),'');
  v_orden integer:=coalesce(p_orden,0);
  v_max smallint:=coalesce(p_max_cantidad,1);
  v_request jsonb;
  v_cmd jsonb;
  v_grupo public.catalogo_tpv_grupos_opciones%rowtype;
  v_prev public.catalogo_tpv_opciones%rowtype;
  v_found boolean;
  v_version bigint;
  v_result jsonb;
begin
  if auth.uid() is null or not private.abc_catalogo_puede_gestionar(p_empresa_id,p_local_id) then
    raise exception 'abc_catalogo_no_autorizado';
  end if;
  if p_opcion_id is null then raise exception 'opcion_id_requerido'; end if;
  if p_grupo_id is null then raise exception 'opcion_grupo_requerido'; end if;
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'opcion_moneda_invalida'; end if;
  if v_nombre is null or char_length(v_nombre)>80 then raise exception 'opcion_nombre_invalido'; end if;
  if v_tipo not in ('VARIANTE','EXTRA','RETIRADA','SUSTITUCION','COMPLEMENTO') then raise exception 'opcion_tipo_invalido'; end if;
  if p_hereda_impuesto is null then raise exception 'opcion_impuesto_requerido'; end if;
  if p_hereda_impuesto and p_impuesto_pct is not null then raise exception 'opcion_impuesto_incoherente'; end if;
  if not p_hereda_impuesto and (p_impuesto_pct is null or p_impuesto_pct<0 or p_impuesto_pct>100) then raise exception 'opcion_impuesto_invalido'; end if;
  if v_max<1 then raise exception 'opcion_max_cantidad_invalida'; end if;
  if p_activo is null then raise exception 'opcion_estado_requerido'; end if;
  if v_motivo is null then raise exception 'opcion_motivo_requerido'; end if;

  select * into v_grupo from public.catalogo_tpv_grupos_opciones g
   where g.empresa_id=p_empresa_id and g.local_id=p_local_id and g.id=p_grupo_id;
  if not found then raise exception 'opcion_grupo_no_encontrado'; end if;
  if p_activo and not v_grupo.activo then raise exception 'opcion_grupo_inactivo'; end if;
  if v_grupo.tipo_grupo='VARIANTE' and v_tipo<>'VARIANTE' then raise exception 'opcion_tipo_incoherente_variante'; end if;
  if v_grupo.tipo_grupo='MODIFICADOR' and v_tipo='VARIANTE' then raise exception 'opcion_tipo_incoherente_modificador'; end if;

  v_request:=jsonb_build_object(
    'opcion_id',p_opcion_id,'grupo_id',p_grupo_id,'currency_code',v_currency,'nombre',v_nombre,'tipo_opcion',v_tipo,
    'delta_precio',p_delta_precio,'hereda_impuesto',p_hereda_impuesto,'impuesto_pct',p_impuesto_pct,
    'max_cantidad',v_max,'orden',v_orden,'activo',p_activo,'motivo',v_motivo
  );
  v_cmd:=private.abc_operacion_iniciar(p_operation_id,p_empresa_id,p_local_id,'ABC_GUARDAR_OPCION',v_request,null);
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  perform pg_advisory_xact_lock(hashtext('abc_opciones:'||p_empresa_id||'/'||p_local_id));

  select * into v_prev from public.catalogo_tpv_opciones o
   where o.empresa_id=p_empresa_id and o.local_id=p_local_id and o.id=p_opcion_id
   for update;
  v_found:=found;

  if not v_found and exists(select 1 from public.catalogo_tpv_opciones o where o.id=p_opcion_id) then
    raise exception 'opcion_id_en_uso';
  end if;
  if exists(
    select 1 from public.catalogo_tpv_opciones o
     where o.empresa_id=p_empresa_id and o.local_id=p_local_id and o.grupo_id=p_grupo_id
       and lower(btrim(o.nombre))=lower(v_nombre) and o.id<>p_opcion_id
  ) then
    raise exception 'opcion_nombre_duplicado';
  end if;

  if not v_found then
    insert into public.catalogo_tpv_opciones(
      id,empresa_id,local_id,grupo_id,currency_code,nombre,tipo_opcion,delta_precio,hereda_impuesto,
      impuesto_pct,max_cantidad,orden,activo,version
    ) values (
      p_opcion_id,p_empresa_id,p_local_id,p_grupo_id,v_currency,v_nombre,v_tipo,coalesce(p_delta_precio,0),
      p_hereda_impuesto,p_impuesto_pct,v_max,v_orden,p_activo,1
    );
    v_version:=1;
  else
    if v_prev.grupo_id<>p_grupo_id then raise exception 'opcion_grupo_inmutable'; end if;
    if v_prev.currency_code<>v_currency then raise exception 'opcion_moneda_inmutable'; end if;
    update public.catalogo_tpv_opciones
       set nombre=v_nombre,tipo_opcion=v_tipo,delta_precio=coalesce(p_delta_precio,0),hereda_impuesto=p_hereda_impuesto,
           impuesto_pct=p_impuesto_pct,max_cantidad=v_max,orden=v_orden,activo=p_activo,version=version+1,updated_at=now()
     where id=v_prev.id
    returning version into v_version;
  end if;

  v_result:=jsonb_build_object(
    'ok',true,'opcion_id',p_opcion_id,'creado',not v_found,'version',v_version,
    'opcion',jsonb_build_object(
      'grupo_id',p_grupo_id,'currency_code',v_currency,'nombre',v_nombre,'tipo_opcion',v_tipo,
      'delta_precio',coalesce(p_delta_precio,0),'hereda_impuesto',p_hereda_impuesto,'impuesto_pct',p_impuesto_pct,
      'max_cantidad',v_max,'orden',v_orden,'activo',p_activo
    )
  );
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin perform private.abc_operacion_fallar(p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm)); exception when others then null; end;
  raise;
end $function$;
revoke all on function public.abc_guardar_opcion(text,text,text,uuid,uuid,text,text,text,numeric,boolean,numeric,smallint,integer,boolean,text) from public, anon, authenticated, service_role;
grant execute on function public.abc_guardar_opcion(text,text,text,uuid,uuid,text,text,text,numeric,boolean,numeric,smallint,integer,boolean,text) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_guardar_tipo_negocio(p_operation_id text, p_empresa_id text, p_local_id text, p_tipo_negocio text, p_crear_opciones_ejemplo boolean, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tipo text:=upper(btrim(coalesce(p_tipo_negocio,'')));
  v_motivo text:=nullif(btrim(coalesce(p_motivo,'')),'');
  v_request jsonb;
  v_cmd jsonb;
  v_plantilla jsonb;
  v_grupo jsonb;
  v_opcion jsonb;
  v_grupo_id uuid;
  v_creados integer:=0;
  v_omitidos text[]:=array[]::text[];
  v_result jsonb;
begin
  if auth.uid() is null or not private.abc_config_puede_configurar_empresa(p_empresa_id,p_local_id) then
    raise exception 'tipo_negocio_no_autorizado';
  end if;
  if v_tipo not in ('BAR','RESTAURANTE','CAFETERIA','PASTELERIA','TIENDA','OTRO') then
    raise exception 'tipo_negocio_invalido';
  end if;
  if v_motivo is null then raise exception 'tipo_negocio_motivo_requerido'; end if;

  v_request:=jsonb_build_object(
    'tipo_negocio',v_tipo,'crear_opciones_ejemplo',coalesce(p_crear_opciones_ejemplo,false),'motivo',v_motivo
  );
  v_cmd:=private.abc_operacion_iniciar(p_operation_id,p_empresa_id,p_local_id,'ABC_GUARDAR_TIPO_NEGOCIO',v_request,null);
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  if not exists(select 1 from public.empresas e where e.id=p_empresa_id) then
    raise exception 'tipo_negocio_empresa_no_encontrada';
  end if;

  update public.empresas set tipo_negocio=v_tipo where id=p_empresa_id;

  if coalesce(p_crear_opciones_ejemplo,false) then
    perform pg_advisory_xact_lock(hashtext('abc_grupos_opciones:'||p_empresa_id||'/'||p_local_id));

    v_plantilla:=case v_tipo
      when 'BAR' then '[
        {"nombre":"Hielo","tipo_grupo":"MODIFICADOR","opciones":[
          {"nombre":"Con hielo","tipo_opcion":"EXTRA","delta":0},
          {"nombre":"Sin hielo","tipo_opcion":"RETIRADA","delta":0}
        ]}
      ]'::jsonb
      when 'RESTAURANTE' then '[
        {"nombre":"Punto de la carne","tipo_grupo":"VARIANTE","opciones":[
          {"nombre":"Poco hecho","tipo_opcion":"VARIANTE","delta":0},
          {"nombre":"Al punto","tipo_opcion":"VARIANTE","delta":0},
          {"nombre":"Muy hecho","tipo_opcion":"VARIANTE","delta":0}
        ]}
      ]'::jsonb
      when 'CAFETERIA' then '[
        {"nombre":"Tamaño","tipo_grupo":"VARIANTE","opciones":[
          {"nombre":"Pequeño","tipo_opcion":"VARIANTE","delta":0},
          {"nombre":"Mediano","tipo_opcion":"VARIANTE","delta":0.30},
          {"nombre":"Grande","tipo_opcion":"VARIANTE","delta":0.60}
        ]},
        {"nombre":"Tipo de leche","tipo_grupo":"VARIANTE","opciones":[
          {"nombre":"Entera","tipo_opcion":"VARIANTE","delta":0},
          {"nombre":"Desnatada","tipo_opcion":"VARIANTE","delta":0},
          {"nombre":"Sin lactosa","tipo_opcion":"VARIANTE","delta":0.20},
          {"nombre":"Avena","tipo_opcion":"VARIANTE","delta":0.30}
        ]}
      ]'::jsonb
      when 'PASTELERIA' then '[
        {"nombre":"Relleno","tipo_grupo":"MODIFICADOR","opciones":[
          {"nombre":"Nata","tipo_opcion":"EXTRA","delta":0},
          {"nombre":"Chocolate","tipo_opcion":"EXTRA","delta":0},
          {"nombre":"Fruta","tipo_opcion":"EXTRA","delta":0}
        ]}
      ]'::jsonb
      when 'TIENDA' then '[
        {"nombre":"Talla","tipo_grupo":"VARIANTE","opciones":[
          {"nombre":"S","tipo_opcion":"VARIANTE","delta":0},
          {"nombre":"M","tipo_opcion":"VARIANTE","delta":0},
          {"nombre":"L","tipo_opcion":"VARIANTE","delta":0},
          {"nombre":"XL","tipo_opcion":"VARIANTE","delta":0}
        ]}
      ]'::jsonb
      else '[]'::jsonb
    end;

    for v_grupo in select * from jsonb_array_elements(v_plantilla)
    loop
      if not exists(
        select 1 from public.catalogo_tpv_grupos_opciones g
         where g.empresa_id=p_empresa_id and g.local_id=p_local_id
           and lower(btrim(g.nombre))=lower(v_grupo->>'nombre')
      ) then
        v_grupo_id:=gen_random_uuid();
        insert into public.catalogo_tpv_grupos_opciones(id,empresa_id,local_id,nombre,tipo_grupo,orden,activo,version)
        values (v_grupo_id,p_empresa_id,p_local_id,v_grupo->>'nombre',v_grupo->>'tipo_grupo',0,true,1);
        v_creados:=v_creados+1;
        for v_opcion in select * from jsonb_array_elements(v_grupo->'opciones')
        loop
          if not exists(
            select 1 from public.catalogo_tpv_opciones o
             where o.empresa_id=p_empresa_id and o.local_id=p_local_id and o.grupo_id=v_grupo_id
               and lower(btrim(o.nombre))=lower(v_opcion->>'nombre')
          ) then
            insert into public.catalogo_tpv_opciones(
              id,empresa_id,local_id,grupo_id,currency_code,nombre,tipo_opcion,delta_precio,
              hereda_impuesto,impuesto_pct,max_cantidad,orden,activo,version
            ) values (
              gen_random_uuid(),p_empresa_id,p_local_id,v_grupo_id,'EUR',v_opcion->>'nombre',v_opcion->>'tipo_opcion',
              coalesce((v_opcion->>'delta')::numeric,0),true,null,1,0,true,1
            );
          end if;
        end loop;
      else
        v_omitidos:=array_append(v_omitidos,v_grupo->>'nombre');
      end if;
    end loop;
  end if;

  v_result:=jsonb_build_object(
    'ok',true,'tipo_negocio',v_tipo,'grupos_ejemplo_creados',v_creados,
    'grupos_ejemplo_omitidos',to_jsonb(v_omitidos)
  );
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin perform private.abc_operacion_fallar(p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm)); exception when others then null; end;
  raise;
end $function$;
revoke all on function public.abc_guardar_tipo_negocio(text,text,text,text,boolean,text) from public, anon, authenticated, service_role;
grant execute on function public.abc_guardar_tipo_negocio(text,text,text,text,boolean,text) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_obtener_tipo_negocio(p_empresa_id text, p_local_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tipo text;
begin
  if auth.uid() is null or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then
    raise exception 'abc_config_no_autorizado';
  end if;
  select e.tipo_negocio into v_tipo from public.empresas e where e.id=p_empresa_id;
  return jsonb_build_object('tipo_negocio',v_tipo);
end $function$;
revoke all on function public.abc_obtener_tipo_negocio(text,text) from public, anon, authenticated, service_role;
grant execute on function public.abc_obtener_tipo_negocio(text,text) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_registrar_ticket_correo_enviado(p_operation_id text, p_empresa_id text, p_local_id text, p_checkout_id uuid, p_email text, p_resend_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cmd jsonb;
  v_request jsonb;
  v_result jsonb;
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_INICIAR') then
    raise exception 'abc_ticket_correo_no_autorizado';
  end if;
  if p_operation_id is null or p_checkout_id is null or p_email is null then
    raise exception 'ticket_correo_registro_parametros_invalidos';
  end if;
  if not exists (
    select 1 from public.checkouts c
     where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.id=p_checkout_id
  ) then
    raise exception 'ticket_correo_checkout_no_encontrado';
  end if;

  v_request := jsonb_build_object('checkout_id',p_checkout_id,'email',p_email,'resend_id',p_resend_id);
  v_cmd := private.abc_operacion_iniciar(p_operation_id,p_empresa_id,p_local_id,'ABC_TICKET_CORREO_ENVIADO',v_request,null);
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,
    payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'TICKET_CORREO',p_checkout_id::text,'TICKET_CORREO_ENVIADO',
    jsonb_build_object('email',p_email,'resend_id',p_resend_id),
    auth.uid(),null,now(),current_date
  );

  v_result := jsonb_build_object('ok',true);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin perform private.abc_operacion_fallar(p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm)); exception when others then null; end;
  raise;
end $function$;
revoke all on function public.abc_registrar_ticket_correo_enviado(text,text,text,uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.abc_registrar_ticket_correo_enviado(text,text,text,uuid,text,text) to authenticated;

CREATE OR REPLACE FUNCTION public.abc_vincular_grupo_producto(p_operation_id text, p_empresa_id text, p_local_id text, p_producto_id text, p_currency_code text, p_grupo_id uuid, p_min_selecciones smallint, p_max_selecciones smallint, p_orden integer, p_activo boolean, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_currency text:=upper(btrim(coalesce(p_currency_code,'')));
  v_producto text:=nullif(btrim(coalesce(p_producto_id,'')),'');
  v_min smallint:=coalesce(p_min_selecciones,0);
  v_max smallint:=coalesce(p_max_selecciones,1);
  v_orden integer:=coalesce(p_orden,0);
  v_motivo text:=nullif(btrim(coalesce(p_motivo,'')),'');
  v_request jsonb;
  v_cmd jsonb;
  v_prev public.catalogo_tpv_producto_grupos%rowtype;
  v_found boolean;
  v_version bigint;
  v_result jsonb;
  v_opciones_activas integer;
begin
  if auth.uid() is null or not private.abc_catalogo_puede_gestionar(p_empresa_id,p_local_id) then
    raise exception 'abc_catalogo_no_autorizado';
  end if;
  if v_producto is null then raise exception 'vinculo_producto_requerido'; end if;
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'vinculo_moneda_invalida'; end if;
  if p_grupo_id is null then raise exception 'vinculo_grupo_requerido'; end if;
  if v_min<0 then raise exception 'vinculo_min_invalido'; end if;
  if v_max<1 then raise exception 'vinculo_max_invalido'; end if;
  if v_max<v_min then raise exception 'vinculo_rango_invalido'; end if;
  if p_activo is null then raise exception 'vinculo_estado_requerido'; end if;
  if v_motivo is null then raise exception 'vinculo_motivo_requerido'; end if;

  if p_activo then
    if not exists(
      select 1 from public.catalogo_tpv_productos p
       where p.empresa_id=p_empresa_id and p.local_id=p_local_id and p.producto_id=v_producto
         and p.currency_code=v_currency and p.activo=true
    ) then
      raise exception 'vinculo_producto_no_disponible';
    end if;
    if not exists(
      select 1 from public.catalogo_tpv_grupos_opciones g
       where g.empresa_id=p_empresa_id and g.local_id=p_local_id and g.id=p_grupo_id and g.activo=true
    ) then
      raise exception 'vinculo_grupo_no_disponible';
    end if;
    if v_min>0 then
      select count(*) into v_opciones_activas
        from public.catalogo_tpv_opciones o
       where o.empresa_id=p_empresa_id and o.local_id=p_local_id and o.grupo_id=p_grupo_id
         and o.currency_code=v_currency and o.activo=true;
      if v_opciones_activas=0 then raise exception 'vinculo_grupo_sin_opciones'; end if;
    end if;
  else
    if not exists(
      select 1 from public.catalogo_tpv_productos p
       where p.empresa_id=p_empresa_id and p.local_id=p_local_id and p.producto_id=v_producto
         and p.currency_code=v_currency
    ) then
      raise exception 'vinculo_producto_no_encontrado';
    end if;
    if not exists(
      select 1 from public.catalogo_tpv_grupos_opciones g
       where g.empresa_id=p_empresa_id and g.local_id=p_local_id and g.id=p_grupo_id
    ) then
      raise exception 'vinculo_grupo_no_encontrado';
    end if;
  end if;

  v_request:=jsonb_build_object(
    'producto_id',v_producto,'currency_code',v_currency,'grupo_id',p_grupo_id,'min_selecciones',v_min,
    'max_selecciones',v_max,'orden',v_orden,'activo',p_activo,'motivo',v_motivo
  );
  v_cmd:=private.abc_operacion_iniciar(p_operation_id,p_empresa_id,p_local_id,'ABC_VINCULAR_GRUPO_PRODUCTO',v_request,null);
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;

  perform pg_advisory_xact_lock(hashtext('abc_vinculos_grupo:'||p_empresa_id||'/'||p_local_id));

  select * into v_prev from public.catalogo_tpv_producto_grupos pg
   where pg.empresa_id=p_empresa_id and pg.local_id=p_local_id and pg.producto_id=v_producto
     and pg.currency_code=v_currency and pg.grupo_id=p_grupo_id
   for update;
  v_found:=found;

  if not v_found then
    insert into public.catalogo_tpv_producto_grupos(
      empresa_id,local_id,producto_id,currency_code,grupo_id,min_selecciones,max_selecciones,orden,activo,version
    ) values (
      p_empresa_id,p_local_id,v_producto,v_currency,p_grupo_id,v_min,v_max,v_orden,p_activo,1
    );
    v_version:=1;
  else
    update public.catalogo_tpv_producto_grupos
       set min_selecciones=v_min,max_selecciones=v_max,orden=v_orden,activo=p_activo,version=version+1,updated_at=now()
     where empresa_id=v_prev.empresa_id and local_id=v_prev.local_id and producto_id=v_prev.producto_id
       and currency_code=v_prev.currency_code and grupo_id=v_prev.grupo_id
    returning version into v_version;
  end if;

  v_result:=jsonb_build_object(
    'ok',true,'producto_id',v_producto,'currency_code',v_currency,'grupo_id',p_grupo_id,
    'creado',not v_found,'version',v_version,
    'vinculo',jsonb_build_object('min_selecciones',v_min,'max_selecciones',v_max,'orden',v_orden,'activo',p_activo)
  );
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin perform private.abc_operacion_fallar(p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm)); exception when others then null; end;
  raise;
end $function$;
revoke all on function public.abc_vincular_grupo_producto(text,text,text,text,text,uuid,smallint,smallint,integer,boolean,text) from public, anon, authenticated, service_role;
grant execute on function public.abc_vincular_grupo_producto(text,text,text,text,text,uuid,smallint,smallint,integer,boolean,text) to authenticated;

CREATE OR REPLACE FUNCTION public.pm11_anonimizar_empleado(p_empresa_id text, p_local_id text, p_empleado_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_empleado public.empleados%rowtype;
  v_user_id uuid;
  v_cuenta_retirada boolean := false;
  v_ahora timestamptz := now();
  v_datos_anonimos jsonb;
begin
  if auth.uid() is null
     or not private.pm11_propietario_puede_gestionar_vinculo(p_empresa_id, p_local_id) then
    raise exception 'anonimizacion_empleado_no_autorizada';
  end if;

  if nullif(btrim(p_empleado_id), '') is null then
    raise exception 'empleado_id_requerido';
  end if;
  if nullif(btrim(p_empresa_id), '') is null
     or nullif(btrim(p_local_id), '') is null
     or upper(btrim(p_local_id)) in ('TODOS', 'TODOS LOS LOCALES') then
    raise exception 'anonimizacion_contexto_invalido';
  end if;

  select * into v_empleado
    from public.empleados e
   where e.id = p_empleado_id
   for update;

  if not found then
    raise exception 'empleado_no_encontrado';
  end if;
  if v_empleado.empresa_id <> p_empresa_id or v_empleado.local_id <> p_local_id then
    raise exception 'empleado_contexto_no_coincide';
  end if;

  if v_empleado.estado = 'anonimizado' then
    return jsonb_build_object(
      'ok', true,
      'yaAnonimizado', true,
      'empleado', to_jsonb(v_empleado)
    );
  end if;

  if v_empleado.estado <> 'inactivo' then
    raise exception 'empleado_anonimizacion_requiere_baja';
  end if;

  select p.user_id into v_user_id
    from public.perfiles p
   where p.empleado_id = v_empleado.id
   for update;

  if v_user_id is not null then
    update public.membresias_usuario
       set activo = false,
           updated_at = now()
     where user_id = v_user_id
       and activo = true;

    update public.perfiles
       set empleado_id = null,
           activo = false,
           nombre = null,
           updated_at = now()
     where user_id = v_user_id;

    v_cuenta_retirada := true;
  end if;

  v_datos_anonimos := jsonb_strip_nulls(jsonb_build_object(
    'id', v_empleado.id,
    'empresaId', v_empleado.empresa_id,
    'localId', v_empleado.local_id,
    'estado', 'anonimizado',
    'activo', false,
    'anonimizado', true,
    'anonimizadoAt', v_ahora,
    'historialLaboralConservado', true,
    'puesto', v_empleado.datos->'puesto',
    'departamento', v_empleado.datos->'departamento',
    'fechaAlta', v_empleado.datos->'fechaAlta',
    'fechaBaja', v_empleado.datos->'fechaBaja',
    'fechaContrato', v_empleado.datos->'fechaContrato',
    'tipoContrato', v_empleado.datos->'tipoContrato',
    'horasSemanales', v_empleado.datos->'horasSemanales',
    'pagas', v_empleado.datos->'pagas',
    'salarioBrutoMensual', v_empleado.datos->'salarioBrutoMensual',
    'costeEmpresaMensual', v_empleado.datos->'costeEmpresaMensual',
    'diasVacacionesAnuales', v_empleado.datos->'diasVacacionesAnuales',
    'vacacionesConsumidas', v_empleado.datos->'vacacionesConsumidas'
  ));

  update public.empleados
     set estado = 'anonimizado',
         nombre = null,
         anonimizado_at = v_ahora,
         datos = v_datos_anonimos
   where id = v_empleado.id
  returning * into v_empleado;

  perform private.pm11_auditar_empleado(
    'Personal · anonimizar empleado',
    v_empleado.id,
    v_empleado.empresa_id,
    v_empleado.local_id,
    jsonb_build_object(
      'estadoAnterior', 'inactivo',
      'estadoNuevo', 'anonimizado',
      'cuentaAccesoRetirada', v_cuenta_retirada,
      'datosIdentificativosEliminados', true
    )
  );

  return jsonb_build_object(
    'ok', true,
    'yaAnonimizado', false,
    'cuentaAccesoRetirada', v_cuenta_retirada,
    'empleado', to_jsonb(v_empleado)
  );
end;
$function$;
revoke all on function public.pm11_anonimizar_empleado(text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.pm11_anonimizar_empleado(text,text,text) to authenticated;
grant execute on function public.pm11_anonimizar_empleado(text,text,text) to service_role;

CREATE OR REPLACE FUNCTION public.pm11_crear_prefiltro_candidato(p_empresa_id text, p_local_id text, p_candidato_nombre text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_token text;
begin
  if auth.uid() is null or not private.pm11_puede_mutar_personal(p_empresa_id, p_local_id) then
    raise exception 'personal_contexto_no_autorizado';
  end if;
  if nullif(btrim(p_candidato_nombre), '') is null then
    raise exception 'prefiltro_candidato_nombre_requerido';
  end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.prefiltros_candidatos (token, candidato_nombre, estado, empresa_id, local_id)
  values (v_token, btrim(p_candidato_nombre), 'pendiente', p_empresa_id, p_local_id);
  return v_token;
end;
$function$;
revoke all on function public.pm11_crear_prefiltro_candidato(text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.pm11_crear_prefiltro_candidato(text,text,text) to authenticated;

CREATE OR REPLACE FUNCTION public.pm11_desvincular_cuenta_empleado(p_empresa_id text, p_local_id text, p_empleado_id text, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_empleado public.empleados%rowtype;
  v_perfil public.perfiles%rowtype;
begin
  if auth.uid() is null
     or not private.pm11_propietario_puede_gestionar_vinculo(p_empresa_id, p_local_id) then
    raise exception 'desvinculo_cuenta_no_autorizado';
  end if;

  select * into v_empleado from public.empleados e where e.id = p_empleado_id for update;
  if not found then raise exception 'empleado_no_encontrado'; end if;
  if v_empleado.empresa_id <> p_empresa_id or v_empleado.local_id <> p_local_id then
    raise exception 'empleado_contexto_no_coincide';
  end if;

  select * into v_perfil from public.perfiles p where p.user_id = p_user_id for update;
  if not found then raise exception 'cuenta_perfil_no_encontrado'; end if;

  if v_perfil.empleado_id is null then
    return jsonb_build_object('ok', true,'yaDesvinculado', true,'empleadoId', p_empleado_id,'userId', p_user_id);
  end if;
  if v_perfil.empleado_id <> p_empleado_id then raise exception 'cuenta_vinculada_otro_empleado'; end if;

  update public.perfiles set empleado_id = null, updated_at = now() where user_id = p_user_id;
  perform private.pm11_auditar_empleado('Personal · desvincular cuenta empleado',v_empleado.id,v_empleado.empresa_id,v_empleado.local_id,jsonb_build_object('cuentaUserId', p_user_id));
  return jsonb_build_object('ok', true,'yaDesvinculado', false,'empleadoId', v_empleado.id,'userId', p_user_id);
end;
$function$;
revoke all on function public.pm11_desvincular_cuenta_empleado(text,text,text,uuid) from public, anon, authenticated, service_role;
grant execute on function public.pm11_desvincular_cuenta_empleado(text,text,text,uuid) to authenticated;
grant execute on function public.pm11_desvincular_cuenta_empleado(text,text,text,uuid) to service_role;

CREATE OR REPLACE FUNCTION public.pm11_eliminar_prefiltro_candidato(p_empresa_id text, p_local_id text, p_token text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text; v_local text;
begin
  if auth.uid() is null or not private.pm11_puede_mutar_personal(p_empresa_id, p_local_id) then
    raise exception 'personal_contexto_no_autorizado';
  end if;
  select empresa_id, local_id into v_empresa, v_local
    from public.prefiltros_candidatos where token = p_token;
  if not found then
    return false;
  end if;
  if v_empresa is distinct from p_empresa_id or v_local is distinct from p_local_id then
    raise exception 'prefiltro_candidato_contexto_no_coincide';
  end if;
  delete from public.prefiltros_candidatos where token = p_token;
  return true;
end;
$function$;
revoke all on function public.pm11_eliminar_prefiltro_candidato(text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.pm11_eliminar_prefiltro_candidato(text,text,text) to authenticated;

CREATE OR REPLACE FUNCTION public.pm11_migrar_empleados_legacy(p_empresa_id text, p_local_id text, p_fichas jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_preview jsonb;
  v_ficha jsonb;
  v_norm jsonb;
  v_id text;
  v_insertados integer := 0;
  v_omitidos integer := 0;
  v_empleado public.empleados%rowtype;
begin
  if auth.uid() is null or not private.pm11_puede_migrar_personal(p_empresa_id, p_local_id) then
    raise exception 'personal_migracion_no_autorizada';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('pm11:migracion:' || p_empresa_id || ':' || p_local_id, 0));
  v_preview := public.pm11_previsualizar_migracion_empleados_legacy(p_empresa_id, p_local_id, p_fichas);

  if coalesce((v_preview->>'problemas')::integer, 0) > 0 then
    return jsonb_build_object(
      'ok', false,
      'codigo', 'migracion_legacy_bloqueada',
      'preview', v_preview
    );
  end if;

  for v_ficha in select value from jsonb_array_elements(p_fichas)
  loop
    v_norm := private.pm11_normalizar_empleado_legacy(v_ficha, p_empresa_id, p_local_id);
    v_id := v_norm->>'id';

    if exists (select 1 from public.empleados e where e.id = v_id) then
      v_omitidos := v_omitidos + 1;
      continue;
    end if;

    insert into public.empleados(
      id, empresa_id, local_id, estado, nombre, datos,
      created_at, baja_at, reactivado_at, anonimizado_at
    ) values (
      v_id,
      p_empresa_id,
      p_local_id,
      v_norm->>'estado',
      nullif(v_norm->>'nombre',''),
      v_norm->'datos',
      coalesce((v_norm->>'createdAt')::timestamptz, now()),
      (v_norm->>'bajaAt')::timestamptz,
      (v_norm->>'reactivadoAt')::timestamptz,
      (v_norm->>'anonimizadoAt')::timestamptz
    ) returning * into v_empleado;

    perform private.pm11_auditar_empleado(
      'Personal · migrar empleado legacy',
      v_empleado.id,
      v_empleado.empresa_id,
      v_empleado.local_id,
      jsonb_build_object('origen', 'legacy_kv', 'estadoMigrado', v_empleado.estado)
    );

    v_insertados := v_insertados + 1;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'empresaId', p_empresa_id,
    'localId', p_local_id,
    'insertados', v_insertados,
    'omitidosYaMigrados', v_omitidos,
    'kvEliminado', false,
    'preview', v_preview
  );
end;
$function$;
revoke all on function public.pm11_migrar_empleados_legacy(text,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.pm11_migrar_empleados_legacy(text,text,jsonb) to authenticated;
grant execute on function public.pm11_migrar_empleados_legacy(text,text,jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.pm11_previsualizar_migracion_empleados_legacy(p_empresa_id text, p_local_id text, p_fichas jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_ficha jsonb;
  v_norm jsonb;
  v_exist public.empleados%rowtype;
  v_id text;
  v_idx bigint;
  v_total integer := 0;
  v_candidatos integer := 0;
  v_ya_migrados integer := 0;
  v_problemas integer := 0;
  v_vistos jsonb := '{}'::jsonb;
  v_detalles jsonb := '[]'::jsonb;
  v_codigo text;
begin
  if auth.uid() is null or not private.pm11_puede_migrar_personal(p_empresa_id, p_local_id) then
    raise exception 'personal_migracion_no_autorizada';
  end if;
  if p_fichas is null or jsonb_typeof(p_fichas) <> 'array' then
    raise exception 'empleados_legacy_array_requerido';
  end if;
  if jsonb_array_length(p_fichas) > 500 then
    raise exception 'empleados_legacy_limite_500';
  end if;

  v_total := jsonb_array_length(p_fichas);

  for v_ficha, v_idx in
    select value, ordinality
      from jsonb_array_elements(p_fichas) with ordinality
  loop
    begin
      v_norm := private.pm11_normalizar_empleado_legacy(v_ficha, p_empresa_id, p_local_id);
      v_id := v_norm->>'id';

      if v_vistos ? v_id then
        v_problemas := v_problemas + 1;
        v_detalles := v_detalles || jsonb_build_array(jsonb_build_object(
          'indice', v_idx,
          'empleadoId', v_id,
          'estado', 'problema',
          'codigo', 'empleado_legacy_id_duplicado_en_lote'
        ));
        continue;
      end if;
      v_vistos := v_vistos || jsonb_build_object(v_id, true);

      select * into v_exist from public.empleados e where e.id = v_id;
      if found then
        if v_exist.empresa_id <> p_empresa_id or v_exist.local_id <> p_local_id then
          v_problemas := v_problemas + 1;
          v_detalles := v_detalles || jsonb_build_array(jsonb_build_object(
            'indice', v_idx,
            'empleadoId', v_id,
            'estado', 'problema',
            'codigo', 'empleado_legacy_id_colision_otro_contexto'
          ));
        elsif v_exist.estado = v_norm->>'estado'
          and v_exist.nombre is not distinct from nullif(v_norm->>'nombre','')
          and v_exist.datos = v_norm->'datos' then
          v_ya_migrados := v_ya_migrados + 1;
          v_detalles := v_detalles || jsonb_build_array(jsonb_build_object(
            'indice', v_idx,
            'empleadoId', v_id,
            'estado', 'ya_migrado'
          ));
        else
          v_problemas := v_problemas + 1;
          v_detalles := v_detalles || jsonb_build_array(jsonb_build_object(
            'indice', v_idx,
            'empleadoId', v_id,
            'estado', 'problema',
            'codigo', 'empleado_legacy_conflicto_con_sql'
          ));
        end if;
      else
        v_candidatos := v_candidatos + 1;
        v_detalles := v_detalles || jsonb_build_array(jsonb_build_object(
          'indice', v_idx,
          'empleadoId', v_id,
          'estado', 'candidato'
        ));
      end if;
    exception when others then
      v_problemas := v_problemas + 1;
      v_codigo := case
        when SQLERRM like 'empleado_%' then SQLERRM
        else 'empleado_legacy_invalido'
      end;
      v_detalles := v_detalles || jsonb_build_array(jsonb_build_object(
        'indice', v_idx,
        'empleadoId', nullif(btrim(coalesce(v_ficha->>'id', v_ficha->>'empleadoId', '')), ''),
        'estado', 'problema',
        'codigo', v_codigo
      ));
    end;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'empresaId', p_empresa_id,
    'localId', p_local_id,
    'total', v_total,
    'candidatos', v_candidatos,
    'yaMigrados', v_ya_migrados,
    'problemas', v_problemas,
    'puedeMigrar', v_problemas = 0,
    'detalles', v_detalles
  );
end;
$function$;
revoke all on function public.pm11_previsualizar_migracion_empleados_legacy(text,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.pm11_previsualizar_migracion_empleados_legacy(text,text,jsonb) to authenticated;
grant execute on function public.pm11_previsualizar_migracion_empleados_legacy(text,text,jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.pm11_vincular_cuenta_empleado(p_empresa_id text, p_local_id text, p_empleado_id text, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_empleado public.empleados%rowtype;
  v_perfil public.perfiles%rowtype;
begin
  if auth.uid() is null
     or not private.pm11_propietario_puede_gestionar_vinculo(p_empresa_id, p_local_id) then
    raise exception 'vinculo_cuenta_no_autorizado';
  end if;

  if not private.pm11_local_activo(p_empresa_id, p_local_id) then
    raise exception 'vinculo_cuenta_local_inactivo';
  end if;

  select * into v_empleado
    from public.empleados e
   where e.id = p_empleado_id
   for update;

  if not found then
    raise exception 'empleado_no_encontrado';
  end if;
  if v_empleado.empresa_id <> p_empresa_id or v_empleado.local_id <> p_local_id then
    raise exception 'empleado_contexto_no_coincide';
  end if;
  if v_empleado.estado <> 'activo' then
    raise exception 'empleado_no_activo_para_vincular_cuenta';
  end if;

  select * into v_perfil
    from public.perfiles p
   where p.user_id = p_user_id
   for update;

  if not found then
    raise exception 'cuenta_perfil_no_encontrado';
  end if;

  if v_perfil.empleado_id = p_empleado_id then
    return jsonb_build_object('ok', true,'yaVinculado', true,'empleadoId', p_empleado_id,'userId', p_user_id);
  end if;

  if v_perfil.empleado_id is not null then
    raise exception 'cuenta_ya_vinculada_otro_empleado';
  end if;

  if exists (select 1 from public.perfiles p where p.empleado_id = p_empleado_id and p.user_id <> p_user_id) then
    raise exception 'empleado_cuenta_ya_vinculada';
  end if;

  if not exists (
    select 1 from public.membresias_usuario m
     where m.user_id = p_user_id and m.activo = true and m.empresa_id = v_empleado.empresa_id
       and (m.todos_locales = true or (m.todos_locales = false and m.local_id = v_empleado.local_id))
  ) then
    raise exception 'cuenta_sin_membresia_compatible_empleado';
  end if;

  if exists (
    select 1 from public.membresias_usuario m
     where m.user_id = p_user_id and m.activo = true
       and (m.empresa_id <> v_empleado.empresa_id
            or not (m.todos_locales = true or (m.todos_locales = false and m.local_id = v_empleado.local_id)))
  ) then
    raise exception 'cuenta_membresia_activa_incompatible_empleado';
  end if;

  update public.perfiles set empleado_id = p_empleado_id, updated_at = now()
   where user_id = p_user_id
  returning * into v_perfil;

  perform private.pm11_auditar_empleado('Personal · vincular cuenta empleado',v_empleado.id,v_empleado.empresa_id,v_empleado.local_id,jsonb_build_object('cuentaUserId', p_user_id));

  return jsonb_build_object('ok', true,'yaVinculado', false,'empleadoId', v_empleado.id,'userId', v_perfil.user_id);
end;
$function$;
revoke all on function public.pm11_vincular_cuenta_empleado(text,text,text,uuid) from public, anon, authenticated, service_role;
grant execute on function public.pm11_vincular_cuenta_empleado(text,text,text,uuid) to authenticated;
grant execute on function public.pm11_vincular_cuenta_empleado(text,text,text,uuid) to service_role;

CREATE OR REPLACE FUNCTION public.pm12_cerrar_conteo(p_empresa_id text, p_local_id text, p_conteo jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare v_id text; v_responsable_id text; v_responsable_nombre text; v_cerrado_en timestamptz; v_empleado public.empleados%rowtype; v_existente public.pm12_conteo_cierres%rowtype; v_conteo jsonb; v_cierre jsonb; v_responsables jsonb; v_audit_id text;
begin
 if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) or coalesce(private.la_rol(),'') <> 'Propietario' then raise exception 'cierre_no_autorizado'; end if;
 if p_empresa_id is null or p_local_id is null or lower(p_local_id)='todos' or not coalesce(private.la_tiene_empresa(p_empresa_id),false) or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then raise exception 'contexto_no_autorizado'; end if;
 if jsonb_typeof(p_conteo) is distinct from 'object' then raise exception 'conteo_invalido'; end if;
 v_id:=nullif(btrim(p_conteo->>'id'),'');
 if v_id is null or p_conteo->>'empresaId' is distinct from p_empresa_id or p_conteo->>'localId' is distinct from p_local_id or coalesce((p_conteo->>'completado')::boolean,false) is not true or coalesce(p_conteo->>'estado','') not in ('COMPLETADO','PARCIAL') then raise exception 'conteo_invalido'; end if;
 v_responsable_id:=coalesce(nullif(btrim(p_conteo->'cierre'->>'responsableId'),''),nullif(btrim(p_conteo->'responsables'->>'contadoPorId'),''));
 if v_responsable_id is null then raise exception 'responsable_obligatorio'; end if;
 select * into v_empleado from public.empleados where id=v_responsable_id and empresa_id=p_empresa_id and local_id=p_local_id and estado='activo' for share;
 if not found then raise exception 'responsable_no_valido'; end if;
 v_responsable_nombre:=coalesce(nullif(btrim(p_conteo->'cierre'->>'responsableNombre'),''),v_empleado.nombre);
 if v_responsable_nombre is distinct from v_empleado.nombre then raise exception 'responsable_no_valido'; end if;
 v_cerrado_en:=coalesce(nullif(p_conteo->>'cerradoEn','')::timestamptz,now());
 select * into v_existente from public.pm12_conteo_cierres where empresa_id=p_empresa_id and local_id=p_local_id and conteo_id=v_id for update;
 if found then return jsonb_build_object('ok',true,'replayed',true,'conteo',v_existente.conteo,'responsableId',v_existente.responsable_id,'responsableNombre',v_existente.responsable_nombre,'cerradoEn',v_existente.cerrado_en); end if;
 v_responsables:=coalesce(p_conteo->'responsables','{}'::jsonb)||jsonb_build_object('contadoPorId',v_empleado.id,'contadoPor',v_empleado.nombre);
 v_cierre:=coalesce(p_conteo->'cierre','{}'::jsonb)||jsonb_build_object('actorId',v_empleado.id,'actorNombre',v_empleado.nombre,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en);
 v_conteo:=p_conteo||jsonb_build_object('empresaId',p_empresa_id,'localId',p_local_id,'completado',true,'cerradoEn',v_cerrado_en,'responsables',v_responsables,'cierre',v_cierre);
 insert into public.pm12_conteo_cierres(empresa_id,local_id,conteo_id,conteo,responsable_id,responsable_nombre,actor_user_id,cerrado_en) values(p_empresa_id,p_local_id,v_id,v_conteo,v_empleado.id,v_empleado.nombre,auth.uid(),v_cerrado_en);
 v_audit_id:='pm12-cierre-conteo:'||p_empresa_id||':'||p_local_id||':'||v_id;
 insert into public.auditoria_registro(id,fecha,datos,empresa_id,local_id,actor_user_id) values(v_audit_id,current_date,jsonb_build_object('accion','Finalizar conteo','conteoId',v_id,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en,'estado',v_conteo->>'estado'),p_empresa_id,p_local_id,auth.uid()) on conflict(id) do nothing;
 return jsonb_build_object('ok',true,'replayed',false,'conteo',v_conteo,'responsableId',v_empleado.id,'responsableNombre',v_empleado.nombre,'cerradoEn',v_cerrado_en);
end;$function$;
revoke all on function public.pm12_cerrar_conteo(text,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.pm12_cerrar_conteo(text,text,jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.pm12_listar_cierres(p_empresa_id text, p_local_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
begin
 if auth.uid() is null or not coalesce(private.la_usuario_activo(),false) or not coalesce(private.la_tiene_empresa(p_empresa_id),false) or not coalesce(private.la_tiene_local(p_empresa_id,p_local_id),false) then raise exception 'contexto_no_autorizado'; end if;
 return coalesce((select jsonb_agg(conteo order by cerrado_en desc) from public.pm12_conteo_cierres where empresa_id=p_empresa_id and local_id=p_local_id),'[]'::jsonb);
end;$function$;
revoke all on function public.pm12_listar_cierres(text,text) from public, anon, authenticated, service_role;
grant execute on function public.pm12_listar_cierres(text,text) to authenticated;

CREATE OR REPLACE FUNCTION private.abc_b07_payload_sin_tarjeta(p_payload jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_item record;
  v_key text;
begin
  if p_payload is null then return false; end if;
  if jsonb_typeof(p_payload) = 'object' then
    for v_item in select key, value from jsonb_each(p_payload) loop
      v_key := lower(replace(replace(v_item.key, '-', '_'), ' ', '_'));
      if v_key in (
        'pan','cvv','cvc','cid','card_number','cardnumber','numero_tarjeta',
        'security_code','payment_method_details','private_key','secret_value'
      ) then
        return false;
      end if;
      if jsonb_typeof(v_item.value) in ('object','array')
         and not private.abc_b07_payload_sin_tarjeta(v_item.value) then
        return false;
      end if;
    end loop;
  elsif jsonb_typeof(p_payload) = 'array' then
    for v_item in select value from jsonb_array_elements(p_payload) loop
      if jsonb_typeof(v_item.value) in ('object','array')
         and not private.abc_b07_payload_sin_tarjeta(v_item.value) then
        return false;
      end if;
    end loop;
  end if;
  return true;
end;
$function$;
revoke all on function private.abc_b07_payload_sin_tarjeta(jsonb) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.abc_b09_completar_operacion(p_operation_id text, p_resultado jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_row public.abc_b09_operaciones%rowtype;
begin
  update public.abc_b09_operaciones
     set status='COMPLETADA',resultado=coalesce(p_resultado,'{}'::jsonb),completed_at=now()
   where operation_id=p_operation_id and status='PROCESANDO'
  returning * into v_row;
  if not found then raise exception 'abc_b09_operacion_no_procesando'; end if;
  return coalesce(p_resultado,'{}'::jsonb) || jsonb_build_object('operation_id',p_operation_id);
end;
$function$;
revoke all on function private.abc_b09_completar_operacion(text,jsonb) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.abc_b09_iniciar_operacion(p_operation_id text, p_empresa_id text, p_local_id text, p_command_type text, p_request jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_request jsonb := coalesce(p_request,'{}'::jsonb);
  v_hash text := private.abc_request_hash(v_request);
  v_existing public.abc_b09_operaciones%rowtype;
begin
  perform private.abc_b09_requerir_service_role();
  perform private.abc_lock_operation_id(p_operation_id);
  select * into v_existing
    from public.abc_b09_operaciones
   where operation_id=p_operation_id
   for update;
  if found then
    if v_existing.empresa_id is distinct from p_empresa_id
       or v_existing.local_id is distinct from p_local_id
       or v_existing.command_type is distinct from upper(btrim(p_command_type))
       or v_existing.request_hash is distinct from v_hash then
      raise exception 'operation_id_conflict';
    end if;
    return jsonb_build_object(
      'replayed',true,
      'status',v_existing.status,
      'resultado',v_existing.resultado
    );
  end if;

  insert into public.abc_b09_operaciones(
    operation_id,empresa_id,local_id,command_type,request_hash
  ) values (
    p_operation_id,p_empresa_id,p_local_id,upper(btrim(p_command_type)),v_hash
  );
  return jsonb_build_object('replayed',false,'status','PROCESANDO');
end;
$function$;
revoke all on function private.abc_b09_iniciar_operacion(text,text,text,text,jsonb) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.abc_b09_requerir_service_role()
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'abc_b09_no_autorizado';
  end if;
end;
$function$;
revoke all on function private.abc_b09_requerir_service_role() from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.pm11_membresias_vinculo_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_empleado public.empleados%rowtype;
  v_empleado_id text;
begin
  if new.activo is distinct from true then
    return new;
  end if;

  select p.empleado_id into v_empleado_id
    from public.perfiles p
   where p.user_id = new.user_id;

  if v_empleado_id is null then
    return new;
  end if;

  select * into v_empleado
    from public.empleados e
   where e.id = v_empleado_id;

  if not found then
    raise exception 'membresia_empleado_vinculado_no_existe';
  end if;

  if new.empresa_id <> v_empleado.empresa_id
     or not (
       new.todos_locales = true
       or (new.todos_locales = false and new.local_id = v_empleado.local_id)
     ) then
    raise exception 'membresia_incompatible_con_empleado_vinculado';
  end if;

  return new;
end;
$function$;
revoke all on function private.pm11_membresias_vinculo_guard() from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.pm11_normalizar_empleado_legacy(p_ficha jsonb, p_empresa_id text, p_local_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_id text;
  v_nombre text;
  v_empresa_legacy text;
  v_local_legacy text;
  v_estado_raw text;
  v_estado text;
  v_activo_raw text;
  v_anon_raw text;
  v_datos jsonb;
  v_created_at timestamptz;
  v_baja_at timestamptz;
  v_reactivado_at timestamptz;
  v_anonimizado_at timestamptz;
begin
  if p_ficha is null or jsonb_typeof(p_ficha) <> 'object' then
    raise exception 'empleado_legacy_no_objeto';
  end if;

  v_id := nullif(btrim(coalesce(p_ficha->>'id', p_ficha->>'empleadoId', '')), '');
  if v_id is null then
    raise exception 'empleado_legacy_id_requerido';
  end if;

  v_empresa_legacy := nullif(btrim(coalesce(p_ficha->>'empresaId', '')), '');
  if v_empresa_legacy is not null and v_empresa_legacy <> p_empresa_id then
    raise exception 'empleado_legacy_empresa_no_coincide';
  end if;

  v_local_legacy := nullif(btrim(coalesce(p_ficha->>'localId', '')), '');
  if v_local_legacy is not null and v_local_legacy <> p_local_id then
    raise exception 'empleado_legacy_local_no_coincide';
  end if;

  v_estado_raw := lower(btrim(coalesce(p_ficha->>'estado', '')));
  if v_estado_raw not in ('', 'activo', 'inactivo', 'anonimizado') then
    raise exception 'empleado_legacy_estado_invalido';
  end if;

  v_activo_raw := lower(btrim(coalesce(p_ficha->>'activo', '')));
  v_anon_raw := lower(btrim(coalesce(p_ficha->>'anonimizado', '')));

  if v_estado_raw = 'anonimizado' or v_anon_raw in ('true','1','yes','si','sí') then
    v_estado := 'anonimizado';
  elsif v_estado_raw = 'inactivo' or v_activo_raw in ('false','0','no') then
    v_estado := 'inactivo';
  else
    v_estado := 'activo';
  end if;

  v_nombre := nullif(btrim(coalesce(p_ficha->>'nombre', '')), '');
  if v_estado <> 'anonimizado' and v_nombre is null then
    raise exception 'empleado_legacy_nombre_requerido';
  end if;

  v_created_at := private.pm11_try_timestamptz(coalesce(p_ficha->>'creadoEn', p_ficha->>'createdAt'));
  v_baja_at := private.pm11_try_timestamptz(p_ficha->>'bajaAt');
  v_reactivado_at := private.pm11_try_timestamptz(p_ficha->>'reactivadoAt');
  v_anonimizado_at := private.pm11_try_timestamptz(p_ficha->>'anonimizadoAt');

  if v_estado = 'inactivo' and v_baja_at is null then
    v_baja_at := now();
  end if;
  if v_estado = 'anonimizado' then
    if v_baja_at is null then v_baja_at := now(); end if;
    if v_anonimizado_at is null then v_anonimizado_at := now(); end if;
  end if;
  if v_reactivado_at is not null and v_baja_at is null then
    v_baja_at := v_reactivado_at;
  end if;

  v_datos := p_ficha
    - 'empleadoId'
    - 'empresaId'
    - 'localId'
    - 'estado'
    - 'activo'
    - 'anonimizado'
    - 'bajaAt'
    - 'reactivadoAt'
    - 'anonimizadoAt'
    - 'creadoEn'
    - 'createdAt'
    - 'actualizadoAt'
    - 'updatedAt';

  if v_estado = 'anonimizado' then
    v_nombre := null;
    v_datos := v_datos
      - 'nombre'
      - 'dni'
      - 'nie'
      - 'pin'
      - 'email'
      - 'telefono'
      - 'direccion'
      - 'emailCuenta'
      - 'rolCuenta'
      - 'tieneCuenta'
      - 'documentos'
      - 'ausencias';
  end if;

  v_datos := v_datos || jsonb_build_object(
    'id', v_id,
    'empresaId', p_empresa_id,
    'localId', p_local_id,
    'nombre', v_nombre,
    'estado', v_estado,
    'activo', v_estado = 'activo',
    'anonimizado', v_estado = 'anonimizado',
    'migradoDesdeLegacy', true
  );

  perform private.pm11_validar_datos_laborales(v_datos);

  return jsonb_build_object(
    'id', v_id,
    'empresaId', p_empresa_id,
    'localId', p_local_id,
    'estado', v_estado,
    'nombre', v_nombre,
    'datos', v_datos,
    'createdAt', v_created_at,
    'bajaAt', v_baja_at,
    'reactivadoAt', v_reactivado_at,
    'anonimizadoAt', v_anonimizado_at
  );
end;
$function$;
revoke all on function private.pm11_normalizar_empleado_legacy(jsonb,text,text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.pm11_perfiles_guard_sensible()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
begin
  if current_user = 'authenticated' then
    if new.rol is distinct from old.rol then
      raise exception 'perfil_rol_no_autogestionable';
    end if;
    if new.activo is distinct from old.activo then
      raise exception 'perfil_activo_no_autogestionable';
    end if;
    if new.empleado_id is distinct from old.empleado_id then
      raise exception 'perfil_empleado_no_autogestionable';
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function private.pm11_perfiles_guard_sensible() from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.pm11_perfiles_vinculo_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_empleado public.empleados%rowtype;
begin
  if tg_op = 'UPDATE'
     and old.empleado_id is not null
     and new.empleado_id is not null
     and new.empleado_id is distinct from old.empleado_id then
    raise exception 'perfil_empleado_cambio_requiere_desvincular';
  end if;

  if new.empleado_id is null then
    return new;
  end if;

  select * into v_empleado
    from public.empleados e
   where e.id = new.empleado_id;

  if not found then
    raise exception 'perfil_empleado_no_existe';
  end if;

  if exists (
    select 1
      from public.perfiles p
     where p.empleado_id = new.empleado_id
       and p.user_id <> new.user_id
  ) then
    raise exception 'empleado_cuenta_ya_vinculada';
  end if;

  if not exists (
    select 1
      from public.membresias_usuario m
     where m.user_id = new.user_id
       and m.activo = true
       and m.empresa_id = v_empleado.empresa_id
       and (
         m.todos_locales = true
         or (m.todos_locales = false and m.local_id = v_empleado.local_id)
       )
  ) then
    raise exception 'cuenta_sin_membresia_compatible_empleado';
  end if;

  if exists (
    select 1
      from public.membresias_usuario m
     where m.user_id = new.user_id
       and m.activo = true
       and (
         m.empresa_id <> v_empleado.empresa_id
         or not (
           m.todos_locales = true
           or (m.todos_locales = false and m.local_id = v_empleado.local_id)
         )
       )
  ) then
    raise exception 'cuenta_membresia_activa_incompatible_empleado';
  end if;

  return new;
end;
$function$;
revoke all on function private.pm11_perfiles_vinculo_guard() from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.pm11_propietario_puede_gestionar_vinculo(p_empresa_id text, p_local_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
  select private.la_usuario_activo()
     and nullif(btrim(p_empresa_id), '') is not null
     and nullif(btrim(p_local_id), '') is not null
     and upper(btrim(p_local_id)) not in ('TODOS', 'TODOS LOS LOCALES')
     and exists (
       select 1
         from public.membresias_usuario m
        where m.user_id = auth.uid()
          and m.empresa_id = p_empresa_id
          and m.activo = true
          and m.rol = 'Propietario'
          and (m.todos_locales = true or m.local_id = p_local_id)
     );
$function$;
revoke all on function private.pm11_propietario_puede_gestionar_vinculo(text,text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.pm11_registrar_auditoria(p_id text, p_usuario text, p_accion text, p_detalle text, p_fecha date, p_hora text, p_empresa_id text, p_local_id text, p_empleado_sesion text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_empleado_id text;
  v_actor_nombre text;
  v_id text := nullif(btrim(p_id), '');
  v_accion text := nullif(btrim(p_accion), '');
  v_fecha date := coalesce(p_fecha, current_date);
  v_hora text := coalesce(nullif(btrim(p_hora), ''), to_char(clock_timestamp(), 'HH24:MI'));
  v_empresa text := nullif(btrim(p_empresa_id), '');
  v_local text := nullif(btrim(p_local_id), '');
  v_datos jsonb;
  v_existente public.auditoria_registro%rowtype;
  v_insertados integer := 0;
begin
  if v_uid is null or not private.la_usuario_activo() then
    raise exception 'usuario_inactivo_o_no_autenticado';
  end if;
  if v_id is null then raise exception 'auditoria_id_invalido'; end if;
  if v_accion is null then raise exception 'auditoria_accion_requerida'; end if;
  if v_empresa is null then
    select case when count(distinct m.empresa_id) = 1 then min(m.empresa_id) end
      into v_empresa from public.membresias_usuario m
     where m.user_id = v_uid and m.activo = true;
  end if;
  if v_empresa is null or not private.la_tiene_empresa(v_empresa) then
    raise exception 'empresa_no_autorizada';
  end if;
  if v_local is not null and upper(v_local) = 'TODOS' then v_local := null; end if;
  if v_local is not null and not private.la_tiene_local(v_empresa, v_local) then
    raise exception 'local_no_autorizado';
  end if;

  if nullif(btrim(p_empleado_sesion), '') is not null then
    select s.empleado_id, e.nombre
      into v_empleado_id, v_actor_nombre
      from private.pm11_empleado_sesion s
      join public.empleados e on e.id = s.empleado_id
     where s.token_hash = encode(extensions.digest(btrim(p_empleado_sesion), 'sha256'), 'hex')
       and s.user_id = v_uid
       and s.empresa_id = v_empresa
       and (v_local is null or s.local_id = v_local)
       and e.estado = 'activo'
       and s.expires_at > clock_timestamp();
    if v_empleado_id is null then
      raise exception 'auditoria_sesion_empleado_no_autorizada';
    end if;
    update private.pm11_empleado_sesion
       set last_seen_at = clock_timestamp(), expires_at = clock_timestamp() + interval '12 hours'
     where token_hash = encode(extensions.digest(btrim(p_empleado_sesion), 'sha256'), 'hex');
  else
    select p.empleado_id, p.nombre into v_empleado_id, v_actor_nombre
      from public.perfiles p where p.user_id = v_uid and p.activo = true;
  end if;

  v_datos := jsonb_build_object(
    'id', v_id, 'fecha', v_fecha::text, 'hora', v_hora,
    'usuario', coalesce(nullif(v_actor_nombre, ''), 'Cuenta sin nombre'),
    'usuarioAutenticado', v_uid::text, 'accion', v_accion,
    'detalle', coalesce(p_detalle, ''), 'empresaId', v_empresa,
    'localId', v_local, 'actorUserId', v_uid
  ) || case when v_empleado_id is null then '{}'::jsonb
            else jsonb_build_object('empleadoId', v_empleado_id) end;

  insert into public.auditoria_registro (
    id, fecha, datos, empresa_id, local_id, actor_user_id, actor_empleado_id
  ) values (
    v_id, v_fecha, v_datos, v_empresa, v_local, v_uid, v_empleado_id
  ) on conflict (id) do nothing;
  get diagnostics v_insertados = row_count;
  select * into v_existente from public.auditoria_registro where id = v_id;
  if not found then raise exception 'auditoria_replay_no_resuelto'; end if;
  if v_insertados = 0 and (
       v_existente.fecha is distinct from v_fecha
       or v_existente.datos is distinct from v_datos
       or v_existente.empresa_id is distinct from v_empresa
       or v_existente.local_id is distinct from v_local
       or v_existente.actor_user_id is distinct from v_uid
       or v_existente.actor_empleado_id is distinct from v_empleado_id
     ) then
    raise exception 'auditoria_id_conflict';
  end if;
  return jsonb_build_object(
    'ok', true, 'id', v_id, 'empresaId', v_empresa, 'localId', v_local,
    'actorUserId', v_uid, 'actorEmpleadoId', v_empleado_id,
    'replayed', v_insertados = 0
  );
end;
$function$;
revoke all on function private.pm11_registrar_auditoria(text,text,text,text,date,text,text,text,text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.pm11_try_timestamptz(p_text text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
begin
  if nullif(btrim(coalesce(p_text, '')), '') is null then
    return null;
  end if;
  begin
    return p_text::timestamptz;
  exception when others then
    return null;
  end;
end;
$function$;
revoke all on function private.pm11_try_timestamptz(text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.registrar_auditoria(p_id text, p_usuario text, p_accion text, p_detalle text, p_fecha date, p_hora text, p_empresa_id text, p_local_id text, p_empleado_sesion text)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.pm11_registrar_auditoria(
    p_id, p_usuario, p_accion, p_detalle, p_fecha, p_hora,
    p_empresa_id, p_local_id, p_empleado_sesion
  );
$function$;
revoke all on function public.registrar_auditoria(text,text,text,text,date,text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.registrar_auditoria(text,text,text,text,date,text,text,text,text) to authenticated;

do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'abc_empresa_tipo_negocio' and conrelid = 'public.empresas'::regclass) then
    execute $ddl$alter table public.empresas add constraint abc_empresa_tipo_negocio CHECK (((tipo_negocio IS NULL) OR (tipo_negocio = ANY (ARRAY['BAR'::text, 'RESTAURANTE'::text, 'CAFETERIA'::text, 'PASTELERIA'::text, 'TIENDA'::text, 'OTRO'::text]))))$ddl$;
  end if;
end $guarda$;
do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'auditoria_registro_actor_user_id_fkey' and conrelid = 'public.auditoria_registro'::regclass) then
    execute $ddl$alter table public.auditoria_registro add constraint auditoria_registro_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES auth.users(id) ON DELETE SET NULL not valid$ddl$;
  end if;
end $guarda$;
alter table public.auditoria_registro validate constraint auditoria_registro_actor_user_id_fkey;
do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'pm11_perfiles_empleado_no_vacio' and conrelid = 'public.perfiles'::regclass) then
    execute $ddl$alter table public.perfiles add constraint pm11_perfiles_empleado_no_vacio CHECK (((empleado_id IS NULL) OR (NULLIF(btrim(empleado_id), ''::text) IS NOT NULL)))$ddl$;
  end if;
end $guarda$;
do $guarda$ begin
  if not exists (select 1 from pg_constraint where conname = 'pm11_perfiles_empleado_fk' and conrelid = 'public.perfiles'::regclass) then
    execute $ddl$alter table public.perfiles add constraint pm11_perfiles_empleado_fk FOREIGN KEY (empleado_id) REFERENCES empleados(id) ON UPDATE RESTRICT ON DELETE RESTRICT$ddl$;
  end if;
end $guarda$;
CREATE UNIQUE INDEX IF NOT EXISTS pm11_perfiles_empleado_unico ON public.perfiles USING btree (empleado_id) WHERE (empleado_id IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS abc_grupo_opciones_nombre_uq ON public.catalogo_tpv_grupos_opciones USING btree (empresa_id, local_id, lower(btrim(nombre)));
CREATE UNIQUE INDEX IF NOT EXISTS abc_opcion_nombre_uq ON public.catalogo_tpv_opciones USING btree (empresa_id, local_id, grupo_id, lower(btrim(nombre)));
CREATE INDEX IF NOT EXISTS almacen_kv_empresa_local_idx ON public.almacen_kv USING btree (empresa_id, local_id);
CREATE INDEX IF NOT EXISTS auditoria_empresa_local_idx ON public.auditoria_registro USING btree (empresa_id, local_id, creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_auditoria_registro_actor_user_id ON public.auditoria_registro USING btree (actor_user_id);
CREATE INDEX IF NOT EXISTS pm08_stock_operaciones_ref_reverso ON public.stock_operaciones USING btree (ref_operation_id) WHERE ((tipo = 'REVERSO'::text) AND (ref_operation_id IS NOT NULL));
drop trigger if exists pm11_membresias_vinculo_guard on public.membresias_usuario;
CREATE TRIGGER pm11_membresias_vinculo_guard BEFORE INSERT OR UPDATE OF user_id, empresa_id, local_id, todos_locales, activo ON public.membresias_usuario FOR EACH ROW EXECUTE FUNCTION private.pm11_membresias_vinculo_guard();
drop trigger if exists pm11_perfiles_guard_sensible on public.perfiles;
CREATE TRIGGER pm11_perfiles_guard_sensible BEFORE UPDATE ON public.perfiles FOR EACH ROW EXECUTE FUNCTION private.pm11_perfiles_guard_sensible();
drop trigger if exists pm11_perfiles_vinculo_guard on public.perfiles;
CREATE TRIGGER pm11_perfiles_vinculo_guard BEFORE INSERT OR UPDATE OF empleado_id ON public.perfiles FOR EACH ROW EXECUTE FUNCTION private.pm11_perfiles_vinculo_guard();
drop policy if exists "prefiltros - propietario borra" on public.prefiltros_candidatos;
drop policy if exists "prefiltros - propietario crea" on public.prefiltros_candidatos;
drop policy if exists "prefiltros - propietario lee" on public.prefiltros_candidatos;
drop policy if exists "prefiltros_candidatos_select_gestion" on public.prefiltros_candidatos;
create policy "prefiltros_candidatos_select_gestion" on public.prefiltros_candidatos as permissive for select to authenticated using (private.pm11_puede_ver_personal(empresa_id, local_id));
drop policy if exists "membresia_propia_select" on public.membresias_usuario;
create policy "membresia_propia_select" on public.membresias_usuario as permissive for select to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) AND (activo = true) AND private.la_usuario_activo()));
drop policy if exists pm11_empleados_select_gestion on public.empleados;
drop policy if exists "pm13_empleados_select_consulta" on public.empleados;
create policy "pm13_empleados_select_consulta" on public.empleados as permissive for select to authenticated using (((pm13_resolver_cargo_permiso(empresa_id, local_id, 'PM13_PERSONAL_CONSULTAR'::text, 'CONSULTAR'::text, 'LOCAL'::text, NULL::text) ->> 'permitido'::text) = 'true'::text));
revoke all on private.abc_b07_cuentas_comerciales from anon, authenticated, service_role;
revoke all on private.abc_b07_proveedores from anon, authenticated, service_role;
revoke all on public.abc_b07_eventos_proveedor from anon, authenticated, service_role;
revoke all on public.abc_b09_operaciones from anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on public.abc_b09_operaciones to service_role;
revoke all on public.abc_b09_liquidaciones from anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on public.abc_b09_liquidaciones to service_role;
revoke all on public.abc_b09_liquidacion_lineas from anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on public.abc_b09_liquidacion_lineas to service_role;
revoke all on public.abc_b09_disputas from anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on public.abc_b09_disputas to service_role;
revoke all on public.abc_fiscal_qr_documentos from anon, authenticated, service_role;
grant select on public.abc_fiscal_qr_documentos to authenticated;
revoke all on public.abc_vales_regalo from anon, authenticated, service_role;
revoke all on public.pm12_conteo_cierres from anon, authenticated, service_role;