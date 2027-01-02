-- CUADRA PRO · Fase 6A: horas reales frente a planificadas.
-- Paquete propio de CUADRA PRO: sin aplicar en QA ni en producción. Se prueba en PostgreSQL
-- desechable y PGlite (tests/cuadra-pro-db/control-horas-fase6.sql).
--
-- - Las horas reales son los fichajes de La Suite (public.fichajes_registro), no anulados, del
--   local y de las personas cuya ficha es de ese local. Se emparejan entrada → salida en la hora
--   del local; una pareja cuenta en el día de la entrada aunque pase de medianoche.
-- - Lo planificado es la versión publicada de cada cuadrante (version_publicada_id): lo que el
--   equipo conocía. Sin cuadrante publicado no se compara.
-- - Presencia planificada (inicio a fin de los tramos, con pausas) frente a tiempo fichado. Las
--   horas efectivas planificadas van aparte. No se restan pausas que nadie ha fichado.
-- - Incidencias objetivas: día terminado sin fichajes, fichaje sin salida, fichaje en un día sin
--   turno o con ausencia, y entrada o salida fuera de la tolerancia del local (norma interna que
--   fija quien puede cambiar Personal; sin ella se muestran todas las diferencias).
-- - No hay bolsa de horas legal: el saldo del periodo es informativo.
-- - Leer: quien ve Personal del local. La tolerancia: quien puede cambiar Personal.
-- - 6C: cp_alternativas_turno simula cada candidato con el validador y deshace la simulación.

begin;

do $requisitos$
begin
  if to_regclass('public.fichajes_registro') is null then
    raise exception 'cuadra_fase6_requiere_fichajes';
  end if;
  if to_regprocedure('public.cp_publicar_cuadrante(text,text,uuid,integer,uuid)') is null then
    raise exception 'cuadra_fase6_requiere_fase5_publicacion';
  end if;
end;
$requisitos$;

------------------------------------------------------------------ tolerancia por local
create table if not exists public.cp_tolerancia_fichaje (
  empresa_id text not null references public.empresas(id) on delete restrict,
  local_id text not null,
  entrada_minutos smallint not null check (entrada_minutos between 0 and 120),
  salida_minutos smallint not null check (salida_minutos between 0 and 120),
  revision bigint not null default 1 check (revision >= 1),
  actualizado_por uuid,
  actualizado_at timestamptz not null default now(),
  primary key (empresa_id, local_id),
  foreign key (empresa_id, local_id) references public.locales(empresa_id, id) on delete restrict
);
alter table public.cp_tolerancia_fichaje enable row level security;
revoke all on table public.cp_tolerancia_fichaje from public, anon, authenticated;

create or replace function public.cp_guardar_tolerancia_fichaje(
  p_empresa_id text, p_local_id text, p_entrada_minutos integer, p_salida_minutos integer, p_revision_esperada integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actual public.cp_tolerancia_fichaje%rowtype;
  v_nueva public.cp_tolerancia_fichaje%rowtype;
begin
  if (select auth.uid()) is null or not private.pm11_puede_mutar_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_entrada_minutos is null or p_salida_minutos is null
     or p_entrada_minutos not between 0 and 120 or p_salida_minutos not between 0 and 120 then
    raise exception 'cuadra_tolerancia_invalida';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cp:tolerancia:'||p_empresa_id||':'||p_local_id, 0));
  select * into v_actual from public.cp_tolerancia_fichaje
   where empresa_id = p_empresa_id and local_id = p_local_id for update;
  if coalesce(p_revision_esperada, -1) <> coalesce(v_actual.revision, 0) then
    raise exception 'cuadra_revision_desactualizada';
  end if;
  insert into public.cp_tolerancia_fichaje(empresa_id, local_id, entrada_minutos, salida_minutos, revision, actualizado_por, actualizado_at)
  values (p_empresa_id, p_local_id, p_entrada_minutos, p_salida_minutos, 1, (select auth.uid()), pg_catalog.now())
  on conflict (empresa_id, local_id) do update
     set entrada_minutos = excluded.entrada_minutos, salida_minutos = excluded.salida_minutos,
         revision = public.cp_tolerancia_fichaje.revision + 1,
         actualizado_por = excluded.actualizado_por, actualizado_at = excluded.actualizado_at
  returning * into v_nueva;
  return jsonb_build_object('configurada', true, 'entradaMinutos', v_nueva.entrada_minutos,
    'salidaMinutos', v_nueva.salida_minutos, 'revision', v_nueva.revision, 'actualizadoAt', v_nueva.actualizado_at);
end;
$function$;

------------------------------------------------------------------ lectura del control de horas
create or replace function public.cp_leer_control_horas(
  p_empresa_id text, p_local_id text, p_desde date, p_hasta date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_zona text;
  v_hoy date;
  v_ahora timestamptz := pg_catalog.now();
  v_tol public.cp_tolerancia_fichaje%rowtype;
  v_tol_entrada integer;
  v_tol_salida integer;
  v_resultado jsonb;
begin
  if (select auth.uid()) is null or not private.pm11_puede_ver_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 61 then
    raise exception 'cuadra_periodo_invalido';
  end if;

  select c.zona_horaria into v_zona from public.cp_config_local c
   where c.empresa_id = p_empresa_id and c.local_id = p_local_id;
  v_zona := coalesce(v_zona, 'Europe/Madrid');
  v_hoy := (v_ahora at time zone v_zona)::date;
  select * into v_tol from public.cp_tolerancia_fichaje t where t.empresa_id = p_empresa_id and t.local_id = p_local_id;
  v_tol_entrada := coalesce(v_tol.entrada_minutos, 0);
  v_tol_salida := coalesce(v_tol.salida_minutos, 0);

  with publicados as (
    -- Cuadrantes del local con una versión publicada que tocan el periodo.
    select q.id, q.fecha_inicio, q.fecha_fin, q.version_publicada_id
      from public.cp_cuadrantes q
     where q.empresa_id = p_empresa_id and q.local_id = p_local_id and q.version_publicada_id is not null
       and q.fecha_inicio <= p_hasta and q.fecha_fin >= p_desde
  ), dias_publicados as (
    select distinct g.d::date as fecha
      from publicados p cross join lateral generate_series(greatest(p.fecha_inicio, p_desde)::timestamp,
           least(p.fecha_fin, p_hasta)::timestamp, interval '1 day') g(d)
  ), plan as (
    select a.empleado_id, a.fecha, a.estado,
           min(t.inicio) as inicio, max(t.fin) as fin,
           coalesce(sum(extract(epoch from (t.fin - t.inicio)) / 60), 0)::integer as presencia,
           coalesce(sum(t.minutos_efectivos), 0)::integer as efectivos
      from publicados p
      join public.cp_asignaciones a on a.version_id = p.version_publicada_id
      left join public.cp_asignacion_tramos t on t.asignacion_id = a.id and a.estado = 'asignado'
     where a.fecha between p_desde and p_hasta
     group by a.empleado_id, a.fecha, a.estado
  ), eventos as (
    -- Fichajes no anulados del local, de personas cuya ficha es de este local.
    select f.id, e.id as empleado_id, (f.datos->>'fecha')::date as fecha, f.datos->>'hora' as hora,
           f.datos->>'tipo' as tipo, coalesce(lower(f.datos->>'manual'), 'false') = 'true' as manual,
           (((f.datos->>'fecha') || ' ' || (f.datos->>'hora'))::timestamp at time zone v_zona) as instante
      from public.fichajes_registro f
      join public.empleados e on e.id = f.datos->>'empleadoId' and e.empresa_id = p_empresa_id and e.local_id = p_local_id
     where f.datos->>'localId' = p_local_id
       and coalesce(lower(f.datos->>'anulado'), 'false') <> 'true'
       and f.datos->>'tipo' in ('entrada', 'salida')
       and coalesce(f.datos->>'fecha', '') ~ '^\d{4}-\d{2}-\d{2}$'
       and coalesce(f.datos->>'hora', '') ~ '^([01]\d|2[0-3]):[0-5]\d$'
       and (f.datos->>'fecha')::date between p_desde - 1 and p_hasta + 1
  ), ordenados as (
    select ev.*,
           lead(ev.tipo) over w as sig_tipo, lead(ev.instante) over w as sig_instante,
           lead(ev.fecha) over w as sig_fecha, lead(ev.hora) over w as sig_hora
      from eventos ev
    window w as (partition by ev.empleado_id order by ev.instante, ev.id)
  ), parejas as (
    select o.empleado_id, o.fecha, o.instante as entrada, o.hora as entrada_hora, o.manual,
           case when o.sig_tipo = 'salida' then o.sig_instante end as salida,
           case when o.sig_tipo = 'salida' then o.sig_hora end as salida_hora,
           case when o.sig_tipo = 'salida' then o.sig_fecha end as salida_fecha
      from ordenados o
     where o.tipo = 'entrada' and o.fecha between p_desde and p_hasta
  ), por_dia as (
    select pa.empleado_id, pa.fecha,
           jsonb_agg(jsonb_build_object('entrada', pa.entrada_hora, 'salida', pa.salida_hora,
             'fechaSalida', pa.salida_fecha, 'manual', pa.manual) order by pa.entrada) as fichajes,
           coalesce(sum(extract(epoch from (pa.salida - pa.entrada)) / 60) filter (where pa.salida is not null), 0)::integer as fichados,
           min(pa.entrada) as primera_entrada,
           (array_agg(pa.salida order by pa.entrada desc))[1] as ultima_salida,
           bool_or(pa.salida is null) as abierta
      from parejas pa
     group by pa.empleado_id, pa.fecha
  ), claves as (
    select empleado_id, fecha from plan union select empleado_id, fecha from por_dia
  ), base as (
    select k.empleado_id, k.fecha, e.nombre, e.local_id <> p_local_id as otro_local,
           exists (select 1 from dias_publicados dp where dp.fecha = k.fecha) as publicada,
           pl.estado, pl.inicio, pl.fin, coalesce(pl.presencia, 0) as presencia, coalesce(pl.efectivos, 0) as efectivos,
           pd.fichajes, coalesce(pd.fichados, 0) as fichados, pd.primera_entrada, pd.ultima_salida,
           coalesce(pd.abierta, false) as abierta, pd.empleado_id is not null as con_fichajes
      from claves k
      join public.empleados e on e.id = k.empleado_id and e.empresa_id = p_empresa_id
      left join plan pl on pl.empleado_id = k.empleado_id and pl.fecha = k.fecha
      left join por_dia pd on pd.empleado_id = k.empleado_id and pd.fecha = k.fecha
  ), incidencias as (
    select b.empleado_id, b.fecha, x.inc
      from base b
      cross join lateral (
        select jsonb_build_object('codigo', 'ficha_en_otro_local', 'severidad', 'azul',
                 'texto', 'La ficha de esta persona es de otro establecimiento; sus fichajes no se comparan aquí.') as inc
         where b.otro_local
        union all
        select jsonb_build_object('codigo', 'sin_planificacion_publicada', 'severidad', 'azul',
                 'texto', 'Hay fichajes en un día sin cuadrante publicado; no se comparan.')
         where not b.otro_local and not b.publicada and b.con_fichajes
        union all
        select jsonb_build_object('codigo', 'sin_fichaje', 'severidad', 'naranja',
                 'texto', 'Tenía turno publicado y no hay fichajes en este local.')
         where not b.otro_local and b.publicada and b.estado = 'asignado' and not b.con_fichajes and b.fin < v_ahora
        union all
        select jsonb_build_object('codigo', 'fichaje_sin_salida', 'severidad', 'naranja',
                 'texto', 'Hay una entrada sin salida; ese tramo no cuenta en las horas fichadas.')
         where not b.otro_local and b.publicada and b.abierta and b.fecha < v_hoy
        union all
        select jsonb_build_object('codigo', 'fichaje_en_ausencia', 'severidad', 'naranja',
                 'texto', 'Hay fichajes en un día marcado como vacaciones, ausencia, baja o formación.')
         where not b.otro_local and b.publicada and b.con_fichajes and b.estado in ('vacaciones', 'ausencia', 'baja', 'formacion')
        union all
        select jsonb_build_object('codigo', 'fichaje_sin_turno', 'severidad', 'naranja',
                 'texto', 'Hay fichajes en un día sin turno publicado para esta persona.')
         where not b.otro_local and b.publicada and b.con_fichajes and coalesce(b.estado, 'libre') = 'libre'
        union all
        select jsonb_build_object('codigo', 'entrada_diferente', 'severidad', 'azul',
                 'minutos', abs(d.m), 'sentido', case when d.m > 0 then 'despues' else 'antes' end,
                 'texto', 'Entró ' || abs(d.m) || ' min ' || case when d.m > 0 then 'después' else 'antes' end || ' de la hora planificada.')
          from (select round(extract(epoch from (b.primera_entrada - b.inicio)) / 60)::integer as m) d
         where not b.otro_local and b.publicada and b.estado = 'asignado' and b.primera_entrada is not null
           and abs(d.m) > v_tol_entrada
        union all
        select jsonb_build_object('codigo', 'salida_diferente', 'severidad', 'azul',
                 'minutos', abs(d.m), 'sentido', case when d.m > 0 then 'despues' else 'antes' end,
                 'texto', 'Salió ' || abs(d.m) || ' min ' || case when d.m > 0 then 'después' else 'antes' end || ' de la hora planificada.')
          from (select round(extract(epoch from (b.ultima_salida - b.fin)) / 60)::integer as m) d
         where not b.otro_local and b.publicada and b.estado = 'asignado' and b.ultima_salida is not null and not b.abierta
           and abs(d.m) > v_tol_salida
      ) x
  ), dias as (
    select b.*,
           coalesce((select jsonb_agg(i.inc order by i.inc->>'codigo') from incidencias i
                      where i.empleado_id = b.empleado_id and i.fecha = b.fecha), '[]'::jsonb) as lista
      from base b
  ), semanas as (
    select d.empleado_id, (d.fecha - (extract(isodow from d.fecha)::integer - 1)) as lunes,
           bool_or(d.otro_local) as otro_local,
           sum(d.efectivos) filter (where d.publicada and d.estado = 'asignado')::integer as efectivos,
           sum(d.presencia) filter (where d.publicada and d.estado = 'asignado')::integer as presencia,
           sum(d.fichados)::integer as fichados
      from dias d
     group by d.empleado_id, (d.fecha - (extract(isodow from d.fecha)::integer - 1))
  )
  select jsonb_build_object(
    'desde', p_desde, 'hasta', p_hasta, 'zonaHoraria', v_zona, 'hoy', v_hoy,
    'tolerancia', jsonb_build_object('configurada', v_tol.revision is not null,
      'entradaMinutos', v_tol.entrada_minutos, 'salidaMinutos', v_tol.salida_minutos,
      'revision', coalesce(v_tol.revision, 0)),
    'personas', coalesce((select jsonb_agg(distinct jsonb_build_object('empleadoId', d.empleado_id, 'nombre', d.nombre)) from dias d), '[]'::jsonb),
    'dias', coalesce((select jsonb_agg(jsonb_build_object(
        'empleadoId', d.empleado_id, 'fecha', d.fecha,
        'planificacion', case when d.publicada then 'publicada' else 'sin_publicar' end,
        'estadoPlanificado', d.estado,
        'inicioPlanificado', case when d.inicio is not null then pg_catalog.to_char(d.inicio at time zone v_zona, 'HH24:MI') end,
        'finPlanificado', case when d.fin is not null then pg_catalog.to_char(d.fin at time zone v_zona, 'HH24:MI') end,
        'minutosPresenciaPlanificada', d.presencia, 'minutosEfectivosPlanificados', d.efectivos,
        'fichajes', coalesce(d.fichajes, '[]'::jsonb),
        'minutosFichados', case when d.otro_local then null else d.fichados end,
        'diferenciaMinutos', case when d.otro_local or not d.publicada then null else d.fichados - d.presencia end,
        'incidencias', d.lista) order by d.empleado_id, d.fecha) from dias d), '[]'::jsonb),
    'semanas', coalesce((select jsonb_agg(jsonb_build_object(
        'empleadoId', s.empleado_id, 'semanaInicio', s.lunes, 'semanaFin', s.lunes + 6,
        'minutosEfectivosPlanificados', coalesce(s.efectivos, 0), 'minutosPresenciaPlanificada', coalesce(s.presencia, 0),
        'minutosFichados', case when s.otro_local then null else s.fichados end,
        'minutosObjetivo', (select c.minutos_semanales_objetivo from public.cp_contratos c
                              where c.empresa_id = p_empresa_id and c.empleado_id = s.empleado_id
                                and c.vigente_desde <= s.lunes and (c.vigente_hasta is null or c.vigente_hasta >= s.lunes + 6)
                              order by c.vigente_desde desc limit 1),
        'diferenciaFichadoMinutos', case when s.otro_local then null else s.fichados - coalesce(s.presencia, 0) end)
        order by s.lunes, s.empleado_id) from semanas s), '[]'::jsonb),
    'resumen', jsonb_build_object(
      'naranja', (select count(*) from incidencias i where i.inc->>'severidad' = 'naranja'),
      'azul', (select count(*) from incidencias i where i.inc->>'severidad' = 'azul'),
      'personas', (select count(distinct d.empleado_id) from dias d),
      'dias', (select count(*) from dias d)),
    'nota', 'El saldo es informativo. La compensación de horas depende del convenio y CUADRA PRO no la calcula.')
    into v_resultado;

  return v_resultado;
end;
$function$;

revoke all on function public.cp_guardar_tolerancia_fichaje(text,text,integer,integer,integer) from public, anon;
revoke all on function public.cp_leer_control_horas(text,text,date,date) from public, anon;
grant execute on function public.cp_guardar_tolerancia_fichaje(text,text,integer,integer,integer) to authenticated;
grant execute on function public.cp_leer_control_horas(text,text,date,date) to authenticated;

------------------------------------------------------------------ alternativas para cubrir un hueco (6C)
-- Para cada persona del local se simula el turno en el borrador y se pasa el validador de siempre
-- (ausencias, disponibilidad, cualificación, solapes, descansos y jornada confirmados). Cada
-- simulación se deshace al momento (subtransacción): el borrador no cambia. Con p_excluir se mide
-- la sustitución: el turno de esa persona en esa franja se quita en todas las simulaciones.
create or replace function private.cp_alternativas_quitar(p_version_id uuid, p_empleado_id text, p_fecha date,
                                                          p_ini timestamptz, p_fin timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_empleado_id is null then return; end if;
  delete from public.cp_asignacion_tramos t
   using public.cp_asignaciones a
   where a.id = t.asignacion_id and a.version_id = p_version_id and a.empleado_id = p_empleado_id
     and a.fecha = p_fecha and t.inicio < p_fin and p_ini < t.fin;
  delete from public.cp_asignaciones a
   where a.version_id = p_version_id and a.empleado_id = p_empleado_id and a.fecha = p_fecha and a.estado = 'asignado'
     and not exists (select 1 from public.cp_asignacion_tramos t where t.asignacion_id = a.id);
end;
$function$;
revoke all on function private.cp_alternativas_quitar(uuid,text,date,timestamptz,timestamptz) from public, anon, authenticated;

create or replace function public.cp_alternativas_turno(
  p_empresa_id text, p_local_id text, p_cuadrante_id uuid, p_revision_esperada integer,
  p_fecha date, p_desde text, p_hasta text, p_puesto text, p_excluir_empleado_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $function$
declare
  v_q public.cp_cuadrantes%rowtype;
  v_version public.cp_versiones%rowtype;
  v_zona text;
  v_ini timestamptz;
  v_fin timestamptz;
  v_puesto text := nullif(btrim(coalesce(p_puesto, '')), '');
  v_base jsonb;
  v_sim jsonb;
  v_base_sin numeric;
  v_sim_sin numeric;
  v_cand record;
  v_asig uuid;
  v_estado text;
  v_orden integer;
  v_motivos jsonb;
  v_avisos jsonb;
  v_lista jsonb := '[]'::jsonb;
begin
  if (select auth.uid()) is null or not private.pm11_puede_ver_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if coalesce(p_desde, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(p_hasta, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or p_desde = p_hasta then
    raise exception 'cuadra_hora_invalida';
  end if;
  select * into v_q from public.cp_cuadrantes q
   where q.id = p_cuadrante_id and q.empresa_id = p_empresa_id and q.local_id = p_local_id;
  if not found then raise exception 'cuadra_cuadrante_no_autorizado'; end if;
  if p_revision_esperada is null or v_q.version_actual <> p_revision_esperada then
    raise exception 'cuadra_revision_desactualizada';
  end if;
  if p_fecha is null or p_fecha not between v_q.fecha_inicio and v_q.fecha_fin then
    raise exception 'cuadra_periodo_invalido';
  end if;
  select * into v_version from public.cp_versiones v where v.cuadrante_id = v_q.id and v.numero = v_q.version_actual;
  if not found or v_version.estado <> 'borrador' then raise exception 'cuadra_alternativas_requiere_borrador'; end if;
  select c.zona_horaria into v_zona from public.cp_config_local c where c.empresa_id = p_empresa_id and c.local_id = p_local_id;
  if v_zona is null then raise exception 'cuadra_configuracion_local_requerida'; end if;

  v_ini := (p_fecha + p_desde::time) at time zone v_zona;
  v_fin := ((case when p_hasta <= p_desde then p_fecha + 1 else p_fecha end) + p_hasta::time) at time zone v_zona;
  if (v_ini at time zone v_zona) <> (p_fecha + p_desde::time) or v_fin <= v_ini then
    raise exception 'cuadra_hora_local_inexistente';
  end if;

  -- Punto de partida: el borrador (sin el turno de la persona que se sustituye).
  begin
    perform private.cp_alternativas_quitar(v_version.id, p_excluir_empleado_id, p_fecha, v_ini, v_fin);
    v_base := private.cp_validar_version(v_version.id);
    raise exception using errcode = 'CP6AL', message = 'cuadra_simulacion_deshecha';
  exception when sqlstate 'CP6AL' then null;
  end;
  select coalesce(sum((c->>'minutosSinCubrir')::numeric), 0) into v_base_sin
    from jsonb_array_elements(coalesce(v_base->'cobertura', '[]'::jsonb)) c
   where c->>'fecha' = p_fecha::text and (v_puesto is null or c->>'puesto' = v_puesto);

  for v_cand in
    select e.id, e.nombre from public.empleados e
     where e.empresa_id = p_empresa_id and e.estado = 'activo'
       and e.id is distinct from p_excluir_empleado_id
       and (e.local_id = p_local_id or exists (
             select 1 from public.cp_empleado_local el
              where el.empresa_id = p_empresa_id and el.empleado_id = e.id and el.local_id = p_local_id and el.habilitado
                and el.vigente_desde <= p_fecha and (el.vigente_hasta is null or el.vigente_hasta >= p_fecha)))
     order by e.nombre, e.id
     limit 60
  loop
    v_sim := null; v_estado := null; v_orden := null;
    begin
      perform private.cp_alternativas_quitar(v_version.id, p_excluir_empleado_id, p_fecha, v_ini, v_fin);
      select a.id, a.estado into v_asig, v_estado from public.cp_asignaciones a
       where a.version_id = v_version.id and a.empleado_id = v_cand.id and a.fecha = p_fecha;
      if not found then
        insert into public.cp_asignaciones(version_id, empresa_id, local_id, empleado_id, fecha, estado)
        values (v_version.id, p_empresa_id, p_local_id, v_cand.id, p_fecha, 'asignado') returning id into v_asig;
      elsif v_estado <> 'asignado' then
        update public.cp_asignaciones set estado = 'asignado' where id = v_asig;
      end if;
      select coalesce(max(t.orden), 0) + 1 into v_orden from public.cp_asignacion_tramos t where t.asignacion_id = v_asig;
      if v_orden <= 8 then
        insert into public.cp_asignacion_tramos(asignacion_id, orden, inicio, fin, minutos_efectivos, puesto_id)
        values (v_asig, v_orden, v_ini, v_fin, (extract(epoch from (v_fin - v_ini)) / 60)::integer, v_puesto);
        v_sim := private.cp_validar_version(v_version.id);
      end if;
      raise exception using errcode = 'CP6AL', message = 'cuadra_simulacion_deshecha';
    exception
      when sqlstate 'CP6AL' then null;
      when others then v_sim := jsonb_build_object('errorSimulacion', true);
    end;

    -- Lo nuevo para esta persona: lo que sale en la simulación y no estaba en el punto de partida.
    with nuevos as (
      select c from jsonb_array_elements(coalesce(v_sim->'conflictos', '[]'::jsonb)) c
       where c->>'empleadoId' = v_cand.id
         and not exists (select 1 from jsonb_array_elements(coalesce(v_base->'conflictos', '[]'::jsonb)) b
                          where b->>'empleadoId' = v_cand.id and b->>'codigo' = c->>'codigo'
                            and coalesce(b->>'fecha', '') = coalesce(c->>'fecha', ''))
    )
    select coalesce(jsonb_agg(jsonb_build_object('codigo', c->>'codigo', 'severidad', c->>'severidad', 'texto', c->>'texto')
                              order by c->>'codigo') filter (where c->>'severidad' = 'rojo'), '[]'::jsonb),
           coalesce(jsonb_agg(jsonb_build_object('codigo', c->>'codigo', 'severidad', c->>'severidad', 'texto', c->>'texto')
                              order by c->>'codigo') filter (where c->>'severidad' <> 'rojo'), '[]'::jsonb)
      into v_motivos, v_avisos from nuevos;
    if v_orden > 8 then
      v_motivos := v_motivos || jsonb_build_array(jsonb_build_object('codigo', 'demasiados_tramos', 'severidad', 'rojo',
        'texto', 'Esta persona ya tiene ocho tramos ese día.'));
    elsif v_sim ? 'errorSimulacion' then
      v_motivos := v_motivos || jsonb_build_array(jsonb_build_object('codigo', 'no_comprobable', 'severidad', 'rojo',
        'texto', 'No se ha podido comprobar este turno para esta persona.'));
    end if;
    if v_estado in ('vacaciones', 'ausencia', 'baja', 'formacion') then
      v_motivos := v_motivos || jsonb_build_array(jsonb_build_object('codigo', 'dia_marcado_' || v_estado, 'severidad', 'rojo',
        'texto', 'En el borrador este día está marcado como ' || v_estado || '.'));
    elsif v_estado = 'libre' then
      v_avisos := v_avisos || jsonb_build_array(jsonb_build_object('codigo', 'era_dia_libre', 'severidad', 'naranja',
        'texto', 'En el borrador este día es libre para esta persona.'));
    end if;
    select coalesce(sum((c->>'minutosSinCubrir')::numeric), 0) into v_sim_sin
      from jsonb_array_elements(coalesce(v_sim->'cobertura', '[]'::jsonb)) c
     where c->>'fecha' = p_fecha::text and (v_puesto is null or c->>'puesto' = v_puesto);

    v_lista := v_lista || jsonb_build_array(jsonb_build_object(
      'empleadoId', v_cand.id, 'nombre', v_cand.nombre,
      'apto', jsonb_array_length(v_motivos) = 0,
      'motivos', v_motivos, 'avisos', v_avisos,
      'mejoraCoberturaMinutos', case when v_sim is null or v_sim ? 'errorSimulacion' then 0
                                     else greatest(v_base_sin - v_sim_sin, 0)::integer end,
      'horasSemana', (select jsonb_build_object('semanaInicio', h->>'semanaInicio', 'estado', h->>'estado',
                                                'minutosObjetivo', h->'minutosObjetivo', 'diferenciaMinutos', h->'diferenciaMinutos')
                        from jsonb_array_elements(coalesce(v_sim->'horas', '[]'::jsonb)) h
                       where h->>'empleadoId' = v_cand.id
                         and p_fecha between (h->>'semanaInicio')::date and (h->>'semanaFin')::date limit 1)));
  end loop;

  return jsonb_build_object(
    'fecha', p_fecha, 'desde', p_desde, 'hasta', p_hasta, 'puesto', v_puesto,
    'excluido', p_excluir_empleado_id, 'revision', v_q.version_actual,
    'coberturaSinCubrirMinutos', v_base_sin::integer,
    'pendientes', coalesce(v_base->'pendientes', '[]'::jsonb),
    'candidatos', coalesce((select jsonb_agg(c order by (c->>'apto')::boolean desc, (c->>'mejoraCoberturaMinutos')::integer desc,
                                                   c->>'nombre', c->>'empleadoId')
                              from jsonb_array_elements(v_lista) c), '[]'::jsonb),
    'nota', 'Son propuestas. Al elegir una se copia al borrador, que se vuelve a comprobar al guardar; ninguna alerta roja se acepta.');
end;
$function$;

revoke all on function public.cp_alternativas_turno(text,text,uuid,integer,date,text,text,text,text) from public, anon;
grant execute on function public.cp_alternativas_turno(text,text,uuid,integer,date,text,text,text,text) to authenticated;

commit;
