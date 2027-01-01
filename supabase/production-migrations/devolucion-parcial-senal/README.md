# Devolver solo una parte de la señal (Q29) · Paquete para QA y producción

D-05 tenía dos partes. La primera (la señal en efectivo entra en el arqueo) está en producción desde el 21/12/2026.
Esta es la segunda: **devolver solo una parte de la señal de un encargo**. Detalle:
`docs/auditoria-apariencia/41_ARREGLOS_Q24_A_Q30.md`.

**Estado: aplicada en QA el 01/01/2027 y probada en QA-A2 (documento 42). En producción, sin aplicar: necesita autorización.** Comprobación previa en producción (solo lectura) bien el 01/01/2027; ensayo en la copia local de producción bien. Ver `docs/auditoria-apariencia/47_PREPARAR_PUBLICACION.md`.

## Qué hace

Una función nueva, `public.abc_devolver_parte_pago_encargo_caja(p_id, p_operation_id, p_pago_id, p_importe, p_motivo, p_terminal_id)`:

- Apunta un reverso por el importe pedido. Si `p_importe` va vacío, devuelve lo que queda.
- Puede haber varios reversos parciales de un mismo cobro. Su suma nunca pasa del cobro (`devolucion_supera_cobrado`).
- Si el cobro fue en efectivo, pide la caja abierta en el terminal. En la misma transacción saca el dinero de la
  caja (REEMBOLSO, `DEVOLUCION_ENCARGO`). O se guardan las dos cosas o ninguna.
- Mismos permisos que la devolución completa: solo Propietario y Encargado.
- Repetir la misma petición no duplica nada.

No cambia ninguna función ya publicada. La devolución completa sigue igual. Si antes hubo una devolución parcial,
la completa responde `pago_ya_revertido`, y el programa devuelve entonces lo que queda con la función nueva.
Los saldos del encargo ya restaban cualquier reverso, así que cuadran solos.

## Orden y huellas

| Paso | Archivo | md5 |
|---|---|---|
| 1. Comprobación previa (solo lectura) | `PREFLIGHT_Q29_devolucion_parcial_senal_solo_lectura.sql` | `926460edc87396b0c45192ef514c84ed` |
| 2. Migración | `supabase/migrations/20270101150000_q29_devolucion_parcial_senal.sql` | `83124fe3bf4710c35bc3fcad4bfe36be` |
| 3. Comprobación posterior (solo lectura) | `POSTFLIGHT_Q29_devolucion_parcial_senal_solo_lectura.sql` | `f17ffb5a20893608c8ca4e9cae4878e0` |
| Deshacer (si hiciera falta) | `RQ29_deshacer_q29_devolucion_parcial_senal.sql` | `164da3fe7cb6767481446ade45dd1ee0` |

En la previa y en la posterior todas las columnas deben salir a `true`. El deshacer solo quita la función: los
reversos ya apuntados se quedan, porque es dinero que ya salió.

## El programa sin la migración

El programa nuevo funciona aunque la migración no esté aplicada:

- Devolver la señal entera sigue igual que antes.
- Si se intenta devolver solo una parte, sale el aviso «La devolución de una parte aún no está activada en el
  servidor. Puedes devolver la señal entera.» y no se da nada por devuelto.

## Prueba

`tests/rediseno/q29-devolucion-parcial-senal-pglite-contract.mjs`: 48 comprobaciones sobre las funciones de producción
copiadas y comprobadas por md5. Cubre la parte en efectivo con el arqueo, la repetición, pasarse de lo cobrado, la
caja cerrada, devolver el resto, la tarjeta, el saldo del encargo, los permisos, la previa, la posterior y el deshacer.
