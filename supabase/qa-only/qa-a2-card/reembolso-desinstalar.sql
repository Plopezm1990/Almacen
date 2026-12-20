-- Ejecutar solo contra el proyecto de QA verificado qjqorixtkilwsndqayyx.
-- No borra ni revierte reembolsos ni registros de auditoría anteriores.
begin;
drop function if exists public.abc_qa_a2_resolver_reembolso(text,text,uuid,numeric,text,text);
notify pgrst, 'reload schema';
commit;
