#!/bin/bash
# foto.sh <base> <prefijo>: saca el catálogo y las funciones de una base local, en el mismo formato que las de Supabase.
D=/tmp/claude-0/s/355538038446/scratchpad/igual
psql -h /tmp -p 54329 -U postgres -d "$1" -At -f $D/catalogo.sql > $D/$2_cat.json
psql -h /tmp -p 54329 -U postgres -d "$1" -At -c "select json_agg(json_build_object('sig',p.oid::regprocedure::text,'md5',md5(pg_get_functiondef(p.oid)),'def',pg_get_functiondef(p.oid)) order by p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind in ('f','p')" > $D/$2_funcs.json
