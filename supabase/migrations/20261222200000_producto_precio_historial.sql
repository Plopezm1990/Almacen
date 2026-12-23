-- Historial de cambios de precio y de coste de los productos
-- (auditoría de Productos, 22/12/2026, sección 4).
--
-- La lista de productos vive en public.almacen_kv (clave 'productos', una fila por empresa).
-- Cada vez que esa fila cambia, se compara producto a producto y se apunta cualquier cambio de
-- precio de venta, coste, IVA de venta o IVA de compra: valor anterior, valor nuevo, cuándo y
-- quién. Vale igual si el cambio viene de «Productos» o del catálogo del TPV, porque los dos
-- acaban en esa misma fila.
--
-- La tabla no se lee directamente: solo mediante public.abc_producto_precio_historial, que exige
-- el mismo permiso que leer la lista de productos (y el local del producto).
-- Ensayar primero en QA. En producción, solo con autorización expresa.

do $$
begin
  if to_regclass('public.almacen_kv') is null
     or to_regprocedure('private.plataforma_kv_permitido(text,text,text,text)') is null then
    raise exception 'PRECIO_HISTORIAL_PREFLIGHT_FALLO: faltan dependencias';
  end if;
  if to_regclass('public.producto_precio_historial') is not null
     or to_regprocedure('public.abc_producto_precio_historial(text,text,integer)') is not null then
    raise exception 'PRECIO_HISTORIAL_PREFLIGHT_FALLO: ya existe';
  end if;
end $$;

create table public.producto_precio_historial (
  id bigint generated always as identity primary key,
  empresa_id text not null,
  local_id text,
  producto_id text not null,
  campo text not null check (campo in ('precioVenta','costo','ivaVenta','ivaCompra')),
  valor_anterior numeric,
  valor_nuevo numeric,
  actor_user_id uuid,
  cambiado_en timestamptz not null default now()
);

create index producto_precio_historial_producto_idx
  on public.producto_precio_historial (empresa_id, producto_id, cambiado_en desc, id desc);

alter table public.producto_precio_historial enable row level security;
revoke all on table public.producto_precio_historial from public, anon, authenticated;

-- Los precios llegan como número o como texto («0.99», «0,99»). Lo que no es un número se ignora.
create function private.precio_historial_numero(p jsonb)
returns numeric
language plpgsql
immutable
set search_path=''
as $$
declare
  v_texto text;
begin
  if p is null or jsonb_typeof(p)='null' then return null; end if;
  if jsonb_typeof(p)='number' then return (p #>> '{}')::numeric; end if;
  if jsonb_typeof(p)='string' then
    v_texto:=replace(btrim(p #>> '{}'),',','.');
    if v_texto ~ '^-?[0-9]+(\.[0-9]+)?$' then return v_texto::numeric; end if;
  end if;
  return null;
end $$;

create function private.precio_historial_registrar()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  v_antes jsonb;
  v_nuevo jsonb;
  v_previo jsonb;
  v_campo text;
  v_a numeric;
  v_b numeric;
begin
  if new.key is distinct from 'productos'
     or jsonb_typeof(new.value) is distinct from 'array'
     or new.value is not distinct from old.value then
    return null;
  end if;
  -- Un mapa id -> producto de la versión anterior, para no recorrerla por cada producto.
  if jsonb_typeof(old.value)='array' then
    select coalesce(jsonb_object_agg(e->>'id',e),'{}'::jsonb) into v_antes
      from jsonb_array_elements(old.value) e
     where jsonb_typeof(e)='object' and nullif(btrim(coalesce(e->>'id','')),'') is not null;
  else
    v_antes:='{}'::jsonb;
  end if;
  for v_nuevo in
    select e from jsonb_array_elements(new.value) e
     where jsonb_typeof(e)='object' and nullif(btrim(coalesce(e->>'id','')),'') is not null
  loop
    v_previo:=v_antes->(v_nuevo->>'id');
    foreach v_campo in array array['precioVenta','costo','ivaVenta','ivaCompra'] loop
      v_a:=private.precio_historial_numero(v_previo->v_campo);
      v_b:=private.precio_historial_numero(v_nuevo->v_campo);
      -- Un producto nuevo apunta su primer precio (de «nada» al valor), si lo tiene.
      if v_a is distinct from v_b and not (v_previo is null and v_b is null) then
        insert into public.producto_precio_historial
          (empresa_id,local_id,producto_id,campo,valor_anterior,valor_nuevo,actor_user_id)
        values
          (new.empresa_id,nullif(btrim(coalesce(v_nuevo->>'localId','')),''),v_nuevo->>'id',
           v_campo,v_a,v_b,auth.uid());
      end if;
    end loop;
  end loop;
  return null;
end $$;

create trigger producto_precio_historial_trg
after update of value on public.almacen_kv
for each row
when (new.key='productos')
execute function private.precio_historial_registrar();

revoke all on function private.precio_historial_numero(jsonb) from public, anon, authenticated;
revoke all on function private.precio_historial_registrar() from public, anon, authenticated;

create function public.abc_producto_precio_historial(
  p_empresa_id text,
  p_producto_id text,
  p_limite integer default 100
)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_local text;
  v_limite integer:=greatest(1,least(coalesce(p_limite,100),500));
begin
  if auth.uid() is null
     or nullif(btrim(coalesce(p_empresa_id,'')),'') is null
     or nullif(btrim(coalesce(p_producto_id,'')),'') is null then
    raise exception 'abc_precio_historial_no_autorizado' using errcode='42501';
  end if;
  select nullif(btrim(coalesce(e->>'localId','')),'') into v_local
    from public.almacen_kv k, jsonb_array_elements(k.value) e
   where k.empresa_id=p_empresa_id and k.key='productos'
     and jsonb_typeof(k.value)='array' and jsonb_typeof(e)='object'
     and e->>'id'=p_producto_id
   limit 1;
  if not coalesce(private.plataforma_kv_permitido(p_empresa_id,v_local,'productos','leer'),false) then
    raise exception 'abc_precio_historial_no_autorizado' using errcode='42501';
  end if;
  return jsonb_build_object(
    'ok',true,
    'cambios',coalesce((
      select jsonb_agg(jsonb_build_object(
               'campo',s.campo,'anterior',s.valor_anterior,'nuevo',s.valor_nuevo,'en',s.cambiado_en)
             order by s.cambiado_en desc,s.id desc)
        from (select h.id,h.campo,h.valor_anterior,h.valor_nuevo,h.cambiado_en
                from public.producto_precio_historial h
               where h.empresa_id=p_empresa_id and h.producto_id=p_producto_id
               order by h.cambiado_en desc,h.id desc
               limit v_limite) s),'[]'::jsonb)
  );
end $$;

revoke all on function public.abc_producto_precio_historial(text,text,integer) from public, anon, service_role;
grant execute on function public.abc_producto_precio_historial(text,text,integer) to authenticated;
