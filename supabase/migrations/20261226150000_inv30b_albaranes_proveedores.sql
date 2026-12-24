-- INV-30, entrega 3 de la fase 4, paso 4c: albaranes y facturas directas ligados a su proveedor.
--
--   · Claves foráneas (proveedor_id, empresa_id) de albaranes_empresa y facturas_directas_empresa
--     hacia proveedores_empresa (id, empresa_id), con ON DELETE RESTRICT: ningún documento puede
--     apuntar a un proveedor que no existe o que es de otra empresa, y no se puede borrar un
--     proveedor que tiene albaranes o facturas. Sin proveedor (null) sigue valiendo.
--     Si una tabla tiene filas huérfanas, su clave se crea sin revisarlas (NOT VALID): esas filas se
--     pueden seguir editando, pero ninguna nueva puede apuntar mal. Si no las tiene, se valida.
--   · Índices en (proveedor_id, empresa_id), para que borrar un proveedor no recorra las tablas.
--   · public.inv30_proveedor_en_uso(empresa, proveedor): cuántos albaranes y facturas directas usan
--     ese proveedor en toda la empresa (todos los locales). La pantalla lo pregunta antes de ofrecer
--     «Eliminar»; si está en uso, ofrece «Desactivar».
--   · La pantalla necesaria va en fuente.js inventario-f4e4c1-20261223 o posterior: no deja eliminar
--     un proveedor en uso. En producción, publicar esa pantalla ANTES de aplicar esta migración.
--   · Marcha atrás: supabase/production-migrations/inventario-fase4/R30b_deshacer_inv30b_albaranes_proveedores.sql

begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

do $preflight$
begin
  if to_regclass('public.proveedores_empresa') is null or to_regclass('public.albaranes_empresa') is null
     or to_regclass('public.facturas_directas_empresa') is null then
    raise exception 'INV30B_PREFLIGHT:falta_tabla';
  end if;
  if to_regprocedure('private.la_tiene_empresa(text)') is null then
    raise exception 'INV30B_PREFLIGHT:faltan_funciones';
  end if;
  if exists (select 1 from pg_constraint where conname in ('inv30_proveedores_id_empresa', 'inv30_albaranes_proveedor', 'inv30_facturas_directas_proveedor'))
     or to_regprocedure('public.inv30_proveedor_en_uso(text,text)') is not null then
    raise exception 'INV30B_PREFLIGHT:ya_aplicada';
  end if;
end
$preflight$;

-- El id ya es único; la clave compuesta necesita (id, empresa_id) como destino.
alter table public.proveedores_empresa add constraint inv30_proveedores_id_empresa unique (id, empresa_id);

create index inv30_albaranes_proveedor_idx on public.albaranes_empresa (proveedor_id, empresa_id) where proveedor_id is not null;
create index inv30_facturas_directas_proveedor_idx on public.facturas_directas_empresa (proveedor_id, empresa_id) where proveedor_id is not null;

alter table public.albaranes_empresa add constraint inv30_albaranes_proveedor
  foreign key (proveedor_id, empresa_id) references public.proveedores_empresa (id, empresa_id) on delete restrict not valid;
alter table public.facturas_directas_empresa add constraint inv30_facturas_directas_proveedor
  foreign key (proveedor_id, empresa_id) references public.proveedores_empresa (id, empresa_id) on delete restrict not valid;

do $validar$
begin
  if not exists (select 1 from public.albaranes_empresa a
                  where a.proveedor_id is not null
                    and not exists (select 1 from public.proveedores_empresa p where p.id = a.proveedor_id and p.empresa_id = a.empresa_id)) then
    alter table public.albaranes_empresa validate constraint inv30_albaranes_proveedor;
  end if;
  if not exists (select 1 from public.facturas_directas_empresa f
                  where f.proveedor_id is not null
                    and not exists (select 1 from public.proveedores_empresa p where p.id = f.proveedor_id and p.empresa_id = f.empresa_id)) then
    alter table public.facturas_directas_empresa validate constraint inv30_facturas_directas_proveedor;
  end if;
end
$validar$;

create function public.inv30_proveedor_en_uso(p_empresa_id text, p_proveedor_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or p_empresa_id is null or not coalesce(private.la_tiene_empresa(p_empresa_id), false) then
    raise exception 'inv30_uso_no_autorizado' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'albaranes', (select count(*)::int from public.albaranes_empresa a where a.empresa_id = p_empresa_id and a.proveedor_id = p_proveedor_id),
    'facturas', (select count(*)::int from public.facturas_directas_empresa f where f.empresa_id = p_empresa_id and f.proveedor_id = p_proveedor_id));
end;
$$;

revoke all on function public.inv30_proveedor_en_uso(text, text) from public, anon;
grant execute on function public.inv30_proveedor_en_uso(text, text) to authenticated;

do $postflight$
begin
  if (select count(*) from pg_constraint where conname in ('inv30_proveedores_id_empresa', 'inv30_albaranes_proveedor', 'inv30_facturas_directas_proveedor')) <> 3
     or to_regprocedure('public.inv30_proveedor_en_uso(text,text)') is null then
    raise exception 'INV30B_POSTFLIGHT:falta_algo';
  end if;
end
$postflight$;

commit;
