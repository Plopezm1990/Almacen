# 34 · Entrega 5D · Capas en el CSS

Fecha: 01/01/2027. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla. Cada paso necesita permiso.

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. No hay migraciones.

Hallazgo: AP-90 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

## Resultado frente a lo pedido

El plan pedía: «Capturas iguales. `!important` por debajo de 200». Y el documento 08 añadía: «Primero el envoltorio, sin cambiar reglas».

| Lo pedido | Resultado | Cómo se midió |
|---|---|---|
| Ordenar el CSS en capas (`@layer` base, componentes, diseños, impresión) | Hecho. Todo el CSS propio va en capa: `la-apariencia.css`, `la-pase.css`, el `<style>` de `index.html`, Tailwind (al construir), los 7 archivos `.js` que meten estilos y los 11 `<style>` de `fuente.js` | La prueba nueva lo comprueba archivo a archivo |
| Capturas iguales | Iguales en los 2.757 estados medidos, salvo 15 diferencias de «ruido» que salen igual con el CSS de antes (ver «Pruebas») | «Huella» de estilos calculados de cada elemento, antes y después (ver «Pruebas») |
| `!important` por debajo de 200 | **No se cumple.** Bajan de 1.004 a 706 (298 menos) | Contados en la hoja. Abajo se explica por qué no se puede bajar más sin cambiar otras cosas |

### Por qué no se llega a 200

Quitar un `!important` solo es seguro si, en todas las pantallas, sigue ganando la misma declaración. Se comprobó una a una con los datos de 3.154 estados (45 pantallas, 9 diseños, 4 anchos, impresión, entrada, modo caja, menú plegado, ventanas abiertas y los cargos Cajero/a y Encargado). De los 1.004:

| Grupo | Cuántos | Por qué se quedan |
|---|---|---|
| Se quitan | 298 | Sin ellos gana lo mismo en todos los estados medidos |
| Se deja a propósito | 1 | `[data-la-orbita-qa][hidden]`: la etiqueta de pruebas oculta no se pinta nunca, diga lo que diga otro estilo. Una prueba de la entrega 2 lo vigila |
| Hacen falta | 293 | Sobre todo ganan a estilos escritos dentro de `fuente.js` (en el atributo `style`, por ejemplo `border:1px solid ${C.line}`, que sale 214 veces). Un `style` solo se puede ganar con `!important`. Otros ganan a otro `!important` de la misma hoja |
| No se ven en local | 412 | Pintan pantallas que en este equipo no se pueden abrir: verificación en dos pasos, plataforma, estados de cocina, mesas e historial del TPV, avisos sin conexión… Sin verlos no se puede demostrar que sobran, así que se dejan |

Para bajar de 200 hace falta:

1. Pasar los estilos del atributo `style` de `fuente.js` a clases. Son cientos de piezas (tarjetas, campos, botones, TPV), con riesgo en todas. Cuando el color vaya en una clase, los 293 que hoy ganan al `style` se pueden quitar.
2. Abrir las 412 pantallas restantes con una nube falsa (datos de servidor simulados) y medirlas igual.

Son unas 40 a 60 horas más. Se propone como entrega aparte.

## Qué se arregla

Antes, todo el CSS estaba en el mismo nivel. Para que un diseño ganara a una regla general había que escribir un selector más largo o poner `!important`. Cada arreglo pedía otro `!important`: por eso había 1.004.

Ahora hay cuatro capas, de menos a más fuerza:

| Capa | Qué lleva |
|---|---|
| base | Tailwind, el `<style>` de arranque de `index.html` y las reglas de `html`, `body` y `:root` |
| componentes | El resto de `la-apariencia.css`, `la-pase.css` y los estilos que mete el programa al vuelo |
| diseños | Las reglas propias de un diseño (Órbita, Ascua, Pase…) que tienen que ganar a las generales |
| impresión | Reservada para el papel. Hoy está vacía: las reglas de impresión ganan ya por su propio selector y se quedan en componentes, para no cambiar nada |

Una regla de «diseños» gana a una de «componentes» sin subir el selector ni poner `!important`. Para eso, todo el CSS propio tiene que estar en alguna capa: una regla sin capa ganaría a todas.

Lo que no se mete en capa, a propósito:

- Los `@keyframes` y `@font-face`: las capas no les afectan.
- Tres estilos que no se pintan en la pantalla del programa: la copia para `html2canvas`, el documento del `iframe` y el `@page` del ticket. Viven en otro documento y allí no hay capas con las que competir.

Dentro de la hoja, el orden de las reglas no cambió. Solo se envolvieron en su capa. Donde un `@media` mezclaba reglas de dos capas, se partió en dos `@media` iguales.

## Cambios que se ven

Ninguno. Es lo que se pedía.

| Medida | Antes | Ahora |
|---|---|---|
| `!important` en `la-apariencia.css` | 1.004 | 706 |
| Reglas fuera de capa | todas | 0 |
| Peso de `la-apariencia.css` | 288.990 bytes (50.525 comprimido) | 297.280 bytes (50.676 comprimido) |

La hoja pesa 8 KB más sin comprimir por los envoltorios `@layer`. Comprimida, 151 bytes más.

## Archivos

- `la-apariencia.css`: el orden de capas al principio, cada regla en su capa y 298 `!important` menos.
- `la-pase.css`: el orden y todo en la capa «componentes».
- `index.html`: el `<style>` de arranque en la capa «base», y versiones `?v=ap5d-20261231` de las hojas, `fuente.js`, `plataforma-panel.js`, `dashboard-premium-v2.js` y `la-apariencia-editor.js`.
- `.github/scripts/build-netlify-publish.mjs`: al construir, Tailwind se envuelve en la capa «base».
- `dashboard-premium-v2.js`, `la-apariencia-editor.js`, `owner-bootstrap-prelock.js`, `plataforma-panel.js`, `pm11-compra-mobile-layout-v1.js`, `pm11-compra-mobile-p10-v1.js` y `pm12-p09-historial-informes-movil-v1.js`: sus estilos van en la capa «componentes».
- `fuente.js` y su espejo `source-recovery/fuente-recuperado.js`: una función nueva `enCapa5D` envuelve los 11 `<style>` de las pantallas en «componentes».
- Pruebas: la nueva `tests/rediseno/ap5d-capas-contract.mjs`, y las que vigilan versiones y huellas aceptan la versión nueva.

## Pruebas

- La prueba nueva se escribió antes del cambio y falló en 18 puntos. Ahora pasa entera. Comprueba que todo va en capa, que solo hay cuatro capas con esos nombres, que Tailwind se envuelve al construir y que los `!important` no suben de 705.
- Huellas de estilos: de cada elemento, y de su `::before` y `::after`, se leen todas las propiedades calculadas. Se terminan antes las animaciones. Se recorrieron las 45 pantallas en los 9 diseños a 1.440, 820 y 390 px, la impresión de Saldo, Venta e Inicio, la entrada, el modo caja, el menú plegado, las ventanas de Nuevo, Añadir y Editar de 26 pantallas y los cargos Cajero/a y Encargado. Resultado: 2.757 estados comparados. Salen iguales todos menos 15, y esas 15 no son de esta entrega (se explica abajo).
- La primera comparación dio diferencias. Se buscó la causa y se corrigió la herramienta que decide qué `!important` sobran:
  - Trataba `padding-inline` y `padding-left` (y `border-inline-start` y `border-left`) como propiedades distintas. En pantalla son la misma. 10 `!important` que solo ganaban al `style` por esa vía vuelven a su sitio.
  - Leía mal las reglas anidadas (una regla dentro de otra): les daba el selector corto. Se volvieron a medir los 3.154 estados con el selector completo.
  - Decidía el `!important` por cada parte de una declaración abreviada. Pero `font: … !important` se queda o se va entera: si hace falta su `line-height`, su `font-size` también sigue siendo importante. Por ese fallo, a 820 px el texto del menú plegado de tablet pasaba de 12 a 14 px en 8 diseños. Ahora se decide por declaración entera y ese `!important` vuelve a su sitio.
- Con la herramienta corregida se volvió a sacar la huella de los 775 estados a 820 px (9 diseños). El menú plegado de tablet sale igual que antes. Quedan 3 diferencias, en Configuración, y son el fallo del cursor que se cuenta en «Lo que no cubre»: el mismo código, lanzado dos veces seguidas, da el cursor «no permitido» en una pasada y el de escribir en la otra.
- Las otras 12 diferencias de la foto completa también son ruido: 11 son ese mismo cursor en Configuración y Respaldos a 1.440 y 390 px y en la impresión, y 1 es el botón «Ir a Cocina» que la impresión pilla con el ratón encima (`:hover`). Ninguna cambia con el CSS.
- Pruebas que ya había y que buscaban el texto exacto de la hoja se adaptaron al formato nuevo, sin cambiar lo que vigilan: aceptan la sangría de dentro de la capa, el `!important` ya no es obligatorio donde se quitó porque la capa gana igual (se comprobó con las huellas), aceptan la versión `ap5d-20261231` y el tope de peso de la hoja sube a 298.000 bytes por los envoltorios.
- Al pasar la batería salió un `!important` que la herramienta había quitado y que una prueba de la entrega 2 vigila: `[data-la-orbita-qa][hidden]`. Se devolvió (ver la tabla de arriba).
- Batería completa: 565 de 565 pruebas pasan (las 44 que leen la hoja se repitieron después de devolver ese `!important`).

## Lo que no cubre

- La meta de 200 `!important` (ver arriba).
- Pasar los estilos del atributo `style` de `fuente.js` a clases. El plan lo ponía en esta entrega, pero es lo que permite quitar los 293 `!important` que quedan por necesidad, y tiene su propio riesgo. Va en la entrega aparte que se propone arriba.
- Un fallo que ya existía, visto al comparar: cuando un campo de Órbita está desactivado un momento (mientras carga), `la-orbita-shell.js` le pone la clase `la-orbita-control-disabled` y no se la quita al activarse. El campo «Motivo del cambio» de Configuración puede quedarse con el cursor de «no permitido» aunque se pueda escribir. Sale o no según los tiempos de carga, con el CSS de antes y con el de ahora. No es de esta entrega; se apunta para arreglarlo aparte.
- Las 412 declaraciones de pantallas que no se abren en local siguen como estaban. Como siguen con `!important` y en la capa «componentes», la única diferencia posible es frente a una regla de «diseños» o de «base». Se revisará en QA.

## Horas

Previstas: 30. Hechas: unas 32, con las pruebas y las tres correcciones de la herramienta.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos nuevos.

## Siguiente paso

La 5E: partir `fuente.js` (AP-91).
