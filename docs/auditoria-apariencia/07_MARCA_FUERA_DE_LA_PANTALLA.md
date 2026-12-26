# 07 · La marca fuera de la pantalla

## Resumen

| Pieza | Estado | Lo peor |
|---|---|---|
| Ticket al cobrar | Funciona | Líneas vacías y textos internos: AP-82, AP-83 |
| Ticket reimpreso desde el historial | **Falla** | Sale en blanco: AP-01 |
| QR de VERI*FACTU | Hecho en fases anteriores | No se imprimió en esta auditoría |
| Etiquetas de vitrina | Funcionan | Color fijo, sin logo y un solo tamaño: AP-84 |
| Resultados y Reportes | Funcionan | Tabla repetida y colores fijos: AP-09, AP-85 |
| Hoja de conteo en PDF | Funciona | Nombre distinto al de la pantalla: AP-105 |
| Ctrl+P en otras pantallas | **Falla** | Hoja en blanco: AP-08 |
| Pedidos por correo o WhatsApp | Texto sin formato | Correcto. No lleva logo ni PDF |
| App instalada | Funciona | Siempre «L&A Suite» y solo en vertical: AP-106, AP-18 |
| Pantalla de entrada | Funciona | No dice de qué empresa es: AP-81 |

## El fallo del ticket, con números

Se reimprimieron cuatro ventas desde «Ver historial completo», en tres diseños. Igual en los tres.

| Venta de la lista | Desplazamiento | Letras impresas |
|---|---|---|
| 1 | 0 px | 417 |
| 4 | 0 px | 443 |
| 9 | 699 px | 56 |
| 41 | 3.604 px | 0 |

Causa: la lista es un panel con desplazamiento propio. Al imprimir, el ticket se coloca respecto a ese panel y no a la hoja. Cuanto más abajo está la venta, más arriba queda el ticket, fuera del papel.

## El QR de VERI*FACTU

- El código lo pinta al principio del ticket, a 35 mm, con los rótulos de la Agencia Tributaria.
- Se leyó y se cotejó con el entorno de pruebas en una fase anterior.
- En esta auditoría: **sin comprobar**. Haría falta una venta en QA y una impresora de 80 mm.
- El logo sale en gris debajo del QR. Nada debe acercarse al QR: se propone dejar 6 mm en blanco alrededor y comprobar la medida exacta en la especificación de la Agencia Tributaria.

## Cómo debería ser el ticket

```
        [logo]
      Café Demo
  Cafetería Demo, S.L.
     NIF B00000000
      Calle Demo 1

Factura simplificada T1-000123
26/12/2026 13:06 · Mesa 4

2 Café con leche         5,00 €
1 Bocadillo jamón        5,90 €

TOTAL                   10,90 €
Base 9,91 € · IVA 10 % 0,99 €
Pagado con tarjeta

Gracias por tu visita
```

Las líneas sin dato no salen. El texto fiscal lo tiene que validar el gestor antes de facturar.

## Los hallazgos de este documento

| Id | Pantalla o pieza | Diseño | Ancho | Cargo | Qué pasa | Por qué importa | Prueba | Gravedad | Propuesta | Esfuerzo (h) |
|---|---|---|---|---|---|---|---|---|---|---|
| AP-01 | Reimprimir ticket desde «Ver historial completo» | Claro, Órbita, Oliva (medidos) | Papel 80 mm | Propietario, Cajero/a | Si la lista está desplazada, el ticket sale cortado o en blanco. Con la venta 41 no sale ni una letra. | El cliente se queda sin ticket y parece que falla la impresora. | Texto impreso: venta 1, 417 letras; venta 9, 56; venta 41, 0. capturas/ticket-reimpreso-primera-fila_claro_80mm_propietario.png y capturas/ticket-reimpreso-fila-41_claro_80mm_propietario.png. Causa: `.la-orbita-template-detalle` se desplaza por dentro y el ticket se coloca respecto a ella; fuente.js:136044-136080 y 109390-109520. | Crítica | Pintar la ventana del ticket directamente en `body` (portal) mientras se imprime. Así su sitio no depende de la lista. | 4 |
| AP-08 | Imprimir con Ctrl+P en pantallas sin zona de papel (p. ej. Caja) | Todos | Papel A4 | Todos | Sale una hoja en blanco, sin aviso. | Quien quiere guardar el arqueo en papel no puede y no sabe por qué. | capturas/impresion-caja-en-blanco_claro_a4_propietario.png. Regla global `body *{visibility:hidden}` en fuente.js:109390-109520. | Alta | Ocultar todo solo cuando existe una `.zona-impresion`. En el resto, imprimir la zona central sin menú. | 4 |
| AP-09 | «Reportes y rotación» impreso | Todos | Papel A4 | Propietario | La tabla de márgenes sale dos veces: la de pantalla y la de papel. | Gasta papel y hace dudar de las cifras. | capturas/impresion-reportes-hoja1_claro_a4_propietario.png y hoja2. La regla general gana a `.solo-pantalla-h60{display:none!important}` (fuente.js:126081-126085). | Alta | Excluir `.solo-pantalla-h60` de la regla que obliga a pintar las tablas al imprimir. | 1,5 |
| AP-18 | App instalada | — | Tablet, móvil | Todos | La app instalada queda fija en vertical. | Una tablet en soporte horizontal no gira. | `manifest.json`: `"orientation": "portrait"`. | Alta | Quitar `orientation` o poner `any`. | 0,5 |
| AP-33 | Fechas | Todos | Todos | Todos | Salen como «2026-12-26» en Encargos, Turnos, Pedidos, Albaranes, Mermas, Devoluciones, Libro de IVA y el ticket. | Es formato de ordenador. | 10 pantallas de 45 más el ticket. capturas/turnos_orbita_390_propietario.png, capturas/pedidos_orbita_390_propietario.png. | Alta | «26 dic 2026» en listas, «Lunes 21» en turnos y «26/12/2026» en tickets y papeles. | 4 |
| AP-42 | «Trabajar solo en este equipo, sin sincronizar» | — | Todos | Todos | Está justo debajo de «Entrar», muy visible. | Un empleado puede entrar ahí por error y trabajar sin guardar en la nube. | capturas/entrada_base_390_sin-cuenta.png. | Alta | Moverlo a «Otras opciones» y pedir confirmación: «Lo que hagas no llegará a los demás equipos.» | 2 |
| AP-43 | Etiquetas: alérgenos | Todos | Papel A4 | Propietario | La pantalla promete alérgenos. Si el producto no los tiene revisados, la etiqueta no dice nada. | Quien compra puede entender que no lleva. | capturas/impresion-etiquetas_claro_a4_propietario.png; texto «Cada uno saca su nombre, precio y alérgenos». | Alta | Antes de imprimir: «3 productos no tienen los alérgenos revisados. Revisar». En la etiqueta: «Pregunte por los alérgenos». | 4 |
| AP-81 | Pantalla de entrada | — | Todos | Todos | No hay botón para ver la contraseña. En el móvil no sale ninguna marca. El texto del PIN es técnico: «el servidor exige una sesión iniciada para comprobarlo». | Es la primera impresión y se escribe con prisa. | capturas/entrada_base_390_sin-cuenta.png, capturas/entrada_base_1440_sin-cuenta.png. | Media | Botón «Ver» de 44 px. Marca pequeña arriba. Texto: «¿Entras con PIN? Pide que abran el programa en este equipo.» | 3 |
| AP-82 | Datos vacíos del ticket | — | Papel 80 mm | Cajero/a | Se imprimen «CAMARERO: —», «MESA: —», «ZONA», «ENTREGADO:» y «CAMBIO:» sin dato, y el rótulo «EMPRESA» sobre el nombre. | Alarga el ticket y parece un formulario a medias. | capturas/ticket-reimpreso-primera-fila_claro_80mm_propietario.png. fuente.js:136081-136235. | Media | Imprimir cada línea solo si hay dato. Quitar «EMPRESA». | 2 |
| AP-83 | Textos internos del ticket | — | Papel 80 mm | Cajero/a | Salen «TICKET / RECIBO INTERNO», «ID operación: …» y «Documento interno del TPV · pendiente de numeración fiscal». | El cliente lee cosas que no son para él. | capturas/ticket-reimpreso-primera-fila_claro_80mm_propietario.png. | Media | Con VERI*FACTU activo: «Factura simplificada» y su número. Mientras tanto, una línea: «Recibo sin validez fiscal». Revisar con el gestor. | 2 |
| AP-84 | Etiquetas de vitrina | Todos | Papel A4 | Propietario | El precio va en dorado fijo, no hay logo y solo hay un tamaño. | La vitrina es la cara de la tienda. | capturas/impresion-etiquetas_claro_a4_propietario.png. | Media | Precio con el color de la empresa (`--la-color-papel`), logo opcional y tres tamaños: 5×3, 7×4 y 10×6 cm. | 8 |
| AP-85 | Informes en papel | Todos | Papel A4 | Propietario | Las barras y las cabeceras van en beige y dorado fijos. Solo la línea de arriba usa el color de la empresa. | El informe no parece de la empresa. | capturas/impresion-resultados_claro_a4_propietario.png, capturas/impresion-reportes-hoja1_claro_a4_propietario.png. | Media | Usar `--la-color-papel` en barras y cabeceras, y grises neutros en el resto. | 3 |
| AP-105 | PDF de la hoja de conteo | — | Papel A4 | Encargado | Pone «Empresa completa» donde la pantalla dice «Todo el local», y la fecha como 2026-12-26. | Dos nombres para lo mismo. | fuente.js:101317 y siguientes, frente al texto de pantalla (zona de fuente.js:125814). Leído en el código; el PDF no se generó. | Baja | «Todo el local» y «26/12/2026». | 0,5 |
| AP-106 | Icono y nombre de la app | — | Móvil, tablet | Todos | La app instalada siempre se llama «L&A Suite» y lleva su icono y su color, sea cual sea la empresa. | En una tablet con varias apps, el equipo no reconoce la suya. | `manifest.json`: nombre, iconos, `#101114` y `#15171B` fijos; `theme-color` fijo en index.html. | Baja | Fase 1: `theme-color` con el color de la empresa. Fase 2 (decisión del propietario): nombre e icono por empresa. | 6 |
