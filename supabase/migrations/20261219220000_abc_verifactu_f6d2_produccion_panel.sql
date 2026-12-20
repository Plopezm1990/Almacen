-- D6 · VERI*FACTU propio · paso 6d (parte 2): datos para la pantalla del administrador de producción.
--
-- Qué añade o cambia:
--   * public.abc_verifactu_prod_estado_local(empresa, local): para el administrador de la plataforma,
--     el estado de producción de la entidad fiscal activa de un local: interruptor, identidad de
--     producción, si el negocio está activado (con solo el final del NIF), si podría enviarse ya y
--     por qué no, cuántos registros esperan y los últimos cambios.
--   * private.abc_verifactu_prod_listo y public.abc_verifactu_prod_activar_obligado: una entidad
--     simulada (de pruebas) no se puede activar ni enviar a producción (ENTIDAD_SIMULADA). El resto
--     de las dos funciones no cambia.
--
-- No envía nada, no enciende nada y no guarda datos de ningún negocio ni del productor. Idempotente.

do $$
begin
  if to_regprocedure('private.abc_verifactu_prod_listo(text,uuid)') is null
     or to_regprocedure('public.abc_verifactu_prod_activar_obligado(text,uuid,text,text,text,text)') is null
     or to_regprocedure('private.abc_c05_entidad_para_local(text,text)') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'entidades_fiscales' and column_name = 'simulada') then
    raise exception 'f6d2: falta la parte 1 del paso 6d o la entidad fiscal C05';
  end if;
end $$;

-- ¿Puede enviarse ya este obligado a producción? (6d-2: añade ENTIDAD_SIMULADA) ------------------------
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
  v_simulada boolean;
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
  select pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)), coalesce(e.simulada, true) into v_nif_entidad, v_simulada
    from public.entidades_fiscales e
   where e.id = p_entidad_fiscal_id and e.empresa_id = p_empresa_id;
  if v_nif_entidad is distinct from v_obligado.nif then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'NIF_CAMBIADO');
  end if;
  -- 6d-2: una entidad simulada (de pruebas) nunca va a la AEAT de producción.
  if v_simulada then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_SIMULADA');
  end if;
  if private.abc_verifactu_sistema_informatico('PRODUCCION') is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_DECLARACION_PRODUCCION');
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'certificado_ref', v_obligado.certificado_ref);
end $$;

-- Activar un negocio (6d-2: añade ENTIDAD_SIMULADA) -------------------------------------------------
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
  v_simulada boolean;
  v_nif text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_nif_escrito, '')));
  v_ref text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_certificado_ref, '')));
  v_resultado jsonb;
begin
  if v_corte is not null then return v_corte; end if;
  if p_empresa_id is null or p_entidad_fiscal_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  select pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)), coalesce(e.simulada, true) into v_nif_entidad, v_simulada
    from public.entidades_fiscales e
   where e.id = p_entidad_fiscal_id and e.empresa_id = p_empresa_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_NO_ENCONTRADA');
  end if;
  -- 6d-2: una entidad simulada (de pruebas) no se puede activar para producción.
  if v_simulada then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_SIMULADA');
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

-- Estado de producción de un local, para la pantalla del administrador. ------------------------------
create or replace function public.abc_verifactu_prod_estado_local(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entidad uuid;
  v_ent jsonb;
  v_obligado jsonb;
  v_resumen jsonb;
  v_eventos jsonb;
begin
  if auth.uid() is null or not coalesce(private.es_admin_plataforma(), false) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  if p_empresa_id is null or p_local_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id, p_local_id);
  if v_entidad is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_ENTIDAD_FISCAL');
  end if;

  select pg_catalog.jsonb_build_object(
           'entidad_fiscal_id', e.id,
           'nombre', e.nombre_legal,
           'nif_final', case when pg_catalog.length(pg_catalog.btrim(coalesce(e.identificador_fiscal, ''))) >= 3
                             then pg_catalog.right(pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)), 3) end,
           'tiene_nif', coalesce(pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)) ~ '^[A-Z0-9]{9}$', false),
           'simulada', coalesce(e.simulada, true))
    into v_ent
    from public.entidades_fiscales e
   where e.id = v_entidad and e.empresa_id = p_empresa_id;

  select pg_catalog.jsonb_build_object(
           'estado', o.estado,
           'certificado_ref', o.certificado_ref,
           'nif_final', pg_catalog.right(o.nif, 3),
           'nif_coincide', (select pg_catalog.upper(pg_catalog.btrim(e.identificador_fiscal)) from public.entidades_fiscales e
                             where e.id = o.entidad_fiscal_id and e.empresa_id = o.empresa_id) is not distinct from o.nif,
           'activado_at', o.activado_at,
           'desactivado_at', o.desactivado_at)
    into v_obligado
    from private.abc_verifactu_obligados_produccion o
   where o.empresa_id = p_empresa_id and o.entidad_fiscal_id = v_entidad;

  select pg_catalog.jsonb_build_object(
           'pendientes', count(*) filter (where s.estado in ('PENDIENTE', 'DESCONOCIDO', 'EN_ENVIO')),
           'aceptados', count(*) filter (where s.estado in ('ACEPTADO', 'ACEPTADO_CON_ERRORES')),
           'rechazados', count(*) filter (where s.estado = 'RECHAZADO'))
    into v_resumen
    from public.abc_verifactu_envio_estado s
   where s.empresa_id = p_empresa_id and s.entidad_fiscal_id = v_entidad;

  select coalesce(pg_catalog.jsonb_agg(x.fila order by x.id desc), '[]'::jsonb)
    into v_eventos
    from (
      select ev.id,
             pg_catalog.jsonb_build_object('tipo', ev.tipo, 'motivo', ev.motivo, 'creado_at', ev.created_at) as fila
        from private.abc_verifactu_produccion_eventos ev
       where ev.tipo in ('ENCENDER', 'APAGAR')
          or (ev.empresa_id = p_empresa_id and ev.entidad_fiscal_id = v_entidad)
       order by ev.id desc
       limit 5
    ) x;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'activo', coalesce((select p.activo from private.abc_verifactu_produccion p where p.id), false),
    'cambiado_at', (select p.cambiado_at from private.abc_verifactu_produccion p where p.id),
    'identidad_lista', private.abc_verifactu_sistema_informatico('PRODUCCION') is not null,
    'entidad', v_ent,
    'obligado', v_obligado,
    'listo', private.abc_verifactu_prod_listo(p_empresa_id, v_entidad),
    'resumen', v_resumen,
    'eventos', v_eventos);
end $$;

revoke all on function private.abc_verifactu_prod_listo(text, uuid) from public, anon, authenticated;
revoke all on function public.abc_verifactu_prod_activar_obligado(text, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_activar_obligado(text, uuid, text, text, text, text) to authenticated;
revoke all on function public.abc_verifactu_prod_estado_local(text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_estado_local(text, text) to authenticated;
