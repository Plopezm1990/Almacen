-- Productos · un artículo antiguo sin empresaId puede recibir el de su lista.
-- Reproduce el bloqueo visto en producción del 9 al 13/12
-- (abc_productos_cambio_contexto_no_admitido) y comprueba que el arreglo no
-- abre cambios de empresa ni de local.
-- Ejecutar en QA tal cual. Termina siempre con un error «RESULTADO …», así
-- que todo se deshace solo. Esperado tras el arreglo: 2:OK 1:OK 2b:OK 3:OK 4:OK.
-- Sin el arreglo, el caso 1 sale «RECHAZADO(abc_productos_cambio_contexto_no_admitido…)».
do $test$
declare
  k_owner constant text:='1dfacd89-66f1-491b-8962-0bc18a94761c';
  k_emp constant text:='QA-EMP-A';
  v_base jsonb; v_p jsonb; v_id text; v_local text; v_nuevo jsonb; v_res jsonb; v_msg text; v_ok text:='';
begin
  select value into v_base from public.almacen_kv where key='productos' and empresa_id=k_emp;
  select e into v_p from jsonb_array_elements(v_base) e where e->>'empresaId' is null limit 1;
  if v_p is null then raise exception 'PRECONDICION: no hay producto sin empresaId en %',k_emp; end if;
  v_id:=v_p->>'id'; v_local:=v_p->>'localId';
  perform set_config('request.jwt.claims',json_build_object('sub',k_owner,'role','authenticated')::text,true);
  perform set_config('request.jwt.claim.sub',k_owner,true);

  -- 2) Producto sin empresaId → OTRA empresa: sigue prohibido. Se cambia también
  --    un campo normal para que no entre por la vía rápida (que ignora empresaId).
  v_nuevo:=(select jsonb_agg(case when e->>'id'=v_id
              then e||jsonb_build_object('empresaId','QA-EMP-B','proveedor','PRUEBA-2') else e end order by ord)
            from jsonb_array_elements(v_base) with ordinality t(e,ord));
  begin
    execute 'set local role authenticated';
    v_res:=public.abc_productos_guardar_lista('arreglo.empresaid.0002',v_base,v_nuevo,'[]'::jsonb,k_emp,v_local);
    execute 'reset role';
    v_ok:=v_ok||'2:MAL(aceptado) ';
  exception when others then execute 'reset role'; v_msg:=sqlerrm;
    v_ok:=v_ok||case when v_msg like 'abc_productos_cambio_contexto_no_admitido:%' then '2:OK ' else '2:MAL('||v_msg||') ' end;
  end;

  -- 1) Caso de producción: el dispositivo añade el empresaId de la propia lista
  --    (y cambia un campo normal). Debe guardarse.
  v_nuevo:=(select jsonb_agg(case when e->>'id'=v_id
              then e||jsonb_build_object('empresaId',k_emp,'proveedor','PRUEBA-ARREGLO') else e end order by ord)
            from jsonb_array_elements(v_base) with ordinality t(e,ord));
  begin
    execute 'set local role authenticated';
    v_res:=public.abc_productos_guardar_lista('arreglo.empresaid.0001',v_base,v_nuevo,'[]'::jsonb,k_emp,v_local);
    execute 'reset role';
    select e into v_p from public.almacen_kv k, jsonb_array_elements(k.value) e
     where k.key='productos' and k.empresa_id=k_emp and e->>'id'=v_id;
    if v_res->>'ok'='true' and v_p->>'empresaId'=k_emp and v_p->>'proveedor'='PRUEBA-ARREGLO' then v_ok:=v_ok||'1:OK ';
    else v_ok:=v_ok||'1:MAL('||coalesce(v_p::text,'null')||') '; end if;
  exception when others then execute 'reset role'; v_ok:=v_ok||'1:RECHAZADO('||sqlerrm||') ';
  end;

  -- 2b) Con la empresa ya puesta, cambiarla a otra sigue prohibido.
  select value into v_base from public.almacen_kv where key='productos' and empresa_id=k_emp;
  v_nuevo:=(select jsonb_agg(case when e->>'id'=v_id
              then e||jsonb_build_object('empresaId','QA-EMP-B','proveedor','PRUEBA-2B') else e end order by ord)
            from jsonb_array_elements(v_base) with ordinality t(e,ord));
  begin
    execute 'set local role authenticated';
    v_res:=public.abc_productos_guardar_lista('arreglo.empresaid.0005',v_base,v_nuevo,'[]'::jsonb,k_emp,v_local);
    execute 'reset role';
    v_ok:=v_ok||'2b:MAL(aceptado) ';
  exception when others then execute 'reset role'; v_msg:=sqlerrm;
    v_ok:=v_ok||case when v_msg like 'abc_productos_cambio_contexto_no_admitido:%' then '2b:OK ' else '2b:MAL('||v_msg||') ' end;
  end;

  -- 3) Cambiar el local sigue prohibido (con intención comercial, que es la
  --    única vía por la que se aplicaría localId).
  v_nuevo:=(select jsonb_agg(case when e->>'id'=v_id
              then e||jsonb_build_object('localId','QA-A2') else e end order by ord)
            from jsonb_array_elements(v_base) with ordinality t(e,ord));
  begin
    execute 'set local role authenticated';
    v_res:=public.abc_productos_guardar_lista('arreglo.empresaid.0003',v_base,v_nuevo,
      (select jsonb_agg(e) from jsonb_array_elements(v_nuevo) e where e->>'id'=v_id),k_emp,v_local);
    execute 'reset role';
    v_ok:=v_ok||'3:MAL(aceptado) ';
  exception when others then execute 'reset role'; v_msg:=sqlerrm;
    v_ok:=v_ok||case when v_msg like 'abc_productos_cambio_contexto_no_admitido:%' or v_msg like 'abc_catalogo_no_autorizado%' or v_msg like 'abc_productos_no_autorizado%' then '3:OK ' else '3:MAL('||v_msg||') ' end;
  end;

  -- 4) Un alta que choca con otra distinta en la nube sigue detectándose en el
  --    servidor (es el cliente quien la resuelve releyendo la nube).
  v_nuevo:=(select jsonb_agg(case when e->>'id'=v_id
              then e||jsonb_build_object('proveedor','OTRO') else e end order by ord)
            from jsonb_array_elements(v_base) with ordinality t(e,ord));
  begin
    execute 'set local role authenticated';
    v_res:=public.abc_productos_guardar_lista('arreglo.empresaid.0004',
      (select jsonb_agg(e) from jsonb_array_elements(v_base) e where e->>'id'<>v_id),v_nuevo,'[]'::jsonb,k_emp,v_local);
    execute 'reset role';
    v_ok:=v_ok||'4:MAL(aceptado) ';
  exception when others then execute 'reset role'; v_msg:=sqlerrm;
    v_ok:=v_ok||case when v_msg like 'abc_productos_conflicto_alta:%' then '4:OK ' else '4:MAL('||v_msg||') ' end;
  end;

  raise exception 'RESULTADO % (se deshace todo)', v_ok;
end
$test$;
