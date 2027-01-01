# Fecha y hora del fichaje en la zona del local (Q19) · Paquete para QA y producción

El servidor guardaba la fecha y la hora del fichaje con su reloj, que va en UTC. A las 12:18 de Madrid se guardaba
«11:18», y cerca de medianoche también salía mal el día. Los fichajes manuales y las correcciones rechazaban el día
de hoy entre las 00:00 y las 01:00/02:00 de Madrid. Detalle: `docs/auditoria-apariencia/38_ARREGLO_Q19_Q20_Q21_FICHAR.md`.

Ahora la fecha y la hora salen en la zona del día operativo del local (la misma regla que usa el corte del día).
Si el local no tiene regla vigente, o la zona no existe, se usa Europe/Madrid.

La migración **no copia las funciones**: lee la definición viva de `pm13_fichar`, `pm13_fichaje_manual` y
`pm13_corregir_fichaje`, comprueba que cada expresión que cambia aparece una sola vez y solo entonces las cambia.
Si alguna no es la esperada, se para sin cambiar nada (`Q19_SIN_COINCIDENCIA`). Es idempotente.

## Orden y huellas

| Paso | Archivo | md5 |
|---|---|---|
| 1. Comprobación previa (solo lectura) | `PREFLIGHT_Q19_fichaje_hora_local_solo_lectura.sql` | `2acb62c8ac5680cfaff562f56963da76` |
| 2. Migración | `supabase/migrations/20270101130000_q19_fichaje_hora_local.sql` | `50a320370ee7614a44b5469a7531b314` |
| 3. Comprobación posterior (solo lectura) | `POSTFLIGHT_Q19_fichaje_hora_local_solo_lectura.sql` | `47564b22d8edf480342729696cc402d5` |

No necesita programa nuevo: el programa ya usa la fecha y la hora que devuelve el servidor. Va junto a Q20 y Q21
(programa, versión `q19-20270101`), que no dependen de esta migración.

## Huellas de las funciones

Son iguales en QA y en producción (leídas el 01/01/2027).

| Función | Antes | Después |
|---|---|---|
| `pm13_fichar` | `35657e0fdd3ea76c8b26ed46054704d9` | `1b0f0124e6ac89adc4b56e96a4a83064` |
| `pm13_fichaje_manual` | `f8282f62a319bc775632793283fa1438` | `d45b2ac77012d16887180afc56025dec` |
| `pm13_corregir_fichaje` | `e9d4ab21ef91cbe325d49e0048283a01` | `9527ecfb52b5c64310bcb19f007ce854` |

Las huellas «Después» las saca la prueba `tests/rediseno/q19-fichaje-hora-local-pglite-contract.mjs`.

Funciones nuevas: `private.pm13_fichaje_zona(text)` y `private.pm13_fichaje_hoy(text)`. Nadie las puede llamar
desde fuera (ni `anon` ni `authenticated`); solo las usan las funciones del servidor.

## Deshacer

| Archivo | md5 | Qué hace |
|---|---|---|
| `RQ19_deshacer_q19_fichaje_hora_local.sql` | `713313bed6f882c2458ed79f6152969e` | Devuelve las tres funciones a su texto exacto de antes y borra las dos nuevas. |

- Si Q19 no está aplicada, no hace nada.
- Los fichajes ya guardados no se tocan: conservan la fecha y la hora con las que se guardaron.

## Fichajes guardados antes

Los fichajes guardados antes de Q19 tienen la hora en UTC. En producción hay 0 fichajes (recuento del 01/01/2027),
así que no hay nada que corregir. En QA solo hay fichajes de prueba.

## Antes de aplicar

Ejecutar la comprobación previa. Todo a `true`. Si alguna `…_es_la_esperada` sale `false`, **no aplicar**:
alguien cambió esa función después del 01/01/2027.

## Aplicar

Con `apply_migration` (nombre `q19_fichaje_hora_local`). No usar `db push` ni `migration repair`.

## Después de aplicar

Ejecutar la comprobación posterior: todas las columnas lógicas a `true` y las tres huellas iguales a las de la tabla.

## Estado

- Rama: hecho y probado en PGlite (44 comprobaciones).
- QA: aplicada el 01/01/2027. Previa y posterior bien; probada en QA-A2 (documento 42).
- Producción: sin aplicar. Necesita autorización. Comprobación previa en producción (solo lectura) bien el 01/01/2027; ensayo en la copia local de producción bien. Ver `docs/auditoria-apariencia/47_PREPARAR_PUBLICACION.md`.
