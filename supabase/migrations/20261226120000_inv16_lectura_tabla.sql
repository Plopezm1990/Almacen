-- INV-16, entrega 3 de la fase 4, paso 3a: interruptor por local para leer el catálogo de la tabla.
--
-- Se aplica encima de los pasos 1 y 2.
--   * public.inv16_catalogo_leer(empresa, local): la pantalla carga el catálogo por aquí, con el
--     mismo permiso que leer la lista. Con el interruptor apagado (lo normal) devuelve la lista tal
--     cual. Encendido para ese local, lo devuelve de catalogo_productos en el orden de la lista.
--   * El interruptor está en private.inv16_lectura_tabla (empresa, local). Solo se enciende o apaga
--     desde la base, con private.inv16_fijar_lectura_tabla, y solo se enciende si lista y tabla
--     coinciden en ese momento.
--   * Si después de encenderlo el espejo apunta una incidencia en la empresa, se vuelve a leer la
--     lista sin apagar nada y se dice por qué. Si la lista no existe, no se lee la tabla.
--
-- Los guardados no cambian: siguen escribiendo la lista, y el espejo del paso 1 pone la tabla igual.
-- Deshacer: apagar el interruptor, o supabase/production-migrations/inventario-fase4/R16C_deshacer_inv16_lectura_tabla.sql

begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

do $preflight$
begin
  if to_regclass('public.catalogo_productos') is null
     or to_regprocedure('public.inv16_catalogo_lectura_doble(text,text)') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'catalogo_productos' and column_name = 'orden') then
    raise exception 'INV16C_PREFLIGHT:falta_el_paso_2';
  end if;
  if to_regclass('private.inv16_lectura_tabla') is not null
     or to_regprocedure('public.inv16_catalogo_leer(text,text)') is not null
     or to_regprocedure('private.inv16_fijar_lectura_tabla(text,text,boolean)') is not null then
    raise exception 'INV16C_PREFLIGHT:ya_aplicada';
  end if;
end
$preflight$;

create table private.inv16_lectura_tabla (
  empresa_id text not null,
  local_id text not null,
  activo boolean not null default false,
  activado_en timestamptz,
  cambiado_en timestamptz not null default now(),
  primary key (empresa_id, local_id)
);
revoke all on table private.inv16_lectura_tabla from public, anon, authenticated;

create function private.inv16_fijar_lectura_tabla(p_empresa text, p_local text, p_activo boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_empresa text := nullif(btrim(p_empresa), '');
  v_local text := nullif(btrim(p_local), '');
  v_diferencias integer;
begin
  if v_empresa is null or v_local is null or p_activo is null then
    raise exception 'INV16C_LECTURA:faltan_datos';
  end if;
  if p_activo then
    if not exists (select 1 from public.almacen_kv k
                    where k.key = 'productos' and k.empresa_id = v_empresa and k.local_id is null
                      and jsonb_typeof(k.value) = 'array') then
      raise exception 'INV16C_LECTURA:sin_lista';
    end if;
    select count(*) into v_diferencias from private.inv16_catalogo_diferencias(v_empresa);
    if v_diferencias > 0 then
      raise exception 'INV16C_LECTURA:hay_diferencias:%', v_diferencias;
    end if;
  end if;

  insert into private.inv16_lectura_tabla as t (empresa_id, local_id, activo, activado_en, cambiado_en)
  values (v_empresa, v_local, p_activo, case when p_activo then clock_timestamp() end, now())
  on conflict (empresa_id, local_id) do update
     set activo = excluded.activo,
         activado_en = case when excluded.activo then excluded.activado_en else t.activado_en end,
         cambiado_en = excluded.cambiado_en;

  return jsonb_build_object('empresa_id', v_empresa, 'local_id', v_local, 'activo', p_activo);
end
$function$;
revoke all on function private.inv16_fijar_lectura_tabla(text, text, boolean) from public, anon, authenticated;

create function public.inv16_catalogo_leer(p_empresa_id text, p_local_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_empresa text := nullif(btrim(p_empresa_id), '');
  v_local text := nullif(btrim(p_local_id), '');
  v_activado timestamptz;
  v_motivo text := null;
  v_productos jsonb;
begin
  if auth.uid() is null then
    raise exception 'inv16_no_autorizado' using errcode = '42501';
  end if;
  if v_empresa is null or not private.plataforma_kv_permitido(v_empresa, null, 'productos', 'leer') then
    raise exception 'inv16_no_autorizado' using errcode = '42501';
  end if;

  if v_local is not null then
    select t.activado_en into v_activado
      from private.inv16_lectura_tabla t
     where t.empresa_id = v_empresa and t.local_id = v_local and t.activo;
  end if;

  if v_activado is not null then
    if not exists (select 1 from public.almacen_kv k
                    where k.key = 'productos' and k.empresa_id = v_empresa and k.local_id is null) then
      v_motivo := 'sin_lista';
    elsif exists (select 1 from private.inv16_espejo_incidencias i
                   where i.empresa_id = v_empresa and i.ocurrido_en >= v_activado) then
      v_motivo := 'incidencia_espejo';
    else
      select coalesce(jsonb_agg(c.datos order by c.orden, c.producto_id), '[]'::jsonb)
        into v_productos
        from public.catalogo_productos c
       where c.empresa_id = v_empresa;
      return jsonb_build_object('ok', true, 'fuente', 'tabla', 'productos', v_productos);
    end if;
  end if;

  select k.value into v_productos
    from public.almacen_kv k
   where k.key = 'productos' and k.empresa_id = v_empresa and k.local_id is null;
  return jsonb_build_object('ok', true, 'fuente', 'lista', 'motivo', v_motivo, 'productos', v_productos);
end
$function$;
revoke all on function public.inv16_catalogo_leer(text, text) from public, anon;
grant execute on function public.inv16_catalogo_leer(text, text) to authenticated;

select pg_notify('pgrst', 'reload schema');

commit;
