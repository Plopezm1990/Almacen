begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table public.cp_cuadrantes
  add column if not exists version_publicada_id uuid,
  add column if not exists publicado_at timestamptz,
  add column if not exists publicado_por uuid;

do $constraint$
begin
  if not exists (select 1 from pg_constraint where conname='cp_versiones_cuadrante_id_uq') then
    alter table public.cp_versiones add constraint cp_versiones_cuadrante_id_uq unique (cuadrante_id,id);
  end if;
  if not exists (select 1 from pg_constraint where conname='cp_cuadrantes_version_publicada_fk') then
    alter table public.cp_cuadrantes add constraint cp_cuadrantes_version_publicada_fk
      foreign key (id,version_publicada_id) references public.cp_versiones(cuadrante_id,id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname='cp_cuadrantes_publicacion_coherente') then
    alter table public.cp_cuadrantes add constraint cp_cuadrantes_publicacion_coherente
      check ((version_publicada_id is null and publicado_at is null and publicado_por is null)
          or (version_publicada_id is not null and publicado_at is not null));
  end if;
end;
$constraint$;

create table if not exists public.cp_propuestas (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null,
  local_id text not null,
  cuadrante_id uuid,
  fecha_inicio date not null,
  fecha_fin date not null,
  alcance jsonb not null default '{}'::jsonb check (jsonb_typeof(alcance)='object'),
  revision_cuadrante integer not null check (revision_cuadrante >= 0),
  snapshot_revision jsonb not null check (jsonb_typeof(snapshot_revision)='object'),
  asignaciones jsonb not null check (jsonb_typeof(asignaciones)='array' and jsonb_array_length(asignaciones)<=500),
  solver_estado text not null check (solver_estado in ('OPTIMAL','FEASIBLE')),
  estado text not null default 'pendiente' check (estado in ('pendiente','aceptada','caducada')),
  creado_por uuid not null,
  creado_at timestamptz not null default now(),
  caduca_at timestamptz not null default now()+interval '2 hours',
  operation_id uuid,
  resultado_aceptacion jsonb,
  aceptado_at timestamptz,
  aceptado_por uuid,
  foreign key (empresa_id,local_id) references public.locales(empresa_id,id) on delete restrict,
  foreign key (cuadrante_id) references public.cp_cuadrantes(id) on delete restrict,
  check (fecha_fin>=fecha_inicio and fecha_fin-fecha_inicio<=31),
  check ((estado='aceptada')=(operation_id is not null and resultado_aceptacion is not null and aceptado_at is not null and aceptado_por is not null))
);
create index if not exists cp_propuestas_local_estado on public.cp_propuestas(empresa_id,local_id,estado,caduca_at);
create unique index if not exists cp_propuestas_operation_id on public.cp_propuestas(operation_id) where operation_id is not null;
alter table public.cp_propuestas enable row level security;
revoke all on public.cp_propuestas from public,anon,authenticated;

create schema if not exists private;
create table if not exists private.cp_solver_config (
  singleton boolean primary key default true check(singleton),
  shared_secret text not null check(length(shared_secret)>=48),
  updated_at timestamptz not null default now()
);
revoke all on private.cp_solver_config from public,anon,authenticated;

drop function if exists public.cp_guardar_propuesta(text,text,date,date,uuid,integer,jsonb,jsonb,text);
drop function if exists public.cp_guardar_propuesta(text,text,date,date,uuid,integer,jsonb,jsonb,text,text);

create or replace function public.cp_guardar_propuesta(
  p_empresa_id text,p_local_id text,p_fecha_inicio date,p_fecha_fin date,
  p_cuadrante_id uuid,p_revision_cuadrante integer,p_snapshot_revision jsonb,
  p_asignaciones jsonb,p_solver_estado text,p_solver_secret text,p_alcance jsonb
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare v_revision_config bigint; v_revision_actual integer:=0; v_disponibilidad_actual jsonb:='{}'::jsonb;
        v_empleado text; v_id uuid;
begin
  if p_solver_secret is null or not exists(select 1 from private.cp_solver_config s
    where s.singleton and s.shared_secret=p_solver_secret) then
    raise exception 'cuadra_servicio_solver_no_autorizado';
  end if;
  if (select auth.uid()) is null or not private.pm11_puede_mutar_personal(p_empresa_id,p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_fecha_inicio is null or p_fecha_fin is null or p_fecha_fin<p_fecha_inicio or p_fecha_fin-p_fecha_inicio>31 then
    raise exception 'cuadra_periodo_invalido';
  end if;
  if p_snapshot_revision is null or jsonb_typeof(p_snapshot_revision)<>'object'
     or jsonb_typeof(p_snapshot_revision->'disponibilidades')<>'object'
     or coalesce((p_snapshot_revision->>'configLocal')::bigint,-1)<0
     or coalesce((p_snapshot_revision->>'cuadrante')::integer,-1)<0 then
    raise exception 'cuadra_snapshot_invalido';
  end if;
  if p_asignaciones is null or jsonb_typeof(p_asignaciones)<>'array' or jsonb_array_length(p_asignaciones)>500
     or p_solver_estado not in ('OPTIMAL','FEASIBLE') then raise exception 'cuadra_propuesta_invalida'; end if;
  if p_alcance is null or jsonb_typeof(p_alcance)<>'object'
    or coalesce((p_alcance->>'desde')::date,p_fecha_inicio)<p_fecha_inicio
    or coalesce((p_alcance->>'hasta')::date,p_fecha_fin)>p_fecha_fin
    or coalesce((p_alcance->>'hasta')::date,p_fecha_fin)<coalesce((p_alcance->>'desde')::date,p_fecha_inicio)
    or jsonb_typeof(coalesce(p_alcance->'empleados','[]'::jsonb))<>'array' then
    raise exception 'cuadra_alcance_invalido';
  end if;
  if exists(select 1 from jsonb_array_elements(p_asignaciones) a(value)
    where nullif(a.value->>'empleadoId','') is null
       or not ((p_snapshot_revision->'disponibilidades') ? (a.value->>'empleadoId'))) then
    raise exception 'cuadra_snapshot_incompleto';
  end if;

  -- Same ordering as draft and employee-rule writers: employees, period, config, quadrant.
  for v_empleado in
    select distinct x.id from (
      select k as id from jsonb_object_keys(p_snapshot_revision->'disponibilidades') k
      union all select nullif(a.value->>'empleadoId','') from jsonb_array_elements(p_asignaciones) a(value)
    ) x where x.id is not null order by x.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cuadra:empleado:'||p_empresa_id||':'||v_empleado,0));
  end loop;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'cuadra:periodo:'||p_empresa_id||':'||p_local_id||':'||p_fecha_inicio::text||':'||p_fecha_fin::text,0));

  select c.revision into v_revision_config from public.cp_config_local c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id for share;
  if not found or v_revision_config<>(p_snapshot_revision->>'configLocal')::bigint then raise exception 'cuadra_entradas_desactualizadas:configuracion'; end if;
  if p_cuadrante_id is null then
    select coalesce(max(q.version_actual),0) into v_revision_actual from public.cp_cuadrantes q
     where q.empresa_id=p_empresa_id and q.local_id=p_local_id and q.fecha_inicio=p_fecha_inicio and q.fecha_fin=p_fecha_fin;
  else
    select q.version_actual into v_revision_actual from public.cp_cuadrantes q
     where q.id=p_cuadrante_id and q.empresa_id=p_empresa_id and q.local_id=p_local_id
       and q.fecha_inicio=p_fecha_inicio and q.fecha_fin=p_fecha_fin for share;
    if not found then raise exception 'cuadra_cuadrante_no_autorizado'; end if;
  end if;
  if v_revision_actual<>p_revision_cuadrante or v_revision_actual<>(p_snapshot_revision->>'cuadrante')::integer then
    raise exception 'cuadra_entradas_desactualizadas:cuadrante';
  end if;
  select coalesce(jsonb_object_agg(x.id,coalesce(r.revision,0)),'{}'::jsonb) into v_disponibilidad_actual
    from (select k as id from jsonb_object_keys(p_snapshot_revision->'disponibilidades') k) x
    left join public.cp_disponibilidad_revision r on r.empresa_id=p_empresa_id and r.empleado_id=x.id;
  if v_disponibilidad_actual<>p_snapshot_revision->'disponibilidades' then
    raise exception 'cuadra_entradas_desactualizadas:disponibilidad';
  end if;

  insert into public.cp_propuestas(empresa_id,local_id,cuadrante_id,fecha_inicio,fecha_fin,alcance,
    revision_cuadrante,snapshot_revision,asignaciones,solver_estado,creado_por)
  values(p_empresa_id,p_local_id,p_cuadrante_id,p_fecha_inicio,p_fecha_fin,p_alcance,p_revision_cuadrante,
    p_snapshot_revision,p_asignaciones,p_solver_estado,(select auth.uid())) returning id into v_id;
  return jsonb_build_object('propuestaId',v_id,'estado','pendiente','caducaAt',now()+interval '2 hours');
end;
$function$;

create or replace function public.cp_aceptar_propuesta(p_propuesta_id uuid,p_operation_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare p public.cp_propuestas%rowtype; v_empleado text; v_revision_config bigint; v_revision_actual integer:=0;
        v_disponibilidad_actual jsonb:='{}'::jsonb; v_resultado jsonb; v_version_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'cuadra_sesion_requerida'; end if;
  if p_operation_id is null then raise exception 'cuadra_operation_id_requerido'; end if;
  select * into p from public.cp_propuestas where id=p_propuesta_id for update;
  if not found or not private.pm11_puede_mutar_personal(p.empresa_id,p.local_id) then raise exception 'cuadra_propuesta_no_autorizada'; end if;
  if p.estado='aceptada' then
    if p.operation_id=p_operation_id and p.aceptado_por=(select auth.uid()) then return p.resultado_aceptacion; end if;
    raise exception 'cuadra_propuesta_ya_aceptada';
  end if;
  if p.estado<>'pendiente' or p.caduca_at<=now() then raise exception 'cuadra_propuesta_caducada'; end if;

  for v_empleado in
    select distinct x.id from (
      select k as id from jsonb_object_keys(p.snapshot_revision->'disponibilidades') k
      union all select nullif(a.value->>'empleadoId','') from jsonb_array_elements(p.asignaciones) a(value)
    ) x where x.id is not null order by x.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cuadra:empleado:'||p.empresa_id||':'||v_empleado,0));
  end loop;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'cuadra:periodo:'||p.empresa_id||':'||p.local_id||':'||p.fecha_inicio::text||':'||p.fecha_fin::text,0));

  select c.revision into v_revision_config from public.cp_config_local c
   where c.empresa_id=p.empresa_id and c.local_id=p.local_id for share;
  if not found or v_revision_config<>(p.snapshot_revision->>'configLocal')::bigint then raise exception 'cuadra_entradas_desactualizadas:configuracion'; end if;
  if p.cuadrante_id is null then
    select coalesce(max(q.version_actual),0) into v_revision_actual from public.cp_cuadrantes q
     where q.empresa_id=p.empresa_id and q.local_id=p.local_id and q.fecha_inicio=p.fecha_inicio and q.fecha_fin=p.fecha_fin;
  else
    perform 1 from public.cp_cuadrantes q where q.id=p.cuadrante_id and q.empresa_id=p.empresa_id
      and q.local_id=p.local_id and q.fecha_inicio=p.fecha_inicio and q.fecha_fin=p.fecha_fin
      and q.estado='borrador' and q.version_actual=p.revision_cuadrante for update;
    if not found then raise exception 'cuadra_entradas_desactualizadas:cuadrante'; end if;
    v_revision_actual:=p.revision_cuadrante;
  end if;
  if v_revision_actual<>p.revision_cuadrante then raise exception 'cuadra_entradas_desactualizadas:cuadrante'; end if;
  select coalesce(jsonb_object_agg(x.id,coalesce(r.revision,0)),'{}'::jsonb) into v_disponibilidad_actual
    from (select k as id from jsonb_object_keys(p.snapshot_revision->'disponibilidades') k) x
    left join public.cp_disponibilidad_revision r on r.empresa_id=p.empresa_id and r.empleado_id=x.id;
  if v_disponibilidad_actual<>p.snapshot_revision->'disponibilidades' then raise exception 'cuadra_entradas_desactualizadas:disponibilidad'; end if;

  v_resultado:=public.cp_guardar_borrador(p.empresa_id,p.local_id,p.fecha_inicio,p.fecha_fin,
    p.cuadrante_id,p.revision_cuadrante,p.asignaciones);
  select v.id into v_version_id from public.cp_versiones v
   where v.cuadrante_id=(v_resultado->>'cuadranteId')::uuid and v.numero=(v_resultado->>'revision')::integer;
  update public.cp_versiones set origen='generador',snapshot_revision=p.snapshot_revision where id=v_version_id;
  v_resultado:=v_resultado||jsonb_build_object('propuestaAceptada',true,'validoParaPublicar',false,'estado','borrador');
  update public.cp_propuestas set estado='aceptada',operation_id=p_operation_id,resultado_aceptacion=v_resultado,
    aceptado_at=now(),aceptado_por=(select auth.uid()) where id=p.id;
  return v_resultado;
end;
$function$;

create or replace function public.cp_leer_mi_cuadrante_publicado(
  p_fecha_inicio date,p_fecha_fin date,p_local_id text default null
) returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_empleado public.empleados%rowtype; v_resultado jsonb;
begin
  if (select auth.uid()) is null or not private.la_usuario_activo() then raise exception 'cuadra_sesion_no_autorizada'; end if;
  if p_fecha_inicio is null or p_fecha_fin is null or p_fecha_fin<p_fecha_inicio or p_fecha_fin-p_fecha_inicio>31 then
    raise exception 'cuadra_periodo_invalido';
  end if;
  select e.* into v_empleado from public.perfiles pf join public.empleados e on e.id=pf.empleado_id
   where pf.user_id=(select auth.uid()) and pf.activo=true and e.estado='activo';
  if not found then raise exception 'cuadra_trabajador_no_vinculado'; end if;

  select coalesce(jsonb_agg(x.asignacion order by x.fecha,x.local_id),'[]'::jsonb) into v_resultado
  from (
    select a.fecha,a.local_id,jsonb_build_object(
      'fecha',a.fecha,'localId',a.local_id,'localNombre',l.nombre,
      'versionPublicada',v.numero,'publicadoAt',q.publicado_at,'zonaHoraria',coalesce(cfg.zona_horaria,'Europe/Madrid'),
      'codigo',t.codigo,'nombre',t.nombre,
      'estadoVisible',case a.estado when 'asignado' then 'trabajo' when 'libre' then 'libre'
        when 'vacaciones' then 'vacaciones' when 'formacion' then 'formacion' else 'ausencia' end,
      'tramos',coalesce((select jsonb_agg(jsonb_build_object('inicio',s.inicio,'fin',s.fin) order by s.orden)
        from public.cp_asignacion_tramos s where s.asignacion_id=a.id),'[]'::jsonb)
    ) as asignacion
    from public.cp_cuadrantes q
    join public.cp_versiones v on v.id=q.version_publicada_id and v.cuadrante_id=q.id and v.estado='publicada'
    join public.cp_asignaciones a on a.version_id=v.id and a.empleado_id=v_empleado.id
    join public.locales l on l.id=q.local_id and l.empresa_id=q.empresa_id
    left join public.cp_config_local cfg on cfg.empresa_id=q.empresa_id and cfg.local_id=q.local_id
    left join public.cp_plantillas_turno t on t.id=a.plantilla_id
    where q.estado='publicado' and q.empresa_id=v_empleado.empresa_id and a.fecha between p_fecha_inicio and p_fecha_fin
      and (p_local_id is null or q.local_id=p_local_id)
      and exists(select 1 from public.membresias_usuario m where m.user_id=(select auth.uid()) and m.activo=true
        and m.empresa_id=q.empresa_id and (m.todos_locales or m.local_id=q.local_id))
      and (v_empleado.local_id=q.local_id or exists(select 1 from public.cp_empleado_local el
        where el.empresa_id=q.empresa_id and el.empleado_id=v_empleado.id and el.local_id=q.local_id
          and el.habilitado=true and el.vigente_desde<=a.fecha and (el.vigente_hasta is null or el.vigente_hasta>=a.fecha)))
  ) x;
  return jsonb_build_object('periodo',jsonb_build_object('inicio',p_fecha_inicio,'fin',p_fecha_fin),'asignaciones',v_resultado);
end;
$function$;

revoke all on function public.cp_guardar_propuesta(text,text,date,date,uuid,integer,jsonb,jsonb,text,text,jsonb) from public,anon;
revoke all on function public.cp_aceptar_propuesta(uuid,uuid) from public,anon;
revoke all on function public.cp_leer_mi_cuadrante_publicado(date,date,text) from public,anon;
grant execute on function public.cp_guardar_propuesta(text,text,date,date,uuid,integer,jsonb,jsonb,text,text,jsonb) to authenticated;
grant execute on function public.cp_aceptar_propuesta(uuid,uuid) to authenticated;
grant execute on function public.cp_leer_mi_cuadrante_publicado(date,date,text) to authenticated;

commit;

