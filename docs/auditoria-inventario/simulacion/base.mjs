import {readFileSync,readdirSync} from 'node:fs';
const R=new URL('../../../',import.meta.url).pathname;
const {PGlite}=await import(R+'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js');
const dir=R+'supabase/migrations/';const mig=readdirSync(dir).filter(f=>f.endsWith('.sql')).sort().map(f=>[f,readFileSync(dir+f,'utf8')]);
export function fn(nombre){let out=null,arch=null;const re=new RegExp('create\\s+(?:or\\s+replace\\s+)?function\\s+'+nombre.replace('.','\\.')+'\\s*\\(','ig');
 for(const[f,t]of mig){let m,l=[];re.lastIndex=0;while(m=re.exec(t)){const r=t.slice(m.index);const q=/\bas\s+(\$\w*\$)/i.exec(r);if(!q)continue;const e=r.indexOf(q[1],q.index+q[0].length)+q[1].length;l.push(r.slice(0,e)+';')}
  if(l.length){out=l;arch=f}}return out?{sql:out.join('\n').replace(/create\s+function/ig,'create or replace function'),arch}:null}
export const ANDAMIO=`create schema auth;create schema private;create role anon;create role authenticated;create role service_role;
create table auth.users(id uuid primary key);insert into auth.users values('00000000-0000-4000-8000-000000000001');
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('sim.uid',true),'')::uuid$$;
create function private.la_usuario_activo() returns boolean language sql stable as $$select true$$;
create function private.la_rol() returns text language sql stable as $$select coalesce(nullif(current_setting('sim.rol',true),''),'Propietario')$$;
create function private.plataforma_debe_cambiar_password() returns boolean language sql stable as $$select false$$;
create function private.la_tiene_empresa(text) returns boolean language sql stable as $$select $1='E1'$$;
create function private.la_tiene_local(text,text) returns boolean language sql stable as $$select $1='E1' and $2 in ('L1','L2')$$;
create function private.pm12_registrar_venta_espacial(text,text,text,text,numeric,numeric,numeric,bigint,jsonb) returns jsonb language sql as $$select null::jsonb$$;
create function private.pm12_revertir_venta_espacial(text,text,text) returns jsonb language sql as $$select null::jsonb$$;
create table public.almacen_kv(empresa_id text,key text,local_id text,value jsonb,primary key(empresa_id,key));
create table public.empresas(id text primary key,activo boolean);insert into public.empresas values('E1',true);
create table public.locales(id text primary key,empresa_id text,activo boolean);insert into public.locales values('L1','E1',true),('L2','E1',true);
create table public.locales_empresa(id text,empresa_id text,activo boolean);insert into public.locales_empresa values('L1','E1',true),('L2','E1',true);
create table public.caja_operaciones(operation_id text);create table public.arqueos_caja(operation_id text);create table public.arqueos_caja_anulaciones(operation_id text);create table public.devoluciones_venta(venta_operation_id text,operation_id text,empresa_id text,local_id text);create function private.pm08_bloquear_operation_id(text) returns void language sql as $$select pg_advisory_xact_lock(hashtextextended($1,0))$$;create table public.stock_espacio_activacion(empresa_id text,local_id text,estado text);
create table public.abc_stock_lineas(empresa_id text,local_id text,linea_id uuid,producto_id text,cantidad numeric,estado text);
create table public.stock_espacio_saldo(empresa_id text,local_id text,espacio_id text,producto_id text,cantidad numeric default 0,fraccionable boolean,precision_cantidad smallint,updated_at timestamptz);
create table public.catalogo_tpv_productos(empresa_id text,local_id text,producto_id text,fraccionable boolean,precision_cantidad smallint,version int default 1,updated_at timestamptz);`;
const TIPOS="('VENTA','RECEPCION','REVERSO','TRASLADO_INTERNO','TRASLADO_ENTRE_LOCALES','DEVOLUCION_CLIENTE','DEVOLUCION_PROVEEDOR','INVENTARIO_PM12','MERMA_COMANDA','SALIDA_MANUAL','PRODUCCION')"; /* PRODUCCION: INV-01 */
export function sqlBase(){let ddl=mig.find(m=>m[0].startsWith('20260904135838'))[1];ddl=ddl.slice(0,ddl.indexOf('drop policy if exists'));ddl=ddl.replaceAll("('VENTA','REVERSO','TRASLADO_INTERNO')",TIPOS);
 let s=ANDAMIO+ddl+"alter table public.stock_ubicacion add column unidad text;"+`create view public.stock_estado as select empresa_id,local_id,producto_id,almacen,piso,round(almacen+piso,6) total,minimo,round(almacen+piso,6)<minimo bajo_minimo,fraccionable,precision_cantidad,updated_at,local_operable from public.stock_ubicacion;`;
 s=s.replace(/;\s*$/,';');const F=['private.pm07_puede_gestionar_stock','private.pm07_puede_vender','private.pm08_validar_operation_id','private.pm07_numero_catalogo','private.pm07_inicializar_stock_desde_productos_kv','public.registrar_entrada_stock','private.registrar_salida_stock','public.registrar_salida_stock','public.registrar_venta_stock','public.revertir_venta_stock','public.trasladar_stock_interno','public.trasladar_stock_entre_locales','public.registrar_venta_stock_carrito','public.registrar_venta_stock_carrito_pm09','public.inv02_configurar_cantidades_producto','public.inv03_revertir_recepcion_stock','public.inv01_registrar_produccion','public.inv01_anular_produccion'];
 const usadas=[];s+='\nset check_function_bodies=off;\n';for(const f of F){const x=fn(f);if(!x){usadas.push(f+': NO ENCONTRADA');continue}s+=x.sql+'\n';usadas.push(f+' <- '+x.arch)}
 s+=`CREATE FUNCTION private.pm07_validar_cantidad(p_cantidad numeric, p_fraccionable boolean, p_precision smallint) RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $function$
declare v numeric;
begin
  if p_cantidad is null or p_cantidad::text in ('NaN','Infinity','-Infinity') then raise exception 'cantidad_invalida'; end if;
  v := round(p_cantidad,greatest(0,least(6,coalesce(p_precision,0))));
  if v <= 0 then raise exception 'cantidad_invalida'; end if;
  if not coalesce(p_fraccionable,false) and v <> trunc(v) then raise exception 'unidad_indivisible'; end if;
  if p_cantidad <> v then raise exception 'precision_cantidad_excedida'; end if;
  return v;
end; $function$;
create function private.pm09_bloquear_operation_id_stock(t text) returns text language plpgsql as $q$begin perform pg_advisory_xact_lock(hashtextextended(t,0)); return t; end$q$;
create trigger t after insert or update on public.almacen_kv for each row execute function private.pm07_inicializar_stock_desde_productos_kv();`;return{s,usadas}}
export async function abrir(){const db=new PGlite();const{s,usadas}=sqlBase();await db.exec(s);await db.exec("select set_config('sim.uid','00000000-0000-4000-8000-000000000001',false)");return{db,usadas}}
