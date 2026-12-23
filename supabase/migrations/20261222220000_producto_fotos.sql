-- Foto del producto (auditoría de Productos, 22/12/2026; decidido por el propietario).
--
-- Espacio privado «productos-fotos» en Storage, una carpeta por empresa y local:
--   <empresa_id>/<local_id>/<producto_id>.jpg   (o .webp)
-- En el producto (lista «productos» de almacen_kv) solo se guarda la ruta (fotoRuta).
--
-- Reglas (mismas que la lista de productos, private.plataforma_kv_permitido):
--   - ver: quien puede leer los productos de esa empresa y local;
--   - subir, cambiar o quitar: quien puede editarlos.
-- La ruta debe tener exactamente empresa/local/archivo y el archivo ser .jpg o .webp.
-- La pantalla reduce la foto antes de subirla; el límite del espacio es 512 KB.
--
-- Ensayar primero en QA. En producción, solo con autorización expresa.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
begin
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then
    raise exception 'PRODUCTO_FOTOS_PREFLIGHT_FALLO:sin_storage';
  end if;
  if to_regprocedure('storage.foldername(text)') is null then
    raise exception 'PRODUCTO_FOTOS_PREFLIGHT_FALLO:sin_foldername';
  end if;
  if to_regprocedure('private.plataforma_kv_permitido(text,text,text,text)') is null then
    raise exception 'PRODUCTO_FOTOS_PREFLIGHT_FALLO:sin_permisos_kv';
  end if;
  if exists (select 1 from storage.buckets where id = 'productos-fotos') then
    raise exception 'PRODUCTO_FOTOS_PREFLIGHT_FALLO:ya_existe_el_espacio';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'productos_fotos_%') then
    raise exception 'PRODUCTO_FOTOS_PREFLIGHT_FALLO:ya_existen_reglas';
  end if;
  if to_regprocedure('private.producto_foto_ruta_permitida(text,text)') is not null then
    raise exception 'PRODUCTO_FOTOS_PREFLIGHT_FALLO:ya_existe_la_funcion';
  end if;
end
$preflight$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('productos-fotos', 'productos-fotos', false, 524288, array['image/jpeg', 'image/webp']);

-- Ruta válida y permiso sobre la empresa y el local de la carpeta.
create function private.producto_foto_ruta_permitida(p_ruta text, p_accion text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select p_ruta is not null
     and p_accion in ('leer', 'escribir')
     and coalesce(array_length(storage.foldername(p_ruta), 1), 0) = 2
     and (storage.foldername(p_ruta))[1] <> ''
     and (storage.foldername(p_ruta))[2] <> ''
     and p_ruta ~ '^[^/]+/[^/]+/[A-Za-z0-9._-]+\.(jpg|webp)$'
     and private.plataforma_kv_permitido(
           (storage.foldername(p_ruta))[1],
           (storage.foldername(p_ruta))[2],
           'productos',
           p_accion
         )
$function$;

revoke all on function private.producto_foto_ruta_permitida(text, text) from public, anon, authenticated;
grant execute on function private.producto_foto_ruta_permitida(text, text) to authenticated;

create policy productos_fotos_select
  on storage.objects for select to authenticated
  using (bucket_id = 'productos-fotos' and private.producto_foto_ruta_permitida(name, 'leer'));

create policy productos_fotos_insert
  on storage.objects for insert to authenticated
  with check (bucket_id = 'productos-fotos' and private.producto_foto_ruta_permitida(name, 'escribir'));

create policy productos_fotos_update
  on storage.objects for update to authenticated
  using (bucket_id = 'productos-fotos' and private.producto_foto_ruta_permitida(name, 'escribir'))
  with check (bucket_id = 'productos-fotos' and private.producto_foto_ruta_permitida(name, 'escribir'));

create policy productos_fotos_delete
  on storage.objects for delete to authenticated
  using (bucket_id = 'productos-fotos' and private.producto_foto_ruta_permitida(name, 'escribir'));

commit;
