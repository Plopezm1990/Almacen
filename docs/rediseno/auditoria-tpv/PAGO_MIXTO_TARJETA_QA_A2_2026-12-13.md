# Cobro con tarjeta combinado con efectivo · QA-A2 · 13/12/2026

Es la primera vez que se prueba una misma cuenta pagada en parte en efectivo y en parte con
tarjeta, con la tarjeta aprobada o rechazada, y que se lleva hasta el arqueo y el cierre de la
caja.

## Cómo se hizo

- **Dónde:** vista previa `deploy-preview-254`, que apunta a QA y lleva el mismo código que
  `release`.
- **Empresa, local, terminal y caja:** QA-EMP-A, «Local recuperado» (QA-A2), terminal
  «QA PR244 terminal válido 20261210» y caja «QA caja A2».
- **Entrada:** cuenta de pruebas Propietario (`pm07.smoke@qa.invalid`) con una contraseña
  temporal aleatoria. Al acabar se cambió por otra que nadie conoce y se borraron los archivos
  locales.
- **Tarjeta:** simulador de QA-A2 (`abc_qa_a2_resolver_tarjeta`). No se movió dinero real.
- **Flujo en pantalla:** «Sala / restaurante», pedido de «Agua 50 cl (QA)», «Guardar pedido» y
  «Enviar pedido a preparación». Después se usa el bloque «Cobro · F4»: «Cobrar efectivo» por una
  parte y «Completar pago mixto con tarjeta» por el resto.
- **Sesión de caja:** `52d60065…`, abierta con fondo de 0 € para esta prueba y cerrada al final.
- **QA-A1:** no se tocó. Antes y después tiene 98 pagos con la misma huella (`269370974a89…`),
  las mismas sesiones (13 CERRADA_FINAL y 1 CIERRE_PROVISIONAL) y 125 efectos.

## Resultado

| Paso | Qué se hizo | Resultado en el servidor |
|---|---|---|
| Venta 1 (2,97 €) | 1,00 € en efectivo y después tarjeta por el resto | Pago EFECTIVO 1,00 € CONFIRMADO. El servidor calculó el resto, 1,97 €, y la tarjeta quedó pendiente |
| | Con la tarjeta pendiente | La pantalla no deja iniciar otro cobro («Existe un intento pendiente…»). El cierre de caja queda bloqueado por `EFECTOS_PENDIENTES` y `PAGOS_PENDIENTES` |
| | «Aprobar tarjeta simulada» | TARJETA 1,97 € CONFIRMADO. Pagado 2,97 €, pendiente 0 € |
| | Servir y «Cerrar cuenta pagada» | Cuenta CERRADA, cobro COMPLETADO, venta fiscal de 2,97 € CERRADA y registro fiscal confirmado |
| Venta 2 (1,98 €) | 0,50 € en efectivo y tarjeta por 1,48 € | Efectivo CONFIRMADO; tarjeta pendiente |
| | «Rechazar tarjeta simulada» | TARJETA 1,48 € RECHAZADO. Siguen pendientes 1,48 €. Se vuelve a poder cobrar |
| | Resto en efectivo: entrega 2,00 € | EFECTIVO 1,48 € CONFIRMADO, recibido 2,00 € y cambio 0,52 €. Cuenta CERRADA y cobro COMPLETADO. Ningún pago duplicado |
| Arqueo | Contado 2,98 € | Esperado 2,98 € (1,00 + 0,50 + 1,48). Tarjeta 1,97 €: la rechazada no cuenta. Diferencia 0 |
| Cierre | Iniciar, provisional con 2,98 €, ensayo C12 y finalizar | C12 `APTO_CIERRE` y sesión **CERRADA_FINAL**. 0 pagos pendientes. Los 2 efectos de pago acabaron COMPLETADO |

Capturas en `evidencias/pago-mixto-tarjeta-2026-12-13/`.

## Lo que se encontró

1. **PM-1 · Si se cierra la página mientras dice «Procesando…», la venta se queda sin documento
   fiscal hasta el cierre de caja.** **Corregido** (ver «Corrección de PM-1 y PM-2»).
   - **Qué pasa:** tras «Cobrar efectivo», la pantalla hace varias llamadas al servidor una
     detrás de otra. Confirma el pago, relee el estado, cierra la cuenta, emite el documento
     fiscal, prepara el QR y sincroniza el stock.
   - **Lo medido:** en la venta 2, el servidor completó el cobro en ~1 s y cerró la cuenta. A los
     9 s la pantalla seguía en «Procesando…». La prueba cerró la página en ese momento y el
     documento fiscal no se llegó a emitir.
   - **Qué hace el sistema:** la pantalla de cierre de caja lo detecta («Ventas cobradas sin
     documento fiscal (1)») y no deja cerrar hasta emitirlo. «Emitir documento pendiente» lo
     emitió (registro fiscal confirmado a las 16:19) y el cierre siguió con normalidad. **No se
     pierde nada**, pero el documento sale tarde.
   - **Relación:** es el mismo problema de tiempo que H-32.
   - **Propuesta:** avisar con claridad de que no se cierre la página mientras se emite, o
     emitir el documento en el servidor junto con el cierre de la cuenta. Hay que decidirlo.
2. **PM-2 · La pantalla tarda en reflejar el pago parcial.** **Corregido** (7,2 s → 4,6 s). A los 7 s de «Cobrar efectivo», el
   bloque de cobro seguía mostrando «Confirmado 0,00 € / Pendiente 2,97 €» y no ofrecía
   «Completar pago mixto con tarjeta». Al recargar ya mostraba 1,00 € y 1,97 €. Es la misma causa
   que PM-1.
3. **PM-3 · Texto inexacto.** Al pulsar «Cerrar cuenta pagada» con el pedido sin servir, el
   aviso dice «Efectivo confirmado, pero la cuenta sigue abierta…», aunque el último cobro fue con
   tarjeta. Debería decir «Cobro confirmado…».
4. **PM-4 · Importes con punto en lugar de coma.** Algunos importes salen como «€1.97». Pasa en
   la tarjeta simulada pendiente, en «Ventas cobradas sin documento fiscal» y en el cierre
   provisional («Esperado por el servidor: €2.98»). El resto de la pantalla usa «€2,97».
5. **PM-5 · El arqueo no muestra el contexto.** En «Contexto del arqueo» aparecen
   «Local —», «Caja Pendiente» y «Terminal No disponible», aunque el terminal estaba asignado y
   el arqueo se guardó con su terminal y su sesión. Es solo informativo.

## Corrección de PM-3 y PM-4 (13/12/2026)

- **PM-3:** los dos avisos dicen ahora «Cobro confirmado, pero la cuenta sigue abierta: …». El
  aviso de pago parcial en efectivo («Efectivo confirmado. Saldo restante…») no cambia, porque
  ese sí es siempre efectivo.
- **PM-4:** los importes del bloque de cobro, del arqueo y del cierre de caja usan `fmt`, igual
  que el resto de la pantalla («€1,97»). Afecta a:
  - la tarjeta simulada pendiente;
  - las ventas sin documento fiscal;
  - el esperado, el fondo, las entradas y las salidas del cierre provisional;
  - el resultado del ensayo C12;
  - los mensajes de apertura de la sesión, del cierre provisional, del saldo restante y de la
    propina;
  - las monedas del resguardo del arqueo.
- **Archivos:** `fuente.js` y su espejo.
- **Prueba:** casos PM-3 y PM-4 en `tests/rediseno/p06-propina-cambio-contract.mjs`, que fallan
  con el código anterior. Se han actualizado `pm08/frontend-contract`, `h52-historial-refresca`
  y `cfg/h38b-h24-ui-runtime` (B2 pinta ahora «€5,00» y «€7,50»). Batería local: 370/371.

## Corrección de PM-1 y PM-2 (13/12/2026)

**Qué se midió.** En la vista previa del PR #255, un cobro parcial en efectivo hacía 23 consultas al
servidor, una detrás de otra (~0,3 s cada una), y tardaba **7,2 s**. Se repetían la comprobación del
terminal y de la caja (3 consultas) y la lectura del estado del cobro (6 consultas en serie, dos
veces por cobro).

**Qué se cambió** (en `fuente.js` y su espejo; sin migraciones):

- **PM-2:**
  - las lecturas del estado del cobro van en paralelo;
  - la lectura directa de pagos queda solo como respaldo, porque el servidor ya manda la lista
    completa;
  - el cobro reutiliza el terminal que se acaba de comprobar;
  - la caja de la sesión se consulta a la vez que se inicia el cobro;
  - la pantalla muestra «Registrando el cobro en el servidor…» al pulsar;
  - cuando el pago es completo, la pantalla lo muestra en cuanto el servidor lo confirma, antes de
    cerrar la cuenta y emitir el documento.
- **PM-1:**
  - antes de cerrar la cuenta, el navegador anota que la emisión del documento está pendiente, y
    borra la nota al emitirlo. Vale para el cobro normal y para «Cerrar cuenta pagada»;
  - al volver a abrir el TPV, se emiten los documentos anotados. La emisión no se duplica porque es
    idempotente por cuenta y checkout. Las notas caducan a los 3 días; después la venta se detecta
    en el cierre de caja, como antes;
  - mientras se cobra, el navegador pide confirmación antes de salir o recargar;
  - no se ha cambiado el servidor. La opción de emitir el documento en el servidor (D-PM-1) sigue
    disponible si se quiere más adelante; hoy ya no hace falta para no perder documentos.

**Prueba en QA-A2** (vista previa del PR #255, sesión `2c98bb96…` abierta con fondo 0):

| Caso | Resultado |
|---|---|
| Cobro parcial de 1,00 € en efectivo | **7,2 s → 4,6 s.** Las 4 lecturas del estado salen a la vez |
| Recargar la página mientras se cobra | El navegador pidió confirmación (`beforeunload`) |
| Cobro completo (1,47 €): la pantalla muestra el pago | A los 4,7 s: «Confirmado 2,97 € · Pendiente 0,00 €. Efectivo confirmado. Cerrando la cuenta y emitiendo el documento fiscal. No cierres esta pantalla.» |
| Cerrar la página en ese momento (dos veces, checkouts `3bd2d88f…` y `0b17134f…`) | Cuenta CERRADA y **sin documento**, como en PM-1 |
| Volver a abrir el TPV | «Se ha emitido el documento fiscal de una venta cobrada que había quedado pendiente.» **1 documento** por venta, nota borrada y cierre sin bloqueos ([captura](evidencias/pago-mixto-tarjeta-2026-12-13/9-pm1-documento-reanudado.png)) |
| Venta normal (2,97 € con 5 € entregados), sin cerrar la página | Pago visible a los 5,2 s; documento `QA-A2-PR244-10` emitido 2,2 s después de completar el cobro; sin notas pendientes ([captura](evidencias/pago-mixto-tarjeta-2026-12-13/10-pm2-venta-completa.png)) |
| Cierre de la caja | Esperado 8,91 € (ya con coma, PM-4), contado 8,91 €, C12 APTO_CIERRE, sesión CERRADA_FINAL, 0 pagos pendientes |

QA-A1 sigue igual: 98 pagos, huella `269370974a89161a8d59534938d4bae0`, sesiones
`CERRADA_FINAL:13,CIERRE_PROVISIONAL:1`.

**Pruebas automáticas:**

- Casos PM-1 y PM-2 en `tests/rediseno/p06-propina-cambio-contract.mjs`. Fallan con el código
  anterior e incluyen las notas en un `localStorage` simulado.
- Actualizados `tests/cfg/cobro-lectura-static-contract.mjs` y `cobro-lectura-runtime.mjs`. El
  caso G2 se divide en dos:
  - si el servidor no manda la lista de pagos y la lectura directa falla, se devuelve error;
  - si el servidor la manda, la lectura directa no hace falta.
- Batería local: 370/371.

**Límites:**

- La nota está en el navegador. Si la venta se cobró en otro equipo o se borran los datos del
  navegador, el documento pendiente lo sigue detectando el cierre de caja («Emitir documento
  pendiente»).
- El cobro tardaba unos 4–5 s. Más de 1 s era `abc_recuperar_cuenta`, en el servidor. Se
  redujo en la segunda y la tercera tanda (abajo).

## Cobro más rápido y ticket sin abrirse solo (13/12/2026, segunda y tercera tanda)

Peticiones: «reducir ese tiempo» y que el ticket «no salga en la pantalla pero sí se quede
guardado» y se pueda imprimir. El propietario autorizó hacer lo necesario, también en el
servidor. Todo está en el PR #255, probado en QA-A2 y **publicado el 13/12/2026** (ver «Publicación» al final).

### Servidor

Migración `20261213120000_pm2_zona_horaria_sin_catalogo_lento.sql`.

- **Causa:** dos funciones comprobaban la zona horaria consultando `pg_timezone_names`. Esa
  vista lee el catálogo de zonas del sistema en cada llamada y tarda unos 400 ms. Las usan
  abrir cuenta, recuperar cuenta y la tarifa vigente.
- **Arreglo:** la lista de zonas se copia una vez a una tabla privada
  (`private.abc_zonas_horarias_conocidas`, 1196 zonas, sin acceso para `anon` ni
  `authenticated`). Una función nueva, `private.abc_zona_horaria_valida`, mira esa tabla y, si
  la zona no está, consulta la vista como antes.
- **Cómo se cambian las funciones:** se sustituye una sola línea. Se comprueba la huella md5
  antes y después del cambio y, si no coincide, la migración se detiene sin cambiar nada:
  - `private.abc_resolver_operating_day_contexto`: `03c87661…` → `ee991d31…`
  - `private.abc_tarifa_horario_vigente`: `dc940b3c…` → `8ba3974b…`
- **Copias de seguridad:** las definiciones anteriores están en
  `ensayo-pm2-zona-horaria/`. Son iguales en QA y en producción (comprobado en producción
  solo con SELECT).
- **Prueba:** `tests/rediseno/pm2-zona-horaria-pglite-contract.mjs`, 12 comprobaciones.
- **Resultado en QA:** `abc_tarifa_horario_vigente` pasa de 486 ms a 14 ms;
  `abc_recuperar_cuenta`, de unos 1048 ms a 400–600 ms.
- **Producción:** aplicada el 13/12/2026 al publicar, con autorización expresa.

### Pantalla (`fuente.js` y su copia)

- Más lecturas a la vez:
  - el vínculo del terminal con la caja se pide junto con el terminal;
  - la cuenta y el estado del cobro se piden a la vez;
  - al guardar la venta se piden a la vez el terminal, el catálogo y las modalidades. La
    modalidad solo se pide si no hay una venta pendiente.
- **El terminal se recuerda 10 s.** Una venta rápida pedía el mismo contexto de terminal y
  caja tres veces seguidas. Ahora se reutiliza el último contexto válido del mismo usuario y
  terminal durante 10 s.
  - Se olvida al abrir la caja, al iniciar, confirmar, reabrir o finalizar el cierre, y tras
    cualquier rechazo del servidor.
  - Cada operación del servidor vuelve a comprobar el terminal y la sesión. Por eso, un
    contexto caducado solo puede provocar un rechazo, nunca un cobro en otra caja.
- **Menos esperas al terminar:**
  - la configuración fiscal se pide mientras se cierra la cuenta;
  - el refresco de stock (nueve lecturas, unos 2 s) ya no se espera, porque no cambia el
    cobro ni el ticket;
  - el resultado se muestra antes de leer el estado fiscal.
- **Sin lecturas repetidas durante «Cobrar ahora».** Cada paso cambiaba la versión del pedido y
  hacía releer el estado del cobro (cuatro consultas) en medio de la venta. Ahora se lee una
  sola vez, al terminar.

### Tiempos medidos en la vista previa del PR #255 contra QA-A2

| Caso | Antes | Ahora |
|---|---|---|
| Venta rápida («Cobrar ahora», 0,99 € en efectivo) | 10,0 s | **5,6 · 6,7 · 6,9 · 7,4 s** (mediana unos 6,8 s) |
| Cobro parcial en efectivo de una cuenta | 7,2 s | unos 3,7 s |
| Cobro completo de una cuenta: pago visible | 5,2 s | 3,4 s |

Lo que queda son 13 llamadas al servidor, cada una de 0,2 a 0,6 s y cada una dependiente de la
anterior:

- abrir la cuenta, crear el pedido, añadir la línea, confirmar la línea y completar la venta;
- recuperar la cuenta, preparar el checkout, leer el estado, iniciar y confirmar el efectivo;
- cerrar la cuenta, emitir el documento y preparar el QR.

En producción, mientras la fiscalidad C07-D no esté activa, la emisión y el QR no se hacen. Eso
ahorra entre 0,6 y 0,8 s.

**Para bajar de unos 4 s** había que juntar esas llamadas en una sola operación del servidor.
Se hizo en la cuarta tanda (ver más abajo).

### Ticket

- **La venta rápida ya no abre el ticket sola.** Queda guardado en el historial y en la
  pantalla aparecen «Ver ticket» e «Imprimir ticket», con el texto «El ticket queda guardado en
  el historial de ventas.».
- **«Imprimir ticket»** abre el ticket solo mientras se imprime y lo cierra al terminar
  (`afterprint`). Hay un botón igual en el cobro de una cuenta, junto a «Ver ticket con QR».
- **Fallo que ya existía:** el ticket solo se pintaba dentro de la pantalla del historial, así
  que «Ver ticket» fuera de ella no abría nada. Corregido.
- **Prueba en la vista previa:**
  - sin ventana abierta tras cobrar;
  - «Imprimir ticket» abre el ticket y llama a imprimir una vez;
  - al terminar de imprimir, el ticket se cierra;
  - «Ver ticket» lo abre.

### Cierre y limpieza

- **Sesión de QA-A2 abierta para estas pruebas (`67d983ba…`):** 16 pagos y 16,83 € en
  efectivo. Cierre provisional con 16,83 € contados, ensayo C12 correcto y sesión
  CERRADA_FINAL.
- **QA-A1 sin cambios:** 98 pagos, huella `269370974a89161a8d59534938d4bae0`, sesiones
  `CERRADA_FINAL:13,CIERRE_PROVISIONAL:1`.
- **Contraseña temporal de prueba:** se cambió de nuevo por una desconocida y se borraron los
  ficheros locales.
- **Batería local:** 371/372. Solo falla `tests/netlify-publish-boundary.mjs`, que necesita
  Tailwind y no está instalado aquí.

## Venta rápida en efectivo en una sola operación del servidor (13/12/2026, cuarta tanda)

### Servidor

Migración `20261213130000_pm2_venta_rapida_efectivo_una_operacion.sql`. Aplicada en QA y, al publicar, en producción.

- **Función nueva `abc_venta_rapida_efectivo`.** Hace en una sola llamada, dentro de una
  transacción, lo que antes eran unas 13 llamadas. Usa las mismas funciones públicas de
  siempre, en el mismo orden:
  - abrir cuenta, crear pedido, añadir líneas y confirmarlas;
  - completar la venta rápida;
  - preparar el checkout, iniciar el cobro en efectivo y confirmarlo;
  - cerrar la cuenta.
- **No cambia ninguna regla.** Los permisos, la caja abierta, el cálculo del total y del cambio
  los siguen haciendo las funciones de siempre. Las 11 funciones que usa son idénticas en QA y
  en producción (comprobado con solo lectura).
- **No se cobra dos veces.**
  - La llamada lleva un identificador de operación. Si se repite, devuelve la misma venta sin
    crear nada nuevo.
  - Cualquier error deshace toda la venta: no queda cobro, ni cuenta, ni pedido.
- **Permisos:** solo pueden llamarla los usuarios con sesión iniciada; los anónimos, no.
- **Prueba nueva:** `tests/rediseno/pm2-venta-rapida-efectivo-pglite-contract.mjs`, con 24
  comprobaciones. Cubre el orden de las llamadas, la repetición, los errores con vuelta atrás y
  los permisos.

### Pantalla

- **Al pulsar «Cobrar ahora» en efectivo**, el TPV usa primero la operación única.
- **Usa el camino de siempre** si:
  - la función no existe en el servidor (por ejemplo, en producción antes de aplicar la
    migración);
  - alguna línea lleva configuración A04;
  - hay una venta del camino de siempre a medias.
- **Si no llega la respuesta**, guarda los identificadores. Al volver a pulsar se repite la misma
  operación y no se cobra dos veces.
- **Si el servidor rechaza la venta**, avisa con «No se ha cobrado nada».
- **Prueba nueva:** `tests/rediseno/pm2-venta-rapida-efectivo-ui-runtime.mjs`. Prueba la función
  real de los dos archivos con 10 casos.
- **Con tarjeta o pago mixto** se sigue usando el camino de siempre.

### Tiempos medidos en la vista previa del PR #255 contra QA-A2

| Venta rápida en efectivo (1 agua, 5 € recibidos) | Antes (tercera tanda) | Ahora |
|---|---|---|
| Hasta «Venta rápida completada» | 5,6 – 7,4 s (unos 6,8 s) | **2,8 · 2,6 · 4,1 · 3,9 s** (unos 3,4 s) |
| Llamada de la venta y el cobro | 13 llamadas seguidas | **1 llamada** (0,8 – 1,6 s) |

Después de esa llamada solo quedan la emisión del documento fiscal y el QR de QA. En producción
no se hacen mientras la fiscalidad C07-D no esté activa.

### Comprobaciones en QA-A2

- **4 ventas:**
  - cada una con 1 cobro en efectivo CONFIRMADO, el checkout COMPLETADO y la cuenta CERRADA;
  - documento fiscal emitido en las 4;
  - el ticket no se abre solo, y «Imprimir ticket» y «Ver ticket» funcionan.
- **Repetición de la primera venta con el mismo identificador:** devuelve `replayed: true` y la
  misma cuenta, y sigue habiendo 1 solo cobro.
- **Efectivo insuficiente (0,50 €):** error `efectivo_insuficiente` y no queda nada guardado.
- **Cierre:**
  - sesión `d0f31c49…` con 3,96 € contados;
  - ensayo C12 correcto y sesión CERRADA_FINAL.
- **QA-A1 sin cambios:** 98 pagos, huella `269370974a89161a8d59534938d4bae0`.
- **Contraseña temporal:** se cambió de nuevo por una desconocida y se borraron los ficheros.
- **Batería local:** 373/374. Solo falla `tests/netlify-publish-boundary.mjs` (falta Tailwind
  aquí).

### Publicación (13/12/2026, autorizada por el propietario)

- **Producción, antes de aplicar:** las dos funciones de la zona horaria tenían la huella
  esperada y la función nueva no existía. Comprobado solo con lectura.
- **Migraciones aplicadas en producción:** `20261213120000` y `20261213130000`.
- **Después de aplicarlas:**
  - las huellas son iguales que en QA (`ee991d31…`, `8ba3974b…` y `4eb14b86…`);
  - la tabla de zonas tiene 1196 nombres;
  - la función nueva la pueden usar los usuarios con sesión, y los anónimos no.
- **PR #255 fusionado en `release`** (`4fe8284f`).
- **Web publicada:** el `fuente.js` publicado es igual que el de `release`, y la página carga
  sin errores nuevos. Solo sale el aviso CSP de un script en línea, que ya aparecía en las
  publicaciones anteriores.

## Lo que queda abierto

- Esto prueba la combinación efectivo + tarjeta **con el simulador**. Sigue sin demostrarse que
  el simulador funcione sin bloqueos junto a un trabajador de pagos real (límite de H-27).
- En QA-A2 quedan 2 avisos de cocina (`KITCHEN_COMANDA`) de estas ventas. Desde el 13/12 ya no
  bloquean el cierre (F1-06). Se dejan como están.
