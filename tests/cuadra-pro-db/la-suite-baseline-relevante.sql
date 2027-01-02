-- Fixture de integración para CUADRA PRO.
-- Reproduce sin datos las tablas, restricciones, índices y helpers de autorización
-- que usan las migraciones CUADRA PRO. Contrasta con el esquema alojado de La Suite
-- mediante introspección de solo lectura el 30/12/2026. No es un volcado completo.
-- Debe ejecutarse solo en un proyecto Supabase local desechable.

create schema if not exists private;

create table public.empresas (
  id text primary key,
  nombre text not null,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  datos jsonb not null default '{}'::jsonb,
  tipo_negocio text,
  constraint abc_empresa_tipo_negocio check (
    tipo_negocio is null or tipo_negocio = any(array['BAR','RESTAURANTE','CAFETERIA','PASTELERIA','TIENDA','OTRO']::text[])
  )
);

create table public.locales (
  id text primary key,
  empresa_id text not null references public.empresas(id),
  nombre text not null,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  datos jsonb not null default '{}'::jsonb
);
create index idx_locales_empresa_id on public.locales(empresa_id);
create unique index abc_locales_empresa_id_id_uq on public.locales(empresa_id,id);

create table public.empleados (
  id text primary key,
  empresa_id text not null,
  local_id text not null,
  estado text not null default 'activo',
  nombre text,
  datos jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  baja_at timestamptz,
  reactivado_at timestamptz,
  anonimizado_at timestamptz,
  constraint pm11_empleado_anonimizacion_coherente check (
    (estado = 'anonimizado' and baja_at is not null and anonimizado_at is not null)
    or (estado <> 'anonimizado' and anonimizado_at is null)
  ),
  constraint pm11_empleado_baja_coherente check (estado <> 'inactivo' or baja_at is not null),
  constraint pm11_empleado_empresa_no_vacia check (nullif(btrim(empresa_id),'') is not null),
  constraint pm11_empleado_estado_valido check (estado = any(array['activo','inactivo','anonimizado']::text[])),
  constraint pm11_empleado_id_no_vacio check (nullif(btrim(id),'') is not null),
  constraint pm11_empleado_local_concreto check (
    nullif(btrim(local_id),'') is not null and upper(btrim(local_id)) <> all(array['TODOS','TODOS LOS LOCALES']::text[])
  ),
  constraint pm11_empleado_nombre_segun_estado check (
    (estado = 'anonimizado' and nombre is null)
    or (estado in ('activo','inactivo') and nullif(btrim(nombre),'') is not null)
  ),
  constraint pm11_empleado_reactivacion_coherente check (reactivado_at is null or baja_at is not null)
);
create index pm11_empleados_scope_estado on public.empleados(empresa_id,local_id,estado,id);

create table public.membresias_usuario (
  id bigint primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  empresa_id text not null,
  local_id text,
  todos_locales boolean not null default false,
  rol text not null,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pm12_prod_membresia_empresa check (nullif(btrim(empresa_id),'') is not null),
  constraint pm12_prod_membresia_local check (
    (todos_locales = true and local_id is null)
    or (todos_locales = false and nullif(btrim(local_id),'') is not null)
  )
);
create unique index pm12_prod_membresia_scope
  on public.membresias_usuario(user_id,empresa_id,coalesce(local_id,'__TODOS__'));

create table public.perfiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  rol text not null default 'Básico',
  empleado_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  nombre text,
  activo boolean not null default true,
  constraint perfiles_rol_check check (
    rol = any(array['Propietario','Encargado','Básico','Camarero/a','Cajero/a','Churrero/a']::text[])
  ),
  constraint pm11_perfiles_empleado_no_vacio check (empleado_id is null or nullif(btrim(empleado_id),'') is not null),
  constraint pm11_perfiles_empleado_fk foreign key (empleado_id)
    references public.empleados(id) on update restrict on delete restrict
);
create unique index pm11_perfiles_empleado_unico on public.perfiles(empleado_id) where empleado_id is not null;

create table private.mfa_politica (
  empresa_id text not null,
  rol text not null,
  exigida boolean not null default false,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid,
  primary key (empresa_id,rol)
);
create table private.plataforma_password_pendiente (
  user_id uuid primary key
);

alter table public.empresas enable row level security;
alter table public.locales enable row level security;
alter table public.empleados enable row level security;
alter table public.membresias_usuario enable row level security;
alter table public.perfiles enable row level security;
revoke all on public.empresas,public.locales,public.empleados,public.membresias_usuario,public.perfiles from public,anon,authenticated;

create or replace function private.mfa_exigida_para_uid()
returns boolean language sql stable security definer set search_path to '' as $function$
  select exists (
    select 1 from public.membresias_usuario m
    join private.mfa_politica pol on pol.empresa_id=m.empresa_id and pol.rol=m.rol
    where m.user_id=(select auth.uid()) and m.activo=true and pol.exigida=true
  );
$function$;

create or replace function private.la_usuario_activo()
returns boolean language sql stable security definer set search_path to '' as $function$
  select (select auth.uid()) is not null
    and exists(select 1 from public.membresias_usuario m where m.user_id=(select auth.uid()) and m.activo=true)
    and not exists(select 1 from public.perfiles p where p.user_id=(select auth.uid()) and p.activo=false)
    and not exists(
      select 1 from public.perfiles p join public.empleados e on e.id=p.empleado_id
      where p.user_id=(select auth.uid()) and e.estado is distinct from 'activo'
    )
    and (not private.mfa_exigida_para_uid() or coalesce((select auth.jwt()->>'aal'),'aal1')='aal2');
$function$;

create or replace function private.la_tiene_empresa(p_empresa text)
returns boolean language sql stable security definer set search_path to 'public','auth','private','pg_temp' as $function$
  select private.la_usuario_activo()
    and nullif(btrim(p_empresa),'') is not null
    and exists(select 1 from public.membresias_usuario m
      where m.user_id=(select auth.uid()) and m.empresa_id=p_empresa and m.activo=true);
$function$;

create or replace function private.la_tiene_local(p_empresa text,p_local text)
returns boolean language sql stable security definer set search_path to 'public','auth','private','pg_temp' as $function$
  select private.la_usuario_activo()
    and nullif(btrim(p_empresa),'') is not null
    and nullif(btrim(p_local),'') is not null
    and upper(btrim(p_local)) <> 'TODOS'
    and exists(select 1 from public.membresias_usuario m
      where m.user_id=(select auth.uid()) and m.empresa_id=p_empresa and m.activo=true
        and (m.todos_locales=true or m.local_id=p_local));
$function$;

create or replace function private.plataforma_debe_cambiar_password(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path to '' as $function$
  select exists(select 1 from private.plataforma_password_pendiente where user_id=p_user);
$function$;

create or replace function private.pm11_local_pertenece_empresa(p_empresa_id text,p_local_id text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select nullif(btrim(p_empresa_id),'') is not null and nullif(btrim(p_local_id),'') is not null
    and upper(btrim(p_local_id)) not in ('TODOS','TODOS LOS LOCALES')
    and exists(select 1 from public.locales l where l.id=p_local_id and l.empresa_id=p_empresa_id);
$function$;

create or replace function private.pm11_local_activo(p_empresa_id text,p_local_id text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select private.pm11_local_pertenece_empresa(p_empresa_id,p_local_id)
    and exists(select 1 from public.locales l where l.id=p_local_id and l.empresa_id=p_empresa_id and l.activo=true);
$function$;

create or replace function private.pm11_puede_ver_personal(p_empresa_id text,p_local_id text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select private.la_usuario_activo() and not private.plataforma_debe_cambiar_password()
    and private.pm11_local_pertenece_empresa(p_empresa_id,p_local_id)
    and exists(select 1 from public.membresias_usuario m
      where m.user_id=(select auth.uid()) and m.empresa_id=p_empresa_id and m.activo=true
        and ((m.rol='Propietario' and (m.todos_locales=true or m.local_id=p_local_id))
          or (m.rol='Encargado' and m.todos_locales=false and m.local_id=p_local_id)));
$function$;

create or replace function private.pm11_puede_mutar_personal(p_empresa_id text,p_local_id text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select private.la_usuario_activo() and not private.plataforma_debe_cambiar_password()
    and private.pm11_local_activo(p_empresa_id,p_local_id)
    and exists(select 1 from public.membresias_usuario m
      where m.user_id=(select auth.uid()) and m.empresa_id=p_empresa_id and m.activo=true
        and ((m.rol='Propietario' and (m.todos_locales=true or m.local_id=p_local_id))
          or (m.rol='Encargado' and m.todos_locales=false and m.local_id=p_local_id)));
$function$;

revoke all on function private.la_usuario_activo(),private.la_tiene_empresa(text),private.la_tiene_local(text,text),
  private.mfa_exigida_para_uid(),private.plataforma_debe_cambiar_password(uuid),
  private.pm11_local_activo(text,text),private.pm11_local_pertenece_empresa(text,text),
  private.pm11_puede_ver_personal(text,text),private.pm11_puede_mutar_personal(text,text) from public,anon;
grant execute on function private.pm11_puede_ver_personal(text,text),private.pm11_puede_mutar_personal(text,text) to authenticated;


-- Personal · ausencias (PM13-P04). Copia literal de public.pm13_registrar_ausencia de
-- 20261019220000_pm13_p04_restaurar_rpc_ausencias.sql. En QA y producción la guarda de permisos
-- pasa además por el resolver de cargos (PM13-P05); aquí se conserva la de pm11, que es la que
-- aplica a Propietario y Encargado sin cargo. La auditoría se guarda en una tabla de prueba.
create table private.pm11_auditoria_prueba (n bigserial primary key, accion text, empleado_id text, empresa_id text, local_id text, detalle jsonb);
create or replace function private.pm11_auditar_empleado(p_accion text,p_empleado_id text,p_empresa_id text,p_local_id text,p_detalle jsonb default '{}'::jsonb)
returns void language sql security definer set search_path to '' as $function$
  insert into private.pm11_auditoria_prueba(accion,empleado_id,empresa_id,local_id,detalle) values (p_accion,p_empleado_id,p_empresa_id,p_local_id,p_detalle);
$function$;
revoke all on function private.pm11_auditar_empleado(text,text,text,text,jsonb) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.pm13_registrar_ausencia(
  p_empresa_id text,
  p_local_id text,
  p_empleado_id text,
  p_ausencia_id text,
  p_tipo text,
  p_fecha_inicio date,
  p_fecha_fin date,
  p_operation_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_empleado public.empleados%rowtype;
  v_ausencias jsonb;
  v_existente jsonb;
  v_nueva jsonb;
  v_tipo text;
  v_operation_id text := nullif(btrim(coalesce(p_operation_id, '')), '');
  v_ausencia_id text := nullif(btrim(coalesce(p_ausencia_id, '')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT private.pm11_puede_mutar_personal(p_empresa_id, p_local_id) THEN
    RAISE EXCEPTION 'personal_contexto_no_autorizado';
  END IF;
  IF nullif(btrim(coalesce(p_empresa_id, '')), '') IS NULL
     OR nullif(btrim(coalesce(p_local_id, '')), '') IS NULL
     OR upper(btrim(p_local_id)) IN ('TODOS', 'TODOS LOS LOCALES') THEN
    RAISE EXCEPTION 'personal_local_concreto_requerido';
  END IF;
  IF nullif(btrim(coalesce(p_empleado_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'empleado_id_requerido';
  END IF;
  IF v_ausencia_id IS NULL OR v_operation_id IS NULL THEN
    RAISE EXCEPTION 'ausencia_identidad_operacion_requerida';
  END IF;
  IF p_fecha_inicio IS NULL OR p_fecha_fin IS NULL OR p_fecha_fin < p_fecha_inicio THEN
    RAISE EXCEPTION 'ausencia_rango_fechas_invalido';
  END IF;

  v_tipo := CASE lower(btrim(coalesce(p_tipo, '')))
    WHEN 'vacaciones' THEN 'Vacaciones'
    WHEN 'baja médica' THEN 'Baja médica'
    WHEN 'baja medica' THEN 'Baja médica'
    WHEN 'otro' THEN 'Otro'
    ELSE NULL
  END;
  IF v_tipo IS NULL THEN
    RAISE EXCEPTION 'ausencia_tipo_invalido';
  END IF;

  SELECT * INTO v_empleado
    FROM public.empleados e
   WHERE e.id = p_empleado_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'empleado_no_encontrado';
  END IF;
  IF v_empleado.empresa_id <> p_empresa_id OR v_empleado.local_id <> p_local_id THEN
    RAISE EXCEPTION 'empleado_contexto_no_coincide';
  END IF;
  IF v_empleado.estado <> 'activo' THEN
    RAISE EXCEPTION 'empleado_no_activo';
  END IF;

  v_ausencias := coalesce(v_empleado.datos->'ausencias', '[]'::jsonb);
  IF jsonb_typeof(v_ausencias) <> 'array' THEN
    RAISE EXCEPTION 'ausencias_legacy_formato_invalido';
  END IF;

  SELECT a INTO v_existente
    FROM jsonb_array_elements(v_ausencias) a
   WHERE a->>'operationId' = v_operation_id
   LIMIT 1;

  IF v_existente IS NOT NULL THEN
    IF v_existente->>'id' = v_ausencia_id
       AND v_existente->>'tipo' = v_tipo
       AND v_existente->>'fechaInicio' = p_fecha_inicio::text
       AND v_existente->>'fechaFin' = p_fecha_fin::text THEN
      RETURN jsonb_build_object('ok', true, 'replay', true, 'ausencia', v_existente);
    END IF;
    RAISE EXCEPTION 'ausencia_operation_id_conflicto';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_ausencias) a
     WHERE a->>'id' = v_ausencia_id
  ) THEN
    RAISE EXCEPTION 'ausencia_id_ya_existe';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM jsonb_array_elements(v_ausencias) a
     WHERE coalesce(upper(a->>'estado'), 'ACTIVA') <> 'ANULADA'
       AND nullif(a->>'anuladaAt', '') IS NULL
       AND coalesce(a->>'fechaInicio', '') ~ '^\d{4}-\d{2}-\d{2}$'
       AND coalesce(a->>'fechaFin', '') ~ '^\d{4}-\d{2}-\d{2}$'
       AND a->>'fechaInicio' <= p_fecha_fin::text
       AND a->>'fechaFin' >= p_fecha_inicio::text
  ) THEN
    RAISE EXCEPTION 'ausencia_solapada';
  END IF;

  v_nueva := jsonb_build_object(
    'id', v_ausencia_id,
    'tipo', v_tipo,
    'fechaInicio', p_fecha_inicio::text,
    'fechaFin', p_fecha_fin::text,
    'dias', (p_fecha_fin - p_fecha_inicio) + 1,
    'estado', 'ACTIVA',
    'operationId', v_operation_id,
    'creadaAt', now(),
    'creadaPor', auth.uid()::text
  );

  UPDATE public.empleados
     SET datos = jsonb_set(v_empleado.datos, '{ausencias}', v_ausencias || jsonb_build_array(v_nueva), true)
   WHERE id = v_empleado.id
  RETURNING * INTO v_empleado;

  PERFORM private.pm11_auditar_empleado(
    'Personal · registrar ausencia', v_empleado.id, v_empleado.empresa_id, v_empleado.local_id,
    jsonb_build_object(
      'ausenciaId', v_ausencia_id,
      'tipo', v_tipo,
      'fechaInicio', p_fecha_inicio,
      'fechaFin', p_fecha_fin,
      'dias', (p_fecha_fin - p_fecha_inicio) + 1,
      'operationId', v_operation_id
    )
  );

  RETURN jsonb_build_object('ok', true, 'replay', false, 'ausencia', v_nueva);
END;
$function$;

revoke all on function public.pm13_registrar_ausencia(text,text,text,text,text,date,date,text) from public, anon;
grant execute on function public.pm13_registrar_ausencia(text,text,text,text,text,date,date,text) to authenticated;

-- Personal · registro horario (PM13-P03). Misma forma que public.fichajes_registro en QA y
-- producción: la hora va en «datos» (hora local del local desde Q19). RLS activado; los casos de
-- prueba insertan los fichajes como propietario de la base.
create table public.fichajes_registro (
  id text primary key,
  fecha date not null,
  datos jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default now()
);
alter table public.fichajes_registro enable row level security;
revoke all on table public.fichajes_registro from anon, authenticated;
