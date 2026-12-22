"""Arma los archivos para DESHACER los tres pasos de Productos en producción (ver el LEEME).

Para APLICAR se usan las migraciones del repositorio tal cual (sin las líneas «begin;» y «commit;»,
porque la herramienta de migraciones ya abre su propia transacción):
  P1 20261222210000_productos_guardar_lista_remoto_correcto.sql
  P2 20261222200000_producto_precio_historial.sql
  P3 20261222220000_producto_fotos.sql

Uso: python3 armar_paquete.py   (sobrescribe DESHACER_P1/P2/P3 en esta carpeta)"""
import pathlib

AQUI = pathlib.Path(__file__).resolve().parent
MIG = AQUI.parents[2] / 'supabase' / 'migrations'
HUELLA_P1_ANTES = '2ffe5a0244ed39881c66ab1bc8825d33'
HUELLA_P1_DESPUES = '0a74d9abbd33269801732da9abc6c801'
FIRMA6 = 'public.abc_productos_guardar_lista(text,jsonb,jsonb,jsonb,text,text)'


def funcion_anterior():
    texto = (MIG / '20261030143000_abc_p3c_stock_only_fast_path.sql').read_text(encoding='utf8')
    ini = texto.index('create or replace function public.abc_productos_guardar_lista(')
    fin_marca = 'grant execute on function public.abc_productos_guardar_lista(text,jsonb,jsonb,jsonb,text,text)\n  to authenticated;\n'
    fin = texto.index(fin_marca, ini) + len(fin_marca)
    assert texto.count(fin_marca) == 1
    return texto[ini:fin]


P1 = f"""-- DESHACER P1: vuelve a poner la función de guardado de productos (6 argumentos) que había antes
-- del arreglo (huella {HUELLA_P1_ANTES}). Generado por armar_paquete.py; no editar a mano.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
begin
  if md5(pg_get_functiondef('{FIRMA6}'::regprocedure)) <> '{HUELLA_P1_DESPUES}' then
    raise exception 'DESHACER_P1_PREFLIGHT:la_funcion_no_es_la_del_arreglo';
  end if;
end
$preflight$;

{funcion_anterior()}
do $postflight$
begin
  if md5(pg_get_functiondef('{FIRMA6}'::regprocedure)) <> '{HUELLA_P1_ANTES}' then
    raise exception 'DESHACER_P1_POSTFLIGHT:no_quedo_la_anterior';
  end if;
end
$postflight$;

select pg_notify('pgrst', 'reload schema');

commit;
"""

P2 = """-- DESHACER P2: quita el historial de precios (disparador, funciones y tabla).
-- Se pierde lo apuntado en el historial desde que se activó. Generado por armar_paquete.py.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
begin
  if to_regclass('public.producto_precio_historial') is null then
    raise exception 'DESHACER_P2_PREFLIGHT:no_esta_aplicado';
  end if;
end
$preflight$;

drop trigger producto_precio_historial_trg on public.almacen_kv;
drop function public.abc_producto_precio_historial(text, text, integer);
drop function private.precio_historial_registrar();
drop function private.precio_historial_numero(jsonb);
drop table public.producto_precio_historial;

select pg_notify('pgrst', 'reload schema');

commit;
"""

P3 = """-- DESHACER P3: quita las reglas y la función de las fotos de producto.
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
"""

for nombre, texto in [('DESHACER_P1_GUARDADO.sql', P1), ('DESHACER_P2_HISTORIAL.sql', P2), ('DESHACER_P3_FOTOS.sql', P3)]:
    (AQUI / nombre).write_text(texto, encoding='utf8')
    print('escrito', nombre)
