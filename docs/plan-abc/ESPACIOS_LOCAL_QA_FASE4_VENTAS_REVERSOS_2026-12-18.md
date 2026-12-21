# Espacios por local — Fase 4: ventas y reversos

Estado: cerrado en QA; pruebas autenticadas, limpieza, CI y revisión del PR completados. Producción fuera de alcance.

## Objetivo

Conectar el ledger espacial con las dos RPC base de consumo (`registrar_venta_stock` y `registrar_venta_stock_carrito`) y con sus reversos, sin duplicar la venta económica ni cambiar el comportamiento de los locales que aún están en `PREPARADO`.

## Qué se ha implementado

- Nueva migración `20261218210000_espacios_locales_ventas_reversos.sql`.
- En un local `PREPARADO` las RPC siguen usando únicamente `stock_ubicacion` y `movimientos_stock`.
- En un local `ACTIVO`, el servidor resuelve las cubetas compatibles `VENTA` y `ALMACEN`, comprueba la asociación del producto con los espacios, bloquea el producto y distribuye el consumo de forma determinista: primero `VENTA` y después `ALMACEN`.
- Cada consumo espacial conserva la misma `operation_id` global y referencia el `movimiento_stock_id` heredado.
- Un fallo de configuración, saldo o concurrencia hace fallar toda la transacción; no se deja solo una parte del consumo.
- Los reversos recuperan las cantidades en los espacios que realmente originaron la venta, no en la configuración actual del producto.
- La activación `PAUSADO` bloquea nuevas ventas espaciales y no cae silenciosamente a la ruta heredada.
- La distribución espacial se compara con `stock_ubicacion` bajo el mismo bloqueo; una discrepancia exige reconciliación y aborta la operación.
- Los carritos usan identificadores espaciales por producto y cubeta, evitando colisiones cuando varias líneas consumen del mismo espacio.
- El reverso interno ABC también coordina el ledger espacial.
- Las devoluciones parciales de ventas espaciales se bloquean antes de insertar efectos, porque aún no existe una asignación de reposición por espacio.
- El orden de bloqueo de producto y `stock_ubicacion` se alinea con los traspasos para reducir interbloqueos.
- Se conserva la protección contra doble operación, conflicto de `operation_id`, doble reverso y venta con devoluciones.
- Carrito y venta unitaria quedan cubiertos. Las rutas de TPV y venta rápida que consumen mediante las funciones de pedido pasan por su propio contrato ABC y no deben recibir un segundo descuento.

## Límites deliberados de esta fase

- No se ha activado ningún local de QA.
- No se han creado movimientos espaciales en QA.
- Las reservas de mesa siguen siendo agregadas hasta el consumo; aún no existe reserva por espacio.
- Las devoluciones parciales siguen requiriendo un bloque propio: ahora se rechazan explícitamente con `devolucion_venta_espacial_no_soportada` y no se repone silenciosamente en `piso`.
- La compatibilidad automática solo cubre las cubetas `VENTA` y `ALMACEN`. Preparación, cocina y producción necesitan una política explícita antes de proyectarse en las columnas heredadas.
- No se ha aplicado ninguna migración a producción.

## Pruebas necesarias para cerrar la fase

1. Base aislada: venta unitaria con consumo solo de `VENTA`, solo de `ALMACEN` y reparto entre ambas.
2. Base aislada: carrito con varias líneas, línea repetida, stock insuficiente en la última línea y rollback completo.
3. Base aislada: reintento idéntico, conflicto de datos y respuesta perdida.
4. Base aislada: reverso unitario y de carrito, doble reverso, venta heredada y venta espacial.
5. QA-A2, con activación expresa: una venta de prueba controlada y su reverso; verificar que el movimiento heredado y el espacial tienen la misma operación lógica.
6. Concurrencia real: dos ventas sobre las últimas unidades y venta frente a traslado o inventario.
7. Seguridad: otro local, otro cargo, llamada directa y estado `PAUSADO`.
8. Repetir todos los contratos CI y registrar la evidencia en la matriz.

La revisión Astra del primer corte encontró y se corrigió antes de activar QA: colisión de claves de carrito, falta de conciliación entre modelos, fallback incorrecto en `PAUSADO`, reverso ABC incompleto, payload de reverso unitario, orden de bloqueos y detalle durable incompleto. La revisión no sustituye las pruebas autenticadas.

## Cierre posterior de QA

La prueba autenticada de QA-A2, la cancelación/reversión controlada, el cierre
de sesión y la limpieza se documentan en `ESPACIOS_LOCAL_QA_FASE5_INVENTARIOS_CIERRES_2026-12-18.md`.
La comprobación final deja QA-A2 en `PREPARADO`, QA-A1 sin filas nuevas y
producción sin cambios. El CI del PR #260 terminó con 35/35 comprobaciones sin
fallos.

## Criterio de aceptación

La fase solo se considera cerrada cuando las pruebas anteriores tienen evidencia, QA-A1 permanece intacta, QA-A2 se deja en el estado original autorizado y el CI está en verde. La producción no forma parte de esta fase.
