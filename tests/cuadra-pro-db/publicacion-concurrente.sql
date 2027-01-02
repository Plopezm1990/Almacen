-- CUADRA PRO · Fase 5: dos publicaciones SIMULTÁNEAS del mismo cuadrante, con dos conexiones
-- reales (dblink) contra el mismo PostgreSQL desechable. Solo en PostgreSQL (no en PGlite).
-- Se ejecuta después de publicacion-fase5.sql, que crea el esquema cppub y los datos inventados.
-- Variables psql: :socket y :puerto (las pasa run-postgres.sh).

\set ON_ERROR_STOP on
set client_min_messages = warning;
create extension if not exists dblink;
truncate cppub.resultados;
select set_config('cppub.conexion', format('host=%s port=%s dbname=cuadra_test user=postgres', :'socket', :'puerto'), false) is not null as conexion_preparada;

create function cppub.abrir(p_nombre text, p_usuario text) returns void language plpgsql as $$
begin
  perform dblink_connect(p_nombre, current_setting('cppub.conexion'));
  perform dblink_exec(p_nombre, format('set request.jwt.claims = %L',
    json_build_object('sub',cppub.uid(p_usuario)::text,'role','authenticated','aal','aal1')::text));
  perform dblink_exec(p_nombre, 'set role authenticated');
end $$;
create function cppub.publicar_sql(p_cuadrante uuid, p_rev int, p_op uuid) returns text language sql as $$
  select format('select public.cp_publicar_cuadrante(%L,%L,%L::uuid,%s,%L::uuid)::text','emp_pub','loc_p',p_cuadrante,p_rev,p_op)
$$;
create function cppub.recoger(p_nombre text) returns jsonb language plpgsql as $$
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
create function cppub.espera_bloqueada(p_nombre text) returns boolean language plpgsql as $$
begin
  for i in 1..30 loop
    perform pg_sleep(0.1);
    if exists(select 1 from pg_stat_activity where wait_event_type='Lock'
               and query like '%cp_publicar_cuadrante%' and pid<>pg_backend_pid()) then
      return dblink_is_busy(p_nombre)=1;
    end if;
  end loop;
  return false;
end $$;

-- Preparación confirmada: un borrador válido de la semana w+21.
do $t$
declare w date := (date_trunc('week', current_date)::date + 35 + 21); r jsonb;
begin
  r := cppub.guardar('c1','loc_p',w, jsonb_build_array(cppub.t('pub_a',w,'09:00','13:00')));
  if not coalesce((r->>'validoParaPublicar')::boolean,false) then raise exception 'cuadra_fase5_concurrencia_preparacion_%', r; end if;
end $t$;

-- Q1. El Encargado y el Propietario publican a la vez, con operaciones distintas.
do $t$
declare w date := (date_trunc('week', current_date)::date + 35 + 21); q public.cp_cuadrantes; ra text; rb jsonb; bloqueada boolean;
begin
  q := cppub.q('loc_p', w);
  perform cppub.abrir('ka','c1'); perform cppub.abrir('kb','p1');
  perform dblink_exec('ka','begin');
  select t.r into ra from dblink('ka', cppub.publicar_sql(q.id,1,gen_random_uuid())) as t(r text);
  perform dblink_send_query('kb', cppub.publicar_sql(q.id,1,gen_random_uuid()));
  bloqueada := cppub.espera_bloqueada('kb');
  perform dblink_exec('ka','commit');
  perform dblink_disconnect('ka');
  rb := cppub.recoger('kb');
  perform cppub.ok('Q1 la segunda publicación espera al cerrojo de la primera', bloqueada);
  perform cppub.ok('Q1 la primera publica', (ra::jsonb->>'publicado')::boolean, left(ra,200));
  perform cppub.ok('Q1 la segunda ve la versión ya publicada y no publica otra vez',
    rb->>'error' like '%cuadra_version_ya_publicada%', left(rb::text,200));
  perform cppub.ok('Q1 una sola publicación, un solo aviso y una sola versión publicada',
    (select count(*) from public.cp_publicaciones where cuadrante_id=q.id)=1
    and (select count(*) from public.cp_avisos_cuadrante where cuadrante_id=q.id)=1
    and (select count(*) from public.cp_versiones where cuadrante_id=q.id and estado='publicada')=1);
end $t$;

-- Q2. La misma operación enviada dos veces a la vez (doble clic): las dos dicen publicado,
--     la segunda como repetición, y solo queda una publicación.
do $t$
declare w date := (date_trunc('week', current_date)::date + 35 + 28); r jsonb;
begin
  r := cppub.guardar('c1','loc_p',w, jsonb_build_array(cppub.t('pub_a',w,'09:00','13:00')));
  if not coalesce((r->>'validoParaPublicar')::boolean,false) then raise exception 'cuadra_fase5_concurrencia_preparacion_%', r; end if;
end $t$;
do $t$
declare w date := (date_trunc('week', current_date)::date + 35 + 28); q public.cp_cuadrantes; op uuid := gen_random_uuid();
        ra text; rb jsonb;
begin
  q := cppub.q('loc_p', w);
  perform cppub.abrir('ka','c1'); perform cppub.abrir('kb','c1');
  perform dblink_exec('ka','begin');
  select t.r into ra from dblink('ka', cppub.publicar_sql(q.id,1,op)) as t(r text);
  perform dblink_send_query('kb', cppub.publicar_sql(q.id,1,op));
  perform cppub.ok('Q2 la repetición espera a la primera', cppub.espera_bloqueada('kb'));
  perform dblink_exec('ka','commit');
  perform dblink_disconnect('ka');
  rb := cppub.recoger('kb');
  perform cppub.ok('Q2 la repetición devuelve el mismo resultado',
    (rb->>'publicado')::boolean and (rb->>'idempotente')::boolean and rb->>'publicadoAt'=ra::jsonb->>'publicadoAt', left(rb::text,200));
  perform cppub.ok('Q2 una sola publicación', (select count(*) from public.cp_publicaciones where cuadrante_id=q.id)=1);
end $t$;

select case when ok then 'ok' else 'FALLA' end as resultado, caso, coalesce(detalle,'') as detalle
  from cppub.resultados order by n;
do $fin$
declare v_fallos int; v_total int;
begin
  select count(*) filter (where not ok), count(*) into v_fallos, v_total from cppub.resultados;
  if v_fallos > 0 or v_total < 7 then raise exception 'cuadra_fase5_concurrencia_fallos_%_de_%', v_fallos, v_total; end if;
  raise notice 'cuadra_fase5_concurrencia_ok_%', v_total;
end $fin$;
