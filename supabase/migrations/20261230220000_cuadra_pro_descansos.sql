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
    select md.dia, r.id, r.codigo, r.ambito, r.aplicabilidad, r.parametros
      from marco_dia md
      join public.cp_reglas_versiones r
        on r.empresa_id = p_empresa_id and r.local_id = p_local_id and r.aplicabilidad in ('verificada','no_aplicable')
       and md.dia >= r.vigente_desde and (r.vigente_hasta is null or md.dia <= r.vigente_hasta)
       and (r.ambito = 'interna' or md.con_marco)
  ), tramos as (
    select c.id, c.codigo, c.ambito, c.aplicabilidad, c.parametros, min(c.dia) as desde, max(c.dia) as hasta
      from (select c.*, c.dia - (row_number() over (partition by c.id order by c.dia))::integer as grupo from cubre c) c
     group by c.id, c.codigo, c.ambito, c.aplicabilidad, c.parametros, c.grupo
  )
  select jsonb_build_object(
    'desde', p_ini, 'hasta', p_fin,
    'marcoCompleto', not exists (select 1 from marco_dia where not con_marco),
    'reglas', coalesce((select jsonb_agg(jsonb_build_object('reglaId', t.id, 'codigo', t.codigo, 'ambito', t.ambito,
        'parametros', t.parametros, 'desde', t.desde, 'hasta', t.hasta) order by t.codigo, t.desde)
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
