-- Deshacer APAR-5 (leer el historial de la apariencia):
-- supabase/migrations/20261230100000_apar5_apariencia_historial.sql
--
-- Quita solo la lectura. El historial (public.apariencia_revisiones), la
-- apariencia de cada empresa y las demás funciones no cambian. El programa
-- sigue funcionando: la ventana deja de enseñar «Cambios anteriores».

do $$
begin
  if to_regprocedure('public.abc_apariencia_historial(text)') is null then
    raise exception 'APAR5_DESHACER:no_aplicada';
  end if;
end $$;

drop function public.abc_apariencia_historial(text);
