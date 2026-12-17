-- QA ONLY · carga inicial acotada para el piloto de espacios.
-- Proyecto previsto: qjqorixtkilwsndqayyx.
-- Empresa/local autorizados: QA-EMP-A / QA-A2.
--
-- No ejecutar en producción ni en otro local. La migración estructural no
-- ejecuta esta carga automáticamente. Este script no sobrescribe saldos: si
-- una fila ya existe, el preflight debe comprobarla y explicar la diferencia.

begin;
set local statement_timeout = '30s';

do $$
begin
  if not exists (
    select 1
    from public.locales
    where empresa_id = 'QA-EMP-A'
      and id = 'QA-A2'
      and nombre = 'QA Local A2'
      and activo
  ) then
    raise exception 'qa_espacios_local_no_encontrado: se esperaba QA-EMP-A / QA-A2 / QA Local A2';
  end if;
end;
$$;

insert into public.local_espacios(id, empresa_id, local_id, nombre, tipo, orden)
values
  ('legacy:QA-EMP-A:QA-A2:almacen-general', 'QA-EMP-A', 'QA-A2', 'Almacén general', 'ALMACEN', 0),
  ('legacy:QA-EMP-A:QA-A2:piso-venta', 'QA-EMP-A', 'QA-A2', 'Piso de venta', 'VENTA', 1)
on conflict (id) do nothing;

insert into public.stock_espacio_saldo(
  empresa_id,
  local_id,
  espacio_id,
  producto_id,
  cantidad,
  minimo,
  fraccionable,
  precision_cantidad
)
select
  s.empresa_id,
  s.local_id,
  'legacy:QA-EMP-A:QA-A2:almacen-general',
  s.producto_id,
  s.almacen,
  s.minimo,
  s.fraccionable,
  s.precision_cantidad
from public.stock_ubicacion s
where s.empresa_id = 'QA-EMP-A'
  and s.local_id = 'QA-A2'
on conflict (empresa_id, local_id, espacio_id, producto_id) do nothing;

insert into public.stock_espacio_saldo(
  empresa_id,
  local_id,
  espacio_id,
  producto_id,
  cantidad,
  minimo,
  fraccionable,
  precision_cantidad
)
select
  s.empresa_id,
  s.local_id,
  'legacy:QA-EMP-A:QA-A2:piso-venta',
  s.producto_id,
  s.piso,
  0,
  s.fraccionable,
  s.precision_cantidad
from public.stock_ubicacion s
where s.empresa_id = 'QA-EMP-A'
  and s.local_id = 'QA-A2'
on conflict (empresa_id, local_id, espacio_id, producto_id) do nothing;

select jsonb_build_object(
  'empresa_id', 'QA-EMP-A',
  'local_id', 'QA-A2',
  'espacios_heredados', (
    select count(*)
    from public.local_espacios
    where empresa_id = 'QA-EMP-A'
      and local_id = 'QA-A2'
      and id in ('legacy:QA-EMP-A:QA-A2:almacen-general', 'legacy:QA-EMP-A:QA-A2:piso-venta')
  ),
  'saldos_espacio', (
    select count(*)
    from public.stock_espacio_saldo
    where empresa_id = 'QA-EMP-A'
      and local_id = 'QA-A2'
  ),
  'siguiente_paso', 'ejecutar ESPACIOS_LOCAL_QA_PREFLIGHT_IGUALDAD_2026-12-17.sql y exigir ok=true'
) as carga;

commit;
