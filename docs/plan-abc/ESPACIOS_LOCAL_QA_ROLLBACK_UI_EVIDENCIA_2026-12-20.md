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
temporal.

Después de aplicar en QA-A2 la migración
`20261221110000_espacios_locales_eliminar_planta_segura.sql`, se verificó la
eliminación segura de una planta nueva que nunca había tenido espacios:

1. `crear_planta_local(...)` creó la planta temporal con `tuvo_espacios=false`.
2. `actualizar_planta_local(..., false)` la dejó inactiva.
3. `eliminar_planta_local(...)` devolvió `true` y eliminó únicamente esa fila.
4. La auditoría registró `Espacios · eliminar planta` con el motivo
   `planta_nunca_utilizada`.

También se probó el rechazo de seguridad dentro de una transacción: una planta
activa con un espacio asociado produjo `planta_activa_debe_desactivarse` y el
`ROLLBACK` dejó `temp_plants=0` y `temp_spaces=0`. Las plantas históricas
conservan `tuvo_espacios=true` por compatibilidad y no son eliminables por este
recorrido. La planta de prueba no se reutilizó ni se borraron datos históricos.

Como endurecimiento posterior se aplicó en QA-A2 la migración
`20261221120000_espacios_locales_eliminar_planta_auth_guard.sql`. Su contrato
rechaza explícitamente `auth.uid() is null` o un usuario no activo antes de
consultar la planta y valida el permiso con `is not true`. Queda incluida en el
paquete del PR. La prueba de sesión sin identidad devolvió
`espacios_no_autorizado`; la ACL quedó verificada como `anon=false`,
`authenticated=true` y `public=false`. No se aplicó a producción durante esta
fase.

Comprobación posterior:

| Ámbito | Plantas | Espacios | Saldos | Movimientos |
|---|---:|---:|---:|---:|
| QA-A1 | 0 | 0 | 0 | 0 |
| QA-A2 | 2 | 3 | 32 | 0 |

QA-A2 conserva únicamente sus filas de compatibilidad y las filas de ensayo
históricas ya existentes; las filas temporales se eliminaron o se revirtieron.
Producción no fue modificada y QA-A1 no fue modificada.

## Contrato de eliminación de plantas

El contrato ya queda implementado y documentado en el PR:

- solo se ofrece para plantas inactivas;
- se bloquea si tiene espacios actuales;
- se bloquea si la planta ha tenido espacios, saldos o historial
  (`tuvo_espacios`);
- exige `PM12_ESPACIOS_ELIMINAR` en el servidor;
- la operación se ejecuta mediante RPC controlada, no mediante `DELETE` directo
  desde el navegador;
- cada eliminación válida deja un registro de auditoría;
- la UI solo muestra “Eliminar” cuando la planta está inactiva y el permiso está
  disponible, y solicita confirmación.

## Auditoría responsive del preview

El preview se comprobó autenticado en las tres vistas indicadas en el plan:

- ordenador: `1440×900`;
- tablet: `1024×768`;
- móvil: `390×844`.

En móvil el lateral desaparece y el contenido ocupa el viewport. La medición
final registró `bodyScrollWidth=390` y `docScrollWidth=390`, sin desplazamiento
horizontal. No hubo errores ni advertencias en consola durante la revisión.

## Estado y límites

La estructura de eliminación está verificada en QA-A2, con datos temporales
limpios y sin tocar QA-A1 ni producción. Falta únicamente la promoción
controlada a producción, que requiere ejecutar antes el preflight de solo
lectura, aplicar la estructura sin activar locales y recibir la autorización
final específica para cualquier cambio productivo. Este documento no declara
que producción haya sido modificada.
