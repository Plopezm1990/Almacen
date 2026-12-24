-- Deshacer INV-30, paso 4c (20261226150000_inv30b_albaranes_proveedores.sql).
-- Quita las claves de albaranes y facturas directas hacia proveedores, sus índices, la restricción
-- única (id, empresa_id) y la función inv30_proveedor_en_uso. No toca ningún dato.
-- Después, la pantalla sigue sin dejar eliminar un proveedor en uso, aunque la base ya no lo impide.

begin;

set local lock_timeout = '5s';

do $comprobar$
begin
  if not exists (select 1 from pg_constraint where conname in ('inv30_proveedores_id_empresa', 'inv30_albaranes_proveedor', 'inv30_facturas_directas_proveedor'))
     and to_regprocedure('public.inv30_proveedor_en_uso(text,text)') is null then
    raise exception 'INV30B_DESHACER:no_instalada';
  end if;
end
$comprobar$;

drop function if exists public.inv30_proveedor_en_uso(text, text);
alter table public.albaranes_empresa drop constraint if exists inv30_albaranes_proveedor;
alter table public.facturas_directas_empresa drop constraint if exists inv30_facturas_directas_proveedor;
drop index if exists public.inv30_albaranes_proveedor_idx;
drop index if exists public.inv30_facturas_directas_proveedor_idx;
alter table public.proveedores_empresa drop constraint if exists inv30_proveedores_id_empresa;

commit;
