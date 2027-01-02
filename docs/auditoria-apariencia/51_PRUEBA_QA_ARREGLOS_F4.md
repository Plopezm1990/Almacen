# 51 · Prueba en QA de los arreglos del ensayo F4

Fecha: 02/01/2027. Local: QA-A2. Programa: la rama `claude/determined-noether-ezmebw`
(`fuente.js?v=f4fix-20270102`), servida en local contra la base de QA. **Producción no se ha tocado.**

Arreglos probados: [50 Arreglos del ensayo F4](50_ARREGLOS_ENSAYO_F4.md). Ensayo de partida:
[49 Ensayo de un día completo](49_ENSAYO_DIA_COMPLETO_QA.md).

## En una frase

Los siete arreglos funcionan en QA-A2. Dos salieron mal a la primera (F4-H2 y un fallo nuevo, F4-H8). Los dos se
arreglaron con su prueba y se volvieron a probar en QA-A2. El día se cerró con diferencia 0,00 €.

## Qué se hizo en QA

1. Foto de partida de QA (funciones, recuentos de QA-A1 y QA-A2, sesiones de caja abiertas).
2. Migración `f4_h1_venta_rapida_sin_ruta` aplicada en QA. Después: 1 y 2 marcas F4-H1 en las dos funciones, solo
   `postgres` puede ejecutarlas y el disparador sigue puesto.
3. Cuenta de pruebas activada como Cajero/a en QA-A2. Más tarde, como Propietario para servir la mesa y hacer el
   encargo, el arqueo y el cierre. Al final, otra vez como Cajero/a para fichar la salida con su ficha.
4. Prueba en el navegador (abajo).
5. Cuenta desactivada y bloqueada como estaba. Ficheros con su contraseña borrados.
6. Foto final y comparación.

## Resultado por arreglo

| Código | Cómo se probó | Resultado |
|---|---|---|
| F4-H1 | Cajero/a: venta rápida de café con leche y cruasán (sin ruta a cocina), 2,64 € en efectivo con 5 € | **Bien.** «Venta rápida completada», cambio 2,36 €. Cuenta CERRADA, líneas SERVIDA y ninguna comanda nueva |
| F4-H2 | Cajero/a: mesa con tostada y agua; se cancela el agua antes de enviar | **Fallaba.** El cobro seguía en 3,19 €, también al recargar. **Arreglado** (ver abajo): ahora 2,20 € |
| F4-H3 | Cajero/a: venta rápida de tostada con tarjeta; se recarga la página antes de «Cobrado en el datáfono» | **Bien.** «Venta rápida completada … tarjeta. Venta cerrada. El ticket está en el historial de ventas.» |
| F4-H4 | Cajero/a: «Cancelar pedido» sin motivo y con motivo | **Bien.** Sin motivo no sale el aviso de permiso; con motivo sale |
| F4-H5 | Cajero/a y Propietario: la misma mesa enviada a preparación | **Bien.** El Cajero/a no ve «Iniciar preparación» y ve «Cocina o un cargo con permiso marca estas líneas». El Propietario sí ve el botón, sin la nota, y sirve la línea |
| F4-H6 | Propietario: encargo con señal de 5,00 €, tocando el desplegable de Tarjeta a Efectivo | **Bien.** Se guarda a la primera. Un solo encargo y una sola señal, en efectivo |
| F4-H7 | Propietario: CSV de caja, CSV de arqueos y «Pago original» en Reembolso económico | **Bien.** Todo en hora de Madrid: la señal cobrada a las 10:26 UTC sale a las 11:26 |
| F4-H8 (nuevo) | Cajero/a: «Enviar pedido a preparación» con una línea cancelada | **Fallaba.** Salía «Una línea cambió de estado y ya no puede confirmarse». **Arreglado** (ver abajo): se envía |

## F4-H2 · Segundo arreglo

**Qué pasaba.** El primer arreglo vuelve a leer el cobro del servidor. Pero antes de enviar el pedido el servidor aún
no tiene venta, y la pantalla calcula el total con las líneas del pedido. Sumaba también las canceladas.

**Arreglo.** El total de un pedido sin enviar no cuenta las líneas canceladas (`totalPedidoVigenteF4H2`). Prueba nueva
en `tests/rediseno/f4-fix-pantalla-contract.mjs`: primero en rojo, después en verde.

## F4-H8 · Enviar un pedido con una línea cancelada

**Qué pasaba.** Al enviar, la pantalla confirma cada línea sin confirmar. Una línea cancelada no se puede confirmar, así
que paraba con error. El servidor ya no cuenta las líneas canceladas al enviar y solo envía las confirmadas.

**Arreglo.** La pantalla salta las líneas canceladas al confirmar. La línea cancelada sigue cancelada. Una línea en
otro estado raro sigue parando con el mismo error. Prueba nueva en el mismo fichero: ejecuta el código real del envío
con el servidor simulado. Primero en rojo, después en verde.

No se ha ampliado ningún permiso.

## Cierre del día

- Arqueo: esperado 59,84 € (fondo 50,00 € + 2,64 € + 2,20 € + señal 5,00 €), contado 59,84 €. Cuadra.
- Cierre: «Iniciar cierre», «Confirmar cierre provisional» con 59,84 €, «Comprobar cierre» (lista para cerrar, sin
  bloqueos) y «Finalizar cierre». Sesión **CERRADA_FINAL**, diferencia 0,00 €, terminal liberado.
- Fichaje: entrada 10:59 y salida 11:35 (36 min).

## Cómo quedó QA

| Dato | Antes | Después | Por qué |
|---|---|---|---|
| QA-A1: pagos, operaciones de caja, arqueos, comandas | 98 · 95 · 7 · 111 | 98 · 95 · 7 · 111 | Sin cambios |
| Sesión de QA-A1 en cierre provisional | Sí | Sí, igual | No se tocó |
| QA-A2: pagos | 74 | 77 | Venta rápida en efectivo, venta rápida con tarjeta y la mesa |
| QA-A2: operaciones de caja | 89 | 93 | Fondo, dos cobros en efectivo y la señal |
| QA-A2: arqueos | 10 | 11 | El arqueo del cierre |
| QA-A2: comandas | 35 | 36 | La tostada de la mesa (las ventas rápidas no crean comanda) |
| Encargos · señales | 13 · 14 | 14 · 15 | El encargo F4FIX-ENC-1 |
| Cuentas de QA-A2 abiertas en la prueba | — | 0 | Todas cerradas |
| Cuenta de pruebas | Desactivada, bloqueada hasta 2100 | Igual | Se desactivó al terminar |

## Observaciones (no son fallos nuevos)

- **Cuadre del datáfono.** Pide 4,20 € porque suma todo el día, también el ensayo de esta mañana: 6,40 € cobrados
  menos 2,20 € devueltos. La nota del arqueo dice «cuadrada en el datáfono (2,20 €)», pero en pantalla salió
  «el datáfono marca 2,00 € menos». Es solo una comprobación en pantalla: no cambia el arqueo de efectivo. Con un solo
  turno al día cuadra. Con dos turnos y un datáfono que no se cierra entre turnos, conviene que el propietario decida
  si el cuadre debe ser por turno o por día.
- **QR fiscal de QA-A2.** Sale pendiente en cada venta. Ya se sabía (F1-03): el simulador solo está en QA-A1.
- **«Documentos conciliados 0»** en la comprobación del cierre. Ya anotado en el doc 49.

## Pruebas y batería

- `tests/rediseno/f4-fix-pantalla-contract.mjs`: casos nuevos de F4-H2 (total sin líneas canceladas) y F4-H8 (envío
  con línea cancelada), en fuente.js y en el espejo.
- Siguen en verde las pruebas vecinas del envío: H-22 y A05.2.
- Batería completa: 597 de 597.

## Qué falta

1. Publicar: la migración F4-H1 en producción (con su previa, su posterior y su deshacer) y después el programa.
   Necesita permiso. Preparado: ver el [doc 52](52_PREPARAR_PUBLICACION_F4.md).
2. Que el propietario decida si el cuadre del datáfono debe ser por turno o por día.
