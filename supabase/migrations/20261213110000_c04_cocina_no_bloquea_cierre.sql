-- F1-06 (resto) y F2-03 de la auditoría del TPV, 13/12/2026: los avisos de cocina ya no bloquean el cierre de caja.
--
-- Problema: `private.abc_c04_bloqueos_cierre` (la usan el ensayo C12, el cierre provisional y el definitivo) bloqueaba el cierre si había
-- CUALQUIER efecto pendiente del local. Los pedidos de mesa dejan avisos de cocina (`KITCHEN_COMANDA`, `_CANCELACION`, `_CAMBIO`,
-- `_REIMPRESION`) que hoy no procesa nadie, así que el primer pedido de mesa dejaba todas las cajas del local sin poder cerrarse del todo
-- (visto en QA-A2: sesión e47042fe con el efectivo cuadrado y ensayo C12 BLOQUEADO).
--
-- Decisión del propietario (13/12/2026, «Acepto las tres», opción 1): el cierre solo se bloquea por lo que afecta al dinero. Los avisos de
-- cocina dejan de contar. Los efectos de cobro y de reembolso con proveedor (`PROVIDER_*`) y cualquier tipo nuevo que no sea de cocina
-- SIGUEN bloqueando, como hasta ahora, en todo el local (criterio prudente).
--
-- Cambio: una sola condición nueva en el bloque EFECTOS_PENDIENTES: `and left(e.tipo, 8) <> 'KITCHEN_'`. Nada más cambia.
-- Se parchea la definición VIVA (idéntica en QA y producción, md5 8993f0aab5313a971d4078ac119047b0, guardada en
-- docs/rediseno/auditoria-tpv/ensayo-c04-cocina/). Idempotente: si ya está aplicada (md5 6204d9d44006fed2dee5bb189a1e0814) no hace nada; si encuentra
-- otra cosa, falla sin tocar nada. Conserva propietario, SECURITY DEFINER, search_path y permisos (CREATE OR REPLACE).
--
-- Contrato: tests/rediseno/c04-cocina-no-bloquea-cierre-pglite-contract.mjs

do $mig$
declare
  v_def text := pg_get_functiondef('private.abc_c04_bloqueos_cierre(text,text,uuid)'::regprocedure);
  v_marca text := E'             and e.estado in (\'PENDIENTE\',\'EN_PROCESO\',\'ERROR\')\n        )';
  v_nuevo text := E'             and e.estado in (\'PENDIENTE\',\'EN_PROCESO\',\'ERROR\')\n             and left(e.tipo, 8) <> \'KITCHEN_\'\n        )';
begin
  if md5(v_def) = '6204d9d44006fed2dee5bb189a1e0814' then
    raise notice 'c04 cocina: ya aplicada';
    return;
  end if;
  if md5(v_def) <> '8993f0aab5313a971d4078ac119047b0' then
    raise exception 'c04 cocina: definicion inesperada (md5 %); no se toca', md5(v_def);
  end if;
  if (length(v_def) - length(replace(v_def, v_marca, ''))) / length(v_marca) <> 1 then
    raise exception 'c04 cocina: la marca no aparece exactamente una vez';
  end if;
  execute replace(v_def, v_marca, v_nuevo);
  if md5(pg_get_functiondef('private.abc_c04_bloqueos_cierre(text,text,uuid)'::regprocedure)) <> '6204d9d44006fed2dee5bb189a1e0814' then
    raise exception 'c04 cocina: la definicion resultante no es la esperada';
  end if;
end
$mig$;
