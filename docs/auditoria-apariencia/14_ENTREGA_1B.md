# 14 · Entrega 1B · Accesibilidad básica

Fecha: 26/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla (cada paso con permiso).

Todo se midió en este equipo, en modo local, con datos inventados («Café Demo»). No se tocó QA ni producción.

## Resultado frente a lo pedido

El plan pedía tres cosas. Las tres se cumplen en local.

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| axe en 45 pantallas × 9 diseños sin «serious» | En las 1.215 medidas (9 diseños × 3 anchos × 45 pantallas) había avisos graves: nombre del perfil y del buscador distinto de lo que se ve en las 1.215; contraste en 742; zona que se desplaza sin teclado en 81; un botón demasiado pequeño en 1. | 0 avisos graves o críticos en las 1.215. | axe-core, reglas WCAG 2.0, 2.1 y 2.2 A y AA, como Propietario, a 390, 820 y 1440 px. |
| Recorrido con Tab | El Tab saltaba hacia atrás: 1 vez en Órbita 1440 y 3 en Órbita 390 (Inicio y Productos). La cabecera (buscar, avisos, perfil) llegaba después de todo el contenido. No había forma de saltar el menú. | El primer Tab es «Saltar al contenido» en las 45 pantallas. 0 saltos hacia atrás en Órbita 1440, Órbita 390, Claro 1440 y Pulso 820. Foco visible siempre. | Tab de verdad, hasta 400 pasos por pantalla, comparando la posición de cada paso con el anterior. |
| Inicio de cada cargo sin botones muertos | Órbita: 3 botones que no hacían nada para Propietario, 6 para Cajero/a y Camarero/a, 5 para Churrero/a y 2 para Encargado. Claro: 3 para Propietario. | 0 en los 9 diseños. | Se pulsa cada botón de Inicio y se mira si cambia algo. Órbita y Claro con los 5 cargos a 1440 px; los otros 7 diseños con Propietario, Cajero/a y Churrero/a a 820 px. |

Dos pantallas («Mapa» y «Avisos») no tienen ningún botón dentro, ni antes ni ahora; por eso el Tab no entra en ellas.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-13 Nombres distintos de lo que se ve | El perfil se llama «AV, perfil». El buscador, «Buscar en la suite, Ctrl K», con un espacio entre el texto y la tecla. |
| AP-45 Número de avisos | Los botones del menú con número lo dicen: «Pedidos, 3 avisos». Hay un espacio entre el nombre y el número, así lo visible está dentro del nombre. |
| AP-14 Rótulo «OPERACIÓN» | Más contraste: entre 5,67:1 (Ascua) y 6,47:1 (Patio). |
| AP-15 Zonas que se desplazan | Las tablas y zonas que se desplazan se pueden enfocar con Tab y tienen nombre. Se revisan otra vez 0,4 s después de abrir la pantalla, porque algunas tablas cambian al pintarse. |
| AP-16 «Saltar al contenido» | Primer enlace de la página. Solo se ve al llegar con Tab. Lleva al título de la pantalla. |
| AP-46 Título | Cada pantalla tiene un título principal (oculto a la vista, lo lee el lector de pantalla). La pestaña del navegador dice «Pantalla · Negocio · L&A Suite». Al cambiar de pantalla, el foco va al título, salvo si hay una ventana abierta o se está escribiendo. |
| AP-17 Claro u oscuro | La página declara si el diseño es claro u oscuro. Las barras de desplazamiento y los controles del navegador salen del color correcto. |
| AP-18 Orientación | Se quita «solo vertical» de la app instalada. Ya se puede girar la tablet. |
| AP-19 «Pulso de ventas» | Solo lo ve quien puede ver Resultados. |
| AP-20 Pendientes y cifras de Inicio | «Pendientes del día» solo trae lo que esa persona puede abrir. Las cifras de Inicio (por ejemplo, «Mesas ocupadas») llevan a su pantalla. Antes abrían un detalle que, con un diseño activo, está oculto: el clic no hacía nada a la vista. |
| AP-96 Accesos vacíos | El bloque de accesos no se pinta si no hay accesos. Es un grupo con nombre. |
| AP-21 Palabras partidas | Los botones ya no parten palabras por la mitad. |
| AP-47 Orden del Tab | El código va en el orden en que se lee. Se quitó `order` y `column-reverse` de la hoja de estilos. Cambios: la cabecera va antes del contenido; en Inicio de Órbita, cifras, resumen, secundarias y detalle; en Productos, «Nuevo producto» primero; en el modo caja, «Salir del modo caja» primero. |
| AP-48 Casillas | Casilla de 24 px con borde y marca visible, dentro de una fila de 44 px. |
| AP-49 Botones desactivados | Ya no se apagan con transparencia. Fondo de tarjeta, texto secundario y borde discontinuo. En Caja se dice qué falta para abrir la sesión. |
| AP-50 Modo de alto contraste | El botón activo se marca con un borde del sistema. |
| AP-51 Nombre del local | Ya no pasa por debajo del botón «««». Si no cabe, se corta con «…» y se ve entero al pasar el ratón. |
| Además | Los avisos fijos en rojo, la cabecera de impresión de Reportes y Resultados, y el ámbar al imprimir pasan el contraste mínimo. |

## Cambios que se ven

- **Productos, en el ordenador:** «Nuevo producto» pasa a la izquierda, antes de «Importar / exportar» y «Ajuste entre productos». En el móvil ya iba primero. Captura: `capturas/ap1b-productos-principal-primero_orbita_1440_propietario.png`.
- **Modo caja, en el ordenador:** «Salir del modo caja» pasa de la derecha a la izquierda, junto a «TPV». En el móvil queda igual.
- **Inicio de Órbita para empleados:** sin «Pulso de ventas» si no pueden ver Resultados, y sin botones que no hacen nada. Captura: `capturas/ap1b-inicio-sin-pulso-ni-botones-muertos_orbita_1440_cajero.png`.
- **Botón de papelera en Productos (Órbita):** sin el recuadro blanco; ahora con borde, como los demás.
- **«Saltar al contenido»:** captura `capturas/ap1b-saltar-al-contenido_orbita_1440_propietario.png`.

El resto de Inicio, Productos y TPV en Órbita y Claro a 390 y 1440 px se comparó píxel a píxel con la versión anterior: solo cambian los puntos de esta lista y detalles de 1 a 3 píxeles.

## Decisiones

- **Cifras de Inicio que llevan a su pantalla.** Otra opción era enseñar el detalle oculto. No se hizo: en Órbita esa zona está apagada a propósito, y en los demás diseños se abre con «Ver detalle operativo». La pantalla de destino ya tiene la lista completa.
- **El título de la pantalla no se ve.** Se pone para el lector de pantalla y para la pestaña del navegador. No cambia el aspecto. Tres piezas que buscaban el primer título de la pantalla (Inicio, Pase y el marco) se ajustaron para no confundirlo con el suyo; si no, Inicio se ocultaba entero.
- **Un solo orden para todos los anchos.** Antes el orden de la barra del modo caja dependía del ancho. Ahora es el mismo en todos, y es el del código.

## Archivos

- `fuente.js` y su copia legible `source-recovery/fuente-recuperado.js`, con los mismos cambios.
- `la-orbita-shell.js`: nombres de perfil y buscador, zonas que se desplazan y cabecera antes del contenido.
- `la-apariencia.css` y `la-apariencia.js`: contraste del rótulo, claro u oscuro, casillas, desactivados, alto contraste, palabras partidas y orden sin `order`.
- `dashboard-premium-v2.js` y `la-pase-panel.js`: no confunden el título oculto con el suyo.
- `manifest.json`: sin «solo vertical».
- `index.html`: versiones nuevas (`ap1b-20261226`).

## Pruebas

- Prueba nueva: `tests/rediseno/ap1b-accesibilidad-contract.mjs`. Se escribió primero y falló. Cada arreglo nuevo (orden del Tab, Productos, número de avisos, cifras de Inicio) empezó con su prueba en rojo. Ahora pasa entera.
- Se actualizaron 5 pruebas antiguas que fijaban lo que esta entrega cambia a propósito (gris del desactivado, `order` del modo caja, número de colores, huella de Inicio, título del marco), y las que vigilan versiones y huellas.
- Batería: las 543 pruebas activas de Node y PGlite, en verde. Dos de PGlite necesitan la variable `A09_PGLITE_PACKAGE_ROOT` apuntando a `tests/f3/a09/node_modules/@electric-sql/pglite`. La de Netlify necesita compilar antes (`node .github/scripts/build-netlify-publish.mjs`).

## Lo que no cubre

- La medida con axe y con Tab es automática. No sustituye a una persona que use lector de pantalla. Eso es de la fase 2.
- El recorrido con Tab se midió como Propietario en 4 combinaciones de diseño y ancho, no en las 27.
- En modo local, «Mesas ocupadas» y «Comandas activas» muestran «—» porque no hay servidor. En QA hay que ver que llevan a TPV y a Cocina con datos.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar.

## Siguiente paso

1. Probar en QA-A2 (con permiso), junto con la 1A: Tab desde el principio, Inicio con un empleado, Productos y modo caja.
2. Publicar (con permiso).
