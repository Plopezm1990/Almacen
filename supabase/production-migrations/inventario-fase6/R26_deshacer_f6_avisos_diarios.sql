-- Deshacer de supabase/migrations/20270102100000_f6_avisos_diarios.sql (fase 6 de inventario, entrega 2).
-- También deshace su arreglo 20270102120000_f6_avisos_diarios_local_activo.sql (solo cambia dos de estas funciones).
-- Quita la tarea programada, las funciones, la tabla de configuración y las dos claves de Vault.
-- Se puede pasar dos veces. La función de servidor avisos-diarios se retira aparte (o se deja: sin la
-- tabla y sin la clave no puede enviar nada).

do $$
begin
  if to_regclass('cron.job') is not null
     and exists (select 1 from cron.job where jobname = 'inv-avisos-diarios') then
    perform cron.unschedule('inv-avisos-diarios');
  end if;
end $$;

drop function if exists private.inv_avisos_diarios_barrido();
drop function if exists public.inv_avisos_diarios_resultado(text, text, text, date, jsonb);
drop function if exists public.inv_avisos_diarios_reclamar(text, timestamptz);
drop function if exists private.inv_avisos_clave_valida(text);
drop function if exists private.inv_avisos_resumen_local(text, text, date);
drop function if exists public.inv_avisos_diarios_guardar(text, text, boolean, smallint);
drop function if exists public.inv_avisos_diarios_leer(text, text);
drop table if exists public.inv_avisos_diarios;

do $$
begin
  if to_regclass('vault.secrets') is not null then
    delete from vault.secrets where name in ('inv_avisos_diarios_token', 'inv_avisos_diarios_url');
  end if;
end $$;
