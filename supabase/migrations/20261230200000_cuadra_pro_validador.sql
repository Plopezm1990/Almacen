-- CUADRA PRO · Fase 2A: validador completo.
-- Un único validador (private.cp_validar_version) para guardar y para volver a
-- comprobar (public.cp_validar_cuadrante). Añade la gravedad a los solapes, la
-- disponibilidad con precedencia (la regla de fecha sustituye a la semanal del
-- mismo tipo; ventanas positivas obligatorias; preferencias en azul), la jornada
-- del contrato por semana completa y (2B) los puestos que puede cubrir cada
-- persona. No activa reglas legales ni de convenio.
-- Paquete CUADRA PRO sin aplicar en QA ni en producción.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- 2B: puestos que puede cubrir cada persona en este local. Sin políticas:
-- solo se lee y escribe con las funciones de abajo.
create table if not exists public.cp_cualificaciones_empleado (
  empresa_id text not null references public.empresas(id) on delete restrict,
  local_id text not null,
  empleado_id text not null,
  puestos text[] not null default '{}'::text[] check (cardinality(puestos) <= 50),
  revision bigint not null default 1 check (revision > 0),
  actualizado_at timestamptz not null default pg_catalog.now(),
  actualizado_por uuid,
  primary key (empresa_id, local_id, empleado_id),
  foreign key (empresa_id, empleado_id) references public.empleados(empresa_id, id) on delete restrict
);
create index if not exists cp_cualificaciones_empleado_por_empleado
  on public.cp_cualificaciones_empleado(empresa_id, empleado_id);
create table if not exists public.cp_cualificacion_historial (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null,
  local_id text not null,
  empleado_id text not null,
  revision bigint not null check (revision > 0),
  actor_id uuid not null,
  puestos_anteriores text[],
  puestos_nuevos text[] not null,
  creado_at timestamptz not null default pg_catalog.now(),
  foreign key (empresa_id, local_id, empleado_id)
    references public.cp_cualificaciones_empleado(empresa_id, local_id, empleado_id) on delete restrict,
  unique (empresa_id, local_id, empleado_id, revision)
);
alter table public.cp_cualificaciones_empleado enable row level security;
alter table public.cp_cualificacion_historial enable row level security;
revoke all on table public.cp_cualificaciones_empleado from public, anon, authenticated;
revoke all on table public.cp_cualificacion_historial from public, anon, authenticated;

-- Validador único. Solo lee. Lo usan cp_guardar_borrador (al guardar) y
-- cp_validar_cuadrante (para volver a comprobar con los datos actuales).
-- No aplica ninguna regla legal ni de convenio: eso es la fase 4.
create or replace function private.cp_reglas_disponibilidad_dia(
  p_empresa_id text, p_empleado_id text, p_tipo text, p_dia date
)
returns setof public.cp_disponibilidades
language sql
stable
security definer
set search_path = ''
as $function$
  -- Reglas vigentes ese día. Si hay alguna regla de fecha concreta del mismo
  -- tipo, sustituye a todas las reglas semanales de ese tipo para ese día.
  select d.* from public.cp_disponibilidades d
   where d.empresa_id=p_empresa_id and d.empleado_id=p_empleado_id and d.tipo=p_tipo
     and (d.vigente_desde is null or d.vigente_desde<=p_dia)
     and (d.vigente_hasta is null or d.vigente_hasta>=p_dia)
     and (d.fecha=p_dia or (d.fecha is null and d.dia_semana=extract(isodow from p_dia)::integer
       and not exists (
         select 1 from public.cp_disponibilidades f
          where f.empresa_id=p_empresa_id and f.empleado_id=p_empleado_id and f.tipo=p_tipo and f.fecha=p_dia
            and (f.vigente_desde is null or f.vigente_desde<=p_dia)
            and (f.vigente_hasta is null or f.vigente_hasta>=p_dia))))
$function$;

-- Fase 6B: una fecha «AAAA-MM-DD» que existe de verdad (sin lanzar error si no existe).
create or replace function private.cp_fecha_iso_valida(p_texto text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $function$
begin
  if p_texto is null or p_texto !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
  return pg_catalog.to_char(p_texto::date, 'YYYY-MM-DD') = p_texto;
exception when others then
  return false;
end;
$function$;
revoke all on function private.cp_fecha_iso_valida(text) from public, anon, authenticated;

create or replace function private.cp_validar_version(p_version_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_version_id uuid := p_version_id;
        v_cuadrante public.cp_cuadrantes%rowtype;
        v_empresa text; v_local text; v_ini date; v_fin date;
        v_zona_horaria text;
        v_configuracion jsonb;
        v_intervalo integer;
        v_cobertura jsonb := '[]'::jsonb;
        v_cobertura_configurada boolean := false;
        v_pausas_sin_posicion boolean := false;
        v_cobertura_cambio_horario boolean := false;
        v_disponibilidad_cambio_horario boolean := false;
        v_conflictos jsonb := '[]'::jsonb;
        v_horas jsonb := '[]'::jsonb;
        v_semanas_incompletas boolean := false;
        v_pendientes jsonb;
        v_rojos integer; v_naranjas integer; v_azules integer;
        v_conflictos_jornada_tmp jsonb;
        v_puestos_local text[];
        v_cualificacion_pendiente boolean := false;
begin
  select q.* into v_cuadrante from public.cp_versiones v join public.cp_cuadrantes q on q.id=v.cuadrante_id
   where v.id=v_version_id;
  if not found then raise exception 'cuadra_version_no_encontrada'; end if;
  v_empresa := v_cuadrante.empresa_id; v_local := v_cuadrante.local_id;
  v_ini := v_cuadrante.fecha_inicio; v_fin := v_cuadrante.fecha_fin;
  select c.zona_horaria, c.configuracion, c.intervalo_cobertura_min
    into v_zona_horaria, v_configuracion, v_intervalo from public.cp_config_local c
   where c.empresa_id=v_empresa and c.local_id=v_local;
  if v_zona_horaria is null then raise exception 'cuadra_configuracion_local_requerida'; end if;
  if jsonb_typeof(v_configuracion->'necesidades') = 'array' then
    v_cobertura_configurada := jsonb_array_length(v_configuracion->'necesidades') > 0;
    if jsonb_array_length(v_configuracion->'necesidades') > 200 then raise exception 'cuadra_demasiadas_necesidades'; end if;
  elsif v_configuracion ? 'necesidades' then
    raise exception 'cuadra_necesidad_configuracion_invalida';
  end if;

  ------------------------------------------------------------------ solapes (rojo)
  select coalesce(jsonb_agg(x.conflicto), '[]'::jsonb) into v_conflictos from (
    select jsonb_build_object('codigo','solapamiento_local','severidad','rojo','empleadoId',a.empleado_id,'fecha',a.fecha,
      'texto','Dos tramos del mismo trabajador se solapan en este borrador.') as conflicto
      from public.cp_asignaciones a
      join public.cp_asignacion_tramos ta on ta.asignacion_id = a.id
      join public.cp_asignaciones b on b.version_id = a.version_id and b.empleado_id = a.empleado_id and b.id > a.id
      join public.cp_asignacion_tramos tb on tb.asignacion_id = b.id
     where a.version_id = v_version_id and ta.inicio < tb.fin and tb.inicio < ta.fin
    union all
    select jsonb_build_object('codigo','solapamiento_tramos','severidad','rojo','empleadoId',a.empleado_id,'fecha',a.fecha,
      'texto','Dos tramos de la misma jornada se solapan.') as conflicto
      from public.cp_asignaciones a
      join public.cp_asignacion_tramos ta on ta.asignacion_id = a.id
      join public.cp_asignacion_tramos tb on tb.asignacion_id = a.id and tb.id > ta.id
     where a.version_id = v_version_id and ta.inicio < tb.fin and tb.inicio < ta.fin
    union all
    select jsonb_build_object('codigo','compromiso_publicado','severidad','rojo','empleadoId',a.empleado_id,'fecha',a.fecha,
      'texto','El trabajador tiene otro turno publicado que se solapa.') as conflicto
      from public.cp_asignaciones a
      join public.cp_asignacion_tramos ta on ta.asignacion_id = a.id
      join public.cp_cuadrantes q on q.empresa_id = v_empresa and q.id <> v_cuadrante.id and q.estado = 'publicado'
      join public.cp_versiones v on v.id = q.version_publicada_id and v.cuadrante_id = q.id and v.estado = 'publicada'
      join public.cp_asignaciones b on b.version_id = v.id and b.empleado_id = a.empleado_id
      join public.cp_asignacion_tramos tb on tb.asignacion_id = b.id
     where a.version_id = v_version_id and ta.inicio < tb.fin and tb.inicio < ta.fin
  ) x;

  ------------------------------------------------------------------ cobertura (sin cambios de la P0)
  if v_cobertura_configurada then
    if exists (
      select 1 from jsonb_array_elements(v_configuracion->'necesidades') n
       where coalesce(n->>'desde','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          or coalesce(n->>'hasta','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          -- Fase 6B: o día de la semana (general o de temporada) o fecha (día especial), nunca los dos.
          or not (
               (coalesce(n->>'diaSemana','') ~ '^[1-7]$' and nullif(n->>'fecha','') is null)
            or (private.cp_fecha_iso_valida(n->>'fecha') and nullif(n->>'diaSemana','') is null
                and nullif(n->>'vigenteDesde','') is null and nullif(n->>'vigenteHasta','') is null))
          or ((nullif(n->>'vigenteDesde','') is null) <> (nullif(n->>'vigenteHasta','') is null))
          or (nullif(n->>'vigenteDesde','') is not null
              and not (private.cp_fecha_iso_valida(n->>'vigenteDesde') and private.cp_fecha_iso_valida(n->>'vigenteHasta')))
          or (n ? 'etiqueta' and jsonb_typeof(n->'etiqueta') not in ('string','null'))
          or char_length(coalesce(n->>'etiqueta','')) > 60
          or coalesce(btrim(n->>'puesto'),'') = ''
          or coalesce(n->>'minimo','') !~ '^[0-9]{1,2}$'
          or (coalesce(n->>'maximo','') <> '' and coalesce(n->>'maximo','') !~ '^[0-9]{1,2}$')
    ) then raise exception 'cuadra_necesidad_configuracion_invalida'; end if;

    if exists (
      select 1 from jsonb_array_elements(v_configuracion->'necesidades') n
       where ((split_part(n->>'hasta',':',1)::integer * 60) + split_part(n->>'hasta',':',2)::integer)
              <= ((split_part(n->>'desde',':',1)::integer * 60) + split_part(n->>'desde',':',2)::integer)
          or (coalesce(n->>'maximo','') <> '' and (n->>'maximo')::integer < (n->>'minimo')::integer)
          or (nullif(n->>'vigenteDesde','') is not null and (n->>'vigenteHasta')::date < (n->>'vigenteDesde')::date)
    ) then raise exception 'cuadra_necesidad_configuracion_invalida'; end if;

    -- Solo se comparan necesidades de la misma capa que pueden valer el mismo día: dos generales
    -- del mismo día de la semana, dos de temporada del mismo día con fechas que coinciden, o dos
    -- del mismo día especial. Entre capas no hay ambigüedad: manda el día especial, después la
    -- temporada y después la general.
    if exists (
      with n as (
        select x.ordinalidad,x.value->>'diaSemana' as dia,coalesce(nullif(btrim(x.value->>'puesto'),''),'') as puesto,
               nullif(x.value->>'fecha','')::date as fecha,
               nullif(x.value->>'vigenteDesde','')::date as vd, nullif(x.value->>'vigenteHasta','')::date as vh,
               split_part(x.value->>'desde',':',1)::integer*60+split_part(x.value->>'desde',':',2)::integer as desde,
               split_part(x.value->>'hasta',':',1)::integer*60+split_part(x.value->>'hasta',':',2)::integer as hasta
          from jsonb_array_elements(v_configuracion->'necesidades') with ordinality x(value,ordinalidad)
      )
      select 1 from n a join n b on a.ordinalidad < b.ordinalidad
       and ((a.fecha is not null and a.fecha = b.fecha)
         or (a.fecha is null and b.fecha is null and a.dia = b.dia and a.vd is null and b.vd is null)
         or (a.fecha is null and b.fecha is null and a.dia = b.dia and a.vd is not null and b.vd is not null
             and a.vd <= b.vh and b.vd <= a.vh))
       and (a.puesto=b.puesto or a.puesto='' or b.puesto='') and a.desde < b.hasta and b.desde < a.hasta
    ) then raise exception 'cuadra_necesidades_solapadas_ambiguas'; end if;

    select exists(
      select 1 from generate_series(v_ini::timestamp,v_fin::timestamp,interval '1 day') gd(dia)
       where ((gd.dia::date + 1)::timestamp at time zone v_zona_horaria) - (gd.dia at time zone v_zona_horaria) <> interval '24 hours'
    ) into v_cobertura_cambio_horario;

    with needs as (
      select x.ordinalidad, x.value,
             ((split_part(x.value->>'desde',':',1)::integer * 60) + split_part(x.value->>'desde',':',2)::integer) as minuto_inicio,
             ((split_part(x.value->>'hasta',':',1)::integer * 60) + split_part(x.value->>'hasta',':',2)::integer) as minuto_fin,
             nullif(x.value->>'fecha','')::date as fecha_especial,
             nullif(x.value->>'diaSemana','')::integer as dia_semana,
             nullif(x.value->>'vigenteDesde','')::date as vigente_desde,
             nullif(x.value->>'vigenteHasta','')::date as vigente_hasta,
             case when nullif(x.value->>'fecha','') is not null then 3
                  when nullif(x.value->>'vigenteDesde','') is not null then 2 else 1 end as prioridad
        from jsonb_array_elements(v_configuracion->'necesidades') with ordinality as x(value,ordinalidad)
    ), days as (
      select gd.dia::date as fecha from generate_series(v_ini::timestamp,v_fin::timestamp,interval '1 day') as gd(dia)
       where ((gd.dia::date + 1)::timestamp at time zone v_zona_horaria) - (gd.dia at time zone v_zona_horaria) = interval '24 hours'
    ), candidatas as (
      -- Fase 6B: cada día vale solo la capa más concreta que tenga algo para ese día:
      -- día especial (fecha) > temporada (día de la semana con vigencia) > general.
      select n.*, d.fecha
        from needs n cross join days d
       where (n.prioridad = 3 and n.fecha_especial = d.fecha)
          or (n.prioridad = 2 and n.dia_semana = extract(isodow from d.fecha)::integer
              and d.fecha between n.vigente_desde and n.vigente_hasta)
          or (n.prioridad = 1 and n.dia_semana = extract(isodow from d.fecha)::integer)
    ), aplicables as (
      select c.* from candidatas c
       where c.prioridad = (select max(o.prioridad) from candidatas o where o.fecha = c.fecha)
    ), slots as (
      select n.ordinalidad,n.value,n.fecha,g.minuto as slot_inicio,
             least(g.minuto + v_intervalo,n.minuto_fin) as slot_fin,
             (n.fecha::timestamp + pg_catalog.make_interval(mins => g.minuto)) at time zone v_zona_horaria as desde,
             (n.fecha::timestamp + pg_catalog.make_interval(mins => least(g.minuto + v_intervalo,n.minuto_fin))) at time zone v_zona_horaria as hasta
        from aplicables n
        cross join lateral generate_series(n.minuto_inicio,n.minuto_fin - 1,v_intervalo) as g(minuto)
       where n.minuto_fin > n.minuto_inicio
    ), points as (
      select s.ordinalidad,s.value,s.fecha,s.slot_inicio,s.slot_fin,s.desde,s.hasta,p.punto
        from slots s
        cross join lateral (
          select s.desde as punto
          union select s.hasta
          union
          select t.inicio from public.cp_asignaciones a join public.cp_asignacion_tramos t on t.asignacion_id = a.id
           where a.version_id = v_version_id and a.estado = 'asignado' and t.inicio > s.desde and t.inicio < s.hasta
          union
          select t.fin from public.cp_asignaciones a join public.cp_asignacion_tramos t on t.asignacion_id = a.id
           where a.version_id = v_version_id and a.estado = 'asignado' and t.fin > s.desde and t.fin < s.hasta
        ) p
    ), ordered_points as (
      select p.*,lead(p.punto) over (partition by p.ordinalidad,p.fecha,p.slot_inicio order by p.punto) as siguiente
        from points p
    ), segments as (
      select p.*,coalesce((
               select count(distinct a.empleado_id)::integer
                 from public.cp_asignaciones a
                 join public.cp_asignacion_tramos t on t.asignacion_id = a.id and t.aporta_cobertura and t.pausa_minutos = 0
                 join public.empleados e on e.id = a.empleado_id and e.empresa_id = a.empresa_id
                where a.version_id = v_version_id and a.estado = 'asignado'
                  and (p.value->>'puesto' is null or btrim(p.value->>'puesto') = ''
                    or coalesce(nullif(t.puesto_id,''),nullif(e.datos->>'puesto','')) = p.value->>'puesto')
                  and t.inicio <= p.punto and t.fin >= p.siguiente
             ),0) as asignados,
             exists (
               select 1 from public.cp_asignaciones a
               join public.cp_asignacion_tramos t on t.asignacion_id=a.id and t.aporta_cobertura and t.pausa_minutos>0
               join public.empleados e on e.id=a.empleado_id and e.empresa_id=a.empresa_id
               where a.version_id=v_version_id and a.estado='asignado'
                 and (p.value->>'puesto' is null or btrim(p.value->>'puesto')='' or coalesce(nullif(t.puesto_id,''),nullif(e.datos->>'puesto',''))=p.value->>'puesto')
                 and t.inicio<=p.punto and t.fin>=p.siguiente
             ) as pausa_en_segmento
        from ordered_points p where p.siguiente is not null and p.siguiente > p.punto
    ), evaluated as (
      select fecha,value,desde,hasta,
             (value->>'minimo')::integer as minimo,
             nullif(value->>'maximo','')::integer as maximo,
             min(asignados) as asignados,
             sum(greatest((value->>'minimo')::integer - asignados,0) * extract(epoch from (siguiente-punto))/60) as minutos_sin_cubrir,
             bool_or(pausa_en_segmento) as pausa_en_franja,
             case when nullif(value->>'maximo','') is null then 0 else max(greatest(asignados - (value->>'maximo')::integer,0)) end as exceso
        from segments group by ordinalidad,fecha,value,desde,hasta
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'fecha',fecha,'puesto',value->>'puesto',
             'origen',case when nullif(value->>'fecha','') is not null then 'especial'
                           when nullif(value->>'vigenteDesde','') is not null then 'temporada' else 'general' end,
             'etiqueta',nullif(btrim(coalesce(value->>'etiqueta','')),''),
             'desde',pg_catalog.to_char(desde at time zone v_zona_horaria,'HH24:MI'),
             'hasta',pg_catalog.to_char(hasta at time zone v_zona_horaria,'HH24:MI'),
             'minimo',minimo,'maximo',maximo,'asignados',asignados,
             'falta',greatest(minimo-asignados,0),
             'minutosSinCubrir',minutos_sin_cubrir,
             'exceso',exceso,
             'pausaSinPosicion',pausa_en_franja,
             'estado',case when minutos_sin_cubrir > 0 and pausa_en_franja then 'falta_potencial' when minutos_sin_cubrir > 0 then 'falta' when exceso > 0 then 'exceso' else 'correcto' end
           ) order by fecha,desde,value->>'puesto'),'[]'::jsonb)
      into v_cobertura from evaluated;

    select exists(select 1 from public.cp_asignaciones a join public.cp_asignacion_tramos t on t.asignacion_id=a.id
      where a.version_id=v_version_id and t.pausa_minutos > 0 and t.aporta_cobertura) into v_pausas_sin_posicion;

    v_conflictos := v_conflictos || (
      select coalesce(jsonb_agg(jsonb_build_object(
        'codigo',case when c.value->>'estado' = 'falta' then 'cobertura_minima' when c.value->>'estado'='falta_potencial' then 'cobertura_pausa_sin_posicion' else 'cobertura_maxima' end,
        'severidad',case when c.value->>'estado' = 'falta' then 'rojo' else 'naranja' end,
        'fecha',c.value->>'fecha','puesto',c.value->>'puesto','desde',c.value->>'desde','hasta',c.value->>'hasta',
        'minimo',c.value->'minimo','maximo',c.value->'maximo','asignados',c.value->'asignados',
        'falta',c.value->'falta','exceso',c.value->'exceso',
        'origen',c.value->'origen','etiqueta',c.value->'etiqueta',
        'texto',pg_catalog.rtrim(case when c.value->>'estado' = 'falta'
          then 'Falta personal en la franja ' || (c.value->>'desde') || '–' || (c.value->>'hasta') || ' (' || coalesce(nullif(c.value->>'puesto',''),'todos los puestos') || ').'
          when c.value->>'estado' = 'falta_potencial'
          then 'La cobertura de la franja ' || (c.value->>'desde') || '–' || (c.value->>'hasta') || ' depende de una pausa cuya posición no está configurada.'
          else 'Hay más personal que el máximo configurado en la franja ' || (c.value->>'desde') || '–' || (c.value->>'hasta') || '.' end, '.')
          || coalesce(' · ' || (c.value->>'etiqueta'), '') || '.'
      )), '[]'::jsonb)
        from jsonb_array_elements(v_cobertura) c(value) where c.value->>'estado' <> 'correcto'
    );
  end if;

  if v_cobertura_cambio_horario then
    v_conflictos := v_conflictos || jsonb_build_array(jsonb_build_object(
      'codigo','cambio_horario_local','severidad','naranja',
      'texto','El periodo incluye un cambio de hora. La cobertura de ese día requiere revisión y no se ha certificado automáticamente.'));
  end if;

  ------------------------------------------------------------------ disponibilidad con precedencia
  -- Cada tramo se compara con las reglas de su día y del anterior (una regla
  -- puede terminar al día siguiente). Los días con cambio de hora no se
  -- certifican: quedan como aviso naranja y pendiente.
  with tramos as (
    select a.empleado_id, a.fecha, t.inicio, t.fin
      from public.cp_asignaciones a join public.cp_asignacion_tramos t on t.asignacion_id=a.id
     where a.version_id=v_version_id and a.estado='asignado'
  ), base as (
    select tr.*, gd.dia::date as dia
      from tramos tr
      cross join lateral generate_series(((tr.inicio at time zone v_zona_horaria)::date - 1)::timestamp,
        (tr.fin at time zone v_zona_horaria)::date::timestamp, interval '1 day') gd(dia)
  ), reglas as (
    select b.*, r.tipo, r.disponible, coalesce(r.minuto_inicio,0) as m_ini, coalesce(r.minuto_fin,1440) as m_fin
      from base b
      cross join lateral (
        select * from private.cp_reglas_disponibilidad_dia(v_empresa,b.empleado_id,'obligatoria',b.dia)
        union all
        select * from private.cp_reglas_disponibilidad_dia(v_empresa,b.empleado_id,'preferencia',b.dia)
      ) r
  ), marcadas as (
    select g.*, exists (
             select 1 from generate_series(g.dia::timestamp,(g.dia + ((greatest(g.m_fin-1,0))/1440))::timestamp,interval '1 day') dd(d)
              where ((dd.d::date + 1)::timestamp at time zone v_zona_horaria) - (dd.d at time zone v_zona_horaria) <> interval '24 hours'
           ) as cambio_hora,
           (g.dia::timestamp + pg_catalog.make_interval(mins=>g.m_ini)) at time zone v_zona_horaria as r_ini,
           (g.dia::timestamp + pg_catalog.make_interval(mins=>g.m_fin)) at time zone v_zona_horaria as r_fin
      from reglas g
  ), negativas as (
    select distinct m.tipo, m.empleado_id, m.fecha from marcadas m
     where not m.disponible and not m.cambio_hora and m.inicio < m.r_fin and m.r_ini < m.fin
  ), dias_ventana as (
    -- Ventanas positivas con horas del mismo día de la jornada. Una regla
    -- positiva de día completo deja ese día sin límite de horas.
    select m.tipo, m.empleado_id, m.fecha,
           pg_catalog.range_agg(pg_catalog.tstzrange(m.r_ini,m.r_fin)) as ventanas,
           bool_or(m.m_ini=0 and m.m_fin>=1440) as dia_completo,
           bool_or(m.cambio_hora) as cambio_hora
      from marcadas m
     where m.disponible and m.dia=m.fecha
     group by m.tipo, m.empleado_id, m.fecha
  ), fuera as (
    select distinct w.tipo, tr.empleado_id, tr.fecha
      from dias_ventana w join tramos tr on tr.empleado_id=w.empleado_id and tr.fecha=w.fecha
     where not w.dia_completo and not w.cambio_hora
       and not (pg_catalog.tstzrange(tr.inicio,tr.fin) <@ w.ventanas)
  ), avisos as (
    select jsonb_build_object('codigo',case when n.tipo='obligatoria' then 'disponibilidad_obligatoria' else 'preferencia_no_disponible' end,
             'severidad',case when n.tipo='obligatoria' then 'rojo' else 'azul' end,
             'empleadoId',n.empleado_id,'fecha',n.fecha,
             'texto',case when n.tipo='obligatoria' then 'El turno coincide con un intervalo de no disponibilidad obligatoria.'
                          else 'El turno coincide con un intervalo en el que la persona prefiere no trabajar.' end) as conflicto,
           n.empleado_id, n.fecha, 1 as orden
      from negativas n
    union all
    select jsonb_build_object('codigo',case when f.tipo='obligatoria' then 'fuera_de_disponibilidad' else 'fuera_de_preferencia' end,
             'severidad',case when f.tipo='obligatoria' then 'rojo' else 'azul' end,
             'empleadoId',f.empleado_id,'fecha',f.fecha,
             'texto',case when f.tipo='obligatoria' then 'El turno queda fuera de las horas en que la persona puede trabajar ese día.'
                          else 'El turno queda fuera de las horas que la persona prefiere ese día.' end),
           f.empleado_id, f.fecha, 2
      from fuera f
  )
  select v_conflictos || coalesce((select jsonb_agg(a.conflicto order by a.empleado_id,a.fecha,a.orden) from avisos a),'[]'::jsonb),
         exists (select 1 from marcadas m where m.tipo='obligatoria' and m.cambio_hora)
    into v_conflictos, v_disponibilidad_cambio_horario;

  if v_disponibilidad_cambio_horario then
    v_conflictos := v_conflictos || jsonb_build_array(jsonb_build_object(
      'codigo','disponibilidad_cambio_horario','severidad','naranja',
      'texto','Hay una restricción obligatoria en un día de cambio horario. Esa disponibilidad requiere revisión manual y no se ha certificado automáticamente.'));
  end if;

  ------------------------------------------------------------------ jornada del contrato por semana
  -- Solo semanas de lunes a domingo completas dentro del periodo. Sin límites
  -- legales ni de convenio: se compara con el objetivo guardado en el contrato.
  select exists (
    select 1 from generate_series(v_ini::timestamp,v_fin::timestamp,interval '1 day') g(d)
     where not exists (select 1 from generate_series(v_ini::timestamp,v_fin::timestamp,interval '1 day') m(l)
                        where extract(isodow from m.l)=1 and m.l::date + 6 <= v_fin
                          and g.d::date between m.l::date and m.l::date + 6)
  ) into v_semanas_incompletas;

  with semanas as (
    select m.l::date as lunes from generate_series(v_ini::timestamp,v_fin::timestamp,interval '1 day') m(l)
     where extract(isodow from m.l)=1 and m.l::date + 6 <= v_fin
  ), equipo as (
    select e.id from public.empleados e
     where e.empresa_id=v_empresa and e.estado='activo'
       and (e.local_id=v_local or exists (
         select 1 from public.cp_empleado_local el
          where el.empresa_id=v_empresa and el.empleado_id=e.id and el.local_id=v_local and el.habilitado=true
            and el.vigente_desde<=v_fin and (el.vigente_hasta is null or el.vigente_hasta>=v_ini)))
    union
    select a.empleado_id from public.cp_asignaciones a where a.version_id=v_version_id
  ), base as (
    select q.id as empleado_id, s.lunes,
           coalesce((select sum(t.minutos_efectivos) from public.cp_asignaciones a
                       join public.cp_asignacion_tramos t on t.asignacion_id=a.id
                      where a.version_id=v_version_id and a.empleado_id=q.id and a.estado='asignado'
                        and a.fecha between s.lunes and s.lunes+6),0)::integer as planificados,
           exists (select 1 from public.cp_asignaciones a where a.version_id=v_version_id and a.empleado_id=q.id
                     and a.estado in ('vacaciones','ausencia','baja','formacion') and a.fecha between s.lunes and s.lunes+6) as con_ausencias,
           (select count(*) from public.cp_contratos c where c.empresa_id=v_empresa and c.empleado_id=q.id
              and c.vigente_desde<=s.lunes+6 and (c.vigente_hasta is null or c.vigente_hasta>=s.lunes))::integer as n_contratos,
           (select c.minutos_semanales_objetivo from public.cp_contratos c where c.empresa_id=v_empresa and c.empleado_id=q.id
              and c.vigente_desde<=s.lunes and (c.vigente_hasta is null or c.vigente_hasta>=s.lunes+6)
            order by c.vigente_desde desc limit 1) as objetivo_semana_entera
      from equipo q cross join semanas s
  ), evaluada as (
    select b.*,
           case when b.n_contratos=0 then 'sin_contrato'
                when b.n_contratos>1 or b.objetivo_semana_entera is null then 'contrato_cambia'
                when b.con_ausencias then 'pendiente_ausencias'
                when b.planificados>b.objetivo_semana_entera then 'supera'
                when b.planificados<b.objetivo_semana_entera then 'por_debajo'
                else 'correcto' end as estado
      from base b
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'empleadoId',ev.empleado_id,'semanaInicio',ev.lunes,'semanaFin',ev.lunes+6,
           'minutosPlanificados',ev.planificados,
           'minutosObjetivo',case when ev.estado in ('sin_contrato','contrato_cambia') then null else ev.objetivo_semana_entera end,
           'diferenciaMinutos',case when ev.estado in ('supera','por_debajo','correcto') then ev.planificados-ev.objetivo_semana_entera else null end,
           'estado',ev.estado) order by ev.lunes, ev.empleado_id),'[]'::jsonb),
         coalesce(jsonb_agg(jsonb_build_object(
           'codigo',case ev.estado when 'sin_contrato' then 'contrato_sin_definir' when 'contrato_cambia' then 'contrato_cambia_en_semana'
                      when 'pendiente_ausencias' then 'computo_ausencias_pendiente' when 'supera' then 'jornada_contrato_superada'
                      else 'jornada_contrato_por_debajo' end,
           'severidad',case when ev.estado='supera' then 'naranja' else 'azul' end,
           'empleadoId',ev.empleado_id,'fecha',ev.lunes,'semanaInicio',ev.lunes,
           'minutosPlanificados',ev.planificados,'minutosObjetivo',ev.objetivo_semana_entera,
           'texto',case ev.estado
             when 'sin_contrato' then 'La persona no tiene contrato de planificación para esta semana; no se comparan sus horas.'
             when 'contrato_cambia' then 'El contrato cambia o empieza a mitad de semana; no se comparan sus horas hasta definir cómo se computa.'
             when 'pendiente_ausencias' then 'La semana tiene vacaciones, ausencias, bajas o formación; su cómputo queda pendiente.'
             when 'supera' then 'La semana suma más horas que el objetivo del contrato.'
             else 'La semana suma menos horas que el objetivo del contrato.' end)
           order by ev.lunes, ev.empleado_id) filter (where ev.estado<>'correcto'),'[]'::jsonb)
    into v_horas, v_conflictos_jornada_tmp
    from evaluada ev;
  v_conflictos := v_conflictos || v_conflictos_jornada_tmp;

  if v_semanas_incompletas then
    v_conflictos := v_conflictos || jsonb_build_array(jsonb_build_object(
      'codigo','jornada_semana_incompleta','severidad','azul',
      'texto','El periodo tiene días fuera de una semana completa de lunes a domingo. Esas horas no se comparan con el contrato.'));
  end if;

  ------------------------------------------------------------------ cualificación por puesto
  -- Puesto del tramo o, si no lo indica, el de la ficha de la persona.
  select coalesce(array_agg(distinct btrim(x)), '{}'::text[]) into v_puestos_local
    from jsonb_array_elements_text(case when jsonb_typeof(v_configuracion->'puestos')='array'
                                        then v_configuracion->'puestos' else '[]'::jsonb end) x
   where btrim(x) <> '';
  with tr as (
    select a.empleado_id, a.fecha,
           coalesce(nullif(btrim(t.puesto_id),''), nullif(btrim(e.datos->>'puesto'),'')) as puesto
      from public.cp_asignaciones a
      join public.cp_asignacion_tramos t on t.asignacion_id=a.id
      join public.empleados e on e.id=a.empleado_id and e.empresa_id=a.empresa_id
     where a.version_id=v_version_id and a.estado='asignado'
  ), q as (
    select tr.*, c.puestos as cualificados
      from tr left join public.cp_cualificaciones_empleado c
        on c.empresa_id=v_empresa and c.local_id=v_local and c.empleado_id=tr.empleado_id and cardinality(c.puestos)>0
  ), avisos as (
    select distinct 'puesto_no_configurado' as codigo, 'naranja' as severidad, q.empleado_id, q.fecha, q.puesto,
           'El turno usa un puesto que no está en la lista de puestos del local.' as texto
      from q where cardinality(v_puestos_local)>0 and q.puesto is not null and not (q.puesto = any(v_puestos_local))
    union
    select distinct 'sin_cualificacion', 'rojo', q.empleado_id, q.fecha, q.puesto,
           'La persona no tiene este puesto entre los que puede cubrir.'
      from q where q.cualificados is not null and q.puesto is not null
       and (cardinality(v_puestos_local)=0 or q.puesto = any(v_puestos_local)) and not (q.puesto = any(q.cualificados))
    union
    select 'cualificacion_sin_configurar', 'azul', q.empleado_id, min(q.fecha), null,
           'No se han indicado los puestos que puede cubrir esta persona; no se comprueba su cualificación.'
      from q where q.cualificados is null group by q.empleado_id
  )
  select v_conflictos || coalesce(jsonb_agg(jsonb_build_object('codigo',a.codigo,'severidad',a.severidad,
           'empleadoId',a.empleado_id,'fecha',a.fecha,'puesto',a.puesto,'texto',a.texto)
           order by a.empleado_id, a.fecha, a.codigo),'[]'::jsonb),
         bool_or(a.codigo='cualificacion_sin_configurar') is true
    into v_conflictos, v_cualificacion_pendiente
    from avisos a;
  if cardinality(v_puestos_local)=0 then
    v_cualificacion_pendiente := true;
    v_conflictos := v_conflictos || jsonb_build_array(jsonb_build_object(
      'codigo','puestos_local_sin_configurar','severidad','azul',
      'texto','El local no tiene lista de puestos; no se comprueba la cualificación.'));
  end if;

  ------------------------------------------------------------------ resumen
  v_pendientes := (case when v_cobertura_configurada then '[]'::jsonb else jsonb_build_array('cobertura sin configurar') end)
    || jsonb_build_array('descansos','reglas de convenio')
    || (case when v_cualificacion_pendiente then jsonb_build_array('cualificación por puesto') else '[]'::jsonb end)
    || (case when v_pausas_sin_posicion then jsonb_build_array('posición de pausas') else '[]'::jsonb end)
    || (case when v_cobertura_cambio_horario then jsonb_build_array('cobertura en cambio de hora') else '[]'::jsonb end)
    || (case when v_disponibilidad_cambio_horario then jsonb_build_array('disponibilidad en cambio de hora') else '[]'::jsonb end);
  select count(*) filter (where c->>'severidad'='rojo'), count(*) filter (where c->>'severidad'='naranja'),
         count(*) filter (where c->>'severidad'='azul')
    into v_rojos, v_naranjas, v_azules from jsonb_array_elements(v_conflictos) c;

  return jsonb_build_object(
    'estado',case when v_rojos>0 then 'con_errores' when jsonb_array_length(v_pendientes)>0 then 'pendiente' else 'valido' end,
    'validoParaPublicar',v_rojos=0 and jsonb_array_length(v_pendientes)=0,
    'conflictos',v_conflictos,
    'resumen',jsonb_build_object('rojo',v_rojos,'naranja',v_naranjas,'azul',v_azules),
    'horas',v_horas,
    'coberturaConfigurada',v_cobertura_configurada,
    'cobertura',v_cobertura,
    'pausasSinPosicion',v_pausas_sin_posicion,
    'cambioHorarioPendiente',v_cobertura_cambio_horario,
    'disponibilidadCambioHorario',v_disponibilidad_cambio_horario,
    'cualificacionPendiente',v_cualificacion_pendiente,
    'reglasLegales','sin_activar',
    'pendientes',v_pendientes,
    'validadoAt',pg_catalog.now());
end;
$function$;

create or replace function public.cp_guardar_borrador(
  p_empresa_id text,
  p_local_id text,
  p_fecha_inicio date,
  p_fecha_fin date,
  p_cuadrante_id uuid,
  p_revision_esperada integer,
  p_asignaciones jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_cuadrante public.cp_cuadrantes%rowtype;
        v_version_id uuid;
        v_version_anterior uuid;
        v_numero integer;
        v_item jsonb;
        v_tramo jsonb;
        v_asignacion_id uuid;
        v_id_empleado text;
        v_fecha date;
        v_estado text;
        v_tramos jsonb;
        v_orden smallint;
        v_zona_horaria text;
        v_inicio timestamptz;
        v_fin timestamptz;
        v_inicio_local timestamp;
        v_fin_local timestamp;
        v_config_revision bigint;
        v_configuracion jsonb;
        v_intervalo integer;
        v_cobertura jsonb := '[]'::jsonb;
        v_cobertura_configurada boolean := false;
        v_pausas_sin_posicion boolean := false;
        v_cobertura_cambio_horario boolean := false;
        v_disponibilidad_cambio_horario boolean := false;
        v_disponibilidad_revision jsonb := '{}'::jsonb;
        v_conflictos jsonb := '[]'::jsonb;
        v_validacion jsonb;
begin
  if (select auth.uid()) is null or not private.pm11_puede_mutar_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_fecha_inicio is null or p_fecha_fin is null or p_fecha_fin < p_fecha_inicio or p_fecha_fin - p_fecha_inicio > 31 then
    raise exception 'cuadra_periodo_invalido';
  end if;
  if p_revision_esperada is null or p_revision_esperada < 0 then raise exception 'cuadra_revision_invalida'; end if;
  if p_asignaciones is null or jsonb_typeof(p_asignaciones) <> 'array' or jsonb_array_length(p_asignaciones) > 500 then
    raise exception 'cuadra_asignaciones_invalidas';
  end if;
  -- Mantener estable la disponibilidad de todas las personas afectadas hasta
  -- terminar la validación y guardar el snapshot de esta versión.
  for v_id_empleado in
    select distinct e.id from jsonb_array_elements(p_asignaciones) x(value)
    join public.empleados e on e.id=x.value->>'empleadoId' and e.empresa_id=p_empresa_id
    order by e.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cuadra:empleado:'||p_empresa_id||':'||v_id_empleado,0));
  end loop;
  select c.zona_horaria, c.revision, c.configuracion, c.intervalo_cobertura_min
    into v_zona_horaria, v_config_revision, v_configuracion, v_intervalo from public.cp_config_local c
   where c.empresa_id = p_empresa_id and c.local_id = p_local_id for share;
  if v_zona_horaria is null then raise exception 'cuadra_configuracion_local_requerida'; end if;
  select coalesce(jsonb_object_agg(e.empleado_id,coalesce(r.revision,0)),'{}'::jsonb) into v_disponibilidad_revision
    from (select distinct x.value->>'empleadoId' as empleado_id from jsonb_array_elements(p_asignaciones) x(value)) e
    left join public.cp_disponibilidad_revision r on r.empresa_id=p_empresa_id and r.empleado_id=e.empleado_id;
  if jsonb_typeof(v_configuracion->'necesidades') = 'array' then
    v_cobertura_configurada := jsonb_array_length(v_configuracion->'necesidades') > 0;
    if jsonb_array_length(v_configuracion->'necesidades') > 200 then raise exception 'cuadra_demasiadas_necesidades'; end if;
  elsif v_configuracion ? 'necesidades' then
    raise exception 'cuadra_necesidad_configuracion_invalida';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cuadra:periodo:' || p_empresa_id || ':' || p_local_id || ':' || p_fecha_inicio::text || ':' || p_fecha_fin::text, 0));
  if p_cuadrante_id is null then
    if p_revision_esperada <> 0 then raise exception 'cuadra_revision_desactualizada'; end if;
    insert into public.cp_cuadrantes(empresa_id, local_id, nombre, fecha_inicio, fecha_fin)
    values (p_empresa_id, p_local_id, 'Cuadrante ' || p_fecha_inicio::text || ' — ' || p_fecha_fin::text, p_fecha_inicio, p_fecha_fin)
    returning * into v_cuadrante;
  else
    select * into v_cuadrante from public.cp_cuadrantes q
     where q.id = p_cuadrante_id and q.empresa_id = p_empresa_id and q.local_id = p_local_id
     for update;
    if not found then raise exception 'cuadra_cuadrante_no_autorizado'; end if;
    if v_cuadrante.fecha_inicio <> p_fecha_inicio or v_cuadrante.fecha_fin <> p_fecha_fin then raise exception 'cuadra_periodo_no_coincide'; end if;
    -- Fase 5: sobre un cuadrante publicado se guarda un borrador nuevo; el equipo sigue viendo
    -- la versión publicada (version_publicada_id) hasta que se publica otra.
    if v_cuadrante.estado not in ('borrador','publicado') then raise exception 'cuadra_version_publicada_no_editable'; end if;
    if v_cuadrante.version_actual <> p_revision_esperada then raise exception 'cuadra_revision_desactualizada'; end if;
    select v.id into v_version_anterior from public.cp_versiones v
     where v.cuadrante_id=v_cuadrante.id and v.numero=v_cuadrante.version_actual;
    if v_version_anterior is not null and exists(
      select 1 from public.cp_asignaciones a where a.version_id=v_version_anterior and a.bloqueado
       and not exists(
        select 1 from jsonb_array_elements(p_asignaciones) incoming(value)
         where incoming.value->>'empleadoId'=a.empleado_id and (incoming.value->>'fecha')::date=a.fecha
           and incoming.value ? 'bloqueado'
           and jsonb_typeof(incoming.value->'bloqueado')='boolean'
           and (not (incoming.value->>'bloqueado')::boolean or (
            incoming.value->>'estado'=a.estado
            and nullif(incoming.value->>'plantillaId','')::uuid is not distinct from a.plantilla_id
            and jsonb_array_length(coalesce(incoming.value->'tramos','[]'::jsonb))=(
              select count(*) from public.cp_asignacion_tramos t where t.asignacion_id=a.id)
            and not exists(
             select 1 from public.cp_asignacion_tramos old_t where old_t.asignacion_id=a.id
              and not exists(
                select 1 from jsonb_array_elements(coalesce(incoming.value->'tramos','[]'::jsonb)) proposed(value)
                 where (case when proposed.value ? 'inicioLocal' then (proposed.value->>'inicioLocal')::timestamp at time zone v_zona_horaria
                             else (proposed.value->>'inicio')::timestamptz end)=old_t.inicio
                   and (case when proposed.value ? 'finLocal' then (proposed.value->>'finLocal')::timestamp at time zone v_zona_horaria
                             else (proposed.value->>'fin')::timestamptz end)=old_t.fin
                   and coalesce((proposed.value->>'pausaMinutos')::integer,0)=old_t.pausa_minutos
                   and coalesce((proposed.value->>'pausaRemunerada')::boolean,false)=old_t.pausa_remunerada
                   and coalesce((proposed.value->>'aportaCobertura')::boolean,true)=old_t.aporta_cobertura
                   and nullif(proposed.value->>'puestoId','') is not distinct from old_t.puesto_id
                   and nullif(proposed.value->>'zonaId','') is not distinct from old_t.zona_id
              )
            )
           ))
       )
    ) then raise exception 'cuadra_turno_bloqueado_modificado'; end if;
  end if;

  v_numero := p_revision_esperada + 1;
  insert into public.cp_versiones(cuadrante_id, numero, estado, origen, snapshot_revision, validacion, creado_por)
  values (v_cuadrante.id, v_numero, 'borrador', 'manual',
    jsonb_build_object('configLocal',v_config_revision,'disponibilidades',v_disponibilidad_revision,'capturadoAt',pg_catalog.now()),
    jsonb_build_object('estado', 'pendiente', 'validoParaPublicar', false,
      'pendientes', jsonb_build_array('cobertura', 'disponibilidad', 'descansos', 'jornada contractual')),
    (select auth.uid()))
  returning id into v_version_id;

  for v_item in select value from jsonb_array_elements(p_asignaciones) loop
    v_id_empleado := nullif(v_item->>'empleadoId', '');
    begin v_fecha := (v_item->>'fecha')::date;
    exception when others then raise exception 'cuadra_fecha_asignacion_invalida'; end;
    v_estado := coalesce(v_item->>'estado', 'asignado');
    v_tramos := coalesce(v_item->'tramos', '[]'::jsonb);
    if v_id_empleado is null or v_fecha < p_fecha_inicio or v_fecha > p_fecha_fin then raise exception 'cuadra_asignacion_fuera_de_periodo'; end if;
    if v_estado not in ('asignado','libre','vacaciones','ausencia','baja','formacion') then raise exception 'cuadra_estado_asignacion_invalido'; end if;
    if jsonb_typeof(v_tramos) <> 'array' or jsonb_array_length(v_tramos) > 8 then raise exception 'cuadra_tramos_invalidos'; end if;
    if v_estado = 'asignado' and jsonb_array_length(v_tramos) = 0 then raise exception 'cuadra_turno_sin_tramos'; end if;
    if v_estado <> 'asignado' and jsonb_array_length(v_tramos) > 0 then raise exception 'cuadra_estado_sin_horas'; end if;
    if not exists (
      select 1 from public.empleados e
       where e.id = v_id_empleado and e.empresa_id = p_empresa_id and e.estado = 'activo'
         and (e.local_id = p_local_id or exists (
           select 1 from public.cp_empleado_local el
            where el.empresa_id = p_empresa_id and el.empleado_id = e.id and el.local_id = p_local_id
              and el.habilitado = true and el.vigente_desde <= v_fecha
              and (el.vigente_hasta is null or el.vigente_hasta >= v_fecha)
         ))
    ) then raise exception 'cuadra_empleado_fuera_de_local'; end if;
    if nullif(v_item->>'plantillaId','') is not null and not exists (
      select 1 from public.cp_plantillas_turno p
       where p.id = (v_item->>'plantillaId')::uuid and p.empresa_id = p_empresa_id and p.local_id = p_local_id and p.activa = true
    ) then raise exception 'cuadra_plantilla_fuera_de_local'; end if;

    insert into public.cp_asignaciones(version_id, empresa_id, local_id, empleado_id, plantilla_id, fecha, estado, bloqueado, comentario)
    values (v_version_id, p_empresa_id, p_local_id, v_id_empleado,
      nullif(v_item->>'plantillaId','')::uuid, v_fecha, v_estado,
      coalesce((v_item->>'bloqueado')::boolean, false), left(coalesce(v_item->>'comentario',''),500))
    returning id into v_asignacion_id;

    v_orden := 0;
    for v_tramo in select value from jsonb_array_elements(v_tramos) loop
      v_orden := v_orden + 1;
      if (v_tramo ? 'inicioLocal') = (v_tramo ? 'inicio')
         or (v_tramo ? 'finLocal') = (v_tramo ? 'fin') then raise exception 'cuadra_representacion_tramo_ambigua'; end if;
      if v_tramo ? 'inicioLocal' then
        v_inicio_local := (v_tramo->>'inicioLocal')::timestamp;
        if v_inicio_local::date not in (v_fecha,v_fecha + 1)
           or (v_orden = 1 and v_inicio_local::date <> v_fecha) then
          raise exception 'cuadra_tramo_inicio_fuera_de_fecha';
        end if;
        v_inicio := v_inicio_local at time zone v_zona_horaria;
        if (v_inicio at time zone v_zona_horaria) <> v_inicio_local then raise exception 'cuadra_hora_local_inexistente'; end if;
        if exists (select 1 from generate_series(v_inicio - interval '2 hours',v_inicio + interval '2 hours',interval '15 minutes') as g(instante)
                    where g.instante <> v_inicio and g.instante at time zone v_zona_horaria = v_inicio_local) then
          raise exception 'cuadra_hora_local_ambigua';
        end if;
      else
        v_inicio := (v_tramo->>'inicio')::timestamptz;
      end if;
      if v_tramo ? 'finLocal' then
        v_fin_local := (v_tramo->>'finLocal')::timestamp;
        if v_fin_local::date not in (v_fecha,v_fecha + 1,v_fecha + 2) then raise exception 'cuadra_tramo_fin_fuera_de_fecha'; end if;
        v_fin := v_fin_local at time zone v_zona_horaria;
        if (v_fin at time zone v_zona_horaria) <> v_fin_local then raise exception 'cuadra_hora_local_inexistente'; end if;
        if exists (select 1 from generate_series(v_fin - interval '2 hours',v_fin + interval '2 hours',interval '15 minutes') as g(instante)
                    where g.instante <> v_fin and g.instante at time zone v_zona_horaria = v_fin_local) then
          raise exception 'cuadra_hora_local_ambigua';
        end if;
      else
        v_fin := (v_tramo->>'fin')::timestamptz;
      end if;
      if (v_inicio at time zone v_zona_horaria)::date not in (v_fecha,v_fecha + 1)
         or (v_orden = 1 and (v_inicio at time zone v_zona_horaria)::date <> v_fecha)
         or (v_fin at time zone v_zona_horaria)::date not in (v_fecha,v_fecha + 1,v_fecha + 2)
         or v_fin <= v_inicio or v_fin - v_inicio > interval '24 hours' then
        raise exception 'cuadra_tramo_duracion_o_fecha_invalida';
      end if;
      if coalesce((v_tramo->>'pausaMinutos')::integer,0) > floor(extract(epoch from (v_fin-v_inicio))/60)::integer then
        raise exception 'cuadra_pausa_supera_tramo';
      end if;
      insert into public.cp_asignacion_tramos(
        asignacion_id, orden, inicio, fin, minutos_efectivos, pausa_minutos, pausa_remunerada, aporta_cobertura, puesto_id, zona_id
      ) values (
        v_asignacion_id, v_orden, v_inicio, v_fin,
        greatest(0, floor(extract(epoch from (v_fin - v_inicio)) / 60)::integer -
          case when coalesce((v_tramo->>'pausaRemunerada')::boolean,false) then 0 else coalesce((v_tramo->>'pausaMinutos')::integer,0) end),
        coalesce((v_tramo->>'pausaMinutos')::integer,0),
        coalesce((v_tramo->>'pausaRemunerada')::boolean,false), coalesce((v_tramo->>'aportaCobertura')::boolean,true),
        nullif(v_tramo->>'puestoId',''), nullif(v_tramo->>'zonaId','')
      );
    end loop;
  end loop;

  -- Un único validador para guardar y para volver a comprobar.
  v_validacion := private.cp_validar_version(v_version_id);
  update public.cp_versiones v set validacion = v_validacion where v.id = v_version_id;
  update public.cp_cuadrantes q set version_actual = v_numero, actualizado_at = pg_catalog.now()
   where q.id = v_cuadrante.id;
  return (v_validacion - 'estado') || jsonb_build_object('cuadranteId', v_cuadrante.id, 'revision', v_numero,
    'estado', v_cuadrante.estado, 'validacionEstado', v_validacion->>'estado');
end;
$function$;

-- Vuelve a comprobar la versión actual del periodo con los datos de hoy
-- (disponibilidad, contratos, configuración). No crea versión ni escribe.
create or replace function public.cp_validar_cuadrante(
  p_empresa_id text, p_local_id text, p_fecha_inicio date, p_fecha_fin date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_cuadrante public.cp_cuadrantes%rowtype; v_version_id uuid; v_validacion jsonb;
begin
  if (select auth.uid()) is null or not private.pm11_puede_ver_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_fecha_inicio is null or p_fecha_fin is null or p_fecha_fin < p_fecha_inicio or p_fecha_fin - p_fecha_inicio > 31 then
    raise exception 'cuadra_periodo_invalido';
  end if;
  select * into v_cuadrante from public.cp_cuadrantes q
   where q.empresa_id=p_empresa_id and q.local_id=p_local_id and q.fecha_inicio=p_fecha_inicio and q.fecha_fin=p_fecha_fin;
  if not found then return jsonb_build_object('existe', false); end if;
  select v.id into v_version_id from public.cp_versiones v
   where v.cuadrante_id=v_cuadrante.id and v.numero=v_cuadrante.version_actual;
  if v_version_id is null then return jsonb_build_object('existe', false); end if;
  v_validacion := private.cp_validar_version(v_version_id);
  return v_validacion || jsonb_build_object('existe', true, 'cuadranteId', v_cuadrante.id,
    'revision', v_cuadrante.version_actual, 'estadoCuadrante', v_cuadrante.estado);
end;
$function$;

revoke all on function private.cp_reglas_disponibilidad_dia(text,text,text,date) from public, anon, authenticated;
revoke all on function private.cp_validar_version(uuid) from public, anon, authenticated;
revoke all on function public.cp_guardar_borrador(text, text, date, date, uuid, integer, jsonb) from public, anon;
revoke all on function public.cp_validar_cuadrante(text, text, date, date) from public, anon;
grant execute on function public.cp_guardar_borrador(text, text, date, date, uuid, integer, jsonb) to authenticated;
grant execute on function public.cp_validar_cuadrante(text, text, date, date) to authenticated;

create or replace function public.cp_leer_equipo_planificacion(
  p_empresa_id text,
  p_local_id text,
  p_fecha_inicio date,
  p_fecha_fin date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_resultado jsonb; v_revisiones jsonb := '{}'::jsonb;
begin
  if (select auth.uid()) is null or not private.pm11_puede_ver_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_fecha_inicio is null or p_fecha_fin is null or p_fecha_fin < p_fecha_inicio or p_fecha_fin - p_fecha_inicio > 365 then
    raise exception 'cuadra_periodo_invalido';
  end if;

  select coalesce(jsonb_agg(q.persona order by q.nombre), '[]'::jsonb)
    into v_resultado
    from (
      select e.nombre,
             jsonb_build_object(
               'id', e.id,
               'nombre', e.nombre,
               'puesto', nullif(e.datos->>'puesto', ''),
               'puestosCualificados', coalesce((select pg_catalog.to_jsonb(q.puestos) from public.cp_cualificaciones_empleado q
                  where q.empresa_id=e.empresa_id and q.local_id=p_local_id and q.empleado_id=e.id),'[]'::jsonb),
               'revisionCualificaciones', coalesce((select q.revision from public.cp_cualificaciones_empleado q
                  where q.empresa_id=e.empresa_id and q.local_id=p_local_id and q.empleado_id=e.id),0),
               'adscripciones', case when e.local_id = p_local_id then
                 jsonb_build_array(jsonb_build_object('desde',p_fecha_inicio,'hasta',p_fecha_fin))
                 else coalesce((
                   select jsonb_agg(jsonb_build_object('desde',el.vigente_desde,'hasta',el.vigente_hasta)
                                    order by el.vigente_desde,el.vigente_hasta)
                     from public.cp_empleado_local el
                    where el.empresa_id=e.empresa_id and el.empleado_id=e.id and el.local_id=p_local_id
                      and el.habilitado=true and el.vigente_desde<=p_fecha_fin
                      and (el.vigente_hasta is null or el.vigente_hasta>=p_fecha_inicio)
                 ),'[]'::jsonb) end,
               'tipoContratoLegacy', nullif(e.datos->>'tipoContrato', ''),
               'horasSemanalesLegacy', case
                 when coalesce(e.datos->>'horasSemanales', '') ~ '^[0-9]+([.][0-9]+)?$'
                 then (e.datos->>'horasSemanales')::numeric
                 else null
               end,
               'diasDisponiblesLegacy', case
                 when jsonb_typeof(e.datos->'diasDisponibles') = 'array' then e.datos->'diasDisponibles'
                 else '[]'::jsonb
               end,
               'contratos', coalesce((
                 select jsonb_agg(jsonb_build_object(
                   'id', c.id,
                   'vigenteDesde', c.vigente_desde,
                   'vigenteHasta', c.vigente_hasta,
                   'tipoContrato', c.tipo_contrato,
                   'modalidadJornada', c.modalidad_jornada,
                   'minutosSemanalesObjetivo', c.minutos_semanales_objetivo,
                   'minutosAnualesObjetivo', c.minutos_anuales_objetivo,
                   'reglasComputo', c.reglas_computo,
                   'revision', c.revision
                 ) order by c.vigente_desde)
                   from public.cp_contratos c
                  where c.empresa_id = e.empresa_id and c.empleado_id = e.id
                    and c.vigente_desde <= p_fecha_fin
                    and (c.vigente_hasta is null or c.vigente_hasta >= p_fecha_inicio)
               ), '[]'::jsonb),
               'disponibilidades', coalesce((
                 select jsonb_agg(jsonb_build_object(
                   'tipo', d.tipo,
                   'diaSemana', d.dia_semana,
                   'fecha', d.fecha,
                   'minutoInicio', d.minuto_inicio,
                   'minutoFin', d.minuto_fin,
                   'disponible', d.disponible,
                   'vigenteDesde', d.vigente_desde,
                   'vigenteHasta', d.vigente_hasta
                 ) order by d.fecha nulls first, d.dia_semana nulls first, d.minuto_inicio nulls first)
                   from public.cp_disponibilidades d
                  where d.empresa_id = e.empresa_id and d.empleado_id = e.id
               ), '[]'::jsonb)
             ) as persona
        from public.empleados e
       where e.empresa_id = p_empresa_id
         and e.estado = 'activo'
         and (
           e.local_id = p_local_id
           or exists (
             select 1 from public.cp_empleado_local el
              where el.empresa_id = e.empresa_id and el.empleado_id = e.id and el.local_id = p_local_id
                and el.habilitado = true and el.vigente_desde <= p_fecha_fin
                and (el.vigente_hasta is null or el.vigente_hasta >= p_fecha_inicio)
           )
         )
    ) q;

  select coalesce(jsonb_object_agg(x.value->>'id',coalesce(r.revision,0)),'{}'::jsonb)
    into v_revisiones
    from jsonb_array_elements(v_resultado) x(value)
    left join public.cp_disponibilidad_revision r
      on r.empresa_id=p_empresa_id and r.empleado_id=x.value->>'id';

  return jsonb_build_object('fechaInicio', p_fecha_inicio, 'fechaFin', p_fecha_fin,
    'empleados', v_resultado, 'revisionDisponibilidades', v_revisiones);
end;
$function$;


-- Guarda la lista completa de puestos que la persona puede cubrir en este
-- local. Una lista vacía deja la cualificación «sin configurar».
create or replace function public.cp_guardar_cualificaciones_empleado(
  p_empresa_id text, p_local_id text, p_empleado_id text, p_revision_esperada bigint, p_puestos jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_actor uuid; v_config jsonb; v_fecha_local date; v_puestos text[]; v_anteriores text[];
        v_revision bigint; v_nueva bigint;
begin
  v_actor := (select auth.uid());
  if v_actor is null or not private.pm11_puede_mutar_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_revision_esperada is null or p_revision_esperada < 0 or p_puestos is null or jsonb_typeof(p_puestos) <> 'array'
     or jsonb_array_length(p_puestos) > 50
     or exists (select 1 from jsonb_array_elements(p_puestos) x(value)
                 where jsonb_typeof(x.value) <> 'string' or btrim(x.value #>> '{}') = '' or length(btrim(x.value #>> '{}')) > 80) then
    raise exception 'cuadra_cualificaciones_invalidas';
  end if;
  select coalesce(array_agg(btrim(x.value #>> '{}') order by x.ordinalidad), '{}'::text[]) into v_puestos
    from jsonb_array_elements(p_puestos) with ordinality x(value, ordinalidad);
  if (select count(distinct lower(p)) from unnest(v_puestos) p) <> cardinality(v_puestos) then
    raise exception 'cuadra_cualificaciones_invalidas';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'cuadra:cualificacion:'||p_empresa_id||':'||p_local_id||':'||p_empleado_id, 0));
  select c.configuracion, (pg_catalog.now() at time zone coalesce(c.zona_horaria,'Europe/Madrid'))::date
    into v_config, v_fecha_local from public.cp_config_local c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id for share;
  if v_config is null then raise exception 'cuadra_configuracion_local_requerida'; end if;
  if not exists (
    select 1 from public.empleados e where e.empresa_id=p_empresa_id and e.id=p_empleado_id and e.estado='activo'
      and (e.local_id=p_local_id or exists (select 1 from public.cp_empleado_local el
        where el.empresa_id=e.empresa_id and el.empleado_id=e.id and el.local_id=p_local_id and el.habilitado
          and el.vigente_desde<=v_fecha_local and (el.vigente_hasta is null or el.vigente_hasta>=v_fecha_local)))
  ) then raise exception 'cuadra_empleado_local_no_autorizado'; end if;
  if exists (
    select 1 from unnest(v_puestos) p
     where not exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(v_config->'puestos')='array'
                                                                      then v_config->'puestos' else '[]'::jsonb end) cp
                        where btrim(cp)=p)
  ) then raise exception 'cuadra_puesto_no_configurado'; end if;

  select q.puestos, q.revision into v_anteriores, v_revision from public.cp_cualificaciones_empleado q
   where q.empresa_id=p_empresa_id and q.local_id=p_local_id and q.empleado_id=p_empleado_id for update;
  if not found then
    if p_revision_esperada <> 0 then raise exception 'cuadra_revision_desactualizada'; end if;
    insert into public.cp_cualificaciones_empleado(empresa_id, local_id, empleado_id, puestos, revision, actualizado_por)
      values (p_empresa_id, p_local_id, p_empleado_id, v_puestos, 1, v_actor);
    v_nueva := 1;
  else
    if v_revision <> p_revision_esperada then raise exception 'cuadra_revision_desactualizada'; end if;
    update public.cp_cualificaciones_empleado q
       set puestos=v_puestos, revision=q.revision+1, actualizado_at=pg_catalog.now(), actualizado_por=v_actor
     where q.empresa_id=p_empresa_id and q.local_id=p_local_id and q.empleado_id=p_empleado_id
     returning q.revision into v_nueva;
  end if;
  insert into public.cp_cualificacion_historial(empresa_id, local_id, empleado_id, revision, actor_id, puestos_anteriores, puestos_nuevos)
    values (p_empresa_id, p_local_id, p_empleado_id, v_nueva, v_actor, v_anteriores, v_puestos);
  return jsonb_build_object('revision', v_nueva, 'puestos', pg_catalog.to_jsonb(v_puestos));
end;
$function$;

revoke all on function public.cp_guardar_cualificaciones_empleado(text, text, text, bigint, jsonb) from public, anon;
revoke all on function public.cp_leer_equipo_planificacion(text, text, date, date) from public, anon;
grant execute on function public.cp_guardar_cualificaciones_empleado(text, text, text, bigint, jsonb) to authenticated;
grant execute on function public.cp_leer_equipo_planificacion(text, text, date, date) to authenticated;

commit;
