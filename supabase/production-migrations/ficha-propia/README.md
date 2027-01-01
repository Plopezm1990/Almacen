# Ficha propia para fichar (Q18) · Paquete para QA y producción

Un empleado con cuenta propia no podía fichar: el servidor buscaba su ficha en un sitio que está vacío desde PM-11.
Ahora la saca de `public.empleados`. Detalle: `docs/auditoria-apariencia/37_ARREGLO_Q18_FICHA_PROPIA.md`.

La migración **no copia la función**: lee la definición viva, comprueba que el punto de inserción
(`  return jsonb_build_object(`) aparece una sola vez y añade un bloque justo antes. Si la función no es la
esperada, se para sin cambiar nada (`Q18_SIN_COINCIDENCIA`). Es idempotente.

## Orden y huellas

| Paso | Archivo | md5 |
|---|---|---|
| 1. Comprobación previa (solo lectura) | `PREFLIGHT_Q18_ficha_propia_solo_lectura.sql` | `e01d86ad5f69422eae0e64263cfd61a5` |
| 2. Migración | `supabase/migrations/20270101120000_q18_ficha_propia_fichaje.sql` | `1dfe87d249495abda2f9a6e4c89f0d92` |
| 3. Comprobación posterior (solo lectura) | `POSTFLIGHT_Q18_ficha_propia_solo_lectura.sql` | `db323b82d6bd8a8615821efe2f53e1bc` |
| 4. Programa | `fuente.js` y `edge-auth-patch.js`, versión `q18-20270101` | — |

## Huella de la función

| Base | Antes | Después |
|---|---|---|
| Producción (sin AP-56) | `05661e8c3cec97e4d7245e45cd826471` | `0d8c257d35a0ba2572ec3c639d057215` |
| QA (con AP-56) | `223867a5ebf24cd9185d4f8914bcd430` | `471bab3ac156e5938566d390d27afab5` |

Las huellas «Después» las saca la prueba `tests/rediseno/q18-ficha-propia-pglite-contract.mjs`.

## Deshacer

| Archivo | md5 | Qué hace |
|---|---|---|
| `RQ18_deshacer_q18_ficha_propia.sql` | `82d23f81c7c45049690aa0c7eab4aecd` | Quita el bloque y deja la función con su texto exacto de antes. |

- Si el bloque no está, no hace nada.
- Si el bloque está cambiado, se para con `RQ18_BLOQUE_MODIFICADO`.
- El programa nuevo funciona igual con la función de antes: la ficha propia solo llega si el servidor la da.

## Antes de aplicar

Ejecutar la comprobación previa. Todo a `true`. Si `funcion_es_la_esperada` sale `false`, **no aplicar**:
alguien cambió la función después del 01/01/2027.

## Aplicar

Con `apply_migration` (nombre `q18_ficha_propia_fichaje`). No usar `db push` ni `migration repair`.

## Después de aplicar

Ejecutar la comprobación posterior: `q18_aplicada`, `security_definer`, `anon_sin_permiso` y
`authenticated_con_permiso` a `true`, y `huella` igual a la de la tabla.

## Estado

- Rama: hecho y probado en PGlite (58 comprobaciones en las dos versiones de la función).
- QA: aplicada el 01/01/2027. Previa y posterior bien; huella `471bab3ac156e5938566d390d27afab5`. Probada en QA-A2: la ficha propia llega y la entrada se ficha.
- Producción: sin aplicar. Necesita autorización. Comprobación previa en producción (solo lectura) bien el 01/01/2027; ensayo en la copia local de producción bien. Ver `docs/auditoria-apariencia/47_PREPARAR_PUBLICACION.md`.
