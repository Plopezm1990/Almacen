-- Vuelta atrás de la promoción F5 (+ 20261212100000 y 20261212110000) a producción.
-- Se ensaya en tests/rediseno/ensayo-f5-migraciones-pglite.mjs.
--
-- Orden:
--   1. Restaurar las tres funciones reescritas con su definición viva de antes (carpeta prod-antes/):
--        prod-antes/abc_finalizar_cierre_sesion_caja.sql
--        prod-antes/abc_reabrir_cierre_provisional.sql
--        prod-antes/abc_cerrar_cuenta_pagada.sql
--   2. Ejecutar este archivo: quita el disparador y las funciones que F5 crea de cero.
--
-- No borra datos: las zonas, mesas y conteos creados mientras F5 estuvo activo se quedan en sus tablas
-- (son tablas que ya existían). Las ventas fiscales que 20261212110000 haya sellado siguen selladas: deshacer eso
-- sería una corrección de datos aparte.
-- Antes de ejecutarlo, comprobar que no hay ninguna sesión en CIERRE_PROVISIONAL creada con el arqueo
-- por denominaciones (la web publicada llama a abc_confirmar_cierre_provisional_v2).

begin;

drop trigger if exists abc_f5_c04_guard_movimiento_post_conteo on public.caja_operaciones;
drop function if exists private.abc_c04_guard_movimiento_post_conteo();

drop function if exists public.abc_confirmar_cierre_provisional_v2(text,text,text,uuid,uuid,text,numeric,date,text,jsonb);
drop function if exists public.abc_obtener_conteo_cierre(text,text,uuid);

drop function if exists public.abc_config_listar_plano_sala(text,text);
drop function if exists public.abc_config_crear_zona(text,text,text,uuid,text,text,text,integer);
drop function if exists public.abc_config_actualizar_zona(text,text,text,uuid,text,text,text,integer,boolean,bigint);
drop function if exists public.abc_config_crear_mesa(text,text,text,uuid,uuid,text,text,integer,integer);
drop function if exists public.abc_config_actualizar_mesa(text,text,text,uuid,uuid,text,text,integer,integer,boolean,text,bigint);

commit;
