-- Deshacer de supabase/migrations/20270102140000_f3_colores_search_path.sql (F3-3).
-- Quita el search_path fijo y deja la función como estaba. No cambia el cuerpo. Se puede pasar dos veces.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter function private.abc_apariencia_colores_validos(jsonb) reset search_path;

commit;
