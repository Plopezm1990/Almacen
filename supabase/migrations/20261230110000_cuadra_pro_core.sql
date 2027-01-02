-- CUADRA PRO · esquema inicial, solo aditivo.
-- No se aplica automáticamente ni concede lectura directa al navegador.
-- Las operaciones de la aplicación se expondrán mediante RPC/API con permisos.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $preflight$
begin
  if to_regclass('public.empresas') is null then raise exception 'cuadra_preflight_falta_empresas'; end if;
  if to_regclass('public.locales') is null then raise exception 'cuadra_preflight_falta_locales'; end if;
  if to_regclass('public.empleados') is null then raise exception 'cuadra_preflight_falta_empleados'; end if;
  if to_regprocedure('private.pm11_puede_ver_personal(text,text)') is null then
    raise exception 'cuadra_preflight_falta_control_de_acceso_personal';
  end if;
end $preflight$;

-- Claves compuestas para impedir cruces entre empresas en referencias nuevas.
create unique index if not exists abc_locales_empresa_id_id_uq on public.locales(empresa_id, id);
create unique index if not exists cp_empleado_empresa_id_uq on public.empleados(empresa_id, id);

create table if not exists public.cp_config_local (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  local_id text not null,
  revision bigint not null default 1 check (revision > 0),
  zona_horaria text not null default 'Europe/Madrid',
  moneda text not null default 'EUR' check (moneda = 'EUR'),
  intervalo_cobertura_min smallint not null default 30 check (intervalo_cobertura_min in (15,30,60)),
  configuracion jsonb not null default '{}'::jsonb check (jsonb_typeof(configuracion) = 'object'),
  estado text not null default 'incompleta' check (estado in ('incompleta','lista','archivada')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, local_id),
  foreign key (empresa_id, local_id) references public.locales(empresa_id, id) on delete restrict
);

create table if not exists public.cp_empleado_local (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  empleado_id text not null,
  local_id text not null,
  vigente_desde date not null,
  vigente_hasta date,
  habilitado boolean not null default true,
  creado_at timestamptz not null default now(),
  check (vigente_hasta is null or vigente_hasta >= vigente_desde),
  foreign key (empresa_id, empleado_id) references public.empleados(empresa_id, id) on delete restrict,
  foreign key (empresa_id, local_id) references public.locales(empresa_id, id) on delete restrict
);
create index if not exists cp_empleado_local_busqueda
  on public.cp_empleado_local(empresa_id, local_id, empleado_id, vigente_desde, vigente_hasta)
  where habilitado;

create table if not exists public.cp_contratos (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  empleado_id text not null,
  vigente_desde date not null,
  vigente_hasta date,
  tipo_contrato text not null,
  modalidad_jornada text not null check (modalidad_jornada in ('completa','parcial','otra')),
  minutos_semanales_objetivo integer not null check (minutos_semanales_objetivo between 0 and 10080),
  minutos_anuales_objetivo integer check (minutos_anuales_objetivo is null or minutos_anuales_objetivo between 0 and 524160),
  reglas_computo jsonb not null default '{}'::jsonb check (jsonb_typeof(reglas_computo) = 'object'),
  fuente_contractual text,
  revision bigint not null default 1 check (revision > 0),
  creado_at timestamptz not null default now(),
  check (vigente_hasta is null or vigente_hasta >= vigente_desde),
  foreign key (empresa_id, empleado_id) references public.empleados(empresa_id, id) on delete restrict
);
create index if not exists cp_contratos_por_empleado
  on public.cp_contratos(empresa_id, empleado_id, vigente_desde desc);

create table if not exists public.cp_disponibilidades (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  empleado_id text not null,
  tipo text not null check (tipo in ('obligatoria','preferencia')),
  dia_semana smallint check (dia_semana between 1 and 7),
  fecha date,
  minuto_inicio smallint check (minuto_inicio between 0 and 1439),
  minuto_fin smallint check (minuto_fin between 0 and 2880),
  disponible boolean not null,
  motivo text,
  vigente_desde date,
  vigente_hasta date,
  creado_at timestamptz not null default now(),
  check (fecha is not null or dia_semana is not null),
  check (minuto_fin is null or minuto_inicio is null or minuto_fin > minuto_inicio),
  check (vigente_hasta is null or vigente_desde is null or vigente_hasta >= vigente_desde),
  foreign key (empresa_id, empleado_id) references public.empleados(empresa_id, id) on delete restrict
);
create index if not exists cp_disponibilidad_empleado_fecha
  on public.cp_disponibilidades(empresa_id, empleado_id, fecha, dia_semana);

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

create table if not exists public.cp_plantillas_turno (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  local_id text not null,
  codigo text not null,
  nombre text not null,
  color text not null default '#2563EB',
  puesto_id text,
  zona_id text,
  tipo text not null default 'trabajo' check (tipo in ('trabajo','libre','vacaciones','ausencia','formacion')),
  activa boolean not null default true,
  creado_at timestamptz not null default now(),
  unique (empresa_id, local_id, codigo),
  foreign key (empresa_id, local_id) references public.locales(empresa_id, id) on delete restrict
);

create table if not exists public.cp_plantilla_tramos (
  id uuid primary key default gen_random_uuid(),
  plantilla_id uuid not null references public.cp_plantillas_turno(id) on delete cascade,
  orden smallint not null check (orden between 1 and 8),
  minuto_inicio smallint not null check (minuto_inicio between 0 and 2879),
  minuto_fin smallint not null check (minuto_fin between 1 and 2880),
  pausa_minutos smallint not null default 0 check (pausa_minutos between 0 and 720),
  pausa_remunerada boolean not null default false,
  computa_minutos integer not null check (computa_minutos between 0 and 2880),
  aporta_cobertura boolean not null default true,
  unique (plantilla_id, orden),
  check (minuto_fin > minuto_inicio)
);

create table if not exists public.cp_necesidades (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  local_id text not null references public.locales(id) on delete restrict,
  fecha date,
  dia_semana smallint check (dia_semana between 1 and 7),
  puesto_id text,
  zona_id text,
  minuto_inicio smallint not null check (minuto_inicio between 0 and 2879),
  minuto_fin smallint not null check (minuto_fin between 1 and 2880),
  minimo smallint not null check (minimo >= 0),
  maximo smallint check (maximo is null or maximo >= minimo),
  responsables_minimo smallint not null default 0 check (responsables_minimo >= 0),
  prioridad text not null default 'operativa' check (prioridad in ('operativa','evento','festivo','temporada')),
  check (fecha is not null or dia_semana is not null),
  check (minuto_fin > minuto_inicio),
  foreign key (empresa_id, local_id) references public.locales(empresa_id, id) on delete restrict
);
create index if not exists cp_necesidades_local_fecha
  on public.cp_necesidades(empresa_id, local_id, fecha, dia_semana, minuto_inicio);

create table if not exists public.cp_reglas_versiones (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  ambito text not null check (ambito in ('legal','convenio','contrato','interna')),
  codigo text not null,
  titulo text not null,
  parametros jsonb not null default '{}'::jsonb check (jsonb_typeof(parametros) = 'object'),
  fuente text,
  articulo text,
  aplicabilidad text not null default 'pendiente' check (aplicabilidad in ('verificada','pendiente','no_aplicable')),
  vigente_desde date,
  vigente_hasta date,
  creado_at timestamptz not null default now(),
  check (vigente_hasta is null or vigente_desde is null or vigente_hasta >= vigente_desde),
  unique (empresa_id, codigo, vigente_desde)
);

create table if not exists public.cp_cuadrantes (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  local_id text not null references public.locales(id) on delete restrict,
  nombre text not null,
  fecha_inicio date not null,
  fecha_fin date not null,
  estado text not null default 'borrador' check (estado in ('borrador','publicado','archivado')),
  version_actual integer not null default 0 check (version_actual >= 0),
  creado_at timestamptz not null default now(),
  actualizado_at timestamptz not null default now(),
  check (fecha_fin >= fecha_inicio),
  unique (empresa_id, local_id, fecha_inicio, fecha_fin),
  foreign key (empresa_id, local_id) references public.locales(empresa_id, id) on delete restrict
);

create table if not exists public.cp_versiones (
  id uuid primary key default gen_random_uuid(),
  cuadrante_id uuid not null references public.cp_cuadrantes(id) on delete restrict,
  numero integer not null check (numero > 0),
  estado text not null check (estado in ('borrador','propuesta','publicada','archivada')),
  origen text not null check (origen in ('manual','generador','importacion','regeneracion')),
  snapshot_revision jsonb not null default '{}'::jsonb check (jsonb_typeof(snapshot_revision) = 'object'),
  validacion jsonb not null default '{}'::jsonb check (jsonb_typeof(validacion) = 'object'),
  metricas jsonb not null default '{}'::jsonb check (jsonb_typeof(metricas) = 'object'),
  creado_por uuid,
  creado_at timestamptz not null default now(),
  unique (cuadrante_id, numero)
);

create table if not exists public.cp_asignaciones (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.cp_versiones(id) on delete restrict,
  empresa_id text not null references public.empresas(id) on delete restrict,
  local_id text not null references public.locales(id) on delete restrict,
  empleado_id text not null,
  plantilla_id uuid references public.cp_plantillas_turno(id) on delete restrict,
  fecha date not null,
  estado text not null default 'asignado' check (estado in ('asignado','libre','vacaciones','ausencia','baja','formacion')),
  bloqueado boolean not null default false,
  comentario text,
  creado_at timestamptz not null default now(),
  unique (version_id, empleado_id, fecha),
  foreign key (empresa_id, empleado_id) references public.empleados(empresa_id, id) on delete restrict,
  foreign key (empresa_id, local_id) references public.locales(empresa_id, id) on delete restrict
);
create index if not exists cp_asignaciones_version_fecha
  on public.cp_asignaciones(version_id, fecha, empleado_id);

create table if not exists public.cp_asignacion_tramos (
  id uuid primary key default gen_random_uuid(),
  asignacion_id uuid not null references public.cp_asignaciones(id) on delete restrict,
  orden smallint not null check (orden between 1 and 8),
  inicio timestamptz not null,
  fin timestamptz not null,
  minutos_efectivos integer not null check (minutos_efectivos between 0 and 2880),
  pausa_minutos integer not null default 0 check (pausa_minutos between 0 and 720),
  pausa_remunerada boolean not null default false,
  aporta_cobertura boolean not null default true,
  puesto_id text,
  zona_id text,
  unique (asignacion_id, orden),
  check (fin > inicio)
);
create index if not exists cp_asignacion_tramos_tiempo on public.cp_asignacion_tramos(inicio, fin);

-- Cierre seguro: RLS activado sin políticas de acceso desde navegador.
-- La capa de API/RPC debe añadirse con permisos y proyección mínima por rol.
alter table public.cp_config_local enable row level security;
alter table public.cp_empleado_local enable row level security;
alter table public.cp_contratos enable row level security;
alter table public.cp_disponibilidades enable row level security;
alter table public.cp_plantillas_turno enable row level security;
alter table public.cp_plantilla_tramos enable row level security;
alter table public.cp_necesidades enable row level security;
alter table public.cp_reglas_versiones enable row level security;
alter table public.cp_cuadrantes enable row level security;
alter table public.cp_versiones enable row level security;
alter table public.cp_asignaciones enable row level security;
alter table public.cp_asignacion_tramos enable row level security;

create or replace function public.cp_leer_config_local(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v public.cp_config_local%rowtype;
begin
  if (select auth.uid()) is null or not private.pm11_puede_ver_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  select * into v from public.cp_config_local c
   where c.empresa_id = p_empresa_id and c.local_id = p_local_id;
  if not found then
    return jsonb_build_object('existe', false, 'revision', 0, 'zonaHoraria', 'Europe/Madrid',
      'intervaloCoberturaMin', 30, 'configuracion', '{}'::jsonb, 'estado', 'incompleta');
  end if;
  return jsonb_build_object('existe', true, 'revision', v.revision, 'zonaHoraria', v.zona_horaria,
    'intervaloCoberturaMin', v.intervalo_cobertura_min, 'configuracion', v.configuracion, 'estado', v.estado);
end;
$function$;

create or replace function public.cp_guardar_config_local(
  p_empresa_id text,
  p_local_id text,
  p_revision_esperada bigint,
  p_zona_horaria text,
  p_intervalo_cobertura_min smallint,
  p_configuracion jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v public.cp_config_local%rowtype;
        v_afectadas integer;
begin
  if (select auth.uid()) is null or not private.pm11_puede_mutar_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_revision_esperada is null or p_revision_esperada < 0 then raise exception 'cuadra_revision_invalida'; end if;
  if p_zona_horaria is null or p_zona_horaria not in ('Europe/Madrid','Atlantic/Canary') then
    raise exception 'cuadra_zona_horaria_invalida';
  end if;
  if p_intervalo_cobertura_min not in (15, 30, 60) then raise exception 'cuadra_intervalo_invalido'; end if;
  if p_configuracion is null or jsonb_typeof(p_configuracion) <> 'object' then raise exception 'cuadra_configuracion_invalida'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cuadra:config:' || p_empresa_id || ':' || p_local_id, 0));
  if p_revision_esperada = 0 then
    insert into public.cp_config_local(empresa_id, local_id, zona_horaria, intervalo_cobertura_min, configuracion)
    values (p_empresa_id, p_local_id, p_zona_horaria, p_intervalo_cobertura_min, p_configuracion)
    on conflict (empresa_id, local_id) do nothing;
    get diagnostics v_afectadas = row_count;
  else
    update public.cp_config_local c
       set revision = c.revision + 1,
           zona_horaria = p_zona_horaria,
           intervalo_cobertura_min = p_intervalo_cobertura_min,
           configuracion = p_configuracion,
           updated_at = pg_catalog.now()
     where c.empresa_id = p_empresa_id and c.local_id = p_local_id and c.revision = p_revision_esperada;
    get diagnostics v_afectadas = row_count;
  end if;

  if v_afectadas <> 1 then raise exception 'cuadra_revision_desactualizada'; end if;
  select * into v from public.cp_config_local c
   where c.empresa_id = p_empresa_id and c.local_id = p_local_id;
  if not found or v.revision <> p_revision_esperada + 1 then raise exception 'cuadra_revision_desactualizada'; end if;
  return jsonb_build_object('existe', true, 'revision', v.revision, 'zonaHoraria', v.zona_horaria,
    'intervaloCoberturaMin', v.intervalo_cobertura_min, 'configuracion', v.configuracion, 'estado', v.estado);
end;
$function$;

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
declare v_cuadrante public.cp_cuadrantes%rowtype;
        v_version public.cp_versiones%rowtype;
        v_asignaciones jsonb;
        v_disponibilidad_revision_actual jsonb := '{}'::jsonb;
begin
  if (select auth.uid()) is null or not private.pm11_puede_ver_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_fecha_inicio is null or p_fecha_fin is null or p_fecha_fin < p_fecha_inicio or p_fecha_fin - p_fecha_inicio > 31 then
    raise exception 'cuadra_periodo_invalido';
  end if;

  select * into v_cuadrante
    from public.cp_cuadrantes q
   where q.empresa_id = p_empresa_id and q.local_id = p_local_id
     and q.fecha_inicio = p_fecha_inicio and q.fecha_fin = p_fecha_fin
   order by q.creado_at desc limit 1;
  if not found or v_cuadrante.version_actual = 0 then
    return jsonb_build_object('existe', false, 'cuadranteId', null, 'revision', 0, 'asignaciones', '[]'::jsonb);
  end if;

  select * into v_version
    from public.cp_versiones v
   where v.cuadrante_id = v_cuadrante.id and v.numero = v_cuadrante.version_actual;
  if not found then raise exception 'cuadra_version_no_encontrada'; end if;

  select coalesce(jsonb_object_agg(e.empleado_id,coalesce(r.revision,0)),'{}'::jsonb) into v_disponibilidad_revision_actual
    from (select distinct a.empleado_id,a.empresa_id from public.cp_asignaciones a where a.version_id=v_version.id) e
    left join public.cp_disponibilidad_revision r on r.empresa_id=e.empresa_id and r.empleado_id=e.empleado_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id,
           'empleadoId', a.empleado_id,
           'fecha', a.fecha,
           'estado', a.estado,
           'plantillaId', a.plantilla_id,
           'bloqueado', a.bloqueado,
           'comentario', a.comentario,
           'tramos', coalesce((
             select jsonb_agg(jsonb_build_object(
               'inicio', t.inicio,
               'fin', t.fin,
               'minutosEfectivos', t.minutos_efectivos,
               'pausaMinutos', t.pausa_minutos,
               'pausaRemunerada', t.pausa_remunerada,
               'aportaCobertura', t.aporta_cobertura,
               'puestoId', t.puesto_id,
               'zonaId', t.zona_id
             ) order by t.orden)
               from public.cp_asignacion_tramos t where t.asignacion_id = a.id
           ), '[]'::jsonb)
         ) order by a.fecha, a.empleado_id), '[]'::jsonb)
    into v_asignaciones
    from public.cp_asignaciones a where a.version_id = v_version.id;

  return jsonb_build_object(
    'existe', true,
    'cuadranteId', v_cuadrante.id,
    'revision', v_cuadrante.version_actual,
    'estado', v_cuadrante.estado,
    'snapshotRevision', v_version.snapshot_revision,
    'revisionDisponibilidadesActual', v_disponibilidad_revision_actual,
    'validacionDesactualizada', not (v_version.snapshot_revision ? 'disponibilidades')
      or v_version.snapshot_revision->'disponibilidades' <> v_disponibilidad_revision_actual,
    'validacion', v_version.validacion,
    'asignaciones', v_asignaciones
  );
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
    if v_cuadrante.estado <> 'borrador' then raise exception 'cuadra_version_publicada_no_editable'; end if;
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

  select coalesce(jsonb_agg(x.conflicto), '[]'::jsonb) into v_conflictos from (
    select jsonb_build_object('codigo','solapamiento_local','empleadoId',a.empleado_id,'fecha',a.fecha,
      'texto','Dos tramos del mismo trabajador se solapan en este borrador.') as conflicto
      from public.cp_asignaciones a
      join public.cp_asignacion_tramos ta on ta.asignacion_id = a.id
      join public.cp_asignaciones b on b.version_id = a.version_id and b.empleado_id = a.empleado_id and b.id > a.id
      join public.cp_asignacion_tramos tb on tb.asignacion_id = b.id
     where a.version_id = v_version_id and ta.inicio < tb.fin and tb.inicio < ta.fin
    union all
    select jsonb_build_object('codigo','solapamiento_tramos','empleadoId',a.empleado_id,'fecha',a.fecha,
      'texto','Dos tramos de la misma jornada se solapan.') as conflicto
      from public.cp_asignaciones a
      join public.cp_asignacion_tramos ta on ta.asignacion_id = a.id
      join public.cp_asignacion_tramos tb on tb.asignacion_id = a.id and tb.id > ta.id
     where a.version_id = v_version_id and ta.inicio < tb.fin and tb.inicio < ta.fin
    union all
    select jsonb_build_object('codigo','compromiso_publicado','empleadoId',a.empleado_id,'fecha',a.fecha,
      'texto','El trabajador tiene otro turno publicado que se solapa.') as conflicto
      from public.cp_asignaciones a
      join public.cp_asignacion_tramos ta on ta.asignacion_id = a.id
      join public.cp_cuadrantes q on q.empresa_id = p_empresa_id and q.id <> v_cuadrante.id and q.estado = 'publicado'
      join public.cp_versiones v on v.cuadrante_id = q.id and v.estado = 'publicada' and v.numero = q.version_actual
      join public.cp_asignaciones b on b.version_id = v.id and b.empleado_id = a.empleado_id
      join public.cp_asignacion_tramos tb on tb.asignacion_id = b.id
     where a.version_id = v_version_id and ta.inicio < tb.fin and tb.inicio < ta.fin
  ) x;

  if v_cobertura_configurada then
    if exists (
      select 1 from jsonb_array_elements(v_configuracion->'necesidades') n
       where coalesce(n->>'desde','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          or coalesce(n->>'hasta','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          or coalesce(n->>'diaSemana','') !~ '^[1-7]$'
          or coalesce(btrim(n->>'puesto'),'') = ''
          or coalesce(n->>'minimo','') !~ '^[0-9]{1,2}$'
          or (coalesce(n->>'maximo','') <> '' and coalesce(n->>'maximo','') !~ '^[0-9]{1,2}$')
    ) then raise exception 'cuadra_necesidad_configuracion_invalida'; end if;

    if exists (
      select 1 from jsonb_array_elements(v_configuracion->'necesidades') n
       where ((split_part(n->>'hasta',':',1)::integer * 60) + split_part(n->>'hasta',':',2)::integer)
              <= ((split_part(n->>'desde',':',1)::integer * 60) + split_part(n->>'desde',':',2)::integer)
          or (coalesce(n->>'maximo','') <> '' and (n->>'maximo')::integer < (n->>'minimo')::integer)
    ) then raise exception 'cuadra_necesidad_configuracion_invalida'; end if;

    if exists (
      with n as (
        select x.ordinalidad,x.value->>'diaSemana' as dia,coalesce(nullif(btrim(x.value->>'puesto'),''),'') as puesto,
               split_part(x.value->>'desde',':',1)::integer*60+split_part(x.value->>'desde',':',2)::integer as desde,
               split_part(x.value->>'hasta',':',1)::integer*60+split_part(x.value->>'hasta',':',2)::integer as hasta
          from jsonb_array_elements(v_configuracion->'necesidades') with ordinality x(value,ordinalidad)
      )
      select 1 from n a join n b on a.ordinalidad < b.ordinalidad and a.dia=b.dia
       and (a.puesto=b.puesto or a.puesto='' or b.puesto='') and a.desde < b.hasta and b.desde < a.hasta
    ) then raise exception 'cuadra_necesidades_solapadas_ambiguas'; end if;

    select exists(
      select 1 from generate_series(p_fecha_inicio::timestamp,p_fecha_fin::timestamp,interval '1 day') gd(dia)
       where ((gd.dia::date + 1)::timestamp at time zone v_zona_horaria) - (gd.dia at time zone v_zona_horaria) <> interval '24 hours'
    ) into v_cobertura_cambio_horario;

    with needs as (
      select x.ordinalidad, x.value,
             ((split_part(x.value->>'desde',':',1)::integer * 60) + split_part(x.value->>'desde',':',2)::integer) as minuto_inicio,
             ((split_part(x.value->>'hasta',':',1)::integer * 60) + split_part(x.value->>'hasta',':',2)::integer) as minuto_fin
        from jsonb_array_elements(v_configuracion->'necesidades') with ordinality as x(value,ordinalidad)
    ), days as (
      select gd.dia::date as fecha from generate_series(p_fecha_inicio::timestamp,p_fecha_fin::timestamp,interval '1 day') as gd(dia)
       where ((gd.dia::date + 1)::timestamp at time zone v_zona_horaria) - (gd.dia at time zone v_zona_horaria) = interval '24 hours'
    ), slots as (
      select n.ordinalidad,n.value,d.fecha,g.minuto as slot_inicio,
             least(g.minuto + v_intervalo,n.minuto_fin) as slot_fin,
             (d.fecha::timestamp + pg_catalog.make_interval(mins => g.minuto)) at time zone v_zona_horaria as desde,
             (d.fecha::timestamp + pg_catalog.make_interval(mins => least(g.minuto + v_intervalo,n.minuto_fin))) at time zone v_zona_horaria as hasta
        from needs n cross join days d
        cross join lateral generate_series(n.minuto_inicio,n.minuto_fin - 1,v_intervalo) as g(minuto)
       where (n.value->>'diaSemana')::integer = extract(isodow from d.fecha)::integer
         and n.minuto_fin > n.minuto_inicio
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
        'texto',case when c.value->>'estado' = 'falta'
          then 'Falta personal en la franja ' || (c.value->>'desde') || '–' || (c.value->>'hasta') || ' (' || coalesce(nullif(c.value->>'puesto',''),'todos los puestos') || ').'
          when c.value->>'estado' = 'falta_potencial'
          then 'La cobertura de la franja ' || (c.value->>'desde') || '–' || (c.value->>'hasta') || ' depende de una pausa cuya posición no está configurada.'
          else 'Hay más personal que el máximo configurado en la franja ' || (c.value->>'desde') || '–' || (c.value->>'hasta') || '.' end
      )), '[]'::jsonb)
        from jsonb_array_elements(v_cobertura) c(value) where c.value->>'estado' <> 'correcto'
    );
  end if;

  if v_cobertura_cambio_horario then
    v_conflictos := v_conflictos || jsonb_build_array(jsonb_build_object(
      'codigo','cambio_horario_local','severidad','naranja',
      'texto','El periodo incluye un cambio de hora. La cobertura de ese día requiere revisión y no se ha certificado automáticamente.'));
  end if;

  -- Se evalúan prohibiciones obligatorias explícitas fuera de cambios horarios.
  -- Las fechas ambiguas quedan pendientes y nunca se presentan como validadas.
  select exists(
    select 1 from public.cp_asignaciones a
    join public.cp_asignacion_tramos t on t.asignacion_id=a.id
    join public.cp_disponibilidades d on d.empresa_id=p_empresa_id and d.empleado_id=a.empleado_id and d.tipo='obligatoria' and d.disponible=false
    cross join lateral generate_series(((t.inicio at time zone v_zona_horaria)::date - 1)::timestamp,
      (t.fin at time zone v_zona_horaria)::date::timestamp,interval '1 day') as gd(dia)
    where a.version_id=v_version_id
      and exists (
        select 1 from generate_series(gd.dia::date::timestamp,
          (gd.dia::date + ((greatest(coalesce(d.minuto_fin,1440)-1,0))/1440))::timestamp,interval '1 day') dd(dia)
         where ((dd.dia::date + 1)::timestamp at time zone v_zona_horaria) - (dd.dia at time zone v_zona_horaria) <> interval '24 hours'
      )
      and (d.fecha=gd.dia::date or (d.fecha is null and d.dia_semana=extract(isodow from gd.dia)::integer))
      and (d.vigente_desde is null or d.vigente_desde<=gd.dia::date)
      and (d.vigente_hasta is null or d.vigente_hasta>=gd.dia::date)
  ) into v_disponibilidad_cambio_horario;

  v_conflictos := v_conflictos || (
    select coalesce(jsonb_agg(x.conflicto),'[]'::jsonb) from (
      select distinct d.id,a.empleado_id,a.fecha,
        jsonb_build_object('codigo','disponibilidad_obligatoria','severidad','rojo','empleadoId',a.empleado_id,
          'fecha',a.fecha,'texto','El turno coincide con un intervalo de no disponibilidad obligatoria.') as conflicto
        from public.cp_asignaciones a
        join public.cp_asignacion_tramos t on t.asignacion_id=a.id
        join public.cp_disponibilidades d on d.empresa_id=p_empresa_id and d.empleado_id=a.empleado_id
          and d.tipo='obligatoria' and d.disponible=false
        cross join lateral generate_series(((t.inicio at time zone v_zona_horaria)::date - 1)::timestamp,
          (t.fin at time zone v_zona_horaria)::date::timestamp,interval '1 day') as gd(dia)
       where a.version_id=v_version_id
         and (d.fecha=gd.dia::date or (d.fecha is null and d.dia_semana=extract(isodow from gd.dia)::integer))
         and not exists (
           select 1 from generate_series(gd.dia::date::timestamp,
             (gd.dia::date + ((greatest(coalesce(d.minuto_fin,1440)-1,0))/1440))::timestamp,interval '1 day') dd(dia)
            where ((dd.dia::date + 1)::timestamp at time zone v_zona_horaria) - (dd.dia at time zone v_zona_horaria) <> interval '24 hours'
         )
         and (d.vigente_desde is null or d.vigente_desde<=gd.dia::date)
         and (d.vigente_hasta is null or d.vigente_hasta>=gd.dia::date)
         and t.inicio < ((gd.dia + pg_catalog.make_interval(mins=>coalesce(d.minuto_fin,1440))) at time zone v_zona_horaria)
         and ((gd.dia + pg_catalog.make_interval(mins=>coalesce(d.minuto_inicio,0))) at time zone v_zona_horaria) < t.fin
    ) x
  );

  if v_disponibilidad_cambio_horario then
    v_conflictos := v_conflictos || jsonb_build_array(jsonb_build_object(
      'codigo','disponibilidad_cambio_horario','severidad','naranja',
      'texto','Hay una restricción obligatoria en un día de cambio horario. Esa disponibilidad requiere revisión manual y no se ha certificado automáticamente.'));
  end if;

  update public.cp_versiones v
     set validacion = jsonb_build_object('estado','pendiente','validoParaPublicar',false,
       'conflictos',v_conflictos,
       'coberturaConfigurada',v_cobertura_configurada,
       'cobertura',v_cobertura,
       'pausasSinPosicion',v_pausas_sin_posicion,'cambioHorarioPendiente',v_cobertura_cambio_horario,'disponibilidadCambioHorario',v_disponibilidad_cambio_horario,'cualificacionPendiente',true,
       'pendientes',(case when v_cobertura_configurada then '[]'::jsonb else jsonb_build_array('cobertura sin configurar') end)
         || jsonb_build_array('disponibilidad','descansos','jornada contractual','cualificación por puesto')
         || (case when v_pausas_sin_posicion then jsonb_build_array('posición de pausas') else '[]'::jsonb end)
         || (case when v_cobertura_cambio_horario then jsonb_build_array('cobertura en cambio de hora') else '[]'::jsonb end)
         || (case when v_disponibilidad_cambio_horario then jsonb_build_array('disponibilidad en cambio de hora') else '[]'::jsonb end))
   where v.id = v_version_id;
  update public.cp_cuadrantes q set version_actual = v_numero, actualizado_at = pg_catalog.now()
   where q.id = v_cuadrante.id;
  return jsonb_build_object('cuadranteId', v_cuadrante.id, 'revision', v_numero,
    'estado', 'borrador', 'validoParaPublicar', false, 'conflictos', v_conflictos,
    'coberturaConfigurada',v_cobertura_configurada,'cobertura',v_cobertura,'pausasSinPosicion',v_pausas_sin_posicion,'cambioHorarioPendiente',v_cobertura_cambio_horario,'disponibilidadCambioHorario',v_disponibilidad_cambio_horario,'cualificacionPendiente',true,
    'pendientes',(case when v_cobertura_configurada then '[]'::jsonb else jsonb_build_array('cobertura sin configurar') end)
      || jsonb_build_array('disponibilidad','descansos','jornada contractual','cualificación por puesto')
      || (case when v_pausas_sin_posicion then jsonb_build_array('posición de pausas') else '[]'::jsonb end)
      || (case when v_cobertura_cambio_horario then jsonb_build_array('cobertura en cambio de hora') else '[]'::jsonb end)
      || (case when v_disponibilidad_cambio_horario then jsonb_build_array('disponibilidad en cambio de hora') else '[]'::jsonb end));
end;
$function$;

revoke all on function public.cp_leer_config_local(text, text) from public, anon;
revoke all on function public.cp_guardar_config_local(text, text, bigint, text, smallint, jsonb) from public, anon;
revoke all on function public.cp_leer_equipo_planificacion(text, text, date, date) from public, anon;
revoke all on function public.cp_leer_cuadrante(text, text, date, date) from public, anon;
revoke all on function public.cp_guardar_borrador(text, text, date, date, uuid, integer, jsonb) from public, anon;
grant execute on function public.cp_leer_config_local(text, text) to authenticated;
grant execute on function public.cp_guardar_config_local(text, text, bigint, text, smallint, jsonb) to authenticated;
grant execute on function public.cp_leer_equipo_planificacion(text, text, date, date) to authenticated;
grant execute on function public.cp_leer_cuadrante(text, text, date, date) to authenticated;
grant execute on function public.cp_guardar_borrador(text, text, date, date, uuid, integer, jsonb) to authenticated;

commit;

