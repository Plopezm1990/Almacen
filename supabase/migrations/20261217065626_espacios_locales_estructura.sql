-- Espacios por local · estructura inicial y saldos preparados para migración progresiva
-- QA primero. Esta migración no activa todavía el consumo por espacio en ventas:
-- las RPC heredadas siguen siendo autoritativas hasta completar la integración.

create table if not exists public.local_plantas (
  id text primary key,
  empresa_id text not null,
  local_id text not null,
  nombre text not null,
  orden integer not null default 0,
  descripcion text not null default '',
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint local_plantas_nombre_no_vacio check (length(btrim(nombre)) between 1 and 120)
);

create table if not exists public.local_espacios (
  id text primary key,
  empresa_id text not null,
  local_id text not null,
  planta_id text null references public.local_plantas(id) on delete restrict,
  nombre text not null,
  tipo text not null default 'ALMACEN' check (tipo in ('ALMACEN','VENTA','PREPARACION')),
  ubicacion_detalle text not null default '',
  descripcion text not null default '',
  orden integer not null default 0,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint local_espacios_nombre_no_vacio check (length(btrim(nombre)) between 1 and 120)
);

create index if not exists local_plantas_scope_idx
  on public.local_plantas(empresa_id, local_id, activo, orden, nombre);
create index if not exists local_espacios_scope_idx
  on public.local_espacios(empresa_id, local_id, planta_id, activo, orden, nombre);
create unique index if not exists local_plantas_nombre_activo_uq
  on public.local_plantas(empresa_id, local_id, lower(btrim(nombre)))
  where activo;
create unique index if not exists local_espacios_nombre_activo_uq
  on public.local_espacios(empresa_id, local_id, lower(btrim(nombre)))
  where activo;
create unique index if not exists local_plantas_scope_id_uq
  on public.local_plantas(empresa_id, local_id, id);
create unique index if not exists local_espacios_scope_id_uq
  on public.local_espacios(empresa_id, local_id, id);

alter table public.local_plantas
  add constraint local_plantas_local_fk
  foreign key (empresa_id, local_id) references public.locales(empresa_id, id) on delete restrict;
alter table public.local_espacios
  add constraint local_espacios_local_fk
  foreign key (empresa_id, local_id) references public.locales(empresa_id, id) on delete restrict;
alter table public.local_espacios
  add constraint local_espacios_planta_scope_fk
  foreign key (empresa_id, local_id, planta_id) references public.local_plantas(empresa_id, local_id, id) on delete restrict;
-- Único saldo por producto y espacio. Durante esta fase se rellena desde
-- stock_ubicacion, pero las RPC de venta no lo utilizan todavía.
create table if not exists public.stock_espacio_saldo (
  empresa_id text not null,
  local_id text not null,
  espacio_id text not null references public.local_espacios(id) on delete restrict,
  producto_id text not null,
  cantidad numeric(18,6) not null default 0 check (cantidad >= 0),
  minimo numeric(18,6) not null default 0 check (minimo >= 0),
  fraccionable boolean not null default false,
  precision_cantidad smallint not null default 0 check (precision_cantidad between 0 and 6),
  updated_at timestamptz not null default now(),
  primary key (empresa_id, local_id, espacio_id, producto_id)
);

create index if not exists stock_espacio_saldo_producto_idx
  on public.stock_espacio_saldo(empresa_id, local_id, producto_id);
alter table public.stock_espacio_saldo
  add constraint stock_espacio_saldo_espacio_scope_fk
  foreign key (empresa_id, local_id, espacio_id) references public.local_espacios(empresa_id, local_id, id) on delete restrict;

alter table public.local_plantas enable row level security;
alter table public.local_espacios enable row level security;
alter table public.stock_espacio_saldo enable row level security;

drop policy if exists espacios_plantas_select on public.local_plantas;
create policy espacios_plantas_select on public.local_plantas
  for select to authenticated
  using (private.la_tiene_local(empresa_id, local_id));

drop policy if exists espacios_espacios_select on public.local_espacios;
create policy espacios_espacios_select on public.local_espacios
  for select to authenticated
  using (private.la_tiene_local(empresa_id, local_id));

drop policy if exists espacios_stock_select on public.stock_espacio_saldo;
create policy espacios_stock_select on public.stock_espacio_saldo
  for select to authenticated
  using (private.la_tiene_local(empresa_id, local_id));

revoke insert, update, delete on public.local_plantas from authenticated;
revoke insert, update, delete on public.local_espacios from authenticated;
revoke insert, update, delete on public.stock_espacio_saldo from authenticated;
grant select on public.local_plantas, public.local_espacios, public.stock_espacio_saldo to authenticated;

create or replace view public.stock_estado_espacio
with (security_invoker = true) as
select s.empresa_id,
       s.local_id,
       s.espacio_id,
       e.planta_id,
       e.nombre as espacio_nombre,
       e.tipo as espacio_tipo,
       e.activo as espacio_activo,
       s.producto_id,
       s.cantidad,
       s.minimo,
       round(s.cantidad, 6) < s.minimo as bajo_minimo,
       s.fraccionable,
       s.precision_cantidad,
       s.updated_at
  from public.stock_espacio_saldo s
  join public.local_espacios e on e.id = s.espacio_id
                              and e.empresa_id = s.empresa_id
                              and e.local_id = s.local_id;

grant select on public.stock_estado_espacio to authenticated;

create or replace function private.espacios_puede_gestionar(
  p_empresa_id text,
  p_local_id text
) returns boolean
language plpgsql stable security definer
set search_path = 'public','auth','private','pg_temp'
as $$
begin
  if auth.uid() is null
     or not private.la_tiene_empresa(p_empresa_id)
     or not private.la_tiene_local(p_empresa_id, p_local_id) then
    return false;
  end if;
  -- Mantiene la misma barrera técnica que las operaciones de stock actuales.
  -- La integración con el resolver de cargos personalizados se hará antes de
  -- activar estas entidades como fuente autoritativa de ventas.
  return coalesce(private.pm07_puede_gestionar_stock(), false);
end;
$$;

revoke all on function private.espacios_puede_gestionar(text,text) from public, anon, authenticated, service_role;

create or replace function public.crear_planta_local(
  p_id text,
  p_empresa_id text,
  p_local_id text,
  p_nombre text,
  p_orden integer default 0,
  p_descripcion text default ''
) returns public.local_plantas
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare v public.local_plantas;
begin
  if not private.espacios_puede_gestionar(p_empresa_id,p_local_id) then raise exception 'espacios_no_autorizado'; end if;
  if nullif(btrim(coalesce(p_id,'')),'') is null then raise exception 'id_requerido'; end if;
  if nullif(btrim(coalesce(p_nombre,'')),'') is null then raise exception 'nombre_requerido'; end if;
  insert into public.local_plantas(id,empresa_id,local_id,nombre,orden,descripcion)
  values(btrim(p_id),p_empresa_id,p_local_id,btrim(p_nombre),coalesce(p_orden,0),btrim(coalesce(p_descripcion,'')))
  returning * into v;
  return v;
end;
$$;

create or replace function public.actualizar_planta_local(
  p_id text,
  p_nombre text,
  p_orden integer default null,
  p_descripcion text default null,
  p_activo boolean default null
) returns public.local_plantas
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare v public.local_plantas;
begin
  select * into v from public.local_plantas where id=p_id for update;
  if not found then raise exception 'planta_no_encontrada'; end if;
  if not private.espacios_puede_gestionar(v.empresa_id,v.local_id) then raise exception 'espacios_no_autorizado'; end if;
  if p_nombre is not null and nullif(btrim(p_nombre),'') is null then raise exception 'nombre_requerido'; end if;
  update public.local_plantas set
    nombre=coalesce(nullif(btrim(p_nombre),''),nombre),
    orden=coalesce(p_orden,orden),
    descripcion=coalesce(btrim(p_descripcion),descripcion),
    activo=coalesce(p_activo,activo),
    updated_at=now()
  where id=p_id returning * into v;
  return v;
end;
$$;

create or replace function public.crear_espacio_local(
  p_id text,
  p_empresa_id text,
  p_local_id text,
  p_planta_id text default null,
  p_nombre text default null,
  p_tipo text default 'ALMACEN',
  p_ubicacion_detalle text default '',
  p_descripcion text default '',
  p_orden integer default 0
) returns public.local_espacios
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare v public.local_espacios;
begin
  if not private.espacios_puede_gestionar(p_empresa_id,p_local_id) then raise exception 'espacios_no_autorizado'; end if;
  if nullif(btrim(coalesce(p_id,'')),'') is null then raise exception 'id_requerido'; end if;
  if nullif(btrim(coalesce(p_nombre,'')),'') is null then raise exception 'nombre_requerido'; end if;
  if p_tipo not in ('ALMACEN','VENTA','PREPARACION') then raise exception 'tipo_invalido'; end if;
  if p_planta_id is not null and not exists (
    select 1 from public.local_plantas p where p.id=p_planta_id and p.empresa_id=p_empresa_id and p.local_id=p_local_id and p.activo
  ) then raise exception 'planta_no_disponible'; end if;
  insert into public.local_espacios(id,empresa_id,local_id,planta_id,nombre,tipo,ubicacion_detalle,descripcion,orden)
  values(btrim(p_id),p_empresa_id,p_local_id,nullif(btrim(p_planta_id),''),btrim(p_nombre),p_tipo,btrim(coalesce(p_ubicacion_detalle,'')),btrim(coalesce(p_descripcion,'')),coalesce(p_orden,0))
  returning * into v;
  return v;
end;
$$;

create or replace function public.actualizar_espacio_local(
  p_id text,
  p_planta_id text default null,
  p_nombre text default null,
  p_tipo text default null,
  p_ubicacion_detalle text default null,
  p_descripcion text default null,
  p_orden integer default null,
  p_activo boolean default null
) returns public.local_espacios
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare v public.local_espacios;
begin
  select * into v from public.local_espacios where id=p_id for update;
  if not found then raise exception 'espacio_no_encontrado'; end if;
  if not private.espacios_puede_gestionar(v.empresa_id,v.local_id) then raise exception 'espacios_no_autorizado'; end if;
  if p_nombre is not null and nullif(btrim(p_nombre),'') is null then raise exception 'nombre_requerido'; end if;
  if p_tipo is not null and p_tipo not in ('ALMACEN','VENTA','PREPARACION') then raise exception 'tipo_invalido'; end if;
  if p_planta_id is not null and not exists (
    select 1 from public.local_plantas p where p.id=p_planta_id and p.empresa_id=v.empresa_id and p.local_id=v.local_id and p.activo
  ) then raise exception 'planta_no_disponible'; end if;
  update public.local_espacios set
    planta_id=case when p_planta_id is null then planta_id else nullif(btrim(p_planta_id),'') end,
    nombre=coalesce(nullif(btrim(p_nombre),''),nombre),
    tipo=coalesce(p_tipo,tipo),
    ubicacion_detalle=coalesce(btrim(p_ubicacion_detalle),ubicacion_detalle),
    descripcion=coalesce(btrim(p_descripcion),descripcion),
    orden=coalesce(p_orden,orden),
    activo=coalesce(p_activo,activo),
    updated_at=now()
  where id=p_id returning * into v;
  return v;
end;
$$;

create or replace function public.eliminar_espacio_local(p_id text)
returns boolean
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare v public.local_espacios;
begin
  select * into v from public.local_espacios where id=p_id for update;
  if not found then raise exception 'espacio_no_encontrado'; end if;
  if not private.espacios_puede_gestionar(v.empresa_id,v.local_id) then raise exception 'espacios_no_autorizado'; end if;
  if exists(select 1 from public.stock_espacio_saldo s where s.empresa_id=v.empresa_id and s.local_id=v.local_id and s.espacio_id=v.id and s.cantidad<>0) then raise exception 'espacio_con_stock'; end if;
  delete from public.local_espacios where id=v.id;
  return true;
end;
$$;

revoke all on function public.crear_planta_local(text,text,text,text,integer,text) from public, anon;
revoke all on function public.actualizar_planta_local(text,text,integer,text,boolean) from public, anon;
revoke all on function public.crear_espacio_local(text,text,text,text,text,text,text,text,integer) from public, anon;
revoke all on function public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean) from public, anon;
revoke all on function public.eliminar_espacio_local(text) from public, anon;
grant execute on function public.crear_planta_local(text,text,text,text,integer,text) to authenticated;
grant execute on function public.actualizar_planta_local(text,text,integer,text,boolean) to authenticated;
grant execute on function public.crear_espacio_local(text,text,text,text,text,text,text,text,integer) to authenticated;
grant execute on function public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean) to authenticated;
grant execute on function public.eliminar_espacio_local(text) to authenticated;

-- Compatibilidad inicial: dos espacios estables por cada saldo heredado.
insert into public.local_espacios(id,empresa_id,local_id,nombre,tipo,orden)
select distinct 'legacy:'||s.empresa_id||':'||s.local_id||':almacen-general', s.empresa_id, s.local_id, 'Almacén general', 'ALMACEN', 0
from public.stock_ubicacion s
on conflict (id) do nothing;
insert into public.local_espacios(id,empresa_id,local_id,nombre,tipo,orden)
select distinct 'legacy:'||s.empresa_id||':'||s.local_id||':piso-venta', s.empresa_id, s.local_id, 'Piso de venta', 'VENTA', 1
from public.stock_ubicacion s
on conflict (id) do nothing;

insert into public.stock_espacio_saldo(empresa_id,local_id,espacio_id,producto_id,cantidad,minimo,fraccionable,precision_cantidad)
select s.empresa_id,s.local_id,'legacy:'||s.empresa_id||':'||s.local_id||':almacen-general',s.producto_id,s.almacen,s.minimo,s.fraccionable,s.precision_cantidad
from public.stock_ubicacion s
on conflict (empresa_id,local_id,espacio_id,producto_id) do update set cantidad=excluded.cantidad,minimo=excluded.minimo,updated_at=now();
insert into public.stock_espacio_saldo(empresa_id,local_id,espacio_id,producto_id,cantidad,minimo,fraccionable,precision_cantidad)
select s.empresa_id,s.local_id,'legacy:'||s.empresa_id||':'||s.local_id||':piso-venta',s.producto_id,s.piso,0,s.fraccionable,s.precision_cantidad
from public.stock_ubicacion s
on conflict (empresa_id,local_id,espacio_id,producto_id) do update set cantidad=excluded.cantidad,updated_at=now();
