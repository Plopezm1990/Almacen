-- Disponibilidad global por empleado: un cambio afecta a todos sus locales.
-- No se aplica automáticamente.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

create table if not exists public.cp_disponibilidad_revision (
  empresa_id text not null references public.empresas(id) on delete restrict,
  empleado_id text not null,
  revision bigint not null default 1 check (revision > 0),
  actualizado_at timestamptz not null default pg_catalog.now(),
  actualizado_por uuid,
  primary key (empresa_id,empleado_id),
  foreign key (empresa_id,empleado_id) references public.empleados(empresa_id,id) on delete restrict
);
alter table public.cp_disponibilidad_revision enable row level security;

create table if not exists public.cp_disponibilidad_historial (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  empleado_id text not null,
  revision bigint not null check (revision > 0),
  actor_id uuid not null,
  snapshot_anterior jsonb not null check (jsonb_typeof(snapshot_anterior)='array'),
  snapshot_nuevo jsonb not null check (jsonb_typeof(snapshot_nuevo)='array'),
  creado_at timestamptz not null default pg_catalog.now(),
  foreign key (empresa_id,empleado_id) references public.empleados(empresa_id,id) on delete restrict,
  unique (empresa_id,empleado_id,revision)
);
alter table public.cp_disponibilidad_historial enable row level security;
create index if not exists cp_disponibilidad_historial_empleado
  on public.cp_disponibilidad_historial(empresa_id,empleado_id,revision desc);

create or replace function public.cp_bloquear_adscripcion_disponibilidad()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cuadra:empleado:'||new.empresa_id||':'||new.empleado_id,0));
  return new;
end;
$function$;
revoke all on function public.cp_bloquear_adscripcion_disponibilidad() from public,anon,authenticated;
drop trigger if exists cp_empleado_local_disponibilidad_lock on public.cp_empleado_local;
-- INSERT has no prior tuple lock, so the trigger can safely serialize it.
-- UPDATE/DELETE writers must take this advisory lock before their statement;
-- a row trigger cannot guarantee that order and could deadlock with an RPC.
create trigger cp_empleado_local_disponibilidad_lock before insert
  on public.cp_empleado_local for each row execute function public.cp_bloquear_adscripcion_disponibilidad();

create or replace function public.cp_leer_disponibilidades_empleado(
  p_empresa_id text,p_local_id text,p_empleado_id text
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $function$
declare v_revision bigint := 0; v_reglas jsonb := '[]'::jsonb; v_fecha_local date;
begin
  if (select auth.uid()) is null or not private.pm11_puede_ver_personal(p_empresa_id,p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  select (pg_catalog.now() at time zone coalesce(c.zona_horaria,'Europe/Madrid'))::date into v_fecha_local
    from public.locales l left join public.cp_config_local c on c.empresa_id=l.empresa_id and c.local_id=l.id
   where l.empresa_id=p_empresa_id and l.id=p_local_id;
  if not exists (
    select 1 from public.empleados e where e.empresa_id=p_empresa_id and e.id=p_empleado_id and e.estado='activo'
      and (e.local_id=p_local_id or exists(select 1 from public.cp_empleado_local el
        where el.empresa_id=e.empresa_id and el.empleado_id=e.id and el.local_id=p_local_id and el.habilitado
          and el.vigente_desde<=v_fecha_local and (el.vigente_hasta is null or el.vigente_hasta>=v_fecha_local)))
  ) then raise exception 'cuadra_empleado_local_no_autorizado'; end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('cuadra:empleado:'||p_empresa_id||':'||p_empleado_id,0));
  select r.revision into v_revision from public.cp_disponibilidad_revision r
    where r.empresa_id=p_empresa_id and r.empleado_id=p_empleado_id;
  select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'tipo',d.tipo,'diaSemana',d.dia_semana,'fecha',d.fecha,
      'minutoInicio',d.minuto_inicio,'minutoFin',d.minuto_fin,'disponible',d.disponible,
      'vigenteDesde',d.vigente_desde,'vigenteHasta',d.vigente_hasta)
      order by d.fecha nulls first,d.dia_semana nulls first,d.minuto_inicio nulls first),'[]'::jsonb)
    into v_reglas from public.cp_disponibilidades d
   where d.empresa_id=p_empresa_id and d.empleado_id=p_empleado_id;
  return jsonb_build_object('revision',coalesce(v_revision,0),'reglas',v_reglas,
    'ambito','global','nota','Las reglas se aplican al trabajador en todos los locales donde esté asignado.');
end;
$function$;

create or replace function public.cp_guardar_disponibilidades_empleado(
  p_empresa_id text,p_local_id text,p_empleado_id text,p_revision_esperada bigint,p_reglas jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare v_revision bigint; v_nueva bigint; v_item jsonb; v_tipo text; v_fecha date; v_dia smallint;
        v_inicio smallint; v_fin smallint; v_disponible boolean; v_desde date; v_hasta date;
        v_actualizadas integer := 0; v_anterior jsonb := '[]'::jsonb; v_actor uuid; v_motivo text;
        v_normalizadas jsonb := '[]'::jsonb; v_fecha_local date;
begin
  v_actor := (select auth.uid());
  if v_actor is null or not private.pm11_puede_mutar_personal(p_empresa_id,p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_revision_esperada is null or p_revision_esperada<0 or p_reglas is null then
    raise exception 'cuadra_disponibilidad_invalida';
  end if;
  if jsonb_typeof(p_reglas)<>'array' then raise exception 'cuadra_disponibilidad_invalida'; end if;
  if jsonb_array_length(p_reglas)>100 then raise exception 'cuadra_disponibilidad_invalida'; end if;
  -- Serializa el alcance global antes de bloquear adscripciones: evita una
  -- adscripción nueva entre la comprobación de permisos y la escritura.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cuadra:empleado:'||p_empresa_id||':'||p_empleado_id,0));
  select (pg_catalog.now() at time zone coalesce(c.zona_horaria,'Europe/Madrid'))::date into v_fecha_local
    from public.locales l left join public.cp_config_local c on c.empresa_id=l.empresa_id and c.local_id=l.id
   where l.empresa_id=p_empresa_id and l.id=p_local_id;
  -- Congelar membresías y adscripciones durante la autorización y reemplazo.
  perform 1 from public.membresias_usuario m where m.user_id=v_actor and m.empresa_id=p_empresa_id order by m.local_id nulls first for share;
  perform 1 from public.empleados e where e.empresa_id=p_empresa_id and e.id=p_empleado_id for share;
  perform 1 from public.cp_empleado_local el where el.empresa_id=p_empresa_id and el.empleado_id=p_empleado_id order by el.local_id,el.vigente_desde for share;
  perform 1 from public.locales l where l.empresa_id=p_empresa_id and l.id in (
    select e.local_id from public.empleados e where e.empresa_id=p_empresa_id and e.id=p_empleado_id
    union select el.local_id from public.cp_empleado_local el where el.empresa_id=p_empresa_id and el.empleado_id=p_empleado_id and el.habilitado
  ) order by l.id for share;
  if not private.pm11_puede_mutar_personal(p_empresa_id,p_local_id) then raise exception 'cuadra_local_no_autorizado'; end if;
  -- La disponibilidad es global: el encargado debe poder gestionar todos los
  -- locales actuales o futuros del empleado para reemplazar el conjunto entero.
  if not exists(select 1 from public.empleados e where e.empresa_id=p_empresa_id and e.id=p_empleado_id and e.estado='activo'
      and (e.local_id=p_local_id or exists(select 1 from public.cp_empleado_local el where el.empresa_id=e.empresa_id
        and el.empleado_id=e.id and el.local_id=p_local_id and el.habilitado and el.vigente_desde<=v_fecha_local
        and (el.vigente_hasta is null or el.vigente_hasta>=v_fecha_local)))) then
    raise exception 'cuadra_empleado_local_no_autorizado';
  end if;
  if exists (
    select 1 from (
      select e.local_id as local_id from public.empleados e where e.empresa_id=p_empresa_id and e.id=p_empleado_id
      union
      select el.local_id from public.cp_empleado_local el
        left join public.cp_config_local c on c.empresa_id=el.empresa_id and c.local_id=el.local_id
       where el.empresa_id=p_empresa_id and el.empleado_id=p_empleado_id and el.habilitado
        and (el.vigente_hasta is null or el.vigente_hasta >= (pg_catalog.now() at time zone coalesce(c.zona_horaria,'Europe/Madrid'))::date)
    ) l where l.local_id is not null and not private.pm11_puede_mutar_personal(p_empresa_id,l.local_id)
  ) then raise exception 'cuadra_disponibilidad_alcance_global_no_autorizado'; end if;

  for v_item in select value from jsonb_array_elements(p_reglas) loop
    if jsonb_typeof(v_item)<>'object' then raise exception 'cuadra_disponibilidad_invalida'; end if;
    if exists(select 1 from jsonb_object_keys(v_item) as keys(key)
      where keys.key not in ('tipo','disponible','fecha','diaSemana','minutoInicio','minutoFin','vigenteDesde','vigenteHasta')) then
      raise exception 'cuadra_disponibilidad_invalida';
    end if;
    if coalesce(v_item->>'tipo','') not in ('obligatoria','preferencia') or coalesce(jsonb_typeof(v_item->'disponible'),'')<>'boolean' then
      raise exception 'cuadra_disponibilidad_invalida';
    end if;
    v_tipo := v_item->>'tipo';v_disponible := (v_item->>'disponible')::boolean;
    v_fecha := null; v_dia := null; v_inicio := null; v_fin := null; v_desde := null; v_hasta := null;
    if v_item ? 'fecha' and coalesce(jsonb_typeof(v_item->'fecha'),'null') not in ('string','null') then raise exception 'cuadra_disponibilidad_invalida'; end if;
    if nullif(v_item->>'fecha','') is not null then
      if (v_item->>'fecha') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'cuadra_disponibilidad_invalida'; end if;
      begin v_fecha := (v_item->>'fecha')::date; exception when others then raise exception 'cuadra_disponibilidad_invalida'; end;
    end if;
    if nullif(v_item->>'diaSemana','') is not null then
      if jsonb_typeof(v_item->'diaSemana')<>'number' or (v_item->>'diaSemana') !~ '^[1-7]$' then raise exception 'cuadra_disponibilidad_invalida'; end if;
      v_dia := (v_item->>'diaSemana')::smallint;
    end if;
    if (v_fecha is null)=(v_dia is null) then raise exception 'cuadra_disponibilidad_invalida'; end if;
    if nullif(v_item->>'minutoInicio','') is not null then
      if jsonb_typeof(v_item->'minutoInicio')<>'number' or (v_item->>'minutoInicio') !~ '^[0-9]{1,4}$' then raise exception 'cuadra_disponibilidad_invalida'; end if;
      v_inicio := (v_item->>'minutoInicio')::smallint;
      if v_inicio>1439 then raise exception 'cuadra_disponibilidad_invalida'; end if;
    end if;
    if nullif(v_item->>'minutoFin','') is not null then
      if jsonb_typeof(v_item->'minutoFin')<>'number' or (v_item->>'minutoFin') !~ '^[0-9]{1,4}$' then raise exception 'cuadra_disponibilidad_invalida'; end if;
      v_fin := (v_item->>'minutoFin')::smallint;
      if v_fin>2879 then raise exception 'cuadra_disponibilidad_invalida'; end if;
    end if;
    if (v_inicio is null)<>(v_fin is null) or (v_inicio is not null and v_fin<=v_inicio) then raise exception 'cuadra_disponibilidad_invalida'; end if;
    if nullif(v_item->>'vigenteDesde','') is not null then
      if jsonb_typeof(v_item->'vigenteDesde')<>'string' then raise exception 'cuadra_disponibilidad_invalida'; end if;
      if (v_item->>'vigenteDesde') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'cuadra_disponibilidad_invalida'; end if;
      begin v_desde := (v_item->>'vigenteDesde')::date; exception when others then raise exception 'cuadra_disponibilidad_invalida'; end;
    end if;
    if nullif(v_item->>'vigenteHasta','') is not null then
      if jsonb_typeof(v_item->'vigenteHasta')<>'string' then raise exception 'cuadra_disponibilidad_invalida'; end if;
      if (v_item->>'vigenteHasta') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'cuadra_disponibilidad_invalida'; end if;
      begin v_hasta := (v_item->>'vigenteHasta')::date; exception when others then raise exception 'cuadra_disponibilidad_invalida'; end;
    end if;
    if v_desde is not null and v_hasta is not null and v_hasta<v_desde then raise exception 'cuadra_disponibilidad_invalida'; end if;
    if v_fecha is not null and ((v_desde is not null and v_fecha<v_desde) or (v_hasta is not null and v_fecha>v_hasta)) then raise exception 'cuadra_disponibilidad_invalida'; end if;
    v_normalizadas := v_normalizadas || jsonb_build_array(jsonb_build_object('tipo',v_tipo,'disponible',v_disponible,
      'fecha',v_fecha,'diaSemana',v_dia,'minutoInicio',v_inicio,'minutoFin',v_fin,'vigenteDesde',v_desde,'vigenteHasta',v_hasta));
  end loop;
  if exists(select value from jsonb_array_elements(v_normalizadas) as n(value) group by value having count(*)>1) then
    raise exception 'cuadra_disponibilidad_duplicada';
  end if;

  -- El lock advisory serializa también la primera escritura cuando no hay fila.
  select r.revision into v_revision from public.cp_disponibilidad_revision r
    where r.empresa_id=p_empresa_id and r.empleado_id=p_empleado_id for update;
  if not found then
    if p_revision_esperada<>0 then raise exception 'cuadra_revision_desactualizada'; end if;
    insert into public.cp_disponibilidad_revision(empresa_id,empleado_id,revision,actualizado_por)
      values(p_empresa_id,p_empleado_id,1,v_actor);
    v_nueva := 1;
  else
    if v_revision<>p_revision_esperada then raise exception 'cuadra_revision_desactualizada'; end if;
    update public.cp_disponibilidad_revision set revision=revision+1,actualizado_at=pg_catalog.now(),actualizado_por=v_actor
      where empresa_id=p_empresa_id and empleado_id=p_empleado_id returning revision into v_nueva;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'tipo',d.tipo,'diaSemana',d.dia_semana,'fecha',d.fecha,
      'minutoInicio',d.minuto_inicio,'minutoFin',d.minuto_fin,'disponible',d.disponible,
      'vigenteDesde',d.vigente_desde,'vigenteHasta',d.vigente_hasta,'motivo',d.motivo,'creadoAt',d.creado_at)),'[]'::jsonb)
    into v_anterior from public.cp_disponibilidades d where d.empresa_id=p_empresa_id and d.empleado_id=p_empleado_id;
  insert into public.cp_disponibilidad_historial(empresa_id,empleado_id,revision,actor_id,snapshot_anterior,snapshot_nuevo)
    values(p_empresa_id,p_empleado_id,v_nueva,v_actor,v_anterior,v_normalizadas);
  delete from public.cp_disponibilidades d where d.empresa_id=p_empresa_id and d.empleado_id=p_empleado_id;
  for v_item in select value from jsonb_array_elements(v_normalizadas) loop
    v_tipo := v_item->>'tipo';v_disponible := (v_item->>'disponible')::boolean;
    v_fecha := nullif(v_item->>'fecha','')::date;v_dia := nullif(v_item->>'diaSemana','')::smallint;
    v_inicio := nullif(v_item->>'minutoInicio','')::smallint;v_fin := nullif(v_item->>'minutoFin','')::smallint;
    v_desde := nullif(v_item->>'vigenteDesde','')::date;v_hasta := nullif(v_item->>'vigenteHasta','')::date;
    select old.value->>'motivo' into v_motivo from jsonb_array_elements(v_anterior) as old(value)
     where (old.value-'id'-'motivo'-'creadoAt')=jsonb_build_object('tipo',v_tipo,'disponible',v_disponible,
       'fecha',v_fecha,'diaSemana',v_dia,'minutoInicio',v_inicio,'minutoFin',v_fin,'vigenteDesde',v_desde,'vigenteHasta',v_hasta)
     order by old.value->>'creadoAt' desc limit 1;
    insert into public.cp_disponibilidades(empresa_id,empleado_id,tipo,fecha,dia_semana,minuto_inicio,minuto_fin,disponible,motivo,vigente_desde,vigente_hasta)
      values(p_empresa_id,p_empleado_id,v_tipo,v_fecha,v_dia,v_inicio,v_fin,v_disponible,v_motivo,v_desde,v_hasta);
    v_actualizadas := v_actualizadas+1;
  end loop;
  return jsonb_build_object('revision',v_nueva,'cantidadReglas',v_actualizadas,'ambito','global');
end;
$function$;

revoke all on function public.cp_leer_disponibilidades_empleado(text,text,text) from public,anon;
revoke all on function public.cp_guardar_disponibilidades_empleado(text,text,text,bigint,jsonb) from public,anon;
grant execute on function public.cp_leer_disponibilidades_empleado(text,text,text) to authenticated;
grant execute on function public.cp_guardar_disponibilidades_empleado(text,text,text,bigint,jsonb) to authenticated;
commit;

