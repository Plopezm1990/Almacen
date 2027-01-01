# 27 · Entrega 4B · Editor más claro

Fecha: 27/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla. Cada paso necesita permiso.

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. No hay migraciones.

Hallazgos: AP-40, AP-41, AP-77 y AP-78 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

## Resultado frente a lo pedido

El plan pedía: «Elegir #C00000 enseña el aviso. Nueve miniaturas».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Elegir #C00000 enseña el aviso | La ventana decía «Todo se lee bien.» | Sale «Tu color se parece al rojo de los errores. Prueba uno más oscuro o más azul.», con el botón «Usar el parecido». Ya no dice «Todo se lee bien.» | Chromium a 1440 px: se escribe #C00000 en «Detalle». Al pulsar «Usar el parecido», el detalle pasa a #990026 y el aviso se va |
| Nueve miniaturas | Cada diseño era solo un nombre y una frase | 9 miniaturas de 120 × 72 px, cada una con su menú, una tarjeta y un botón en sus colores | Chromium: 9 miniaturas medidas, 120 × 72 px |
| «Apariencia» solo para quien puede cambiarla | Salía a todos | Si el servidor dice que ese cargo no puede, no sale el botón de la cabecera, ni el botón flotante, ni la entrada del menú de la cuenta, ni la del buscador | Chromium con un servidor falso que dice «no puede»: 0 botones a la vista |
| Editor en el móvil | Vista previa de 212 px y tres botones abajo | Vista previa de 120 px. «Usar en toda la empresa» siempre a la vista. «Probar» y «Volver a la apariencia anterior» van dentro de «⋯» | Chromium a 390 px: vista previa de 120 px, sin desplazamiento a lo ancho |

En las pasadas no hubo errores en la consola.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-40 Rojo de error | El aviso solo miraba el contraste de los colores ya corregidos. #C00000 se lee bien, así que no avisaba. Ahora el motor mira también el tono de «Enlaces», «Botón» y «Detalle». Si es un rojo vivo, ni muy oscuro ni muy claro, avisa y propone un parecido: el mismo color, un poco más azul (granate) y más oscuro en fondo claro, o más claro en fondo oscuro. Los colores que ya traen los diseños y las paletas no avisan, porque los eligió quien diseñó el programa. El granate (#7A1F2B) no avisa. |
| AP-41 Miniaturas | Cada diseño lleva una miniatura de 120 × 72 px con el menú, una tarjeta y un botón, pintados con los colores corregidos del diseño. La miniatura no se lee en voz alta; el nombre del diseño ya lo dice. |
| AP-77 Quién ve «Apariencia» | El motor sabe si la persona puede cambiar la apariencia, por lo que dice el servidor. Marca la página con `data-la-apariencia-cambia="si"` o `"no"`. La hoja esconde el botón de la cabecera y el flotante. El marco y el programa no ponen la entrada en el menú de la cuenta ni en el buscador. Sin servidor (todo en este equipo) o mientras el servidor no ha contestado, se puede. |
| AP-78 Editor en el móvil | Hasta 860 px de ancho, la vista previa se pliega a 120 px. Abajo queda un botón «⋯» («Más acciones», 44 px) y «Usar en toda la empresa». «⋯» abre o cierra «Probar en el programa» y «Volver a la apariencia anterior». Lo que está plegado no recibe el foco del teclado. En pantalla ancha todo sigue igual, sin «⋯». |

## Cambios que se ven

- **Miniaturas (Claro, 1440 px):** captura `capturas/ap4b-miniaturas_claro_1440_propietario.png`.
- **Aviso del rojo (Claro, 1440 px):** captura `capturas/ap4b-aviso-rojo_claro_1440_propietario.png`. «Detalle: #C00000 → #990026» y el botón «Usar el parecido».
- **Editor en el móvil (390 px):** capturas `capturas/ap4b-editor-movil_claro_390_propietario.png` (cerrado) y `capturas/ap4b-editor-mas_claro_390_propietario.png` (con «⋯» abierto).
- **Cargo sin permiso (1440 px):** captura `capturas/ap4b-sin-permiso_claro_1440_propietario.png`. No hay botón «Apariencia» en la cabecera ni flotante. El menú de la cuenta solo tiene «Cambiar tema» y «Modo empleado».

## Archivos

- `la-apariencia.js` (motor):
  - `parecidosAlRojoDeError(colores)`: dice qué campos se parecen al rojo de los errores y qué color propone;
  - `puedeCambiar()` y la marca `data-la-apariencia-cambia` en la página, con el aviso `la-apariencia:permiso`.
- `la-apariencia-editor.js` (ventana): aviso con «Usar el parecido», miniaturas, botón «⋯», vista previa de 120 px en el móvil y botón flotante solo con permiso.
- `la-apariencia.css`: esconde el botón de la cabecera y el flotante a quien no puede.
- `la-orbita-shell.js` (marco): sin «Apariencia» en el menú de la cuenta ni en el buscador a quien no puede.
- `fuente.js` y `source-recovery/fuente-recuperado.js`: lo mismo en el menú de la cuenta y en Organización.
- `index.html`: pide la versión `ap4b-20261227` de los cinco archivos.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`:
  - 613 archivos en el inventario;
  - 592 pruebas activas;
  - 492 pruebas activas de Node.

## Pruebas

- Prueba nueva: `tests/rediseno/ap4b-editor-mas-claro-runtime.mjs`. Usa el motor, la ventana y el marco reales en jsdom. Se escribió primero y falló.
  - A (AP-40): qué rojos avisan y cuáles no; los colores de los 9 diseños no avisan; el parecido ya no avisa; la ventana enseña el aviso y no «Todo se lee bien»; «Usar el parecido» cambia el color y quita el aviso.
  - B (AP-41): 9 miniaturas de 120 × 72 px, con menú, tarjeta y botón en los colores de su diseño.
  - C (AP-77): sin permiso, con permiso y sin servidor; reglas de la hoja; marco y programa.
  - D (AP-78): vista previa de 120 px, «⋯» que abre y cierra, «Usar en toda la empresa» siempre fuera.
  - E: versión en `index.html`.
- Se actualizaron las pruebas que vigilan la versión de estos archivos, y la huella de cada capa en `tests/rediseno/p01-capas-y-migraciones-contract.mjs`.
- Batería: las 558 pruebas activas de Node y PGlite, en verde.

## Lo que no cubre

- El aviso del rojo es una regla de tono y luz. Puede haber un rojo que una persona confunda y la regla no vea. Si pasa, se ajusta la regla.
- El cargo «solo mirar» sigue pudiendo abrir la ventana si alguien llama a `abrirEditor` a mano. El servidor ya no le deja guardar (entrega 5 de apariencia).
- La 4C añadirá, para quien no puede cambiar la apariencia, el modo claro u oscuro de su equipo.
- Hay que mirarlo en QA-A2 con un cargo de verdad sin permiso.

## Horas

Previstas: 15. Hechas: unas 11, con las pruebas. Quedan 4 para la prueba en QA-A2 con varios cargos.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar.

## Siguiente paso

Entrega 4C · Modo oscuro y letra grande por equipo.
