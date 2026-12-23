# Pruebas visuales en QA-A2 (20 y 21/12/2026)

Hechas por Claude en un navegador real (Chromium) contra QA, con el código del PR 271 y una **cuenta de pruebas de QA** de rol Propietario en QA-EMP-A, creada solo para esto. Su contraseña no se guardó en ningún fichero del repositorio ni en documentos. Al terminar se borraron los ficheros de acceso del equipo de trabajo y la cuenta queda para desactivar (ver «Estado final»).

Cuidados:

- El navegador bloqueaba cualquier petición a producción: 0 peticiones en todas las pruebas.
- No se tocó QA-A1. Su huella de pagos (98 pagos) se comprobó igual antes y después.
- No se usó la sesión de caja de Codex.
- Zona horaria del navegador: Europe/Madrid.

## Resultados

| Punto | Resultado | Qué se vio |
|---|---|---|
| D-cocina | **Correcto** (con un fallo arreglado) | «Recibida» pasa a «Marcando…» y luego a «Recibida en cocina a las HH:MM». En la base de datos la comanda queda RECIBIDA, con versión 2 y su evento de la pantalla de cocina. Se marcaron así las 18 comandas pendientes de QA-A2 y no queda ninguna |
| E1 | **Correcto** | Al vender 2 aguas con 1 en el piso, Inicio avisa «Piso por reponer». Con un traspaso de 5 del almacén al piso, el aviso desaparece |
| D-05 | **Correcto** | Encargo con señal de 10 € en efectivo: el arqueo espera fondo + 10 € y cierra sin diferencia. Al día siguiente, «Devolver anticipo» resta 10 € en la caja de ese día, que cierra cuadrada (40 € esperados, 40 € contados). Después se canceló el encargo |
| D-28 | **Correcto en lo probado** | Dos cuentas aparcadas del 20/12 aparecen el 21/12 con «Día cerrado · Cobrar o anular». El aviso explica que solo se puede cobrar o cancelar con motivo, y no deja enviar ni añadir productos. Se anularon las dos con motivo y se cerraron solas |
| D-19 | **Fallo de diseño encontrado** | El aviso de «modo local» no llega a salir (ver abajo) |

### Fallo arreglado en D-cocina

La lista corta de Cocina decía «Mostrando las 8 más recientes de N», pero enseñaba las 8 **más antiguas**: el servidor manda la lista de la más antigua a la más nueva. Ahora se muestran las últimas 8 (`fuente.js` y su copia de recuperación). La prueba `tests/f3/a10/dcocina-recibida-ui-contract.mjs` lo comprueba: pasa con el código nuevo y falla con el antiguo.

### Lo que no se pudo probar en D-28

Las dos cuentas de ejemplo antiguas de QA-A2 (creadas en septiembre) no se abren: su identificador no tiene el formato estándar y la pantalla lo rechaza («No se ha podido identificar la cuenta de la mesa.»). Las 82 cuentas abiertas de QA-A1 tienen identificadores estándar, así que es un problema de esos datos de ejemplo y no del programa. Siguen abiertas.

Las cuentas creadas para la prueba no tenían el pedido enviado. Por eso el cobro pedía «Envía el pedido antes de cobrar» y solo se pudo anular, que es lo correcto. **El cobro de un pedido ya enviado de un día cerrado no se probó en pantalla.** Solo se ensayó antes en SQL.

### D-19: el aviso no sale

1. **Navegador nuevo, nunca usado.** «Trabajar solo en este equipo» apunta bien el cambio (por ejemplo, un proveedor). Pero al entrar por primera vez con sesión, el programa no conoce la «generación» del equipo y borra todos los datos locales del negocio, apunte incluido. Además aparta la copia local porque no tiene dueño. No queda nada que preguntar.
2. **Navegador que ya tuvo sesión.** Después de cerrar sesión, las escrituras en los datos controlados (proveedores, por ejemplo) se descartan sin guardarse ni apuntarse. Tampoco hay aviso.

Arreglo posible: conservar el apunte del modo local durante ese borrado y esa separación, solo cuando el equipo nunca fue de nadie (sin marca de dueño ni generación). El propietario lo autorizó y el primer caso quedó arreglado el 21/12: [D19B_APUNTE_MODO_LOCAL_SOBREVIVE_2026-12-21.md](D19B_APUNTE_MODO_LOCAL_SOBREVIVE_2026-12-21.md).

## Detalles menores vistos (sin arreglar)

- Cocina muestra las fechas de los pedidos en formato técnico (ISO).
- Encargos dice «No hay encargos pendientes» mientras todavía está cargando.
- Sin caja abierta, Cocina dice «No hay estaciones configuradas todavía», lo que confunde.
- El TPV oculta «Caja del TPV» mientras hay una venta rápida en curso. Se puede abrir la caja desde el arqueo.
- **A investigar:** el servidor aceptó el día de trabajo calculado por el navegador. Con el navegador en UTC justo después de medianoche en Madrid, la caja se abrió con el día anterior. Un equipo con la hora o la zona mal puede abrir la caja en el día equivocado. Esa sesión estaba vacía y se cerró.
- Una vez, el primer inicio de sesión en un navegador nuevo mostró «Instalación bloqueada de forma segura · Sincronización no validada». Al recargar se arregló, y no se repitió en 3 intentos más.

## Segunda ronda (21/12, mañana)

La cuenta de pruebas se reactivó solo para esta ronda, con una contraseña aleatoria nueva que no se guardó en el repositorio. Mismas precauciones: 0 peticiones a producción, QA-A1 sin tocar (huella de pagos igual antes y después) y sin usar la caja de Codex.

| Punto | Resultado | Qué se vio |
|---|---|---|
| D-19, navegador nuevo | **Correcto** | En un navegador nunca usado, «Trabajar solo en este equipo» guarda un proveedor de prueba y lo apunta. Al iniciar sesión por primera vez sale «Cambios hechos sin sesión en este equipo» con «Proveedores · 21/12/2026, 10:16:37» y los tres botones. «Descartar» pide confirmación («¿Descartar los cambios?»). Al confirmar, el aviso y el apunte desaparecen y no vuelven al recargar. El proveedor no llegó a la base de datos de QA |
| Día de trabajo | **Fallo confirmado y arreglado en el programa** | Con el navegador 12 horas por detrás, la caja se abrió con el día 20/12 a las 10:18 del 21/12 en Madrid, y los pedidos de esa caja con el 21/12. Arreglo: [DIA_APERTURA_CAJA_SERVIDOR_2026-12-21.md](DIA_APERTURA_CAJA_SERVIDOR_2026-12-21.md). Esa caja se cerró cuadrada y sin ventas |
| D-28, cobro | **Correcto, con un punto que mejorar** | Probado el 22/12 (ver abajo) |

Detalles vistos de paso:

- El flan de QA-A2 no tiene ruta a cocina: al enviarlo sale «Hay un producto que requiere preparación pero no tiene una ruta activa a cocina». Es un dato de QA. Ese pedido se anuló con motivo y su cuenta se cerró sola.
- Después de anular el pedido de una cuenta, el TPV sigue mostrando ese pedido anulado como «Pedido operativo» al volver a entrar, hasta que se retoma otra cuenta. No bloquea nada, pero confunde.
- Las dos cuentas de ejemplo de septiembre ahora sí muestran «Día cerrado · Cobrar o anular». No se tocaron.

## Estado final de QA-A2

- Ninguna sesión de caja abierta: las 4 sesiones de las pruebas están en CERRADA_FINAL.
- 0 comandas pendientes y 0 efectos de cocina pendientes.
- Stock del agua: 104 en el almacén y 5 en el piso.
- Cuentas abiertas: solo las 2 de ejemplo de septiembre (ver D-28). La mesa del 21/12 se cobró el 22/12.
- QA-A1: huella de pagos igual que al empezar.
- Cuenta de pruebas: desactivada el 21/12. Está bloqueada, no tiene sesiones, su contraseña es una aleatoria que no se guardó y su perfil y su membresía están inactivos. Los ficheros de acceso se borraron.

## D-28: cobro de una cuenta de un día cerrado (22/12)

Pasada la medianoche, con la cuenta de pruebas reactivada solo para esta ronda:

1. Se abrió la caja de QA-A2 con €50 de fondo. El servidor le puso el día 22/12.
2. En «Cuentas abiertas y aparcadas» salían 3 cuentas de días cerrados: la mesa del 21/12 con un agua (€0,99) y las 2 de septiembre.
3. «Día cerrado · Cobrar o anular» en la mesa del 21/12 la abrió en el pedido operativo, con el aviso «Solo se puede cobrar (el dinero entra en la caja abierta hoy) o cancelar el pedido con un motivo. No admite productos nuevos».
4. Cobro de €0,99 en efectivo: pago confirmado y ticket emitido. El dinero entró en la sesión de caja del 22/12: el arqueo esperaba €50,99.
5. Caja cerrada con €50,99 contados: diferencia €0,00, apta para cierre y finalizada.
6. Al final solo quedan abiertas las 2 cuentas de septiembre, que no se tocaron. QA-A1 sin cambios (huella de pagos igual).
7. Cuenta de pruebas desactivada otra vez al terminar (bloqueada, sin sesiones, membresía y perfil inactivos). Caja del 22/12 en CERRADA_FINAL.

**Punto que mejorar (D-28b).** Después de cobrar, la cuenta **no se cerró sola**. El servidor respondió `cuenta_pedido_no_cerrable` porque el pedido seguía «Enviado a cocina», y la pantalla no lo explicó: la cuenta se quedó abierta, pagada y sin aviso. Para cerrarla hubo que pulsar «Iniciar preparación», «Marcar preparada», «Servir» y «Cerrar cuenta pagada». En una cuenta de un día ya cerrado eso no tiene sentido: el producto ya se entregó ese día. Propuesta: al cobrar una cuenta de día cerrado, dar el pedido por servido y cerrar la cuenta en el mismo paso, o al menos decir qué falta.

**Arreglo (22/12).** Solo en cuentas de un día cerrado y solo con el dinero ya cobrado: cada línea enviada avanza lo que le falta (preparación, preparada, servida) con las mismas funciones del servidor y sus permisos, y luego se cierra la cuenta. Las líneas no enviadas no se tocan. Si un paso falla, el cobro queda hecho y el mensaje dice «márcalo como servido y pulsa «Cerrar cuenta pagada»». El aviso del pedido ahora añade «Al cobrarla, el pedido se da por servido y la cuenta se cierra.». Prueba: `tests/f3/a06/d28b-cerrar-al-cobrar-contract.mjs`.

**Preparación de la prueba en QA (22/12).** Con la cuenta de pruebas reactivada solo para esto: caja de QA-A2 abierta con €50 (día 22/12), una mesa con un agua (€0,99) guardada y enviada a cocina, y caja cerrada con €50 contados y diferencia €0,00. La cuenta de pruebas está desactivada otra vez y QA-A1 sigue igual. La prueba del cobro va programada para pasada la medianoche del 23/12, cuando el 22/12 sea un día cerrado.

Detalle visto: el primer «Finalizar cierre» dejó la sesión en cierre provisional sin mensaje en pantalla. Al repetirlo, el servidor respondió CERRADA_FINAL. Lo más probable es que la pantalla aún no hubiera cargado la comprobación cuando el guion pulsó; se vigila en la próxima prueba.

**Detalle.** El movimiento de caja del cobro va en la sesión del 22/12, pero lleva como día operativo el 21/12, el de la cuenta. El arqueo del 22/12 lo cuenta bien. Hay que revisar que los informes por día no lo atribuyan al 21/12.

## D-28b: prueba del arreglo en QA-A2 (23/12)

Pasada la medianoche del 23/12 (hora de Madrid), con el programa del commit `953ba178` (D-28b, F1 y F3)
y la cuenta de pruebas reactivada solo para esta ronda:

1. Caja de QA-A2 abierta con €50 de fondo. El servidor le puso el día 23/12; efectivo esperado €50,00.
2. En «Cuentas abiertas y aparcadas», «Día cerrado · Cobrar o anular» en la mesa del 22/12 (un agua,
   €0,99, pedido «Enviado a cocina»). El aviso dice: «Al cobrarla, el pedido se da por servido y la
   cuenta se cierra.»
3. Cobro de €0,99 en efectivo, **sin pulsar preparar ni servir a mano**. El programa llamó, todas con
   respuesta 200: preparar el cobro, iniciar el cobro, iniciar preparación, marcar preparada, servir,
   `abc_cerrar_cuenta_pagada` (CERRADA) y emitir el documento.
4. En la base: cuenta CERRADA, pedido CERRADO, pago CONFIRMADO de €0,99 en efectivo en QA-A2.
5. La lista bajó de 3 a 2 cuentas abiertas: quedan las 2 de septiembre, que no se tocaron.
6. Caja cerrada con €50,99 contados: apta para cierre, diferencia €0,00. El primer «Finalizar cierre»
   respondió `CERRADA_FINAL` (el 22/12 hizo falta repetirlo); la base lo confirma.
7. Cuenta de pruebas desactivada otra vez (bloqueada, sin sesiones, membresía y perfil inactivos).
   QA-A1 sin cambios (98 pagos, misma huella).

Detalle visto, sin efecto en el cobro: al terminar, la pantalla pidió dos veces el ticket con QR de
pruebas (`abc_preparar_ticket_fiscal_qa`) y el servidor respondió `qr_fiscal_qa_only` (400). El
documento se emitió bien; queda anotado para revisar el ticket con QR en cuentas de días cerrados.

**Resultado: D-28b funciona.**

