CREATE OR REPLACE FUNCTION private.abc_c04_bloqueos_cierre(p_empresa_id text, p_local_id text, p_session_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(x.motivo order by x.motivo),'[]'::jsonb)
    from (
      select 'PAGOS_PENDIENTES'::text motivo
        where exists (
          select 1 from public.pagos p
           where p.empresa_id=p_empresa_id
             and p.local_id=p_local_id
             and p.estado in ('PENDIENTE','AUTORIZADO','DESCONOCIDO')
        )
      union all
      select 'EFECTOS_PENDIENTES'::text
        where exists (
          select 1 from public.efectos_pendientes e
           where e.empresa_id=p_empresa_id
             and e.local_id=p_local_id
             and e.estado in ('PENDIENTE','EN_PROCESO','ERROR')
        )
    union all
      select 'VENTAS_SIN_DOCUMENTO'::text
        where exists (select 1 from private.abc_c07d_emision_config cfg
                 where cfg.empresa_id=p_empresa_id and cfg.local_id=p_local_id
                   and cfg.estado in ('VALIDADA','ACTIVA'))
          and exists (
          select 1
            from public.caja_sesiones s
            join public.checkouts c
              on c.empresa_id=s.empresa_id and c.local_id=s.local_id
            join public.checkout_ventas cv on cv.checkout_id=c.id
           where s.empresa_id=p_empresa_id
             and s.local_id=p_local_id
             and s.id=p_session_id
             and c.estado='COMPLETADO'
             and cv.importe_objetivo>0
             and c.completed_at>=s.abierta_at
             and (s.cerrada_at is null or c.completed_at<=s.cerrada_at)
             and not exists (
               select 1 from public.abc_c05_documentos_emitidos d
                where d.empresa_id=c.empresa_id
                  and d.local_id=c.local_id
                  and d.documento_origen_id=cv.venta_fiscal_id::text
                  and d.estado='EMITIDO'
             )
        )
    ) x;
$function$
