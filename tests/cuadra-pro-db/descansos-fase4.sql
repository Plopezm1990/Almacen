-- CUADRA PRO · Fase 4 (descansos y cómputo con datos confirmados) en PostgreSQL desechable y PGlite.
-- Se ejecuta después del preludio, la fixture, las migraciones CUADRA PRO y assertions.sql.
-- Es independiente de los demás casos. Datos inventados, con empresa y locales propios.
-- Nunca contra QA ni producción. Los valores de las reglas son de prueba: no son el convenio
-- de ningún local real.
--
-- L: marco laboral y reglas por local (permisos, validaciones, revisión, historial, aplicables).
-- M: validador (descanso entre jornadas, jornada diaria, pausa, descanso semanal, cómputo de
--    ausencias, pendientes y publicable solo con todo confirmado).

\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema cpdes;
create table cpdes.resultados (n serial primary key, caso text not null, ok boolean not null, detalle text);
create table cpdes.vars (clave text primary key, valor text);

create function cpdes.ok(p_caso text, p_ok boolean, p_detalle text default null) returns void
language sql as $$ insert into cpdes.resultados(caso,ok,detalle) values (p_caso,coalesce(p_ok,false),p_detalle) $$;

create function cpdes.uid(p text) returns uuid language sql immutable as
$$ select md5('cpdes:'||p)::uuid $$;

create function cpdes.como(p_usuario text, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub',cpdes.uid(p_usuario)::text,'role','authenticated','aal','aal1')::text, true);
  set local role authenticated;
  begin
    execute 'select ('||p_sql||')::jsonb' into r;
  exception when others then r := jsonb_build_object('error',sqlerrm);
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;

create function cpdes.marco(p_desde date, p_hasta date default null, p_extra jsonb default '{}'::jsonb) returns jsonb language sql as $$
  select jsonb_build_object('vigenteDesde',p_desde,'vigenteHasta',p_hasta,
    'convenio','Convenio de prueba de hostelería','convenioCodigo','PRUEBA-0001',
    'categoriaCentro','Cafetería de prueba','plantillaCentro',8,
    'contratosRevisados',true,'otrasCondicionesRevisadas',true,
    'fuente','Texto de prueba revisado por la gestoría de prueba','estado','confirmado') || p_extra
$$;
create function cpdes.regla(p_codigo text, p_param jsonb, p_desde date, p_extra jsonb default '{}'::jsonb) returns jsonb language sql as $$
  select jsonb_build_object('codigo',p_codigo,'ambito','legal','aplicabilidad','verificada','parametros',p_param,
    'fuente','Norma de prueba','articulo','art. de prueba','vigenteDesde',p_desde,'vigenteHasta',null) || p_extra
$$;
create function cpdes.guardar_marco(p_usuario text, p_local text, p_marco jsonb, p_rev bigint) returns jsonb language sql as $$
  select cpdes.como(p_usuario, format('public.cp_guardar_marco_laboral(%L,%L,%L::jsonb,%s)','emp_des',p_local,p_marco,p_rev))
$$;
create function cpdes.guardar_regla(p_usuario text, p_local text, p_regla jsonb, p_rev bigint) returns jsonb language sql as $$
  select cpdes.como(p_usuario, format('public.cp_guardar_regla_local(%L,%L,%L::jsonb,%s)','emp_des',p_local,p_regla,p_rev))
$$;
create function cpdes.leer(p_usuario text, p_local text) returns jsonb language sql as $$
  select cpdes.como(p_usuario, format('public.cp_leer_reglas_local(%L,%L)','emp_des',p_local))
$$;
create function cpdes.aplicables(p_usuario text, p_local text, p_ini date, p_fin date) returns jsonb language sql as $$
  select cpdes.como(p_usuario, format('public.cp_leer_reglas_aplicables(%L,%L,%L::date,%L::date)','emp_des',p_local,p_ini,p_fin))
$$;

create function cpdes.tramo(p_fecha date, p_desde text, p_hasta text, p_pausa int default 0) returns jsonb language sql as $$
  select jsonb_build_object('inicioLocal',p_fecha::text||'T'||p_desde||':00',
    'finLocal',(case when p_hasta < p_desde then p_fecha+1 else p_fecha end)::text||'T'||p_hasta||':00',
    'pausaMinutos',p_pausa,'pausaRemunerada',false,'aportaCobertura',true,'puestoId',null)
$$;
create function cpdes.turno(p_emp text, p_fecha date, p_tramos jsonb) returns jsonb language sql as $$
  select jsonb_build_object('empleadoId',p_emp,'fecha',p_fecha,'estado','asignado','bloqueado',false,'tramos',p_tramos)
$$;
create function cpdes.t(p_emp text, p_fecha date, p_desde text, p_hasta text, p_pausa int default 0) returns jsonb language sql as $$
  select cpdes.turno(p_emp,p_fecha,jsonb_build_array(cpdes.tramo(p_fecha,p_desde,p_hasta,p_pausa)))
$$;
create function cpdes.estado(p_emp text, p_fecha date, p_estado text) returns jsonb language sql as $$
  select jsonb_build_object('empleadoId',p_emp,'fecha',p_fecha,'estado',p_estado,'bloqueado',false,'tramos','[]'::jsonb)
$$;
create function cpdes.guardar(p_usuario text, p_local text, p_ini date, p_asig jsonb, p_dias int default 7) returns jsonb language plpgsql as $$
declare c public.cp_cuadrantes%rowtype;
begin
  select * into c from public.cp_cuadrantes where empresa_id='emp_des' and local_id=p_local and fecha_inicio=p_ini and fecha_fin=p_ini+p_dias-1;
  return cpdes.como(p_usuario, format('public.cp_guardar_borrador(%L,%L,%L::date,%L::date,%L::uuid,%s,%L::jsonb)',
    'emp_des',p_local,p_ini,p_ini+p_dias-1,c.id,coalesce(c.version_actual,0),p_asig));
end $$;
create function cpdes.aviso(r jsonb, p_codigo text, p_emp text default null) returns jsonb language sql as $$
  select c from jsonb_array_elements(coalesce(r->'conflictos','[]'::jsonb)) c
   where c->>'codigo'=p_codigo and (p_emp is null or c->>'empleadoId'=p_emp) limit 1
$$;
create function cpdes.cuantos(r jsonb, p_codigo text, p_emp text default null) returns int language sql as $$
  select count(*)::int from jsonb_array_elements(coalesce(r->'conflictos','[]'::jsonb)) c
   where c->>'codigo'=p_codigo and (p_emp is null or c->>'empleadoId'=p_emp)
$$;
create function cpdes.codigos(r jsonb) returns text language sql as $$
  select coalesce(r->>'error', string_agg((c->>'codigo')||':'||coalesce(c->>'severidad','?')||':'||coalesce(c->>'empleadoId','')
    ||':'||coalesce(c->>'fecha',''),', '))
    from jsonb_array_elements(coalesce(r->'conflictos','[]'::jsonb)) c
$$;

create function cpdes.regla_de(p_local text, p_codigo text) returns public.cp_reglas_versiones language sql as $$
  select * from public.cp_reglas_versiones where empresa_id='emp_des' and local_id=p_local and codigo=p_codigo
   order by vigente_desde desc limit 1
$$;
create function cpdes.horas(r jsonb, p_emp text, p_lunes date) returns jsonb language sql as $$
  select h from jsonb_array_elements(coalesce(r->'horas','[]'::jsonb)) h
   where h->>'empleadoId'=p_emp and h->>'semanaInicio'=p_lunes::text limit 1
$$;
create function cpdes.pend(r jsonb) returns text language sql as $$ select coalesce(r->>'error',(r->'pendientes')::text) $$;

------------------------------------------------------------------ datos
insert into auth.users(id) select cpdes.uid(x) from unnest(array['p1','p2','c1','d1','x1']) x;
insert into public.empresas(id,nombre) values ('emp_des','Empresa descansos'),('emp_otra','Otra empresa');
insert into public.locales(id,empresa_id,nombre) values ('loc_d','emp_des','Local D'),('loc_e','emp_des','Local E'),
  ('loc_f','emp_des','Local F'),('loc_x','emp_otra','Local X');
insert into public.empleados(id,empresa_id,local_id,nombre,datos) values
  ('des_e1','emp_des','loc_d','Persona E1','{"puesto":"barra"}'),
  ('des_e2','emp_des','loc_d','Persona E2','{"puesto":"barra"}'),
  ('des_e3','emp_des','loc_d','Persona E3','{"puesto":"barra"}'),
  ('des_e4','emp_des','loc_d','Persona E4','{"puesto":"barra"}'),
  ('des_f1','emp_des','loc_f','Persona F1','{"puesto":"barra"}');
insert into public.perfiles(user_id,rol,empleado_id) values
  (cpdes.uid('p1'),'Propietario',null),(cpdes.uid('p2'),'Propietario',null),
  (cpdes.uid('c1'),'Encargado',null),(cpdes.uid('d1'),'Camarero/a','des_e1'),(cpdes.uid('x1'),'Propietario',null);
insert into public.membresias_usuario(id,user_id,empresa_id,local_id,todos_locales,rol) values
  (9401,cpdes.uid('p1'),'emp_des',null,true,'Propietario'),
  (9402,cpdes.uid('p2'),'emp_des','loc_e',false,'Propietario'),
  (9403,cpdes.uid('c1'),'emp_des','loc_d',false,'Encargado'),
  (9404,cpdes.uid('d1'),'emp_des','loc_d',false,'Camarero/a'),
  (9405,cpdes.uid('x1'),'emp_otra','loc_x',false,'Propietario');
insert into public.cp_config_local(empresa_id,local_id,revision,zona_horaria,configuracion) values
  ('emp_des','loc_d',1,'Europe/Madrid','{"puestos":["barra"]}'::jsonb),
  ('emp_des','loc_e',1,'Europe/Madrid','{"puestos":["barra"]}'::jsonb),
  ('emp_des','loc_f',1,'Europe/Madrid',
   '{"puestos":["barra"],"necesidades":[{"diaSemana":1,"desde":"10:00","hasta":"12:00","puesto":"barra","minimo":1}]}'::jsonb);
insert into public.cp_cualificaciones_empleado(empresa_id,local_id,empleado_id,puestos) values ('emp_des','loc_f','des_f1',array['barra']);

do $t$
declare w date := (date_trunc('week', current_date)::date + 35);  -- lunes a 5 semanas vista
        r jsonb; r2 jsonb; m1 jsonb; g1 jsonb; v text; n int; v_r public.cp_reglas_versiones;
begin
  insert into cpdes.vars values ('w', w::text);

  ---------------------------------------------------------------- L. Marco y reglas
  r := cpdes.leer('c1','loc_d');
  perform cpdes.ok('L1 el Encargado lee las reglas del local vacías y sin poder confirmar',
    r->>'error' is null and not (r->>'puedeConfirmar')::boolean
    and jsonb_array_length(r->'marcos')=0 and jsonb_array_length(r->'reglas')=0, r::text);
  perform cpdes.ok('L2 el catálogo trae las cinco reglas que entiende el validador',
    (select array_agg(x->>'codigo' order by x->>'codigo') from jsonb_array_elements(r->'catalogo') x)
      = array['computo_ausencias','descanso_entre_jornadas','descanso_semanal','jornada_diaria_maxima','pausa_jornada_continuada'],
    (r->'catalogo')::text);
  perform cpdes.ok('L3 el Propietario de todos los locales puede confirmar',
    (cpdes.leer('p1','loc_d')->>'puedeConfirmar')::boolean, cpdes.leer('p1','loc_d')::text);
  perform cpdes.ok('L4 un Propietario de otro local de la empresa no puede confirmar en este',
    (cpdes.leer('p2','loc_d')->>'error') = 'cuadra_local_no_autorizado' or not (cpdes.leer('p2','loc_d')->>'puedeConfirmar')::boolean,
    cpdes.leer('p2','loc_d')::text);
  perform cpdes.ok('L5 un camarero y otra empresa no leen las reglas',
    cpdes.leer('d1','loc_d')->>'error'='cuadra_local_no_autorizado'
    and cpdes.leer('x1','loc_d')->>'error'='cuadra_local_no_autorizado', cpdes.leer('d1','loc_d')::text);

  r := cpdes.guardar_marco('c1','loc_d',cpdes.marco(w-30),0);
  perform cpdes.ok('L6 el Encargado no puede confirmar el marco laboral', r->>'error'='cuadra_local_no_autorizado', r::text);
  r := cpdes.guardar_marco('p2','loc_d',cpdes.marco(w-30),0);
  perform cpdes.ok('L7 el Propietario de otro local tampoco', r->>'error'='cuadra_local_no_autorizado', r::text);
  r := cpdes.guardar_marco('p1','loc_d',cpdes.marco(w-30,null,'{"contratosRevisados":false}'),0);
  perform cpdes.ok('L8 sin contratos revisados no se confirma', r->>'error'='cuadra_marco_confirmaciones_requeridas', r::text);
  r := cpdes.guardar_marco('p1','loc_d',cpdes.marco(w-30,null,'{"otrasCondicionesRevisadas":false}'),0);
  perform cpdes.ok('L9 sin revisar las demás condiciones no se confirma', r->>'error'='cuadra_marco_confirmaciones_requeridas', r::text);
  r := cpdes.guardar_marco('p1','loc_d',cpdes.marco(w-30,null,'{"convenio":"  "}'),0);
  r2 := cpdes.guardar_marco('p1','loc_d',cpdes.marco(w-30,null,'{"plantillaCentro":0}'),0);
  perform cpdes.ok('L10 convenio vacío o plantilla 0 no valen',
    r->>'error'='cuadra_marco_invalido' and r2->>'error'='cuadra_marco_invalido', r::text||' '||r2::text);
  r := cpdes.guardar_marco('p1','loc_d',cpdes.marco(w-30,null,'{"fuente":""}'),0);
  r2 := cpdes.guardar_marco('p1','loc_d',cpdes.marco(w-30,w-31),0);
  perform cpdes.ok('L11 sin fuente o con la vigencia al revés no vale',
    r->>'error'='cuadra_marco_invalido' and r2->>'error'='cuadra_marco_invalido', r::text||' '||r2::text);
  r := cpdes.guardar_marco('p1','loc_d',cpdes.marco(w-30,null,'{"otro":"x"}'),0);
  perform cpdes.ok('L12 un campo desconocido no se acepta', r->>'error'='cuadra_marco_invalido', r::text);

  r := cpdes.guardar_marco('p1','loc_d',cpdes.marco(w-30, w+13),0);
  m1 := r->'marco';
  insert into cpdes.vars values ('m1', m1->>'id');
  perform cpdes.ok('L13 el Propietario confirma el marco: revisión 1, fecha de confirmación y sin revelar quién en la lectura',
    r->>'error' is null and (m1->>'revision')::int=1 and m1->>'estado'='confirmado' and m1->>'confirmadoAt' is not null
    and m1->>'convenio'='Convenio de prueba de hostelería' and (m1->>'plantillaCentro')::int=8
    and not (m1 ? 'confirmadoPor'), r::text);
  perform cpdes.ok('L14 queda una entrada en el historial con quién y qué',
    (select count(*)=1 from public.cp_reglas_laborales_historial h
      where h.objeto_id=(m1->>'id')::uuid and h.tipo='marco' and h.actor_id=cpdes.uid('p1') and h.revision=1
        and h.anterior is null and h.nuevo->>'convenio'='Convenio de prueba de hostelería'));
  r := cpdes.guardar_marco('p1','loc_d',cpdes.marco(w+10),0);
  perform cpdes.ok('L15 otro marco confirmado que se solapa no se acepta', r->>'error'='cuadra_marco_solapado', r::text);
  r := cpdes.guardar_marco('p1','loc_d',cpdes.marco(w-30,w+6) || jsonb_build_object('id',m1->>'id'),0);
  perform cpdes.ok('L16 editar con una revisión antigua se rechaza', r->>'error'='cuadra_revision_desactualizada', r::text);
  r := cpdes.guardar_marco('p1','loc_d',cpdes.marco(w-30,w+6) || jsonb_build_object('id',m1->>'id'),1);
  perform cpdes.ok('L17 editar con la revisión leída sube a la 2 y guarda el historial',
    (r->'marco'->>'revision')::int=2 and r->'marco'->>'vigenteHasta'=(w+6)::text
    and (select count(*)=2 from public.cp_reglas_laborales_historial h where h.objeto_id=(m1->>'id')::uuid)
    and (select h.anterior->>'vigenteHasta' from public.cp_reglas_laborales_historial h
          where h.objeto_id=(m1->>'id')::uuid and h.revision=2)=(w+13)::text, r::text);
  r := cpdes.guardar_marco('p1','loc_d',cpdes.marco(w-30,w+6) || jsonb_build_object('id',gen_random_uuid()),1);
  perform cpdes.ok('L18 un marco que no existe no se edita', r->>'error'='cuadra_marco_no_encontrado', r::text);

  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('descanso_raro','{}',w-30),0);
  perform cpdes.ok('L19 una regla fuera del catálogo no se acepta', r->>'error'='cuadra_regla_desconocida', r::text);
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('descanso_entre_jornadas','{"minutosMinimos":720}',w-30,'{"articulo":""}'),0);
  perform cpdes.ok('L20 una regla legal verificada sin artículo no se acepta', r->>'error'='cuadra_regla_fuente_requerida', r::text);
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('descanso_entre_jornadas','{"minutosMinimos":720}',w-30,'{"fuente":null}'),0);
  perform cpdes.ok('L21 una regla verificada sin fuente tampoco', r->>'error'='cuadra_regla_fuente_requerida', r::text);
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('descanso_entre_jornadas','{"minutosMinimos":30}',w-30),0);
  r2 := cpdes.guardar_regla('p1','loc_d',cpdes.regla('descanso_entre_jornadas','{"minutosMinimos":"720"}',w-30),0);
  perform cpdes.ok('L22 valores fuera de rango o de otro tipo no valen',
    r->>'error'='cuadra_regla_parametros_invalidos' and r2->>'error'='cuadra_regla_parametros_invalidos', r::text||' '||r2::text);
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('descanso_semanal','{"periodoDias":10,"diasLibresMinimos":1,"minutosContinuosMinimos":0}',w-30),0);
  r2 := cpdes.guardar_regla('p1','loc_d',cpdes.regla('descanso_semanal','{"periodoDias":7,"diasLibresMinimos":0,"minutosContinuosMinimos":0}',w-30),0);
  perform cpdes.ok('L23 descanso semanal: periodo de 7 o 14 días y al menos un mínimo',
    r->>'error'='cuadra_regla_parametros_invalidos' and r2->>'error'='cuadra_regla_parametros_invalidos', r::text||' '||r2::text);
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('pausa_jornada_continuada','{"umbralMinutos":360}',w-30),0);
  perform cpdes.ok('L24 faltan valores de la pausa', r->>'error'='cuadra_regla_parametros_invalidos', r::text);
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('descanso_entre_jornadas','{"minutosMinimos":720}',w-30,'{"ambito":"contrato"}'),0);
  perform cpdes.ok('L25 el ámbito «contrato» no se usa para reglas del local', r->>'error'='cuadra_regla_invalida', r::text);
  r := cpdes.guardar_regla('c1','loc_d',cpdes.regla('descanso_entre_jornadas','{"minutosMinimos":720}',w-30),0);
  perform cpdes.ok('L26 el Encargado no confirma reglas', r->>'error'='cuadra_local_no_autorizado', r::text);

  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('descanso_entre_jornadas','{"minutosMinimos":720}',w-30),0);
  g1 := r->'regla';
  insert into cpdes.vars values ('g1', g1->>'id');
  perform cpdes.ok('L27 el Propietario confirma una regla con su fuente, artículo y vigencia',
    r->>'error' is null and (g1->>'revision')::int=1 and g1->>'aplicabilidad'='verificada'
    and (g1->'parametros'->>'minutosMinimos')::int=720 and g1->>'confirmadoAt' is not null
    and (select count(*)=1 from public.cp_reglas_laborales_historial h where h.objeto_id=(g1->>'id')::uuid and h.tipo='regla'), r::text);
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('descanso_entre_jornadas','{"minutosMinimos":600}',w+20),0);
  perform cpdes.ok('L28 otra regla del mismo tipo que se solapa no se acepta', r->>'error'='cuadra_regla_solapada', r::text);
  r := cpdes.guardar_regla('p1','loc_e',cpdes.regla('descanso_entre_jornadas','{"minutosMinimos":600}',w+20),0);
  perform cpdes.ok('L29 cada local tiene sus reglas: en otro local sí se acepta', r->>'error' is null, r::text);
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('computo_ausencias','{}',w-30,'{"aplicabilidad":"no_aplicable","nota":""}'),0);
  perform cpdes.ok('L30 marcar «no aplicable» exige el motivo', r->>'error'='cuadra_regla_motivo_requerido', r::text);
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('descanso_entre_jornadas','{"minutosMinimos":660}',w-30) || jsonb_build_object('id',g1->>'id'),0);
  perform cpdes.ok('L31 editar una regla con revisión antigua se rechaza', r->>'error'='cuadra_revision_desactualizada', r::text);
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('jornada_diaria_maxima','{"minutosMaximos":540}',w-30) || jsonb_build_object('id',g1->>'id'),1);
  perform cpdes.ok('L32 no se puede cambiar el tipo de una regla guardada', r->>'error'='cuadra_regla_invalida', r::text);

  -- Reglas internas: se aplican sin marco. Una pendiente no se aplica.
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('jornada_diaria_maxima','{"minutosMaximos":540}',w-30,
         '{"ambito":"interna","articulo":null,"fuente":"Política interna de prueba"}'),0);
  perform cpdes.ok('L33 una regla interna confirmada no necesita artículo', r->>'error' is null, r::text);
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('pausa_jornada_continuada','{}',w-30,
         '{"aplicabilidad":"pendiente","fuente":null,"articulo":null}'),0);
  perform cpdes.ok('L34 una regla pendiente se guarda sin valores ni fuente', r->>'error' is null and r->'regla'->>'aplicabilidad'='pendiente', r::text);

  r := cpdes.aplicables('c1','loc_d',w,w+13);
  perform cpdes.ok('L35 aplicables: la legal solo cubre los días del marco; la interna, todo el periodo',
    r->>'error' is null and not (r->>'marcoCompleto')::boolean
    and (select count(*)=1 from jsonb_array_elements(r->'reglas') x where x->>'codigo'='descanso_entre_jornadas'
           and x->>'desde'=w::text and x->>'hasta'=(w+6)::text and (x->'parametros'->>'minutosMinimos')::int=720)
    and (select count(*)=1 from jsonb_array_elements(r->'reglas') x where x->>'codigo'='jornada_diaria_maxima'
           and x->>'desde'=w::text and x->>'hasta'=(w+13)::text), r::text);
  perform cpdes.ok('L35b aplicables: cada tramo dice desde cuándo rige la regla, aunque el periodo empiece después',
    (select bool_and(x->>'vigenteDesde'=(w-30)::text) from jsonb_array_elements(r->'reglas') x), r::text);
  perform cpdes.ok('L36 aplicables: lo no cubierto y lo pendiente queda en «pendientes»',
    (r->'pendientes') ? 'descanso_entre_jornadas' and (r->'pendientes') ? 'pausa_jornada_continuada'
    and (r->'pendientes') ? 'descanso_semanal' and not ((r->'pendientes') ? 'jornada_diaria_maxima')
    and (r->'pendientes') ? 'marco' and not exists(select 1 from jsonb_array_elements(r->'reglas') x where x->>'codigo'='pausa_jornada_continuada'), r::text);
  r2 := cpdes.aplicables('c1','loc_d',w,w+6);
  perform cpdes.ok('L37 con el marco cubriendo todo el periodo, el marco está completo',
    (r2->>'marcoCompleto')::boolean and not ((r2->'pendientes') ? 'marco') and not ((r2->'pendientes') ? 'descanso_entre_jornadas'), r2::text);
  perform cpdes.ok('L38 un camarero no lee las reglas aplicables', cpdes.aplicables('d1','loc_d',w,w+6)->>'error'='cuadra_local_no_autorizado');

  r := cpdes.guardar_marco('p1','loc_d',cpdes.marco(w-30,w+6,'{"estado":"retirado"}') || jsonb_build_object('id',m1->>'id'),2);
  r2 := cpdes.aplicables('c1','loc_d',w,w+6);
  perform cpdes.ok('L39 retirar el marco deja sin aplicar las reglas legales y mantiene las internas',
    r->>'error' is null and not (r2->>'marcoCompleto')::boolean
    and not exists(select 1 from jsonb_array_elements(r2->'reglas') x where x->>'codigo'='descanso_entre_jornadas')
    and exists(select 1 from jsonb_array_elements(r2->'reglas') x where x->>'codigo'='jornada_diaria_maxima'), r::text||' '||r2::text);
  r := cpdes.guardar_marco('p1','loc_d',cpdes.marco(w-30,w+6) || jsonb_build_object('id',m1->>'id'),3);
  perform cpdes.ok('L40 se vuelve a confirmar con la revisión leída', r->>'error' is null and (r->'marco'->>'revision')::int=4, r::text);
  r := cpdes.leer('c1','loc_d');
  perform cpdes.ok('L41 la lectura del Encargado muestra el marco y las reglas guardadas',
    jsonb_array_length(r->'marcos')=1 and (select count(*) from jsonb_array_elements(r->'reglas'))=3, r::text);
  perform cpdes.ok('L42 las tablas nuevas no se leen directamente',
    not has_table_privilege('authenticated','public.cp_marco_laboral_local','SELECT')
    and not has_table_privilege('authenticated','public.cp_reglas_laborales_historial','SELECT')
    and not has_table_privilege('authenticated','public.cp_reglas_versiones','SELECT'));

  ---------------------------------------------------------------- M. Validador
  -- Estado de partida: marco del local D confirmado hasta w+6; descanso entre jornadas (12 h, legal)
  -- confirmado; jornada diaria máxima (9 h, interna) confirmada; pausa pendiente; el resto sin regla.
  r := cpdes.guardar('c1','loc_d',w, jsonb_build_array(
    cpdes.t('des_e1',w,'14:00','22:00',30), cpdes.t('des_e1',w+1,'08:00','16:00',30),
    cpdes.t('des_e2',w,'09:00','19:30',30),
    cpdes.t('des_e3',w,'09:00','17:00',0)));
  perform cpdes.ok('M1 diez horas entre jornadas con un mínimo de doce: rojo con los minutos',
    cpdes.aviso(r,'descanso_entre_jornadas_insuficiente','des_e1')->>'severidad'='rojo'
    and cpdes.aviso(r,'descanso_entre_jornadas_insuficiente','des_e1')->>'fecha'=(w+1)::text
    and (cpdes.aviso(r,'descanso_entre_jornadas_insuficiente','des_e1')->>'minutosDescanso')::int=600
    and (cpdes.aviso(r,'descanso_entre_jornadas_insuficiente','des_e1')->>'minutosMinimos')::int=720
    and cpdes.cuantos(r,'descanso_entre_jornadas_insuficiente')=1, cpdes.codigos(r));
  perform cpdes.ok('M2 diez horas de trabajo efectivo con un máximo de nueve: rojo',
    cpdes.aviso(r,'jornada_diaria_superada','des_e2')->>'severidad'='rojo'
    and (cpdes.aviso(r,'jornada_diaria_superada','des_e2')->>'minutosEfectivos')::int=600
    and (cpdes.aviso(r,'jornada_diaria_superada','des_e2')->>'minutosMaximos')::int=540
    and cpdes.cuantos(r,'jornada_diaria_superada')=1, cpdes.codigos(r));
  perform cpdes.ok('M3 con la pausa pendiente no se avisa de pausa y queda pendiente por su nombre',
    cpdes.aviso(r,'pausa_insuficiente') is null
    and (r->'pendientes') ? 'pausa en jornada continuada' and (r->'pendientes') ? 'descanso semanal'
    and not ((r->'pendientes') ? 'descanso entre jornadas') and not ((r->'pendientes') ? 'jornada diaria máxima')
    and not ((r->'pendientes') ? 'descansos') and not ((r->'pendientes') ? 'reglas de convenio')
    and not ((r->'pendientes') ? 'marco laboral del local') and not ((r->'pendientes') ? 'cómputo de ausencias'), cpdes.pend(r));
  perform cpdes.ok('M4 el resultado dice qué reglas se aplicaron y qué no se comprueba',
    r->>'reglasLegales'='parciales'
    and (r->'reglasLaborales'->'aplicadas') ? 'descanso_entre_jornadas' and (r->'reglasLaborales'->'aplicadas') ? 'jornada_diaria_maxima'
    and (r->'reglasLaborales'->'pendientes') ? 'pausa_jornada_continuada'
    and (r->'reglasLaborales'->>'marcoCompleto')::boolean
    and (r->'reglasLaborales'->'noSeComprueba') ? 'festivos' and not (r->>'validoParaPublicar')::boolean, (r->'reglasLaborales')::text);

  -- Se confirma la pausa (15 min si el bloque seguido pasa de 6 h).
  select * into v_r from cpdes.regla_de('loc_d','pausa_jornada_continuada');
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('pausa_jornada_continuada','{"umbralMinutos":360,"pausaMinutos":15}',w-30)
         || jsonb_build_object('id',v_r.id), v_r.revision);
  perform cpdes.ok('M5 se confirma la regla de la pausa que estaba pendiente', r->>'error' is null, r::text);
  r := cpdes.guardar('c1','loc_d',w, jsonb_build_array(
    cpdes.t('des_e1',w,'14:00','22:00',30),
    cpdes.t('des_e3',w,'09:00','17:00',0),
    cpdes.turno('des_e4',w+2,jsonb_build_array(cpdes.tramo(w+2,'10:00','14:00'),cpdes.tramo(w+2,'15:00','19:00'))),
    cpdes.t('des_e4',w+4,'09:00','15:00',0),
    cpdes.turno('des_e4',w+5,jsonb_build_array(cpdes.tramo(w+5,'09:00','13:00'),cpdes.tramo(w+5,'13:10','17:00')))));
  perform cpdes.ok('M6 ocho horas seguidas sin pausa: rojo; con la pausa del tramo, nada',
    cpdes.aviso(r,'pausa_insuficiente','des_e3')->>'severidad'='rojo'
    and cpdes.aviso(r,'pausa_insuficiente','des_e3')->>'fecha'=w::text
    and (cpdes.aviso(r,'pausa_insuficiente','des_e3')->>'minutosBloque')::int=480
    and cpdes.aviso(r,'pausa_insuficiente','des_e1') is null, cpdes.codigos(r));
  perform cpdes.ok('M7 jornada partida con una hora en medio y seis horas justas: sin aviso',
    (select count(*) from jsonb_array_elements(r->'conflictos') c
      where c->>'codigo'='pausa_insuficiente' and c->>'empleadoId'='des_e4' and c->>'fecha' in ((w+2)::text,(w+4)::text))=0, cpdes.codigos(r));
  perform cpdes.ok('M8 dos tramos con diez minutos en medio cuentan como un bloque sin pausa suficiente',
    (select count(*) from jsonb_array_elements(r->'conflictos') c
      where c->>'codigo'='pausa_insuficiente' and c->>'empleadoId'='des_e4' and c->>'fecha'=(w+5)::text
        and (c->>'minutosPausa')::int=10)=1, cpdes.codigos(r));

  -- Descanso semanal: dos días libres y 36 h seguidas por semana de lunes a domingo.
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('descanso_semanal',
         '{"periodoDias":7,"diasLibresMinimos":2,"minutosContinuosMinimos":2160}',w-30),0);
  perform cpdes.ok('M9 se confirma el descanso semanal', r->>'error' is null, r::text);
  insert into public.cp_contratos(empresa_id,empleado_id,vigente_desde,vigente_hasta,tipo_contrato,modalidad_jornada,minutos_semanales_objetivo)
    values ('emp_des','des_e4',w-365,null,'indefinido','completa',2400);
  r := cpdes.guardar('c1','loc_d',w, jsonb_build_array(
    cpdes.t('des_e1',w,'09:00','13:00'), cpdes.t('des_e1',w+1,'09:00','13:00'), cpdes.t('des_e1',w+2,'09:00','13:00'),
    cpdes.t('des_e1',w+3,'09:00','13:00'), cpdes.t('des_e1',w+4,'09:00','13:00'), cpdes.t('des_e1',w+5,'09:00','13:00'),
    cpdes.t('des_e2',w,'09:00','13:00'), cpdes.t('des_e2',w+1,'09:00','13:00'), cpdes.t('des_e2',w+2,'09:00','13:00'),
    cpdes.t('des_e2',w+3,'09:00','13:00'), cpdes.t('des_e2',w+4,'09:00','13:00'),
    cpdes.t('des_e3',w,'14:00','23:30',30), cpdes.t('des_e3',w+1,'14:00','23:30',30), cpdes.t('des_e3',w+3,'06:00','15:30',30),
    cpdes.t('des_e3',w+4,'14:00','23:30',30), cpdes.t('des_e3',w+6,'06:00','15:30',30),
    cpdes.t('des_e4',w,'09:00','17:30',30), cpdes.estado('des_e4',w+1,'vacaciones')));
  perform cpdes.ok('M10 seis días de trabajo con dos libres como mínimo: rojo con los días libres',
    cpdes.aviso(r,'descanso_semanal_insuficiente','des_e1')->>'severidad'='rojo'
    and cpdes.aviso(r,'descanso_semanal_insuficiente','des_e1')->>'semanaInicio'=w::text
    and (cpdes.aviso(r,'descanso_semanal_insuficiente','des_e1')->>'diasLibres')::int=1, cpdes.codigos(r));
  perform cpdes.ok('M11 cinco días de trabajo y el fin de semana libre: sin aviso',
    cpdes.aviso(r,'descanso_semanal_insuficiente','des_e2') is null and cpdes.aviso(r,'descanso_semanal_sin_comprobar','des_e2') is null, cpdes.codigos(r));
  perform cpdes.ok('M12 dos días libres sueltos sin 36 h seguidas: rojo con el descanso más largo',
    (cpdes.aviso(r,'descanso_semanal_insuficiente','des_e3')->>'diasLibres')::int=2
    and (cpdes.aviso(r,'descanso_semanal_insuficiente','des_e3')->>'minutosContinuos')::int=1830, cpdes.codigos(r));
  perform cpdes.ok('M13 una semana con vacaciones no se comprueba: azul, y el cómputo de ausencias queda pendiente',
    cpdes.aviso(r,'descanso_semanal_insuficiente','des_e4') is null
    and cpdes.aviso(r,'descanso_semanal_sin_comprobar','des_e4')->>'severidad'='azul'
    and cpdes.horas(r,'des_e4',w)->>'estado'='pendiente_ausencias'
    and (r->'pendientes') ? 'cómputo de ausencias', cpdes.pend(r)||' '||cpdes.codigos(r));

  r := cpdes.guardar('c1','loc_d',w, jsonb_build_array(
    cpdes.t('des_e4',w,'09:00','13:00'), cpdes.t('des_e4',w+1,'09:00','13:00'), cpdes.t('des_e4',w+2,'09:00','13:00'),
    cpdes.t('des_e4',w+3,'09:00','13:00'), cpdes.t('des_e4',w+4,'09:00','13:00'), cpdes.t('des_e4',w+5,'09:00','13:00'),
    cpdes.estado('des_e4',w+6,'ausencia')));
  perform cpdes.ok('M13b seis días de trabajo y uno de ausencia: falta un día libre pase lo que pase, rojo',
    (cpdes.aviso(r,'descanso_semanal_insuficiente','des_e4')->>'diasLibres')::int=1
    and cpdes.aviso(r,'descanso_semanal_sin_comprobar','des_e4') is null, cpdes.codigos(r));

  -- Cómputo de ausencias (convenio): cada día de ausencia cuenta 2400/5 = 480 minutos.
  r := cpdes.guardar_regla('p1','loc_d',cpdes.regla('computo_ausencias',
         '{"diasLaborablesSemana":5,"formacionComputa":true}',w-30,'{"ambito":"convenio"}'),0);
  perform cpdes.ok('M14 se confirma el cómputo de ausencias', r->>'error' is null, r::text);
  insert into public.cp_contratos(empresa_id,empleado_id,vigente_desde,vigente_hasta,tipo_contrato,modalidad_jornada,minutos_semanales_objetivo)
    values ('emp_des','des_e1',w-365,null,'indefinido','completa',2400),('emp_des','des_e2',w-365,null,'indefinido','completa',2400);
  r := cpdes.guardar('c1','loc_d',w, jsonb_build_array(
    cpdes.t('des_e1',w,'09:00','17:30',30), cpdes.t('des_e1',w+1,'09:00','17:30',30), cpdes.t('des_e1',w+2,'09:00','17:30',30),
    cpdes.t('des_e1',w+3,'09:00','17:30',30), cpdes.estado('des_e1',w+4,'vacaciones'),
    cpdes.t('des_e2',w,'09:00','17:30',30), cpdes.t('des_e2',w+1,'09:00','17:30',30), cpdes.t('des_e2',w+2,'09:00','17:30',30),
    cpdes.t('des_e2',w+3,'09:00','17:30',30), cpdes.estado('des_e2',w+4,'baja'), cpdes.estado('des_e2',w+5,'formacion'),
    cpdes.t('des_e4',w,'09:00','17:30',30), cpdes.estado('des_e4',w+1,'vacaciones'), cpdes.estado('des_e4',w+2,'vacaciones'),
    cpdes.estado('des_e4',w+3,'vacaciones'), cpdes.estado('des_e4',w+4,'vacaciones'), cpdes.estado('des_e4',w+5,'vacaciones'),
    cpdes.estado('des_e4',w+6,'vacaciones')));
  perform cpdes.ok('M15 cuatro días de 8 h y uno de vacaciones suman el contrato: correcto, sin pendiente',
    cpdes.horas(r,'des_e1',w)->>'estado'='correcto' and (cpdes.horas(r,'des_e1',w)->>'minutosAusencias')::int=480
    and cpdes.aviso(r,'computo_ausencias_pendiente','des_e1') is null
    and cpdes.aviso(r,'jornada_contrato_por_debajo','des_e1') is null
    and not ((r->'pendientes') ? 'cómputo de ausencias'), cpdes.pend(r)||' '||cpdes.codigos(r));
  perform cpdes.ok('M16 con baja y formación que computa, la semana supera el contrato: naranja',
    cpdes.horas(r,'des_e2',w)->>'estado'='supera' and (cpdes.horas(r,'des_e2',w)->>'diferenciaMinutos')::int=480
    and cpdes.aviso(r,'jornada_contrato_superada','des_e2')->>'severidad'='naranja', cpdes.codigos(r));
  perform cpdes.ok('M17 seis días de vacaciones cuentan como mucho los cinco laborables',
    (cpdes.horas(r,'des_e4',w)->>'minutosAusencias')::int=2400 and cpdes.horas(r,'des_e4',w)->>'estado'='supera', (cpdes.horas(r,'des_e4',w))::text);
  perform cpdes.ok('M18 los avisos del cómputo no revelan el tipo de ausencia',
    position('baja' in coalesce((select string_agg(c->>'texto',' ') from jsonb_array_elements(r->'conflictos') c
      where c->>'codigo' in ('jornada_contrato_superada','jornada_contrato_por_debajo')),'')) = 0, cpdes.codigos(r));

  -- Otro cuadrante publicado cuenta para el descanso entre jornadas.
  r := cpdes.guardar('c1','loc_d',w-7, jsonb_build_array(cpdes.t('des_e1',w-1,'16:00','23:00',0)));
  update public.cp_versiones v set estado='publicada' from public.cp_cuadrantes q
   where q.id=v.cuadrante_id and q.empresa_id='emp_des' and q.local_id='loc_d' and q.fecha_inicio=w-7 and v.numero=q.version_actual;
  -- Como una publicación real (fase 5): estado, puntero a la versión publicada y fecha.
  update public.cp_cuadrantes q set estado='publicado', publicado_at=now(),
         version_publicada_id=(select v.id from public.cp_versiones v where v.cuadrante_id=q.id and v.numero=q.version_actual)
   where empresa_id='emp_des' and local_id='loc_d' and fecha_inicio=w-7;
  r := cpdes.guardar('c1','loc_d',w, jsonb_build_array(cpdes.t('des_e1',w,'07:00','12:00',0)));
  perform cpdes.ok('M19 la jornada publicada del domingo anterior deja ocho horas de descanso: rojo',
    (cpdes.aviso(r,'descanso_entre_jornadas_insuficiente','des_e1')->>'minutosDescanso')::int=480
    and cpdes.aviso(r,'descanso_entre_jornadas_insuficiente','des_e1')->>'fecha'=w::text, cpdes.codigos(r));

  -- Fuera del marco (desde w+7) las reglas legales no se aplican; la interna sí.
  r := cpdes.guardar('c1','loc_d',w+7, jsonb_build_array(
    cpdes.t('des_e1',w+7,'14:00','22:00',30), cpdes.t('des_e1',w+8,'08:00','16:00',30),
    cpdes.t('des_e2',w+7,'09:00','19:30',30)));
  perform cpdes.ok('M20 sin marco confirmado no hay avisos legales y queda pendiente el marco',
    cpdes.aviso(r,'descanso_entre_jornadas_insuficiente') is null
    and cpdes.aviso(r,'jornada_diaria_superada','des_e2')->>'severidad'='rojo'
    and (r->'pendientes') ? 'marco laboral del local' and (r->'pendientes') ? 'descanso entre jornadas'
    and not (r->'reglasLaborales'->>'marcoCompleto')::boolean, cpdes.pend(r)||' '||cpdes.codigos(r));

  -- Local F: todo configurado. Sin la última regla no se publica; con ella, sí.
  r := cpdes.guardar_marco('p1','loc_f',cpdes.marco(w-30),0);
  r := cpdes.guardar_regla('p1','loc_f',cpdes.regla('descanso_entre_jornadas','{"minutosMinimos":720}',w-30),0);
  r := cpdes.guardar_regla('p1','loc_f',cpdes.regla('jornada_diaria_maxima','{"minutosMaximos":540}',w-30),0);
  r := cpdes.guardar_regla('p1','loc_f',cpdes.regla('pausa_jornada_continuada','{"umbralMinutos":360,"pausaMinutos":15}',w-30),0);
  r := cpdes.guardar_regla('p1','loc_f',cpdes.regla('computo_ausencias','{}',w-30,
         '{"aplicabilidad":"no_aplicable","nota":"Sin ausencias que computar en este local de prueba"}'),0);
  insert into public.cp_contratos(empresa_id,empleado_id,vigente_desde,vigente_hasta,tipo_contrato,modalidad_jornada,minutos_semanales_objetivo)
    values ('emp_des','des_f1',w-365,null,'indefinido','parcial',240);
  r := cpdes.guardar('p1','loc_f',w, jsonb_build_array(cpdes.t('des_f1',w,'09:00','13:00')));
  perform cpdes.ok('M21 falta el descanso semanal: no se puede publicar',
    not (r->>'validoParaPublicar')::boolean and r->'pendientes' = '["descanso semanal"]'::jsonb, cpdes.pend(r)||' '||cpdes.codigos(r));
  r := cpdes.guardar_regla('p1','loc_f',cpdes.regla('descanso_semanal',
         '{"periodoDias":7,"diasLibresMinimos":2,"minutosContinuosMinimos":2160}',w-30),0);
  r := cpdes.guardar('p1','loc_f',w, jsonb_build_array(cpdes.t('des_f1',w,'09:00','13:00')));
  perform cpdes.ok('M22 con el marco y las cinco reglas confirmados y sin rojos, se puede publicar',
    (r->>'validoParaPublicar')::boolean and r->'pendientes'='[]'::jsonb and r->>'reglasLegales'='confirmadas'
    and r->>'validacionEstado'='valido', cpdes.pend(r)||' '||cpdes.codigos(r));
  -- Un cuadrante de tres días no cubre la semana: el descanso semanal no se comprueba (azul);
  -- se comprobará desde el cuadrante siguiente, que verá este si está publicado.
  r := cpdes.guardar('p1','loc_f',w+7, jsonb_build_array(cpdes.t('des_f1',w+7,'09:00','13:00'),
         cpdes.t('des_f1',w+8,'09:00','13:00'), cpdes.t('des_f1',w+9,'09:00','13:00')), 3);
  perform cpdes.ok('M23 semana incompleta: azul sin comprobar para todo el periodo, sin rojo',
    cpdes.aviso(r,'descanso_semanal_sin_comprobar')->>'motivo'='periodo_incompleto'
    and cpdes.aviso(r,'descanso_semanal_sin_comprobar')->>'empleadoId' is null
    and cpdes.aviso(r,'descanso_semanal_sin_comprobar')->>'semanaInicio'=(w+7)::text
    and cpdes.aviso(r,'descanso_semanal_insuficiente') is null, cpdes.codigos(r));
end $t$;

-- Resumen
select case when ok then 'ok' else 'FALLA' end as resultado, caso, coalesce(detalle,'') as detalle
  from cpdes.resultados order by n;
do $fin$
declare v_fallos int; v_total int;
begin
  select count(*) filter (where not ok), count(*) into v_fallos, v_total from cpdes.resultados;
  if v_fallos > 0 then raise exception 'cuadra_fase4_fallos_%_de_%', v_fallos, v_total; end if;
  raise notice 'cuadra_fase4_ok_%', v_total;
end $fin$;
