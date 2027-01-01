# D-05 · La señal de un encargo en efectivo entra en el arqueo

Fecha: 20/12/2026. Decisión del propietario: aceptar la recomendación («primero la señal y su reverso en el arqueo; la
devolución parcial, después»). Estado: **aplicado en QA y ensayado; en la rama y en el PR #271; migración aplicada en producción el 21/12; pantalla publicada el mismo día (PR 272).**

## El problema

La señal de un encargo se guardaba solo en `pagos_encargo`. El arqueo suma únicamente los movimientos de
`caja_operaciones` de la sesión de caja. Resultado: si un cliente dejaba 10 € de señal en efectivo, el dinero estaba
en el cajón pero el arqueo no lo esperaba, y al cerrar salía un sobrante. Con la devolución pasaba lo contrario.

## Qué cambia

| Pieza | Cambio |
|---|---|
| Migración `20261220140000_d05_pago_encargo_en_caja.sql` | Dos funciones nuevas, `abc_cobrar_pago_encargo_caja` y `abc_revertir_pago_encargo_caja`, que envuelven a `registrar_pago_encargo` y `revertir_pago_encargo` **sin cambiarlas**. En efectivo exigen una caja **abierta** vinculada al terminal y, en la misma transacción, apuntan el pago y su movimiento de caja: ENTRADA `COBRO_ENCARGO` al cobrar y REEMBOLSO en efectivo `DEVOLUCION_ENCARGO` al devolver. O se guardan las dos cosas o ninguna. Con tarjeta o transferencia todo sigue como antes |
| Pantalla de encargos (`fuente.js` y su espejo) | El cobro y la devolución de la señal (también «Cancelar» y «Devolver» encargo, que usan la misma devolución) llaman a las funciones nuevas y envían el terminal de caja de este navegador, el mismo que usa el TPV |
| Mensajes nuevos | Cobro en efectivo sin caja abierta: «Para cobrar en efectivo abre la caja en este terminal, o cobra con tarjeta o transferencia. No se ha registrado ningún importe.» Devolución de un cobro en efectivo sin caja abierta: «Ese cobro fue en efectivo: para devolverlo abre la caja en este terminal. No se ha devuelto nada.» |

Detalles:

- El resto de un encargo cobrado en efectivo («Resto de encargo») también entra en caja.
- Una señal en efectivo cobrada antes de este cambio, al devolverla, sale de la caja de hoy: es el dinero que de verdad sale del cajón.
- Repetir la misma petición no duplica nada; si la caja ya se cerró, la repetición devuelve el resultado anterior.
- Permisos: cobrar en efectivo exige el permiso de cobro (`ABC_COBRO_INICIAR`). Devolver sigue siendo solo de Propietario y Encargado, como antes.

**Cambio de comportamiento a tener en cuenta:** ya no se puede cobrar una señal en efectivo sin la caja abierta en
ese aparato. Es lo que hace que cuadre el arqueo.

## Pruebas

| Prueba | Resultado |
|---|---|
| `tests/rediseno/d05-pago-encargo-caja-pglite-contract.mjs`: usa las funciones de producción copiadas y comprobadas por md5 (iguales en QA y producción) | **44/44**: cobro, repetición, sin caja, sin terminal, cierre provisional, saldo superado, tarjeta, permisos, devolución, doble devolución, señal antigua, local ajeno, caja ya cerrada, permisos de las funciones y doble aplicación |
| Pruebas de encargos ya existentes, actualizadas a los nombres nuevos: `pm14/p02` (con un caso nuevo de efectivo sin caja), `pm14/p07`, `h05`, `h04-h18` | Pasan |
| `cfg/f7-preflight` (migración registrada con su contrato) y validador del manifiesto de CI (469 / 452) | Pasan |
| **Ensayo en QA-A2** con la cuenta de pruebas, todo en una transacción deshecha al final: abrir caja con 20 €, encargo de 30 €, señal de 10 € en efectivo, repetición, cobro desde otro terminal sin caja y devolución | Arqueo esperado **20 → 30 → 30 → 20**; el otro terminal, rechazado (`sesion_caja_no_abierta`). Después: 0 restos, 0 sesiones abiertas y QA-A1 intacto (`2693…/98`) |

Producción: **migración aplicada el 21/12** con autorización (versión `20261221212229`; cuerpos idénticos a QA; `EXECUTE` solo para `authenticated`). Pantalla publicada el 21/12 con el PR 272 (`release` `3ccb1023`).
La devolución parcial de la señal es la segunda parte de D-05. Está hecha en la rama el 01/01/2027 como Q29 ([41 Arreglos Q24 a Q30](../auditoria-apariencia/41_ARREGLOS_Q24_A_Q30.md)): programa y migración con su deshacer, probada en PGlite. La migración está **sin aplicar** en QA y en producción.
