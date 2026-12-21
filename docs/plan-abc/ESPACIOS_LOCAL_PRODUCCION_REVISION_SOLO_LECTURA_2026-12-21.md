# Espacios por local — revisión de producción (solo lectura) y estado de la promoción

Fecha: 2026-12-21  
Proyecto de producción: `flqercbgpgmmfaakrwkc`. Solo se hicieron consultas
`SELECT` sobre el catálogo y conteos. **No se ha aplicado nada en producción.**

## Qué hay hoy en producción

- No existe el modelo por espacios: 0 tablas `stock_espacio_*` y no existe
  `local_espacios`. Tampoco existen `trasladar_stock_espacio` ni
  `private.pm12_registrar_venta_espacial`.
- `pm12_conteo_cierres`: 0 filas. Hay 11 filas en `stock_ubicacion`, de un solo
  local.
- Preflight del paquete (`ESPACIOS_LOCAL_PRODUCCION_PREFLIGHT_2026-12-20.sql`):
  limpio. No hay migraciones del paquete aplicadas ni restos de QA.

## Funciones de producción que el paquete sustituiría

| Función | Producción frente al paquete | Conclusión |
| --- | --- | --- |
| Funciones compartidas de venta y caja que reemplaza el paquete | 9 de 10 coinciden con las últimas migraciones de `release`. | Sin diferencias inesperadas. |
| `public.revertir_venta_stock` | En producción tiene el refuerzo B3 (repetir una anulación exige la misma venta y su movimiento, y un `ingresoUnitario` no numérico no la hace fallar), y la versión espacial lo perdía. | Corregido con `20261221130000`. |
| `public.pm12_cerrar_conteo` | Producción tiene la versión heredada (md5 `b141d981…`), distinta de la base del paquete. Guarda `cerradoEn` como `timestamptz` dentro del documento, es decir, «…+00:00». | **El mismo fallo existe hoy en producción**: `private.pm12_confirmar_ajuste_stock` construye `pm12-ajuste-conteo:<id>:<cerradoEn>` y llama a `pm09_bloquear_operation_id_stock`, que valida con `pm08_validar_operation_id`, y esta rechaza el «+». Aplicar los ajustes de un conteo cerrado fallaría con `operation_id_invalido`. No se ha notado porque hay 0 cierres. El paquete lo sustituye por la versión espacial con la corrección `20261221150000`. |
| `private.pm12_registrar_venta_espacial`, `trasladar_stock_espacio` | No existen. | Las crea el paquete. Las versiones del paquete ya incluyen las correcciones `20261221140000` y `20261221160000`. |

## Requisitos nuevos para la ventana (de la prueba autenticada)

1. **Carga al activar cada local.** No hay RPC de activación. Hace falta un
   script por local que, con el local en `PREPARADO` y sin movimientos
   espaciales, copie `stock_ubicacion` a los saldos espaciales, dé de alta las
   cubetas `ALMACEN`/`VENTA` y termine con 0 descuadres. El modelo es el script
   QA 03.
2. **Catálogo completo.** Todo producto con stock en el local tiene que estar
   en el catálogo del local. Si no, el inventario ciego por espacio se bloquea.
   En producción el catálogo no está en una tabla `productos`, así que la
   comprobación tiene que leer la misma fuente que la pantalla.
3. **Escritores heredados.** Mientras no conozcan los espacios (traslados
   entre locales, mermas, recepciones, producción), un local en `ACTIVO` puede
   descuadrarse. Hay que limitar el uso o vigilar el diagnóstico del cierre
   cada día.
4. **Devoluciones.** Las devoluciones de ventas en `ACTIVO` se rechazan por
   diseño.

## Estado de la promoción (punto 4)

El paquete funciona en QA: S, C, O y P instalados, prueba autenticada en
`ACTIVO` superada tras las correcciones, y QA-A2 devuelto a `PREPARADO`.
**Aun así, no se puede aplicar ya en producción.** El propio
`ESPACIOS_LOCAL_PRODUCCION_PAQUETE_PROMOCION_2026-12-20.md` tiene una puerta
crítica abierta: la separación ejecutable. Las 23 migraciones están en
`supabase/migrations`. Varias dicen «QA primero» o «No aplicar hasta revisión»,
y QA las tiene registradas con otras versiones. Si se aplicaran tal cual o con
`db push`, se mezclarían historiales.

Paso siguiente propuesto (no toca producción):

1. Extraer las definiciones finales a un paquete productivo nuevo con cuatro
   tramos (S, C, O y P), cada uno con su verificación y su recuperación.
2. Ensayarlo completo en la copia local de producción (PGlite o Postgres
   local), incluido el rollback, y comprobar que el camino heredado no cambia
   mientras ningún local esté activo.
3. Preparar el script de carga por local con las comprobaciones de catálogo y
   de descuadre.

Solo después se pedirá autorización para aplicar en producción, tramo a tramo
(S → C → O → P) y sin activar ningún local. Activar un local requerirá una
autorización aparte.
