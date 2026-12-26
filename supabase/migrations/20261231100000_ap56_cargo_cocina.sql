-- AP-56 (auditoría de apariencia, entrega 2D): cargo técnico «Cocina».
--
-- Antes no había un cargo para quien trabaja en la cocina. El más parecido, «Churrero/a», está retirado.
-- Este cargo puede:
--   - ver las pantallas Inicio, Cocina, Producción, Recepción, Conteo, Mermas y Registro horario;
--   - ver, reimprimir y preparar comandas (empezar y marcar como preparada);
--   - registrar producción, recibir mercancía y registrar mermas (por encima del límite quedan pendientes);
--   - leer y guardar pedidos, conteos, albaranes, catálogo de proveedores y órdenes de producción;
--   - tener cuenta de empleado, doble factor y su contexto de trabajo (lo mismo que tenía Churrero/a).
-- No puede: caja, cobros, ventas, personal, recetas, aprobar mermas, anular producción ni ajustar stock.
-- No se configura desde «Permisos por cargo»: sus permisos son fijos. Si el Propietario le asigna un
-- cargo personalizado, las pantallas salen de ese cargo, como para los demás.
--
-- Cómo se aplica: NO se copian funciones enteras. Se lee la definición viva (pg_get_functiondef), se
-- cambian solo unas frases concretas y se comprueba cuántas veces aparecen. Si una función no es la
-- esperada, la migración se para antes de cambiar nada (AP56_SIN_COINCIDENCIA). Es idempotente.
-- Las doce funciones que toca eran idénticas en QA y en producción el 26/12/2026 (md5 del cuerpo).
--
-- Deshacer: supabase/production-migrations/cargo-cocina/RAP56_deshacer_ap56_cargo_cocina.sql
-- Prueba:   tests/rediseno/ap56-cargo-cocina-pglite-contract.mjs

drop table if exists pg_temp.ap56_parches;
create temp table ap56_parches (orden int primary key, firma text not null, viejo text not null, nuevo text not null, veces int not null);
insert into ap56_parches values
  -- Producción, mermas y recepción: Propietario, Encargado y Cocina.
  (10, 'public.inv01_registrar_produccion(text,text,text,jsonb,jsonb,jsonb)',
       'private.pm07_puede_gestionar_stock()', 'private.coc_puede_operar_stock_cocina()', 1),
  (11, 'public.inv28_registrar_merma(text,text,text,text,numeric,text,text,numeric,text)',
       'private.pm07_puede_gestionar_stock()', 'private.coc_puede_operar_stock_cocina()', 1),
  (12, 'public.registrar_entrada_stock(text,text,text,jsonb,jsonb)',
       'private.pm07_puede_gestionar_stock()', 'private.coc_puede_operar_stock_cocina()', 1),
  (13, 'public.registrar_entrada_stock_espacio(text,text,text,jsonb,text,jsonb)',
       'private.pm07_puede_gestionar_stock()', 'private.coc_puede_operar_stock_cocina()', 1),
  -- Comandas: ver, reimprimir y preparar. Fijo (Cocina no es un cargo configurable).
  (20, 'private.abc_cap_efectiva(text,text,text,text,text)',
       E'    when \'Camarero/a\' then v_cat.camarero\n    else false',
       E'    when \'Camarero/a\' then v_cat.camarero\n    when \'Cocina\' then v_cat.capacidad in (\'ABC_COMANDA_VER\',\'ABC_COMANDA_REIMPRIMIR\',\'ABC_PREPARACION_INICIAR\',\'ABC_PREPARACION_COMPLETAR\')\n    else false', 1),
  -- Datos del equipo (almacen_kv).
  (30, 'private.plataforma_kv_rol_puede(text,text)',
       E'    when p_key = any (array[\'historialRespaldos\'',
       E'    when p_key = any (array[\'pedidos\',\'conteos\',\'albaranes\',\'catalogoProv\',\'ordenesProduccion\'])\n         and p_rol = \'Cocina\' then true\n    when p_key = any (array[\'historialRespaldos\'', 1),
  -- Permisos por cargo personalizado (fichajes, conteo por espacios).
  (40, 'private.pm13_p05_rol_alcanza(text,text)',
       '''Churrero/a'', ''Básico'', ''Estándar''', '''Churrero/a'', ''Básico'', ''Estándar'', ''Cocina''', 1),
  -- Doble factor.
  (50, 'public.mfa_politica_guardar(text,boolean)',
       '''Camarero/a'', ''Churrero/a'') then', '''Camarero/a'', ''Churrero/a'', ''Cocina'') then', 1),
  -- Contexto de trabajo: igual que Churrero/a (contexto obligatorio, proveedores y fichas de producción).
  (60, 'public.obtener_contexto_operativo(text)',
       'v_rol in (''Encargado'', ''Cajero/a'', ''Churrero/a'')', 'v_rol in (''Encargado'', ''Cajero/a'', ''Churrero/a'', ''Cocina'')', 2),
  (61, 'public.obtener_contexto_operativo(text)',
       'if v_rol in (''Cajero/a'', ''Churrero/a'') then', 'if v_rol in (''Cajero/a'', ''Churrero/a'', ''Cocina'') then', 1),
  (62, 'public.obtener_contexto_operativo(text)',
       'if v_rol = ''Churrero/a'' then', 'if v_rol in (''Churrero/a'', ''Cocina'') then', 1),
  -- Cuentas de empleado: estado y alta.
  (70, 'public.pm11_estado_cuentas_empleados(text,text,text[])',
       '''Cajero/a'',''Churrero/a'') then', '''Cajero/a'',''Churrero/a'',''Cocina'') then', 1),
  (71, 'public.pm11_finalizar_creacion_cuenta_empleado(uuid,uuid,text,text,text,text,text)',
       '''Cajero/a'', ''Churrero/a'') then', '''Cajero/a'', ''Churrero/a'', ''Cocina'') then', 1),
  -- Pantallas: Cocina sin cargo personalizado ve siempre las mismas siete.
  (80, 'public.pm13_listar_pantallas_efectivas(text,text,text)',
       E'  if v_member.rol not in (\'Encargado\', \'Cajero/a\', \'Camarero/a\') then',
       E'  if v_member.rol = \'Cocina\' then\n'
       || E'    -- AP-56: el cargo técnico «Cocina» ve siempre las mismas pantallas.\n'
       || E'    select coalesce(jsonb_agg(jsonb_build_object(\n'
       || E'      \'capacidad_consulta\', c.capacidad_consulta,\n'
       || E'      \'permitida\', c.capacidad_consulta = any (array[\'ABC_PANTALLA_DASHBOARD_CONSULTAR\', \'ABC_PANTALLA_COCINA_CONSULTAR\',\n'
       || E'        \'ABC_PANTALLA_PRODUCCION_CONSULTAR\', \'ABC_PANTALLA_RECEPCION_CONSULTAR\', \'ABC_PANTALLA_CONTEO_CONSULTAR\',\n'
       || E'        \'ABC_PANTALLA_MERMAS_CONSULTAR\', \'ABC_PANTALLA_FICHAJE_CONSULTAR\'])\n'
       || E'    ) order by c.capacidad_consulta), \'[]\'::jsonb)\n'
       || E'      into v_pantallas from private.pm13_p04_catalogo_consulta() c;\n'
       || E'    return jsonb_build_object(\'ok\', true, \'permitido\', true, \'fuente\', \'rol_tecnico_cocina\', \'pantallas\', v_pantallas);\n'
       || E'  end if;\n'
       || E'  if v_member.rol not in (\'Encargado\', \'Cajero/a\', \'Camarero/a\') then', 1);

-- 1. Comprobación previa: todo debe estar como se espera ANTES de cambiar nada.
do $ap56$
declare
  r record;
  v_def text;
  v_viejo int;
  v_nuevo int;
  v_check text;
begin
  for r in select * from ap56_parches order by orden loop
    if to_regprocedure(r.firma) is null then
      raise exception 'AP56_FUNCION_NO_ENCONTRADA:%', r.firma;
    end if;
    v_def := pg_get_functiondef(r.firma::regprocedure);
    v_nuevo := (length(v_def) - length(replace(v_def, r.nuevo, ''))) / length(r.nuevo);
    if v_nuevo > 0 then
      if v_nuevo <> r.veces then raise exception 'AP56_ESTADO_MIXTO:% (orden %)', r.firma, r.orden; end if;
      continue;
    end if;
    v_viejo := (length(v_def) - length(replace(v_def, r.viejo, ''))) / length(r.viejo);
    if v_viejo <> r.veces then
      raise exception 'AP56_SIN_COINCIDENCIA:% (orden %: % de %)', r.firma, r.orden, v_viejo, r.veces;
    end if;
  end loop;

  select pg_get_constraintdef(c.oid) into v_check
    from pg_constraint c
   where c.conrelid = 'public.perfiles'::regclass and c.conname = 'perfiles_rol_check';
  if v_check is null or v_check !~ 'Churrero/a' or v_check ~ 'Pinche' then
    raise exception 'AP56_CHECK_PERFILES_INESPERADO:%', coalesce(v_check, 'sin restricción');
  end if;
end $ap56$;

-- 2. Guarda de stock de cocina: la de siempre (Propietario y Encargado) más el cargo «Cocina».
create or replace function private.coc_puede_operar_stock_cocina()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.pm07_puede_gestionar_stock(), false)
      or (coalesce(private.la_usuario_activo(), false)
          and not coalesce(private.plataforma_debe_cambiar_password(auth.uid()), false)
          and coalesce(private.la_rol(), '') = 'Cocina');
$$;
revoke all on function private.coc_puede_operar_stock_cocina() from public, anon, authenticated;
comment on function private.coc_puede_operar_stock_cocina() is
  'AP-56: registrar producción, recibir mercancía y registrar mermas. Propietario, Encargado y el cargo técnico Cocina. '
  'Anular producción, aprobar mermas y ajustar stock siguen con private.pm07_puede_gestionar_stock().';

-- 3. Cambiar solo las frases previstas.
do $ap56$
declare
  r record;
  v_def text;
begin
  for r in select * from ap56_parches order by orden loop
    v_def := pg_get_functiondef(r.firma::regprocedure);
    if position(r.nuevo in v_def) > 0 then
      continue;
    end if;
    execute replace(v_def, r.viejo, r.nuevo);
  end loop;
end $ap56$;

-- 4. El perfil acepta el cargo «Cocina».
alter table public.perfiles drop constraint perfiles_rol_check;
alter table public.perfiles add constraint perfiles_rol_check
  check (rol = any (array['Propietario'::text, 'Encargado'::text, 'Básico'::text, 'Camarero/a'::text, 'Cajero/a'::text, 'Churrero/a'::text, 'Cocina'::text]));

drop table ap56_parches;
