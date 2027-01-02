# F4-H1 · Venta rápida sin ruta a cocina · Paquete para producción

Hallazgo del ensayo de un día completo en QA-A2 (doc 49). Una venta rápida de productos que «requieren preparación»
pero no tienen estación de cocina fallaba con `producto_preparacion_sin_ruta`. Al cancelarla, además, Cocina recibía una
comanda de cancelación de líneas que nunca le llegaron. Detalle: `docs/auditoria-apariencia/50_ARREGLOS_ENSAYO_F4.md`.

**Estado: aplicada en QA el 02/01/2027 y probada en QA-A2 (doc 51). Aplicada en producción el 02/01/2027 (versión
`20270102105618`), con la previa y la posterior todo `true` (doc 52).**
Plan de publicación: `docs/auditoria-apariencia/52_PREPARAR_PUBLICACION_F4.md`.

## Qué hace

Cambia dos funciones internas, con una sola línea en cada sitio. No cambia ningún permiso por cargo.

1. `private.abc_a10_validar_rutas_envio`: dentro de la venta rápida ya no pide ruta a cocina. En las mesas sigue igual.
   Un producto sin clasificar sigue bloqueando en los dos casos.
2. `private.abc_a10_procesar_transiciones_linea` (disparador): cancelar una línea que nunca se envió (borrador o
   confirmada) ya no crea comanda. Cancelar una que ya estaba en cocina, sí, como siempre.

Si ya está puesta (marca «F4-H1»), no cambia nada. Si las funciones no tienen la forma esperada, falla sin dejar nada
a medias.

## Orden y huellas

| Paso | Archivo | md5 |
|---|---|---|
| 1. Comprobación previa (solo lectura) | `PREFLIGHT_F4H1_venta_rapida_sin_ruta_solo_lectura.sql` | `63ee2112c1f6c0435789ea9250439fb3` |
| 2. Migración | `supabase/migrations/20270102110000_f4_h1_venta_rapida_sin_ruta.sql` | `90e40a318373308521477a1ef458c9a2` |
| 3. Comprobación posterior (solo lectura) | `POSTFLIGHT_F4H1_venta_rapida_sin_ruta_solo_lectura.sql` | `45ed321f72ff92fdf2ba5096f6f97f23` |
| Deshacer (si hiciera falta) | `RF4H1_deshacer_f4_h1_venta_rapida_sin_ruta.sql` | `0087d4e441cb5310a512b803da053094` |

En la previa y en la posterior, todas las columnas lógicas deben salir a `true`.

| Función | Huella antes (producción y QA el 02/01/2027) | Huella después (QA tras aplicarla) |
|---|---|---|
| `abc_a10_validar_rutas_envio` | `430890be3347b6cd856ebcb2a16dd384` | `0b247d58bd57adce93812b902ee06107` |
| `abc_a10_procesar_transiciones_linea` | `40efc1affa19796cf7b3cea932ff7820` | `a4897739cccd3b67c15e2fe5a7c7bee4` |

El deshacer deja las dos funciones exactamente como antes (copias en `docs/rediseno/auditoria-tpv/f4-fix/vivas/`).
No toca datos.

## Pruebas

- `tests/rediseno/f4-h1-venta-rapida-sin-ruta-pglite-contract.mjs`: qué cambia y qué no, repetición, forma
  inesperada, permisos y deshacer.
- `tests/rediseno/pubf4-paquete-f4h1-contract.mjs`: huellas de este README, que la previa y la posterior solo leen, y
  que en PGlite la previa pasa antes, la posterior da las huellas de QA y el deshacer vuelve a la previa.
