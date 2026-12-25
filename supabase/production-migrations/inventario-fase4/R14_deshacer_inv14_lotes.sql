-- Deshacer INV-14 (lotes con saldo y retirada): supabase/migrations/20261229100000_inv14_lotes.sql
--
-- Quita los disparadores, las funciones y las tablas de lotes. Los movimientos de stock, los albaranes y
-- el stock no cambian: los lotes son un registro aparte. Se pierde el saldo y el historial de cada lote;
-- al volver a aplicar la migración, los lotes se crean otra vez como «estimado».
-- Se niega mientras haya lotes bloqueados: una retirada en curso no se borra sin decidirlo.

do $$
begin
  if to_regclass('public.inv14_lotes') is null then
    raise exception 'INV14_DESHACER:no_aplicada';
  end if;
  if exists (select 1 from public.inv14_lotes where bloqueado) then
    raise exception 'INV14_DESHACER:lotes_bloqueados' using hint = 'Desbloquea los lotes antes de deshacer.';
  end if;
end $$;

drop trigger if exists inv14_lotes_movimiento on public.movimientos_stock;
drop trigger if exists inv14_lotes_albaran on public.albaranes_empresa;

drop function public.inv14_bloquear_lote(text, text, uuid, boolean, text);
drop function public.inv14_buscar_lote(text, text, text);
drop function public.inv14_lotes_local(text, text);
drop function private.inv14_comprobar_local(text, text);
drop function private.inv14_cargar_existentes();
drop function private.inv14_albaran_trigger();
drop function private.inv14_movimiento_trigger();
drop function private.inv14_anular_lotes_recepcion(public.movimientos_stock, public.movimientos_stock);
drop function private.inv14_devolver(public.movimientos_stock);
drop function private.inv14_consumir(public.movimientos_stock);
drop function private.inv14_crear_lotes_albaran(text, text);
drop function private.inv14_ficha(public.inv14_lotes);
drop function private.inv14_numero(text);
drop function private.inv14_fecha(text);

drop table public.inv14_lote_consumos;
drop table public.inv14_lotes;
drop table private.inv14_errores;
