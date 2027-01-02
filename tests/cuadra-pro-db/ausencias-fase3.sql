-- CUADRA PRO · Fase 3 (ausencias y vacaciones) en PostgreSQL desechable y PGlite.
-- Se ejecuta después del preludio, la fixture (con pm13_registrar_ausencia de Personal),
-- las migraciones CUADRA PRO y assertions.sql. Es independiente de los demás casos.
-- Datos inventados, con empresa y locales propios. Nunca contra QA ni producción.
-- Las fechas van a partir de un lunes a 5 semanas vista, para que «sin fechas
-- pasadas» siga siendo cierto cuando se vuelva a ejecutar.
--
-- G: lectura de las ausencias de Personal en el equipo (tipo solo para quien puede verlo).
-- H: avisos del validador (turno en ausencia, sin registrar, tipo distinto, registrada,
--    datos ilegibles, cómputo y cp_validar_cuadrante con los datos de hoy).
-- I: solicitudes de la persona (pedir, repetir, límites, retirar).
-- J: lectura de solicitudes para quien planifica (coincidencias, turnos afectados, alcance).
-- K: aprobar y rechazar (permisos, revisión, registro en Personal, repetición, solapes).

\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema cpaus;
create table cpaus.resultados (n serial primary key, caso text not null, ok boolean not null, detalle text);
create table cpaus.vars (clave text primary key, valor text);

create function cpaus.ok(p_caso text, p_ok boolean, p_detalle text default null) returns void
language sql as $$ insert into cpaus.resultados(caso,ok,detalle) values (p_caso,coalesce(p_ok,false),p_detalle) $$;

create function cpaus.uid(p text) returns uuid language sql immutable as
$$ select ('00000000-0000-4000-8000-0000000000'||p)::uuid $$;

-- Ejecuta p_sql (una expresión jsonb) como el usuario indicado y captura el error.
create function cpaus.como(p_usuario text, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub',cpaus.uid(p_usuario)::text,'role','authenticated','aal','aal1')::text, true);
  set local role authenticated;
  begin
    execute 'select ('||p_sql||')::jsonb' into r;
  exception when others then r := jsonb_build_object('error',sqlerrm);
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;

create function cpaus.tramo(p_fecha date, p_desde text, p_hasta text) returns jsonb language sql as $$
  select jsonb_build_object('inicioLocal',p_fecha::text||'T'||p_desde||':00','finLocal',p_fecha::text||'T'||p_hasta||':00',
    'pausaMinutos',0,'pausaRemunerada',false,'aportaCobertura',true,'puestoId',null)
$$;
create function cpaus.turno(p_emp text, p_fecha date) returns jsonb language sql as $$
  select jsonb_build_object('empleadoId',p_emp,'fecha',p_fecha,'estado','asignado','bloqueado',false,
    'tramos',jsonb_build_array(cpaus.tramo(p_fecha,'09:00','13:00')))
$$;
create function cpaus.estado(p_emp text, p_fecha date, p_estado text) returns jsonb language sql as $$
  select jsonb_build_object('empleadoId',p_emp,'fecha',p_fecha,'estado',p_estado,'bloqueado',false,'tramos','[]'::jsonb)
$$;

-- Guarda el borrador del periodo en el local (crea o sustituye la versión actual).
create function cpaus.guardar(p_usuario text, p_local text, p_ini date, p_asig jsonb) returns jsonb language plpgsql as $$
declare c public.cp_cuadrantes%rowtype;
begin
  select * into c from public.cp_cuadrantes where empresa_id='emp_aus' and local_id=p_local and fecha_inicio=p_ini and fecha_fin=p_ini+6;
  return cpaus.como(p_usuario, format('public.cp_guardar_borrador(%L,%L,%L::date,%L::date,%L::uuid,%s,%L::jsonb)',
    'emp_aus',p_local,p_ini,p_ini+6,c.id,coalesce(c.version_actual,0),p_asig));
end $$;

create function cpaus.validar(p_usuario text, p_local text, p_ini date) returns jsonb language sql as $$
  select cpaus.como(p_usuario, format('public.cp_validar_cuadrante(%L,%L,%L::date,%L::date)','emp_aus',p_local,p_ini,p_ini+6))
$$;

create function cpaus.equipo(p_usuario text, p_local text, p_ini date) returns jsonb language sql as $$
  select cpaus.como(p_usuario, format('public.cp_leer_equipo_planificacion(%L,%L,%L::date,%L::date)','emp_aus',p_local,p_ini,p_ini+6))
$$;

create function cpaus.persona(r jsonb, p_emp text) returns jsonb language sql as $$
  select x from jsonb_array_elements(coalesce(r->'empleados','[]'::jsonb)) x where x->>'id'=p_emp limit 1
$$;

create function cpaus.aviso(r jsonb, p_codigo text, p_emp text default null) returns jsonb language sql as $$
  select c from jsonb_array_elements(coalesce(r->'conflictos','[]'::jsonb)) c
   where c->>'codigo'=p_codigo and (p_emp is null or c->>'empleadoId'=p_emp) limit 1
$$;
create function cpaus.cuantos(r jsonb, p_codigo text, p_emp text default null) returns int language sql as $$
  select count(*)::int from jsonb_array_elements(coalesce(r->'conflictos','[]'::jsonb)) c
   where c->>'codigo'=p_codigo and (p_emp is null or c->>'empleadoId'=p_emp)
$$;
create function cpaus.codigos(r jsonb) returns text language sql as $$
  select coalesce(r->>'error', string_agg((c->>'codigo')||':'||coalesce(c->>'severidad','?')||':'||coalesce(c->>'empleadoId','')
    ||':'||coalesce(c->>'fecha',''),', '))
    from jsonb_array_elements(coalesce(r->'conflictos','[]'::jsonb)) c
$$;

create function cpaus.ausencia(p_id text, p_tipo text, p_ini date, p_fin date, p_estado text default 'ACTIVA') returns jsonb language sql as $$
  select jsonb_build_object('id',p_id,'tipo',p_tipo,'fechaInicio',p_ini::text,'fechaFin',p_fin::text,
    'dias',(p_fin-p_ini)+1,'estado',p_estado)
$$;
create function cpaus.poner_ausencias(p_emp text, p_lista jsonb) returns void language sql as $$
  update public.empleados set datos = jsonb_set(datos,'{ausencias}',p_lista,true) where id=p_emp
$$;
create function cpaus.solicitud(r jsonb) returns jsonb language sql as $$ select r->'solicitud' $$;

------------------------------------------------------------------ datos
insert into auth.users(id) select cpaus.uid(x) from unnest(array['c1','c2','d1','d5','d9']) x;
insert into public.empresas(id,nombre) values ('emp_aus','Empresa ausencias');
insert into public.locales(id,empresa_id,nombre) values ('loc_a','emp_aus','Local A'),('loc_b','emp_aus','Local B');
insert into public.empleados(id,empresa_id,local_id,nombre,datos) values
  ('a1','emp_aus','loc_a','Persona A1','{"puesto":"barra"}'),
  ('a2','emp_aus','loc_a','Persona A2','{"puesto":"barra"}'),
  ('a3','emp_aus','loc_a','Persona A3','{"puesto":"barra"}'),
  ('a4','emp_aus','loc_a','Persona A4','{"puesto":"barra","ausencias":{"formato":"antiguo"}}'),
  ('a5','emp_aus','loc_a','Persona A5','{"puesto":"barra"}');
insert into public.perfiles(user_id,rol,empleado_id) values
  (cpaus.uid('c1'),'Encargado',null),(cpaus.uid('c2'),'Encargado',null),
  (cpaus.uid('d1'),'Camarero/a','a1'),(cpaus.uid('d5'),'Camarero/a','a5'),(cpaus.uid('d9'),'Camarero/a',null);
insert into public.membresias_usuario(id,user_id,empresa_id,local_id,todos_locales,rol) values
  (301,cpaus.uid('c1'),'emp_aus','loc_a',false,'Encargado'),
  (302,cpaus.uid('c2'),'emp_aus','loc_b',false,'Encargado'),
  (303,cpaus.uid('d1'),'emp_aus','loc_a',false,'Camarero/a'),
  (305,cpaus.uid('d5'),'emp_aus','loc_a',false,'Camarero/a'),
  (309,cpaus.uid('d9'),'emp_aus','loc_a',false,'Camarero/a');
insert into public.cp_config_local(empresa_id,local_id,revision,zona_horaria,configuracion) values
  ('emp_aus','loc_a',1,'Europe/Madrid','{"puestos":["barra"]}'::jsonb),
  ('emp_aus','loc_b',1,'Europe/Madrid','{"puestos":["barra"]}'::jsonb);
-- A3 también trabaja en el local B.
insert into public.cp_empleado_local(empresa_id,empleado_id,local_id,vigente_desde)
  values ('emp_aus','a3','loc_b',date '2020-01-01');

do $t$
declare w date := (date_trunc('week', current_date)::date + 35);  -- lunes a 5 semanas vista
        r jsonb; r2 jsonb; p jsonb; s1 jsonb; s2 jsonb; s3 jsonb; s4 jsonb; v text;
begin
  insert into cpaus.vars values ('w', w::text);
  -- Personal: A1 de vacaciones L-X (y una anulada el jueves), A2 de baja el martes,
  -- A3 con «Otro» el miércoles.
  perform cpaus.poner_ausencias('a1', jsonb_build_array(cpaus.ausencia('aus-1','Vacaciones',w,w+2),
                                                        cpaus.ausencia('aus-2','Vacaciones',w+3,w+3,'ANULADA')));
  perform cpaus.poner_ausencias('a2', jsonb_build_array(cpaus.ausencia('aus-3','Baja médica',w+1,w+1)));
  perform cpaus.poner_ausencias('a3', jsonb_build_array(cpaus.ausencia('aus-4','Otro',w+2,w+2)));

  ---------------------------------------------------------------- G. Lectura
  r := cpaus.equipo('c1','loc_a',w);
  p := cpaus.persona(r,'a1');
  perform cpaus.ok('G1 el equipo trae la ausencia activa de Personal y no la anulada',
    jsonb_array_length(coalesce(p->'ausencias','[]'))=1 and p->'ausencias'->0->>'id'='aus-1'
    and p->'ausencias'->0->>'tipo'='Vacaciones' and p->'ausencias'->0->>'estadoCelda'='vacaciones'
    and p->'ausencias'->0->>'fechaInicio'=w::text and p->'ausencias'->0->>'fechaFin'=(w+2)::text, coalesce(r->>'error',p::text));
  p := cpaus.persona(r,'a2');
  perform cpaus.ok('G2 quien gestiona su local ve que es una baja médica',
    p->'ausencias'->0->>'tipo'='Baja médica' and (p->'ausencias'->0->>'tipoVisible')::boolean
    and p->'ausencias'->0->>'estadoCelda'='baja', p::text);
  r2 := cpaus.equipo('c2','loc_b',w);
  p := cpaus.persona(r2,'a3');
  perform cpaus.ok('G3 quien planifica otro local no ve el tipo: «Ausencia»',
    p->'ausencias'->0->>'tipo'='Ausencia' and not (p->'ausencias'->0->>'tipoVisible')::boolean
    and p->'ausencias'->0->>'estadoCelda'='ausencia' and p->'ausencias'->0->>'id'='aus-4', coalesce(r2->>'error',p::text));
  p := cpaus.persona(r,'a4');
  perform cpaus.ok('G4 datos de ausencias ilegibles se marcan y no rompen la lectura',
    p is not null and (p->>'ausenciasLegibles')::boolean is false and jsonb_array_length(p->'ausencias')=0, p::text);
  r2 := cpaus.equipo('c1','loc_a',w+7);
  perform cpaus.ok('G5 una ausencia fuera del periodo no aparece',
    jsonb_array_length(cpaus.persona(r2,'a1')->'ausencias')=0 and (cpaus.persona(r2,'a1')->>'ausenciasLegibles')::boolean, cpaus.persona(r2,'a1')::text);

  ---------------------------------------------------------------- H. Validador
  r := cpaus.guardar('c1','loc_a',w, jsonb_build_array(
        cpaus.turno('a1',w), cpaus.estado('a1',w+1,'formacion'), cpaus.estado('a1',w+2,'vacaciones'),
        cpaus.estado('a5',w+3,'vacaciones'), cpaus.estado('a5',w+4,'vacaciones'),
        cpaus.estado('a2',w+1,'vacaciones'), cpaus.estado('a2',w+2,'libre'), cpaus.turno('a4',w)));
  perform cpaus.ok('H1 un turno en un día de vacaciones registradas es rojo',
    (select count(*)=1 from jsonb_array_elements(r->'conflictos') c
      where c->>'codigo'='turno_en_ausencia' and c->>'empleadoId'='a1' and c->>'fecha'=w::text and c->>'severidad'='rojo'), cpaus.codigos(r));
  perform cpaus.ok('H2 una formación dentro de la ausencia también es roja',
    (select count(*)=1 from jsonb_array_elements(r->'conflictos') c
      where c->>'codigo'='turno_en_ausencia' and c->>'empleadoId'='a1' and c->>'fecha'=(w+1)::text), cpaus.codigos(r));
  perform cpaus.ok('H3 la celda de vacaciones que coincide con Personal no avisa',
    cpaus.aviso(r,'ausencia_sin_registrar','a1') is null and cpaus.aviso(r,'ausencia_tipo_distinto','a1') is null, cpaus.codigos(r));
  perform cpaus.ok('H4 vacaciones en el cuadrante sin registrar en Personal: un naranja con sus fechas',
    cpaus.cuantos(r,'ausencia_sin_registrar','a5')=1 and cpaus.aviso(r,'ausencia_sin_registrar','a5')->>'severidad'='naranja'
    and cpaus.aviso(r,'ausencia_sin_registrar','a5')->>'fecha'=(w+3)::text and cpaus.aviso(r,'ausencia_sin_registrar','a5')->>'fechaFin'=(w+4)::text
    and (cpaus.aviso(r,'ausencia_sin_registrar','a5')->>'dias')::int=2, cpaus.codigos(r));
  perform cpaus.ok('H5 el cuadrante dice vacaciones y Personal dice baja: naranja',
    cpaus.aviso(r,'ausencia_tipo_distinto','a2')->>'severidad'='naranja' and cpaus.aviso(r,'ausencia_sin_registrar','a2') is null, cpaus.codigos(r));
  perform cpaus.ok('H6 ningún aviso del validador nombra la baja médica',
    position('médica' in coalesce((r->'conflictos')::text,'x médica')) = 0, (r->'conflictos')::text);
  perform cpaus.ok('H7 los datos ilegibles de Personal son naranja y dejan pendiente «ausencias de Personal»',
    cpaus.aviso(r,'ausencias_personal_ilegibles','a4')->>'severidad'='naranja'
    and (r->'pendientes') ? 'ausencias de Personal', cpaus.codigos(r));
  perform cpaus.ok('H8 con rojos no es válido para publicar y el resumen los cuenta',
    not (r->>'validoParaPublicar')::boolean and (r->'resumen'->>'rojo')::int >= 2
    and r->>'validacionEstado'='con_errores', coalesce(r->>'error',(r->'resumen')::text));

  -- Días de ausencia sin celda o libres: azul informativo, uno por ausencia.
  r := cpaus.guardar('c1','loc_a',w, jsonb_build_array(cpaus.turno('a1',w+4), cpaus.estado('a2',w+1,'libre')));
  perform cpaus.ok('H9 ausencia registrada en días vacíos: un azul con las fechas del periodo',
    cpaus.cuantos(r,'ausencia_registrada','a1')=1 and cpaus.aviso(r,'ausencia_registrada','a1')->>'severidad'='azul'
    and cpaus.aviso(r,'ausencia_registrada','a1')->>'fecha'=w::text and cpaus.aviso(r,'ausencia_registrada','a1')->>'fechaFin'=(w+2)::text
    and cpaus.aviso(r,'turno_en_ausencia','a1') is null, cpaus.codigos(r));
  perform cpaus.ok('H10 un día libre dentro de la baja también se informa en azul',
    cpaus.aviso(r,'ausencia_registrada','a2')->>'severidad'='azul', cpaus.codigos(r));

  -- Cómputo: con ausencia registrada en la semana no se compara con el contrato.
  insert into public.cp_contratos(empresa_id,empleado_id,vigente_desde,vigente_hasta,tipo_contrato,modalidad_jornada,minutos_semanales_objetivo)
    values ('emp_aus','a1',w-365,null,'indefinido','completa',2400),('emp_aus','a5',w-365,null,'indefinido','completa',2400);
  r := cpaus.guardar('c1','loc_a',w, jsonb_build_array(cpaus.turno('a1',w+3), cpaus.turno('a1',w+4), cpaus.turno('a5',w+3)));
  perform cpaus.ok('H11 semana con ausencia registrada: cómputo pendiente y sin «por debajo del contrato»',
    (select h->>'estado' from jsonb_array_elements(r->'horas') h where h->>'empleadoId'='a1')='pendiente_ausencias'
    and cpaus.aviso(r,'computo_ausencias_pendiente','a1')->>'severidad'='azul'
    and cpaus.aviso(r,'jornada_contrato_por_debajo','a1') is null
    and cpaus.aviso(r,'jornada_contrato_por_debajo','a5') is not null, cpaus.codigos(r));

  -- Otro local: el tipo no se revela.
  r := cpaus.guardar('c2','loc_b',w, jsonb_build_array(cpaus.turno('a3',w+2), cpaus.estado('a3',w+3,'vacaciones')));
  perform cpaus.ok('H12 en el otro local el turno en ausencia es rojo',
    cpaus.aviso(r,'turno_en_ausencia','a3')->>'severidad'='rojo', cpaus.codigos(r));
  r := cpaus.guardar('c2','loc_b',w, jsonb_build_array(cpaus.estado('a3',w+2,'vacaciones')));
  perform cpaus.ok('H13 sin permiso sobre su personal no hay aviso de tipo distinto ni de «sin registrar»',
    cpaus.aviso(r,'ausencia_tipo_distinto','a3') is null and cpaus.aviso(r,'ausencia_sin_registrar','a3') is null, cpaus.codigos(r));

  -- Volver a comprobar con los datos de hoy, sin guardar.
  r := cpaus.guardar('c1','loc_a',w, jsonb_build_array(cpaus.turno('a5',w+2)));
  perform cpaus.ok('H14a sin ausencia, el turno no avisa', cpaus.aviso(r,'turno_en_ausencia','a5') is null, cpaus.codigos(r));
  perform cpaus.poner_ausencias('a5', jsonb_build_array(cpaus.ausencia('aus-5','Otro',w+2,w+2)));
  r := cpaus.validar('c1','loc_a',w);
  perform cpaus.ok('H14b tras registrarla en Personal, «Comprobar de nuevo» la marca en rojo',
    cpaus.aviso(r,'turno_en_ausencia','a5')->>'severidad'='rojo' and not (r->>'validoParaPublicar')::boolean, cpaus.codigos(r));
  perform cpaus.poner_ausencias('a5', '[]'::jsonb);
  r := cpaus.validar('c1','loc_a',w);
  perform cpaus.ok('H14c anulada de nuevo, deja de avisar', cpaus.aviso(r,'turno_en_ausencia','a5') is null, cpaus.codigos(r));

  ---------------------------------------------------------------- I. Solicitudes de la persona
  r := cpaus.como('d5', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','vacaciones',w+14,w+16,'Viaje familiar','10000000-0000-4000-8000-000000000001'));
  s1 := cpaus.solicitud(r);
  perform cpaus.ok('I1 la persona pide vacaciones: pendiente, revisión 1, tres días',
    s1->>'estado'='pendiente' and (s1->>'revision')::int=1 and s1->>'tipo'='Vacaciones' and (s1->>'dias')::int=3
    and s1->>'nota'='Viaje familiar' and not (r->>'replay')::boolean, r::text);
  insert into cpaus.vars values ('s1', s1->>'id');
  r := cpaus.como('d5', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','Vacaciones',w+14,w+16,'Viaje familiar','10000000-0000-4000-8000-000000000001'));
  perform cpaus.ok('I2 repetir la misma operación devuelve la misma solicitud', (r->>'replay')::boolean and r->'solicitud'->>'id'=s1->>'id', r::text);
  r := cpaus.como('d5', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','Vacaciones',w+14,w+17,null,'10000000-0000-4000-8000-000000000001'));
  perform cpaus.ok('I3 la misma operación con otros datos se rechaza', r->>'error'='cuadra_operacion_conflicto', r::text);
  r := cpaus.como('d5', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','Otro',w+16,w+18,null,'10000000-0000-4000-8000-000000000002'));
  perform cpaus.ok('I4 no se puede solapar con otra solicitud suya', r->>'error'='cuadra_solicitud_solapada', r::text);
  r := cpaus.como('d5', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','Otro',current_date-1,current_date,null,'10000000-0000-4000-8000-000000000003'));
  perform cpaus.ok('I5 no se piden fechas pasadas', r->>'error'='cuadra_solicitud_fecha_pasada', r::text);
  r := cpaus.como('d5', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','Vacaciones',w+60,w+121,null,'10000000-0000-4000-8000-000000000004'));
  perform cpaus.ok('I6 más de 61 días seguidos o fin antes de inicio se rechaza',
    r->>'error'='cuadra_solicitud_fechas_invalidas'
    and cpaus.como('d5', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','Vacaciones',w+60,w+59,null,'10000000-0000-4000-8000-000000000005'))->>'error'='cuadra_solicitud_fechas_invalidas', r::text);
  r := cpaus.como('d5', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','Baja médica',w+30,w+31,null,'10000000-0000-4000-8000-000000000006'));
  perform cpaus.ok('I7 una baja no se pide: la registra Personal', r->>'error'='cuadra_solicitud_tipo_invalido', r::text);
  r := cpaus.como('d9', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','Vacaciones',w+30,w+31,null,'10000000-0000-4000-8000-000000000007'));
  perform cpaus.ok('I8 una cuenta sin ficha de trabajador no puede pedir', r->>'error'='cuadra_trabajador_no_vinculado', r::text);
  r := cpaus.como('d1', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','Vacaciones',w+1,w+5,null,'10000000-0000-4000-8000-000000000008'));
  perform cpaus.ok('I9 no se pide lo que ya está registrado en Personal', r->>'error'='cuadra_solicitud_ya_registrada', r::text);
  r := cpaus.como('d5', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','Otro',w+30,w+30,repeat('x',301),'10000000-0000-4000-8000-000000000009'));
  perform cpaus.ok('I10 la nota no pasa de 300 caracteres', r->>'error'='cuadra_solicitud_nota_larga', r::text);
  r := cpaus.como('d5', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L)','Otro',w+30,w+30,null,null));
  perform cpaus.ok('I11 sin identificador de operación no se guarda', r->>'error'='cuadra_operacion_requerida', r::text);
  r := cpaus.como('d5', 'public.cp_leer_mis_solicitudes_ausencia()');
  r2 := cpaus.como('d1', 'public.cp_leer_mis_solicitudes_ausencia()');
  perform cpaus.ok('I12 cada persona ve solo sus solicitudes y sus ausencias',
    jsonb_array_length(r->'solicitudes')=1 and r->'solicitudes'->0->>'id'=s1->>'id'
    and jsonb_array_length(r2->'solicitudes')=0 and r2->'ausencias'->0->>'id'='aus-1' and r2->'ausencias'->0->>'tipo'='Vacaciones', r::text||' '||r2::text);
  r := cpaus.como('d5', format('public.cp_retirar_solicitud_ausencia(%L::uuid,%s)',s1->>'id',7));
  perform cpaus.ok('I13 retirar con una revisión vieja se rechaza', r->>'error'='cuadra_revision_desactualizada', r::text);
  r := cpaus.como('d1', format('public.cp_retirar_solicitud_ausencia(%L::uuid,%s)',s1->>'id',1));
  perform cpaus.ok('I14 nadie retira la solicitud de otra persona', r->>'error'='cuadra_solicitud_no_encontrada', r::text);
  r := cpaus.como('d5', format('public.cp_retirar_solicitud_ausencia(%L::uuid,%s)',s1->>'id',1));
  perform cpaus.ok('I15 la persona retira su solicitud pendiente', r->'solicitud'->>'estado'='retirada' and (r->'solicitud'->>'revision')::int=2, r::text);
  r := cpaus.como('d5', format('public.cp_retirar_solicitud_ausencia(%L::uuid,%s)',s1->>'id',2));
  perform cpaus.ok('I16 una solicitud retirada no se vuelve a retirar', r->>'error'='cuadra_solicitud_no_pendiente', r::text);
  perform cpaus.ok('I17 anon no puede pedir ni resolver',
    not has_function_privilege('anon','public.cp_solicitar_ausencia(text,date,date,text,uuid)','EXECUTE')
    and not has_function_privilege('anon','public.cp_resolver_solicitud_ausencia(uuid,text,text,bigint)','EXECUTE'));
  r := cpaus.como('d5', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','Vacaciones',w+14,w+15,null,'10000000-0000-4000-8000-000000000010'));
  perform cpaus.ok('I18 tras retirarla se puede volver a pedir esas fechas', r->'solicitud'->>'estado'='pendiente', r::text);

  ---------------------------------------------------------------- J. Lectura para quien planifica
  s2 := cpaus.solicitud(cpaus.como('d5', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','Vacaciones',w+21,w+22,'Boda','10000000-0000-4000-8000-000000000011')));
  perform cpaus.poner_ausencias('a2', jsonb_build_array(cpaus.ausencia('aus-3','Baja médica',w+1,w+1), cpaus.ausencia('aus-6','Baja médica',w+22,w+23)));
  r := cpaus.guardar('c1','loc_a',w+21, jsonb_build_array(cpaus.turno('a5',w+21), cpaus.turno('a1',w+23)));
  perform cpaus.ok('J1 una solicitud pendiente que coincide con un turno es naranja',
    cpaus.aviso(r,'solicitud_pendiente','a5')->>'severidad'='naranja' and cpaus.aviso(r,'solicitud_pendiente','a5')->>'solicitudId'=s2->>'id', cpaus.codigos(r));
  r := cpaus.como('c1', format('public.cp_leer_solicitudes_ausencia(%L,%L,%L::date,%L::date)','emp_aus','loc_a',w+14,w+27));
  p := (select x from jsonb_array_elements(coalesce(r->'solicitudes','[]')) x where x->>'id'=s2->>'id');
  perform cpaus.ok('J2 quien gestiona el local ve la solicitud con su nota y puede resolverla',
    p->>'estado'='pendiente' and p->>'nota'='Boda' and p->>'empleadoNombre'='Persona A5' and (p->>'puedeResolver')::boolean, coalesce(r->>'error',p::text));
  perform cpaus.ok('J3 coincidencias: otra persona del equipo ausente esas fechas, sin el tipo',
    exists(select 1 from jsonb_array_elements(p->'coincidencias') c where c->>'empleadoId'='a2' and c->>'origen'='registrada')
    and position('médica' in (p->'coincidencias')::text)=0, (p->'coincidencias')::text);
  perform cpaus.ok('J4 turnos afectados: el turno del borrador en esas fechas',
    jsonb_array_length(p->'turnosAfectados')=1 and p->'turnosAfectados'->0->>'fecha'=(w+21)::text, (p->'turnosAfectados')::text);
  perform cpaus.ok('J5 la retirada no aparece y la otra pendiente sí',
    not exists(select 1 from jsonb_array_elements(r->'solicitudes') x where x->>'id'=s1->>'id')
    and (select count(*) from jsonb_array_elements(r->'solicitudes') x where x->>'estado'='pendiente')=2, r::text);
  r := cpaus.como('c2', format('public.cp_leer_solicitudes_ausencia(%L,%L,%L::date,%L::date)','emp_aus','loc_b',w+14,w+27));
  r2 := cpaus.como('c2', format('public.cp_leer_solicitudes_ausencia(%L,%L,%L::date,%L::date)','emp_aus','loc_a',w+14,w+27));
  perform cpaus.ok('J6 otro local no ve las solicitudes de quien no trabaja allí ni puede leer el local ajeno',
    jsonb_array_length(r->'solicitudes')=0 and r2->>'error'='cuadra_local_no_autorizado', r::text||' '||r2::text);
  r := cpaus.como('d5', format('public.cp_leer_solicitudes_ausencia(%L,%L,%L::date,%L::date)','emp_aus','loc_a',w+14,w+27));
  perform cpaus.ok('J7 un trabajador no lee las solicitudes del equipo', r->>'error'='cuadra_local_no_autorizado', r::text);
  r := cpaus.equipo('c1','loc_a',w+21);
  perform cpaus.ok('J8 el equipo trae las solicitudes pendientes sin la nota',
    cpaus.persona(r,'a5')->'solicitudesAusencia'->0->>'estado'='pendiente'
    and not (cpaus.persona(r,'a5')->'solicitudesAusencia'->0 ? 'nota'), (cpaus.persona(r,'a5')->'solicitudesAusencia')::text);

  ---------------------------------------------------------------- K. Aprobar y rechazar
  r := cpaus.como('c2', format('public.cp_resolver_solicitud_ausencia(%L::uuid,%L,%L,%s)',s2->>'id','aprobar',null,1));
  perform cpaus.ok('K1 quien no gestiona el personal de su local no la resuelve', r->>'error'='cuadra_solicitud_no_autorizada', r::text);
  r := cpaus.como('d5', format('public.cp_resolver_solicitud_ausencia(%L::uuid,%L,%L,%s)',s2->>'id','aprobar',null,1));
  perform cpaus.ok('K2 la propia persona no se la aprueba', r->>'error'='cuadra_solicitud_no_autorizada', r::text);
  r := cpaus.como('c1', format('public.cp_resolver_solicitud_ausencia(%L::uuid,%L,%L,%s)',s2->>'id','rechazar','  ',1));
  perform cpaus.ok('K3 rechazar exige un motivo', r->>'error'='cuadra_motivo_requerido', r::text);
  r := cpaus.como('c1', format('public.cp_resolver_solicitud_ausencia(%L::uuid,%L,%L,%s)',s2->>'id','aprobar',null,5));
  perform cpaus.ok('K4 aprobar con una revisión vieja se rechaza', r->>'error'='cuadra_revision_desactualizada', r::text);
  r := cpaus.como('c1', format('public.cp_resolver_solicitud_ausencia(%L::uuid,%L,%L,%s)',s2->>'id','otra cosa',null,1));
  perform cpaus.ok('K5 solo se aprueba o se rechaza', r->>'error'='cuadra_decision_invalida', r::text);
  r := cpaus.como('c1', format('public.cp_resolver_solicitud_ausencia(%L::uuid,%L,%L,%s)',s2->>'id','aprobar',null,1));
  perform cpaus.ok('K6 aprobar la registra en Personal con su identidad',
    r->'solicitud'->>'estado'='aprobada' and r->'solicitud'->>'ausenciaId'='cp-solicitud:'||(s2->>'id')
    and (select count(*) from public.empleados e, jsonb_array_elements(e.datos->'ausencias') a
          where e.id='a5' and a->>'id'='cp-solicitud:'||(s2->>'id') and a->>'tipo'='Vacaciones'
            and a->>'fechaInicio'=(w+21)::text and a->>'fechaFin'=(w+22)::text and a->>'estado'='ACTIVA')=1, r::text);
  perform cpaus.ok('K7 Personal deja su auditoría de la ausencia',
    exists(select 1 from private.pm11_auditoria_prueba where empleado_id='a5' and accion='Personal · registrar ausencia'
             and detalle->>'ausenciaId'='cp-solicitud:'||(s2->>'id')));
  r := cpaus.como('c1', format('public.cp_resolver_solicitud_ausencia(%L::uuid,%L,%L,%s)',s2->>'id','aprobar',null,1));
  perform cpaus.ok('K8 repetir la aprobación no crea otra ausencia',
    (r->>'replay')::boolean and (select count(*) from public.empleados e, jsonb_array_elements(e.datos->'ausencias') a
      where e.id='a5' and a->>'id' like 'cp-solicitud:%')=1, r::text);
  r := cpaus.validar('c1','loc_a',w+21);
  perform cpaus.ok('K9 tras aprobarla, el turno de ese día pasa a rojo y deja de ser «pendiente»',
    cpaus.aviso(r,'turno_en_ausencia','a5')->>'severidad'='rojo' and cpaus.aviso(r,'solicitud_pendiente','a5') is null, cpaus.codigos(r));
  perform cpaus.ok('K10 la historia de la solicitud: creada y aprobada',
    (select array_agg(evento order by id) from public.cp_solicitud_ausencia_eventos where solicitud_id=(s2->>'id')::uuid)
      = array['creada','aprobada']);

  s3 := cpaus.solicitud(cpaus.como('d5', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','Otro',w+28,w+28,null,'10000000-0000-4000-8000-000000000012')));
  r := cpaus.como('c1', format('public.cp_resolver_solicitud_ausencia(%L::uuid,%L,%L,%s)',s3->>'id','rechazar','Inventario ese día',1));
  r2 := cpaus.como('d5', 'public.cp_leer_mis_solicitudes_ausencia()');
  perform cpaus.ok('K11 rechazar guarda el motivo y la persona lo ve',
    r->'solicitud'->>'estado'='rechazada'
    and (select x->>'motivoRespuesta' from jsonb_array_elements(r2->'solicitudes') x where x->>'id'=s3->>'id')='Inventario ese día'
    and not exists(select 1 from public.empleados e, jsonb_array_elements(e.datos->'ausencias') a where e.id='a5' and a->>'id'='cp-solicitud:'||(s3->>'id')), r::text);
  r := cpaus.como('c1', format('public.cp_resolver_solicitud_ausencia(%L::uuid,%L,%L,%s)',s3->>'id','aprobar',null,2));
  perform cpaus.ok('K12 una solicitud rechazada ya no se aprueba', r->>'error'='cuadra_solicitud_no_pendiente', r::text);

  s4 := cpaus.solicitud(cpaus.como('d5', format('public.cp_solicitar_ausencia(%L,%L::date,%L::date,%L,%L::uuid)','Vacaciones',w+35,w+36,null,'10000000-0000-4000-8000-000000000013')));
  update public.empleados set datos = jsonb_set(datos,'{ausencias}', datos->'ausencias' || jsonb_build_array(cpaus.ausencia('aus-7','Otro',w+36,w+36)))
   where id='a5';
  r := cpaus.como('c1', format('public.cp_resolver_solicitud_ausencia(%L::uuid,%L,%L,%s)',s4->>'id','aprobar',null,1));
  perform cpaus.ok('K13 si Personal rechaza la ausencia por solaparse, la solicitud sigue pendiente',
    r->>'error' like '%ausencia_solapada%'
    and (select estado from public.cp_solicitudes_ausencia where id=(s4->>'id')::uuid)='pendiente', r::text);
  perform cpaus.ok('K14 las tablas nuevas no se leen directamente',
    not has_table_privilege('authenticated','public.cp_solicitudes_ausencia','SELECT')
    and not has_table_privilege('authenticated','public.cp_solicitud_ausencia_eventos','SELECT'));
end $t$;

-- Resumen
select case when ok then 'ok' else 'FALLA' end as resultado, caso, coalesce(detalle,'') as detalle
  from cpaus.resultados order by n;
do $fin$
declare v_fallos int; v_total int;
begin
  select count(*) filter (where not ok), count(*) into v_fallos, v_total from cpaus.resultados;
  if v_fallos > 0 then raise exception 'cuadra_fase3_fallos_%_de_%', v_fallos, v_total; end if;
  raise notice 'cuadra_fase3_ok_%', v_total;
end $fin$;
