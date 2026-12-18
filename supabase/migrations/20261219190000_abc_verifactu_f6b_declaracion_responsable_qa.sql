-- D6 · VERI*FACTU propio · paso 6b: declaración responsable del sistema (QA).
--
-- Fuente: Orden HAC/1177/2024, art. 15.
--   * Una declaración por versión del sistema, con el título exacto y los apartados a) a l).
--   * Legible e individualizada dentro del propio sistema, y accesible de forma rápida y fácil
--     para el usuario (apartado 3).
--
-- Qué añade:
--   * private.abc_verifactu_sistema_actual(): nombre, código, versión y tipo de uso del sistema que
--     va en cada registro. Debe coincidir con SISTEMA_INFORMATICO_LA_SUITE (fiscal/verifactu/registro-xml.mjs).
--   * private.abc_verifactu_declaraciones: declaraciones firmadas, por entorno y versión, con
--     revisiones. Nunca se borran ni se cambian: una nueva revisión deja la anterior SUSTITUIDA.
--   * abc_verifactu_declaracion_leer(empresa, local): la declaración vigente de la versión en uso y el
--     historial. La puede leer quien cobra, opera la caja o gestiona el emisor del local.
--   * abc_verifactu_declaracion_firmar(empresa, local, entorno, datos, operación):
--       - PRUEBAS: con el permiso ABC_EMISOR_CAMBIAR del local (datos que pueden ser ficticios);
--       - PRODUCCION: solo el administrador de la plataforma (private.es_admin_plataforma()).
--     El sistema declarado (nombre, código, versión, solo VERI*FACTU, varios obligados) lo pone el
--     servidor: no se puede declarar otra versión que la que está en uso.
--   * private.abc_verifactu_declaracion_vigente(entorno): para el paso 6d, que bloqueará el envío a
--     producción si falta la declaración de la versión en uso.
--
-- No envía nada a la AEAT. No guarda ningún dato del productor: los escribe quien firma. Idempotente.

do $$
begin
  if to_regprocedure('private.abc_tiene_capacidad(text,text,text)') is null then
    raise exception 'f6b: falta private.abc_tiene_capacidad';
  end if;
end $$;

create or replace function private.abc_verifactu_sistema_actual()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'nombre', 'L&A Suite',
    'id', 'LA',
    'version', '1.0.0',
    'soloVerifactu', true,
    'multiOt', true);
$$;

create table if not exists private.abc_verifactu_declaraciones (
  id uuid primary key default gen_random_uuid(),
  entorno text not null,
  version_sistema text not null,
  revision integer not null,
  estado text not null default 'VIGENTE',
  datos jsonb not null,
  operation_id text not null,
  firmada_por uuid not null,
  firmada_at timestamptz not null default now(),
  sustituida_at timestamptz,
  constraint abc_verifactu_declaraciones_entorno_ck check (entorno in ('PRUEBAS', 'PRODUCCION')),
  constraint abc_verifactu_declaraciones_estado_ck check (estado in ('VIGENTE', 'SUSTITUIDA')),
  constraint abc_verifactu_declaraciones_sustituida_ck check ((estado = 'SUSTITUIDA') = (sustituida_at is not null)),
  constraint abc_verifactu_declaraciones_revision_ck check (revision >= 1),
  constraint abc_verifactu_declaraciones_revision_uq unique (entorno, version_sistema, revision),
  constraint abc_verifactu_declaraciones_operacion_uq unique (operation_id)
);
create unique index if not exists abc_verifactu_declaraciones_vigente_uq
  on private.abc_verifactu_declaraciones (entorno, version_sistema) where estado = 'VIGENTE';
alter table private.abc_verifactu_declaraciones enable row level security;
revoke all on table private.abc_verifactu_declaraciones from public, anon, authenticated;

-- Una declaración firmada no se cambia ni se borra: solo puede pasar de VIGENTE a SUSTITUIDA.
create or replace function private.abc_verifactu_declaraciones_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'abc_verifactu_declaracion_inmutable' using errcode = '42501';
  end if;
  if new.id is distinct from old.id or new.entorno is distinct from old.entorno
     or new.version_sistema is distinct from old.version_sistema or new.revision is distinct from old.revision
     or new.datos is distinct from old.datos or new.operation_id is distinct from old.operation_id
     or new.firmada_por is distinct from old.firmada_por or new.firmada_at is distinct from old.firmada_at
     or not (old.estado = 'VIGENTE' and new.estado = 'SUSTITUIDA') then
    raise exception 'abc_verifactu_declaracion_inmutable' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists abc_verifactu_declaraciones_inmutable on private.abc_verifactu_declaraciones;
create trigger abc_verifactu_declaraciones_inmutable
  before update or delete on private.abc_verifactu_declaraciones
  for each row execute function private.abc_verifactu_declaraciones_inmutable();

-- Texto limpio (espacios seguidos a uno) o nulo si no es texto.
create or replace function private.abc_verifactu_dr_texto(p jsonb, p_clave text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when pg_catalog.jsonb_typeof(p -> p_clave) = 'string'
              then pg_catalog.btrim(pg_catalog.regexp_replace(p ->> p_clave, '\s+', ' ', 'g')) end;
$$;

-- Normaliza y valida los datos que escribe quien firma. Devuelve { ok, datos } o { ok: false, campo }.
-- Mismas reglas que validarDeclaracion() en fiscal/verifactu/declaracion-responsable.mjs.
create or replace function private.abc_verifactu_declaracion_normalizar(p_entorno text, p_datos jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_sis jsonb := private.abc_verifactu_sistema_actual();
  v_s jsonb := coalesce(p_datos -> 'sistema', '{}'::jsonb);
  v_p jsonb := coalesce(p_datos -> 'productor', '{}'::jsonb);
  v_o jsonb := coalesce(p_datos -> 'productor' -> 'otroId', '{}'::jsonb);
  v_f jsonb := coalesce(p_datos -> 'firma', '{}'::jsonb);
  v_a jsonb := coalesce(p_datos -> 'anexo', '{}'::jsonb);
  v_componentes text := private.abc_verifactu_dr_texto(v_s, 'componentes');
  v_nombre text := private.abc_verifactu_dr_texto(v_p, 'nombre');
  v_nif text := pg_catalog.upper(coalesce(private.abc_verifactu_dr_texto(v_p, 'nif'), ''));
  v_direccion text := private.abc_verifactu_dr_texto(v_p, 'direccion');
  v_otro jsonb := null;
  v_fecha_txt text := private.abc_verifactu_dr_texto(v_f, 'fecha');
  v_fecha date;
  v_localidad text := private.abc_verifactu_dr_texto(v_f, 'localidad');
  v_pais text := private.abc_verifactu_dr_texto(v_f, 'pais');
  v_anexo jsonb := '{}'::jsonb;
  v_clave text;
  v_max integer;
  v_valor text;
begin
  if p_entorno is null or p_entorno not in ('PRUEBAS', 'PRODUCCION') or pg_catalog.jsonb_typeof(p_datos) is distinct from 'object' then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'entrada');
  end if;
  if v_componentes is null or pg_catalog.length(v_componentes) not between 20 and 4000 then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'd');
  end if;
  if v_nombre is null or pg_catalog.length(v_nombre) not between 3 and 120 then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'h');
  end if;
  if v_nif <> '' then
    if v_nif !~ '^[A-Z0-9]{9}$' then
      return pg_catalog.jsonb_build_object('ok', false, 'campo', 'i');
    end if;
  else
    if coalesce(v_o ->> 'tipo', '') not in ('02', '03', '04', '05', '06', '07')
       or pg_catalog.length(coalesce(private.abc_verifactu_dr_texto(v_o, 'numero'), '')) not between 1 and 20
       or pg_catalog.upper(coalesce(v_o ->> 'pais', '')) !~ '^[A-Z]{2}$'
       or pg_catalog.upper(v_o ->> 'pais') = 'ES' then
      return pg_catalog.jsonb_build_object('ok', false, 'campo', 'i');
    end if;
    v_otro := pg_catalog.jsonb_build_object('tipo', v_o ->> 'tipo', 'numero', private.abc_verifactu_dr_texto(v_o, 'numero'),
                                            'pais', pg_catalog.upper(v_o ->> 'pais'));
  end if;
  if v_direccion is null or pg_catalog.length(v_direccion) not between 10 and 300 then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'j');
  end if;
  if v_fecha_txt is null or v_fecha_txt !~ '^\d{4}-\d{2}-\d{2}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'l_fecha');
  end if;
  begin
    v_fecha := v_fecha_txt::date;
  exception when others then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'l_fecha');
  end;
  if pg_catalog.to_char(v_fecha, 'YYYY-MM-DD') <> v_fecha_txt or v_fecha < date '2024-10-29'
     or v_fecha > (pg_catalog.now() at time zone 'Europe/Madrid')::date then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'l_fecha');
  end if;
  if v_localidad is null or pg_catalog.length(v_localidad) not between 1 and 100
     or v_pais is null or pg_catalog.length(v_pais) not between 1 and 60 then
    return pg_catalog.jsonb_build_object('ok', false, 'campo', 'l_lugar');
  end if;
  foreach v_clave in array array['contactos', 'web', 'especificaciones', 'otros'] loop
    v_max := case v_clave when 'contactos' then 500 when 'web' then 500 when 'especificaciones' then 4000 else 2000 end;
    v_valor := coalesce(private.abc_verifactu_dr_texto(v_a, v_clave), '');
    if pg_catalog.length(v_valor) > v_max then
      return pg_catalog.jsonb_build_object('ok', false, 'campo', 'anexo');
    end if;
    v_anexo := v_anexo || pg_catalog.jsonb_build_object(v_clave, v_valor);
  end loop;
  return pg_catalog.jsonb_build_object('ok', true, 'datos', pg_catalog.jsonb_build_object(
    'entorno', p_entorno,
    'sistema', pg_catalog.jsonb_build_object(
      'nombre', v_sis ->> 'nombre', 'id', v_sis ->> 'id', 'version', v_sis ->> 'version',
      'componentes', v_componentes,
      'soloVerifactu', (v_sis -> 'soloVerifactu'), 'multiOt', (v_sis -> 'multiOt'), 'tiposFirma', ''),
    'productor', pg_catalog.jsonb_build_object('nombre', v_nombre, 'nif', v_nif, 'otroId', v_otro, 'direccion', v_direccion),
    'firma', pg_catalog.jsonb_build_object('fecha', v_fecha_txt, 'localidad', v_localidad, 'pais', v_pais),
    'anexo', v_anexo));
end $$;

create or replace function private.abc_verifactu_dr_puede_firmar(p_empresa_id text, p_local_id text, p_entorno text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_admin boolean := false;
begin
  if auth.uid() is null then
    return false;
  end if;
  if p_entorno = 'PRUEBAS' then
    return p_empresa_id is not null and p_local_id is not null
       and private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR');
  end if;
  if p_entorno = 'PRODUCCION' and pg_catalog.to_regprocedure('private.es_admin_plataforma()') is not null then
    execute 'select private.es_admin_plataforma()' into v_admin;
    return coalesce(v_admin, false);
  end if;
  return false;
end $$;

create or replace function private.abc_verifactu_declaracion_vigente(p_entorno text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.abc_verifactu_declaraciones d
     where d.entorno = p_entorno and d.estado = 'VIGENTE'
       and d.version_sistema = private.abc_verifactu_sistema_actual() ->> 'version');
$$;

create or replace function public.abc_verifactu_declaracion_leer(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_sis jsonb := private.abc_verifactu_sistema_actual();
  v_vigentes jsonb := '{}'::jsonb;
  v_entorno text;
  v_fila jsonb;
  v_historial jsonb;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not (private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_COBRO_INICIAR')
             or private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_CAJA_OPERAR')
             or private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR')) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  foreach v_entorno in array array['PRUEBAS', 'PRODUCCION'] loop
    select pg_catalog.jsonb_build_object('id', d.id, 'revision', d.revision, 'version', d.version_sistema,
                                         'firmada_at', d.firmada_at, 'datos', d.datos)
      into v_fila
      from private.abc_verifactu_declaraciones d
     where d.entorno = v_entorno and d.estado = 'VIGENTE' and d.version_sistema = v_sis ->> 'version';
    v_vigentes := v_vigentes || pg_catalog.jsonb_build_object(v_entorno, v_fila);
    v_fila := null;
  end loop;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', h.id, 'entorno', h.entorno, 'version', h.version_sistema, 'revision', h.revision,
           'estado', h.estado, 'firmada_at', h.firmada_at, 'sustituida_at', h.sustituida_at, 'datos', h.datos)
           order by h.firmada_at desc, h.revision desc), '[]'::jsonb)
    into v_historial
    from (select * from private.abc_verifactu_declaraciones order by firmada_at desc, revision desc limit 50) h;
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'sistema', v_sis,
    'vigentes', v_vigentes,
    'historial', v_historial,
    'puede_firmar', pg_catalog.jsonb_build_object(
      'PRUEBAS', private.abc_verifactu_dr_puede_firmar(p_empresa_id, p_local_id, 'PRUEBAS'),
      'PRODUCCION', private.abc_verifactu_dr_puede_firmar(p_empresa_id, p_local_id, 'PRODUCCION')));
end $$;

create or replace function public.abc_verifactu_declaracion_firmar(
  p_empresa_id text, p_local_id text, p_entorno text, p_datos jsonb, p_operation_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_sis jsonb := private.abc_verifactu_sistema_actual();
  v_version text := v_sis ->> 'version';
  v_norm jsonb;
  v_previa private.abc_verifactu_declaraciones%rowtype;
  v_revision integer;
  v_id uuid;
begin
  if not private.abc_verifactu_dr_puede_firmar(p_empresa_id, p_local_id, p_entorno) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  if p_operation_id is null or pg_catalog.length(p_operation_id) not between 8 and 100 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  select * into v_previa from private.abc_verifactu_declaraciones d where d.operation_id = p_operation_id;
  if found then
    if v_previa.firmada_por = auth.uid() and v_previa.entorno = p_entorno then
      return pg_catalog.jsonb_build_object('ok', true, 'replayed', true, 'id', v_previa.id,
                                           'revision', v_previa.revision, 'version', v_previa.version_sistema, 'entorno', v_previa.entorno);
    end if;
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'OPERACION_DUPLICADA');
  end if;
  v_norm := private.abc_verifactu_declaracion_normalizar(p_entorno, p_datos);
  if not (v_norm ->> 'ok')::boolean then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'DATOS_INVALIDOS', 'campo', v_norm ->> 'campo');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('abc_verifactu_declaracion:' || p_entorno || ':' || v_version));
  update private.abc_verifactu_declaraciones d
     set estado = 'SUSTITUIDA', sustituida_at = pg_catalog.now()
   where d.entorno = p_entorno and d.version_sistema = v_version and d.estado = 'VIGENTE';
  select coalesce(max(d.revision), 0) + 1 into v_revision
    from private.abc_verifactu_declaraciones d
   where d.entorno = p_entorno and d.version_sistema = v_version;
  insert into private.abc_verifactu_declaraciones (entorno, version_sistema, revision, datos, operation_id, firmada_por)
  values (p_entorno, v_version, v_revision, v_norm -> 'datos', p_operation_id, auth.uid())
  returning id into v_id;
  return pg_catalog.jsonb_build_object('ok', true, 'replayed', false, 'id', v_id, 'revision', v_revision,
                                       'version', v_version, 'entorno', p_entorno);
end $$;

revoke all on function private.abc_verifactu_sistema_actual() from public, anon, authenticated;
revoke all on function private.abc_verifactu_declaraciones_inmutable() from public, anon, authenticated;
revoke all on function private.abc_verifactu_dr_texto(jsonb, text) from public, anon, authenticated;
revoke all on function private.abc_verifactu_declaracion_normalizar(text, jsonb) from public, anon, authenticated;
revoke all on function private.abc_verifactu_dr_puede_firmar(text, text, text) from public, anon, authenticated;
revoke all on function private.abc_verifactu_declaracion_vigente(text) from public, anon, authenticated;
grant execute on function private.abc_verifactu_declaracion_vigente(text) to service_role;
revoke all on function public.abc_verifactu_declaracion_leer(text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_declaracion_leer(text, text) to authenticated;
revoke all on function public.abc_verifactu_declaracion_firmar(text, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_declaracion_firmar(text, text, text, jsonb, text) to authenticated;
