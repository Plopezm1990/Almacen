-- Endurecimiento del contrato PM12 espacial ya instalado.
-- Se reconstruye desde la definición existente para conservar el contrato y
-- cambiar únicamente las validaciones que bloqueaban cero y revisión.

do $$
declare
  definicion text;
  viejo text;
  nuevo text;
begin
  select pg_get_functiondef(
    'public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb)'::regprocedure
  ) into definicion;

  viejo := '    perform private.pm07_validar_cantidad((base->>''conteo'')::numeric,saldo.fraccionable,saldo.precision_cantidad);';
  nuevo := '    if (base->>''conteo'')::numeric > 0 then perform private.pm07_validar_cantidad((base->>''conteo'')::numeric,saldo.fraccionable,saldo.precision_cantidad); end if;';
  if strpos(definicion, viejo) > 0 then
    definicion := replace(definicion, viejo, nuevo);
  elsif strpos(definicion, 'if (base->>''conteo'')::numeric > 0 then perform private.pm07_validar_cantidad') = 0 then
    raise exception 'pm12_hardening_validador_no_encontrado';
  end if;

  viejo := '    v_revision := nullif(base->>''revisionBase'','''');' || chr(10) || '    if v_revision is not null and saldo.updated_at::text is distinct from v_revision then' || chr(10) || '      raise exception ''stock_revision_obsoleta'';' || chr(10) || '    end if;';
  nuevo := '    v_revision := nullif(base->>''revisionBase'',''''); if v_revision is null then raise exception ''stock_revision_obligatoria''; end if; if saldo.updated_at is distinct from v_revision::timestamptz then raise exception ''stock_revision_obsoleta''; end if;';
  if strpos(definicion, viejo) > 0 then
    definicion := replace(definicion, viejo, nuevo);
  elsif strpos(definicion, 'stock_revision_obligatoria') = 0 or strpos(definicion, 'stock_revision_obsoleta') = 0 then
    raise exception 'pm12_hardening_revision_no_encontrada';
  end if;

  execute definicion;
end;
$$;
