with ns as (select oid, nspname from pg_namespace where nspname in ('public','private')),
rels as (select c.oid, n.nspname, c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity, c.relacl::text acl
           from pg_class c join ns n on n.oid=c.relnamespace where c.relkind in ('r','p','v','m','S'))
select json_build_object(
 'extensions',(select json_agg(json_build_object('name',e.extname,'version',e.extversion,'schema',n.nspname) order by e.extname) from pg_extension e join pg_namespace n on n.oid=e.extnamespace),
 'enums',(select json_agg(json_build_object('schema',n.nspname,'name',t.typname,'labels',(select json_agg(enumlabel order by enumsortorder) from pg_enum where enumtypid=t.oid))) from pg_type t join ns n on n.oid=t.typnamespace where t.typtype='e'),
 'composites',(select json_agg(json_build_object('schema',n.nspname,'name',t.typname,'cols',(select json_agg(json_build_object('n',a.attname,'t',format_type(a.atttypid,a.atttypmod)) order by a.attnum) from pg_attribute a where a.attrelid=t.typrelid and a.attnum>0 and not a.attisdropped))) from pg_type t join ns n on n.oid=t.typnamespace join pg_class c on c.oid=t.typrelid where t.typtype='c' and c.relkind='c'),
 'domains',(select json_agg(json_build_object('schema',n.nspname,'name',t.typname,'base',format_type(t.typbasetype,t.typtypmod),'notnull',t.typnotnull,'checks',(select json_agg(pg_get_constraintdef(oid)) from pg_constraint where contypid=t.oid))) from pg_type t join ns n on n.oid=t.typnamespace where t.typtype='d'),
 'sequences',(select json_agg(json_build_object('schema',s.schemaname,'name',s.sequencename,'type',s.data_type::text,'start',s.start_value,'inc',s.increment_by,'min',s.min_value,'max',s.max_value,'cycle',s.cycle,'acl',r.acl,
     'owned',(select json_build_object('table',tc.relname,'col',a.attname) from pg_depend d join pg_class tc on tc.oid=d.refobjid join pg_attribute a on a.attrelid=d.refobjid and a.attnum=d.refobjsubid where d.objid=r.oid and d.deptype in ('a','i') and d.classid='pg_class'::regclass limit 1)))
   from pg_sequences s join rels r on r.nspname=s.schemaname and r.relname=s.sequencename),
 'tables',(select json_agg(json_build_object('schema',r.nspname,'name',r.relname,'kind',r.relkind,'rls',r.relrowsecurity,'force_rls',r.relforcerowsecurity,'acl',r.acl,
     'cols',(select json_agg(json_build_object('n',a.attname,'t',format_type(a.atttypid,a.atttypmod),'nn',a.attnotnull,'def',pg_get_expr(ad.adbin,ad.adrelid),'id',a.attidentity,'gen',a.attgenerated,'acl',a.attacl::text,'coll',case when a.attcollation<>0 and a.attcollation<>100 then (select collname from pg_collation where oid=a.attcollation) end) order by a.attnum)
              from pg_attribute a left join pg_attrdef ad on ad.adrelid=a.attrelid and ad.adnum=a.attnum where a.attrelid=r.oid and a.attnum>0 and not a.attisdropped),
     'cons',(select json_agg(json_build_object('n',conname,'t',contype,'def',pg_get_constraintdef(oid),'deferrable',condeferrable,'deferred',condeferred) order by contype desc, conname) from pg_constraint where conrelid=r.oid),
     'idx',(select json_agg(pg_get_indexdef(i.indexrelid) order by pg_get_indexdef(i.indexrelid)) from pg_index i where i.indrelid=r.oid and not exists(select 1 from pg_constraint k where k.conindid=i.indexrelid and k.conrelid=r.oid)),
     'partof',(select pn.nspname||'.'||pc.relname from pg_inherits h join pg_class pc on pc.oid=h.inhparent join pg_namespace pn on pn.oid=pc.relnamespace where h.inhrelid=r.oid),
     'partbound',(select pg_get_expr(c.relpartbound,c.oid) from pg_class c where c.oid=r.oid),
     'partkey',(case when r.relkind='p' then pg_get_partkeydef(r.oid) end)
   ) order by r.nspname, r.relname) from rels r where r.relkind in ('r','p')),
 'views',(select json_agg(json_build_object('schema',r.nspname,'name',r.relname,'kind',r.relkind,'def',pg_get_viewdef(r.oid),'acl',r.acl,'opts',(select reloptions from pg_class where oid=r.oid)) order by r.nspname,r.relname) from rels r where r.relkind in ('v','m')),
 'triggers',(select json_agg(json_build_object('table',tn.nspname||'.'||tc.relname,'name',t.tgname,'def',pg_get_triggerdef(t.oid),'enabled',t.tgenabled) order by tn.nspname,tc.relname,t.tgname)
     from pg_trigger t join pg_class tc on tc.oid=t.tgrelid join pg_namespace tn on tn.oid=tc.relnamespace join pg_proc p on p.oid=t.tgfoid join pg_namespace pn on pn.oid=p.pronamespace
     where not t.tgisinternal and (tn.nspname in ('public','private') or pn.nspname in ('public','private'))),
 'policies',(select json_agg(json_build_object('schema',schemaname,'table',tablename,'name',policyname,'permissive',permissive,'roles',roles,'cmd',cmd,'qual',qual,'check',with_check) order by schemaname,tablename,policyname) from pg_policies where schemaname in ('public','private','storage')),
 'func_acl',(select json_agg(json_build_object('sig',p.oid::regprocedure::text,'acl',p.proacl::text,'owner',pg_get_userbyid(p.proowner)) order by 1) from pg_proc p join ns n on n.oid=p.pronamespace where p.prokind in ('f','p','a','w')),
 'schema_acl',(select json_agg(json_build_object('name',nspname,'acl',nspacl::text,'owner',pg_get_userbyid(nspowner))) from pg_namespace where nspname in ('public','private')),
 'default_acl',(select json_agg(json_build_object('role',pg_get_userbyid(defaclrole),'schema',(select nspname from pg_namespace where oid=defaclnamespace),'type',defaclobjtype,'acl',defaclacl::text)) from pg_default_acl),
 'auth_users_cols',(select json_agg(json_build_object('n',column_name,'t',data_type) order by ordinal_position) from information_schema.columns where table_schema='auth' and table_name='users'),
 'roles',(select json_agg(rolname order by rolname) from pg_roles where rolname not like 'pg\_%'),
 'storage_buckets',(select json_agg(json_build_object('id',id,'public',public)) from storage.buckets)
) catalogo;
