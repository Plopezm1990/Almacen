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
