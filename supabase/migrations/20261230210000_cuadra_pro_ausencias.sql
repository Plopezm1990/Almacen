-- CUADRA PRO · Fase 3: ausencias y vacaciones.
--
-- Personal sigue siendo la fuente de las ausencias (empleados.datos->ausencias,
-- registradas con pm13_registrar_ausencia). CUADRA PRO:
--   * las lee en el equipo y en el validador (turno en ausencia, sin registrar,
--     tipo distinto, ausencia registrada, datos ilegibles, cómputo pendiente);
--   * recoge solicitudes de la propia persona y, al aprobarlas, las registra
--     con la función de Personal, con sus permisos y su auditoría.
-- El tipo («Baja médica» es un dato de salud) solo se muestra a quien puede ver
-- el personal del local de origen de la persona.
--
-- No cambia borradores ni publica nada. No activa reglas legales ni de convenio:
-- una semana con ausencias no se compara con el contrato (cómputo pendiente).
-- Datos de prueba: tests/cuadra-pro-db/ausencias-fase3.sql (nunca QA ni producción).

do $preflight$
begin
  if to_regprocedure('public.pm13_registrar_ausencia(text,text,text,text,text,date,date,text)') is null then
    raise exception 'cuadra_fase3_requiere_ausencias_personal';
  end if;
  if to_regprocedure('private.cp_validar_version(uuid)') is null
     or to_regprocedure('public.cp_leer_equipo_planificacion(text,text,date,date)') is null then
    raise exception 'cuadra_fase3_requiere_validador_fase2';
  end if;
end
$preflight$;

------------------------------------------------------------------ tablas de solicitudes
create table if not exists public.cp_solicitudes_ausencia (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  empleado_id text not null,
  tipo text not null check (tipo in ('Vacaciones','Otro')),
  fecha_inicio date not null,
  fecha_fin date not null,
  nota text check (nota is null or char_length(nota) <= 300),
  estado text not null default 'pendiente' check (estado in ('pendiente','aprobada','rechazada','retirada')),
  motivo_respuesta text check (motivo_respuesta is null or char_length(motivo_respuesta) <= 300),
  ausencia_id text,
  operation_id uuid not null,
  revision bigint not null default 1 check (revision >= 1),
  creada_por uuid not null,
  creada_at timestamptz not null default now(),
  resuelta_por uuid,
  resuelta_at timestamptz,
  check (fecha_fin >= fecha_inicio and fecha_fin - fecha_inicio <= 60),
  check ((estado = 'aprobada') = (ausencia_id is not null)),
  check (estado <> 'rechazada' or motivo_respuesta is not null),
  check ((estado = 'pendiente') = (resuelta_at is null)),
  unique (empresa_id, empleado_id, operation_id),
  foreign key (empresa_id, empleado_id) references public.empleados(empresa_id, id) on delete restrict
);
create index if not exists cp_solicitudes_ausencia_empleado_fechas
  on public.cp_solicitudes_ausencia (empresa_id, empleado_id, fecha_inicio, fecha_fin);
create index if not exists cp_solicitudes_ausencia_pendientes
  on public.cp_solicitudes_ausencia (empresa_id, fecha_inicio) where estado = 'pendiente';

create table if not exists public.cp_solicitud_ausencia_eventos (
  id bigint generated always as identity primary key,
  solicitud_id uuid not null references public.cp_solicitudes_ausencia(id) on delete restrict,
  evento text not null check (evento in ('creada','retirada','aprobada','rechazada')),
  actor uuid not null,
  revision bigint not null,
  detalle jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);
create index if not exists cp_solicitud_ausencia_eventos_solicitud
  on public.cp_solicitud_ausencia_eventos (solicitud_id, id);

alter table public.cp_solicitudes_ausencia enable row level security;
alter table public.cp_solicitud_ausencia_eventos enable row level security;
revoke all on table public.cp_solicitudes_ausencia from public, anon, authenticated;
revoke all on table public.cp_solicitud_ausencia_eventos from public, anon, authenticated;

------------------------------------------------------------------ lectura de Personal
create or replace function private.cp_fecha_segura(p_texto text)
returns date
language plpgsql
immutable
set search_path = ''
as $function$
begin
  if p_texto is null or p_texto !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  return p_texto::date;
exception when others then
  return null;
end;
$function$;

-- Verdadero si Personal puede leerse: sin ausencias, o un array cuyas ausencias
-- activas tienen fechas válidas y ordenadas.
create or replace function private.cp_ausencias_legibles(p_datos jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $function$
  select case
    when p_datos is null or p_datos->'ausencias' is null or jsonb_typeof(p_datos->'ausencias') = 'null' then true
    when jsonb_typeof(p_datos->'ausencias') <> 'array' then false
    else not exists (
      select 1 from jsonb_array_elements(p_datos->'ausencias') a
       where jsonb_typeof(a) <> 'object'
          or (coalesce(upper(a->>'estado'),'ACTIVA') <> 'ANULADA' and nullif(a->>'anuladaAt','') is null
              and (private.cp_fecha_segura(a->>'fechaInicio') is null or private.cp_fecha_segura(a->>'fechaFin') is null
                   or private.cp_fecha_segura(a->>'fechaFin') < private.cp_fecha_segura(a->>'fechaInicio'))))
  end
$function$;

-- Ausencias activas de Personal que tocan el periodo. tipo_visible dice si quien
-- llama puede ver el personal del local de origen; si no, el tipo no se usa.
create or replace function private.cp_ausencias_personal(
  p_empresa_id text, p_empleados text[], p_fecha_inicio date, p_fecha_fin date
)
returns table (empleado_id text, local_origen text, ausencia_id text, tipo text, estado_celda text,
               fecha_inicio date, fecha_fin date, tipo_visible boolean)
language sql
stable
security definer
set search_path = ''
as $function$
  select e.id, e.local_id, a->>'id', coalesce(a->>'tipo',''),
         case a->>'tipo' when 'Vacaciones' then 'vacaciones' when 'Baja médica' then 'baja' else 'ausencia' end,
         private.cp_fecha_segura(a->>'fechaInicio'), private.cp_fecha_segura(a->>'fechaFin'),
         private.pm11_puede_ver_personal(e.empresa_id, e.local_id)
    from public.empleados e
    cross join lateral jsonb_array_elements(case when jsonb_typeof(e.datos->'ausencias') = 'array'
                                                 then e.datos->'ausencias' else '[]'::jsonb end) a
   where e.empresa_id = p_empresa_id and e.id = any(p_empleados)
     and jsonb_typeof(a) = 'object'
     and coalesce(upper(a->>'estado'),'ACTIVA') <> 'ANULADA' and nullif(a->>'anuladaAt','') is null
     and private.cp_fecha_segura(a->>'fechaInicio') <= p_fecha_fin
     and private.cp_fecha_segura(a->>'fechaFin') >= p_fecha_inicio
     and private.cp_fecha_segura(a->>'fechaFin') >= private.cp_fecha_segura(a->>'fechaInicio')
$function$;

------------------------------------------------------------------ validador con ausencias
-- El validador de la fase 2 pasa a llamarse cp_validar_version_base y se envuelve.
do $renombrar$
begin
  if to_regprocedure('private.cp_validar_version_base(uuid)') is null then
    alter function private.cp_validar_version(uuid) rename to cp_validar_version_base;
  end if;
end
$renombrar$;
revoke all on function private.cp_validar_version_base(uuid) from public, anon, authenticated;

create or replace function private.cp_validar_version(p_version_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_base jsonb; v_cuadrante public.cp_cuadrantes%rowtype;
        v_empresa text; v_local text; v_ini date; v_fin date;
        v_equipo text[];
        v_avisos jsonb; v_conflictos jsonb; v_horas jsonb; v_pendientes jsonb;
        v_semanas jsonb; v_ilegibles boolean;
        v_rojos integer; v_naranjas integer; v_azules integer;
begin
  v_base := private.cp_validar_version_base(p_version_id);
  select q.* into v_cuadrante from public.cp_versiones v join public.cp_cuadrantes q on q.id=v.cuadrante_id
   where v.id=p_version_id;
  v_empresa := v_cuadrante.empresa_id; v_local := v_cuadrante.local_id;
  v_ini := v_cuadrante.fecha_inicio; v_fin := v_cuadrante.fecha_fin;

  select coalesce(array_agg(distinct x.id), '{}'::text[]) into v_equipo from (
    select e.id from public.empleados e
     where e.empresa_id=v_empresa and e.estado='activo'
       and (e.local_id=v_local or exists (
         select 1 from public.cp_empleado_local el
          where el.empresa_id=v_empresa and el.empleado_id=e.id and el.local_id=v_local and el.habilitado=true
            and el.vigente_desde<=v_fin and (el.vigente_hasta is null or el.vigente_hasta>=v_ini)))
    union
    select a.empleado_id from public.cp_asignaciones a where a.version_id=p_version_id
  ) x;

  with aus as (
    select * from private.cp_ausencias_personal(v_empresa, v_equipo, v_ini, v_fin)
  ), dias as (
    select a.*, g.d::date as dia
      from aus a cross join lateral generate_series(greatest(a.fecha_inicio,v_ini)::timestamp,
                                                    least(a.fecha_fin,v_fin)::timestamp, interval '1 day') g(d)
  ), celdas as (
    select a.empleado_id, a.fecha, a.estado from public.cp_asignaciones a where a.version_id=p_version_id
  ), sol as (
    select s.* from public.cp_solicitudes_ausencia s
     where s.empresa_id=v_empresa and s.empleado_id=any(v_equipo) and s.estado='pendiente'
       and s.fecha_inicio<=v_fin and s.fecha_fin>=v_ini
  ), avisos as (
    -- Turno o formación en un día de ausencia registrada (rojo, uno por día).
    select distinct on (c.empleado_id, c.fecha)
           jsonb_build_object('codigo','turno_en_ausencia','severidad','rojo','empleadoId',c.empleado_id,'fecha',c.fecha,
             'ausenciaId',d.ausencia_id,
             'texto','La persona tiene una ausencia registrada en Personal este día y el cuadrante le pone trabajo.') as aviso,
           c.empleado_id, c.fecha, 1 as orden
      from celdas c join dias d on d.empleado_id=c.empleado_id and d.dia=c.fecha
     where c.estado in ('asignado','formacion')
    union all
    -- El cuadrante marca otro tipo de ausencia (solo si quien llama puede verlo).
    select jsonb_build_object('codigo','ausencia_tipo_distinto','severidad','naranja','empleadoId',c.empleado_id,
             'fecha',min(c.fecha),'fechaFin',max(c.fecha),'ausenciaId',d.ausencia_id,
             'texto','El cuadrante marca un tipo de ausencia distinto del registrado en Personal.'),
           c.empleado_id, min(c.fecha), 2
      from celdas c join dias d on d.empleado_id=c.empleado_id and d.dia=c.fecha
     where c.estado in ('vacaciones','baja','ausencia') and d.tipo_visible and c.estado<>d.estado_celda
     group by c.empleado_id, d.ausencia_id
    union all
    -- Ausencia en el cuadrante que Personal no tiene ni está pedida (naranja, una por persona).
    select jsonb_build_object('codigo','ausencia_sin_registrar','severidad','naranja','empleadoId',c.empleado_id,
             'fecha',min(c.fecha),'fechaFin',max(c.fecha),'dias',count(*),
             'texto','El cuadrante marca una ausencia que no está registrada en Personal. Regístrala en Personal o corrige el cuadrante.'),
           c.empleado_id, min(c.fecha), 3
      from celdas c
     where c.estado in ('vacaciones','baja','ausencia')
       and not exists (select 1 from dias d where d.empleado_id=c.empleado_id and d.dia=c.fecha)
       and not exists (select 1 from sol s where s.empleado_id=c.empleado_id and c.fecha between s.fecha_inicio and s.fecha_fin)
     group by c.empleado_id
    union all
    -- Solicitud sin responder que coincide con trabajo o con una ausencia del cuadrante.
    select jsonb_build_object('codigo','solicitud_pendiente','severidad','naranja','empleadoId',s.empleado_id,
             'fecha',min(c.fecha),'fechaFin',max(c.fecha),'solicitudId',s.id,
             'texto','Hay una solicitud de ausencia sin responder para estos días.'),
           s.empleado_id, min(c.fecha), 4
      from sol s join celdas c on c.empleado_id=s.empleado_id and c.fecha between s.fecha_inicio and s.fecha_fin
     where c.estado in ('asignado','formacion','vacaciones','ausencia')
     group by s.empleado_id, s.id
    union all
    -- Ausencia registrada en días que el cuadrante deja vacíos o libres (azul, una por ausencia).
    select jsonb_build_object('codigo','ausencia_registrada','severidad','azul','empleadoId',d.empleado_id,
             'fecha',min(d.dia),'fechaFin',max(d.dia),'ausenciaId',d.ausencia_id,
             'estadoCelda',case when bool_and(d.tipo_visible) then min(d.estado_celda) else 'ausencia' end,
             'texto','Personal tiene una ausencia registrada en estos días.'),
           d.empleado_id, min(d.dia), 5
      from dias d
     where not exists (select 1 from celdas c where c.empleado_id=d.empleado_id and c.fecha=d.dia and c.estado<>'libre')
     group by d.empleado_id, d.ausencia_id
    union all
    select jsonb_build_object('codigo','ausencias_personal_ilegibles','severidad','naranja','empleadoId',e.id,
             'texto','Las ausencias de esta persona en Personal no se pueden leer. Revísalas en Personal.'),
           e.id, null::date, 6
      from public.empleados e
     where e.empresa_id=v_empresa and e.id=any(v_equipo) and not private.cp_ausencias_legibles(e.datos)
  )
  select coalesce(jsonb_agg(a.aviso order by a.empleado_id, a.fecha nulls first, a.orden), '[]'::jsonb),
         coalesce(bool_or(a.orden=6), false)
    into v_avisos, v_ilegibles
    from avisos a;

  -- Semanas con ausencia registrada: el cómputo frente al contrato queda pendiente.
  select coalesce(jsonb_agg(distinct jsonb_build_object('empleadoId',h->>'empleadoId','semanaInicio',h->>'semanaInicio')),'[]'::jsonb)
    into v_semanas
    from jsonb_array_elements(coalesce(v_base->'horas','[]'::jsonb)) h
   where h->>'estado' in ('supera','por_debajo','correcto')
     and exists (select 1 from private.cp_ausencias_personal(v_empresa, array[h->>'empleadoId'],
                                 (h->>'semanaInicio')::date, (h->>'semanaFin')::date));

  select coalesce(jsonb_agg(case when v_semanas @> jsonb_build_array(jsonb_build_object(
                    'empleadoId',h->>'empleadoId','semanaInicio',h->>'semanaInicio'))
                  then h || jsonb_build_object('estado','pendiente_ausencias','diferenciaMinutos',null)
                  else h end order by ord), '[]'::jsonb)
    into v_horas
    from jsonb_array_elements(coalesce(v_base->'horas','[]'::jsonb)) with ordinality x(h, ord);

  select coalesce(jsonb_agg(c order by ord), '[]'::jsonb) into v_conflictos
    from jsonb_array_elements(coalesce(v_base->'conflictos','[]'::jsonb)) with ordinality x(c, ord)
   where not (c->>'codigo' in ('jornada_contrato_superada','jornada_contrato_por_debajo')
              and v_semanas @> jsonb_build_array(jsonb_build_object('empleadoId',c->>'empleadoId','semanaInicio',c->>'semanaInicio')));
  select v_conflictos || coalesce(jsonb_agg(jsonb_build_object(
           'codigo','computo_ausencias_pendiente','severidad','azul','empleadoId',s->>'empleadoId',
           'fecha',s->>'semanaInicio','semanaInicio',s->>'semanaInicio',
           'texto','La semana tiene ausencias registradas en Personal; su cómputo frente al contrato queda pendiente.')
           order by s->>'semanaInicio', s->>'empleadoId'), '[]'::jsonb)
    into v_conflictos from jsonb_array_elements(v_semanas) s;
  v_conflictos := v_conflictos || v_avisos;

  v_pendientes := coalesce(v_base->'pendientes','[]'::jsonb)
    || case when v_ilegibles then jsonb_build_array('ausencias de Personal') else '[]'::jsonb end;
  select count(*) filter (where c->>'severidad'='rojo'), count(*) filter (where c->>'severidad'='naranja'),
         count(*) filter (where c->>'severidad'='azul')
    into v_rojos, v_naranjas, v_azules from jsonb_array_elements(v_conflictos) c;

  return v_base || jsonb_build_object(
    'estado',case when v_rojos>0 then 'con_errores' when jsonb_array_length(v_pendientes)>0 then 'pendiente' else 'valido' end,
    'validoParaPublicar',v_rojos=0 and jsonb_array_length(v_pendientes)=0,
    'conflictos',v_conflictos,
    'resumen',jsonb_build_object('rojo',v_rojos,'naranja',v_naranjas,'azul',v_azules),
    'horas',v_horas,
    'ausenciasPersonal',case when v_ilegibles then 'con_datos_ilegibles' else 'leidas' end,
    'pendientes',v_pendientes);
end;
$function$;
revoke all on function private.cp_validar_version(uuid) from public, anon, authenticated;

------------------------------------------------------------------ equipo con ausencias
-- La lectura de la fase 2 pasa a private.cp_leer_equipo_planificacion_base y se envuelve.
do $mover$
begin
  if to_regprocedure('private.cp_leer_equipo_planificacion_base(text,text,date,date)') is null then
    alter function public.cp_leer_equipo_planificacion(text,text,date,date) set schema private;
    alter function private.cp_leer_equipo_planificacion(text,text,date,date) rename to cp_leer_equipo_planificacion_base;
  end if;
end
$mover$;
revoke all on function private.cp_leer_equipo_planificacion_base(text,text,date,date) from public, anon, authenticated;

create or replace function public.cp_leer_equipo_planificacion(
  p_empresa_id text, p_local_id text, p_fecha_inicio date, p_fecha_fin date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_base jsonb; v_ids text[]; v_empleados jsonb;
begin
  v_base := private.cp_leer_equipo_planificacion_base(p_empresa_id, p_local_id, p_fecha_inicio, p_fecha_fin);
  select coalesce(array_agg(x->>'id'), '{}'::text[]) into v_ids from jsonb_array_elements(v_base->'empleados') x;

  select coalesce(jsonb_agg(p || jsonb_build_object(
           'ausenciasLegibles', private.cp_ausencias_legibles(e.datos),
           'ausencias', coalesce((
             select jsonb_agg(jsonb_build_object('id',a.ausencia_id,
                      'tipo',case when a.tipo_visible then a.tipo else 'Ausencia' end,
                      'estadoCelda',case when a.tipo_visible then a.estado_celda else 'ausencia' end,
                      'tipoVisible',a.tipo_visible,'fechaInicio',a.fecha_inicio,'fechaFin',a.fecha_fin)
                    order by a.fecha_inicio, a.ausencia_id)
               from private.cp_ausencias_personal(p_empresa_id, array[e.id], p_fecha_inicio, p_fecha_fin) a), '[]'::jsonb),
           'solicitudesAusencia', coalesce((
             select jsonb_agg(jsonb_build_object('id',s.id,
                      'tipo',case when private.pm11_puede_ver_personal(e.empresa_id, e.local_id) then s.tipo else 'Ausencia' end,
                      'estado',s.estado,'fechaInicio',s.fecha_inicio,'fechaFin',s.fecha_fin,'revision',s.revision)
                    order by s.fecha_inicio)
               from public.cp_solicitudes_ausencia s
              where s.empresa_id=e.empresa_id and s.empleado_id=e.id and s.estado in ('pendiente','aprobada')
                and s.fecha_inicio<=p_fecha_fin and s.fecha_fin>=p_fecha_inicio), '[]'::jsonb)
         ) order by ord), '[]'::jsonb)
    into v_empleados
    from jsonb_array_elements(v_base->'empleados') with ordinality x(p, ord)
    join public.empleados e on e.empresa_id=p_empresa_id and e.id=p->>'id';

  return v_base || jsonb_build_object('empleados', v_empleados);
end;
$function$;
revoke all on function public.cp_leer_equipo_planificacion(text,text,date,date) from public, anon;
grant execute on function public.cp_leer_equipo_planificacion(text,text,date,date) to authenticated;

------------------------------------------------------------------ solicitudes
create or replace function private.cp_solicitud_json(p public.cp_solicitudes_ausencia, p_con_nota boolean)
returns jsonb
language sql
stable
set search_path = ''
as $function$
  select jsonb_build_object('id',p.id,'empleadoId',p.empleado_id,'tipo',p.tipo,
    'fechaInicio',p.fecha_inicio,'fechaFin',p.fecha_fin,'dias',(p.fecha_fin-p.fecha_inicio)+1,
    'estado',p.estado,'motivoRespuesta',p.motivo_respuesta,'ausenciaId',p.ausencia_id,'revision',p.revision,
    'creadaAt',p.creada_at,'resueltaAt',p.resuelta_at)
    || case when p_con_nota then jsonb_build_object('nota',p.nota) else '{}'::jsonb end
$function$;

-- Persona vinculada a la sesión (como «Mi cuadrante»).
create or replace function private.cp_mi_empleado()
returns public.empleados
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_empleado public.empleados%rowtype;
begin
  if (select auth.uid()) is null or not private.la_usuario_activo() then raise exception 'cuadra_sesion_no_autorizada'; end if;
  select e.* into v_empleado from public.perfiles pf join public.empleados e on e.id=pf.empleado_id
   where pf.user_id=(select auth.uid()) and pf.activo=true and e.estado='activo';
  if not found then raise exception 'cuadra_trabajador_no_vinculado'; end if;
  return v_empleado;
end;
$function$;

create or replace function public.cp_solicitar_ausencia(
  p_tipo text, p_fecha_inicio date, p_fecha_fin date, p_nota text, p_operation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_empleado public.empleados%rowtype; v_tipo text; v_nota text; v_hoy date;
        v_existente public.cp_solicitudes_ausencia%rowtype; v_nueva public.cp_solicitudes_ausencia%rowtype;
begin
  v_empleado := private.cp_mi_empleado();
  if p_operation_id is null then raise exception 'cuadra_operacion_requerida'; end if;
  v_tipo := case lower(btrim(coalesce(p_tipo,''))) when 'vacaciones' then 'Vacaciones' when 'otro' then 'Otro' else null end;
  if v_tipo is null then raise exception 'cuadra_solicitud_tipo_invalido'; end if;
  if p_fecha_inicio is null or p_fecha_fin is null or p_fecha_fin < p_fecha_inicio or p_fecha_fin - p_fecha_inicio > 60 then
    raise exception 'cuadra_solicitud_fechas_invalidas';
  end if;
  v_hoy := (pg_catalog.now() at time zone 'Europe/Madrid')::date;
  if p_fecha_inicio < v_hoy then raise exception 'cuadra_solicitud_fecha_pasada'; end if;
  v_nota := nullif(btrim(coalesce(p_nota,'')),'');
  if char_length(v_nota) > 300 then raise exception 'cuadra_solicitud_nota_larga'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cp_solicitud_ausencia:'||v_empleado.empresa_id||':'||v_empleado.id, 0));

  select * into v_existente from public.cp_solicitudes_ausencia s
   where s.empresa_id=v_empleado.empresa_id and s.empleado_id=v_empleado.id and s.operation_id=p_operation_id;
  if found then
    if v_existente.tipo=v_tipo and v_existente.fecha_inicio=p_fecha_inicio and v_existente.fecha_fin=p_fecha_fin
       and v_existente.nota is not distinct from v_nota then
      return jsonb_build_object('replay',true,'solicitud',private.cp_solicitud_json(v_existente,true));
    end if;
    raise exception 'cuadra_operacion_conflicto';
  end if;

  if exists (select 1 from public.cp_solicitudes_ausencia s
              where s.empresa_id=v_empleado.empresa_id and s.empleado_id=v_empleado.id
                and s.estado in ('pendiente','aprobada') and s.fecha_inicio<=p_fecha_fin and s.fecha_fin>=p_fecha_inicio) then
    raise exception 'cuadra_solicitud_solapada';
  end if;
  if exists (select 1 from private.cp_ausencias_personal(v_empleado.empresa_id, array[v_empleado.id], p_fecha_inicio, p_fecha_fin)) then
    raise exception 'cuadra_solicitud_ya_registrada';
  end if;

  insert into public.cp_solicitudes_ausencia(empresa_id,empleado_id,tipo,fecha_inicio,fecha_fin,nota,operation_id,creada_por)
  values (v_empleado.empresa_id,v_empleado.id,v_tipo,p_fecha_inicio,p_fecha_fin,v_nota,p_operation_id,(select auth.uid()))
  returning * into v_nueva;
  insert into public.cp_solicitud_ausencia_eventos(solicitud_id,evento,actor,revision)
  values (v_nueva.id,'creada',(select auth.uid()),v_nueva.revision);
  return jsonb_build_object('replay',false,'solicitud',private.cp_solicitud_json(v_nueva,true));
end;
$function$;

create or replace function public.cp_retirar_solicitud_ausencia(p_solicitud_id uuid, p_revision_esperada bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_empleado public.empleados%rowtype; v_sol public.cp_solicitudes_ausencia%rowtype;
begin
  v_empleado := private.cp_mi_empleado();
  select * into v_sol from public.cp_solicitudes_ausencia s
   where s.id=p_solicitud_id and s.empresa_id=v_empleado.empresa_id and s.empleado_id=v_empleado.id for update;
  if not found then raise exception 'cuadra_solicitud_no_encontrada'; end if;
  if v_sol.estado<>'pendiente' then raise exception 'cuadra_solicitud_no_pendiente'; end if;
  if p_revision_esperada is distinct from v_sol.revision then raise exception 'cuadra_revision_desactualizada'; end if;
  update public.cp_solicitudes_ausencia s set estado='retirada', revision=s.revision+1,
         resuelta_por=(select auth.uid()), resuelta_at=pg_catalog.now()
   where s.id=v_sol.id returning * into v_sol;
  insert into public.cp_solicitud_ausencia_eventos(solicitud_id,evento,actor,revision)
  values (v_sol.id,'retirada',(select auth.uid()),v_sol.revision);
  return jsonb_build_object('solicitud',private.cp_solicitud_json(v_sol,true));
end;
$function$;

create or replace function public.cp_leer_mis_solicitudes_ausencia()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_empleado public.empleados%rowtype; v_hoy date;
begin
  v_empleado := private.cp_mi_empleado();
  v_hoy := (pg_catalog.now() at time zone 'Europe/Madrid')::date;
  return jsonb_build_object(
    'empleadoId', v_empleado.id,
    'hoy', v_hoy,
    'solicitudes', coalesce((
      select jsonb_agg(private.cp_solicitud_json(s,true) order by s.fecha_inicio desc, s.creada_at desc)
        from public.cp_solicitudes_ausencia s
       where s.empresa_id=v_empleado.empresa_id and s.empleado_id=v_empleado.id and s.fecha_fin>=v_hoy-365), '[]'::jsonb),
    'ausencias', coalesce((
      select jsonb_agg(jsonb_build_object('id',a.ausencia_id,'tipo',a.tipo,'estadoCelda',a.estado_celda,
               'fechaInicio',a.fecha_inicio,'fechaFin',a.fecha_fin) order by a.fecha_inicio)
        from private.cp_ausencias_personal(v_empleado.empresa_id, array[v_empleado.id], v_hoy-365, v_hoy+730) a), '[]'::jsonb),
    'ausenciasLegibles', private.cp_ausencias_legibles(v_empleado.datos));
end;
$function$;

-- Solicitudes del equipo del local: todas las pendientes y las resueltas del periodo.
create or replace function public.cp_leer_solicitudes_ausencia(
  p_empresa_id text, p_local_id text, p_fecha_inicio date, p_fecha_fin date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_equipo text[]; v_resultado jsonb;
begin
  if (select auth.uid()) is null or not private.pm11_puede_ver_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_fecha_inicio is null or p_fecha_fin is null or p_fecha_fin < p_fecha_inicio or p_fecha_fin - p_fecha_inicio > 366 then
    raise exception 'cuadra_periodo_invalido';
  end if;
  select coalesce(array_agg(e.id), '{}'::text[]) into v_equipo from public.empleados e
   where e.empresa_id=p_empresa_id and e.estado='activo'
     and (e.local_id=p_local_id or exists (
       select 1 from public.cp_empleado_local el
        where el.empresa_id=e.empresa_id and el.empleado_id=e.id and el.local_id=p_local_id and el.habilitado=true
          and el.vigente_desde<=p_fecha_fin and (el.vigente_hasta is null or el.vigente_hasta>=p_fecha_inicio)));

  select coalesce(jsonb_agg(x.solicitud order by x.orden, x.fecha_inicio, x.creada_at), '[]'::jsonb) into v_resultado from (
    select case when s.estado='pendiente' then 0 else 1 end as orden, s.fecha_inicio, s.creada_at,
      private.cp_solicitud_json(s, private.pm11_puede_ver_personal(e.empresa_id, e.local_id))
      || jsonb_build_object(
        'empleadoNombre', e.nombre,
        'tipo', case when private.pm11_puede_ver_personal(e.empresa_id, e.local_id) then s.tipo else 'Ausencia' end,
        'puedeResolver', s.estado='pendiente' and private.pm11_puede_mutar_personal(e.empresa_id, e.local_id),
        'coincidencias', coalesce((
          select jsonb_agg(c.coincidencia order by c.desde, c.empleado_id) from (
            select a.empleado_id, a.fecha_inicio as desde,
                   jsonb_build_object('empleadoId',a.empleado_id,'empleadoNombre',o.nombre,'origen','registrada',
                     'fechaInicio',greatest(a.fecha_inicio,s.fecha_inicio),'fechaFin',least(a.fecha_fin,s.fecha_fin)) as coincidencia
              from private.cp_ausencias_personal(p_empresa_id, array_remove(v_equipo, s.empleado_id), s.fecha_inicio, s.fecha_fin) a
              join public.empleados o on o.empresa_id=p_empresa_id and o.id=a.empleado_id
            union all
            select o2.empleado_id, o2.fecha_inicio,
                   jsonb_build_object('empleadoId',o2.empleado_id,'empleadoNombre',o.nombre,'origen','solicitud','estado',o2.estado,
                     'fechaInicio',greatest(o2.fecha_inicio,s.fecha_inicio),'fechaFin',least(o2.fecha_fin,s.fecha_fin))
              from public.cp_solicitudes_ausencia o2
              join public.empleados o on o.empresa_id=o2.empresa_id and o.id=o2.empleado_id
             where o2.empresa_id=p_empresa_id and o2.empleado_id=any(v_equipo) and o2.empleado_id<>s.empleado_id
               and o2.estado='pendiente'  -- las aprobadas ya están en Personal
               and o2.fecha_inicio<=s.fecha_fin and o2.fecha_fin>=s.fecha_inicio
          ) c), '[]'::jsonb),
        'turnosAfectados', coalesce((
          select jsonb_agg(jsonb_build_object('fecha',a.fecha,'estado',a.estado,'cuadranteId',q.id,
                   'estadoCuadrante',q.estado,'revision',q.version_actual) order by a.fecha)
            from public.cp_cuadrantes q
            join public.cp_versiones v on v.cuadrante_id=q.id and v.numero=q.version_actual
            join public.cp_asignaciones a on a.version_id=v.id
           where q.empresa_id=p_empresa_id and q.local_id=p_local_id and a.empleado_id=s.empleado_id
             and a.estado in ('asignado','formacion') and a.fecha between s.fecha_inicio and s.fecha_fin), '[]'::jsonb)
      ) as solicitud
      from public.cp_solicitudes_ausencia s
      join public.empleados e on e.empresa_id=s.empresa_id and e.id=s.empleado_id
     where s.empresa_id=p_empresa_id and s.empleado_id=any(v_equipo)
       and (s.estado='pendiente'
            or (s.estado in ('aprobada','rechazada') and s.fecha_inicio<=p_fecha_fin and s.fecha_fin>=p_fecha_inicio))
  ) x;

  return jsonb_build_object('fechaInicio',p_fecha_inicio,'fechaFin',p_fecha_fin,'solicitudes',v_resultado);
end;
$function$;

-- Aprobar registra la ausencia en Personal con su propia función (permisos,
-- solapes y auditoría de Personal). Si Personal la rechaza, nada cambia.
create or replace function public.cp_resolver_solicitud_ausencia(
  p_solicitud_id uuid, p_decision text, p_motivo text, p_revision_esperada bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_sol public.cp_solicitudes_ausencia%rowtype; v_empleado public.empleados%rowtype;
        v_decision text; v_motivo text; v_registro jsonb; v_identidad text;
begin
  if (select auth.uid()) is null then raise exception 'cuadra_solicitud_no_autorizada'; end if;
  v_decision := lower(btrim(coalesce(p_decision,'')));
  if v_decision not in ('aprobar','rechazar') then raise exception 'cuadra_decision_invalida'; end if;
  v_motivo := nullif(btrim(coalesce(p_motivo,'')),'');
  if char_length(v_motivo) > 300 then raise exception 'cuadra_motivo_largo'; end if;

  select * into v_sol from public.cp_solicitudes_ausencia s where s.id=p_solicitud_id for update;
  if not found then raise exception 'cuadra_solicitud_no_encontrada'; end if;
  select * into v_empleado from public.empleados e where e.empresa_id=v_sol.empresa_id and e.id=v_sol.empleado_id;
  if not private.pm11_puede_mutar_personal(v_empleado.empresa_id, v_empleado.local_id) then
    raise exception 'cuadra_solicitud_no_autorizada';
  end if;
  if (v_decision='aprobar' and v_sol.estado='aprobada') or (v_decision='rechazar' and v_sol.estado='rechazada') then
    return jsonb_build_object('replay',true,'solicitud',private.cp_solicitud_json(v_sol,true));
  end if;
  if v_sol.estado<>'pendiente' then raise exception 'cuadra_solicitud_no_pendiente'; end if;
  if p_revision_esperada is distinct from v_sol.revision then raise exception 'cuadra_revision_desactualizada'; end if;
  if v_decision='rechazar' and v_motivo is null then raise exception 'cuadra_motivo_requerido'; end if;

  if v_decision='aprobar' then
    v_identidad := 'cp-solicitud:'||v_sol.id::text;
    v_registro := public.pm13_registrar_ausencia(v_empleado.empresa_id, v_empleado.local_id, v_empleado.id,
                    v_identidad, v_sol.tipo, v_sol.fecha_inicio, v_sol.fecha_fin, v_identidad);
    update public.cp_solicitudes_ausencia s set estado='aprobada', ausencia_id=v_registro->'ausencia'->>'id',
           motivo_respuesta=v_motivo, revision=s.revision+1, resuelta_por=(select auth.uid()), resuelta_at=pg_catalog.now()
     where s.id=v_sol.id returning * into v_sol;
  else
    update public.cp_solicitudes_ausencia s set estado='rechazada', motivo_respuesta=v_motivo,
           revision=s.revision+1, resuelta_por=(select auth.uid()), resuelta_at=pg_catalog.now()
     where s.id=v_sol.id returning * into v_sol;
  end if;
  insert into public.cp_solicitud_ausencia_eventos(solicitud_id,evento,actor,revision,detalle)
  values (v_sol.id, case when v_decision='aprobar' then 'aprobada' else 'rechazada' end, (select auth.uid()), v_sol.revision,
          case when v_decision='aprobar' then jsonb_build_object('ausenciaId',v_sol.ausencia_id) else '{}'::jsonb end);
  return jsonb_build_object('replay',false,'solicitud',private.cp_solicitud_json(v_sol,true));
end;
$function$;

------------------------------------------------------------------ permisos
revoke all on function private.cp_fecha_segura(text) from public, anon, authenticated;
revoke all on function private.cp_ausencias_legibles(jsonb) from public, anon, authenticated;
revoke all on function private.cp_ausencias_personal(text,text[],date,date) from public, anon, authenticated;
revoke all on function private.cp_solicitud_json(public.cp_solicitudes_ausencia,boolean) from public, anon, authenticated;
revoke all on function private.cp_mi_empleado() from public, anon, authenticated;
revoke all on function public.cp_solicitar_ausencia(text,date,date,text,uuid) from public, anon;
revoke all on function public.cp_retirar_solicitud_ausencia(uuid,bigint) from public, anon;
revoke all on function public.cp_leer_mis_solicitudes_ausencia() from public, anon;
revoke all on function public.cp_leer_solicitudes_ausencia(text,text,date,date) from public, anon;
revoke all on function public.cp_resolver_solicitud_ausencia(uuid,text,text,bigint) from public, anon;
grant execute on function public.cp_solicitar_ausencia(text,date,date,text,uuid) to authenticated;
grant execute on function public.cp_retirar_solicitud_ausencia(uuid,bigint) to authenticated;
grant execute on function public.cp_leer_mis_solicitudes_ausencia() to authenticated;
grant execute on function public.cp_leer_solicitudes_ausencia(text,text,date,date) to authenticated;
grant execute on function public.cp_resolver_solicitud_ausencia(uuid,text,text,bigint) to authenticated;
