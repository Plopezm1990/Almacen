-- INV-14 (fase 4, entrega 5): lotes con saldo y retirada.
--
-- Hasta ahora el lote y la caducidad solo estaban en el albarán y lo que quedaba de cada lote se
-- estimaba en el equipo. Con esta migración el servidor lleva el saldo de cada lote:
--   · un lote por línea de albarán confirmado con lote o caducidad, cuando su entrada de stock existe;
--   · cada salida de stock resta primero del lote que caduca antes (los bloqueados se saltan mientras
--     haya otros; los que no tienen fecha van al final); una merma que dice su lote resta de ese lote;
--   · anular una salida devuelve a los mismos lotes; anular la entrada del albarán anula sus lotes;
--   · buscar un lote (proveedor, fecha, lo que queda y en qué se usó) y bloquearlo con motivo;
--   · los lotes ya recibidos se crean con la misma cuenta que hacía el programa y quedan «estimado».
-- Si el reparto falla, el movimiento de stock sigue adelante y el fallo queda en private.inv14_errores.
--
-- «Deshacer»: supabase/production-migrations/inventario-fase4/R14_deshacer_inv14_lotes.sql
-- Prueba: tests/inventario/inv14-lotes-pglite-contract.mjs

do $$
begin
  if to_regclass('public.movimientos_stock') is null or to_regclass('public.stock_operaciones') is null
     or to_regclass('public.stock_ubicacion') is null or to_regclass('public.albaranes_empresa') is null then
    raise exception 'INV14_PREFLIGHT:falta_tabla';
  end if;
  if to_regprocedure('private.la_tiene_local(text,text)') is null
     or to_regprocedure('private.la_usuario_activo()') is null
     or to_regprocedure('private.pm07_puede_gestionar_stock()') is null then
    raise exception 'INV14_PREFLIGHT:faltan_funciones';
  end if;
  if to_regclass('public.inv14_lotes') is not null or to_regprocedure('public.inv14_buscar_lote(text,text,text)') is not null then
    raise exception 'INV14_PREFLIGHT:ya_aplicada';
  end if;
end $$;

-- ── Tablas ──
create table public.inv14_lotes (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null,
  local_id text not null,
  producto_id text not null,
  lote text not null default '',
  caducidad date,
  proveedor_id text,
  albaran_id text not null,
  albaran_numero text not null default '',
  fecha_recepcion date,
  linea_idx integer not null,
  revision integer not null default 0,
  recepcion_operation_id text,
  clave_cliente text not null default '',
  cantidad_inicial numeric(18,6) not null check (cantidad_inicial >= 0),
  saldo numeric(18,6) not null check (saldo >= 0),
  estimado boolean not null default false,
  anulado boolean not null default false,
  bloqueado boolean not null default false,
  bloqueo_motivo text,
  bloqueado_por uuid,
  bloqueado_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inv14_lotes_linea_unica unique (empresa_id, albaran_id, revision, linea_idx)
);
create index inv14_lotes_producto_idx on public.inv14_lotes (empresa_id, local_id, producto_id) where not anulado;
create index inv14_lotes_clave_idx on public.inv14_lotes (empresa_id, local_id, clave_cliente);

create table public.inv14_lote_consumos (
  id bigint generated always as identity primary key,
  lote_id uuid not null references public.inv14_lotes(id) on delete cascade,
  movimiento_id bigint not null references public.movimientos_stock(id),
  tipo text not null,
  cantidad numeric(18,6) not null check (cantidad <> 0),
  bloqueado boolean not null default false,
  created_at timestamptz not null default now()
);
create index inv14_lote_consumos_lote_idx on public.inv14_lote_consumos (lote_id);
create index inv14_lote_consumos_mov_idx on public.inv14_lote_consumos (movimiento_id);

create table private.inv14_errores (
  id bigint generated always as identity primary key,
  movimiento_id bigint,
  albaran_id text,
  error text not null,
  created_at timestamptz not null default now()
);

alter table public.inv14_lotes enable row level security;
alter table public.inv14_lote_consumos enable row level security;
alter table private.inv14_errores enable row level security;
revoke all on public.inv14_lotes, public.inv14_lote_consumos, private.inv14_errores from public, anon, authenticated;

-- ── Utilidades ──
create function private.inv14_fecha(p text) returns date
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' then return null; end if;
  return substr(p, 1, 10)::date;
exception when others then
  return null;
end $$;

create function private.inv14_numero(p text) returns numeric
language sql immutable set search_path = '' as $$
  select case when p ~ '^\s*[0-9]+(\.[0-9]+)?\s*$' then trim(p)::numeric else 0 end
$$;

create function private.inv14_ficha(l public.inv14_lotes) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', l.id, 'productoId', l.producto_id, 'lote', l.lote,
    'caducidad', to_char(l.caducidad, 'YYYY-MM-DD'), 'proveedorId', l.proveedor_id,
    'albaranId', l.albaran_id, 'albaranNumero', l.albaran_numero,
    'fechaRecepcion', to_char(l.fecha_recepcion, 'YYYY-MM-DD'), 'clave', l.clave_cliente,
    'recibido', l.cantidad_inicial, 'saldo', l.saldo, 'estimado', l.estimado, 'anulado', l.anulado,
    'bloqueado', l.bloqueado, 'bloqueoMotivo', l.bloqueo_motivo, 'bloqueadoEn', l.bloqueado_en)
$$;

-- ── Crear los lotes de un albarán confirmado (solo si su entrada de stock existe y no está anulada) ──
create function private.inv14_crear_lotes_albaran(p_albaran_id text, p_producto_id text default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  a public.albaranes_empresa%rowtype;
  l record;
  v_rev integer;
  v_op text;
  v_cant numeric;
  v_stock numeric;
  v_otros numeric;
  v_n integer := 0;
begin
  select * into a from public.albaranes_empresa where id = p_albaran_id;
  if not found or coalesce(a.datos->>'estado', '') <> 'confirmado' then return 0; end if;
  v_rev := case when coalesce(a.datos->>'revisionRecepcion', '') ~ '^[0-9]+$' then (a.datos->>'revisionRecepcion')::integer else 0 end;
  v_op := 'pm10-recepcion-albaran:' || a.id || case when v_rev > 0 then ':r' || v_rev else '' end;
  if not exists (select 1 from public.stock_operaciones o where o.operation_id = v_op and o.tipo = 'RECEPCION') then return 0; end if;
  if exists (select 1 from public.stock_operaciones o where o.tipo = 'REVERSO' and o.ref_operation_id = v_op) then return 0; end if;

  for l in
    select e.value as v, (e.ordinality - 1)::integer as idx
      from jsonb_array_elements(case when jsonb_typeof(a.datos->'lineas') = 'array' then a.datos->'lineas' else '[]'::jsonb end)
           with ordinality as e
  loop
    continue when coalesce(l.v->>'productoId', '') = '';
    continue when p_producto_id is not null and l.v->>'productoId' <> p_producto_id;
    v_cant := private.inv14_numero(l.v->>'unidadesEntradas');
    continue when v_cant <= 0;
    continue when coalesce(trim(l.v->>'lote'), '') = '' and private.inv14_fecha(l.v->>'caducidad') is null;
    continue when exists (select 1 from public.inv14_lotes x
      where x.empresa_id = a.empresa_id and x.albaran_id = a.id and x.revision = v_rev and x.linea_idx = l.idx);

    select s.almacen + s.piso into v_stock from public.stock_ubicacion s
     where s.empresa_id = a.empresa_id and s.local_id = a.local_id and s.producto_id = l.v->>'productoId' for update;
    select coalesce(sum(x.saldo), 0) into v_otros from public.inv14_lotes x
     where x.empresa_id = a.empresa_id and x.local_id = a.local_id and x.producto_id = l.v->>'productoId' and not x.anulado;

    insert into public.inv14_lotes (empresa_id, local_id, producto_id, lote, caducidad, proveedor_id, albaran_id, albaran_numero,
      fecha_recepcion, linea_idx, revision, recepcion_operation_id, clave_cliente, cantidad_inicial, saldo, estimado)
    values (a.empresa_id, a.local_id, l.v->>'productoId', coalesce(trim(l.v->>'lote'), ''), private.inv14_fecha(l.v->>'caducidad'),
      coalesce(a.proveedor_id, a.datos->>'proveedorId'), a.id, coalesce(a.datos->>'numero', ''), private.inv14_fecha(a.datos->>'fecha'),
      l.idx, v_rev, v_op, a.id || '-' || l.idx || '-' || coalesce(nullif(l.v->>'codigoProveedor', ''), l.v->>'descripcion', 'undefined'),
      v_cant, greatest(0, least(v_cant, coalesce(v_stock, 0) - v_otros)), false)
    on conflict on constraint inv14_lotes_linea_unica do nothing;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- ── Una salida resta de los lotes: primero el lote que dice la merma, después el que caduca antes ──
create function private.inv14_consumir(m public.movimientos_stock) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_restante numeric := abs(m.delta_total);
  v_pref text := coalesce(m.datos->>'loteId', '');
  v_tomar numeric;
  v_stock numeric;
  v_total numeric;
  l record;
begin
  if v_pref <> '' then
    for l in select x.id, x.saldo, x.bloqueado from public.inv14_lotes x
      where x.empresa_id = m.empresa_id and x.local_id = m.local_id and x.producto_id = m.producto_id
        and not x.anulado and x.saldo > 0 and (x.id::text = v_pref or x.clave_cliente = v_pref)
      order by x.created_at, x.id for update
    loop
      exit when v_restante <= 0;
      v_tomar := least(v_restante, l.saldo);
      update public.inv14_lotes set saldo = saldo - v_tomar, updated_at = now() where id = l.id;
      insert into public.inv14_lote_consumos (lote_id, movimiento_id, tipo, cantidad, bloqueado) values (l.id, m.id, m.tipo, v_tomar, l.bloqueado);
      v_restante := v_restante - v_tomar;
    end loop;
  end if;
  if v_restante > 0 then
    for l in select x.id, x.saldo, x.bloqueado from public.inv14_lotes x
      where x.empresa_id = m.empresa_id and x.local_id = m.local_id and x.producto_id = m.producto_id
        and not x.anulado and x.saldo > 0
      order by x.bloqueado, x.caducidad nulls last, x.fecha_recepcion nulls last, x.created_at, x.id for update
    loop
      exit when v_restante <= 0;
      v_tomar := least(v_restante, l.saldo);
      update public.inv14_lotes set saldo = saldo - v_tomar, updated_at = now() where id = l.id;
      insert into public.inv14_lote_consumos (lote_id, movimiento_id, tipo, cantidad, bloqueado) values (l.id, m.id, m.tipo, v_tomar, l.bloqueado);
      v_restante := v_restante - v_tomar;
    end loop;
  end if;
  -- Los lotes nunca suman más que el stock (por ejemplo, si un reparto anterior falló): lo de más sale igual.
  select s.almacen + s.piso into v_stock from public.stock_ubicacion s
   where s.empresa_id = m.empresa_id and s.local_id = m.local_id and s.producto_id = m.producto_id;
  if v_stock is not null then
    select coalesce(sum(x.saldo), 0) into v_total from public.inv14_lotes x
     where x.empresa_id = m.empresa_id and x.local_id = m.local_id and x.producto_id = m.producto_id and not x.anulado;
    v_restante := v_total - v_stock;
    if v_restante > 0 then
      for l in select x.id, x.saldo, x.bloqueado from public.inv14_lotes x
        where x.empresa_id = m.empresa_id and x.local_id = m.local_id and x.producto_id = m.producto_id
          and not x.anulado and x.saldo > 0
        order by x.bloqueado, x.caducidad nulls last, x.fecha_recepcion nulls last, x.created_at, x.id for update
      loop
        exit when v_restante <= 0;
        v_tomar := least(v_restante, l.saldo);
        update public.inv14_lotes set saldo = saldo - v_tomar, updated_at = now() where id = l.id;
        insert into public.inv14_lote_consumos (lote_id, movimiento_id, tipo, cantidad, bloqueado) values (l.id, m.id, 'AJUSTE_STOCK', v_tomar, l.bloqueado);
        v_restante := v_restante - v_tomar;
      end loop;
    end if;
  end if;
end $$;

-- ── Anular una salida devuelve a los lotes de los que salió (lo último primero) ──
create function private.inv14_devolver(m public.movimientos_stock) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_restante numeric := abs(m.delta_total);
  v_dar numeric;
  c record;
begin
  for c in select x.lote_id, x.tipo, sum(x.cantidad) as cantidad, max(x.id) as ultimo
             from public.inv14_lote_consumos x where x.movimiento_id = m.movimiento_original_id
            group by x.lote_id, x.tipo having sum(x.cantidad) > 0 order by max(x.id) desc
  loop
    exit when v_restante <= 0;
    v_dar := least(v_restante, c.cantidad);
    update public.inv14_lotes set saldo = saldo + v_dar, updated_at = now() where id = c.lote_id and not anulado;
    if found then
      insert into public.inv14_lote_consumos (lote_id, movimiento_id, tipo, cantidad, bloqueado) values (c.lote_id, m.id, c.tipo, -v_dar, false);
    end if;
    v_restante := v_restante - v_dar;
  end loop;
end $$;

-- ── Anular la entrada del albarán anula sus lotes de ese producto ──
create function private.inv14_anular_lotes_recepcion(m public.movimientos_stock, o public.movimientos_stock) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l record;
begin
  for l in select x.id, x.saldo, x.bloqueado from public.inv14_lotes x
    where x.empresa_id = o.empresa_id and x.local_id = o.local_id and x.producto_id = o.producto_id
      and x.recepcion_operation_id = o.operation_id and not x.anulado for update
  loop
    if l.saldo > 0 then
      insert into public.inv14_lote_consumos (lote_id, movimiento_id, tipo, cantidad, bloqueado)
      values (l.id, m.id, 'ANULACION_RECEPCION', l.saldo, l.bloqueado);
    end if;
    update public.inv14_lotes set saldo = 0, anulado = true, updated_at = now() where id = l.id;
  end loop;
end $$;

-- ── Disparadores: nunca paran el movimiento de stock ni el albarán ──
create function private.inv14_movimiento_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o public.movimientos_stock%rowtype;
begin
  begin
    if new.tipo = 'RECEPCION' then
      if coalesce(new.datos->>'documentoId', '') <> '' then
        perform private.inv14_crear_lotes_albaran(new.datos->>'documentoId', new.producto_id);
      end if;
    elsif new.tipo = 'REVERSO' and new.movimiento_original_id is not null then
      select * into o from public.movimientos_stock where id = new.movimiento_original_id;
      if o.tipo = 'RECEPCION' then
        perform private.inv14_anular_lotes_recepcion(new, o);
      elsif exists (select 1 from public.inv14_lote_consumos x where x.movimiento_id = o.id) then
        perform private.inv14_devolver(new);
      elsif new.delta_total < 0 then
        perform private.inv14_consumir(new);
      end if;
    elsif new.delta_total < 0 then
      perform private.inv14_consumir(new);
    end if;
  exception when others then
    insert into private.inv14_errores (movimiento_id, error) values (new.id, sqlstate || ': ' || sqlerrm);
  end;
  return null;
end $$;

create function private.inv14_albaran_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform private.inv14_crear_lotes_albaran(new.id, null);
  exception when others then
    insert into private.inv14_errores (albaran_id, error) values (new.id, sqlstate || ': ' || sqlerrm);
  end;
  return null;
end $$;

-- ── Lotes ya recibidos: la misma cuenta que hacía el programa, marcados «estimado» ──
create function private.inv14_cargar_existentes() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  a record;
  l record;
  p record;
  v_rev integer;
  v_op text;
  v_clave text;
  v_cant numeric;
  v_merma numeric;
  v_stock numeric;
  v_exceso numeric;
  v_quitar numeric;
  v_n integer := 0;
begin
  for a in select * from public.albaranes_empresa x where x.datos->>'estado' = 'confirmado' order by x.created_at, x.id loop
    v_rev := case when coalesce(a.datos->>'revisionRecepcion', '') ~ '^[0-9]+$' then (a.datos->>'revisionRecepcion')::integer else 0 end;
    v_op := 'pm10-recepcion-albaran:' || a.id || case when v_rev > 0 then ':r' || v_rev else '' end;
    continue when exists (select 1 from public.stock_operaciones o where o.tipo = 'REVERSO' and o.ref_operation_id = v_op);
    for l in
      select e.value as v, (e.ordinality - 1)::integer as idx
        from jsonb_array_elements(case when jsonb_typeof(a.datos->'lineas') = 'array' then a.datos->'lineas' else '[]'::jsonb end)
             with ordinality as e
    loop
      continue when coalesce(l.v->>'productoId', '') = '';
      v_cant := private.inv14_numero(l.v->>'unidadesEntradas');
      continue when v_cant <= 0;
      continue when coalesce(trim(l.v->>'lote'), '') = '' and private.inv14_fecha(l.v->>'caducidad') is null;
      v_clave := a.id || '-' || l.idx || '-' || coalesce(nullif(l.v->>'codigoProveedor', ''), l.v->>'descripcion', 'undefined');
      select coalesce(sum(abs(m.delta_total)), 0) into v_merma from public.movimientos_stock m
       where m.empresa_id = a.empresa_id and m.local_id = a.local_id and m.delta_total < 0 and m.datos->>'loteId' = v_clave;
      insert into public.inv14_lotes (empresa_id, local_id, producto_id, lote, caducidad, proveedor_id, albaran_id, albaran_numero,
        fecha_recepcion, linea_idx, revision, recepcion_operation_id, clave_cliente, cantidad_inicial, saldo, estimado)
      values (a.empresa_id, a.local_id, l.v->>'productoId', coalesce(trim(l.v->>'lote'), ''), private.inv14_fecha(l.v->>'caducidad'),
        coalesce(a.proveedor_id, a.datos->>'proveedorId'), a.id, coalesce(a.datos->>'numero', ''), private.inv14_fecha(a.datos->>'fecha'),
        l.idx, v_rev,
        case when exists (select 1 from public.stock_operaciones o where o.operation_id = v_op and o.tipo = 'RECEPCION') then v_op end,
        v_clave, v_cant, greatest(0, v_cant - v_merma), true)
      on conflict on constraint inv14_lotes_linea_unica do nothing;
      v_n := v_n + 1;
    end loop;
  end loop;

  -- Si los lotes suman más que el stock, lo de más sale de los que caducan antes.
  for p in select x.empresa_id, x.local_id, x.producto_id, sum(x.saldo) as total from public.inv14_lotes x
            where x.estimado and not x.anulado group by x.empresa_id, x.local_id, x.producto_id
  loop
    select s.almacen + s.piso into v_stock from public.stock_ubicacion s
     where s.empresa_id = p.empresa_id and s.local_id = p.local_id and s.producto_id = p.producto_id;
    v_exceso := greatest(0, p.total - coalesce(v_stock, 0));
    continue when v_exceso = 0;
    for l in select x.id, x.saldo from public.inv14_lotes x
      where x.empresa_id = p.empresa_id and x.local_id = p.local_id and x.producto_id = p.producto_id and x.estimado and not x.anulado
      order by x.caducidad nulls last, x.fecha_recepcion nulls last, x.created_at, x.id
    loop
      exit when v_exceso <= 0;
      v_quitar := least(v_exceso, l.saldo);
      update public.inv14_lotes set saldo = saldo - v_quitar where id = l.id;
      v_exceso := v_exceso - v_quitar;
    end loop;
  end loop;
  return v_n;
end $$;

-- ── Funciones para la pantalla ──
create function private.inv14_comprobar_local(p_empresa_id text, p_local_id text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(private.la_usuario_activo(), false)
     or not coalesce(private.la_tiene_local(p_empresa_id, p_local_id), false) then
    raise exception 'contexto_no_autorizado' using errcode = '42501';
  end if;
end $$;

-- Lotes del local con saldo o bloqueados (caducidades y aviso en caja).
create function public.inv14_lotes_local(p_empresa_id text, p_local_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.inv14_comprobar_local(p_empresa_id, p_local_id);
  return jsonb_build_object('ok', true, 'lotes', coalesce((
    select jsonb_agg(private.inv14_ficha(l) order by l.caducidad nulls last, l.producto_id, l.lote, l.created_at)
      from public.inv14_lotes l
     where l.empresa_id = p_empresa_id and l.local_id = p_local_id and not l.anulado and (l.saldo > 0 or l.bloqueado)), '[]'::jsonb));
end $$;

-- Buscar un lote por su código, por el número de albarán o por el producto: de dónde vino y en qué se usó.
create function public.inv14_buscar_lote(p_empresa_id text, p_local_id text, p_texto text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_texto text := trim(coalesce(p_texto, ''));
  v_patron text;
begin
  perform private.inv14_comprobar_local(p_empresa_id, p_local_id);
  if v_texto = '' then raise exception 'texto_requerido' using errcode = '22023'; end if;
  v_patron := '%' || replace(replace(replace(lower(v_texto), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return jsonb_build_object('ok', true, 'lotes', coalesce((
    select jsonb_agg(f.ficha order by f.orden_cad nulls last, f.orden_creado)
      from (
        select private.inv14_ficha(l) || jsonb_build_object(
                 'destinos', coalesce((select jsonb_agg(jsonb_build_object('tipo', d.tipo, 'cantidad', d.cantidad, 'veces', d.veces) order by d.cantidad desc)
                                         from (select c.tipo, sum(c.cantidad) as cantidad, count(*) filter (where c.cantidad > 0) as veces
                                                 from public.inv14_lote_consumos c where c.lote_id = l.id
                                                group by c.tipo having sum(c.cantidad) <> 0) d), '[]'::jsonb),
                 'movimientos', coalesce((select jsonb_agg(jsonb_build_object('fecha', mv.created_at, 'tipo', mv.tipo, 'motivo', mv.motivo,
                                            'cantidad', mv.cantidad, 'operationId', mv.operation_id, 'bloqueado', mv.bloqueado) order by mv.id desc)
                                         from (select c.id, m.created_at, m.tipo, c.tipo as motivo, c.cantidad, m.operation_id, c.bloqueado
                                                 from public.inv14_lote_consumos c join public.movimientos_stock m on m.id = c.movimiento_id
                                                where c.lote_id = l.id order by c.id desc limit 200) mv), '[]'::jsonb)
               ) as ficha,
               l.caducidad as orden_cad, l.created_at as orden_creado
          from public.inv14_lotes l
         where l.empresa_id = p_empresa_id and l.local_id = p_local_id
           and (lower(l.lote) like v_patron or lower(l.albaran_numero) like v_patron or l.producto_id = v_texto)
         order by l.caducidad nulls last, l.created_at
         limit 50
      ) f), '[]'::jsonb));
end $$;

-- Bloquear o desbloquear un lote (Propietario o Encargado del local; bloquear pide motivo).
create function public.inv14_bloquear_lote(p_empresa_id text, p_local_id text, p_lote_id uuid, p_bloquear boolean, p_motivo text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.inv14_lotes%rowtype;
  v_motivo text := trim(coalesce(p_motivo, ''));
begin
  perform private.inv14_comprobar_local(p_empresa_id, p_local_id);
  if not coalesce(private.pm07_puede_gestionar_stock(), false) then
    raise exception 'bloqueo_no_autorizado' using errcode = '42501';
  end if;
  select * into l from public.inv14_lotes x
   where x.id = p_lote_id and x.empresa_id = p_empresa_id and x.local_id = p_local_id for update;
  if not found then raise exception 'lote_no_encontrado' using errcode = 'P0002'; end if;
  if coalesce(p_bloquear, false) then
    if v_motivo = '' then raise exception 'motivo_requerido' using errcode = '22023'; end if;
    update public.inv14_lotes set bloqueado = true, bloqueo_motivo = left(v_motivo, 500), bloqueado_por = auth.uid(),
      bloqueado_en = now(), updated_at = now() where id = l.id returning * into l;
  else
    update public.inv14_lotes set bloqueado = false, bloqueo_motivo = null, bloqueado_por = null, bloqueado_en = null,
      updated_at = now() where id = l.id returning * into l;
  end if;
  return jsonb_build_object('ok', true, 'lote', private.inv14_ficha(l));
end $$;

-- ── Permisos ──
revoke all on function private.inv14_fecha(text), private.inv14_numero(text), private.inv14_ficha(public.inv14_lotes),
  private.inv14_crear_lotes_albaran(text, text), private.inv14_consumir(public.movimientos_stock),
  private.inv14_devolver(public.movimientos_stock),
  private.inv14_anular_lotes_recepcion(public.movimientos_stock, public.movimientos_stock),
  private.inv14_movimiento_trigger(), private.inv14_albaran_trigger(), private.inv14_cargar_existentes(),
  private.inv14_comprobar_local(text, text)
  from public, anon, authenticated;
revoke all on function public.inv14_lotes_local(text, text), public.inv14_buscar_lote(text, text, text),
  public.inv14_bloquear_lote(text, text, uuid, boolean, text) from public, anon;
grant execute on function public.inv14_lotes_local(text, text), public.inv14_buscar_lote(text, text, text),
  public.inv14_bloquear_lote(text, text, uuid, boolean, text) to authenticated;

-- ── Lotes ya recibidos y disparadores ──
select private.inv14_cargar_existentes();

create trigger inv14_lotes_movimiento after insert on public.movimientos_stock
  for each row execute function private.inv14_movimiento_trigger();
create trigger inv14_lotes_albaran after insert or update of datos on public.albaranes_empresa
  for each row execute function private.inv14_albaran_trigger();
