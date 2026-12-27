# 30 · Entrega 4E · Papel y app instalada

Fecha: 27/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla. Cada paso necesita permiso.

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. No hay migraciones.

Hallazgos: AP-43, AP-82, AP-83, AP-84, AP-85, AP-105 y AP-106 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

Con esta entrega la fase 4 está entera en la rama.

## Resultado frente a lo pedido

El plan pedía: «PDF del ticket sin líneas vacías. Etiqueta con el color de la empresa».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Ticket sin líneas vacías | Salían «CAMARERO: —», «MESA: —», «ZONA», «ENTREGADO:» y «CAMBIO:» sin dato. Encima del nombre salía el rótulo «EMPRESA» | Cada línea sale solo si tiene dato. Ya no sale «EMPRESA» | Chromium: PDF real a 80 mm de una venta con tarjeta sin camarero ni mesa. El texto del PDF no tiene «—», «EMPRESA», «CAMARERO», «MESA», «ENTREGADO» ni «CAMBIO». Con otra venta en efectivo, con camarero y mesa, sí salen esas líneas con su dato |
| Ticket sin textos internos | Salían «TICKET / RECIBO INTERNO», «ID operación: …» y «Documento interno del TPV · pendiente de numeración fiscal» | Sale una línea: «Recibo sin validez fiscal». El «ID operación» se ve en la pantalla, pero no se imprime | El texto de los dos PDF no tiene «ID operación», «RECIBO INTERNO» ni «pendiente de numeración» |
| Etiqueta con el color de la empresa | El precio iba en dorado fijo | El precio usa el color de papel de la empresa | Chromium con una empresa de color granate (#9B1C2E): el precio sale en rgb(155, 28, 46) en los tres tamaños |
| Tres tamaños | Uno solo | 5 × 3, 7 × 4 y 10 × 6 cm | Chromium: cada etiqueta mide 50 × 30, 70 × 40 y 100 × 60 mm. Ninguna se desborda |
| Alérgenos sin revisar | La etiqueta no decía nada | Aviso antes de imprimir y «Pregunte por los alérgenos» en la etiqueta | Chromium: con 5 productos sin alérgenos sale el aviso, «Revisar» despliega los 5 nombres y las 5 etiquetas dicen «Pregunte por los alérgenos» |

En las pasadas no hubo errores en la consola.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-43 Etiquetas: alérgenos | Antes de las etiquetas sale un aviso: «5 productos no tienen los alérgenos revisados. En la etiqueta saldrá «Pregunte por los alérgenos».». El botón «Revisar» despliega la lista de esos productos y dice dónde se marcan: «Se marcan en Productos, en la ficha de cada uno.». El aviso se anuncia al lector de pantalla. En la etiqueta y en el catálogo, esos productos llevan «Pregunte por los alérgenos». Así nadie entiende que no llevan. |
| AP-82 Datos vacíos del ticket | Camarero, mesa, zona, entregado y cambio salen solo si hay dato. El rótulo «EMPRESA» ya no sale: el nombre del negocio va solo, grande. |
| AP-83 Textos internos del ticket | El título es «Recibo sin validez fiscal». Con VERI\*FACTU activo sigue saliendo «FACTURA SIMPLIFICADA» con su número, como antes. «ID operación» se ve en la pantalla para el equipo, pero no se imprime. Se quita «Documento interno del TPV · pendiente de numeración fiscal». |
| AP-84 Etiquetas de vitrina | El precio usa el color de papel de la empresa. Hay tres tamaños (5 × 3, 7 × 4 y 10 × 6 cm), con botones de 44 px que dicen cuál está elegido. Si la empresa tiene logo, la casilla «Poner el logo» (marcada al empezar) lo pone en cada etiqueta. En 5 × 3 cm se quitan la foto y la categoría para que quepa lo importante. El catálogo usa el mismo color en el borde de arriba y en la banda de cada categoría. |
| AP-85 Informes en papel | Las cabeceras de las tablas van con un tono suave del color de la empresa y una línea de 2 px del color. Las barras usan el color de la empresa. El resto va en grises neutros (fondo #F6F6F5, líneas #DEDEDC, texto #1A1A1A). Antes era beige y dorado fijos. |
| AP-105 PDF de la hoja de conteo | Dice «Todo el local», como la pantalla, en lugar de «Empresa completa». Las fechas salen como 27/12/2026. |
| AP-106 Color de la app instalada | Solo la «Fase 1»: la barra del navegador y de la app instalada (`theme-color`) toma el color de la barra de la empresa. Sin apariencia vuelve a #15171B. |

### Dos decisiones del propietario

- **Nombre e icono de la app por empresa (AP-106, fase 2).** Es la decisión 7 del plan: «dejarlo para el final». No se hizo. `manifest.json` no cambia: la app instalada sigue llamándose «L&A Suite» con su icono.
- **Texto del ticket (AP-83).** Es la decisión 8. Se puso «Recibo sin validez fiscal», como proponía el backlog. **Lo tiene que revisar el gestor** antes de publicar.

## Cambios que se ven

- **Ticket a 80 mm sin datos de mesa ni efectivo:** `capturas/ap4e-ticket-sin-datos_claro_80mm_propietario.png`. Compárese con `capturas/ticket-reimpreso-primera-fila_claro_80mm_propietario.png`.
- **Ticket a 80 mm con camarero, mesa y efectivo:** `capturas/ap4e-ticket-con-datos_claro_80mm_propietario.png`.
- **Etiquetas de 7 × 4 cm en A4, con el color granate:** `capturas/ap4e-etiquetas-7x4_claro-granate_a4_propietario.png`. Compárese con `capturas/impresion-etiquetas_claro_a4_propietario.png`.
- **El aviso de alérgenos con «Revisar» abierto (1440 px):** `capturas/ap4e-etiquetas-aviso_claro-granate_1440_propietario.png`.
- **Tamaños y «Poner el logo» en el móvil (390 px):** `capturas/ap4e-etiquetas-logo_orbita_390_propietario.png`.
- **Informe impreso (Reportes) con el color granate:** `capturas/ap4e-impresion-reportes_claro-granate_a4_propietario.png`. Compárese con `capturas/impresion-reportes-hoja1_claro_a4_propietario.png`.

## Archivos

- `fuente.js` y `source-recovery/fuente-recuperado.js`:
  - ticket (`renderTicketVenta`): líneas solo con dato, sin «EMPRESA», «Recibo sin validez fiscal», «ID operación» con la clase `no-imprimir`, sin la línea de documento interno;
  - regla de impresión que esconde `.no-imprimir` dentro del ticket, para que el rollo no mida de más;
  - PDF del conteo (`generarPdfConteo`): «Todo el local» y fechas dd/mm/aaaa;
  - etiquetas (`EtiquetasCatalogo`): tres tamaños (`TAMANOS_ETIQUETA_AP4E`), logo opcional, aviso de alérgenos, precio y catálogo con `--la-color-papel`;
  - impresión de informes: cabeceras, barras y grises neutros, también en `ESTILO_IMPRESION_CLARO` y en la impresión de Resultados.
- `la-apariencia.js`: `fijarBarra` pone `theme-color` con el color de la barra de la empresa y lo devuelve a #15171B sin apariencia.
- `index.html`: pide `fuente.js`, `la-apariencia.css`, `la-apariencia.js`, `la-apariencia-editor.js` y `la-orbita-shell.js` con `?v=ap4e-20261227`.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`:
  - 616 archivos en el inventario;
  - 595 pruebas activas;
  - 495 pruebas activas de Node.

## Pruebas

- Prueba nueva: `tests/rediseno/ap4e-papel-app-runtime.mjs`. Se escribió primero y falló (40 fallos).
  - T (ticket): sin «EMPRESA»; cada línea con dato; «Recibo sin validez fiscal»; «ID operación» sin imprimir; sin la línea de documento interno; la regla de impresión.
  - E (etiquetas): tres tamaños; logo opcional; aviso con «Revisar»; «Pregunte por los alérgenos»; precio y catálogo con `--la-color-papel`.
  - I (informes): cabeceras, barras y grises neutros.
  - C (conteo): «Todo el local» y la fecha.
  - M (motor, en jsdom): `theme-color` toma el color, se crea si falta y vuelve a #15171B.
  - Todo se comprueba en `fuente.js` y en el espejo.
- Chromium (copia del repo), con una empresa de color granate:
  - ticket a 80 mm: dos PDF reales, leídos con `pdftotext` (sin datos de mesa ni efectivo, y con ellos);
  - etiquetas: «Seleccionar todos», aviso, «Revisar», los tres tamaños medidos en mm, el color del precio, PDF en A4 de cada tamaño;
  - logo: la casilla sale solo con logo; marcada pone 5 logos y desmarcada ninguno; a 390 px nada se sale por el lado;
  - catálogo: borde y banda con el color;
  - Reportes en modo impresión: cabecera de tabla, línea de 2 px y barras con el color; fondo #F6F6F5 y líneas #DEDEDC;
  - `theme-color`: #9B1C2E con la empresa y #15171B al quitar la apariencia.
- Pruebas antiguas retocadas, porque buscaban los textos o colores de antes (cambios queridos):
  - `tests/rediseno/h61-impresion-global-contract.mjs` (cabecera de tabla impresa);
  - `tests/rediseno/h59-resultados-contract.mjs` (fondo de la impresión de Resultados);
  - `tests/fiscal/verifactu-qr-ticket-static-contract.mjs` (ya no busca el rótulo «EMPRESA»);
  - `tests/rediseno/producto-fotos-ui-contract.mjs` (la foto de la etiqueta cambia con el tamaño);
  - `tests/rediseno/ap4d-pantalla-entrada-runtime.mjs` y las pruebas que vigilan las versiones de los archivos.
- Batería: las 561 pruebas activas de Node y PGlite, en verde.

## Lo que no cubre

- El ticket no se imprimió en una impresora de verdad. Se generó el PDF a 80 mm. En QA-A2 hay que imprimir uno.
- El PDF de la hoja de conteo no se generó en el navegador. El cambio se comprobó en el código con la prueba.
- El texto «Recibo sin validez fiscal» lo tiene que revisar el gestor (decisión 8).
- El nombre y el icono de la app por empresa quedan para el final (decisión 7).
- Las etiquetas no se imprimieron en papel adhesivo. Las medidas en mm se comprobaron en el navegador y en el PDF.
- No se probaron todos los informes impresos uno a uno: se miraron Reportes y las reglas comunes de impresión, que usan todos.
- El aviso de alérgenos sale con el tono suave del color de la empresa, no en ámbar. Es la regla común de los mensajes en las pantallas de gestión (`la-apariencia.css`), que pone el mismo fondo a todos. Cambiarla afecta a todos los mensajes, así que no se tocó aquí.

## Horas

Previstas: 25,5. Hechas: unas 20, con las pruebas, porque no se hizo la fase 2 de AP-106 (6 horas). Queda la prueba en QA-A2 (una hora, con la impresora del local).

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos nuevos.

## Siguiente paso

La fase 4 está entera en la rama. Falta probar las entregas en QA-A2 y publicarlas, con permiso. Después viene la fase 5 del plan.
