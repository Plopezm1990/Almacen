-- DESHACER P3: quita las reglas y la función de las fotos de producto.
-- El espacio «productos-fotos» no se puede borrar con SQL (Supabase lo impide con protect_delete):
-- si se quiere quitar, se borra desde el panel de Supabase (Storage). Vacío no molesta.
-- Se niega si ya hay fotos guardadas, para no dejarlas sin reglas sin decidirlo antes.
-- Generado por armar_paquete.py.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
begin
  if to_regprocedure('private.producto_foto_ruta_permitida(text,text)') is null then
    raise exception 'DESHACER_P3_PREFLIGHT:no_esta_aplicado';
  end if;
  if exists (select 1 from storage.objects where bucket_id = 'productos-fotos') then
    raise exception 'DESHACER_P3_PREFLIGHT:hay_fotos_guardadas';
  end if;
end
$preflight$;

drop policy productos_fotos_select on storage.objects;
drop policy productos_fotos_insert on storage.objects;
drop policy productos_fotos_update on storage.objects;
drop policy productos_fotos_delete on storage.objects;
drop function private.producto_foto_ruta_permitida(text, text);

commit;
