# Avance de los arreglos

## Entrega 1 · El color llega a todo y siempre se lee · hecha en la rama, sin publicar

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
