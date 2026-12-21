-- Preflight de igualdad para la migración de espacios por local.
-- SOLO LECTURA. Ejecutar en QA después de aplicar la migración de estructura
-- y antes de activar stock_espacio_saldo como fuente autoritativa.
-- No usar en producción como paso de despliegue: este informe debe revisarse
-- y aprobarse antes de preparar el PR de activación.

begin;
set local statement_timeout = '30s';
set transaction read only;

with legado as (
  select
    s.empresa_id,
    s.local_id,
    s.producto_id,
    'ALMACEN'::text as cubeta,
    coalesce(s.almacen, 0)::numeric as cantidad,
    coalesce(s.minimo, 0)::numeric as minimo,
    coalesce(s.fraccionable, false) as fraccionable,
    coalesce(s.precision_cantidad, 0)::integer as precision_cantidad
  from public.stock_ubicacion s
  where s.empresa_id = 'QA-EMP-A'
    and s.local_id = 'QA-A2'
  union all
  select
    s.empresa_id,
    s.local_id,
    s.producto_id,
    'VENTA'::text as cubeta,
    coalesce(s.piso, 0)::numeric as cantidad,
    0::numeric as minimo,
    coalesce(s.fraccionable, false) as fraccionable,
    coalesce(s.precision_cantidad, 0)::integer as precision_cantidad
  from public.stock_ubicacion s
  where s.empresa_id = 'QA-EMP-A'
    and s.local_id = 'QA-A2'
),
espacio_heredado as (
  select
    s.empresa_id,
    s.local_id,
    s.producto_id,
    case
      when e.id = 'legacy:' || s.empresa_id || ':' || s.local_id || ':almacen-general' then 'ALMACEN'
      when e.id = 'legacy:' || s.empresa_id || ':' || s.local_id || ':piso-venta' then 'VENTA'
      else null
    end as cubeta,
    coalesce(s.cantidad, 0)::numeric as cantidad,
    coalesce(s.minimo, 0)::numeric as minimo,
    coalesce(s.fraccionable, false) as fraccionable,
    coalesce(s.precision_cantidad, 0)::integer as precision_cantidad
  from public.stock_espacio_saldo s
  join public.local_espacios e
    on e.id = s.espacio_id
   and e.empresa_id = s.empresa_id
   and e.local_id = s.local_id
  where e.id in (
    'legacy:' || s.empresa_id || ':' || s.local_id || ':almacen-general',
    'legacy:' || s.empresa_id || ':' || s.local_id || ':piso-venta'
  )
),
comparacion as (
  select
    coalesce(l.empresa_id, h.empresa_id) as empresa_id,
    coalesce(l.local_id, h.local_id) as local_id,
    coalesce(l.producto_id, h.producto_id) as producto_id,
    coalesce(l.cubeta, h.cubeta) as cubeta,
    l.cantidad as cantidad_legado,
    h.cantidad as cantidad_espacio,
    l.minimo as minimo_legado,
    h.minimo as minimo_espacio,
    l.fraccionable as fraccionable_legado,
    h.fraccionable as fraccionable_espacio,
    l.precision_cantidad as precision_legado,
    h.precision_cantidad as precision_espacio
  from legado l
  full join espacio_heredado h
    on h.empresa_id = l.empresa_id
   and h.local_id = l.local_id
   and h.producto_id = l.producto_id
   and h.cubeta = l.cubeta
),
diferencias as (
  select *
  from comparacion
  where cantidad_legado is distinct from cantidad_espacio
     or minimo_legado is distinct from minimo_espacio
     or fraccionable_legado is distinct from fraccionable_espacio
     or precision_legado is distinct from precision_espacio
)
select jsonb_build_object(
  'ok', not exists (select 1 from diferencias),
  'filas_stock_ubicacion', (select count(*) from public.stock_ubicacion where empresa_id = 'QA-EMP-A' and local_id = 'QA-A2'),
  'cubetas_esperadas', (select count(*) from legado),
  'cubetas_heredadas', (select count(*) from espacio_heredado),
  'diferencias', (select count(*) from diferencias),
  'nota', 'ok=true solo confirma igualdad de la compatibilidad heredada; no activa todavía el consumo por espacio'
) as resultado;

with legado as (
  select
    s.empresa_id,
    s.local_id,
    s.producto_id,
    'ALMACEN'::text as cubeta,
    coalesce(s.almacen, 0)::numeric as cantidad,
    coalesce(s.minimo, 0)::numeric as minimo,
    coalesce(s.fraccionable, false) as fraccionable,
    coalesce(s.precision_cantidad, 0)::integer as precision_cantidad
  from public.stock_ubicacion s
  where s.empresa_id = 'QA-EMP-A'
    and s.local_id = 'QA-A2'
  union all
  select
    s.empresa_id,
    s.local_id,
    s.producto_id,
    'VENTA'::text as cubeta,
    coalesce(s.piso, 0)::numeric as cantidad,
    0::numeric as minimo,
    coalesce(s.fraccionable, false) as fraccionable,
    coalesce(s.precision_cantidad, 0)::integer as precision_cantidad
  from public.stock_ubicacion s
  where s.empresa_id = 'QA-EMP-A'
    and s.local_id = 'QA-A2'
), espacio_heredado as (
  select
    s.empresa_id,
    s.local_id,
    s.producto_id,
    case
      when e.id = 'legacy:' || s.empresa_id || ':' || s.local_id || ':almacen-general' then 'ALMACEN'
      when e.id = 'legacy:' || s.empresa_id || ':' || s.local_id || ':piso-venta' then 'VENTA'
      else null
    end as cubeta,
    coalesce(s.cantidad, 0)::numeric as cantidad,
    coalesce(s.minimo, 0)::numeric as minimo,
    coalesce(s.fraccionable, false) as fraccionable,
    coalesce(s.precision_cantidad, 0)::integer as precision_cantidad
  from public.stock_espacio_saldo s
  join public.local_espacios e
    on e.id = s.espacio_id
   and e.empresa_id = s.empresa_id
   and e.local_id = s.local_id
  where e.id in (
    'legacy:' || s.empresa_id || ':' || s.local_id || ':almacen-general',
    'legacy:' || s.empresa_id || ':' || s.local_id || ':piso-venta'
  )
), comparacion as (
  select
    coalesce(l.empresa_id, h.empresa_id) as empresa_id,
    coalesce(l.local_id, h.local_id) as local_id,
    coalesce(l.producto_id, h.producto_id) as producto_id,
    coalesce(l.cubeta, h.cubeta) as cubeta,
    l.cantidad as cantidad_legado,
    h.cantidad as cantidad_espacio,
    l.minimo as minimo_legado,
    h.minimo as minimo_espacio,
    l.fraccionable as fraccionable_legado,
    h.fraccionable as fraccionable_espacio,
    l.precision_cantidad as precision_legado,
    h.precision_cantidad as precision_espacio
  from legado l
  full join espacio_heredado h
    on h.empresa_id = l.empresa_id
   and h.local_id = l.local_id
   and h.producto_id = l.producto_id
   and h.cubeta = l.cubeta
), diferencias as (
  select *
  from comparacion
  where cantidad_legado is distinct from cantidad_espacio
     or minimo_legado is distinct from minimo_espacio
     or fraccionable_legado is distinct from fraccionable_espacio
     or precision_legado is distinct from precision_espacio
)
select *
from diferencias
order by empresa_id, local_id, producto_id, cubeta
limit 500;

rollback;
