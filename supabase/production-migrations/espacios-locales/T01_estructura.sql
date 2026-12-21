-- Espacios por local · paquete productivo · T01: estructura: plantas, espacios, saldos espaciales y núcleo de stock
--
-- GENERADO por generar-paquete.mjs. No editar a mano: cambiar los originales y
-- regenerar. Fuera de supabase/migrations/ para que ningún «db push» lo aplique.
-- Solo se aplica en producción con autorización expresa del propietario y en
-- este orden: T01 → T02 → T03. Una sola transacción: si algo falla, no queda nada.
-- No activa ningún local, no carga saldos y no copia datos de QA.
--
-- Originales (orden cronológico, el mismo que QA):
--   20261217065626_espacios_locales_estructura.sql  sha256=f6b409705f7f635ae4a0988354e9be3f31b28397c451da1b67e302d0fbd57d75  (begin/commit retirados: 0)
--   20261217180000_espacios_locales_admin_hardening.sql  sha256=2905a33c6752632efaa9cb46e507fb111fe22a3e6cc021b7420f2f7efe8112aa  (begin/commit retirados: 0)
--   20261217230000_espacios_locales_stock_nucleo.sql  sha256=c2eb2329c600e29ce676d210ac5c0924ada56f5676d108fb46bf2b672f6307fc  (begin/commit retirados: 0)

begin;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

do $preflight$
declare
  v_falta text[] := array[]::text[];
  v_sobra text[] := array[]::text[];
  r text;
begin
  -- Forma de la base: lo que el tramo necesita y ya debe existir.
  foreach r in array array['public.stock_ubicacion','public.locales','public.empresas','public.movimientos_stock','public.stock_operaciones','private.pm13_p05_acciones_catalogo','private.pm08_validar_operation_id(text)']::text[] loop
    if to_regclass(r) is null and to_regprocedure(r) is null then v_falta := array_append(v_falta, r); end if;
  end loop;
  -- El tramo no puede haberse aplicado antes (ni total ni parcialmente).
  foreach r in array array['public.local_espacios','public.local_plantas','public.stock_espacio_activacion','public.stock_espacio_movimientos','public.stock_espacio_movimientos_id_seq','public.stock_espacio_operacion_detalle','public.stock_espacio_saldo','public.stock_estado_espacio','public.stock_producto_espacios','private.espacios_puede_gestionar(text,text)','private.stock_espacio_aplicar_delta(text,text,text,text,numeric,numeric,boolean,smallint)','public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean)','public.actualizar_planta_local(text,text,integer,text,boolean)','public.configurar_espacio_producto(text,text,text,text,numeric,boolean,smallint,boolean)','public.crear_espacio_local(text,text,text,text,text,text,text,text,integer)','public.crear_planta_local(text,text,text,text,integer,text)','public.eliminar_espacio_local(text)','public.registrar_movimiento_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb,bigint)','public.revertir_operacion_stock_espacio(text,text,jsonb)','public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb)']::text[] loop
    if to_regclass(r) is not null or to_regprocedure(r) is not null then v_sobra := array_append(v_sobra, r); end if;
  end loop;
  if cardinality(v_falta) > 0 then
    raise exception 'ESPACIOS_PROD_T01_PREFLIGHT_FALTA:%', array_to_string(v_falta, ',');
  end if;
  if cardinality(v_sobra) > 0 then
    raise exception 'ESPACIOS_PROD_T01_PREFLIGHT_YA_APLICADO:%', array_to_string(v_sobra, ',');
  end if;
end $preflight$;

-- ===== BEGIN 20261217065626_espacios_locales_estructura.sql =====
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

-- La migración es únicamente estructural. No carga saldos ni crea espacios
-- heredados automáticamente: una migración no puede conocer qué local QA se
-- ha autorizado ni debe copiar todos los locales de un proyecto. La carga
-- acotada se ejecuta mediante el script explícito de `supabase/qa-only/` y se
-- valida después con el preflight de solo lectura.
-- ===== END 20261217065626_espacios_locales_estructura.sql =====

-- ===== BEGIN 20261217180000_espacios_locales_admin_hardening.sql =====
-- Espacios por local · endurecimiento de la administración
-- QA primero. No activa todavía el consumo de stock por espacio.
--
-- Corrige cuatro casos de la fase administrativa:
-- 1) una planta con espacios activos no se puede desactivar desde el servidor;
-- 2) un espacio puede quitarse de su planta enviando texto vacío;
-- 3) los espacios iniciales desactivados pueden reactivarse;
-- 4) un espacio sin saldo puede eliminarse aunque conserve filas de saldo a cero.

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
declare
  v public.local_plantas;
begin
  select * into v
    from public.local_plantas
   where id = p_id
   for update;
  if not found then
    raise exception 'planta_no_encontrada';
  end if;
  if not private.espacios_puede_gestionar(v.empresa_id, v.local_id) then
    raise exception 'espacios_no_autorizado';
  end if;
  if p_nombre is not null and nullif(btrim(p_nombre), '') is null then
    raise exception 'nombre_requerido';
  end if;
  if p_activo = false
     and exists (
       select 1
         from public.local_espacios e
        where e.empresa_id = v.empresa_id
          and e.local_id = v.local_id
          and e.planta_id = v.id
          and e.activo
     ) then
    raise exception 'planta_con_espacios_activos';
  end if;
  update public.local_plantas
     set nombre = coalesce(nullif(btrim(p_nombre), ''), nombre),
         orden = coalesce(p_orden, orden),
         descripcion = coalesce(btrim(p_descripcion), descripcion),
         activo = coalesce(p_activo, activo),
         updated_at = now()
   where id = p_id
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
declare
  v public.local_espacios;
  v_planta_id text;
begin
  select * into v
    from public.local_espacios
   where id = p_id
   for update;
  if not found then
    raise exception 'espacio_no_encontrado';
  end if;
  if not private.espacios_puede_gestionar(v.empresa_id, v.local_id) then
    raise exception 'espacios_no_autorizado';
  end if;
  if p_nombre is not null and nullif(btrim(p_nombre), '') is null then
    raise exception 'nombre_requerido';
  end if;
  if p_tipo is not null and p_tipo not in ('ALMACEN','VENTA','PREPARACION') then
    raise exception 'tipo_invalido';
  end if;
  v_planta_id := nullif(btrim(coalesce(p_planta_id, '')), '');
  if v_planta_id is not null
     and not exists (
       select 1
         from public.local_plantas p
        where p.id = v_planta_id
          and p.empresa_id = v.empresa_id
          and p.local_id = v.local_id
          and p.activo
     ) then
    raise exception 'planta_no_disponible';
  end if;
  update public.local_espacios
     set planta_id = case when p_planta_id is null then planta_id else v_planta_id end,
         nombre = coalesce(nullif(btrim(p_nombre), ''), nombre),
         tipo = coalesce(p_tipo, tipo),
         ubicacion_detalle = coalesce(btrim(p_ubicacion_detalle), ubicacion_detalle),
         descripcion = coalesce(btrim(p_descripcion), descripcion),
         orden = coalesce(p_orden, orden),
         activo = coalesce(p_activo, activo),
         updated_at = now()
   where id = p_id
   returning * into v;
  return v;
end;
$$;

create or replace function public.eliminar_espacio_local(p_id text)
returns boolean
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v public.local_espacios;
begin
  select * into v
    from public.local_espacios
   where id = p_id
   for update;
  if not found then
    raise exception 'espacio_no_encontrado';
  end if;
  if not private.espacios_puede_gestionar(v.empresa_id, v.local_id) then
    raise exception 'espacios_no_autorizado';
  end if;
  if exists (
    select 1
      from public.stock_espacio_saldo s
     where s.empresa_id = v.empresa_id
       and s.local_id = v.local_id
       and s.espacio_id = v.id
       and s.cantidad <> 0
  ) then
    raise exception 'espacio_con_stock';
  end if;
  delete from public.stock_espacio_saldo
   where empresa_id = v.empresa_id
     and local_id = v.local_id
     and espacio_id = v.id;
  delete from public.local_espacios
   where id = v.id;
  return true;
end;
$$;

revoke all on function public.actualizar_planta_local(text,text,integer,text,boolean) from public, anon;
revoke all on function public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean) from public, anon;
revoke all on function public.eliminar_espacio_local(text) from public, anon;
grant execute on function public.actualizar_planta_local(text,text,integer,text,boolean) to authenticated;
grant execute on function public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean) to authenticated;
grant execute on function public.eliminar_espacio_local(text) to authenticated;
-- ===== END 20261217180000_espacios_locales_admin_hardening.sql =====

-- ===== BEGIN 20261217230000_espacios_locales_stock_nucleo.sql =====
-- Espacios por local · núcleo transaccional de saldo y movimientos
-- QA primero. Esta migración no cambia todavía las RPC heredadas de ventas,
-- entradas, cocina o inventario: prepara el ledger aislado para integrarlas
-- de forma gradual y verificable.

alter table public.stock_espacio_saldo
  add column if not exists es_principal boolean not null default false;

create unique index if not exists stock_espacio_saldo_principal_uq
  on public.stock_espacio_saldo(empresa_id, local_id, producto_id)
  where es_principal;

create table if not exists public.stock_producto_espacios (
  empresa_id text not null,
  local_id text not null,
  producto_id text not null,
  espacio_id text not null,
  prioridad integer not null default 0 check (prioridad >= 0),
  es_principal boolean not null default false,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (empresa_id, local_id, producto_id, espacio_id),
  constraint stock_producto_espacios_scope_fk
    foreign key (empresa_id, local_id, espacio_id)
    references public.local_espacios(empresa_id, local_id, id)
    on delete restrict
);

create unique index if not exists stock_producto_espacios_principal_uq
  on public.stock_producto_espacios(empresa_id, local_id, producto_id)
  where es_principal and activo;
create index if not exists stock_producto_espacios_producto_idx
  on public.stock_producto_espacios(empresa_id, local_id, producto_id, activo, prioridad);

create table if not exists public.stock_espacio_activacion (
  empresa_id text not null,
  local_id text not null,
  estado text not null default 'PREPARADO'
    check (estado in ('PREPARADO','ACTIVO','PAUSADO')),
  version bigint not null default 1 check (version > 0),
  apertura_operation_id text,
  activated_at timestamptz,
  activated_by uuid references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now(),
  primary key (empresa_id, local_id),
  constraint stock_espacio_activacion_local_fk
    foreign key (empresa_id, local_id)
    references public.locales(empresa_id, id)
    on delete restrict
);

alter table public.stock_producto_espacios enable row level security;
alter table public.stock_espacio_activacion enable row level security;
drop policy if exists espacios_producto_select on public.stock_producto_espacios;
create policy espacios_producto_select on public.stock_producto_espacios
  for select to authenticated
  using (private.la_tiene_local(empresa_id, local_id));
drop policy if exists espacios_activacion_select on public.stock_espacio_activacion;
create policy espacios_activacion_select on public.stock_espacio_activacion
  for select to authenticated
  using (private.la_tiene_local(empresa_id, local_id));
revoke insert, update, delete on public.stock_producto_espacios from authenticated;
revoke insert, update, delete on public.stock_espacio_activacion from authenticated;
grant select on public.stock_producto_espacios, public.stock_espacio_activacion to authenticated;

create table if not exists public.stock_espacio_movimientos (
  id bigint generated by default as identity primary key,
  operation_id text not null,
  linea_id text not null default '0',
  tipo text not null check (tipo in ('RECEPCION','SALIDA_MANUAL','INVENTARIO_PM12','TRASLADO_INTERNO','VENTA','REVERSO')),
  empresa_id text not null,
  local_id text not null,
  producto_id text not null,
  espacio_id text not null,
  delta_cantidad numeric(18,6) not null check (delta_cantidad <> 0),
  cantidad numeric(18,6) not null check (cantidad > 0),
  movimiento_stock_id bigint references public.movimientos_stock(id) on delete restrict,
  movimiento_original_id bigint references public.stock_espacio_movimientos(id) on delete restrict,
  datos jsonb not null default '{}'::jsonb,
  actor_user_id uuid not null,
  created_at timestamptz not null default now(),
  constraint stock_espacio_mov_scope_fk
    foreign key (empresa_id, local_id, espacio_id)
    references public.local_espacios(empresa_id, local_id, id)
    on delete restrict,
  constraint stock_espacio_mov_operation_line_space_uq
    unique (operation_id, linea_id, espacio_id)
);

alter table public.stock_espacio_movimientos
  add constraint stock_espacio_mov_operation_fk
  foreign key (operation_id) references public.stock_operaciones(operation_id)
  on delete restrict;

create table if not exists public.stock_espacio_operacion_detalle (
  operation_id text primary key references public.stock_operaciones(operation_id) on delete restrict,
  contrato_version integer not null default 1 check (contrato_version > 0),
  solicitud_normalizada jsonb not null,
  asignacion_confirmada jsonb not null default '{}'::jsonb,
  resultado_confirmado jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.stock_espacio_operacion_detalle enable row level security;
drop policy if exists espacios_operacion_detalle_select on public.stock_espacio_operacion_detalle;
create policy espacios_operacion_detalle_select on public.stock_espacio_operacion_detalle
  for select to authenticated
  using (
    exists (
      select 1
        from public.stock_operaciones o
       where o.operation_id = stock_espacio_operacion_detalle.operation_id
         and private.la_tiene_local(o.empresa_id, o.local_id)
    )
  );
revoke insert, update, delete on public.stock_espacio_operacion_detalle from authenticated;
grant select on public.stock_espacio_operacion_detalle to authenticated;

create index if not exists stock_espacio_mov_scope_idx
  on public.stock_espacio_movimientos(empresa_id, local_id, producto_id, espacio_id, created_at);
create index if not exists stock_espacio_mov_operation_idx
  on public.stock_espacio_movimientos(operation_id, linea_id);
create unique index if not exists stock_espacio_mov_one_reverse_uq
  on public.stock_espacio_movimientos(movimiento_original_id)
  where tipo = 'REVERSO' and movimiento_original_id is not null;

alter table public.stock_espacio_movimientos enable row level security;
drop policy if exists espacios_movimientos_select on public.stock_espacio_movimientos;
create policy espacios_movimientos_select on public.stock_espacio_movimientos
  for select to authenticated
  using (private.la_tiene_local(empresa_id, local_id));

revoke insert, update, delete on public.stock_espacio_movimientos from authenticated;
grant select on public.stock_espacio_movimientos to authenticated;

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
       s.updated_at,
       s.es_principal
  from public.stock_espacio_saldo s
  join public.local_espacios e
    on e.id = s.espacio_id
   and e.empresa_id = s.empresa_id
   and e.local_id = s.local_id;

grant select on public.stock_estado_espacio to authenticated;

create or replace function private.stock_espacio_aplicar_delta(
  p_empresa_id text,
  p_local_id text,
  p_espacio_id text,
  p_producto_id text,
  p_delta numeric,
  p_minimo numeric default 0,
  p_fraccionable boolean default false,
  p_precision smallint default 0
) returns public.stock_espacio_saldo
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v public.stock_espacio_saldo;
  v_cantidad numeric;
begin
  if p_delta = 0 then
    raise exception 'cantidad_invalida';
  end if;
  select * into v
    from public.stock_espacio_saldo
   where empresa_id = p_empresa_id
     and local_id = p_local_id
     and espacio_id = p_espacio_id
     and producto_id = p_producto_id
   for update;
  if not found then
    if p_delta < 0 then
      raise exception 'stock_espacio_no_configurado';
    end if;
    if p_minimo < 0 or p_precision not between 0 and 6 then
      raise exception 'configuracion_stock_invalida';
    end if;
    v_cantidad := private.pm07_validar_cantidad(p_delta, p_fraccionable, p_precision);
    insert into public.stock_espacio_saldo(
      empresa_id, local_id, espacio_id, producto_id, cantidad, minimo,
      fraccionable, precision_cantidad
    )
    values(
      p_empresa_id, p_local_id, p_espacio_id, p_producto_id, v_cantidad,
      p_minimo, p_fraccionable, p_precision
    )
    returning * into v;
    return v;
  end if;
  v_cantidad := private.pm07_validar_cantidad(abs(p_delta), v.fraccionable, v.precision_cantidad);
  if p_delta < 0 and v.cantidad < v_cantidad then
    raise exception 'stock_insuficiente_espacio';
  end if;
  update public.stock_espacio_saldo
     set cantidad = cantidad + case when p_delta < 0 then -v_cantidad else v_cantidad end,
         updated_at = now()
   where empresa_id = p_empresa_id
     and local_id = p_local_id
     and espacio_id = p_espacio_id
     and producto_id = p_producto_id
  returning * into v;
  return v;
end;
$$;

create or replace function public.configurar_espacio_producto(
  p_empresa_id text,
  p_local_id text,
  p_espacio_id text,
  p_producto_id text,
  p_minimo numeric default 0,
  p_fraccionable boolean default false,
  p_precision smallint default 0,
  p_es_principal boolean default false
) returns public.stock_espacio_saldo
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v public.stock_espacio_saldo;
begin
  if auth.uid() is null
     or not private.espacios_puede_gestionar(p_empresa_id, p_local_id) then
    raise exception 'espacio_stock_no_autorizado';
  end if;
  if p_minimo < 0 or p_precision not between 0 and 6 then
    raise exception 'configuracion_stock_invalida';
  end if;
  if not exists (
    select 1 from public.local_espacios e
     where e.id = p_espacio_id
       and e.empresa_id = p_empresa_id
       and e.local_id = p_local_id
       and e.activo
  ) then
    raise exception 'espacio_no_disponible';
  end if;
  if p_es_principal then
    update public.stock_espacio_saldo
       set es_principal = false, updated_at = now()
     where empresa_id = p_empresa_id
       and local_id = p_local_id
       and producto_id = p_producto_id
       and es_principal
       and espacio_id <> p_espacio_id;
    update public.stock_producto_espacios
       set es_principal = false, updated_at = now()
     where empresa_id = p_empresa_id
       and local_id = p_local_id
       and producto_id = p_producto_id
       and es_principal
       and espacio_id <> p_espacio_id;
  end if;
  insert into public.stock_producto_espacios(
    empresa_id,local_id,producto_id,espacio_id,prioridad,es_principal,activo
  )
  values(
    p_empresa_id,p_local_id,p_producto_id,p_espacio_id,0,p_es_principal,true
  )
  on conflict (empresa_id,local_id,producto_id,espacio_id)
  do update set
    es_principal=excluded.es_principal,
    activo=true,
    updated_at=now();
  insert into public.stock_espacio_saldo(
    empresa_id, local_id, espacio_id, producto_id, cantidad, minimo,
    fraccionable, precision_cantidad, es_principal
  )
  values(
    p_empresa_id, p_local_id, p_espacio_id, p_producto_id, 0, p_minimo,
    p_fraccionable, p_precision, p_es_principal
  )
  on conflict (empresa_id, local_id, espacio_id, producto_id)
  do update set
    minimo = excluded.minimo,
    fraccionable = excluded.fraccionable,
    precision_cantidad = excluded.precision_cantidad,
    es_principal = excluded.es_principal,
    updated_at = now()
  returning * into v;
  return v;
end;
$$;

create or replace function public.registrar_movimiento_stock_espacio(
  p_operation_id text,
  p_tipo text,
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_espacio_id text,
  p_delta numeric,
  p_linea_id text default '0',
  p_datos jsonb default '{}'::jsonb,
  p_movimiento_original_id bigint default null
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v public.stock_espacio_movimientos;
  s public.stock_espacio_saldo;
  v_payload jsonb;
begin
  if auth.uid() is null then
    raise exception 'stock_no_autorizado';
  end if;
  if p_tipo not in ('RECEPCION','SALIDA_MANUAL','INVENTARIO_PM12','VENTA','REVERSO') then
    raise exception 'tipo_movimiento_invalido';
  end if;
  if p_tipo = 'VENTA' then
    if not private.pm07_puede_vender() then raise exception 'stock_no_autorizado'; end if;
  elsif not private.pm07_puede_gestionar_stock() then
    raise exception 'stock_no_autorizado';
  end if;
  if not private.la_tiene_empresa(p_empresa_id)
     or not private.la_tiene_local(p_empresa_id, p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if p_operation_id is null or nullif(btrim(p_operation_id), '') is null then
    raise exception 'operation_id_requerido';
  end if;
  if p_delta = 0 then raise exception 'cantidad_invalida'; end if;
  if p_tipo = 'RECEPCION' and p_delta < 0 then raise exception 'sentido_invalido'; end if;
  if p_tipo in ('SALIDA_MANUAL','VENTA') and p_delta > 0 then raise exception 'sentido_invalido'; end if;
  if not exists (
    select 1 from public.local_espacios e
     where e.id = p_espacio_id
       and e.empresa_id = p_empresa_id
       and e.local_id = p_local_id
       and e.activo
  ) then
    raise exception 'espacio_no_disponible';
  end if;
  if not exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacio_no_activo';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(format('%s:%s:%s:%s',p_empresa_id,p_local_id,p_producto_id,p_espacio_id),0)
  );
  v_payload := jsonb_build_object(
    'tipo', p_tipo, 'empresa_id', p_empresa_id, 'local_id', p_local_id,
    'producto_id', p_producto_id, 'espacio_id', p_espacio_id,
    'delta', p_delta, 'linea_id', coalesce(p_linea_id,'0'),
    'datos', coalesce(p_datos,'{}'::jsonb),
    'movimiento_original_id', p_movimiento_original_id
  );
  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id
  )
  values(
    p_operation_id,p_tipo,p_empresa_id,p_local_id,p_producto_id,v_payload,auth.uid()
  )
  on conflict (operation_id) do nothing;
  if not exists (
    select 1 from public.stock_operaciones o
     where o.operation_id=p_operation_id
       and o.tipo=p_tipo
       and o.empresa_id=p_empresa_id
       and o.local_id=p_local_id
       and o.producto_id=p_producto_id
       and o.payload=v_payload
  ) then
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  )
  values(
    p_operation_id,v_payload,jsonb_build_object('espacio_id',p_espacio_id,'delta',p_delta)
  )
  on conflict (operation_id) do nothing;
  select * into v
    from public.stock_espacio_movimientos
   where operation_id = p_operation_id
     and linea_id = coalesce(nullif(btrim(p_linea_id),''),'0')
     and espacio_id = p_espacio_id
   for update;
  if found then
    if v.tipo = p_tipo and v.delta_cantidad = p_delta
       and v.datos = coalesce(p_datos,'{}'::jsonb)
       and v.movimiento_original_id is not distinct from p_movimiento_original_id then
      select * into s from public.stock_espacio_saldo
       where empresa_id=p_empresa_id and local_id=p_local_id
         and espacio_id=p_espacio_id and producto_id=p_producto_id;
      return jsonb_build_object('ok',true,'replayed',true,'movimiento',to_jsonb(v),'saldo',to_jsonb(s));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  s := private.stock_espacio_aplicar_delta(
    p_empresa_id,p_local_id,p_espacio_id,p_producto_id,p_delta
  );
  insert into public.stock_espacio_movimientos(
    operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,
    delta_cantidad,cantidad,movimiento_original_id,datos,actor_user_id
  )
  values(
    p_operation_id,coalesce(nullif(btrim(p_linea_id),''),'0'),p_tipo,
    p_empresa_id,p_local_id,p_producto_id,p_espacio_id,
    p_delta,abs(p_delta),p_movimiento_original_id,coalesce(p_datos,'{}'::jsonb),auth.uid()
  )
  returning * into v;
  return jsonb_build_object('ok',true,'replayed',false,'movimiento',to_jsonb(v),'saldo',to_jsonb(s));
end;
$$;

create or replace function public.trasladar_stock_espacio(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_espacio_origen_id text,
  p_espacio_destino_id text,
  p_cantidad numeric,
  p_linea_id text default '0',
  p_datos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  v_origen public.stock_espacio_movimientos;
  v_destino public.stock_espacio_movimientos;
  s_origen public.stock_espacio_saldo;
  s_destino public.stock_espacio_saldo;
  v_linea text := coalesce(nullif(btrim(p_linea_id),''),'0');
  v_payload jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then
    raise exception 'traslado_no_autorizado';
  end if;
  if not private.la_tiene_local(p_empresa_id,p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if p_espacio_origen_id = p_espacio_destino_id or p_cantidad <= 0 then
    raise exception 'traslado_invalido';
  end if;
  if not exists (
    select 1 from public.local_espacios e
     where e.id in (p_espacio_origen_id,p_espacio_destino_id)
       and e.empresa_id=p_empresa_id and e.local_id=p_local_id and e.activo
     group by e.empresa_id,e.local_id
     having count(*)=2
  ) then
    raise exception 'espacio_no_disponible';
  end if;
  if not exists (
    select 1 from public.stock_espacio_activacion a
     where a.empresa_id=p_empresa_id and a.local_id=p_local_id and a.estado='ACTIVO'
  ) then
    raise exception 'stock_espacio_no_activo';
  end if;
  if (
    select count(*) from public.stock_producto_espacios pe
     where pe.empresa_id=p_empresa_id
       and pe.local_id=p_local_id
       and pe.producto_id=p_producto_id
       and pe.espacio_id in (p_espacio_origen_id,p_espacio_destino_id)
       and pe.activo
  ) <> 2 then
    raise exception 'producto_espacio_no_configurado';
  end if;
  v_payload := jsonb_build_object(
    'empresa_id',p_empresa_id,'local_id',p_local_id,'producto_id',p_producto_id,
    'espacio_origen_id',p_espacio_origen_id,'espacio_destino_id',p_espacio_destino_id,
    'cantidad',p_cantidad,'linea_id',v_linea,'datos',coalesce(p_datos,'{}'::jsonb)
  );
  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id
  )
  values(
    p_operation_id,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,
    v_payload,
    auth.uid()
  )
  on conflict (operation_id) do nothing;
  if not exists (
    select 1 from public.stock_operaciones o
     where o.operation_id=p_operation_id and o.tipo='TRASLADO_INTERNO'
       and o.empresa_id=p_empresa_id and o.local_id=p_local_id
       and o.producto_id=p_producto_id and o.payload=v_payload
  ) then
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  )
  values(
    p_operation_id,
    v_payload,
    jsonb_build_object('origen',p_espacio_origen_id,'destino',p_espacio_destino_id)
  )
  on conflict (operation_id) do nothing;
  perform pg_advisory_xact_lock(
    hashtextextended(format('%s:%s:%s',p_empresa_id,p_local_id,p_producto_id),0)
  );
  select * into v_origen from public.stock_espacio_movimientos
   where operation_id=p_operation_id and linea_id='origen:'||v_linea and espacio_id=p_espacio_origen_id
   for update;
  select * into v_destino from public.stock_espacio_movimientos
   where operation_id=p_operation_id and linea_id='destino:'||v_linea and espacio_id=p_espacio_destino_id
   for update;
  if v_origen.id is not null or v_destino.id is not null then
    if v_origen.id is not null and v_destino.id is not null
       and v_origen.delta_cantidad=-p_cantidad
       and v_destino.delta_cantidad=p_cantidad then
      select * into s_origen from public.stock_espacio_saldo
       where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=p_espacio_origen_id and producto_id=p_producto_id;
      select * into s_destino from public.stock_espacio_saldo
       where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=p_espacio_destino_id and producto_id=p_producto_id;
      return jsonb_build_object('ok',true,'replayed',true,'origen',to_jsonb(v_origen),'destino',to_jsonb(v_destino),'saldo_origen',to_jsonb(s_origen),'saldo_destino',to_jsonb(s_destino));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  select * into s_origen from public.stock_espacio_saldo
   where empresa_id=p_empresa_id and local_id=p_local_id and espacio_id=p_espacio_origen_id and producto_id=p_producto_id
   for update;
  if not found or s_origen.cantidad < p_cantidad then
    raise exception 'stock_insuficiente_espacio';
  end if;
  insert into public.stock_espacio_saldo(
    empresa_id,local_id,espacio_id,producto_id,cantidad,minimo,fraccionable,precision_cantidad,es_principal
  )
  values(
    p_empresa_id,p_local_id,p_espacio_destino_id,p_producto_id,0,
    s_origen.minimo,s_origen.fraccionable,s_origen.precision_cantidad,false
  )
  on conflict (empresa_id,local_id,espacio_id,producto_id) do nothing;
  s_origen := private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,p_espacio_origen_id,p_producto_id,-p_cantidad);
  s_destino := private.stock_espacio_aplicar_delta(p_empresa_id,p_local_id,p_espacio_destino_id,p_producto_id,p_cantidad,s_origen.minimo,s_origen.fraccionable,s_origen.precision_cantidad);
  insert into public.stock_espacio_movimientos(
    operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,datos,actor_user_id
  )
  values(
    p_operation_id,'origen:'||v_linea,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,p_espacio_origen_id,-p_cantidad,p_cantidad,coalesce(p_datos,'{}'::jsonb),auth.uid()
  )
  returning * into v_origen;
  insert into public.stock_espacio_movimientos(
    operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,delta_cantidad,cantidad,datos,actor_user_id
  )
  values(
    p_operation_id,'destino:'||v_linea,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,p_espacio_destino_id,p_cantidad,p_cantidad,coalesce(p_datos,'{}'::jsonb),auth.uid()
  )
  returning * into v_destino;
  return jsonb_build_object('ok',true,'replayed',false,'origen',to_jsonb(v_origen),'destino',to_jsonb(v_destino),'saldo_origen',to_jsonb(s_origen),'saldo_destino',to_jsonb(s_destino));
end;
$$;

create or replace function public.revertir_operacion_stock_espacio(
  p_operation_id text,
  p_original_operation_id text,
  p_datos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer
set search_path = 'public','auth','private','pg_temp'
as $$
declare
  original public.stock_espacio_movimientos;
  reverse_row public.stock_espacio_movimientos;
  first_original public.stock_espacio_movimientos;
  v_count integer;
  v_existing integer;
  v_saldo public.stock_espacio_saldo;
  v_datos jsonb := coalesce(p_datos,'{}'::jsonb);
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then
    raise exception 'reverso_no_autorizado';
  end if;
  if p_operation_id is null or p_original_operation_id is null
     or p_operation_id = p_original_operation_id then
    raise exception 'operation_id_invalido';
  end if;
  select count(*) into v_count
    from public.stock_espacio_movimientos
   where operation_id=p_original_operation_id;
  if v_count=0 then raise exception 'movimiento_no_encontrado'; end if;
  select * into first_original
    from public.stock_espacio_movimientos
   where operation_id=p_original_operation_id
   order by id
   limit 1;
  if not coalesce(private.la_tiene_empresa(first_original.empresa_id),false)
     or not coalesce(private.la_tiene_local(first_original.empresa_id,first_original.local_id),false) then
    raise exception 'contexto_no_autorizado';
  end if;
  if exists (
    select 1
      from public.movimientos_stock m
      join public.stock_operaciones o on o.operation_id=m.operation_id
     where m.operation_id=p_original_operation_id
       and o.empresa_id=first_original.empresa_id
       and o.local_id=first_original.local_id
  ) then
    raise exception 'reverso_requiere_ruta_coordinada';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(format('%s:%s:%s',first_original.empresa_id,first_original.local_id,first_original.producto_id),0));
  select count(*) into v_existing
    from public.stock_espacio_movimientos
   where operation_id=p_operation_id and tipo='REVERSO';
  if v_existing > 0 then
    if not exists (
      select 1
        from public.stock_operaciones o
       where o.operation_id=p_operation_id
         and o.tipo='REVERSO'
         and o.empresa_id=first_original.empresa_id
         and o.local_id=first_original.local_id
         and o.producto_id=first_original.producto_id
         and o.ref_operation_id=p_original_operation_id
         and o.payload->>'original_operation_id'=p_original_operation_id
         and o.payload->'datos' is not distinct from
             jsonb_build_object('original_operation_id',p_original_operation_id,'datos',v_datos)->'datos'
    ) then
      raise exception 'operation_id_conflict';
    end if;
    if v_existing=v_count then
      return jsonb_build_object('ok',true,'replayed',true,'movimientos',(
        select jsonb_agg(to_jsonb(m) order by m.id)
          from public.stock_espacio_movimientos m where m.operation_id=p_operation_id
      ));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id
  )
  values(
    p_operation_id,'REVERSO',first_original.empresa_id,first_original.local_id,
    first_original.producto_id,
    jsonb_build_object(
      'original_operation_id',p_original_operation_id,
      'datos',v_datos
    ),
    auth.uid(),p_original_operation_id
  )
  on conflict (operation_id) do nothing;
  if not exists (
    select 1 from public.stock_operaciones o
     where o.operation_id=p_operation_id and o.tipo='REVERSO'
       and o.ref_operation_id=p_original_operation_id
  ) then
    raise exception 'operation_id_conflict';
  end if;
  insert into public.stock_espacio_operacion_detalle(
    operation_id,solicitud_normalizada,asignacion_confirmada
  )
  values(
    p_operation_id,
    jsonb_build_object('original_operation_id',p_original_operation_id,'datos',v_datos),
    jsonb_build_object('original_operation_id',p_original_operation_id)
  )
  on conflict (operation_id) do nothing;
  for original in
    select * from public.stock_espacio_movimientos
     where operation_id=p_original_operation_id
     order by empresa_id,local_id,producto_id,espacio_id,id
  loop
    perform pg_advisory_xact_lock(
      hashtextextended(format('%s:%s:%s:%s',original.empresa_id,original.local_id,original.producto_id,original.espacio_id),0)
    );
    if exists (
      select 1 from public.stock_espacio_movimientos
       where tipo='REVERSO' and movimiento_original_id=original.id
    ) then
      raise exception 'movimiento_ya_revertido';
    end if;
    v_saldo := private.stock_espacio_aplicar_delta(
      original.empresa_id,original.local_id,original.espacio_id,original.producto_id,-original.delta_cantidad
    );
    insert into public.stock_espacio_movimientos(
      operation_id,linea_id,tipo,empresa_id,local_id,producto_id,espacio_id,
      delta_cantidad,cantidad,movimiento_original_id,datos,actor_user_id
    )
    values(
      p_operation_id,'reversa:'||original.linea_id,'REVERSO',
      original.empresa_id,original.local_id,original.producto_id,original.espacio_id,
      -original.delta_cantidad,original.cantidad,original.id,v_datos,auth.uid()
    )
    returning * into reverse_row;
  end loop;
  return jsonb_build_object('ok',true,'replayed',false,'movimientos',(
    select jsonb_agg(to_jsonb(m) order by m.id)
      from public.stock_espacio_movimientos m where m.operation_id=p_operation_id
  ));
end;
$$;

revoke all on function private.stock_espacio_aplicar_delta(text,text,text,text,numeric,numeric,boolean,smallint) from public, anon, authenticated, service_role;
revoke all on function public.configurar_espacio_producto(text,text,text,text,numeric,boolean,smallint,boolean) from public, anon;
revoke all on function public.registrar_movimiento_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb,bigint) from public, anon;
revoke all on function public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb) from public, anon;
revoke all on function public.revertir_operacion_stock_espacio(text,text,jsonb) from public, anon;
grant execute on function public.configurar_espacio_producto(text,text,text,text,numeric,boolean,smallint,boolean) to authenticated;
grant execute on function public.registrar_movimiento_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb,bigint) to authenticated;
grant execute on function public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb) to authenticated;
grant execute on function public.revertir_operacion_stock_espacio(text,text,jsonb) to authenticated;
-- ===== END 20261217230000_espacios_locales_stock_nucleo.sql =====

do $postflight$
declare
  v_mal text[] := array[]::text[];
  r record;
  v_md5 text;
begin
  -- Cada función que deja el tramo debe tener exactamente el cuerpo ensayado.
  for r in select * from (values
    ('private.espacios_puede_gestionar(text,text)', 'b28bd844b5a39ef249a68fe6ec026337'),
    ('private.stock_espacio_aplicar_delta(text,text,text,text,numeric,numeric,boolean,smallint)', '46669918950ebffb09ef365f9af81866'),
    ('public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean)', '900320a27849f9f1631fbc5a8ea3e58e'),
    ('public.actualizar_planta_local(text,text,integer,text,boolean)', '87dca921ace7b47b4b0ed57610fb9f28'),
    ('public.configurar_espacio_producto(text,text,text,text,numeric,boolean,smallint,boolean)', '26031b665525547492ebd72cb70aca27'),
    ('public.crear_espacio_local(text,text,text,text,text,text,text,text,integer)', 'bff8dbac1bc9778f1737faf1e6b792cc'),
    ('public.crear_planta_local(text,text,text,text,integer,text)', '62c262340e7fcbe14fc8a8b9acd61a05'),
    ('public.eliminar_espacio_local(text)', '584102a01c558400547f4ebe303847e5'),
    ('public.registrar_movimiento_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb,bigint)', '60f8b357c03b78c5ee10f188b9cf9744'),
    ('public.revertir_operacion_stock_espacio(text,text,jsonb)', '20111290366f547bb1cc5b3381a31053'),
    ('public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb)', 'eeeb54acb345f9916df958f0cb4ce7f5')
  ) e(sig, md5) loop
    select md5(p.prosrc) into v_md5 from pg_proc p where p.oid = to_regprocedure(r.sig);
    if v_md5 is distinct from r.md5 then v_mal := array_append(v_mal, r.sig); end if;
  end loop;
  -- Tablas nuevas con RLS activo y sin permisos para anon.
  foreach v_md5 in array array['public.local_espacios','public.local_plantas','public.stock_espacio_activacion','public.stock_espacio_movimientos','public.stock_espacio_operacion_detalle','public.stock_espacio_saldo','public.stock_producto_espacios']::text[] loop
    if to_regclass(v_md5) is null then v_mal := array_append(v_mal, 'falta:' || v_md5);
    elsif not (select c.relrowsecurity from pg_class c where c.oid = to_regclass(v_md5)) then v_mal := array_append(v_mal, 'sin_rls:' || v_md5);
    elsif has_table_privilege('anon', v_md5, 'select,insert,update,delete') then v_mal := array_append(v_mal, 'anon:' || v_md5);
    end if;
  end loop;
  -- Ninguna función del tramo ejecutable por anon.
  for r in select x.sig from (values ('private.espacios_puede_gestionar(text,text)'),('private.stock_espacio_aplicar_delta(text,text,text,text,numeric,numeric,boolean,smallint)'),('public.actualizar_espacio_local(text,text,text,text,text,text,integer,boolean)'),('public.actualizar_planta_local(text,text,integer,text,boolean)'),('public.configurar_espacio_producto(text,text,text,text,numeric,boolean,smallint,boolean)'),('public.crear_espacio_local(text,text,text,text,text,text,text,text,integer)'),('public.crear_planta_local(text,text,text,text,integer,text)'),('public.eliminar_espacio_local(text)'),('public.registrar_movimiento_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb,bigint)'),('public.revertir_operacion_stock_espacio(text,text,jsonb)'),('public.trasladar_stock_espacio(text,text,text,text,text,text,numeric,text,jsonb)')) x(sig) loop
    if has_function_privilege('anon', to_regprocedure(r.sig), 'execute') then v_mal := array_append(v_mal, 'anon_exec:' || r.sig); end if;
  end loop;
  if cardinality(v_mal) > 0 then
    raise exception 'ESPACIOS_PROD_T01_POSTFLIGHT_FALLO:%', array_to_string(v_mal, ',');
  end if;
end $postflight$;

commit;
