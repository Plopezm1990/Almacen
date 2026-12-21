-- QA-only · preparar el mapeo producto/espacio sin activar el motor
-- No ejecutar en producción ni en otro local.
begin;
set local transaction read write;

do $$
begin
  if not exists (
    select 1 from public.locales
     where empresa_id='QA-EMP-A' and id='QA-A2' and activo
  ) then
    raise exception 'guard_qa_a2_no_cumplido';
  end if;
end
$$;

-- El mapeo se copia de los saldos ya conciliados; no modifica cantidades.
insert into public.stock_producto_espacios(
  empresa_id, local_id, producto_id, espacio_id, prioridad, es_principal, activo
)
select
  s.empresa_id,
  s.local_id,
  s.producto_id,
  s.espacio_id,
  case when s.espacio_id='legacy:QA-EMP-A:QA-A2:almacen-general' then 0 else 10 end,
  s.espacio_id='legacy:QA-EMP-A:QA-A2:almacen-general',
  true
from public.stock_espacio_saldo s
where s.empresa_id='QA-EMP-A'
  and s.local_id='QA-A2'
on conflict (empresa_id,local_id,producto_id,espacio_id) do nothing;

update public.stock_producto_espacios
   set es_principal = (espacio_id='legacy:QA-EMP-A:QA-A2:almacen-general'),
       updated_at=now()
 where empresa_id='QA-EMP-A'
   and local_id='QA-A2';

update public.stock_espacio_saldo
   set es_principal = (espacio_id='legacy:QA-EMP-A:QA-A2:almacen-general'),
       updated_at=now()
 where empresa_id='QA-EMP-A'
   and local_id='QA-A2';

insert into public.stock_espacio_activacion(empresa_id,local_id,estado,version)
values ('QA-EMP-A','QA-A2','PREPARADO',1)
on conflict (empresa_id,local_id) do nothing;

commit;
