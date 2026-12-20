#!/usr/bin/env python3
"""Genera APLICAR_B1_produccion.sql y APLICAR_B2_produccion.sql: el bloque
ensayado, envuelto entre una comprobación previa (producción está exactamente
como en el ensayo) y una posterior (queda exactamente como en el ensayo). Si
cualquiera de las dos no cuadra, se lanza un error y la transacción se deshace
entera. Las restricciones (constraints) no se comparan: su texto sale con
paréntesis distintos según cómo se crearon, sin cambiar lo que hacen."""
import sys, pathlib
aqui = pathlib.Path(__file__).resolve().parent.parent

HUELLA = """    (select md5(string_agg(p.oid::regprocedure::text||'='||md5(pg_get_functiondef(p.oid))||'/'||coalesce(p.proacl::text,''), ';' order by p.oid::regprocedure::text collate "C")) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p')),
    (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p')),
    (select md5(string_agg(table_schema||'.'||table_name||'.'||column_name||':'||data_type||':'||coalesce(numeric_precision::text,'')||':'||coalesce(numeric_scale::text,'')||':'||is_nullable||':'||coalesce(column_default,'')||':'||is_identity, ';' order by table_schema||'.'||table_name||'.'||column_name collate "C")) from information_schema.columns where table_schema in ('public','private')),
    (select md5(string_agg(schemaname||'.'||tablename||'.'||policyname||':'||cmd||':'||array_to_string(roles,',')||':'||coalesce(qual,'')||':'||coalesce(with_check,''), ';' order by schemaname||'.'||tablename||'.'||policyname collate "C")) from pg_policies where schemaname in ('public','private')),
    (select md5(string_agg(schemaname||'.'||indexname||':'||indexdef, ';' order by schemaname||'.'||indexname collate "C")) from pg_indexes where schemaname in ('public','private')),
    (select md5(string_agg(t.tgrelid::regclass::text||'.'||t.tgname||':'||pg_get_triggerdef(t.oid), ';' order by t.tgrelid::regclass::text||'.'||t.tgname collate "C")) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and n.nspname in ('public','private')),
    (select md5(string_agg(n.nspname||'.'||c.relname||':'||c.relkind::text||':'||coalesce(c.relacl::text,'')||':'||c.relrowsecurity::text, ';' order by n.nspname||'.'||c.relname collate "C")) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and c.relkind in ('r','v','m','S','p'))"""

ANTES = ['b366c5f280f96384d7c11cc1b52e5576', '480', 'ed519747f642705bbdd9ef2e1b60d19a', 'bf6b1f84c27ec84ee50ebe2ed1fa38a6', 'b6007715ddb96641cdfb329a926865f1', 'ee2db442c512e362193b15a458995bfe', '1d1a3206040d2ee49126d861349b724c']
TRAS_B1 = ['74e890e2e4cf76c178508fc423bb079b', '489', '92e2d95191dc50cbc9b3c08007a38f2a', '3dda91a682e148b9219712cd924aed0c', '2f3b4f56b026ae8e12d3434bb2f6aec5', '0f93e61ee0e22fb597d3a8b230ed5f6e', '951fe9b2013018f3cf5fa08cc7edad36']
TRAS_B2 = ['a5753b649c03a2fb03b09bbf82ffa522', '530', '5af0aab3962a940baacbb39fe8b936ac', '2769d5b65867dca0e02f978a5edbbc39', '82393bc219450da981425dba5df25cf3', 'c1fff4f13b4bccc0c1b69bed3a9f7c63', '0b20255308837216616f6d0afb004156']

def candado(nombre, esperado, momento):
    return f"""do $candado$
declare h text[]; e text[] := array{esperado!r}::text[];
begin
  select array[
{HUELLA}
  ]::text[] into h;
  if h is distinct from e then
    raise exception '{nombre} ({momento}): la base no está como en el ensayo; no se aplica nada. huella=% esperada=%', h, e;
  end if;
  raise notice '{nombre} ({momento}): huella correcta';
end
$candado$;
"""

def armar(bloque, nombre, antes, despues, salida, extra):
    cuerpo = (aqui / bloque).read_text(encoding='utf-8', newline='').split('\n')
    i0 = cuerpo.index('begin;'); i1 = len(cuerpo) - 1 - cuerpo[::-1].index('commit;')
    cab = '\n'.join(cuerpo[:i0])
    medio = '\n'.join(cuerpo[i0 + 1:i1])
    texto = f"""-- {nombre} · VERSIÓN CON CANDADOS PARA PRODUCCIÓN (generada por herramientas/armar_aplicar_b1_b2.py)
-- Copia literal de {bloque} entre dos comprobaciones:
--   antes: producción tiene que estar exactamente como en el ensayo ({extra});
--   después: tiene que quedar exactamente como quedó en el ensayo.
-- Si algo no cuadra, se lanza un error y NO se aplica nada (todo va en una transacción).
-- Aplicar sólo con autorización expresa. Orden: primero B1, después B2, seguidos.
-- Cabecera original:
{cab}
begin;
{candado(nombre, antes, 'antes')}
{medio}

{candado(nombre, despues, 'después')}
commit;
"""
    (aqui / salida).write_text(texto, encoding='utf-8')
    print(salida, len(texto.encode()))

if __name__ == '__main__':
  armar('B1_tpv_caja_a_produccion.sql', 'B1', ANTES, TRAS_B1, 'APLICAR_B1_produccion.sql', 'producción con B8, tal como está el 12/12/2026')
  armar('B2_funciones_nuevas_a_produccion.sql', 'B2', TRAS_B1, TRAS_B2, 'APLICAR_B2_produccion.sql', 'producción recién salida de APLICAR_B1')
