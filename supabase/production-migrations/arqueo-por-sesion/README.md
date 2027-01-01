# Un arqueo por sesión de caja y día (Q22) · Paquete para QA y producción

En un segundo turno del mismo día, «Guardar arqueo» no guardaba. Desde C03 el arqueo se calcula con las
operaciones de una sesión de caja, pero quedaban dos reglas de PM08 que solo dejaban un arqueo activo por día y
local: el índice único `pm08_un_arqueo_activo_dia_local` y una comprobación en `abc_registrar_arqueo_caja`.
Detalle: `docs/auditoria-apariencia/39_ARREGLO_Q22_ARQUEO_POR_SESION.md`.

Ahora la regla es **un arqueo activo por sesión de caja y día**:

- Otra sesión del mismo día (otro turno) puede guardar su arqueo.
- La misma sesión no puede guardar dos arqueos el mismo día: primero hay que anular el anterior.
- Una sesión que sigue abierta al día siguiente puede hacer el arqueo de ese día, como hasta ahora. En QA-A1 hay
  sesiones así, con un arqueo activo en cada día.
- Los arqueos antiguos sin sesión (PM08) siguen siendo uno por día y local.

La migración **no copia la función**: lee la definición viva de `abc_registrar_arqueo_caja` y cambia solo
`and a.fecha=p_operating_day` por `and a.fecha=p_operating_day and a.session_id=p_session_id`. Después:

- crea el índice único `q22_un_arqueo_activo_sesion` (empresa, local, sesión, fecha), solo para los arqueos con sesión;
- crea el índice único `q22_un_arqueo_activo_dia_sin_sesion` (empresa, local, fecha), solo para los arqueos sin sesión;
- borra `pm08_un_arqueo_activo_dia_local`.

Se para sin cambiar nada en estos casos:

| Aviso | Cuándo |
|---|---|
| `Q22_SIN_COINCIDENCIA` | La función no es la esperada. |
| `Q22_ESTADO_MIXTO` | Q22 está a medias. |
| `Q22_DUPLICADOS` | Hay dos arqueos activos en la misma sesión y el mismo día. |

Si ya está aplicada, no hace nada. No toca datos ni permisos.

## Orden y huellas

| Paso | Archivo | md5 |
|---|---|---|
| 1. Comprobación previa (solo lectura) | `PREFLIGHT_Q22_arqueo_por_sesion_solo_lectura.sql` | `7ca02822203d0845e27b40099b8bc14e` |
| 2. Migración | `supabase/migrations/20270101140000_q22_arqueo_por_sesion.sql` | `809c4e77393e4e7c2895f557b462a7a5` |
| 3. Comprobación posterior (solo lectura) | `POSTFLIGHT_Q22_arqueo_por_sesion_solo_lectura.sql` | `03edd576090497bf015b1e2689748217` |

Va con el programa de la versión `q22-20270101`. Ese programa deja guardar el arqueo y registrar entradas y salidas
de caja en el segundo turno. También funciona sin la migración: solo que entonces el servidor sigue rechazando el
segundo arqueo del día, y el programa muestra el mensaje nuevo.

## Huella de la función

`abc_registrar_arqueo_caja` es igual en QA y en producción (leída el 01/01/2027).

| Antes | Después |
|---|---|
| `c066ae69ec3fd49ce9037841c5af65b9` | `d9a3f63f2aee075fc9f2a704837d927e` |

La huella «Después» la saca la prueba `tests/rediseno/q22-arqueo-por-sesion-pglite-contract.mjs`.

## Deshacer

| Archivo | md5 | Qué hace |
|---|---|---|
| `RQ22_deshacer_q22_arqueo_por_sesion.sql` | `822f9b671ad90ac444315d7b2b9ee00d` | Devuelve la función a su texto exacto de antes, vuelve a crear el índice por día y borra los dos índices de Q22. |

- Si Q22 no está aplicada, no hace nada.
- Si hay más de un arqueo activo en el mismo día y local (por ejemplo, dos turnos), se para con
  `Q22_DESHACER_DUPLICADOS`: antes hay que anular los sobrantes desde el programa.
- Si está a medias, se para con `Q22_DESHACER_ESTADO_MIXTO`.

## Antes de aplicar

Ejecutar la comprobación previa. Todo tiene que salir `true`:

- Si `funcion_es_la_esperada` sale `false`, **no aplicar**: alguien cambió la función después del 01/01/2027.
- Si `sin_duplicados_por_sesion_y_dia` sale `false`, **no aplicar** y revisar esos arqueos.

Resultado del 01/01/2027 (solo lectura): todo `true` en QA y en producción. En producción hay 0 arqueos.

## Aplicar

Con `apply_migration` (nombre `q22_arqueo_por_sesion`). No usar `db push` ni `migration repair`.

## Después de aplicar

Ejecutar la comprobación posterior. Todas las columnas lógicas tienen que salir `true`, y `huella_funcion` tiene
que ser igual a la de la tabla.

## Estado

- Rama: hecho y probado en PGlite (50 comprobaciones) y en el programa (38 comprobaciones).
- QA: aplicada el 01/01/2027. Previa y posterior bien; probada en QA-A2 con dos turnos el mismo día (documento 42).
- Producción: sin aplicar. Necesita autorización. Comprobación previa en producción (solo lectura) bien el 01/01/2027; ensayo en la copia local de producción bien. Ver `docs/auditoria-apariencia/47_PREPARAR_PUBLICACION.md`.
