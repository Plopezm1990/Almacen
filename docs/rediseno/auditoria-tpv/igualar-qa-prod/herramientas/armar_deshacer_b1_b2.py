#!/usr/bin/env python3
"""Genera DESHACER_B1_B2_produccion.sql comparando dos copias locales:
b12_antes (producción tal como está, con B8) y b12_despues (b12_antes + B1 + B2).

Qué deshace: funciones (las cambiadas vuelven a su texto y permisos de antes;
las nuevas se borran), políticas, disparadores, restricciones e índices nuevos
sobre tablas que ya existían.
Qué conserva a propósito: las tablas nuevas y las columnas nuevas (con lo que
dependa de ellas en esas tablas), porque borrarlas podría perder datos
escritos después; el programa antiguo no las usa. precio_unitario se queda en
numeric(24,8), que sólo limita a 8 decimales (comprobado: hoy no hay ninguno
con más).
Uso: python3 armar_deshacer_b1_b2.py  (necesita el Postgres local del ensayo)."""
import subprocess, pathlib
aqui = pathlib.Path(__file__).resolve().parent.parent
RS, FS = '\x1e', '\x1f'

def q(db, sql):
    out = subprocess.run(['psql', '-h', '/tmp', '-p', '54329', '-U', 'postgres', '-d', db, '-X', '-At',
                          '-R', RS, '-F', FS, '-c', sql], capture_output=True, check=True).stdout.decode('utf-8')
    out = out[:-1] if out.endswith('\n') else out
    return [r.split(FS) for r in out.split(RS) if r != '']

def conj(db, sql):
    return {r[0]: r[1:] for r in q(db, sql)}

FUN = """select p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid))||coalesce(p.proacl::text,'') from pg_proc p
 join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p')"""
POL = """select quote_ident(schemaname)||'.'||quote_ident(tablename)||'|'||policyname, md5(permissive||cmd||array_to_string(roles,',')||coalesce(qual,'')||coalesce(with_check,'')) from pg_policies where schemaname in ('public','private')"""
TRG = """select quote_ident(n.nspname)||'.'||quote_ident(c.relname)||'|'||t.tgname, md5(pg_get_triggerdef(t.oid)) from pg_trigger t join pg_class c on c.oid=t.tgrelid
 join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and n.nspname in ('public','private')"""
CON = """select quote_ident(n.nspname)||'.'||quote_ident(r.relname)||'|'||c.conname, md5(pg_get_constraintdef(c.oid)), c.contype::text from pg_constraint c join pg_class r on r.oid=c.conrelid join pg_namespace n on n.oid=r.relnamespace
 where n.nspname in ('public','private') and c.conrelid<>0"""
IDX = """select quote_ident(schemaname)||'.'||quote_ident(indexname), md5(indexdef), quote_ident(schemaname)||'.'||quote_ident(tablename) from pg_indexes where schemaname in ('public','private')"""
TAB = """select quote_ident(n.nspname)||'.'||quote_ident(c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and c.relkind in ('r','p')"""

A, D = 'b12_antes', 'b12_despues'
tablas_nuevas = {r[0] for r in q(D, TAB)} - {r[0] for r in q(A, TAB)}
fa, fd = conj(A, FUN), conj(D, FUN)
pa, pd = conj(A, POL), conj(D, POL)
ta, td = conj(A, TRG), conj(D, TRG)
ca, cd = conj(A, CON), conj(D, CON)
ia, idd = conj(A, IDX), conj(D, IDX)
def en_tabla_nueva(clave): return clave.split('|')[0] in tablas_nuevas

out = []
w = out.append
# 1. Políticas: quitar nuevas/cambiadas, volver a crear las de antes.
for k in sorted(set(pd) - set(pa) | {k for k in pa if k in pd and pa[k] != pd[k]}):
    if en_tabla_nueva(k): continue
    tabla, nombre = k.split('|')
    w(f"drop policy {q(D, f'select quote_ident($q${nombre}$q$)')[0][0]} on {tabla};")
for k in sorted(set(pa) - set(pd) | {k for k in pa if k in pd and pa[k] != pd[k]}):
    tabla, nombre = k.split('|')
    sch, tab = tabla.split('.')
    r = q(A, f"""select 'create policy '||quote_ident(policyname)||' on '||quote_ident(schemaname)||'.'||quote_ident(tablename)||' as '||permissive||' for '||cmd||' to '||
      (select string_agg(case when x='public' then 'public' else quote_ident(x) end, ', ') from unnest(roles) x)||
      coalesce(' using ('||qual||')','')||coalesce(' with check ('||with_check||')','')||';'
      from pg_policies where quote_ident(schemaname)=$q${sch}$q$ and quote_ident(tablename)=$q${tab}$q$ and policyname=$q${nombre}$q$""")
    w(r[0][0])
# 2. Disparadores nuevos o cambiados.
for k in sorted(set(td) - set(ta) | {k for k in ta if k in td and ta[k] != td[k]}):
    if en_tabla_nueva(k): continue
    tabla, nombre = k.split('|')
    w(f"drop trigger {nombre} on {tabla};")
for k in sorted({k for k in ta if k in td and ta[k] != td[k]} | (set(ta) - set(td))):
    tabla, nombre = k.split('|')
    w(q(A, f"select pg_get_triggerdef(oid)||';' from pg_trigger where tgrelid=$q${tabla}$q$::regclass and tgname=$q${nombre}$q$")[0][0])
# 3. Restricciones nuevas o cambiadas en tablas que ya existían (las FK primero).
nuevas_con = [k for k in (set(cd) - set(ca)) | {k for k in ca if k in cd and ca[k][0] != cd[k][0]} if not en_tabla_nueva(k)]
for k in sorted(nuevas_con, key=lambda k: (cd[k][1] != 'f', k)):
    tabla, nombre = k.split('|')
    w(f"alter table {tabla} drop constraint {nombre};")
for k in sorted(k for k in ca if k in cd and ca[k][0] != cd[k][0] or k not in cd):
    tabla, nombre = k.split('|')
    w(q(A, f"select 'alter table '||$q${tabla}$q$||' add constraint '||quote_ident(conname)||' '||pg_get_constraintdef(oid)||';' from pg_constraint where conrelid=$q${tabla}$q$::regclass and conname=$q${nombre}$q$")[0][0])
# 4. Índices nuevos en tablas que ya existían (los de restricciones ya se fueron con ellas).
con_idx = {r[0] for r in q(D, "select quote_ident(n.nspname)||'.'||quote_ident(i.relname) from pg_constraint c join pg_class i on i.oid=c.conindid join pg_namespace n on n.oid=i.relnamespace where c.conindid<>0")}
for k in sorted(set(idd) - set(ia)):
    if idd[k][1] in tablas_nuevas or k in con_idx: continue
    w(f"drop index {k};")
assert not [k for k in ia if k in idd and ia[k][0] != idd[k][0]], 'hay índices cambiados: revisar a mano'
# 5. Funciones cambiadas: texto y permisos de antes.
cambiadas = sorted(k for k in fa if k in fd and fa[k] != fd[k])
assert not (set(fa) - set(fd)), 'B1/B2 no borran funciones: si ahora sí, revisar a mano'
for f in cambiadas:
    w(q(A, f"select pg_get_functiondef($q${f}$q$::regprocedure)")[0][0].rstrip('\n') + ';')
    w(f"revoke all on function {f} from public, anon, authenticated, service_role;")
    for g in q(A, f"""select case when grantee=0 then 'public' else quote_ident(grantee::regrole::text) end from pg_proc p,
        aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where p.oid=$q${f}$q$::regprocedure and a.privilege_type='EXECUTE' and grantee<>p.proowner order by 1"""):
        w(f"grant execute on function {f} to {g[0]};")
# 6. Funciones nuevas: fuera. Sin CASCADE: si algo inesperado depende de ellas, falla y no se toca nada.
#    Las que sólo usan las tablas nuevas también se van (son de B2) y las tablas quedan sin uso.
#    Se conserva la que usa una restricción de una tabla nueva (que también se conserva): es una
#    comprobación pura de «no hay datos de tarjeta» y sigue protegiendo esa tabla.
CONSERVAR = {'private.abc_b10_payload_sin_datos_tarjeta(jsonb)'}
assert CONSERVAR <= set(fd) - set(fa)
for f in sorted(set(fd) - set(fa) - CONSERVAR):
    w(f"drop function {f};")

# Huella esperada al final: funciones de antes + las conservadas, calculada igual que en el candado.
import hashlib
LIN = """select p.oid::regprocedure::text, p.oid::regprocedure::text||'='||md5(pg_get_functiondef(p.oid))||'/'||coalesce(p.proacl::text,'') from pg_proc p
 join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p')"""
la, ld = conj(A, LIN), conj(D, LIN)
def huella(d): return hashlib.md5(';'.join(d[k][0] for k in sorted(d, key=lambda x: x.encode())).encode()).hexdigest()
assert huella(la) == 'b366c5f280f96384d7c11cc1b52e5576', 'el cálculo en Python no reproduce la huella de antes'
fin = dict(la); fin.update({k: ld[k] for k in CONSERVAR})
HUELLA_FIN = [huella(fin), str(len(fin))]

texto = f"""-- DESHACER B1 + B2 en producción (generado por herramientas/armar_deshacer_b1_b2.py)
-- Sólo para usar si, tras aplicar APLICAR_B1 y APLICAR_B2, hay que volver atrás. Aplicar sólo con autorización expresa.
-- Deshace: funciones (las cambiadas vuelven a su texto y permisos de antes; las {len(set(fd) - set(fa)) - len(CONSERVAR)} nuevas se borran;
--          se conserva {', '.join(sorted(CONSERVAR))}, que usa una tabla nueva),
--          políticas, disparadores, restricciones e índices nuevos en tablas que ya existían.
-- Conserva a propósito (para no perder datos escritos después): las {len(tablas_nuevas)} tablas nuevas y las columnas nuevas
--          ({', '.join(sorted(tablas_nuevas))};
--          y las columnas session_id, requiere_preparacion, revision y tipo_negocio). El programa antiguo no las usa.
--          precio_unitario se queda en numeric(24,8).
-- Candado de entrada: la base tiene que estar exactamente como la deja APLICAR_B2. Candado de salida: las funciones
-- (texto y permisos) vuelven a ser exactamente las de antes de B1, más la conservada.
begin;
set local check_function_bodies = off;
"""
import sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import armar_aplicar_b1_b2 as ap
texto += ap.candado('DESHACER', ap.TRAS_B2, 'antes') + '\n'
texto += '\n'.join(out) + '\n\n'
texto += f"""do $candado$
declare h text[];
begin
  select array[(select md5(string_agg(p.oid::regprocedure::text||'='||md5(pg_get_functiondef(p.oid))||'/'||coalesce(p.proacl::text,''), ';' order by p.oid::regprocedure::text collate "C")) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p')),
    (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p'))::text] into h;
  if h is distinct from array{HUELLA_FIN!r}::text[] then
    raise exception 'DESHACER (después): las funciones no han quedado como antes de B1 (más la conservada); no se deshace nada. huella=%', h;
  end if;
  raise notice 'DESHACER (después): funciones como antes de B1, más la conservada';
end
$candado$;
commit;
"""
(aqui / 'DESHACER_B1_B2_produccion.sql').write_text(texto, encoding='utf-8')
print('DESHACER_B1_B2_produccion.sql', len(texto.encode()), 'sentencias', len(out))
