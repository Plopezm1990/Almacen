-- CUADRA PRO · Fase 4: descansos y cómputo, solo con datos confirmados.
--
-- Ninguna regla legal ni de convenio se aplica sola. Para que cuente hace falta:
--   * el marco laboral del local confirmado para esas fechas (convenio, categoría
--     del centro, plantilla, contratos revisados, demás condiciones revisadas fuera
--     de CUADRA PRO, vigencia y fuente), y
--   * la regla confirmada para esas fechas, con sus valores, fuente y artículo.
-- Las reglas internas del negocio no necesitan el marco, pero sí estar confirmadas.
-- Solo confirma el Propietario del local (o de todos los locales). El Encargado lee.
-- Cada cambio queda en el historial con quién y cuándo.
--
-- 4A: marco laboral, reglas por local (reutiliza cp_reglas_versiones, que estaba
--     vacía y sin uso), lectura, guardado y reglas aplicables de un periodo.
-- Datos de prueba: tests/cuadra-pro-db/descansos-fase4.sql (nunca QA ni producción).

do $preflight$
begin
  if to_regprocedure('private.cp_validar_version_base(uuid)') is null
     or to_regprocedure('private.cp_ausencias_personal(text,text[],date,date)') is null
     or to_regprocedure('private.cp_fecha_segura(text)') is null then
    raise exception 'cuadra_fase4_requiere_fase3_ausencias';
  end if;
  if to_regclass('public.cp_reglas_versiones') is null then
    raise exception 'cuadra_fase4_requiere_reglas_versiones';
  end if;
  if exists (select 1 from public.cp_reglas_versiones) then
    -- La tabla no se usaba. Si tuviera filas, alguien la habría rellenado a mano:
    -- hay que revisarlas antes de darles un local y un significado.
    raise exception 'cuadra_fase4_reglas_versiones_con_datos';
  end if;
end
$preflight$;

------------------------------------------------------------------ marco laboral del local
create table if not exists public.cp_marco_laboral_local (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete restrict,
  local_id text not null references public.locales(id) on delete restrict,
  vigente_desde date not null,
  vigente_hasta date,
  convenio text not null check (char_length(btrim(convenio)) between 3 and 200),
  convenio_codigo text check (convenio_codigo is null or char_length(convenio_codigo) <= 40),
  categoria_centro text not null check (char_length(btrim(categoria_centro)) between 2 and 120),
  plantilla_centro integer not null check (plantilla_centro between 1 and 100000),
  contratos_revisados boolean not null,
  otras_condiciones_revisadas boolean not null,
  fuente text not null check (char_length(btrim(fuente)) between 3 and 300),
  nota text check (nota is null or char_length(nota) <= 300),
  estado text not null check (estado in ('confirmado','retirado')),
  revision bigint not null default 1 check (revision >= 1),
  confirmado_por uuid not null,
  confirmado_at timestamptz not null default now(),
  actualizado_at timestamptz not null default now(),
  check (vigente_hasta is null or vigente_hasta >= vigente_desde),
  check (estado <> 'confirmado' or (contratos_revisados and otras_condiciones_revisadas))
);
create index if not exists cp_marco_laboral_local_fechas
  on public.cp_marco_laboral_local (empresa_id, local_id, vigente_desde);

------------------------------------------------------------------ reglas por local
alter table public.cp_reglas_versiones
  add column if not exists local_id text references public.locales(id) on delete restrict,
  add column if not exists nota text check (nota is null or char_length(nota) <= 300),
  add column if not exists revision bigint not null default 1 check (revision >= 1),
  add column if not exists confirmado_por uuid,
  add column if not exists confirmado_at timestamptz,
  add column if not exists actualizado_at timestamptz not null default now();
alter table public.cp_reglas_versiones
  drop constraint if exists cp_reglas_versiones_empresa_id_codigo_vigente_desde_key;
alter table public.cp_reglas_versiones
  add constraint cp_reglas_versiones_local_requerido check (local_id is not null and vigente_desde is not null),
  add constraint cp_reglas_versiones_ambito_local check (ambito in ('legal','convenio','interna')),
  add constraint cp_reglas_versiones_codigo_catalogo check (codigo in
    ('descanso_entre_jornadas','jornada_diaria_maxima','pausa_jornada_continuada','descanso_semanal','computo_ausencias')),
  add constraint cp_reglas_versiones_confirmada check (aplicabilidad = 'pendiente' or (confirmado_por is not null and confirmado_at is not null));
create index if not exists cp_reglas_versiones_local_codigo
  on public.cp_reglas_versiones (empresa_id, local_id, codigo, vigente_desde);

------------------------------------------------------------------ historial
create table if not exists public.cp_reglas_laborales_historial (
  id bigint generated always as identity primary key,
  empresa_id text not null references public.empresas(id) on delete restrict,
  local_id text not null references public.locales(id) on delete restrict,
  tipo text not null check (tipo in ('marco','regla')),
  objeto_id uuid not null,
  revision bigint not null,
  actor_id uuid not null,
  anterior jsonb,
  nuevo jsonb not null,
  creado_at timestamptz not null default now()
);
create index if not exists cp_reglas_laborales_historial_objeto
  on public.cp_reglas_laborales_historial (objeto_id, revision);
create index if not exists cp_reglas_laborales_historial_local
  on public.cp_reglas_laborales_historial (empresa_id, local_id, creado_at);

alter table public.cp_marco_laboral_local enable row level security;
alter table public.cp_reglas_laborales_historial enable row level security;
revoke all on table public.cp_marco_laboral_local from public, anon, authenticated;
revoke all on table public.cp_reglas_laborales_historial from public, anon, authenticated;
revoke all on table public.cp_reglas_versiones from public, anon, authenticated;

------------------------------------------------------------------ ayudas
-- Solo el Propietario (de todos los locales o de este) confirma reglas laborales,
-- y solo en un local activo.
create or replace function private.cp_puede_confirmar_reglas(p_empresa_id text, p_local_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select (select auth.uid()) is not null
    and private.la_usuario_activo() and not private.plataforma_debe_cambiar_password()
    and private.pm11_local_activo(p_empresa_id, p_local_id)
    and exists (select 1 from public.membresias_usuario m
      where m.user_id = (select auth.uid()) and m.empresa_id = p_empresa_id and m.activo = true
        and m.rol = 'Propietario' and (m.todos_locales = true or m.local_id = p_local_id));
$function$;

create or replace function private.cp_reglas_catalogo()
returns jsonb
language sql
immutable
set search_path = ''
as $function$
  select jsonb_build_array(
    jsonb_build_object('codigo','descanso_entre_jornadas','titulo','Descanso entre jornadas',
      'parametros', jsonb_build_array(jsonb_build_object('clave','minutosMinimos','tipo','minutos','min',60,'max',1440)),
      'referencia', jsonb_build_object('parametros', jsonb_build_object('minutosMinimos',720),
        'fuente','Real Decreto Legislativo 2/2015 (Estatuto de los Trabajadores)','articulo','art. 34.3')),
    jsonb_build_object('codigo','jornada_diaria_maxima','titulo','Jornada diaria máxima',
      'parametros', jsonb_build_array(jsonb_build_object('clave','minutosMaximos','tipo','minutos','min',60,'max',1440)),
      'referencia', jsonb_build_object('parametros', jsonb_build_object('minutosMaximos',540),
        'fuente','Real Decreto Legislativo 2/2015 (Estatuto de los Trabajadores)','articulo','art. 34.3')),
    jsonb_build_object('codigo','pausa_jornada_continuada','titulo','Pausa en jornada continuada',
      'parametros', jsonb_build_array(
        jsonb_build_object('clave','umbralMinutos','tipo','minutos','min',60,'max',720),
        jsonb_build_object('clave','pausaMinutos','tipo','minutos','min',5,'max',180)),
      'referencia', jsonb_build_object('parametros', jsonb_build_object('umbralMinutos',360,'pausaMinutos',15),
        'fuente','Real Decreto Legislativo 2/2015 (Estatuto de los Trabajadores)','articulo','art. 34.4')),
    jsonb_build_object('codigo','descanso_semanal','titulo','Descanso semanal',
      'parametros', jsonb_build_array(
        jsonb_build_object('clave','periodoDias','tipo','opcion','opciones',jsonb_build_array(7,14)),
        jsonb_build_object('clave','diasLibresMinimos','tipo','dias','min',0,'max',14),
        jsonb_build_object('clave','minutosContinuosMinimos','tipo','minutos','min',0,'max',20160)),
      'referencia', jsonb_build_object('parametros', jsonb_build_object('periodoDias',7,'diasLibresMinimos',1,'minutosContinuosMinimos',2160),
        'fuente','Real Decreto Legislativo 2/2015 (Estatuto de los Trabajadores)','articulo','art. 37.1')),
    jsonb_build_object('codigo','computo_ausencias','titulo','Cómputo de ausencias',
      'parametros', jsonb_build_array(
        jsonb_build_object('clave','diasLaborablesSemana','tipo','dias','min',1,'max',7),
        jsonb_build_object('clave','formacionComputa','tipo','si_no')),
      'referencia', null)
  );
$function$;

-- Un número entero dentro del rango, o null si no lo es (ni texto ni decimales).
create or replace function private.cp_entero_json(p jsonb, p_clave text, p_min integer, p_max integer)
returns integer
language sql
immutable
set search_path = ''
as $function$
  select case when jsonb_typeof(p -> p_clave) = 'number'
                and (p ->> p_clave)::numeric = trunc((p ->> p_clave)::numeric)
                and (p ->> p_clave)::numeric between p_min and p_max
              then (p ->> p_clave)::integer end;
$function$;

create or replace function private.cp_regla_parametros_validos(p_codigo text, p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $function$
declare v_claves text[];
begin
  if p is null or jsonb_typeof(p) <> 'object' then return false; end if;
  select coalesce(array_agg(k order by k), '{}') into v_claves from jsonb_object_keys(p) k;
  if p_codigo = 'descanso_entre_jornadas' then
    return v_claves = array['minutosMinimos'] and private.cp_entero_json(p,'minutosMinimos',60,1440) is not null;
  elsif p_codigo = 'jornada_diaria_maxima' then
    return v_claves = array['minutosMaximos'] and private.cp_entero_json(p,'minutosMaximos',60,1440) is not null;
  elsif p_codigo = 'pausa_jornada_continuada' then
    return v_claves = array['pausaMinutos','umbralMinutos']
      and private.cp_entero_json(p,'umbralMinutos',60,720) is not null
      and private.cp_entero_json(p,'pausaMinutos',5,180) is not null;
  elsif p_codigo = 'descanso_semanal' then
    if v_claves <> array['diasLibresMinimos','minutosContinuosMinimos','periodoDias']
       or coalesce(private.cp_entero_json(p,'periodoDias',7,14), 0) not in (7,14) then
      return false;
    end if;
    return private.cp_entero_json(p,'diasLibresMinimos',0,(p->>'periodoDias')::integer) is not null
      and private.cp_entero_json(p,'minutosContinuosMinimos',0,(p->>'periodoDias')::integer * 1440) is not null
      and (private.cp_entero_json(p,'diasLibresMinimos',1,14) is not null
           or private.cp_entero_json(p,'minutosContinuosMinimos',1,20160) is not null);
  elsif p_codigo = 'computo_ausencias' then
    return v_claves = array['diasLaborablesSemana','formacionComputa']
      and private.cp_entero_json(p,'diasLaborablesSemana',1,7) is not null
      and jsonb_typeof(p->'formacionComputa') = 'boolean';
  end if;
  return false;
end;
$function$;

create or replace function private.cp_marco_json(m public.cp_marco_laboral_local)
returns jsonb
language sql
stable
set search_path = ''
as $function$
  select jsonb_build_object('id', m.id, 'vigenteDesde', m.vigente_desde, 'vigenteHasta', m.vigente_hasta,
    'convenio', m.convenio, 'convenioCodigo', m.convenio_codigo, 'categoriaCentro', m.categoria_centro,
    'plantillaCentro', m.plantilla_centro, 'contratosRevisados', m.contratos_revisados,
    'otrasCondicionesRevisadas', m.otras_condiciones_revisadas, 'fuente', m.fuente, 'nota', m.nota,
    'estado', m.estado, 'revision', m.revision, 'confirmadoAt', m.confirmado_at);
$function$;

create or replace function private.cp_regla_json(r public.cp_reglas_versiones)
returns jsonb
language sql
stable
set search_path = ''
as $function$
  select jsonb_build_object('id', r.id, 'codigo', r.codigo, 'titulo', r.titulo, 'ambito', r.ambito,
    'aplicabilidad', r.aplicabilidad, 'parametros', r.parametros, 'fuente', r.fuente, 'articulo', r.articulo,
    'nota', r.nota, 'vigenteDesde', r.vigente_desde, 'vigenteHasta', r.vigente_hasta,
    'revision', r.revision, 'confirmadoAt', r.confirmado_at);
$function$;

create or replace function private.cp_texto_json(p jsonb, p_clave text)
returns text
language sql
immutable
set search_path = ''
as $function$
  select case when jsonb_typeof(p -> p_clave) = 'string' then nullif(btrim(p ->> p_clave), '') end;
$function$;

------------------------------------------------------------------ lectura
create or replace function public.cp_leer_reglas_local(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or not private.pm11_puede_ver_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  return jsonb_build_object(
    'puedeConfirmar', private.cp_puede_confirmar_reglas(p_empresa_id, p_local_id),
    'catalogo', private.cp_reglas_catalogo(),
    'noSeComprueba', jsonb_build_array('festivos','jornada anual','nocturnidad','horas extraordinarias','menores de edad'),
    'marcos', coalesce((select jsonb_agg(private.cp_marco_json(m) order by m.vigente_desde desc, m.id)
       from public.cp_marco_laboral_local m where m.empresa_id = p_empresa_id and m.local_id = p_local_id), '[]'::jsonb),
    'reglas', coalesce((select jsonb_agg(private.cp_regla_json(r) order by r.codigo, r.vigente_desde desc, r.id)
       from public.cp_reglas_versiones r where r.empresa_id = p_empresa_id and r.local_id = p_local_id), '[]'::jsonb));
end;
$function$;

------------------------------------------------------------------ guardar el marco
create or replace function public.cp_guardar_marco_laboral(p_empresa_id text, p_local_id text, p_marco jsonb, p_revision_esperada bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_yo uuid := (select auth.uid());
  v_id uuid; v_actual public.cp_marco_laboral_local%rowtype; v_nuevo public.cp_marco_laboral_local%rowtype;
  v_desde date; v_hasta date; v_estado text; v_plantilla integer;
  v_convenio text; v_categoria text; v_fuente text; v_codigo text; v_nota text;
begin
  if v_yo is null or not private.cp_puede_confirmar_reglas(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_marco is null or jsonb_typeof(p_marco) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_marco) k where k not in
       ('id','vigenteDesde','vigenteHasta','convenio','convenioCodigo','categoriaCentro','plantillaCentro',
        'contratosRevisados','otrasCondicionesRevisadas','fuente','nota','estado')) then
    raise exception 'cuadra_marco_invalido';
  end if;
  v_desde := private.cp_fecha_segura(p_marco->>'vigenteDesde');
  v_hasta := private.cp_fecha_segura(p_marco->>'vigenteHasta');
  v_convenio := private.cp_texto_json(p_marco,'convenio');
  v_categoria := private.cp_texto_json(p_marco,'categoriaCentro');
  v_fuente := private.cp_texto_json(p_marco,'fuente');
  v_codigo := private.cp_texto_json(p_marco,'convenioCodigo');
  v_nota := private.cp_texto_json(p_marco,'nota');
  v_plantilla := private.cp_entero_json(p_marco,'plantillaCentro',1,100000);
  v_estado := coalesce(p_marco->>'estado','confirmado');
  if v_desde is null or (p_marco->>'vigenteHasta' is not null and v_hasta is null) or v_hasta < v_desde
     or v_convenio is null or char_length(v_convenio) not between 3 and 200
     or v_categoria is null or char_length(v_categoria) not between 2 and 120
     or v_fuente is null or char_length(v_fuente) not between 3 and 300
     or char_length(coalesce(v_codigo,'')) > 40 or char_length(coalesce(v_nota,'')) > 300
     or v_plantilla is null or v_estado not in ('confirmado','retirado')
     or jsonb_typeof(p_marco->'contratosRevisados') is distinct from 'boolean'
     or jsonb_typeof(p_marco->'otrasCondicionesRevisadas') is distinct from 'boolean'
     or (p_marco ? 'id' and (p_marco->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'cuadra_marco_invalido';
  end if;
  if v_estado = 'confirmado' and not ((p_marco->>'contratosRevisados')::boolean and (p_marco->>'otrasCondicionesRevisadas')::boolean) then
    raise exception 'cuadra_marco_confirmaciones_requeridas';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('cuadra:reglas:' || p_empresa_id || ':' || p_local_id, 0));
  v_id := nullif(p_marco->>'id','')::uuid;
  if v_id is not null then
    select * into v_actual from public.cp_marco_laboral_local m
     where m.id = v_id and m.empresa_id = p_empresa_id and m.local_id = p_local_id for update;
    if not found then raise exception 'cuadra_marco_no_encontrado'; end if;
    if v_actual.revision is distinct from p_revision_esperada then raise exception 'cuadra_revision_desactualizada'; end if;
  elsif coalesce(p_revision_esperada, 0) <> 0 then
    raise exception 'cuadra_revision_desactualizada';
  end if;
  if v_estado = 'confirmado' and exists (
      select 1 from public.cp_marco_laboral_local m
       where m.empresa_id = p_empresa_id and m.local_id = p_local_id and m.estado = 'confirmado'
         and m.id is distinct from v_id
         and daterange(m.vigente_desde, m.vigente_hasta, '[]') && daterange(v_desde, v_hasta, '[]')) then
    raise exception 'cuadra_marco_solapado';
  end if;

  if v_id is null then
    insert into public.cp_marco_laboral_local (empresa_id, local_id, vigente_desde, vigente_hasta, convenio, convenio_codigo,
      categoria_centro, plantilla_centro, contratos_revisados, otras_condiciones_revisadas, fuente, nota, estado,
      revision, confirmado_por, confirmado_at, actualizado_at)
    values (p_empresa_id, p_local_id, v_desde, v_hasta, v_convenio, v_codigo, v_categoria, v_plantilla,
      (p_marco->>'contratosRevisados')::boolean, (p_marco->>'otrasCondicionesRevisadas')::boolean, v_fuente, v_nota, v_estado,
      1, v_yo, now(), now())
    returning * into v_nuevo;
  else
    update public.cp_marco_laboral_local m set vigente_desde = v_desde, vigente_hasta = v_hasta, convenio = v_convenio,
      convenio_codigo = v_codigo, categoria_centro = v_categoria, plantilla_centro = v_plantilla,
      contratos_revisados = (p_marco->>'contratosRevisados')::boolean,
      otras_condiciones_revisadas = (p_marco->>'otrasCondicionesRevisadas')::boolean,
      fuente = v_fuente, nota = v_nota, estado = v_estado, revision = m.revision + 1,
      confirmado_por = v_yo, confirmado_at = now(), actualizado_at = now()
     where m.id = v_id
    returning * into v_nuevo;
  end if;
  insert into public.cp_reglas_laborales_historial (empresa_id, local_id, tipo, objeto_id, revision, actor_id, anterior, nuevo)
  values (p_empresa_id, p_local_id, 'marco', v_nuevo.id, v_nuevo.revision, v_yo,
    case when v_id is null then null else private.cp_marco_json(v_actual) end, private.cp_marco_json(v_nuevo));
  return jsonb_build_object('marco', private.cp_marco_json(v_nuevo));
end;
$function$;

------------------------------------------------------------------ guardar una regla
create or replace function public.cp_guardar_regla_local(p_empresa_id text, p_local_id text, p_regla jsonb, p_revision_esperada bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_yo uuid := (select auth.uid());
  v_id uuid; v_actual public.cp_reglas_versiones%rowtype; v_nuevo public.cp_reglas_versiones%rowtype;
  v_codigo text; v_titulo text; v_ambito text; v_aplic text; v_param jsonb;
  v_fuente text; v_articulo text; v_nota text; v_desde date; v_hasta date;
begin
  if v_yo is null or not private.cp_puede_confirmar_reglas(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_regla is null or jsonb_typeof(p_regla) <> 'object' then raise exception 'cuadra_regla_invalida'; end if;
  v_codigo := p_regla->>'codigo';
  select x->>'titulo' into v_titulo from jsonb_array_elements(private.cp_reglas_catalogo()) x where x->>'codigo' = v_codigo;
  if v_titulo is null then raise exception 'cuadra_regla_desconocida'; end if;
  if exists (select 1 from jsonb_object_keys(p_regla) k where k not in
       ('id','codigo','ambito','aplicabilidad','parametros','fuente','articulo','nota','vigenteDesde','vigenteHasta')) then
    raise exception 'cuadra_regla_invalida';
  end if;
  v_ambito := p_regla->>'ambito';
  v_aplic := coalesce(p_regla->>'aplicabilidad','pendiente');
  v_param := coalesce(p_regla->'parametros','{}'::jsonb);
  v_fuente := private.cp_texto_json(p_regla,'fuente');
  v_articulo := private.cp_texto_json(p_regla,'articulo');
  v_nota := private.cp_texto_json(p_regla,'nota');
  v_desde := private.cp_fecha_segura(p_regla->>'vigenteDesde');
  v_hasta := private.cp_fecha_segura(p_regla->>'vigenteHasta');
  if v_ambito is null or v_ambito not in ('legal','convenio','interna')
     or v_aplic not in ('verificada','pendiente','no_aplicable')
     or jsonb_typeof(v_param) <> 'object'
     or v_desde is null or (p_regla->>'vigenteHasta' is not null and v_hasta is null) or v_hasta < v_desde
     or char_length(coalesce(v_fuente,'')) > 300 or char_length(coalesce(v_articulo,'')) > 120
     or char_length(coalesce(v_nota,'')) > 300
     or (p_regla ? 'id' and (p_regla->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'cuadra_regla_invalida';
  end if;
  if v_aplic = 'verificada' then
    if v_fuente is null or (v_ambito in ('legal','convenio') and v_articulo is null) then
      raise exception 'cuadra_regla_fuente_requerida';
    end if;
    if not private.cp_regla_parametros_validos(v_codigo, v_param) then
      raise exception 'cuadra_regla_parametros_invalidos';
    end if;
  elsif v_aplic = 'no_aplicable' then
    if v_nota is null then raise exception 'cuadra_regla_motivo_requerido'; end if;
    v_param := '{}'::jsonb;
  elsif v_param <> '{}'::jsonb and not private.cp_regla_parametros_validos(v_codigo, v_param) then
    raise exception 'cuadra_regla_parametros_invalidos';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('cuadra:reglas:' || p_empresa_id || ':' || p_local_id, 0));
  v_id := nullif(p_regla->>'id','')::uuid;
  if v_id is not null then
    select * into v_actual from public.cp_reglas_versiones r
     where r.id = v_id and r.empresa_id = p_empresa_id and r.local_id = p_local_id for update;
    if not found then raise exception 'cuadra_regla_no_encontrada'; end if;
    if v_actual.revision is distinct from p_revision_esperada then raise exception 'cuadra_revision_desactualizada'; end if;
    if v_actual.codigo <> v_codigo then raise exception 'cuadra_regla_invalida'; end if;
  elsif coalesce(p_revision_esperada, 0) <> 0 then
    raise exception 'cuadra_revision_desactualizada';
  end if;
  if exists (select 1 from public.cp_reglas_versiones r
       where r.empresa_id = p_empresa_id and r.local_id = p_local_id and r.codigo = v_codigo
         and r.id is distinct from v_id
         and daterange(r.vigente_desde, r.vigente_hasta, '[]') && daterange(v_desde, v_hasta, '[]')) then
    raise exception 'cuadra_regla_solapada';
  end if;

  if v_id is null then
    insert into public.cp_reglas_versiones (empresa_id, local_id, ambito, codigo, titulo, parametros, fuente, articulo,
      aplicabilidad, vigente_desde, vigente_hasta, nota, revision, confirmado_por, confirmado_at, actualizado_at)
    values (p_empresa_id, p_local_id, v_ambito, v_codigo, v_titulo, v_param, v_fuente, v_articulo,
      v_aplic, v_desde, v_hasta, v_nota, 1,
      case when v_aplic <> 'pendiente' then v_yo end, case when v_aplic <> 'pendiente' then now() end, now())
    returning * into v_nuevo;
  else
    update public.cp_reglas_versiones r set ambito = v_ambito, parametros = v_param, fuente = v_fuente,
      articulo = v_articulo, aplicabilidad = v_aplic, vigente_desde = v_desde, vigente_hasta = v_hasta,
      nota = v_nota, revision = r.revision + 1,
      confirmado_por = case when v_aplic <> 'pendiente' then v_yo end,
      confirmado_at = case when v_aplic <> 'pendiente' then now() end, actualizado_at = now()
     where r.id = v_id
    returning * into v_nuevo;
  end if;
  insert into public.cp_reglas_laborales_historial (empresa_id, local_id, tipo, objeto_id, revision, actor_id, anterior, nuevo)
  values (p_empresa_id, p_local_id, 'regla', v_nuevo.id, v_nuevo.revision, v_yo,
    case when v_id is null then null else private.cp_regla_json(v_actual) end, private.cp_regla_json(v_nuevo));
  return jsonb_build_object('regla', private.cp_regla_json(v_nuevo));
end;
$function$;

------------------------------------------------------------------ reglas aplicables de un periodo
-- Sin comprobar permisos: la usan el validador y la lectura pública de abajo.
-- Una regla cuenta un día si está confirmada («verificada» o «no_aplicable») y vigente ese día
-- y, si es legal o de convenio, además hay un marco confirmado que cubre ese día.
create or replace function private.cp_reglas_aplicables(p_empresa_id text, p_local_id text, p_ini date, p_fin date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  with dias as (
    select d::date as dia from generate_series(p_ini, p_fin, interval '1 day') d
  ), marco_dia as (
    select x.dia, exists (select 1 from public.cp_marco_laboral_local m
        where m.empresa_id = p_empresa_id and m.local_id = p_local_id and m.estado = 'confirmado'
          and x.dia >= m.vigente_desde and (m.vigente_hasta is null or x.dia <= m.vigente_hasta)) as con_marco
      from dias x
  ), cubre as (
    select md.dia, r.id, r.codigo, r.ambito, r.aplicabilidad, r.parametros, r.vigente_desde
      from marco_dia md
      join public.cp_reglas_versiones r
        on r.empresa_id = p_empresa_id and r.local_id = p_local_id and r.aplicabilidad in ('verificada','no_aplicable')
       and md.dia >= r.vigente_desde and (r.vigente_hasta is null or md.dia <= r.vigente_hasta)
       and (r.ambito = 'interna' or md.con_marco)
  ), tramos as (
    select c.id, c.codigo, c.ambito, c.aplicabilidad, c.parametros, c.vigente_desde, min(c.dia) as desde, max(c.dia) as hasta
      from (select c.*, c.dia - (row_number() over (partition by c.id order by c.dia))::integer as grupo from cubre c) c
     group by c.id, c.codigo, c.ambito, c.aplicabilidad, c.parametros, c.vigente_desde, c.grupo
  )
  select jsonb_build_object(
    'desde', p_ini, 'hasta', p_fin,
    'marcoCompleto', not exists (select 1 from marco_dia where not con_marco),
    'reglas', coalesce((select jsonb_agg(jsonb_build_object('reglaId', t.id, 'codigo', t.codigo, 'ambito', t.ambito,
        'parametros', t.parametros, 'desde', t.desde, 'hasta', t.hasta, 'vigenteDesde', t.vigente_desde)
        order by t.codigo, t.desde)
        from tramos t where t.aplicabilidad = 'verificada'), '[]'::jsonb),
    'noAplicables', coalesce((select jsonb_agg(jsonb_build_object('reglaId', t.id, 'codigo', t.codigo,
        'desde', t.desde, 'hasta', t.hasta) order by t.codigo, t.desde)
        from tramos t where t.aplicabilidad = 'no_aplicable'), '[]'::jsonb),
    'pendientes', to_jsonb(array(
        select k.codigo from jsonb_array_elements(private.cp_reglas_catalogo()) c, lateral (select c->>'codigo' as codigo) k
         where exists (select 1 from dias x where not exists (select 1 from cubre cu where cu.dia = x.dia and cu.codigo = k.codigo))
        union all
        select 'marco' where exists (select 1 from marco_dia where not con_marco)))
  );
$function$;

create or replace function public.cp_leer_reglas_aplicables(p_empresa_id text, p_local_id text, p_desde date, p_hasta date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or not private.pm11_puede_ver_personal(p_empresa_id, p_local_id) then
    raise exception 'cuadra_local_no_autorizado';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 92 then
    raise exception 'cuadra_periodo_invalido';
  end if;
  return private.cp_reglas_aplicables(p_empresa_id, p_local_id, p_desde, p_hasta);
end;
$function$;

------------------------------------------------------------------ permisos de las funciones
revoke all on function private.cp_puede_confirmar_reglas(text,text) from public, anon, authenticated;
revoke all on function private.cp_reglas_catalogo() from public, anon, authenticated;
revoke all on function private.cp_entero_json(jsonb,text,integer,integer) from public, anon, authenticated;
revoke all on function private.cp_regla_parametros_validos(text,jsonb) from public, anon, authenticated;
revoke all on function private.cp_marco_json(public.cp_marco_laboral_local) from public, anon, authenticated;
revoke all on function private.cp_regla_json(public.cp_reglas_versiones) from public, anon, authenticated;
revoke all on function private.cp_texto_json(jsonb,text) from public, anon, authenticated;
revoke all on function private.cp_reglas_aplicables(text,text,date,date) from public, anon, authenticated;
revoke all on function public.cp_leer_reglas_local(text,text) from public, anon;
revoke all on function public.cp_guardar_marco_laboral(text,text,jsonb,bigint) from public, anon;
revoke all on function public.cp_guardar_regla_local(text,text,jsonb,bigint) from public, anon;
revoke all on function public.cp_leer_reglas_aplicables(text,text,date,date) from public, anon;
grant execute on function public.cp_leer_reglas_local(text,text) to authenticated;
grant execute on function public.cp_guardar_marco_laboral(text,text,jsonb,bigint) to authenticated;
grant execute on function public.cp_guardar_regla_local(text,text,jsonb,bigint) to authenticated;
grant execute on function public.cp_leer_reglas_aplicables(text,text,date,date) to authenticated;

------------------------------------------------------------------ 4B: validador con las reglas confirmadas
-- El validador de la fase 3 pasa a private.cp_validar_version_ausencias y se envuelve.
-- Solo se comprueban las reglas confirmadas que cubren cada día (ver cp_reglas_aplicables).
-- Cuentan los tramos de este borrador y los publicados de otros cuadrantes de la empresa.
do $renombrar$
begin
  if to_regprocedure('private.cp_validar_version_ausencias(uuid)') is null then
    alter function private.cp_validar_version(uuid) rename to cp_validar_version_ausencias;
  end if;
end
$renombrar$;
revoke all on function private.cp_validar_version_ausencias(uuid) from public, anon, authenticated;

create or replace function private.cp_validar_version(p_version_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_base jsonb; v_q public.cp_cuadrantes%rowtype; v_empresa text; v_local text; v_ini date; v_fin date; v_tz text;
  v_apl jsonb; v_ext jsonb; v_personas text[];
  v_nuevos jsonb; v_horas jsonb; v_computadas jsonb; v_conflictos jsonb; v_pendientes jsonb; v_reglas_pend jsonb;
  v_rojos integer; v_naranjas integer; v_azules integer; v_reglas_legales text;
begin
  v_base := private.cp_validar_version_ausencias(p_version_id);
  select q.* into v_q from public.cp_versiones v join public.cp_cuadrantes q on q.id = v.cuadrante_id where v.id = p_version_id;
  v_empresa := v_q.empresa_id; v_local := v_q.local_id; v_ini := v_q.fecha_inicio; v_fin := v_q.fecha_fin;
  select c.zona_horaria into v_tz from public.cp_config_local c where c.empresa_id = v_empresa and c.local_id = v_local;
  v_tz := coalesce(v_tz, 'Europe/Madrid');
  v_apl := private.cp_reglas_aplicables(v_empresa, v_local, v_ini, v_fin);
  -- Margen de 13 días a cada lado: jornadas vecinas y periodos de descanso de hasta 14 días.
  v_ext := private.cp_reglas_aplicables(v_empresa, v_local, v_ini - 13, v_fin + 13);
  select coalesce(array_agg(distinct a.empleado_id), '{}'::text[]) into v_personas
    from public.cp_asignaciones a where a.version_id = p_version_id;

  with piezas as (
    select r->>'codigo' as codigo, (r->>'desde')::date as desde, (r->>'hasta')::date as hasta,
           r->'parametros' as p, (r->>'reglaId')::uuid as regla_id
      from jsonb_array_elements(coalesce(v_ext->'reglas','[]'::jsonb)) r
  ), publicados as (
    select q2.id, q2.local_id, q2.fecha_inicio, q2.fecha_fin, v2.id as version_id
      from public.cp_cuadrantes q2
      join public.cp_versiones v2 on v2.id = q2.version_publicada_id and v2.cuadrante_id = q2.id and v2.estado = 'publicada'
     where q2.empresa_id = v_empresa and q2.estado = 'publicado' and q2.id <> v_q.id
       and q2.fecha_inicio <= v_fin + 14 and q2.fecha_fin >= v_ini - 14
  ), tr as (
    select a.empleado_id, a.fecha, t.inicio, t.fin, t.minutos_efectivos, t.pausa_minutos, true as propio
      from public.cp_asignaciones a join public.cp_asignacion_tramos t on t.asignacion_id = a.id
     where a.version_id = p_version_id and a.estado in ('asignado','formacion')
    union all
    select a.empleado_id, a.fecha, t.inicio, t.fin, t.minutos_efectivos, t.pausa_minutos, false
      from publicados pb
      join public.cp_asignaciones a on a.version_id = pb.version_id and a.estado in ('asignado','formacion')
      join public.cp_asignacion_tramos t on t.asignacion_id = a.id
     where a.empleado_id = any(v_personas) and a.fecha between v_ini - 14 and v_fin + 14
  ), jo as (
    select tr.empleado_id, tr.fecha, min(tr.inicio) as inicio, max(tr.fin) as fin,
           sum(tr.minutos_efectivos)::integer as efectivos, bool_or(tr.propio) as propio
      from tr group by tr.empleado_id, tr.fecha
  ), pares as (
    select jo.*, lead(jo.inicio) over w as sig_inicio, lead(jo.fecha) over w as sig_fecha, lead(jo.propio) over w as sig_propio
      from jo window w as (partition by jo.empleado_id order by jo.inicio)
  ), av_descanso as (
    select jsonb_build_object('codigo','descanso_entre_jornadas_insuficiente','severidad','rojo',
             'empleadoId',p.empleado_id,'fecha',p.sig_fecha,
             'minutosDescanso',(extract(epoch from p.sig_inicio - p.fin) / 60)::integer,
             'minutosMinimos',(pz.p->>'minutosMinimos')::integer,
             'texto','Entre esta jornada y la anterior hay menos descanso que el mínimo confirmado para el local.') as aviso,
           p.empleado_id, p.sig_fecha as fecha, 1 as orden
      from pares p
      join piezas pz on pz.codigo = 'descanso_entre_jornadas'
       and (case when p.sig_propio then p.sig_fecha else p.fecha end) between pz.desde and pz.hasta
     where p.sig_inicio is not null and (p.propio or p.sig_propio) and p.sig_inicio >= p.fin
       and extract(epoch from p.sig_inicio - p.fin) / 60 < (pz.p->>'minutosMinimos')::integer
       and (case when p.sig_propio then p.sig_fecha else p.fecha end) between v_ini and v_fin
  ), av_jornada as (
    select jsonb_build_object('codigo','jornada_diaria_superada','severidad','rojo','empleadoId',jo.empleado_id,'fecha',jo.fecha,
             'minutosEfectivos',jo.efectivos,'minutosMaximos',(pz.p->>'minutosMaximos')::integer,
             'texto','La jornada de este día supera el máximo de trabajo efectivo confirmado para el local.'),
           jo.empleado_id, jo.fecha, 2
      from jo join piezas pz on pz.codigo = 'jornada_diaria_maxima' and jo.fecha between pz.desde and pz.hasta
     where jo.propio and jo.efectivos > (pz.p->>'minutosMaximos')::integer
  ), tp as (
    select t.empleado_id, t.fecha, t.inicio, t.fin, t.pausa_minutos,
           (pz.p->>'umbralMinutos')::integer as umbral, (pz.p->>'pausaMinutos')::integer as pausa
      from tr t
      join jo on jo.empleado_id = t.empleado_id and jo.fecha = t.fecha and jo.propio
      join piezas pz on pz.codigo = 'pausa_jornada_continuada' and t.fecha between pz.desde and pz.hasta
  ), tp2 as (
    select tp.*, extract(epoch from tp.inicio - lag(tp.fin) over w) / 60 as hueco
      from tp window w as (partition by tp.empleado_id, tp.fecha order by tp.inicio)
  ), tp3 as (
    select tp2.*, sum(case when tp2.hueco is null or tp2.hueco >= tp2.pausa then 1 else 0 end)
             over (partition by tp2.empleado_id, tp2.fecha order by tp2.inicio) as bloque
      from tp2
  ), bloques as (
    select tp3.empleado_id, tp3.fecha, tp3.bloque, min(tp3.umbral) as umbral, min(tp3.pausa) as pausa,
           (extract(epoch from max(tp3.fin) - min(tp3.inicio)) / 60)::integer as duracion,
           (sum(tp3.pausa_minutos) + sum(case when tp3.hueco is not null and tp3.hueco < tp3.pausa
                                              then greatest(tp3.hueco, 0) else 0 end))::integer as pausas
      from tp3 group by tp3.empleado_id, tp3.fecha, tp3.bloque
  ), av_pausa as (
    select distinct on (b.empleado_id, b.fecha)
           jsonb_build_object('codigo','pausa_insuficiente','severidad','rojo','empleadoId',b.empleado_id,'fecha',b.fecha,
             'minutosBloque',b.duracion,'minutosPausa',b.pausas,'umbralMinutos',b.umbral,'pausaMinutos',b.pausa,
             'texto','Un bloque seguido de trabajo supera el umbral confirmado para el local y no tiene la pausa mínima.') as aviso,
           b.empleado_id, b.fecha, 3 as orden
      from bloques b
     where b.duracion > b.umbral and b.pausas < b.pausa
     order by b.empleado_id, b.fecha, b.duracion desc
  ), semanal as (
    -- Periodos de 7 días (lunes a domingo) o de 14 días contados desde el lunes de la semana
    -- en que empieza la regla, que tocan este cuadrante.
    select pz.regla_id, pz.desde, pz.hasta, pz.p, (pz.p->>'periodoDias')::integer as n,
           (g.d)::date as p0
      from piezas pz
      join public.cp_reglas_versiones rv on rv.id = pz.regla_id
      cross join lateral generate_series(
        (rv.vigente_desde - (extract(isodow from rv.vigente_desde)::integer - 1))::timestamp,
        v_fin::timestamp, make_interval(days => (pz.p->>'periodoDias')::integer)) g(d)
     where pz.codigo = 'descanso_semanal'
       and g.d::date + (pz.p->>'periodoDias')::integer - 1 >= v_ini
  ), periodos as (
    -- Un periodo se comprueba si la misma regla lo cubre entero y todos sus días se conocen
    -- (están en este cuadrante o en uno publicado del local).
    select distinct on (s.p0, s.n) s.*,
           s.p0 >= s.desde and s.p0 + s.n - 1 <= s.hasta as cubierto,
           not exists (select 1 from generate_series(s.p0::timestamp, (s.p0 + s.n - 1)::timestamp, interval '1 day') d
                        where not (d::date between v_ini and v_fin)
                          and not exists (select 1 from publicados pb where pb.local_id = v_local
                                           and d::date between pb.fecha_inicio and pb.fecha_fin)) as conocido
      from semanal s
     order by s.p0, s.n, (s.p0 >= s.desde and s.p0 + s.n - 1 <= s.hasta) desc
  ), av_semanal_periodo as (
    select jsonb_build_object('codigo','descanso_semanal_sin_comprobar','severidad','azul','fecha',pe.p0,
             'semanaInicio',pe.p0,'semanaFin',pe.p0 + pe.n - 1,
             'motivo',case when not pe.cubierto then 'regla_parcial' else 'periodo_incompleto' end,
             'texto',case when not pe.cubierto
               then 'La regla de descanso semanal empieza, cambia o termina dentro de este periodo; no se comprueba.'
               else 'El periodo de descanso semanal no cabe entero en este cuadrante ni en cuadrantes publicados del local; no se comprueba.' end) as aviso,
           null::text as empleado_id, pe.p0 as fecha, 4 as orden
      from periodos pe where not (pe.cubierto and pe.conocido)
  ), ausentes as (
    select pe.p0, pe.n, x.empleado_id
      from periodos pe cross join unnest(v_personas) x(empleado_id)
     where pe.cubierto and pe.conocido
       and (exists (select 1 from public.cp_asignaciones a
                     where a.empleado_id = x.empleado_id and a.estado in ('vacaciones','baja','ausencia')
                       and a.fecha between pe.p0 and pe.p0 + pe.n - 1
                       and (a.version_id = p_version_id or a.version_id in (select pb.version_id from publicados pb)))
            or exists (select 1 from private.cp_ausencias_personal(v_empresa, array[x.empleado_id], pe.p0, pe.p0 + pe.n - 1)))
  ), medidas as (
    select pe.p0, pe.n, (pe.p->>'diasLibresMinimos')::integer as libres_min,
           (pe.p->>'minutosContinuosMinimos')::integer as continuos_min, x.empleado_id,
           pe.n - (select count(distinct t.fecha) from tr t
                    where t.empleado_id = x.empleado_id and t.fecha between pe.p0 and pe.p0 + pe.n - 1)::integer as libres,
           (select max(h.minutos) from (
              -- Huecos sin trabajo dentro de la ventana del periodo, en la hora del local.
              select (extract(epoch from greatest(i.inicio - coalesce(i.fin_previo, i.w0), interval '0')) / 60)::integer as minutos
                from (select greatest(t.inicio, w.w0) as inicio, w.w0,
                             max(least(t.fin, w.w1)) over (order by t.inicio rows between unbounded preceding and 1 preceding) as fin_previo
                        from tr t,
                             lateral (select (pe.p0::timestamp at time zone v_tz) as w0,
                                             ((pe.p0 + pe.n)::timestamp at time zone v_tz) as w1) w
                       where t.empleado_id = x.empleado_id and t.fin > w.w0 and t.inicio < w.w1) i
              union all
              select (extract(epoch from w.w1 - coalesce(max(least(t.fin, w.w1)), w.w0)) / 60)::integer
                from (select (pe.p0::timestamp at time zone v_tz) as w0, ((pe.p0 + pe.n)::timestamp at time zone v_tz) as w1) w
                left join tr t on t.empleado_id = x.empleado_id and t.fin > w.w0 and t.inicio < w.w1
               group by w.w0, w.w1) h) as continuos
      from periodos pe cross join unnest(v_personas) x(empleado_id)
     where pe.cubierto and pe.conocido
  ), av_semanal as (
    select jsonb_build_object('codigo','descanso_semanal_insuficiente','severidad','rojo','empleadoId',m.empleado_id,
             'fecha',m.p0,'semanaInicio',m.p0,'semanaFin',m.p0 + m.n - 1,
             'diasLibres',m.libres,'diasLibresMinimos',m.libres_min,
             'minutosContinuos',m.continuos,'minutosContinuosMinimos',m.continuos_min,
             'texto','El periodo no llega a los días libres o al descanso seguido mínimos confirmados para el local.') as aviso,
           m.empleado_id, m.p0 as fecha, 6 as orden
      from medidas m where m.libres < m.libres_min or m.continuos < m.continuos_min
  ), av_semanal_ausencia as (
    -- Los días de ausencia cuentan como días sin trabajo. Si aun así falta descanso, es rojo (arriba).
    -- Si no, no se puede asegurar que esos días valgan como descanso: se informa en azul.
    select jsonb_build_object('codigo','descanso_semanal_sin_comprobar','severidad','azul','empleadoId',au.empleado_id,
             'fecha',au.p0,'semanaInicio',au.p0,'semanaFin',au.p0 + au.n - 1,'motivo','ausencias',
             'texto','El periodo tiene días de ausencia; no se puede asegurar que cuenten como descanso semanal.') as aviso,
           au.empleado_id, au.p0 as fecha, 5 as orden
      from ausentes au
     where not exists (select 1 from medidas m where m.p0 = au.p0 and m.n = au.n and m.empleado_id = au.empleado_id
                         and (m.libres < m.libres_min or m.continuos < m.continuos_min))
  ), todos as (
    select * from av_descanso union all select * from av_jornada union all select * from av_pausa
    union all select * from av_semanal_periodo union all select * from av_semanal_ausencia union all select * from av_semanal
  )
  select coalesce(jsonb_agg(t.aviso order by t.empleado_id nulls first, t.fecha, t.orden), '[]'::jsonb) into v_nuevos from todos t;

  ------------------------------------------------------------------ cómputo de ausencias
  -- Semanas con ausencias y contrato: cada día de ausencia cuenta el objetivo semanal entre los días
  -- laborables confirmados (como mucho esos días). Igual para todos los tipos, para no revelar cuál es.
  with piezas as (
    select (r->>'desde')::date as desde, (r->>'hasta')::date as hasta, r->'parametros' as p
      from jsonb_array_elements(coalesce(v_ext->'reglas','[]'::jsonb)) r where r->>'codigo' = 'computo_ausencias'
  ), semanas as (
    select h, ord, (h->>'semanaInicio')::date as lunes, h->>'empleadoId' as empleado_id,
           (h->>'minutosPlanificados')::integer as planificados, (h->>'minutosObjetivo')::integer as objetivo,
           (pz.p->>'diasLaborablesSemana')::integer as laborables, (pz.p->>'formacionComputa')::boolean as formacion
      from jsonb_array_elements(coalesce(v_base->'horas','[]'::jsonb)) with ordinality x(h, ord)
      left join piezas pz on (x.h->>'semanaInicio')::date >= pz.desde and (x.h->>'semanaInicio')::date + 6 <= pz.hasta
  ), calculadas as (
    select s.*,
           least(s.laborables, (select count(*) from generate_series(s.lunes::timestamp, (s.lunes + 6)::timestamp, interval '1 day') d
              where exists (select 1 from public.cp_asignaciones a where a.version_id = p_version_id and a.empleado_id = s.empleado_id
                              and a.fecha = d::date
                              and (a.estado in ('vacaciones','baja','ausencia') or (a.estado = 'formacion' and s.formacion)))
                 or (exists (select 1 from private.cp_ausencias_personal(v_empresa, array[s.empleado_id], d::date, d::date))
                     and not exists (select 1 from public.cp_asignaciones a where a.version_id = p_version_id
                                       and a.empleado_id = s.empleado_id and a.fecha = d::date and a.estado in ('asignado','formacion')))
           )::integer) as dias
      from semanas s
     where s.h->>'estado' = 'pendiente_ausencias' and s.objetivo is not null and s.laborables is not null
  ), resultado as (
    select c.*, round(c.dias * c.objetivo::numeric / c.laborables)::integer as minutos_ausencias
      from calculadas c
  )
  select coalesce(jsonb_agg(jsonb_build_object('empleadoId', r.empleado_id, 'semanaInicio', r.lunes,
           'minutosPlanificados', r.planificados, 'minutosObjetivo', r.objetivo, 'minutosAusencias', r.minutos_ausencias,
           'diferencia', r.planificados + r.minutos_ausencias - r.objetivo)), '[]'::jsonb)
    into v_computadas from resultado r;

  select coalesce(jsonb_agg(case when c.x is null then h
           else h || jsonb_build_object('estado', case when (c.x->>'diferencia')::integer > 0 then 'supera'
                                                       when (c.x->>'diferencia')::integer < 0 then 'por_debajo' else 'correcto' end,
                                        'minutosAusencias', (c.x->>'minutosAusencias')::integer,
                                        'diferenciaMinutos', (c.x->>'diferencia')::integer) end order by ord), '[]'::jsonb)
    into v_horas
    from jsonb_array_elements(coalesce(v_base->'horas','[]'::jsonb)) with ordinality x(h, ord)
    left join lateral (select y as x from jsonb_array_elements(v_computadas) y
                        where y->>'empleadoId' = h->>'empleadoId' and y->>'semanaInicio' = h->>'semanaInicio') c on true;

  select coalesce(jsonb_agg(c order by ord), '[]'::jsonb) into v_conflictos
    from jsonb_array_elements(coalesce(v_base->'conflictos','[]'::jsonb)) with ordinality x(c, ord)
   where not (c->>'codigo' = 'computo_ausencias_pendiente' and exists (
       select 1 from jsonb_array_elements(v_computadas) y
        where y->>'empleadoId' = c->>'empleadoId' and y->>'semanaInicio' = c->>'semanaInicio'));
  select v_conflictos || coalesce(jsonb_agg(jsonb_build_object(
           'codigo', case when (y->>'diferencia')::integer > 0 then 'jornada_contrato_superada' else 'jornada_contrato_por_debajo' end,
           'severidad', case when (y->>'diferencia')::integer > 0 then 'naranja' else 'azul' end,
           'empleadoId', y->>'empleadoId', 'fecha', y->>'semanaInicio', 'semanaInicio', y->>'semanaInicio',
           'minutosPlanificados', (y->>'minutosPlanificados')::integer, 'minutosObjetivo', (y->>'minutosObjetivo')::integer,
           'minutosAusencias', (y->>'minutosAusencias')::integer,
           'texto', case when (y->>'diferencia')::integer > 0
             then 'La semana, contando los días de ausencia, suma más horas que el objetivo del contrato.'
             else 'La semana, contando los días de ausencia, suma menos horas que el objetivo del contrato.' end)
           order by y->>'semanaInicio', y->>'empleadoId') filter (where (y->>'diferencia')::integer <> 0), '[]'::jsonb)
    into v_conflictos from jsonb_array_elements(v_computadas) y;
  v_conflictos := v_conflictos || v_nuevos;

  ------------------------------------------------------------------ pendientes
  -- «descansos» y «reglas de convenio» se sustituyen por cada regla que falte confirmar.
  select coalesce(jsonb_agg(x order by ord), '[]'::jsonb) into v_pendientes
    from jsonb_array_elements(coalesce(v_base->'pendientes','[]'::jsonb)) with ordinality p(x, ord)
   where x #>> '{}' not in ('descansos','reglas de convenio');
  select coalesce(jsonb_agg(case c when 'descanso_entre_jornadas' then 'descanso entre jornadas'
                                   when 'jornada_diaria_maxima' then 'jornada diaria máxima'
                                   when 'pausa_jornada_continuada' then 'pausa en jornada continuada'
                                   else 'descanso semanal' end order by o), '[]'::jsonb)
    into v_reglas_pend
    from jsonb_array_elements_text(coalesce(v_apl->'pendientes','[]'::jsonb)) with ordinality p(c, o)
   where c in ('descanso_entre_jornadas','jornada_diaria_maxima','pausa_jornada_continuada','descanso_semanal');
  v_pendientes := v_pendientes || v_reglas_pend
    || case when exists (select 1 from jsonb_array_elements(v_horas) h where h->>'estado' = 'pendiente_ausencias')
            then jsonb_build_array('cómputo de ausencias') else '[]'::jsonb end
    || case when (v_apl->'pendientes') ? 'marco' then jsonb_build_array('marco laboral del local') else '[]'::jsonb end;
  v_reglas_legales := case when jsonb_array_length(coalesce(v_apl->'reglas','[]'::jsonb)) = 0 then 'sin_activar'
                           when jsonb_array_length(v_reglas_pend) = 0 and not ((v_apl->'pendientes') ? 'marco') then 'confirmadas'
                           else 'parciales' end;

  select count(*) filter (where c->>'severidad'='rojo'), count(*) filter (where c->>'severidad'='naranja'),
         count(*) filter (where c->>'severidad'='azul')
    into v_rojos, v_naranjas, v_azules from jsonb_array_elements(v_conflictos) c;

  return v_base || jsonb_build_object(
    'estado',case when v_rojos>0 then 'con_errores' when jsonb_array_length(v_pendientes)>0 then 'pendiente' else 'valido' end,
    'validoParaPublicar',v_rojos=0 and jsonb_array_length(v_pendientes)=0,
    'conflictos',v_conflictos,
    'resumen',jsonb_build_object('rojo',v_rojos,'naranja',v_naranjas,'azul',v_azules),
    'horas',v_horas,
    'reglasLegales',v_reglas_legales,
    'reglasLaborales',jsonb_build_object(
      'marcoCompleto',(v_apl->>'marcoCompleto')::boolean,
      'aplicadas',coalesce((select jsonb_agg(distinct r->>'codigo') from jsonb_array_elements(v_apl->'reglas') r),'[]'::jsonb),
      'noAplicables',coalesce((select jsonb_agg(distinct r->>'codigo') from jsonb_array_elements(v_apl->'noAplicables') r),'[]'::jsonb),
      'pendientes',coalesce((select jsonb_agg(c) from jsonb_array_elements_text(v_apl->'pendientes') c where c <> 'marco'),'[]'::jsonb),
      'noSeComprueba',jsonb_build_array('festivos','jornada anual','nocturnidad','horas extraordinarias','menores de edad')),
    'pendientes',v_pendientes);
end;
$function$;
revoke all on function private.cp_validar_version(uuid) from public, anon, authenticated;
