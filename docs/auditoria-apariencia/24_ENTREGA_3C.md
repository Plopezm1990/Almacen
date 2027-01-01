# 24 · Entrega 3C · Botones y filtros

Fecha: 26/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla. Cada paso necesita permiso.

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. No hay migraciones: cambian la pantalla (`fuente.js` y su copia legible) y la hoja `la-apariencia.css`.

Hallazgos: AP-35, AP-70, AP-71 y AP-72 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

## Resultado frente a lo pedido

El plan pedía: «Un botón principal por pantalla. Primer producto visible a 390 px».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Un botón principal por pantalla | 11 pantallas con más de uno (Órbita, 1440 px) | 0 | Chromium, 45 pantallas, Órbita a 1440 y 390 px y Claro a 1440 px. Se cuentan los botones principales visibles y activos |
| Primer producto visible a 390 px | El primer producto empezaba a 618 px de 844 (casi abajo del todo) | Empieza a 244 px | Chromium, Productos, Órbita a 390 px |
| «⋯» lejos de los demás botones | «Eliminar» y «Cancelar» pegados a «Editar» | «⋯» a 16 px o más, también si la fila ocupa dos líneas | Chromium, Pedidos, Albaranes, Encargos, Clientes y Productos, a 390 y 1440 px |

En las pasadas no hubo errores en la consola.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-35 Filtros en el móvil | En Productos, a menos de 768 px: el buscador, el botón del escáner (solo el dibujo, con nombre para el lector de pantalla) y un botón «Filtros (0)». Al tocarlo se abre el panel con Tipo, Departamento, «Solo stock bajo» y el orden. El número dice cuántos filtros hay puestos. «Importar / exportar» y «Ajuste entre productos» pasan a «⋯» junto a «Nuevo producto». En el ordenador todo sigue a la vista. |
| AP-70 Botón principal | Un botón principal por pantalla. Los botones que se repiten en cada fila van en gris: «Entregar», «Abrir ficha», «Preparar pedido», «Corregir existencias», «Cambio de aceite», «Entrada» (fichar), «Recibir» y los «Guardar» de Configuración. En «Hoy», solo la primera tarea urgente es principal. Los botones que eligen una opción (por ejemplo «Hoy / Semana / Mes») tienen ahora su propio aspecto, «elegido»: fondo suave, borde de 2 px y letra en negrita. Ya no parecen el botón principal. Cambian 16 grupos. |
| AP-71 Acción peligrosa | Una pieza nueva, el menú «⋯» (`MenuMasAP3C`). Va a 16 px de los demás botones y mide 44 × 44 px. Dentro están «Eliminar» en Pedidos y Albaranes, «Cancelar encargo» en Encargos y «Anonimizar» y «Eliminar» en Clientes. Se abre con el dedo o con el teclado y se cierra con Escape o tocando fuera. Al cerrarse, el foco vuelve a «⋯». |
| AP-72 Filtros de Clientes | Fuera los botones fijos «Particulares», «Empresas» y «Activos»: ya estaban en las listas de Estado y Tipo. «Guardar vista» pasa a gris y se mueve dentro del panel de filtros, con las vistas guardadas. En el móvil, el panel se abre con «Filtros (0)», igual que en Productos. |

Además, en Productos la fila de botones de cada producto salta de línea en el móvil. Antes, «Movimientos», «Editar» y «Duplicar» se pisaban a 390 px.

## Cambios que se ven

- **Productos en el móvil (Órbita):** captura `capturas/ap3c-productos_orbita_390_propietario.png`. Arriba, «Nuevo producto» y «⋯». Debajo, el buscador, el escáner y «Filtros (0)». El primer producto se ve sin bajar.
- **Clientes en el móvil (Órbita):** captura `capturas/ap3c-clientes_orbita_390_propietario.png`. Un solo botón principal, «Nuevo cliente». Cada cliente tiene «Abrir ficha», «Editar» y «⋯».

## Archivos

- `fuente.js` y `source-recovery/fuente-recuperado.js`: los mismos cambios en las dos.
  - Piezas nuevas: `contarFiltrosAP3C`, `primeraUrgenteAP3C`, `BotonFiltrosAP3C` y `MenuMasAP3C`.
  - `Btn` tiene un aspecto nuevo, «elegido», que marca `aria-pressed`.
  - Cambian Hoy, Productos, Clientes (las dos versiones), Pedidos, Albaranes, Encargos, Diagnóstico, Aceite, Fichar, Recepción, Configuración y los grupos de opciones de 16 pantallas.
- `la-apariencia.css`: aspecto «elegido», panel de filtros del móvil, «⋯» a 16 px cuando la fila ocupa dos líneas.
- `index.html`: pide `fuente.js?v=ap3c-20261226` y `la-apariencia.css?v=ap3c-20261226`.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`:
  - 610 archivos en el inventario;
  - 589 pruebas activas;
  - 489 pruebas activas de Node;
  - 15 utilidades.

## Pruebas

- Prueba nueva: `tests/rediseno/ap3c-botones-filtros-contract.mjs`. Se escribió primero y falló (31 fallos).
  - E: piezas, copia legible igual y versión en `index.html`.
  - B: aspecto «elegido» (borde, negrita, `aria-pressed`) y ningún grupo de opciones con aspecto principal.
  - R: los botones que se repiten en cada fila van en gris; en «Hoy», solo la primera tarea urgente es principal; los botones de cada producto saltan de línea.
  - M: el menú «⋯» (nombre, se abre, ejecuta la acción y se cierra, Escape, 44 px, 16 px, sin acciones no se pinta).
  - F: «Filtros (n)» en Productos y Clientes, panel, escáner con nombre.
  - C: Clientes sin botones fijos repetidos, «Guardar vista» en gris y dentro del panel.
  - S: reglas de la hoja de estilos.
  - Ahora pasa entera.
- Pruebas antiguas actualizadas: 2.
  - AP-47g (orden en Productos) admite ahora el menú «⋯» detrás de «Ajuste entre productos».
  - En Recepción, «Recibir» se repite en cada pedido. Ahora va en gris en vez de ser el principal.
  - Se cambió lo que esperan, no el programa, porque es justo lo que pide esta entrega.
- Se actualizaron las pruebas que vigilan la versión de `fuente.js` y de `la-apariencia.css`.
- Batería: las 555 pruebas activas de Node y PGlite, en verde.

## Lo que no cubre

- Otras pantallas con muchos filtros (Movimientos, Auditoría, Informes) siguen igual en el móvil. Se puede usar la misma pieza «Filtros (n)» más adelante.
- En Productos, «Archivar producto» (la papelera gris) sigue en la fila. No borra: el producto se puede reactivar.
- Las pantallas de tablet (820 px), las listas y las pantallas vacías van en la entrega 3D.
- Hay que mirarlo en QA-A2 con datos de verdad, sobre todo Clientes con muchas fichas y Productos con muchos filtros.

## Horas

Previstas: 18. Hechas: unas 17, con las pruebas. Queda 1 para la prueba en QA-A2.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar. Las vistas guardadas de Clientes siguen en el mismo sitio del equipo.

## Siguiente paso

1. Entrega 3D: tablet, listas y vacíos.
2. Probar en QA-A2 (con permiso), junto con lo que falta de la 1A a la 3B y el cargo «Cocina».
3. Publicar (con permiso).
