# 28 · Entrega 4C · Modo oscuro y letra grande por equipo

Fecha: 27/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla. Cada paso necesita permiso.

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. No hay migraciones.

Hallazgos: AP-79 y AP-80 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

## Una decisión que falta

La decisión 3 del propietario sigue abierta: «¿El modo oscuro es de la empresa o de cada equipo?».

Se hizo lo que recomendaba el informe:

- cada equipo elige;
- la empresa lo puede apagar.

Se puede cambiar. Si el propietario prefiere que lo decida solo la empresa, basta con quitar la ventana «Este equipo» y dejar la casilla de la empresa apagada. No hay datos que mover.

## Resultado frente a lo pedido

El plan pedía: «Los 9 diseños en claro y oscuro con contraste correcto. La preferencia no viaja a otros equipos».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Los 9 diseños en oscuro | No había modo oscuro por equipo | Los 7 diseños claros pasan a oscuro. Pulso y Órbita ya son oscuros y se quedan igual | Chromium a 1440 px, en Panel, TPV, Productos y Caja: 0 textos con poco contraste en los 9 diseños |
| Los 9 diseños en claro | Tampoco había modo claro | Pulso y Órbita pasan a claro. Los otros 7 ya son claros | La misma medida: 0 textos con poco contraste |
| La marca se mantiene | — | El botón conserva su color. El fondo lleva un toque del color de la empresa | Prueba en jsdom: en los 9 diseños y en los dos modos, el botón no cambia de tono más de 20° |
| La preferencia no viaja | — | Se guarda solo en este navegador (`localStorage`, clave `la:apariencia:equipo`). No pasa por el almacén que se copia a la nube | Prueba en jsdom: se mira lo que se escribe en el almacén que viaja; no aparece nada del equipo |
| Letra grande | No había | El texto de 12 px pasa a 15 px, el de 13 px a 16,3 px. Nada se sale por el lado | Chromium a 390 y 1440 px, en Productos: ancho de página igual al de la pantalla |

En las pasadas no hubo errores en la consola.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-79 Claro u oscuro en cada equipo | Ventana nueva «Este equipo», con cuatro opciones: «Como la empresa» (la de siempre), «Claro», «Oscuro» y «Como el equipo» (sigue el ajuste claro u oscuro del ordenador o del móvil, y cambia solo si el equipo cambia). El backlog pedía tres; se añadió «Como la empresa» para que nada cambie hasta que alguien lo elija. El motor toma los colores de la empresa y cambia el fondo, las tarjetas y el texto. El botón y los enlaces siguen siendo los de la empresa. Después corrige lo justo para que todo se lea, como ya hacía con los colores propios. |
| AP-79 La empresa lo puede apagar | En «Apariencia de la empresa» hay una casilla nueva: «Cada equipo puede elegir claro u oscuro». Viene marcada. Se guarda al momento en la ficha de la empresa, que ya llega a todos los equipos. Si se quita, todos los equipos se ven como la empresa y la ventana «Este equipo» lo dice: «La empresa ha elegido que todos los equipos se vean igual.» |
| AP-80 Letra grande | Casilla «Letra grande» en la misma ventana. Agranda todo el programa un 25 %, como el zoom del navegador: el texto de 13 px pasa a 16 px. En Cocina, el plato pasa de 20 a 25 px, la nota de 18 a 22,5 px y la cabecera de 19 a 23,8 px. Siempre se puede elegir, aunque la empresa apague el claro u oscuro, porque es para leer mejor. |
| Dónde se abre | En el menú de la cuenta (arriba a la derecha) y en el menú «Más» de Órbita: «Este equipo». Lo ve cualquier cargo, también quien no puede cambiar la apariencia de la empresa. |
| Mientras se prueba | Si alguien está probando un diseño en «Apariencia de la empresa», se ve tal cual, sin el modo del equipo. |

## Cambios que se ven

- **Ventana «Este equipo» (1440 y 390 px):** capturas `capturas/ap4c-este-equipo_claro_1440_propietario.png` y `capturas/ap4c-este-equipo_claro_390_propietario.png`.
- **Claro en oscuro (1440 px):** captura `capturas/ap4c-claro-en-oscuro_oscuro_1440_propietario.png`.
- **Sello en oscuro (1440 px):** captura `capturas/ap4c-sello-en-oscuro_oscuro_1440_propietario.png`.
- **Órbita en claro (1440 px):** captura `capturas/ap4c-orbita-en-claro_claro_1440_propietario.png`. El menú lateral toma el coral de Órbita. La cabecera grande del Panel sigue con su dibujo de planeta.
- **Letra grande en oscuro (390 y 1440 px):** capturas `capturas/ap4c-letra-grande_oscuro_390_propietario.png` y `capturas/ap4c-letra-grande_oscuro_1440_propietario.png`.
- **La empresa lo apaga (1440 px):** captura `capturas/ap4c-empresa-lo-apaga_claro_1440_propietario.png`. Las cuatro opciones de color están apagadas; «Letra grande» se puede marcar.

## Archivos

- `la-apariencia.js` (motor):
  - `preferenciasEquipo()` y `guardarPreferenciasEquipo()`: leen y guardan lo de este equipo;
  - `coloresParaModo(colores, modo)`: lleva unos colores a claro u oscuro sin perder la marca;
  - `modoEquipo()` y `empresaPermiteEquipo()`;
  - al aplicar, marca la página con `data-la-modo-equipo` y `data-la-letra="grande"`;
  - escucha el cambio de claro u oscuro del equipo y el aviso `la:empresa-equipo`.
- `la-apariencia-editor.js` (ventana): ventana «Este equipo» (`abrirEquipo()`), con teclado, Escape y foco que vuelve; casilla de la empresa en «Apariencia de la empresa».
- `la-apariencia.css`:
  - «Letra grande» (`zoom: 1.25` sobre el programa);
  - Órbita llevado a claro: su marco volvía a poner los colores oscuros; ahora hereda los del motor.
- `la-orbita-shell.js` (marco): «Este equipo» en el menú de la cuenta.
- `fuente.js` y `source-recovery/fuente-recuperado.js`:
  - pasan a la apariencia el permiso de la empresa (`aparienciaPorEquipo` en la ficha de la empresa) y lo guardan;
  - «Este equipo» en el menú «Más» de Órbita.
- `index.html`: pide la versión `ap4c-20261227` de los cinco archivos.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`:
  - 614 archivos en el inventario;
  - 593 pruebas activas;
  - 493 pruebas activas de Node.

## Pruebas

- Prueba nueva: `tests/rediseno/ap4c-modo-equipo-runtime.mjs`. Usa el motor y la ventana reales en jsdom. Se escribió primero y falló (11 fallos).
  - M: lo guardado es solo del equipo; Claro en oscuro; los 9 diseños en los dos modos con contraste correcto (texto 4,5, botón 3); la marca se mantiene; colores propios (granate) en oscuro; la empresa lo apaga y lo vuelve a permitir sin recargar; «Como el equipo» sigue al sistema; durante una prueba no cambia; letra grande; al abrir el programa ya sale como se dejó.
  - P: la ventana «Este equipo» (cuatro opciones, casilla, al momento, Escape); con la empresa en contra, opciones apagadas y letra grande libre.
  - A: la casilla de la empresa en «Apariencia de la empresa» guarda en la ficha.
  - S: marco y programa (menú de la cuenta, menú «Más», ficha de la empresa).
  - V: versión en `index.html`.
- Chromium (copia compilada): los 9 diseños sin modo, en oscuro y en claro, en Panel, TPV, Productos y Caja. Se mide el contraste de cada texto visible con su fondo. Resultado: 0 fallos en los 27 recorridos.
- Se actualizaron las pruebas que vigilan la versión de estos archivos, y la huella de cada capa en `tests/rediseno/p01-capas-y-migraciones-contract.mjs`.
- Batería: las 559 pruebas activas de Node y PGlite, en verde.

## Lo que no cubre

- Las capturas de Cocina no tienen comandas (los datos inventados no traen ninguna). Los tamaños de Cocina salen de la hoja: 20, 18 y 19 px por 1,25.
- Los PDF, tickets y etiquetas no cambian con el modo del equipo. El papel siempre es blanco.
- Con «Letra grande» en un móvil pequeño caben menos cosas a lo ancho. Se recoloca solo, pero hay que mirarlo en QA-A2 con datos de verdad.
- Si la empresa usa una paleta o colores propios, el modo del equipo también se aplica a esos colores. Se probó con el granate, no con todas las combinaciones posibles.
- Hay que mirarlo en QA-A2, en dos equipos a la vez, para ver que lo de uno no llega al otro.

## Horas

Previstas: 20. Hechas: unas 15, con las pruebas. Quedan 5 para la prueba en QA-A2 con dos equipos.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones. El campo `aparienciaPorEquipo` de la ficha de la empresa se puede quedar: nadie más lo lee. Lo guardado en cada equipo (`la:apariencia:equipo`) tampoco molesta.

## Siguiente paso

Entrega 4D · Pantalla de entrada.
