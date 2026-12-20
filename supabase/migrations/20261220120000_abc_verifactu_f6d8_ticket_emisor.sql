-- D6 paso 6d (parte 8): el ticket imprime el emisor que va a la AEAT.
--
-- Por qué: la cabecera del ticket sacaba la razón social y el NIF de la configuración de la empresa, mientras el QR
-- usaba el NIF del registro VERI*FACTU (el de la entidad fiscal). Un negocio podía imprimir un NIF arriba y otro en el
-- QR. Lo encontró el ensayo A2 de la lista del 100 %.
--
-- Qué cambia: public.abc_verifactu_qa_qr_ticket devuelve además 'nombre' (nombre_razon_emisor del mismo registro).
-- La pantalla usa ese nombre y ese NIF en la cabecera cuando hay QR. Todo lo demás de la función queda igual
-- (cuerpo de 6d-3 con una línea más). No escribe datos. Idempotente.

do $$
begin
  if to_regprocedure('public.abc_verifactu_qa_qr_ticket(text,text,uuid)') is null
     or to_regprocedure('private.abc_verifactu_en_produccion(text,uuid)') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'abc_verifactu_registros'
                       and column_name = 'nombre_razon_emisor') then
    raise exception 'f6d8: falta el paso 6d-3 (QR del ticket) o el nombre del emisor en los registros';
  end if;
end $$;

create or replace function public.abc_verifactu_qa_qr_ticket(p_empresa_id text, p_local_id text, p_venta_fiscal_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_doc uuid;
  v_r public.abc_verifactu_registros%rowtype;
  v_estado text;
  v_anulada boolean;
  v_entorno text;
begin
  if auth.uid() is null or p_empresa_id is null or p_local_id is null
     or not (private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_COBRO_INICIAR')
             or private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_CAJA_OPERAR')
             or private.abc_tiene_capacidad(p_empresa_id, p_local_id, 'ABC_EMISOR_CAMBIAR')) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_PERMISO');
  end if;
  if p_venta_fiscal_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PARAMETROS_INVALIDOS');
  end if;

  select d.id into v_doc
    from public.abc_c05_documentos_emitidos d
   where d.empresa_id = p_empresa_id and d.local_id = p_local_id
     and d.tipo_documento = 'FACTURA' and d.documento_origen_id = p_venta_fiscal_id::text
   order by d.emitido_at desc nulls last, d.id
   limit 1;
  if v_doc is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_DOCUMENTO');
  end if;

  -- El alta original es la que nace de la venta (registro_id); las subsanaciones repiten los mismos
  -- datos de la factura, así que el QR impreso al cobrar sigue siendo válido.
  select * into v_r
    from public.abc_verifactu_registros r
   where r.empresa_id = p_empresa_id and r.local_id = p_local_id and r.documento_id = v_doc
     and r.registro_id is not null and r.tipo_registro = 'ALTA'
   limit 1;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_REGISTRO');
  end if;
  if v_r.estado <> 'ENCADENADO' then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'NO_VERIFACTU');
  end if;

  -- 6d-3: el QR apunta a donde irá el registro. Un negocio activado para producción, a la AEAT real
  -- (aunque el interruptor esté apagado un momento, sus registros solo pueden ir allí); si algo de su
  -- activación no cuadra (NIF cambiado, entidad simulada, sin declaración), no se imprime QR hasta
  -- arreglarlo. En una base solo de producción, un negocio sin activar no tiene QR VERI*FACTU.
  if private.abc_verifactu_en_produccion(p_empresa_id, v_r.entidad_fiscal_id) then
    if not private.abc_verifactu_qr_produccion_listo(p_empresa_id, v_r.entidad_fiscal_id) then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'PRODUCCION_NO_LISTA');
    end if;
    v_entorno := 'PRODUCCION';
  elsif private.abc_verifactu_solo_produccion() then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'SIN_ACTIVAR_PRODUCCION');
  else
    v_entorno := 'PRUEBAS';
  end if;

  select s.estado into v_estado from public.abc_verifactu_envio_estado s where s.registro_verifactu_id = v_r.id;
  select exists (
    select 1 from public.abc_verifactu_registros a
     where a.empresa_id = p_empresa_id and a.documento_id = v_doc
       and a.tipo_registro = 'ANULACION' and a.estado = 'ENCADENADO'
  ) into v_anulada;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'entorno', v_entorno,
    'nif', v_r.id_emisor,
    'nombre', v_r.nombre_razon_emisor,
    'numserie', v_r.num_serie_factura,
    'fecha', v_r.fecha_expedicion,
    'importe', v_r.importe_total,
    'estado_envio', coalesce(v_estado, 'PENDIENTE'),
    'anulada', v_anulada);
end $$;

revoke all on function public.abc_verifactu_qa_qr_ticket(text, text, uuid) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_qr_ticket(text, text, uuid) to authenticated;
