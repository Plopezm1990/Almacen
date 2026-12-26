# 16 · Entrega 2B · TPV en tablet y ordenador

Fecha: 26/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla (cada paso con permiso).

Todo se midió en este equipo, en modo local, con datos inventados («Café Demo»). No se tocó QA ni producción. Para ver la tarjeta de la caja con cajas abiertas o libres, se simuló la respuesta del servidor dentro del navegador.

Hallazgos: AP-23 (formulario del fondo con la caja ya abierta), AP-24 (aviso de cajas en tono de error), AP-25 (modo caja a 1440 px), AP-52 (aviso «Borrador local activo» siempre a la vista), AP-97 (F2 y F9 sin teclado) y AP-98 (el mismo error en dos sitios).

## Resultado frente a lo pedido

El plan pedía: «Con caja abierta no hay formulario de fondo. «Guardar pedido» siempre libre. Un solo aviso por error».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Con caja abierta no hay formulario de fondo | Salía el formulario entero: selector, «Fondo inicial (€)», «Abrir fondo» y la nota «Todas las cajas activas tienen una sesión en curso.» | Una línea: «Caja 1 abierta · Ver arqueo». Si además queda alguna caja libre, sale «Abrir otra caja» | TPV en Claro a 1440 × 900 con una caja abierta, otra libre, las dos a la vez y una en cierre |
| «Guardar pedido» siempre libre | A 1440 × 900 el botón quedaba en 811–855 px, debajo de la tarjeta de la caja | Queda en 705–749 px y no lo tapa nada (el punto central del botón es el propio botón) | Posición del botón y `elementFromPoint` en su centro |
| «Guardar pedido» se lee | En 8 de los 9 diseños fuera del modo caja el botón tenía el color del fondo: blanco sobre blanco en Claro, oscuro sobre oscuro en Órbita | Color de acento con su texto, en los 9 diseños | Colores del botón en Chromium y axe-core |
| Un solo aviso por error | Cada error salía arriba, encima del buscador, y otra vez junto al botón | Si falla al tocar un producto, el aviso sale arriba, junto a los productos. Si falla «Guardar», cobrar o venta rápida, sale solo junto al botón | Se fuerza un error en cada caso y se cuentan los avisos a la vista: 1 en todos |
| Modo caja a 1440 px (Órbita) | La cuenta era una banda abajo (desde el píxel 572) y dejaba un hueco vacío encima | Productos a la izquierda (937 px, dos tercios) y cuenta a la derecha (469 px, un tercio), de arriba abajo. «Guardar pedido» siempre abajo de la cuenta | Cajas del modo caja a 1440, 1280 y 1024 px |

En otros tamaños del modo caja:
- 1280 × 800: cuenta de 415 px a la derecha.
- 1024 × 768: productos 660 px, cuenta 330 px. El nombre de cada línea va en su propia fila y los botones − y + debajo, a la derecha, para que el nombre no se parta en tres líneas.
- 820 px y 390 px: se queda la banda de abajo de antes (a 820, la cuenta empieza en el píxel 840 y mide 300).
- Ningún tamaño desborda en horizontal.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-23 Caja del TPV | Con una caja abierta, el TPV muestra una línea corta: «Caja 1 abierta» (o «2 cajas abiertas») y «Ver arqueo». El formulario del fondo sale solo si no hay ninguna abierta y queda alguna libre, o si se pulsa «Abrir otra caja». En ese caso lleva «Cancelar». |
| AP-23 Estados sin formulario | Si ninguna caja está libre: «Ninguna caja está libre para abrir ahora.» Mientras consulta: «Consultando la caja…». Si la consulta falla, el error, «Reintentar» y «Ver arqueo». |
| AP-24 Texto neutro | «Todas las cajas activas tienen una sesión en curso.» se cambia por «La caja ya está abierta. Puedes vender.» (o «Las cajas ya están abiertas. Puedes vender.»). Sale como texto normal, no como caja de aviso de colores. Vale también para Arqueo y Cocina, que usan el mismo selector. |
| AP-24 Selector | Si no queda ninguna libre, el selector dice «Ninguna caja libre» en lugar de «Selecciona una caja». Si la consulta falló, sigue diciendo «Selecciona una caja»: no se sabe si hay cajas libres. |
| AP-25 Modo caja | En Órbita, a partir de 1024 px, la cuenta pasa a una columna a la derecha (un tercio del ancho) que ocupa todo el alto. El total y «Guardar pedido» van al final de la columna. |
| AP-52 Pedido sin terminar | «Borrador local activo» ya no sale al añadir productos. Sale solo al volver al TPV con un pedido a medias: «Tienes un pedido sin terminar», «Se guarda en este equipo 24 h desde el último cambio.», «Seguir» y «Vaciar». Desaparece con «Seguir» o al cambiar el carrito. |
| AP-97 F2 y F9 | El buscador dice «Buscar o escanear (F2)» y el botón «F9 · Guardar pedido» solo con ratón (`pointer: fine`). En una pantalla táctil dicen «Buscar o escanear» y «Guardar pedido». Los atajos siguen funcionando con teclado. |
| AP-98 Un solo aviso | El aviso de arriba queda para los errores al tocar un producto. Los demás errores salen solo junto al botón. Si el aviso, o el botón que va después, queda fuera de la pantalla, la pantalla se mueve para que se vean los dos. |

## Cambios que se ven

- **Modo caja a 1440 px:** captura `capturas/ap2b-modo-caja-antes-y-ahora_orbita_1440_propietario.png`.
- **Caja abierta en el TPV:** captura `capturas/ap2b-caja-abierta-antes-y-ahora_claro_1440_propietario.png`. A la derecha, la línea «Caja 1 abierta · Ver arqueo» y «Guardar pedido» con su color.
- **Pedido sin terminar al volver al TPV:** captura `capturas/ap2b-pedido-sin-terminar-antes-y-ahora_claro_1440_propietario.png`.
- **Comparación píxel a píxel** con la versión anterior (Claro, Órbita y Rumbo, a 390, 820 y 1440 px): Inicio sale igual. Arqueo cambia solo el texto del selector (unos 750 píxeles). El TPV cambia donde se esperaba: la tarjeta de la caja, el aviso del borrador y el color de «Guardar pedido».
- **Móvil (390 px):** la rejilla de productos no se mueve. Los productos empiezan a la misma altura que en la 2A.

## Decisiones

- **El buscador dice «Buscar o escanear»**, en infinitivo, como ya decía. El hallazgo proponía «Busca o escanea». Se deja igual para no cambiar un texto que la gente ya conoce.
- **«Abrir otra caja» en lugar de esconder el formulario para siempre.** Un local con dos cajas puede necesitar abrir la segunda desde el TPV.
- **Regla de los avisos:** el error de un producto sale junto a los productos; el de un botón, junto al botón. Así cada aviso sale donde se pulsó.
- **El color de «Guardar pedido» venía de antes.** Una regla de la apariencia pintaba con el color de fondo todo lo que había en la columna de la cuenta, también el botón. Se vio midiendo esta entrega y se arregla aquí. El modo caja de Órbita ya tenía su propia regla para el botón y no se toca.
- **Pruebas antiguas al día.** Tres pruebas buscaban el texto «Borrador local activo» (`a06-2-ui-contract.mjs`, `b11-offline-boundary-contract.mjs` y `ap2a-tpv-movil-contract.mjs`). Ahora buscan «Tienes un pedido sin terminar». La de la 2A también acepta el buscador sin «(F2)» en pantallas táctiles. Y `cfg6e-ui-contract.mjs`, que vigila el aviso junto a «Guardar pedido», acepta la condición nueva (no sale ahí si el error vino de un producto).

## Archivos

- `fuente.js` y su copia legible `source-recovery/fuente-recuperado.js`, con los mismos cambios: el resumen de cajas (`resumenCajasC01`), la tarjeta corta de la caja, el aviso del pedido sin terminar, F2 y F9 solo con ratón y la regla de un solo aviso.
- `la-apariencia.css`: bloque «AP-2B», al final. La nota neutra del selector, el color de «Guardar pedido», la columna de la cuenta del modo caja de Órbita (desde 1024 px) y el sitio del aviso del pedido sin terminar en el modo caja.
- `index.html`: versiones nuevas (`ap2b-20261226`) de `la-apariencia.css` y `fuente.js`. `la-orbita-shell.js` no cambia.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`: 599 pruebas, 579 activas, 480 de Node.

## Pruebas

- Prueba nueva: `tests/rediseno/ap2b-tpv-escritorio-contract.mjs`. Se escribió primero y falló (36 comprobaciones en rojo). Cada ajuste posterior (nombres a 1024 px, color del botón, aviso que empujaba el botón fuera de la pantalla, selector con error, aviso estrecho) empezó con su comprobación en rojo. Ahora pasa entera. Ejecuta de verdad la función que resume las cajas con cajas abiertas, libres, en cierre y sin cajas.
- Se actualizaron las pruebas que vigilan versiones y huellas (17 archivos con la versión y `p01-capas-y-migraciones-contract.mjs` con la huella de `la-apariencia.css`).
- axe-core (WCAG 2.0, 2.1 y 2.2 A y AA): 0 avisos graves o críticos en el TPV con 2 productos en los 9 diseños, a 1440 y 1024 px fuera del modo caja, a 1440 px en modo caja, y a 820 y 390 px. Antes de esta entrega, el modo caja de 7 diseños y el TPV de Órbita fuera del modo caja ya daban un aviso de contraste en «Guardar pedido».
- Batería: las 545 pruebas activas de Node y PGlite, en verde (la primera vuelta dio 544: faltaba poner al día `cfg6e-ui-contract.mjs`). Dos de PGlite necesitan la variable `A09_PGLITE_PACKAGE_ROOT` apuntando a `tests/f3/a09/node_modules/@electric-sql/pglite`. La de Netlify necesita compilar antes (`node .github/scripts/build-netlify-publish.mjs`).

## Lo que no cubre

- Las cajas abiertas y libres se simularon en el navegador. En QA hay que verlo con cajas de verdad: una abierta, dos abiertas, una en cierre y ninguna.
- El aviso del pedido sin terminar se probó volviendo al TPV desde otra pantalla. En QA hay que probarlo también recargando la página y en otro día dentro de las 24 h.
- La regla de un solo aviso se probó con el error que da el modo local al guardar. En QA hay que ver un error real del servidor, por ejemplo sin caja abierta.
- La columna de la cuenta a la derecha es solo para el modo caja de Órbita, que es el que tenía el hueco. Los otros 8 diseños ya ponían la cuenta a la derecha.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar.

## Siguiente paso

1. Probar en QA-A2 (con permiso), junto con la 1A, la 1B y la 2A: TPV en tablet y ordenador con cajas reales, una venta con cobro, el pedido sin terminar y un error del servidor.
2. Publicar (con permiso).
3. Seguir con la entrega 2C (Cocina y conexión).
