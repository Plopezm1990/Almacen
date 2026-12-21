-- Espacios por local · ROLLBACK del tramo T01 (solo antes de activar ningún local)
-- GENERADO desde el ensayo en la copia local de producción: deja la base exactamente
-- como estaba antes del tramo. Se niega si existe cualquier dato espacial.
begin;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

do $guard$
declare r text; n bigint;
begin
  if to_regclass('public.local_espacios') is not null then execute 'select count(*) from public.local_espacios' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T01_HAY_DATOS:public.local_espacios=%', n; end if; end if;
  if to_regclass('public.local_plantas') is not null then execute 'select count(*) from public.local_plantas' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T01_HAY_DATOS:public.local_plantas=%', n; end if; end if;
  if to_regclass('public.stock_espacio_activacion') is not null then execute 'select count(*) from public.stock_espacio_activacion' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T01_HAY_DATOS:public.stock_espacio_activacion=%', n; end if; end if;
  if to_regclass('public.stock_espacio_movimientos') is not null then execute 'select count(*) from public.stock_espacio_movimientos' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T01_HAY_DATOS:public.stock_espacio_movimientos=%', n; end if; end if;
  if to_regclass('public.stock_espacio_operacion_detalle') is not null then execute 'select count(*) from public.stock_espacio_operacion_detalle' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T01_HAY_DATOS:public.stock_espacio_operacion_detalle=%', n; end if; end if;
  if to_regclass('public.stock_espacio_saldo') is not null then execute 'select count(*) from public.stock_espacio_saldo' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T01_HAY_DATOS:public.stock_espacio_saldo=%', n; end if; end if;
  if to_regclass('public.stock_producto_espacios') is not null then execute 'select count(*) from public.stock_producto_espacios' into n;
    if n > 0 then raise exception 'ESPACIOS_ROLLBACK_T01_HAY_DATOS:public.stock_producto_espacios=%', n; end if; end if;
  foreach r in array array['public.local_espacios','public.local_plantas','public.stock_espacio_activacion','public.stock_espacio_movimientos','public.stock_espacio_movimientos_id_seq','public.stock_espacio_operacion_detalle','public.stock_espacio_saldo','public.stock_estado_espacio','public.stock_producto_espacios','private.espacios_puede_gestionar(text,text)','private.stock_espacio_aplicar_delta(text,text,text,text,numeric,numeric,boolean,smallint)','public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean)','public.actualizar_planta_local(text,text,integer,text,boolean)','public.configurar_espacio_producto(text,text,text,text,numeric,boolean,smallint,boolean)','public.crear_espacio_local(text,text,text,text,text,text,text,text,integer)','public.crear_planta_local(text,text,text,text,integer,text)','public.eliminar_espacio_local(text)','public.registrar_movimiento_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb,bigint)','public.revertir_operacion_stock_espacio(text,text,jsonb)','public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb)']::text[] loop
    if to_regclass(r) is null and to_regprocedure(r) is null then raise exception 'ESPACIOS_ROLLBACK_T01_TRAMO_NO_INSTALADO:%', r; end if;
  end loop;
  foreach r in array array['public.stock_espacio_cubeta_compatibilidad','private.pm12_bloquear_conteo_documental(text,text,text)','private.pm12_bloquear_devolucion_espacial()','private.pm12_normalizar_intencion_conteo(jsonb)','private.pm12_permiso_espacios(text,text,text,text,text)','private.pm12_rechazar_aplicacion_conteo_cancelado()','private.pm12_registrar_venta_espacial(text,text,text,text,numeric,numeric,numeric,bigint,jsonb)','private.pm12_resolver_permiso_espacios(text,text,text,text,text,text)','private.pm12_revertir_venta_espacial(text,text,text)','public.abc_consultar_estado_stock_cierre(text,text,uuid)','public.configurar_espacio_cubeta(text,text,text,text,boolean)','public.pm12_cancelar_conteo(text,text,text,jsonb)','public.pm12_cancelar_conteo_stock_espacios(text,text,jsonb,jsonb)','public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb)','public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb)','public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text)']::text[] loop
    if to_regclass(r) is not null or to_regprocedure(r) is not null then raise exception 'ESPACIOS_ROLLBACK_T01_DESHACER_ANTES_T02:%', r; end if;
  end loop;
end $guard$;

drop view public.stock_estado_espacio;
drop policy if exists espacios_espacios_select on public.local_espacios;
drop policy if exists espacios_plantas_select on public.local_plantas;
drop policy if exists espacios_activacion_select on public.stock_espacio_activacion;
drop policy if exists espacios_movimientos_select on public.stock_espacio_movimientos;
drop policy if exists espacios_operacion_detalle_select on public.stock_espacio_operacion_detalle;
drop policy if exists espacios_stock_select on public.stock_espacio_saldo;
drop policy if exists espacios_producto_select on public.stock_producto_espacios;
drop function private.espacios_puede_gestionar(text,text);
drop function private.stock_espacio_aplicar_delta(text,text,text,text,numeric,numeric,boolean,smallint);
drop function public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean);
drop function public.actualizar_planta_local(text,text,integer,text,boolean);
drop function public.configurar_espacio_producto(text,text,text,text,numeric,boolean,smallint,boolean);
drop function public.crear_espacio_local(text,text,text,text,text,text,text,text,integer);
drop function public.crear_planta_local(text,text,text,text,integer,text);
drop function public.eliminar_espacio_local(text);
drop function public.registrar_movimiento_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb,bigint);
drop function public.revertir_operacion_stock_espacio(text,text,jsonb);
drop function public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb);
drop table public.local_espacios, public.local_plantas, public.stock_espacio_activacion, public.stock_espacio_movimientos, public.stock_espacio_operacion_detalle, public.stock_espacio_saldo, public.stock_producto_espacios;
drop sequence if exists public.stock_espacio_movimientos_id_seq;

commit;
