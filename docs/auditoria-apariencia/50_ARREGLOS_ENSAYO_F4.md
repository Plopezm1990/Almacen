# 50 · Arreglos de los siete fallos del ensayo F4

Fecha: 02/01/2027. Estado: hecho en la rama `claude/determined-noether-ezmebw`, **aplicado y probado en QA-A2**
([51 Prueba en QA](51_PRUEBA_QA_ARREGLOS_F4.md)). **Producción no se ha tocado.** Falta publicarlo, con permiso.

Los fallos salieron en el ensayo de un día completo en QA-A2 ([49 Ensayo de un día completo](49_ENSAYO_DIA_COMPLETO_QA.md)).

## En una frase

La venta rápida ya no falla con productos sin ruta a cocina, y la pantalla de Sala, el cobro, los encargos y las
horas dicen lo que de verdad pasa.

## Resumen

| Código | Qué pasaba | Qué se ha hecho | Dónde |
|---|---|---|---|
| F4-H1 | La venta rápida fallaba con productos sin ruta a cocina. La cuenta quedaba abierta y, al cancelarla, salía una comanda «Sin estación» | El servidor ya no pide ruta dentro de la venta rápida. Cancelar algo que nunca llegó a cocina ya no crea comanda. Si el cargo no puede cancelar, el mensaje dice qué hacer | Servidor (migración) y pantalla |
| F4-H2 | Tras cancelar el pedido, el cobro seguía con «Pendiente» | El panel de cobro se vuelve a leer tras cada cambio del pedido | Pantalla |
| F4-H3 | Tras «Cobrado en el datáfono» no salía «Venta rápida completada» | Sale también cuando la página se ha recargado, con el aviso de que el ticket está en el historial | Pantalla |
| F4-H4 | El Cajero/a veía siempre «Tu cargo no tiene permiso para cancelar un pedido entero» | El aviso sale solo al ir a cancelar (con el motivo escrito) | Pantalla |
| F4-H5 | El Cajero/a veía «Iniciar preparación» y el servidor lo rechazaba | Los botones de cada línea salen solo con el permiso del cargo. Si falta, una nota dice quién marca las líneas | Pantalla |
| F4-H6 | El encargo con señal a veces no se guardaba | Se guarda el medio que muestra el desplegable («Efectivo» si está vacío) | Pantalla |
| F4-H7 | Algunas horas salían en UTC (una hora menos) | Todas las horas del servidor se muestran en hora de Madrid | Pantalla |
| F4-H8 | (Visto al probar en QA.) Con una línea cancelada, «Enviar pedido a preparación» fallaba | Al enviar, la pantalla salta las líneas canceladas | Pantalla |

No se ha ampliado ningún permiso. El servidor sigue comprobando cada cambio con el permiso de cada cargo.

## F4-H1 · Venta rápida sin ruta a cocina

**Causa.** La venta rápida pone una marca interna y llama al envío del pedido. El envío comprueba que cada producto
que necesita preparación tenga una estación de cocina. Si no la tiene, lanza «sin ruta activa». En una venta rápida eso
no tiene sentido: desde F1-06 la venta rápida no manda nada a cocina.

Además, al cancelar la cuenta, el servidor creaba una comanda de anulación para líneas que nunca llegaron a cocina.
Como no tenían estación, salía «Sin estación · ANULADO».

**Arreglo en el servidor.** Migración `supabase/migrations/20270102110000_f4_h1_venta_rapida_sin_ruta.sql`:

- `private.abc_a10_validar_rutas_envio`: la falta de ruta ya no frena la venta rápida. Fuera de ella, sigue igual.
  Un producto sin clasificar sigue frenando siempre.
- `private.abc_a10_procesar_transiciones_linea`: la comanda de anulación solo se crea si la línea ya había llegado a
  cocina (enviada, en preparación o preparada). Cancelar una línea en borrador o confirmada no crea comanda.
- Antes de cambiar nada, la migración comprueba que las dos funciones tienen la forma esperada. Si no, se para sin
  dejar nada a medias. Se puede aplicar dos veces sin efecto.
- No cambia ningún permiso.

Deshacer: `supabase/production-migrations/f4-venta-rapida-sin-ruta/RF4H1_deshacer_f4_h1_venta_rapida_sin_ruta.sql`.
Deja las dos funciones tal como están hoy en QA y en producción. Las copias de hoy están en
`docs/rediseno/auditoria-tpv/f4-fix/vivas/`, con la misma huella (md5) que en QA y en producción.

**Arreglo en la pantalla.** Si la venta no sale y el cargo no puede cancelarla, el mensaje añade: «La venta no se ha
cobrado. Pide a alguien con permiso para cancelar pedidos que cancele esta cuenta en Sala.»

**Prueba.** `tests/rediseno/f4-h1-venta-rapida-sin-ruta-pglite-contract.mjs` (base de datos de prueba PGlite):

- Las copias son las de hoy (misma huella).
- Antes del arreglo, el fallo se reproduce: la venta rápida da «sin ruta» y cancelar crea «Sin estación».
- Después: la venta rápida pasa; fuera de ella sigue frenando; un producto sin clasificar sigue frenando.
- Cancelar líneas en borrador o confirmadas no crea comanda. Cancelar líneas enviadas, en preparación o preparadas sí.
- La línea ya preparada queda con la merma pendiente de decidir.
- El envío dentro de la venta rápida sigue sin comanda (F1-06).
- Aplicar dos veces no cambia nada. El deshacer vuelve a lo de hoy. Si las funciones cambian de forma, se para.

## F4-H2 · Cobro tras cancelar

Tras cancelar el pedido o una línea (y tras iniciar, preparar o servir), el panel de cobro se vuelve a leer del
servidor. Ya no queda «Pendiente 2,64 €» con la cuenta cerrada.

**Segundo arreglo (al probar en QA).** Antes de enviar el pedido, el total se calcula con sus líneas, y sumaba también
las canceladas. Ahora no las cuenta. Detalle en el [doc 51](51_PRUEBA_QA_ARREGLOS_F4.md).

## F4-H3 · Datáfono en venta rápida

**Causa.** En el ensayo, la página se recargó entre el cobro y «Cobrado en el datáfono». Tras recargar, la venta ya no
esperaba ese paso. La cuenta se cerraba bien, pero la pantalla no decía nada.

**Arreglo.** Si se está en venta rápida y la cuenta queda cerrada, sale «Venta rápida completada» con el total y
«tarjeta», más: «Venta cerrada. El ticket está en el historial de ventas.» Sin recargar, la venta sigue como antes:
con «Ver ticket» e «Imprimir ticket».

## F4-H4 · Aviso de permiso para cancelar

El aviso «Tu cargo no tiene permiso para cancelar un pedido entero» sale solo cuando hay un motivo escrito, es decir,
cuando se va a cancelar. El resto del tiempo no se ve.

## F4-H5 · Botones de las líneas en Sala

**Causa.** «Iniciar preparación», «Marcar preparada» y «Servir» salían siempre. El servidor pide un permiso para cada
uno, y el Cajero/a no tiene los de preparación. «Recibida» en Cocina solo marca la comanda como vista: es así a
propósito.

**Arreglo.** La pantalla ya leía del servidor el permiso para cancelar pedidos. Ahora lee también estos tres:

| Botón | Permiso |
|---|---|
| Iniciar preparación | Iniciar preparación |
| Marcar preparada | Completar preparación |
| Servir | Servir pedido |

Cada botón sale solo si el cargo tiene ese permiso. Si falta alguno, sale la nota: «Cocina o un cargo con permiso
marca estas líneas. La cuenta se cierra cuando todas están servidas.» Si el servidor no responde, los botones salen
como antes, y el servidor decide.

No se ha cambiado ningún permiso. Si el propietario quiere que el Cajero/a prepare o sirva, lo puede activar en
Configuración → Cargos y permisos.

## F4-H6 · Medio de pago de la señal

**Causa.** En el ensayo el fallo lo provocó la herramienta de prueba, que no elegía bien la opción del desplegable. Ya
está corregida.

**Refuerzo.** Aun así, el desplegable muestra «Efectivo» cuando el medio está vacío. Ahora, al guardar, se guarda lo
mismo que se ve: si el medio está vacío, «Efectivo».

## F4-H7 · Horas en hora de Madrid

Las horas del servidor llegan en UTC. En algunos sitios se recortaba el texto y salía una hora menos en invierno (dos
en verano). Ahora se muestran en hora de Madrid:

- Historial de arqueos y su CSV.
- Movimientos de caja (y su día, si el servidor no lo da).
- «Pago original» y la lista de reembolsos en Reembolso económico.
- Ventas cobradas sin documento fiscal, en el cierre de caja.
- Lecturas de APPCC.

## Pruebas

- Nueva: `tests/rediseno/f4-fix-pantalla-contract.mjs` (10 comprobaciones; al probar en QA se añadieron las de F4-H2 sin líneas canceladas y F4-H8). Primero salió en rojo, por los motivos
  esperados; después del arreglo, en verde. Prueba las horas con fechas de invierno y de verano, y los permisos de
  línea con una respuesta del servidor.
- Nueva: `tests/rediseno/f4-h1-venta-rapida-sin-ruta-pglite-contract.mjs` (servidor, ver arriba).
- Ajustadas: la lista de versiones de `fuente.js` en las pruebas; la de encargos acepta el medio de la señal en el
  guardado; la del paquete F7 lista la migración nueva como no incluida en F7, con su prueba.
- Programa: `fuente.js?v=f4fix-20270102`.
- Batería completa en verde.

## Qué falta

1. ~~Aplicar la migración F4-H1 en QA y probar en QA-A2.~~ Hecho el 02/01/2027: ver el
   [doc 51](51_PRUEBA_QA_ARREGLOS_F4.md).
2. Publicar: la migración en producción (con su previa, su posterior y su deshacer) y después el programa. Necesita
   permiso. Preparado: ver el [doc 52](52_PREPARAR_PUBLICACION_F4.md).
