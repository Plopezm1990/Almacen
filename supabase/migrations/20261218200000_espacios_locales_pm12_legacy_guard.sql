-- Endurecimiento PM12 para que un local ACTIVO no pueda escribir por el
-- recorrido agregado antiguo y dejar desincronizado el ledger espacial.

create or replace function public.pm12_confirmar_ajuste_stock(
  p_operation_id text, p_empresa_id text, p_local_id text,
  p_intencion jsonb, p_plan jsonb, p_bases jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
begin
  if exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id
       and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacial_requiere_conteo_por_espacio';
  end if;
  return private.pm12_confirmar_ajuste_stock(
    p_operation_id,p_empresa_id,p_local_id,p_intencion,p_plan,p_bases
  );
end;
$$;

revoke all on function public.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb) from public, anon;
grant execute on function public.pm12_confirmar_ajuste_stock(text,text,text,jsonb,jsonb,jsonb) to authenticated;
