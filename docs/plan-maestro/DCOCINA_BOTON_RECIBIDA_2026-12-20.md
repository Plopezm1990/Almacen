# D-cocina · Botón «Recibida» en «Cocina y comandas» (20/12/2026)

Decisión aceptada por el propietario (sección D de la lista del 100 %): la cocina confirma en la tablet que tiene la comanda. La impresora de cocina queda para cuando haya un local real (C1).

## Qué pasaba

- Una comanda nace PENDIENTE y solo pasaba a RECIBIDA desde el servidor, con `abc_confirmar_entrega_comanda`. Esa función es solo para el trabajador del servidor (`service_role`) y está pensada para un puente de impresora de cocina que todavía no existe.
- Sin ese puente, todas las comandas se quedaban PENDIENTE para siempre. En QA había 90 PENDIENTE y 19 RECIBIDA.

## Qué cambia

### Servidor (migración `20261220150000_dcocina_confirmar_recepcion_comanda.sql`)

Función nueva `abc_confirmar_recepcion_comanda`, hecha igual que «Reimprimir» (`abc_reimprimir_comanda`). No cambia ninguna función existente.

| Regla | Detalle |
|---|---|
| Quién puede | Permiso `ABC_COMANDA_VER`: lo tienen todos los roles por defecto. El propietario puede quitarlo por rol. |
| Desde dónde | Un terminal con sesión de caja abierta, como el resto de acciones de cocina. |
| Repetir | El mismo `operation_id` devuelve el mismo resultado. Pulsar otra vez en una comanda ya recibida responde «ya recibida» sin cambiar nada. |
| Qué hace | PENDIENTE → RECIBIDA, con la hora, el autor (`cocina:<usuario>`) y la versión + 1. |
| Comanda bloqueada (sin estación) | Se rechaza (`comanda_sin_estacion`). |
| Avisos de cocina pendientes | Los de esa comanda que seguían esperando (PENDIENTE o ERROR) quedan COMPLETADOS, porque la cocina ya la tiene. Las reimpresiones pedidas no se tocan. |
| Avisos en curso | Los que un trabajador tiene en curso no se tocan. Ese trabajador los cierra como siempre, porque `abc_confirmar_entrega_comanda` acepta una comanda ya RECIBIDA. |
| Registro | Evento `COMANDA_ENTREGA_CONFIRMADA` con origen `COCINA_PANTALLA`, usuario, terminal y día operativo. |
| Acceso | `EXECUTE` solo para `authenticated`. |

### Pantalla (`fuente.js` y su copia `source-recovery/fuente-recuperado.js`)

- Cada comanda PENDIENTE con estación muestra el botón «Recibida» junto a su estado. Mientras se procesa dice «Marcando…».
- Una comanda RECIBIDA muestra «Recibida en cocina a las HH:MM».
- La tablet de cocina no suele tener una cuenta abierta. Por eso el día operativo se pide al servidor cuando el navegador no lo tiene. «Reimprimir» sigue igual: exige el día de una cuenta abierta.
- Los errores salen en castellano: rol sin permiso, comanda sin estación y los de siempre (terminal sin caja abierta, sin conexión…).

## Pruebas

| Prueba | Resultado |
|---|---|
| `tests/rediseno/dcocina-recibida-pglite-contract.mjs`: migración tal cual, con las comprobaciones reales de comandas y avisos. 24 casos: rechazos, recibida, repetición, conflicto, ya recibida, anulación, permisos y preflight | PASS |
| `tests/f3/a10/dcocina-recibida-ui-contract.mjs`: la función real del cliente con un servidor simulado (día del servidor o de la cuenta, errores) y el botón en pantalla, en las dos copias | PASS |
| Pruebas de cocina, caja y pantalla ya existentes (A10, H-24, CFG6, D-05, D-19, D-28, f7) | PASS |

### Ensayo en QA-A2 (20/12, deshecho)

Con pm07 (Propietario, `aal2`), dentro de una transacción que se deshace al final:

- Sin sesión de caja: rechazado (`terminal_sesion_no_operativa`).
- Se abre la caja y se pulsa «Recibida» en una comanda NUEVA pendiente: queda RECIBIDA, versión 2, con hora y autor. Su aviso de cocina queda COMPLETADO y hay un evento con origen COCINA_PANTALLA y el día operativo de hoy.
- Repetir la misma petición devuelve el mismo resultado. Una petición nueva responde «ya recibida».
- Pedirlo para otro local: rechazado.

Después del ensayo:

- La comanda sigue PENDIENTE (versión 1) y su aviso sigue PENDIENTE.
- No quedan operaciones ni eventos del ensayo, ni sesiones abiertas en QA-A2.
- QA-A1 está intacto (`269370974a89161a8d59534938d4bae0/98`).
- La función en QA es idéntica a la del repositorio (`md5 2243b010…`).

## Estado

- QA: migración aplicada.
- Producción: **migración aplicada el 21/12** con autorización (versión `20261221212256`; cuerpo idéntico a QA; `EXECUTE` solo para `authenticated`). Pantalla publicada el 21/12 con el PR 272 (`release` `3ccb1023`).
- Falta la prueba visual de Codex en QA: en «Cocina y comandas», con la caja abierta, pulsar «Recibida» en una comanda pendiente.
