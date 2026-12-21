-- Espacios por local · producción · P01: preparar UN local (queda en PREPARADO).
--
-- Solo después de T01, T02 y T03, y solo con autorización expresa del
-- propietario para ese local concreto. No activa el local: deja el modelo
-- espacial preparado y conciliado, y la venta sigue por la ruta heredada.
-- La activación (PREPARADO → ACTIVO) es otro paso, con su propia autorización.
--
-- Antes de ejecutarlo, sustituir los DOS valores marcados abajo por la empresa
-- y el local autorizados. Si se ejecuta sin sustituirlos, se aborta.
--
-- Qué hace (equivale a los scripts 01+02+03 usados en QA):
--   1. crea los dos espacios heredados del local: «Almacén general» y «Piso de venta»;
--   2. copia los saldos heredados actuales (almacén y piso) a esos espacios;
--   3. asigna cada producto a sus espacios (principal = almacén);
--   4. registra qué espacio representa cada cubeta heredada (ALMACEN / VENTA);
--   5. crea la fila de activación en PREPARADO;
--   6. comprueba 0 descuadres; si hay alguno, se deshace todo.

begin;
set local lock_timeout = '10s';
set local statement_timeout = '60s';

select set_config('espacios.empresa_id', '__EMPRESA_AUTORIZADA__', true),
       set_config('espacios.local_id',   '__LOCAL_AUTORIZADO__',   true);

do $preflight$
declare
  e text := current_setting('espacios.empresa_id');
  l text := current_setting('espacios.local_id');
begin
  if e like '\_\_%' or l like '\_\_%' then
    raise exception 'ESPACIOS_P01_SIN_PARAMETROS: sustituir empresa y local autorizados';
  end if;
  if to_regprocedure('public.eliminar_planta_local(text)') is null
     or to_regclass('public.stock_espacio_cubeta_compatibilidad') is null then
    raise exception 'ESPACIOS_P01_PAQUETE_INCOMPLETO: aplicar T01, T02 y T03 antes';
  end if;
  if not exists (select 1 from public.locales where empresa_id = e and id = l and activo) then
    raise exception 'ESPACIOS_P01_LOCAL_NO_ENCONTRADO_O_INACTIVO';
  end if;
  if not exists (select 1 from public.stock_ubicacion where empresa_id = e and local_id = l) then
    raise exception 'ESPACIOS_P01_LOCAL_SIN_STOCK';
  end if;
  if exists (select 1 from public.stock_espacio_activacion where empresa_id = e and local_id = l)
     or exists (select 1 from public.local_espacios where empresa_id = e and local_id = l)
     or exists (select 1 from public.stock_espacio_saldo where empresa_id = e and local_id = l)
     or exists (select 1 from public.stock_espacio_movimientos where empresa_id = e and local_id = l) then
    raise exception 'ESPACIOS_P01_LOCAL_YA_PREPARADO: revisar y conciliar, no repetir';
  end if;
end
$preflight$;

-- 1. espacios heredados
insert into public.local_espacios(id, empresa_id, local_id, nombre, tipo, orden)
select 'legacy:' || e || ':' || l || ':almacen-general', e, l, 'Almacén general', 'ALMACEN', 0
  from (select current_setting('espacios.empresa_id') e, current_setting('espacios.local_id') l) p
union all
select 'legacy:' || e || ':' || l || ':piso-venta', e, l, 'Piso de venta', 'VENTA', 1
  from (select current_setting('espacios.empresa_id') e, current_setting('espacios.local_id') l) p;

-- 2. saldos = cubetas heredadas actuales
insert into public.stock_espacio_saldo(empresa_id, local_id, espacio_id, producto_id, cantidad, minimo, fraccionable, precision_cantidad)
select s.empresa_id, s.local_id, 'legacy:' || s.empresa_id || ':' || s.local_id || ':almacen-general',
       s.producto_id, s.almacen, s.minimo, s.fraccionable, s.precision_cantidad
  from public.stock_ubicacion s
 where s.empresa_id = current_setting('espacios.empresa_id') and s.local_id = current_setting('espacios.local_id');

insert into public.stock_espacio_saldo(empresa_id, local_id, espacio_id, producto_id, cantidad, minimo, fraccionable, precision_cantidad)
select s.empresa_id, s.local_id, 'legacy:' || s.empresa_id || ':' || s.local_id || ':piso-venta',
       s.producto_id, s.piso, 0, s.fraccionable, s.precision_cantidad
  from public.stock_ubicacion s
 where s.empresa_id = current_setting('espacios.empresa_id') and s.local_id = current_setting('espacios.local_id');

-- 3. producto ↔ espacios (principal = almacén general)
insert into public.stock_producto_espacios(empresa_id, local_id, producto_id, espacio_id, prioridad, es_principal, activo)
select s.empresa_id, s.local_id, s.producto_id, s.espacio_id,
       case when s.espacio_id like '%:almacen-general' then 0 else 10 end,
       s.espacio_id like '%:almacen-general',
       true
  from public.stock_espacio_saldo s
 where s.empresa_id = current_setting('espacios.empresa_id') and s.local_id = current_setting('espacios.local_id');

update public.stock_espacio_saldo
   set es_principal = (espacio_id like '%:almacen-general'), updated_at = now()
 where empresa_id = current_setting('espacios.empresa_id') and local_id = current_setting('espacios.local_id');

-- 4. cubetas heredadas
insert into public.stock_espacio_cubeta_compatibilidad(empresa_id, local_id, espacio_id, cubeta, activo, origen)
select e, l, 'legacy:' || e || ':' || l || ':almacen-general', 'ALMACEN', true, 'HEREDADO'
  from (select current_setting('espacios.empresa_id') e, current_setting('espacios.local_id') l) p
union all
select e, l, 'legacy:' || e || ':' || l || ':piso-venta', 'VENTA', true, 'HEREDADO'
  from (select current_setting('espacios.empresa_id') e, current_setting('espacios.local_id') l) p;

-- 5. activación en PREPARADO (no ACTIVO)
insert into public.stock_espacio_activacion(empresa_id, local_id, estado, version)
values (current_setting('espacios.empresa_id'), current_setting('espacios.local_id'), 'PREPARADO', 1);

-- 6. postflight: 0 descuadres, 2 cubetas, estado PREPARADO
do $postflight$
declare
  e text := current_setting('espacios.empresa_id');
  l text := current_setting('espacios.local_id');
  v_descuadres bigint;
  v_productos bigint;
  v_cubetas bigint;
begin
  select count(*) into v_productos from public.stock_ubicacion where empresa_id = e and local_id = l;
  select count(*) into v_descuadres
    from public.stock_ubicacion s
    left join public.stock_espacio_saldo a on a.empresa_id = s.empresa_id and a.local_id = s.local_id and a.producto_id = s.producto_id and a.espacio_id = 'legacy:' || e || ':' || l || ':almacen-general'
    left join public.stock_espacio_saldo p on p.empresa_id = s.empresa_id and p.local_id = s.local_id and p.producto_id = s.producto_id and p.espacio_id = 'legacy:' || e || ':' || l || ':piso-venta'
   where s.empresa_id = e and s.local_id = l
     and (a.cantidad is distinct from s.almacen or p.cantidad is distinct from s.piso);
  select count(*) into v_cubetas from public.stock_espacio_cubeta_compatibilidad where empresa_id = e and local_id = l and activo;
  if v_descuadres <> 0 or v_cubetas <> 2
     or (select estado from public.stock_espacio_activacion where empresa_id = e and local_id = l) is distinct from 'PREPARADO' then
    raise exception 'ESPACIOS_P01_POSTFLIGHT_FALLO: descuadres=%, cubetas=%', v_descuadres, v_cubetas;
  end if;
  raise notice 'ESPACIOS_P01_OK productos=% descuadres=0 cubetas=2 estado=PREPARADO', v_productos;
end
$postflight$;

commit;
