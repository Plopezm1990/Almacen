-- Q22: un arqueo activo por sesión de caja y día, no por día y local.
--
-- Visto en QA-A2 (prueba de las fases 1 a 5): en un segundo turno del mismo día, «Guardar arqueo» no
-- guarda. Desde C03 el arqueo se calcula con las operaciones de UNA sesión de caja, pero quedaban dos
-- reglas de PM08 que solo dejaban un arqueo activo por día y local:
--   1. el índice único public.pm08_un_arqueo_activo_dia_local (empresa_id, local_id, fecha);
--   2. en public.abc_registrar_arqueo_caja, la comprobación «and a.fecha=p_operating_day».
--
-- Qué hace:
--   - índice único por sesión y día (solo arqueos con sesión). Una sesión que sigue abierta al día
--     siguiente puede hacer el arqueo de ese día, como hasta ahora (en QA-A1 hay sesiones así);
--   - índice único por día y local solo para los arqueos antiguos sin sesión (PM08), como hasta ahora;
--   - borra el índice por día;
--   - en abc_registrar_arqueo_caja cambia solo «and a.fecha=p_operating_day» por
--     «and a.fecha=p_operating_day and a.session_id=p_session_id», leyendo la definición viva.
--
-- Si la función o los índices no son los esperados, se para sin cambiar nada (Q22_SIN_COINCIDENCIA o
-- Q22_ESTADO_MIXTO). Si ya está aplicada, no hace nada. No toca datos ni permisos.
-- Deshacer: supabase/production-migrations/arqueo-por-sesion/RQ22_deshacer_q22_arqueo_por_sesion.sql
begin;

do $q22$
declare
  v_firma constant regprocedure := to_regprocedure(
    'public.abc_registrar_arqueo_caja(text,text,text,uuid,uuid,uuid,text,numeric,jsonb,text,date)');
  v_viejo constant text := 'and a.fecha=p_operating_day';
  v_nuevo constant text := 'and a.fecha=p_operating_day and a.session_id=p_session_id';
  v_def text;
  v_n_viejo int;
  v_n_nuevo int;
  v_idx_dia boolean;
  v_idx_sesion boolean;
  v_idx_sin_sesion boolean;
begin
  if v_firma is null then
    raise exception 'Q22_SIN_COINCIDENCIA: no existe public.abc_registrar_arqueo_caja';
  end if;
  v_def := pg_get_functiondef(v_firma);
  v_n_viejo := (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo);
  v_n_nuevo := (length(v_def) - length(replace(v_def, v_nuevo, ''))) / length(v_nuevo);

  select exists(select 1 from pg_indexes where schemaname='public' and tablename='arqueos_caja'
                 and indexname='pm08_un_arqueo_activo_dia_local'),
         exists(select 1 from pg_indexes where schemaname='public' and tablename='arqueos_caja'
                 and indexname='q22_un_arqueo_activo_sesion'),
         exists(select 1 from pg_indexes where schemaname='public' and tablename='arqueos_caja'
                 and indexname='q22_un_arqueo_activo_dia_sin_sesion')
    into v_idx_dia, v_idx_sesion, v_idx_sin_sesion;

  -- El texto nuevo contiene el viejo: aplicada = nuevo 1 vez (y viejo 1 vez, dentro del nuevo).
  if v_n_nuevo = 1 and v_n_viejo = 1 and not v_idx_dia and v_idx_sesion and v_idx_sin_sesion then
    raise notice 'Q22 ya estaba aplicada: no se cambia nada';
    return;
  end if;
  if v_n_viejo <> 1 or v_n_nuevo > 1 then
    raise exception 'Q22_SIN_COINCIDENCIA: la función no es la esperada (viejo=%, nuevo=%)', v_n_viejo, v_n_nuevo;
  end if;
  if not (v_n_viejo = 1 and v_n_nuevo = 0 and v_idx_dia and not v_idx_sesion and not v_idx_sin_sesion) then
    raise exception 'Q22_ESTADO_MIXTO: Q22 está a medias (viejo=%, nuevo=%, indice_dia=%, indice_sesion=%, indice_sin_sesion=%)',
      v_n_viejo, v_n_nuevo, v_idx_dia, v_idx_sesion, v_idx_sin_sesion;
  end if;
  if exists(select 1 from public.arqueos_caja
             where estado='ACTIVO' and session_id is not null
             group by empresa_id, local_id, session_id, fecha having count(*) > 1) then
    raise exception 'Q22_DUPLICADOS: hay más de un arqueo activo en la misma sesión y día';
  end if;

  create unique index q22_un_arqueo_activo_sesion
    on public.arqueos_caja(empresa_id, local_id, session_id, fecha)
    where estado='ACTIVO' and session_id is not null;
  create unique index q22_un_arqueo_activo_dia_sin_sesion
    on public.arqueos_caja(empresa_id, local_id, fecha)
    where estado='ACTIVO' and session_id is null;
  drop index public.pm08_un_arqueo_activo_dia_local;

  execute replace(v_def, v_viejo, v_nuevo);
end
$q22$;

commit;
