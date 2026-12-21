-- Espacios por local · compatibilidad explícita con las cubetas heredadas.
-- La tabla no cambia saldos ni activa escritores; solo hace explícito qué
-- espacio representa cada cubeta operativa durante la transición.

create table if not exists public.stock_espacio_cubeta_compatibilidad (
  empresa_id text not null,
  local_id text not null,
  espacio_id text not null,
  cubeta text not null check (cubeta in ('ALMACEN','VENTA','PREPARACION','COCINA','PRODUCCION')),
  activo boolean not null default true,
  origen text not null default 'PROPIETARIO' check (origen in ('HEREDADO','PROPIETARIO','SISTEMA')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (empresa_id,local_id,espacio_id,cubeta),
  constraint stock_espacio_cubeta_scope_fk
    foreign key (empresa_id,local_id,espacio_id)
    references public.local_espacios(empresa_id,local_id,id)
    on delete restrict
);

create unique index if not exists stock_espacio_cubeta_active_uq
  on public.stock_espacio_cubeta_compatibilidad(empresa_id,local_id,cubeta)
  where activo;
create index if not exists stock_espacio_cubeta_lookup_idx
  on public.stock_espacio_cubeta_compatibilidad(empresa_id,local_id,cubeta,activo);

alter table public.stock_espacio_cubeta_compatibilidad enable row level security;
drop policy if exists espacios_cubeta_select on public.stock_espacio_cubeta_compatibilidad;
create policy espacios_cubeta_select on public.stock_espacio_cubeta_compatibilidad
  for select to authenticated
  using (private.la_tiene_local(empresa_id,local_id));
revoke insert,update,delete on public.stock_espacio_cubeta_compatibilidad from authenticated;
grant select on public.stock_espacio_cubeta_compatibilidad to authenticated;

create or replace function public.configurar_espacio_cubeta(
  p_empresa_id text,
  p_local_id text,
  p_espacio_id text,
  p_cubeta text,
  p_activo boolean default true
) returns public.stock_espacio_cubeta_compatibilidad
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  resultado public.stock_espacio_cubeta_compatibilidad;
begin
  if auth.uid() is null or not private.espacios_puede_gestionar(p_empresa_id,p_local_id) then
    raise exception 'espacio_cubeta_no_autorizado';
  end if;
  if p_cubeta not in ('ALMACEN','VENTA','PREPARACION','COCINA','PRODUCCION') then
    raise exception 'cubeta_invalida';
  end if;
  if not exists (
    select 1 from public.local_espacios e
     where e.empresa_id=p_empresa_id and e.local_id=p_local_id
       and e.id=p_espacio_id and e.activo
  ) then
    raise exception 'espacio_no_disponible';
  end if;
  if p_activo then
    update public.stock_espacio_cubeta_compatibilidad
       set activo=false,updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id
       and cubeta=p_cubeta and activo and espacio_id<>p_espacio_id;
  end if;
  insert into public.stock_espacio_cubeta_compatibilidad(
    empresa_id,local_id,espacio_id,cubeta,activo,origen
  ) values (
    p_empresa_id,p_local_id,p_espacio_id,p_cubeta,p_activo,'PROPIETARIO'
  )
  on conflict (empresa_id,local_id,espacio_id,cubeta)
  do update set activo=excluded.activo,updated_at=now(),origen='PROPIETARIO'
  returning * into resultado;
  return resultado;
end;
$$;

revoke all on function public.configurar_espacio_cubeta(text,text,text,text,boolean) from public,anon;
grant execute on function public.configurar_espacio_cubeta(text,text,text,text,boolean) to authenticated;
