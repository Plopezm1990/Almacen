# 37 · Arreglo Q18 · Fichar con cuenta propia

Fecha: 01/01/2027. Estado: hecho y probado en la rama `claude/determined-noether-ezmebw`. Falta aplicarlo en QA,
probarlo allí y publicarlo. Cada paso necesita permiso.

No se tocó QA ni producción. En las dos bases solo se leyó: la definición de la función y recuentos.

Fallo: Q18 ([36 Prueba en QA-A2](36_PRUEBA_QA_FASES_1_A_5.md)).

## Qué pasaba

Un empleado que entra con su propia cuenta abre Registro horario y ve «No encontramos tu ficha de empleado».
No le sale el botón de fichar.

Había dos causas:

1. **Servidor.** La función que da el contexto del empleado (`obtener_contexto_operativo`) buscaba la ficha en el
   sitio antiguo (`almacen_kv`, clave «empleados»). Desde PM-11 las fichas están en su tabla (`public.empleados`).
   El sitio antiguo está vacío en QA y en producción (0 filas). Así que la ficha no llegaba nunca.
2. **Programa.** Aunque llegara, el programa solo daba la lista de empleados a quien puede ver Personal. Un Cajero/a
   o un cargo Cocina no suele poder. Sin lista, la pantalla no encontraba la ficha propia.

Fichar en un equipo compartido, con el nombre y el código del empleado, sí funcionaba. Es otro camino.

## Qué cambia

### Servidor

Se añade un bloque al final de la función, justo antes de devolver el resultado:

- La ficha propia sale de `public.empleados`. Solo lleva **id, nombre, puesto, cargo, activo y local**. Nunca DNI,
  sueldo, contrato ni documentos, que también están en esa tabla.
- Si la ficha está de baja o es de otro local, el contexto llega sin ficha.
- Si no hay fila en `public.empleados`, se deja lo de antes (sitio antiguo). Así no se rompe nada que aún lo use.
- El Encargado recibe también la lista de fichas activas de su local, con los mismos seis campos.

No cambia quién puede llamar a la función, ni su dueño, ni sus permisos.

La migración no copia la función: lee la que hay, comprueba que el punto donde va el bloque aparece una sola vez y
lo añade. Vale para la versión de producción y para la de QA (que ya tiene el cargo «Cocina»). Si la función no es
la esperada, se para sin cambiar nada.

### Programa

Sin permiso de Personal, la lista de empleados trae **solo la ficha propia** que da el servidor. Nunca las de otras
personas. Con permiso de Personal, todo sigue igual. Sin ficha propia, la lista sigue vacía, como antes.

Guardar la lista de empleados sigue prohibido para quien no es Propietario.

El cambio está en `fuente.js` y en `edge-auth-patch.js` (las dos capas que leen los datos). El espejo
`source-recovery/fuente-recuperado.js` no tiene esa capa, así que no cambia. Los dos ficheros pasan a la versión
`q18-20270101` en `index.html`.

## Pruebas

| Prueba | Qué comprueba | Resultado |
|---|---|---|
| `tests/rediseno/q18-ficha-propia-pglite-contract.mjs` | La función real de producción y la de QA. Antes: Cajero/a sin ficha (reproduce Q18). Después: Cajero/a, Cocina, Churrero/a y Camarero/a reciben su ficha; solo los seis campos; ficha de baja u otro local, sin ficha; Encargado con la lista del local sin bajas ni otro local; sin fila, lo de antes; mismos permisos; aplicar dos veces no cambia nada; deshacer deja el texto exacto; función distinta, se para; previa y posterior a `true` | 58 de 58 |
| `tests/rediseno/q18-ficha-propia-programa-contract.mjs` | Ejecuta el bloque real de `fuente.js` y de `edge-auth-patch.js`: sin permiso, solo la ficha propia; nunca otras; sin ficha, vacía; con permiso, como antes; guardar sigue prohibido | 17 de 17 |
| `tests/pm13/p22-read-permission-contract.mjs` | La regla antigua de permisos sigue en pie | Pasa |
| Batería entera | Todas las pruebas de la rama | 572 de 572 |

Las dos pruebas nuevas se vieron fallar antes del arreglo.

## Qué falta

1. **Aplicar en QA** la migración `20270101120000_q18_ficha_propia_fichaje.sql`, con la comprobación previa y la
   posterior. Paquete: `supabase/production-migrations/ficha-propia/`.
2. **Probar en QA-A2** con una cuenta de empleado de pruebas: entrar, ver la ficha propia, fichar entrada y salida.
3. **Publicar** con el resto de las fases 1 a 5.

En producción hay 1 cuenta de empleado que lo notará (solo recuento).
