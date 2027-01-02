# 49 · Ensayo en QA de un día de trabajo completo, con tarjeta (F4)

Fecha: 02/01/2027 (día operativo 2 ene 2027). Dónde: **QA-A2**, caja «QA caja A2», terminal «QA PR244
terminal válido 20261210». Con la cuenta de pruebas de QA y con los cargos **Propietario** y **Cajero/a**.
Con autorización del propietario («Si, empieza por el ensayo F4» y «Seguir ensayo F4»).

## Resultado

**El día se cerró bien.** La sesión de caja terminó en **CERRADA_FINAL** con **diferencia 0,00 €**.

- Efectivo esperado **65,37 €** y contado 65,37 €: fondo 50,00 € + entradas 15,37 €.
- Las entradas en efectivo: 3,19 € + 0,99 € + 1,19 € de ventas y 10,00 € de la señal de un encargo.
- Tarjeta: el datáfono debía marcar **2,00 €** (cobrado 4,20 € menos devuelto 2,20 €). Cuadró.
- Se exportó el historial de arqueos en CSV.
- QA-A1 quedó sin cambios.

Salieron **siete fallos** (F4-H1 a F4-H7). Ninguno impide cerrar el día, pero F4-H1, F4-H5 y F4-H6 harían
perder tiempo en un negocio real. Están en «Lo que salió». No se ha arreglado nada todavía.

## Pasos

| # | Cargo | Qué se hizo | Resultado |
|---|---|---|---|
| 1 | Propietario | Abrir caja con 50,00 € de fondo | Sesión abierta para el día operativo 2 ene 2027 |
| 2 | Cajero/a | Fichar entrada | «Entrada registrada.» |
| 3 | Cajero/a | Venta rápida de dos productos sin ruta a cocina | Falla: el pedido queda abierto y la terminal bloqueada (F4-H1). El Propietario lo canceló |
| 4 | Cajero/a | Venta 1 en efectivo: 3,19 €, entrega 5,00 € | Cambio 1,81 €. Bien |
| 5 | Cajero/a | Venta 2 con tarjeta: 2,20 €, «Cobrado en el datáfono» | Bien. Sin mensaje de venta completada (F4-H3) |
| 6 | Cajero/a | Venta 3 con tarjeta: 0,99 €, «No se ha cobrado» | El servidor libera los 0,99 €. Después se cobró en efectivo, 0,99 € exactos |
| 7 | Cajero/a | Sala: mesa con Tostada y Agua (3,19 €), enviada a cocina | Cocina la marca «Recibida» |
| 8 | Cajero/a | Cobro mixto de la mesa: 1,19 € en efectivo y 2,00 € con tarjeta | Pagada. No se puede cerrar hasta servir las líneas (F4-H5) |
| 9 | Cajero/a | Fichar salida | Turno de 4 h 46 min |
| 10 | Propietario | Servir las líneas de la mesa y «Cerrar cuenta pagada» | Mesa cerrada con su documento |
| 11 | Propietario | Encargo «F4-ENC-1»: 4 porciones de tarta para el 5 ene, total 14,00 €, señal de 10,00 € en efectivo | Guardado una sola vez; pendiente 4,00 €. Costó dos intentos (F4-H6) |
| 12 | Propietario | Devolución con tarjeta de la venta 2 (2,20 €): «Solicitar reembolso» y «Devuelto en el datáfono» | Reembolso confirmado; el pago queda reembolsado |
| 13 | Propietario | Arqueo: «Tarjeta: cuadre con el datáfono» con 2,00 € y efectivo contado 65,37 € | «Cuadra con el datáfono.» y arqueo «Cuadra» |
| 14 | Propietario | «Iniciar cierre», «Confirmar cierre provisional» con 65,37 € y «Comprobar cierre» | Diferencia 0,00 €, sin bloqueos, «Lista para cerrar» |
| 15 | Propietario | «Finalizar cierre» | CERRADA_FINAL. Terminal liberada |
| 16 | Propietario | «Exportar CSV» del historial de arqueos | El fichero trae el arqueo del día: esperado 65,37, contado 65,37, diferencia 0,00 |

El cargo Cajero/a ve los encargos solo en lectura, como está previsto. Por eso el encargo lo hizo el
Propietario.

## Comprobación en la base

Lectura en QA al terminar, solo con SELECT:

- Sesión de caja del día: **CERRADA_FINAL**. Su cierre está en estado FINAL: efectivo esperado 65,37 €,
  contado 65,37 €, diferencia 0, sin bloqueos.
- Pagos del día en QA-A2: seis.
  - Tres en efectivo confirmados: 3,19 €, 0,99 € y 1,19 €.
  - Tres con tarjeta: 2,20 € reembolsado, 2,00 € confirmado y 0,99 € rechazado (el «No se ha cobrado»).
- Reembolso de 2,20 €: CONFIRMADO, por datáfono independiente, resultado DEVUELTO.
- Señal del encargo: 10,00 € en efectivo, CONFIRMADA.
- Ninguna sesión de caja abierta en QA-A2.
- **QA-A1 sin cambios**: stock, movimientos, pagos, encargos, operaciones de caja y arqueos iguales que en
  la foto de antes. Su sesión en cierre provisional sigue igual.

## Lo que salió

| Código | Gravedad | Qué pasa | Dónde |
|---|---|---|---|
| F4-H1 | Alta | Una venta rápida con productos sin ruta a cocina falla con «sin ruta activa». El pedido queda abierto. El Cajero/a no puede cancelarlo y la terminal no admite otra venta rápida hasta que alguien con permiso lo cancela. Deja además una comanda «Sin estación · ANULADO» en Cocina | TPV, venta rápida |
| F4-H2 | Baja | Tras cancelar ese pedido, el panel de cobro sigue con «Pendiente 2,64 €» aunque la cuenta ya está cerrada | TPV, cobro |
| F4-H3 | Baja | Tras «Cobrado en el datáfono» en una venta rápida no sale el mensaje de venta completada ni «Ver ticket» | TPV, tarjeta |
| F4-H4 | Baja | En Sala, el Cajero/a ve siempre «Tu cargo no tiene permiso para cancelar un pedido entero», sin haber pedido cancelar | Sala |
| F4-H5 | Alta | El Cajero/a ve «Iniciar preparación», pero el servidor lo rechaza. «Recibida» en Cocina no cambia las líneas. Resultado: el Cajero/a no puede cerrar una mesa ya pagada hasta que otro cargo sirve las líneas | Sala y Cocina |
| F4-H6 | Media | Al crear un encargo con señal, si se toca el desplegable del medio de pago de la señal, «Guardar encargo» responde «Indica cómo se ha cobrado la señal.» y no guarda. Sin tocarlo, guarda bien. Falta una prueba que lo reproduzca | Encargos |
| F4-H7 | Baja | Horas en UTC en dos sitios: el CSV de arqueos (09:20 en vez de 10:20) y la lista «Pago original» de Reembolso económico | Caja y Devoluciones |

Los siete están arreglados y probados en la rama, sin tocar QA ni producción: ver
[50 Arreglos del ensayo F4](50_ARREGLOS_ENSAYO_F4.md). F4-H1 necesita además una migración en el servidor.

Otras cosas vistas, sin fallo claro:

- La tabla de medios del arqueo muestra «Tarjeta 4,20 €» (lo cobrado, sin restar la devolución). El cuadre
  del datáfono sí da 2,00 €.
- La comprobación del cierre dice «documentos conciliados 0», aunque el día tuvo documentos.
- El QR fiscal de QA-A2 sale pendiente en cada venta. Ya se sabía (F1-03): el simulador solo está en QA-A1.

## Cuenta de pruebas

- Se reactivó para el ensayo y se cambió de cargo con SQL en QA.
- Para poner el cargo Cajero/a con su ficha hay que actualizar primero la membresía y después el perfil.
- A mitad del ensayo el propietario pidió desactivarla, y se desactivó. Se reactivó con su «Seguir ensayo F4».
- Al terminar quedó **desactivada**: perfil y membresía inactivos, su ficha inactiva y la entrada
  bloqueada. Tiene 0 sesiones y 0 tokens.
- La clave de un solo uso y el estado del navegador se borraron del equipo de trabajo.
