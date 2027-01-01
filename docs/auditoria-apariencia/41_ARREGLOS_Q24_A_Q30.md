# 41 · Arreglos Q24 a Q30 · Lo que quedaba sin migraciones

Fecha: 01/01/2027. Estado: hecho en la rama `claude/determined-noether-ezmebw`. Falta publicarlo, y eso
necesita permiso. Q29 lleva una migración que está preparada y **sin aplicar**, como pediste: las migraciones y
producción quedan para cuando hagan falta.

No se tocó QA ni producción. Todo se midió en este equipo, con datos inventados.

Casi todo salió al probar las fases 1 a 5 en QA-A2 ([36 Prueba en QA](36_PRUEBA_QA_FASES_1_A_5.md)).

## En una frase

Cinco arreglos hechos con su prueba (Q24, Q25, Q26, Q28 y Q29). Uno se deja como está porque es a propósito
(Q27). La revisión de la fase 3 (Q30) encontró un fallo que había metido Q24; ya está arreglado.

| Nº | Qué pasaba | Qué hace ahora | Dónde |
|---|---|---|---|
| Q24 | Caja y el historial de arqueos no se podían exportar | Botón «Exportar CSV» en los dos | Programa |
| Q25 | Sin red al entrar salían dos tarjetas a la vez | Sale una sola: «Sin conexión con el servidor» | Arranque y entrada |
| Q26 | «Operación» y «Gestión», en el menú, medían menos de 48 px | Miden 48 px a 1440, 820 y 390 px | Hoja de estilos |
| Q27 | El borrador del TPV sigue después de recargar | Se deja así: es a propósito | — |
| Q28 | Al arrancar se guardaban listas en el servidor sin cambios | Sin cambios no se guarda nada | Programa |
| Q29 | La señal de un encargo solo se podía devolver entera | Se puede devolver una parte | Programa y migración sin aplicar |
| Q30 | Revisión de la fase 3, solo lectura | Hecha; un fallo encontrado y arreglado | Programa |

## Q24 · Exportar Caja y el historial de arqueos

- **Caja:** «Exportar CSV» junto a los movimientos del día. Baja `caja-AAAA-MM-DD.csv` con fecha, hora, tipo,
  concepto, categoría, medio de pago, importe, efecto en el efectivo y motivo.
- **Historial de arqueos:** «Exportar CSV» baja `arqueos-AAAA-MM-DD.csv` con fecha, hora, estado, base, esperado,
  contado, diferencia, notas y motivo de anulación.
- Las fechas van como «21/12/2026» y los importes con coma («4,50»), como los lee Excel en España. Las categorías
  y los medios de pago van con su nombre, no con el código interno.
- El botón solo sale si hay algo que exportar. Funciona sin red: el archivo se hace en el equipo.
- Prueba: `tests/rediseno/q24-exportar-caja-contract.mjs`.

## Q25 · Una sola tarjeta sin red

**Qué pasaba.** Al entrar sin red salía la tarjeta «Sin conexión con el servidor» del arranque y, encima, la del
segundo factor. Dos avisos para lo mismo.

**Arreglo.** El arranque marca su tarjeta (`data-la-sin-red`). Si está, el segundo factor no pone otra encima:
sigue comprobando en silencio hasta que vuelve la red. La barrera del segundo factor sigue cerrada igual.

- Prueba: `tests/rediseno/q25-una-tarjeta-sin-red-contract.mjs`.

## Q26 · «Operación» y «Gestión» a 48 px

Los botones del selector de espacios (en el menú y en el del móvil) miden ahora 48 px de alto, como el resto de
botones del menú. Medido en Chromium a 1440, 820 y 390 px.

- La hoja `la-apariencia.css` cambia de versión (`q24-20270101`).
- Prueba: `tests/rediseno/q26-selector-espacios-48-contract.mjs`.

## Q27 · El borrador del TPV después de recargar (se deja así)

No es un fallo. El pedido sin terminar se guarda en el equipo 24 horas para no perderlo si se cierra el
navegador o se va la luz (A06 y AP-2B). Si entra otra cuenta en el mismo equipo, se borra (H-40 y P08). Las
pruebas de esas reglas siguen en verde y se comprobó en Chromium.

## Q28 · Nada de guardar al arrancar si no hay cambios

**Qué pasaba.** Al arrancar, el programa vuelve a leer algunas listas del servidor. Al ponerlas en pantalla, las
daba por cambiadas y las volvía a guardar en el servidor, aunque fueran iguales.

**Arreglo.**

- **Clientes:** la lista leída se compara con la del equipo sin mirar el orden de los campos. Si es igual, no
  cambia nada y no se guarda. Si solo trae fichas del servidor, se apunta como ya guardada.
- **Productos:** la lista cargada se apunta como ya guardada. Así no sale como cambio la primera vez.
- Prueba: `tests/rediseno/q28-arranque-sin-escrituras-runtime.mjs`. Ejecuta las piezas reales del programa.
  Con el código de antes falla.
- No se ha visto en QA: hace falta reactivar la cuenta de pruebas y mirar las peticiones al arrancar.

## Q29 · Devolver solo una parte de la señal de un encargo (D-05)

**Qué pasaba.** La señal de un encargo solo se podía devolver entera.

**Arreglo en el programa.** En la ventana «Devolver anticipo» hay un campo nuevo, «Importe a devolver (€)». Sale
con la señal entera; se puede escribir menos.

- Admite «4,50» y «4.50». Si pasa de lo cobrado dice: «No puedes devolver más de lo cobrado: 10,00 €.»
- Si el importe es la señal entera, se hace la devolución de siempre.
- Si es una parte, el encargo sigue pendiente con la señal que queda. La parte devuelta queda anulada con su
  motivo y sale en la auditoría como «Devolver parte del anticipo».
- Si el cobro fue en efectivo, la devolución sale en el arqueo de la caja abierta.
- Cancelar o devolver después de una devolución parcial devuelve solo lo que queda.
- Si el servidor todavía no tiene la función nueva, dice «La devolución de una parte aún no está activada en el
  servidor. Puedes devolver la señal entera.» y no cambia nada.

**Migración (sin aplicar).** `supabase/migrations/20270101150000_q29_devolucion_parcial_senal.sql`. Añade la
función de servidor que devuelve una parte. Solo la pueden usar el Propietario y el Encargado. Comprueba el
importe, el motivo, el local y que no se devuelva más de lo cobrado. Si se pulsa dos veces, no devuelve dos
veces. Con su comprobación previa, su comprobación posterior y su deshacer en
`supabase/production-migrations/devolucion-parcial-senal/`.

**Pruebas.**

- `tests/rediseno/q29-devolucion-parcial-senal-pglite-contract.mjs`: la migración en una base local con las
  funciones de producción. 48 comprobaciones, también la previa, la posterior y el deshacer. Se probaron dos
  cambios malos a propósito (quitar el tope y quitar la comprobación de «ya devuelto») y la prueba los cazó.
- `tests/rediseno/q29-devolucion-parcial-senal-ui-contract.mjs`: la ventana y la lógica del programa.

**Falta.** Aplicar la migración en QA y ver la ventana en el navegador con la nube activa. Necesita tu permiso.

## Q30 · Revisión de la fase 3 (solo lectura)

Se revisaron las cuatro entregas de la fase 3 contra el código de hoy: 3A (nombres, dinero y fechas), 3B
(mensajes y ayudas), 3C (botones y filtros) y 3D (tablet, listas y vacíos).

| Entrega | Prueba | Resultado |
|---|---|---|
| 3A | `tests/rediseno/ap3a-nombres-dinero-fechas-contract.mjs` | Fallaba en 2. Ya pasa |
| 3B | `tests/rediseno/ap3b-mensajes-ayudas-contract.mjs` | Pasa |
| 3C | `tests/rediseno/ap3c-botones-filtros-contract.mjs` | Pasa |
| 3D | `tests/rediseno/ap3d-tablet-listas-vacios-contract.mjs` | Pasa |

**El fallo.** La prueba de 3A prohíbe los plurales con «(s)». La función de fechas del CSV de Q24 escribía
`.exec(s)`, y la prueba lo leía como uno de esos plurales. No era un texto de pantalla, pero la regla es la
regla: se cambió el nombre de la variable y la prueba pasa. Lo metió Q24; la revisión sirvió para esto.

**Lo que cada entrega dejó para mirar con datos grandes.** Se miró en Chromium con datos inventados: 200
clientes, 25 personas con turnos toda la semana y 3 encargos entregados, a 1440, 820 y 390 px.

- **Clientes con muchas fichas (3C):** se ven 8 y el resto por páginas. Sin scroll lateral.
- **Turnos con un equipo grande (3D):** la semana cabe en una línea y los 7 días en una fila, también a 820 px.
  Sin scroll lateral.
- **Enlaces de Encargos (3D):** «Ver encargos entregados (3)» mide 44 px. «Ver historial» no sale porque su
  lista está vacía, como pide la entrega.
- **Libro de IVA, Resultados, Caja y «Errores del sistema» (3A y 3B):** ya se vieron con datos de verdad en la
  prueba de QA de las fases 1 a 5. Sus fallos son Q4 a Q6 y Q13 a Q15 de [36](36_PRUEBA_QA_FASES_1_A_5.md), y
  están arreglados.
- 0 errores en la consola en los tres anchos.

## Versión y batería

- Programa: `q24-20270101`. Hoja de estilos: `q24-20270101`.
- Las pruebas nuevas están en el manifiesto de CI.
- La batería completa pasa entera (ver el recuento en el commit).

## Lo que queda (necesita tu permiso)

- Aplicar en QA las migraciones Q19, Q22 y Q29, y probar en el navegador fichar, dos turnos de caja y la
  devolución parcial de la señal.
- Ver Q28 en QA con la cuenta de pruebas.
- Publicar el programa.
