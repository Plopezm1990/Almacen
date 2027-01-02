-- CUADRA PRO · Fase 5: publicación transaccional.
-- Paquete propio de CUADRA PRO: sin aplicar en QA ni en producción. Se prueba en PostgreSQL
-- desechable y PGlite (tests/cuadra-pro-db/publicacion-fase5.sql).
--
-- - cp_publicar_cuadrante: el Encargado del local o el Propietario publica la versión actual
--   con la revisión que tiene en pantalla. Se vuelve a comprobar con los datos de ese momento;
--   si no es válida, no publica y devuelve la comprobación. En una transacción: versión
--   publicada, anterior archivada, puntero del cuadrante, auditoría y avisos al equipo.
--   Idempotente por operation_id.
-- - Después de publicar se pueden guardar borradores nuevos; el equipo sigue viendo la versión
--   publicada (version_publicada_id) hasta que se publica otra.
-- - Avisos al equipo solo después de publicar: «publicado» la primera vez y «modificado» para
--   quien cambia en una publicación nueva. Cada persona lee y marca solo los suyos.

begin;

------------------------------------------------------------------ tablas
create table if not exists public.cp_publicaciones (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  local_id text not null,
  cuadrante_id uuid not null references public.cp_cuadrantes(id) on delete restrict,
  version_id uuid not null references public.cp_versiones(id) on delete restrict,
  numero integer not null check (numero > 0),
  version_anterior_id uuid references public.cp_versiones(id) on delete restrict,
  operation_id uuid not null,
  actor_id uuid not null,
  publicado_at timestamptz not null default now(),
  validacion jsonb not null check (jsonb_typeof(validacion) = 'object'),
  resultado jsonb not null check (jsonb_typeof(resultado) = 'object'),
  avisos integer not null default 0 check (avisos >= 0),
  unique (empresa_id, operation_id),
  unique (version_id),
  foreign key (empresa_id, local_id) references public.locales(empresa_id, id) on delete restrict
);
create index if not exists cp_publicaciones_cuadrante_idx on public.cp_publicaciones(cuadrante_id, publicado_at desc);
create index if not exists cp_publicaciones_version_anterior_idx on public.cp_publicaciones(version_anterior_id);

create table if not exists public.cp_avisos_cuadrante (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  local_id text not null,
  cuadrante_id uuid not null references public.cp_cuadrantes(id) on delete restrict,
  publicacion_id uuid not null references public.cp_publicaciones(id) on delete restrict,
  empleado_id text not null references public.empleados(id) on delete restrict,
  tipo text not null check (tipo in ('publicado','modificado')),
  creado_at timestamptz not null default now(),
  leido_at timestamptz,
  unique (publicacion_id, empleado_id),
  foreign key (empresa_id, local_id) references public.locales(empresa_id, id) on delete restrict
);
create index if not exists cp_avisos_cuadrante_empleado_idx on public.cp_avisos_cuadrante(empleado_id, leido_at, creado_at desc);
create index if not exists cp_avisos_cuadrante_cuadrante_idx on public.cp_avisos_cuadrante(cuadrante_id);

alter table public.cp_publicaciones enable row level security;
alter table public.cp_avisos_cuadrante enable row level security;
revoke all on public.cp_publicaciones from public, anon, authenticated;
revoke all on public.cp_avisos_cuadrante from public, anon, authenticated;

-- Un cuadrante no puede tener dos versiones publicadas a la vez.
create unique index if not exists cp_versiones_una_publicada
  on public.cp_versiones(cuadrante_id) where estado = 'publicada';

------------------------------------------------------------------ comparar lo que ve cada persona
-- Lo que ve una persona de una versión: por día, estado, horas y puesto. Sin notas internas.
create or replace function private.cp_vista_empleado_version(p_version_id uuid, p_empleado_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(jsonb_agg(jsonb_build_object('fecha',a.fecha,'estado',a.estado,'tramos',coalesce((
           select jsonb_agg(jsonb_build_array(t.inicio,t.fin,t.puesto_id,t.zona_id,t.pausa_minutos) order by t.orden)
             from public.cp_asignacion_tramos t where t.asignacion_id = a.id),'[]'::jsonb)) order by a.fecha), '[]'::jsonb)
    from public.cp_asignaciones a
   where p_version_id is not null and a.version_id = p_version_id and a.empleado_id = p_empleado_id
$function$;
revoke all on function private.cp_vista_empleado_version(uuid, text) from public, anon, authenticated;

------------------------------------------------------------------ publicar
create or replace function public.cp_publicar_cuadrante(
  p_empresa_id text,
  p_local_id text,
  p_cuadrante_id uuid,
  p_revision_esperada integer,
  p_operation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_cuadrante public.cp_cuadrantes%rowtype; v_version public.cp_versiones%rowtype;
  v_previa public.cp_publicaciones%rowtype; v_validacion jsonb; v_anterior uuid; v_ahora timestamptz;
  v_publicacion_id uuid; v_avisos integer := 0; v_resultado jsonb; v_id_empleado text;
begin
  if (select auth.uid()) is null or not private.pm11_puede_mutar_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_operation_id is null then raise exception 'cuadra_operation_id_requerido'; end if;
  if p_cuadrante_id is null or p_revision_esperada is null then raise exception 'cuadra_cuadrante_no_autorizado'; end if;

  select * into v_cuadrante from public.cp_cuadrantes q
   where q.id = p_cuadrante_id and q.empresa_id = p_empresa_id and q.local_id = p_local_id;
  if not found then raise exception 'cuadra_cuadrante_no_autorizado'; end if;

  -- Mismo orden de bloqueos que cp_guardar_borrador: personas, periodo y cuadrante.
  for v_id_empleado in
    select distinct a.empleado_id from public.cp_versiones v join public.cp_asignaciones a on a.version_id = v.id
     where v.cuadrante_id = v_cuadrante.id and v.numero = v_cuadrante.version_actual order by a.empleado_id
  loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cuadra:empleado:'||p_empresa_id||':'||v_id_empleado,0));
  end loop;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cuadra:periodo:' || p_empresa_id || ':' || p_local_id
    || ':' || v_cuadrante.fecha_inicio::text || ':' || v_cuadrante.fecha_fin::text, 0));
  select * into v_cuadrante from public.cp_cuadrantes q where q.id = p_cuadrante_id for update;

  -- Idempotencia: la misma operación devuelve lo mismo; para otra cosa, se rechaza.
  select * into v_previa from public.cp_publicaciones p where p.empresa_id = p_empresa_id and p.operation_id = p_operation_id;
  if found then
    if v_previa.cuadrante_id = v_cuadrante.id and v_previa.numero = p_revision_esperada then
      return v_previa.resultado || jsonb_build_object('idempotente', true);
    end if;
    raise exception 'cuadra_operacion_reutilizada';
  end if;

  if v_cuadrante.estado = 'archivado' then raise exception 'cuadra_cuadrante_archivado'; end if;
  if v_cuadrante.version_actual <> p_revision_esperada or v_cuadrante.version_actual = 0 then
    raise exception 'cuadra_revision_desactualizada';
  end if;
  select * into v_version from public.cp_versiones v
   where v.cuadrante_id = v_cuadrante.id and v.numero = v_cuadrante.version_actual for update;
  if not found then raise exception 'cuadra_version_no_encontrada'; end if;
  if v_version.estado = 'publicada' then raise exception 'cuadra_version_ya_publicada'; end if;
  if v_version.estado <> 'borrador' then raise exception 'cuadra_version_no_publicable'; end if;

  -- Se comprueba otra vez con los datos de ahora. Si no es válida, no se publica.
  v_validacion := private.cp_validar_version(v_version.id);
  update public.cp_versiones v set validacion = v_validacion where v.id = v_version.id;
  if not coalesce((v_validacion->>'validoParaPublicar')::boolean, false) then
    return jsonb_build_object('publicado', false, 'idempotente', false, 'cuadranteId', v_cuadrante.id,
      'revision', v_cuadrante.version_actual, 'validacion', v_validacion);
  end if;

  v_ahora := pg_catalog.now();
  v_anterior := v_cuadrante.version_publicada_id;
  if v_anterior is not null then
    update public.cp_versiones v set estado = 'archivada' where v.id = v_anterior;
  end if;
  update public.cp_versiones v set estado = 'publicada' where v.id = v_version.id;
  update public.cp_cuadrantes q
     set estado = 'publicado', version_publicada_id = v_version.id, publicado_at = v_ahora,
         publicado_por = (select auth.uid()), actualizado_at = v_ahora
   where q.id = v_cuadrante.id;

  v_resultado := jsonb_build_object('publicado', true, 'idempotente', false, 'cuadranteId', v_cuadrante.id,
    'revision', v_version.numero, 'versionPublicada', v_version.numero, 'publicadoAt', v_ahora,
    'validacion', v_validacion);
  insert into public.cp_publicaciones(empresa_id, local_id, cuadrante_id, version_id, numero, version_anterior_id,
    operation_id, actor_id, publicado_at, validacion, resultado)
  values (p_empresa_id, p_local_id, v_cuadrante.id, v_version.id, v_version.numero, v_anterior,
    p_operation_id, (select auth.uid()), v_ahora, v_validacion, v_resultado)
  returning id into v_publicacion_id;

  -- Avisos: la primera vez, a todas las personas del cuadrante; después, a quien cambia.
  insert into public.cp_avisos_cuadrante(empresa_id, local_id, cuadrante_id, publicacion_id, empleado_id, tipo, creado_at)
  select p_empresa_id, p_local_id, v_cuadrante.id, v_publicacion_id, e.empleado_id,
         case when v_anterior is null then 'publicado' else 'modificado' end, v_ahora
    from (select a.empleado_id from public.cp_asignaciones a where a.version_id = v_version.id
          union
          select a.empleado_id from public.cp_asignaciones a where v_anterior is not null and a.version_id = v_anterior) e
   where v_anterior is null
      or private.cp_vista_empleado_version(v_version.id, e.empleado_id)
         is distinct from private.cp_vista_empleado_version(v_anterior, e.empleado_id);
  get diagnostics v_avisos = row_count;

  v_resultado := v_resultado || jsonb_build_object('avisos', v_avisos);
  update public.cp_publicaciones p set avisos = v_avisos, resultado = v_resultado where p.id = v_publicacion_id;
  return v_resultado;
end;
$function$;

revoke all on function public.cp_publicar_cuadrante(text, text, uuid, integer, uuid) from public, anon;
grant execute on function public.cp_publicar_cuadrante(text, text, uuid, integer, uuid) to authenticated;

------------------------------------------------------------------ leer el cuadrante (encargado)
-- La lectura de la fase 1 pasa a private.cp_leer_cuadrante_base y se envuelve para decir qué
-- versión está publicada y en qué estado está la que se edita.
do $renombrar$
begin
  if to_regprocedure('private.cp_leer_cuadrante_base(text,text,date,date)') is null then
    alter function public.cp_leer_cuadrante(text, text, date, date) rename to cp_leer_cuadrante_base;
    alter function public.cp_leer_cuadrante_base(text, text, date, date) set schema private;
  end if;
end
$renombrar$;
revoke all on function private.cp_leer_cuadrante_base(text, text, date, date) from public, anon, authenticated;

create or replace function public.cp_leer_cuadrante(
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
declare v_base jsonb; v_q public.cp_cuadrantes%rowtype; v_estado_version text; v_publicada integer;
begin
  v_base := private.cp_leer_cuadrante_base(p_empresa_id, p_local_id, p_fecha_inicio, p_fecha_fin);
  if not coalesce((v_base->>'existe')::boolean, false) then return v_base; end if;
  select * into v_q from public.cp_cuadrantes q where q.id = (v_base->>'cuadranteId')::uuid;
  select v.estado into v_estado_version from public.cp_versiones v
   where v.cuadrante_id = v_q.id and v.numero = v_q.version_actual;
  select v.numero into v_publicada from public.cp_versiones v where v.id = v_q.version_publicada_id;
  return v_base || jsonb_build_object('versionEstado', v_estado_version, 'versionPublicada', v_publicada,
    'publicadoAt', v_q.publicado_at);
end;
$function$;
revoke all on function public.cp_leer_cuadrante(text, text, date, date) from public, anon;
grant execute on function public.cp_leer_cuadrante(text, text, date, date) to authenticated;

------------------------------------------------------------------ Mi cuadrante: turnos y avisos
do $renombrar_mio$
begin
  if to_regprocedure('private.cp_leer_mi_cuadrante_base(date,date,text)') is null then
    alter function public.cp_leer_mi_cuadrante_publicado(date, date, text) rename to cp_leer_mi_cuadrante_base;
    alter function public.cp_leer_mi_cuadrante_base(date, date, text) set schema private;
  end if;
end
$renombrar_mio$;
revoke all on function private.cp_leer_mi_cuadrante_base(date, date, text) from public, anon, authenticated;

create or replace function public.cp_leer_mi_cuadrante_publicado(
  p_fecha_inicio date, p_fecha_fin date, p_local_id text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_base jsonb; v_empleado text; v_avisos jsonb;
begin
  -- La base comprueba la sesión, el periodo y que la cuenta tiene ficha de trabajador.
  v_base := private.cp_leer_mi_cuadrante_base(p_fecha_inicio, p_fecha_fin, p_local_id);
  select e.id into v_empleado from public.perfiles pf join public.empleados e on e.id = pf.empleado_id
   where pf.user_id = (select auth.uid()) and pf.activo = true and e.estado = 'activo';
  select coalesce(jsonb_agg(x.aviso order by x.creado_at desc), '[]'::jsonb) into v_avisos
    from (
      select a.creado_at, jsonb_build_object('id', a.id, 'tipo', a.tipo, 'cuadranteId', a.cuadrante_id,
               'fechaInicio', q.fecha_inicio, 'fechaFin', q.fecha_fin, 'localId', a.local_id, 'localNombre', l.nombre,
               'versionPublicada', p.numero, 'creadoAt', a.creado_at) as aviso
        from public.cp_avisos_cuadrante a
        join public.cp_publicaciones p on p.id = a.publicacion_id
        join public.cp_cuadrantes q on q.id = a.cuadrante_id
        join public.locales l on l.id = a.local_id and l.empresa_id = a.empresa_id
       where a.empleado_id = v_empleado and a.leido_at is null
         and a.creado_at > pg_catalog.now() - interval '60 days'
         and exists(select 1 from public.membresias_usuario m where m.user_id = (select auth.uid()) and m.activo = true
               and m.empresa_id = a.empresa_id and (m.todos_locales or m.local_id = a.local_id))
       order by a.creado_at desc
       limit 20
    ) x;
  return v_base || jsonb_build_object('avisos', v_avisos);
end;
$function$;
revoke all on function public.cp_leer_mi_cuadrante_publicado(date, date, text) from public, anon;
grant execute on function public.cp_leer_mi_cuadrante_publicado(date, date, text) to authenticated;

create or replace function public.cp_marcar_avisos_cuadrante_leidos(p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_empleado text; v_marcados integer;
begin
  if (select auth.uid()) is null or not private.la_usuario_activo() then raise exception 'cuadra_sesion_no_autorizada'; end if;
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 or array_length(p_ids, 1) > 100 then
    raise exception 'cuadra_avisos_invalidos';
  end if;
  select e.id into v_empleado from public.perfiles pf join public.empleados e on e.id = pf.empleado_id
   where pf.user_id = (select auth.uid()) and pf.activo = true and e.estado = 'activo';
  if v_empleado is null then raise exception 'cuadra_trabajador_no_vinculado'; end if;
  update public.cp_avisos_cuadrante a set leido_at = pg_catalog.now()
   where a.id = any(p_ids) and a.empleado_id = v_empleado and a.leido_at is null;
  get diagnostics v_marcados = row_count;
  return jsonb_build_object('marcados', v_marcados);
end;
$function$;
revoke all on function public.cp_marcar_avisos_cuadrante_leidos(uuid[]) from public, anon;
grant execute on function public.cp_marcar_avisos_cuadrante_leidos(uuid[]) to authenticated;

commit;
