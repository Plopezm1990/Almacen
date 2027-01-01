# 38 · Arreglo Q19, Q20 y Q21 · Fichar de principio a fin

Fecha: 01/01/2027. Estado: hecho y probado en la rama `claude/determined-noether-ezmebw`. Q19 está **aplicada y
probada en QA** ([42 Prueba en QA](42_PRUEBA_QA_Q19_Q22_Q29.md)). Falta publicarlo, y eso necesita permiso.

No se tocó QA ni producción. En las dos bases solo se leyó: la definición de las funciones de fichar, la regla
de día operativo y recuentos.

Fallos: Q19, Q20 y Q21 ([37 Arreglo Q18](37_ARREGLO_Q18_FICHA_PROPIA.md)), salidos al probar Q18 en QA-A2.

## Q19 · La hora del fichaje sale en UTC

**Qué pasaba.** `pm13_fichar` guarda la fecha con `current_date` y la hora con
`to_char(clock_timestamp(),'HH24:MI')`. El servidor va en UTC: a las 12:18 de Madrid guardaba «11:18». Entre
las 00:00 y las 01:00 (invierno) o las 02:00 (verano) de Madrid también guardaba el día anterior.
`pm13_fichaje_manual` y `pm13_corregir_fichaje` miran «la fecha no puede ser futura» con `current_date`: en esa
misma franja rechazaban el día de hoy.

Las tres funciones son idénticas en QA y en producción. En producción hay 0 fichajes, así que no hay datos que
corregir.

**Arreglo (servidor).** Migración `20270101130000_q19_fichaje_hora_local.sql`:

- `private.pm13_fichaje_zona(local)`: la zona del día operativo vigente del local, la misma regla que usa el
  corte del día (`pm13_corte_dia_operativo`). Si no hay regla vigente o la zona no existe, Europe/Madrid. En
  producción hay 1 regla y es Europe/Madrid.
- `private.pm13_fichaje_hoy(local)`: el día de hoy en esa zona.
- En las tres funciones solo se cambian esas expresiones. El momento exacto (`timestamp`) se sigue guardando
  igual, con su zona.
- Las dos funciones nuevas no las puede llamar nadie desde fuera.
- No copia las funciones: lee la definición viva y comprueba cada cambio antes de hacer ninguno. Si algo no es lo
  esperado, se para sin cambiar nada. Se puede aplicar dos veces sin efecto y tiene su deshacer.

Paquete con previa, posterior, deshacer y huellas: `supabase/production-migrations/fichaje-hora-local/`.

**Prueba.** `tests/rediseno/q19-fichaje-hora-local-pglite-contract.mjs`, 44 comprobaciones en PGlite con las
funciones vivas (mismo md5 que en QA y producción):

- antes de la migración reproduce el fallo (hora de UTC, no de Madrid);
- después, la hora y la fecha son las de Madrid; las reglas vencidas o futuras no cuentan;
- con una regla de zona lejana (UTC+14 y UTC−11) la fecha cambia de día respecto a UTC, lo que prueba que ya no
  sale de `current_date`; una zona que no existe usa Madrid;
- manual y corrección aceptan el día de hoy del local y rechazan mañana;
- mismos permisos, `SECURITY DEFINER`, idempotente, deshacer exacto y parada si la función no es la esperada.

## Q20 · El empleado no ve sus propios fichajes

**Qué pasaba.** En el programa, la lista «fichajes» de quien no es Propietario solo llegaba con el permiso
«Consultar fichajes» del cargo. En QA-A2 ningún cargo lo tiene, así que la lista llegaba vacía: al recargar
desaparecía la entrada y no se podía fichar la salida. El servidor ya dejaba leer los fichajes propios; el
bloqueo estaba solo en el programa.

**Arreglo (programa).** En `fuente.js` y `edge-auth-patch.js`:

- todos los cargos reciben siempre sus propios fichajes, con o sin ese permiso;
- el Encargado con permiso sigue recibiendo los del local, como antes;
- los demás cargos nunca reciben los de otras personas.

El espejo `source-recovery/fuente-recuperado.js` no tiene esta capa de datos.

## Q21 · Código en crudo

**Qué pasaba.** Si se pulsaba «Fichar entrada» con una entrada abierta, la pantalla enseñaba «FICHAJE_YA_ABIERTO».

**Arreglo (programa).** `fichar()` pasa el código por `mensajeFichajePM13` (en `fuente.js` y en el espejo):

| Código | Mensaje |
|---|---|
| `FICHAJE_YA_ABIERTO` | Ya tienes una entrada abierta. Ficha la salida. |
| `FICHAJE_SIN_ENTRADA_ABIERTA` | No tienes una entrada abierta. Ficha primero la entrada. |
| `FICHAJE_SECUENCIA_INVALIDA` | Ese fichaje no encaja con los de ese día. Revisa la entrada y la salida. |
| `fichaje_actor_no_autorizado` | No puedes fichar por otra persona. |
| `fichaje_empleado_no_activo_o_fuera_de_local` | Esta ficha no está activa en este local. |
| `fichaje_sesion_no_autorizada` | Tu sesión ha caducado. Vuelve a entrar para fichar. |
| `fichaje_local_concreto_requerido` | Elige un local concreto para fichar. |
| Fallo de red (conexión, tiempo agotado) | No hay conexión con el servidor. Comprueba la red e inténtalo de nuevo. |
| Cualquier otro | No se pudo registrar el fichaje. Inténtalo de nuevo. |

Sirve también cuando el Encargado ficha por otra persona, porque usa la misma función.

**Prueba de Q20 y Q21.** `tests/rediseno/q20-q21-fichajes-propios-programa-contract.mjs`, 57 comprobaciones.
Ejecuta el código real de los tres ficheros: cada cargo con y sin permiso, y cada código, conocido o no.

Tres pruebas antiguas vigilaban el comportamiento de antes y se pusieron al día con la regla nueva, sin quitar
comprobaciones: `tests/pm13/p03-fichajes-contract.mjs` (ahora espera la frase clara en vez del código o del texto
de red), `tests/pm13/p22-read-permission-contract.mjs` (sin permiso llegan los fichajes propios, no una lista
vacía) y `tests/rediseno/ap56-cargo-cocina-pantalla-contract.mjs` (acepta la versión `q19`).

## Versión del programa

`fuente.js` y `edge-auth-patch.js` pasan a `?v=q19-20270101` en `index.html`.

## Qué falta

1. **Aplicar Q19 en QA** con la comprobación previa y la posterior (paquete `fichaje-hora-local`).
2. **Probar en QA-A2** con la cuenta de pruebas como Cajero/a, sin cargo con «Consultar fichajes»: fichar la
   entrada, ver la hora de Madrid, recargar y seguir viendo la entrada, fichar la salida y ver el mensaje claro al
   repetir. La entrada de prueba que quedó abierta el 01/01/2027 hará salir primero «Ficha la salida».
3. **Publicar** con el resto de las fases 1 a 5: Q18 y Q19 en producción y el programa. Necesita autorización.
