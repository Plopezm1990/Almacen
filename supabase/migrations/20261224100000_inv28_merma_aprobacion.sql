-- INV-28 (auditoría de Inventario, fase 3): merma con responsable visible, una sola entrada y
-- aprobación a partir de un importe.
--
-- Antes, la merma se registraba desde dos formularios con listas de motivos distintas, el servidor
-- guardaba quién la hizo pero la pantalla no lo mostraba y no había ningún control por importe.
--
--   · public.inv28_limite_merma: límite en euros por empresa. Solo lo fija o lo quita el Propietario
--     (public.inv28_fijar_limite_merma). Sin límite, todo funciona como antes.
--   · public.inv28_registrar_merma: la única entrada para registrar una merma (Propietario o
--     Encargado). El importe se calcula con el coste del producto en el servidor (si el navegador
--     manda uno mayor, se usa ese). Si quien la registra no es el Propietario y el importe pasa del
--     límite, queda PENDIENTE en public.inv28_mermas_pendientes y el stock no cambia. Si no, se hace
--     la salida al momento (con stock por espacios si el local lo usa).
--   · public.inv28_resolver_merma: el Propietario aprueba (sale el stock) o rechaza (con motivo).
--   · El movimiento de stock guarda el nombre del responsable (actorNombre) y, si hubo aprobación,
--     quién la pidió (solicitadoPor) y quién la aprobó (aprobadoPor).
--     En locales con stock por espacios también guarda tipoAplicacion (MERMA u OTRO), que la salida por
--     espacios no ponía y sin la cual la merma no salía en el informe de Mermas.
--   · Las salidas antiguas (registrar_salida_stock y registrar_salida_stock_espacio) dejan de poder
--     llamarse directamente desde el navegador, para que nadie se salte el límite.
--   · Marcha atrás: supabase/production-migrations/inventario-fase3/R28_deshacer_inv28_merma_aprobacion.sql

do $$
begin
  if to_regprocedure('public.inv28_registrar_merma(text,text,text,text,numeric,text,text,numeric,text)') is not null
     or to_regclass('public.inv28_mermas_pendientes') is not null then
    raise exception 'INV28_PREFLIGHT:ya_aplicada';
  end if;
  if to_regprocedure('private.registrar_salida_stock(text,text,text,text,numeric,text,text,numeric,text)') is null
     or to_regprocedure('public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text)') is null
     or to_regclass('public.almacen_kv') is null or to_regclass('public.perfiles') is null
     or to_regclass('public.stock_espacio_activacion') is null then
    raise exception 'INV28_PREFLIGHT:faltan_dependencias';
  end if;
end $$;

create table public.inv28_limite_merma (
  empresa_id text primary key,
  limite numeric(12,2) not null check (limite > 0),
  actualizado_por uuid not null,
  updated_at timestamptz not null default now()
);
alter table public.inv28_limite_merma enable row level security;
revoke all on table public.inv28_limite_merma from public, anon, authenticated;
grant select on table public.inv28_limite_merma to authenticated;
create policy inv28_limite_merma_select on public.inv28_limite_merma
  for select to authenticated using (private.la_tiene_empresa(empresa_id));

create table public.inv28_mermas_pendientes (
  operation_id text primary key check (length(operation_id) between 1 and 1000),
  empresa_id text not null,
  local_id text not null,
  producto_id text not null,
  cantidad numeric not null check (cantidad > 0),
  motivo text not null,
  referencia text,
  lote_id text,
  costo_unitario numeric not null check (costo_unitario >= 0),
  importe numeric(12,2) not null,
  limite numeric(12,2) not null,
  solicitante uuid not null,
  solicitante_nombre text,
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE','APROBADA','RECHAZADA')),
  resuelto_por uuid,
  resuelto_por_nombre text,
  resuelto_en timestamptz,
  motivo_rechazo text,
  created_at timestamptz not null default now()
);
create index inv28_mermas_pendientes_local_estado on public.inv28_mermas_pendientes (empresa_id, local_id, estado);
alter table public.inv28_mermas_pendientes enable row level security;
revoke all on table public.inv28_mermas_pendientes from public, anon, authenticated;
grant select on table public.inv28_mermas_pendientes to authenticated;
create policy inv28_mermas_pendientes_select on public.inv28_mermas_pendientes
  for select to authenticated
  using (private.la_tiene_local(empresa_id, local_id) and private.pm07_puede_gestionar_stock());

create function private.inv28_nombre(p_uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select nullif(btrim(p.nombre), '') from public.perfiles p where p.user_id = p_uid limit 1;
$$;

create function private.inv28_coste_servidor(p_empresa text, p_local text, p_producto text) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when jsonb_typeof(e.value->'costo') = 'number' then (e.value->>'costo')::numeric
              when coalesce(e.value->>'costo', '') ~ '^[0-9]+([.][0-9]+)?$' then (e.value->>'costo')::numeric end
    from public.almacen_kv k,
         jsonb_array_elements(case when jsonb_typeof(k.value) = 'array' then k.value else '[]'::jsonb end) e
   where k.empresa_id = p_empresa and k.key = 'productos' and e.value->>'id' = p_producto
     and coalesce(nullif(btrim(e.value->>'localId'), ''), p_local) = p_local
   limit 1;
$$;

create function private.inv28_ejecutar_salida(
  p_operation_id text, p_empresa_id text, p_local_id text, p_producto_id text, p_cantidad numeric,
  p_motivo text, p_referencia text, p_costo numeric, p_lote_id text, p_responsable text, p_extra jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  v_mov bigint;
begin
  if exists (select 1 from public.stock_espacio_activacion a
              where a.empresa_id = p_empresa_id and a.local_id = p_local_id and a.estado = 'ACTIVO') then
    r := public.registrar_salida_stock_espacio(p_operation_id, p_empresa_id, p_local_id, p_producto_id, p_cantidad,
      p_motivo, p_referencia, p_costo, p_lote_id, null);
    v_mov := nullif(r->'movimiento'->>'movimiento_stock_id', '')::bigint;
  else
    r := private.registrar_salida_stock(p_empresa_id, p_local_id, p_producto_id, p_operation_id, p_cantidad,
      p_motivo, p_referencia, p_costo, p_lote_id);
    v_mov := nullif(r->'movimiento'->>'id', '')::bigint;
  end if;
  if coalesce((r->>'replayed')::boolean, false) is false and v_mov is not null then
    update public.movimientos_stock
       set datos = datos || jsonb_build_object('actorNombre', p_responsable,
             'tipoAplicacion', coalesce(datos->>'tipoAplicacion', case when p_motivo = 'Otro' then 'OTRO' else 'MERMA' end))
           || coalesce(p_extra, '{}'::jsonb)
     where id = v_mov;
  end if;
  return r || jsonb_build_object('actorNombre', p_responsable);
end;
$$;

create function public.inv28_registrar_merma(
  p_operation_id text, p_empresa_id text, p_local_id text, p_producto_id text, p_cantidad numeric,
  p_motivo text, p_referencia text default null, p_costo numeric default 0, p_lote_id text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_rol text;
  v_nombre text;
  v_coste numeric;
  v_importe numeric;
  v_limite numeric;
  pend public.inv28_mermas_pendientes%rowtype;
begin
  if v_actor is null or not coalesce(private.pm07_puede_gestionar_stock(), false)
     or not coalesce(private.la_tiene_local(p_empresa_id, p_local_id), false) then
    raise exception 'salida_no_autorizada';
  end if;
  if nullif(btrim(p_operation_id), '') is null or length(p_operation_id) > 1000
     or nullif(btrim(p_producto_id), '') is null
     or p_cantidad is null or p_cantidad::text in ('NaN','Infinity','-Infinity') or p_cantidad <= 0
     or p_costo is null or p_costo::text in ('NaN','Infinity','-Infinity') or p_costo < 0
     or p_motivo is null or p_motivo not in (
       'Merma','Autoconsumo','Rotura','Producción','Caducidad','Merma / caducidad','Deterioro',
       'Robo o pérdida','Error de registro','Devolución no registrada','Consumo interno',
       'Degustación','Producto defectuoso','Otro'
     ) or (p_lote_id is not null and p_motivo <> 'Merma / caducidad') then
    raise exception 'salida_datos_invalidos';
  end if;
  perform private.pm09_bloquear_operation_id_stock('inv28:' || p_operation_id);

  select * into pend from public.inv28_mermas_pendientes where operation_id = p_operation_id;
  if found then
    if pend.empresa_id <> p_empresa_id or pend.local_id <> p_local_id or pend.producto_id <> p_producto_id
       or pend.cantidad <> p_cantidad or pend.motivo <> p_motivo or pend.lote_id is distinct from p_lote_id then
      raise exception 'operation_id_conflict';
    end if;
    return jsonb_build_object('ok', true, 'replayed', true, 'pendiente', pend.estado = 'PENDIENTE',
      'estado', pend.estado, 'importe', pend.importe, 'limite', pend.limite);
  end if;

  v_rol := private.la_rol();
  v_nombre := coalesce(private.inv28_nombre(v_actor), v_rol);
  v_coste := greatest(coalesce(private.inv28_coste_servidor(p_empresa_id, p_local_id, p_producto_id), 0), p_costo);
  v_importe := round(p_cantidad * v_coste, 2);
  select l.limite into v_limite from public.inv28_limite_merma l where l.empresa_id = p_empresa_id;

  if v_rol is distinct from 'Propietario' and v_limite is not null and v_importe > v_limite
     and not exists (select 1 from public.stock_operaciones o
                      where o.operation_id in (p_operation_id,
                        'salida-manual:' || md5(jsonb_build_array(p_empresa_id, p_local_id, p_operation_id)::text))) then
    insert into public.inv28_mermas_pendientes (operation_id, empresa_id, local_id, producto_id, cantidad, motivo,
      referencia, lote_id, costo_unitario, importe, limite, solicitante, solicitante_nombre)
    values (p_operation_id, p_empresa_id, p_local_id, p_producto_id, p_cantidad, p_motivo,
      nullif(btrim(p_referencia), ''), p_lote_id, v_coste, v_importe, v_limite, v_actor, v_nombre);
    return jsonb_build_object('ok', true, 'replayed', false, 'pendiente', true, 'estado', 'PENDIENTE',
      'importe', v_importe, 'limite', v_limite);
  end if;

  return private.inv28_ejecutar_salida(p_operation_id, p_empresa_id, p_local_id, p_producto_id, p_cantidad,
    p_motivo, p_referencia, p_costo, p_lote_id, v_nombre, '{}'::jsonb) || jsonb_build_object('pendiente', false);
end;
$$;

create function public.inv28_resolver_merma(p_operation_id text, p_aprobar boolean, p_motivo_rechazo text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pend public.inv28_mermas_pendientes%rowtype;
  v_nombre text;
  r jsonb;
begin
  if auth.uid() is null or not coalesce(private.pm07_puede_gestionar_stock(), false)
     or private.la_rol() is distinct from 'Propietario' or p_aprobar is null then
    raise exception 'aprobacion_no_autorizada';
  end if;
  select * into pend from public.inv28_mermas_pendientes where operation_id = p_operation_id for update;
  if not found then raise exception 'merma_no_encontrada'; end if;
  if not coalesce(private.la_tiene_local(pend.empresa_id, pend.local_id), false) then
    raise exception 'aprobacion_no_autorizada';
  end if;
  if pend.estado <> 'PENDIENTE' then
    if (pend.estado = 'APROBADA') = p_aprobar then
      return jsonb_build_object('ok', true, 'replayed', true, 'estado', pend.estado);
    end if;
    raise exception 'merma_ya_resuelta';
  end if;
  v_nombre := coalesce(private.inv28_nombre(auth.uid()), 'Propietario');
  if p_aprobar then
    r := private.inv28_ejecutar_salida(pend.operation_id, pend.empresa_id, pend.local_id, pend.producto_id, pend.cantidad,
      pend.motivo, pend.referencia, pend.costo_unitario, pend.lote_id, pend.solicitante_nombre,
      jsonb_build_object('aprobadoPor', v_nombre, 'solicitadoPor', pend.solicitante));
    update public.inv28_mermas_pendientes
       set estado = 'APROBADA', resuelto_por = auth.uid(), resuelto_por_nombre = v_nombre, resuelto_en = now()
     where operation_id = pend.operation_id;
    return r || jsonb_build_object('estado', 'APROBADA');
  end if;
  if nullif(btrim(p_motivo_rechazo), '') is null then raise exception 'motivo_rechazo_obligatorio'; end if;
  update public.inv28_mermas_pendientes
     set estado = 'RECHAZADA', resuelto_por = auth.uid(), resuelto_por_nombre = v_nombre, resuelto_en = now(),
         motivo_rechazo = left(btrim(p_motivo_rechazo), 500)
   where operation_id = pend.operation_id;
  return jsonb_build_object('ok', true, 'replayed', false, 'estado', 'RECHAZADA');
end;
$$;

create function public.inv28_fijar_limite_merma(p_empresa_id text, p_limite numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(), false)
     or private.la_rol() is distinct from 'Propietario'
     or not coalesce(private.la_tiene_empresa(p_empresa_id), false) then
    raise exception 'limite_no_autorizado';
  end if;
  if p_limite is null then
    delete from public.inv28_limite_merma where empresa_id = p_empresa_id;
    return jsonb_build_object('ok', true, 'limite', null);
  end if;
  if p_limite::text in ('NaN','Infinity','-Infinity') or p_limite <= 0 or p_limite > 1000000 then
    raise exception 'limite_invalido';
  end if;
  insert into public.inv28_limite_merma (empresa_id, limite, actualizado_por)
  values (p_empresa_id, round(p_limite, 2), auth.uid())
  on conflict (empresa_id) do update set limite = excluded.limite, actualizado_por = excluded.actualizado_por, updated_at = now();
  return jsonb_build_object('ok', true, 'limite', round(p_limite, 2));
end;
$$;

revoke all on function private.inv28_nombre(uuid) from public, anon, authenticated;
revoke all on function private.inv28_coste_servidor(text,text,text) from public, anon, authenticated;
revoke all on function private.inv28_ejecutar_salida(text,text,text,text,numeric,text,text,numeric,text,text,jsonb) from public, anon, authenticated;
revoke all on function public.inv28_registrar_merma(text,text,text,text,numeric,text,text,numeric,text) from public, anon;
revoke all on function public.inv28_resolver_merma(text,boolean,text) from public, anon;
revoke all on function public.inv28_fijar_limite_merma(text,numeric) from public, anon;
grant execute on function public.inv28_registrar_merma(text,text,text,text,numeric,text,text,numeric,text) to authenticated;
grant execute on function public.inv28_resolver_merma(text,boolean,text) to authenticated;
grant execute on function public.inv28_fijar_limite_merma(text,numeric) to authenticated;

-- Las salidas antiguas solo se usan ya desde inv28 (que se ejecuta con su propietario).
revoke execute on function public.registrar_salida_stock(text,text,text,text,numeric,text,text,numeric,text) from public, anon, authenticated;
revoke execute on function private.registrar_salida_stock(text,text,text,text,numeric,text,text,numeric,text) from public, anon, authenticated;
revoke execute on function public.registrar_salida_stock_espacio(text,text,text,text,numeric,text,text,numeric,text,text) from public, anon, authenticated;
