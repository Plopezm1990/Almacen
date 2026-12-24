-- Deshacer INV-13, entrega 4, paso 1 (20261227100000_inv13_recetas_servidor.sql).
-- Quita las recetas del servidor, el interruptor por local y sus tres funciones. No toca el stock ni
-- las fichas de coste (fichasCosto), que siguen en la lista de siempre.
-- Se niega si algún local tiene el interruptor encendido: primero hay que apagarlo.
-- Si ya está aplicado el paso 3 (descontar al vender), se niega: antes hay que deshacer ese paso.

begin;

set local lock_timeout = '5s';

do $comprobar$
begin
  if to_regclass('public.inv13_recetas') is null and to_regclass('public.inv13_recetas_local') is null
     and to_regprocedure('public.inv13_guardar_receta(text,text,text,text,numeric,jsonb,text)') is null then
    raise exception 'INV13_DESHACER:no_instalada';
  end if;
  -- El paso 3 (20261227110000_inv13b_recetas_venta.sql) usa las recetas al vender: se deshace antes con
  -- R13b_deshacer_inv13b_recetas_venta.sql.
  if to_regclass('public.inv13_faltantes') is not null
     or to_regprocedure('private.inv13_receta_venta(text,text,text)') is not null then
    raise exception 'INV13_DESHACER:paso3_instalado';
  end if;
  if to_regclass('public.inv13_recetas_local') is not null then
    if exists (select 1 from public.inv13_recetas_local where activo) then
      raise exception 'INV13_DESHACER:recetas_activas';
    end if;
  end if;
end
$comprobar$;

drop function if exists public.inv13_activar_recetas(text, text, boolean);
drop function if exists public.inv13_borrar_receta(text, text, text);
drop function if exists public.inv13_guardar_receta(text, text, text, text, numeric, jsonb, text);
drop table if exists public.inv13_recetas_local;
drop table if exists public.inv13_recetas;

commit;
