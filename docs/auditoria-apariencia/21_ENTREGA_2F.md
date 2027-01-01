# 21 · Entrega 2F · Menú «Más»

Fecha: 26/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probar en QA y publicar (cada paso con permiso).

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. No hay migraciones: solo cambia la pantalla (`fuente.js` y su copia legible).

Hallazgos: AP-62 y AP-63 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

## Resultado frente a lo pedido

El plan pedía: «Llegar a Productos en 2 toques».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Llegar a Productos en 2 toques (Órbita) | Más → Inventario → Productos: 3 o 4 toques | Más → Productos: 2 toques | Chromium a 390 px: tras el segundo toque se abre Productos y «Más» se cierra |
| Llegar a Productos en 2 toques (los demás diseños) | Había que buscar Productos en una lista de unas 35 pantallas | Más → Productos: 2 toques | Chromium a 390 px, en Claro y Pase |
| Menos que leer (AP-62) | Unas 35 pantallas en dos columnas, más alto que la pantalla | Claro: 9 botones y la ventana cabe entera (541 px de 844). Pase: 14 botones (821 px) | Chromium a 390 px |

Más medidas, a 390 px en Claro, Pase y Órbita:
- Ninguna pantalla desborda en horizontal.
- Sin errores en la consola.
- El buscador no se lleva el foco al abrir «Más». Así no sale el teclado del móvil y no tapa el menú.
- A 820 y 1440 px la barra de abajo no sale, como antes.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-62 y AP-63 Buscador | Arriba de «Más» hay una casilla «Buscar pantalla». Busca sin tildes ni mayúsculas: «recepcion» encuentra «Recepción». Con Intro se abre el primer resultado. Si no hay ninguno: «Ninguna pantalla se llama «…».». El resultado se anuncia al lector de pantalla. |
| AP-62 y AP-63 Lo que más usas | Debajo del buscador, «Lo que más usas»: las 4 pantallas que esa persona abre más veces. Si empatan, va primero la última abierta. La primera vez salen Productos, Recepción, Mermas e Inventario ciego, si la persona puede abrirlas. Las pestañas de la barra de abajo no se cuentan, porque ya están a un toque. |
| AP-62 Grupos plegados | En los diseños que no son Órbita, los grupos salen plegados. Cada grupo es un botón que dice cuántas pantallas tiene (en Compras: «6 pantallas»). El grupo de la pantalla abierta sale ya abierto. Si dentro de un grupo plegado hay avisos, el número sale en su cabecera, así que no se esconden. |
| AP-63 Órbita | Siguen los espacios («Operación» y «Gestión»), los módulos y «Todos los módulos», debajo de «Lo que más usas». Mientras se busca, solo salen los resultados. |
| Cada persona, lo suyo | La lista es de cada persona: de su cuenta o, en el equipo compartido, del empleado que entró con su código. Se guarda solo en ese equipo, y solo los nombres internos de las pantallas y cuántas veces se abrieron. |

## Cambios que se ven

- **«Más» en Claro, en el móvil:** captura `capturas/ap2f-mas_claro_390_propietario.png`.
- **«Más» en Órbita, en el móvil:** captura `capturas/ap2f-mas_orbita_390_propietario.png`.

## Archivos

- `fuente.js` y `source-recovery/fuente-recuperado.js`: los mismos cambios en las dos.
  - Piezas nuevas: `claveUsoMasAP2F`, `leerUsoMasAP2F`, `anotarUsoMasAP2F`, `pantallasFrecuentesAP2F` y `buscarPantallasAP2F`.
  - Cambian: `NavInferior`, `NavInferiorOrbitaEspacios` y `BotonItemSheet`, que ahora mide 48 px de alto.
  - La aplicación pasa a la barra de abajo quién usa el equipo (`personaMasAP2F`).
- `index.html`: pide `fuente.js?v=ap2f-20261226`.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`: 606 pruebas, 586 activas, 486 de Node.

## Pruebas

- Prueba nueva: `tests/rediseno/ap2f-menu-mas-contract.mjs`.
  - Prueba las reglas («Lo que más usas» y el buscador).
  - Monta de verdad (React y jsdom) «Más» en Claro y en Órbita, y lo recorre con toques.
  - Se escribió primero y falló (31 comprobaciones en rojo).
  - Una comprobación estaba mal escrita: esperaba que Compras dijera «5 pantallas», pero con «Devoluciones a proveedor» son 6. Se corrigió la prueba, no el programa.
  - Ahora pasa entera.
- Se actualizaron las pruebas que vigilan la versión de `fuente.js` (18 archivos).
- Batería: las 552 pruebas activas de Node y PGlite, en verde.

## Lo que no cubre

- En QA-A2 hay que probarlo con una cuenta de verdad. También en el equipo compartido, con dos empleados, para ver que cada uno tiene su lista.
- Lo que más usas se guarda en el navegador. Si se borran sus datos, vuelve la lista de la primera vez.
- Visto al medir, y no es de esta entrega: en Órbita, los botones del menú «Más» miden 44 px de alto, no 48. Venía de antes, por una regla de estilo más fuerte. Cumple el mínimo de la norma (24 px), pero no los 48 px que usamos como objetivo. Se puede arreglar en otra entrega.

## Horas

Previstas: 8. Hechas: unas 6, con las pruebas. Queda 1 para la prueba en QA-A2.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar. Lo guardado en el navegador («la-mas-uso:…») se queda sin usar y no molesta.

## Siguiente paso

1. Probar en QA-A2 (con permiso), junto con lo que falta de la 1A a la 2E y el cargo «Cocina».
2. Publicar (con permiso).
