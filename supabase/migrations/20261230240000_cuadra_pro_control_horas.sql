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

commit;
