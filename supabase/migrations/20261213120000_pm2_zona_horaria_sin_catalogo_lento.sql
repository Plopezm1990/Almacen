-- PM-2 de la auditoría del TPV, 13/12/2026: el cobro tardaba unos 5 s y añadir productos también era lento.
--
-- Causa (medida en QA con EXPLAIN ANALYZE): dos funciones comprobaban la zona horaria del local leyendo
-- `pg_catalog.pg_timezone_names`, que recorre todo el catálogo de zonas del servidor (1196) en cada llamada: ~460 ms.
--   - private.abc_resolver_operating_day_contexto: día operativo (abc_recuperar_cuenta, abc_abrir_cuenta y otras).
--   - private.abc_tarifa_horario_vigente: tarifa por horario (abc_calcular_linea_tpv, al añadir cada línea).
--
-- Cambio:
--   1. Tabla privada private.abc_zonas_horarias_conocidas con los nombres de pg_timezone_names (se llena aquí).
--   2. private.abc_zona_horaria_valida(text): busca en esa tabla (índice, microsegundos). Si no la encuentra, hace la
--      comprobación completa de siempre, así que el resultado es idéntico aunque el servidor añada zonas nuevas.
--   3. Las dos funciones usan esa comprobación. Nada más cambia en ellas.
-- public.abc_configurar_dia_operativo (pantalla de configuración, uso esporádico) se deja como está.
--
-- Se parchea la definición VIVA (idéntica en QA y producción), guardada en docs/rediseno/auditoria-tpv/ensayo-pm2-zona-horaria/:
--   abc_resolver_operating_day_contexto  md5 03c8766188b7122c826edf1a3cd42ae2 -> ee991d31587e40cf26c5b50b52615406
--   abc_tarifa_horario_vigente           md5 dc940b3c4a75197462944ece67d09b21 -> 8ba3974b4c03a6e515aaa67553538b0d
-- Idempotente: si ya está aplicada no hace nada; si encuentra otra definición, falla sin tocar nada.
-- CREATE OR REPLACE conserva propietario, SECURITY DEFINER, search_path y permisos.
--
-- Contrato: tests/rediseno/pm2-zona-horaria-pglite-contract.mjs

create table if not exists private.abc_zonas_horarias_conocidas (
  nombre text primary key
);
revoke all on table private.abc_zonas_horarias_conocidas from public;
do $permisos$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table private.abc_zonas_horarias_conocidas from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table private.abc_zonas_horarias_conocidas from authenticated';
  end if;
end
$permisos$;

insert into private.abc_zonas_horarias_conocidas(nombre)
select tz.name from pg_catalog.pg_timezone_names tz
on conflict (nombre) do nothing;

create or replace function private.abc_zona_horaria_valida(p_nombre text)
returns boolean
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if p_nombre is null then
    return false;
  end if;
  if exists (select 1 from private.abc_zonas_horarias_conocidas z where z.nombre = p_nombre) then
    return true;
  end if;
  -- Respaldo: la comprobación completa (lenta). Solo se llega aquí con un nombre que no está en la tabla.
  return exists (select 1 from pg_catalog.pg_timezone_names tz where tz.name = p_nombre);
end
$function$;
revoke all on function private.abc_zona_horaria_valida(text) from public;
do $permisos$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function private.abc_zona_horaria_valida(text) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function private.abc_zona_horaria_valida(text) from authenticated';
  end if;
end
$permisos$;

do $mig$
declare
  v_def text := pg_get_functiondef('private.abc_resolver_operating_day_contexto(text,text,timestamptz)'::regprocedure);
  v_marca text := E'  if not exists(\n    select 1\n      from pg_catalog.pg_timezone_names tz\n     where tz.name=v_rule.timezone_name\n  ) then\n';
  v_nuevo text := E'  if not private.abc_zona_horaria_valida(v_rule.timezone_name) then\n';
begin
  if md5(v_def) = 'ee991d31587e40cf26c5b50b52615406' then
    raise notice 'pm2 dia operativo: ya aplicada';
    return;
  end if;
  if md5(v_def) <> '03c8766188b7122c826edf1a3cd42ae2' then
    raise exception 'pm2 dia operativo: definicion inesperada (md5 %); no se toca', md5(v_def);
  end if;
  if (length(v_def) - length(replace(v_def, v_marca, ''))) / length(v_marca) <> 1 then
    raise exception 'pm2 dia operativo: la marca no aparece exactamente una vez';
  end if;
  execute replace(v_def, v_marca, v_nuevo);
  if md5(pg_get_functiondef('private.abc_resolver_operating_day_contexto(text,text,timestamptz)'::regprocedure)) <> 'ee991d31587e40cf26c5b50b52615406' then
    raise exception 'pm2 dia operativo: la definicion resultante no es la esperada';
  end if;
end
$mig$;

do $mig$
declare
  v_def text := pg_get_functiondef('private.abc_tarifa_horario_vigente(text,text)'::regprocedure);
  v_marca text := E'  if v_tz is null or not exists(select 1 from pg_catalog.pg_timezone_names tz where tz.name=v_tz) then\n';
  v_nuevo text := E'  if v_tz is null or not private.abc_zona_horaria_valida(v_tz) then\n';
begin
  if md5(v_def) = '8ba3974b4c03a6e515aaa67553538b0d' then
    raise notice 'pm2 tarifa horario: ya aplicada';
    return;
  end if;
  if md5(v_def) <> 'dc940b3c4a75197462944ece67d09b21' then
    raise exception 'pm2 tarifa horario: definicion inesperada (md5 %); no se toca', md5(v_def);
  end if;
  if (length(v_def) - length(replace(v_def, v_marca, ''))) / length(v_marca) <> 1 then
    raise exception 'pm2 tarifa horario: la marca no aparece exactamente una vez';
  end if;
  execute replace(v_def, v_marca, v_nuevo);
  if md5(pg_get_functiondef('private.abc_tarifa_horario_vigente(text,text)'::regprocedure)) <> '8ba3974b4c03a6e515aaa67553538b0d' then
    raise exception 'pm2 tarifa horario: la definicion resultante no es la esperada';
  end if;
end
$mig$;
