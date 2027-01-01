-- Q19 · Deshacer. Devuelve pm13_fichar, pm13_fichaje_manual y pm13_corregir_fichaje a como estaban
-- (fecha y hora con el reloj del servidor, en UTC) y borra private.pm13_fichaje_zona y private.pm13_fichaje_hoy.
-- Lee la definición viva y solo deshace las expresiones de Q19. Si no está aplicada, no hace nada.
-- Los fichajes ya guardados NO se tocan: conservan la fecha y la hora con las que se guardaron.

begin;

do $rq19$
declare
  v_cambios constant text[][] := array[
    array['public.pm13_fichar(text,text,text,text)',
          'v_fecha:=current_date;',
          'v_fecha:=(v_ahora at time zone private.pm13_fichaje_zona(v_emp.local_id))::date;'],
    array['public.pm13_fichar(text,text,text,text)',
          'v_hora:=to_char(v_ahora,''HH24:MI'');',
          'v_hora:=to_char(v_ahora at time zone private.pm13_fichaje_zona(v_emp.local_id),''HH24:MI'');'],
    array['public.pm13_fichaje_manual(text,text,date,text,text,text,text)',
          'p_fecha>current_date then raise exception ''fichaje_manual_fecha_invalida''',
          'p_fecha>private.pm13_fichaje_hoy(p_local_id) then raise exception ''fichaje_manual_fecha_invalida'''],
    array['public.pm13_corregir_fichaje(text,date,text,text,text,text)',
          'p_fecha>current_date then raise exception ''fichaje_correccion_datos_invalidos''',
          'p_fecha>private.pm13_fichaje_hoy((select f.datos->>''localId'' from public.fichajes_registro f where f.id=p_fichaje_id)) then raise exception ''fichaje_correccion_datos_invalidos''']
  ];
  v_funciones constant text[] := array[
    'public.pm13_fichar(text,text,text,text)',
    'public.pm13_fichaje_manual(text,text,date,text,text,text,text)',
    'public.pm13_corregir_fichaje(text,date,text,text,text,text)'
  ];
  v_def text;
  v_orig text;
  i int;
  f text;
begin
  foreach f in array v_funciones loop
    if to_regprocedure(f) is null then
      raise exception 'RQ19_FUNCION_NO_ENCONTRADA: %', f;
    end if;
    v_def := pg_get_functiondef(f::regprocedure);
    v_orig := v_def;
    for i in 1 .. array_length(v_cambios, 1) loop
      if v_cambios[i][1] = f then
        v_def := replace(v_def, v_cambios[i][3], v_cambios[i][2]);
      end if;
    end loop;
    if v_def <> v_orig then
      execute v_def;
    end if;
  end loop;
end
$rq19$;

drop function if exists private.pm13_fichaje_hoy(text);
drop function if exists private.pm13_fichaje_zona(text);

commit;
