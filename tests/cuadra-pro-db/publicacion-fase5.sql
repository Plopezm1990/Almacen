-- CUADRA PRO · Fase 5 (publicación transaccional) en PostgreSQL desechable y PGlite.
-- Se ejecuta después del preludio, la fixture, las migraciones CUADRA PRO y assertions.sql.
-- Es independiente de los demás casos. Datos inventados, con empresa y locales propios.
-- Nunca contra QA ni producción. Los valores de las reglas son de prueba.
--
-- P: publicar (permisos, revisión, comprobación en el momento, transacción, auditoría,
--    idempotencia), cambios después de publicar, avisos al equipo y lectura de «Mi cuadrante».

\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema cppub;
create table cppub.resultados (n serial primary key, caso text not null, ok boolean not null, detalle text);

create function cppub.ok(p_caso text, p_ok boolean, p_detalle text default null) returns void
language sql as $$ insert into cppub.resultados(caso,ok,detalle) values (p_caso,coalesce(p_ok,false),p_detalle) $$;

create function cppub.uid(p text) returns uuid language sql immutable as
$$ select md5('cppub:'||p)::uuid $$;

create function cppub.como(p_usuario text, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub',cppub.uid(p_usuario)::text,'role','authenticated','aal','aal1')::text, true);
  set local role authenticated;
  begin
    execute 'select ('||p_sql||')::jsonb' into r;
  exception when others then r := jsonb_build_object('error',sqlerrm);
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;

create function cppub.marco(p_desde date) returns jsonb language sql as $$
  select jsonb_build_object('vigenteDesde',p_desde,'vigenteHasta',null,
    'convenio','Convenio de prueba de hostelería','convenioCodigo','PRUEBA-0005',
    'categoriaCentro','Cafetería de prueba','plantillaCentro',6,
    'contratosRevisados',true,'otrasCondicionesRevisadas',true,
    'fuente','Texto de prueba revisado por la gestoría de prueba','estado','confirmado')
$$;
create function cppub.regla(p_codigo text, p_param jsonb, p_desde date, p_extra jsonb default '{}'::jsonb) returns jsonb language sql as $$
  select jsonb_build_object('codigo',p_codigo,'ambito','legal','aplicabilidad','verificada','parametros',p_param,
    'fuente','Norma de prueba','articulo','art. de prueba','vigenteDesde',p_desde,'vigenteHasta',null) || p_extra
$$;
create function cppub.tramo(p_fecha date, p_desde text, p_hasta text, p_pausa int default 0) returns jsonb language sql as $$
  select jsonb_build_object('inicioLocal',p_fecha::text||'T'||p_desde||':00',
    'finLocal',(case when p_hasta < p_desde then p_fecha+1 else p_fecha end)::text||'T'||p_hasta||':00',
    'pausaMinutos',p_pausa,'pausaRemunerada',false,'aportaCobertura',true,'puestoId','barra')
$$;
create function cppub.t(p_emp text, p_fecha date, p_desde text, p_hasta text, p_pausa int default 0) returns jsonb language sql as $$
  select jsonb_build_object('empleadoId',p_emp,'fecha',p_fecha,'estado','asignado','bloqueado',false,
    'tramos',jsonb_build_array(cppub.tramo(p_fecha,p_desde,p_hasta,p_pausa)))
$$;
create function cppub.q(p_local text, p_ini date) returns public.cp_cuadrantes language sql as $$
  select * from public.cp_cuadrantes where empresa_id='emp_pub' and local_id=p_local and fecha_inicio=p_ini
$$;
create function cppub.guardar(p_usuario text, p_local text, p_ini date, p_asig jsonb) returns jsonb language plpgsql as $$
declare c public.cp_cuadrantes%rowtype;
begin
  c := cppub.q(p_local, p_ini);
  return cppub.como(p_usuario, format('public.cp_guardar_borrador(%L,%L,%L::date,%L::date,%L::uuid,%s,%L::jsonb)',
    'emp_pub',p_local,p_ini,p_ini+6,c.id,coalesce(c.version_actual,0),p_asig));
end $$;
create function cppub.publicar(p_usuario text, p_local text, p_cuadrante uuid, p_rev int, p_op uuid) returns jsonb language sql as $$
  select cppub.como(p_usuario, format('public.cp_publicar_cuadrante(%L,%L,%L::uuid,%s,%L::uuid)',
    'emp_pub',p_local,p_cuadrante,coalesce(p_rev::text,'null'),p_op))
$$;
create function cppub.leer(p_usuario text, p_local text, p_ini date) returns jsonb language sql as $$
  select cppub.como(p_usuario, format('public.cp_leer_cuadrante(%L,%L,%L::date,%L::date)','emp_pub',p_local,p_ini,p_ini+6))
$$;
create function cppub.mio(p_usuario text, p_ini date) returns jsonb language sql as $$
  select cppub.como(p_usuario, format('public.cp_leer_mi_cuadrante_publicado(%L::date,%L::date,null)',p_ini,p_ini+6))
$$;
create function cppub.marcar(p_usuario text, p_ids uuid[]) returns jsonb language sql as $$
  select cppub.como(p_usuario, format('public.cp_marcar_avisos_cuadrante_leidos(%L::uuid[])',p_ids))
$$;
create function cppub.version(p_cuadrante uuid, p_numero int) returns public.cp_versiones language sql as $$
  select * from public.cp_versiones where cuadrante_id=p_cuadrante and numero=p_numero
$$;
create function cppub.codigos(r jsonb) returns text language sql as $$
  select coalesce(r->>'error', string_agg((c->>'codigo')||':'||coalesce(c->>'severidad','?')||':'||coalesce(c->>'empleadoId',''),', '))
    from jsonb_array_elements(coalesce(r->'conflictos',r->'validacion'->'conflictos','[]'::jsonb)) c
$$;
create function cppub.aviso(r jsonb, p_codigo text, p_emp text) returns jsonb language sql as $$
  select c from jsonb_array_elements(coalesce(r->'conflictos','[]'::jsonb)) c
   where c->>'codigo'=p_codigo and c->>'empleadoId'=p_emp limit 1
$$;
-- ¿Empieza ese día a esa hora local de Madrid?
create function cppub.empieza(r jsonb, p_fecha date, p_hora text) returns boolean language sql as $$
  select exists(select 1 from jsonb_array_elements(coalesce(r->'asignaciones','[]'::jsonb)) a, jsonb_array_elements(a->'tramos') t
   where a->>'fecha'=p_fecha::text
     and (t->>'inicio')::timestamptz = (p_fecha::text||' '||p_hora)::timestamp at time zone 'Europe/Madrid')
$$;

------------------------------------------------------------------ datos
insert into auth.users(id) select cppub.uid(x) from unnest(array['p1','c1','e2','d1','d2','d3','x1']) x;
insert into public.empresas(id,nombre) values ('emp_pub','Empresa publicación'),('emp_pub_otra','Otra empresa P');
insert into public.locales(id,empresa_id,nombre) values ('loc_p','emp_pub','Local P'),('loc_n','emp_pub','Local N'),
  ('loc_q','emp_pub','Local Q'),('loc_px','emp_pub_otra','Local PX');
insert into public.empleados(id,empresa_id,local_id,nombre,datos) values
  ('pub_a','emp_pub','loc_p','Persona PA','{"puesto":"barra"}'),
  ('pub_b','emp_pub','loc_p','Persona PB','{"puesto":"barra"}'),
  ('pub_c','emp_pub','loc_p','Persona PC','{"puesto":"barra"}'),
  ('pub_n','emp_pub','loc_n','Persona PN','{"puesto":"barra"}');
insert into public.perfiles(user_id,rol,empleado_id) values
  (cppub.uid('p1'),'Propietario',null),(cppub.uid('c1'),'Encargado',null),(cppub.uid('e2'),'Encargado',null),
  (cppub.uid('d1'),'Camarero/a','pub_a'),(cppub.uid('d2'),'Camarero/a','pub_b'),(cppub.uid('d3'),'Camarero/a','pub_c'),
  (cppub.uid('x1'),'Propietario',null);
insert into public.membresias_usuario(id,user_id,empresa_id,local_id,todos_locales,rol) values
  (9501,cppub.uid('p1'),'emp_pub',null,true,'Propietario'),
  (9502,cppub.uid('c1'),'emp_pub','loc_p',false,'Encargado'),
  (9503,cppub.uid('e2'),'emp_pub','loc_q',false,'Encargado'),
  (9504,cppub.uid('d1'),'emp_pub','loc_p',false,'Camarero/a'),
  (9505,cppub.uid('d2'),'emp_pub','loc_p',false,'Camarero/a'),
  (9506,cppub.uid('d3'),'emp_pub','loc_p',false,'Camarero/a'),
  (9507,cppub.uid('x1'),'emp_pub_otra','loc_px',false,'Propietario');
insert into public.cp_config_local(empresa_id,local_id,revision,zona_horaria,configuracion) values
  ('emp_pub','loc_p',1,'Europe/Madrid',
   '{"puestos":["barra"],"necesidades":[{"diaSemana":1,"desde":"10:00","hasta":"12:00","puesto":"barra","minimo":1}]}'::jsonb),
  ('emp_pub','loc_n',1,'Europe/Madrid','{"puestos":["barra"]}'::jsonb);
insert into public.cp_cualificaciones_empleado(empresa_id,local_id,empleado_id,puestos) values
  ('emp_pub','loc_p','pub_a',array['barra']),('emp_pub','loc_p','pub_b',array['barra']),('emp_pub','loc_p','pub_c',array['barra']);

do $t$
declare w date := (date_trunc('week', current_date)::date + 35);  -- lunes a 5 semanas vista
        r jsonb; r2 jsonb; q public.cp_cuadrantes; q2 public.cp_cuadrantes; q3 public.cp_cuadrantes;
        v1 public.cp_versiones; v2 public.cp_versiones; op1 uuid := gen_random_uuid(); op2 uuid := gen_random_uuid();
        v_ids uuid[]; n int;
begin
  -- Marco y cinco reglas confirmados por el Propietario en loc_p; contratos de las tres personas.
  r := cppub.como('p1', format('public.cp_guardar_marco_laboral(%L,%L,%L::jsonb,0)','emp_pub','loc_p',cppub.marco(w-30)));
  r := cppub.como('p1', format('public.cp_guardar_regla_local(%L,%L,%L::jsonb,0)','emp_pub','loc_p',
         cppub.regla('descanso_entre_jornadas','{"minutosMinimos":720}',w-30)));
  r := cppub.como('p1', format('public.cp_guardar_regla_local(%L,%L,%L::jsonb,0)','emp_pub','loc_p',
         cppub.regla('jornada_diaria_maxima','{"minutosMaximos":540}',w-30)));
  r := cppub.como('p1', format('public.cp_guardar_regla_local(%L,%L,%L::jsonb,0)','emp_pub','loc_p',
         cppub.regla('pausa_jornada_continuada','{"umbralMinutos":360,"pausaMinutos":15}',w-30)));
  r := cppub.como('p1', format('public.cp_guardar_regla_local(%L,%L,%L::jsonb,0)','emp_pub','loc_p',
         cppub.regla('computo_ausencias','{}',w-30,'{"aplicabilidad":"no_aplicable","nota":"Sin ausencias que computar en este local de prueba"}')));
  r := cppub.como('p1', format('public.cp_guardar_regla_local(%L,%L,%L::jsonb,0)','emp_pub','loc_p',
         cppub.regla('descanso_semanal','{"periodoDias":7,"diasLibresMinimos":2,"minutosContinuosMinimos":2160}',w-30)));
  insert into public.cp_contratos(empresa_id,empleado_id,vigente_desde,vigente_hasta,tipo_contrato,modalidad_jornada,minutos_semanales_objetivo)
    select 'emp_pub',e,w-365,null,'indefinido','parcial',240 from unnest(array['pub_a','pub_b','pub_c']) e;

  ---------------------------------------------------------------- P. Publicar
  perform cppub.ok('P1 cp_publicar_cuadrante existe, no la ejecuta anon y sí authenticated',
    to_regprocedure('public.cp_publicar_cuadrante(text,text,uuid,integer,uuid)') is not null
    and not has_function_privilege('anon','public.cp_publicar_cuadrante(text,text,uuid,integer,uuid)','EXECUTE')
    and has_function_privilege('authenticated','public.cp_publicar_cuadrante(text,text,uuid,integer,uuid)','EXECUTE')
    and to_regprocedure('public.cp_marcar_avisos_cuadrante_leidos(uuid[])') is not null
    and not has_function_privilege('anon','public.cp_marcar_avisos_cuadrante_leidos(uuid[])','EXECUTE'));
  if to_regprocedure('public.cp_publicar_cuadrante(text,text,uuid,integer,uuid)') is null then return; end if;

  -- Semana w: válida (cubre el lunes de 10 a 12 y cada persona hace 4 h).
  r := cppub.guardar('c1','loc_p',w, jsonb_build_array(
    cppub.t('pub_a',w,'09:00','13:00'), cppub.t('pub_b',w+1,'09:00','13:00'), cppub.t('pub_c',w+2,'09:00','13:00'),
    cppub.t('pub_a',w+6,'16:00','21:30')));
  q := cppub.q('loc_p',w);
  perform cppub.ok('P2 el borrador de partida es válido para publicar',
    (r->>'validoParaPublicar')::boolean and q.estado='borrador' and q.version_publicada_id is null, r::text);

  r := cppub.publicar('d1','loc_p',q.id,1,gen_random_uuid());
  r2 := cppub.publicar('x1','loc_p',q.id,1,gen_random_uuid());
  perform cppub.ok('P3 un camarero y otra empresa no publican',
    r->>'error'='cuadra_local_no_autorizado' and r2->>'error'='cuadra_local_no_autorizado', r::text||' '||r2::text);
  r := cppub.publicar('e2','loc_p',q.id,1,gen_random_uuid());
  r2 := cppub.publicar('e2','loc_q',q.id,1,gen_random_uuid());
  perform cppub.ok('P4 el Encargado de otro local no publica, ni pasando su local',
    r->>'error'='cuadra_local_no_autorizado' and r2->>'error'='cuadra_cuadrante_no_autorizado', r::text||' '||r2::text);
  r := cppub.publicar('c1','loc_p',q.id,1,null);
  perform cppub.ok('P5 sin operation_id no se publica', r->>'error'='cuadra_operation_id_requerido', r::text);
  r := cppub.publicar('c1','loc_p',q.id,0,gen_random_uuid());
  perform cppub.ok('P6 con una revisión antigua no se publica', r->>'error'='cuadra_revision_desactualizada', r::text);
  perform cppub.ok('P7 nada de lo anterior dejó rastro',
    (cppub.q('loc_p',w)).estado='borrador' and (select count(*) from public.cp_publicaciones where cuadrante_id=q.id)=0
    and (select count(*) from public.cp_avisos_cuadrante where cuadrante_id=q.id)=0);

  r := cppub.publicar('c1','loc_p',q.id,1,op1);
  q := cppub.q('loc_p',w); v1 := cppub.version(q.id,1);
  perform cppub.ok('P8 el Encargado del local publica: versión 1 publicada, puntero, fecha y quién',
    r->>'error' is null and (r->>'publicado')::boolean and not (r->>'idempotente')::boolean
    and (r->>'versionPublicada')::int=1 and (r->>'avisos')::int=3
    and q.estado='publicado' and q.version_publicada_id=v1.id and q.publicado_por=cppub.uid('c1') and q.publicado_at is not null
    and v1.estado='publicada', r::text);
  perform cppub.ok('P9 queda la auditoría de la publicación con la comprobación usada',
    (select count(*)=1 from public.cp_publicaciones p where p.cuadrante_id=q.id and p.version_id=v1.id
      and p.actor_id=cppub.uid('c1') and p.operation_id=op1 and p.version_anterior_id is null and p.numero=1
      and (p.validacion->>'validoParaPublicar')::boolean and p.publicado_at=q.publicado_at));
  perform cppub.ok('P10 un aviso «publicado» para cada persona del cuadrante',
    (select array_agg(a.empleado_id||':'||a.tipo order by a.empleado_id) from public.cp_avisos_cuadrante a where a.cuadrante_id=q.id)
      = array['pub_a:publicado','pub_b:publicado','pub_c:publicado']);

  r2 := cppub.publicar('c1','loc_p',q.id,1,op1);
  perform cppub.ok('P11 repetir la misma operación devuelve el mismo resultado sin publicar otra vez',
    (r2->>'publicado')::boolean and (r2->>'idempotente')::boolean and r2->>'publicadoAt'=r->>'publicadoAt'
    and (select count(*) from public.cp_publicaciones where cuadrante_id=q.id)=1
    and (select count(*) from public.cp_avisos_cuadrante where cuadrante_id=q.id)=3, r2::text);
  r2 := cppub.publicar('c1','loc_p',q.id,1,gen_random_uuid());
  perform cppub.ok('P12 publicar otra vez la misma versión con otra operación se rechaza',
    r2->>'error'='cuadra_version_ya_publicada', r2::text);

  r := cppub.mio('d2',w);
  perform cppub.ok('P13 la persona ve su turno publicado y su aviso sin leer',
    jsonb_array_length(r->'asignaciones')=1 and (r->'asignaciones'->0->>'versionPublicada')::int=1
    and jsonb_array_length(r->'avisos')=1 and r->'avisos'->0->>'tipo'='publicado'
    and r->'avisos'->0->>'fechaInicio'=w::text and r->'avisos'->0->>'localNombre'='Local P'
    and not (r->'avisos'->0 ? 'empleadoId'), r::text);

  ---------------------------------------------------------------- Cambios después de publicar
  r := cppub.guardar('c1','loc_p',w, jsonb_build_array(
    cppub.t('pub_a',w,'09:00','13:00'), cppub.t('pub_b',w+1,'10:00','14:00'),
    cppub.t('pub_a',w+6,'16:00','21:30')));
  q := cppub.q('loc_p',w);
  perform cppub.ok('P14 sobre un cuadrante publicado se guarda un borrador nuevo; sigue publicada la versión 1',
    r->>'error' is null and (r->>'revision')::int=2 and r->>'estado'='publicado'
    and q.version_actual=2 and q.version_publicada_id=v1.id and (cppub.version(q.id,2)).estado='borrador', r::text);
  r := cppub.leer('c1','loc_p',w);
  perform cppub.ok('P15 la lectura del encargado dice qué versión está publicada y cuál se edita',
    (r->>'revision')::int=2 and r->>'estado'='publicado' and r->>'versionEstado'='borrador'
    and (r->>'versionPublicada')::int=1 and r->>'publicadoAt' is not null, r::text);
  r := cppub.mio('d2',w);
  perform cppub.ok('P16 el equipo sigue viendo la versión publicada, no el borrador',
    cppub.empieza(r,w+1,'09:00') and (r->'asignaciones'->0->>'versionPublicada')::int=1
    and (select count(*) from jsonb_array_elements(r->'asignaciones'))=1, r::text);

  r := cppub.publicar('c1','loc_p',q.id,2,op2);
  q := cppub.q('loc_p',w); v2 := cppub.version(q.id,2);
  perform cppub.ok('P17 publicar la versión 2 archiva la 1 y mueve el puntero',
    (r->>'publicado')::boolean and (r->>'versionPublicada')::int=2 and q.version_publicada_id=v2.id
    and v2.estado='publicada' and (cppub.version(q.id,1)).estado='archivada'
    and (select count(*) from public.cp_versiones where cuadrante_id=q.id and estado='publicada')=1
    and (select p.version_anterior_id from public.cp_publicaciones p where p.operation_id=op2)=v1.id, r::text);
  perform cppub.ok('P18 solo avisa a quien cambia: PB (otra hora) y PC (ya no trabaja); PA sigue igual',
    (select array_agg(a.empleado_id order by a.empleado_id) from public.cp_avisos_cuadrante a
      where a.cuadrante_id=q.id and a.tipo='modificado') = array['pub_b','pub_c']
    and (r->>'avisos')::int=2, (select string_agg(empleado_id||':'||tipo,',') from public.cp_avisos_cuadrante where cuadrante_id=q.id));

  r := cppub.mio('d3',w);
  perform cppub.ok('P19 PC ya no tiene turnos y ve dos avisos sin leer (publicado y modificado)',
    jsonb_array_length(r->'asignaciones')=0 and jsonb_array_length(r->'avisos')=2
    and (select array_agg(x->>'tipo' order by x->>'tipo') from jsonb_array_elements(r->'avisos') x)=array['modificado','publicado'], r::text);
  r := cppub.mio('d2',w);
  perform cppub.ok('P20 PB ve la hora nueva de la versión 2',
    cppub.empieza(r,w+1,'10:00') and (r->'asignaciones'->0->>'versionPublicada')::int=2, r::text);

  select array_agg(a.id) into v_ids from public.cp_avisos_cuadrante a where a.empleado_id='pub_b';
  r := cppub.marcar('d2', v_ids || (select array_agg(a.id) from public.cp_avisos_cuadrante a where a.empleado_id='pub_a'));
  perform cppub.ok('P21 cada persona marca como leídos solo sus avisos',
    (r->>'marcados')::int=2
    and (select count(*) from public.cp_avisos_cuadrante a where a.empleado_id='pub_b' and a.leido_at is null)=0
    and (select count(*) from public.cp_avisos_cuadrante a where a.empleado_id='pub_a' and a.leido_at is null)=1, r::text);
  perform cppub.ok('P22 después no quedan avisos sin leer para PB', jsonb_array_length(cppub.mio('d2',w)->'avisos')=0);
  r := cppub.marcar('c1', v_ids);
  r2 := cppub.marcar('d2', (select array_agg(gen_random_uuid()) from generate_series(1,101)));
  perform cppub.ok('P23 sin ficha de trabajador o con más de 100 avisos no se marca',
    r->>'error'='cuadra_trabajador_no_vinculado' and r2->>'error'='cuadra_avisos_invalidos', r::text||' '||r2::text);

  ---------------------------------------------------------------- Otros cuadrantes miran la versión publicada
  -- Borrador 3 de la semana w sin el domingo de PA; no se publica.
  r := cppub.guardar('c1','loc_p',w, jsonb_build_array(
    cppub.t('pub_a',w,'09:00','13:00'), cppub.t('pub_b',w+1,'10:00','14:00')));
  r := cppub.guardar('c1','loc_p',w+7, jsonb_build_array(
    cppub.t('pub_a',w+7,'07:00','11:00'), cppub.t('pub_b',w+7,'10:00','14:00')));
  perform cppub.ok('P24 la semana siguiente ve el domingo publicado de PA (nueve horas y media de descanso), no el borrador 3',
    (cppub.aviso(r,'descanso_entre_jornadas_insuficiente','pub_a')->>'minutosDescanso')::int=570
    and not (r->>'validoParaPublicar')::boolean, cppub.codigos(r));
  r2 := cppub.publicar('c1','loc_p',(cppub.q('loc_p',w+7)).id,1,gen_random_uuid());
  perform cppub.ok('P25 con un rojo no se publica: devuelve la comprobación y no cambia nada',
    r2->>'error' is null and not (r2->>'publicado')::boolean
    and cppub.aviso(r2->'validacion','descanso_entre_jornadas_insuficiente','pub_a') is not null
    and (cppub.q('loc_p',w+7)).estado='borrador' and (cppub.q('loc_p',w+7)).version_publicada_id is null
    and (select count(*) from public.cp_publicaciones where cuadrante_id=(cppub.q('loc_p',w+7)).id)=0, r2::text);

  ---------------------------------------------------------------- Se comprueba al publicar, con los datos de ese momento
  r := cppub.guardar('c1','loc_p',w+14, jsonb_build_array(cppub.t('pub_a',w+14,'09:00','13:00')));
  perform cppub.ok('P26 el borrador de la semana w+14 era válido al guardarlo', (r->>'validoParaPublicar')::boolean, cppub.codigos(r));
  update public.cp_config_local set configuracion =
    '{"puestos":["barra"],"necesidades":[{"diaSemana":1,"desde":"10:00","hasta":"12:00","puesto":"barra","minimo":2}]}'::jsonb,
    revision = revision + 1
   where empresa_id='emp_pub' and local_id='loc_p';
  q3 := cppub.q('loc_p',w+14);
  r2 := cppub.publicar('c1','loc_p',q3.id,1,gen_random_uuid());
  perform cppub.ok('P27 si los datos cambian (ahora hacen falta dos), al publicar se vuelve a comprobar y no se publica',
    not (r2->>'publicado')::boolean and not (r2->'validacion'->>'validoParaPublicar')::boolean
    and (cppub.q('loc_p',w+14)).estado='borrador'
    and not ((cppub.version(q3.id,1)).validacion->>'validoParaPublicar')::boolean
    and (select count(*) from public.cp_avisos_cuadrante where cuadrante_id=q3.id)=0, r2::text);
  update public.cp_config_local set configuracion =
    '{"puestos":["barra"],"necesidades":[{"diaSemana":1,"desde":"10:00","hasta":"12:00","puesto":"barra","minimo":1}]}'::jsonb,
    revision = revision + 1
   where empresa_id='emp_pub' and local_id='loc_p';

  ---------------------------------------------------------------- Sin marco laboral no se publica
  r := cppub.como('p1', format('public.cp_guardar_borrador(%L,%L,%L::date,%L::date,null,0,%L::jsonb)',
    'emp_pub','loc_n',w,w+6,jsonb_build_array(cppub.t('pub_n',w,'09:00','13:00'))));
  perform cppub.ok('P28a el borrador sin marco se guarda', r->>'error' is null, r::text);
  r := cppub.publicar('p1','loc_n',(cppub.q('loc_n',w)).id,1,gen_random_uuid());
  perform cppub.ok('P28 el Propietario tampoco publica si faltan el marco laboral y las reglas',
    not (r->>'publicado')::boolean and (r->'validacion'->'pendientes') ? 'marco laboral del local'
    and (cppub.q('loc_n',w)).estado='borrador', r::text);

  ---------------------------------------------------------------- La base lo impide aunque se salte la función
  begin
    update public.cp_versiones set estado='publicada' where cuadrante_id=q.id and numero=3;
    perform cppub.ok('P29 dos versiones publicadas en el mismo cuadrante no caben', false, 'se aceptó la segunda publicada');
  exception when unique_violation then
    perform cppub.ok('P29 dos versiones publicadas en el mismo cuadrante no caben', true);
  end;
  perform cppub.ok('P30 las tablas de publicación y avisos no se leen directamente',
    to_regclass('public.cp_publicaciones') is not null and to_regclass('public.cp_avisos_cuadrante') is not null
    and not has_table_privilege('authenticated','public.cp_publicaciones','SELECT')
    and not has_table_privilege('authenticated','public.cp_avisos_cuadrante','SELECT')
    and not has_table_privilege('authenticated','public.cp_avisos_cuadrante','UPDATE'));
  r := cppub.publicar('p1','loc_p',q.id,3,op1);
  perform cppub.ok('P31 la operación de una publicación anterior no sirve para otra versión',
    r->>'error'='cuadra_operacion_reutilizada', r::text);
end $t$;

-- Resumen
select case when ok then 'ok' else 'FALLA' end as resultado, caso, coalesce(detalle,'') as detalle
  from cppub.resultados order by n;
do $fin$
declare v_fallos int; v_total int;
begin
  select count(*) filter (where not ok), count(*) into v_fallos, v_total from cppub.resultados;
  if v_fallos > 0 or v_total < 32 then raise exception 'cuadra_fase5_fallos_%_de_%', v_fallos, v_total; end if;
  raise notice 'cuadra_fase5_ok_%', v_total;
end $fin$;
