"""Genera el SQL que reconstruye en local el esquema de public/private de una base Supabase,
a partir del catálogo y las funciones extraídos (solo lectura)."""
import json,sys
cat=json.load(open(sys.argv[1])); funcs=json.load(open(sys.argv[2])); out=open(sys.argv[3],'w')
def w(s): out.write(s.rstrip()+'\n')
def q(s): return "'"+s.replace("'","''")+"'"
def ident(n): return '"'+n.replace('"','""')+'"'
w('-- 0. Andamio Supabase (roles, esquemas auth/storage/extensions)')
w("\\set ON_ERROR_STOP 1")
for r in cat['roles']:
    if r=='postgres': continue
    w(f"do $$ begin if not exists (select 1 from pg_roles where rolname={q(r)}) then create role {ident(r)} nologin; end if; end $$;")
w("alter role service_role bypassrls; grant anon, authenticated, service_role to authenticator;")
w("create schema if not exists extensions; create schema if not exists vault; create schema if not exists auth; create schema if not exists storage; create schema if not exists private;")
for e in cat['extensions']:
    if e['name'] in ('plpgsql','supabase_vault'): continue
    w(f'create extension if not exists {ident(e["name"])} schema {e["schema"]};')
w("do $$ begin execute format('alter database %I set search_path = \"$user\", public, extensions', current_database()); end $$;")
w("set search_path = \"$user\", public, extensions;")
cols=',\n  '.join(f'{ident(c["n"])} {c["t"]}' for c in cat['auth_users_cols'])
w(f"create table auth.users (\n  {cols},\n  primary key (id));")
w("""create function auth.uid() returns uuid language sql stable as $$ select nullif(coalesce(current_setting('request.jwt.claim.sub', true), (nullif(current_setting('request.jwt.claims', true),'')::jsonb ->> 'sub')),'')::uuid $$;
create function auth.role() returns text language sql stable as $$ select nullif(coalesce(current_setting('request.jwt.claim.role', true), (nullif(current_setting('request.jwt.claims', true),'')::jsonb ->> 'role')),'')::text $$;
create function auth.email() returns text language sql stable as $$ select nullif(coalesce(current_setting('request.jwt.claim.email', true), (nullif(current_setting('request.jwt.claims', true),'')::jsonb ->> 'email')),'')::text $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim', true), ''), nullif(current_setting('request.jwt.claims', true), ''))::jsonb $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text not null, owner uuid, public boolean default false, created_at timestamptz default now(), updated_at timestamptz default now(), file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid, created_at timestamptz default now(), updated_at timestamptz default now(), last_accessed_at timestamptz default now(), metadata jsonb, path_tokens text[] generated always as (string_to_array(name, '/')) stored, version text, owner_id text, user_metadata jsonb);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'),1)-1] $$;
create function storage.filename(name text) returns text language sql immutable as $$ select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'),1)] $$;
grant usage on schema storage to anon, authenticated, service_role;
grant all on all tables in schema storage to anon, authenticated, service_role;""")
for b in cat['storage_buckets'] or []:
    w(f"insert into storage.buckets(id,name,public) values ({q(b['id'])},{q(b['id'])},{str(b['public']).lower()});")
for e in cat['enums'] or []:
    w(f"create type {e['schema']}.{ident(e['name'])} as enum ({','.join(q(l) for l in e['labels'])});")
for c in cat['composites'] or []:
    w(f"create type {c['schema']}.{ident(c['name'])} as ({', '.join(ident(x['n'])+' '+x['t'] for x in c['cols'])});")
for d in cat['domains'] or []:
    w(f"create domain {d['schema']}.{ident(d['name'])} as {d['base']}{' not null' if d['notnull'] else ''} {' '.join(d['checks'] or [])};")
w('-- 1. Secuencias (las de columnas identidad las crea la propia columna)')
identidad={(t['schema'],t['name'],c['n']) for t in cat['tables'] for c in t['cols'] if c['id']}
for s in cat['sequences'] or []:
    o=s['owned']
    if o and (s['schema'],o['table'],o['col']) in identidad: continue
    lim={'bigint':2**63-1,'integer':2**31-1,'smallint':2**15-1}[s['type']]
    mx='' if abs(int(s['max']))>=lim*0.999 else f" maxvalue {int(s['max'])}"
    mn='' if int(s['min'])==1 else f" minvalue {int(s['min'])}"
    w(f"create sequence {s['schema']}.{ident(s['name'])} as {s['type']} increment {s['inc']}{mn}{mx} start {int(s['start'])}{' cycle' if s['cycle'] else ''};")
w('-- 2. Tablas (sin valores por defecto ni restricciones)')
tabs=sorted(cat['tables'],key=lambda t:(t['partof'] is not None, t['schema'], t['name']))
for t in tabs:
    fq=f"{t['schema']}.{ident(t['name'])}"
    if t['partof']:
        w(f"create table {fq} partition of {t['partof']} {t['partbound']};"); continue
    defs=[]
    for c in t['cols']:
        s=f"{ident(c['n'])} {c['t']}"
        if c['coll']: s+=f' collate "{c["coll"]}"'
        if c['gen']=='s': s+=f" generated always as ({c['def']}) stored"
        if c['id']=='a': s+=' generated always as identity'
        if c['id']=='d': s+=' generated by default as identity'
        if c['nn']: s+=' not null'
        defs.append(s)
    w(f"create table {fq} (\n  "+',\n  '.join(defs)+f"\n){' partition by '+t['partkey'] if t['partkey'] else ''};")
w('-- 3. Funciones')
w('set check_function_bodies = off;')
for f in funcs:
    w(f['def'].rstrip()+';')
w('reset check_function_bodies;')
w('-- 4. Valores por defecto y propiedad de secuencias')
for t in tabs:
    fq=f"{t['schema']}.{ident(t['name'])}"
    for c in t['cols']:
        if c['def'] is not None and c['gen']!='s' and not c['id']:
            w(f"alter table {fq} alter column {ident(c['n'])} set default {c['def']};")
for s in cat['sequences'] or []:
    o=s['owned']
    if o and (s['schema'],o['table'],o['col']) not in identidad:
        w(f"alter sequence {s['schema']}.{ident(s['name'])} owned by {s['schema']}.{ident(o['table'])}.{ident(o['col'])};")
w('-- 5. Restricciones salvo claves ajenas, luego índices, luego claves ajenas')
orden={'p':0,'u':1,'x':2,'c':3,'t':4,'f':5}
cons=sorted([(orden.get(c['t'],9),t,c) for t in tabs for c in (t['cons'] or [])],key=lambda x:(x[0],x[1]['schema'],x[1]['name'],x[2]['n']))
for o,t,c in cons:
    if c['t']!='f': w(f"alter table {t['schema']}.{ident(t['name'])} add constraint {ident(c['n'])} {c['def']};")
for t in tabs:
    for i in t['idx'] or []: w(i+';')
for o,t,c in cons:
    if c['t']=='f': w(f"alter table {t['schema']}.{ident(t['name'])} add constraint {ident(c['n'])} {c['def']};")
w('-- 7. Vistas')
for v in cat['views'] or []:
    kw='materialized view' if v['kind']=='m' else 'view'
    opts=f" with ({', '.join(v['opts'])})" if v['opts'] else ''
    w(f"create {kw} {v['schema']}.{ident(v['name'])}{opts} as {v['def'].rstrip().rstrip(';')};")
w('-- 8. Disparadores')
for tr in cat['triggers'] or []:
    w(tr['def']+';')
    if tr['enabled']=='D': w(f"alter table {tr['table']} disable trigger {ident(tr['name'])};")
w('-- 9. Seguridad por filas y políticas')
for t in tabs:
    fq=f"{t['schema']}.{ident(t['name'])}"
    if t['rls']: w(f"alter table {fq} enable row level security;")
    if t['force_rls']: w(f"alter table {fq} force row level security;")
for p in cat['policies'] or []:
    roles=', '.join('public' if r=='public' else ident(r) for r in p['roles'])
    s=f"create policy {ident(p['name'])} on {p['schema']}.{ident(p['table'])} as {p['permissive'].lower()} for {p['cmd'].lower()} to {roles}"
    if p['qual']: s+=f" using ({p['qual']})"
    if p['check']: s+=f" with check ({p['check']})"
    w(s+';')
w('-- 10. Permisos exactos (se copian los ACL tal cual, incluido quién concedió)')
def acl(v): return 'NULL' if v is None else q(v)+'::aclitem[]'
for t in tabs:
    w(f"update pg_class set relacl={acl(t['acl'])} where oid='{t['schema']}.{ident(t['name'])}'::regclass;")
    for c in t['cols']:
        if c['acl']: w(f"update pg_attribute set attacl={acl(c['acl'])} where attrelid='{t['schema']}.{ident(t['name'])}'::regclass and attname={q(c['n'])};")
for v in cat['views'] or []:
    w(f"update pg_class set relacl={acl(v['acl'])} where oid='{v['schema']}.{ident(v['name'])}'::regclass;")
for s in cat['sequences'] or []:
    w(f"update pg_class set relacl={acl(s['acl'])} where oid='{s['schema']}.{ident(s['name'])}'::regclass;")
for f in cat['func_acl'] or []:
    w(f"update pg_proc set proacl={acl(f['acl'])} where oid={q(f['sig'])}::regprocedure;")
for n in cat['schema_acl']:
    w(f"update pg_namespace set nspacl={acl(n['acl'])} where nspname={q(n['name'])};")
w('-- 11. Permisos por defecto del rol postgres (afectan a lo que creen las migraciones)')
for d in cat['default_acl'] or []:
    if d['role']!='postgres': continue
    kind={'r':'tables','S':'sequences','f':'functions'}[d['type']]
    sch=f" in schema {d['schema']}" if d['schema'] else ''
    w(f"""do $d$ declare r record; begin
  execute 'alter default privileges for role postgres{sch} revoke all on {kind} from public, anon, authenticated, service_role';
  for r in select a.grantee, a.privilege_type, a.is_grantable from aclexplode({acl(d['acl'])}) a where a.grantee <> 'postgres'::regrole loop
    execute format('alter default privileges for role postgres{sch} grant %s on {kind} to %s%s', r.privilege_type,
      case when r.grantee=0 then 'public' else quote_ident(r.grantee::regrole::text) end, case when r.is_grantable then ' with grant option' else '' end);
  end loop; end $d$;""")
out.close()
