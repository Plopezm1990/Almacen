# C1 · Impresora de tickets y pantalla de cocina reales: qué hay y cómo probarlo

Fecha: 20/12/2026. Solo lectura en producción; no se ha cambiado nada.

## Qué hay hoy (comprobado en el código y en producción)

| Pieza | Cómo funciona hoy | Qué falta |
|---|---|---|
| Ticket de venta | Se imprime con la impresión normal del navegador (`window.print`). Antes de imprimir espera hasta 4 s a que llegue el QR tributario. El estilo de impresión fija `@page { size: A4; margin: 12mm }` y la altura de la hoja a la del ticket | No se ha probado nunca en una impresora térmica de 80 mm ni de 58 mm. Con la hoja declarada A4 es probable que el ticket salga reducido o con márgenes grandes. Hay que comprobarlo con el aparato |
| Pantalla de cocina | Es la pestaña «Cocina y comandas» del propio programa, abierta en una tablet o pantalla de cocina. Lee las comandas con `abc_listar_comandas_estacion`; permite reimprimir, enviar cambios y decidir mermas | La comanda solo pasa a «RECIBIDA» con `abc_confirmar_entrega_comanda`, que solo puede ejecutar el servidor (`service_role`). No existe ningún programa que reparta las comandas a un aparato: hay un reclamador (`abc_reclamar_efectos_cocina`) pero ninguna tarea programada ni función que lo use |
| Impresora de cocina | No existe ningún puente entre el programa y una impresora de cocina | Sería una pieza nueva (un pequeño programa en el local o una función que hable con la impresora por red). Es una decisión de producto, no una prueba |

Estado en producción (solo lectura): 0 estaciones de preparación y 8 comandas en estado `BLOQUEADA` porque no tienen estación a la que ir. No hay efectos de cocina pendientes, así que no bloquean el cierre de caja.

## Prueba 1 · Impresora de tickets (se puede hacer ya, en QA)

Necesita: la impresora térmica instalada en el ordenador o tablet del mostrador, con su controlador, y el navegador Chrome o Edge.

1. Entra en QA con tu cuenta de pruebas, en QA-A2, abre caja y haz una venta pequeña (por ejemplo, Agua).
2. En el historial, abre la venta y pulsa «Ver ticket / reimprimir» → «Imprimir».
3. Comprueba que el selector «Papel» dice «Rollo 80 mm». En la ventana de impresión elige la impresora térmica y márgenes «Ninguno».
4. Imprime y comprueba:
   - el ticket ocupa el ancho del papel y no sale diminuto;
   - no hay un trozo de papel en blanco largo al final;
   - el QR mide unos 35 mm y se lee con el móvil;
   - el texto (razón social, NIF, líneas, total, IVA) se lee bien.
5. Hazle una foto al ticket y guárdala tú. Para mí basta con que me digas qué ha fallado de esa lista y el modelo de la impresora. **No hace falta que me mandes la foto si sale algún dato personal.**

**Preparado el 20/12 (rama, sin publicar):** junto al botón «Imprimir» hay un selector «Papel» con «Rollo 80 mm» (por defecto) y «Hoja A4». Se guarda en cada aparato. En rollo de 80 mm el ticket se maqueta a 80 mm de ancho, se mide y la hoja mide 80 mm de ancho y justo lo que mide el ticket de alto, sin márgenes; así no sale reducido ni deja papel en blanco. La hoja A4 queda como antes. Prueba en Chrome sin aparato (PDF generado con el mismo estilo): una sola hoja de 80 × 137 mm para un ticket de 6 líneas con QR de 35 mm. Contrato: `tests/fiscal/c1-ticket-papel-80-static-contract.mjs` (6/6). Si una impresora de 58 mm hiciera falta, se añade otra opción.

En la ventana de impresión de Chrome elige la impresora térmica; si el controlador ofrece «Tamaño del papel», pon el rollo de 80 mm y márgenes «Ninguno».

## Prueba 2 · Pantalla de cocina (se puede hacer ya, en QA)

Necesita: una tablet o pantalla en la cocina con el navegador.

1. En QA-A2 crea una estación de cocina en «Cocina y comandas» y asígnale un producto.
2. En la tablet de cocina entra con una cuenta de cocina de QA y abre «Cocina y comandas».
3. Desde el TPV del mostrador envía a cocina un pedido con ese producto.
4. Comprueba en la tablet: aparece la comanda, se lee bien a la distancia de trabajo, y los botones se pulsan con facilidad.

Lo que esta prueba **no** cubre: que la comanda pase sola a «RECIBIDA». Eso necesita la pieza del punto siguiente.

## Decisión que queda abierta (pasa a la sección D)

- **Opción A (recomendada para empezar):** cocina con tablet. Se añade un botón «Recibida» en la pantalla de cocina, protegido por permiso, para que la propia cocina confirme. Es la pieza más pequeña y no necesita comprar ni instalar nada en el local.
- **Opción B:** impresora de cocina. Hace falta un puente con el aparato concreto (modelo, conexión por red o USB). Se decide cuando haya un local real con su impresora.
