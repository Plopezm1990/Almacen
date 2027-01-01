# 11 · Plan de mejora

23 entregas pequeñas en 6 fases. 479,5 horas en total.

**Las horas** son una estimación de una persona de desarrollo, con sus pruebas. Pueden variar un 30 %.

## Cómo se hace cada entrega

1. Se escribe primero la prueba automática y se ve fallar.
2. Se arregla en `fuente.js` y en su copia legible (`source-recovery/fuente-recuperado.js`).
3. Se pasan todas las pruebas y se comparan capturas en 390, 820 y 1440 px.
4. Se prueba en QA, con permiso.
5. Se publica, con permiso.

**Cómo se vuelve atrás:** cada entrega va en su propio cambio. Se deshace ese cambio y se publica la versión anterior. Ninguna borra datos. Si la 2D necesita una migración, llevará su archivo de deshacer probado antes.

## Resumen

| Fase | Horas |
|---|---|
| Fase 1 · Que nada falle | 49 |
| Fase 2 · Trabajar con prisa | 133,5 |
| Fase 3 · Una sola forma de hacer y de hablar | 79 |
| Fase 4 · Una marca de verdad | 80 |
| Fase 5 · Orden por dentro | 100 |
| Fase 6 · Belleza | 38 |
| **Total** | **479,5** |

**Avance:** la 1A, la 1B, la 2A, la 2B y la 2C están hechas en la rama ([13 Entrega 1A](13_ENTREGA_1A.md), [14 Entrega 1B](14_ENTREGA_1B.md), [15 Entrega 2A](15_ENTREGA_2A.md), [16 Entrega 2B](16_ENTREGA_2B.md), [17 Entrega 2C](17_ENTREGA_2C.md)). La 2D tiene hechos Caja y fichar ([18 Entrega 2D](18_ENTREGA_2D.md)). El cargo «Cocina» (AP-56) pedía cambios en el servidor (unas 16 a 20 horas, no 4). El propietario eligió hacerlo de verdad y está hecho en la rama como entrega aparte ([19 Entrega «Cargo Cocina»](19_ENTREGA_CARGO_COCINA.md)). La 2E y la 2F están hechas en la rama ([20 Entrega 2E](20_ENTREGA_2E.md), [21 Entrega 2F](21_ENTREGA_2F.md)). La fase 3 está entera en la rama: la 3A, la 3B, la 3C y la 3D ([22 Entrega 3A](22_ENTREGA_3A.md), [23 Entrega 3B](23_ENTREGA_3B.md), [24 Entrega 3C](24_ENTREGA_3C.md), [25 Entrega 3D](25_ENTREGA_3D.md)). La fase 4 está entera en la rama: la 4A, la 4B, la 4C, la 4D y la 4E ([26 Entrega 4A](26_ENTREGA_4A.md), [27 Entrega 4B](27_ENTREGA_4B.md), [28 Entrega 4C](28_ENTREGA_4C.md), [29 Entrega 4D](29_ENTREGA_4D.md), [30 Entrega 4E](30_ENTREGA_4E.md)). La fase 5 está entera en la rama: 5A, 5B, 5C, 5D y 5E ([31 Entrega 5A](31_ENTREGA_5A.md), [32 Entrega 5B](32_ENTREGA_5B.md), [33 Entrega 5C](33_ENTREGA_5C.md), [34 Entrega 5D](34_ENTREGA_5D.md), [35 Entrega 5E](35_ENTREGA_5E.md)). Las fases 1 a 5 ya están probadas en QA-A2 ([36 Prueba en QA-A2](36_PRUEBA_QA_FASES_1_A_5.md)): 19 fallos de pantalla arreglados; el de servidor (fichar con cuenta propia, Q18) está arreglado y aplicado en QA; al probarlo salieron tres fallos más de fichar, Q19 a Q21 ([37 Arreglo Q18](37_ARREGLO_Q18_FICHA_PROPIA.md)), ya arreglados en la rama ([38 Arreglo Q19, Q20 y Q21](38_ARREGLO_Q19_Q20_Q21_FICHAR.md)); falta aplicar Q19 en QA. El arqueo del segundo turno (Q22) está arreglado en la rama ([39 Arreglo Q22](39_ARREGLO_Q22_ARQUEO_POR_SESION.md)); falta aplicarlo en QA. Los avisos y textos de la prueba (Q23) están arreglados en la rama ([40 Arreglo Q23](40_ARREGLO_Q23_AVISOS_Y_TEXTOS.md)). Lo que quedaba sin migraciones (Q24 a Q30) también ([41 Arreglos Q24 a Q30](41_ARREGLOS_Q24_A_Q30.md)); la devolución parcial de la señal (Q29) lleva una migración preparada sin aplicar. Falta publicarlas.

La fase 1 se puede publicar sola. Es la que recomendamos hacer ya. El orden de la 4 a la 6 se puede cambiar.

## Fase 1 · Que nada falle

Lo que impide trabajar y la accesibilidad básica.

| Entrega | Qué cambia | Hallazgos | Archivos | Horas | Riesgo | Cómo se prueba (primero la prueba) |
|---|---|---|---|---|---|---|
| 1A | Imprimir y ver lo que no se ve | AP-01, AP-02, AP-08, AP-09, AP-10, AP-11, AP-12, AP-44 | fuente.js y su espejo, la-orbita-shell.js, index-storage-bootstrap.js | 17 | Medio: toca la impresión | Reimprimir la venta 1, 9 y 41 y comparar el texto del PDF. Contraste de Facturas en 9 diseños. Barra encendida en 45 pantallas |
| 1B | Accesibilidad básica | AP-13, AP-14, AP-15, AP-16, AP-17, AP-18, AP-19, AP-20, AP-21, AP-45, AP-46, AP-47, AP-48, AP-49, AP-50, AP-51, AP-96 | fuente.js y su espejo, la-orbita-shell.js, la-apariencia.css, manifest.json | 32 | Bajo | axe en 45 pantallas × 9 diseños sin «serious». Recorrido con Tab. Inicio de cada cargo sin botones muertos |

## Fase 2 · Trabajar con prisa

TPV, Cocina, Caja y almacén.

| Entrega | Qué cambia | Hallazgos | Archivos | Horas | Riesgo | Cómo se prueba (primero la prueba) |
|---|---|---|---|---|---|---|
| 2A | TPV en el móvil | AP-03, AP-04, AP-22 | fuente.js y su espejo, la-orbita-shell.js, la-apariencia.css | 32 | Alto: es la pantalla que cobra | A 390 px: primer producto por encima del píxel 260 y total visible al añadir. Las pruebas de cobro que ya existen, en verde |
| 2B | TPV limpio en tablet y ordenador | AP-23, AP-24, AP-25, AP-52, AP-97, AP-98 | fuente.js y su espejo, la-apariencia.css | 16 | Medio | Con caja abierta no hay formulario de fondo. «Guardar pedido» siempre libre. Un solo aviso por error |
| 2C | Cocina y conexión | AP-05, AP-06, AP-26, AP-27, AP-28, AP-53, AP-54 | fuente.js y su espejo, la-apariencia.css | 33 | Medio. La mesa puede no llegar hoy del servidor: hay que mirarlo antes | Comanda con mesa y minutos. Plato a 20 px. Cortar la red y ver la franja |
| 2D | Caja, fichar y cargos | AP-07, AP-29, AP-30, AP-55, AP-56 | fuente.js y su espejo. El cargo «Cocina» puede pedir una migración | 26,5 | Alto: dinero y permisos | Abrir y cerrar caja sin salir de Caja. Permisos por cargo, también en el servidor |
| 2E | Almacén en el móvil | AP-57, AP-58, AP-59, AP-60, AP-61, AP-99 | fuente.js y su espejo | 18 | Bajo | Empezar a contar en 2 toques. Merma con el formulario arriba |
| 2F | Menú «Más» | AP-62, AP-63 | la-orbita-shell.js, fuente.js y su espejo | 8 | Bajo | Llegar a Productos en 2 toques |

## Fase 3 · Una sola forma de hacer y de hablar

Coherencia.

| Entrega | Qué cambia | Hallazgos | Archivos | Horas | Riesgo | Cómo se prueba (primero la prueba) |
|---|---|---|---|---|---|---|
| 3A | Nombres, dinero y fechas | AP-31, AP-32, AP-33, AP-64 | fuente.js y su espejo, la-orbita-shell.js | 18 | Bajo, pero toca muchos textos | Lista única de nombres. Buscar «€2», «2026-», «(s)» en 45 pantallas: 0 casos |
| 3B | Mensajes y ayudas | AP-34, AP-65, AP-66, AP-67, AP-68, AP-69, AP-100 | fuente.js y su espejo | 21 | Bajo | Lista de palabras prohibidas en pantalla: 0 casos. Un error desconocido sale traducido |
| 3C | Botones y filtros | AP-35, AP-70, AP-71, AP-72 | fuente.js y su espejo, la-apariencia.css | 18 | Bajo | Un botón principal por pantalla. Primer producto visible a 390 px |
| 3D | Tablet, listas y vacíos | AP-36, AP-73, AP-74, AP-75, AP-101, AP-102, AP-103 | fuente.js y su espejo, la-orbita-shell.js, la-apariencia.css | 22 | Medio: el menú de la tablet afecta a todo | A 820 px, menú de 88 px y sin textos cortados. Semana entera visible en Turnos |

## Fase 4 · Una marca de verdad

El color de la empresa llega a todas partes y no confunde.

| Entrega | Qué cambia | Hallazgos | Archivos | Horas | Riesgo | Cómo se prueba (primero la prueba) |
|---|---|---|---|---|---|---|
| 4A | Colores con sentido | AP-37, AP-38, AP-39, AP-76, AP-104 | fuente.js y su espejo, la-apariencia.css | 14,5 | Medio: cambia el aspecto de todos | Color de empresa granate: 0 zonas en verde fijo. Cifras normales en color de texto |
| 4B | Editor más claro | AP-40, AP-41, AP-77, AP-78 | la-apariencia-editor.js, la-apariencia.js | 15 | Bajo | Elegir #C00000 enseña el aviso. Nueve miniaturas |
| 4C | Modo oscuro y letra grande por equipo | AP-79, AP-80 | la-apariencia.js, la-apariencia.css, fuente.js y su espejo | 20 | Medio. Necesita la decisión 3 del propietario | Los 9 diseños en claro y oscuro con contraste correcto. La preferencia no viaja a otros equipos |
| 4D | Pantalla de entrada | AP-42, AP-81 | edge-auth-patch.js, la-apariencia.css | 5 | Medio: es la puerta del programa | Entrar, equivocarse y recuperar la contraseña con teclado |
| 4E | Papel y app instalada | AP-43, AP-82, AP-83, AP-84, AP-85, AP-105, AP-106 | fuente.js y su espejo, manifest.json, index.html | 25,5 | Medio: el ticket. El texto fiscal lo valida el gestor | PDF del ticket sin líneas vacías. Etiqueta con el color de la empresa |

## Fase 5 · Orden por dentro

No se ve, pero evita que los problemas vuelvan.

| Entrega | Qué cambia | Hallazgos | Archivos | Horas | Riesgo | Cómo se prueba (primero la prueba) |
|---|---|---|---|---|---|---|
| 5A | Colores y letra propios | AP-86, AP-87 | fuente.js y su espejo, index.html, recursos-orbita/ | 12 | Bajo | Contador de colores a mano que no puede subir. Arrancar sin Google y ver la misma letra |
| 5B | Escalas de letra, espacio y forma | AP-88 | la-apariencia.css, fuente.js y su espejo | 20 | Medio | Contador de medidas fuera de escala. Capturas antes y después |
| 5C | Borrar CSS sin uso | AP-89 | la-apariencia.css, la-pase.css | 14 | Medio | Capturas iguales en 45 × 9 × 3, ventanas e impresión |
| 5D | Capas en el CSS | AP-90 | la-apariencia.css, fuente.js y su espejo | 30 | Alto: puede cambiarlo todo | Capturas iguales. `!important` por debajo de 200 |
| 5E | Partir fuente.js | AP-91 | fuente.js, build-netlify-publish.mjs, sw.js | 24 | Alto: arranque y uso sin red | Entrada lista antes de 2 s con 4G. La app instalada arranca sin red |

## Fase 6 · Belleza

Portadas con datos y detalles.

| Entrega | Qué cambia | Hallazgos | Archivos | Horas | Riesgo | Cómo se prueba (primero la prueba) |
|---|---|---|---|---|---|---|
| 6 | Portadas y acabado | AP-92, AP-93, AP-94, AP-95, AP-107, AP-108, AP-109 | fuente.js y su espejo, la-pase-panel.js, la-apariencia.css | 38 | Bajo | El Inicio enseña ventas de hoy, por hacer y caja en los 9 diseños |

## Qué hay que saber antes de empezar

- La 2C necesita mirar si el servidor ya manda la mesa con la comanda. Si no, hace falta un cambio en la base de datos y más horas.
- La 2D mueve el cierre de caja. Se hace con un ensayo completo en QA.
- La 4C espera la decisión sobre el modo oscuro.
- La 5D no se empieza sin tener hechas la 5A y la 5B.

## Cómo sabremos que ha funcionado

| Medida | Hoy | Objetivo |
|---|---|---|
| Faltas graves de axe | 4 reglas | 0 |
| Primer producto en el TPV, a 390 px | Píxel 635 | Píxel 260 |
| Altura de la cabecera, a 390 px | 164 px | 56 px |
| Ventas reimpresas en blanco | Sí, desde la lista desplazada | Nunca |
| Nombres distintos por pantalla | Hasta 4 | 1 |
| Letra del plato en Cocina | 12 px | 20 px |
| `!important` | 839 | Menos de 200 |

Y lo más importante: cinco personas del oficio cobran, cuentan y cierran caja sin ayuda.
