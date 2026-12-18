# Resultado de aplicación QA — espacios por local

Fecha: 17/12/2026  
Proyecto: `qjqorixtkilwsndqayyx` (L&A Suite QA)  
Ámbito autorizado: `QA-EMP-A / QA-A2`  
Producción: no se ejecutó ninguna escritura ni migración.

## Secuencia ejecutada

1. Comprobación previa de proyecto y datos: el proyecto estaba `ACTIVE_HEALTHY`; `QA-A1` y `QA-A2` estaban activos; las tablas nuevas no existían.
2. Aplicación de `20261217065626_espacios_locales_estructura.sql` mediante la migración registrada en QA como `20261217160001`.
3. Comprobación posterior de estructura: existen `local_plantas`, `local_espacios`, `stock_espacio_saldo` y `stock_estado_espacio`; las tres políticas de lectura y las RPC previstas están presentes.
4. Carga de compatibilidad mediante `supabase/qa-only/espacios-locales/01_cargar_compatibilidad_qa_a2.sql`.
5. Preflight de igualdad mediante `ESPACIOS_LOCAL_QA_PREFLIGHT_IGUALDAD_2026-12-17.sql`, en transacción de solo lectura y con `rollback`.

## Resultado QA-A2

- Espacios heredados creados: 2.
  - `Almacén general` (`ALMACEN`).
  - `Piso de venta` (`VENTA`).
- Saldos copiados sin sobrescritura: 32.
- Filas heredadas comparadas: 32 cubetas.
- Diferencias: 0.
- Resultado del preflight: `ok=true`.
- La carga no cambia todavía qué fuente consume las ventas: `stock_ubicacion` sigue siendo la fuente autoritativa de esta fase.

## Protección de QA-A1

Antes de la carga, las tablas nuevas estaban a cero en QA-A1 y QA-A2. Después:

- QA-A1: 0 plantas, 0 espacios y 0 saldos nuevos.
- QA-A2: 0 plantas, 2 espacios y 32 saldos.
- Los totales heredados de QA-A1 permanecieron en 69 productos con stock de almacén (2.047.396 unidades) y 19 productos con stock de piso (598 unidades).

## Correcciones de ejecución

La primera ejecución fue detenida por dos comprobaciones del propio material de despliegue:

- El nombre vivo de QA-A2 es `Local recuperado`, no `QA Local A2`; la protección quedó correctamente basada en los IDs explícitos de empresa y local, que no dependen de un nombre editable.
- El preflight tenía una consulta de detalle fuera del alcance del CTE y comparaba inicialmente todo el proyecto. Se corrigió para repetir el CTE en la consulta de detalle y limitar ambas consultas a `QA-EMP-A / QA-A2`.

Ambas correcciones fueron verificadas por `tests/espacios/estructura-contract.mjs` y `git diff --check`.

## Pendiente

Este resultado no autoriza producción ni activa el consumo de stock por espacio. Falta integrar y probar, en una fase posterior, entradas, ventas, traspasos, cocina, devoluciones, mermas, cierres y permisos de cargos personalizados.
