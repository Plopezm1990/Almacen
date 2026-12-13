# Sellado de las 8 ventas fiscales abiertas de producción · 13/12/2026

**Autorización.** El propietario lo autorizó el 13/12/2026 («Sellar las 8 ventas»), después de ver el diagnóstico de abajo.

## Diagnóstico (solo lectura, antes del cambio)

- Producción tenía **8 ventas fiscales, todas ABIERTA**. Eran las únicas ventas del entorno.
  - 2,00 € cada una, 16,00 € en total.
  - Fechas: 29 y 30/10/2026.
  - Empresa `empresa-034b3c08b4f4ae9b`, local `local-6d0e54564e774506`.
- Cada venta estaba completa:
  - cuenta **CERRADA**;
  - checkout **COMPLETADO**;
  - pago en **EFECTIVO CONFIRMADO**;
  - lo aplicado (`pago_aplicaciones.sale_amount`, confirmado) era igual al total.
- No había reembolsos ni documento QR. La sesión de caja `e905653f…` está CERRADA_FINAL desde el 01/12.
- **Causa:** se cobraron antes de que `abc_cerrar_cuenta_pagada` sellara la venta fiscal (hallazgo P-02). Hoy la función de producción ya sella, porque contiene `locked_at=now()`. Estas 8 quedaron atrás.
- **No se cancelan:** están cobradas y su efectivo ya cuadró en un cierre de caja definitivo.

## Cambio aplicado

Un solo bloque `DO`, en una sola transacción, mediante `execute_sql`. No es una migración.

1. **Comprobaciones previas.** Abortaba si no se cumplía todo esto en los 8 identificadores exactos:
   - ABIERTA y sin `locked_at`;
   - la empresa y el local de arriba;
   - cuenta CERRADA y checkout COMPLETADO;
   - sin reembolsos;
   - lo aplicado y confirmado igual al total.
2. **Sellado.** `estado='CERRADA'`, `locked_at=now()`, `version=version+1`. Es lo mismo que hace hoy `abc_cerrar_cuenta_pagada`.
3. **Comprobaciones posteriores.** Abortaba si no se actualizaban exactamente 8 filas o si quedaba alguna venta ABIERTA.

## Resultado (13/12/2026, 12:14 UTC)

- Ventas: 8 CERRADA, versión 2, `locked_at` 2026-12-13 12:14:02 UTC, total 16,00 €.
- Sin cambios en:
  - pagos (8 EFECTIVO CONFIRMADO);
  - checkouts (8 COMPLETADO);
  - aplicaciones de pago (8);
  - sesión de caja (CERRADA_FINAL, versión 4).
- Efecto visible: las 8 ventas aparecen ahora en el historial de ventas, que solo muestra las cerradas.
- `locked_at` es la hora del sellado, no la del cobro. La hora del cobro sigue en el checkout y en el pago.
