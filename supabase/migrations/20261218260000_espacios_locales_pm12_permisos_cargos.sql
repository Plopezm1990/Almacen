-- PM12/PM13 — permisos independientes para espacios, stock y cierres.
-- Ventana QA posterior a F7. No aplicar a QA ni producción sin autorización.
-- Esta migración amplía el catálogo común de cargos; la conexión de cada RPC
-- transaccional al permiso concreto se mantiene en la siguiente migración de
-- wiring para poder revisarla función por función.

begin;
set local lock_timeout = '10s';
set local statement_timeout = '30s';

do $preflight$
declare
  v_missing text[] := array[]::text[];
begin
  if to_regclass('private.pm13_p05_acciones_catalogo') is null then v_missing := array_append(v_missing, 'private.pm13_p05_acciones_catalogo'); end if;
  if to_regprocedure('public.pm13_resolver_cargo_permiso(text,text,text,text,text,text)') is null then v_missing := array_append(v_missing, 'public.pm13_resolver_cargo_permiso'); end if;
  if to_regclass('public.abc_cargo_permisos') is null then v_missing := array_append(v_missing, 'public.abc_cargo_permisos'); end if;
  if to_regclass('public.abc_cargo_pantallas') is null then v_missing := array_append(v_missing, 'public.abc_cargo_pantallas'); end if;
  if to_regclass('public.stock_espacio_activacion') is null then v_missing := array_append(v_missing, 'public.stock_espacio_activacion'); end if;
  if cardinality(v_missing) > 0 then
    raise exception 'PM12_PM13_PERMISOS_PREFLIGHT_FALLO:%', array_to_string(v_missing, ',');
  end if;
end $preflight$;

insert into private.pm13_p05_acciones_catalogo
  (clave, accion, alcance_maximo, modulo, requiere_consulta, consulta_clave, rol_minimo)
values
  ('PM12_ESPACIOS_CONSULTAR', 'CONSULTAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Camarero/a'),
  ('PM12_ESPACIOS_CREAR', 'CREAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_ESPACIOS_EDITAR', 'EDITAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_ESPACIOS_DESACTIVAR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_ESPACIOS_REACTIVAR', 'EDITAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_ESPACIOS_ELIMINAR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_ESPACIOS', true, 'ABC_PANTALLA_LOCALES_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_CONSULTAR', 'CONSULTAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_MAPA_CONSULTAR', 'Camarero/a'),
  ('PM12_STOCK_CONTEO_CREAR', 'CREAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Cajero/a'),
  ('PM12_STOCK_CONTEO_CERRAR', 'EDITAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_AJUSTAR', 'EDITAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_CANCELAR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_REVERTIR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_TRASPASAR', 'CREAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_TRASPASOS_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_TRASPASO_CONFIRMAR', 'EDITAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_TRASPASOS_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_TRASPASO_CANCELAR', 'ANULAR_ELIMINAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_TRASPASOS_CONSULTAR', 'Encargado'),
  ('PM12_STOCK_DIFERENCIA_APROBAR', 'EDITAR', 'LOCAL', 'PM12_STOCK', true, 'ABC_PANTALLA_CONTEO_CONSULTAR', 'Encargado'),
  ('PM12_CIERRES_CONSULTAR', 'CONSULTAR', 'LOCAL', 'PM12_CIERRES', true, 'ABC_PANTALLA_DIAGNOSTICO_CONSULTAR', 'Encargado')
on conflict (clave) do update
  set accion = excluded.accion,
      alcance_maximo = excluded.alcance_maximo,
      modulo = excluded.modulo,
      requiere_consulta = excluded.requiere_consulta,
      consulta_clave = excluded.consulta_clave,
      rol_minimo = excluded.rol_minimo;

-- Punto único que usará el wiring de las RPC PM12. Fail-closed: un cargo sin
-- permiso explícito, sin pantalla de consulta o fuera de su local no opera.
create or replace function private.pm12_resolver_permiso_espacios(
  p_empresa_id text,
  p_local_id text,
  p_clave text,
  p_accion text,
  p_alcance text default 'LOCAL',
  p_empleado_id text default null
) returns jsonb
language sql
stable
security definer
set search_path = 'pg_catalog','public','private','auth','pg_temp'
as $$
  select public.pm13_resolver_cargo_permiso(
    p_empresa_id,
    p_local_id,
    p_clave,
    p_accion,
    p_alcance,
    p_empleado_id
  );
$$;

revoke all on function private.pm12_resolver_permiso_espacios(text,text,text,text,text,text) from public, anon, authenticated, service_role;

comment on table private.pm13_p05_acciones_catalogo is 'Catálogo común PM13; incluye acciones PM12 de espacios, stock, traspasos y cierres.';
comment on function private.pm12_resolver_permiso_espacios(text,text,text,text,text,text) is 'Resolver único fail-closed para el wiring transaccional de PM12; no concede permisos por sí mismo.';

commit;
