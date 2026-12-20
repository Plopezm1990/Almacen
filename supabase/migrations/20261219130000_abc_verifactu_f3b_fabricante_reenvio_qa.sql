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
