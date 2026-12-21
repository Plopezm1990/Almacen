-- QA ONLY · preparar QA-A2 para la prueba autenticada con el local en ACTIVO.
-- Proyecto previsto: qjqorixtkilwsndqayyx. Empresa/local: QA-EMP-A / QA-A2.
-- No ejecutar en producción ni en otro local.
--
-- Por qué existe (21/12/2026): la carga 01 copió los saldos heredados el 17/12,
-- pero el local siguió vendiendo en PREPARADO y el saldo por espacios quedó
-- atrás; además la tabla de cubetas estaba vacía, y sin ella una venta en
-- ACTIVO falla con producto_espacio_venta_no_configurado. Este script repite la
-- carga inicial solo si es seguro: local en PREPARADO y ningún movimiento
-- espacial. Con un solo movimiento espacial se aborta, porque entonces hay que
-- conciliar y no copiar.

begin;
set local statement_timeout = '30s';

do $$
begin
  if not exists (
    select 1 from public.stock_espacio_activacion
     where empresa_id='QA-EMP-A' and local_id='QA-A2' and estado='PREPARADO'
  ) then
    raise exception 'qa_a2_no_preparado';
  end if;
  if exists (
    select 1 from public.stock_espacio_movimientos
     where empresa_id='QA-EMP-A' and local_id='QA-A2'
  ) then
    raise exception 'qa_a2_con_movimientos_espaciales: conciliar, no copiar';
  end if;
end;
$$;

-- Saldos por espacio = cubetas heredadas actuales (almacén y piso).
update public.stock_espacio_saldo e
   set cantidad = s.almacen, updated_at = now()
  from public.stock_ubicacion s
 where e.empresa_id='QA-EMP-A' and e.local_id='QA-A2'
   and e.espacio_id='legacy:QA-EMP-A:QA-A2:almacen-general'
   and s.empresa_id=e.empresa_id and s.local_id=e.local_id and s.producto_id=e.producto_id
   and e.cantidad is distinct from s.almacen;

update public.stock_espacio_saldo e
   set cantidad = s.piso, updated_at = now()
  from public.stock_ubicacion s
 where e.empresa_id='QA-EMP-A' and e.local_id='QA-A2'
   and e.espacio_id='legacy:QA-EMP-A:QA-A2:piso-venta'
   and s.empresa_id=e.empresa_id and s.local_id=e.local_id and s.producto_id=e.producto_id
   and e.cantidad is distinct from s.piso;

-- Qué espacio representa cada cubeta heredada.
insert into public.stock_espacio_cubeta_compatibilidad(empresa_id,local_id,espacio_id,cubeta,activo,origen)
values
  ('QA-EMP-A','QA-A2','legacy:QA-EMP-A:QA-A2:almacen-general','ALMACEN',true,'HEREDADO'),
  ('QA-EMP-A','QA-A2','legacy:QA-EMP-A:QA-A2:piso-venta','VENTA',true,'HEREDADO')
on conflict (empresa_id,local_id,espacio_id,cubeta) do nothing;

select jsonb_build_object(
  'descuadres', (
    select count(*) from public.stock_ubicacion s
      join public.stock_espacio_saldo a on a.empresa_id=s.empresa_id and a.local_id=s.local_id and a.producto_id=s.producto_id and a.espacio_id='legacy:QA-EMP-A:QA-A2:almacen-general'
      join public.stock_espacio_saldo p on p.empresa_id=s.empresa_id and p.local_id=s.local_id and p.producto_id=s.producto_id and p.espacio_id='legacy:QA-EMP-A:QA-A2:piso-venta'
     where s.empresa_id='QA-EMP-A' and s.local_id='QA-A2'
       and (a.cantidad<>s.almacen or p.cantidad<>s.piso)),
  'cubetas', (select count(*) from public.stock_espacio_cubeta_compatibilidad where empresa_id='QA-EMP-A' and local_id='QA-A2' and activo)
) as resultado;

commit;
