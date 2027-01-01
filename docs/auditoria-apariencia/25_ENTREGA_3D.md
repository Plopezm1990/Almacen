# 25 · Entrega 3D · Tablet, listas y vacíos

Fecha: 26/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla. Cada paso necesita permiso.

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. No hay migraciones: cambian la pantalla (`fuente.js` y su copia legible) y la hoja `la-apariencia.css`.

Hallazgos: AP-36, AP-73, AP-74, AP-75, AP-101, AP-102 y AP-103 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

## Resultado frente a lo pedido

El plan pedía: «A 820 px, menú de 88 px y sin textos cortados. Semana entera visible en Turnos».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Menú de 88 px a 820 px | Claro 264 px, Órbita 72 px y los otros 7 diseños 248 px. Al contenido le quedaban 556 px | 88 px en los 9 diseños. Al contenido le quedan 732 px | Chromium, Productos a 820 px, un diseño cada vez |
| Nombre debajo del icono | Claro y los 7 diseños con menú de React: nombre al lado. Órbita: solo el icono | En las 46 entradas (7 en Órbita): icono arriba y nombre debajo, a 12 px o más, sin cortar, y cada entrada mide 44 × 44 px o más | Chromium, a 820 px, en los 9 diseños |
| Sin textos cortados a 820 px | (no medido antes) | 0 textos cortados en las 45 pantallas | Chromium, Claro y Órbita a 820 px. Solo sale el título oculto que usa el lector de pantalla, igual que a 1440 px |
| Semana entera en Turnos | «Semana anterior», las fechas, «Siguiente» y «Esta semana» en líneas distintas | Una línea de 44 px: «‹ 21-27 dic › Hoy». Debajo, los 7 días en una sola fila | Chromium, Turnos a 320, 390 y 820 px |

Fuera de la franja de la tablet no cambia nada. A 1200 y 1440 px el menú mide lo mismo que antes. Por debajo de 768 px sigue oculto. En Órbita, el panel que se abre encima con « » » sigue midiendo 280 px y se cierra con Escape.

En las pasadas no hubo errores en la consola.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-36 Tablet en vertical | Entre 768 y 1199 px el menú es una franja de 88 px. Cada entrada lleva el icono arriba y el nombre debajo, a 12 px, en dos o tres líneas si hace falta. El contador (por ejemplo «2» en Pedidos) va en la esquina. No caben la marca, los títulos de grupo ni el botón de plegar: la marca ya está en la cabecera y «Modo empleado» sigue en el menú de la cuenta. Los grupos se separan con una raya fina. Vale para los 9 diseños. |
| AP-73 Fichas con mucho espacio | En el móvil, dos cifras por fila. Saldo de almacén: «Referencias» y «Unidades totales» en una fila y el valor debajo, a lo ancho. Estacionalidad: dos meses por fila. Turnos: dos personas por fila en «Horas asignadas esta semana», y los días sin turno caben en una línea («Lunes 21 · Sin turnos · +»). |
| AP-74 Cuadrante de turnos | Una sola línea: «‹», las fechas, «›» y «Hoy». Las flechas dicen «Semana anterior» y «Semana siguiente» al lector de pantalla. «Hoy» se ve marcado cuando ya estás en esta semana. Debajo, una tira con los 7 días: letra del día, número y cuántos turnos hay. Al tocar un día, la pantalla baja hasta él. |
| AP-75 Pantallas vacías | La misma pieza en todas: qué pasa, para qué sirve la pantalla y un botón. Encargos: «Nuevo encargo». Recepción: «Ir a Pedidos». Mapa de almacén: «Ir a Productos». Turnos: «Añade empleados para hacer el cuadrante» e «Ir a Personal». Recetas ya lo tenía («Nueva receta»). |
| AP-101 Enlaces de Encargos | «Ver encargos entregados» y «Ver historial» van separados 16 px y miden 44 px de alto. Si su lista está vacía, no salen. |
| AP-102 Nombre cortado | En Reconciliación, el nombre del producto ocupa hasta dos líneas. «Bocadillo de jamón ibérico con tomate» ya se lee entero a 390 px. |
| AP-103 Orden de Auditoría | Primero el título. Debajo, «Ves los últimos registros.» y el botón «Cargar todos». Con una parte cargada: «Ves una parte del registro.» y «Cargar más». Con todo: «Registro completo.». En Respaldos el título ya iba primero, pero a 390 px el botón «Guardar copia» se salía de su tarjeta. Ahora baja a su propia línea. |

## Cambios que se ven

- **Menú de la tablet (Claro):** captura `capturas/ap3d-productos_claro_820_propietario.png`. Franja de 88 px con icono y nombre. Los productos caben en dos columnas.
- **Menú de la tablet (Órbita):** captura `capturas/ap3d-productos_orbita_820_propietario.png`. Cada espacio con su nombre debajo.
- **Turnos en el móvil (Órbita):** captura `capturas/ap3d-turnos_orbita_390_propietario.png`. La semana en una línea, la tira de 7 días y los días vacíos en una línea. La pantalla mide 1.170 px de alto; antes, 1.389.
- **Estacionalidad en el móvil (Órbita):** captura `capturas/ap3d-estacionalidad_orbita_390_propietario.png`. Dos meses por fila. La pantalla mide 927 px de alto; antes, 1.261.

## Archivos

- `fuente.js` y `source-recovery/fuente-recuperado.js`: los mismos cambios en las dos.
  - Turnos: barra de la semana, tira de 7 días, días vacíos en una línea, horas en dos columnas y pantalla vacía con «Ir a Personal».
  - Encargos, Recepción y Mapa de almacén: pantalla vacía con su para qué y su botón. Recepción, Mapa y Turnos reciben cómo ir a otra pantalla (`setTab`).
  - Encargos: enlaces separados y ocultos si no hay nada.
  - Saldo de almacén y Estacionalidad: dos cifras por fila.
  - Reconciliación: nombre en dos líneas.
  - Auditoría: título primero y textos nuevos. Respaldos: «Guardar copia» baja de línea si no cabe.
- `la-apariencia.css`: menú de 88 px en la tablet, dos cifras por fila, tira de 7 días y nombre en dos líneas.
- `index.html`: pide `fuente.js?v=ap3d-20261226` y `la-apariencia.css?v=ap3d-20261226`.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`:
  - 611 archivos en el inventario;
  - 590 pruebas activas;
  - 490 pruebas activas de Node;
  - 15 utilidades.

## Pruebas

- Prueba nueva: `tests/rediseno/ap3d-tablet-listas-vacios-contract.mjs`. Se escribió primero y falló (34 fallos).
  - E: piezas, copia legible igual y versión en `index.html`.
  - M: reglas del menú de 88 px (ancho, icono arriba y nombre debajo, 12 px, contador en la esquina, el panel de Órbita no cambia).
  - D: dos cifras por fila en Saldo y Estacionalidad, también en el móvil.
  - T: Turnos montado de verdad: pantalla vacía y su botón, la semana en una línea, nombres para el lector de pantalla, tira de 7 días y días vacíos en una línea.
  - V: pantallas vacías de Encargos, Recepción y Mapa, y que cada pantalla recibe el nombre correcto de la función que cambia de pantalla.
  - L, R, P y A: enlaces de Encargos, nombre en Reconciliación, Respaldos y Auditoría montada de verdad.
  - Ahora pasa entera.
- En la prueba en Chromium salió un fallo que la prueba no veía: Recepción, Mapa y Turnos se quedaban en blanco porque se les pasaba un nombre de función que no existe. Se corrigió, y la prueba comprueba ahora ese nombre.
- Pruebas antiguas actualizadas: 2.
  - La de la paginación de Auditoría (`tests/m05/m05-audit-pagination-contract.mjs`) espera los textos nuevos. La lógica de páginas no cambia.
  - La de Mapa de almacén (`tests/pm20/p04-tesoreria-estacionalidad-saldo-mapa-contract.mjs`) admite que Mapa reciba también `setTab`. Sigue exigiendo que reciba el stock bajo ya calculado.
  - Se cambió lo que esperan, no el programa, porque es justo lo que pide esta entrega.
- Se actualizaron las pruebas que vigilan la versión de `fuente.js` y de `la-apariencia.css`.
- Batería: las 556 pruebas activas de Node y PGlite, en verde.

## Lo que no cubre

- La tablet en horizontal (1024 a 1199 px) también usa la franja de 88 px. Por encima de 1200 px vuelve el menú ancho.
- Hay más pantallas vacías que solo dicen que no hay nada (por ejemplo, algunas listas de Personal y de APPCC). Pueden usar la misma pieza más adelante.
- Los enlaces de Encargos con datos no se vieron en Chromium: los datos de prueba no tienen encargos entregados. Se midió la separación (16 px) con los mismos estilos.
- Hay que mirarlo en QA-A2 con datos de verdad, sobre todo el menú de la tablet con todos los permisos y Turnos con un equipo grande.

## Horas

Previstas: 22. Hechas: unas 20, con las pruebas. Quedan 2 para la prueba en QA-A2.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar.

## Siguiente paso

1. Probar en QA-A2 (con permiso) lo que va de la 1A a la 3D y el cargo «Cocina».
2. Publicar (con permiso).
3. Fase 4 del plan.
