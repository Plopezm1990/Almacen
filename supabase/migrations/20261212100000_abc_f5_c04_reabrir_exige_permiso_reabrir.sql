-- Hallazgo E-1 (ensayo de la promoción F5, 12/12/2026). Va SIEMPRE detrás de 20261130180000.
--
-- 20261130180000_abc_f5_s_c04_terminal_authority.sql reescribe entera public.abc_reabrir_cierre_provisional
-- para exigir que el terminal siga vinculado a la sesión y, al hacerlo, cambia la capacidad que exige:
--   antes (producción; pieza 5 de permisos, 20261002240000):  ABC_CIERRE_REABRIR
--        por defecto solo Propietario; configurable en Configuración > Permisos, con techo ENCARGADO
--   después de 180000 (y hoy en QA):                          ABC_CAJA_OPERAR
--        Propietario, Encargado y Cajero/a
-- Con 180000 sola, cualquier Cajero/a podría reabrir un cierre provisional y la casilla «Reabrir cierre»
-- dejaría de tener efecto. No era una decisión: es un efecto de reescribir la función entera.
--
-- Corrección: la reapertura vuelve a exigir ABC_CIERRE_REABRIR y conserva la comprobación de terminal
-- de 180000. Se parchea la definición VIVA (sin arrastrar deriva entre el repositorio y lo desplegado),
-- es idempotente y falla en voz alta si la forma esperada no está. Si la función ya exige
-- ABC_CIERRE_REABRIR (producción antes de 180000), no cambia nada.
--
-- Si 20261130180000 se vuelve a ejecutar alguna vez, esta migración tiene que ejecutarse detrás otra vez.
--
-- Ensayo: docs/rediseno/auditoria-tpv/ENSAYO_MIGRACIONES_F5_2026-12-12.md
-- Contrato: tests/rediseno/e1-reabrir-cierre-exige-permiso-pglite-contract.mjs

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
