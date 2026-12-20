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
