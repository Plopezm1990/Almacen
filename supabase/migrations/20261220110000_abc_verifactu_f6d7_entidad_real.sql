-- D6 paso 6d (parte 7): datos fiscales reales de la entidad de un negocio, desde la sección de producción.
--
-- Por qué: toda entidad fiscal nace «simulada (de pruebas)» y el programa no tenía ninguna forma de escribir su NIF y su
-- razón social ni de marcarla como real. Una entidad simulada nunca va a la AEAT de producción, así que sin esto ningún
-- negocio real podría activarse.
--
-- Qué añade:
--   * private.abc_verifactu_nif_valido(texto): NIF, NIE o CIF español con su dígito o letra de control.
--   * public.abc_verifactu_prod_entidad_fiscal(...): solo el administrador de la plataforma, con motivo y operación
--     única (las mismas comprobaciones que encender o activar). Con p_real = true escribe la razón social y el NIF
--     (escrito dos veces en la pantalla) y marca la entidad como real; con p_real = false la vuelve a simulada.
--     No se puede tocar mientras el negocio esté activado para producción, ni cambiar el NIF o la razón social de una
--     entidad que ya tiene registros encadenados con otros datos.
--   * Dos tipos nuevos en el registro de cambios: ENTIDAD_REAL y ENTIDAD_SIMULADA.
--
-- No envía nada, no enciende nada, no activa ningún negocio y no lleva datos de ningún negocio. Idempotente.

do $$
begin
  if to_regprocedure('private.abc_verifactu_prod_operacion(text,text)') is null
     or to_regclass('private.abc_verifactu_produccion_eventos') is null
     or to_regclass('private.abc_verifactu_obligados_produccion') is null
     or to_regclass('public.abc_verifactu_registros') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'entidades_fiscales' and column_name = 'simulada') then
    raise exception 'f6d7: falta el paso 6d (barreras de producción) o la entidad fiscal';
  end if;
end $$;

-- NIF, NIE o CIF español con control. ----------------------------------------------------------------
create or replace function private.abc_verifactu_nif_valido(p_nif text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := pg_catalog.upper(pg_catalog.regexp_replace(coalesce(p_nif, ''), '[[:space:]-]', '', 'g'));
  v_letras constant text := 'TRWAGMYFPDXBNJZSQVHLCKE';
  v_num bigint;
  v_par int := 0;
  v_impar int := 0;
  v_d int;
  v_control int;
  v_letra text;
begin
  if v ~ '^[0-9]{8}[A-Z]$' then
    v_num := pg_catalog.substr(v, 1, 8)::bigint;
    return pg_catalog.substr(v, 9, 1) = pg_catalog.substr(v_letras, (v_num % 23)::int + 1, 1);
  end if;
  if v ~ '^[XYZ][0-9]{7}[A-Z]$' then
    v_num := (pg_catalog.strpos('XYZ', pg_catalog.substr(v, 1, 1)) - 1)::text || pg_catalog.substr(v, 2, 7);
    return pg_catalog.substr(v, 9, 1) = pg_catalog.substr(v_letras, (v_num % 23)::int + 1, 1);
  end if;
  if v ~ '^[A-HJNPQRSUVW][0-9]{7}[0-9A-J]$' then
    for i in 1..7 loop
      v_d := pg_catalog.substr(v, i + 1, 1)::int;
      if i % 2 = 0 then
        v_par := v_par + v_d;
      else
        v_impar := v_impar + case when v_d * 2 > 9 then v_d * 2 - 9 else v_d * 2 end;
      end if;
    end loop;
    v_control := (10 - (v_par + v_impar) % 10) % 10;
    v_letra := pg_catalog.substr('JABCDEFGHI', v_control + 1, 1);
    if pg_catalog.substr(v, 1, 1) in ('A', 'B', 'E', 'H') then
      return pg_catalog.substr(v, 9, 1) = v_control::text;
    end if;
    if pg_catalog.substr(v, 1, 1) in ('K', 'P', 'Q', 'S') then
      return pg_catalog.substr(v, 9, 1) = v_letra;
    end if;
    return pg_catalog.substr(v, 9, 1) in (v_control::text, v_letra);
  end if;
  return false;
end $$;

-- Registro de cambios: dos tipos nuevos. --------------------------------------------------------------
alter table private.abc_verifactu_produccion_eventos drop constraint if exists abc_verifactu_produccion_eventos_tipo_ck;
alter table private.abc_verifactu_produccion_eventos add constraint abc_verifactu_produccion_eventos_tipo_ck
  check (tipo in ('ENCENDER', 'APAGAR', 'ACTIVAR_OBLIGADO', 'DESACTIVAR_OBLIGADO', 'ENTIDAD_REAL', 'ENTIDAD_SIMULADA'));

-- Datos fiscales reales de la entidad (o volver a simulada). ------------------------------------------
create or replace function public.abc_verifactu_prod_entidad_fiscal(
  p_empresa_id text,
  p_entidad_fiscal_id uuid,
  p_real boolean,
  p_nombre_legal text,
  p_nif text,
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
  v_ent public.entidades_fiscales%rowtype;
  v_nombre text := pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_nombre_legal, '')), '[[:space:]]+', ' ', 'g');
  v_nif text := pg_catalog.upper(pg_catalog.regexp_replace(coalesce(p_nif, ''), '[[:space:]-]', '', 'g'));
  v_resultado jsonb;
begin
  if v_corte is not null then return v_corte; end if;
  if p_empresa_id is null or p_entidad_fiscal_id is null or p_real is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;
  select * into v_ent from public.entidades_fiscales e
   where e.id = p_entidad_fiscal_id and e.empresa_id = p_empresa_id
   for update;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_NO_ENCONTRADA');
  end if;
  -- Con el negocio activado no se toca nada: primero se desactiva.
  if exists (select 1 from private.abc_verifactu_obligados_produccion o
              where o.empresa_id = p_empresa_id and o.entidad_fiscal_id = p_entidad_fiscal_id and o.estado = 'ACTIVO') then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'OBLIGADO_ACTIVO');
  end if;

  if p_real then
    if pg_catalog.length(v_nombre) not between 2 and 120 or v_nombre ~ '[[:cntrl:]]' then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'NOMBRE_INVALIDO');
    end if;
    if not private.abc_verifactu_nif_valido(v_nif) then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'NIF_INVALIDO');
    end if;
    -- La cadena ya encadenada no puede quedar con otro emisor.
    if exists (select 1 from public.abc_verifactu_registros r
                where r.empresa_id = p_empresa_id and r.entidad_fiscal_id = p_entidad_fiscal_id and r.estado = 'ENCADENADO'
                  and (r.id_emisor is distinct from v_nif or r.nombre_razon_emisor is distinct from v_nombre)) then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'ENTIDAD_CON_REGISTROS');
    end if;
    update public.entidades_fiscales e
       set nombre_legal = v_nombre, identificador_fiscal = v_nif, simulada = false,
           version = coalesce(e.version, 0) + 1, updated_at = pg_catalog.now()
     where e.id = p_entidad_fiscal_id and e.empresa_id = p_empresa_id;
    v_resultado := pg_catalog.jsonb_build_object('ok', true, 'simulada', false, 'nombre', v_nombre,
                                                 'nif_final', pg_catalog.right(v_nif, 3), 'replayed', false);
  else
    update public.entidades_fiscales e
       set simulada = true, version = coalesce(e.version, 0) + 1, updated_at = pg_catalog.now()
     where e.id = p_entidad_fiscal_id and e.empresa_id = p_empresa_id;
    v_resultado := pg_catalog.jsonb_build_object('ok', true, 'simulada', true, 'replayed', false);
  end if;

  insert into private.abc_verifactu_produccion_eventos(operation_id, tipo, empresa_id, entidad_fiscal_id, actor, motivo, resultado)
  values (p_operation_id, case when p_real then 'ENTIDAD_REAL' else 'ENTIDAD_SIMULADA' end, p_empresa_id, p_entidad_fiscal_id,
          auth.uid(), pg_catalog.btrim(p_motivo), v_resultado);
  return v_resultado;
end $$;

revoke all on function private.abc_verifactu_nif_valido(text) from public, anon, authenticated;
revoke all on function public.abc_verifactu_prod_entidad_fiscal(text, uuid, boolean, text, text, text, text) from public, anon, authenticated;
grant execute on function public.abc_verifactu_prod_entidad_fiscal(text, uuid, boolean, text, text, text, text) to authenticated;
