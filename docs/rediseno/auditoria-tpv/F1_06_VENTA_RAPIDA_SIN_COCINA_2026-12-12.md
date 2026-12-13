# F1-06 · La venta rápida ya no manda a cocina (aplicado en QA; producción pendiente)

12/12/2026 · Rama `claude/determined-noether-ezmebw`, borrador del PR #246.

## En pocas palabras

En la Fase 1 se vio que **cada venta rápida dejaba un aviso de cocina pendiente** (`KITCHEN_COMANDA` en `efectos_pendientes`). Nada recoge esos avisos y, mientras haya uno, **la caja no se puede cerrar del todo** ([cierre de la Fase 1](CIERRE_FASE_1_TPV_2026-12-12.md), §4).

Con este cambio, **la venta rápida se cobra y se sirve sin crear comanda ni aviso**. El envío normal de una mesa sigue igual que antes.

**Aplicado en QA el 12/12/2026** con tu autorización, como migración `f1_06_venta_rapida_sin_cocina`. El disparador quedó con la misma huella que en el contrato (`40efc1af…`). **Producción, sin aplicar.**

## Qué cambia

| Pieza | Antes | Ahora |
|---|---|---|
| App (`fuente.js`) | La venta rápida confirmaba las líneas, **enviaba el pedido** y luego llamaba a `abc_completar_venta_rapida` | Confirma las líneas y llama directamente a `abc_completar_venta_rapida`. Si el servidor aún no tiene la migración (devuelve líneas sin enviar), envía como antes y vuelve a completar |
| Servidor: `abc_completar_venta_rapida` | Solo pasaba a SERVIDA líneas ya enviadas | Si las líneas están confirmadas y sin enviar, **las envía ella misma** (con `abc_enviar_pedido` y todas sus comprobaciones) dentro de la venta rápida, y luego las sirve |
| Servidor: el disparador de comandas (`abc_a10_procesar_transiciones_linea`) | Creaba comanda y aviso en cada envío | **Dentro de una venta rápida no crea nada**. Fuera de ella, igual que antes |

Migración: `supabase/migrations/20261212120000_f1_06_venta_rapida_sin_cocina.sql`. Parchea las funciones **tal como están vivas** (QA y producción tienen textos distintos), es idempotente y falla en voz alta si no encuentra lo que espera.

Contrato: `tests/rediseno/f1-06-venta-rapida-sin-cocina-pglite-contract.mjs` (30 comprobaciones, sobre las definiciones vivas de producción y de QA, guardadas en `ensayo-f5/prod-antes/` y `ensayo-f5/qa-antes/` con su huella md5).

## Orden de despliegue

Da igual cuál vaya primero:

- **Web antes que migración:** la app ve que el servidor no envía por su cuenta y lo hace como siempre. Funciona, pero sigue dejando aviso de cocina hasta que llegue la migración.
- **Migración antes que web:** la app antigua envía antes de completar, así que también sigue dejando aviso. Nada se rompe.

El arreglo completo necesita **las dos cosas**.

La migración tiene que ir **después** de cualquier migración que reescriba enteras estas funciones (a10, a10c, H-37). Si una de ellas se aplica más tarde, hay que volver a aplicar esta.

## Lo que este cambio NO resuelve

1. **Las mesas siguen dejando avisos de cocina.** Mientras no haya un trabajador de cocina que los recoja, una sesión que haya enviado un pedido de mesa **sigue sin poder cerrarse del todo**. El cierre cuenta los avisos de **todo el local**, no solo los de la sesión. Opciones, si quieres seguir: filtrar el cierre por sesión, o poner en marcha el trabajador de cocina.
2. **Los avisos que ya existen no se tocan.** Son 5 en QA-A2, de esta fase, y 17 en QA-A1, de noviembre. La sesión `e47042fe…` de QA-A2 sigue en cierre provisional. Limpiarlos es una corrección de datos aparte. QA-A1 debe quedar intacta.
3. **Producto que «requiere preparación» sin ruta a cocina.** Donde está a10c (QA), la venta rápida de un producto así sigue fallando, igual que hoy. Si falla, la app cancela el pedido y conserva el carrito (H-20).

## Comprobaciones hechas

- Contrato PGlite F1-06: 30/30.
- Paridad `fuente.js` ↔ `source-recovery/fuente-recuperado.js`: `SOURCE_RECOVERY_CHECK=PASS`.
- Contratos de la app que miran este código (A02.1, A02 ticket, A05.2, A06.2, CFG6E): pasan.
- Manifiesto de CI (440 / 423 / 21 PGlite), puerta final (21) y preflight F7: actualizados.
