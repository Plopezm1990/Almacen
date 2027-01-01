# 39 · Arreglo Q22 · Un arqueo por sesión de caja y día

Fecha: 01/01/2027. Estado: hecho y probado en la rama `claude/determined-noether-ezmebw`. La migración está
**aplicada y probada en QA** con dos turnos ([42 Prueba en QA](42_PRUEBA_QA_Q19_Q22_Q29.md)). Falta publicarlo, y
eso necesita permiso.

No se tocó QA ni producción. En las dos bases solo se leyó: la definición de la función, los índices y recuentos.

Fallo visto al probar las fases 1 a 5 en QA-A2 ([36 Prueba en QA](36_PRUEBA_QA_FASES_1_A_5.md)): en un segundo
turno del mismo día, «Guardar arqueo» no guarda.

## Qué pasaba

Desde C03 el arqueo se calcula con las operaciones de **una sesión de caja**. Pero quedaban tres reglas antiguas
(PM08) que solo dejaban un arqueo activo por día y local:

1. En la base, el índice único `pm08_un_arqueo_activo_dia_local` (empresa, local, fecha).
2. En el servidor, `abc_registrar_arqueo_caja` rechazaba con `arqueo_ya_existe` si ya había un arqueo activo
   ese día en el local, aunque fuera de otra sesión.
3. En el programa, `addArqueo` hacía la misma comprobación antes de llamar al servidor. Y `registrarMovimientoCaja`
   bloqueaba las entradas y salidas de caja de todo el día en cuanto había un arqueo activo, así que el segundo
   turno tampoco podía registrar movimientos.

El resto del programa ya trabajaba por sesión: los borradores del arqueo (`claveArqueoPM08(fecha, sesión)`) y la
pantalla, que solo marca «ya arqueado» la sesión que tiene arqueo.

## Regla nueva

**Un arqueo activo por sesión de caja y día.**

- Otra sesión del mismo día (otro turno) puede guardar su arqueo y registrar movimientos.
- La misma sesión no puede tener dos arqueos activos el mismo día. Para volver a contar hay que anular el anterior.
- Una sesión que sigue abierta al día siguiente puede hacer el arqueo de ese día, como hasta ahora.
- Los arqueos antiguos sin sesión (modo local) siguen siendo uno por día y local.

¿Por qué «sesión y día» y no solo «sesión»? La comprobación previa en QA encontró 2 sesiones de QA-A1 que
duraron varios días, con un arqueo activo en cada día (2 y 3 arqueos). Con «uno por sesión» la migración se
pararía en QA y habría que anular arqueos de QA-A1. Con «uno por sesión y día» encajan los datos que hay y no
hace falta tocar nada. En producción hay 0 arqueos.

## Arreglo en el servidor

Migración `20270101140000_q22_arqueo_por_sesion.sql`:

- En `abc_registrar_arqueo_caja` cambia solo `and a.fecha=p_operating_day` por
  `and a.fecha=p_operating_day and a.session_id=p_session_id`. No copia la función: lee la definición viva.
- Índice único `q22_un_arqueo_activo_sesion` (empresa, local, sesión, fecha) para los arqueos con sesión.
- Índice único `q22_un_arqueo_activo_dia_sin_sesion` (empresa, local, fecha) para los arqueos sin sesión.
- Borra `pm08_un_arqueo_activo_dia_local`.
- Se para sin cambiar nada si la función no es la esperada, si está a medias o si hay duplicados. Se puede
  aplicar dos veces sin efecto y tiene su deshacer.

La función antigua `registrar_arqueo_caja` (PM08) no se toca: el programa ya no la usa.

Paquete con previa, posterior, deshacer y huellas: `supabase/production-migrations/arqueo-por-sesion/`.

## Arreglo en el programa

En `fuente.js` y su espejo:

- Pieza nueva `arqueoActivoQueBloqueaQ22(lista, local, fecha, sesión)`, en el nivel del módulo: con sesión,
  solo bloquea un arqueo activo de esa misma sesión y día. Sin sesión (modo local), solo los arqueos sin sesión
  de ese día.
- `addArqueo` la usa con la sesión del contexto de caja.
- `registrarMovimientoCaja` la usa dos veces: al principio sin sesión (modo local) y, ya con el contexto del
  servidor, con la sesión de caja abierta.
- Mensaje nuevo, también para `arqueo_ya_existe` del servidor: «Esta sesión de caja ya tiene un arqueo activo
  hoy. Anúlalo antes de guardar otro.».
- Versión `q22-20270101`.

## Pruebas

`tests/rediseno/q22-arqueo-por-sesion-pglite-contract.mjs`: 50 comprobaciones en PGlite, con la función viva
(mismo md5 que en QA y producción) y la tabla de PM08:

- antes de la migración reproduce el fallo: el segundo turno recibe `arqueo_ya_existe`;
- después, el segundo turno guarda (esperado 80 + 10) y el arqueo del primero sigue activo;
- la misma sesión no puede guardar dos arqueos el mismo día, pero sí el del día siguiente;
- repetir la operación no duplica; tras anular se puede volver a contar;
- los índices impiden dos activos por sesión y día aunque se escriba a mano; los arqueos sin sesión siguen
  siendo uno por día;
- permisos, `SECURITY DEFINER`, `search_path` vacío y el resto de la función sin cambios (deshaciendo el cambio
  sale la definición viva exacta);
- se puede aplicar dos veces; el deshacer se para si hay dos arqueos activos el mismo día, y tras anular deja la
  función exacta de antes; la previa y la posterior son solo lectura.

`tests/rediseno/q22-arqueo-por-sesion-programa-contract.mjs`: 38 comprobaciones. Ejecuta la pieza real de
`fuente.js` y del espejo y mira que `addArqueo`, `registrarMovimientoCaja` y el mensaje la usen. Con el código de
antes fallan 16.

La batería encontró un fallo en el primer intento: la pieza estaba dentro de `crearLogicaCaja` y
`registrarMovimientoCaja`, que vive fuera, no la veía (en el navegador habría dado «is not defined» al registrar
un movimiento). Se subió al nivel del módulo, y la prueba lo comprueba. `tests/pm08/frontend-contract.mjs` se puso
al día: sigue comprobando que los movimientos se bloquean con un arqueo activo, ahora a través de la pieza común.

## Comprobación previa (solo lectura, 01/01/2027)

Todo `true` en QA y en producción: la función es la esperada, el índice por día está, Q22 no está aplicada y no
hay dos arqueos activos en la misma sesión y día.

## Qué falta

1. Aplicar la migración en QA (necesita permiso).
2. Probar en QA-A2 dos turnos el mismo día: arqueo del primero, abrir el segundo, movimiento de caja y arqueo del
   segundo.
3. Publicar en producción con el resto (necesita permiso).
