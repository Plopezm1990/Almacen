# Auditoría de «Apariencia de la empresa» · Informe

26 de diciembre de 2026. Programa probado en un equipo local, con un negocio inventado, a 390, 820 y 1440 px. No se ha cambiado el programa ni la base de datos, ni se ha usado producción.

## Conclusión

**Hoy la función no cumple lo que promete.** El propietario elige un diseño o sus colores, el programa dice que está guardado y casi nada cambia: solo el menú lateral toma el color. El resto se queda en verde y crema, elija lo que elija. La única apariencia que se ve entera es la que viene de fábrica.

Además, sí puede estropear algo: con un texto casi blanco sobre blanco, el programa avisa pero lo guarda, y la propia ventana de apariencia deja de poder leerse.

La buena noticia: la causa principal es una sola y pequeña. Simulé el arreglo en mi navegador y el color llegó a las 18 pantallas que probé. Lo importante es arreglarlo **junto con** la corrección automática de colores. Si se hace solo lo primero, los avisos de error dejarían de leerse en más de la mitad de las combinaciones.

**Nota global: 3 sobre 10** (opinión experta).

## Nota de cada punto

Las notas son mi opinión experta. Los motivos son cosas que he medido o visto.

| Punto | Nota | Motivo |
|---|---|---|
| 1. Recorrido del propietario | 3 | Son solo 3 pulsaciones, pero cuesta encontrar la opción: el buscador no la conoce y el botón de fábrica es un dibujo sin texto. Al entrar, la ventana marca un diseño que no es el tuyo. |
| 2. Los 9 diseños | 3 | Comparten casi toda la estructura. Rumbo deja Inicio vacío. Sobran cinco. |
| 3. Los colores | 2 | Avisa, pero deja guardar combinaciones que no se leen. No mira si el botón se confunde con el fondo. |
| 4. Si llega a todo | 1 | Solo llega al menú lateral. |
| 5. Marca fuera de la pantalla | 3 | El logo sale en informes y en la carta de alérgenos, pero no en el ticket ni en el menú. Un logo cuadrado sale aplastado en el PDF de inventario. |
| 6. Guardado y permisos | 6 | El servidor protege bien quién puede cambiarlo y no deja que dos personas se pisen. Falla que los demás equipos no se enteran hasta recargar. |
| 7. Accesibilidad | 4 | Botones de buen tamaño, y el revisor automático apenas encontró nada. Pero hay letra de 11 px y, con el teclado, cada elección te devuelve al principio. |
| 8. Lo que falta | 3 | Faltan sacar el color del logo, ver el resultado de verdad y un historial. |
| 9. Frente a la competencia | 4 | Tiene una idea que no he visto en los demás: dar color a la pantalla de trabajo. Pero ellos cuidan mejor el logo y el ticket. |

## Los 10 problemas más importantes

El número lleva a la ficha completa en `02_PROBLEMAS_Y_MEJORAS.md`.

1. **El color no llega al programa** (A01). Solo cambia el menú.
2. **Se puede dejar todo ilegible** (A02), incluida la ventana donde se arregla.
3. **El diseño Rumbo deja Inicio en blanco** (A03).
4. **Los avisos no se leerían** en más de la mitad de las combinaciones cuando el color llegue (A04).
5. **La ventana marca Oliva aunque uses Órbita** (A05). Si pulsas «Aplicar» sin elegir, cambias toda la empresa.
6. **La vista previa engaña** (A07). Es un dibujo y su botón sale negro cuando debería ser verde.
7. **No hay forma fácil de encontrarla** (A08).
8. **El logo del negocio no sale en el menú ni en el ticket** (A12), y el PDF de inventario lo deforma (A13).
9. **Los demás equipos no ven el cambio** hasta que se recargan (A14).
10. **Se pierde lo elegido sin avisar** al cerrar o si otra persona guarda antes (A10).

## Los 9 diseños: cuáles se quedan

| Diseño | En qué se diferencia de verdad | Recomendación |
|---|---|---|
| Órbita | Oscuro, con portada y menú propios. El único completo. | Se queda como **Noche**: bares de copas y locales con poca luz. |
| Claro | Blanco y azul, menú más detallado. | Se queda como **Claro**: comida rápida y para llevar. |
| Patio | Crema y marrón, portada con más accesos. | Se queda como **Cálido**: cafeterías y obradores. |
| Sello | Blanco y verde, títulos de letra clásica. | Se queda como **Clásico**: restaurantes. |
| Oliva | Casi igual que Sello. | Unir a Clásico. |
| Pulso | Segundo diseño oscuro, con más cifras. | Unir a Noche. |
| Rumbo | Lila; su portada está vacía. | Retirar. |
| Ascua y Pase | Portadas de servicio que repiten Sala y Cocina, y enseñan códigos internos. | Retirar como diseños. |

Quien use hoy un diseño retirado pasaría al más parecido, conservando sus colores.

## Lo que ya está bien

- El servidor comprueba quién puede cambiar la apariencia, guarda todos los cambios y rechaza el segundo si dos personas guardan a la vez (código, y rechazo probado con un servidor simulado).
- Se puede probar sin guardar.
- Todos los botones miden 44 px o más y nada se sale de la pantalla, tampoco en móvil.
- La ventana se cierra con Escape y el revisor automático de accesibilidad solo encontró un detalle menor.
- El texto principal contrasta bien con su fondo en las 63 combinaciones de fábrica.
- Las pantallas están bien preparadas: con el arreglo simulado, solo quedaron con color fijo los adornos de la portada.

## Qué hace la competencia (consultado el 26-12-2026)

| Programa | Qué permite | Qué copiaría |
|---|---|---|
| [Square](https://squareup.com/help/us/en/article/5424-customize-digital-receipts-and-invoices) | Logo grande, pequeño y para imprimir; color en tickets digitales; vista previa antes de publicar; por locales. | La vista previa del ticket. |
| [Shopify](https://help.shopify.com/en/manual/promoting-marketing/managing-brand-assets) y su [pantalla del cliente](https://help.shopify.com/en/manual/sell-in-person/shopify-pos/customize-pos/customer-display) | Logo normal y cuadrado; cada color tiene su pareja que contrasta. | Que el color siempre lleve su texto legible. |
| [Toast](https://support.toasttab.com/en/article/Get-Started-With-Brand-Hub) (página del 23-01-2026) | Color, letra y logo por empresa, grupo o local. | Un solo sitio para toda la marca. |
| [Last.app](https://help.last.app/lastadmin/marcas-virtuales.html) | Logo principal, en blanco y negro para tickets, y cuadrado; vista previa al momento; volver a los colores de serie. | El logo de ticket y el botón de volver al original. |

En las páginas leídas, la marca va a lo que ve el cliente: tickets, tienda y pantalla del cliente. Ninguna dice que se pueda dar color a la pantalla de trabajo. No pude leer la página oficial de Lightspeed (la web rechazó la lectura), así que no la comparo.

## Lo que falta: qué merece la pena

- **Sí:** sacar el color del logo, elegir por tipo de negocio, ver Inicio, Caja y Ticket antes de guardar, e historial.
- **Más adelante:** tamaño de letra y modo oscuro para cada persona. Son gustos de quien trabaja, no de la empresa.
- **No:** elegir seis colores a mano, tipos de letra a la carta, colores distintos en cada pantalla ni una app instalada con el nombre de cada negocio. Mucho trabajo y muchas formas de que quede mal.

## Lo que no pude comprobar

- El guardado con el servidor real: lo he visto **solo en código** y con un servidor simulado.
- Que en la web publicada pase lo mismo. Lo espero, porque es el mismo programa, pero no la he abierto.
- La consola de administración, el papel impreso de verdad y un lector de pantalla con una persona.
- Los gráficos con ventas: el negocio inventado no tenía. En el código de los gráficos no encontré colores fijos.
- Correos: no encontré ningún correo del programa que lleve la marca del negocio (solo en código).
- Los 5 minutos de la meta: hay que medirlos con propietarios de verdad.
