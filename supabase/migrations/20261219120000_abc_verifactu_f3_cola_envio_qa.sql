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
