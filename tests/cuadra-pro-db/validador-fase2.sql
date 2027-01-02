-- CUADRA PRO · Fase 2 (validador) en PostgreSQL desechable y PGlite.
-- Se ejecuta después del preludio, la fixture, las migraciones CUADRA PRO,
-- assertions.sql y aceptacion-propuesta.sql (ver run-postgres.sh).
-- Datos inventados, con empresa y local propios. Nunca contra QA ni producción.
--
-- 2A: gravedad de los solapes, disponibilidad con precedencia (fecha sobre
-- semana, ventanas positivas, prohibición sobre ventana, preferencias),
-- jornada del contrato por semana, pendientes y cp_validar_cuadrante.
-- 2B: cualificaciones por puesto (guardar, leer y validar).

\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema cpval;
create table cpval.resultados (n serial primary key, caso text not null, ok boolean not null, detalle text);

insert into auth.users(id) values ('00000000-0000-4000-8000-0000000000f1'), ('00000000-0000-4000-8000-0000000000f2');
insert into public.empresas(id,nombre) values ('emp_val','Empresa validador');
insert into public.locales(id,empresa_id,nombre) values ('loc_val','emp_val','Local validador');
insert into public.empleados(id,empresa_id,local_id,nombre,datos) values
  ('v1','emp_val','loc_val','Persona V1','{"puesto":"barra"}'),
  ('v2','emp_val','loc_val','Persona V2','{"puesto":"barra"}'),
  ('v3','emp_val','loc_val','Persona V3','{"puesto":"cocina"}'),
  ('v4','emp_val','loc_val','Persona V4','{}');
insert into public.perfiles(user_id,rol) values
  ('00000000-0000-4000-8000-0000000000f1','Encargado'), ('00000000-0000-4000-8000-0000000000f2','Encargado');
insert into public.membresias_usuario(id,user_id,empresa_id,local_id,todos_locales,rol)
  values (11,'00000000-0000-4000-8000-0000000000f1','emp_val','loc_val',false,'Encargado');
insert into public.cp_config_local(empresa_id,local_id,revision,zona_horaria,configuracion)
  values ('emp_val','loc_val',1,'Europe/Madrid','{"puestos":["barra","cocina"]}'::jsonb);

create function cpval.ok(p_caso text, p_ok boolean, p_detalle text default null) returns void
language sql as $$ insert into cpval.resultados(caso,ok,detalle) values (p_caso,coalesce(p_ok,false),p_detalle) $$;

create function cpval.como(p_usuario text default 'f1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    '{"sub":"00000000-0000-4000-8000-0000000000'||p_usuario||'","role":"authenticated","aal":"aal1"}', true);
  set local role authenticated;
end $$;

-- Guarda el borrador del periodo (crea o sustituye la versión actual) y captura errores.
create function cpval.guardar(p_ini date, p_fin date, p_asig jsonb) returns jsonb language plpgsql as $$
declare c public.cp_cuadrantes%rowtype; r jsonb;
begin
  select * into c from public.cp_cuadrantes where empresa_id='emp_val' and local_id='loc_val' and fecha_inicio=p_ini and fecha_fin=p_fin;
  perform cpval.como();
  begin
    r := public.cp_guardar_borrador('emp_val','loc_val',p_ini,p_fin,c.id,coalesce(c.version_actual,0),p_asig);
  exception when others then r := jsonb_build_object('error',sqlerrm);
  end;
  reset role;
  return r;
end $$;

create function cpval.validar(p_ini date, p_fin date, p_usuario text default 'f1') returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform cpval.como(p_usuario);
  begin
    r := public.cp_validar_cuadrante('emp_val','loc_val',p_ini,p_fin);
  exception when others then r := jsonb_build_object('error',sqlerrm);
  end;
  reset role;
  return r;
end $$;

-- Tramo local. p_hasta_dia permite terminar al día siguiente.
create function cpval.tramo(p_fecha date, p_desde text, p_hasta text, p_pausa int default 0, p_hasta_dia int default 0, p_puesto text default null)
returns jsonb language sql as $$
  select jsonb_build_object('inicioLocal',p_fecha::text||'T'||p_desde||':00',
    'finLocal',(p_fecha+p_hasta_dia)::text||'T'||p_hasta||':00',
    'pausaMinutos',p_pausa,'pausaRemunerada',false,'aportaCobertura',true,'puestoId',p_puesto)
$$;

create function cpval.turno(p_emp text, p_fecha date, p_tramos jsonb) returns jsonb language sql as $$
  select jsonb_build_object('empleadoId',p_emp,'fecha',p_fecha,'estado','asignado','bloqueado',false,'tramos',p_tramos)
$$;

create function cpval.estado(p_emp text, p_fecha date, p_estado text) returns jsonb language sql as $$
  select jsonb_build_object('empleadoId',p_emp,'fecha',p_fecha,'estado',p_estado,'bloqueado',false,'tramos','[]'::jsonb)
$$;

-- Cinco jornadas de lunes a viernes, de p_desde a p_hasta con la pausa indicada.
create function cpval.semana(p_emp text, p_lunes date, p_desde text, p_hasta text, p_pausa int default 0) returns jsonb language sql as $$
  select jsonb_agg(cpval.turno(p_emp,p_lunes+i,jsonb_build_array(cpval.tramo(p_lunes+i,p_desde,p_hasta,p_pausa)))) from generate_series(0,4) i
$$;

-- ¿Hay un aviso con ese código (y persona, si se indica)? Devuelve su gravedad o null.
create function cpval.aviso(r jsonb, p_codigo text, p_emp text default null) returns text language sql as $$
  select c->>'severidad' from jsonb_array_elements(coalesce(r->'conflictos','[]'::jsonb)) c
   where c->>'codigo'=p_codigo and (p_emp is null or c->>'empleadoId'=p_emp) limit 1
$$;

create function cpval.horas(r jsonb, p_emp text) returns jsonb language sql as $$
  select h from jsonb_array_elements(coalesce(r->'horas','[]'::jsonb)) h where h->>'empleadoId'=p_emp limit 1
$$;

create function cpval.codigos(r jsonb) returns text language sql as $$
  select coalesce(r->>'error', string_agg((c->>'codigo')||':'||coalesce(c->>'severidad','?')||':'||coalesce(c->>'empleadoId',''),', '))
    from jsonb_array_elements(coalesce(r->'conflictos','[]'::jsonb)) c
$$;

create function cpval.limpiar() returns void language sql as $$
  delete from public.cp_disponibilidades where empresa_id='emp_val';
  delete from public.cp_contratos where empresa_id='emp_val';
$$;

create function cpval.disp(p_emp text, p_tipo text, p_dia int, p_fecha date, p_ini int, p_fin int, p_disponible boolean,
  p_desde date default null, p_hasta date default null) returns void language sql as $$
  insert into public.cp_disponibilidades(empresa_id,empleado_id,tipo,dia_semana,fecha,minuto_inicio,minuto_fin,disponible,vigente_desde,vigente_hasta)
  values ('emp_val',p_emp,p_tipo,p_dia,p_fecha,p_ini,p_fin,p_disponible,p_desde,p_hasta)
$$;

create function cpval.contrato(p_emp text, p_desde date, p_hasta date, p_minutos int) returns void language sql as $$
  insert into public.cp_contratos(empresa_id,empleado_id,vigente_desde,vigente_hasta,tipo_contrato,modalidad_jornada,minutos_semanales_objetivo)
  values ('emp_val',p_emp,p_desde,p_hasta,'indefinido',case when p_minutos>=2400 then 'completa' else 'parcial' end,p_minutos)
$$;

do $t$
declare w date := date '2027-01-11'; -- lunes, sin cambio de hora
        r jsonb; r2 jsonb; k int := 0; n int; v_rev int; v_igual boolean;
begin
  ---------------------------------------------------------------- A. Gravedad de los solapes
  perform cpval.limpiar();
  r := cpval.guardar(w, w+6, jsonb_build_array(
    cpval.turno('v1',w,jsonb_build_array(cpval.tramo(w,'09:00','13:00'),cpval.tramo(w,'12:00','16:00')))));
  perform cpval.ok('A1 solape de tramos de la misma jornada es rojo', cpval.aviso(r,'solapamiento_tramos','v1')='rojo', cpval.codigos(r));
  k := 1;
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(
    cpval.turno('v1',w+7*k,jsonb_build_array(cpval.tramo(w+7*k,'22:00','06:00',0,1))),
    cpval.turno('v1',w+7*k+1,jsonb_build_array(cpval.tramo(w+7*k+1,'05:00','09:00')))));
  perform cpval.ok('A2 solape entre dos jornadas de la persona es rojo', cpval.aviso(r,'solapamiento_local','v1')='rojo', cpval.codigos(r));

  ---------------------------------------------------------------- B. Disponibilidad con precedencia
  k := 2; perform cpval.limpiar();
  perform cpval.disp('v1','obligatoria',1,null,480,720,false);              -- los lunes 08-12 no
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(cpval.turno('v1',w+7*k,jsonb_build_array(cpval.tramo(w+7*k,'09:00','13:00')))));
  perform cpval.ok('B1 no disponibilidad obligatoria semanal es roja', cpval.aviso(r,'disponibilidad_obligatoria','v1')='rojo', cpval.codigos(r));
  perform cpval.disp('v1','obligatoria',null,w+7*k,null,null,true);         -- pero ese lunes sí puede
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(cpval.turno('v1',w+7*k,jsonb_build_array(cpval.tramo(w+7*k,'09:00','13:00')))));
  perform cpval.ok('B2 una excepción de fecha sustituye a la regla semanal del mismo tipo',
    cpval.aviso(r,'disponibilidad_obligatoria','v1') is null and cpval.aviso(r,'fuera_de_disponibilidad','v1') is null and not (r ? 'error'), cpval.codigos(r));

  k := 3; perform cpval.limpiar();
  perform cpval.disp('v2','obligatoria',2,null,540,840,true);               -- los martes solo 09-14
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(cpval.turno('v2',w+7*k+1,jsonb_build_array(cpval.tramo(w+7*k+1,'08:00','13:00')))));
  perform cpval.ok('B3a jornada fuera de la ventana positiva obligatoria es roja', cpval.aviso(r,'fuera_de_disponibilidad','v2')='rojo', cpval.codigos(r));
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(cpval.turno('v2',w+7*k+1,jsonb_build_array(cpval.tramo(w+7*k+1,'09:00','14:00')))));
  perform cpval.ok('B3b jornada dentro de la ventana positiva no avisa', cpval.aviso(r,'fuera_de_disponibilidad','v2') is null and not (r ? 'error'), cpval.codigos(r));
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(cpval.turno('v2',w+7*k+2,jsonb_build_array(cpval.tramo(w+7*k+2,'06:00','20:00')))));
  perform cpval.ok('B3c la ventana positiva del martes no limita el miércoles', cpval.aviso(r,'fuera_de_disponibilidad','v2') is null, cpval.codigos(r));
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(cpval.turno('v2',w+7*k+1,jsonb_build_array(cpval.tramo(w+7*k+1,'09:00','11:00'),cpval.tramo(w+7*k+1,'13:00','15:00')))));
  perform cpval.ok('B3d un tramo de una jornada partida fuera de la ventana basta para avisar', cpval.aviso(r,'fuera_de_disponibilidad','v2')='rojo', cpval.codigos(r));

  k := 4; perform cpval.limpiar();
  perform cpval.disp('v3','obligatoria',3,null,480,1200,true);              -- miércoles 08-20 sí
  perform cpval.disp('v3','obligatoria',3,null,720,780,false);              -- pero 12-13 no
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(cpval.turno('v3',w+7*k+2,jsonb_build_array(cpval.tramo(w+7*k+2,'10:00','14:00')))));
  perform cpval.ok('B4 dentro de la ventana positiva manda la prohibición',
    cpval.aviso(r,'disponibilidad_obligatoria','v3')='rojo' and cpval.aviso(r,'fuera_de_disponibilidad','v3') is null, cpval.codigos(r));

  k := 5; perform cpval.limpiar();
  perform cpval.disp('v1','preferencia',1,null,null,null,false);            -- prefiere no trabajar los lunes
  perform cpval.disp('v2','preferencia',4,null,960,1320,true);              -- prefiere jueves 16-22
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(
    cpval.turno('v1',w+7*k,jsonb_build_array(cpval.tramo(w+7*k,'09:00','13:00'))),
    cpval.turno('v2',w+7*k+3,jsonb_build_array(cpval.tramo(w+7*k+3,'08:00','12:00')))));
  perform cpval.ok('B5 preferencia de no disponibilidad es azul', cpval.aviso(r,'preferencia_no_disponible','v1')='azul'
    and cpval.aviso(r,'disponibilidad_obligatoria','v1') is null, cpval.codigos(r));
  perform cpval.ok('B6 fuera de la ventana preferida es azul', cpval.aviso(r,'fuera_de_preferencia','v2')='azul'
    and cpval.aviso(r,'fuera_de_disponibilidad','v2') is null, cpval.codigos(r));

  k := 6; perform cpval.limpiar();
  perform cpval.disp('v1','obligatoria',1,null,480,720,false,date '2026-01-01',date '2026-12-31'); -- ya no vigente
  perform cpval.disp('v2','obligatoria',1,null,null,null,true);             -- positiva de día completo
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(
    cpval.turno('v1',w+7*k,jsonb_build_array(cpval.tramo(w+7*k,'09:00','13:00'))),
    cpval.turno('v2',w+7*k,jsonb_build_array(cpval.tramo(w+7*k,'06:00','23:00')))));
  perform cpval.ok('B7 una regla no vigente no cuenta', cpval.aviso(r,'disponibilidad_obligatoria','v1') is null, cpval.codigos(r));
  perform cpval.ok('B8 una regla positiva de día completo no limita horas', cpval.aviso(r,'fuera_de_disponibilidad','v2') is null, cpval.codigos(r));

  k := 7; perform cpval.limpiar();
  perform cpval.disp('v3','obligatoria',5,null,540,840,true);               -- viernes solo 09-14
  perform cpval.disp('v3','obligatoria',null,w+7*k+4,1080,1200,false);      -- ese viernes, 18-20 no (sustituye la semanal)
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(cpval.turno('v3',w+7*k+4,jsonb_build_array(cpval.tramo(w+7*k+4,'15:00','17:00')))));
  perform cpval.ok('B9 la excepción de fecha también quita la ventana semanal',
    cpval.aviso(r,'fuera_de_disponibilidad','v3') is null and cpval.aviso(r,'disponibilidad_obligatoria','v3') is null and not (r ? 'error'), cpval.codigos(r));
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(cpval.turno('v3',w+7*k+4,jsonb_build_array(cpval.tramo(w+7*k+4,'17:00','19:00')))));
  perform cpval.ok('B10 y su prohibición sí cuenta', cpval.aviso(r,'disponibilidad_obligatoria','v3')='rojo', cpval.codigos(r));

  k := 8; perform cpval.limpiar();
  perform cpval.disp('v1','obligatoria',1,null,1320,1800,false);            -- del lunes 22:00 al martes 06:00 no
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(cpval.turno('v1',w+7*k+1,jsonb_build_array(cpval.tramo(w+7*k+1,'05:00','09:00')))));
  perform cpval.ok('B11 una prohibición que cruza la medianoche alcanza al día siguiente', cpval.aviso(r,'disponibilidad_obligatoria','v1')='rojo', cpval.codigos(r));

  ---------------------------------------------------------------- C. Jornada del contrato
  k := 9; perform cpval.limpiar();
  perform cpval.contrato('v1',date '2026-01-01',null,2400);
  perform cpval.contrato('v2',date '2026-01-01',null,1200);
  perform cpval.contrato('v3',date '2026-01-01',null,2400);
  r := cpval.guardar(w+7*k, w+7*k+6,
    cpval.semana('v1',w+7*k,'08:00','16:00') || cpval.semana('v2',w+7*k,'08:00','16:00')
    || jsonb_build_array(cpval.turno('v3',w+7*k,jsonb_build_array(cpval.tramo(w+7*k,'08:00','16:00')))));
  perform cpval.ok('C1 jornada igual al contrato: correcta y sin aviso',
    cpval.horas(r,'v1')->>'estado'='correcto' and (cpval.horas(r,'v1')->>'minutosPlanificados')::int=2400
    and (cpval.horas(r,'v1')->>'minutosObjetivo')::int=2400 and cpval.aviso(r,'jornada_contrato_superada','v1') is null, coalesce(cpval.horas(r,'v1')::text,cpval.codigos(r)));
  perform cpval.ok('C2 supera el contrato: naranja con la diferencia',
    cpval.aviso(r,'jornada_contrato_superada','v2')='naranja' and cpval.horas(r,'v2')->>'estado'='supera'
    and (cpval.horas(r,'v2')->>'diferenciaMinutos')::int=1200, coalesce(cpval.horas(r,'v2')::text,cpval.codigos(r)));
  perform cpval.ok('C3 por debajo del contrato: azul',
    cpval.aviso(r,'jornada_contrato_por_debajo','v3')='azul' and cpval.horas(r,'v3')->>'estado'='por_debajo'
    and (cpval.horas(r,'v3')->>'diferenciaMinutos')::int=-1920, coalesce(cpval.horas(r,'v3')::text,cpval.codigos(r)));
  perform cpval.ok('C4 sin contrato: azul y sin comparar',
    cpval.aviso(r,'contrato_sin_definir','v4')='azul' and cpval.horas(r,'v4')->>'estado'='sin_contrato'
    and cpval.horas(r,'v4')->'minutosObjetivo'='null'::jsonb, coalesce(cpval.horas(r,'v4')::text,cpval.codigos(r)));
  perform cpval.ok('C5 persona del equipo sin turnos también aparece en horas', (cpval.horas(r,'v4')->>'minutosPlanificados')::int=0, coalesce(cpval.horas(r,'v4')::text,'sin fila'));
  perform cpval.ok('C6 la semana aparece con su lunes', cpval.horas(r,'v1')->>'semanaInicio'=(w+7*k)::text, cpval.horas(r,'v1')::text);

  k := 10; perform cpval.limpiar();
  perform cpval.contrato('v1',date '2026-01-01',w+7*k+2,2400);
  perform cpval.contrato('v1',w+7*k+3,null,1200);
  perform cpval.contrato('v2',date '2026-01-01',null,2400);
  perform cpval.contrato('v3',date '2026-01-01',null,2250);
  r := cpval.guardar(w+7*k, w+7*k+6, cpval.semana('v1',w+7*k,'08:00','16:00')
    || jsonb_build_array(cpval.estado('v2',w+7*k,'vacaciones')) || cpval.semana('v2',w+7*k+1,'08:00','20:00')
    || cpval.semana('v3',w+7*k,'08:00','16:00',30));
  perform cpval.ok('C7 el contrato cambia dentro de la semana: azul y sin comparar',
    cpval.aviso(r,'contrato_cambia_en_semana','v1')='azul' and cpval.aviso(r,'jornada_contrato_superada','v1') is null
    and cpval.horas(r,'v1')->>'estado'='contrato_cambia', coalesce(cpval.horas(r,'v1')::text,cpval.codigos(r)));
  perform cpval.ok('C8 semana con vacaciones: cómputo pendiente, sin comparar',
    cpval.aviso(r,'computo_ausencias_pendiente','v2')='azul' and cpval.aviso(r,'jornada_contrato_superada','v2') is null
    and cpval.horas(r,'v2')->>'estado'='pendiente_ausencias', coalesce(cpval.horas(r,'v2')::text,cpval.codigos(r)));
  perform cpval.ok('C9 la pausa no remunerada no cuenta como jornada',
    (cpval.horas(r,'v3')->>'minutosPlanificados')::int=2250 and cpval.horas(r,'v3')->>'estado'='correcto', coalesce(cpval.horas(r,'v3')::text,cpval.codigos(r)));

  k := 11; perform cpval.limpiar();
  perform cpval.contrato('v1',date '2026-01-01',null,2400);
  r := cpval.guardar(w+7*k+2, w+7*k+8, cpval.semana('v1',w+7*k+2,'08:00','16:00'));
  perform cpval.ok('C10 periodo sin semana completa: sin comparar y aviso azul',
    jsonb_array_length(coalesce(r->'horas','[]'::jsonb))=0 and cpval.aviso(r,'jornada_semana_incompleta')='azul', coalesce(r->>'horas',cpval.codigos(r)));

  ---------------------------------------------------------------- D. Pendientes y resultado guardado
  k := 12; perform cpval.limpiar();
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(cpval.turno('v1',w+7*k,jsonb_build_array(cpval.tramo(w+7*k,'09:00','13:00')))));
  -- Desde la fase 4, «descansos» y «reglas de convenio» se dicen regla por regla; sin nada
  -- confirmado en el local, todas siguen pendientes y también el marco laboral.
  perform cpval.ok('D1 disponibilidad y jornada del contrato ya no están pendientes; los descansos sí',
    not (r->'pendientes' ? 'disponibilidad') and not (r->'pendientes' ? 'jornada contractual')
    and (r->'pendientes' ? 'descanso entre jornadas') and (r->'pendientes' ? 'jornada diaria máxima')
    and (r->'pendientes' ? 'pausa en jornada continuada') and (r->'pendientes' ? 'descanso semanal')
    and (r->'pendientes' ? 'marco laboral del local'), coalesce(r->>'pendientes',r->>'error'));
  perform cpval.ok('D2 sin reglas laborales confirmadas no es publicable', (r->>'validoParaPublicar')::boolean = false, r->>'validoParaPublicar');
  select (v.validacion->'conflictos') = (r->'conflictos') and (v.validacion->'horas') = (r->'horas') into strict v_igual
    from public.cp_versiones v join public.cp_cuadrantes q on q.id=v.cuadrante_id and v.numero=q.version_actual
   where q.empresa_id='emp_val' and q.fecha_inicio=w+7*k;
  perform cpval.ok('D3 la versión guarda el mismo resultado que devuelve', v_igual, v_igual::text);

  ---------------------------------------------------------------- E. cp_validar_cuadrante
  r := cpval.validar(w+7*20, w+7*20+6);
  perform cpval.ok('E1 sin borrador: existe=false', (r->>'existe')='false', coalesce(r->>'error',r::text));
  select version_actual into v_rev from public.cp_cuadrantes where empresa_id='emp_val' and fecha_inicio=w+7*k;
  perform cpval.disp('v1','obligatoria',null,w+7*k,540,600,false);
  r := cpval.validar(w+7*k, w+7*k+6);
  perform cpval.ok('E2 detecta la disponibilidad añadida después de guardar', cpval.aviso(r,'disponibilidad_obligatoria','v1')='rojo', cpval.codigos(r));
  select count(*) into n from public.cp_versiones v join public.cp_cuadrantes q on q.id=v.cuadrante_id where q.empresa_id='emp_val' and q.fecha_inicio=w+7*k;
  perform cpval.ok('E3 no crea versión ni cambia la guardada',
    n=1 and (select version_actual from public.cp_cuadrantes where empresa_id='emp_val' and fecha_inicio=w+7*k)=v_rev
    and cpval.aviso((select v.validacion from public.cp_versiones v join public.cp_cuadrantes q on q.id=v.cuadrante_id where q.empresa_id='emp_val' and q.fecha_inicio=w+7*k),'disponibilidad_obligatoria') is null,
    'versiones='||n);
  perform cpval.ok('E4 devuelve revisión y hora de la comprobación', (r->>'revision')::int=v_rev and r ? 'validadoAt' and (r->>'existe')='true', left(r::text,200));
  r := cpval.validar(w+7*k, w+7*k+6, 'f2');
  perform cpval.ok('E5 sin acceso al local: rechazado', (r->>'error') like 'cuadra_local_no_autorizado%', coalesce(r->>'error',left(r::text,120)));
  perform cpval.ok('E6 cp_validar_cuadrante solo lee (stable)',
    (select provolatile from pg_proc where proname='cp_validar_cuadrante' and pronamespace='public'::regnamespace)='s', null);
  perform cpval.ok('E7 anon no puede ejecutarla',
    to_regprocedure('public.cp_validar_cuadrante(text,text,date,date)') is not null
    and not coalesce(has_function_privilege('anon',to_regprocedure('public.cp_validar_cuadrante(text,text,date,date)'),'execute'),true), null);
  perform cpval.ok('E8 el validador interno no es ejecutable por authenticated',
    to_regprocedure('private.cp_validar_version(uuid)') is not null
    and not coalesce(has_function_privilege('authenticated',to_regprocedure('private.cp_validar_version(uuid)'),'execute'),true), null);
end $t$;


-- 2B: cualificaciones por puesto.
create function cpval.cualif(p_emp text, p_rev bigint, p_puestos jsonb, p_usuario text default 'f1') returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform cpval.como(p_usuario);
  begin
    r := public.cp_guardar_cualificaciones_empleado('emp_val','loc_val',p_emp,p_rev,p_puestos);
  exception when others then r := jsonb_build_object('error',sqlerrm);
  end;
  reset role;
  return r;
end $$;

create function cpval.equipo(p_ini date, p_fin date) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform cpval.como();
  begin r := public.cp_leer_equipo_planificacion('emp_val','loc_val',p_ini,p_fin);
  exception when others then r := jsonb_build_object('error',sqlerrm); end;
  reset role;
  return r;
end $$;

create function cpval.persona(r jsonb, p_emp text) returns jsonb language sql as $$
  select x from jsonb_array_elements(coalesce(r->'empleados','[]'::jsonb)) x where x->>'id'=p_emp limit 1
$$;

do $t$
declare w date := date '2027-01-11'; k int; r jsonb; n int;
begin
  perform cpval.limpiar();
  insert into public.locales(id,empresa_id,nombre) values ('loc_val_otro','emp_val','Otro local validador');
  insert into public.empleados(id,empresa_id,local_id,nombre) values ('v9','emp_val','loc_val_otro','Persona V9');

  r := cpval.cualif('v1',0,'["barra"]');
  perform cpval.ok('F1 guarda los puestos de una persona', (r->>'revision')::int=1 and r->'puestos'='["barra"]'::jsonb, coalesce(r->>'error',r::text));
  r := cpval.cualif('v1',0,'["barra","cocina"]');
  perform cpval.ok('F2 revisión obsoleta rechazada', (r->>'error') like 'cuadra_revision_desactualizada%', coalesce(r->>'error',r::text));
  r := cpval.cualif('v1',1,'["terraza"]');
  perform cpval.ok('F3 puesto que el local no tiene', (r->>'error') like 'cuadra_puesto_no_configurado%', coalesce(r->>'error',r::text));
  r := cpval.cualif('v1',1,'["barra"," barra "]');
  perform cpval.ok('F4 puesto repetido', (r->>'error') like 'cuadra_cualificaciones_invalidas%', coalesce(r->>'error',r::text));
  r := cpval.cualif('v1',1,'["barra"]','f2');
  perform cpval.ok('F5 sin acceso al local', (r->>'error') like 'cuadra_local_no_autorizado%', coalesce(r->>'error',r::text));
  r := cpval.cualif('v9',0,'["barra"]');
  perform cpval.ok('F6 persona de otro local', (r->>'error') like 'cuadra_empleado_local_no_autorizado%', coalesce(r->>'error',r::text));
  r := cpval.cualif('v1',1,'[1]');
  perform cpval.ok('F6b formato no válido', (r->>'error') like 'cuadra_cualificaciones_invalidas%', coalesce(r->>'error',r::text));
  r := cpval.equipo(w, w+6);
  perform cpval.ok('F7 la lectura del equipo trae los puestos',
    cpval.persona(r,'v1')->'puestosCualificados'='["barra"]'::jsonb and cpval.persona(r,'v2')->'puestosCualificados'='[]'::jsonb
    and (cpval.persona(r,'v1')->>'revisionCualificaciones')::int=1, coalesce(r->>'error',left(cpval.persona(r,'v1')::text,300)));

  k := 30;
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(
    cpval.turno('v1',w+7*k,jsonb_build_array(cpval.tramo(w+7*k,'08:00','12:00',0,0,'cocina'))),
    cpval.turno('v1',w+7*k+1,jsonb_build_array(cpval.tramo(w+7*k+1,'08:00','12:00',0,0,'barra'))),
    cpval.turno('v1',w+7*k+2,jsonb_build_array(cpval.tramo(w+7*k+2,'08:00','12:00'))),
    cpval.turno('v2',w+7*k,jsonb_build_array(cpval.tramo(w+7*k,'08:00','12:00'))),
    cpval.turno('v1',w+7*k+3,jsonb_build_array(cpval.tramo(w+7*k+3,'08:00','12:00',0,0,'terraza')))));
  perform cpval.ok('F8a puesto sin cualificación es rojo', cpval.aviso(r,'sin_cualificacion','v1')='rojo'
    and (select count(*) from jsonb_array_elements(r->'conflictos') c where c->>'codigo'='sin_cualificacion')=1
    and (select c->>'fecha' from jsonb_array_elements(r->'conflictos') c where c->>'codigo'='sin_cualificacion')=(w+7*k)::text, cpval.codigos(r));
  perform cpval.ok('F8b el puesto de la ficha cuenta si el tramo no lo indica', not exists (
    select 1 from jsonb_array_elements(r->'conflictos') c where c->>'codigo'='sin_cualificacion' and c->>'fecha'=(w+7*k+2)::text), cpval.codigos(r));
  perform cpval.ok('F9 persona sin puestos configurados: azul y cualificación pendiente',
    cpval.aviso(r,'cualificacion_sin_configurar','v2')='azul' and (r->>'cualificacionPendiente')::boolean
    and (r->'pendientes' ? 'cualificación por puesto'), cpval.codigos(r));
  perform cpval.ok('F10 puesto que el local no tiene: naranja y sin comprobar cualificación',
    cpval.aviso(r,'puesto_no_configurado','v1')='naranja' and not exists (
      select 1 from jsonb_array_elements(r->'conflictos') c where c->>'codigo'='sin_cualificacion' and c->>'fecha'=(w+7*k+3)::text), cpval.codigos(r));

  k := 31;
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(cpval.turno('v1',w+7*k,jsonb_build_array(cpval.tramo(w+7*k,'08:00','12:00')))));
  perform cpval.ok('F11 todos los que trabajan tienen puestos: la cualificación deja de estar pendiente',
    not (r->>'cualificacionPendiente')::boolean and not (r->'pendientes' ? 'cualificación por puesto')
    and cpval.aviso(r,'sin_cualificacion') is null, coalesce(r->>'pendientes',r->>'error'));

  r := cpval.cualif('v1',1,'[]');
  perform cpval.ok('F12 lista vacía: vuelve a «sin configurar»', (r->>'revision')::int=2 and r->'puestos'='[]'::jsonb, coalesce(r->>'error',r::text));
  r := cpval.validar(w+7*k, w+7*k+6);
  perform cpval.ok('F13 comprobar de nuevo ve el cambio', cpval.aviso(r,'cualificacion_sin_configurar','v1')='azul', cpval.codigos(r));
  n := -1;
  if to_regclass('public.cp_cualificacion_historial') is not null then
    execute $q$select count(*) from public.cp_cualificacion_historial where empresa_id='emp_val' and empleado_id='v1'$q$ into n;
  end if;
  perform cpval.ok('F14 cada cambio queda en el historial', n=2, 'filas='||n);
  perform cpval.ok('F15 anon no puede guardar puestos',
    to_regprocedure('public.cp_guardar_cualificaciones_empleado(text,text,text,bigint,jsonb)') is not null
    and not coalesce(has_function_privilege('anon',to_regprocedure('public.cp_guardar_cualificaciones_empleado(text,text,text,bigint,jsonb)'),'execute'),true), null);
  perform cpval.ok('F16 las tablas no se leen directamente', to_regclass('public.cp_cualificaciones_empleado') is not null
    and to_regclass('public.cp_cualificacion_historial') is not null
    and not exists (select 1 from pg_class c where c.oid in (to_regclass('public.cp_cualificaciones_empleado'),to_regclass('public.cp_cualificacion_historial'))
      and (not c.relrowsecurity or has_table_privilege('authenticated',c.oid,'select') or has_table_privilege('anon',c.oid,'select'))), null);

  update public.cp_config_local set configuracion='{}'::jsonb where empresa_id='emp_val';
  k := 32;
  r := cpval.guardar(w+7*k, w+7*k+6, jsonb_build_array(cpval.turno('v2',w+7*k,jsonb_build_array(cpval.tramo(w+7*k,'08:00','12:00')))));
  perform cpval.ok('F17 local sin puestos configurados: un aviso azul y sin naranjas por tramo',
    cpval.aviso(r,'puestos_local_sin_configurar')='azul' and cpval.aviso(r,'puesto_no_configurado') is null, cpval.codigos(r));
  update public.cp_config_local set configuracion='{"puestos":["barra","cocina"]}'::jsonb where empresa_id='emp_val';
end $t$;

-- Resumen
select case when ok then 'ok' else 'FALLA' end as resultado, caso, coalesce(detalle,'') as detalle
  from cpval.resultados order by n;
do $fin$
declare v_fallos int; v_total int;
begin
  select count(*) filter (where not ok), count(*) into v_fallos, v_total from cpval.resultados;
  if v_fallos > 0 then raise exception 'cuadra_fase2_fallos_%_de_%', v_fallos, v_total; end if;
  raise notice 'cuadra_fase2_ok_%', v_total;
end $fin$;
