-- Deshacer AP-56 (cargo técnico «Cocina»):
-- supabase/migrations/20261231100000_ap56_cargo_cocina.sql
--
-- Devuelve las doce funciones a su texto exacto de antes, quita «Cocina» de los cargos del perfil y
-- borra la guarda private.coc_puede_operar_stock_cocina().
-- No se deshace si hay cuentas (perfiles o membresías) con el cargo «Cocina»: se quedarían sin poder
-- entrar. Antes, cámbiales el cargo en Personal.
--
-- Prueba: tests/rediseno/ap56-cargo-cocina-pglite-contract.mjs

do $ap56$
begin
  if to_regprocedure('private.coc_puede_operar_stock_cocina()') is null then
    raise exception 'AP56_DESHACER:no_instalada';
  end if;
  if exists (select 1 from public.perfiles where rol = 'Cocina')
     or exists (select 1 from public.membresias_usuario where rol = 'Cocina') then
    raise exception 'AP56_DESHACER:hay_cuentas_cocina';
  end if;
end $ap56$;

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

-- Cambiar las frases nuevas por las de antes (en orden inverso).
do $ap56$
declare
  r record;
  v_def text;
  v_nuevo int;
begin
  for r in select * from ap56_parches order by orden desc loop
    v_def := pg_get_functiondef(r.firma::regprocedure);
    v_nuevo := (length(v_def) - length(replace(v_def, r.nuevo, ''))) / length(r.nuevo);
    if v_nuevo <> r.veces then
      raise exception 'AP56_DESHACER:sin_coincidencia:% (orden %: % de %)', r.firma, r.orden, v_nuevo, r.veces;
    end if;
    execute replace(v_def, r.nuevo, r.viejo);
  end loop;
end $ap56$;

alter table public.perfiles drop constraint perfiles_rol_check;
alter table public.perfiles add constraint perfiles_rol_check
  check (rol = any (array['Propietario'::text, 'Encargado'::text, 'Básico'::text, 'Camarero/a'::text, 'Cajero/a'::text, 'Churrero/a'::text]));

drop function private.coc_puede_operar_stock_cocina();

drop table ap56_parches;
