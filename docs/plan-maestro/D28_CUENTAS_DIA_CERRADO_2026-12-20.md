# D-28 · Resolver una a una las cuentas de días cerrados

Fecha: 20/12/2026 · Estado: **hecho en el programa, sin migración** · Pendiente: prueba visual de Codex en QA-A2 y publicación con autorización.

## Qué pasaba

En «Cuentas abiertas y aparcadas» las cuentas que siguen abiertas de un día operativo ya cerrado salían como «Día cerrado», sin ningún botón. «Cerrar cuentas sin actividad» (H-28) solo cierra las que no tienen nada pendiente, así que las que tienen un pedido sin cobrar se quedaban abiertas para siempre. En QA-A1 hay 81 así.

## Decisión del propietario

Lista para cobrar o anular, **una a una**, sin cierre automático.

## Qué ya hacía el servidor (comprobado, sin cambiarlo)

Ensayado en QA-A2 con la cuenta de pruebas, dentro de una transacción que se deshace al final:

| Paso | Resultado |
|---|---|
| Anular el pedido de una cuenta del 25/09 (`abc_cancelar_pedido` con el día del pedido) | Pedido CANCELADO y **la cuenta se cierra sola** (H-21/H-49) |
| Cobrar en efectivo una cuenta del 26/09: preparar, iniciar, confirmar efectivo y cerrar (con el día de la cuenta) | Las cuatro operaciones correctas; la cuenta queda CERRADA |
| Dónde va el dinero | A la **sesión de caja abierta hoy** (ENTRADA de 100 €), que es la que cuenta el arqueo. El movimiento lleva como día operativo el de la cuenta |

Después del ensayo no quedó nada: 0 sesiones abiertas en QA-A2 y las dos cuentas de prueba siguen igual. No se tocó QA-A1.

Lo que lo impedía era el programa en el navegador: al traer una cuenta de otro día la rechazaba (`cuenta_recuperacion_otro_dia`).

## Qué cambia en el programa

| Dónde | Cambio |
|---|---|
| «Cuentas abiertas y aparcadas» | Cada cuenta **ABIERTA** de un día cerrado tiene el botón «Día cerrado · Cobrar o anular». No hay botones para todas a la vez |
| Al pulsarlo | La cuenta se trae al pedido operativo con **el día de la propia cuenta**, que es lo que exige el servidor. El aviso dice que solo se puede cobrar o anular |
| Pedido operativo | Aviso «Cuenta del …, un día ya cerrado». No ofrece «Enviar pedido a preparación». «Cancelar pedido» sigue pidiendo motivo y permiso, como siempre |
| Productos nuevos | Se rechazan (`cuenta_dia_cerrado_solo_resolver`) con un mensaje en castellano. Los productos nuevos van en una cuenta nueva |
| Cobro y recarga | El contexto guarda `diaCerrado`, así que el cobro y la recarga de la página no vuelven a rechazar la cuenta |
| Sin el botón | Todo sigue igual que antes: las cuentas de otro día se siguen rechazando |

Los permisos no cambian: los decide el servidor. Cobrar necesita permiso de cobro y caja abierta; anular necesita `ABC_PEDIDO_CANCELAR`.

## Límites conocidos

- Si la cuenta tiene varios pedidos vivos a la vez, el programa no sabe cuál traer y lo dice (`cuenta_recuperacion_pedidos_ambigua`), como ya hacía con las de hoy.
- Una cuenta con importe 0 (por ejemplo, con un descuento del 100 %) no se puede cobrar. Si no tiene líneas servidas, se anula su pedido.
- Un pedido con líneas servidas no se puede anular entero (regla del servidor): se cobra.

## Pruebas

- `tests/f3/a06/d28-cuentas-dia-cerrado-contract.mjs` (nueva): PASS sobre `fuente.js` y su copia.
- `tests/f3/a06/a06-3-cuentas-aparcadas-contract.mjs`: actualizada (el texto del aviso cambió a propósito): PASS.
- Pruebas de A02, A05, A06, A07, A08, F4, cobro, propina y modo caja: todas PASS.
- Manifiesto de CI: 470 en total, 453 contratos activos, 388 en node. El validador da OK.

## Cómo lo prueba Codex en QA-A2

1. TPV en QA-A2 con caja abierta → «Cuentas abiertas y aparcadas» → «Buscar cuentas abiertas».
2. En una cuenta de un día cerrado, pulsar «Día cerrado · Cobrar o anular». Debe salir el aviso amarillo en el pedido operativo.
3. Escribir un motivo y pulsar «Cancelar pedido». La cuenta desaparece de la lista al actualizar.
4. Las dos cuentas de prueba de QA-A2 tienen importe 0, así que para probar el cobro hace falta una cuenta con importe de un día anterior.
