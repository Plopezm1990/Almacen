# 37 · Arreglo Q18 · Fichar con cuenta propia

Fecha: 01/01/2027. Estado: hecho en la rama `claude/determined-noether-ezmebw`, **aplicado y probado en QA**.
La ficha propia ya llega y la entrada se ficha. La prueba destapó tres fallos más de fichar (Q19, Q20 y Q21), que
no son de este arreglo y siguen abiertos. Falta publicarlo. Cada paso necesita permiso.

En producción solo se leyó: la definición de las funciones y recuentos.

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

## En QA (01/01/2027, con autorización)

### Aplicación

| Paso | Resultado |
|---|---|
| Comprobación previa | Todo `true`. Huella de partida `223867a5…` (la de QA con el cargo «Cocina») |
| Migración `q18_ficha_propia_fichaje` | Aplicada con `apply_migration` |
| Comprobación posterior | `q18_aplicada`, `security_definer`, `anon_sin_permiso` y `authenticated_con_permiso` a `true`. Huella `471bab3a…`, la misma que sacó la prueba PGlite |

### Prueba en QA-A2

La cuenta de pruebas se puso un momento como Cajero/a de QA-A2, unida a la ficha de prueba
`qaf1cajero20261212` (dada de baja, se activó para la prueba). El programa era el de la rama, construido igual que
para publicar. Ninguna petición fue a producción y no hubo errores en la página.

| Qué se hizo | Qué salió |
|---|---|
| Abrir Registro horario | **Sale la ficha propia** con «Sin fichar hoy» y el botón «Fichar entrada». Antes salía «No encontramos tu ficha de empleado» |
| Pulsar «Fichar entrada» | **Se guarda.** El servidor responde `ok` y la pantalla dice «Entraste a las 11:18», «Entrada registrada» y el botón pasa a «Fichar salida» |
| Recargar la página | La entrada **no aparece**: vuelve «Sin fichar hoy» y «Fichar entrada» (Q20) |
| Pulsar «Fichar entrada» otra vez | El servidor la rechaza bien (`FICHAJE_YA_ABIERTO`) y no guarda nada. La pantalla enseña ese código tal cual (Q21) |
| Fichar la salida | No se puede desde la cuenta del empleado por Q20. No se forzó |

### Fallos nuevos que salieron

**Q19 · La hora del fichaje sale en UTC.** Eran las 12:18 en Madrid y se guardó «11:18». `pm13_fichar` calcula la
fecha y la hora con el reloj del servidor, que va en UTC (`current_date` y `to_char(clock_timestamp(),'HH24:MI')`).
Cerca de medianoche también saldría mal la fecha. Producción tiene el mismo código (leído, sin tocar); allí aún no
hay fichajes. Arreglo: calcular fecha y hora en la zona del local (Europe/Madrid por defecto), con prueba PGlite.

**Q20 · El empleado no ve sus propios fichajes.** El programa solo le da la lista si su cargo tiene «Consultar
fichajes» a nivel de local. En QA-A2 ningún cargo lo tiene, y el servidor responde `cargo_no_asignado`. Al recargar,
la entrada desaparece de la pantalla y no puede fichar la salida. Ver los fichajes propios no debería pedir ese
permiso, igual que ver la ficha propia (Q18). Arreglo: que el servidor dé los fichajes propios del día con el
contexto, y que el programa los use sin ese permiso. Con prueba PGlite y de programa.

**Q21 · Código en crudo.** «FICHAJE_YA_ABIERTO» y «FICHAJE_SIN_ENTRADA_ABIERTA» salen tal cual. Deben decir, por
ejemplo, «Ya tienes una entrada abierta. Ficha la salida.» y «No tienes una entrada abierta.»

### Cómo quedó QA

- La cuenta de pruebas volvió a Propietario con todos los locales y se desactivó: acceso cerrado hasta 2100,
  contraseña cambiada por una al azar, perfil y permiso de empresa inactivos y sesiones borradas. La contraseña se
  borró del equipo de trabajo.
- La ficha de prueba volvió a baja.
- Queda en QA-A2 **una entrada de prueba sin salida** de esa ficha (fichajes: 10 → 11).
- Todo lo demás igual que antes: existencias de QA-A1 y QA-A2, movimientos (1.588 y 124), registros (899 y 7),
  pagos (98 con la misma huella y 68), albaranes (11), lotes (4), datos de la empresa (`3d6dca3d…`) y apariencia
  (revisión 42).

## Qué falta

1. **Arreglar Q19, Q20 y Q21**: hecho en la rama ([38 Arreglo Q19, Q20 y Q21](38_ARREGLO_Q19_Q20_Q21_FICHAR.md)).
   Falta aplicar Q19 en QA y probar en QA-A2 la entrada y la salida.
2. **Publicar** con el resto de las fases 1 a 5: aplicar esta migración en producción (paquete
   `supabase/production-migrations/ficha-propia/`) y el programa. Necesita autorización.

En producción hay 1 cuenta de empleado que lo notará (solo recuento).
