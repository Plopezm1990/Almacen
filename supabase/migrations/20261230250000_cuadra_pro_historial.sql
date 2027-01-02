-- CUADRA PRO · Fase 7A: historial, comparar versiones y registro de exportaciones.
-- Paquete propio de CUADRA PRO: sin aplicar en QA ni en producción. Se prueba en PostgreSQL
-- desechable y PGlite (tests/cuadra-pro-db/historial-fase7.sql).
--
-- - El historial sale de lo que ya se guarda: cada guardado crea una versión (cp_versiones) con
--   sus asignaciones y tramos, y cada publicación queda en cp_publicaciones. No se duplica nada.
-- - Quién lo hizo se muestra sin correo ni identificador: nombre del perfil de La Suite; si no
--   tiene, el de su ficha (nunca de una ficha anonimizada); si no, su cargo en la empresa; si no,
--   «Otra persona». Sin autor guardado: «Sin registrar».
-- - Comparar dos versiones del mismo cuadrante por persona y día, en la hora del local. Un día
--   sin asignación cuenta como libre. No se devuelven notas internas.
-- - Registro de exportaciones del equipo o de una persona: quién, cuándo, qué versión, formato y
--   si lleva horas. Se anota antes de descargar. Es un registro, no un candado.
-- - Leer, comparar y exportar: quien ve Personal del local (pm11_puede_ver_personal).

begin;

do $requisitos$
begin
  if to_regprocedure('public.cp_leer_control_horas(text,text,date,date)') is null then
    raise exception 'cuadra_fase7_requiere_fase6_control_horas';
  end if;
  if to_regclass('public.cp_publicaciones') is null then
    raise exception 'cuadra_fase7_requiere_fase5_publicacion';
  end if;
end;
$requisitos$;

------------------------------------------------------------------ registro de exportaciones
create table if not exists public.cp_exportaciones (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  local_id text not null,
  cuadrante_id uuid not null references public.cp_cuadrantes(id) on delete restrict,
  version_id uuid not null references public.cp_versiones(id) on delete restrict,
  numero integer not null check (numero > 0),
  formato text not null check (formato in ('csv','xlsx','pdf','png')),
  vista text not null check (vista in ('equipo','persona')),
  empleado_id text references public.empleados(id) on delete restrict,
  incluye_horas boolean not null default false,
  actor_id uuid not null,
  creado_at timestamptz not null default now(),
  check ((vista = 'persona') = (empleado_id is not null)),
  foreign key (empresa_id, local_id) references public.locales(empresa_id, id) on delete restrict
);
create index if not exists cp_exportaciones_cuadrante_idx on public.cp_exportaciones(cuadrante_id, creado_at desc);
create index if not exists cp_exportaciones_version_idx on public.cp_exportaciones(version_id);
create index if not exists cp_exportaciones_empleado_idx on public.cp_exportaciones(empleado_id) where empleado_id is not null;
create index if not exists cp_exportaciones_local_idx on public.cp_exportaciones(empresa_id, local_id);

alter table public.cp_exportaciones enable row level security;
revoke all on table public.cp_exportaciones from public, anon, authenticated;

------------------------------------------------------------------ nombre visible de quien actuó
create or replace function private.cp_nombre_autor(p_empresa_id text, p_usuario uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select case when p_usuario is null then 'Sin registrar' else coalesce(
    (select nullif(btrim(p.nombre), '') from public.perfiles p where p.user_id = p_usuario),
    (select nullif(btrim(e.nombre), '') from public.perfiles p join public.empleados e on e.id = p.empleado_id
      where p.user_id = p_usuario and e.empresa_id = p_empresa_id and e.estado <> 'anonimizado'),
    (select m.rol from public.membresias_usuario m where m.user_id = p_usuario and m.empresa_id = p_empresa_id
      order by m.activo desc, m.id limit 1),
    'Otra persona') end
$function$;
revoke all on function private.cp_nombre_autor(text, uuid) from public, anon, authenticated;

create or replace function private.cp_nombre_empleado(p_empleado_id text)
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce((select case when e.estado = 'anonimizado' then null else nullif(btrim(e.nombre), '') end
                     from public.empleados e where e.id = p_empleado_id), 'Persona sin datos')
$function$;
revoke all on function private.cp_nombre_empleado(text) from public, anon, authenticated;

------------------------------------------------------------------ historial del cuadrante
create or replace function public.cp_leer_historial_cuadrante(p_empresa_id text, p_local_id text, p_cuadrante_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_q public.cp_cuadrantes%rowtype;
  v_zona text;
begin
  if (select auth.uid()) is null or not private.pm11_puede_ver_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  select * into v_q from public.cp_cuadrantes q
   where q.id = p_cuadrante_id and q.empresa_id = p_empresa_id and q.local_id = p_local_id;
  if not found then raise exception 'cuadra_cuadrante_no_autorizado'; end if;
  select c.zona_horaria into v_zona from public.cp_config_local c
   where c.empresa_id = p_empresa_id and c.local_id = p_local_id;

  return jsonb_build_object(
    'cuadrante', jsonb_build_object(
      'id', v_q.id, 'fechaInicio', v_q.fecha_inicio, 'fechaFin', v_q.fecha_fin, 'estado', v_q.estado,
      'versionActual', v_q.version_actual,
      'versionPublicada', (select v.numero from public.cp_versiones v where v.id = v_q.version_publicada_id)),
    'zonaHoraria', coalesce(v_zona, 'Europe/Madrid'),
    'versiones', coalesce((
      select jsonb_agg(x.fila order by x.numero desc) from (
        select v.numero, jsonb_build_object(
          'numero', v.numero, 'estado', v.estado, 'origen', v.origen, 'creadoAt', v.creado_at,
          'autor', private.cp_nombre_autor(p_empresa_id, v.creado_por),
          'publicada', v.id is not distinct from v_q.version_publicada_id,
          'personas', (select count(distinct a.empleado_id) from public.cp_asignaciones a where a.version_id = v.id),
          'turnos', (select count(*) from public.cp_asignaciones a where a.version_id = v.id and a.estado = 'asignado'),
          'minutosEfectivos', (select coalesce(sum(t.minutos_efectivos), 0) from public.cp_asignaciones a
                                 join public.cp_asignacion_tramos t on t.asignacion_id = a.id where a.version_id = v.id),
          'validacion', jsonb_build_object(
            'estado', coalesce(v.validacion->>'estado', 'pendiente'),
            'validoParaPublicar', coalesce((v.validacion->>'validoParaPublicar')::boolean, false),
            'rojo', coalesce((v.validacion->'resumen'->>'rojo')::integer, 0),
            'naranja', coalesce((v.validacion->'resumen'->>'naranja')::integer, 0),
            'azul', coalesce((v.validacion->'resumen'->>'azul')::integer, 0))) as fila
          from public.cp_versiones v where v.cuadrante_id = v_q.id
         order by v.numero desc limit 100) x), '[]'::jsonb),
    'publicaciones', coalesce((
      select jsonb_agg(x.fila order by x.publicado_at desc) from (
        select p.publicado_at, jsonb_build_object(
          'numero', p.numero,
          'anteriorNumero', (select v.numero from public.cp_versiones v where v.id = p.version_anterior_id),
          'publicadoAt', p.publicado_at,
          'autor', private.cp_nombre_autor(p_empresa_id, p.actor_id),
          'avisos', p.avisos) as fila
          from public.cp_publicaciones p where p.cuadrante_id = v_q.id
         order by p.publicado_at desc limit 100) x), '[]'::jsonb),
    'exportaciones', coalesce((
      select jsonb_agg(x.fila order by x.creado_at desc) from (
        select e.creado_at, jsonb_build_object(
          'numero', e.numero, 'formato', e.formato, 'vista', e.vista, 'incluyeHoras', e.incluye_horas,
          'creadoAt', e.creado_at,
          'autor', private.cp_nombre_autor(p_empresa_id, e.actor_id),
          'personaNombre', case when e.empleado_id is null then null else private.cp_nombre_empleado(e.empleado_id) end) as fila
          from public.cp_exportaciones e where e.cuadrante_id = v_q.id
         order by e.creado_at desc limit 50) x), '[]'::jsonb));
end;
$function$;

------------------------------------------------------------------ comparar dos versiones
create or replace function public.cp_comparar_versiones(
  p_empresa_id text, p_local_id text, p_cuadrante_id uuid, p_desde integer, p_hasta integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_q public.cp_cuadrantes%rowtype;
  v_desde public.cp_versiones%rowtype;
  v_hasta public.cp_versiones%rowtype;
  v_zona text;
  v_cambios jsonb;
begin
  if (select auth.uid()) is null or not private.pm11_puede_ver_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  select * into v_q from public.cp_cuadrantes q
   where q.id = p_cuadrante_id and q.empresa_id = p_empresa_id and q.local_id = p_local_id;
  if not found then raise exception 'cuadra_cuadrante_no_autorizado'; end if;
  select * into v_desde from public.cp_versiones v where v.cuadrante_id = v_q.id and v.numero = p_desde;
  if not found then raise exception 'cuadra_version_no_encontrada'; end if;
  select * into v_hasta from public.cp_versiones v where v.cuadrante_id = v_q.id and v.numero = p_hasta;
  if not found then raise exception 'cuadra_version_no_encontrada'; end if;
  if v_desde.id = v_hasta.id then raise exception 'cuadra_versiones_iguales'; end if;
  select c.zona_horaria into v_zona from public.cp_config_local c
   where c.empresa_id = p_empresa_id and c.local_id = p_local_id;
  v_zona := coalesce(v_zona, 'Europe/Madrid');

  with dias as (
    -- Cada día de cada persona en una versión: estado y tramos en la hora del local.
    select a.version_id, a.empleado_id, a.fecha,
           jsonb_build_object('estado', a.estado, 'tramos', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'inicioLocal', to_char(t.inicio at time zone v_zona, 'YYYY-MM-DD"T"HH24:MI'),
                      'finLocal', to_char(t.fin at time zone v_zona, 'YYYY-MM-DD"T"HH24:MI'),
                      'puestoId', t.puesto_id, 'zonaId', t.zona_id,
                      'pausaMinutos', t.pausa_minutos, 'pausaRemunerada', t.pausa_remunerada,
                      'aportaCobertura', t.aporta_cobertura, 'minutosEfectivos', t.minutos_efectivos)
                    order by t.inicio, t.orden)
               from public.cp_asignacion_tramos t where t.asignacion_id = a.id), '[]'::jsonb)) as dia
      from public.cp_asignaciones a where a.version_id in (v_desde.id, v_hasta.id)
  ), pares as (
    select coalesce(d.empleado_id, h.empleado_id) as empleado_id, coalesce(d.fecha, h.fecha) as fecha,
           coalesce(d.dia, '{"estado":"libre","tramos":[]}'::jsonb) as antes,
           coalesce(h.dia, '{"estado":"libre","tramos":[]}'::jsonb) as despues
      from (select * from dias where version_id = v_desde.id) d
      full join (select * from dias where version_id = v_hasta.id) h
        on h.empleado_id = d.empleado_id and h.fecha = d.fecha
  ), cambios as (
    select p.*, private.cp_nombre_empleado(p.empleado_id) as nombre,
           case when p.antes->>'estado' = 'libre' and jsonb_array_length(p.antes->'tramos') = 0 then 'nuevo'
                when p.despues->>'estado' = 'libre' and jsonb_array_length(p.despues->'tramos') = 0 then 'quitado'
                else 'cambiado' end as tipo
      from pares p where p.antes <> p.despues
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'empleadoId', c.empleado_id, 'nombre', c.nombre, 'fecha', c.fecha, 'tipo', c.tipo,
           'antes', c.antes, 'despues', c.despues) order by c.nombre, c.empleado_id, c.fecha), '[]'::jsonb)
    into v_cambios from cambios c;

  return jsonb_build_object(
    'desde', jsonb_build_object('numero', v_desde.numero, 'estado', v_desde.estado, 'origen', v_desde.origen,
                                'creadoAt', v_desde.creado_at),
    'hasta', jsonb_build_object('numero', v_hasta.numero, 'estado', v_hasta.estado, 'origen', v_hasta.origen,
                                'creadoAt', v_hasta.creado_at),
    'zonaHoraria', v_zona,
    'cambios', v_cambios,
    'resumen', jsonb_build_object(
      'cambios', jsonb_array_length(v_cambios),
      'personas', (select count(distinct c->>'empleadoId') from jsonb_array_elements(v_cambios) c),
      'dias', (select count(distinct c->>'fecha') from jsonb_array_elements(v_cambios) c)));
end;
$function$;

------------------------------------------------------------------ registrar una exportación
create or replace function public.cp_registrar_exportacion(
  p_empresa_id text, p_local_id text, p_cuadrante_id uuid, p_numero integer,
  p_formato text, p_vista text, p_empleado_id text default null, p_incluye_horas boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $function$
declare
  v_q public.cp_cuadrantes%rowtype;
  v_version public.cp_versiones%rowtype;
  v_id uuid;
  v_creado timestamptz := pg_catalog.clock_timestamp();
begin
  if (select auth.uid()) is null or not private.pm11_puede_ver_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_formato is null or p_formato not in ('csv','xlsx','pdf','png') then raise exception 'cuadra_exportacion_formato_invalido'; end if;
  if p_vista is null or p_vista not in ('equipo','persona') then raise exception 'cuadra_exportacion_vista_invalida'; end if;
  select * into v_q from public.cp_cuadrantes q
   where q.id = p_cuadrante_id and q.empresa_id = p_empresa_id and q.local_id = p_local_id;
  if not found then raise exception 'cuadra_cuadrante_no_autorizado'; end if;
  select * into v_version from public.cp_versiones v where v.cuadrante_id = v_q.id and v.numero = p_numero;
  if not found then raise exception 'cuadra_version_no_encontrada'; end if;
  if p_vista = 'persona' and nullif(btrim(p_empleado_id), '') is null then raise exception 'cuadra_exportacion_persona_requerida'; end if;
  if p_vista = 'equipo' and nullif(btrim(p_empleado_id), '') is not null then raise exception 'cuadra_exportacion_persona_no_aplica'; end if;
  if p_vista = 'persona' and not exists (
    select 1 from public.cp_asignaciones a join public.empleados e on e.id = a.empleado_id and e.empresa_id = p_empresa_id
     where a.version_id = v_version.id and a.empleado_id = p_empleado_id and e.estado <> 'anonimizado'
  ) then raise exception 'cuadra_empleado_local_no_autorizado'; end if;

  insert into public.cp_exportaciones(empresa_id, local_id, cuadrante_id, version_id, numero, formato, vista,
    empleado_id, incluye_horas, actor_id, creado_at)
  values (p_empresa_id, p_local_id, v_q.id, v_version.id, v_version.numero, p_formato, p_vista,
    case when p_vista = 'persona' then p_empleado_id end, coalesce(p_incluye_horas, false), (select auth.uid()), v_creado)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'numero', v_version.numero, 'formato', p_formato, 'vista', p_vista,
    'creadoAt', v_creado);
end;
$function$;

revoke all on function public.cp_leer_historial_cuadrante(text,text,uuid) from public, anon;
revoke all on function public.cp_comparar_versiones(text,text,uuid,integer,integer) from public, anon;
revoke all on function public.cp_registrar_exportacion(text,text,uuid,integer,text,text,text,boolean) from public, anon;
grant execute on function public.cp_leer_historial_cuadrante(text,text,uuid) to authenticated;
grant execute on function public.cp_comparar_versiones(text,text,uuid,integer,integer) to authenticated;
grant execute on function public.cp_registrar_exportacion(text,text,uuid,integer,text,text,text,boolean) to authenticated;

commit;
