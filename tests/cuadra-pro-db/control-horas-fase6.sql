-- CUADRA PRO · Fase 6A (horas reales frente a planificadas) en PostgreSQL desechable y PGlite.
-- Se ejecuta después del preludio, la fixture, las migraciones CUADRA PRO y assertions.sql.
-- Es independiente de los demás casos. Datos inventados, con empresa y locales propios.
-- Nunca contra QA ni producción.
--
-- N: necesidades por día especial y temporada en el validador (6B).
-- R: cp_leer_control_horas (permisos, periodo, emparejar fichajes, comparar con lo publicado,
--    incidencias, semanas) y cp_guardar_tolerancia_fichaje.

\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema cphor;
create table cphor.resultados (n serial primary key, caso text not null, ok boolean not null, detalle text);

create function cphor.ok(p_caso text, p_ok boolean, p_detalle text default null) returns void
language sql as $$ insert into cphor.resultados(caso,ok,detalle) values (p_caso,coalesce(p_ok,false),p_detalle) $$;

create function cphor.uid(p text) returns uuid language sql immutable as
$$ select md5('cphor:'||p)::uuid $$;

create function cphor.como(p_usuario text, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub',cphor.uid(p_usuario)::text,'role','authenticated','aal','aal1')::text, true);
  set local role authenticated;
  begin
    execute 'select ('||p_sql||')::jsonb' into r;
  exception when others then r := jsonb_build_object('error',sqlerrm);
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;

create function cphor.leer(p_usuario text, p_local text, p_desde date, p_hasta date) returns jsonb language sql as $$
  select cphor.como(p_usuario, format('public.cp_leer_control_horas(%L,%L,%L::date,%L::date)','emp_hor',p_local,p_desde,p_hasta))
$$;
create function cphor.tolerancia(p_usuario text, p_local text, p_entrada int, p_salida int, p_rev int) returns jsonb language sql as $$
  select cphor.como(p_usuario, format('public.cp_guardar_tolerancia_fichaje(%L,%L,%s,%s,%s)','emp_hor',p_local,
    coalesce(p_entrada::text,'null'),coalesce(p_salida::text,'null'),p_rev))
$$;
create function cphor.dia(r jsonb, p_emp text, p_fecha date) returns jsonb language sql as $$
  select d from jsonb_array_elements(coalesce(r->'dias','[]'::jsonb)) d
   where d->>'empleadoId'=p_emp and d->>'fecha'=p_fecha::text limit 1
$$;
create function cphor.inc(d jsonb) returns text language sql as $$
  select coalesce(string_agg((i->>'codigo')||':'||(i->>'severidad'),',' order by i->>'codigo'),'')
    from jsonb_array_elements(coalesce(d->'incidencias','[]'::jsonb)) i
$$;
create function cphor.semana(r jsonb, p_emp text, p_lunes date) returns jsonb language sql as $$
  select s from jsonb_array_elements(coalesce(r->'semanas','[]'::jsonb)) s
   where s->>'empleadoId'=p_emp and s->>'semanaInicio'=p_lunes::text limit 1
$$;
-- Instante de Madrid para los tramos publicados.
create function cphor.ts(p_fecha date, p_hora text) returns timestamptz language sql immutable as
$$ select (p_fecha::text||' '||p_hora)::timestamp at time zone 'Europe/Madrid' $$;
-- Un turno publicado con sus tramos [(desde,hasta)], con la misma lógica de medianoche que la pantalla.
create function cphor.turno(p_version uuid, p_emp text, p_fecha date, p_estado text, p_tramos text[][]) returns void
language plpgsql as $$
declare a uuid := gen_random_uuid(); i int; ini timestamptz; fin timestamptz;
begin
  insert into public.cp_asignaciones(id,version_id,empresa_id,local_id,empleado_id,fecha,estado)
  values (a,p_version,'emp_hor','loc_h',p_emp,p_fecha,p_estado);
  if p_tramos is null then return; end if;
  for i in 1..array_length(p_tramos,1) loop
    ini := cphor.ts(p_fecha,p_tramos[i][1]);
    fin := cphor.ts(case when p_tramos[i][2] <= p_tramos[i][1] then p_fecha+1 else p_fecha end,p_tramos[i][2]);
    insert into public.cp_asignacion_tramos(asignacion_id,orden,inicio,fin,minutos_efectivos,puesto_id)
    values (a,i,ini,fin,(extract(epoch from fin-ini)/60)::int,'barra');
  end loop;
end $$;
create function cphor.fichaje(p_emp text, p_local text, p_fecha date, p_hora text, p_tipo text, p_anulado boolean default false)
returns void language sql as $$
  insert into public.fichajes_registro(id,fecha,datos)
  values ('fich-'||gen_random_uuid()::text,p_fecha,jsonb_build_object('empleadoId',p_emp,'localId',p_local,
    'fecha',p_fecha::text,'hora',p_hora,'tipo',p_tipo,'manual',false,'anulado',p_anulado,
    'operationId','op-'||gen_random_uuid()::text,'motivoManual','nota interna de prueba'))
$$;

------------------------------------------------------------------ datos
insert into auth.users(id) select cphor.uid(x) from unnest(array['p1','c1','e2','d1','x1']) x;
insert into public.empresas(id,nombre) values ('emp_hor','Empresa horas'),('emp_hor_otra','Otra empresa H');
insert into public.locales(id,empresa_id,nombre) values ('loc_h','emp_hor','Local H'),('loc_h2','emp_hor','Local H2'),
  ('loc_hx','emp_hor_otra','Local HX');
insert into public.empleados(id,empresa_id,local_id,nombre,datos) values
  ('h_a','emp_hor','loc_h','Persona HA','{"puesto":"barra"}'),
  ('h_b','emp_hor','loc_h','Persona HB','{"puesto":"barra"}'),
  ('h_c','emp_hor','loc_h2','Persona HC','{"puesto":"barra"}'),
  ('h_d','emp_hor','loc_h2','Persona HD','{"puesto":"barra"}');
insert into public.perfiles(user_id,rol,empleado_id) values
  (cphor.uid('p1'),'Propietario',null),(cphor.uid('c1'),'Encargado',null),(cphor.uid('e2'),'Encargado',null),
  (cphor.uid('d1'),'Camarero/a','h_a'),(cphor.uid('x1'),'Propietario',null);
insert into public.membresias_usuario(id,user_id,empresa_id,local_id,todos_locales,rol) values
  (9601,cphor.uid('p1'),'emp_hor',null,true,'Propietario'),
  (9602,cphor.uid('c1'),'emp_hor','loc_h',false,'Encargado'),
  (9603,cphor.uid('e2'),'emp_hor','loc_h2',false,'Encargado'),
  (9604,cphor.uid('d1'),'emp_hor','loc_h',false,'Camarero/a'),
  (9605,cphor.uid('x1'),'emp_hor_otra','loc_hx',false,'Propietario');
insert into public.cp_config_local(empresa_id,local_id,revision,zona_horaria,configuracion) values
  ('emp_hor','loc_h',1,'Europe/Madrid','{"puestos":["barra"]}'::jsonb);
insert into public.cp_empleado_local(empresa_id,empleado_id,local_id,vigente_desde) values
  ('emp_hor','h_c','loc_h',current_date-400);
insert into public.cp_contratos(empresa_id,empleado_id,vigente_desde,vigente_hasta,tipo_contrato,modalidad_jornada,minutos_semanales_objetivo)
  values ('emp_hor','h_a',current_date-400,null,'indefinido','parcial',1200);

do $t$
declare w date := date_trunc('week', current_date)::date - 21;   -- lunes de hace tres semanas
        f date := date_trunc('week', current_date)::date + 14;   -- lunes dentro de dos semanas
        q uuid := gen_random_uuid(); v1 uuid := gen_random_uuid(); v2 uuid := gen_random_uuid();
        qf uuid := gen_random_uuid(); vf uuid := gen_random_uuid();
        r jsonb; r2 jsonb; d jsonb; s jsonb;
begin
  -- Semana w publicada (versión 1) y un borrador posterior (versión 2) que cambia el viernes.
  insert into public.cp_cuadrantes(id,empresa_id,local_id,nombre,fecha_inicio,fecha_fin,estado,version_actual)
    values (q,'emp_hor','loc_h','Semana H',w,w+6,'borrador',2);
  insert into public.cp_versiones(id,cuadrante_id,numero,estado,origen) values (v1,q,1,'publicada','manual'),(v2,q,2,'borrador','manual');
  update public.cp_cuadrantes set estado='publicado', version_publicada_id=v1, publicado_at=now(), publicado_por=cphor.uid('c1') where id=q;
  perform cphor.turno(v1,'h_a',w,  'asignado',array[array['09:00','13:00']]);
  perform cphor.turno(v1,'h_a',w+1,'asignado',array[array['09:00','13:00']]);
  perform cphor.turno(v1,'h_a',w+2,'asignado',array[array['09:00','13:00'],array['17:00','21:00']]);
  perform cphor.turno(v1,'h_a',w+4,'asignado',array[array['09:00','13:00']]);
  perform cphor.turno(v1,'h_b',w,  'libre',null);
  perform cphor.turno(v1,'h_b',w+1,'vacaciones',null);
  perform cphor.turno(v1,'h_b',w+2,'asignado',array[array['20:00','02:00']]);
  perform cphor.turno(v1,'h_b',w+3,'asignado',array[array['10:00','14:00']]);
  perform cphor.turno(v1,'h_c',w,  'asignado',array[array['09:00','13:00']]);
  perform cphor.turno(v2,'h_a',w+4,'asignado',array[array['10:00','14:00']]);
  -- Semana futura publicada sin fichajes.
  insert into public.cp_cuadrantes(id,empresa_id,local_id,nombre,fecha_inicio,fecha_fin,estado,version_actual)
    values (qf,'emp_hor','loc_h','Semana futura H',f,f+6,'borrador',1);
  insert into public.cp_versiones(id,cuadrante_id,numero,estado,origen) values (vf,qf,1,'publicada','manual');
  update public.cp_cuadrantes set estado='publicado', version_publicada_id=vf, publicado_at=now(), publicado_por=cphor.uid('c1') where id=qf;
  perform cphor.turno(vf,'h_a',f,'asignado',array[array['09:00','13:00']]);

  -- Fichajes (La Suite guarda la hora local del local).
  perform cphor.fichaje('h_a','loc_h',w,'08:00','entrada',true);    -- anulado: no cuenta
  perform cphor.fichaje('h_a','loc_h',w,'09:10','entrada');
  perform cphor.fichaje('h_a','loc_h',w,'13:00','salida');
  perform cphor.fichaje('h_a','loc_h',w+2,'09:00','entrada');
  perform cphor.fichaje('h_a','loc_h',w+2,'13:00','salida');
  perform cphor.fichaje('h_a','loc_h',w+2,'17:00','entrada');
  perform cphor.fichaje('h_a','loc_h',w+2,'21:05','salida');
  perform cphor.fichaje('h_a','loc_h',w+4,'09:00','entrada');
  perform cphor.fichaje('h_a','loc_h',w+4,'13:00','salida');
  perform cphor.fichaje('h_a','loc_h',w-7,'08:00','entrada');       -- semana sin cuadrante publicado
  perform cphor.fichaje('h_a','loc_h',w-7,'12:00','salida');
  perform cphor.fichaje('h_a','loc_h2',w+1,'09:00','entrada');      -- otro local: no cuenta aquí
  perform cphor.fichaje('h_a','loc_h2',w+1,'13:00','salida');
  perform cphor.fichaje('h_b','loc_h',w,'10:00','entrada');
  perform cphor.fichaje('h_b','loc_h',w,'12:00','salida');
  perform cphor.fichaje('h_b','loc_h',w+1,'10:00','entrada');
  perform cphor.fichaje('h_b','loc_h',w+1,'11:00','salida');
  perform cphor.fichaje('h_b','loc_h',w+2,'20:00','entrada');
  perform cphor.fichaje('h_b','loc_h',w+3,'02:00','salida');
  perform cphor.fichaje('h_b','loc_h',w+3,'10:00','entrada');
  perform cphor.fichaje('h_d','loc_h2',w,'09:00','entrada');        -- persona de otro local
  perform cphor.fichaje('h_d','loc_h2',w,'13:00','salida');

  ---------------------------------------------------------------- R. Permisos y periodo
  perform cphor.ok('R1 las funciones existen, anon no las ejecuta y authenticated sí',
    to_regprocedure('public.cp_leer_control_horas(text,text,date,date)') is not null
    and not has_function_privilege('anon','public.cp_leer_control_horas(text,text,date,date)','EXECUTE')
    and has_function_privilege('authenticated','public.cp_leer_control_horas(text,text,date,date)','EXECUTE')
    and to_regprocedure('public.cp_guardar_tolerancia_fichaje(text,text,integer,integer,integer)') is not null
    and not has_function_privilege('anon','public.cp_guardar_tolerancia_fichaje(text,text,integer,integer,integer)','EXECUTE'));
  if to_regprocedure('public.cp_leer_control_horas(text,text,date,date)') is null then return; end if;

  r := cphor.leer('d1','loc_h',w,w+6);
  r2 := cphor.leer('x1','loc_h',w,w+6);
  perform cphor.ok('R2 un camarero y otra empresa no leen las horas del local',
    r->>'error'='cuadra_local_no_autorizado' and r2->>'error'='cuadra_local_no_autorizado', r::text||' '||r2::text);
  r := cphor.leer('e2','loc_h',w,w+6);
  perform cphor.ok('R3 el Encargado de otro local no las lee', r->>'error'='cuadra_local_no_autorizado', r::text);
  r := cphor.leer('c1','loc_h',w,w+62);
  r2 := cphor.leer('c1','loc_h',w+6,w);
  perform cphor.ok('R4 periodo de más de 62 días o al revés: no',
    r->>'error'='cuadra_periodo_invalido' and r2->>'error'='cuadra_periodo_invalido', r::text||' '||r2::text);

  r := cphor.leer('c1','loc_h',w,w+6);
  perform cphor.ok('R5 el Encargado del local lee: periodo, zona, hoy y tolerancia sin configurar',
    r->>'error' is null and r->>'desde'=w::text and r->>'hasta'=(w+6)::text and r->>'zonaHoraria'='Europe/Madrid'
    and r->>'hoy' is not null and not (r->'tolerancia'->>'configurada')::boolean, r::text);
  r2 := cphor.leer('p1','loc_h',w,w+6);
  perform cphor.ok('R6 el Propietario lee lo mismo', r2->'dias'=r->'dias', r2::text);

  ---------------------------------------------------------------- R. Emparejar y comparar
  d := cphor.dia(r,'h_a',w);
  perform cphor.ok('R7 lunes de HA: presencia 4 h, fichado 3 h 50, diferencia −10 y la entrada tarde se muestra (sin tolerancia)',
    d->>'planificacion'='publicada' and d->>'estadoPlanificado'='asignado'
    and d->>'inicioPlanificado'='09:00' and d->>'finPlanificado'='13:00'
    and (d->>'minutosPresenciaPlanificada')::int=240 and (d->>'minutosEfectivosPlanificados')::int=240
    and (d->>'minutosFichados')::int=230 and (d->>'diferenciaMinutos')::int=-10
    and cphor.inc(d)='entrada_diferente:azul'
    and (select (i->>'minutos')::int from jsonb_array_elements(d->'incidencias') i where i->>'codigo'='entrada_diferente')=10, d::text);
  perform cphor.ok('R8 el fichaje anulado no cuenta y solo se ve la pareja válida',
    jsonb_array_length(d->'fichajes')=1 and d->'fichajes'->0->>'entrada'='09:10' and d->'fichajes'->0->>'salida'='13:00', d::text);
  perform cphor.ok('R9 no se devuelven datos internos del fichaje (operación, motivo)',
    position('operationId' in r::text)=0 and position('nota interna' in r::text)=0);
  d := cphor.dia(r,'h_a',w+1);
  perform cphor.ok('R10 martes de HA sin fichajes en este local: sin_fichaje (el del otro local no cuenta)',
    (d->>'minutosFichados')::int=0 and cphor.inc(d)='sin_fichaje:naranja', d::text);
  d := cphor.dia(r,'h_a',w+2);
  perform cphor.ok('R11 jornada partida: dos parejas, 8 h 5 fichadas frente a 8 h, salida 5 min después',
    jsonb_array_length(d->'fichajes')=2 and (d->>'minutosPresenciaPlanificada')::int=480
    and (d->>'minutosFichados')::int=485 and (d->>'diferenciaMinutos')::int=5
    and d->>'inicioPlanificado'='09:00' and d->>'finPlanificado'='21:00'
    and cphor.inc(d)='salida_diferente:azul', d::text);
  d := cphor.dia(r,'h_a',w+4);
  perform cphor.ok('R12 se compara con la versión publicada, no con el borrador posterior',
    d->>'inicioPlanificado'='09:00' and (d->>'diferenciaMinutos')::int=0 and cphor.inc(d)='', d::text);
  d := cphor.dia(r,'h_b',w);
  perform cphor.ok('R13 ficha un día libre: fichaje_sin_turno',
    d->>'estadoPlanificado'='libre' and (d->>'minutosFichados')::int=120 and cphor.inc(d)='fichaje_sin_turno:naranja', d::text);
  d := cphor.dia(r,'h_b',w+1);
  perform cphor.ok('R14 ficha un día de vacaciones: fichaje_en_ausencia',
    d->>'estadoPlanificado'='vacaciones' and cphor.inc(d)='fichaje_en_ausencia:naranja', d::text);
  d := cphor.dia(r,'h_b',w+2);
  perform cphor.ok('R15 turno de noche: la pareja que pasa de medianoche cuenta en el día de la entrada',
    (d->>'minutosFichados')::int=360 and (d->>'diferenciaMinutos')::int=0 and cphor.inc(d)=''
    and d->'fichajes'->0->>'salida'='02:00' and d->'fichajes'->0->>'fechaSalida'=(w+3)::text, d::text);
  d := cphor.dia(r,'h_b',w+3);
  perform cphor.ok('R16 entrada sin salida en un día pasado: fichaje_sin_salida, sin contar horas',
    jsonb_array_length(d->'fichajes')=1 and d->'fichajes'->0->>'salida' is null
    and (d->>'minutosFichados')::int=0 and cphor.inc(d)='fichaje_sin_salida:naranja', d::text);
  d := cphor.dia(r,'h_c',w);
  perform cphor.ok('R17 planificada aquí pero con ficha en otro local: no se compara y se avisa',
    d->>'minutosFichados' is null and cphor.inc(d)='ficha_en_otro_local:azul', d::text);
  perform cphor.ok('R18 no aparecen personas ni fichajes de otro local',
    cphor.dia(r,'h_d',w) is null);

  r2 := cphor.leer('c1','loc_h',w-7,w-1);
  d := cphor.dia(r2,'h_a',w-7);
  perform cphor.ok('R19 fichajes sin cuadrante publicado: se dice y no se compara',
    d->>'planificacion'='sin_publicar' and (d->>'minutosFichados')::int=240 and d->>'diferenciaMinutos' is null
    and cphor.inc(d)='sin_planificacion_publicada:azul', d::text);
  r2 := cphor.leer('c1','loc_h',f,f+6);
  d := cphor.dia(r2,'h_a',f);
  perform cphor.ok('R20 en el futuro se ve lo planificado sin incidencias',
    d->>'planificacion'='publicada' and (d->>'minutosPresenciaPlanificada')::int=240 and cphor.inc(d)='', d::text);

  s := cphor.semana(r,'h_a',w);
  perform cphor.ok('R21 semana de HA: efectivas 20 h, fichado 15 h 55 en los días con fichaje y contrato 20 h',
    (s->>'minutosEfectivosPlanificados')::int=1200 and (s->>'minutosPresenciaPlanificada')::int=1200
    and (s->>'minutosFichados')::int=955 and (s->>'minutosObjetivo')::int=1200
    and (s->>'diferenciaFichadoMinutos')::int=-245, s::text);
  perform cphor.ok('R22 el resumen cuenta las incidencias por gravedad',
    (r->'resumen'->>'naranja')::int=4 and (r->'resumen'->>'azul')::int=3, (r->'resumen')::text);

  ---------------------------------------------------------------- R. Tolerancia
  r2 := cphor.tolerancia('d1','loc_h',10,10,0);
  perform cphor.ok('R23 un camarero no cambia la tolerancia', r2->>'error'='cuadra_local_no_autorizado', r2::text);
  r2 := cphor.tolerancia('c1','loc_h',121,5,0);
  perform cphor.ok('R24 tolerancia fuera de 0 a 120 minutos: no', r2->>'error'='cuadra_tolerancia_invalida', r2::text);
  r2 := cphor.tolerancia('c1','loc_h',15,5,0);
  perform cphor.ok('R25 el Encargado guarda la tolerancia (revisión 1)',
    r2->>'error' is null and (r2->>'entradaMinutos')::int=15 and (r2->>'salidaMinutos')::int=5 and (r2->>'revision')::int=1, r2::text);
  r2 := cphor.tolerancia('c1','loc_h',20,5,0);
  perform cphor.ok('R26 con una revisión antigua no se cambia', r2->>'error'='cuadra_revision_desactualizada', r2::text);
  r := cphor.leer('c1','loc_h',w,w+6);
  perform cphor.ok('R27 con tolerancia: la entrada 10 min tarde ya no es incidencia y la salida 5 min después tampoco',
    (r->'tolerancia'->>'configurada')::boolean and (r->'tolerancia'->>'entradaMinutos')::int=15
    and cphor.inc(cphor.dia(r,'h_a',w))='' and cphor.inc(cphor.dia(r,'h_a',w+2))='', r::text);
  perform cphor.ok('R28 la tabla de tolerancia no se lee ni se escribe desde el navegador',
    not has_table_privilege('authenticated','public.cp_tolerancia_fichaje','SELECT')
    and not has_table_privilege('authenticated','public.cp_tolerancia_fichaje','INSERT')
    and not has_table_privilege('anon','public.cp_tolerancia_fichaje','SELECT'));
end
$t$;

------------------------------------------------------------------ N. Necesidades por día especial y temporada (6B)
-- Fechas fijas de junio de 2027 (sin cambio de hora). El 07/06/2027 es lunes.
create function cphor.validar(p_necesidades jsonb) returns jsonb language plpgsql as $$
declare v uuid; r jsonb;
begin
  update public.cp_config_local set configuracion = jsonb_build_object('puestos', jsonb_build_array('barra'), 'necesidades', p_necesidades)
   where empresa_id='emp_hor' and local_id='loc_h2';
  select v.id into v from public.cp_versiones v join public.cp_cuadrantes q on q.id=v.cuadrante_id
   where q.empresa_id='emp_hor' and q.local_id='loc_h2' and q.nombre='Necesidades N';
  begin
    r := private.cp_validar_version(v);
  exception when others then r := jsonb_build_object('error', sqlerrm);
  end;
  return r;
end $$;
create function cphor.franjas(r jsonb, p_fecha date) returns text language sql as $$
  select coalesce(string_agg((c->>'desde')||'-'||(c->>'hasta')||'/'||(c->>'minimo')||'/'||coalesce(c->>'origen','')||'/'||coalesce(c->>'etiqueta',''),
         ',' order by c->>'desde'),'')
    from jsonb_array_elements(coalesce(r->'cobertura','[]'::jsonb)) c where c->>'fecha'=p_fecha::text
$$;

insert into public.cp_config_local(empresa_id,local_id,revision,zona_horaria,intervalo_cobertura_min,configuracion) values
  ('emp_hor','loc_h2',1,'Europe/Madrid',60,'{"puestos":["barra"]}'::jsonb);
do $n$
declare q uuid := gen_random_uuid(); r jsonb;
        lunes date := date '2027-06-07';
        base jsonb := '[
          {"diaSemana":1,"puesto":"barra","desde":"10:00","hasta":"12:00","minimo":1},
          {"diaSemana":2,"puesto":"barra","desde":"10:00","hasta":"12:00","minimo":1},
          {"diaSemana":3,"puesto":"barra","desde":"10:00","hasta":"12:00","minimo":1},
          {"diaSemana":2,"puesto":"barra","desde":"10:00","hasta":"14:00","minimo":2,"vigenteDesde":"2027-06-01","vigenteHasta":"2027-06-30","etiqueta":"Verano"},
          {"diaSemana":1,"puesto":"barra","desde":"10:00","hasta":"12:00","minimo":3,"vigenteDesde":"2027-07-01","vigenteHasta":"2027-08-31","etiqueta":"Agosto"},
          {"fecha":"2027-06-09","puesto":"barra","desde":"18:00","hasta":"20:00","minimo":1,"etiqueta":"Fiesta del barrio"}
        ]'::jsonb;
begin
  insert into public.cp_cuadrantes(id,empresa_id,local_id,nombre,fecha_inicio,fecha_fin,estado,version_actual)
    values (q,'emp_hor','loc_h2','Necesidades N',lunes,lunes+6,'borrador',1);
  insert into public.cp_versiones(cuadrante_id,numero,estado,origen) values (q,1,'borrador','manual');

  r := cphor.validar(base);
  perform cphor.ok('N1 un día sin temporada ni día especial usa la necesidad general (la temporada de julio no cuenta)',
    r->>'error' is null and cphor.franjas(r,lunes)='10:00-11:00/1/general/,11:00-12:00/1/general/', coalesce(r->>'error',cphor.franjas(r,lunes)));
  perform cphor.ok('N2 en temporada, la necesidad de temporada sustituye a la general de ese día',
    cphor.franjas(r,lunes+1)='10:00-11:00/2/temporada/Verano,11:00-12:00/2/temporada/Verano,12:00-13:00/2/temporada/Verano,13:00-14:00/2/temporada/Verano',
    cphor.franjas(r,lunes+1));
  perform cphor.ok('N3 el día especial sustituye a todo lo demás de esa fecha',
    cphor.franjas(r,lunes+2)='18:00-19:00/1/especial/Fiesta del barrio,19:00-20:00/1/especial/Fiesta del barrio', cphor.franjas(r,lunes+2));
  perform cphor.ok('N4 el aviso de falta lleva el nombre del día especial',
    exists (select 1 from jsonb_array_elements(r->'conflictos') c
             where c->>'codigo'='cobertura_minima' and c->>'fecha'=(lunes+2)::text and c->>'etiqueta'='Fiesta del barrio'
               and position('Fiesta del barrio' in c->>'texto')>0), (r->'conflictos')::text);

  r := cphor.validar(base || '[{"diaSemana":2,"puesto":"barra","desde":"10:00","hasta":"11:00","minimo":1,"vigenteDesde":"2027-09-01","vigenteHasta":"2027-09-30"}]'::jsonb);
  perform cphor.ok('N5 dos temporadas del mismo día que no coinciden en fechas no son ambiguas', r->>'error' is null, r->>'error');
  r := cphor.validar(base || '[{"diaSemana":2,"puesto":"barra","desde":"13:00","hasta":"15:00","minimo":1,"vigenteDesde":"2027-06-15","vigenteHasta":"2027-07-15"}]'::jsonb);
  perform cphor.ok('N6 dos temporadas que coinciden en fechas y horas: ambiguas', r->>'error'='cuadra_necesidades_solapadas_ambiguas', r::text);
  r := cphor.validar(base || '[{"fecha":"2027-06-09","puesto":"barra","desde":"19:00","hasta":"21:00","minimo":1}]'::jsonb);
  perform cphor.ok('N7 dos franjas del mismo día especial que se solapan: ambiguas', r->>'error'='cuadra_necesidades_solapadas_ambiguas', r::text);

  r := cphor.validar('[{"fecha":"2027-06-31","puesto":"barra","desde":"10:00","hasta":"12:00","minimo":1}]'::jsonb);
  perform cphor.ok('N8 una fecha imposible no se acepta', r->>'error'='cuadra_necesidad_configuracion_invalida', r::text);
  r := cphor.validar('[{"fecha":"2027-06-09","diaSemana":3,"puesto":"barra","desde":"10:00","hasta":"12:00","minimo":1}]'::jsonb);
  perform cphor.ok('N9 día de la semana y fecha a la vez no se aceptan', r->>'error'='cuadra_necesidad_configuracion_invalida', r::text);
  r := cphor.validar('[{"diaSemana":3,"puesto":"barra","desde":"10:00","hasta":"12:00","minimo":1,"vigenteDesde":"2027-06-30","vigenteHasta":"2027-06-01"}]'::jsonb);
  perform cphor.ok('N10 una temporada que acaba antes de empezar no se acepta', r->>'error'='cuadra_necesidad_configuracion_invalida', r::text);
  r := cphor.validar('[{"diaSemana":3,"puesto":"barra","desde":"10:00","hasta":"12:00","minimo":1,"vigenteDesde":"2027-06-01"}]'::jsonb);
  perform cphor.ok('N11 una temporada necesita fecha de inicio y de fin', r->>'error'='cuadra_necesidad_configuracion_invalida', r::text);
  r := cphor.validar('[{"fecha":"2027-06-09","puesto":"barra","desde":"10:00","hasta":"12:00","minimo":1,"vigenteDesde":"2027-06-01","vigenteHasta":"2027-06-30"}]'::jsonb);
  perform cphor.ok('N12 un día especial no lleva temporada', r->>'error'='cuadra_necesidad_configuracion_invalida', r::text);
  r := cphor.validar(jsonb_build_array(jsonb_build_object('diaSemana',3,'puesto','barra','desde','10:00','hasta','12:00','minimo',1,'etiqueta',repeat('x',61))));
  perform cphor.ok('N13 un nombre de más de 60 caracteres no se acepta', r->>'error'='cuadra_necesidad_configuracion_invalida', r::text);
  r := cphor.validar('[{"diaSemana":3,"puesto":"barra","desde":"10:00","hasta":"12:00","minimo":1}]'::jsonb);
  perform cphor.ok('N14 las necesidades de antes (solo día de la semana) siguen igual y se marcan como generales',
    r->>'error' is null and cphor.franjas(r,lunes+2)='10:00-11:00/1/general/,11:00-12:00/1/general/', coalesce(r->>'error',cphor.franjas(r,lunes+2)));
end
$n$;

-- Resumen
select case when ok then 'ok' else 'FALLA' end as resultado, caso, coalesce(detalle,'') as detalle
  from cphor.resultados order by n;
do $$
declare v_fallos int; v_total int;
begin
  select count(*) filter (where not ok), count(*) into v_fallos, v_total from cphor.resultados;
  if v_total < 42 or v_fallos > 0 then
    raise exception 'CUADRA_PRO_FASE6_FALLOS fallos=% total=%', v_fallos, v_total;
  end if;
  raise notice 'CUADRA_PRO_FASE6_OK casos=%', v_total;
end $$;
