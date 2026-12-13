-- DESHACER B3 y B4 en QA: devuelve las funciones y nombres de QA anteriores (2026-12-12).
begin;
set local check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.abc_c07d_estado_cuenta(p_empresa_id text, p_local_id text, p_cuenta_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_entidad uuid; v_documentos jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_COBRO_INICIAR') THEN RAISE EXCEPTION 'abc_documento_no_autorizado'; END IF;
  IF p_empresa_id IS NULL OR p_local_id IS NULL OR p_cuenta_id IS NULL THEN RAISE EXCEPTION 'c07d_estado_parametros_invalidos'; END IF;
  v_entidad := private.abc_c05_entidad_para_local(p_empresa_id,p_local_id);
  SELECT coalesce(jsonb_agg(jsonb_build_object('venta_fiscal_id',vf.id,'documento_id',d.id,'tipo_documento',d.tipo_documento,'codigo_serie',d.codigo_serie,'numero',d.numero,'estado',d.estado,'registro_id',r.id,'secuencia',r.secuencia,'hash_sha256',r.hash_sha256,'cola_id',q.id,'cola_estado',q.estado,'created_at',d.created_at,'qa_only',true,'aeat_transport','DISABLED') ORDER BY d.created_at),'[]'::jsonb) INTO v_documentos
    FROM public.abc_c05_documentos_emitidos d JOIN public.ventas_fiscales vf ON vf.empresa_id=d.empresa_id AND vf.local_id=d.local_id AND vf.id::text=d.documento_origen_id
    LEFT JOIN public.abc_c07d_registros_fiscales r ON r.empresa_id=d.empresa_id AND r.entidad_fiscal_id=d.entidad_fiscal_id AND r.documento_id=d.id
    LEFT JOIN public.abc_c07d_cola_fiscal q ON q.empresa_id=r.empresa_id AND q.entidad_fiscal_id=r.entidad_fiscal_id AND q.registro_id=r.id
   WHERE d.empresa_id=p_empresa_id AND d.local_id=p_local_id AND d.entidad_fiscal_id=v_entidad AND vf.cuenta_id=p_cuenta_id;
  RETURN jsonb_build_object('ok',true,'cuenta_id',p_cuenta_id,'entidad_fiscal_id',v_entidad,'documentos',v_documentos,'qa_only',true,'aeat_transport','DISABLED');
END $function$;
revoke all on function public.abc_c07d_estado_cuenta(text,text,uuid) from public, anon, authenticated, service_role;
grant execute on function public.abc_c07d_estado_cuenta(text,text,uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.abc_catalogo_guardar_productos(p_operation_id text, p_empresa_id text, p_local_id text, p_currency_code text, p_productos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_currency text:=upper(btrim(coalesce(p_currency_code,'')));
  v_n integer;
  v_ef_count integer;
  v_ef uuid;
  v_request jsonb;
  v_cmd jsonb;
  v_result jsonb;
  v_item jsonb;
  v_out jsonb:='[]'::jsonb;
  v_seen text[]:=array[]::text[];
  v_id text;
  v_loc text;
  v_emp text;
  v_nombre text;
  v_unidad text;
  v_tipo text;
  v_activo boolean;
  v_vendible boolean;
  v_requiere_preparacion boolean;
  v_frac boolean;
  v_prec integer;
  v_precio numeric;
  v_iva numeric;
  v_base numeric(24,8);
  v_stock numeric;
  v_piso numeric;
  v_minimo numeric;
  v_row public.catalogo_tpv_productos%rowtype;
  v_found boolean;
  v_rc integer;
  v_snapshot jsonb;
  v_estado text;
  v_motivo text;
  v_version bigint;
  c_creados integer:=0;
  c_actualizados integer:=0;
  c_sin_cambios integer:=0;
  c_desactivados integer:=0;
  c_omitidos integer:=0;
  c_stock integer:=0;
  v_espejo jsonb:='{}'::jsonb;
  v_patch jsonb;
  v_kv jsonb;
  v_kv_nuevo jsonb;
  v_lista text;
begin
  if auth.uid() is null
     or not private.abc_catalogo_puede_gestionar(p_empresa_id,p_local_id) then
    raise exception 'abc_catalogo_no_autorizado';
  end if;
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'moneda_catalogo_invalida'; end if;
  if p_productos is null or jsonb_typeof(p_productos)<>'array' then
    raise exception 'catalogo_productos_formato_invalido';
  end if;
  v_n:=jsonb_array_length(p_productos);
  if v_n=0 then raise exception 'catalogo_productos_vacio'; end if;
  if v_n>200 then raise exception 'catalogo_productos_demasiados'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_productos) e where jsonb_typeof(e)<>'object'
  ) then
    raise exception 'catalogo_producto_formato_invalido';
  end if;

  -- Contexto fiscal ya vinculado al local: exactamente uno activo con la moneda activa.
  select count(*), min(efl.entidad_fiscal_id::text)::uuid
    into v_ef_count, v_ef
    from public.entidad_fiscal_locales efl
    join public.entidades_fiscales ef
      on ef.empresa_id=efl.empresa_id and ef.id=efl.entidad_fiscal_id and ef.activa=true
    join public.entidad_fiscal_local_monedas elm
      on elm.empresa_id=efl.empresa_id and elm.local_id=efl.local_id
     and elm.entidad_fiscal_id=efl.entidad_fiscal_id
     and elm.currency_code=v_currency and elm.activa=true
   where efl.empresa_id=p_empresa_id
     and efl.local_id=p_local_id
     and efl.activa=true;
  if v_ef_count=0 then raise exception 'catalogo_contexto_fiscal_ausente'; end if;
  if v_ef_count>1 then raise exception 'catalogo_contexto_fiscal_ambiguo'; end if;

  v_request:=jsonb_build_object('currency_code',v_currency,'productos',p_productos);
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_CATALOGO_GUARDAR_PRODUCTOS',v_request,null
  );
  if (v_cmd->>'replayed')::boolean then
    return coalesce(v_cmd->'resultado',v_cmd);
  end if;

  -- Orden estable por id para que dos sincronizaciones simultaneas no se bloqueen entre si.
  for v_item in
    select e from jsonb_array_elements(p_productos) e order by e->>'id'
  loop
    v_estado:=null; v_motivo:=null; v_version:=null;
    v_id:=nullif(btrim(coalesce(v_item->>'id','')),'');
    v_loc:=nullif(btrim(coalesce(v_item->>'localId','')),'');
    v_emp:=nullif(btrim(coalesce(v_item->>'empresaId','')),'');

    if v_id is null or length(v_id)>200 then
      v_estado:='OMITIDO'; v_motivo:='id_invalido';
    elsif v_id=any(v_seen) then
      v_estado:='OMITIDO'; v_motivo:='id_duplicado';
    elsif v_emp is not null and v_emp<>p_empresa_id then
      v_estado:='OMITIDO'; v_motivo:='empresa_distinta';
    elsif v_loc is null then
      v_estado:='OMITIDO'; v_motivo:='sin_local';
    elsif v_loc<>p_local_id then
      v_estado:='OMITIDO'; v_motivo:='local_distinto';
    end if;
    if v_id is not null and not (v_id=any(v_seen)) then v_seen:=array_append(v_seen,v_id); end if;

    if v_estado is null then
      v_nombre:=nullif(btrim(coalesce(v_item->>'nombre','')),'');
      v_unidad:=coalesce(nullif(btrim(coalesce(v_item->>'unidad','')),''),'ud');
      v_tipo:=lower(btrim(coalesce(v_item->>'tipo','')));
      v_activo:=lower(btrim(coalesce(v_item->>'activo','true'))) not in ('false','f','0');
      v_frac:=lower(btrim(coalesce(v_item->>'fraccionable','false'))) in ('true','t','1');
      v_prec:=case
        when v_frac then least(6,greatest(0,coalesce(round(private.abc_catalogo_numero(v_item->>'precisionCantidad'))::integer,0)))
        else 0 end;
      v_vendible:=false;
      if v_activo then
        v_precio:=case
          when btrim(coalesce(v_item->>'precioVenta','')) = '' then 0
          else private.abc_catalogo_numero(v_item->>'precioVenta') end;
        v_iva:=round(private.abc_catalogo_numero(v_item->>'ivaVenta'),4);
        v_vendible:=(v_tipo='elaborado' or coalesce(v_precio,0)>0);
        v_requiere_preparacion:=lower(btrim(coalesce(
          nullif(v_item->>'requierePreparacion',''),
          nullif(v_item->>'requiere_preparacion',''),
          'true'
        ))) not in ('false','f','0');
        if v_precio is null then
          v_estado:='OMITIDO'; v_motivo:='precio_invalido';
        elsif v_vendible and (v_iva is null or v_iva>100) then
          v_estado:='OMITIDO'; v_motivo:='iva_invalido';
        end if;
      end if;
    end if;

    if v_estado is null then
      select * into v_row
        from public.catalogo_tpv_productos c
       where c.empresa_id=p_empresa_id and c.local_id=p_local_id
         and c.producto_id=v_id and c.currency_code=v_currency
       for update;
      v_found:=found;

      if not v_activo or not v_vendible then
        if v_found and v_row.activo then
          update public.catalogo_tpv_productos
             set activo=false, version=version+1, updated_at=now()
           where empresa_id=p_empresa_id and local_id=p_local_id
             and producto_id=v_id and currency_code=v_currency
          returning version into v_version;
          v_estado:='DESACTIVADO'; c_desactivados:=c_desactivados+1;
        elsif v_found then
          v_estado:='SIN_CAMBIOS'; v_version:=v_row.version; c_sin_cambios:=c_sin_cambios+1;
        else
          v_estado:='OMITIDO';
          v_motivo:=case when not v_activo then 'inactivo' else 'no_vendible' end;
        end if;
      elsif v_nombre is null then
        v_estado:='OMITIDO'; v_motivo:='nombre_requerido';
      else
        v_base:=round(v_precio/(1+v_iva/100),8);
        v_snapshot:=jsonb_build_object(
          'origen','ABC_P3_GUARDAR_PRODUCTOS',
          'operation_id',p_operation_id,
          'codigo',nullif(btrim(coalesce(v_item->>'codigo','')),''),
          'categoria',nullif(btrim(coalesce(v_item->>'categoria','')),''),
          'requiere_preparacion',v_requiere_preparacion
        );
        if not v_found then
          insert into public.catalogo_tpv_productos(
            empresa_id,local_id,producto_id,currency_code,entidad_fiscal_id,
            nombre,unidad,fraccionable,precision_cantidad,
            precio_unitario,precio_con_impuesto,impuesto_pct,requiere_preparacion,activo,version,snapshot_origen
          ) values (
            p_empresa_id,p_local_id,v_id,v_currency,v_ef,
            v_nombre,v_unidad,v_frac,v_prec,
            v_base,round(v_precio,8),v_iva,v_requiere_preparacion,true,1,v_snapshot
          );
          v_estado:='CREADO'; v_version:=1; c_creados:=c_creados+1;
        elsif v_row.nombre is distinct from v_nombre
           or v_row.unidad is distinct from v_unidad
           or v_row.fraccionable is distinct from v_frac
           or v_row.precision_cantidad::integer is distinct from v_prec
           or v_row.precio_con_impuesto is distinct from round(v_precio,8)
           or v_row.precio_unitario is distinct from v_base
           or v_row.impuesto_pct is distinct from v_iva
           or v_row.requiere_preparacion is distinct from v_requiere_preparacion
           or v_row.activo is distinct from true then
          update public.catalogo_tpv_productos
             set nombre=v_nombre, unidad=v_unidad, fraccionable=v_frac,
                 precision_cantidad=v_prec, precio_unitario=v_base,
                 precio_con_impuesto=round(v_precio,8), impuesto_pct=v_iva,
                 requiere_preparacion=v_requiere_preparacion,
                 activo=true, version=version+1, snapshot_origen=v_snapshot,
                 updated_at=now()
           where empresa_id=p_empresa_id and local_id=p_local_id
             and producto_id=v_id and currency_code=v_currency
          returning version into v_version;
          v_estado:='ACTUALIZADO'; c_actualizados:=c_actualizados+1;
        else
          v_estado:='SIN_CAMBIOS'; v_version:=v_row.version; c_sin_cambios:=c_sin_cambios+1;
        end if;

        -- Stock inicial solo si no existe fila: el stock vivo es del motor PM07.
        v_stock:=coalesce(private.abc_catalogo_numero(v_item->>'stock'),0);
        v_piso:=least(v_stock,coalesce(private.abc_catalogo_numero(v_item->>'stockPisoVenta'),0));
        v_minimo:=coalesce(private.abc_catalogo_numero(v_item->>'stockMinimo'),0);
        insert into public.stock_ubicacion(
          empresa_id,local_id,producto_id,almacen,piso,minimo,
          fraccionable,precision_cantidad,local_operable,unidad
        ) values (
          p_empresa_id,p_local_id,v_id,v_stock-v_piso,v_piso,v_minimo,
          v_frac,v_prec,true,v_unidad
        ) on conflict (empresa_id,local_id,producto_id) do nothing;
        get diagnostics v_rc = row_count;
        if v_rc>0 then c_stock:=c_stock+1; end if;
      end if;
    end if;

    -- Espejo (P3b): lo que el servidor acepta de cada producto recibido se refleja, solo en los
    -- campos de venta, en la copia de la lista heredada (bloque posterior al bucle).
    if v_estado is not null and v_estado<>'OMITIDO' then
      if v_activo then
        v_patch:=jsonb_strip_nulls(jsonb_build_object(
          'nombre',v_nombre,'unidad',v_unidad,'fraccionable',v_frac,
          'precioVenta',trim_scale(round(v_precio,8)),'ivaVenta',trim_scale(v_iva),
          'requierePreparacion',v_requiere_preparacion
        ));
        if v_frac then
          v_patch:=v_patch||jsonb_build_object('precisionCantidad',v_prec);
        end if;
        if v_item ? 'activo' then v_patch:=v_patch||jsonb_build_object('activo',true); end if;
      else
        v_patch:=jsonb_build_object('activo',false);
      end if;
      v_espejo:=v_espejo||jsonb_build_object(v_id,v_patch);
    end if;

    if v_estado='OMITIDO' then c_omitidos:=c_omitidos+1; end if;
    v_out:=v_out||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'id',v_id,'resultado',v_estado,'motivo',v_motivo,'version',v_version
    )));
  end loop;

  -- Espejo (P3b): la pantalla recarga la lista heredada de almacen_kv, y en QA la propia pantalla
  -- no puede escribirla (PM05). Sin este paso, tras recargar volvería el precio antiguo mientras el
  -- servidor cobra el nuevo. Solo se tocan, dentro de la fila `productos` de la empresa, los
  -- elementos recibidos de este local y solo sus campos de venta; no se crean ni se borran
  -- elementos, y el stock, el coste y el resto de campos no se modifican.
  v_lista:='sin_productos';
  if v_espejo<>'{}'::jsonb then
    v_lista:='sin_fila';
    select k.value into v_kv
      from public.almacen_kv k
     where k.key='productos' and k.empresa_id=p_empresa_id and jsonb_typeof(k.value)='array'
       for update;
    if found then
      select coalesce(jsonb_agg(
               case when v_espejo ? (t.e->>'id')
                     and coalesce(nullif(btrim(coalesce(t.e->>'localId','')),''),p_local_id)=p_local_id
                    then t.e||(v_espejo->(t.e->>'id'))
                    else t.e end
               order by t.ord),'[]'::jsonb)
        into v_kv_nuevo
        from jsonb_array_elements(v_kv) with ordinality as t(e,ord);
      if v_kv_nuevo is distinct from v_kv then
        update public.almacen_kv set value=v_kv_nuevo, updated_at=now() where key='productos';
        v_lista:='actualizada';
      else
        v_lista:='sin_cambios';
      end if;
    end if;
  end if;

  v_result:=jsonb_build_object(
    'ok',true,
    'currency_code',v_currency,
    'resumen',jsonb_build_object(
      'creados',c_creados,'actualizados',c_actualizados,'sin_cambios',c_sin_cambios,
      'desactivados',c_desactivados,'omitidos',c_omitidos,'stock_inicial_creado',c_stock
    ),
    'productos',v_out,
    'lista_nube',v_lista
  );
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
end $function$;
revoke all on function public.abc_catalogo_guardar_productos(text,text,text,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.abc_catalogo_guardar_productos(text,text,text,text,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.abc_reabrir_cierre_provisional(p_operation_id text, p_empresa_id text, p_local_id text, p_session_id uuid, p_terminal_id uuid, p_motivo text, p_operating_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cmd jsonb;
  v_result jsonb;
  v_cierre public.caja_cierres%rowtype;
  v_motivo text:=nullif(btrim(coalesce(p_motivo,'')), '');
begin
  if auth.uid() is null or not private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR') then
    raise exception 'abc_caja_no_autorizado';
  end if;
  if v_motivo is null or p_session_id is null or p_terminal_id is null or p_operating_day is null then
    raise exception 'reapertura_motivo_requerido';
  end if;
  v_cmd:=private.abc_operacion_iniciar(
    p_operation_id,p_empresa_id,p_local_id,'ABC_REABRIR_CIERRE_PROVISIONAL',
    jsonb_build_object('session_id',p_session_id,'terminal_id',p_terminal_id,'motivo',v_motivo,'operating_day',p_operating_day),p_terminal_id
  );
  if (v_cmd->>'replayed')::boolean then return coalesce(v_cmd->'resultado',v_cmd); end if;
  if not exists (
    select 1 from public.caja_sesion_terminales st
     where st.empresa_id=p_empresa_id and st.local_id=p_local_id
       and st.session_id=p_session_id and st.terminal_id=p_terminal_id and st.hasta is null
  ) then raise exception 'terminal_no_vinculado_sesion'; end if;
  select * into v_cierre from public.caja_cierres c
   where c.empresa_id=p_empresa_id and c.local_id=p_local_id and c.session_id=p_session_id and c.estado='PROVISIONAL' for update;
  if not found then raise exception 'cierre_provisional_no_encontrado'; end if;
  perform 1 from public.caja_sesiones s
   where s.empresa_id=p_empresa_id and s.local_id=p_local_id and s.id=p_session_id and s.estado='CIERRE_PROVISIONAL' for update;
  if not found then raise exception 'sesion_no_provisional'; end if;
  update public.caja_cierres set estado='CANCELADO',version=version+1,finalizado_por=auth.uid(),completed_at=now(),
    expected_snapshot=expected_snapshot||jsonb_build_object('reopened',true,'reopen_reason',v_motivo,'reopened_at',now())
   where id=v_cierre.id;
  update public.caja_sesiones set estado='ABIERTA',version=version+1
   where empresa_id=p_empresa_id and local_id=p_local_id and id=p_session_id;
  insert into public.abc_eventos(
    empresa_id,local_id,operation_id,aggregate_type,aggregate_id,event_type,payload,actor_user_id,terminal_id,occurred_at,operating_day
  ) values (
    p_empresa_id,p_local_id,p_operation_id,'CAJA_SESION',p_session_id::text,'CAJA_SESION_REABIERTA',
    jsonb_build_object('cierre_id',v_cierre.id,'motivo',v_motivo),auth.uid(),p_terminal_id,now(),p_operating_day
  );
  v_result:=jsonb_build_object('ok',true,'session_id',p_session_id,'cierre_id',v_cierre.id,'estado','ABIERTA','motivo',v_motivo);
  perform private.abc_operacion_completar(p_operation_id,v_result);
  return v_result;
exception when others then
  begin
    perform private.abc_operacion_fallar(p_operation_id,jsonb_build_object('sqlstate',sqlstate,'message',sqlerrm));
  exception when others then null; end;
  raise;
end $function$;
revoke all on function public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date) from public, anon, authenticated, service_role;
grant execute on function public.abc_reabrir_cierre_provisional(text,text,text,uuid,uuid,text,date) to authenticated;
CREATE OR REPLACE FUNCTION public.obtener_estado_instalacion()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_generation text;
begin
  if auth.uid() is null then
    raise exception 'Sesión requerida' using errcode = '42501';
  end if;
  select generation into v_generation from private.la_instalacion_estado where singleton = true;
  return jsonb_build_object('state', 'ready', 'generation', v_generation);
end;
$function$;
revoke all on function public.obtener_estado_instalacion() from public, anon, authenticated, service_role;
grant execute on function public.obtener_estado_instalacion() to authenticated;
grant execute on function public.obtener_estado_instalacion() to service_role;
CREATE OR REPLACE FUNCTION private.g1_claim_operation_id()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_ledger text;
begin
  if new.operation_id is null or btrim(new.operation_id)='' then
    raise exception 'operation_id_requerido';
  end if;
  insert into private.g1_operation_ids_global(operation_id,ledger)
  values(new.operation_id,tg_table_name)
  on conflict (operation_id) do nothing;

  select ledger into v_ledger
  from private.g1_operation_ids_global
  where operation_id=new.operation_id;

  if v_ledger is distinct from tg_table_name then
    raise exception 'operation_id_conflict';
  end if;
  return new;
end;
$function$;
revoke all on function private.g1_claim_operation_id() from public, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION private.la_rol()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
  select p.rol from public.perfiles p where p.user_id=auth.uid() and p.activo=true limit 1;
$function$;
revoke all on function private.la_rol() from public, anon, authenticated, service_role;
grant execute on function private.la_rol() to authenticated;
CREATE OR REPLACE FUNCTION private.la_tiene_empresa(p_empresa text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
  select private.la_usuario_activo()
     and exists(select 1 from public.membresias_usuario m where m.user_id=auth.uid() and m.empresa_id=p_empresa and m.activo=true);
$function$;
revoke all on function private.la_tiene_empresa(text) from public, anon, authenticated, service_role;
grant execute on function private.la_tiene_empresa(text) to authenticated;
CREATE OR REPLACE FUNCTION private.la_tiene_local(p_empresa text, p_local text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
  select private.la_usuario_activo()
     and nullif(btrim(p_local), '') is not null
     and upper(btrim(p_local)) <> 'TODOS'
     and exists(
       select 1
         from public.membresias_usuario m
        where m.user_id = auth.uid()
          and m.empresa_id = p_empresa
          and m.activo = true
          and (m.todos_locales = true or m.local_id = p_local)
     );
$function$;
revoke all on function private.la_tiene_local(text,text) from public, anon, authenticated, service_role;
grant execute on function private.la_tiene_local(text,text) to authenticated;
CREATE OR REPLACE FUNCTION private.pm07_validar_cantidad(p_cantidad numeric, p_fraccionable boolean, p_precision smallint)
 RETURNS numeric
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ declare v numeric; begin if coalesce(p_cantidad,0)<=0 then raise exception 'cantidad_invalida'; end if; if not coalesce(p_fraccionable,false) and p_cantidad<>trunc(p_cantidad) then raise exception 'unidad_indivisible'; end if; v:=round(p_cantidad,greatest(0,least(6,coalesce(p_precision,0)))); if p_cantidad<>v then raise exception 'precision_cantidad_excedida'; end if; return v; end; $function$;
revoke all on function private.pm07_validar_cantidad(numeric,boolean,smallint) from public, anon, authenticated, service_role;
grant execute on function private.pm07_validar_cantidad(numeric,boolean,smallint) to public;
CREATE OR REPLACE FUNCTION private.pm08_bloquear_operation_id(p_operation_id text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
begin
  perform pg_advisory_xact_lock(hashtextextended('la-suite-pm08:' || p_operation_id, 0));
end;
$function$;
revoke all on function private.pm08_bloquear_operation_id(text) from public, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION private.pm08_validar_dinero(p_importe numeric, p_permite_cero boolean DEFAULT false, p_permite_negativo boolean DEFAULT false)
 RETURNS numeric
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare v numeric;
begin
  if p_importe is null or p_importe::text in ('NaN','Infinity','-Infinity') then
    raise exception 'importe_invalido';
  end if;
  if abs(p_importe) > 999999999999.99 then raise exception 'importe_fuera_rango'; end if;
  if not p_permite_negativo and p_importe < 0 then raise exception 'importe_negativo'; end if;
  if not p_permite_cero and p_importe = 0 then raise exception 'importe_cero'; end if;
  v := round(p_importe,2);
  if v <> p_importe then raise exception 'importe_precision_invalida'; end if;
  return v;
end;
$function$;
revoke all on function private.pm08_validar_dinero(numeric,boolean,boolean) from public, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION private.pm08_validar_operation_id(p_operation_id text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare v text := btrim(coalesce(p_operation_id,''));
begin
  if v !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{7,199}$' then
    raise exception 'operation_id_invalido';
  end if;
  return v;
end;
$function$;
revoke all on function private.pm08_validar_operation_id(text) from public, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION private.pm14_total_encargo(p_empresa text, p_local text, p_encargo_id text)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  d jsonb;
  total numeric;
begin
  select datos into d from public.encargos_empresa
   where id = p_encargo_id and empresa_id = p_empresa and local_id = p_local;
  if d is null or coalesce(d->>'estado','Pendiente') in ('Cancelado', 'Devuelto') then return null; end if;
  total := coalesce(nullif(d->>'total','')::numeric, 0);
  return round(total, 2);
end;
$function$;
revoke all on function private.pm14_total_encargo(text,text,text) from public, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.registrar_auditoria(p_id text, p_usuario text, p_accion text, p_detalle text, p_fecha date, p_hora text, p_empresa_id text, p_local_id text)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.pm11_registrar_auditoria(
    p_id, p_usuario, p_accion, p_detalle, p_fecha, p_hora,
    p_empresa_id, p_local_id, null
  );
$function$;
revoke all on function public.registrar_auditoria(text,text,text,text,date,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.registrar_auditoria(text,text,text,text,date,text,text,text) to service_role;
grant execute on function public.registrar_auditoria(text,text,text,text,date,text,text,text) to authenticated;
CREATE OR REPLACE FUNCTION public.registrar_devolucion_venta_pm09(p_operation_id text, p_venta_operation_id text, p_empresa_id text, p_local_id text, p_producto_id text, p_cantidad numeric, p_reembolso numeric, p_medio_reembolso text, p_motivo text, p_fecha date, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_res jsonb;
begin
  if p_fecha is null then raise exception 'fecha_requerida'; end if;
  if p_reembolso is not null and p_reembolso <> 0 then
    raise exception 'reembolso_devolucion_separado';
  end if;
  v_res := public.registrar_devolucion_venta(
    p_operation_id,p_venta_operation_id,p_empresa_id,p_local_id,p_producto_id,
    p_cantidad,0,'SIN_REEMBOLSO',p_motivo,p_fecha,p_datos
  );
  update public.movimientos_stock
     set datos=coalesce(datos,'{}'::jsonb) || jsonb_build_object('fechaOperacion',p_fecha)
   where operation_id=p_operation_id and tipo='DEVOLUCION_CLIENTE';
  return coalesce(v_res,'{}'::jsonb) || jsonb_build_object('fechaOperacion',p_fecha);
end;
$function$;
revoke all on function public.registrar_devolucion_venta_pm09(text,text,text,text,text,numeric,numeric,text,text,date,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.registrar_devolucion_venta_pm09(text,text,text,text,text,numeric,numeric,text,text,date,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.registrar_encargo(p_id text, p_empresa_id text, p_local_id text, p_cliente_id text, p_total numeric, p_estado text DEFAULT 'Pendiente'::text, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_total numeric;
  v_estado text;
  v_datos jsonb;
  v_nuevo public.encargos_empresa%rowtype;
begin
  if auth.uid() is null or not private.pm08_puede_operar_caja() then
    raise exception 'encargo_no_autorizado';
  end if;
  if p_id is null or btrim(p_id) = '' then raise exception 'encargo_id_requerido'; end if;
  if not private.la_tiene_empresa(p_empresa_id) or not private.la_tiene_local(p_empresa_id, p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if not private.pm08_local_operable(p_empresa_id, p_local_id) then raise exception 'local_inactivo'; end if;

  v_total := private.pm08_validar_dinero(p_total, true, false);
  v_estado := coalesce(nullif(btrim(p_estado), ''), 'Pendiente');
  if v_estado not in ('Pendiente', 'Entregado', 'Cancelado', 'Devuelto') then raise exception 'estado_encargo_invalido'; end if;
  v_datos := coalesce(p_datos, '{}'::jsonb) || jsonb_build_object('total', v_total, 'estado', v_estado, 'clienteId', p_cliente_id);

  insert into public.encargos_empresa (id, empresa_id, local_id, cliente_id, datos, updated_at)
  values (p_id, p_empresa_id, p_local_id, p_cliente_id, v_datos, now())
  on conflict (id) do update
    set datos = excluded.datos,
        cliente_id = excluded.cliente_id,
        updated_at = now()
    where public.encargos_empresa.empresa_id = excluded.empresa_id
      and public.encargos_empresa.local_id = excluded.local_id
  returning * into v_nuevo;

  if v_nuevo.id is null then raise exception 'encargo_referencia_otro_contexto'; end if;
  return jsonb_build_object('ok', true, 'encargo', to_jsonb(v_nuevo));
end;
$function$;
revoke all on function public.registrar_encargo(text,text,text,text,numeric,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.registrar_encargo(text,text,text,text,numeric,text,jsonb) to authenticated;
grant execute on function public.registrar_encargo(text,text,text,text,numeric,text,jsonb) to service_role;
CREATE OR REPLACE FUNCTION public.registrar_entrada_stock(p_operation_id text, p_empresa_id text, p_local_id text, p_lineas jsonb, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  op public.stock_operaciones%rowtype;
  s public.stock_ubicacion%rowtype;
  rec record;
  lineas_norm jsonb;
  payload_norm jsonb;
  movimientos_json jsonb;
  saldos_json jsonb;
  cant numeric;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then
    raise exception 'recepcion_no_autorizada';
  end if;
  if not private.la_tiene_empresa(p_empresa_id)
     or not private.la_tiene_local(p_empresa_id, p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if p_operation_id is null or btrim(p_operation_id) = '' then
    raise exception 'operation_id_requerido';
  end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array'
     or jsonb_array_length(p_lineas) = 0 then
    raise exception 'recepcion_vacia';
  end if;

  select jsonb_agg(
           jsonb_build_object(
             'productoId', producto_id,
             'cantidad', cantidad,
             'minimo', minimo,
             'fraccionable', fraccionable,
             'precisionCantidad', precision_cantidad,
             'unidad', unidad
           ) order by producto_id
         )
    into lineas_norm
    from (
      select
        btrim(coalesce(elem->>'productoId', elem->>'producto_id')) as producto_id,
        sum(coalesce((elem->>'cantidad')::numeric, 0))::numeric as cantidad,
        greatest(0, max(coalesce((elem->>'minimo')::numeric, 0)))::numeric as minimo,
        bool_or(lower(coalesce(elem->>'fraccionable','false')) in ('true','t','1')) as fraccionable,
        least(6, greatest(0, max(coalesce((elem->>'precisionCantidad')::int, 0))))::smallint as precision_cantidad,
        coalesce(max(nullif(btrim(elem->>'unidad'), '')), 'ud') as unidad
      from jsonb_array_elements(p_lineas) elem
      where jsonb_typeof(elem) = 'object'
        and btrim(coalesce(elem->>'productoId', elem->>'producto_id', '')) <> ''
        and coalesce((elem->>'cantidad')::numeric, 0) > 0
      group by btrim(coalesce(elem->>'productoId', elem->>'producto_id'))
    ) normalizadas;

  if lineas_norm is null or jsonb_array_length(lineas_norm) = 0 then
    raise exception 'recepcion_vacia';
  end if;

  payload_norm := jsonb_build_object(
    'modo', 'RECEPCION',
    'empresaId', p_empresa_id,
    'localId', p_local_id,
    'lineas', lineas_norm,
    'datos', coalesce(p_datos, '{}'::jsonb)
  );

  select * into op from public.stock_operaciones where operation_id = p_operation_id;
  if found then
    if op.tipo = 'RECEPCION' and op.payload = payload_norm then
      select coalesce(jsonb_agg(to_jsonb(m) order by m.id), '[]'::jsonb)
        into movimientos_json
        from public.movimientos_stock m where m.operation_id = p_operation_id;
      return jsonb_build_object('ok', true, 'replayed', true, 'movimientos', movimientos_json);
    end if;
    raise exception 'operation_id_conflict';
  end if;

  for rec in
    select x->>'productoId' as producto_id,
           (x->>'cantidad')::numeric as cantidad,
           coalesce((x->>'minimo')::numeric,0) as minimo,
           coalesce((x->>'fraccionable')::boolean,false) as fraccionable,
           coalesce((x->>'precisionCantidad')::int,0)::smallint as precision_cantidad,
           coalesce(nullif(btrim(x->>'unidad'),''),'ud') as unidad
    from jsonb_array_elements(lineas_norm) x
    order by x->>'productoId'
  loop
    if not exists (
      select 1
      from public.almacen_kv k
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(k.value)='array' then k.value else '[]'::jsonb end
      ) p
      where k.key='productos'
        and k.empresa_id=p_empresa_id
        and p->>'id'=rec.producto_id
        and coalesce(nullif(btrim(p->>'empresaId'),''),p_empresa_id)=p_empresa_id
        and coalesce(nullif(btrim(p->>'localId'),''),p_local_id)=p_local_id
    ) then
      raise exception 'producto_no_confirmado:%', rec.producto_id;
    end if;

    cant := private.pm07_validar_cantidad(rec.cantidad, rec.fraccionable, rec.precision_cantidad);
    select * into s from public.stock_ubicacion
      where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id
      for update;
    if not found then
      insert into public.stock_ubicacion(
        empresa_id,local_id,producto_id,almacen,piso,minimo,
        fraccionable,precision_cantidad,local_operable,unidad
      ) values (
        p_empresa_id,p_local_id,rec.producto_id,0,0,rec.minimo,
        rec.fraccionable,rec.precision_cantidad,true,rec.unidad
      );
    elsif not s.local_operable then
      raise exception 'local_inactivo';
    end if;
  end loop;

  insert into public.stock_operaciones(
    operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id
  ) values (
    p_operation_id,'RECEPCION',p_empresa_id,p_local_id,'__RECEPCION__',payload_norm,auth.uid()
  );

  for rec in
    select x->>'productoId' as producto_id,
           (x->>'cantidad')::numeric as cantidad
    from jsonb_array_elements(lineas_norm) x
    order by x->>'productoId'
  loop
    select * into s from public.stock_ubicacion
      where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id
      for update;
    cant := private.pm07_validar_cantidad(rec.cantidad, s.fraccionable, s.precision_cantidad);
    update public.stock_ubicacion
       set almacen=almacen+cant, updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id;
    insert into public.movimientos_stock(
      operation_id,tipo,empresa_id,local_id,producto_id,
      delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id
    ) values (
      p_operation_id,'RECEPCION',p_empresa_id,p_local_id,rec.producto_id,
      cant,0,cant,cant,coalesce(p_datos,'{}'::jsonb),auth.uid()
    );
  end loop;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.id), '[]'::jsonb)
    into movimientos_json
    from public.movimientos_stock m where m.operation_id=p_operation_id;
  select coalesce(jsonb_agg(jsonb_build_object(
    'productoId',s2.producto_id,'almacen',s2.almacen,'piso',s2.piso,
    'total',round(s2.almacen+s2.piso,6)
  ) order by s2.producto_id), '[]'::jsonb)
    into saldos_json
    from public.stock_ubicacion s2
   where s2.empresa_id=p_empresa_id and s2.local_id=p_local_id
     and s2.producto_id in (select x->>'productoId' from jsonb_array_elements(lineas_norm) x);

  return jsonb_build_object(
    'ok',true,'replayed',false,'movimientos',movimientos_json,'saldos',saldos_json
  );
end;
$function$;
revoke all on function public.registrar_entrada_stock(text,text,text,jsonb,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.registrar_entrada_stock(text,text,text,jsonb,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.registrar_pago_encargo(p_id text, p_operation_id text, p_encargo_id text, p_empresa_id text, p_local_id text, p_concepto text, p_importe numeric, p_fecha date, p_medio_pago text DEFAULT NULL::text, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_operation_id text;
  v_concepto text;
  v_importe numeric;
  v_fecha date;
  v_datos jsonb;
  v_total numeric;
  v_pagado numeric;
  v_pendiente numeric;
  existente public.pagos_encargo%rowtype;
  nuevo public.pagos_encargo%rowtype;
begin
  if auth.uid() is null or not private.pm08_puede_operar_caja() then
    raise exception 'pago_encargo_no_autorizado';
  end if;
  if not private.la_tiene_empresa(p_empresa_id) or not private.la_tiene_local(p_empresa_id, p_local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if p_id is null or btrim(p_id) = '' then raise exception 'id_requerido'; end if;
  if p_encargo_id is null or btrim(p_encargo_id) = '' then raise exception 'encargo_id_requerido'; end if;
  if not private.pm08_local_operable(p_empresa_id, p_local_id) then raise exception 'local_inactivo'; end if;
  if p_fecha is null then raise exception 'fecha_requerida'; end if;

  v_operation_id := private.pm08_validar_operation_id(p_operation_id);
  v_concepto := upper(btrim(coalesce(p_concepto, '')));
  if v_concepto not in ('SEÑAL', 'RESTO_ENTREGA', 'OTRO') then raise exception 'concepto_pago_invalido'; end if;
  v_importe := private.pm08_validar_dinero(p_importe, false, false);
  v_fecha := p_fecha;
  v_datos := coalesce(p_datos, '{}'::jsonb);

  perform private.pm08_bloquear_operation_id(v_operation_id);

  select * into existente from public.pagos_encargo where operation_id = v_operation_id;
  if found then
    if existente.id = p_id
       and existente.encargo_id = p_encargo_id
       and existente.empresa_id = p_empresa_id
       and existente.local_id = p_local_id
       and existente.concepto = v_concepto
       and existente.importe = v_importe
       and existente.fecha = v_fecha
       and existente.medio_pago is not distinct from p_medio_pago
       and existente.datos = v_datos
       and existente.estado = 'CONFIRMADO' then
      return jsonb_build_object('ok', true, 'replayed', true, 'pago', to_jsonb(existente));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  if exists(select 1 from public.stock_operaciones where operation_id = v_operation_id)
     or exists(select 1 from public.caja_operaciones where operation_id = v_operation_id)
     or exists(select 1 from public.pagos_factura where operation_id = v_operation_id) then
    raise exception 'operation_id_conflict';
  end if;

  perform 1 from public.encargos_empresa
    where id = p_encargo_id and empresa_id = p_empresa_id and local_id = p_local_id
    for update;

  v_total := private.pm14_total_encargo(p_empresa_id, p_local_id, p_encargo_id);
  if v_total is null then raise exception 'encargo_no_encontrado_o_no_autorizado'; end if;

  select coalesce(sum(case when estado = 'CONFIRMADO' then importe else -importe end), 0)
    into v_pagado
    from public.pagos_encargo
   where encargo_id = p_encargo_id and empresa_id = p_empresa_id and local_id = p_local_id;

  v_pendiente := round(v_total - v_pagado, 2);
  if v_pendiente <= 0 then raise exception 'encargo_ya_liquidado'; end if;
  if v_importe > v_pendiente then raise exception 'pago_supera_saldo'; end if;

  insert into public.pagos_encargo(
    id, operation_id, encargo_id, empresa_id, local_id, concepto, importe, fecha,
    estado, medio_pago, datos, actor_user_id
  ) values (
    p_id, v_operation_id, p_encargo_id, p_empresa_id, p_local_id, v_concepto, v_importe, v_fecha,
    'CONFIRMADO', p_medio_pago, v_datos, auth.uid()
  ) returning * into nuevo;

  return jsonb_build_object(
    'ok', true, 'replayed', false, 'pago', to_jsonb(nuevo),
    'total', v_total, 'pagado', round(v_pagado + nuevo.importe, 2),
    'pendiente', round(v_total - v_pagado - nuevo.importe, 2)
  );
end;
$function$;
revoke all on function public.registrar_pago_encargo(text,text,text,text,text,text,numeric,date,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.registrar_pago_encargo(text,text,text,text,text,text,numeric,date,text,jsonb) to authenticated;
grant execute on function public.registrar_pago_encargo(text,text,text,text,text,text,numeric,date,text,jsonb) to service_role;
CREATE OR REPLACE FUNCTION public.registrar_venta_stock(p_operation_id text, p_empresa_id text, p_local_id text, p_producto_id text, p_cantidad numeric, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare s public.stock_ubicacion%rowtype; op public.stock_operaciones%rowtype; payload_norm jsonb; cant numeric; tomar_piso numeric; tomar_almacen numeric; mov public.movimientos_stock%rowtype;
begin
  if auth.uid() is null or not private.pm07_puede_vender() then raise exception 'stock_no_autorizado'; end if;
  if not private.la_tiene_empresa(p_empresa_id) or not private.la_tiene_local(p_empresa_id,p_local_id) then raise exception 'contexto_no_autorizado'; end if;
  if p_operation_id is null or btrim(p_operation_id)='' then raise exception 'operation_id_requerido'; end if;
  select * into s from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id for update;
  if not found then raise exception 'stock_no_configurado'; end if;
  if not s.local_operable then raise exception 'local_inactivo'; end if;
  cant:=private.pm07_validar_cantidad(p_cantidad,s.fraccionable,s.precision_cantidad);
  payload_norm:=jsonb_build_object('empresaId',p_empresa_id,'localId',p_local_id,'productoId',p_producto_id,'cantidad',cant,'datos',coalesce(p_datos,'{}'::jsonb));
  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo='VENTA' and op.payload=payload_norm then select * into mov from public.movimientos_stock where operation_id=p_operation_id limit 1; return jsonb_build_object('ok',true,'replayed',true,'movimiento',to_jsonb(mov)); end if;
    raise exception 'operation_id_conflict';
  end if;
  if round(s.almacen+s.piso,6)<cant then raise exception 'stock_insuficiente'; end if;
  tomar_piso:=least(s.piso,cant); tomar_almacen:=cant-tomar_piso;
  update public.stock_ubicacion set piso=piso-tomar_piso,almacen=almacen-tomar_almacen,updated_at=now() where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id) values(p_operation_id,'VENTA',p_empresa_id,p_local_id,p_producto_id,payload_norm,auth.uid());
  insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
  values(p_operation_id,'VENTA',p_empresa_id,p_local_id,p_producto_id,-tomar_almacen,-tomar_piso,-cant,cant,coalesce(p_datos,'{}'::jsonb),auth.uid()) returning * into mov;
  return jsonb_build_object('ok',true,'replayed',false,'movimiento',to_jsonb(mov),'saldo',jsonb_build_object('almacen',s.almacen-tomar_almacen,'piso',s.piso-tomar_piso,'total',s.almacen+s.piso-cant));
end;$function$;
revoke all on function public.registrar_venta_stock(text,text,text,text,numeric,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.registrar_venta_stock(text,text,text,text,numeric,jsonb) to authenticated;
grant execute on function public.registrar_venta_stock(text,text,text,text,numeric,jsonb) to service_role;
CREATE OR REPLACE FUNCTION public.registrar_venta_stock_carrito(p_operation_id text, p_empresa_id text, p_local_id text, p_lineas jsonb, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  op public.stock_operaciones%rowtype;
  s public.stock_ubicacion%rowtype;
  rec record;
  cant numeric;
  tomar_piso numeric;
  tomar_almacen numeric;
  payload_norm jsonb;
  lineas_norm jsonb;
  movimientos_json jsonb;
  saldos_json jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_vender() then raise exception 'stock_no_autorizado'; end if;
  if not private.la_tiene_empresa(p_empresa_id) or not private.la_tiene_local(p_empresa_id,p_local_id) then raise exception 'contexto_no_autorizado'; end if;
  if p_operation_id is null or btrim(p_operation_id)='' then raise exception 'operation_id_requerido'; end if;
  if p_lineas is null or jsonb_typeof(p_lineas)<>'array' or jsonb_array_length(p_lineas)=0 then raise exception 'carrito_vacio'; end if;

  select jsonb_agg(jsonb_build_object('productoId',producto_id,'cantidad',cantidad) order by producto_id)
    into lineas_norm
    from (
      select btrim(coalesce(elem->>'productoId',elem->>'producto_id')) producto_id,
             sum(coalesce((elem->>'cantidad')::numeric,0))::numeric cantidad
      from jsonb_array_elements(p_lineas) elem
      where btrim(coalesce(elem->>'productoId',elem->>'producto_id',''))<>''
        and coalesce((elem->>'cantidad')::numeric,0)>0
      group by btrim(coalesce(elem->>'productoId',elem->>'producto_id'))
    ) q;
  if lineas_norm is null or jsonb_array_length(lineas_norm)=0 then raise exception 'carrito_vacio'; end if;
  payload_norm:=jsonb_build_object('modo','CARRITO','empresaId',p_empresa_id,'localId',p_local_id,'lineas',lineas_norm,'datos',coalesce(p_datos,'{}'::jsonb));

  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo='VENTA' and op.payload=payload_norm then
      select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into movimientos_json from public.movimientos_stock m where m.operation_id=p_operation_id;
      return jsonb_build_object('ok',true,'replayed',true,'movimientos',movimientos_json);
    end if;
    raise exception 'operation_id_conflict';
  end if;

  for rec in
    select x->>'productoId' producto_id, (x->>'cantidad')::numeric cantidad
    from jsonb_array_elements(lineas_norm) x
    order by x->>'productoId'
  loop
    select * into s from public.stock_ubicacion
      where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id
      for update;
    if not found then raise exception 'stock_no_configurado:%',rec.producto_id; end if;
    if not s.local_operable then raise exception 'local_inactivo'; end if;
    cant:=private.pm07_validar_cantidad(rec.cantidad,s.fraccionable,s.precision_cantidad);
    if round(s.almacen+s.piso,6)<cant then raise exception 'stock_insuficiente:%',rec.producto_id; end if;
  end loop;

  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
  values(p_operation_id,'VENTA',p_empresa_id,p_local_id,'__CARRITO__',payload_norm,auth.uid());

  for rec in
    select x->>'productoId' producto_id, (x->>'cantidad')::numeric cantidad
    from jsonb_array_elements(lineas_norm) x
    order by x->>'productoId'
  loop
    select * into s from public.stock_ubicacion
      where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id
      for update;
    cant:=private.pm07_validar_cantidad(rec.cantidad,s.fraccionable,s.precision_cantidad);
    tomar_piso:=least(s.piso,cant);
    tomar_almacen:=cant-tomar_piso;
    update public.stock_ubicacion
       set piso=piso-tomar_piso, almacen=almacen-tomar_almacen, updated_at=now()
     where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=rec.producto_id;
    insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
    values(p_operation_id,'VENTA',p_empresa_id,p_local_id,rec.producto_id,-tomar_almacen,-tomar_piso,-cant,cant,
      coalesce((select elem from jsonb_array_elements(p_lineas) elem where coalesce(elem->>'productoId',elem->>'producto_id')=rec.producto_id limit 1),'{}'::jsonb),auth.uid());
  end loop;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into movimientos_json from public.movimientos_stock m where m.operation_id=p_operation_id;
  select coalesce(jsonb_agg(jsonb_build_object('productoId',s2.producto_id,'almacen',s2.almacen,'piso',s2.piso,'total',round(s2.almacen+s2.piso,6)) order by s2.producto_id),'[]'::jsonb)
    into saldos_json
    from public.stock_ubicacion s2
    where s2.empresa_id=p_empresa_id and s2.local_id=p_local_id and s2.producto_id in (select x->>'productoId' from jsonb_array_elements(lineas_norm) x);
  return jsonb_build_object('ok',true,'replayed',false,'movimientos',movimientos_json,'saldos',saldos_json);
end;
$function$;
revoke all on function public.registrar_venta_stock_carrito(text,text,text,jsonb,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.registrar_venta_stock_carrito(text,text,text,jsonb,jsonb) to authenticated;
grant execute on function public.registrar_venta_stock_carrito(text,text,text,jsonb,jsonb) to service_role;
CREATE OR REPLACE FUNCTION public.revertir_pago_encargo(p_id text, p_operation_id text, p_pago_id text, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_operation_id text;
  v_motivo text;
  existente public.pagos_encargo%rowtype;
  original public.pagos_encargo%rowtype;
  previo public.pagos_encargo%rowtype;
  nuevo public.pagos_encargo%rowtype;
begin
  if auth.uid() is null or not private.pm06_puede_gestionar_finanzas() then
    raise exception 'reverso_pago_encargo_no_autorizado';
  end if;
  if p_id is null or btrim(p_id) = '' then raise exception 'id_requerido'; end if;
  v_operation_id := private.pm08_validar_operation_id(p_operation_id);
  v_motivo := btrim(coalesce(p_motivo, ''));
  if v_motivo = '' then raise exception 'motivo_requerido'; end if;

  perform private.pm08_bloquear_operation_id(v_operation_id);

  select * into existente from public.pagos_encargo where operation_id = v_operation_id;
  if found then
    if existente.id = p_id
       and existente.estado = 'REVERSO'
       and existente.revierte_pago_id = p_pago_id
       and coalesce(existente.datos->>'motivo', '') = v_motivo then
      return jsonb_build_object('ok', true, 'replayed', true, 'pago', to_jsonb(existente));
    end if;
    raise exception 'operation_id_conflict';
  end if;

  select * into original from public.pagos_encargo where id = p_pago_id and estado = 'CONFIRMADO' for update;
  if not found then raise exception 'pago_original_no_encontrado'; end if;
  if not private.la_tiene_empresa(original.empresa_id) or not private.la_tiene_local(original.empresa_id, original.local_id) then
    raise exception 'contexto_no_autorizado';
  end if;
  if not private.pm08_local_operable(original.empresa_id, original.local_id) then raise exception 'local_inactivo'; end if;

  select * into previo from public.pagos_encargo where revierte_pago_id = p_pago_id and estado = 'REVERSO' limit 1;
  if found then raise exception 'pago_ya_revertido'; end if;

  insert into public.pagos_encargo(
    id, operation_id, encargo_id, empresa_id, local_id, concepto, importe, fecha,
    estado, revierte_pago_id, medio_pago, datos, actor_user_id
  ) values (
    p_id, v_operation_id, original.encargo_id, original.empresa_id, original.local_id,
    original.concepto, original.importe, current_date,
    'REVERSO', original.id, original.medio_pago, jsonb_build_object('motivo', v_motivo), auth.uid()
  ) returning * into nuevo;

  return jsonb_build_object('ok', true, 'replayed', false, 'pago', to_jsonb(nuevo));
end;
$function$;
revoke all on function public.revertir_pago_encargo(text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.revertir_pago_encargo(text,text,text,text) to authenticated;
grant execute on function public.revertir_pago_encargo(text,text,text,text) to service_role;
CREATE OR REPLACE FUNCTION public.revertir_venta_stock(p_operation_id text, p_venta_operation_id text, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  original_op public.stock_operaciones%rowtype;
  original public.movimientos_stock%rowtype;
  op public.stock_operaciones%rowtype;
  mov public.movimientos_stock%rowtype;
  payload_norm jsonb;
  datos_reverso jsonb;
  v_lineas integer;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then raise exception 'reverso_no_autorizado'; end if;
  p_operation_id := private.pm08_validar_operation_id(p_operation_id);
  perform private.pm08_bloquear_operation_id(p_operation_id);

  select * into original_op from public.stock_operaciones
   where operation_id=p_venta_operation_id and tipo='VENTA' for update;
  if not found then raise exception 'venta_stock_no_encontrada'; end if;
  if not private.la_tiene_local(original_op.empresa_id,original_op.local_id) then raise exception 'contexto_no_autorizado'; end if;

  payload_norm := jsonb_build_object('ventaOperationId',p_venta_operation_id,'motivo',coalesce(p_motivo,''));
  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo='REVERSO' and op.payload=payload_norm then
      select * into mov from public.movimientos_stock where operation_id=p_operation_id limit 1;
      return jsonb_build_object('ok',true,'replayed',true,'movimiento',to_jsonb(mov));
    end if;
    raise exception 'operation_id_conflict';
  end if;
  if exists(select 1 from public.caja_operaciones where operation_id=p_operation_id)
     or exists(select 1 from public.arqueos_caja where operation_id=p_operation_id)
     or exists(select 1 from public.arqueos_caja_anulaciones where operation_id=p_operation_id) then
    raise exception 'operation_id_conflict';
  end if;
  if exists(select 1 from public.stock_operaciones where tipo='REVERSO' and ref_operation_id=p_venta_operation_id) then raise exception 'venta_stock_ya_revertida'; end if;
  if exists(select 1 from public.devoluciones_venta where venta_operation_id=p_venta_operation_id) then raise exception 'venta_con_devoluciones'; end if;

  select count(*)::integer into v_lineas from public.movimientos_stock
   where operation_id=p_venta_operation_id and tipo='VENTA';
  if v_lineas<>1 then raise exception 'usar_reverso_carrito'; end if;
  select * into original from public.movimientos_stock
   where operation_id=p_venta_operation_id and tipo='VENTA' for update;
  if not found then raise exception 'venta_stock_no_encontrada'; end if;
  if exists(select 1 from public.movimientos_stock where tipo='REVERSO' and movimiento_original_id=original.id) then raise exception 'venta_stock_ya_revertida'; end if;

  perform 1 from public.stock_ubicacion
   where empresa_id=original.empresa_id and local_id=original.local_id and producto_id=original.producto_id
   for update;
  if not found then raise exception 'stock_no_configurado'; end if;

  update public.stock_ubicacion
     set almacen=almacen-original.delta_almacen,
         piso=piso-original.delta_piso,
         updated_at=now()
   where empresa_id=original.empresa_id and local_id=original.local_id and producto_id=original.producto_id;

  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id,ref_operation_id)
  values(p_operation_id,'REVERSO',original.empresa_id,original.local_id,original.producto_id,payload_norm,auth.uid(),p_venta_operation_id);

  datos_reverso:=coalesce(original.datos,'{}'::jsonb)
    || jsonb_build_object('motivo',coalesce(p_motivo,''),'anulaVentaId',p_venta_operation_id,'ventaId',p_venta_operation_id);
  if original.datos ? 'ingresoUnitario' and nullif(original.datos->>'ingresoUnitario','') is not null then
    datos_reverso:=datos_reverso || jsonb_build_object('ingresoUnitario',-abs((original.datos->>'ingresoUnitario')::numeric));
  end if;
  insert into public.movimientos_stock(
    operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,
    delta_total,cantidad,movimiento_original_id,datos,actor_user_id
  ) values (
    p_operation_id,'REVERSO',original.empresa_id,original.local_id,original.producto_id,
    -original.delta_almacen,-original.delta_piso,-original.delta_total,original.cantidad,
    original.id,datos_reverso,auth.uid()
  ) returning * into mov;

  return jsonb_build_object('ok',true,'replayed',false,'movimiento',to_jsonb(mov));
end;
$function$;
revoke all on function public.revertir_venta_stock(text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.revertir_venta_stock(text,text,text) to authenticated;
grant execute on function public.revertir_venta_stock(text,text,text) to service_role;
CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  cmd record;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table','partitioned table')
  loop
     if cmd.schema_name is not null and cmd.schema_name in ('public') and cmd.schema_name not in ('pg_catalog','information_schema') and cmd.schema_name not like 'pg_toast%' and cmd.schema_name not like 'pg_temp%' then
      begin
        execute format('alter table if exists %s enable row level security', cmd.object_identity);
        raise log 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      exception
        when others then
          raise log 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      end;
     else
        raise log 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     end if;
  end loop;
end;
$function$;
revoke all on function public.rls_auto_enable() from public, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.trasladar_stock_entre_locales(p_operation_id text, p_empresa_id text, p_origen_local_id text, p_destino_local_id text, p_producto_origen_id text, p_producto_destino_id text, p_cantidad numeric, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  so public.stock_ubicacion%rowtype;
  sd public.stock_ubicacion%rowtype;
  op public.stock_operaciones%rowtype;
  payload_norm jsonb;
  cant numeric;
  movs jsonb;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then raise exception 'traslado_no_autorizado'; end if;
  if p_operation_id is null or btrim(p_operation_id)='' then raise exception 'operation_id_requerido'; end if;
  if p_origen_local_id is null or p_destino_local_id is null or p_origen_local_id=p_destino_local_id then raise exception 'local_destino_invalido'; end if;
  if not private.la_tiene_local(p_empresa_id,p_origen_local_id) or not private.la_tiene_local(p_empresa_id,p_destino_local_id) then raise exception 'contexto_no_autorizado'; end if;

  payload_norm:=jsonb_build_object('empresaId',p_empresa_id,'origenLocalId',p_origen_local_id,'destinoLocalId',p_destino_local_id,'productoOrigenId',p_producto_origen_id,'productoDestinoId',p_producto_destino_id,'cantidad',p_cantidad,'datos',coalesce(p_datos,'{}'::jsonb));
  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo='TRASLADO_ENTRE_LOCALES' and op.payload=payload_norm then
      select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into movs from public.movimientos_stock m where m.operation_id=p_operation_id;
      return jsonb_build_object('ok',true,'replayed',true,'movimientos',movs);
    end if;
    raise exception 'operation_id_conflict';
  end if;

  -- lock determinista de ambas filas para evitar carreras/deadlocks
  if (p_origen_local_id,p_producto_origen_id) <= (p_destino_local_id,p_producto_destino_id) then
    select * into so from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_origen_local_id and producto_id=p_producto_origen_id for update;
    select * into sd from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_destino_local_id and producto_id=p_producto_destino_id for update;
  else
    select * into sd from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_destino_local_id and producto_id=p_producto_destino_id for update;
    select * into so from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_origen_local_id and producto_id=p_producto_origen_id for update;
  end if;
  if so.producto_id is null or sd.producto_id is null then raise exception 'stock_no_configurado'; end if;
  if not so.local_operable or not sd.local_operable then raise exception 'local_inactivo'; end if;
  if lower(btrim(so.unidad))<>lower(btrim(sd.unidad)) then raise exception 'unidad_incompatible'; end if;
  cant:=private.pm07_validar_cantidad(p_cantidad,so.fraccionable,so.precision_cantidad);
  perform private.pm07_validar_cantidad(cant,sd.fraccionable,sd.precision_cantidad);
  if so.almacen<cant then raise exception 'stock_insuficiente_ubicacion'; end if;

  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id)
  values(p_operation_id,'TRASLADO_ENTRE_LOCALES',p_empresa_id,p_origen_local_id,p_producto_origen_id,payload_norm,auth.uid());
  update public.stock_ubicacion set almacen=almacen-cant,updated_at=now() where empresa_id=p_empresa_id and local_id=p_origen_local_id and producto_id=p_producto_origen_id;
  update public.stock_ubicacion set almacen=almacen+cant,updated_at=now() where empresa_id=p_empresa_id and local_id=p_destino_local_id and producto_id=p_producto_destino_id;
  insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
  values
    (p_operation_id,'TRASLADO_ENTRE_LOCALES',p_empresa_id,p_origen_local_id,p_producto_origen_id,-cant,0,-cant,cant,jsonb_build_object('direccion','SALIDA','destinoLocalId',p_destino_local_id,'productoDestinoId',p_producto_destino_id),auth.uid()),
    (p_operation_id,'TRASLADO_ENTRE_LOCALES',p_empresa_id,p_destino_local_id,p_producto_destino_id,cant,0,cant,cant,jsonb_build_object('direccion','ENTRADA','origenLocalId',p_origen_local_id,'productoOrigenId',p_producto_origen_id),auth.uid());
  select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into movs from public.movimientos_stock m where m.operation_id=p_operation_id;
  return jsonb_build_object('ok',true,'replayed',false,'movimientos',movs,'efectoNetoEmpresa',0);
end;
$function$;
revoke all on function public.trasladar_stock_entre_locales(text,text,text,text,text,text,numeric,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.trasladar_stock_entre_locales(text,text,text,text,text,text,numeric,jsonb) to authenticated;
grant execute on function public.trasladar_stock_entre_locales(text,text,text,text,text,text,numeric,jsonb) to service_role;
CREATE OR REPLACE FUNCTION public.trasladar_stock_interno(p_operation_id text, p_empresa_id text, p_local_id text, p_producto_id text, p_origen text, p_destino text, p_cantidad numeric, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare s public.stock_ubicacion%rowtype; op public.stock_operaciones%rowtype; mov public.movimientos_stock%rowtype; payload_norm jsonb; cant numeric; da numeric:=0; dp numeric:=0;
begin
  if auth.uid() is null or not private.pm07_puede_gestionar_stock() then raise exception 'traslado_no_autorizado'; end if;
  if not private.la_tiene_local(p_empresa_id,p_local_id) then raise exception 'contexto_no_autorizado'; end if;
  if p_origen not in ('almacen','piso') or p_destino not in ('almacen','piso') or p_origen=p_destino then raise exception 'ubicacion_invalida'; end if;
  if p_operation_id is null or btrim(p_operation_id)='' then raise exception 'operation_id_requerido'; end if;
  select * into s from public.stock_ubicacion where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id for update;
  if not found then raise exception 'stock_no_configurado'; end if;
  if not s.local_operable then raise exception 'local_inactivo'; end if;
  cant:=private.pm07_validar_cantidad(p_cantidad,s.fraccionable,s.precision_cantidad);
  payload_norm:=jsonb_build_object('empresaId',p_empresa_id,'localId',p_local_id,'productoId',p_producto_id,'origen',p_origen,'destino',p_destino,'cantidad',cant,'datos',coalesce(p_datos,'{}'::jsonb));
  select * into op from public.stock_operaciones where operation_id=p_operation_id;
  if found then
    if op.tipo='TRASLADO_INTERNO' and op.payload=payload_norm then select * into mov from public.movimientos_stock where operation_id=p_operation_id limit 1; return jsonb_build_object('ok',true,'replayed',true,'movimiento',to_jsonb(mov)); end if;
    raise exception 'operation_id_conflict';
  end if;
  if p_origen='almacen' then if s.almacen<cant then raise exception 'stock_insuficiente_ubicacion'; end if; da:=-cant; dp:=cant; else if s.piso<cant then raise exception 'stock_insuficiente_ubicacion'; end if; dp:=-cant; da:=cant; end if;
  update public.stock_ubicacion set almacen=almacen+da,piso=piso+dp,updated_at=now() where empresa_id=p_empresa_id and local_id=p_local_id and producto_id=p_producto_id;
  insert into public.stock_operaciones(operation_id,tipo,empresa_id,local_id,producto_id,payload,actor_user_id) values(p_operation_id,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,payload_norm,auth.uid());
  insert into public.movimientos_stock(operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,datos,actor_user_id)
  values(p_operation_id,'TRASLADO_INTERNO',p_empresa_id,p_local_id,p_producto_id,da,dp,0,cant,coalesce(p_datos,'{}'::jsonb),auth.uid()) returning * into mov;
  return jsonb_build_object('ok',true,'replayed',false,'movimiento',to_jsonb(mov),'saldo',jsonb_build_object('almacen',s.almacen+da,'piso',s.piso+dp,'total',s.almacen+s.piso));
end;$function$;
revoke all on function public.trasladar_stock_interno(text,text,text,text,text,text,numeric,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.trasladar_stock_interno(text,text,text,text,text,text,numeric,jsonb) to authenticated;
grant execute on function public.trasladar_stock_interno(text,text,text,text,text,text,numeric,jsonb) to service_role;
drop function if exists private.abc_a10_reencolar_bloqueadas(text,text,text,uuid);
drop function if exists public.registrar_auditoria(text,text,text);
drop function if exists public.registrar_auditoria(text,text,text,text,text,text);
alter table public.movimientos_stock drop constraint if exists movimientos_stock_actor_user_id_fkey;
alter table public.stock_operaciones drop constraint if exists stock_operaciones_actor_user_id_fkey;
alter table public.membresias_usuario drop constraint if exists pm12_prod_membresia_empresa;
alter table public.membresias_usuario drop constraint if exists pm12_prod_membresia_local;
drop index if exists public.pm12_prod_membresia_scope;
create unique index if not exists membresias_usuario_uniq on public.membresias_usuario using btree (user_id, empresa_id, coalesce(local_id, ''::text));
drop index if exists public.idx_auditoria_creado;
drop index if exists public.idx_fichajes_fecha;
drop index if exists public.idx_locales_empresa_id;
drop index if exists public.idx_movimientos_fecha;
drop index if exists public.prefiltro_limites_actualizado_en_idx;
drop index if exists public.suscripciones_push_local_id_idx;
revoke usage on schema public from anon;
-- movimientos_stock.id se deja como identidad (equivalente funcional a la secuencia anterior).
alter index public.pm12_prod_mov_stock_scope rename to pm07_mov_stock_scope;
alter index public.pm12_prod_un_reverso_por_movimiento rename to pm07_un_reverso_por_movimiento;
alter index public.suscripciones_push_user_id_idx rename to idx_suscripciones_push_user_id;
alter table public.prefiltro_limites rename constraint prefiltro_limites_clave_formato to prefiltro_limites_clave_check;
alter table public.prefiltro_limites rename constraint prefiltro_limites_intentos_positivos to prefiltro_limites_intentos_check;
alter policy pm12_prod_movimientos_select on public.movimientos_stock rename to pm07_movimientos_select;
alter policy pm12_prod_operaciones_select on public.stock_operaciones rename to pm07_operaciones_select;
alter policy pm12_prod_stock_select on public.stock_ubicacion rename to pm07_stock_select;
commit;
