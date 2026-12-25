-- Marcha atrás de 20261226100000_inv16_catalogo_tablas.sql (INV-16, entrega 3, paso 1).
-- Quita el disparador, las funciones y las dos tablas nuevas. La lista almacen_kv → productos no se
-- toca: siguió mandando todo el tiempo, así que el programa no nota nada.
-- Solo vale mientras ninguna pantalla lea catalogo_productos (pasos 1 y 2 de la entrega 3).
begin;
do $$
begin
  if to_regclass('public.catalogo_productos') is null then
    raise exception 'INV16_DESHACER:no_instalada';
  end if;
  -- Primero hay que deshacer el paso 2 (R16B): su lectura doble y su registro dependen de esta tabla.
  if to_regprocedure('public.inv16_catalogo_lectura_doble(text,text)') is not null or to_regclass('private.inv16_lecturas_dobles') is not null then
    raise exception 'INV16_DESHACER:paso2_instalado';
  end if;
end $$;

drop trigger inv16_catalogo_espejo on public.almacen_kv;
drop function private.inv16_espejo_almacen_kv();
drop function private.inv16_catalogo_diferencias(text);
drop function private.inv16_espejar_catalogo(text, jsonb);
drop table private.inv16_espejo_incidencias;
drop table public.catalogo_productos;

select pg_notify('pgrst', 'reload schema');
commit;
