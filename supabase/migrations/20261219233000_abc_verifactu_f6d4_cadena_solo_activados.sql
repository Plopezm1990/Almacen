-- D6 · VERI*FACTU propio · paso 6d (parte 4): la cadena solo para negocios activados en producción.
--
-- En una base solo de producción (private.abc_verifactu_produccion.solo_produccion), una emisión de un
-- negocio que no está activado para producción no genera registro VERI*FACTU. La cadena de cada negocio
-- empieza con la primera emisión después de activarlo: no se acumulan registros pendientes que se
-- enviarían de golpe a la AEAT al activarlo. En QA (solo_produccion falsa) no cambia nada.
--
-- Solo vuelve a crear private.abc_verifactu_registrar_alta (fase 2) con esa comprobación al principio;
-- el resto de la función es idéntico. No envía nada ni toca datos. Idempotente.

do $$
begin
  if to_regprocedure('private.abc_verifactu_registrar_alta()') is null
     or to_regprocedure('private.abc_verifactu_solo_produccion()') is null
     or to_regprocedure('private.abc_verifactu_en_produccion(text,uuid)') is null then
    raise exception 'f6d4: faltan la fase 2 o la parte 3 del paso 6d';
  end if;
end $$;

create or replace function private.abc_verifactu_registrar_alta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_motivo text;
  v_doc public.abc_c05_documentos_emitidos%rowtype;
  v_venta public.ventas_fiscales%rowtype;
  v_entidad public.entidades_fiscales%rowtype;
  v_anterior public.abc_verifactu_registros%rowtype;
  v_num_lineas integer;
  v_sin_pct integer;
  v_desglose jsonb;
  v_tipos integer;
  v_base numeric;
  v_cuota numeric;
  v_num_serie text;
  v_fecha_exp text;
  v_cuota_txt text;
  v_importe_txt text;
  v_fecha_hora text;
  v_cadena text;
  v_huella text;
begin
  if new.evento <> 'EMISION' then
    return null;
  end if;

  -- 6d-4: en una base solo de producción, un negocio sin activar no genera registros VERI*FACTU.
  -- Su cadena empieza al activarlo; así no se acumulan registros que saldrían de golpe a la AEAT.
  if private.abc_verifactu_solo_produccion()
     and not private.abc_verifactu_en_produccion(new.empresa_id, new.entidad_fiscal_id) then
    return null;
  end if;

  begin
    -- Cadena lineal por obligado, también con emisiones simultáneas.
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('verifactu:' || new.empresa_id || ':' || new.entidad_fiscal_id::text, 0)
    );

    select * into v_doc from public.abc_c05_documentos_emitidos d
     where d.id = new.documento_id and d.empresa_id = new.empresa_id;
    if found then
      select * into v_venta from public.ventas_fiscales v
       where v.empresa_id = new.empresa_id and v.id::text = v_doc.documento_origen_id;
    end if;
    select * into v_entidad from public.entidades_fiscales e
     where e.id = new.entidad_fiscal_id and e.empresa_id = new.empresa_id;

    if v_doc.id is null or v_venta.id is null then
      v_motivo := 'VENTA_NO_ENCONTRADA';
    elsif coalesce(v_venta.currency_code, '') <> 'EUR' then
      v_motivo := 'MONEDA_NO_EUR';
    elsif v_entidad.id is null or coalesce(v_entidad.identificador_fiscal, '') !~ '^[A-Z0-9]{9}$' then
      v_motivo := 'SIN_NIF';
    end if;

    if v_motivo is null then
      select count(*),
             count(*) filter (where coalesce(l.snapshot->>'impuesto_pct', '') !~ '^[0-9]+(\.[0-9]+)?$'
                                 or (l.snapshot->>'impuesto_pct')::numeric <= 0)
        into v_num_lineas, v_sin_pct
        from public.venta_fiscal_lineas l
       where l.empresa_id = new.empresa_id and l.venta_fiscal_id = v_venta.id;
      if v_num_lineas = 0 then
        v_motivo := 'SIN_LINEAS';
      elsif v_sin_pct > 0 then
        v_motivo := 'TIPO_IVA_NO_SOPORTADO';
      end if;
    end if;

    if v_motivo is null then
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'claveRegimen', '01',
               'calificacionOperacion', 'S1',
               'tipoImpositivo', private.abc_verifactu_importe(g.pct),
               'baseImponible', private.abc_verifactu_importe(g.base),
               'cuotaRepercutida', private.abc_verifactu_importe(g.cuota)) order by g.pct),
             count(*), sum(g.base), sum(g.cuota)
        into v_desglose, v_tipos, v_base, v_cuota
        from (
          select (l.snapshot->>'impuesto_pct')::numeric as pct,
                 sum(round(l.base, 2)) as base,
                 sum(round(l.impuesto, 2)) as cuota
            from public.venta_fiscal_lineas l
           where l.empresa_id = new.empresa_id and l.venta_fiscal_id = v_venta.id
           group by 1
        ) g;
      v_num_serie := v_doc.codigo_serie || '-' || pg_catalog.lpad(v_doc.numero::text, 6, '0');
      if v_tipos > 12 then
        v_motivo := 'DESGLOSE_DEMASIADO_GRANDE';
      elsif abs((v_base + v_cuota) - round(v_venta.total, 2)) > 0.01 then
        v_motivo := 'TOTALES_INCOHERENTES';
      elsif length(v_num_serie) > 60 or v_num_serie !~ '^[ -~]+$' then
        v_motivo := 'SERIE_DEMASIADO_LARGA';
      end if;
    end if;

    if v_motivo is not null then
      insert into public.abc_verifactu_registros(
        registro_id, empresa_id, entidad_fiscal_id, local_id, documento_id, estado, motivo_bloqueo
      ) values (
        new.id, new.empresa_id, new.entidad_fiscal_id, new.local_id, new.documento_id, 'BLOQUEADO', v_motivo
      );
      return null;
    end if;

    select * into v_anterior from public.abc_verifactu_registros r
     where r.empresa_id = new.empresa_id and r.entidad_fiscal_id = new.entidad_fiscal_id
       and r.estado = 'ENCADENADO'
     order by r.secuencia desc
     limit 1;

    v_fecha_exp := pg_catalog.to_char(coalesce(v_doc.emitido_at, new.created_at) at time zone 'Europe/Madrid', 'DD-MM-YYYY');
    v_cuota_txt := private.abc_verifactu_importe(v_cuota);
    v_importe_txt := private.abc_verifactu_importe(v_venta.total);
    v_fecha_hora := private.abc_verifactu_fecha_hora_huso(new.created_at);
    v_cadena := private.abc_verifactu_cadena_alta(
      v_entidad.identificador_fiscal, v_num_serie, v_fecha_exp, 'F2',
      v_cuota_txt, v_importe_txt, v_anterior.huella, v_fecha_hora
    );
    v_huella := private.abc_verifactu_huella(v_cadena);

    insert into public.abc_verifactu_registros(
      registro_id, empresa_id, entidad_fiscal_id, local_id, documento_id, estado, secuencia,
      id_emisor, nombre_razon_emisor, num_serie_factura, fecha_expedicion, tipo_factura,
      cuota_total, importe_total, desglose, huella_anterior, anterior, fecha_hora_huso_gen, cadena, huella
    ) values (
      new.id, new.empresa_id, new.entidad_fiscal_id, new.local_id, new.documento_id, 'ENCADENADO',
      coalesce(v_anterior.secuencia, 0) + 1,
      v_entidad.identificador_fiscal, v_entidad.nombre_legal, v_num_serie, v_fecha_exp, 'F2',
      v_cuota_txt, v_importe_txt, v_desglose, v_anterior.huella,
      case when v_anterior.id is null then null else pg_catalog.jsonb_build_object(
        'idEmisorFactura', v_anterior.id_emisor,
        'numSerieFactura', v_anterior.num_serie_factura,
        'fechaExpedicionFactura', v_anterior.fecha_expedicion) end,
      v_fecha_hora, v_cadena, v_huella
    );
  exception when others then
    -- Un fallo inesperado no impide la venta en QA: queda registrado para revisarlo.
    insert into public.abc_verifactu_registros(
      registro_id, empresa_id, entidad_fiscal_id, local_id, documento_id, estado, motivo_bloqueo
    ) values (
      new.id, new.empresa_id, new.entidad_fiscal_id, new.local_id, new.documento_id, 'BLOQUEADO',
      'ERROR_INTERNO:' || SQLSTATE
    );
  end;
  return null;
end $$;

revoke all on function private.abc_verifactu_registrar_alta() from public, anon, authenticated;
