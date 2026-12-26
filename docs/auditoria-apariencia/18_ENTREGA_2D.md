# 18 · Entrega 2D · Caja, fichar y cargos

Fecha: 26/12/2026. Estado: la parte 1 (Caja) y el fichaje de la parte 2 (AP-30) están hechos en la rama `claude/determined-noether-ezmebw`. El cargo «Cocina» (AP-56): el propietario eligió la opción A y se hizo como entrega aparte, ver [19 Entrega «Cargo Cocina»](19_ENTREGA_CARGO_COCINA.md). Falta probar en QA y publicar (cada paso con permiso).

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. El modo local no tiene sesiones de caja en el servidor. Para ver el recorrido completo, se simuló dentro del navegador un servidor de caja falso: abrir, iniciar el cierre, contar, explicar la diferencia y cerrar.

La 2D tiene dos partes:

- **Parte 1 (esta):** AP-07 (el cierre de caja estaba escondido en la Cocina), AP-55 (la tarjeta «Abrir caja» hablaba de sesión y arqueo) y AP-29 (la barra de abajo del cajero).
- **Parte 2:** AP-30 (cada empleado ficha solo él, con su botón grande): **hecho**, ver [«Parte 2: fichar (AP-30)»](#parte-2-fichar-ap-30). AP-56 (cargo «Cocina»): **hecho como entrega aparte** (opción A), ver [19 Entrega «Cargo Cocina»](19_ENTREGA_CARGO_COCINA.md).

## Decisiones del propietario que se dan por buenas

Había dos decisiones abiertas: la 5 (llevar el cierre a Caja) y la 6 (crear el cargo «Cocina»). El propietario pidió seguir con la 2D, así que se toma la opción recomendada en las dos: **sí**. La parte 1 hace la 5. La 6 se estudió en la parte 2 y pide más trabajo del previsto: se vuelve a preguntar.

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

## Parte 2: fichar (AP-30)

**El problema:** en «Registro horario» salían los botones «Entrada» y «Salida» de **todos** los empleados, a cualquiera que abriera la pantalla. Era fácil fichar por otra persona sin querer.

**Ahora:**

| Quién abre «Registro horario» | Qué ve |
|---|---|
| Un empleado con **cuenta propia** (su usuario y su contraseña) | Solo su tarjeta: su nombre, cómo va («Sin fichar hoy», «Entraste a las 09:00» o «Jornada cerrada») y **un botón grande**: «Fichar entrada» o «Fichar salida». |
| Un empleado en el **equipo compartido** (entró con su nombre y su código) | Lo mismo, solo lo suyo. Debajo: «¿Eres otra persona? Toca tu nombre arriba y entra con tu código.» |
| Un empleado con cuenta propia que **no está unido a una ficha** | «Tu cuenta no está unida a una ficha de empleado. Pídele al encargado que la una en Personal.». Sin botones. |
| El equipo compartido en «Modo empleado» **sin nadie dentro** | «Para fichar, entra con tu nombre y tu código.». Sin botones. |
| Un empleado cuya ficha **no aparece** (por ejemplo, dada de baja) | «No encontramos tu ficha de empleado. Pídele al encargado que la revise en Personal.». Sin botones. |
| El **propietario** (fuera del modo empleado) | La lista de todos, como antes. |

Mientras se cargan los empleados no sale ningún aviso: así nadie lee «no está unida» por error.

Además:
- El **historial** solo enseña los fichajes propios, salvo al propietario y al encargado.
- «Corrección manual» y «Fichajes sin cerrar» solo salen al propietario y al encargado (con cuenta propia o con su código). El servidor ya exigía ese permiso para corregir.
- El resultado de fichar se anuncia al lector de pantalla.

**Cómo sabe la app quién eres:**
- Con cuenta propia, lee la ficha unida a la cuenta (`perfiles.empleado_id`). Es el mismo dato que usa el servidor para dejarte fichar (`pm13_fichaje_actor_es_empleado`).
- Se comprobó antes, solo leyendo, que los usuarios pueden leer ese dato en QA y en producción. No se cambió nada en el servidor.
- En el equipo compartido, usa la persona que entró con su código.

**Medidas (Chromium, datos inventados):**
- El botón grande mide **56 px** de alto y ocupa todo el ancho. Se midió en Claro, Órbita, Pase, Ascua y Rumbo, a 390, 820 y 1440 px.
- Cajero, camarero y encargado (con su código): solo su tarjeta. Ningún botón «Entrada» de otras personas.
- El encargado ve «Corrección manual». El cajero y el camarero no.
- El propietario sigue viendo los cuatro empleados con «Entrada» y «Salida».
- axe-core (WCAG 2.0, 2.1 y 2.2, A y AA): 0 avisos graves o críticos. Nada desborda en horizontal.
- Captura: `capturas/ap2d-fichar-propio_orbita_390_cajero.png`.

**Archivos de esta parte:**
- `fuente.js` y `source-recovery/fuente-recuperado.js`:
  - regla nueva `vistaFichajeAP30` (qué ve cada uno);
  - «Registro horario» con el botón grande, los textos nuevos, el historial propio y las correcciones solo para quien gestiona;
  - la app lee `empleado_id` del perfil y se lo pasa a «Registro horario».
- `la-apariencia.css`: el botón grande (`.la-fichar-grande`) y el aviso vacío que no se ve, al final del bloque «AP-2D».
- `index.html`: versiones nuevas (`ap2d2-20261226`).
- Prueba nueva `tests/rediseno/ap2d-fichaje-contract.mjs`:
  - se escribió primero y falló (27 comprobaciones en rojo);
  - ejecuta de verdad la regla con seis casos;
  - el permiso del encargado con su código se añadió después, también empezando en rojo.
  - también la caja vacía del aviso del resultado: el aviso existe siempre para el lector de pantalla, pero vacío no se ve.
  - y el caso de la ficha que no aparece o que aún se está cargando.
- Manifiesto: 602 pruebas, 582 activas, 483 de Node.

## Cargo «Cocina» (AP-56): decisión pendiente

**Decisión (26/12/2026):** el propietario eligió la **A**. Está hecha en la rama: ver [19 Entrega «Cargo Cocina»](19_ENTREGA_CARGO_COCINA.md). Lo de abajo es el estudio que se hizo antes de decidir.

El plan pedía un cargo «Cocina» que vea Inicio, Cocina, Producción, Recepción, Conteo, Mermas y Fichar. Estaba estimado en 4 horas. Al estudiarlo, es bastante más:

**En la pantalla** sería fácil. Ya existe el cargo antiguo «Churrero/a», retirado, con casi esas pantallas. Y existen los «Cargos personalizados».

**En el servidor no.** Hoy Producción, Mermas, el ajuste de Conteo y deshacer una Recepción solo los aceptan **Propietario y Encargado**. Además, más de 20 funciones del servidor tienen la lista de cargos escrita dentro: ver comandas, estado de la cuenta (un cargo que no conocen no puede entrar), doble factor, recuperar la cuenta, mesas y estado de los pedidos. Y tres funciones de servidor (crear cuenta de empleado, la de pruebas y los avisos) también.

**Qué significa:**
- Un «cargo personalizado» con esas pantallas, encima de Camarero/a, **vería** Producción y Mermas, pero el servidor le diría que no al guardar. Sería confuso.
- Un cargo «Cocina» de verdad pide una migración grande (con su deshacer y pruebas PGlite), cambiar esas 20 funciones y volver a desplegar tres funciones de servidor. Estimación: **unas 16 a 20 horas**.

**Opciones:**
- **A (recomendada):** hacer el cargo «Cocina» de verdad, como entrega aparte, con su migración, su deshacer y su ensayo en QA.
- **B:** dejarlo para más adelante. Mientras, quien trabaja en cocina usa el cargo Encargado (ve todo) o Camarero/a (no puede guardar producción ni mermas).
- **C:** una plantilla de cargo personalizado que solo enseñe lo que el servidor deja hacer a Camarero/a (Inicio, Cocina, Recepción, Conteo sin ajuste y Fichar), con un texto que lo explique.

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
- `index.html`: versiones nuevas (`ap2d-20261226` en la parte 1; `ap2d2-20261226` en la parte 2) de `la-apariencia.css` y `fuente.js`.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`: 601 pruebas, 581 activas, 482 de Node en la parte 1; 602, 582 y 483 en la parte 2.

## Pruebas

- Prueba nueva: `tests/rediseno/ap2d-caja-contract.mjs`.
  - Se escribió primero y falló (37 comprobaciones en rojo).
  - Ejecuta de verdad la regla de los pasos.
  - Cada ajuste posterior empezó con su comprobación en rojo: el modo local, el aviso rojo, la cabecera vacía, el título repetido, «Elige un local concreto», la ayuda del paso 2 y «TPV» en la barra del cajero.
  - Ahora pasa entera.
- Se actualizaron las pruebas que vigilan versiones y huellas: 17 archivos con la versión, y `p01-capas-y-migraciones-contract.mjs` con la huella de `la-apariencia.css`.
- Batería: las 547 pruebas activas de Node y PGlite, en verde (parte 1). Con la parte 2: las 548, en verde.
- La prueba antigua de fichajes (`tests/pm13/p03-fichajes-contract.mjs`) sigue en verde sin cambios.

## Lo que no cubre

- El cierre se probó con un servidor de caja falso. El plan pide **un ensayo completo en QA**: abrir con dinero, vender en efectivo y con tarjeta, iniciar el cierre, contar con diferencia, escribir el motivo, una diferencia que pida aprobación (aprobar y rechazar), finalizar y reabrir.
- En QA hay que probarlo con Cajero/a, Encargado y Propietario, y ver que un cargo sin permiso no puede cerrar.
- La Cocina con la caja cerrándose: comprobar en QA que la tarjeta «Ir a Caja» sale y lleva a Caja.
- Fichar con una **cuenta propia de empleado** de verdad: en este equipo no hay servidor, así que solo se probó el equipo compartido. En QA: un empleado con cuenta unida a su ficha (ve su botón y ficha), otro sin unir (ve el aviso), y el propietario (ve la lista).
- Fichar de verdad en el servidor: aquí el botón se pulsó, pero sin servidor responde que no está disponible.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar. El cierre vuelve a estar en Cocina → «Mostrar gestión avanzada». «Registro horario» vuelve a mostrar la lista de todos.

## Siguiente paso

1. El propietario elige qué hacer con el cargo «Cocina» (opción A, B o C).
2. Probar en QA-A2 (con permiso), junto con la 1A, la 1B, la 2A, la 2B y la 2C, con el ensayo completo de caja.
3. Publicar (con permiso).
