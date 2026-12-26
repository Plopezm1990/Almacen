# 13 · Entrega 1A · Imprimir y ver lo que no se ve

Fecha: 26/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla (cada paso con permiso).

Todo se midió en este equipo, en modo local, con datos inventados («Café Demo»). No se tocó QA ni producción.

## Qué se arregla

| Hallazgo | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| AP-01 Ticket reimpreso | Desde «Ver historial completo», con la lista desplazada, el ticket salía cortado o en blanco. Venta 9: 56 letras. Venta 41: 0 letras. Además, salía cortado por la derecha (faltaba la columna TOTAL) y con un velo gris. | Sale entero, en una sola hoja de 80 mm, sin gris ni sombra. Venta 1: 441 letras. Venta 4: 467. Venta 9: 441. Venta 41: 439. | PDF del navegador y texto del PDF, en Claro, Órbita, Oliva y Pase. Captura: `capturas/ap1a-ticket-reimpreso-fila-41_pase_80mm_propietario.png` |
| AP-02 «Total del mes» en Facturas de compra | Cifras blancas sobre tarjeta casi blanca: 1,01:1. | Colores comunes del diseño. Cifras entre 14,07:1 y 16,37:1. Rótulos entre 5,71:1 y 9,34:1. Letra de 12 px. | Contraste medido en los 9 diseños, a 390 y 1440 px. Captura: `capturas/ap1a-facturas-total-del-mes_claro_390_propietario.png` |
| AP-08 Ctrl+P sin zona de papel | Hoja en blanco (por ejemplo, en Caja). | Sale la pantalla, sin menú, cabecera, barra de abajo ni avisos flotantes. En los diseños oscuros (Órbita y Pulso) el papel sale en claro. | PDF de Caja, TPV, Cocina e Inicio en Claro, Órbita y Pulso: Caja 3 hojas y 2.143 letras; ninguna hoja con el menú. Captura: `capturas/ap1a-impresion-caja_orbita_a4_propietario.png` |
| AP-09 Tabla de márgenes repetida | «Reportes y rotación» impreso repetía la tabla. | Al imprimir, la tabla de pantalla queda oculta y solo sale la de papel. | Estilo calculado al imprimir, en Claro y Órbita: pantalla `none`, papel `table`. |
| AP-10 Barra de abajo (todos menos Órbita) | Se quedaba encendida la pestaña anterior. | La pantalla dice cuál está activa. Si no está en la barra, se enciende «Más». En táctil, lo tocado ya no se queda pintado. | 45 pantallas a 390 px en Claro, Oliva y Pase: 45 bien, 0 mal. También con toques reales. |
| AP-44 Barra de abajo en Órbita | Casi nunca había una pestaña encendida. | Igual que arriba. | 45 pantallas a 390 px en Órbita: 45 bien. |
| AP-11 Aviso «Guardado en este equipo» | Tapaba «Resultados» y «Más». Letra de 11 px. | En el móvil sube por encima de la barra. Letra de 12 px. Ningún botón de la barra queda tapado. | Posición medida a 390 px: el aviso acaba en el píxel 768 y la barra empieza en el 779. Captura: `capturas/ap1a-aviso-sobre-la-barra_claro_390_propietario.png` |
| AP-12 Error en inglés en Caja y TPV | «Cannot read properties of null (reading 'from')». | «Estás trabajando solo en este equipo. Para abrir una caja, inicia sesión.» | Texto de las dos pantallas en modo local. |

## Decisiones

- **Ticket sin «portal».** El plan proponía pintar el ticket fuera de la pantalla mientras se imprime. No se hizo: muchas reglas de los diseños solo valen dentro de la pantalla y el ticket las perdería. En su lugar, al imprimir el ticket, lo que lo contiene deja de desplazarse. El resultado es el mismo y no toca el resto.
- **El aviso no se oculta solo.** El plan proponía ocultarlo a los 3 segundos. No se hizo: en modo local es la única señal de que nada se sube al servidor. Ahora no tapa la barra. Puede tapar un poco del contenido, que se puede desplazar.
- **La barra la decide la pantalla.** Antes el marco adivinaba la pestaña por el texto y la ruta. Ahora el marco solo pone el estilo. Así no hay dos piezas que se contradicen.

## Archivos

- `fuente.js` y su copia legible `source-recovery/fuente-recuperado.js`, con los mismos cambios: regla de impresión, tarjeta «Total del mes», las dos barras de abajo y el mensaje de caja sin servidor.
- `la-orbita-shell.js`: ya no toca qué pestaña está encendida.
- `la-apariencia.css`: «hover» solo con ratón, aviso sobre la barra, papel sin velo y papel claro en los diseños oscuros.
- `index-storage-bootstrap.js`: el aviso a 12 px.
- `index.html`: versiones nuevas (`ap1a-20261226`) para que los equipos no usen la copia vieja.

## Pruebas

- Prueba nueva: `tests/rediseno/ap1a-imprimir-y-ver-contract.mjs`. Se escribió primero y falló en 30 puntos. Ahora pasa entera. Incluye una ejecución real de las dos funciones de caja sin servidor.
- Se actualizaron las pruebas que vigilan la versión y la huella de los archivos cambiados.
- Batería: las 542 pruebas activas de Node y PGlite, en verde. Dos de PGlite necesitan la variable `A09_PGLITE_PACKAGE_ROOT` apuntando a `tests/f3/a09/node_modules/@electric-sql/pglite`. La de Netlify necesita compilar antes (`node .github/scripts/build-netlify-publish.mjs`).

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar.

## Siguiente paso

1. Probar en QA-A2 (con permiso): reimprimir un ticket con la lista desplazada, Ctrl+P en Caja y la barra en el móvil.
2. Publicar (con permiso).
