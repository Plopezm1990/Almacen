-- F5 C04 QA: endurecimiento final de lectura, validación y recuperación.
-- Solo QA en este PR. No debe promoverse a producción sin revisar el mapa
-- de migraciones y la política de permisos de caja.

begin;
set local lock_timeout = '10s';
set local statement_timeout = '30s';

do $preflight$
begin
  if to_regprocedure('private.abc_tiene_capacidad(text,text,text)') is null
     or to_regprocedure('private.la_tiene_local(text,text)') is null
     or to_regprocedure('private.abc_rol_pantalla_catalogo()') is null
     or to_regprocedure('public.abc_confirmar_cierre_provisional_v2(text,text,text,uuid,uuid,text,numeric,date,text,jsonb)') is null
     or to_regclass('public.abc_cargo_pantallas') is null
     or to_regclass('public.abc_cargo_asignaciones') is null then
    raise exception 'ABC_F5_C04_FINAL_HARDENING_PREFLIGHT_FALLO';
  end if;
end $preflight$;

-- La consulta directa del libro económico exige permiso de caja. Se conserva
-- la compatibilidad con los roles técnicos, pero también se respeta la
-- pantalla de caja de los cargos personalizados y sus overrides por local.
create or replace function private.abc_puede_leer_caja(
  p_empresa_id text,
  p_local_id text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_member public.membresias_usuario%rowtype;
  v_profile public.perfiles%rowtype;
  v_pantalla boolean := false;
begin
  if auth.uid() is null
     or nullif(btrim(coalesce(p_empresa_id, '')), '') is null
     or nullif(btrim(coalesce(p_local_id, '')), '') is null
     or not private.la_tiene_local(p_empresa_id, p_local_id) then
    return false;
  end if;

  select * into v_member
    from public.membresias_usuario m
   where m.user_id = auth.uid()
     and m.empresa_id = p_empresa_id
     and m.activo = true
     and ((m.todos_locales = false and m.local_id = p_local_id)
       or (m.todos_locales = true and m.local_id is null))
   order by case when m.todos_locales = false then 0 else 1 end, m.id desc
   limit 1;
  if not found then return false; end if;
  if v_member.rol = 'Propietario' then return true; end if;

  select * into v_profile
    from public.perfiles p
   where p.user_id = auth.uid() and p.activo = true
   order by p.updated_at desc
   limit 1;

  -- Un cargo personalizado recibe lectura económica solo si el propietario
  -- le ha concedido explícitamente la pantalla de caja.
  if v_profile.empleado_id is not null and exists (
    select 1
      from public.abc_cargo_asignaciones a
      join public.abc_cargos c on c.id = a.cargo_id
      join public.abc_cargo_pantallas cp
        on cp.empresa_id = c.empresa_id and cp.cargo_id = c.id
       and cp.capacidad_consulta = 'ABC_PANTALLA_CAJA_CONSULTAR'
     where a.empresa_id = p_empresa_id
       and a.local_id = p_local_id
       and a.empleado_id = v_profile.empleado_id
       and a.activo = true
       and c.activo = true
  ) then
    return true;
  end if;

  -- Para roles técnicos se respeta la decisión local, luego la de empresa,
  -- y finalmente la plantilla segura de pantallas.
  select coalesce(
           lo.permitido,
           em.permitido,
           case v_member.rol
             when 'Encargado' then catalogo.encargado
             when 'Cajero/a' then catalogo.cajero
             when 'Camarero/a' then catalogo.camarero
             else false
           end
         )
    into v_pantalla
    from private.abc_rol_pantalla_catalogo() catalogo
    left join public.abc_pantallas_rol lo
      on lo.empresa_id = p_empresa_id
     and lo.local_id = p_local_id
     and lo.rol = v_member.rol
     and lo.capacidad = catalogo.capacidad
    left join public.abc_pantallas_rol em
      on em.empresa_id = p_empresa_id
     and em.local_id is null
     and em.rol = v_member.rol
     and em.capacidad = catalogo.capacidad
   where catalogo.capacidad = 'ABC_PANTALLA_CAJA_CONSULTAR';

  return coalesce(v_pantalla, false);
end
$function$;

revoke all on function private.abc_puede_leer_caja(text,text)
  from public, anon, authenticated, service_role;

drop policy if exists pm08_caja_select on public.caja_operaciones;
create policy pm08_caja_select on public.caja_operaciones
  for select to authenticated
  using (private.abc_puede_leer_caja(empresa_id, local_id));

drop policy if exists pm08_arqueos_select on public.arqueos_caja;
create policy pm08_arqueos_select on public.arqueos_caja
  for select to authenticated
  using (private.abc_puede_leer_caja(empresa_id, local_id));

drop policy if exists pm08_arqueos_anulaciones_select on public.arqueos_caja_anulaciones;
create policy pm08_arqueos_anulaciones_select on public.arqueos_caja_anulaciones
  for select to authenticated
  using (private.abc_puede_leer_caja(empresa_id, local_id));

drop policy if exists abc_caja_cierre_select on public.caja_cierres;
create policy abc_caja_cierre_select on public.caja_cierres
  for select to authenticated
  using (private.abc_puede_leer_caja(empresa_id, local_id));

drop policy if exists abc_caja_conteo_select on public.caja_conteos;
create policy abc_caja_conteo_select on public.caja_conteos
  for select to authenticated
  using (private.abc_puede_leer_caja(empresa_id, local_id));

-- El cliente legacy conserva su firma, pero delega en el contrato v2. Así no
-- puede insertar NaN/Infinity, negativos ni importes con más de dos decimales,
-- y guarda el mismo formato versionado de recuperación que denominaciones.
create or replace function public.abc_confirmar_cierre_provisional(
  p_operation_id text,
  p_empresa_id text,
  p_local_id text,
  p_session_id uuid,
  p_terminal_id uuid,
  p_currency_code text,
  p_counted_amount numeric,
  p_operating_day date
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $function$
begin
  return public.abc_confirmar_cierre_provisional_v2(
    p_operation_id,
    p_empresa_id,
    p_local_id,
    p_session_id,
    p_terminal_id,
    p_currency_code,
    p_counted_amount,
    p_operating_day,
    'manual',
    '{}'::jsonb
  );
end
$function$;

-- La recuperación debe devolver el día de la sesión, no obligar al cliente a
-- inferirlo desde la fecha actualmente seleccionada en pantalla.
create or replace function public.abc_obtener_conteo_cierre(
  p_empresa_id text,
  p_local_id text,
  p_cierre_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_cierre public.caja_cierres%rowtype;
  v_conteo public.caja_conteos%rowtype;
begin
  if auth.uid() is null
     or not private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_CAJA_OPERAR') then
    raise exception 'abc_caja_no_autorizado';
  end if;
  if p_cierre_id is null then
    raise exception 'conteo_cierre_parametros_requeridos';
  end if;
  select * into v_cierre
    from public.caja_cierres c
   where c.id = p_cierre_id
     and c.empresa_id = p_empresa_id
     and c.local_id = p_local_id;
  if not found then raise exception 'cierre_no_encontrado'; end if;
  select * into v_conteo
    from public.caja_conteos cc
   where cc.cierre_id = v_cierre.id
     and cc.currency_code = coalesce(nullif(upper(btrim(v_cierre.expected_snapshot->>'currency_code')), ''), 'EUR')
   order by cc.numero desc, cc.created_at desc
   limit 1;
  if not found then
    return jsonb_build_object(
      'ok', true,
      'cierre_id', v_cierre.id,
      'session_id', v_cierre.session_id,
      'operating_day', v_cierre.expected_snapshot->>'operating_day',
      'conteo', null
    );
  end if;
  return jsonb_build_object(
    'ok', true,
    'cierre_id', v_cierre.id,
    'session_id', v_cierre.session_id,
    'operating_day', coalesce(v_cierre.expected_snapshot->>'operating_day', v_cierre.created_at::date::text),
    'currency_code', v_conteo.currency_code,
    'conteo', jsonb_build_object(
      'conteo_id', v_conteo.id,
      'conteo_numero', v_conteo.numero,
      'counted_amount', v_conteo.counted_amount,
      'denominaciones', v_conteo.denominaciones,
      'operating_day', coalesce(v_cierre.expected_snapshot->>'operating_day', v_cierre.created_at::date::text),
      'actor_user_id', v_conteo.actor_user_id,
      'created_at', v_conteo.created_at
    )
  );
end
$function$;

revoke all on function public.abc_confirmar_cierre_provisional(
  text,text,text,uuid,uuid,text,numeric,date
) from public, anon, authenticated, service_role;
grant execute on function public.abc_confirmar_cierre_provisional(
  text,text,text,uuid,uuid,text,numeric,date
) to authenticated;

revoke all on function public.abc_obtener_conteo_cierre(text,text,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.abc_obtener_conteo_cierre(text,text,uuid)
  to authenticated;

comment on function private.abc_puede_leer_caja(text,text)
  is 'F5 C04 QA: lectura económica limitada a propietario, pantalla de caja técnica o cargo personalizado autorizado.';
comment on function public.abc_confirmar_cierre_provisional(text,text,text,uuid,uuid,text,numeric,date)
  is 'F5 C04 QA: compatibilidad legacy delegada al contrato v2 con validación estricta y desglose versionado.';

commit;
