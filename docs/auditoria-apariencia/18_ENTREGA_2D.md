# 18 · Entrega 2D · Caja, fichar y cargos (parte 1: Caja)

Fecha: 26/12/2026. Estado: la parte 1 está hecha en la rama `claude/determined-noether-ezmebw`. Falta la parte 2, probar en QA y publicar (cada paso con permiso).

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. El modo local no tiene sesiones de caja en el servidor. Para ver el recorrido completo, se simuló dentro del navegador un servidor de caja falso: abrir, iniciar el cierre, contar, explicar la diferencia y cerrar.

La 2D tiene dos partes:

- **Parte 1 (esta):** AP-07 (el cierre de caja estaba escondido en la Cocina), AP-55 (la tarjeta «Abrir caja» hablaba de sesión y arqueo) y AP-29 (la barra de abajo del cajero).
- **Parte 2 (siguiente):** AP-30 (cada empleado ficha solo él, con su botón grande) y AP-56 (cargo «Cocina»). El cargo «Cocina» seguramente pide una migración en el servidor, con su archivo de deshacer probado antes.

## Decisiones del propietario que se dan por buenas

Había dos decisiones abiertas: la 5 (llevar el cierre a Caja) y la 6 (crear el cargo «Cocina»). El propietario pidió seguir con la 2D, así que se toma la opción recomendada en las dos: **sí**. La parte 1 hace la 5. La 6 va en la parte 2.

## Resultado frente a lo pedido

El plan pedía: «Abrir y cerrar caja sin salir de Caja. Permisos por cargo, también en el servidor».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Abrir caja sin salir de Caja | En Caja salía «Abrir sesión de caja» y un texto sobre sesión y arqueo. El cierre no tenía botones que funcionaran | Tarjeta «Abrir caja»: «Cuenta el dinero que hay en el cajón y escríbelo.», campo «Dinero en el cajón (€)» y botón «Abrir caja». Al abrir: «Caja abierta en Caja principal con €50,00 en el cajón.» | Chromium con el servidor falso, en Claro, Órbita, Pase y Ascua, a 390, 820 y 1440 px |
| Cerrar caja sin salir de Caja | Había que ir a Cocina → «Mostrar gestión avanzada» → «Cierre de caja» | En Caja, debajo de «Cerrar caja», tres pasos: **1 Contar**, **2 Explicar la diferencia**, **3 Cerrar**. El paso actual se marca, y los hechos llevan ✓ | Recorrido completo: abrir con 50 € → iniciar cierre → contar 119,50 € → falta 0,50 € (paso 2) → escribir el motivo (paso 3) → «Finalizar» se activa → caja cerrada → vuelve «Abrir caja» |
| Permisos por cargo, también en el servidor | — | Abrir y cerrar siguen yendo por las mismas funciones del servidor de antes, con las mismas comprobaciones de cargo. No se cambió nada en el servidor | Pruebas de servidor y de pantalla que ya existían, todas en verde |

Más medidas:
- axe-core (WCAG 2.0, 2.1 y 2.2, A y AA): 0 avisos graves o críticos al abrir, con la caja abierta y en el paso 2. En Claro, Órbita, Pase y Ascua.
- Ningún tamaño desborda en horizontal.
- El paso actual lo anuncia el lector de pantalla («paso actual»). La lista se llama «Pasos para cerrar la caja».

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-07 Cierre en Caja | La pantalla Caja muestra arriba «Abrir caja» (si no hay caja abierta) o «Cerrar caja» (si la hay), con un botón «Actualizar». Es la misma pieza que usaba la Cocina, en un «modo caja» que no lee comandas. |
| AP-07 Tres pasos | Paso 1 «Contar»: «Cuando dejes de vender, pulsa «Iniciar cierre» y cuenta el dinero del cajón.». Paso 2 «Explicar la diferencia»: «Falta o sobra dinero. Escribe por qué.». Si la diferencia pide aprobación, dice que está pendiente o que se rechazó. Paso 3 «Cerrar». |
| AP-07 Cocina | El cierre ya no está en la Cocina. En su sitio, una tarjeta corta: «El cierre de caja se hace en la pantalla Caja.» con el botón «Ir a Caja». Si la caja se está cerrando: «La caja se está cerrando. Termínalo en la pantalla Caja.». El botón solo sale a quien puede abrir Caja. |
| AP-07 Sin aviso rojo | Sin caja abierta, Caja ya no muestra en rojo «no hay sesión de caja». Muestra la tarjeta «Abrir caja». |
| AP-07 Todos los locales | Si arriba está elegido «Todos los locales»: «Elige un local concreto para abrir o cerrar su caja.». |
| AP-55 Abrir caja | Título «Abrir caja», ayuda «Cuenta el dinero que hay en el cajón y escríbelo.», campo «Dinero en el cajón (€)» y botón «Abrir caja». Ya no salen «sesión» ni «arqueo». Si falta algo: «Elige una caja para abrirla.» o «Escribe el dinero del cajón para abrir la caja.». En la Cocina se añade: «La cocina necesita la caja abierta para recibir comandas.». |
| AP-29 Barra del cajero | En el móvil, el cajero ve abajo: **Inicio, TPV, Caja, Fichaje** y «Más». Antes la segunda pestaña decía «Sala». El camarero sigue con Inicio, Sala, Cocina, Fichaje. |

## Cambios que se ven

- **Caja a 1440 px, paso 1:** captura `capturas/ap2d-caja-contar_claro_1440_propietario.png`.
- **Caja en el móvil, paso 2, con la barra del cajero:** captura `capturas/ap2d-caja-explicar_orbita_390_cajero.png`.

## Decisiones

- **El modo local no cambia.** Sin conexión a la nube no hay sesiones de caja en el servidor. Caja sigue con su tarjeta de apertura propia (con los textos nuevos de AP-55) y el arqueo de siempre.
- **Una sola pieza para abrir y cerrar.** La Cocina ya tenía las acciones de verdad. Se reutiliza en Caja en «modo caja». Así no hay dos formas de cerrar que puedan dar resultados distintos.
- **La Cocina no lee comandas en modo caja.** Ni al montar ni cada 30 segundos. Solo lee el estado de la caja.
- **«Ir a Caja» en vez del cierre.** La Cocina recuerda dónde se cierra ahora la caja. Quien no puede abrir Caja no ve el botón, solo el texto.
- **Pruebas antiguas al día:** las de pantalla de la Cocina (`cfg6-ui-runtime`, `cfg6d-ui-runtime`, `h38b-h24-ui-runtime`) montan ahora el «modo caja». Cambian «Abrir sesión de caja» por «Abrir caja». Las de contrato (`cfg6d-ui-contract`, `ap1b-accesibilidad`, `f1-pm5-tpv-correcciones`, `ola5-resto-tpv`, `h24-arqueo-esperado-del-servidor`) piden los textos y las piezas nuevas.

## Queda por mejorar

- Dentro del paso sale todavía la cabecera técnica «Cierre de sesión de caja · ABIERTA» (o «CIERRE_PROVISIONAL»). Varias pruebas antiguas comprueban ese texto. Se cambia en una entrega posterior, con esas pruebas.

## Archivos

- `fuente.js` y su copia legible `source-recovery/fuente-recuperado.js`, con los mismos cambios:
  - regla de los pasos (`pasoCierreAP07`);
  - «modo caja» de la pieza de la Cocina (`soloCierre`);
  - Caja la muestra (`renderAbrirCerrarCaja`);
  - tarjeta «Ir a Caja» en la Cocina;
  - textos de AP-55;
  - barra del cajero.
- `la-apariencia.css`: bloque «AP-2D», al final. Los tres pasos.
- `index.html`: versiones nuevas (`ap2d-20261226`) de `la-apariencia.css` y `fuente.js`.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`: 601 pruebas, 581 activas, 482 de Node.

## Pruebas

- Prueba nueva: `tests/rediseno/ap2d-caja-contract.mjs`.
  - Se escribió primero y falló (37 comprobaciones en rojo).
  - Ejecuta de verdad la regla de los pasos.
  - Cada ajuste posterior empezó con su comprobación en rojo: el modo local, el aviso rojo, la cabecera vacía, el título repetido, «Elige un local concreto», la ayuda del paso 2 y «TPV» en la barra del cajero.
  - Ahora pasa entera.
- Se actualizaron las pruebas que vigilan versiones y huellas: 17 archivos con la versión, y `p01-capas-y-migraciones-contract.mjs` con la huella de `la-apariencia.css`.
- Batería: las 547 pruebas activas de Node y PGlite, en verde.

## Lo que no cubre

- El cierre se probó con un servidor de caja falso. El plan pide **un ensayo completo en QA**: abrir con dinero, vender en efectivo y con tarjeta, iniciar el cierre, contar con diferencia, escribir el motivo, una diferencia que pida aprobación (aprobar y rechazar), finalizar y reabrir.
- En QA hay que probarlo con Cajero/a, Encargado y Propietario, y ver que un cargo sin permiso no puede cerrar.
- La Cocina con la caja cerrándose: comprobar en QA que la tarjeta «Ir a Caja» sale y lleva a Caja.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar. El cierre vuelve a estar en Cocina → «Mostrar gestión avanzada».

## Siguiente paso

1. Parte 2 de la 2D: fichar (AP-30) y cargo «Cocina» (AP-56).
2. Probar en QA-A2 (con permiso), junto con la 1A, la 1B, la 2A, la 2B y la 2C, con el ensayo completo de caja.
3. Publicar (con permiso).
