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
