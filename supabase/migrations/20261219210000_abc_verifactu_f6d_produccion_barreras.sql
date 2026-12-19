-- D6 · VERI*FACTU propio · paso 6d (parte 1): barreras para enviar a la AEAT de producción.
--
-- Decisión 2 del propietario (19/12): empezar con la opción A, certificado de cada negocio. El
-- certificado nunca entra en la base de datos: el propietario lo guarda como secretos del servidor
-- VERIFACTU_PROD_CERT_PEM_<REF> y VERIFACTU_PROD_KEY_PEM_<REF>; aquí solo se guarda <REF>.
--
-- Qué añade:
--   * private.abc_verifactu_produccion: interruptor general, APAGADO. Encenderlo exige al
--     administrador de la plataforma escribir «ACTIVAR PRODUCCION», un motivo y que exista la
--     identidad de producción (declaración responsable vigente de producción, paso 6c).
--   * private.abc_verifactu_obligados_produccion: cada negocio se activa por separado. Doble
--     confirmación: el administrador escribe a mano el NIF del negocio y debe coincidir con el de su
--     entidad fiscal. Si después cambia el NIF de la entidad, deja de enviarse.
--   * private.abc_verifactu_produccion_eventos: registro de cada cambio (quién, cuándo, motivo) e
--     idempotencia por operación.
--   * public.abc_verifactu_prod_reclamar_lote: el lote de producción. Comprueba todo lo anterior
--     ANTES de tocar la cola; si algo falla, no reclama nada. Reutiliza la cola de las fases 3 a 5b
--     y sustituye la identidad por la de producción.
--   * public.abc_verifactu_prod_autorizar_envio, _estado, _interruptor, _activar_obligado,
--     _desactivar_obligado: solo para el administrador de la plataforma.
--
-- No envía nada, no enciende nada y no guarda datos de ningún negocio ni del productor. Idempotente.

do $$
begin
  if to_regprocedure('private.abc_verifactu_sistema_informatico(text)') is null
     or to_regprocedure('public.abc_verifactu_qa_reclamar_lote(text,uuid,integer)') is null
     or to_regprocedure('private.es_admin_plataforma()') is null
     or to_regclass('public.entidades_fiscales') is null then
    raise exception 'f6d: faltan la fase 6c, la cola VERI*FACTU o el administrador de la plataforma';
  end if;
end $$;

create table if not exists private.abc_verifactu_produccion (
  id boolean primary key default true,
  activo boolean not null default false,
  cambiado_por uuid,
  cambiado_at timestamptz,
  motivo text,
  constraint abc_verifactu_produccion_unica_ck check (id)
);
alter table private.abc_verifactu_produccion enable row level security;
revoke all on table private.abc_verifactu_produccion from public, anon, authenticated;
insert into private.abc_verifactu_produccion (id, activo) values (true, false) on conflict (id) do nothing;

create table if not exists private.abc_verifactu_obligados_produccion (
  empresa_id text not null,
  entidad_fiscal_id uuid not null,
  nif text not null,
  certificado_ref text not null,
  estado text not null,
  activado_por uuid not null,
  activado_at timestamptz not null default now(),
  desactivado_por uuid,
  desactivado_at timestamptz,
  motivo text,
  primary key (empresa_id, entidad_fiscal_id),
  constraint abc_verifactu_obligados_produccion_nif_ck check (nif ~ '^[A-Z0-9]{9}$'),
  constraint abc_verifactu_obligados_produccion_ref_ck check (certificado_ref ~ '^[A-Z0-9_]{1,40}$'),
  constraint abc_verifactu_obligados_produccion_estado_ck check (estado in ('ACTIVO', 'DESACTIVADO'))
);
alter table private.abc_verifactu_obligados_produccion enable row level security;
revoke all on table private.abc_verifactu_obligados_produccion from public, anon, authenticated;

create table if not exists private.abc_verifactu_produccion_eventos (
  id bigint generated always as identity primary key,
  operation_id text not null unique,
  tipo text not null,
  empresa_id text,
  entidad_fiscal_id uuid,
  actor uuid not null,
  motivo text,
  resultado jsonb not null,
  created_at timestamptz not null default now(),
  constraint abc_verifactu_produccion_eventos_tipo_ck
    check (tipo in ('ENCENDER', 'APAGAR', 'ACTIVAR_OBLIGADO', 'DESACTIVAR_OBLIGADO'))
);
alter table private.abc_verifactu_produccion_eventos enable row level security;
revoke all on table private.abc_verifactu_produccion_eventos from public, anon, authenticated;

-- ¿Puede enviarse ya este obligado a producción? Lo usan reclamar y autorizar. -----------------------
create or replace function private.abc_verifactu_prod_listo(p_empresa_id text, p_entidad_fiscal_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_obligado private.abc_verifactu_obligados_produccion%rowtype;
  v_nif_entidad text;
begin
  if p_empresa_id is null or p_entidad_fiscal_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  if not coalesce((select p.activo from private.abc_verifactu_produccion p where p.id), false) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PRODUCCION_APAGADA');
  end if;
  select * into v_obligado from private.abc_verifactu_obligados_produccion o
   where o.empresa_id = p_empresa_id and o.entidad_fiscal_id = p_entidad_fiscal_id;
  if v_obligado.empresa_id is null or v_obligado.estado <> 'ACTIVO' then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'OBLIGADO_NO_ACTIVADO');
  end if;
  select pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)) into v_nif_entidad
    from public.entidades_fiscales e
   where e.id = p_entidad_fiscal_id and e.empresa_id = p_empresa_id;
  if v_nif_entidad is distinct from v_obligado.nif then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'NIF_CAMBIADO');
  end if;
  if private.abc_verifactu_sistema_informatico('PRODUCCION') is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_DECLARACION_PRODUCCION');
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'certificado_ref', v_obligado.certificado_ref);
end $$;

-- Lote de producción: primero las barreras, después la cola de siempre. ------------------------------
create or replace function public.abc_verifactu_prod_reclamar_lote(
  p_empresa_id text,
  p_entidad_fiscal_id uuid,
  p_limite integer default 1000
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_listo jsonb := private.abc_verifactu_prod_listo(p_empresa_id, p_entidad_fiscal_id);
  v_lote jsonb;
begin
  if not coalesce((v_listo ->> 'ok')::boolean, false) then
    return v_listo;
  end if;
  v_lote := public.abc_verifactu_qa_reclamar_lote(p_empresa_id, p_entidad_fiscal_id, p_limite);
  if not coalesce((v_lote ->> 'ok')::boolean, false) then
    return v_lote;
  end if;
  return v_lote || pg_catalog.jsonb_build_object(
    'entorno', 'PRODUCCION',
    'sistema_informatico', private.abc_verifactu_sistema_informatico('PRODUCCION'),
    'certificado_ref', v_listo ->> 'certificado_ref');
end $$;

-- Envío manual pedido por el administrador desde su sesión. ------------------------------------------
create or replace function public.abc_verifactu_prod_autorizar_envio(p_empresa_id text, p_entidad_fiscal_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_listo jsonb;
begin
  if auth.uid() is null or not coalesce(private.es_admin_plataforma(), false) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  v_listo := private.abc_verifactu_prod_listo(p_empresa_id, p_entidad_fiscal_id);
  if not coalesce((v_listo ->> 'ok')::boolean, false) then
    return v_listo;
  end if;
  -- La referencia permite al trabajador comprobar que el certificado existe antes de tocar la cola.
  return pg_catalog.jsonb_build_object('ok', true, 'empresa_id', p_empresa_id, 'entidad_fiscal_id', p_entidad_fiscal_id,
                                       'certificado_ref', v_listo ->> 'certificado_ref');
end $$;

-- Estado para el administrador. Muestra solo el final del NIF. ---------------------------------------
create or replace function public.abc_verifactu_prod_estado()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not coalesce(private.es_admin_plataforma(), false) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'activo', coalesce((select p.activo from private.abc_verifactu_produccion p where p.id), false),
    'cambiado_at', (select p.cambiado_at from private.abc_verifactu_produccion p where p.id),
    'identidad_lista', private.abc_verifactu_sistema_informatico('PRODUCCION') is not null,
    'obligados', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'empresa_id', o.empresa_id,
               'entidad_fiscal_id', o.entidad_fiscal_id,
               'nombre_legal', e.nombre_legal,
               'nif_final', pg_catalog.right(o.nif, 3),
               'certificado_ref', o.certificado_ref,
               'estado', o.estado,
               'nif_coincide', pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)) is not distinct from o.nif,
               'activado_at', o.activado_at,
               'desactivado_at', o.desactivado_at) order by o.activado_at)
        from private.abc_verifactu_obligados_produccion o
        left join public.entidades_fiscales e on e.id = o.entidad_fiscal_id and e.empresa_id = o.empresa_id), '[]'::jsonb));
end $$;

-- Comprobaciones comunes de las operaciones del administrador. ---------------------------------------
create or replace function private.abc_verifactu_prod_operacion(p_operation_id text, p_motivo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_previo jsonb;
begin
  if auth.uid() is null or not coalesce(private.es_admin_plataforma(), false) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  if p_operation_id is null or pg_catalog.length(p_operation_id) not between 8 and 100 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  select ev.resultado into v_previo from private.abc_verifactu_produccion_eventos ev where ev.operation_id = p_operation_id;
  if v_previo is not null then
    return v_previo || pg_catalog.jsonb_build_object('replayed', true);
  end if;
  if p_motivo is null or pg_catalog.length(pg_catalog.btrim(p_motivo)) not between 3 and 300 then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'MOTIVO_REQUERIDO');
  end if;
  return null;
end $$;

create or replace function public.abc_verifactu_prod_interruptor(
  p_activo boolean,
  p_confirmacion text,
  p_motivo text,
  p_operation_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_corte jsonb := private.abc_verifactu_prod_operacion(p_operation_id, p_motivo);
  v_resultado jsonb;
begin
  if v_corte is not null then return v_corte; end if;
  if p_activo is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  if p_activo then
    if p_confirmacion is distinct from 'ACTIVAR PRODUCCION' then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'CONFIRMACION_INCORRECTA');
    end if;
    if private.abc_verifactu_sistema_informatico('PRODUCCION') is null then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_DECLARACION_PRODUCCION');
    end if;
  end if;
  update private.abc_verifactu_produccion
     set activo = p_activo, cambiado_por = auth.uid(), cambiado_at = pg_catalog.now(), motivo = pg_catalog.btrim(p_motivo)
   where id;
  v_resultado := pg_catalog.jsonb_build_object('ok', true, 'activo', p_activo, 'replayed', false);
  insert into private.abc_verifactu_produccion_eventos(operation_id, tipo, actor, motivo, resultado)
  values (p_operation_id, case when p_activo then 'ENCENDER' else 'APAGAR' end, auth.uid(), pg_catalog.btrim(p_motivo), v_resultado);
  return v_resultado;
end $$;

create or replace function public.abc_verifactu_prod_activar_obligado(
  p_empresa_id text,
  p_entidad_fiscal_id uuid,
  p_nif_escrito text,
  p_certificado_ref text,
  p_motivo text,
  p_operation_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_corte jsonb := private.abc_verifactu_prod_operacion(p_operation_id, p_motivo);
  v_nif_entidad text;
  v_nif text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_nif_escrito, '')));
  v_ref text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_certificado_ref, '')));
  v_resultado jsonb;
begin
  if v_corte is not null then return v_corte; end if;
  if p_empresa_id is null or p_entidad_fiscal_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  select pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)) into v_nif_entidad
    from public.entidades_fiscales e
   where e.id = p_entidad_fiscal_id and e.empresa_id = p_empresa_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_NO_ENCONTRADA');
  end if;
  if v_nif_entidad is null or v_nif_entidad !~ '^[A-Z0-9]{9}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_SIN_NIF');
  end if;
  -- Segunda confirmación: el NIF se escribe a mano y tiene que ser el de la entidad.
  if v_nif <> v_nif_entidad then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'NIF_NO_COINCIDE');
  end if;
  if v_ref !~ '^[A-Z0-9_]{1,40}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'CERTIFICADO_REF_INVALIDA');
  end if;
  insert into private.abc_verifactu_obligados_produccion as o
    (empresa_id, entidad_fiscal_id, nif, certificado_ref, estado, activado_por, activado_at, motivo)
  values (p_empresa_id, p_entidad_fiscal_id, v_nif, v_ref, 'ACTIVO', auth.uid(), pg_catalog.now(), pg_catalog.btrim(p_motivo))
  on conflict (empresa_id, entidad_fiscal_id) do update
     set nif = excluded.nif, certificado_ref = excluded.certificado_ref, estado = 'ACTIVO',
         activado_por = excluded.activado_por, activado_at = excluded.activado_at,
         desactivado_por = null, desactivado_at = null, motivo = excluded.motivo;
  v_resultado := pg_catalog.jsonb_build_object('ok', true, 'estado', 'ACTIVO', 'certificado_ref', v_ref, 'replayed', false);
  insert into private.abc_verifactu_produccion_eventos(operation_id, tipo, empresa_id, entidad_fiscal_id, actor, motivo, resultado)
  values (p_operation_id, 'ACTIVAR_OBLIGADO', p_empresa_id, p_entidad_fiscal_id, auth.uid(), pg_catalog.btrim(p_motivo), v_resultado);
  return v_resultado;
end $$;

create or replace function public.abc_verifactu_prod_desactivar_obligado(
  p_empresa_id text,
  p_entidad_fiscal_id uuid,
  p_motivo text,
  p_operation_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_corte jsonb := private.abc_verifactu_prod_operacion(p_operation_id, p_motivo);
  v_resultado jsonb;
begin
  if v_corte is not null then return v_corte; end if;
  update private.abc_verifactu_obligados_produccion
     set estado = 'DESACTIVADO', desactivado_por = auth.uid(), desactivado_at = pg_catalog.now(), motivo = pg_catalog.btrim(p_motivo)
   where empresa_id = p_empresa_id and entidad_fiscal_id = p_entidad_fiscal_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'OBLIGADO_NO_ACTIVADO');
  end if;
  v_resultado := pg_catalog.jsonb_build_object('ok', true, 'estado', 'DESACTIVADO', 'replayed', false);
  insert into private.abc_verifactu_produccion_eventos(operation_id, tipo, empresa_id, entidad_fiscal_id, actor, motivo, resultado)
  values (p_operation_id, 'DESACTIVAR_OBLIGADO', p_empresa_id, p_entidad_fiscal_id, auth.uid(), pg_catalog.btrim(p_motivo), v_resultado);
  return v_resultado;
end $$;

revoke all on function private.abc_verifactu_prod_listo(text, uuid) from public, anon, authenticated;
revoke all on function private.abc_verifactu_prod_operacion(text, text) from public, anon, authenticated;
revoke all on function public.abc_verifactu_prod_reclamar_lote(text, uuid, integer) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_reclamar_lote(text, uuid, integer) to service_role;
revoke all on function public.abc_verifactu_prod_autorizar_envio(text, uuid) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_autorizar_envio(text, uuid) to authenticated;
revoke all on function public.abc_verifactu_prod_estado() from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_estado() to authenticated;
revoke all on function public.abc_verifactu_prod_interruptor(boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_interruptor(boolean, text, text, text) to authenticated;
revoke all on function public.abc_verifactu_prod_activar_obligado(text, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_activar_obligado(text, uuid, text, text, text, text) to authenticated;
revoke all on function public.abc_verifactu_prod_desactivar_obligado(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_desactivar_obligado(text, uuid, text, text) to authenticated;
