# Plan de la fase 6 del inventario: automatización

Preparado el 01/01/2027. Concreta la fase 6 de
[13_PLAN_DE_IMPLEMENTACION.md](13_PLAN_DE_IMPLEMENTACION.md#fase-6--automatización) con lo que hay hoy en el código y
en QA (solo lectura).

**Objetivo:** que el programa avise y prepare el trabajo, sin decidir por nadie. Una persona confirma todo lo que mueve
dinero o stock ([09_AUTOMATIZACION_IA.md](09_AUTOMATIZACION_IA.md#reglas), regla 1).

**Tamaño:** 3 entregas, en el orden del plan general: reposición → avisos → lector. El plan calculaba de 32 a 46 horas.

## Punto de partida (01/01/2027)

### Reposición ([INV-26](11_ERRORES_Y_RIESGOS.md#inv-26))

La cuenta está en `fuente.js`, en `sugerenciasPedido`:

- pide `consumo diario × (días hasta la entrega + 7)` menos el stock;
- **quita de la lista cualquier producto que esté en un pedido sin recibir**, aunque ese pedido sea pequeño o esté a
  medio recibir. Si se pidieron 2 cajas y hacen falta 6, no avisa;
- no resta lo que ya está comprometido en encargos sin entregar;
- redondea a cajas solo en el texto («2 cajas»), pero la cantidad que pasa al pedido no es múltiplo de la caja;
- no explica la cuenta.

La usan tres sitios: «Pide ya» en Pedidos a proveedor, la tarjeta «Pedir ya» del panel general y los informes.

### Lector de códigos ([INV-34](11_ERRORES_Y_RIESGOS.md#inv-34))

`EscanerCodigoBarras` usa `BarcodeDetector`. Si el navegador no lo tiene, dice «hoy solo funciona en Chrome para
Android» y pide escribir el código. **En iPhone (Safari) no existe `BarcodeDetector`**, así que en iPhone nunca lee.

### Avisos

- Ya hay avisos al móvil (`enviar-notificacion`, push web con la tabla `suscripciones_push`), pero solo salen cuando
  alguien hace algo en el programa: «Stock bajo», «Lote caducado»…
- No hay ningún resumen diario. Si nadie abre el programa, nadie se entera.
- En el servidor ya hay lo necesario para calcularlo: `stock_estado` (bajo mínimo), `inv14_lotes` (caducidades) e
  `inv28_mermas_pendientes` (mermas por aprobar). pg_cron, pg_net y Vault ya se usan en QA (VERI*FACTU fase 4).

## Las 3 entregas

| # | Entrega | Hallazgo | Tamaño | Riesgo | Toca la base |
|---|---|---|---|---|---|
| 1 | Reposición que resta lo pedido y explica la cuenta | INV-26 | Mediano | Medio | No |
| 2 | Resumen diario al móvil, por local | Avisos diarios | Mediano | Medio | Sí: tabla, funciones, tarea programada y una función de servidor nueva |
| 3 | Lector de códigos en iPhone y Android | INV-34 | Pequeño | Bajo | No |

### Entrega 1 · Reposición

Una sola pieza, `reposicionF6E1`, calcula para cada producto:

```
necesidad = consumo diario × (días hasta la entrega + días de seguridad)
          − (stock − reservado)
          − pendiente de recibir
```

- **Pendiente de recibir:** por cada pedido que no esté «Recibido», `pedido − recibido` de cada línea. Un pedido a medio
  recibir cuenta solo lo que falta.
- **Reservado:** lo que piden los encargos sin entregar (ni cancelados ni devueltos) que se entregan antes de la
  siguiente entrega del proveedor más los días de seguridad.
- **Mínimo:** si el producto tiene stock mínimo, la cobertura no baja de él.
- **Redondeo a caja:** si el producto tiene unidades por caja, la cantidad sube a cajas enteras. Esa es la cantidad que
  pasa al pedido.
- **Días de seguridad:** 7, como hoy.
- **Cuándo sale:** como hoy, cuando lo que hay (menos lo reservado) **más lo ya pedido** no llega al día siguiente de la
  entrega, o queda por debajo del mínimo.
- Si lo pedido ya cubre la necesidad, el producto **no** sale en «Pide ya», pero sí en una línea «Ya pedido, cubre»
  para que se vea por qué.
- Cada sugerencia lleva la explicación en palabras: «Gastas 2,5 kg al día. Hasta la entrega y 7 días de margen: 25 kg.
  Tienes 8 kg (2 para encargos). Ya pedidos: 10 kg. Faltan 9 kg: 1 caja de 10 kg (10 kg)».

**Pruebas:**
- las reglas con casos fijos (pedido parcial, pedido que cubre, encargo, mínimo, caja, sin consumo, elaborado);
- una simulación de 4 semanas con consumo diario, plazo de 3 días y recepciones parciales: nunca se queda sin stock y no
  pide dos veces lo mismo (lo comprado en 4 semanas se parece a lo consumido);
- las tres pantallas usan la pieza nueva.

**Marcha atrás:** volver a publicar la versión anterior del programa. No hay datos nuevos.

### Entrega 2 · Resumen diario

- Tabla `inv_avisos_diarios` por local: encendido (apagado por defecto), hora (8:00 de Madrid por defecto), último
  envío.
- Funciones para leer y guardar la configuración. Solo el Propietario y el Encargado la cambian.
- Una función que arma el resumen del local: productos bajo mínimo, lotes caducados o que caducan en 3 días, y mermas
  por aprobar. Solo números y hasta 3 nombres.
- Una tarea programada cada hora llama a una función de servidor nueva, `avisos-diarios`, con una clave guardada en Vault.
  La función envía **un solo aviso por local y día**, y solo si hay algo que contar, al Propietario y al Encargado del
  local. Marca el envío para no repetir.
- En la portada «Hoy», el Propietario y el Encargado ven «Resumen diario al móvil: apagado / a las 8:00» con un botón
  para encenderlo o apagarlo.

**Riesgo principal:** demasiados avisos. Por eso es uno al día como máximo, nada si no hay nada, y se apaga por local.

**Pruebas:** PGlite (permisos, resumen, un envío al día, hora de Madrid, nada si no hay nada, apagado), pruebas de la
función de servidor con transporte falso y la pantalla.

**Marcha atrás:** apagar por local; o el archivo de deshacer, que quita la tarea programada, las funciones y la tabla.

### Entrega 3 · Lector de códigos

- Si el navegador tiene `BarcodeDetector` con EAN-13, se usa como hoy (Android).
- Si no (iPhone, y algunos Android o navegadores de escritorio), se carga **solo entonces** una biblioteca de lectura
  guardada en el propio programa: ZXing (`@zxing/library` 0.23.0, licencia Apache 2.0, 108 KB comprimida). No se pide
  nada a otros servidores, así que la política de seguridad de la web no cambia.
- La lectura toma fotogramas del vídeo de la cámara. Para no leer mal, un código EAN o UPC debe tener bien el dígito de
  control y salir igual dos veces seguidas.
- El texto de «no se puede» cambia: solo si falla la cámara o no hay permiso.

**Pruebas:** la biblioteca lee un EAN-13 dibujado; la pantalla real lee un código de una cámara falsa con y sin
`BarcodeDetector`; el dígito de control rechaza lecturas malas. La prueba en un iPhone y un Android de verdad la tiene que
hacer el propietario: aquí no hay teléfonos.

## Fuera de esta fase

- Enviar el pedido al proveedor sin confirmar (no recomendado, documento 09).
- Previsión por día y hora (fase 7).
