# 15 · Entrega 2A · TPV en el móvil

Fecha: 26/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla (cada paso con permiso).

Todo se midió en este equipo, en modo local, con datos inventados («Café Demo»). No se tocó QA ni producción.

Hallazgos: AP-03 (el primer producto sale muy abajo), AP-04 (el total no se ve al añadir) y AP-22 (la cabecera del móvil ocupa mucho).

## Resultado frente a lo pedido

El plan pedía: «A 390 px: primer producto por encima del píxel 260 y total visible al añadir. Las pruebas de cobro que ya existen, en verde».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Cabecera del móvil | 164 px en 8 diseños; 112 px en Órbita | 56 px en los 9 | Alto de la cabecera, a 390 × 844 |
| Primer producto por encima del píxel 260 | Entre 626 y 635 px (583 en Órbita) | 232 px sin avisos; 258 px con la línea «Terminal de este navegador: …» | Borde de arriba del primer producto, a 390 × 844, en los 9 diseños. Sale igual en los 9 |
| Productos enteros a la vista | 2 (4 en Órbita sin aviso) | 5 | Los que caben enteros por encima de la barra de abajo |
| Total visible al añadir | La barra de abajo ya existía, en una fila de 62 px | Sigue en una fila: «2 unidades · €5,00 · Ver carrito · Guardar». Los productos no se mueven al añadir | Se añaden 2 productos y se mira la barra |
| Pruebas de cobro | En verde | En verde | La batería entera (544 pruebas), con las 112 de cobro, venta y TPV |

Con un error a la vista (por ejemplo «No se pudo consultar el terminal»), el primer producto baja a 284 px. Es a propósito: el error tiene que verse y conserva su caja.

En otros tamaños:
- 360 × 740: 232 px sin avisos y 258 px con la línea del terminal.
- 320 × 640 (Órbita): 241 px sin avisos y 267 px con la línea del terminal.
- Móvil girado (720 × 450): 232 px y 4 productos enteros sin avisos. Con un error a la vista no cabe ninguno entero.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-22 Cabecera | Una sola línea de 56 px: marca, local, buscar y perfil. «Con L&A Suite» no sale en el móvil. Buscar es un botón de 44 × 44 con la lupa. |
| AP-22 Avisos y Apariencia | En el móvil pasan al menú del perfil. «Avisos» solo sale si hay avisos, con su número. Apariencia abre la ventana de siempre. |
| AP-03 Modo de venta | «Modo caja», «Venta rápida» y «Sala» van en una fila de botones de 44 px. El título «TPV» queda solo para el lector de pantalla. La explicación del modo no sale en el móvil. «Sala / restaurante» se queda en «Sala». |
| AP-03 Buscador | Lupa y texto corto: «Buscar o escanear (F2)». Su nombre para el lector de pantalla es «Buscar producto o escanear código». Esto cambia en todas las anchuras. |
| AP-03 Arqueo | «Abrir arqueo y cierre» baja debajo de los productos en el móvil. No se quita: el Cajero/a no tiene Caja en la barra de abajo. |
| AP-03 Vaciar | En el móvil, «Vaciar carrito» sale de la cabecera y pasa a la tarjeta «Carrito», como «Vaciar», en un botón de 44 px. |
| AP-03 Huecos | En el móvil, los huecos entre bloques bajan de 12 a 8 px. La tira de categorías pierde el marco; sus botones siguen en 44 px. |
| AP-03 Terminal | La caja del terminal no ocupa sitio cuando no tiene nada que decir (en todas las anchuras). En el móvil, «Terminal de este navegador: …» es una línea de texto, no una caja de 44 px. |
| AP-04 Productos que saltan | «Borrador local activo» pasa a la columna del carrito. Antes salía encima de los productos al añadir el primero y los empujaba hacia abajo. |
| AP-04 Barra de abajo | Dice «Ver carrito», porque la tarjeta se llama «Carrito» (antes decía «Ver ticket»). El aviso «Guardado en este equipo» sube por encima de la barra. |

## Cambios que se ven

- **TPV en el móvil:** captura `capturas/ap2a-tpv-antes-y-ahora_claro_390_propietario.png` y `capturas/ap2a-tpv-antes-y-ahora_orbita_390_propietario.png`.
- **TPV con productos en el carrito:** captura `capturas/ap2a-tpv-con-carrito_orbita_390_propietario.png`.
- **Menú del perfil en el móvil** con Apariencia arriba: captura `capturas/ap2a-menu-perfil-movil_claro_390_propietario.png`. En modo local no hay avisos, por eso no sale «Avisos».
- **Tablet y ordenador:** el TPV en Claro, Órbita y Rumbo a 820 y 1440 px se comparó píxel a píxel con la versión anterior. Solo cambia el buscador (lupa y texto). Inicio sale igual, salvo diferencias de 8 a 87 píxeles por el suavizado de las letras.

## Decisiones

- **La cabecera no se esconde al bajar.** El hallazgo lo proponía. No se hizo: si la cabecera se esconde y vuelve, la rejilla de productos se mueve bajo el dedo y se pulsan productos que no se querían. Con 56 px ya no hace falta.
- **Los errores conservan su caja.** Solo la línea informativa del terminal pierde la caja en el móvil.
- **«Abrir arqueo y cierre» baja, no se quita.** Lo necesitan los cargos que no tienen Caja en la barra.
- **Descartado: «AP-110».** Durante el trabajo pareció que la columna de productos medía 422 px y que la barra de abajo salía en dos filas. Era un fallo del banco de pruebas: el servidor local no servía la hoja de estilos compilada. Con ella, las medidas de la auditoría salen iguales (164 / 112 / 635 / 583). No es un hallazgo.

## Archivos

- `fuente.js` y su copia legible `source-recovery/fuente-recuperado.js`, con los mismos cambios: clases para el móvil en el selector de modo, el buscador con lupa, el arqueo y el «Vaciar» del móvil, la caja del terminal, el borrador en la columna del carrito y «Ver carrito».
- `la-orbita-shell.js`: Avisos y Apariencia en el menú del perfil cuando la pantalla es de móvil.
- `la-apariencia.css`: bloque «AP-2A», al final. Todo lo del móvil va dentro de `@media (max-width: 767px)` y fuera del modo caja.
- `index.html`: versiones nuevas (`ap2a-20261226`) de `la-apariencia.css`, `la-orbita-shell.js` y `fuente.js`.
- `.github/scripts/validar-manifiesto-ci.mjs`: cuentas al día (598 pruebas, 578 activas, 479 de Node). Ya estaban atrasadas antes de esta entrega (decían 595, 575 y 476).

## Pruebas

- Prueba nueva: `tests/rediseno/ap2a-tpv-movil-contract.mjs`. Se escribió primero y falló. Cada ajuste posterior (raya bajo «Modo caja», caja vacía del terminal, huecos, línea del terminal) empezó con su comprobación en rojo. Ahora pasa entera. Ejecuta el marco de verdad en jsdom para el menú del perfil en móvil y en ordenador.
- Se actualizaron las pruebas que vigilan versiones y huellas (17 archivos con la versión y `p01-capas-y-migraciones-contract.mjs` con las huellas).
- axe-core (WCAG 2.0, 2.1 y 2.2 A y AA): 0 avisos graves o críticos en el TPV a 390 px en los 9 diseños, con el carrito vacío y con productos, y con el menú del perfil abierto.
- Batería: las 544 pruebas activas de Node y PGlite, en verde. Dos de PGlite necesitan la variable `A09_PGLITE_PACKAGE_ROOT` apuntando a `tests/f3/a09/node_modules/@electric-sql/pglite`. La de Netlify necesita compilar antes (`node .github/scripts/build-netlify-publish.mjs`).

## Lo que no cubre

- Se midió en modo local. En QA hay que ver la línea real del terminal y una venta de verdad con cobro.
- Para añadir productos en local se simula la lectura del catálogo. Con esa simulación, la barra de abajo se queda solo con «Más» al añadir. Pasa igual con la versión anterior, así que no viene de esta entrega. En QA hay que confirmar que con una cuenta real la barra sigue completa.
- La barra «Ver carrito» tapa el final de la columna del carrito mientras se baja. Ya era así. Se ve todo al bajar hasta el final.
- En modo local y sin carrito, el aviso «Guardado en este equipo» puede quedar encima del botón «Abrir arqueo y cierre». No bloquea el toque (deja pasar los clics) y desaparece solo.
- El TPV en tablet y ordenador es la entrega 2B.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar.

## Siguiente paso

1. Probar en QA-A2 (con permiso), junto con la 1A y la 1B: TPV en el móvil con una cuenta real, una venta con cobro, el menú del perfil con avisos y la línea del terminal.
2. Publicar (con permiso).
