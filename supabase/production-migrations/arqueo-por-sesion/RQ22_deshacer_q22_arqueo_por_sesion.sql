-- Deshacer Q22 (20270101140000_q22_arqueo_por_sesion.sql).
--
-- Vuelve exactamente a lo de antes: un arqueo activo por día y local.
--   - Si hay más de un arqueo activo el mismo día y local (dos turnos con arqueo), se para con
--     Q22_DESHACER_DUPLICADOS y no cambia nada: hay que anular los sobrantes antes.
--   - Si Q22 no está aplicada, no hace nada.
--   - Si está a medias, se para con Q22_DESHACER_ESTADO_MIXTO.
begin;

do $rq22$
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
    raise exception 'Q22_DESHACER_ESTADO_MIXTO: no existe public.abc_registrar_arqueo_caja';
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

  if v_n_viejo = 1 and v_n_nuevo = 0 and v_idx_dia and not v_idx_sesion and not v_idx_sin_sesion then
    raise notice 'Q22 no está aplicada: no se cambia nada';
    return;
  end if;
  if not (v_n_viejo = 1 and v_n_nuevo = 1 and not v_idx_dia and v_idx_sesion and v_idx_sin_sesion) then
    raise exception 'Q22_DESHACER_ESTADO_MIXTO: (viejo=%, nuevo=%, indice_dia=%, indice_sesion=%, indice_sin_sesion=%)',
      v_n_viejo, v_n_nuevo, v_idx_dia, v_idx_sesion, v_idx_sin_sesion;
  end if;
  if exists(select 1 from public.arqueos_caja
             where estado='ACTIVO'
             group by empresa_id, local_id, fecha having count(*) > 1) then
    raise exception 'Q22_DESHACER_DUPLICADOS: hay más de un arqueo activo en el mismo día y local; anula los sobrantes antes de deshacer';
  end if;

  create unique index pm08_un_arqueo_activo_dia_local
    on public.arqueos_caja(empresa_id, local_id, fecha)
    where estado='ACTIVO';
  drop index public.q22_un_arqueo_activo_sesion;
  drop index public.q22_un_arqueo_activo_dia_sin_sesion;

  execute replace(v_def, v_nuevo, v_viejo);
end
$rq22$;

commit;
