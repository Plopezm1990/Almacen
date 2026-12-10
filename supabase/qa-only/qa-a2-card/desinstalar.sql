-- Run only against the verified QA project qjqorixtkilwsndqayyx.
-- Does not erase or reverse previous test payments or audit records.
begin;
drop function if exists public.abc_qa_a2_resolver_tarjeta(text,text,uuid,numeric,text,text);
notify pgrst, 'reload schema';
commit;
