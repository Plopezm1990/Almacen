# Espacios por local — evidencia autenticada y limpieza QA-A2

Fecha: 2026-12-20  
Preview: `deploy-preview-260--chic-entremet-9107cf.netlify.app`  
Proyecto: `qjqorixtkilwsndqayyx`  
Local ensayado: `QA-EMP-A / QA-A2` (`Local recuperado`)  
Cuenta: `pm07.smoke@qa.invalid`

## Recorrido visible autenticado

Ruta utilizada: `Gestión → Organización → Locales de la empresa → Espacios`.

Sobre una planta y un espacio temporales, sin saldos, movimientos ni productos
asociados, se verificó en la interfaz:

1. Crear planta: mensaje `Planta guardada.`
2. Editar planta: mensaje `Planta actualizada.`
3. Desactivar planta: mensaje `Planta desactivada.`
4. Reactivar planta: mensaje `Planta reactivada.`
5. Crear espacio vinculado a la planta: mensaje `Espacio guardado.`
6. Editar espacio y ubicación: mensaje `Espacio actualizado.`
7. Desactivar espacio: mensaje `Espacio desactivado.`
8. Reactivar espacio: mensaje `Espacio reactivado.`

La pantalla mostró el nombre elegido, el uso `Almacén`, la planta asignada y la
ubicación detallada. No se generó stock ni movimiento espacial durante este
recorrido.

## Eliminación y limpieza

La RPC `public.eliminar_espacio_local(text)` se ejecutó primero dentro de una
transacción con la identidad autenticada de QA-A2 y `ROLLBACK`; devolvió `true`
para un espacio con saldo 0, 0 movimientos y 0 productos asociados. La misma
RPC se ejecutó después con `COMMIT` para retirar únicamente ese espacio
temporal. La planta temporal se dejó desactivada mediante
`public.actualizar_planta_local`, porque el contrato actual ofrece
desactivación/reactivación de plantas, pero no una RPC de eliminación de
plantas.

Comprobación posterior:

| Ámbito | Plantas | Espacios | Saldos | Movimientos |
|---|---:|---:|---:|---:|
| QA-A1 | 0 | 0 | 0 | 0 |
| QA-A2 | 2 | 3 | 32 | 0 |

QA-A2 conserva únicamente sus filas de compatibilidad y las filas de ensayo
históricas ya existentes; la nueva fila de espacio se eliminó y la nueva planta
quedó inactiva. Producción no fue consultada para escrituras ni QA-A1 fue
modificada.

## Limitación detectada

La UI no ofrece “Eliminar planta” y el servidor tampoco expone
`eliminar_planta_local`. Antes de declarar completo el punto de eliminación de
plantas hay que decidir e implementar el contrato seguro: bloquear si conserva
espacios, saldos o historial; permitir solo una planta vacía; exigir el permiso
`PM12_ESPACIOS_ELIMINAR`; y registrar la auditoría. Este punto queda pendiente
de la revisión técnica del PR y no se oculta como si estuviera probado.
