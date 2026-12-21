# Espacios por local — fase 2: compatibilidad aplicada en QA

Estado: cerrada en QA; no es autorización de producción.

## Cambio aplicado

Se aplicó en el proyecto QA `qjqorixtkilwsndqayyx` la migración lógica:

`20261221100000_espacios_locales_produccion_compatibilidad`

Supabase la registró con la versión interna `20261220180007`. La migración no
crea datos de negocio, no activa locales y no carga saldos. Corrige hacia
delante:

- el bloqueo del recorrido agregado cuando el local está `ACTIVO` o `PAUSADO`;
- el trigger documental para que valide solo operaciones con
  `modeloStock = ESPACIOS`;
- la eliminación de espacios, que ahora distingue stock, historial y uso;
- el diagnóstico de cierres, que compara por producto y cubeta mediante
  `FULL OUTER JOIN`.

## Evidencia de QA

Consulta posterior a la migración, en solo lectura:

| Ámbito | Plantas | Espacios | Saldos | Movimientos |
|---|---:|---:|---:|---:|
| QA-A1 | 0 | 0 | 0 | 0 |
| QA-A2 | 1 | 3 | 32 | 0 |

Estado de activación de QA-A2: `PREPARADO` (1 fila). No se activó ningún
local durante esta fase.

La comprobación de funciones confirmó:

- `public.abc_consultar_estado_stock_cierre` contiene el contrato V2;
- `public.pm12_confirmar_ajuste_stock` contiene la barrera para `PAUSADO`;
- `private.pm12_rechazar_aplicacion_conteo_cancelado` contiene el filtro
  espacial y conserva las validaciones documentales;
- la migración aparece registrada en el historial de Supabase QA.

## Pruebas estáticas

Pasaron:

- `node tests/cfg/f7-preflight-static-contract.mjs`;
- `node tests/espacios/estructura-contract.mjs`;
- `node tests/espacios/ventas-reversos-contract.mjs`;
- `node tests/espacios/cierres-diagnostico-contract.mjs`;
- `node tests/rediseno/orbita-espacios-ui-contract.mjs`;
- `node tests/rediseno/orbita-espacios-modelo-contract.mjs`;
- `node tests/rediseno/pm2-venta-rapida-efectivo-ui-runtime.mjs`;
- `node .github/scripts/validar-manifiesto-ci.mjs`;
- `python -I source-recovery/recuperar_candidato.py --check`.

## Límites

Esta fase no demuestra todavía la instalación completa, la regresión del
recorrido heredado, la concurrencia ni el rollback. Tampoco se ha aplicado
nada en producción. Esas comprobaciones permanecen obligatorias antes de
marcar el PR como listo para fusionar.
