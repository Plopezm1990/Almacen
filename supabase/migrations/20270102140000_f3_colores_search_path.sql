-- F3-3 (docs/plan-maestro/F3_REVISION_PRODUCCION_2027-01-02.md).
-- Supabase avisa de que private.abc_apariencia_colores_validos no fija search_path.
-- Solo usa funciones y operadores de PostgreSQL, así que un search_path vacío no cambia lo que devuelve.
-- No cambia el cuerpo ni los permisos. Se puede aplicar dos veces.
-- Deshacer: supabase/production-migrations/f3-seguridad/R27_deshacer_f3_colores_search_path.sql
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter function private.abc_apariencia_colores_validos(jsonb) set search_path = '';

commit;
