-- Contratos de planificación globales por persona, con revisión e historial.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

create table if not exists public.cp_contrato_historial (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  empleado_id text not null,
  contrato_id uuid not null references public.cp_contratos(id) on delete restrict,
  revision bigint not null check (revision > 0),
  actor_id uuid not null,
  snapshot_anterior jsonb,
  snapshot_nuevo jsonb not null check (jsonb_typeof(snapshot_nuevo)='object'),
  creado_at timestamptz not null default pg_catalog.now(),
  foreign key (empresa_id,empleado_id) references public.empleados(empresa_id,id) on delete restrict,
  unique (empresa_id,contrato_id,revision)
);
alter table public.cp_contrato_historial enable row level security;

create or replace function public.cp_leer_contratos_empleado(
  p_empresa_id text,p_local_id text,p_empleado_id text
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $function$
declare v_actor uuid := (select auth.uid()); v_hoy date; v_contratos jsonb; v_revisiones jsonb; v_conflictos jsonb; v_puede_editar boolean;
begin
  if v_actor is null or not private.pm11_puede_ver_personal(p_empresa_id,p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_empresa_id is null or p_local_id is null or p_empleado_id is null then raise exception 'cuadra_empleado_local_no_autorizado'; end if;
  select (pg_catalog.now() at time zone coalesce(c.zona_horaria,'Europe/Madrid'))::date into v_hoy
    from public.locales l left join public.cp_config_local c on c.empresa_id=l.empresa_id and c.local_id=l.id
   where l.empresa_id=p_empresa_id and l.id=p_local_id;
  if not exists(select 1 from public.empleados e where e.empresa_id=p_empresa_id and e.id=p_empleado_id and e.estado='activo'
    and (e.local_id=p_local_id or exists(select 1 from public.cp_empleado_local el where el.empresa_id=e.empresa_id
      and el.empleado_id=e.id and el.local_id=p_local_id and el.habilitado and el.vigente_desde<=v_hoy
      and (el.vigente_hasta is null or el.vigente_hasta>=v_hoy)))) then
    raise exception 'cuadra_empleado_local_no_autorizado';
  end if;
  v_puede_editar := not exists(select 1 from (
      select e.local_id from public.empleados e where e.empresa_id=p_empresa_id and e.id=p_empleado_id
      union select el.local_id from public.cp_empleado_local el
        left join public.cp_config_local c on c.empresa_id=el.empresa_id and c.local_id=el.local_id
       where el.empresa_id=p_empresa_id and el.empleado_id=p_empleado_id and el.habilitado
         and (el.vigente_hasta is null or el.vigente_hasta >= (pg_catalog.now() at time zone coalesce(c.zona_horaria,'Europe/Madrid'))::date)
    ) l where l.local_id is not null and not private.pm11_puede_mutar_personal(p_empresa_id,l.local_id));
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'vigenteDesde',c.vigente_desde,'vigenteHasta',c.vigente_hasta,
      'tipoContrato',c.tipo_contrato,'modalidadJornada',c.modalidad_jornada,
      'minutosSemanalesObjetivo',c.minutos_semanales_objetivo,'minutosAnualesObjetivo',c.minutos_anuales_objetivo,
      'reglasComputo',c.reglas_computo,'fuenteContractual',case when v_puede_editar then c.fuente_contractual else null end,
      'revision',c.revision,'situacion',case when c.vigente_desde>v_hoy then 'futuro'
        when c.vigente_hasta is not null and c.vigente_hasta<v_hoy then 'anterior' else 'vigente' end)
      order by c.vigente_desde,c.id),'[]'::jsonb),
    coalesce(jsonb_object_agg(c.id::text,c.revision),'{}'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object('contratoA',a.id,'contratoB',b.id,'codigo','vigencia_solapada') order by a.id,b.id)
       from public.cp_contratos a join public.cp_contratos b on b.empresa_id=a.empresa_id and b.empleado_id=a.empleado_id and b.id>a.id
        and (a.vigente_hasta is null or b.vigente_desde<=a.vigente_hasta)
        and (b.vigente_hasta is null or a.vigente_desde<=b.vigente_hasta)
      where a.empresa_id=p_empresa_id and a.empleado_id=p_empleado_id),'[]'::jsonb)
    into v_contratos,v_revisiones,v_conflictos
    from public.cp_contratos c where c.empresa_id=p_empresa_id and c.empleado_id=p_empleado_id;
  return jsonb_build_object('contratos',v_contratos,'revisiones',v_revisiones,'conflictos',v_conflictos,
    'puedeEditar',coalesce(v_puede_editar,false),'empleadoId',p_empleado_id,'fechaReferencia',v_hoy,'ambito','global');
end;
$function$;

create or replace function public.cp_guardar_contrato_empleado(
  p_empresa_id text,
  p_local_id text,
  p_empleado_id text,
  p_contrato_id uuid,
  p_revision_esperada bigint,
  p_contrato jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_desde date; v_hasta date;
  v_tipo text; v_modalidad text;
  v_semanal integer; v_anual integer;
  v_reglas jsonb; v_fuente text;
  v_anterior jsonb; v_nuevo jsonb; v_id uuid; v_revision bigint;
  v_fecha_local date;
begin
  if v_actor is null or not private.pm11_puede_mutar_personal(p_empresa_id,p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_empresa_id is null or p_local_id is null or p_empleado_id is null or p_contrato is null
     or jsonb_typeof(p_contrato)<>'object' then raise exception 'cuadra_contrato_invalido'; end if;
  if p_revision_esperada is null or p_revision_esperada<0 then raise exception 'cuadra_revision_invalida'; end if;
  -- Se comparte el mismo cerrojo que las altas/cambios de adscripción y
  -- disponibilidad global. Se toma antes de bloquear filas relacionadas.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cuadra:empleado:'||p_empresa_id||':'||p_empleado_id,0));
  if exists(select 1 from jsonb_object_keys(p_contrato) as k(key)
    where k.key not in ('vigenteDesde','vigenteHasta','tipoContrato','modalidadJornada',
      'minutosSemanalesObjetivo','minutosAnualesObjetivo','reglasComputo','fuenteContractual')) then
    raise exception 'cuadra_contrato_invalido';
  end if;
  select (pg_catalog.now() at time zone coalesce(c.zona_horaria,'Europe/Madrid'))::date into v_fecha_local
    from public.locales l left join public.cp_config_local c on c.empresa_id=l.empresa_id and c.local_id=l.id
   where l.empresa_id=p_empresa_id and l.id=p_local_id;
  if not exists(select 1 from public.empleados e where e.empresa_id=p_empresa_id and e.id=p_empleado_id and e.estado='activo'
    and (e.local_id=p_local_id or exists(select 1 from public.cp_empleado_local el where el.empresa_id=e.empresa_id
      and el.empleado_id=e.id and el.local_id=p_local_id and el.habilitado and el.vigente_desde<=v_fecha_local
      and (el.vigente_hasta is null or el.vigente_hasta>=v_fecha_local)))) then
    raise exception 'cuadra_empleado_local_no_autorizado';
  end if;

  perform 1 from public.membresias_usuario m where m.user_id=v_actor and m.empresa_id=p_empresa_id
    order by m.local_id nulls first for share;
  perform 1 from public.empleados e where e.empresa_id=p_empresa_id and e.id=p_empleado_id for share;
  perform 1 from public.cp_empleado_local el where el.empresa_id=p_empresa_id and el.empleado_id=p_empleado_id
    order by el.local_id,el.vigente_desde for share;
  if not exists(select 1 from public.empleados e where e.empresa_id=p_empresa_id and e.id=p_empleado_id and e.estado='activo'
    and (e.local_id=p_local_id or exists(select 1 from public.cp_empleado_local el where el.empresa_id=e.empresa_id
      and el.empleado_id=e.id and el.local_id=p_local_id and el.habilitado and el.vigente_desde<=v_fecha_local
      and (el.vigente_hasta is null or el.vigente_hasta>=v_fecha_local)))) then
    raise exception 'cuadra_empleado_local_no_autorizado';
  end if;
  if exists(
    select 1 from (
      select e.local_id from public.empleados e where e.empresa_id=p_empresa_id and e.id=p_empleado_id
      union select el.local_id from public.cp_empleado_local el
        left join public.cp_config_local c on c.empresa_id=el.empresa_id and c.local_id=el.local_id
       where el.empresa_id=p_empresa_id and el.empleado_id=p_empleado_id and el.habilitado
        and (el.vigente_hasta is null or el.vigente_hasta >= (pg_catalog.now() at time zone coalesce(c.zona_horaria,'Europe/Madrid'))::date)
    ) l where l.local_id is not null and not private.pm11_puede_mutar_personal(p_empresa_id,l.local_id)
  ) then raise exception 'cuadra_contrato_alcance_global_no_autorizado'; end if;

  if coalesce(jsonb_typeof(p_contrato->'vigenteDesde'),'')<>'string'
     or (p_contrato->>'vigenteDesde') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'cuadra_contrato_invalido'; end if;
  begin v_desde := (p_contrato->>'vigenteDesde')::date;
  exception when others then raise exception 'cuadra_contrato_invalido'; end;
  if nullif(p_contrato->>'vigenteHasta','') is not null then
    if jsonb_typeof(p_contrato->'vigenteHasta')<>'string' or (p_contrato->>'vigenteHasta') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'cuadra_contrato_invalido'; end if;
    begin v_hasta := (p_contrato->>'vigenteHasta')::date;
    exception when others then raise exception 'cuadra_contrato_invalido'; end;
  end if;
  if v_hasta is not null and v_hasta<v_desde then raise exception 'cuadra_contrato_invalido'; end if;
  v_tipo := nullif(pg_catalog.btrim(p_contrato->>'tipoContrato'),'');
  v_modalidad := p_contrato->>'modalidadJornada';
  if v_tipo is null or pg_catalog.length(v_tipo)>80 or v_modalidad is null
     or v_modalidad not in ('completa','parcial','otra') then
    raise exception 'cuadra_contrato_invalido'; end if;
  if coalesce(jsonb_typeof(p_contrato->'minutosSemanalesObjetivo'),'')<>'number'
     or (p_contrato->>'minutosSemanalesObjetivo') !~ '^\d+$' then raise exception 'cuadra_contrato_invalido'; end if;
  if (p_contrato->>'minutosSemanalesObjetivo')::numeric>10080 then raise exception 'cuadra_contrato_invalido'; end if;
  v_semanal := (p_contrato->>'minutosSemanalesObjetivo')::integer;
  if v_semanal<0 or v_semanal>10080 then raise exception 'cuadra_contrato_invalido'; end if;
  v_anual := null;
  if nullif(p_contrato->>'minutosAnualesObjetivo','') is not null then
    if coalesce(jsonb_typeof(p_contrato->'minutosAnualesObjetivo'),'')<>'number'
       or (p_contrato->>'minutosAnualesObjetivo') !~ '^\d+$' then raise exception 'cuadra_contrato_invalido'; end if;
    if (p_contrato->>'minutosAnualesObjetivo')::numeric>524160 then raise exception 'cuadra_contrato_invalido'; end if;
    v_anual := (p_contrato->>'minutosAnualesObjetivo')::integer;
    if v_anual<0 or v_anual>524160 then raise exception 'cuadra_contrato_invalido'; end if;
  end if;
  v_reglas := coalesce(p_contrato->'reglasComputo','{}'::jsonb);
  if jsonb_typeof(v_reglas)<>'object' then raise exception 'cuadra_contrato_invalido'; end if;
  v_fuente := nullif(pg_catalog.btrim(p_contrato->>'fuenteContractual'),'');
  if v_fuente is not null and pg_catalog.length(v_fuente)>500 then raise exception 'cuadra_contrato_invalido'; end if;

  if p_contrato_id is not null then
    select pg_catalog.to_jsonb(c) into v_anterior from public.cp_contratos c
      where c.id=p_contrato_id and c.empresa_id=p_empresa_id and c.empleado_id=p_empleado_id for update;
    if not found or p_revision_esperada=0 or (v_anterior->>'revision')::bigint<>p_revision_esperada then
      raise exception 'cuadra_revision_desactualizada'; end if;
  elsif p_revision_esperada<>0 then
    raise exception 'cuadra_revision_desactualizada';
  end if;
  if exists(select 1 from public.cp_contratos c where c.empresa_id=p_empresa_id and c.empleado_id=p_empleado_id
    and c.id is distinct from p_contrato_id
    and (c.vigente_hasta is null or c.vigente_hasta>=v_desde)
    and (v_hasta is null or c.vigente_desde<=v_hasta)) then raise exception 'cuadra_contrato_vigencia_solapada'; end if;

  if p_contrato_id is null then
    insert into public.cp_contratos(empresa_id,empleado_id,vigente_desde,vigente_hasta,tipo_contrato,
      modalidad_jornada,minutos_semanales_objetivo,minutos_anuales_objetivo,reglas_computo,fuente_contractual)
    values(p_empresa_id,p_empleado_id,v_desde,v_hasta,v_tipo,v_modalidad,v_semanal,v_anual,v_reglas,v_fuente)
    returning id,revision into v_id,v_revision;
  else
    update public.cp_contratos set vigente_desde=v_desde,vigente_hasta=v_hasta,tipo_contrato=v_tipo,
      modalidad_jornada=v_modalidad,minutos_semanales_objetivo=v_semanal,minutos_anuales_objetivo=v_anual,
      reglas_computo=v_reglas,fuente_contractual=v_fuente,revision=revision+1
     where id=p_contrato_id returning id,revision into v_id,v_revision;
  end if;
  select pg_catalog.to_jsonb(c) into v_nuevo from public.cp_contratos c where c.id=v_id;
  insert into public.cp_contrato_historial(empresa_id,empleado_id,contrato_id,revision,actor_id,snapshot_anterior,snapshot_nuevo)
    values(p_empresa_id,p_empleado_id,v_id,v_revision,v_actor,v_anterior,v_nuevo);
  return jsonb_build_object('id',v_id,'revision',v_revision,'contrato',v_nuevo,'ambito','global');
end;
$function$;

revoke all on function public.cp_guardar_contrato_empleado(text,text,text,uuid,bigint,jsonb) from public,anon;
grant execute on function public.cp_guardar_contrato_empleado(text,text,text,uuid,bigint,jsonb) to authenticated;
revoke all on function public.cp_leer_contratos_empleado(text,text,text) from public,anon;
grant execute on function public.cp_leer_contratos_empleado(text,text,text) to authenticated;
commit;

