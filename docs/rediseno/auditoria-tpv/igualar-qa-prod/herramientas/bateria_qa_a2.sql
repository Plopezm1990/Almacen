do $t$
declare
  r jsonb := '[]'::jsonb; v jsonb; x text;
  a1 uuid := '5003adca-2e30-477e-8afd-ffb3037b034e';
  a2 uuid := 'eb0bca7b-b366-4d72-80e1-0b02e9bdd666';
  e text := 'QA-EMP-A'; l text := 'QA-A2';
  p text := 'QA-CAT-A2-AGUA';
  ses uuid := 'e47042fe-d124-46d8-b424-4511105fb566';
  ter uuid := 'c0000000-0000-0000-0000-0000000000a2';
  k text := 'qa2t-' || to_char(clock_timestamp(),'HH24MISSMS');
  pago_id text; stock0 jsonb; stock1 jsonb;
begin
  -- preparación temporal (se deshace al final)
  update public.membresias_usuario set activo=true where id=3;
  update public.membresias_usuario set activo=true, local_id=l where id=2;
  select to_jsonb(s) into stock0 from (select piso, almacen from public.stock_ubicacion where empresa_id=e and local_id=l and producto_id=p) s;

  -- ===== Encargado/a =====
  perform set_config('request.jwt.claims', json_build_object('sub',a2,'role','authenticated')::text, true);
  r := r || jsonb_build_object('t','01 encargado tiene empresa','v',private.la_tiene_empresa(e));
  r := r || jsonb_build_object('t','02 encargado tiene QA-A2','v',private.la_tiene_local(e,l));
  r := r || jsonb_build_object('t','03 encargado NO tiene QA-A1','v',private.la_tiene_local(e,'QA-A1'));
  r := r || jsonb_build_object('t','04 encargado capacidad reabrir','v',private.abc_tiene_capacidad(e,l,'ABC_CIERRE_REABRIR'));
  execute 'set local role authenticated';
  begin v := public.abc_reabrir_cierre_provisional(k||'-reab',e,l,ses,ter,'prueba QA tras B3',current_date);
    r := r || jsonb_build_object('t','05 encargado reabre cierre provisional','v',v);
  exception when others then r := r || jsonb_build_object('t','05 encargado reabre cierre provisional','error',sqlerrm); end;
  begin v := public.registrar_entrada_stock(k||'-ent',e,l,jsonb_build_array(jsonb_build_object('productoId',p,'cantidad',3)),'{}'::jsonb);
    r := r || jsonb_build_object('t','06 encargado entrada de stock +3','v',v->'ok');
  exception when others then r := r || jsonb_build_object('t','06 encargado entrada de stock +3','error',sqlerrm); end;
  begin v := public.trasladar_stock_interno(k||'-tras',e,l,p,'almacen','piso',2,'{}'::jsonb);
    r := r || jsonb_build_object('t','07 encargado traslado almacén->piso 2','v',v->'ok');
  exception when others then r := r || jsonb_build_object('t','07 encargado traslado almacén->piso 2','error',sqlerrm); end;
  begin v := public.registrar_entrada_stock(k||'-entA1',e,'QA-A1',jsonb_build_array(jsonb_build_object('productoId',p,'cantidad',1)),'{}'::jsonb);
    r := r || jsonb_build_object('t','08 encargado entrada en QA-A1 (debe fallar)','v',v);
  exception when others then r := r || jsonb_build_object('t','08 encargado entrada en QA-A1 (debe fallar)','error',sqlerrm); end;
  begin perform public.registrar_auditoria(k||'-aud','operator.a2','PRUEBA_QA','prueba tras B3',current_date,'12:00',e,l);
    r := r || jsonb_build_object('t','09 auditoría (8 datos)','v','ok');
  exception when others then r := r || jsonb_build_object('t','09 auditoría (8 datos)','error',sqlerrm); end;
  execute 'reset role';

  -- ===== Cajero/a =====
  perform set_config('request.jwt.claims', json_build_object('sub',a1,'role','authenticated')::text, true);
  r := r || jsonb_build_object('t','10 cajero tiene QA-A2','v',private.la_tiene_local(e,l));
  r := r || jsonb_build_object('t','11 cajero NO tiene QA-A1','v',private.la_tiene_local(e,'QA-A1'));
  r := r || jsonb_build_object('t','12 cajero capacidad reabrir (debe ser false)','v',private.abc_tiene_capacidad(e,l,'ABC_CIERRE_REABRIR'));
  execute 'set local role authenticated';
  begin v := public.registrar_venta_stock(k||'-ven',e,l,p,1,'{}'::jsonb);
    r := r || jsonb_build_object('t','13 cajero venta 1 ud','v',v->'ok');
  exception when others then r := r || jsonb_build_object('t','13 cajero venta 1 ud','error',sqlerrm); end;
  begin v := public.registrar_venta_stock(k||'-ven',e,l,p,1,'{}'::jsonb);
    r := r || jsonb_build_object('t','14 cajero repite misma venta (no duplica)','v',v->'replayed');
  exception when others then r := r || jsonb_build_object('t','14 cajero repite misma venta (no duplica)','error',sqlerrm); end;
  begin v := public.registrar_venta_stock(k||'-ven2',e,l,p,1,'{}'::jsonb);
    r := r || jsonb_build_object('t','15 cajero segunda venta 1 ud','v',v->'ok');
  exception when others then r := r || jsonb_build_object('t','15 cajero segunda venta 1 ud','error',sqlerrm); end;
  begin v := public.registrar_devolucion_venta_pm09(k||'-dev',k||'-ven',e,l,p,1,1.50,'Efectivo','prueba QA',current_date,'{}'::jsonb);
    r := r || jsonb_build_object('t','16 cajero devolución con reembolso 1,50','v',v);
  exception when others then r := r || jsonb_build_object('t','16 cajero devolución con reembolso 1,50','error',sqlerrm); end;
  begin v := public.registrar_entrada_stock(k||'-entC',e,l,jsonb_build_array(jsonb_build_object('productoId',p,'cantidad',1)),'{}'::jsonb);
    r := r || jsonb_build_object('t','17 cajero entrada de stock (debe fallar)','v',v);
  exception when others then r := r || jsonb_build_object('t','17 cajero entrada de stock (debe fallar)','error',sqlerrm); end;
  begin v := public.abc_reabrir_cierre_provisional(k||'-reab2',e,l,ses,ter,'x',current_date);
    r := r || jsonb_build_object('t','18 cajero reabre cierre (debe fallar)','v',v);
  exception when others then r := r || jsonb_build_object('t','18 cajero reabre cierre (debe fallar)','error',sqlerrm); end;
  begin v := public.registrar_encargo(k||'-enc',e,l,k||'-cli',20,'Pendiente','{"total":20,"estado":"Pendiente"}'::jsonb);
    r := r || jsonb_build_object('t','19 cajero crea encargo 20','v',v->'ok');
  exception when others then r := r || jsonb_build_object('t','19 cajero crea encargo 20','error',sqlerrm); end;
  begin v := public.registrar_pago_encargo(k||'-pag',k||'-opag',k||'-enc',e,l,'Señal',5,current_date,'Efectivo','{}'::jsonb);
    pago_id := k||'-pag';
    r := r || jsonb_build_object('t','20 cajero cobra señal 5','v',v->'ok');
  exception when others then r := r || jsonb_build_object('t','20 cajero cobra señal 5','error',sqlerrm); end;
  execute 'reset role';

  -- ===== Encargado/a anula =====
  perform set_config('request.jwt.claims', json_build_object('sub',a2,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  begin v := public.revertir_venta_stock(k||'-rev',k||'-ven2','prueba QA');
    r := r || jsonb_build_object('t','21 encargado anula segunda venta','v',v->'ok');
  exception when others then r := r || jsonb_build_object('t','21 encargado anula segunda venta','error',sqlerrm); end;
  begin v := public.revertir_pago_encargo(k||'-rpag',k||'-orpag',pago_id,'prueba QA');
    r := r || jsonb_build_object('t','22 encargado anula señal','v',v->'ok');
  exception when others then r := r || jsonb_build_object('t','22 encargado anula señal','error',sqlerrm); end;
  execute 'reset role';

  select to_jsonb(s) into stock1 from (select piso, almacen from public.stock_ubicacion where empresa_id=e and local_id=l and producto_id=p) s;
  r := r || jsonb_build_object('t','23 stock antes/después','antes',stock0,'despues',stock1);
  r := r || jsonb_build_object('t','24 movimientos creados','v',(select jsonb_object_agg(tipo,n) from (select tipo,count(*) n from public.movimientos_stock where operation_id like k||'%' group by tipo) z));
  r := r || jsonb_build_object('t','25 estado sesión','v',(select estado from public.caja_sesiones where id=ses));

  raise exception 'RESULTADOS(se deshace todo): %', r::text;
end $t$;
