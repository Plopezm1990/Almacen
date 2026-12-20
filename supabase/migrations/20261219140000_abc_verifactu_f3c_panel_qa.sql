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
