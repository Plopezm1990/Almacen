-- D6 · VERI*FACTU propio · fase 6a: datos del QR del ticket a partir del registro VERI*FACTU (QA).
--
-- Fuente: Orden HAC/1177/2024, arts. 20 y 21, y la especificación del QR de la AEAT (v0.5.0).
--   El QR lleva el NIF del obligado a expedir, la serie y número, la fecha de expedición y el importe
--   total de la factura. Para que el cotejo de la AEAT la encuentre, deben ser exactamente los del
--   registro de alta que se le remitió (IDEmisorFactura, NumSerieFactura, FechaExpedicionFactura e
--   ImporteTotal), no los que el navegador calcule por su cuenta.
--
-- Qué añade:
--   * abc_verifactu_qa_qr_ticket(empresa, local, venta fiscal): esos cuatro datos y el entorno de
--     envío (PRUEBAS) del alta original de la venta; además si la factura se anuló después y el
--     estado del envío. Si la venta no tiene registro VERI*FACTU encadenado (por ejemplo, porque la
--     entidad del local no tiene NIF válido) no hay QR VERI*FACTU.
--   * La pueden usar quienes cobran, operan la caja o gestionan el emisor del local.
--
-- Solo lee. No envía nada, no guarda certificados ni secretos. Idempotente.

do $$
begin
  if to_regclass('public.abc_verifactu_registros') is null
     or to_regclass('public.abc_verifactu_envio_estado') is null
     or to_regclass('public.abc_c05_documentos_emitidos') is null
     or to_regprocedure('private.abc_tiene_capacidad(text,text,text)') is null then
    raise exception 'f6a: faltan las fases anteriores de VERI*FACTU (2, 3 y 5b)';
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

  select s.estado into v_estado from public.abc_verifactu_envio_estado s where s.registro_verifactu_id = v_r.id;
  select exists (
    select 1 from public.abc_verifactu_registros a
     where a.empresa_id = p_empresa_id and a.documento_id = v_doc
       and a.tipo_registro = 'ANULACION' and a.estado = 'ENCADENADO'
  ) into v_anulada;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'entorno', 'PRUEBAS',
    'nif', v_r.id_emisor,
    'numserie', v_r.num_serie_factura,
    'fecha', v_r.fecha_expedicion,
    'importe', v_r.importe_total,
    'estado_envio', coalesce(v_estado, 'PENDIENTE'),
    'anulada', v_anulada);
end $$;

revoke all on function public.abc_verifactu_qa_qr_ticket(text, text, uuid) from public, anon, authenticated;
grant execute on function public.abc_verifactu_qa_qr_ticket(text, text, uuid) to authenticated;
