-- Pruebas P0 de cp_aceptar_propuesta en PostgreSQL desechable.
-- Se ejecuta después de tests/cuadra-pro-db/preludio-local.sql, la fixture,
-- las cinco migraciones CUADRA PRO y assertions.sql (ver run-postgres.sh).
-- Todos los datos son inventados. Nunca ejecutar contra QA ni producción.
--
-- Casos: celdas fuera del alcance (ocupadas y vacías) campo a campo, bloqueos,
-- soloCeldasVacias, ausencias protegidas, alcance manipulado, caducidad,
-- revisiones obsoletas, idempotencia y (en aceptacion-concurrente.sql)
-- aceptación simultánea.

\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema cptest;
create table cptest.resultados (
  n serial primary key,
  caso text not null,
  ok boolean not null,
  detalle text
);

-- Datos inventados: una empresa, un local, tres personas y una cuenta de encargado.
insert into auth.users(id) values ('00000000-0000-4000-8000-0000000000e1');
insert into public.empresas(id,nombre) values ('emp_test','Empresa de prueba');
insert into public.locales(id,empresa_id,nombre) values ('loc_test','emp_test','Local de prueba');
insert into public.empleados(id,empresa_id,local_id,nombre) values
  ('e1','emp_test','loc_test','Persona uno'),
  ('e2','emp_test','loc_test','Persona dos'),
  ('e3','emp_test','loc_test','Persona tres');
insert into public.perfiles(user_id,rol) values ('00000000-0000-4000-8000-0000000000e1','Encargado');
insert into public.membresias_usuario(id,user_id,empresa_id,local_id,todos_locales,rol)
  values (1,'00000000-0000-4000-8000-0000000000e1','emp_test','loc_test',false,'Encargado');
insert into public.cp_config_local(empresa_id,local_id,revision,zona_horaria,configuracion)
  values ('emp_test','loc_test',1,'Europe/Madrid','{}'::jsonb);
insert into public.cp_plantillas_turno(id,empresa_id,local_id,codigo,nombre)
  values ('00000000-0000-4000-8000-00000000a001','emp_test','loc_test','M8','Mañana ocho horas');
-- Secreto de prueba generado aquí; no es el de ningún entorno.
insert into private.cp_solver_config(shared_secret)
  values (repeat('s',24)||md5(clock_timestamp()::text));

create function cptest.secreto() returns text language sql as
$$ select shared_secret from private.cp_solver_config where singleton $$;

create function cptest.como_encargado() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    '{"sub":"00000000-0000-4000-8000-0000000000e1","role":"authenticated","aal":"aal1"}', true);
  set local role authenticated;
end $$;

create function cptest.ok(p_caso text, p_ok boolean, p_detalle text default null) returns void
language sql as $$ insert into cptest.resultados(caso,ok,detalle) values (p_caso,coalesce(p_ok,false),p_detalle) $$;

-- Borrador base de una semana que empieza en p_lunes.
--  e1 día 0: turno BLOQUEADO 08:00-16:00, pausa 30, barra/sala, comentario.
--  e1 día 1: jornada partida 09:00-13:00 y 17:00-21:00, obrador.
--  e1 día 2: 10:00-18:00, pausa 20 remunerada, barra/terraza, comentario.
--  e2 día 0: vacaciones. e2 día 1: libre. e3: todas las celdas vacías.
create function cptest.base(p_lunes date) returns jsonb language plpgsql as $$
declare d0 text:=p_lunes::text; d1 text:=(p_lunes+1)::text; d2 text:=(p_lunes+2)::text; r jsonb;
begin
  perform cptest.como_encargado();
  r := public.cp_guardar_borrador('emp_test','loc_test',p_lunes,p_lunes+6,null,0,jsonb_build_array(
    jsonb_build_object('empleadoId','e1','fecha',d0,'estado','asignado','bloqueado',true,'comentario','apertura',
      'tramos',jsonb_build_array(jsonb_build_object('inicioLocal',d0||'T08:00:00','finLocal',d0||'T16:00:00',
        'pausaMinutos',30,'pausaRemunerada',false,'aportaCobertura',true,'puestoId','barra','zonaId','sala'))),
    jsonb_build_object('empleadoId','e1','fecha',d1,'estado','asignado','bloqueado',false,'comentario','partida',
      'tramos',jsonb_build_array(
        jsonb_build_object('inicioLocal',d1||'T09:00:00','finLocal',d1||'T13:00:00','puestoId','obrador'),
        jsonb_build_object('inicioLocal',d1||'T17:00:00','finLocal',d1||'T21:00:00','puestoId','obrador'))),
    jsonb_build_object('empleadoId','e1','fecha',d2,'estado','asignado','bloqueado',false,'comentario','tarde',
      'tramos',jsonb_build_array(jsonb_build_object('inicioLocal',d2||'T10:00:00','finLocal',d2||'T18:00:00',
        'pausaMinutos',20,'pausaRemunerada',true,'aportaCobertura',true,'puestoId','barra','zonaId','terraza'))),
    jsonb_build_object('empleadoId','e2','fecha',d0,'estado','vacaciones','comentario','vac','tramos','[]'::jsonb),
    jsonb_build_object('empleadoId','e2','fecha',d1,'estado','libre','tramos','[]'::jsonb)
  ));
  reset role;
  return r;
end $$;

-- Asignaciones actuales en la misma forma que las devuelve cp_leer_cuadrante (y reenvía la API).
create function cptest.actuales(p_lunes date) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform cptest.como_encargado();
  r := public.cp_leer_cuadrante('emp_test','loc_test',p_lunes,p_lunes+6);
  reset role;
  return coalesce((select jsonb_agg(a.value - 'id') from jsonb_array_elements(r->'asignaciones') a), '[]'::jsonb);
end $$;

create function cptest.cuadrante(p_lunes date) returns public.cp_cuadrantes language sql as $$
  select * from public.cp_cuadrantes where empresa_id='emp_test' and local_id='loc_test' and fecha_inicio=p_lunes
$$;

-- Cambia campos de una celda (p_patch) o de su tramo número p_tramo (1 = primero).
create function cptest.editar(p_asig jsonb, p_emp text, p_fecha date, p_patch jsonb, p_tramo int default null)
returns jsonb language sql as $$
  select coalesce(jsonb_agg(case when a.value->>'empleadoId'=p_emp and (a.value->>'fecha')::date=p_fecha then
    case when p_tramo is null then a.value||p_patch
         else jsonb_set(a.value,array['tramos',(p_tramo-1)::text],(a.value->'tramos'->(p_tramo-1))||p_patch) end
    else a.value end), '[]'::jsonb)
  from jsonb_array_elements(p_asig) a
$$;

create function cptest.tramos_de(p_asig jsonb, p_emp text, p_fecha date) returns jsonb language sql as $$
  select a.value->'tramos' from jsonb_array_elements(p_asig) a
   where a.value->>'empleadoId'=p_emp and (a.value->>'fecha')::date=p_fecha
$$;

create function cptest.quitar(p_asig jsonb, p_emp text, p_fecha date) returns jsonb language sql as $$
  select coalesce(jsonb_agg(a.value), '[]'::jsonb) from jsonb_array_elements(p_asig) a
   where not (a.value->>'empleadoId'=p_emp and (a.value->>'fecha')::date=p_fecha)
$$;

create function cptest.turno(p_emp text, p_fecha date, p_desde text, p_hasta text) returns jsonb language sql as $$
  select jsonb_build_object('empleadoId',p_emp,'fecha',p_fecha,'estado','asignado','bloqueado',false,'comentario','',
    'plantillaId',null,'tramos',jsonb_build_array(jsonb_build_object(
      'inicioLocal',p_fecha::text||'T'||p_desde||':00','finLocal',p_fecha::text||'T'||p_hasta||':00',
      'pausaMinutos',0,'pausaRemunerada',false,'aportaCobertura',true,'puestoId','barra','zonaId',null)))
$$;

-- Registra una propuesta como lo hace la API (con el secreto de servicio).
create function cptest.proponer(p_lunes date, p_asig jsonb, p_alcance jsonb) returns uuid language plpgsql as $$
declare q public.cp_cuadrantes; r jsonb; v_disp jsonb; v_secreto text:=cptest.secreto(); v_config bigint;
begin
  q := cptest.cuadrante(p_lunes);
  select revision into v_config from public.cp_config_local where local_id='loc_test';
  select coalesce(jsonb_object_agg(e.id,coalesce(x.revision,0)),'{}'::jsonb) into v_disp
    from public.empleados e left join public.cp_disponibilidad_revision x on x.empresa_id=e.empresa_id and x.empleado_id=e.id
   where e.empresa_id='emp_test';
  perform cptest.como_encargado();
  r := public.cp_guardar_propuesta('emp_test','loc_test',p_lunes,p_lunes+6,q.id,coalesce(q.version_actual,0),
    jsonb_build_object('configLocal',v_config,
      'cuadrante',coalesce(q.version_actual,0),'disponibilidades',v_disp),
    p_asig,'FEASIBLE',v_secreto,p_alcance);
  reset role;
  return (r->>'propuestaId')::uuid;
end $$;

create function cptest.alcance(p_lunes date, p_desde int default 0, p_hasta int default 6,
  p_empleados jsonb default '[]', p_vacias boolean default false) returns jsonb language sql as $$
  select jsonb_build_object('desde',p_lunes+p_desde,'hasta',p_lunes+p_hasta,'empleados',p_empleados,
    'soloCeldasVacias',p_vacias,
    'regeneracionCompleta',(p_desde=0 and p_hasta=6 and p_empleados='[]'::jsonb and not p_vacias))
$$;

-- Acepta y devuelve el resultado o {"error": mensaje}.
create function cptest.aceptar(p_propuesta uuid, p_op uuid default gen_random_uuid()) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform cptest.como_encargado();
  begin
    r := public.cp_aceptar_propuesta(p_propuesta,p_op);
  exception when others then
    reset role;
    return jsonb_build_object('error',sqlerrm);
  end;
  reset role;
  return r;
end $$;

-- Espera un rechazo; comprueba además que no se creó ninguna versión nueva.
create function cptest.rechaza(p_caso text, p_lunes date, p_asig jsonb, p_alcance jsonb, p_error text default null)
returns void language plpgsql as $$
declare v_antes int; v_prop uuid; r jsonb;
begin
  v_antes := coalesce((cptest.cuadrante(p_lunes)).version_actual,0);
  begin
    v_prop := cptest.proponer(p_lunes,p_asig,p_alcance);
  exception when others then
    perform cptest.ok(p_caso,false,'no se pudo registrar la propuesta: '||sqlerrm);
    return;
  end;
  r := cptest.aceptar(v_prop);
  if r ? 'error' and (p_error is null or r->>'error' like p_error||'%')
     and coalesce((cptest.cuadrante(p_lunes)).version_actual,0)=v_antes
     and (select estado from public.cp_propuestas where id=v_prop)='pendiente' then
    perform cptest.ok(p_caso,true,r->>'error');
  else
    perform cptest.ok(p_caso,false,'esperaba rechazo'||coalesce(' '||p_error,'')||', obtuvo: '||left(r::text,200));
  end if;
end $$;

-- Igualdad almacenada de una celda entre dos versiones: fila, campos y tramos.
create function cptest.celda(p_version uuid, p_emp text, p_fecha date) returns jsonb language sql as $$
  select (select jsonb_build_object('estado',a.estado,'plantilla',a.plantilla_id,'bloqueado',a.bloqueado,
      'comentario',coalesce(a.comentario,''),'tramos',coalesce((select jsonb_agg(jsonb_build_array(t.orden,t.inicio,t.fin,
        t.minutos_efectivos,t.pausa_minutos,t.pausa_remunerada,t.aporta_cobertura,t.puesto_id,t.zona_id) order by t.orden)
        from public.cp_asignacion_tramos t where t.asignacion_id=a.id),'[]'))
    from public.cp_asignaciones a where a.version_id=p_version and a.empleado_id=p_emp and a.fecha=p_fecha)
$$;

create function cptest.version(p_lunes date, p_numero int) returns uuid language sql as $$
  select v.id from public.cp_versiones v join public.cp_cuadrantes q on q.id=v.cuadrante_id
   where q.empresa_id='emp_test' and q.fecha_inicio=p_lunes and v.numero=p_numero
$$;

-- Los ayudantes leen tablas como superusuario y solo cambian a «authenticated»
-- para llamar a las RPC, igual que haría PostgREST.

-- =====================================================================
-- 1. Control positivo: regenerar solo el día 1 conserva todo lo demás.
-- =====================================================================
do $t$
declare w date:='2027-01-04'; a jsonb; p uuid; r jsonb; v1 uuid; v2 uuid; ok boolean:=true; e text; d date;
begin
  perform cptest.base(w);
  a := cptest.actuales(w);
  a := cptest.editar(a,'e1',w+1,jsonb_build_object('comentario','partida',
    'tramos',(cptest.turno('e1',w+1,'07:00','15:00'))->'tramos'));
  p := cptest.proponer(w,a,cptest.alcance(w,1,1));
  r := cptest.aceptar(p);
  if r ? 'error' then perform cptest.ok('1 regenerar un día: se acepta',false,r->>'error'); return; end if;
  perform cptest.ok('1 regenerar un día: se acepta',true);
  v1 := cptest.version(w,1); v2 := cptest.version(w,2);
  foreach e in array array['e1','e2','e3'] loop
    for d in select g::date from generate_series(w,w+6,interval '1 day') g loop
      continue when e='e1' and d=w+1;
      if cptest.celda(v1,e,d) is distinct from cptest.celda(v2,e,d) then ok:=false; end if;
    end loop;
  end loop;
  perform cptest.ok('1 regenerar un día: el resto de celdas (también vacías) queda igual',ok);
  perform cptest.ok('1 regenerar un día: la celda del alcance cambia',
    cptest.celda(v1,'e1',w+1) is distinct from cptest.celda(v2,'e1',w+1));
  perform cptest.ok('1 regenerar un día: el turno bloqueado sigue bloqueado',
    (cptest.celda(v2,'e1',w)->>'bloqueado')::boolean);
  perform cptest.ok('1 regenerar un día: el borrador no es publicable',
    (r->>'validoParaPublicar')='false' and (r->>'estado')='borrador');
end $t$;

-- =====================================================================
-- 2. Celda ocupada fuera del alcance (e1 día 2), campo a campo.
--    Alcance: solo el día 1. Cada propuesta cambia un único dato.
-- =====================================================================
do $t$
declare w date:='2027-01-11'; a jsonb; al jsonb;
begin
  perform cptest.base(w);
  a := cptest.actuales(w); al := cptest.alcance(w,1,1);
  perform cptest.rechaza('2a fuera del alcance: estado',w,
    cptest.editar(a,'e1',w+2,'{"estado":"libre","tramos":[]}'),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('2b fuera del alcance: plantilla',w,
    cptest.editar(a,'e1',w+2,'{"plantillaId":"00000000-0000-4000-8000-00000000a001"}'),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('2c fuera del alcance: comentario',w,
    cptest.editar(a,'e1',w+2,'{"comentario":"otro"}'),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('2d fuera del alcance: hora de fin',w,
    cptest.editar(a,'e1',w+2,jsonb_build_object('fin',(((w+2)::text||' 17:00')::timestamp at time zone 'Europe/Madrid')::text),1),
    al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('2e fuera del alcance: minutos de pausa',w,
    cptest.editar(a,'e1',w+2,'{"pausaMinutos":15}',1),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('2f fuera del alcance: pausa remunerada',w,
    cptest.editar(a,'e1',w+2,'{"pausaRemunerada":false}',1),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('2g fuera del alcance: aporta cobertura',w,
    cptest.editar(a,'e1',w+2,'{"aportaCobertura":false}',1),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('2h fuera del alcance: puesto',w,
    cptest.editar(a,'e1',w+2,'{"puestoId":"obrador"}',1),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('2i fuera del alcance: zona',w,
    cptest.editar(a,'e1',w+2,'{"zonaId":"sala"}',1),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('2j fuera del alcance: se añade bloqueo',w,
    cptest.editar(a,'e1',w+2,'{"bloqueado":true}'),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('2k fuera del alcance: la celda desaparece',w,
    cptest.quitar(a,'e1',w+2),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('2l fuera del alcance: se añade un tramo',w,
    cptest.editar(a,'e1',w+2,jsonb_build_object('tramos',cptest.tramos_de(a,'e1',w+2)||jsonb_build_array(jsonb_build_object(
      'inicio',(((w+2)::text||' 19:00')::timestamp at time zone 'Europe/Madrid')::text,
      'fin',(((w+2)::text||' 21:00')::timestamp at time zone 'Europe/Madrid')::text)))),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('2m fuera del alcance: celda vacía que se llena',w,
    a||jsonb_build_array(cptest.turno('e3',w+2,'10:00','18:00')),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('2n fuera del alcance: libre que pasa a turno',w,
    cptest.quitar(a,'e2',w+1)||jsonb_build_array(cptest.turno('e2',w+1,'10:00','18:00')),
    cptest.alcance(w,2,2),'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('2o fuera del alcance: persona no incluida',w,
    a||jsonb_build_array(cptest.turno('e3',w+1,'10:00','18:00')),
    cptest.alcance(w,0,6,'["e1"]'),'cuadra_propuesta_fuera_de_alcance');
end $t$;

do $t$
declare w date:='2027-01-11'; a jsonb; r jsonb;
begin
  a := cptest.actuales(w);
  r := cptest.aceptar(cptest.proponer(w,a,cptest.alcance(w,1,1)));
  perform cptest.ok('2p fuera del alcance: reenviar las celdas sin cambios se acepta',not (r ? 'error'),r->>'error');
end $t$;

-- =====================================================================
-- 3. Turnos bloqueados: la aceptación nunca los desbloquea ni los cambia,
--    aunque el alcance sea completo o la propuesta privada esté manipulada.
-- =====================================================================
do $t$
declare w date:='2027-01-18'; a jsonb; al jsonb;
begin
  perform cptest.base(w);
  a := cptest.actuales(w); al := cptest.alcance(w);
  perform cptest.rechaza('3a bloqueo: desbloquear con el mismo horario',w,
    cptest.editar(a,'e1',w,'{"bloqueado":false}'),al,'cuadra_propuesta_bloqueo_modificado');
  perform cptest.rechaza('3b bloqueo: desbloquear y cambiar el horario',w,
    cptest.editar(cptest.editar(a,'e1',w,'{"bloqueado":false}'),'e1',w,
      jsonb_build_object('fin',((w::text||' 15:00')::timestamp at time zone 'Europe/Madrid')::text),1),
    al,'cuadra_propuesta_bloqueo_modificado');
  perform cptest.rechaza('3c bloqueo: quitar la celda bloqueada',w,cptest.quitar(a,'e1',w),al);
  perform cptest.rechaza('3d bloqueo: desbloquear y cambiar el comentario',w,
    cptest.editar(a,'e1',w,'{"bloqueado":false,"comentario":"cambio"}'),al,'cuadra_propuesta_bloqueo_modificado');
  perform cptest.rechaza('3e bloqueo: desbloquear con alcance de solo ese día',w,
    cptest.editar(a,'e1',w,'{"bloqueado":false}'),cptest.alcance(w,0,0),'cuadra_propuesta_bloqueo_modificado');
  perform cptest.rechaza('3f bloqueo: desbloquear con alcance de solo esa persona',w,
    cptest.editar(a,'e1',w,'{"bloqueado":false}'),cptest.alcance(w,0,6,'["e1"]'),'cuadra_propuesta_bloqueo_modificado');
end $t$;

-- 3g: la propuesta se registra limpia y se manipula después en la tabla privada.
do $t$
declare w date:='2027-01-18'; a jsonb; p uuid; r jsonb;
begin
  a := cptest.actuales(w);
  p := cptest.proponer(w,a,cptest.alcance(w));
  update public.cp_propuestas set asignaciones=cptest.editar(asignaciones,'e1',w,'{"bloqueado":false}'),
    alcance=alcance||'{"regeneracionCompleta":true}' where id=p;
  r := cptest.aceptar(p);
  perform cptest.ok('3g bloqueo: propuesta privada manipulada no desbloquea',
    (r->>'error') like 'cuadra_propuesta_bloqueo_modificado%'
    and (cptest.celda(cptest.version(w,1),'e1',w)->>'bloqueado')::boolean
    and (cptest.cuadrante(w)).version_actual=1, coalesce(r->>'error',left(r::text,200)));
end $t$;

-- =====================================================================
-- 4. soloCeldasVacias: conserva todas las asignaciones existentes.
-- =====================================================================
do $t$
declare w date:='2027-01-25'; a jsonb; al jsonb; r jsonb; v1 uuid; v2 uuid; ok boolean:=true; e text; d date;
begin
  perform cptest.base(w);
  a := cptest.actuales(w); al := cptest.alcance(w,0,6,'[]',true);
  perform cptest.rechaza('4a solo vacías: cambiar un turno existente',w,
    cptest.editar(a,'e1',w+1,'{"comentario":"otro"}'),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('4b solo vacías: cambiar horario existente',w,
    cptest.editar(a,'e1',w+2,'{"pausaMinutos":0}',1),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('4c solo vacías: convertir un libre en turno',w,
    cptest.quitar(a,'e2',w+1)||jsonb_build_array(cptest.turno('e2',w+1,'10:00','18:00')),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('4d solo vacías: borrar un turno existente',w,
    cptest.quitar(a,'e1',w+2),al,'cuadra_propuesta_fuera_de_alcance');
  perform cptest.rechaza('4e solo vacías: llenar un vacío de otra persona fuera del alcance',w,
    a||jsonb_build_array(cptest.turno('e2',w+3,'10:00','18:00')),cptest.alcance(w,0,6,'["e3"]',true),
    'cuadra_propuesta_fuera_de_alcance');
  r := cptest.aceptar(cptest.proponer(w,a||jsonb_build_array(cptest.turno('e3',w,'10:00','18:00'),
    cptest.turno('e3',w+3,'08:00','16:00')),al));
  perform cptest.ok('4f solo vacías: llenar vacíos del alcance se acepta',not (r ? 'error'),r->>'error');
  v1 := cptest.version(w,1); v2 := cptest.version(w,2);
  foreach e in array array['e1','e2'] loop
    for d in select g::date from generate_series(w,w+6,interval '1 day') g loop
      if cptest.celda(v1,e,d) is distinct from cptest.celda(v2,e,d) then ok:=false; end if;
    end loop;
  end loop;
  perform cptest.ok('4g solo vacías: todas las asignaciones existentes se conservan',ok and v2 is not null);
end $t$;

-- =====================================================================
-- 5. Ausencias dentro del alcance: la propuesta no las sustituye.
-- =====================================================================
do $t$
declare w date:='2027-02-01'; a jsonb;
begin
  perform cptest.base(w);
  a := cptest.actuales(w);
  perform cptest.rechaza('5a ausencia: vacaciones sustituidas por un turno',w,
    cptest.quitar(a,'e2',w)||jsonb_build_array(cptest.turno('e2',w,'10:00','18:00')),cptest.alcance(w),
    'cuadra_propuesta_ausencia_modificada');
  perform cptest.rechaza('5b ausencia: vacaciones eliminadas',w,
    cptest.quitar(a,'e2',w),cptest.alcance(w),'cuadra_propuesta_ausencia_modificada');
end $t$;

-- =====================================================================
-- 6. Alcance guardado manipulado o incoherente.
-- =====================================================================
do $t$
declare w date:='2027-02-08'; a jsonb; p uuid; r jsonb;
begin
  perform cptest.base(w);
  a := cptest.actuales(w);
  p := cptest.proponer(w,a,cptest.alcance(w,1,1));
  update public.cp_propuestas set alcance=jsonb_set(alcance,'{desde}',to_jsonb((w-3)::text)) where id=p;
  r := cptest.aceptar(p);
  perform cptest.ok('6a alcance: fecha fuera del periodo',(r->>'error') like 'cuadra_alcance_invalido%',coalesce(r->>'error',left(r::text,200)));
  p := cptest.proponer(w,a,cptest.alcance(w,1,1));
  update public.cp_propuestas set alcance=alcance||'{"empleados":"e1"}' where id=p;
  r := cptest.aceptar(p);
  perform cptest.ok('6b alcance: lista de personas inválida',(r->>'error') like 'cuadra_alcance_invalido%',coalesce(r->>'error',left(r::text,200)));
  p := cptest.proponer(w,a,cptest.alcance(w,1,1));
  update public.cp_propuestas set alcance=alcance||'{"regeneracionCompleta":true}' where id=p;
  r := cptest.aceptar(p);
  perform cptest.ok('6c alcance: «completa» contradice las fechas',(r->>'error') like 'cuadra_alcance_invalido%',coalesce(r->>'error',left(r::text,200)));
  p := cptest.proponer(w,a,cptest.alcance(w,1,1));
  update public.cp_propuestas set alcance=alcance||'{"soloCeldasVacias":"si"}' where id=p;
  r := cptest.aceptar(p);
  perform cptest.ok('6d alcance: soloCeldasVacias no booleano',(r->>'error') like 'cuadra_alcance_invalido%',coalesce(r->>'error',left(r::text,200)));
end $t$;

-- =====================================================================
-- 7. Primer cuadrante (sin versión base): fuera del alcance todo está vacío.
-- =====================================================================
do $t$
declare w date:='2027-02-15'; r jsonb;
begin
  perform cptest.rechaza('7a sin base: turno fuera del alcance',w,
    jsonb_build_array(cptest.turno('e1',w+1,'10:00','18:00'),cptest.turno('e1',w+3,'10:00','18:00')),
    cptest.alcance(w,1,1),'cuadra_propuesta_fuera_de_alcance');
  r := cptest.aceptar(cptest.proponer(w,jsonb_build_array(cptest.turno('e1',w+1,'10:00','18:00')),cptest.alcance(w,1,1)));
  perform cptest.ok('7b sin base: turno dentro del alcance se acepta',not (r ? 'error')
    and (cptest.cuadrante(w)).version_actual=1,r->>'error');
end $t$;

-- =====================================================================
-- 8. Caducidad, revisiones obsoletas e idempotencia.
-- =====================================================================
do $t$
declare w date:='2027-02-22'; a jsonb; p uuid; p2 uuid; r jsonb; r2 jsonb; op uuid:=gen_random_uuid(); n int; q uuid;
begin
  perform cptest.base(w);
  a := cptest.actuales(w);
  -- caducada
  p := cptest.proponer(w,a,cptest.alcance(w,1,1));
  update public.cp_propuestas set caduca_at=now()-interval '1 second' where id=p;
  r := cptest.aceptar(p);
  perform cptest.ok('8a caducada',(r->>'error') like 'cuadra_propuesta_caducada%',coalesce(r->>'error',left(r::text,200)));
  -- configuración cambiada después de proponer
  p := cptest.proponer(w,a,cptest.alcance(w,1,1));
  update public.cp_config_local set revision=revision+1 where local_id='loc_test';
  r := cptest.aceptar(p);
  perform cptest.ok('8b configuración obsoleta',(r->>'error') like 'cuadra_entradas_desactualizadas:configuracion%',coalesce(r->>'error',left(r::text,200)));
  -- disponibilidad cambiada después de proponer
  p := cptest.proponer(w,a,cptest.alcance(w,1,1));
  insert into public.cp_disponibilidad_revision(empresa_id,empleado_id,revision) values ('emp_test','e3',1)
    on conflict (empresa_id,empleado_id) do update set revision=public.cp_disponibilidad_revision.revision+1;
  r := cptest.aceptar(p);
  perform cptest.ok('8c disponibilidad obsoleta',(r->>'error') like 'cuadra_entradas_desactualizadas:disponibilidad%',coalesce(r->>'error',left(r::text,200)));
  -- cuadrante guardado a mano después de proponer
  p := cptest.proponer(w,a,cptest.alcance(w,1,1));
  q := (cptest.cuadrante(w)).id;
  perform cptest.como_encargado();
  perform public.cp_guardar_borrador('emp_test','loc_test',w,w+6,q,1,a);
  reset role;
  r := cptest.aceptar(p);
  perform cptest.ok('8d cuadrante obsoleto',(r->>'error') like 'cuadra_entradas_desactualizadas:cuadrante%',coalesce(r->>'error',left(r::text,200)));
  -- idempotencia
  a := cptest.actuales(w);
  p := cptest.proponer(w,a,cptest.alcance(w,1,1));
  p2 := cptest.proponer(w,a,cptest.alcance(w,1,1));
  r := cptest.aceptar(p,op);
  r2 := cptest.aceptar(p,op);
  select count(*) into n from public.cp_versiones where cuadrante_id=(cptest.cuadrante(w)).id;
  perform cptest.ok('8e reintento con la misma operación devuelve el mismo resultado',
    not (r ? 'error') and r=r2 and n=3,coalesce(r->>'error',r2->>'error','versiones='||n));
  r := cptest.aceptar(p);
  perform cptest.ok('8f otra operación sobre una propuesta aceptada',(r->>'error') like 'cuadra_propuesta_ya_aceptada%',coalesce(r->>'error',left(r::text,200)));
  r := cptest.aceptar(p2,op);
  perform cptest.ok('8g la misma operación en otra propuesta',(r->>'error') like 'cuadra_operation_id_reutilizado%',coalesce(r->>'error',left(r::text,200)));
  r := cptest.aceptar(p2);
  perform cptest.ok('8h otra propuesta sobre la revisión ya sustituida',(r->>'error') like 'cuadra_entradas_desactualizadas:cuadrante%',coalesce(r->>'error',left(r::text,200)));
end $t$;

-- Resumen
select case when ok then 'ok' else 'FALLA' end as resultado, caso, coalesce(detalle,'') as detalle
  from cptest.resultados order by n;
do $fin$
declare v_fallos int; v_total int;
begin
  select count(*) filter (where not ok), count(*) into v_fallos, v_total from cptest.resultados;
  if v_fallos > 0 then raise exception 'cuadra_p0_fallos_%_de_%', v_fallos, v_total; end if;
  raise notice 'cuadra_p0_ok_%', v_total;
end $fin$;
