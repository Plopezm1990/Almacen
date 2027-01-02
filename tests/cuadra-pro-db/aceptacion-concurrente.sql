-- Pruebas P0 de aceptación SIMULTÁNEA de propuestas, con dos conexiones reales
-- (dblink) contra el mismo PostgreSQL desechable. Se ejecuta después de
-- aceptacion-propuesta.sql, que crea el esquema cptest y los datos inventados.
-- Variables psql: :socket y :puerto (las pasa run-postgres.sh).

\set ON_ERROR_STOP on
set client_min_messages = warning;
create extension if not exists dblink;
truncate cptest.resultados;
create table cptest.ids(clave text primary key, valor uuid not null);
create function cptest.id(p text) returns uuid language sql as $$ select valor from cptest.ids where clave=p $$;
select set_config('cptest.conexion', format('host=%s port=%s dbname=cuadra_test user=postgres', :'socket', :'puerto'), false) is not null as conexion_preparada;

create function cptest.abrir(p_nombre text) returns void language plpgsql as $$
begin
  perform dblink_connect(p_nombre, current_setting('cptest.conexion'));
  perform dblink_exec(p_nombre, 'set request.jwt.claims = '
    '''{"sub":"00000000-0000-4000-8000-0000000000e1","role":"authenticated","aal":"aal1"}''');
  perform dblink_exec(p_nombre, 'set role authenticated');
end $$;

-- Lanza la aceptación en segundo plano y devuelve enseguida.
create function cptest.aceptar_async(p_nombre text, p_propuesta uuid, p_op uuid) returns void language plpgsql as $$
begin
  perform dblink_send_query(p_nombre, format('select public.cp_aceptar_propuesta(%L,%L)::text', p_propuesta, p_op));
end $$;

-- Recoge el resultado: el JSON devuelto o {"error": mensaje remoto}.
create function cptest.recoger(p_nombre text) returns jsonb language plpgsql as $$
declare r text;
begin
  begin
    select t.r into r from dblink_get_result(p_nombre) as t(r text);
  exception when others then
    perform dblink_disconnect(p_nombre);
    return jsonb_build_object('error', sqlerrm);
  end;
  perform dblink_disconnect(p_nombre);
  return r::jsonb;
end $$;

-- Espera (máx. 3 s) hasta ver la segunda conexión bloqueada en un cerrojo.
create function cptest.espera_bloqueada(p_nombre text) returns boolean language plpgsql as $$
begin
  for i in 1..30 loop
    perform pg_sleep(0.1);
    if exists(select 1 from pg_stat_activity where wait_event_type='Lock'
               and query like '%cp_aceptar_propuesta%' and pid<>pg_backend_pid()) then
      return dblink_is_busy(p_nombre)=1;
    end if;
  end loop;
  return false;
end $$;

-- ============================================================
-- C1. Dos propuestas distintas sobre la misma revisión.
--     A acepta dentro de una transacción abierta; B espera; A confirma;
--     B debe rechazarse por revisión obsoleta. Solo hay una versión nueva.
-- ============================================================
-- Preparación confirmada antes de abrir las otras conexiones.
do $t$
declare w date:='2027-03-01'; a jsonb;
begin
  perform cptest.base(w);
  a := cptest.actuales(w);
  insert into cptest.ids values ('c1p',cptest.proponer(w,a,cptest.alcance(w,1,1))),
    ('c1q',cptest.proponer(w,cptest.editar(a,'e1',w+1,jsonb_build_object('tramos',(cptest.turno('e1',w+1,'07:00','15:00'))->'tramos')),
                       cptest.alcance(w,1,1)));
end $t$;
do $t$
declare w date:='2027-03-01'; p uuid:=cptest.id('c1p'); q uuid:=cptest.id('c1q'); ra text; rb jsonb; bloqueada boolean;
begin
  perform cptest.abrir('ca'); perform cptest.abrir('cb');
  perform dblink_exec('ca','begin');
  select t.r into ra from dblink('ca', format('select public.cp_aceptar_propuesta(%L,%L)::text',p,gen_random_uuid())) as t(r text);
  perform cptest.aceptar_async('cb',q,gen_random_uuid());
  bloqueada := cptest.espera_bloqueada('cb');
  perform dblink_exec('ca','commit');
  perform dblink_disconnect('ca');
  rb := cptest.recoger('cb');
  perform cptest.ok('C1 la segunda aceptación espera al cerrojo de la primera',bloqueada);
  perform cptest.ok('C1 la primera aceptación se confirma',ra::jsonb ? 'cuadranteId' and not (ra::jsonb ? 'error'),left(ra,120));
  perform cptest.ok('C1 la segunda se rechaza por revisión obsoleta',
    (rb->>'error') like '%cuadra_entradas_desactualizadas:cuadrante%',left(rb::text,200));
  perform cptest.ok('C1 solo se crea una versión y solo una propuesta queda aceptada',
    (cptest.cuadrante(w)).version_actual=2
    and (select count(*) from public.cp_propuestas where id in (p,q) and estado='aceptada')=1
    and (select estado from public.cp_propuestas where id=q)='pendiente');
end $t$;

-- ============================================================
-- C2. La misma propuesta aceptada a la vez con dos operaciones distintas.
-- ============================================================
do $t$
declare w date:='2027-03-08';
begin
  perform cptest.base(w);
  insert into cptest.ids values ('c2p',cptest.proponer(w,cptest.actuales(w),cptest.alcance(w,1,1)));
end $t$;
do $t$
declare w date:='2027-03-08'; p uuid:=cptest.id('c2p'); ra text; rb jsonb;
begin
  perform cptest.abrir('ca'); perform cptest.abrir('cb');
  perform dblink_exec('ca','begin');
  select t.r into ra from dblink('ca', format('select public.cp_aceptar_propuesta(%L,%L)::text',p,gen_random_uuid())) as t(r text);
  perform cptest.aceptar_async('cb',p,gen_random_uuid());
  perform cptest.ok('C2 la segunda espera a la primera',cptest.espera_bloqueada('cb'));
  perform dblink_exec('ca','commit');
  perform dblink_disconnect('ca');
  rb := cptest.recoger('cb');
  perform cptest.ok('C2 la segunda operación se rechaza como ya aceptada',
    (rb->>'error') like '%cuadra_propuesta_ya_aceptada%',left(rb::text,200));
  perform cptest.ok('C2 una sola versión nueva',(cptest.cuadrante(w)).version_actual=2);
end $t$;

-- ============================================================
-- C3. Reintento simultáneo de la misma operación: mismo resultado, una versión.
-- ============================================================
do $t$
declare w date:='2027-03-15';
begin
  perform cptest.base(w);
  insert into cptest.ids values ('c3p',cptest.proponer(w,cptest.actuales(w),cptest.alcance(w,1,1)));
end $t$;
do $t$
declare w date:='2027-03-15'; p uuid:=cptest.id('c3p'); op uuid:=gen_random_uuid(); ra text; rb jsonb;
begin
  perform cptest.abrir('ca'); perform cptest.abrir('cb');
  perform dblink_exec('ca','begin');
  select t.r into ra from dblink('ca', format('select public.cp_aceptar_propuesta(%L,%L)::text',p,op)) as t(r text);
  perform cptest.aceptar_async('cb',p,op);
  perform cptest.ok('C3 el reintento espera a la primera',cptest.espera_bloqueada('cb'));
  perform dblink_exec('ca','commit');
  perform dblink_disconnect('ca');
  rb := cptest.recoger('cb');
  perform cptest.ok('C3 el reintento devuelve el mismo resultado',rb = ra::jsonb,left(rb::text,200));
  perform cptest.ok('C3 una sola versión nueva',(cptest.cuadrante(w)).version_actual=2);
end $t$;

-- ============================================================
-- C4. Guardado manual simultáneo con la aceptación: la aceptación espera y,
--     si el guardado manual gana, se rechaza por revisión obsoleta.
-- ============================================================
do $t$
declare w date:='2027-03-22';
begin
  perform cptest.base(w);
  insert into cptest.ids values ('c4p',cptest.proponer(w,cptest.actuales(w),cptest.alcance(w,1,1)));
end $t$;
do $t$
declare w date:='2027-03-22'; a jsonb:=cptest.actuales(w); p uuid:=cptest.id('c4p'); q uuid:=(cptest.cuadrante(w)).id; rb jsonb;
begin
  perform cptest.abrir('ca'); perform cptest.abrir('cb');
  perform dblink_exec('ca','begin');
  perform t.r from dblink('ca', format('select public.cp_guardar_borrador(%L,%L,%L::date,%L::date,%L::uuid,1,%L::jsonb)::text',
    'emp_test','loc_test',w,w+6,q,a)) as t(r text);
  perform cptest.aceptar_async('cb',p,gen_random_uuid());
  perform cptest.ok('C4 la aceptación espera al guardado manual',cptest.espera_bloqueada('cb'));
  perform dblink_exec('ca','commit');
  perform dblink_disconnect('ca');
  rb := cptest.recoger('cb');
  perform cptest.ok('C4 la aceptación se rechaza por revisión obsoleta',
    (rb->>'error') like '%cuadra_entradas_desactualizadas:cuadrante%',left(rb::text,200));
  perform cptest.ok('C4 la propuesta sigue pendiente',(select estado from public.cp_propuestas where id=p)='pendiente');
end $t$;

select case when ok then 'ok' else 'FALLA' end as resultado, caso, coalesce(detalle,'') as detalle
  from cptest.resultados order by n;
do $fin$
declare v_fallos int; v_total int;
begin
  select count(*) filter (where not ok), count(*) into v_fallos, v_total from cptest.resultados;
  if v_fallos > 0 then raise exception 'cuadra_p0_concurrencia_fallos_%_de_%', v_fallos, v_total; end if;
  raise notice 'cuadra_p0_concurrencia_ok_%', v_total;
end $fin$;
