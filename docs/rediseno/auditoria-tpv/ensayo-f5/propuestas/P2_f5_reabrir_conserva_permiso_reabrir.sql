-- PROPUESTA (no está en supabase/migrations): ejecutar DESPUÉS de 20261130180000.
--
-- Por qué: 20261130180000_abc_f5_s_c04_terminal_authority.sql reescribe entera
-- public.abc_reabrir_cierre_provisional y, al hacerlo, cambia la capacidad que exige:
--   antes (producción, pieza 5 de permisos):  ABC_CIERRE_REABRIR  (por defecto solo Propietario;
--                                             configurable, con techo ENCARGADO)
--   después (180000, y hoy también en QA):    ABC_CAJA_OPERAR     (Propietario, Encargado y Cajero/a)
-- Es decir, cualquier Cajero/a podría reabrir un cierre provisional y la casilla «Reabrir cierre» de
-- Configuración > Permisos dejaría de tener efecto. El documento de 180000 no lo menciona: es un efecto
-- colateral de reescribir la función entera, no una decisión.
--
-- Qué hace: devuelve la comprobación a ABC_CIERRE_REABRIR y conserva lo que sí aporta 180000
-- (el terminal tiene que seguir vinculado a la sesión). Parchea la definición viva, es idempotente y
-- falla en voz alta si no encuentra exactamente una comprobación de capacidad.
-- Se puede aplicar igual en QA, que hoy tiene el mismo problema.

do $migracion$
declare
  v_oid oid;
  v_def text;
  v_n integer;
  c_old constant text := 'private.abc_tiene_capacidad(p_empresa_id,p_local_id,''ABC_CAJA_OPERAR'')';
  c_new constant text := 'private.abc_tiene_capacidad(p_empresa_id,p_local_id,''ABC_CIERRE_REABRIR'')';
begin
  select p.oid into v_oid
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'abc_reabrir_cierre_provisional' and p.prokind = 'f';
  if v_oid is null then
    raise exception 'FUNCION_OBLIGATORIA_NO_ENCONTRADA: public.abc_reabrir_cierre_provisional';
  end if;
  v_def := pg_get_functiondef(v_oid);

  if strpos(v_def, c_new) > 0 and strpos(v_def, c_old) = 0 then
    raise notice 'ABC_CIERRE_REABRIR ya exigido en %; no se cambia nada', v_oid::regprocedure;
    return;
  end if;
  v_n := (length(v_def) - length(replace(v_def, c_old, ''))) / length(c_old);
  if v_n <> 1 then
    raise exception 'ESTRUCTURA_NO_ENCONTRADA: % tiene % comprobaciones ABC_CAJA_OPERAR', v_oid::regprocedure, v_n;
  end if;
  if strpos(v_def, 'terminal_no_vinculado_sesion') = 0 then
    raise exception 'ESTRUCTURA_NO_ENCONTRADA: % no lleva la comprobación de terminal de 180000', v_oid::regprocedure;
  end if;
  execute replace(v_def, c_old, c_new);
end
$migracion$;

revoke all on function public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date)
  from public,anon,authenticated,service_role;
grant execute on function public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date)
  to authenticated;
