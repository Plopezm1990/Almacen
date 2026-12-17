# Espacios por local — fase 2: núcleo transaccional de stock

Fecha: 17/12/2026  
Rama: `codex/espacios-locales-qa-20261217-v2`  
Base: PR #260 sobre `release`

## Alcance de esta fase

Esta fase prepara el motor de stock por espacio sin activar todavía las ventas, las entradas, la cocina ni los inventarios existentes. La fuente heredada `stock_ubicacion` continúa siendo la autoridad de esas rutas hasta que cada escritor haya sido adaptado y probado.

La decisión técnica es conservar una única identidad de operación en `stock_operaciones` y añadir el desglose por espacio como proyección coordinada:

```
RPC actual o nueva
  -> stock_operaciones        identidad e idempotencia global
  -> movimientos_stock         compatibilidad con el sistema actual
  -> stock_espacio_movimientos detalle exacto por espacio
  -> stock_espacio_saldo       saldo operativo por espacio
```

No se permite que el navegador escriba directamente en ninguna de esas tablas.

## Estructuras añadidas

- `stock_producto_espacios`: espacios válidos para cada producto/local, prioridad y espacio principal.
- `stock_espacio_activacion`: estado explícito `PREPARADO`, `ACTIVO` o `PAUSADO`; impide activar accidentalmente el motor en un local no preparado.
- `stock_espacio_movimientos`: detalle inmutable por espacio, con delta, operación, línea, actor y referencia de reversión.
- `stock_espacio_operacion_detalle`: solicitud normalizada, asignación confirmada y resultado asociado a la misma operación existente.
- `es_principal` en `stock_espacio_saldo`, con índice único por producto/local.
- `stock_estado_espacio` incluye ahora el indicador de espacio principal.

Migración: `supabase/migrations/20261217230000_espacios_locales_stock_nucleo.sql`.

## RPC preparadas

- `configurar_espacio_producto`: asigna un producto a uno o varios espacios y permite fijar uno como principal.
- `registrar_movimiento_stock_espacio`: prepara entradas, salidas, ajustes, ventas y reversos por espacio con el mismo `operation_id` global.
- `trasladar_stock_espacio`: prepara traspasos con salida y entrada detalladas en una sola transacción.
- `revertir_operacion_stock_espacio`: compensa cada tramo original sin recalcular la distribución.

Las operaciones mutantes exigen sesión, ámbito empresa/local, permisos de stock compatibles y, salvo la configuración administrativa, estado `ACTIVO` del local en el núcleo. El local se mantiene en `PREPARADO` hasta que estén adaptados todos sus escritores.

## Garantías incorporadas

- No hay una segunda identidad de operación: los movimientos detallados referencian `stock_operaciones`.
- Los reintentos con la misma solicitud devuelven el resultado existente; reutilizar el identificador con otra solicitud produce conflicto.
- Los traspasos bloquean por ámbito/producto con un orden estable y actualizan origen, destino y ledger en la misma transacción.
- Los saldos no pueden quedar negativos.
- Las reversiones se enlazan a cada movimiento por espacio y no permiten compensar dos veces el mismo tramo.
- Las claves foráneas compuestas impiden mezclar empresa, local y espacio.
- RLS permite lectura únicamente en locales autorizados y se revocan escrituras directas.

## No queda activado todavía

- Las RPC heredadas de entradas, ventas, devoluciones, cocina, producción, mermas e inventarios no se han sustituido.
- No se ha añadido todavía el resumen compatible `stock_ubicacion` dentro del motor nuevo.
- No se ha ejecutado una activación de `QA-A2`.
- No se ha hecho ninguna escritura en producción.

## Evidencia de preparación en QA

La migración se aplicó únicamente en el proyecto QA `qjqorixtkilwsndqayyx`.
Supabase la registró como `20261217215226 / espacios_locales_stock_nucleo`.

- `QA-A1`: 0 espacios, 0 saldos, 0 asignaciones de producto y 0 filas de activación.
- `QA-A2`: 2 espacios, 32 saldos y 32 asignaciones de producto, sin cambiar las cantidades existentes.
- `QA-A2`: 16 asignaciones principales para los 16 productos preparados y 16 saldos marcados como principales.
- `QA-A2`: 0 movimientos detallados y estado `PREPARADO`; ninguna RPC operativa puede consumir stock por espacio todavía.
- Las migraciones anteriores de estructura y endurecimiento administrativo siguen presentes en QA:
  `20261217160001` y `20261217212326`.

La preparación se ejecutó con `supabase/qa-only/espacios-locales/02_preparar_nucleo_qa_a2.sql`.
El script está limitado por identificadores exactos a `QA-EMP-A`/`QA-A2`; no contiene una ruta de producción.

## Pruebas necesarias para cerrar esta fase

1. Aplicar la migración solo en QA y comprobar que QA-A1 permanece intacta.
2. Confirmar las tablas, RLS, ACL, firmas y referencias a `stock_operaciones`.
3. Preparar el mapeo explícito de los 32 saldos de QA-A2 sin sobrescribir cantidades.
4. Probar con conexiones PostgreSQL independientes idempotencia, conflicto, última unidad, entradas concurrentes, traspaso, reversión y rollback.
5. Mantener `QA-A2` en `PREPARADO` hasta que el inventario de escritores esté completo.
6. Documentar la apertura y el preflight antes de cambiar a `ACTIVO`.

La comprobación de preparación mantiene el preflight heredado en 32 cubetas
esperadas, 32 cubetas heredadas y 0 diferencias, con 16 filas de producto en
`stock_ubicacion`. El script de preparación solo añade asignaciones y marcas
de principal, no modifica los saldos. La revalidación resumida de las tablas
nuevas confirma los conteos anteriores y que `QA-A1` permanece vacía.

El contrato estático de esta fase se mantiene en `tests/espacios/estructura-contract.mjs`. Su aprobación no sustituye las pruebas PostgreSQL de concurrencia ni la integración funcional posterior.
