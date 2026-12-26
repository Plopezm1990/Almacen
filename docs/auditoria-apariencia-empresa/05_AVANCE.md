# Avance de los arreglos

## Entrega 2 · La ventana dice la verdad · hecha en la rama, sin publicar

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
