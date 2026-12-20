# Espacios por local — rollback y recuperación

Este procedimiento es parte obligatoria del objetivo de promoción. No debe
ejecutarse automáticamente y no incluye `DROP TABLE`, borrado de movimientos ni
restauración destructiva de una copia antigua.

## Principios

1. La reversión se hace hacia delante cuando ya existen operaciones espaciales.
2. `PREPARADO` no deshace funciones, permisos ni triggers; solo describe el
   estado de activación del local.
3. `PAUSADO` detiene escrituras nuevas del modelo espacial, pero no borra ni
   invalida movimientos históricos.
4. Nunca se borran ventas, documentos, movimientos ni saldos para “volver
   atrás”. Toda discrepancia se conserva para conciliación.

## Captura obligatoria antes del despliegue

Guardar fuera del repositorio y con fecha/hora:

- salida del preflight productivo de
  `ESPACIOS_LOCAL_PRODUCCION_PREFLIGHT_2026-12-20.sql`;
- historial real de migraciones;
- `pg_get_functiondef` y ACL de todas las funciones que reemplazará el paquete;
- definición y estado de los triggers sobre `stock_operaciones`,
  `movimientos_stock`, `ventas_fiscales`, `pm12_conteo_cierres` y documentos;
- políticas RLS, propietarios y grants de las tablas espaciales;
- conteos y huellas de empresas, locales, stock, pedidos, ventas, caja y
  operaciones abiertas.

Si una captura falta, está vacía o cambia durante la ventana, se aborta antes
de aplicar DDL.

## Fallo antes de activar un local

Si solo se han instalado tablas, índices, RLS o funciones y ningún local está
en `ACTIVO`:

1. detener el despliegue;
2. restaurar hacia delante las definiciones anteriores de las funciones y
   triggers que hayan demostrado incompatibilidad;
3. revocar únicamente los grants nuevos que no formen parte del contrato
   anterior;
4. conservar las tablas espaciales sin uso si eliminarlas pudiera romper una
   clave o una auditoría;
5. comprobar que el recorrido heredado de venta, inventario, caja y cierre
   vuelve a pasar;
6. registrar la causa y el commit exacto.

No se deben eliminar las tablas nuevas como respuesta automática.

## Fallo después de activar un local

1. Pausar las escrituras nuevas del local afectado y no tocar otros locales.
2. Esperar o resolver operaciones en curso con sus `operation_id`.
3. Ejecutar el diagnóstico por producto y cubeta y comparar los dos modelos.
4. Mantener todos los movimientos espaciales y sus referencias heredadas.
5. Si la conciliación no es exacta, dejar el local en recuperación y corregir
   hacia delante; no cambiar directamente a `PREPARADO`.
6. Si la conciliación es exacta, restaurar la ruta heredada solo mediante una
   transición explícita y registrada, nunca editando saldos a mano.
7. Repetir ventas, reversos admitidos, inventario y cierre en QA antes de
   permitir una nueva activación.

## Prueba de rollback exigida en QA

La prueba se considera pasada solo si demuestra, en un local de ensayo aislado:

- fallo antes de activar sin pérdida de esquema ni cambios en QA-A1;
- fallo después de una operación espacial sin pérdida de movimientos;
- conciliación exacta antes y después;
- rechazo de escrituras nuevas en `PAUSADO`;
- conservación de cancelación/reverso de una operación ya existente;
- recuperación del recorrido heredado en un local sin activación;
- repetición idempotente y ausencia de doble movimiento.

El resultado debe guardarse con los identificadores de operación, huellas de
conteos y estado final. Hasta entonces, el PR no puede declararse listo para
producción.
