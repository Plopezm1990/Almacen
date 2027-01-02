-- CUADRA PRO · Fase 7A (historial, comparar versiones y registro de exportaciones) en
-- PostgreSQL desechable y PGlite. Se ejecuta después del preludio, la fixture, las migraciones
-- CUADRA PRO y assertions.sql. Independiente de los demás casos. Datos inventados, con empresa y
-- locales propios. Nunca contra QA ni producción.
--
-- T: cp_leer_historial_cuadrante (permisos, versiones, autor sin correo, recuentos, publicaciones).
-- U: cp_comparar_versiones (nuevo, quitado, cambiado; hora del local; sin notas internas).
-- V: cp_registrar_exportacion (formatos, vistas, persona, registro y lectura).

\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema cphis;
create table cphis.resultados (n serial primary key, caso text not null, ok boolean not null, detalle text);

create function cphis.ok(p_caso text, p_ok boolean, p_detalle text default null) returns void
language sql as $$ insert into cphis.resultados(caso,ok,detalle) values (p_caso,coalesce(p_ok,false),p_detalle) $$;

create function cphis.uid(p text) returns uuid language sql immutable as
$$ select md5('cphis:'||p)::uuid $$;

create function cphis.como(p_usuario text, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub',cphis.uid(p_usuario)::text,'role','authenticated','aal','aal1')::text, true);
  set local role authenticated;
  begin
    execute 'select ('||p_sql||')::jsonb' into r;
  exception when others then r := jsonb_build_object('error',sqlerrm);
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;

create function cphis.historial(p_usuario text, p_local text, p_cuadrante uuid) returns jsonb language sql as $$
  select cphis.como(p_usuario, format('public.cp_leer_historial_cuadrante(%L,%L,%L::uuid)','emp_his',p_local,p_cuadrante))
$$;
create function cphis.comparar(p_usuario text, p_local text, p_cuadrante uuid, p_desde int, p_hasta int) returns jsonb language sql as $$
  select cphis.como(p_usuario, format('public.cp_comparar_versiones(%L,%L,%L::uuid,%s,%s)','emp_his',p_local,p_cuadrante,
    coalesce(p_desde::text,'null'),coalesce(p_hasta::text,'null')))
$$;
create function cphis.exportar(p_usuario text, p_local text, p_cuadrante uuid, p_numero int, p_formato text, p_vista text,
  p_empleado text default null, p_horas boolean default false) returns jsonb language sql as $$
  select cphis.como(p_usuario, format('public.cp_registrar_exportacion(%L,%L,%L::uuid,%s,%L,%L,%L,%L::boolean)','emp_his',p_local,p_cuadrante,
    coalesce(p_numero::text,'null'),p_formato,p_vista,p_empleado,p_horas))
$$;
create function cphis.version(r jsonb, p_numero int) returns jsonb language sql as $$
  select v from jsonb_array_elements(coalesce(r->'versiones','[]'::jsonb)) v where (v->>'numero')::int=p_numero limit 1
$$;
create function cphis.cambio(r jsonb, p_emp text, p_fecha date) returns jsonb language sql as $$
  select c from jsonb_array_elements(coalesce(r->'cambios','[]'::jsonb)) c
   where c->>'empleadoId'=p_emp and c->>'fecha'=p_fecha::text limit 1
$$;
-- Un turno con sus tramos [(desde,hasta,puesto)] en la hora de Madrid; cruza medianoche si fin <= inicio.
create function cphis.turno(p_version uuid, p_local text, p_emp text, p_fecha date, p_estado text, p_tramos text[][],
  p_comentario text default null) returns void language plpgsql as $$
declare a uuid := gen_random_uuid(); i int; ini timestamptz; fin timestamptz;
begin
  insert into public.cp_asignaciones(id,version_id,empresa_id,local_id,empleado_id,fecha,estado,comentario)
  values (a,p_version,'emp_his',p_local,p_emp,p_fecha,p_estado,p_comentario);
  if p_tramos is null then return; end if;
  for i in 1..array_length(p_tramos,1) loop
    ini := (p_fecha::text||' '||p_tramos[i][1])::timestamp at time zone 'Europe/Madrid';
    fin := ((case when p_tramos[i][2] <= p_tramos[i][1] then p_fecha+1 else p_fecha end)::text||' '||p_tramos[i][2])::timestamp
           at time zone 'Europe/Madrid';
    insert into public.cp_asignacion_tramos(asignacion_id,orden,inicio,fin,minutos_efectivos,puesto_id)
    values (a,i,ini,fin,(extract(epoch from fin-ini)/60)::int,p_tramos[i][3]);
  end loop;
end $$;

------------------------------------------------------------------ datos
insert into auth.users(id) select cphis.uid(x) from unnest(array['p1','c1','c3','e2','d1','x1','z1','g1']) x;
insert into public.empresas(id,nombre) values ('emp_his','Empresa historial'),('emp_his_otra','Otra empresa historial');
insert into public.locales(id,empresa_id,nombre) values ('loc_hi','emp_his','Local HI'),('loc_hi2','emp_his','Local HI2'),
  ('loc_hix','emp_his_otra','Local HIX');
insert into public.empleados(id,empresa_id,local_id,nombre,datos) values
  ('hi_a','emp_his','loc_hi','Persona HiA','{}'),
  ('hi_b','emp_his','loc_hi','Persona HiB','{}'),
  ('hi_c','emp_his','loc_hi','Persona HiC','{}'),
  ('hi_q','emp_his','loc_hi2','Persona HiQ','{}'),
  ('hi_o','emp_his_otra','loc_hix','Persona HiO','{}');
insert into public.empleados(id,empresa_id,local_id,estado,nombre,datos,baja_at,anonimizado_at) values
  ('hi_z','emp_his','loc_hi','anonimizado',null,'{}',now()-interval '2 days',now()-interval '1 day'),
  ('hi_y','emp_his','loc_hi','anonimizado',null,'{}',now()-interval '2 days',now()-interval '1 day');
insert into public.perfiles(user_id,rol,empleado_id,nombre) values
  (cphis.uid('p1'),'Propietario',null,'Dueña Prueba'),
  (cphis.uid('c1'),'Encargado','hi_a',null),
  (cphis.uid('e2'),'Encargado',null,'Otra Encargada'),
  (cphis.uid('d1'),'Camarero/a','hi_b',null),
  (cphis.uid('x1'),'Propietario',null,'Dueño Ajeno'),
  (cphis.uid('z1'),'Encargado','hi_y',null);
insert into public.membresias_usuario(id,user_id,empresa_id,local_id,todos_locales,rol) values
  (9701,cphis.uid('p1'),'emp_his',null,true,'Propietario'),
  (9702,cphis.uid('c1'),'emp_his','loc_hi',false,'Encargado'),
  (9703,cphis.uid('c3'),'emp_his','loc_hi',false,'Encargado'),
  (9704,cphis.uid('e2'),'emp_his','loc_hi2',false,'Encargado'),
  (9705,cphis.uid('d1'),'emp_his','loc_hi',false,'Camarero/a'),
  (9706,cphis.uid('x1'),'emp_his_otra','loc_hix',false,'Propietario'),
  (9707,cphis.uid('z1'),'emp_his','loc_hi',false,'Encargado');
insert into public.cp_config_local(empresa_id,local_id,revision,zona_horaria,configuracion) values
  ('emp_his','loc_hi',1,'Europe/Madrid','{"puestos":["barra","sala","cocina"]}'::jsonb);

do $t$
declare q uuid := gen_random_uuid(); q2 uuid := gen_random_uuid(); q3 uuid := gen_random_uuid();
        v1 uuid := gen_random_uuid(); v2 uuid := gen_random_uuid(); v3 uuid := gen_random_uuid();
        w1 uuid := gen_random_uuid(); w2 uuid := gen_random_uuid(); w3 uuid := gen_random_uuid(); x1 uuid := gen_random_uuid();
        d date := date '2027-03-01';
        r jsonb; r2 jsonb; v jsonb; c jsonb; i int; n_antes int; n_despues int;
begin
  ---------------------------------------------------------------- cuadrante q (loc_hi): tres versiones
  insert into public.cp_cuadrantes(id,empresa_id,local_id,nombre,fecha_inicio,fecha_fin,estado,version_actual)
    values (q,'emp_his','loc_hi','Semana HI',d,d+6,'borrador',3);
  insert into public.cp_versiones(id,cuadrante_id,numero,estado,origen,validacion,creado_por,creado_at) values
    (v1,q,1,'archivada','manual','{"estado":"valido","validoParaPublicar":true,"resumen":{"rojo":0,"naranja":1,"azul":2},"conflictos":[{"codigo":"x","severidad":"naranja","empleadoId":"hi_a"}]}',
       cphis.uid('c1'),'2027-02-20 09:00+01'),
    (v2,q,2,'publicada','generador','{"estado":"valido","validoParaPublicar":true,"resumen":{"rojo":0,"naranja":0,"azul":0}}',
       cphis.uid('p1'),'2027-02-22 18:00+01'),
    (v3,q,3,'borrador','manual','{"estado":"pendiente","validoParaPublicar":false}',cphis.uid('c3'),'2027-02-24 11:15+01');
  update public.cp_cuadrantes set estado='publicado', version_publicada_id=v2, publicado_at='2027-02-22 18:30+01',
    publicado_por=cphis.uid('p1') where id=q;

  perform cphis.turno(v1,'loc_hi','hi_a',d,  'asignado',array[array['09:00','13:00','barra']],'nota privada uno');
  perform cphis.turno(v1,'loc_hi','hi_a',d+1,'asignado',array[array['09:00','13:00','barra']]);
  perform cphis.turno(v1,'loc_hi','hi_b',d,  'asignado',array[array['20:00','02:00','barra']]);
  perform cphis.turno(v1,'loc_hi','hi_b',d+2,'libre',null);
  perform cphis.turno(v1,'loc_hi','hi_c',d+3,'asignado',array[array['10:00','14:00','cocina']]);
  perform cphis.turno(v1,'loc_hi','hi_z',d+4,'asignado',array[array['09:00','13:00','barra']]);

  perform cphis.turno(v2,'loc_hi','hi_a',d,  'asignado',array[array['10:00','14:00','barra']],'nota privada dos');
  perform cphis.turno(v2,'loc_hi','hi_a',d+1,'asignado',array[array['09:00','13:00','barra']]);
  perform cphis.turno(v2,'loc_hi','hi_a',d+2,'asignado',array[array['09:00','13:00','barra']]);
  perform cphis.turno(v2,'loc_hi','hi_b',d,  'asignado',array[array['20:00','02:00','barra']]);
  perform cphis.turno(v2,'loc_hi','hi_b',d+1,'vacaciones',null);
  perform cphis.turno(v2,'loc_hi','hi_c',d+3,'asignado',array[array['10:00','14:00','sala']]);

  perform cphis.turno(v3,'loc_hi','hi_a',d,  'vacaciones',null);
  perform cphis.turno(v3,'loc_hi','hi_a',d+1,'asignado',array[array['09:00','13:00','barra']]);
  perform cphis.turno(v3,'loc_hi','hi_a',d+2,'asignado',array[array['09:00','13:00','barra']]);
  perform cphis.turno(v3,'loc_hi','hi_b',d,  'asignado',array[array['21:00','03:00','barra']]);
  perform cphis.turno(v3,'loc_hi','hi_b',d+1,'vacaciones',null);

  insert into public.cp_publicaciones(empresa_id,local_id,cuadrante_id,version_id,numero,version_anterior_id,operation_id,actor_id,
    publicado_at,validacion,resultado,avisos) values
    ('emp_his','loc_hi',q,v1,1,null,gen_random_uuid(),cphis.uid('c1'),'2027-02-20 10:00+01','{}','{}',3),
    ('emp_his','loc_hi',q,v2,2,v1,gen_random_uuid(),cphis.uid('p1'),'2027-02-22 18:30+01','{}','{}',2);

  ---------------------------------------------------------------- cuadrante q2 (loc_hi): autores sin nombre
  insert into public.cp_cuadrantes(id,empresa_id,local_id,nombre,fecha_inicio,fecha_fin,estado,version_actual)
    values (q2,'emp_his','loc_hi','Semana HI 2',d+7,d+13,'borrador',3);
  insert into public.cp_versiones(id,cuadrante_id,numero,estado,origen,creado_por) values
    (w1,q2,1,'borrador','manual',null),(w2,q2,2,'borrador','manual',cphis.uid('z1')),(w3,q2,3,'borrador','importacion',cphis.uid('g1'));

  ---------------------------------------------------------------- cuadrante q3 (loc_hi2)
  insert into public.cp_cuadrantes(id,empresa_id,local_id,nombre,fecha_inicio,fecha_fin,estado,version_actual)
    values (q3,'emp_his','loc_hi2','Semana HI2',d,d+6,'borrador',1);
  insert into public.cp_versiones(id,cuadrante_id,numero,estado,origen,creado_por) values (x1,q3,1,'borrador','manual',cphis.uid('e2'));
  perform cphis.turno(x1,'loc_hi2','hi_q',d,'asignado',array[array['09:00','13:00','barra']]);

  -- ============================================================= T: historial
  perform cphis.ok('T1 quien no está en la empresa no lee el historial',
    cphis.historial('x1','loc_hi',q)->>'error'='cuadra_local_no_autorizado');
  perform cphis.ok('T2 Camarero/a del local no lee el historial',
    cphis.historial('d1','loc_hi',q)->>'error'='cuadra_local_no_autorizado');
  perform cphis.ok('T3 Encargado de otro local no lee el historial de este',
    cphis.historial('e2','loc_hi',q)->>'error'='cuadra_local_no_autorizado');
  perform cphis.ok('T4 un cuadrante de otro local no se lee pasando este local',
    cphis.historial('p1','loc_hi',q3)->>'error'='cuadra_cuadrante_no_autorizado');
  perform cphis.ok('T5 un cuadrante que no existe no se lee',
    cphis.historial('p1','loc_hi',gen_random_uuid())->>'error'='cuadra_cuadrante_no_autorizado');

  r := cphis.historial('c1','loc_hi',q);
  perform cphis.ok('T6 el Encargado del local lee el historial: cuadrante con periodo, estado y versión publicada',
    r->'cuadrante'->>'fechaInicio'=d::text and r->'cuadrante'->>'fechaFin'=(d+6)::text
    and r->'cuadrante'->>'estado'='publicado' and (r->'cuadrante'->>'versionActual')::int=3
    and (r->'cuadrante'->>'versionPublicada')::int=2 and r->>'zonaHoraria'='Europe/Madrid', r::text);
  perform cphis.ok('T7 las versiones salen de la más nueva a la más antigua',
    jsonb_array_length(r->'versiones')=3
    and (r->'versiones'->0->>'numero')::int=3 and (r->'versiones'->2->>'numero')::int=1, (r->'versiones')::text);
  v := cphis.version(r,2);
  perform cphis.ok('T8 cada versión dice estado, origen, fecha y si es la publicada',
    v->>'estado'='publicada' and v->>'origen'='generador' and (v->>'publicada')::boolean
    and (v->>'creadoAt')::timestamptz='2027-02-22 18:00+01'
    and not (cphis.version(r,3)->>'publicada')::boolean and not (cphis.version(r,1)->>'publicada')::boolean, v::text);
  perform cphis.ok('T9 autor con nombre en su perfil: se muestra ese nombre',
    v->>'autor'='Dueña Prueba', v::text);
  perform cphis.ok('T10 autor sin nombre en el perfil: se usa el nombre de su ficha',
    cphis.version(r,1)->>'autor'='Persona HiA', cphis.version(r,1)::text);
  perform cphis.ok('T11 autor sin perfil ni ficha: se muestra su cargo en la empresa',
    cphis.version(r,3)->>'autor'='Encargado', cphis.version(r,3)::text);
  r2 := cphis.historial('p1','loc_hi',q2);
  perform cphis.ok('T12 sin autor registrado, ficha anonimizada o fuera de la empresa: textos neutros',
    cphis.version(r2,1)->>'autor'='Sin registrar' and cphis.version(r2,2)->>'autor'='Encargado'
    and cphis.version(r2,3)->>'autor'='Otra persona' and cphis.version(r2,3)->>'origen'='importacion', r2::text);
  perform cphis.ok('T13 recuentos por versión: personas, turnos y minutos efectivos',
    (v->>'personas')::int=3 and (v->>'turnos')::int=5 and (v->>'minutosEfectivos')::int=1320
    and (cphis.version(r,1)->>'personas')::int=4 and (cphis.version(r,1)->>'turnos')::int=5, v::text);
  perform cphis.ok('T14 resumen de la comprobación guardada de cada versión',
    cphis.version(r,1)->'validacion'->>'estado'='valido' and (cphis.version(r,1)->'validacion'->>'validoParaPublicar')::boolean
    and (cphis.version(r,1)->'validacion'->>'naranja')::int=1 and (cphis.version(r,1)->'validacion'->>'azul')::int=2
    and cphis.version(r,3)->'validacion'->>'estado'='pendiente' and not (cphis.version(r,3)->'validacion'->>'validoParaPublicar')::boolean
    and (cphis.version(r,3)->'validacion'->>'rojo')::int=0
    and not (cphis.version(r,1)->'validacion' ? 'conflictos'), (r->'versiones')::text);
  perform cphis.ok('T15 publicaciones de la más nueva a la más antigua, con la versión anterior, autor y avisos',
    jsonb_array_length(r->'publicaciones')=2
    and (r->'publicaciones'->0->>'numero')::int=2 and (r->'publicaciones'->0->>'anteriorNumero')::int=1
    and r->'publicaciones'->0->>'autor'='Dueña Prueba' and (r->'publicaciones'->0->>'avisos')::int=2
    and r->'publicaciones'->1->>'anteriorNumero' is null and r->'publicaciones'->1->>'autor'='Persona HiA'
    and (r->'publicaciones'->0->>'publicadoAt')::timestamptz='2027-02-22 18:30+01', (r->'publicaciones')::text);
  perform cphis.ok('T16 el historial no trae correos, identificadores de usuario ni notas internas',
    position('@' in r::text)=0 and position(cphis.uid('p1')::text in r::text)=0 and position(cphis.uid('c1')::text in r::text)=0
    and position('nota privada' in r::text)=0 and position(cphis.uid('c3')::text in r::text)=0, r::text);
  perform cphis.ok('T17 el Propietario con todos los locales también lo lee; sin exportaciones la lista está vacía',
    (cphis.historial('p1','loc_hi',q)->'cuadrante'->>'versionActual')::int=3 and jsonb_array_length(r->'exportaciones')=0);
  perform cphis.ok('T18 las funciones nuevas no se pueden llamar sin sesión (anon)',
    not has_function_privilege('anon','public.cp_leer_historial_cuadrante(text,text,uuid)','EXECUTE')
    and not has_function_privilege('anon','public.cp_comparar_versiones(text,text,uuid,integer,integer)','EXECUTE')
    and not has_function_privilege('anon','public.cp_registrar_exportacion(text,text,uuid,integer,text,text,text,boolean)','EXECUTE'));
  perform cphis.ok('T19 las funciones nuevas fijan search_path vacío y se ejecutan como propietario',
    (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""']) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname in ('cp_leer_historial_cuadrante','cp_comparar_versiones','cp_registrar_exportacion'))
    and (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname in ('cp_leer_historial_cuadrante','cp_comparar_versiones','cp_registrar_exportacion'))=3);

  -- ============================================================= U: comparar versiones
  perform cphis.ok('U1 quien no ve Personal del local no compara versiones',
    cphis.comparar('d1','loc_hi',q,1,2)->>'error'='cuadra_local_no_autorizado'
    and cphis.comparar('e2','loc_hi',q,1,2)->>'error'='cuadra_local_no_autorizado');
  perform cphis.ok('U2 una versión que no existe en ese cuadrante',
    cphis.comparar('c1','loc_hi',q,1,9)->>'error'='cuadra_version_no_encontrada'
    and cphis.comparar('c1','loc_hi',q,null,2)->>'error'='cuadra_version_no_encontrada');
  perform cphis.ok('U3 comparar una versión consigo misma no tiene sentido',
    cphis.comparar('c1','loc_hi',q,2,2)->>'error'='cuadra_versiones_iguales');
  perform cphis.ok('U4 el cuadrante tiene que ser del local',
    cphis.comparar('p1','loc_hi',q3,1,1)->>'error'='cuadra_cuadrante_no_autorizado');

  r := cphis.comparar('c1','loc_hi',q,1,2);
  perform cphis.ok('U5 de la versión 1 a la 2: cinco cambios en cuatro personas',
    (r->'resumen'->>'cambios')::int=5 and (r->'resumen'->>'personas')::int=4 and jsonb_array_length(r->'cambios')=5
    and (r->'desde'->>'numero')::int=1 and (r->'hasta'->>'numero')::int=2 and r->'hasta'->>'estado'='publicada', r::text);
  c := cphis.cambio(r,'hi_a',d);
  perform cphis.ok('U6 cambio de hora: antes y después en la hora del local',
    c->>'tipo'='cambiado' and c->>'nombre'='Persona HiA'
    and c->'antes'->'tramos'->0->>'inicioLocal'='2027-03-01T09:00' and c->'antes'->'tramos'->0->>'finLocal'='2027-03-01T13:00'
    and c->'despues'->'tramos'->0->>'inicioLocal'='2027-03-01T10:00' and c->'despues'->>'estado'='asignado', c::text);
  c := cphis.cambio(r,'hi_a',d+2);
  perform cphis.ok('U7 turno que no estaba: nuevo, y antes cuenta como libre',
    c->>'tipo'='nuevo' and c->'antes'->>'estado'='libre' and jsonb_array_length(c->'antes'->'tramos')=0
    and c->'despues'->'tramos'->0->>'puestoId'='barra', c::text);
  c := cphis.cambio(r,'hi_b',d+1);
  perform cphis.ok('U8 de nada a vacaciones también es nuevo',
    c->>'tipo'='nuevo' and c->'despues'->>'estado'='vacaciones', c::text);
  perform cphis.ok('U9 un día igual, o libre frente a nada, no aparece',
    cphis.cambio(r,'hi_a',d+1) is null and cphis.cambio(r,'hi_b',d) is null and cphis.cambio(r,'hi_b',d+2) is null, r::text);
  c := cphis.cambio(r,'hi_c',d+3);
  perform cphis.ok('U10 cambio de puesto con la misma hora: cambiado',
    c->>'tipo'='cambiado' and c->'antes'->'tramos'->0->>'puestoId'='cocina' and c->'despues'->'tramos'->0->>'puestoId'='sala', c::text);
  c := cphis.cambio(r,'hi_z',d+4);
  perform cphis.ok('U11 turno quitado de una persona anonimizada: sin su nombre',
    c->>'tipo'='quitado' and c->>'nombre'='Persona sin datos' and c->'despues'->>'estado'='libre', c::text);
  perform cphis.ok('U12 ordenado por persona y fecha',
    r->'cambios'->0->>'empleadoId'='hi_a' and r->'cambios'->0->>'fecha'=d::text and r->'cambios'->1->>'fecha'=(d+2)::text
    and r->'cambios'->4->>'empleadoId'='hi_z', (r->'cambios')::text);
  perform cphis.ok('U13 la comparación no trae notas internas',
    position('nota privada' in r::text)=0 and not (r->'cambios'->0 ? 'comentario'), r::text);

  r := cphis.comparar('c1','loc_hi',q,2,3);
  perform cphis.ok('U14 de la 2 a la 3: de turno a vacaciones, un turno quitado y uno que cruza medianoche',
    (r->'resumen'->>'cambios')::int=3 and cphis.cambio(r,'hi_a',d)->>'tipo'='cambiado'
    and cphis.cambio(r,'hi_a',d)->'despues'->>'estado'='vacaciones'
    and cphis.cambio(r,'hi_c',d+3)->>'tipo'='quitado', r::text);
  c := cphis.cambio(r,'hi_b',d);
  perform cphis.ok('U15 el turno de noche termina al día siguiente en la hora del local',
    c->>'tipo'='cambiado' and c->'antes'->'tramos'->0->>'finLocal'='2027-03-02T02:00'
    and c->'despues'->'tramos'->0->>'inicioLocal'='2027-03-01T21:00' and c->'despues'->'tramos'->0->>'finLocal'='2027-03-02T03:00', c::text);
  r := cphis.comparar('p1','loc_hi',q,3,1);
  perform cphis.ok('U16 se puede comparar hacia atrás (de la 3 a la 1)',
    (r->'desde'->>'numero')::int=3 and (r->'hasta'->>'numero')::int=1 and cphis.cambio(r,'hi_z',d+4)->>'tipo'='nuevo', r::text);
  n_antes := (select count(*) from public.cp_asignaciones a join public.cp_versiones x on x.id=a.version_id where x.cuadrante_id=q);
  perform cphis.comparar('c1','loc_hi',q,1,3);
  perform cphis.ok('U17 comparar no cambia nada',
    (select count(*) from public.cp_asignaciones a join public.cp_versiones x on x.id=a.version_id where x.cuadrante_id=q)=n_antes
    and (select version_actual from public.cp_cuadrantes where id=q)=3);

  -- ============================================================= V: registrar exportaciones
  perform cphis.ok('V1 quien no ve Personal del local no registra exportaciones',
    cphis.exportar('d1','loc_hi',q,2,'csv','equipo')->>'error'='cuadra_local_no_autorizado'
    and cphis.exportar('x1','loc_hi',q,2,'csv','equipo')->>'error'='cuadra_local_no_autorizado'
    and cphis.exportar('e2','loc_hi',q,2,'csv','equipo')->>'error'='cuadra_local_no_autorizado');
  perform cphis.ok('V2 formato desconocido',
    cphis.exportar('c1','loc_hi',q,2,'docx','equipo')->>'error'='cuadra_exportacion_formato_invalido'
    and cphis.exportar('c1','loc_hi',q,2,'ics','equipo')->>'error'='cuadra_exportacion_formato_invalido');
  perform cphis.ok('V3 vista desconocida',
    cphis.exportar('c1','loc_hi',q,2,'csv','todo')->>'error'='cuadra_exportacion_vista_invalida');
  perform cphis.ok('V4 versión que no existe',
    cphis.exportar('c1','loc_hi',q,7,'pdf','equipo')->>'error'='cuadra_version_no_encontrada');
  perform cphis.ok('V5 cuadrante de otro local',
    cphis.exportar('p1','loc_hi',q3,1,'pdf','equipo')->>'error'='cuadra_cuadrante_no_autorizado');
  perform cphis.ok('V6 la vista de una persona necesita a esa persona',
    cphis.exportar('c1','loc_hi',q,2,'pdf','persona')->>'error'='cuadra_exportacion_persona_requerida');
  perform cphis.ok('V7 la vista del equipo no lleva persona',
    cphis.exportar('c1','loc_hi',q,2,'pdf','equipo','hi_a')->>'error'='cuadra_exportacion_persona_no_aplica');
  perform cphis.ok('V8 la persona tiene que estar en esa versión del cuadrante',
    cphis.exportar('c1','loc_hi',q,2,'pdf','persona','hi_q')->>'error'='cuadra_empleado_local_no_autorizado'
    and cphis.exportar('c1','loc_hi',q,2,'pdf','persona','hi_o')->>'error'='cuadra_empleado_local_no_autorizado'
    and cphis.exportar('c1','loc_hi',q,2,'pdf','persona','hi_z')->>'error'='cuadra_empleado_local_no_autorizado');
  perform cphis.ok('V9 ninguna petición rechazada dejó registro',
    (select count(*) from public.cp_exportaciones)=0);

  r := cphis.exportar('c1','loc_hi',q,2,'xlsx','equipo',null,true);
  perform cphis.ok('V10 exportar el equipo queda registrado y devuelve el registro',
    r ? 'id' and (r->>'numero')::int=2 and r->>'formato'='xlsx' and r->>'vista'='equipo' and r ? 'creadoAt', r::text);
  perform cphis.ok('V11 el registro guarda quién, qué versión, formato y si lleva horas',
    exists(select 1 from public.cp_exportaciones e where e.id=(r->>'id')::uuid and e.actor_id=cphis.uid('c1')
      and e.version_id=v2 and e.cuadrante_id=q and e.formato='xlsx' and e.vista='equipo' and e.incluye_horas and e.empleado_id is null
      and e.empresa_id='emp_his' and e.local_id='loc_hi'));
  r := cphis.exportar('p1','loc_hi',q,3,'pdf','persona','hi_a',null);
  perform cphis.ok('V12 exportar a una persona del borrador queda registrado sin horas por defecto',
    r ? 'id' and exists(select 1 from public.cp_exportaciones e where e.id=(r->>'id')::uuid and e.empleado_id='hi_a'
      and e.version_id=v3 and not e.incluye_horas), r::text);
  r := cphis.exportar('c1','loc_hi',q,2,'csv','equipo');
  r2 := cphis.exportar('c1','loc_hi',q,2,'png','equipo');
  perform cphis.ok('V13 los cuatro formatos del equipo se aceptan', r ? 'id' and r2 ? 'id', r::text||r2::text);
  r := cphis.historial('c1','loc_hi',q);
  perform cphis.ok('V14 el historial enseña las exportaciones, la más nueva primero, con autor y persona',
    jsonb_array_length(r->'exportaciones')=4 and r->'exportaciones'->0->>'formato'='png'
    and r->'exportaciones'->0->>'autor'='Persona HiA'
    and exists(select 1 from jsonb_array_elements(r->'exportaciones') e where e->>'vista'='persona'
      and e->>'personaNombre'='Persona HiA' and e->>'autor'='Dueña Prueba' and (e->>'numero')::int=3)
    and exists(select 1 from jsonb_array_elements(r->'exportaciones') e where e->>'formato'='xlsx' and (e->>'incluyeHoras')::boolean)
    and position(cphis.uid('c1')::text in r::text)=0, (r->'exportaciones')::text);
  for i in 1..50 loop perform cphis.exportar('c1','loc_hi',q,2,'csv','equipo'); end loop;
  perform cphis.ok('V15 el historial muestra como mucho las 50 últimas exportaciones',
    jsonb_array_length(cphis.historial('c1','loc_hi',q)->'exportaciones')=50 and (select count(*) from public.cp_exportaciones)=54);
  perform cphis.ok('V16 nadie lee ni escribe la tabla de exportaciones directamente',
    not has_table_privilege('authenticated','public.cp_exportaciones','SELECT')
    and not has_table_privilege('authenticated','public.cp_exportaciones','INSERT')
    and (select relrowsecurity from pg_class where oid='public.cp_exportaciones'::regclass));
  perform cphis.ok('V17 el historial de otro cuadrante no enseña estas exportaciones',
    jsonb_array_length(cphis.historial('p1','loc_hi',q2)->'exportaciones')=0);
end
$t$;

-- Resumen
select case when ok then 'ok' else 'FALLA' end as resultado, caso, coalesce(detalle,'') as detalle
  from cphis.resultados order by n;
do $$
declare v_fallos int; v_total int;
begin
  select count(*) filter (where not ok), count(*) into v_fallos, v_total from cphis.resultados;
  if v_total < 53 or v_fallos > 0 then
    raise exception 'CUADRA_PRO_FASE7_FALLOS fallos=% total=%', v_fallos, v_total;
  end if;
  raise notice 'CUADRA_PRO_FASE7_OK casos=%', v_total;
end $$;
