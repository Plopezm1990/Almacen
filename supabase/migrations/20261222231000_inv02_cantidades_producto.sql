-- INV-02 e INV-12 (auditoría de Inventario, 22/12/2026): decimales y stock mínimo del producto.
--
-- Antes, «¿se cuenta con decimales?» y el mínimo solo se podían fijar al crear la fila de stock
-- (pm07_inicializar_stock_desde_productos_kv hace «on conflict do nothing»). Después, cambiarlos
-- en la ficha no llegaba al servidor: 0,250 kg de harina se rechazaba como «unidad_indivisible»
-- y el aviso de mínimo usaba la cifra antigua.
--
-- public.inv02_configurar_cantidades_producto(empresa, local, producto, fraccionable, minimo)
--   · Solo Propietario o Encargado con acceso al local (pm07_puede_gestionar_stock + la_tiene_local).
--   · Decimales activados: precisión 3 (o la que ya tuviera si era mayor que 0).
--   · Quitar decimales solo si el stock (local y por espacios) no tiene decimales.
--   · Mínimo opcional (null = se conserva); no puede ser negativo.
--   · Actualiza en una sola transacción stock_ubicacion, stock_espacio_saldo,
--     catalogo_tpv_productos y la ficha del producto en almacen_kv.
-- No cambia cantidades de stock, precios ni ningún otro campo.

do $$
begin
  if to_regclass('public.almacen_kv') is null or to_regclass('public.stock_ubicacion') is null
     or to_regclass('public.stock_espacio_saldo') is null or to_regclass('public.catalogo_tpv_productos') is null then
    raise exception 'INV02_PREFLIGHT:falta_tabla';
  end if;
  if to_regprocedure('private.pm07_puede_gestionar_stock()') is null
     or to_regprocedure('private.la_tiene_local(text,text)') is null then
    raise exception 'INV02_PREFLIGHT:faltan_funciones';
  end if;
  if to_regprocedure('public.inv02_configurar_cantidades_producto(text,text,text,boolean,numeric)') is not null then
    raise exception 'INV02_PREFLIGHT:ya_aplicada';
  end if;
end $$;

create function public.inv02_configurar_cantidades_producto(
  p_empresa_id text,
  p_local_id text,
  p_producto_id text,
  p_fraccionable boolean,
  p_minimo numeric default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa text := nullif(btrim(coalesce(p_empresa_id, '')), '');
  v_local text := nullif(btrim(coalesce(p_local_id, '')), '');
  v_producto text := nullif(btrim(coalesce(p_producto_id, '')), '');
  v_lista jsonb;
  v_pos integer;
  v_item jsonb;
  v_precision smallint;
  v_actual smallint;
begin
  if auth.uid() is null or v_empresa is null or v_local is null
     or not coalesce(private.pm07_puede_gestionar_stock(), false)
     or not coalesce(private.la_tiene_local(v_empresa, v_local), false) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if p_fraccionable is null then
    raise exception 'fraccionable_obligatorio' using errcode = '22023';
  end if;
  if p_minimo is not null and (p_minimo::text in ('NaN', 'Infinity', '-Infinity') or p_minimo < 0) then
    raise exception 'minimo_invalido' using errcode = '22023';
  end if;

  select k.value into v_lista
    from public.almacen_kv k
   where k.empresa_id = v_empresa and k.key = 'productos'
   for update;

  select (e.ord - 1)::integer, e.value into v_pos, v_item
    from jsonb_array_elements(case when jsonb_typeof(v_lista) = 'array' then v_lista else '[]'::jsonb end)
         with ordinality as e(value, ord)
   where e.value->>'id' = v_producto
     and coalesce(nullif(btrim(e.value->>'localId'), ''), v_local) = v_local
   limit 1;
  if v_pos is null or v_producto is null then
    raise exception 'producto_no_encontrado' using errcode = 'P0002';
  end if;

  select s.precision_cantidad into v_actual
    from public.stock_ubicacion s
   where s.empresa_id = v_empresa and s.local_id = v_local and s.producto_id = v_producto
   for update;

  if p_fraccionable then
    v_precision := case when coalesce(v_actual, 0) > 0 then v_actual else 3 end;
  else
    v_precision := 0;
    if exists (
         select 1 from public.stock_ubicacion s
          where s.empresa_id = v_empresa and s.local_id = v_local and s.producto_id = v_producto
            and (s.almacen <> trunc(s.almacen) or s.piso <> trunc(s.piso))
       ) or exists (
         select 1 from public.stock_espacio_saldo s
          where s.empresa_id = v_empresa and s.local_id = v_local and s.producto_id = v_producto
            and s.cantidad <> trunc(s.cantidad)
       ) then
      raise exception 'stock_con_decimales' using errcode = '22023',
        hint = 'Ajusta el stock a una cantidad entera antes de quitar los decimales.';
    end if;
  end if;

  update public.stock_ubicacion s
     set fraccionable = p_fraccionable,
         precision_cantidad = v_precision,
         minimo = coalesce(p_minimo, s.minimo),
         updated_at = now()
   where s.empresa_id = v_empresa and s.local_id = v_local and s.producto_id = v_producto;

  update public.stock_espacio_saldo s
     set fraccionable = p_fraccionable,
         precision_cantidad = v_precision,
         updated_at = now()
   where s.empresa_id = v_empresa and s.local_id = v_local and s.producto_id = v_producto;

  update public.catalogo_tpv_productos c
     set fraccionable = p_fraccionable,
         precision_cantidad = v_precision,
         version = c.version + 1,
         updated_at = now()
   where c.empresa_id = v_empresa and c.local_id = v_local and c.producto_id = v_producto
     and (c.fraccionable is distinct from p_fraccionable or c.precision_cantidad is distinct from v_precision);

  v_item := v_item || jsonb_build_object('fraccionable', p_fraccionable, 'precisionCantidad', v_precision)
            || case when p_minimo is null then '{}'::jsonb else jsonb_build_object('stockMinimo', p_minimo) end;
  update public.almacen_kv k
     set value = jsonb_set(k.value, array[v_pos::text], v_item, false)
   where k.empresa_id = v_empresa and k.key = 'productos';

  return jsonb_build_object(
    'ok', true,
    'producto_id', v_producto,
    'fraccionable', p_fraccionable,
    'precision_cantidad', v_precision,
    'minimo', coalesce(p_minimo, (select s.minimo from public.stock_ubicacion s
                                   where s.empresa_id = v_empresa and s.local_id = v_local and s.producto_id = v_producto))
  );
end;
$$;

revoke all on function public.inv02_configurar_cantidades_producto(text,text,text,boolean,numeric) from public, anon;
grant execute on function public.inv02_configurar_cantidades_producto(text,text,text,boolean,numeric) to authenticated;
