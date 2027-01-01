# Avance de los arreglos

## Entrega 5 · Llega a todos los equipos y se puede volver atrás · publicada el 26/12/2026

Arregla A14, A15, el historial de A19 y A31.

Probada en QA-A2 y publicada en producción el 26/12/2026. Trae **una migración nueva que solo lee**: `supabase/migrations/20261230100000_apar5_apariencia_historial.sql`. Está aplicada en QA y en producción (26/12/2026). Para quitarla está `supabase/production-migrations/apariencia/RAP5_deshacer_apar5_historial.sql`, que borra solo esa lectura. El historial que ya guarda el servidor no se toca. Mientras la migración no esté, el programa funciona igual y la lista de cambios dice «Los cambios anteriores todavía no están disponibles.»

### Qué cambia para quien usa el programa

- **Los demás equipos ven el cambio en menos de un minuto (A14).** Cada equipo pregunta al servidor cada 30 segundos si la apariencia ha cambiado, y también al volver a la pestaña o a la ventana. Si no ha cambiado, no repinta nada. Con la pestaña escondida no pregunta.
- **Nunca cambia en mitad de un cobro (A14).** Mientras hay productos en la cuenta de la caja o se está guardando el pedido, la caja lo avisa y la apariencia espera. Al terminar el cobro se pone la nueva. Tampoco cambia con la ventana «Apariencia de la empresa» abierta ni durante «Probar en el programa».
- **Sin conexión o al arrancar se ve la última apariencia de esa empresa (A15).** Cada equipo guarda una copia por empresa de la última apariencia confirmada por el servidor. Al arrancar la pone enseguida, antes de que conteste el servidor. Sin conexión, usa la copia. Al cambiar de empresa, pone la copia de la nueva empresa o Órbita; nunca la de otra empresa. Si el servidor dice que la empresa ya no tiene apariencia, se borra la copia. La pantalla de entrada, antes de elegir empresa, sigue en Órbita.
- **Cambios anteriores (A19).** La ventana tiene un bloque nuevo al final, «Cambios anteriores», con los 10 últimos cambios: una muestra pequeña de los colores, el diseño y los colores, la fecha y quién lo hizo. El que está puesto dice «Ahora». Los demás tienen «Volver a esta». Pulsarlo carga ese cambio en la ventana y en la vista previa, sin guardarlo: hay que pulsar «Usar en toda la empresa» para quedárselo. Así se recupera un cambio de hace tres guardados.
- **«Volver a la apariencia original» (A19).** Debajo de la lista. Carga Órbita con sus colores en la ventana, igual: se guarda solo al pulsar «Usar en toda la empresa».
- **Quién ve la lista (A19).** Solo quien puede cambiar la apariencia, y solo la de su empresa. El servidor lo comprueba. A un cargo sin ese permiso no le sale el bloque. La lista enseña el nombre de la persona, nunca su identificador interno.
- **La esfera de Órbita sigue el color del negocio (A31).** Con colores propios o con una paleta, la esfera, sus puntos y sus anillos de la portada salen con el color del negocio. Con Órbita y sus colores, la esfera sigue como siempre. Con «reducir movimiento» del sistema, no se mueve.

### Diferencias con el plan

- **La caja avisa del cobro.** Para A14 hacía falta saber cuándo hay un cobro en marcha. Es un cambio de 10 líneas en `fuente.js` (y su copia legible): la caja pone una señal mientras hay productos en la cuenta o se guarda el pedido. El plan no nombraba `fuente.js`.
- **El historial no guarda directamente.** «Volver a esta» y «Volver a la apariencia original» cargan el cambio en la ventana. Así se ve antes de usarlo y sirven el aviso de cambios sin guardar y la comprobación de que nadie lo ha cambiado a la vez.
- **Cada 30 segundos y al volver.** El plan decía «menos de un minuto». En Chromium, el cambio hecho «desde otro equipo» llegó en 24 segundos sin tocar nada.
- Si el servidor tarda o falla al leer la lista, sale «No se ha podido cargar la lista de cambios. Comprueba la conexión.» con «Volver a intentar».

### Cómo se ha comprobado

**Pruebas automáticas nuevas** (entran en la CI). Antes de cada arreglo fallaban; ahora pasan.

- `tests/rediseno/apar5-equipos-runtime.mjs`: motor y ventana reales en un navegador simulado, con un servidor falso compartido por dos equipos. Comprueba el aviso entre equipos, el cobro, la pestaña escondida, sin conexión, la copia por empresa, el cambio de empresa, la lista de cambios, volver a un cambio de hace tres guardados, la original, el cargo sin permiso, la migración sin aplicar, el error y la esfera.
- `tests/rediseno/apar5-historial-pglite-contract.mjs` (27 comprobaciones): la lectura nueva en un Postgres de pruebas. Solo lee quien puede cambiar la apariencia, solo su empresa, como mucho 10 cambios, del más nuevo al más viejo, con el nombre y sin el identificador. El navegador anónimo no puede llamarla. Prueba también el archivo de deshacer.

**En un navegador real** (Chromium, programa construido igual que para publicar, modo «solo en este equipo», servidor falso con 4 cambios):

| Comprobación | Resultado |
|---|---|
| Lista de cambios a 1440 y 390 px | 4 filas, la última con «Ahora»; sin desplazamiento lateral |
| «Volver a esta» en un cambio de hace tres guardados y guardar | Se puso Sello con Granada; el servidor pasó a la revisión 5 y la lista la enseña arriba |
| Teclado | Los botones «Volver a esta» tienen nombre completo, con la fecha y el cambio |
| Otro equipo cambia la apariencia | Llegó en 24 s sin tocar nada |
| Esfera de Órbita con amarillo y con rosa | Fondo de la esfera distinto en cada color y distinto del de Órbita |
| Caja abierta | La señal de cobro existe y vale «no hay cobro» con la cuenta vacía |
| Errores en la página | Ninguno |

En el modo «solo en este equipo» la caja no tiene productos en el piso, así que el cobro con productos se comprobó con la prueba automática.

**Batería:** las 475 pruebas de navegador simulado y de contrato de la CI en verde, las cinco de PGlite que tocan estos archivos, la copia legible de `fuente.js` y la prueba de lo que se publica. Dos pruebas antiguas se pusieron al día: la de la foto F7 (la migración nueva se excluye, apoyada en su prueba propia, como las anteriores) y la de componentes de Órbita (al cambiar de empresa se pone la copia de la nueva empresa o Órbita).

### Prueba en QA-A2 (26/12/2026)

Con autorización del propietario.

**Migración en QA.** Antes: la función no existía; QA-EMP-A tenía Órbita con sus colores (revisión 36, 36 cambios guardados), y es la única empresa de QA con apariencia guardada. Se aplicó `apar5_apariencia_historial`. Después: la función existe, es de solo lectura, solo la puede llamar una sesión iniciada (el navegador anónimo no) y su código es idéntico al del repositorio (misma huella).

**En el navegador.** Se reactivó la cuenta de pruebas (Propietario de QA-EMP-A) solo para esto. Dos navegadores nuevos («equipo A» y «equipo B») con la web de la rama (`apar5-20261226`), en QA-A2. Pasaban las lecturas y los guardados de la apariencia; cualquier otra escritura se bloqueaba en el navegador.

| Comprobación | Resultado |
|---|---|
| Arranque de los dos equipos | Órbita con sus colores; cada uno guarda su copia de QA-EMP-A (revisión 36) |
| «Cambios anteriores» en A | 10 filas (revisiones 36 a 27), la 36 con «Ahora», muestra de colores y nombre en todas |
| «Volver a esta» en la 35 (Órbita · Granada) y «Usar en toda la empresa» | Se guarda como revisión 37 y sale arriba con «Ahora» |
| B sin tocar nada | Pasó a Granada en 3 s (le tocaba revisar justo entonces). Otra vez, sin cobro, tardó 30 s |
| Esfera de Órbita con Granada | Sale rojiza; con los colores de Órbita, como siempre |
| B con un producto en la cuenta (Venta rápida) mientras A cambia a Granada | B se quedó 45 s con la de antes y no preguntó al servidor |
| B quita una unidad (queda otra en la cuenta) | Sigue esperando, correcto |
| B sale de la caja | Granada llega en 3 s |
| «Volver a la apariencia original» en A y guardar | Órbita con sus colores; llega a B en 25 s |
| B abre otra página y el servidor no contesta a la lectura de la apariencia | Se ve la última apariencia de QA-EMP-A (la copia) |
| «Cambios anteriores» a 390 px | 10 filas, sin desplazamiento lateral |
| Errores de página / peticiones a producción | 0 / 0 |

La caja de QA-A2 está en modo Sala, donde poner productos abre una cuenta en el servidor; por eso el cobro se probó en Venta rápida, que deja la cuenta en el equipo.

**Escrituras bloqueadas que ya existían:** al arrancar, como en pruebas anteriores, el programa intenta conciliar el stock, enviar avisos, guardar el catálogo y los clientes. Por eso sale el aviso rojo del catálogo. No lo provoca esta entrega.

**Detalle visto en el móvil:** a 390 px la vista previa y los botones de abajo quedan fijos y la lista de cambios se ve en un hueco pequeño. Se puede usar, pero se podría mejorar.

**Lo que queda en QA:** la función del historial, y 6 cambios de apariencia nuevos en el historial de QA-EMP-A (revisiones 37 a 42). La apariencia vuelve a ser la de partida: Órbita con sus colores. No se tocó nada más de QA-A1 ni de QA-A2.

**Cierre:**

- Cuenta desactivada: bloqueada hasta 2100, membresía y perfil inactivos, 0 sesiones y contraseña cambiada por una al azar. La temporal se borró del equipo.
- La foto de QA después de la prueba es idéntica a la de partida: stock de QA-A1 y QA-A2, 1.588/120 movimientos y 899/7 registros, 11 albaranes, último movimiento 1890, 98 pagos, datos de la empresa en `almacen_kv` y 4 lotes.
- Apariencia de QA-EMP-A: Órbita con sus colores, como al principio (revisión 42). Los 6 cambios nuevos del historial son los de la prueba (37 a 42, todos «APLICAR», Granada y Órbita alternos).

### Archivos

`la-apariencia.js` (copia por empresa, aviso entre equipos, lista de cambios), `la-apariencia-editor.js` (bloque «Cambios anteriores»), `la-apariencia.css` (esfera), `fuente.js` y `source-recovery/fuente-recuperado.js` (señal de cobro), `index.html` (marcas `apar5-20261226`), la migración y su deshacer, las dos pruebas nuevas, las que fijan versiones, la de la foto F7, la de componentes de Órbita y el manifiesto de la CI.

Huellas md5: migración `077b6e9e025b4aa5aa66b1e5a29a3168`, deshacer `b2626aec604fbc215f1a877ca91732fc`.

### Antes de publicar

- Hecho en QA-A2 (ver arriba).
- La migración tiene que estar en producción antes de publicar el programa, o la lista dirá que aún no está disponible.
- **Riesgo:** medio. Lo que más se nota: el cambio de apariencia llega solo a todos los equipos.

## Preparación de la publicación de las entregas 1 a 5 (26/12/2026)

Paquete para producción en `supabase/production-migrations/apariencia/README.md`: comprobación previa y
posterior (las dos solo leen), deshacer, orden y huellas. Primero la migración del historial, después el programa.

- **Comprobación previa en producción** (solo lectura): el historial no está aplicado; las cinco funciones de
  apariencia de las que depende son iguales que en QA; las 18 columnas existen.
- **Empresas a avisar:** en producción hay **1 empresa con apariencia guardada**, ninguna con diseño propio
  (todas en Órbita sin paleta), y 4 cambios guardados. El cambio visual de las entregas 1 a 4 le llegará al publicar.
- **Comprobación posterior en QA** (donde la migración ya está): 10 de 10.
- **Ensayo en la copia local de producción:** aplicar, comprobar, aplicar dos veces, deshacer, volver a aplicar y
  deshacer sin la migración, todo bien. Con datos ficticios, la Propietario ve sus cambios; Cajero/a y sin sesión no.
- **Prueba nueva:** `tests/rediseno/apar5-paquete-produccion-contract.mjs` ata el paquete a la migración
  (huellas, solo lectura, permisos y orden). Falló antes de escribir el README; ahora pasa.

## Publicación (26/12/2026)

Con el visto bueno del propietario:

- **Migración en producción:** comprobación previa justo antes, sin cambios (`true / true / true`, recuentos 1 / 0 / 4). Aplicada con `apply_migration` (`apar5_apariencia_historial`), sin error. Comprobación posterior: 10 de 10, recuentos iguales.
- **Programa:** PR [Plopezm1990/Almacen#322](https://github.com/Plopezm1990/Almacen/pull/322) (rama → `main`) fusionada con las comprobaciones en verde. PR [Plopezm1990/Almacen#323](https://github.com/Plopezm1990/Almacen/pull/323) (`main` → `release`) fusionada a las 11:48 UTC, con todas las comprobaciones en verde, `node-y-postgres` y `gate-final` incluidas.
- A las 11:49 UTC producción ya pedía `fuente.js`, `la-apariencia.js`, `la-apariencia.css` y `la-apariencia-editor.js` con `?v=apar5-20261226`. El motor publicado llama a la lectura del historial.
- **Chromium contra producción, sin entrar:** pantalla de entrada en Órbita, motor de apariencia con la lectura del historial, sin el botón de apariencia (correcto antes de entrar) y sin errores.

**Las entregas 1 a 5 están publicadas.** Queda por ver, con datos reales: el ticket con logo en una impresora de 80 mm y la prueba con propietarios reales.

## Entrega 4 · El logo, donde importa · publicada el 26/12/2026

Arregla A12, A13, A24 y A25.

No está en QA ni en producción. No toca la base de datos. El logo se sigue guardando con los datos de la empresa, como antes; solo se añaden dos datos opcionales: la versión para el papel y si el logo es blanco. Las empresas que ya tienen logo no tienen que hacer nada.

### Qué cambia para quien usa el programa

- **El menú enseña la marca del negocio (A12).** En la cabecera y en el menú lateral sale el logo del negocio sobre un recuadro blanco y, debajo, pequeño, «Con L&A Suite». Sin logo, sale el nombre del negocio. Sin empresa (pantalla de entrada) sigue el logo de L&A. Pasa en los 9 diseños, en el ordenador y en el móvil.
- **El logo está en la ventana «Apariencia de la empresa» (A12).** Es el paso 1: «1. Logo», «2. Estilo», «3. Color de tu marca», «4. Ajustar cada color». Es el mismo logo de la ficha de empresa: lo que se cambia en un sitio se ve en el otro. Los botones dicen «Subir logo» o «Cambiar logo» y «Quitar logo». Si solo cambia el logo, no se vuelven a guardar los colores. La vista previa enseña el logo en el menú y, en gris, en el ticket.
- **El ticket lleva el logo debajo del QR (A12).** En gris, de 40 × 20 mm como mucho. El QR tributario no cambia: sigue el primero y con 35 mm. Una prueba fija la huella exacta del código del QR para que nadie lo toque sin darse cuenta.
- **El PDF del inventario ya no deforma el logo (A13).** Se mide el logo y se encaja en su hueco sin estirarlo.
- **Un logo blanco no desaparece en el papel (A24).** Al subirlo, el programa mira sus píxeles. Si es blanco, avisa: «Tu logo es blanco. En el ticket no se vería: sube también una versión oscura.» Hay un campo nuevo, «Versión del logo para el papel (opcional)», en la ficha de empresa y en la ventana. El ticket y los informes usan esa versión; si no hay, no ponen el logo blanco.
- **Los documentos llevan el color del negocio (A25).** El PDF del inventario tiene la cabecera blanca, una línea y la cabecera de la tabla del color del negocio, oscurecido lo justo para leerse sobre blanco. Los informes impresos (Reportes y Resultados) usan ese mismo color y el logo del negocio, o su nombre si no tiene logo (antes ponían el de L&A). Durante «Probar en el programa», los documentos siguen con el color guardado, no con el que se está probando.

### Diferencias con el plan

- **Arreglo que no estaba en el plan:** un guion antiguo del panel (`dashboard-premium-v2.js`) cambiaba la primera imagen de cualquier menú lateral por el logo de L&A. Tapaba el logo del negocio. Se vio en Chromium; ahora no toca la marca del negocio y lo demás sigue igual.
- El ticket no se ha podido ver con una venta de verdad: la caja necesita el servidor. Está comprobado con la prueba automática; falta verlo en QA-A2 y en una impresora real de 80 mm.
- La versión para el papel y el aviso del logo blanco están en la ficha de empresa y en la ventana, no solo en la ventana.

### Cómo se ha comprobado

**Prueba automática** `tests/rediseno/apar4-logo-runtime.mjs` (entra en la CI; 61 comprobaciones). Usa el motor, la ventana, el marco y el guion del panel reales en un navegador simulado, y trozos de `fuente.js`. Antes de cada arreglo, las comprobaciones nuevas fallaban; ahora pasan todas.

**En un navegador real** (Chromium, programa construido igual que para publicar, modo «solo en este equipo», logo de prueba apaisado 4:1):

| Comprobación | Resultado |
|---|---|
| Logo en el menú, 9 diseños, 1440 px | Sale en cabecera y lateral (Claro y Órbita, en el suyo), 128 × 32 px, sobre blanco |
| Lo mismo a 390 px | Sale en la cabecera, 128 × 32 px, sobre blanco |
| PDF del inventario | Logo de 103 × 25,75 pt (proporción 4, sin deformar); sin cabecera verde; línea del color del negocio |
| Ficha de empresa con un logo blanco | Sale el aviso y el campo para la versión del papel |
| Ventana con un logo blanco | Aviso, caja oscura para verlo, «Usar en toda la empresa» activo |
| Teclado en el paso 1 | Tab: «Subir el logo», «Quitar logo», «Subir la versión del logo para el papel» |
| Errores en la página | Ninguno |

**Batería:** las 474 pruebas de navegador simulado y de contrato de la CI en verde, más las tres de PGlite que leen `fuente.js`, la copia legible de `fuente.js` y la prueba de lo que se publica.

### Archivos

`fuente.js` y `source-recovery/fuente-recuperado.js` (menús, ticket, PDF, informes, ficha de empresa, alta de empresa), `la-apariencia.js` (color para el papel, encajar el logo, mirar si es blanco), `la-apariencia-editor.js` (paso 1), `la-apariencia.css`, `la-orbita-shell.js` (cabecera), `dashboard-premium-v2.js`, `index.html` (marcas `apar4-20261226`), la prueba nueva, tres pruebas que montan trozos de `fuente.js`, las que fijan versiones y el manifiesto de la CI.

### Antes de publicar

- Probar en QA-A2 las entregas 1 a 4 juntas (necesita autorización): una venta con logo, mirar el ticket y que el QR mida 35 mm.
- Imprimir un ticket en una impresora real de 80 mm.
- **Riesgo:** medio. Lo que más se nota sin abrir nada: el logo del negocio en el menú en lugar del de L&A, y el PDF del inventario con cabecera blanca.

## Entrega 3 · Ventana nueva · publicada el 26/12/2026

Arregla A07, A08, A09, A10, A16, A17, A20, A26, A27, A29 y A30, y A11 en parte. A18 no se hace, por decisión del propietario.

No está en QA ni en producción. No toca la base de datos ni lo que cada empresa tiene guardado.

### Decisiones del propietario (26/12/2026)

- **Se mantienen los 9 diseños.** No se retira ni se junta ninguno, así que A18 no se hace. Como Ascua y Pase siguen, A20 sí se arregla (era 1 hora).
- **Se mantienen los seis colores.** No se pasa a un solo color de marca. A11 se queda en lo pedido: las paletas enseñan sus colores y la ventana va por pasos. A30 se arregla con un botón para borrar, no quitando las paletas guardadas.

### Qué cambia para quien usa el programa

- **Ventana por pasos (A11, en parte):** «1. Estilo», «2. Color de tu marca» y «3. Ajustar cada color». Cada paleta enseña sus seis colores. «Colores originales» enseña los del estilo elegido.
- **Vista previa de verdad (A07):** pestañas Inicio, Caja y Ticket, con el nombre del negocio y los mismos cálculos que el programa. En el ordenador, el botón «Cobrar» de la vista previa tiene el mismo color que el botón del programa después de guardar. El ticket sale en blanco y negro y lo dice. La regla que pintaba de negro un botón verde ya no entra en la vista previa.
- **El teclado no pierde el sitio (A09).** Los controles se dibujan una sola vez; al elegir solo cambian las marcas, los valores y la vista previa. El selector de color sigue en la página mientras se mueve.
- **No se pierden cambios (A10).** Cerrar o pulsar Escape con cambios pregunta «Tienes cambios sin guardar», con «Seguir aquí» y «Salir sin guardar». Pulsar fuera de la ventana no la cierra. Si otra persona guarda a la vez, la ventana lo dice, conserva lo elegido y ofrece «Usar los míos».
- **Textos claros (A16):** con tildes y sin palabras técnicas. Los botones dicen «Probar en el programa», «Volver a la apariencia anterior» y «Usar en toda la empresa». Los mensajes dicen «Listo. Toda la empresa usa ya esta apariencia.» o «Guardado solo en este equipo. Inicia sesión para usarlo en toda la empresa.»
- **En el móvil, la vista previa va arriba (A17):** fija, de 212 px, y se ve mientras se elige.
- **Letra de 13 px o más en la ventana (A27).**
- **Las paletas guardadas se pueden borrar (A30)**, con un botón «Borrar» al lado de cada una.
- **Se encuentra (A08).** En Órbita está en Gestión → Organización → «Apariencia de la empresa». El buscador la encuentra con apariencia, colores, logo, imagen, tema, diseño y marca, con o sin tilde. En los demás diseños se llega por el buscador y por el botón «Apariencia», que se mantiene.
- **La prueba se puede guardar y aguanta una recarga (A26).** La barra es de una línea: «Estás probando · Usar en toda la empresa · Salir». A un cargo que solo puede mirar no se le ofrece «Usar en toda la empresa». La prueba se quita al cambiar de empresa y al cerrar la pestaña.
- **Un solo menú al cambiar de diseño (A29).** El menú que el marco dibuja para Claro se quita al pasar a otro diseño.
- **Ascua y Pase enseñan nombres (A20):** «Local Centro · Cafetería Demo, S.L.» en vez de los códigos internos.

### Diferencias con el plan

- A18 no se hace (decisión del propietario) y A20 sí.
- A11 queda reducido a muestras y pasos; no hay color único (decisión del propietario).
- A30 se arregla con «Borrar», no quitando la función.
- El menú Organización solo existe en Órbita. En los otros ocho diseños la opción está en el buscador y en el botón «Apariencia».
- La letra mínima es 13 px, uno más que lo que pedía el plan.

### Cómo se ha comprobado

**Prueba automática** `tests/rediseno/apar3-ventana-runtime.mjs` (entra en la CI; 56 comprobaciones). Usa el motor, la ventana y el marco reales en un navegador simulado, y la función de `fuente.js` que arma el menú. Antes de cada arreglo, las comprobaciones nuevas fallaban (48 en total); ahora pasan las 56.

`tests/rediseno/apar2-ventana-honesta-runtime.mjs` busca ahora los bloques por su marca y no por el título antiguo, y usa los nombres nuevos («Órbita», «Usar en toda la empresa»). Sus 24 comprobaciones siguen pasando.

**En un navegador real** (Chromium, programa construido igual que para publicar, modo «solo en este equipo»):

| Comprobación | Resultado |
|---|---|
| Intro en «Pulso» con el teclado (1440 px) | El foco sigue en «Pulso», marcado; el tabulador va a «Patio» |
| Cerrar con cambios | Pregunta; Escape vuelve a la ventana; pulsar fuera no cierra |
| Letra más pequeña en la ventana | 13 px |
| «Cobrar» en la vista previa (Patio) y botón del programa tras guardar | Los dos `rgb(85, 54, 43)` |
| Buscador con «logo» | «Apariencia de la empresa · Organización»; al elegirla se abre la ventana |
| Gestión → Organización (Órbita) | Sale «Apariencia de la empresa» y abre la ventana |
| Claro → Rumbo → Ascua | Un solo menú |
| Portada de Ascua | «Local Centro · Cafetería Demo, S.L.» |
| Probar Sello y recargar | Sigue la prueba con la barra; «Usar en toda la empresa» la guarda y quita la barra |
| Barra de prueba | Una línea: 68 px a 1440 y 57 px a 390, sin desbordar |
| Vista previa a 390 px con la lista desplazada | Arriba del todo, 212 px de alto, sin desplazamiento lateral |
| Errores en la página | Ninguno |

**Batería:** las 473 pruebas de navegador simulado y de contrato de la CI en verde, más las tres de PGlite que leen `fuente.js`, la copia legible de `fuente.js` y la prueba de lo que se publica.

### Archivos

`la-apariencia-editor.js` (rehecho), `la-apariencia.js`, `la-apariencia.css`, `la-orbita-shell.js`, `la-pase-panel.js`, `fuente.js` y `source-recovery/fuente-recuperado.js`, `index.html` (marcas `apar3-20261226`), la prueba nueva, la de la entrega 2, las que fijan versiones y el manifiesto de la CI.

### Antes de publicar

- Probar en QA-A2 las entregas 1, 2 y 3 juntas (necesita autorización).
- La aceptación del plan (5 propietarios, 4 terminan en menos de 5 minutos) está pendiente; necesita personas reales.
- **Riesgo:** medio. Sin abrir la ventana, lo que se nota es la barra de prueba nueva, «Apariencia de la empresa» en Organización y los nombres en Ascua y Pase.

## Entrega 2 · La ventana dice la verdad · publicada el 26/12/2026

Arregla A05, A06, A21, A22, A23, A32 y A33. A28 ya quedó arreglado en la entrega 1.

No está en QA ni en producción. No toca la base de datos ni lo que cada empresa tiene guardado.

### Qué cambia para quien usa el programa

- **La ventana marca lo que se ve (A05).** Si la empresa nunca eligió, la ventana marca Órbita, que es lo que se ve, y no Oliva. «Aplicar a la empresa» está apagado hasta que se cambia algo; si se vuelve a lo que había, se apaga otra vez. Así, pulsarlo sin tocar nada ya no cambia todo el programa.
- **«Colores originales» devuelve los del diseño (A06).** Antes, después de usar una paleta, seguía mostrando los de la paleta. Ahora los colores de cada diseño salen de una lista fija, la misma que usa la hoja de estilos.
- **Fuera el botón «Oscuro» (A21).** No cambiaba nada. Lo claro u oscuro lo decide el diseño elegido. Se quita de la cabecera, de la barra de Órbita y del TPV.
- **El mensaje de «todo bien» es verde (A22):** texto verde `#17663A` sobre `#E5F4EB`, con «✓». Antes parecía un error (caja rojiza con borde coral).
- **El botón de apariencia ya no sale en la pantalla de entrada (A23).** Solo aparece cuando hay una empresa dentro del programa, y se vuelve a ocultar al salir.
- **Fuera la etiqueta «Producción» (A32).** En el programa normal la cabecera no enseña nada; en pruebas sigue saliendo «QA».
- **Sello y Ascua se ven igual en todos los equipos (A33).** Pedían la letra «Source Serif 4», que no se cargaba, y cada equipo ponía la suya de reserva. Ahora va con el programa: `recursos-orbita/source-serif-4-latin.woff2` (50 KB, solo caracteres latinos, pesos 200 a 900), con su licencia libre OFL en `recursos-orbita/source-serif-4-OFL.txt`. Viene del paquete `@fontsource-variable/source-serif-4` 6.0.0. El navegador solo la descarga si la empresa usa Sello o Ascua.
  - **Diferencia con el plan:** la ficha proponía usar la letra con remate de Órbita o Georgia. No se hizo así porque la de Órbita solo existe en cursiva, y Georgia no está en Android ni en muchos Linux, así que no se vería igual en todos los equipos, que era el objetivo.

### Cómo se ha comprobado

**Prueba automática** `tests/rediseno/apar2-ventana-honesta-runtime.mjs` (entra en la CI; 24 comprobaciones). Abre el motor y la ventana en un navegador simulado y comprueba:

- los colores fijos de los 9 diseños son los de la hoja de estilos, también con una paleta puesta;
- con Órbita de fábrica la ventana marca Órbita y «Aplicar» está apagado; se enciende al cambiar y se apaga al volver;
- con Granada puesta, la ventana marca Granada; Claro con «Colores originales» da los colores de Claro;
- el mensaje de «todo bien» es verde con «✓»;
- el botón de apariencia se oculta sin empresa y aparece con ella;
- no queda el botón «Oscuro» en `fuente.js` ni en su copia;
- la etiqueta solo dice «QA» y se oculta fuera de pruebas;
- la letra de Sello y Ascua está declarada, el archivo y su licencia existen.

Antes del arreglo fallaban 18 de las 24; ahora pasan todas.

**En un navegador real** (Chromium, programa construido igual que para publicar, modo «solo en este equipo», 1440 y 390 px):

| Comprobación | Resultado |
|---|---|
| Pantalla de entrada | Sin botón de apariencia |
| Cabecera dentro del programa | Sin «Producción»; la etiqueta existe pero está oculta |
| Botón «Oscuro» (cabecera y TPV) | No aparece |
| Ventana con Órbita de fábrica | Marca Órbita y «Colores originales»; «Aplicar» apagado; se enciende al elegir Oliva |
| Mensaje de «todo bien» | Verde `rgb(23,102,58)` sobre `rgb(229,244,235)`, con «✓» |
| Granada puesta → Claro → «Colores originales» | Marca Granada al abrir; da `#F6F8FC`, `#FFFFFF`, `#17263B` (los de Claro) |
| Sello y Ascua | Descargan la letra, que queda cargada y se usa en los títulos |
| Órbita | No descarga la letra nueva |
| Errores en la página | Ninguno |

**Batería:** las 472 pruebas de navegador simulado y de contrato de la CI en verde, más las tres de PGlite que leen `fuente.js`, la copia legible de `fuente.js` y la prueba de lo que se publica.

**Pruebas antiguas que cambian por el arreglo:** cuatro miraban el botón «Oscuro» (dos lo usaban como marca del final de otra función y ahora usan la función siguiente; dos pedían que estuviera en la barra o que no saliera en el modo caja, y ahora piden que no exista). Las que fijan versiones aceptan la nueva marca.

### Archivos

`la-apariencia-editor.js`, `la-apariencia.js`, `la-apariencia.css`, `la-orbita-shell.js`, `fuente.js` y `source-recovery/fuente-recuperado.js`, la letra y su licencia en `recursos-orbita/`, `index.html` (marcas `apar2-20261226`), la prueba nueva y el manifiesto de la CI.

### Antes de publicar

- Probar en QA-A2 junto con la entrega 1 (necesita autorización).
- **Riesgo:** bajo. Lo único que se nota sin abrir la ventana es que desaparecen el botón «Oscuro» y la etiqueta «Producción», y que Sello y Ascua cambian de letra en los títulos.
- **Volver atrás:** publicar la versión anterior. No hay nada que deshacer en la base de datos.

## Entrega 1 · El color llega a todo y siempre se lee · publicada el 26/12/2026

Arregla A01, A02, A03 y A04, juntos como pedía el plan. De paso arregla A28 (el nombre del local en el menú de Claro no se leía) y tres textos más que no se leían y que encontró la medición.

No está en QA ni en producción. No toca la base de datos ni lo que cada empresa tiene guardado.

### Qué cambia para quien usa el programa

- **El color de la empresa llega a todo.** Antes solo llegaba al marco; dentro de Inicio, TPV, Caja, Cocina, Productos, etc. seguían los colores de fábrica. Ahora el fondo, las tarjetas, el texto, los enlaces y el botón que elige la empresa se ven en todas las pantallas.
- **Lo que se guarda siempre se lee.** Si alguien elige colores que no se leen (por ejemplo, texto casi blanco sobre blanco), el programa los aclara u oscurece lo justo hasta que se leen. La ventana de apariencia avisa: «Para que todo se lea bien hemos aclarado u oscurecido un poco …», y la vista previa ya lo enseña así. El logo no cambia.
- **La ventana de apariencia siempre se lee**, tenga la empresa los colores que tenga, porque tiene los suyos propios.
- **Rumbo ya tiene portada.** Antes Inicio salía en blanco; ahora usa la de Claro.
- **Los avisos (rojo, ámbar, verde) se leen** con cualquier diseño, paleta o color propio. Sobre fondos oscuros usan tonos claros.
- **Órbita de fábrica se ve igual que antes.** Solo cambia el botón elegido de departamentos en Productos: antes, texto blanco sobre coral claro (no se leía, 2,23:1); ahora es como el resto de botones.

### Cómo se ha comprobado

**Prueba automática** `tests/rediseno/apar1-apariencia-color-contract.mjs` (entra en la CI; 44 comprobaciones, algunas con miles de casos dentro):

- Los colores de reserva de `fuente.js` ya no tapan los de la empresa, y la copia legible es idéntica.
- Los 9 diseños tienen portada (Rumbo y cualquier diseño desconocido usan la de Claro).
- Las 63 combinaciones de fábrica (9 diseños tal como vienen y 54 de diseño con paleta) cumplen todos los mínimos de lectura.
- 4.096 juegos de colores propios al azar, y los siete casos de la auditoría, quedan legibles tras la corrección. Los colores que ya se leían no se tocan.
- El menú, la barra inferior del móvil y la ventana de apariencia usan los colores correctos.

Con el código anterior fallan 12 de esas comprobaciones; con el nuevo pasan todas.

**En un navegador real** (Chromium, programa construido igual que para publicar, modo «solo en este equipo»; los guiones de medición no entran en la CI porque la CI no tiene navegador):

| Medición | Resultado |
|---|---|
| Colores dentro de cada pantalla frente a los de la empresa (9 casos × 18 pantallas) | Iguales en las 162 |
| Contraste de cada texto visible, 1440 px (9 casos × 12 pantallas) | 0 textos por debajo del mínimo |
| Lo mismo a 820 px y a 390 px (9 casos × 5 pantallas) | 0 textos por debajo del mínimo |
| Órbita de fábrica, píxel a píxel frente a la versión anterior (5 pantallas × 1440 y 390 px) | 9 idénticas; Productos solo cambia en el botón de departamentos |
| Ventana de apariencia con colores ilegibles guardados (1440 y 390 px) | Se lee, y avisa de qué se ha ajustado |
| Errores en la página | Ninguno |

Los 9 casos: Órbita, Oliva, Claro, Pulso, Rumbo, Pulso con paleta Ascua, Claro con paleta Granada, Órbita con colores llamativos (amarillo y rosa) y Sello con colores ilegibles.

Textos que no se leían y que la medición encontró (arreglados): títulos de grupo del menú (3,72:1 incluso en Oliva), nombre del local en el menú de Claro (1,99:1), contador del menú de Claro (1,99:1), barra inferior del móvil con colores propios (1,77:1) y el botón de departamentos de Productos (2,23:1).

**Batería:** 506 pruebas de navegador simulado y de contrato en verde, más la copia legible de `fuente.js` y la sintaxis de los cuatro archivos.

### Archivos

`fuente.js` y `source-recovery/fuente-recuperado.js`, `la-apariencia.js`, `la-apariencia.css`, `la-apariencia-editor.js`, `index.html` (marcas de versión `apar1-20261226`), la prueba nueva y el manifiesto de la CI.

### Antes de publicar

- Probar en QA-A2 (necesita autorización).
- **Riesgo:** las empresas que ya guardaron un diseño o unos colores verán el cambio completo de golpe. Antes de publicar, contar cuántas son (solo el número) y avisarlas.
- **Volver atrás:** publicar la versión anterior. No hay nada que deshacer en la base de datos.
