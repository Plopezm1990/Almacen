# Avance de la fase 4 del inventario

Empezada el 23/12/2026. Plan: [19_PLAN_FASE_4.md](19_PLAN_FASE_4.md).

Estado el 26/12/2026:
- entregas 1, 2 y 4: completas en producción;
- entrega 3: completa en producción. El programa salió el 24/12/2026 y las siete migraciones se aplicaron el
  25/12/2026, con los interruptores de lectura de la tabla apagados;
- entrega 5 (lotes, INV-14): servidor y pantalla hechos; migración aplicada en QA y probada en QA-A2 el
  25/12/2026; **completa en producción** el 25/12/2026: migración aplicada (posterior 36 de 36) y
  programa publicado (PR 312 a `main` y PR 313 a `release`);
- entrega 6 (comparador de proveedores, INV-27): **completa en producción** el 26/12/2026 (PR 320 y PR 321),
  sin migración. **La fase 4 está terminada.**
  Orden propuesto con la fase 5 en [21_PLAN_FASE_5.md](21_PLAN_FASE_5.md).

| Entrega | Tarea | Qué cambia | Estado | Pruebas |
|---|---|---|---|---|
| 1 | [INV-25](11_ERRORES_Y_RIESGOS.md#inv-25) | Importar y exportar productos en CSV, con vista previa fila a fila. | Solo pantalla, sin migración. Probada en QA-A2 y publicada en producción el 23/12 | Pantalla (43 comprobaciones) y navegador en QA-A2 |

## Entrega 1 · INV-25: importar y exportar productos

**Antes.** Los productos solo se daban de alta de uno en uno. Para empezar con un catálogo de
cientos de productos había que escribirlos todos a mano, y no había forma de sacar el catálogo a
una hoja de cálculo para revisarlo.

**Ahora.** En Inventario → Productos hay un botón «Importar / exportar». Abre un panel con:

- **Descargar plantilla**: un CSV con las columnas que se leen.
- **Exportar CSV**: los productos activos del local con esas mismas columnas. Se abre en Excel
  (punto y coma, coma decimal y acentos correctos).
- **Importar**: se elige un CSV y, antes de guardar nada, se ve qué pasará con cada fila.

Columnas: Nombre (obligatoria), Código, EAN, Categoría, Unidad, Decimales (Sí/No), Coste sin IVA,
IVA compra %, Precio venta con IVA, IVA venta % y Stock mínimo. Se aceptan también nombres
habituales (por ejemplo «PVP», «Producto» o «Código de barras»). Si falta la columna Nombre, el
panel lo dice y no sigue.

### Cómo decide qué hacer con cada fila

| La fila… | Resultado |
|---|---|
| no coincide con ningún producto | **Nuevo**. La unidad decide los decimales si la columna está vacía (kg y litros sí; unidades no). Sin coste, se guarda a 0 y se avisa. |
| tiene el mismo EAN que un producto (o, sin EAN, el mismo nombre, sin contar mayúsculas ni acentos) | **Cambia** solo lo que es distinto, y lo enseña: «Coste sin IVA: 1,20 → 1,35». Si el EAN coincide y el nombre es otro, se renombra. |
| no cambia nada | **Sin cambios**. Repetir la misma importación no crea nada. |
| tiene un error | **No se importa**, con el motivo: número que no es número, negativo, IVA fuera de 0–100, nombre vacío, fila repetida en el fichero, EAN de un producto y nombre de otro, o producto eliminado. |

Las casillas vacías no borran nada. La unidad y los decimales de un producto que ya existe no se
cambian al importar (se avisa: «usa Editar en el producto»), porque afectan al stock que ya hay.

### Lo que no hace

- **El stock no se importa.** Se cambia con entradas, salidas o conteos, que dejan movimiento. Si
  el fichero trae una columna Stock, se avisa de que no se usa.
- **No lee ficheros de Excel (.xlsx).** El lector de Excel no viene incluido en el programa. El
  panel pide guardar como «CSV UTF-8» si se elige un .xlsx.
- **No pasa de 2.000 productos por empresa**, el límite que ya aplica el servidor al guardar la
  lista. Si el fichero haría pasar de ahí, se dice cuántos hay y cuántos trae, y no se importa nada.

### Cómo guarda

Por el mismo camino que el formulario «Nuevo producto» y «Editar» (`addProducto` y
`updateProducto`), así que pasa las mismas validaciones y el mismo guardado en el servidor. Los
productos nuevos van al local activo. Si una fila falla al guardar, el resultado dice cuál y por qué;
las demás se guardan.

### Pruebas

`tests/inventario/inv25-importar-productos-ui-runtime.mjs` (43 comprobaciones), con el código real
de `fuente.js` y su espejo:

- lectura de CSV con punto y coma o coma, comillas, BOM y líneas vacías; números a la española
  (`1,5`, `1.234,56`, `12 €`, `10%`);
- cada estado de fila y cada error con su número de fila;
- coincidencia por EAN antes que por nombre, renombrado y choque EAN/nombre;
- columnas desconocidas y columna Stock; límite de 2.000; fichero vacío;
- exportar y volver a importar no cambia nada;
- 300 filas con acentos y coma decimal en menos de 2 segundos;
- el panel montado con React: plantilla, exportación, vista previa, importar y repetir sin duplicar.

### Prueba en el navegador (QA-A2, 23/12/2026)

Con la cuenta de pruebas, reactivada solo para la prueba:

| Paso | Resultado |
|---|---|
| Exportar CSV | `productos-2026-12-23.csv` con la cabecera y los 15 productos del local |
| Importar un fichero con 2 productos buenos, uno con coste negativo y una fila repetida | Vista previa: «2 nuevos · 0 cambios · 0 sin cambios · 2 con error», con el motivo de cada error |
| «Importar 2 productos» | «2 creados · 0 actualizados». Aparecen en la lista y en el servidor (unidad, decimales, coste y mínimo correctos; stock 0) |
| Importar el mismo fichero otra vez | «0 nuevos · 0 cambios · 2 sin cambios · 2 con error», sin botón de importar |

Después se quitaron los 2 productos de prueba y sus filas de historial de precios y de stock por
ubicación. La lista de productos de la empresa volvió a su huella anterior, QA-A1 no cambió y la
cuenta de pruebas quedó desactivada.

### Producción

Solo programa, sin migración. Publicada el 23/12/2026 con autorización del propietario: PR 291
(rama → main) y PR 292 (main → release). La web de producción sirve
`fuente.js?v=inventario-f4e1-20261223`.

## Entrega 2 — INV-31: el motor de stock en su propio archivo

Estado: **publicada en producción el 23/12/2026** con autorización del propietario.

### Qué cambia

El motor de stock (`crearMotorStock`) y la sincronización con el servidor
(`sincronizarStockPm07`) pasan de `fuente.js` a un archivo propio, `inventario-motor-stock-v1.js`.
`index.html` lo carga justo antes que `fuente.js`. El código se ha copiado sin cambiar nada.
En `fuente.js` y en su copia legible quedan dos funciones del mismo nombre que delegan en el archivo
nuevo. Así no cambia ninguna de las llamadas que ya existían.

Las funciones pequeñas que clasifican movimientos (signo de la cantidad, movimiento nuevo o antiguo,
etc.) siguen en `fuente.js`, porque las usa mucho código. El archivo nuevo las recibe al crearse.

Si el archivo del motor no llegara a cargarse, la aplicación arrancaría igual: solo fallarían las
operaciones de stock, con el error `motor_stock_no_cargado`. La construcción de la web también se
detiene si falta el archivo, así que no se puede publicar una web sin motor.

La versión de caché de `fuente.js` pasa a `inventario-f4e2-20261223`.

### Cómo se ha comprobado que el comportamiento no cambia

- **Prueba propia** `tests/inventario/inv31-motor-stock-modulo-runtime.mjs`. Comprueba cómo se
  carga el archivo y que en `fuente.js` solo queden las funciones que delegan. También comprueba el
  comportamiento del motor y de la sincronización: sin conexión, hora de Madrid, responsable y
  aprobación de la merma, sustitución de operaciones, contexto caducado y errores. Primero falló
  porque el archivo no existía; ahora pasa entera.
- **Mismo texto que antes.** Si se pone el código del archivo nuevo en lugar de las dos funciones
  que delegan, y se quita el puente añadido, `fuente.js` queda idéntico, byte a byte, al anterior.
- **Comparación con el motor anterior.** Una prueba aparte ejecutó el motor anterior y el nuevo con
  las mismas operaciones al azar: 200 rondas de 100 operaciones. No hubo ninguna diferencia en
  20.000 pasos. Para comprobar que la comparación detecta errores, se metió a propósito un error en
  una copia del motor nuevo y salieron 4.846 diferencias.
- **Pruebas que ya existían.** 32 pruebas leían el motor dentro de `fuente.js`. Ahora lo leen del
  archivo nuevo con el ayudante `tests/helpers/motor-stock-inv31.mjs`, y comprueban exactamente lo
  mismo que antes. Al estropear a propósito el motor nuevo, estas pruebas siguen detectando el fallo.
- **Batería completa.** El resultado es el mismo de siempre: solo falla
  `tests/netlify-publish-boundary.mjs`, que ya fallaba antes y falla igual.
- **Flujos de CI.** Los 82 flujos que se lanzan cuando cambia `fuente.js` ahora se lanzan también
  cuando cambia el archivo del motor.

### Prueba en el navegador (QA-A2, 23/12/2026)

Con la web construida y la cuenta de pruebas, reactivada solo para la prueba:

- El navegador carga el motor antes que `fuente.js`, y el motor queda listo para usarse.
- Se registró una merma de 1 croissant por caducidad. Aparece en el informe de Mermas.
- En el servidor, el almacén del croissant pasó de 93 a 92 y se registró un movimiento nuevo
  (de 85 a 86 en QA-A2).
- QA-A1 no cambió (1588 movimientos).
- No hubo errores en la página y no salió ninguna petición a producción.

La merma de prueba se deja en QA-A2, igual que las de entregas anteriores. Después la cuenta de
pruebas quedó desactivada (bloqueada, sin sesiones abiertas, perfil y membresía inactivos).

### Producción

Solo programa, sin migración. Para volver atrás basta con publicar la versión anterior.

Publicada el 23/12/2026: PR 294 (rama → main), PR 296 (corrección de una prueba) y PR 295
(main → release). En la PR 295 falló `node-y-postgres`. Era la prueba
`tests/pm12/db/p08-postgres-contract.mjs`, que también leía el motor dentro de `fuente.js`; la
batería sin base de datos no la ejecuta. Se corrigió en la PR 296 y se probó contra un PostgreSQL
local. En la misma PR 295 falló `pm33-p05-supabase-full` porque Docker no arrancó en la máquina de
GitHub; al repetirse, pasó. Con todas las comprobaciones en verde se fusionó.

La web de producción sirve `inventario-motor-stock-v1.js?v=inv31-20261223` y
`fuente.js?v=inventario-f4e2-20261223`. Los dos archivos son idénticos a los de la construcción
local.

## Entrega 3 — Catálogo en tablas (INV-16, INV-30, INV-35)

Es la entrega más grande y la de más riesgo. Va en pasos que se pueden parar, y cada uno se publica
por separado.

**Estado el 25/12/2026: completa en producción.** El programa de todos los pasos está publicado desde el
24/12/2026: salió con la entrega 4 (PR 299). Las siete migraciones se aplicaron en producción el 25/12/2026, con
tu autorización, y la comprobación posterior da 37 de 37 (ver «Aplicación en producción» al final de esta
entrega). Los interruptores de lectura de la tabla siguen apagados en todos los locales.

| Paso | Qué | Estado |
|---|---|---|
| 1 | Tabla `catalogo_productos`, copia inicial y doble escritura (espejo de la lista) | Aplicado en QA (23/12/2026) y en producción (25/12/2026) |
| 2 | Lectura doble: la pantalla compara lista y tabla y avisa si no coinciden | Aplicado en QA (23/12/2026); pantalla publicada (24/12/2026); aplicado en producción (25/12/2026) |
| 3a | Interruptor por local para leer el catálogo de la tabla | Aplicado en QA (23/12/2026) y en producción (25/12/2026), interruptores apagados; pantalla publicada (24/12/2026) |
| 3b | Guardar un producto sin enviar la lista entera | Probado en QA-A2 (23/12/2026); solo pantalla, sin migración; publicado (24/12/2026) |
| 4a | Claves foráneas del stock hacia el catálogo (INV-30) | Aplicado en QA (23/12/2026); pantalla publicada (24/12/2026); aplicado en producción (25/12/2026), con las tres claves validadas |
| 4b | Aviso de duplicados con «Fusionar» (INV-35) | Aplicado en QA (23/12/2026); pantalla publicada (24/12/2026); aplicado en producción (25/12/2026): «Fusionar» ya se ofrece a Propietario y Encargado |
| 4c | Albaranes y facturas ligados a su proveedor (INV-30) | Aplicado y probado en QA (24/12/2026); pantalla publicada (24/12/2026); aplicado en producción (25/12/2026) |
| 4d | «Fusionar» respeta las recetas del servidor (INV-35b) | Aplicado en QA y en producción (25/12/2026). Sin cambios de pantalla |
| 5 | Medir con catálogos grandes y arreglar el límite real, que estaba en el equipo (la lista se queda como está) | Probado en QA-A2 (24/12/2026); solo pantalla, sin migración; publicado (24/12/2026) |
| 5b | Aviso rojo de guardado: un texto por caso, se quita al reintentar y no tapa el contenido | Probado en QA-A2 (24/12/2026); solo pantalla, sin migración; publicado (24/12/2026) |
| 5c | Tope de los movimientos en el equipo (y sin copias dobles en la cola ni en «modo local») | Probado en QA-A2 (24/12/2026); solo pantalla, sin migración; publicado (24/12/2026) |
| 5d | Los dos hallazgos de la prueba en QA-A2: el aviso de consumo que no salía y el texto del aviso al cargar | Probado en local (24/12/2026); solo pantalla, sin migración; publicado (24/12/2026) |

### Punto de partida (23/12/2026, solo lectura)

- **QA**: 420 productos en total, sin ids repetidos y todos con local. Hay 59 filas de stock de
  productos que no están en el catálogo (el problema INV-30); se tratarán antes de poner las claves
  foráneas.
- **Producción**: 11 productos, sin ids repetidos, y ninguna fila huérfana en stock, historial de
  precios ni movimientos.

### Paso 1: el catálogo en una tabla, con la lista mandando

Migración `20261226100000_inv16_catalogo_tablas.sql`:

- Tabla `public.catalogo_productos`: una fila por producto, con el producto entero y columnas para
  buscar (local, nombre, EAN, activo, eliminado).
- Un disparador en `almacen_kv` pone la tabla igual que la lista cada vez que esta cambia, en la
  misma operación. Así todo lo que hoy guarda productos escribe en los dos sitios sin tocar esas
  funciones, que son varias y delicadas. Solo se reescriben las filas que cambian.
- El espejo nunca impide guardar. Un id repetido, un producto sin id o un error inesperado se
  apuntan como incidencia, y la comparación entre lista y tabla lo señala.
- Ni anon ni authenticated pueden leer ni escribir la tabla, ni ejecutar las funciones. Ninguna
  pantalla la usa todavía, así que el programa no nota nada.
- Deshacer: `R16_deshacer_inv16_catalogo_tablas.sql` quita todo sin tocar la lista.

Prueba `tests/inventario/inv16-catalogo-tablas-pglite-contract.mjs`. Antes de escribir la migración
falló en 20 puntos; ahora pasa entera. Cubre:

- la copia inicial;
- cambiar, añadir y quitar productos;
- claves y valores que no se copian;
- ids repetidos;
- empresas separadas;
- permisos, simulando el caso peor de Supabase (todo lo nuevo nace con permisos web);
- 5.000 productos: cambiar uno solo reescribe una fila;
- el deshacer y volver a aplicar.

Se estropeó la migración a propósito de tres maneras: reescribir filas sin cambios, dejar que un
error bloquee el guardado y olvidar quitar los permisos. La prueba detectó las tres. La batería
PGlite completa pasa.

Paquete de producción en `supabase/production-migrations/inventario-fase4/`.

### Aplicación en QA (23/12/2026)

Con la autorización del propietario. La migración se aplicó tal cual (md5
`a717ea86cf7f0b207fcd82584fc98d63`); QA la registró con la versión `20261223193711`.

| Comprobación | Antes | Después |
|---|---|---|
| Tabla, incidencias y disparador | No existían | Creados; disparador activo |
| Empresas con catálogo / productos | 12 / 420 | 420 filas en la tabla |
| Ids repetidos / productos sin id | 0 / 0 | — |
| Diferencias entre lista y tabla | — | 0 |
| Incidencias del espejo | — | 0 |
| RLS de la tabla | — | Activa |
| Permisos web sobre tablas y funciones nuevas | — | 0 |
| Huella de la lista de QA-EMP-B (*) | `9a0f5542…` | `9a0f5542…` (sin cambios) |
| Movimientos de QA-A1 | 1588 | 1588 |

La doble escritura con un guardado real desde la pantalla se comprobará en la prueba en el
navegador del paso 2.

(*) Esta fila decía QA-EMP-A por error. Comprobado el 23/12/2026: `9a0f5542…` es la huella de la
lista de QA-EMP-B (y de otras empresas de prueba con el mismo catálogo de 38 productos). La de
QA-EMP-A tenía 40 productos y la huella `8b431993…`.


### Paso 2: lectura doble (aplicado en QA)

La pantalla pide al servidor que compare la lista con la tabla y avisa si no coinciden. La lista
sigue mandando: la venta y el catálogo que se ve no cambian.

- **Base** (`20261226110000_inv16_lectura_doble.sql`):
  - La tabla guarda la posición de cada producto en la lista (`orden`). Así, en el paso 3, la tabla
    puede sustituir a la lista sin cambiar el orden en pantalla. La comparación también avisa de un
    orden distinto.
  - Función `public.inv16_catalogo_lectura_doble(empresa, local)`. Pide el mismo permiso que leer la
    lista. Compara en el mismo instante y devuelve si coincide, cuántos productos tiene cada lado y
    como mucho 20 diferencias (id y motivo). No devuelve productos.
  - Cada comprobación queda apuntada en `private.inv16_lecturas_dobles` (empresa, local, usuario,
    resultado). Así se podrá ver por empresa y local que todo coincide antes de encender el paso 3.
- **Pantalla**: Gestión pide la comparación unos segundos después de cargar y tras cada cambio del
  catálogo, como mucho una vez por minuto. En Productos aparece un aviso discreto solo si no
  coinciden. Si la función no existe (como en producción hoy), sin conexión o con un error, no se ve
  nada.
- **Deshacer**: `R16B_deshacer_inv16_lectura_doble.sql` vuelve al paso 1 tal cual. La pantalla
  sigue funcionando sin la función.

Pruebas:

- `tests/inventario/inv16b-lectura-doble-pglite-contract.mjs` cubre:
  - el orden en la copia y al mover un producto;
  - el resultado de la comparación y el límite de 20;
  - los permisos: sin sesión, sin permiso, otra empresa y anon;
  - el registro de comprobaciones;
  - que authenticated no lee tablas ni funciones internas;
  - aplicar dos veces, deshacer y volver a aplicar.

  La prueba falló en 15 puntos antes de escribir la migración. Además, quitar la comprobación de
  permiso o dejar de guardar el orden la hace fallar.
- `tests/inventario/inv16-lectura-doble-ui-runtime.mjs` prueba la llamada real con un servidor
  falso, el aviso montado con React y que fuente.js y el espejo coinciden. Falló antes de escribir
  el código.
- `tests/cfg/f7-preflight-static-contract.mjs` deja fuera las dos migraciones INV-16, cada una con
  su contrato propio. El paso 1 la había roto.

### Aplicación del paso 2 en QA (23/12/2026)

Con la autorización del propietario. La migración se aplicó tal cual (md5
`b8cc1f2efc8e19553d3572264b050bd2`); QA la registró con la versión `20261223200847`.

| Comprobación | Antes | Después |
|---|---|---|
| Columna orden, función y registro | No existían | Creados |
| Filas en la tabla / sin orden | 420 / — | 420 / 0 |
| Diferencias entre lista y tabla (orden incluido) | 0 | 0 |
| Incidencias del espejo | 0 | 0 |
| authenticated: leer la tabla, el registro o la comparación interna | — | No |
| authenticated: ejecutar la lectura doble / anon | — | Sí / No |
| Disparador del espejo | Activo | Activo |
| Huellas de las listas QA-EMP-A / QA-EMP-B | `8b431993…` / `9a0f5542…` | Sin cambios |
| Movimientos de QA-A1 / QA-A2 | 1588 / 86 | 1588 / 86 |

### Prueba en el navegador del paso 2 (QA-A2, 23/12/2026)

Web construida desde la rama (`fuente.js?v=inventario-f4e3b-20261223`), con la cuenta de pruebas
(Propietario de QA-EMP-A) reactivada solo para la prueba y desactivada al terminar (bloqueada,
0 sesiones, perfil y membresía inactivos). Ninguna petición a producción.

1. **Abrir Productos.** A los pocos segundos la pantalla llama a la lectura doble: 40 productos en la
   lista, 40 en la tabla, coinciden. No sale ningún aviso.
2. **Guardado real (crear).** Importación de un CSV con «QA Importación aceite». En QA-EMP-A ya no
   quedaba ningún producto de la prueba de la entrega 1, así que lo creó. La comprobación siguiente:
   41 y 41, coinciden. Es la doble escritura del paso 1 funcionando con un guardado desde la pantalla.
3. **Guardado real (cambiar).** El mismo producto con coste 3,55: «1 actualizado». La tabla tiene
   coste 3,55 y la posición 41, y sigue coincidiendo. La comprobación llegó justo 60 s después de la
   anterior: el límite de una por minuto funciona.
4. **Aviso.** Cambié a propósito la posición de ese producto solo en la tabla espejo y volví a abrir
   Productos. El servidor dio 1 diferencia (motivo orden) y la pantalla mostró: «Comprobación del
   catálogo nuevo: 1 diferencia con el catálogo actual. La venta no se ve afectada: se sigue usando
   el catálogo actual.» Después volví a copiar la lista en la tabla: 0 diferencias.
5. Las comprobaciones quedaron apuntadas en el registro con el local QA-A2 y el usuario de la
   prueba. No hubo errores de INV-16 en la consola del navegador.

Queda en QA-EMP-A el producto de prueba «QA Importación aceite» (local QA-A2, coste 3,55).

### Paso 3a: interruptor por local para leer de la tabla (aplicado en QA)

El paso 3 se divide en dos partes que se pueden parar por separado: 3a (leer de la tabla) y 3b
(guardar un producto sin enviar la lista entera).

- **Base** (`20261226120000_inv16_lectura_tabla.sql`):
  - Función `public.inv16_catalogo_leer(empresa, local)`. Pide el mismo permiso que leer la lista.
    Con el interruptor de ese local apagado, que es lo normal, devuelve la lista tal cual. Encendido,
    devuelve el catálogo de la tabla en el orden de la lista.
  - El interruptor se guarda por empresa y local en `private.inv16_lectura_tabla`. Solo se enciende o
    apaga desde la base (`private.inv16_fijar_lectura_tabla`), nunca desde la web. Además, solo se
    enciende si lista y tabla coinciden en ese momento.
  - Si, después de encenderlo, el espejo apunta una incidencia en esa empresa, la función vuelve a
    dar la lista sin apagar nada y explica por qué. Si la lista no existe, tampoco lee la tabla.
  - Los guardados no cambian: siguen escribiendo la lista, y el espejo del paso 1 pone la tabla
    igual en la misma operación.
- **Pantalla** (`index-storage-bootstrap.js`): carga el catálogo con esa función y apunta de dónde
  salió en `window.__catalogoFuenteINV16` (`tabla`, `lista` o `lista-directa`). Si la función no
  existe (como en producción hoy), da error o responde algo inesperado, lee la lista como siempre.
  Si la función no existe, no la vuelve a pedir en esa sesión.
- **Deshacer**: apagar el interruptor basta. `R16C_deshacer_inv16_lectura_tabla.sql` quita además
  la función y el interruptor, y vuelve al paso 2.

Pruebas:

- `tests/inventario/inv16c-lectura-tabla-pglite-contract.mjs` cubre:
  - con el interruptor apagado, la lista tal cual;
  - encendido, la tabla idéntica y en el mismo orden, también tras guardar y con 5.000 productos;
  - que otro local de la misma empresa siga leyendo la lista;
  - que no se encienda si hay diferencias o si no hay lista;
  - que vuelva a la lista si hay una incidencia del espejo;
  - los permisos;
  - aplicar dos veces, deshacer y volver a aplicar.

  Falló antes de escribir la migración. Además, quitar la protección por incidencia o la condición
  de que coincidan la hace fallar.
- `tests/inventario/inv16c-lectura-tabla-cliente-runtime.mjs` ejecuta el `index-storage-bootstrap.js`
  real con una nube simulada. Cubre la carga por la función, de dónde sale el catálogo, la vuelta a
  la lista si la función no existe, falla, no responde o responde algo raro, y que las demás claves
  no cambian. Falló antes de escribir el código.
- La versión de caché del archivo pasa a `inv16c-20261223`. Se actualizaron las tres pruebas que la
  fijan, y `tests/rediseno/fixtures/arranque-rpc.json` clasifica la llamada nueva como `tras_validar`.

### Aplicación del paso 3a en QA y prueba en el navegador (23/12/2026)

Con la autorización del propietario. La migración se aplicó tal cual (md5
`b7afb179cb998926fea8792e589ce9d7`); QA la registró con la versión `20261223202853`.

- **Antes:** 421 filas, 0 diferencias y 0 incidencias.
- **Después:** 0 interruptores. authenticated puede ejecutar la lectura, pero no encender el
  interruptor ni leer su tabla; anon no puede nada. Siguen sin haber diferencias.

**Lo que encontró la prueba y se corrigió.** En la primera carga del Propietario la pantalla no
llamó a la función. El catálogo que de verdad llega a la pantalla no lo trae la carga del arranque,
que aún no conoce la empresa y usa la copia del equipo. Lo trae `sincronizarContextoPm07` en
`fuente.js`, que leía la lista directamente.

Ahora esa función también pasa por `inv16_catalogo_leer`, y vuelve a la lista si la función no
existe o falla. Prueba nueva: `tests/inventario/inv16c-sincronizar-contexto-runtime.mjs`, que
ejecuta la función real de `fuente.js` y comprueba que el espejo es idéntico. Falló antes del
cambio. La versión de caché de `fuente.js` pasa a `inventario-f4e3c-20261223`.

Los empleados no pasan por ahí: reciben el catálogo de su local del contexto que prepara el servidor
(`edge-auth-patch.js`). Ese camino se cambiará en el paso 5, antes de dejar la lista solo como copia.

**Prueba en el navegador.** QA-A2, Propietario (cuenta de pruebas reactivada solo para la prueba),
web construida desde la rama, ninguna petición a producción:

| Prueba | Resultado |
|---|---|
| Interruptor apagado | La pantalla carga por la función: lista, 41 productos |
| Interruptor encendido solo en QA-EMP-A / QA-A2 | Carga de la tabla: 41 productos, idénticos |
| Guardar con el interruptor encendido | Importación «1 actualizado» (coste del aceite de prueba 3,55 → 3,60). Al recargar, llega 3,60 desde la tabla |
| TPV con el interruptor encendido | El catálogo sale de la tabla y «Agua 50 cl (QA)» se añade al carrito |
| Interruptor apagado otra vez | Vuelve a cargar la lista (41 productos, coste 3,60) |

No se cobró ninguna venta: en QA-A2 no había caja abierta y abrir y cerrar una deja un día de caja
registrado. Como el TPV trabaja con el catálogo ya cargado, que es idéntico venga de donde venga,
se comprobó que se carga de la tabla y que se puede añadir al carrito. El carrito quedó vacío.

**Al terminar:**

- interruptores encendidos: 0;
- diferencias e incidencias: 0;
- huella de la lista de QA-EMP-B sin cambios;
- movimientos de QA-A1 / QA-A2: 1588 / 86, sin cambios;
- cuenta de pruebas bloqueada, sin sesiones, con perfil y membresía inactivos.

### Paso 3b: guardar un producto sin enviar la lista entera (probado en QA)

**Qué cambia.** Hasta ahora, al guardar el catálogo la pantalla enviaba al servidor la lista entera
dos veces: como estaba antes y como queda. Ahora envía solo:

- los productos nuevos o cambiados, con su versión anterior;
- los que tienen pendiente un permiso de venta (cambio de precio);
- los que faltan en la lista nueva, para que el servidor los rechace como antes.

**Por qué no hace falta migración.** La función del servidor que guarda
(`abc_productos_guardar_lista`, la misma en QA y en producción) ya junta los cambios producto a
producto y campo a campo, y deja intactos los productos que no vienen en el envío. Así que el
resultado es el mismo. Lo que cambia:

- **Se pueden guardar catálogos de más de 2.000 productos.** Ese es el límite por envío, y antes
  se mandaba la lista entera.
- Se envía mucho menos: con 5.000 productos, un cambio viaja como un producto y no como 10.000.

La lista que confirma el servidor sigue llegando entera y es la que queda en el equipo. Cambiar más
de 2.000 productos de una vez (por ejemplo, una importación enorme) sigue fallando, igual que antes.

**Dónde.** Solo `index-storage-bootstrap.js` (función `reducirEnvioProductosINV16`, usada en el
envío y en el reintento tras un conflicto). Versión de caché `inv16d-20261223`.

**Pruebas.**

- `tests/inventario/inv16d-guardado-parcial-cliente-runtime.mjs` ejecuta el puente real con una
  nube simulada. Comprueba que:
  - con 5.000 productos se envía uno;
  - las altas y los productos quitados se envían;
  - el permiso de venta pendiente se envía;
  - sin cambios se envían listas vacías;
  - en el equipo queda la lista entera confirmada;
  - el reintento tras un conflicto también es parcial.

  Falló antes del cambio.
- `tests/inventario/inv16d-guardado-parcial-pglite-contract.mjs` carga las funciones reales del
  servidor y fija que el envío parcial es seguro:
  - con 5.000 productos, la lista entera se rechaza y un producto suelto se guarda sin tocar los
    otros 4.999;
  - dos personas que cambian productos distintos a la vez: ninguna pisa a la otra;
  - si tocan el mismo campo, sigue habiendo conflicto;
  - quitar un producto sigue sin admitirse;
  - las altas y los precios con permiso se aplican; sin permiso, el precio no cambia;
  - un envío vacío no cambia nada.
- Siguen pasando las pruebas antiguas del guardado (`tests/p3/p3c-client-contract.mjs` y el resto).
  Batería: solo falla la de Netlify, como siempre. PGlite: 0 fallos.

**Deshacer.** Volver a publicar la versión anterior de `index-storage-bootstrap.js`. No hay nada en la
base que deshacer.

### Prueba del paso 3b en el navegador (23/12/2026)

QA-A2, como Propietario. La cuenta de pruebas se reactivó solo para la prueba. Se usó la web
construida desde la rama (`index-storage-bootstrap.js?v=inv16d-20261223`) y no se hizo ninguna
petición a producción. Se apuntó lo que viajaba en cada guardado.

- **Al abrir la pantalla** hubo dos guardados automáticos:
  - uno con un producto antiguo;
  - otro vacío.

  El servidor no cambió nada y devolvió los 41 productos.
- **Importación** del aceite de prueba, con el coste de 3,60 a 3,65: «1 actualizado».
  - Viajaron 4 productos en unos 3,5 KB: el aceite y tres con diferencias solo en campos que
    calcula el servidor. Con el envío anterior habrían viajado los 41 dos veces (unos 41 KB, porque
    la lista ocupa 20,6 KB).
  - El servidor cambió solo el aceite y devolvió la lista entera.
- **Al recargar** llega 3,65.

En la base:

- **Catálogo:**
  - 41 productos;
  - los otros 40 idénticos a antes de la prueba (misma huella);
  - el aceite a 3,65 en la lista y en la tabla.
- **Espejo:** 0 diferencias y 0 incidencias.
- **Sin cambios:**
  - huella de la lista de QA-EMP-B;
  - movimientos de QA-A1 / QA-A2 (1588 / 86).
- **Cuenta de pruebas:** bloqueada, sin sesiones, con perfil y membresía inactivos.

Queda en QA-EMP-A el producto de prueba «QA Importación aceite», ahora con coste 3,65.

### Paso 4a: el stock no puede apuntar a un producto que no existe

El paso 4 se divide en tres partes que se pueden parar por separado:

- **4a:** claves foráneas del stock hacia el catálogo;
- **4b:** aviso de duplicados con «Fusionar»;
- **4c:** albaranes → proveedores.

**Punto de partida en QA (23/12/2026, solo lectura).** Las tablas que apuntan a un producto y
cuántas filas apuntan a uno que no está en el catálogo:

| Tabla | Huérfanas / total | Dónde |
|---|---|---|
| `stock_ubicacion` | 59 / 100 | 50 en QA-A1; el resto en QA-A2, QA-A-CERRADO, QA-B1 y empresas de pruebas antiguas |
| `stock_espacio_saldo` | 2 / 32 | QA-A2 |
| `stock_producto_espacios` | 2 / 32 | QA-A2 |
| Historial (movimientos, operaciones, devoluciones de venta, pedidos) | muchas | Productos de pruebas que ya no existen |

QA-A1 no se toca, así que esas filas no se pueden limpiar.

**Qué hace** (`20261226130000_inv30_claves_stock_producto.sql`):

- **Claves foráneas** de `stock_ubicacion`, `stock_espacio_saldo` y `stock_producto_espacios` hacia
  `catalogo_productos` (empresa y producto).
  - Se crean sin revisar las filas viejas (`NOT VALID`). Las huérfanas que ya existen se quedan como
    están y se pueden seguir actualizando, pero ninguna fila nueva puede apuntar a un producto que
    no existe.
  - Donde no hay huérfanas, la clave se valida entera. En producción no hay ninguna huérfana, así
    que allí quedarían las tres validadas.
- **El espejo no borra de la tabla un producto que aún tiene stock.** Lo deja y apunta
  `quitado_con_stock`. Sin esto, la clave haría fallar el espejo y dejarían de copiarse los demás
  productos de ese guardado. La comparación lista/tabla lo señala y la lectura de la tabla vuelve a
  la lista.
- **Informe** `private.inv30_huerfanos()`, que hace de consulta de huérfanas.
- **Sin claves en el historial.** Es el registro de lo que pasó y debe quedarse aunque el producto se
  fusione con otro (4b).

**Pantalla.** Si se registra stock de un producto recién creado antes de que termine de guardarse,
el servidor lo rechaza. La pantalla ahora lo explica: «Ese producto todavía no está guardado en el
servidor. Espera unos segundos a que se guarde el catálogo y vuelve a intentarlo.» Antes mostraba
el error técnico de la base. Está en `mensajeErrorPM08` y en la entrada de mercancía. Versión de
caché `inventario-f4e4a-20261223`.

**Pruebas.**

- `tests/inventario/inv30-claves-stock-pglite-contract.mjs` cubre:
  - claves validadas sin huérfanas, y sin validar en la tabla que las tiene;
  - que la fila huérfana sigue y se puede actualizar;
  - que no se puede crear stock de un producto inexistente ni de otra empresa;
  - que un alta guardada en la lista ya admite stock;
  - que quitar de la lista un producto con stock no hace fallar el guardado, lo deja en la tabla con
    su incidencia y copia el resto;
  - que quitar uno sin stock sí lo borra;
  - el informe y que la web no puede usarlo;
  - aplicar dos veces, deshacer y volver a aplicar.

  Falló antes de escribir la migración. Además, quitar la protección del espejo o el `NOT VALID` la
  hace fallar.
- `tests/inventario/inv30-mensaje-producto-sin-guardar-runtime.mjs` cubre el texto en pantalla.
  Falló antes del cambio.
- Batería: solo falla la de Netlify, como siempre. PGlite: 0 fallos.

**Lo que queda para 4c.** Los albaranes ya comprueban, al crearse, que el proveedor existe. Pero la
pantalla borra de verdad los proveedores que se quitan de la lista, aunque tengan albaranes. Una
clave foránea haría fallar ese guardado sin explicación, así que antes hay que cambiar la pantalla:
no dejar borrar un proveedor con albaranes y ofrecer desactivarlo. Hecho en el paso 4c (abajo).

### Aplicación del paso 4a en QA (23/12/2026)

Aplicado con la autorización del propietario («Aplicar 4a en QA»), versión `20261223211945`. Se
aplicó el archivo del repositorio sin cambios (md5 `db2accf8…`).

**Antes de aplicar:**

- el espejo era el del paso 2 (`290460…`);
- 0 diferencias lista/tabla y 0 incidencias;
- no había claves `inv30_*`;
- se tomaron huellas de las tres tablas de stock y se contaron los movimientos (QA-A1 1588, QA-A2 86).

**Después de aplicar:**

- **Claves:** están las tres, sin validar (`NOT VALID`), porque las tres tablas tienen filas
  huérfanas en QA.
  - `stock_ubicacion`: QA-A1 50, QA-A2 1 y QA-A-CERRADO 1 dentro de QA-EMP-A, más otras empresas de
    pruebas.
  - `stock_espacio_saldo` y `stock_producto_espacios`: 2 cada una en QA-A2.

  En producción no hay huérfanas, así que allí se validarían.
- **Espejo:** el nuevo (`bed9c9f9…`). Siguen las 0 diferencias y las 0 incidencias.
- **Datos:** las huellas de las tres tablas de stock y los movimientos de QA-A1 y QA-A2 no cambian.
  No se tocó ninguna fila.
- **Informe:** `private.inv30_huerfanos()` da esas cifras. La web (`authenticated`) no puede usarlo.

**Pruebas en la base,** cada una dentro de una operación que se deshace, sin dejar filas:

- crear stock en QA-A2 de un producto que no existe → rechazado por la clave
  `inv30_stock_ubicacion_producto`;
- crear stock en QA-A2 de un producto que sí está en el catálogo → admitido;
- actualizar la fila huérfana de QA-A2 → admitido;
- la huella de `stock_ubicacion` es la misma al terminar.

**Sin prueba en el navegador.** El aviso nuevo solo sale cuando se registra stock de un producto
recién creado antes de que termine de guardarse, y ese momento no se puede provocar de forma fiable.
Una entrada de mercancía normal no cambia: es la misma inserción que se ha probado como admitida.

**Marcha atrás:** `R30_deshacer_inv30_claves_stock_producto.sql`. Quita las claves, los índices y el
informe, y devuelve el espejo del paso 2.

### Paso 4b: productos repetidos, aviso y «Fusionar»

Dos partes:

- **4b-1:** el aviso, solo en la pantalla.
- **4b-2:** la fusión, con migración y pantalla.

**4b-1 · Aviso al crear.** En «Nuevo producto»:

- **Mismo código de barras (EAN) en el local:** no se crea. Lo impide `addProducto`, así que vale
  para cualquier alta.
- **Mismo nombre** (sin mirar mayúsculas, acentos ni espacios de más):
  - sale el aviso «Ya hay un producto que se llama «…»» junto al botón;
  - el primer «Guardar producto» no guarda;
  - el botón pasa a «Crear otro igualmente»;
  - hay un enlace «Abrir el que ya existe».
- **Si el repetido está eliminado,** el aviso propone reactivarlo.
- **Prueba:** `tests/inventario/inv35-aviso-duplicado-runtime.mjs`. Falló antes del cambio.

**4b-2 · «Fusionar».**

- **Dónde está:** en «Editar producto», el botón «Fusionar con otro…» abre «Fusionar productos
  repetidos».
- **Qué muestra:**
  - propone el repetido como producto que se queda;
  - explica qué va a pasar: el stock se suma, el repetido queda eliminado y sale del TPV, y su
    historial se ve en el kardex del que se queda;
  - avisa de que no se puede deshacer.
- **Qué hace el servidor** (`20261226140000_inv35_fusionar_productos.sql`):
  - todo en una sola operación;
  - pasa el stock del almacén al almacén y el del piso al piso, con dos movimientos
    `FUSION_PRODUCTOS`;
  - en la lista, el repetido queda eliminado y apunta al que se queda (`fusionadoEn`);
  - lo quita del TPV de ese local;
  - anota la fusión en `inv35_productos_fusionados`.
- **El historial no se reescribe.** Las ventas, entradas y conteos del repetido siguen a su nombre.
  El kardex del que se queda los junta y lo indica.
- **Cuándo no fusiona:**
  - si los dos productos se cuentan en unidades distintas;
  - en un local con stock por espacios;
  - si el repetido aún se usa en recetas, pedidos pendientes, encargos pendientes o freidoras.
    La pantalla dice dónde, para cambiarlo primero.
- **Errores:** todos se muestran en lenguaje claro.
- **Pruebas:**
  - `tests/inventario/inv35-fusionar-productos-pglite-contract.mjs` cubre:
    - permisos;
    - cada caso en que no se fusiona, sin cambiar nada;
    - el stock, los movimientos, la lista, el TPV y el registro;
    - repetir y conflicto;
    - destino sin fila de stock;
    - deshacer.

    Falló antes de escribir la migración. Además, quitar la comprobación de usos o la del TPV la
    hace fallar.
  - `tests/inventario/inv35-fusionar-ui-runtime.mjs` prueba la pantalla con un servidor falso.
    Falló antes del cambio.
- **Pendiente:** las referencias aprendidas de proveedor (`catalogoProv`) que apuntan al repetido se
  quedan como están. Al recibir un albarán puede proponer el producto eliminado, y hay que volver a
  elegir el que se queda.

**Riesgo conocido de la 4a, visto al preparar la 4b.** Al guardar la lista, el servidor crea las
filas de stock de los productos nuevos después de copiarlos al catálogo, así que la clave se cumple.
Hay un caso que no: un producto de la lista que diga pertenecer a otra empresa.

- **En QA hay 370 casos.** Son empresas de pruebas antiguas que copiaron productos de QA-EMP-A, que
  sí están en su catálogo, así que guardar sigue funcionando.
- **En producción hay 0.**

### Aplicación del paso 4b en QA (23/12/2026)

**Migración:** `20261226140000_inv35_fusionar_productos.sql`, aplicada tal cual está en el
repositorio (md5 `b28e2bfa19eabda2e3aa0b395c48473c`). Versión en QA: `20261223215109`.

**Antes y después de aplicarla, sin usarla:**

- igual:
  - la huella de `stock_ubicacion`;
  - la del TPV;
  - la lista de productos de QA-EMP-B;
  - los movimientos (QA-A1 1588, QA-A2 86);
- catálogo: 0 diferencias con la lista y 0 incidencias.

**Permisos:**

- la web puede llamar a la función, pero los anónimos no;
- la web puede leer la tabla de fusiones, pero no escribir en ella;
- la tabla tiene RLS.

**Prueba en el navegador.** Hecha en QA-A2 con la cuenta de pruebas, que se reactivó solo para
esto y se volvió a desactivar al acabar. La web se cargó desde esta rama.

1. Se creó «QA Fusión prueba» con 3 unidades.
2. Al crear «qa fusion  prueba» con 2, salió «Ya hay un producto que se llama «QA Fusión
   prueba»». El primer «Guardar producto» no guardó y el botón pasó a «Crear otro igualmente».
3. Los dos llegaron al servidor con su stock (3 y 2).
4. En «Editar producto» → «Fusionar con otro…» la ventana propuso «QA Fusión prueba» como el que
   se queda y explicó lo que iba a pasar.
5. Al pulsar «Fusionar» salió «Fusionado: «qa fusion prueba» ya está dentro de «QA Fusión
   prueba»».

**En la base, después de fusionar:**

| Qué | Resultado |
|---|---|
| Stock del que se queda | 5 en el servidor y en la lista |
| Stock del repetido | 0; eliminado y con `fusionadoEn` |
| Movimientos | Dos `FUSION_PRODUCTOS` (−2 y +2) con el motivo escrito |
| Registro | Una fila en `inv35_productos_fusionados` |
| Catálogo | El repetido inactivo; 0 diferencias y 0 incidencias |
| Resto | QA-A1 y QA-EMP-B sin cambios |

**Tras recargar:**

- el repetido ya no sale en la lista;
- el kardex del que se queda dice «Incluye el historial de «qa fusion prueba», fusionado aquí» y
  muestra los movimientos de los dos.

**Sin probar en el navegador:**

- quitar el producto del TPV, porque estos productos no estaban en el TPV;
- los casos en que no se fusiona.

Los dos los cubre la prueba PGlite.

**Quedan en QA:** los dos productos de prueba, uno de ellos eliminado.

**Encontrado durante la prueba (no lo causa la 4b).** Al dar de alta un producto con stock
inicial, el kardex muestra esa entrada dos veces:

- «Alta de producto con stock inicial», que la pantalla anota por su cuenta;
- «Saldo inicial», que anota el servidor desde INV-10.

Para que el saldo cuadre, el kardex añade al principio una línea negativa «Saldo inicial (sin
movimiento registrado)». El stock real está bien; lo que sale mal es solo el historial. Pasa
desde la entrega 2 de la fase 2, así que también en producción. Arreglado en INV-10b (abajo).

### Paso 4c: albaranes y facturas ligados a su proveedor (INV-30; aplicado en QA)

**Problema.** Los albaranes y las facturas directas guardan el id de su proveedor, pero la base no
lo ligaba. Al crear un albarán ya se comprobaba que el proveedor existía. Lo que fallaba era lo
contrario: la pantalla de Proveedores borraba de verdad un proveedor aunque tuviera albaranes, y
esos documentos se quedaban apuntando a un proveedor que ya no existe.

**Datos de partida (23/12/2026, solo lectura):**

| | QA | Producción |
|---|---|---|
| Albaranes con proveedor | 3 | 1 |
| Facturas directas con proveedor | 1 | 1 |
| Documentos que apuntan a un proveedor que no existe | 0 | 0 |
| Proveedores desactivados | 0 | 0 |

Las devoluciones a proveedor (`devoluciones_proveedor`) guardan también el nombre del proveedor y
no entran en este paso.

**Base de datos** (migración `20261226150000_inv30b_albaranes_proveedores.sql`; detalle en el
README de `supabase/production-migrations/inventario-fase4/`):

- clave `(proveedor_id, empresa_id)` → `proveedores_empresa (id, empresa_id)` en albaranes y
  facturas directas, sin dejar borrar un proveedor con documentos;
- función `inv30_proveedor_en_uso`, que cuenta los documentos del proveedor en toda la empresa;
- si hubiera documentos huérfanos, la clave se crearía sin revisarlos, como en el 4a. Hoy no hay
  ninguno, así que en QA y en producción se validará entera.

**Pantalla de Proveedores** (`fuente.js` `inventario-f4e4c1-20261223`):

- Al pulsar la papelera, primero comprueba si el proveedor tiene albaranes, facturas directas o
  pedidos. Mira lo que tiene la pantalla y pregunta al servidor por los de todos los locales.
- **Con documentos:** «No se puede eliminar «X»: tiene 2 albaranes y 1 pedido». Ofrece solo
  «Desactivar proveedor» y «Cancelar».
- **Sin documentos:** «Se borra la ficha de «X». No tiene albaranes, facturas ni pedidos», con
  «Cancelar» y «Sí, eliminar».
- **Si no puede comprobarlo** (sin conexión): lo dice y ofrece desactivar, no eliminar.
- **Si la función del servidor aún no existe** (pantalla publicada antes que la migración): vale
  lo que ve la pantalla, porque entonces la base tampoco protege.
- **Al desactivar:** aviso «X está desactivado…» con un botón «Reactivar» para deshacerlo al
  momento. La tarjeta muestra «Desactivado», pasa al final de la lista y tiene su propio «Reactivar».
- **Al elegir proveedor** en documentos nuevos, los desactivados no salen. Si un documento ya tenía
  uno desactivado, se ve con «(desactivado)». Cambia en 10 selectores: alta y edición de producto,
  pedidos, producto nuevo en el inventario a ciegas, albaranes (texto, foto y editor), facturas
  directas, cuentas por pagar y la pantalla antigua de facturas.
- **Devoluciones** sigue enseñando todos los proveedores, marcando los desactivados: devolver
  género a un proveedor al que ya no compras es normal.
- **La lógica** también se niega a eliminar un proveedor con documentos, aunque la pantalla no lo
  haya comprobado antes.
- Editar un proveedor desactivado no lo reactiva.
- Desactivar y reactivar quedan en el historial de auditoría.

**Subida de proveedores** (`index-storage-bootstrap.js` `inv30c-20261223`). La subida borra en el
servidor los proveedores que ya no están en la pantalla. Si la clave impide borrar uno:

- borra los demás uno a uno;
- deja el protegido en el servidor, y vuelve a la pantalla al recargar;
- lo apunta en la consola.

Así la subida no falla entera ni se reintenta sin fin. Cualquier otro error la sigue parando, como
antes.

**Pruebas:**

- `tests/inventario/inv30b-albaranes-proveedores-pglite-contract.mjs` (31 comprobaciones):
  - la clave impide borrar un proveedor con albaranes o facturas y deja borrar uno sin nada;
  - rechaza un proveedor inexistente o de otra empresa, y deja crear documentos sin proveedor;
  - la función cuenta los documentos de todos los locales y no responde sin usuario, a otra
    empresa ni a `anon`;
  - con huérfanos, la clave queda sin validar y la fila sigue editable;
  - no se aplica dos veces; el deshacer funciona y se puede reaplicar.
  - Sin la validación, falla.
- `tests/inventario/inv30b-proveedores-en-uso-ui-runtime.mjs` monta la pantalla real de
  Proveedores con la lógica real y un servidor falso:
  - comprueba los tres casos del diálogo, desactivar y reactivar, el orden de la lista y los
    10 selectores;
  - comprueba que `fuente.js` y su espejo son idénticos.
  - Sin la protección de la lógica, falla en seis comprobaciones.
- `tests/inventario/inv30b-subida-proveedores-runtime.mjs` usa la subida real contra un servidor
  falso. Antes del cambio, la subida fallaba entera.
- Se actualizaron tres pruebas antiguas que fijaban la versión de `index-storage-bootstrap.js`, una
  que fijaba la de `fuente.js` y una que fijaba cómo se conecta la lógica de proveedores.

**Riesgo anterior que no cambia.** Si un equipo guarda una lista de proveedores vieja, la subida
borra los que se crearon después desde otro equipo. Con la clave, al menos los que ya tienen
albaranes o facturas no se pueden borrar así.

**Orden en producción:** primero publicar la pantalla y después aplicar la migración.

### Aplicación del paso 4c en QA (24/12/2026)

**Migración:** `20261226150000_inv30b_albaranes_proveedores.sql`, aplicada tal cual está en el
repositorio (md5 `7cdd1d3cff24e197aefa8c4d2608f6bb`). Versión en QA: `20261224043228`.

**Antes de aplicarla (solo lectura):**

- 1 proveedor, 3 albaranes y 3 facturas directas;
- 0 documentos que apunten a un proveedor que no existe;
- 0 ids repetidos entre empresas;
- nada del 4c instalado.

**Después de aplicarla, sin usarla:**

- las tres restricciones existen y las dos claves quedaron **validadas** (no había huérfanos);
- los dos índices existen;
- la web puede llamar a `inv30_proveedor_en_uso`, pero los anónimos no;
- iguales: la huella de proveedores, albaranes y facturas directas, y los movimientos (QA-A1 1588,
  QA-A2 90, QA-B1 2).

**Prueba en el navegador.** Hecha en QA-A2 con la cuenta de pruebas, que se reactivó solo para
esto y se volvió a desactivar al acabar. La web se cargó desde esta rama, sin tocar producción.

El único proveedor de QA-EMP-A tiene sus 3 albaranes y su factura en QA-A1, no en QA-A2.

1. **Papelera del proveedor con documentos:**
   - la pantalla preguntó al servidor, que contestó 3 albaranes y 1 factura;
   - el diálogo dijo «No se puede eliminar «…»: tiene 3 albaranes y 1 factura directa» y ofreció
     solo «Cancelar» y «Desactivar proveedor».
   Desde QA-A2 la pantalla no tiene esos documentos: el aviso salió gracias a la consulta al
   servidor.
2. **Desactivar:** salió el aviso «… está desactivado» con «Reactivar». La tarjeta mostró
   «Desactivado» y su propio «Reactivar». En un pedido nuevo el proveedor ya no salía en la lista.
3. **Reactivar** desde la tarjeta: salió «… vuelve a estar activo».
4. **Proveedor sin documentos:** se creó «QA Proveedor libre 4c». Al pulsar su papelera, el
   servidor contestó 0 y 0. El diálogo dijo «Se borra la ficha… No tiene albaranes, facturas ni
   pedidos», con «Cancelar» y «Sí, eliminar». Se eliminó y tras recargar ya no estaba, tampoco en
   el servidor.

**En la base, después de la prueba:**

| Qué | Resultado |
|---|---|
| Albaranes y facturas directas | Igual que antes (misma huella) |
| Proveedor de prueba | Borrado; no queda nada |
| Proveedor con documentos | Activo. Ahora guarda `activo: true` de forma explícita (antes no tenía el campo, que vale lo mismo) |
| Movimientos | Sin cambios (QA-A1 1588, QA-A2 90, QA-B1 2) |
| Claves | Siguen validadas |

**Sin probar en el navegador:**

- el aviso «No he podido comprobar en el servidor» (sin conexión);
- que la base rechace el borrado si una pantalla vieja lo intenta;
- la subida que deja en el servidor un proveedor protegido.

Las tres las cubren las pruebas automáticas.

### INV-10b: el Kardex no repite el stock inicial del alta (probado en QA; publicado el 24/12/2026)

**Causa:**

- **Pantalla:** al dar de alta un producto con stock inicial, anota un movimiento provisional
  («Alta de producto con stock inicial»).
- **Servidor:** desde INV-10 anota el suyo, «Saldo inicial», con su propio identificador.
- **Sincronización:** solo quitaba los movimientos de la pantalla que tienen el mismo
  identificador que uno del servidor. El provisional del alta no lo tiene, así que se quedaba para
  siempre.
- **Efecto en el Kardex:** sumaba los dos y, para cuadrar con el stock real, añadía al principio
  una línea negativa «Saldo inicial (sin movimiento registrado)».

**Arreglo** (`inventario-motor-stock-v1.js`, función de sincronización):

- cuando el servidor ya tiene el «Saldo inicial» de un producto en ese local, la pantalla quita
  su movimiento provisional de alta;
- vale tanto para el saldo inicial del alta como para el del asiento de apertura;
- no toca el resto de movimientos del producto ni los de otros locales;
- si el servidor todavía no lo tiene, el provisional se queda, para que el historial no quede
  vacío mientras tanto;
- como se aplica en cada sincronización, también limpia el historial ya duplicado que guardan los
  equipos;
- no cambia el stock, solo el historial que se ve.

**Fusión en el Kardex (INV-35):** las líneas de una fusión dicen «Fusión de productos» o, con
motivo, «Fusión de productos · <motivo>». Antes salía solo el motivo, o «Fusion productos».

**Prueba:** `tests/inventario/inv10b-kardex-alta-sin-duplicar-runtime.mjs` usa el motor de verdad
contra un servidor falso, y después el Kardex de `fuente.js` y de su espejo.

- Falló antes del arreglo y pasa después.
- Si se quita la línea nueva, falla otra vez.

**En el navegador (QA-A2, 23/12/2026).** Se usó el mismo equipo de pruebas de la 4b, que aún guardaba
los dos movimientos provisionales de alta. Al entrar con la versión arreglada, la sincronización
los quitó.

| Kardex de «QA Fusión prueba» | Antes | Después |
|---|---|---|
| Movimientos | 7 | 4 |
| Altas repetidas | Sí | No |
| Línea negativa al principio | Sí | No |
| Saldo final | 5 | 5 |
| Líneas de la fusión | Solo el motivo | «Fusión de productos · Prueba QA del paso 4b» |

La cuenta de pruebas se reactivó solo para esto y se volvió a desactivar. No cambió nada en la base.

**Versiones para que los navegadores no usen la copia vieja:** `inventario-motor-stock-v1.js`
pasa a `?v=inv10b-20261223` y `fuente.js` a `inventario-f4e4b3-20261223`.

**No necesita migración.** Es solo código de la pantalla, así que entra en producción cuando se
publique la entrega 3.

### Paso 5: medido con catálogos grandes; el límite real estaba en el equipo (probado en QA-A2; publicado el 24/12/2026)

**Lo que decía el plan.** Al final, la lista de `almacen_kv` quedaría solo como copia de seguridad
y la tabla mandaría también al guardar. Antes de hacerlo se midió si compensaba.

**Servidor (24/12/2026, datos ficticios, solo en local).** `tools/inventario/medir-catalogo-inv16.mjs`
carga las funciones reales del servidor en PGlite. PGlite es más lento que el servidor de verdad:
sirve para comparar, no como tiempo absoluto. Tiempos medianos de cinco intentos:

| Productos | Guardar uno | Leer el catálogo de la lista | Leer el catálogo de la tabla | Buscar uno en la lista | Buscar uno en la tabla |
|---|---|---|---|---|---|
| 500 | 10–15 ms | 6 ms | 12 ms | 1 ms | 0,4 ms |
| 2.000 | 27–34 ms | 14 ms | 38 ms | 1,5 ms | 0,4 ms |
| 5.000 | 61–94 ms | 33 ms | 71 ms | 3 ms | 0,6 ms |
| 10.000 | 231–282 ms | 77 ms | 162 ms | 15 ms | 0,6 ms |

- Guardar un producto con 5.000 en el catálogo tarda menos de una décima de segundo. El espejo hacia
  la tabla no añade tiempo medible (con y sin él sale lo mismo).
- Leer el catálogo entero de la tabla es el doble de lento que leerlo de la lista. La tabla solo
  gana al buscar un producto suelto, y ahí la lista ya tarda pocos milisegundos.
- Que la tabla mande al guardar obligaría a cambiar ocho funciones del servidor que bloquean o
  reescriben la lista (guardar productos, catálogo del TPV, cantidades, recepción y coste, entrada de
  stock, ajuste entre productos, fusión y la lista inicial de una empresa nueva), y la carga sería más
  lenta. **No compensa.**

**El límite real estaba en el equipo.**

- Chromium admite entre 4,5 y 5 millones de caracteres por web en `localStorage` (medido).
- En QA-A2 la copia del equipo ya ocupa 1,1 millones de caracteres con 43 productos. Cada producto
  ocupa unos 460. Los movimientos se llevan la mayor parte (unos 740.000).
- Al guardar, el catálogo se copia hasta tres veces: la copia normal, la base con la que se comparan
  los cambios (paso 3b) y la cola de pendientes.

Con unos 4.000–5.000 productos el equipo se llenaba, aunque el servidor lo aguanta de sobra:

- **guardar fallaba entero**, sin llegar al servidor, porque la base se escribía sin protección;
- **al cargar**, si el catálogo de la nube no cabía, se usaba la copia vieja del equipo sin avisar;
- **sin conexión**, la cola podía quedarse con una versión vieja del catálogo y subir esa al volver
  la conexión.

**Arreglo** (`index-storage-bootstrap.js` `inv16e-20261224`; solo el catálogo, las demás claves se
comportan como antes):

- Si una copia del catálogo no cabe, lo intenta otra vez sin la copia vieja. Si sigue sin caber,
  retira la vieja del equipo y guarda la nueva solo en la memoria de esta sesión.
- La nube sigue mandando: la carga da el catálogo de la nube y guardar sube solo lo que cambió, como
  en el 3b.
- Avisa una vez, en la consola y con el evento `copia-equipo-sin-espacio`. La pantalla todavía no
  enseña ningún aviso.
- **Sin conexión:**
  - si el cambio no cabe en el equipo, avisa: «…El cambio sigue en esta pantalla y se subirá al
    volver la conexión; no cierres la página hasta entonces»;
  - si la copia principal sí cabe y solo no cabe la base, el cambio queda en el equipo, pendiente de
    subir, sin error.
- Si el valor no cabe en la cola de pendientes, la entrada se guarda sin él y el reintento lee la
  copia actual.
- Cuando vuelve a haber sitio, el catálogo vuelve a guardarse en el equipo.

**Límites que quedan:**

- En un equipo donde el catálogo no cabe, sin conexión no se puede abrir el catálogo después de
  recargar, porque no hay copia. Las operaciones de stock ya piden conexión (INV-29).
- Las demás claves (movimientos, auditoría…) no tienen esta protección.
- Importar más de 2.000 productos de una vez sigue fallando: es el límite por envío del servidor.

**Pruebas:**

- `tests/inventario/inv16e-catalogo-grande-equipo-runtime.mjs` ejecuta el `index-storage-bootstrap.js`
  real con una nube simulada y un `localStorage` con el tope de Chromium (5 millones de caracteres) y
  1,1 millones ya ocupados. Comprueba que:
  - guardar un cambio con 5.000 productos no falla, viaja un solo producto, queda confirmado, y el
    siguiente cambio también;
  - al cargar cuando no cabe, llega el catálogo de la nube y no la copia vieja, que se retira;
  - sin conexión y sin espacio, avisa, el cambio sigue en la sesión y la cola no guarda una versión
    vieja;
  - sin conexión, cuando solo no cabe la base, el cambio queda en el equipo sin error;
  - un catálogo pequeño se guarda como siempre, sin avisos;
  - cuando vuelve a caber, el catálogo vuelve al equipo.

  Falló en 12 comprobaciones antes del arreglo. La de la cola falló también al hacerla con una
  versión vieja ya en la cola. Si se quita la memoria de respaldo, vuelve a fallar en 12.
- Siguen pasando las pruebas del 3a y el 3b en el cliente, la de la subida de proveedores del 4c, las
  del modo local y la del primer arranque.
- Se actualizaron las tres pruebas que fijan la versión del archivo. La del 4c acepta ahora esta
  versión o la anterior.

**Decisión.** La lista sigue siendo por donde se guarda, y la tabla se pone igual en la misma
operación. La tabla ya cumple su papel:

- impide stock de productos que no existen (4a);
- permite comprobar que coincide con la lista (paso 2);
- deja leer de ella por local si algún día hace falta (3a). Los interruptores siguen apagados.

INV-16 queda resuelto así:

- con el 3b: 5.000 productos, guardar uno no toca los demás y dos personas no se pisan;
- con este paso: 5.000 productos también en el equipo.

Que la tabla mande al guardar se volverá a estudiar solo si en producción guardar un producto tarda
más de 300 ms o algún cliente pasa de 10.000 productos.

**Producción.** Solo pantalla, sin migración. Entra cuando se publique la entrega 3.

### Prueba del paso 5 en el navegador (QA-A2, 24/12/2026)

QA-A2, como Propietario, con la web construida desde la rama (`index-storage-bootstrap.js?v=inv16e-20261224`).
No hubo peticiones a producción. La cuenta de pruebas se reactivó solo para la prueba y se volvió a
desactivar.

**Cómo se simuló un catálogo grande sin tocar los datos de QA.** El catálogo de QA-EMP-A tiene 43
productos (19.822 caracteres). En el navegador de pruebas:

- se dejó una copia vieja del catálogo con 5 productos;
- se llenó el almacenamiento con un relleno hasta dejar unos 8.000 caracteres libres, menos de lo que
  ocupa el catálogo.

Hubo que llenarlo dos veces. En la primera carga, la aplicación rehízo la copia de los movimientos en
un formato más corto (de 736.103 a 639.953 caracteres), y con ese hueco el catálogo volvía a caber.

**Con el equipo lleno y con conexión:**

| Qué | Resultado |
|---|---|
| Cargar | Llega el catálogo de la nube (43), no la copia vieja (5). La copia vieja se retira del equipo. Un solo aviso en la consola y un solo evento |
| Pantalla Productos | Salen los 43, con el aceite de prueba |
| Importar el aceite con coste 3,70 | «1 actualizado». El servidor lo confirma y devuelve los 43 |
| Recargar | Llega 3,70 |
| Volver a 3,65 | Igual que el anterior |
| Quitar el relleno y recargar | El catálogo vuelve a guardarse en el equipo (43), sin avisos |

En cada guardado viajaron 6 productos (unos 5,9 KB): el aceite y cinco que solo difieren en campos que
calcula el servidor (los tres de la prueba del 3b y los dos de la prueba de fusión del 4b). El
servidor no los cambió: la huella de la lista es la misma que antes de la prueba.

**Con el equipo lleno y sin conexión** (se cortaron desde el navegador las peticiones a la base de QA):

- Al importar el aceite a 3,70, la importación dice «1 actualizado», el indicador «Subiendo 1…» y el
  catálogo queda pendiente de subir.
- Al volver la conexión se lanzó el reintento (`window.subirPendientes()`, el mismo que hace la
  aplicación al entrar). Viajó la versión nueva, 3,70, y el servidor la confirmó. No viajó ninguna
  versión vieja.
- Después se volvió a 3,65 con conexión.

**En la base, al terminar:**

- El catálogo de QA-EMP-A tiene la misma huella que antes de la prueba (`399dd049…`). El aceite está
  igual (`4bb2dfb7…`, coste 3,65).
- La tabla tiene 43 filas, 0 diferencias con la lista y 0 incidencias del espejo.
- No cambiaron la lista de QA-EMP-B ni los movimientos (QA-A1 1588, QA-A2 90, QA-B1 2).
- La cuenta de pruebas queda bloqueada, sin sesiones, con perfil y membresía inactivos.

**Lo que enseñó la prueba.** Los puntos 1 a 3 están arreglados en el paso 5b, y el 4 en el paso 5c.

1. **El aviso rojo de guardado dice siempre lo mismo:** «Un cambio no se ha podido guardar (…).
   Comprueba tu conexión o reintenta ahora; mientras tanto queda guardado en este equipo.»
   - Cuando no cabe, el problema no es la conexión.
   - Si el catálogo solo está en la memoria de la página, no es cierto que «queda guardado en este
     equipo»: se pierde al cerrar la página.
   - El texto propio de este paso («…no cierres la página hasta entonces») no llega a verse.
2. **El aviso no se quita cuando el reintento sale bien.** Solo se quita con la ✕ o con otro guardado
   confirmado. Pasa con todas las claves, no solo con el catálogo.
3. **El aviso tapa la fila de botones de arriba de Productos** («Importar / exportar»). Hay que cerrarlo
   para poder pulsarlos.
4. **Los movimientos ocupan mucho más que el catálogo y se guardan enteros en el equipo, sin límite.**
   - En el navegador de QA-A2 hay 989 movimientos (de QA-A1 y QA-A2) en 736.103 caracteres: unos 744
     por movimiento.
   - Con el equipo lleno, lo primero que falló fue guardar los movimientos, no el catálogo.
   - Con unos 6.500 movimientos guardados, un equipo se llenaría aunque el catálogo sea pequeño.
   - No estaba en la auditoría.

### Paso 5b: el aviso rojo de guardado (24/12/2026; publicado el mismo día)

Arregla los puntos 1 a 3 de la prueba anterior. Es solo pantalla: no hay migración ni cambios en QA.

**1. Un texto para cada caso.** El error de «no cabe en el equipo» dice ahora cuál de tres casos es,
y el aviso muestra su propio texto:

| Caso | Texto del aviso | «Reintentar» |
|---|---|---|
| El servidor tiene el cambio; solo falta la copia del equipo | «El cambio (…) está guardado en el servidor, pero no cabe en la copia de este equipo: sin conexión, este equipo no lo tendrá.» | No: no hay nada que subir |
| El catálogo solo está en la memoria de la página y no hay conexión | «Este equipo no tiene sitio para guardar el cambio (…) y no hay conexión. Sigue en esta pantalla y se subirá al volver la conexión: no cierres ni recargues la página hasta entonces.» | Sí |
| No cabe y tampoco llegó al servidor | «Este equipo no tiene sitio para guardar el cambio (…) y no ha llegado al servidor: se perderá si cierras o recargas la página.» | No: no está guardado en ningún sitio |
| Cualquier otro fallo (sin conexión, etc.) | El de siempre: «Un cambio no se ha podido guardar (…). Comprueba tu conexión o reintenta ahora…» | Sí |

En «modo local» y en las claves que solo viven en el equipo nada se sube después, así que nunca
cuentan como «se subirá».

**2. Se quita al reintentar.** Cuando la cola de pendientes sube bien una clave, avisa a la pantalla
y el aviso de esa clave se quita. Si el reintento vuelve a fallar, el aviso sigue. Vale para todas las
claves, no solo para el catálogo.

**3. No tapa el contenido.** La pantalla reservaba siempre 56 px para el aviso, pero el aviso mide más
cuando ocupa dos líneas. Ahora el marco mide cada aviso, los coloca uno debajo de otro y el contenido
empieza justo debajo. Si el aviso cambia de alto (otra anchura de pantalla), se vuelve a medir.

**Archivos.**

- `index-storage-bootstrap.js` marca los errores de «no cabe» y avisa tras un reintento correcto.
- `fuente.js` y su espejo tienen los textos y la regla de «Reintentar».
- `la-orbita-shell.js` mide los avisos.
- `la-apariencia.css` usa esa medida en vez de los 56 px.
- `index.html` pide las versiones nuevas: `aviso-guardado-20261224`.

**Pruebas.**

- `tests/rediseno/aviso-guardado-sin-espacio-runtime.mjs` (nueva). Usa el archivo de almacenamiento
  real con un equipo lleno simulado, el código del aviso de `fuente.js` y su espejo, y el marco real en
  jsdom.
  - Antes del arreglo fallaban 18 comprobaciones, y luego otra más (la del modo local).
  - Al quitar el aviso tras el reintento o la medida del marco, vuelven a fallar.
- Se actualizaron las pruebas que fijan versiones y la regla del aviso en el CSS:
  - `p01-capas-y-migraciones` y `marco-orbita`;
  - `componentes-orbita`, que ahora admite las dos medidas como variables escritas en tiempo de
    ejecución;
  - `f1-pm5-tpv-correcciones`;
  - las de inventario y arranque que piden la versión del almacenamiento.

**Comprobado en un Chromium real, sin tocar QA.** Se cortaron todas las llamadas a Supabase y se entró
en «modo local». Los avisos se lanzaron a mano con los mismos datos que manda el guardado.

| Pantalla | Alto del aviso | Dónde empieza el contenido | ¿Tapa algo? |
|---|---|---|---|
| Escritorio 1440×900 (Productos) | 60 px | Justo debajo; «Importar / exportar» se ve y se puede pulsar | No |
| Tableta 820×1180 (aviso de siempre) | 104 px | Justo debajo (antes se reservaban 56 px: tapaba 48 px) | No |
| Móvil 390×844 | 70 a 140 px | Justo debajo; al desplazar, el contenido se recorta en el borde del aviso | No |
| Modo caja 1280×800 | 60 px, abajo y dentro del flujo, como antes | Arriba, sin margen | No |

También se vio en la misma prueba:

- Con el aviso «el servidor lo tiene» solo aparece la ✕.
- Tras un reintento correcto el aviso desaparece y el contenido vuelve a su sitio.
- No hubo errores de la página ni llamadas a producción.

**El punto 4** (los movimientos se guardan enteros en el equipo, sin límite) se arregla en el paso 5c.

### Paso 5c: tope de los movimientos en el equipo (24/12/2026; publicado el mismo día)

Arregla el punto 4 de la prueba del paso 5. Es solo el archivo de almacenamiento
(`index-storage-bootstrap.js`): no hay migración ni cambios en QA.

**Qué pasaba.** Revisando el código salieron tres cosas:

- **La lectura del servidor ya tenía tope.** Pedía los 2.000 movimientos más recientes del local activo
  (`inventario-motor-stock-v1.js`). En la prueba en QA-A2 se vio que el servidor entrega como mucho 1.000;
  el paso 5d lo deja escrito así.
- **La lista de la pantalla acumulaba locales.** Al cambiar de local en la misma sesión se quedan los
  movimientos de los locales anteriores, y todo eso se copiaba al equipo. Al recargar con conexión la
  lista se rehace con los del local activo; la acumulación solo dura la sesión.
- **Había copias dobles:**
  - sin conexión, la cola de pendientes guardaba otra copia entera de la lista;
  - en «modo local», la copia aparte de D-19 (para preguntar al entrar con sesión) también la guardaba
    entera.

Con 2.600 movimientos de un local y 1.800 de otro, sin conexión, el equipo más la cola ocupaban unos
4,4 millones de caracteres. El navegador admite unos 5,2 millones en total.

**Regla nueva.** Afecta solo a lo que se guarda en el equipo. La lista de la pantalla no cambia mientras
la página está abierta, así que los cálculos tampoco cambian.

1. Los movimientos que no están confirmados en el servidor se guardan siempre, porque pueden estar
   pendientes de subir.
2. De los confirmados en el servidor quedan como mucho 2.000. Caben los del local activo (la lectura trae
   como mucho 1.000) y otros tantos de los locales visitados en la sesión. Primero van los del local
   activo y después los más recientes. Se mantiene el orden de la lista.
3. La cola de pendientes y la copia de «modo local» guardan solo lo que falta por subir. La subida al
   registro de movimientos no envía los confirmados, así que no hacen falta. Si en «modo local» no queda
   nada por subir, no se pregunta por los movimientos al entrar.
4. Nada de esto borra en el servidor: los movimientos están en la lista de «nunca borrar».

**Qué cambia para quien usa el programa.** Con conexión, nada. Sin conexión hay una diferencia: si en la
misma sesión se visitaron varios locales y se recarga la página, los movimientos de los otros locales
solo se ven hasta completar los 2.000. Al recuperar la conexión, el local activo vuelve a leer los suyos
del servidor.

Al subir los cambios de «modo local» tras entrar con sesión, la copia del equipo se queda un momento solo
con los movimientos subidos. El siguiente guardado de la pantalla la rehace. En ese momento hay conexión,
así que la pantalla lee del servidor.

**Pruebas.**

- `tests/inventario/inv16f-movimientos-equipo-runtime.mjs` (nueva). Usa el archivo de almacenamiento
  real con un servidor simulado. Comprueba:
  - el tope y el orden;
  - que los del local activo van primero;
  - que no se pierde ningún movimiento de la pantalla;
  - que se suben los mismos que antes;
  - la cola sin conexión y la subida al volver la conexión;
  - abrir sin conexión con la copia recortada;
  - «Reintentar»;
  - la copia de «modo local».
- Antes del arreglo fallaban 8 comprobaciones, y luego 2 más de «modo local». Al quitar el tope del
  equipo o el de la cola, vuelven a fallar.
- La primera batería completa encontró un fallo en `tests/p1-empty-kv-first-run.mjs`: una función
  auxiliar devolvía «nada» cuando no podía leer la lista, y esa prueba lo prohíbe en el almacenamiento.
  Ahora un valor ilegible se guarda tal cual (comprobación 11).
- La batería completa final pasa 445 de 446. Solo falla `tests/netlify-publish-boundary.mjs`, que falla
  siempre.
- Con la medida de antes (2.600 + 1.800 movimientos sin conexión), el equipo más la cola bajan de 4,4 a
  1 millón de caracteres.
- `index.html` pide la versión nueva del almacenamiento: `inv16f-20261224`. Se actualizaron las pruebas
  que fijan esa versión.

**Comprobado en un Chromium real, sin tocar QA.** Se cortaron todas las llamadas a Supabase y se entró
en «modo local». Se guardaron 4.401 movimientos: 2.600 del local activo, 1.800 de otro y 1 creado en la
pantalla.

| | Antes del arreglo de «modo local» | Ahora |
|---|---|---|
| Copia del equipo | 2.001 movimientos (los 2.000 más recientes del local activo y el de la pantalla) | Igual |
| Espacio usado en el navegador | 4.616.022 caracteres | 1.392.642 caracteres |

No hubo errores de la página ni llamadas a producción. Esta prueba encontró la copia doble de «modo
local», que se arregló después con su propia prueba en rojo.

El caso real con sesión está en el apartado siguiente.

### Prueba de los pasos 5b y 5c en el navegador (QA-A2, 24/12/2026)

QA-A2, como Propietario, con la web construida desde la rama (`index-storage-bootstrap.js?v=inv16f-20261224`).
No hubo peticiones a producción ni errores de la página. La cuenta de pruebas se reactivó solo para la
prueba. Se hicieron cuatro pasadas: la completa y tres más cortas para aclarar un aviso de la primera.

**Paso 5c: la copia de los movimientos en el equipo.**

| Momento | Movimientos en el equipo | Caracteres | De qué local |
|---|---|---|---|
| Cargar en QA-A2 | 989 | 736.103 | 90 de QA-A2 (servidor) y 899 de QA-A1 (registro antiguo) |
| Pasar a QA-A1 | 1.105 | 1.089.838 | 1.000 de QA-A1 (servidor), 90 de QA-A2, 15 sin confirmar |
| Volver a QA-A2 | 1.105 | 1.089.838 | Igual: la acumulación dura la sesión |
| «Reintentar» los movimientos sin conexión | 1.105 | 1.089.838 | La cola guarda 6.630 caracteres: solo los 15 sin confirmar, no 1,09 millones |
| Volver la conexión | 1.105 | 1.089.838 | Cola vacía. No se insertó nada en el registro: esos 15 ya estaban |

Con los datos de QA el tope de 2.000 no llega a actuar: como mucho hay 1.090 confirmados. El tope se
probó con 4.401 movimientos en el Chromium local (apartado anterior).

**Paso 5b: el aviso rojo, con el equipo lleno.** Se llenó el almacenamiento del navegador de pruebas
hasta dejar unos 8.000 caracteres libres, igual que en la prueba del paso 5.

- **Sitio del aviso.** Ocupa de 74 a 134 px. «Importar / exportar» queda debajo, a 150 px. Nada lo tapa y
  se puede pulsar sin cerrar el aviso.
- **Sin conexión, importar el aceite a 3,70.** En tres de las cuatro pasadas salió el texto nuevo:
  «Este equipo no tiene sitio para guardar el cambio (catálogo de productos) y no hay conexión. Sigue en
  esta pantalla y se subirá al volver la conexión: no cierres ni recargues la página hasta entonces.»
  Lleva «Reintentar». Es cierto: la cola apunta el catálogo pero sin la lista, que no cabe.
- **«Reintentar» al volver la conexión.**
  - El catálogo sube y el servidor lo confirma: 43 productos, aceite a 3,70.
  - El aviso del catálogo desaparece solo.
  - Después se volvió a 3,65 con conexión.
- **Al cargar con el equipo lleno, en la primera pasada:** «El cambio (movimientos de stock) está
  guardado en el servidor, pero no cabe en la copia de este equipo: sin conexión, este equipo no lo
  tendrá.» Solo lleva ✕, como debe.
- **El aviso genérico de la primera pasada.** En esa pasada, sin conexión, salió el texto genérico
  («…mientras tanto queda guardado en este equipo»), no el nuevo.
  - Por el código, ese texto solo sale cuando un guardado del catálogo sí cupo en el equipo y quedó
    pendiente de subir. En ese caso lo que dice es cierto. Los guardados del catálogo solo lanzan los
    errores de «no cabe», y esos ya llevan su marca.
  - No se ha podido repetir. En las otras tres pasadas, dos con la misma secuencia y con todos los
    guardados apuntados, salió siempre el texto nuevo. Ninguna de esas tres subió nada a QA: el cambio
    hecho sin conexión se quitó de la cola del navegador antes de reconectar.

**Lo que enseñó la prueba (anterior a esta entrega).** Los puntos 1 y 2 se arreglan en el paso 5d; el 3
no necesita arreglo.

1. **El servidor entrega como mucho 1.000 movimientos por petición.**
   - La pantalla pide 2.000 (`inventario-motor-stock-v1.js`), pero QA-A1 tiene 1.588 y llegaron 1.000:
     los más recientes. Es el límite habitual de Supabase.
   - El resumen de consumo (INV-17) se calcula en el servidor y no le afecta.
   - El aviso de respaldo para cuando ese resumen falla salta con 2.000 movimientos descargados
     (`avisoConsumoINV17` en `fuente.js`). Como nunca llegan más de 1.000, ese aviso no saldrá nunca.
2. **El aviso al cargar dice «El cambio»** aunque quien usa el programa no haya cambiado nada: es la
   aplicación la que rehace la copia. Sería más claro «Los movimientos de stock están guardados en el
   servidor, pero no caben…».
3. **884 de las 899 filas antiguas de QA-A1** en el registro de movimientos llevan la marca de
   «confirmado en el servidor». Las subió así una versión anterior. No hacen daño: cuentan dentro del
   tope y se sustituyen al leer QA-A1.

**En la base, al terminar:**

- Todo igual que antes de la prueba:
  - El catálogo de QA-EMP-A tiene la misma huella (`399dd049…`, 43 productos). El aceite está igual
    (`4bb2dfb7…`, coste 3,65).
  - La tabla tiene 43 filas y 0 incidencias del espejo.
  - No cambiaron la lista de QA-EMP-B (`9a0f5542…`) ni los movimientos (QA-A1 1.588, QA-A2 90, QA-B1 2;
    el último sigue siendo del 23/12).
  - El registro antiguo sigue con 907 filas y 686.773 caracteres.
- La cuenta de pruebas queda bloqueada, sin sesiones, con perfil y membresía inactivos. La primera
  consulta para desactivarla no se ejecutó, porque esperaba una confirmación que no llegó; se lanzó
  otra vez con el visto bueno del propietario.
- Producción (solo lectura): 9 movimientos en un local y 5 filas en el registro antiguo, lejos de los dos
  topes.

### Paso 5d: los dos hallazgos de la prueba en QA-A2 (24/12/2026; publicado el mismo día)

Solo pantalla: el motor de stock (`inventario-motor-stock-v1.js`) y `fuente.js` con su espejo. No hay
migración ni cambios en QA.

**1. El aviso de consumo que no salía nunca.**

- **Qué pasaba.** La pantalla pedía los 2.000 movimientos más recientes del local, pero el servidor
  entrega como mucho 1.000 por petición. Si el resumen de consumo del servidor (INV-17) falla, la
  pantalla calcula con lo descargado y debía avisar de que puede quedarse corto. Ese aviso esperaba a
  tener 2.000 movimientos, así que no salía nunca.
- **Por qué no se piden 2.000 de verdad.** Hubiera hecho falta pedirlos en dos tandas. Esa lectura se
  repite después de cada venta, y ya son nueve lecturas (unos 2 segundos). En un negocio real un local
  pasa de 1.000 movimientos en una semana, así que se doblaría casi siempre lo que baja tras cada venta.
  El consumo de verdad ya lo calcula el servidor; lo descargado solo es el respaldo.
- **Qué cambia:**
  - El motor pide los 1.000 que de verdad llegan (`TOPE_LECTURA_MOVIMIENTOS`). Al sincronizar dice si
    la descarga se ha cortado (`movimientosCortados`).
  - El aviso salta al llegar a ese tope y lo dice con el número de verdad: «Consumo calculado con los
    últimos 1.000 movimientos descargados: puede quedarse corto. Vuelve a intentarlo con conexión.»
  - Reportes cuenta solo los movimientos del servidor del local activo. Los del registro antiguo no
    vienen de esa lectura y no la cortan.
  - Lo que se ve no cambia: ya llegaban 1.000.

**2. El texto del aviso al cargar.** El aviso «guardado en el servidor, pero no cabe en la copia de este
equipo» sale también al cargar, cuando es la aplicación la que rehace la copia y nadie ha cambiado nada.
Decía «El cambio (…)». Ahora dice: «Los datos (movimientos de stock) están guardados en el servidor, pero
no caben en la copia de este equipo: sin conexión, este equipo no los tendrá al día.» Vale igual cuando sí
hubo un cambio.

**Pruebas.**

- `tests/inventario/inv17b-tope-lectura-movimientos-runtime.mjs` (nueva).
  - Pone el motor real contra un servidor falso que, como el de verdad, corta en 1.000 filas. Con un
    local de 1.588 movimientos y otro de 9, comprueba:
    - que no se piden más de los que llegan;
    - que llegan los 1.000 más recientes;
    - que se dice si la descarga se cortó.
  - Comprueba también el aviso de consumo en `fuente.js` y su espejo, que el tope del aviso es el mismo
    que el del motor, y lo que cuenta Reportes.
  - Antes del arreglo fallaban 10 comprobaciones.
  - La primera batería completa encontró un fallo en
    `tests/rediseno/h52-historial-refresca-tras-cobrar-contract.mjs`. Esa prueba, y otras, ejecutan la
    función de sincronizar sola, y el tope estaba definido fuera. Ahora va dentro de la función. El motor
    publica el mismo valor, y la prueba nueva comprueba que lo que se pide es justo ese valor.
- `tests/rediseno/aviso-guardado-sin-espacio-runtime.mjs`: comprobación nueva B1b, que falló antes del
  arreglo.
- Se pusieron al día las pruebas que fijaban lo anterior: el «2.000» de
  `tests/inventario/inv17-resumen-consumo-ui-runtime.mjs` y las versiones de `index.html`.
- `index.html` pide las versiones nuevas: `fuente.js` e `inventario-motor-stock-v1.js` a
  `inv17b-20261224`.
- El comentario del tope del paso 5c (`index-storage-bootstrap.js`) decía que era «el mismo que la
  lectura»; ahora explica por qué es 2.000. Solo cambia el comentario.
- La batería completa final pasa 446 de 447. Solo falla `tests/netlify-publish-boundary.mjs`, que falla
  siempre.

**Comprobado en un Chromium real, sin tocar QA** (llamadas a Supabase cortadas y «modo local»):

- el navegador carga `fuente.js` e `inventario-motor-stock-v1.js` en la versión `inv17b-20261224`;
- el motor publica el tope de 1.000;
- el aviso «guardado en el servidor» sale con el texto nuevo, solo con ✕ y sin tapar el contenido;
- no hubo errores de la página ni llamadas a producción.

**Lo que no se ha probado:** el aviso de consumo con un local de QA que pase de 1.000 movimientos y el
resumen del servidor fallando a propósito. Lo cubre la prueba con el motor real y un servidor simulado.

### Paso 4d: «Fusionar» respeta las recetas del servidor (INV-35b; aplicado en QA el 25/12/2026)

**Antes.** «Fusionar» se hizo antes que las recetas del servidor y solo miraba las fichas de coste que guarda la
pantalla. Si el producto que se quita era ingrediente de una receta del servidor, lo dejaba fusionar. La receta
seguía apuntando al producto fusionado. Al vender el plato, ese ingrediente salía como faltante y el stock del
producto que se queda no bajaba. No ha pasado nunca: en QA y en producción hay 0 recetas.

**Ahora.** Migración nueva `20261227130000_inv35b_fusionar_recetas_servidor.sql`, que solo cambia la función de
fusionar:
- se niega si el producto que se quita es el plato o un ingrediente de una receta del servidor, de cualquier local
  de la empresa;
- la pantalla publicada ya lo explica: «Antes de fusionar, cambia «…» por el que se queda en: recetas»;
- para fusionarlo, se cambia antes el ingrediente en la receta (o se borra la receta).

Su comprobación previa exige la función de INV-35 exacta de QA y las recetas del servidor. Su «deshacer» devuelve
la función exacta de INV-35.

**Límite conocido, sin arreglar:** si el producto que se queda es un plato con receta «al momento», el stock que se
le pasa queda en el plato y la venta no lo gasta. No afecta a las ventas.

**Pruebas.** `tests/inventario/inv35b-fusionar-recetas-pglite-contract.mjs`:
- primero reproduce el fallo con la función de hoy;
- después comprueba que se niega con el plato, con un ingrediente y con un ingrediente de otro local;
- que deja fusionar lo que no está en recetas, y que la venta gasta el producto que se queda;
- y que la comprobación previa y el «deshacer» funcionan.

Se probó también rompiendo la función a propósito, de tres formas: cada una la detecta.

### Paquete para producción (25/12/2026; aplicado en producción)

Detalle completo en `supabase/production-migrations/inventario-fase4/README.md`, «Entrega 3 · Paquete para
producción».

**Qué lleva:**
- las seis migraciones de la entrega 3, sin cambiar ni una línea respecto a QA;
- INV-35b, en el orden del repositorio;
- una comprobación previa y una posterior, solo de lectura;
- siete «deshacer».

**Los interruptores de lectura de la tabla quedan apagados**: la pantalla sigue leyendo la lista de siempre. El
programa ya está publicado y no hace falta publicar nada más.

**Comprobación previa en producción (25/12/2026, solo lectura):**
- nada de la entrega 3 existe todavía;
- están todas las dependencias, incluidas las recetas del servidor;
- 1 empresa con 11 productos en su lista, sin ids repetidos ni productos sin id;
- 0 filas de stock huérfanas, así que las tres claves del stock se validarán;
- proveedores bien ligados;
- 0 locales con stock por espacios, 0 recetas, 9 operaciones y 9 movimientos.

**Ensayo en la copia local de producción**, con datos ficticios parecidos a los de producción:
- las siete migraciones entran a la primera, en menos de una décima de segundo cada una;
- la comprobación posterior da 37 de 37;
- instalar, deshacer todo y reinstalar deja estructura y datos idénticos;
- cada «deshacer» paso a paso deja la base igual que el paso anterior;
- repetir una migración, aplicarla fuera de orden o deshacer fuera de orden se rechaza sin cambiar nada;
- después del paquete, la lectura con el interruptor apagado devuelve la lista, el espejo copia un producto nuevo
  y una venta con receta gasta sus ingredientes;
- «Fusionar» se niega con un ingrediente de la receta y fusiona el producto repetido en él.

**Dos «deshacer» arreglados al ensayar.** Probando cada «deshacer» suelto con el paquete entero puesto:
- el del paso 1 fallaba con un error poco claro;
- el del paso 2 se aplicaba: dejaba la lectura del paso 3a sin la columna `orden` y devolvía el espejo antiguo, el
  que borra productos con stock.

Ahora los dos se niegan con un motivo claro hasta que se quite lo que va encima. Las pruebas PGlite de los pasos
2, 3a y 4a lo comprueban, y fallaban antes del arreglo. Las migraciones no cambian.

**Orden seguido, cada paso con tu autorización:**
1. aplicar INV-35b en QA y repetir allí la comprobación posterior: **hecho el 25/12/2026**;
2. aplicar las siete en producción, con la comprobación previa justo antes y la posterior justo después:
   **hecho el 25/12/2026** (abajo).

**INV-35b en QA (25/12/2026), con tu autorización:**
- comprobación previa bien: la función de «Fusionar» era la que espera la migración y hay 0 recetas;
- aplicada a la primera (versión `20261225052041`);
- la comprobación posterior del paquete da 32 de 37, con las 9 funciones con la huella y los permisos esperados.

Los 5 «no» son los conocidos de QA y no tienen que ver con INV-35b:
- QA tiene 63 filas de stock que apuntan a productos que no están en el catálogo. Por eso allí las tres claves del
  stock se crearon sin validar el 23/12. Son tres «no», más el de las huérfanas;
- la fusión de la prueba del paso 4b.

En producción no pasará: su comprobación previa dio 0 huérfanas y 0 fusiones.

### Aplicación en producción (25/12/2026)

Con tu autorización. Las siete migraciones, en orden, cada una tal cual está en el repositorio y comprobada antes
de pasar a la siguiente. Detalle en el README del paquete, sección «Aplicación en producción (25/12/2026)».
- Comprobación previa, justo antes: igual que la de la mañana (todo bien; 11 productos, 0 recetas, 9 operaciones
  y 9 movimientos).
- Las siete entraron a la primera:
  - `inv16_catalogo_tablas`, versión `20261225054236`: 11 filas copiadas, 0 diferencias, espejo activo;
  - `inv16_lectura_doble`, versión `20261225054318`;
  - `inv16_lectura_tabla`, versión `20261225054351`: 0 interruptores encendidos;
  - `inv30_claves_stock_producto`, versión `20261225054434`: las tres claves del stock, validadas;
  - `inv35_fusionar_productos`, versión `20261225054535`;
  - `inv30b_albaranes_proveedores`, versión `20261225054607`: las tres claves de proveedores, validadas;
  - `inv35b_fusionar_recetas_servidor`, versión `20261225054700`.
- Comprobación posterior: **37 de 37**. Las 9 funciones con la huella y los permisos esperados, las 6 claves
  validadas, lista y tabla iguales, sin incidencias, interruptores apagados y sin fusiones. Recuentos sin cambios:
  9 operaciones, 9 movimientos y 11 filas en la tabla.
- Avisos de seguridad de Supabase: ningún error. Las 4 funciones públicas nuevas salen en el aviso habitual de
  que se pueden llamar con sesión iniciada, como otras 317, y es a propósito: cada una comprueba el permiso. La
  tabla `catalogo_productos` sale como «RLS sin reglas», que es lo buscado: la web no la lee ni la escribe.

Qué cambia desde ahora para quien usa el programa:
- cargar el catálogo ya no da el error de «función no encontrada»; con el interruptor apagado se lee la lista de
  siempre;
- «Eliminar proveedor» pregunta al servidor si el proveedor tiene albaranes o facturas, y si los tiene ofrece
  «Desactivar»;
- «Fusionar con otro…» se ofrece a Propietario y Encargado, y no fusiona un producto que se use en recetas,
  pedidos o encargos pendientes, o freidoras.

Encender la lectura del catálogo desde la tabla (paso 3a) es otra decisión, local a local y con tu autorización.

## Entrega 4 — Recetas que se descuentan al vender (INV-13)

| Paso | Qué | Estado |
|---|---|---|
| 1 | Recetas en el servidor e interruptor por local (apagado) | Aplicado en QA y en producción (24/12/2026), con el interruptor apagado; publicado |
| 2 | Pantalla de Fichas: «se fabrica antes» o «se prepara al momento»; interruptor del local en Fichas | Probado en QA-A2 y publicado (24/12/2026) |
| 3 | Al vender, descontar los ingredientes en el servidor, sin impedir cobrar (opción A) | Aplicado en QA, probado en QA-A2, aplicado en producción y publicado (24/12/2026) |
| 4 | La venta con receta se ve en tickets, resultados y caja; aviso de lo que faltó al vender | Aplicado en QA, probado en QA-A2, aplicado en producción y publicado (24/12/2026) |
| 5 | Prueba en QA-A2 y paquete para producción con el interruptor apagado | Prueba hecha (24/12/2026): vender funciona. Los 3 fallos, arreglados y repetidos en QA-A2 (pasos 5b, 5c y 5d). Paquete ensayado en una copia de producción, migraciones aplicadas en producción y programa publicado (24/12/2026), con el interruptor apagado |

### Punto de partida (24/12/2026, solo lectura)

- **Las fichas viven en el equipo**, en la colección `fichasCosto` (la que se guarda en la nube como un
  bloque). Cada ficha tiene el producto al que se liga (`productoVinculadoId`), el rendimiento y los
  ingredientes con su cantidad.
  - QA: 1 ficha, en QA-A1, sin producto ligado.
  - Producción: ninguna.
  - No hay recetas que copiar.
- **Al vender en el TPV**, un disparador sobre las líneas del pedido (`private.abc_stock_sync_pedido_linea`)
  llama a `private.abc_stock_consumir_linea`. Esta descuenta solo el producto vendido, una vez por
  línea (`abc_stock_lineas`).
  - En barra y para llevar, al confirmar; en mesa y terraza se reserva y se descuenta al empezar a
    preparar.
  - Las fichas no se consultan en ninguna función del servidor.
  - La venta rápida también pasa por las líneas del pedido.
- **Hoy, si un producto tiene stock y no llega, la venta se rechaza** (`registrar_venta_stock`:
  «stock_insuficiente»). Los productos sin stock configurado se venden sin descontar.
- **La base no admite stock negativo**: el almacén y el piso tienen que ser cero o más.
- **Anular antes de preparar** deshace los movimientos de la venta, pero los aplica siempre al producto
  vendido. Con recetas hay que cambiarlo, porque cada ingrediente es un producto distinto. Cancelar
  después de preparar se apunta como merma.
- **Una devolución** (`registrar_devolucion_venta_pm09`) suma el producto devuelto al piso.
- **«Salida» con motivo «Venta»** en Inventario usa otro camino (`registrar_venta_stock_carrito_pm09`),
  en el que se elige a mano el producto que sale.
- Producción tiene las mismas tres funciones de la venta que QA (misma huella).

### La decisión: qué pasa si falta un ingrediente

**Decidido por el propietario el 24/12/2026: opción A.** Se cobra siempre; el ingrediente baja hasta
cero y lo que falta se apunta como faltante, con aviso.

El plan proponía cobrar igual y dejar el ingrediente en negativo. Como la base no admite negativos,
hay tres caminos:

- **A (recomendado). Cobrar siempre; el ingrediente baja hasta cero y lo que falta se apunta.**
  - Se guarda como «faltante», con la venta, el ingrediente y la cantidad, y sale un aviso.
  - No hay que tocar la regla de la base ni lo que depende de ella.
  - El siguiente recuento muestra la diferencia y la lista de faltantes la explica.
- **B. Cobrar siempre y dejar el ingrediente en negativo.**
  - Es lo que decía el plan.
  - Obliga a cambiar la regla de la base y a revisar el conteo, la reconciliación, el valor del
    inventario y las pantallas que dan por hecho que no hay negativos.
- **C. No descontar al vender; calcular el consumo teórico una vez al día.**
  - Es más barato y no toca la caja.
  - No da el stock de ingredientes al momento.

### Reglas que propongo, salvo que digas otra cosa

- **Qué se descuenta en cada caso:**
  - Un producto «se fabrica antes» descuenta al venderlo el propio producto, como hoy. Sus ingredientes
    ya salieron al producir (INV-01), así que no se descuentan dos veces.
  - Un producto «se prepara al momento» descuenta sus ingredientes, no el propio producto. Cada
    ingrediente baja la cantidad de la ficha por las unidades vendidas, dividida por el rendimiento.
- **La venta guarda una copia de la receta usada.** Anular o cancelar usa esa copia, aunque la receta se
  haya cambiado después.
- **Anular antes de preparar** devuelve cada ingrediente a su producto, una sola vez. **Cancelar después
  de preparar** apunta los ingredientes como merma, igual que hoy el producto.
- **Devolver un plato preparado al momento** no devuelve nada al stock: los ingredientes ya se usaron.
- **La «Salida» con motivo «Venta» de Inventario** sigue igual: se elige a mano el producto que sale.
- **Interruptor por local**, apagado al publicar. Lo enciende el Propietario cuando sus fichas estén
  bien.
- **Antes y después del paso 3 se mide el tiempo de cobro.**
- **Pruebas:**
  - ventas simultáneas;
  - anulación y devolución;
  - receta cambiada entre la venta y la anulación;
  - desayuno con varios ingredientes (S07).

### Paso 1: recetas en el servidor e interruptor por local (24/12/2026; aplicado en QA)

**Qué hay:**
- Migración `20261227100000_inv13_recetas_servidor.sql` y su «deshacer»
  `R13_deshacer_inv13_recetas_servidor.sql`. El detalle está en el README de
  `supabase/production-migrations/inventario-fase4/`.
- La receta es de un producto en un local y tiene:
  - modo: «se fabrica antes» o «se prepara al momento»;
  - rendimiento;
  - ingredientes con su cantidad en la unidad del producto;
  - versión.
- Guardan y borran el Propietario y el Encargado. El interruptor solo lo toca el Propietario y empieza
  apagado.

**Decisiones de este paso:**
- **Un solo nivel.** Un plato «al momento» no lleva otro plato «al momento», y un ingrediente de un
  plato «al momento» no puede pasar a serlo. Así, al vender, cada ingrediente baja una sola vez y se
  sabe exactamente qué baja. El desayuno se monta con los ingredientes directos (pan, aceite, café,
  leche, zumo).
- **Un ingrediente sin stock en el local se puede guardar.** El servidor avisa en la respuesta, y al
  vender se apuntará como faltante (opción A).
- **Una receta por producto y local.** Si otra ficha ya tiene la receta de ese producto, no la pisa.
- **El interruptor no se enciende en locales con stock por espacios**, igual que la producción en el
  servidor (INV-01).

**Para el paso 3:**
- Un ingrediente que se cuenta por unidades puede bajar con decimales (6 huevos para 8 raciones son
  0,75 huevos por ración). La base lo admite; habrá que ver cómo se enseña.
- Si un local pasa a stock por espacios con el interruptor encendido, la venta debe seguir como hoy.

**Prueba:** `tests/inventario/inv13-recetas-servidor-pglite-contract.mjs` (54 comprobaciones), en
verde.
- Antes de la migración falla, porque no existe.
- Con las reglas de un solo nivel y de solo el Propietario quitadas a propósito, fallan 6a, 6b y 10b.

**Baterías (24/12/2026):**
- Normal: 446 de 447. Solo falla `tests/netlify-publish-boundary.mjs`, como siempre. El árbol queda
  limpio.
- PGlite: 59 de 59, con la prueba nueva.
- La migración está en la lista de la comprobación F7 (`tests/cfg/f7-preflight-static-contract.mjs`)
  junto a su prueba.

**Aplicación en QA (24/12/2026):**
- **Antes (solo lectura):**
  - no estaba aplicada;
  - existen `stock_ubicacion`, `stock_espacio_activacion` y las cuatro funciones de permisos;
  - QA usa Postgres 17;
  - ningún local tiene stock por espacios.
- **El primer intento caducó** esperando la confirmación en Supabase. Se comprobó en solo lectura que
  no se había aplicado nada. El segundo, confirmado por el propietario, se aplicó con la versión
  `20261224132438`.
- **Después (solo lectura):**
  - las dos tablas tienen RLS y una política de lectura para authenticated (con acceso al local);
  - authenticated solo puede leerlas; anon nada;
  - authenticated ejecuta las tres funciones; anon ninguna;
  - no hay recetas ni interruptores (todo apagado);
  - el cuerpo de las tres funciones coincide con el archivo (md5 de `prosrc`), con `security definer`
    y `search_path` vacío.
- **Avisos de seguridad de Supabase:** solo sale el aviso general «función `SECURITY DEFINER` que
  authenticated puede ejecutar», como en otras 331 funciones (las de inventario de pasos anteriores
  incluidas). Es lo buscado: son la entrada desde la web y comprueban dentro quién llama.
- **No se ha tocado ningún dato** (ni de QA-A1 ni de QA-A2) ni producción.

### Paso 2: la ficha dice cómo se vende y el interruptor del local (24/12/2026; publicado el mismo día)

**Qué se ve:**
- En la ficha de costo, cuando tiene producto enlazado, aparece **«Al vender este producto»** con dos
  opciones:
  - **«Se fabrica antes»** (la de siempre y la que trae una ficha nueva): al venderlo baja el propio
    producto; sus ingredientes salen al registrar la producción.
  - **«Se prepara al momento»**: al venderlo bajan sus ingredientes, no el producto. Para bocadillos,
    cafés, desayunos…
- Si se elige «al momento» y hay ingredientes escritos a mano, avisa de que esos no bajan stock. Si las
  recetas están apagadas en el local, avisa de que hasta que el Propietario las encienda seguirá
  bajando el propio producto.
- Arriba de Fichas, la tarjeta **«Recetas al vender»** dice si están encendidas o apagadas en este
  local. El Propietario tiene el botón «Encender en este local» / «Apagar en este local»; los demás
  solo ven el estado.
- En la lista, las fichas al momento llevan la marca «Se prepara al momento». Si su receta no está en
  el servidor (por ejemplo, una ficha cambiada en otro equipo), lo dice: «Pendiente de guardar en el
  servidor: ábrela y pulsa «Guardar cambios»».
- Al guardar una ficha al momento, el aviso dice qué pasará al vender y qué ingredientes no tienen
  stock en el local («Al vender se apuntarán como faltantes»).
- En el modo local (sin nube) no aparece nada nuevo: las fichas funcionan como antes.

**Decisiones de este paso:**
- **Solo las fichas «al momento» van al servidor.** Una ficha «se fabrica antes» sigue guardándose
  solo en el equipo, como hasta ahora: no cambia nada para quien usa las fichas para calcular costes,
  ni sin conexión, ni para el cargo que pueda editar fichas sin gestionar stock.
- **Si el servidor no acepta la receta, la ficha no se guarda** y el formulario se queda como estaba,
  con el motivo en palabras (nunca un código ni un identificador). Es la misma regla que el resto del
  inventario sin conexión (INV-29).
- **Comprobaciones antes de enviar:** al menos un ingrediente del catálogo, cantidades mayores que 0,
  rendimiento mayor que 0, como mucho 50 ingredientes y una sola ficha por producto «al momento». Los
  ingredientes repetidos se juntan en una línea.
- **Cambiar de modo o de producto, o borrar la ficha,** quita su receta del servidor, pero solo si
  esa receta es de esta ficha: la de otra ficha no se toca. Primero se guarda la nueva y después se
  quita la anterior; si lo segundo falla, la ficha no se guarda en el equipo y basta con volver a
  pulsar «Guardar cambios».
- **El interruptor está en Fichas y no en Configuración** (como decía el plan): es donde se decide
  qué se prepara al momento, y así se ve el estado al lado de la elección.

**Importante:** hasta el paso 3, encender el interruptor no cambia nada al vender. **El paso 2 no
debe publicarse sin el paso 3.**

**Prueba:** `tests/inventario/inv13-recetas-fichas-ui-runtime.mjs` (65 comprobaciones), en verde.
Monta la pantalla real de Fichas con React y un cliente falso que guarda recetas como el servidor.
- Antes del cambio falla, porque las funciones nuevas no existen.
- Rompiendo el código a propósito, falla lo que debe:
  - borrar la receta de otra ficha → R12;
  - guardar la ficha aunque el servidor no acepte → R6;
  - mandar también las fichas «se fabrica antes» → R1b, R7 y R10b;
  - quitar la receta anterior antes de guardar la nueva → R11 y R11b.
- `fuente.js?v=inv13f-20261224`; las cuatro pruebas que fijan la versión aceptan la nueva.

**Comprobación en Chromium (versión publicable construida en local, sin QA):**
- Modo local: Fichas como antes, sin la elección ni el interruptor.
- Con la nube simulada dentro de la página (cliente falso; todo lo que iba a Supabase o a producción
  se cortó, y no salió ninguna petición):
  - el interruptor se ve apagado, se enciende y pasa a «Apagar en este local»;
  - la elección aparece al enlazar el producto, con los dos avisos;
  - guardar «al momento» solo con ingredientes a mano da el aviso y no envía nada.
- A 1440, 1024 y 390 px de ancho: sin desplazamiento horizontal y sin errores en la página.
- Se arregló el peso de los textos de la elección: el título salía más flojo que la explicación.
  Los círculos de 44 px son del sistema de diseño (tamaño para el dedo).

**Baterías (24/12/2026):**
- Normal: 447 de 448. Solo falla `tests/netlify-publish-boundary.mjs`, como siempre. El árbol queda
  limpio.
- PGlite: 59 de 59 (este paso no cambia la base de datos).
- No hace falta ninguna migración: el paso 2 usa las funciones del paso 1, ya aplicadas en QA.

**Siguiente:** se siguió con el paso 3, para probar los pasos 2 y 3 juntos en QA-A2 y reactivar la cuenta
de pruebas una sola vez.

### Paso 3: al vender bajan los ingredientes (24/12/2026; aplicado en QA)

**Qué hay:**
- Migración `20261227110000_inv13b_recetas_venta.sql` y su «deshacer»
  `R13b_deshacer_inv13b_recetas_venta.sql`. El detalle está en el README de
  `supabase/production-migrations/inventario-fase4/`.
- Actúa solo si se cumplen las tres cosas:
  - el local tiene el interruptor encendido;
  - el local no lleva el stock por espacios;
  - el producto tiene receta «se prepara al momento».

  En cualquier otro caso la venta sigue exactamente como hoy.

**Cómo funciona en el TPV:**
- **Barra y para llevar:** al confirmar la línea bajan los ingredientes. El producto no baja.
- **Mesa y terraza:** el producto no se reserva (antes, sin stock del plato, no se podía confirmar).
  Los ingredientes bajan al empezar a prepararlo.
- **Nunca se impide cobrar.** Si un ingrediente no llega, baja hasta cero y lo que falta queda
  apuntado como faltante, con su causa:
  - no había bastante;
  - el local no lleva ese ingrediente;
  - el local no puede usar ese stock.
- **Pasar a preparación o a servido no vuelve a descontar.**
- **Anular antes de preparar** devuelve lo que se tomó, una sola vez, y anula los faltantes de esa
  venta. **Cancelar después de preparar** no devuelve nada: apunta cada ingrediente como merma.
- La anulación y la merma usan lo que se tomó en la venta, aunque después se cambie la receta o se
  apague el interruptor.

**Decisiones de este paso:**
- **Lo que queda guardado.** Cada venta con receta deja:
  - una operación de consumo del plato, con la copia de la receta usada y, por ingrediente, lo que
    se necesitaba, se tomó y faltó;
  - un movimiento por ingrediente tomado, con el motivo «Receta al vender».

  Esos movimientos no llevan línea, pedido ni precio. Así la pantalla no los cuenta como una venta ni
  les pone el ticket del plato. El resumen de consumo (INV-17) y el recuento los cuentan como
  cualquier otra salida.
- **Ingredientes que se cuentan por unidades** (lo que quedó pendiente en el paso 1):
  - **Al guardar** una receta «al momento», se rechaza si cada venta gastaría una cantidad que no se
    puede contar. Por ejemplo, 6 huevos para 8 raciones son 0,75 huevos por venta. La ficha explica
    el motivo y cómo arreglarlo: cambiar la cantidad o el rendimiento, o pasar la ficha a «Se
    fabrica antes».
  - **Al vender** se redondea hacia arriba a lo que admite el ingrediente. Es la red de seguridad
    para una receta guardada antes o para media ración. La copia guarda la cantidad exacta y la
    redondeada.
  - Así nunca queda en el stock una fracción que el recuento no pueda cuadrar.
- **Local con stock por espacios:** la venta sigue como hoy aunque el interruptor esté encendido.
- **Las cuatro funciones de venta del TPV conservan su texto de hoy.** Solo se añade al principio la
  llamada a la receta.
  - La migración comprueba antes que son exactamente las de QA y producción (misma huella).
  - El «deshacer» las deja byte a byte como estaban.
- **Ingredientes bloqueados en orden y con la misma clave que el resto del stock:** dos ventas a la
  vez se esperan una a otra y no se cruzan.

**Lo que este paso no cambia (queda escrito para no olvidarlo):**
- La entrega de encargos (INV-05) y la «Salida» manual con motivo «Venta» siguen bajando el propio
  producto.
- Una venta con receta no se puede devolver ni anular desde el historial antiguo: esas funciones solo
  aceptan ventas del propio producto y responden «venta no encontrada». Se anula desde el TPV.
  *(La prueba del paso 5 vio que esto no vale para una venta ya cobrada: ver su punto 1.)*
- Si un local pasa a stock por espacios después de vender con receta, anular esas ventas solo
  corrige el stock del local.
- El aviso de lo que faltó al vender es el paso 4. Hasta entonces, los faltantes se guardan pero no se
  enseñan.

**Prueba:** `tests/inventario/inv13b-recetas-venta-pglite-contract.mjs` (90 comprobaciones), en verde.
- Usa las funciones de venta reales, copiadas de las migraciones del repositorio, con el disparador de
  las líneas del pedido. Comprueba que su huella es la de QA y producción.
- Cubre:
  - barra, mesa, preparar, servir, anular y cancelar;
  - receta cambiada entre la venta y la anulación;
  - interruptor apagado después de vender;
  - local con stock por espacios;
  - desayuno con varios ingredientes (S07);
  - decimales;
  - resumen de consumo;
  - permisos de la tabla de faltantes y de las funciones nuevas;
  - el «deshacer».
- Antes de la migración falla en 58 comprobaciones, por lo que debe.
- Rompiendo la migración a propósito, detecta los 18 cambios probados. Entre ellos:
  - sacar primero del almacén;
  - no redondear;
  - devolver al plato;
  - no anular faltantes;
  - seguir reservando en mesa;
  - quitar la regla de decimales, el control de doble descuento, el interruptor, la comprobación
    previa o la del «deshacer».
- Las ventas simultáneas reales se miden en QA (paso 5). Aquí se prueban dos ventas seguidas del
  último pan: se cobran las dos y la segunda apunta el faltante.
- Tiempo en PGlite, solo orientativo: unos 2 ms por línea, con o sin receta. El de verdad se mide en
  QA.

**Cambios en otros archivos:**
- El «deshacer» del paso 1 (`R13`) se niega mientras esté el paso 3.
- Fichas traduce el nuevo rechazo de decimales. Prueba de la pantalla: 66 comprobaciones, en verde.
- `fuente.js?v=inv13v-20261224`; las cuatro pruebas que fijan la versión aceptan la nueva.

**Baterías (24/12/2026):**
- Normal: 447 de 448. Solo falla `tests/netlify-publish-boundary.mjs`, como siempre. El árbol queda
  limpio.
- PGlite: 60 de 60, con la prueba nueva.
- La migración está en la lista de la comprobación F7 junto a su prueba.

**Aplicación en QA (24/12/2026, autorizada por el propietario):**
- **Antes (solo lectura):**
  - no estaba aplicada y el paso 1 sí;
  - existen todas las tablas y funciones que usa;
  - las cuatro funciones de venta del TPV y la de guardar receta tenían la huella esperada;
  - no había recetas ni interruptores encendidos, ningún local con stock por espacios y ninguna
    operación de consumo interno;
  - se anotaron el dueño y los permisos de las cinco funciones para compararlos después;
  - QA usa Postgres 17.6.
- **Se aplicó a la primera**, con la versión `20261224154844`.
- **Después (solo lectura):**
  - el cuerpo de las diez funciones (cinco nuevas y cinco cambiadas) coincide con el archivo (md5 de
    `prosrc`);
  - las funciones de venta y la de guardar receta conservan dueño, `security definer`, `search_path`
    vacío y permisos: las de venta solo las ejecuta el dueño; guardar, authenticated (no anon);
  - las funciones nuevas solo las ejecuta el dueño: ni authenticated ni anon;
  - `inv13_faltantes` tiene RLS y una sola política de lectura para authenticated con acceso al
    local; authenticated solo puede leer y anon nada;
  - el disparador de las líneas del pedido sigue en su sitio;
  - no hay faltantes, recetas, interruptores encendidos ni operaciones nuevas;
  - dos llamadas de solo lectura: sin receta la función devuelve vacío, y el redondeo da 1 huevo
    para medio y 0,013 para 0,0125 con 3 decimales.
- **Avisos de seguridad de Supabase:** igual que antes. Siguen las mismas 331 funciones del aviso
  general («`SECURITY DEFINER` que authenticated puede ejecutar»); las de recetas son las tres del paso
  1. Ni la tabla de faltantes ni las funciones nuevas dan aviso.
- **No se ha tocado ningún dato** (ni de QA-A1 ni de QA-A2) ni producción. Con el interruptor apagado
  en todos los locales, vender sigue exactamente igual que antes.

**Siguiente:** el paso 4 (aviso de lo que faltó al vender) y después la prueba de los pasos 2, 3 y 4
en QA-A2 con la cuenta de pruebas (paso 5), que hay que reactivar con tu permiso.

### Paso 4: la venta con receta se ve, y el aviso de lo que faltó (24/12/2026; aplicado en QA)

**Lo que se encontró al empezar.** Con el paso 3, una venta con receta solo deja los movimientos de
los ingredientes; el plato no deja ninguno. La pantalla saca de los movimientos de venta el importe de:
- los tickets de la venta rápida;
- «Resultados» y el panel de inicio;
- el desglose de la caja por medio de pago.

Así que una venta con receta **se cobraba, pero no aparecía en ninguno de esos sitios**. Por eso el
paso 4 creció: antes del aviso había que hacer visible la venta.

**Qué hay en el servidor:** migración `20261227120000_inv13c_recetas_venta_importe.sql` y su
«deshacer» `R13c_deshacer_inv13c_recetas_venta_importe.sql`. El detalle está en el README de
`supabase/production-migrations/inventario-fase4/`.
- **La venta del plato:** el plato deja un movimiento de venta con los mismos datos que cualquier
  venta del TPV (línea, pedido, precio, IVA e importe) y la marca «con receta». **No mueve el stock
  del plato.** Va dentro de la misma operación de consumo, así que las devoluciones antiguas siguen
  sin poder tocarla.
- **Anular antes de preparar** devuelve los ingredientes, como en el paso 3, y deja la anulación del
  plato ligada a su venta, también sin stock.
- **Cancelar después de preparar** apunta como merma solo los ingredientes. Si apuntara también el
  plato, el informe de mermas lo contaría dos veces.
- Las ventas hechas con el paso 3 (sin venta del plato) se anulan y se merman igual que antes.
- No cambian las funciones de venta del TPV, la tabla de faltantes ni los permisos.

**Qué hay en la pantalla** (`fuente.js` y su espejo, y el motor de stock):
- **Motor de stock:** lee la venta del plato como una venta de una unidad (cuenta en tickets,
  «Resultados», panel y caja), pero sin restar stock del plato.
- **Historial de producto:**
  - cada ingrediente dice «Venta con receta · plato · faltaron X» si faltó algo;
  - la venta del plato dice «· con receta (bajan los ingredientes)» y no cambia su saldo;
  - la anulación dice «Anulación de la venta con receta (vuelven los ingredientes)».
- **Devoluciones:** una venta con receta no se puede devolver al stock, porque sus ingredientes ya se
  gastaron.
  - No sale en la lista de ventas a devolver.
  - Debajo, un aviso dice cuántas faltan y que el dinero se devuelve con «Reembolso económico».
  - Si llega por otro camino, se rechaza con el mismo motivo.
- **Resumen de almacén, aviso «Faltó al vender con receta»:**
  - recoge los faltantes pendientes de los últimos 7 días del local, agrupados por ingrediente;
  - cada fila dice cuánto faltó, en cuántas ventas, en qué platos y por qué;
  - un botón lleva a «Inventario ciego» para contarlo y corregir el stock;
  - si el interruptor está encendido y no faltó nada, lo dice en una línea;
  - si no se pudo leer, lo dice y ofrece «Reintentar»;
  - en modo local, o si la base aún no tiene la tabla de faltantes, no aparece.
- `fuente.js?v=inv13c-20261224` e `inventario-motor-stock-v1.js?v=inv13c-20261224`. Las cinco pruebas
  que fijan la versión aceptan la nueva.

**Pruebas (primero en rojo):**
- **Servidor**, `tests/inventario/inv13c-recetas-venta-importe-pglite-contract.mjs`: 55
  comprobaciones, en verde. Comparte con la prueba del paso 3 un andamio nuevo
  (`tests/helpers/inv13-venta-andamio.mjs`), y la del paso 3 sigue en verde. Prueba:
  - la venta del plato con sus datos y sin stock, también si el local no lleva el plato;
  - en mesa: la venta al empezar a preparar, sin repetirla al servir;
  - la anulación, una sola vez;
  - la merma sin el plato;
  - las ventas hechas con el paso 3;
  - el resumen de consumo sin el plato;
  - que las funciones no se puedan llamar desde la web;
  - la comprobación previa y el orden de los «deshacer».
- **Pantalla**, `tests/inventario/inv13c-recetas-venta-pantalla-runtime.mjs`: 93 comprobaciones, en
  verde. Usa el motor y las funciones reales de `fuente.js`. Prueba:
  - motor;
  - historial;
  - devolución y su aviso;
  - aviso de faltantes en sus cuatro estados;
  - que el espejo sea igual.
- **Rompiendo el código a propósito:**
  - servidor: detecta los 16 cambios probados;
  - pantalla: detecta 16 de 18. Los otros dos no cambian nada que se pueda ver: el aviso ya está
    oculto mientras carga, y la base no deja dos faltantes del mismo ingrediente en una venta.
- Las pruebas vecinas siguen en verde: Fichas, historial, resultados, caja, tope de movimientos,
  proveedores, aviso de guardado y la lista F7.

**Comprobación en Chromium (versión publicable construida en local, sin QA):**
- Se cortaron todas las llamadas a Supabase y a producción; no salió ninguna.
- En modo local, el Resumen de almacén sale como antes, sin aviso.
- Con faltantes simulados dentro de la página, el aviso sale bien:
  - 0,1 ud en 2 ventas por «No había bastante en el local»;
  - el ingrediente borrado del catálogo, con su nombre de reserva;
  - el botón lleva a «Inventario ciego».
- A 1440 y 1024 px sale como tabla; a 390 px, como tarjetas. Sin desplazamiento horizontal y sin
  errores en la página.
- Para simular la nube sin sesión hubo que tocar solo la copia construida, y después se dejó como
  estaba.

**Baterías (24/12/2026):**
- Normal, primera pasada: 447 de 449. Además de la de siempre falló
  `tests/rediseno/productos-visual-v1-v8-contract.mjs`. Fijaba el texto exacto de la llamada del historial
  a `motivoKardexV6`, que ahora lleva también el nombre de los productos. Se ajustó para aceptar las dos
  formas; sigue fallando si el historial deja de usar esa función (comprobado rompiéndolo a propósito).
- Normal, segunda pasada: 448 de 449. Solo falla `tests/netlify-publish-boundary.mjs`, como siempre.
  El árbol queda limpio.
- PGlite: 61 de 61, con la prueba nueva del servidor.
- La migración está en la lista de la comprobación F7 junto a su prueba.

**Observación aparte (ya pasaba antes, no se cambia aquí):** las ventas que registra el servidor no
llevan coste unitario. Por eso el «coste de ventas» de «Resultados» es 0 para todas las ventas del
servidor, con receta o sin ella. Conviene tratarlo en una entrega propia.

**Aplicación en QA (24/12/2026, autorizada por el propietario):**
- **Antes (solo lectura):**
  - el paso 4 no estaba aplicado; el último aplicado era el paso 3 (`20261224154844`);
  - la tabla de faltantes existe;
  - las tres funciones de receta tenían la huella del paso 3;
  - dueño `postgres`, `security definer`, `search_path` vacío, y solo las ejecuta el dueño;
  - no había recetas, interruptores encendidos, ventas con receta ni faltantes;
  - QA usa Postgres 17.6.
- **Se aplicó a la primera**, con la versión `20261224163632`.
- **Después (solo lectura):**
  - el cuerpo de las tres funciones coincide con el archivo (md5 de `prosrc`);
  - conservan dueño, `security definer`, `search_path` vacío y permisos: ni authenticated ni anon
    pueden llamarlas;
  - siguen a cero las recetas, los interruptores encendidos, las ventas con receta, los faltantes y las
    ventas y anulaciones del plato;
  - el disparador de las líneas del pedido (`abc_stock_pedido_linea_sync`) sigue en su sitio y activo.
- **Avisos de seguridad de Supabase:** igual que antes. Siguen las mismas 331 funciones del aviso
  general; las de recetas son las tres del paso 1. Las funciones del paso 4 no dan aviso.
- **No se ha tocado ningún dato** (ni de QA-A1 ni de QA-A2) ni producción. Con el interruptor apagado
  en todos los locales, vender sigue exactamente igual que antes.

**Siguiente:** el paso 5. Es la prueba de los pasos 2, 3 y 4 juntos en QA-A2 con la cuenta de pruebas,
que hay que reactivar con tu permiso. Incluye medir el tiempo de cobro y las ventas simultáneas.

### Paso 5: prueba de los pasos 2, 3 y 4 juntos en QA-A2 (24/12/2026)

QA-A2, como Propietario, con la web construida desde la rama (`fuente.js?v=inv13c-20261224`). No hubo
peticiones a producción ni errores de la página. La cuenta de pruebas se reactivó solo para la prueba,
con tu permiso.

**Preparación:**
- Ficha «Tostada con tomate (QA)», enlazada al producto, marcada «Se prepara al momento».
  - Ingredientes: queso al corte 0,05 kg y aceite 0,01 l.
  - El aceite tenía stock 0 a propósito, para ver el aviso de lo que falta.
  - Se guardó en el servidor en 0,3 s.
- Interruptor «Recetas al vender» encendido solo en QA-A2. Se enciende sin ventana de confirmación.
- Ruta de cocina para la tostada. Cualquier producto «que se prepara» la necesita para venderse, con
  receta o sin ella; sin ruta, el cobro rápido falla con «producto sin ruta de preparación».

**Lo que se vendió y lo que pasó** (todo en efectivo):

| Caso | Qué bajó | Correcto |
|---|---|---|
| Mesa: guardar y enviar | Nada | Sí |
| Mesa: iniciar preparación | Queso −0,05. La tostada queda como venta de 2,20 € sin tocar su stock. Se apunta que faltó 0,01 l de aceite | Sí |
| Mesa: cancelar la línea ya preparada | Merma de comanda del queso (no vuelve: se usó). Lo que faltó se queda apuntado | Sí |
| Barra: enviar y cobrar 2,20 € | Queso −0,05 al enviar. Preparar, servir y cerrar la cuenta no lo vuelven a bajar | Sí |
| Barra: pedido en borrador cancelado | Nada | Sí |
| 5 ventas rápidas de la tostada | Queso −0,05 cada una | Sí |
| 2 de esas 5 a la vez, desde dos navegadores | Se cobraron las dos. La segunda esperó 0,2 s a la primera. Queso −0,10 y dos faltantes | Sí |

- Al terminar:
  - el queso pasó de 5 a 4,65 kg en el piso: 7 platos × 0,05;
  - la tostada siguió con 150 unidades;
  - quedaron 7 faltantes de aceite.
- **Caja:** esperaba 67,16 €, que son 50 € de fondo más 6 tostadas cobradas (13,20 €) y 4 aguas
  (3,96 €). La mesa cancelada no entra. Se contó 67,16 € y se cerró la sesión con diferencia 0.
- **Pantallas:**
  - el Resumen de almacén enseña «Faltó al vender con receta» con el aceite, lo que faltó y en
    cuántas ventas;
  - Devoluciones avisa de que las ventas con receta no salen en su lista y manda al reembolso
    económico.

**Tiempo de la venta rápida en el servidor** (`abc_venta_rapida_efectivo`):

| | Muestras | Lo normal |
|---|---|---|
| Con receta (tostada) | 1,13 · 2,01 · 1,13 · 1,25 · 1,20 s | unos 1,2 s |
| Sin receta (agua) | 0,82 · 0,97 · 0,65 · 1,20 s | unos 0,9 s |

- La receta añade unos 0,3 s por venta. Los 2,0 s fueron la primera venta de una tanda.
- Después, el ticket (`abc_c07d_emitir_checkout`) tarda entre 0,3 y 0,56 s, con receta o sin ella.

**Lo que enseñó la prueba:**

1. **Una venta con receta ya cobrada no se puede anular** (de esta entrega; hay que arreglarlo antes de
   encender el interruptor en un local real).
   - En el «Historial de ventas» del TPV, «Anular venta» falla con «No se pudo confirmar la anulación con
     el servidor».
   - El servidor responde «venta no encontrada». La función de anular (`revertir_venta_stock_carrito`)
     busca una venta del propio producto, y la de receta es un consumo de ingredientes.
   - El paso 3 decía «se anula desde el TPV». Una venta rápida o una cuenta ya cobrada no tienen línea
     que cancelar, así que hoy no hay forma de anularlas. Solo queda el reembolso económico, y los
     ingredientes no vuelven.
2. **La ventana «Anular esta venta» sale detrás del historial** (ya pasaba antes; afecta a todas las
   ventas).
   - Desde la pantalla «Historial de ventas» del TPV, la ventana de confirmación no se ve y no se puede
     pulsar «Sí, anular la venta». Solo aparece al volver al TPV.
   - Viene del cambio del 18/11/2026 que separó el historial de la pantalla de cobro (`ba449c3e`). Está
     también en producción.
3. **«Historial de producto» no entiende las ventas con receta** (de esta entrega; es de pantalla).
   - Enseña cada venta del plato como «−1,00 CONFIRMACION_VENTA», aunque su stock no se mueve.
   - Los ingredientes salen con el código «RECETA_AL_VENDER».
   - Las etiquetas claras del paso 4 solo están en el Kardex de Productos.
   - El bloque «Movimiento reciente de almacén» del Resumen hace lo mismo, y suma esas ventas a
     «Salidas totales».
4. **Una línea cancelada después de prepararla sigue contando como venta** (ya pasaba antes; afecta a
   todos los productos).
   - En el historial de ventas del TPV queda como «ACTIVA» y suma en «Total vigente» y en «Ventas
     registradas» de Inicio, aunque no se cobró.
   - Pasa igual con un agua de QA-A2 del 12/12 (V-20261212-FA769B).
   - La caja sí está bien. Por la misma razón, el aviso de Devoluciones cuenta esa tostada entre las
     ventas con receta.
5. **Guardar una ficha enlazada cambia el precio y el coste del producto** (ya pasaba antes).
   - La ficha avisa antes de guardar, pero, si no se rellena el precio de carta, se queda el precio
     calculado.
   - En la prueba la tostada pasó de 2,20 € a 0,20 €. Se corrigió en la ficha.
6. **Detalles menores:**
   - Para dar ruta de cocina a un producto hay que tener antes una cuenta abierta en ese navegador. Si
     no, la pantalla avisa y no guarda. Tampoco hay forma de quitar una ruta.
   - El importe de la venta del plato se guarda como texto («2.20000000») en barra y venta rápida, y
     como número en mesa. La pantalla lee bien los dos.

**Cómo queda QA:**
- Interruptor apagado en QA-A2. Ficha borrada (la lista de fichas tiene la misma huella que al empezar,
  `8db544da…`). No hay recetas guardadas.
- La tostada vuelve a 2,20 € y coste 0. El coste lo había puesto la ficha (0,04 €) y se devolvió a mano
  en la lista de productos.
  - La huella de esa lista no coincide con la de partida (`399dd049…`). La foto de partida guardó solo
    la huella, así que no se puede saber qué más cambió. El precio del catálogo del TPV sí es el de
    antes (2,00 € sin IVA, 2,20 € con IVA).
- Quedan en QA-A2, como en otras pruebas:
  - las ventas y movimientos de la prueba;
  - los 7 faltantes de aceite, que se ven en el Resumen durante 7 días;
  - la ruta de cocina de la tostada.
- La sesión de caja de la prueba está cerrada con diferencia 0.
- Cuentas:
  - las dos de barra están cerradas;
  - la de mesa queda abierta, sin nada por cobrar. «Cerrar cuentas sin actividad» solo la cierra cuando
    lleva una hora sin pedidos. Para entonces la caja ya estaba cerrada, y sin caja abierta el TPV no
    enseña ese botón. No se abrió otra caja solo para esto: se puede cerrar la próxima vez que se abra.
- La cuenta de pruebas queda desactivada (24/12/2026, con tu visto bueno, tras dos intentos que no
  llegaron a ejecutarse a tiempo). Comprobado después:
  - bloqueada, con una contraseña nueva al azar que nadie conoce;
  - perfil y membresía inactivos;
  - sin sesiones ni accesos abiertos.
  La contraseña de la prueba ya no se guarda en ningún sitio.
- QA-A1 sin cambios: la misma huella de stock, 1.588 movimientos y 157 líneas de pedido.
- Producción no se ha tocado.

**Siguiente:** arreglar los puntos 1, 2 y 3 (paso 5b, con pruebas primero) y repetir la prueba en
QA-A2. Después, el paquete para producción con el interruptor apagado. Los puntos 4 y 5 son anteriores y
afectan a todo; conviene tratarlos aparte.

### Paso 5b: arreglos tras la prueba del paso 5 (24/12/2026; publicado el mismo día)

Solo pantalla, sin migración. `fuente.js` pasa a la versión `inv13p5-20261224`; el motor de stock no
cambia.

**Punto 2 de la prueba: la ventana «Anular esta venta» salía detrás del historial.**
- La pantalla «Historial de ventas» del TPV es una capa fija por encima de todo. La ventana de anular se
  pintaba fuera de ella y quedaba debajo.
- Ahora se pinta dentro de esa pantalla cuando está abierta, igual que el ticket. Con el historial
  cerrado se pinta en el TPV, como antes.
- Comprobado en un Chromium real, en modo local y con Supabase cortado:
  - antes: el botón «Sí, anular la venta» quedaba tapado por el historial;
  - después: se ve, se pulsa, la venta queda anulada y el historial sigue abierto.

**Punto 3: «Historial de producto» y «Movimiento reciente de almacén» no entendían la venta con receta.**
- Las dos usan ahora las etiquetas del Kardex de Productos. El bloque está en el Panel y en el Resumen
  de almacén.
- La venta del plato y su anulación salen con «±0», porque su stock no se mueve:
  - «Venta confirmada · con receta (bajan los ingredientes)»;
  - «Anulación de la venta con receta (vuelven los ingredientes)».
- Cada ingrediente dice de qué plato es y, si faltó, cuánto. Por ejemplo, «Venta con receta · Tostada ·
  faltaron 0,01».
- «Entradas totales» y «Salidas totales» del Panel ya no cuentan la venta del plato ni su anulación. Sí
  cuentan lo que bajan los ingredientes.
- Lo demás se sigue viendo igual, ahora con texto claro en lugar del código:
  - ventas normales, anulaciones, saldo inicial y movimientos antiguos del modo local;
  - por ejemplo, «Venta confirmada» en lugar de «CONFIRMACION_VENTA».
- Un movimiento que no cambia el stock sale con «±» y en gris. Hasta ahora salía como «+0,00» en verde.
  Le pasa, por ejemplo, a la merma de un ingrediente que ya se gastó al vender.

**Pruebas:**
- Nueva, `tests/inventario/inv13-paso5b-pantallas-runtime.mjs`, con 50 comprobaciones.
  - Usa el motor de stock real y las funciones reales de `fuente.js` y de su espejo.
  - Primero falló por lo que tenía que fallar: no existían ni la ventana dentro del historial ni las
    funciones nuevas.
- Se actualizaron las pruebas que piden una versión concreta de `fuente.js`.
- La batería completa pasa 449 de 450. Solo falla `tests/netlify-publish-boundary.mjs`, que falla
  siempre. El árbol queda limpio.
- Comprobado también en Chromium, con una venta con receta guardada en el equipo:
  - el Resumen de almacén y el Panel enseñan «Venta confirmada · con receta (bajan los ingredientes)
    ±0» y la línea del ingrediente con «faltaron 0,01»;
  - el Historial de producto del plato enseña «±0,00» con la misma etiqueta;
  - en ninguna sale ya «−1» ni el código interno;
  - no hubo peticiones a Supabase ni errores de la página.

**Punto 1: anular una venta ya cobrada. Era más amplio de lo que parecía (decidido y hecho en el paso 5c).**
- Al mirarlo a fondo: el «Anular venta» del historial no funciona con ninguna venta que tenga ticket,
  lleve receta o no.
  - Desde el 30/10/2026 (`7a48a6df`), el historial agrupa cada venta por su ticket fiscal. Al anular
    envía al servidor el número del ticket, no el de la operación de stock, y el servidor responde «venta
    no encontrada».
  - Lo comprobé con el motor de stock real: una venta con ticket llega con el número del ticket.
  - En QA, la única anulación que funcionó desde el historial (21/11/2026) era de una venta sin ticket.
    En producción no hay ninguna.
- Aunque se arreglara ese número, anular solo en el stock no basta en una venta cobrada con ticket:
  - el dinero no vuelve a la caja;
  - el ticket fiscal sigue emitido.
- Para eso ya están «Reembolso económico» (dinero y ticket) y «Devolución de cliente» (producto al stock).
- Con receta, además, los ingredientes ya se gastaron. Solo deberían volver si el plato no llegó a
  hacerse.
- Mi recomendación:
  - En las ventas con ticket, cambiar «Anular venta» por una explicación y los dos botones correctos:
    «Reembolso económico» y «Devolución de cliente».
  - «Anular» quedaría solo para las ventas sin ticket (modo local), donde sí funciona.
  - Para un plato con receta cobrado por error y no preparado, ajustar el stock de los ingredientes a
    mano. Si se usa mucho, más adelante se puede añadir la opción de devolverlos al hacer el reembolso.
- Decidiste «lo más recomendado»: está hecho en el paso 5c, justo debajo.

### Paso 5c: una venta con ticket se corrige con reembolso o devolución (24/12/2026; publicado el mismo día)

Solo pantalla, sin migración. `fuente.js` pasa a la versión `inv13p6-20261224`.

**Qué cambia en el detalle de una venta del historial del TPV:**
- Una venta «con ticket» es la cobrada en una cuenta del TPV o con ticket fiscal. Ya no ofrece «Anular
  venta». En su lugar sale un aviso:
  - «Esta venta se cobró con ticket»;
  - «No se anula desde aquí: la caja y el ticket fiscal quedarían sin corregir.»;
  - qué usar para el dinero («Reembolso económico») y para el producto («Devolución de cliente»);
  - los dos botones, que llevan a Devoluciones, cada uno a su apartado.
- «Reembolso económico» llega con el pago de esa venta ya elegido. Si se pagó en dos partes (pago mixto),
  lo elige la persona.
- Si todos los productos de la venta son platos con receta, no sale «Devolución de cliente», porque no
  vuelven al stock. Se explica: «Los platos con receta no vuelven al stock: sus ingredientes ya se
  gastaron. Si un plato no llegó a hacerse, ajusta a mano el stock de sus ingredientes.»
- Quien no tiene acceso a Devoluciones no ve botones. El aviso le dice que se lo pida al Encargado o al
  Propietario.
- Las ventas sin ticket (modo local) siguen con «Anular venta», como antes.
- Al ir a Devoluciones se pasa por el cambio de pantalla de siempre: comprueba el permiso y avisa si hay
  un formulario sin guardar.

**Pruebas:**
- Nueva, `tests/inventario/inv13-paso5c-venta-con-ticket-runtime.mjs`, con 41 comprobaciones:
  - qué venta tiene ticket y qué pago se deja elegido, con las funciones reales;
  - el aviso real montado con React en un navegador simulado: textos, botones y adónde lleva cada uno,
    también con recetas y sin acceso;
  - la pantalla real de Devoluciones abierta en «Reembolso económico» con el pago ya elegido, contra un
    servidor falso;
  - que el historial, Devoluciones y la aplicación están conectados.
- Primero falló por lo que tenía que fallar (no existía nada de esto).
- Estropeando el código a propósito, la prueba lo detecta en los tres casos probados:
  - sin elegir el pago;
  - ofreciendo «Devolución de cliente» con recetas;
  - volviendo a enseñar «Anular venta».
- Dos contratos antiguos fijaban el texto exacto de Devoluciones y del reembolso; se actualizaron sin
  perder lo que protegían (el rol sigue al final de las propiedades).
- La batería completa pasa 450 de 451. Solo falla `tests/netlify-publish-boundary.mjs`, que falla
  siempre. El árbol queda limpio.
- Comprobado en Chromium, en modo local y con Supabase cortado, a 1440 y a 390 px de ancho:
  - una venta sin ticket sigue con «Anular venta»;
  - una venta con cuenta y cobro enseña el aviso con los dos botones, sin «Anular venta»;
  - «Reembolso económico» se puede pulsar y abre Devoluciones en ese apartado. En modo local avisa de
    que necesita conexión, como siempre;
  - no hubo peticiones a Supabase ni errores de la página.
- En el detalle de la venta solo destaca «Ver ticket / reimprimir»; los dos botones del aviso son
  secundarios.

**Siguiente:** repetir en QA-A2 la prueba de los pasos 5b y 5c con una venta real con ticket. Hace falta
reactivar la cuenta de pruebas. Después, el paquete para producción con el interruptor de recetas
apagado.

### Paso 5d: prueba en QA-A2 de los pasos 5b y 5c, y arreglo del historial con traspasos (24/12/2026; publicado el mismo día)

QA-A2, como Propietario, con la web construida desde la rama. La cuenta de pruebas se reactivó con tu
permiso, con una contraseña nueva al azar que solo estuvo en el equipo de trabajo durante la prueba. No
hubo peticiones a producción ni errores de la página.

**Lo que salió al empezar: en QA-A2 el aviso no aparecía.**
- En el historial del TPV, todas las ventas salían con «—» como forma de pago y seguían ofreciendo
  «Anular venta», también las cobradas con ticket.
- Causa: el traspaso entre espacios del servidor (`trasladar_stock_espacio`, de la entrega de espacios
  del 21/12/2026) guarda en su movimiento `linea_id = '0'`, que es su número de línea, no una línea de
  pedido.
  - Al cargar, la pantalla juntaba ese «0» con las líneas de pedido de las ventas y las pedía todas a la
    vez.
  - El servidor rechaza la consulta entera porque «0» no es un identificador válido. Sin esas líneas,
    ninguna venta encontraba su cuenta, su cobro ni su ticket.
  - En QA-A2 había dos traspasos así, del 21/12.
- Producción, solo leída: la función de traspaso ya está, pero todavía no hay ningún movimiento así (0).
  El primer traspaso que hiciera un local real le dejaría el historial igual. Este arreglo lo evita.

**Arreglo** (`inventario-motor-stock-v1.js`, solo pantalla, sin migración):
- Al servidor solo se le piden identificadores de línea válidos.
- `index.html` pide la versión nueva del motor, `inv13p7-20261224`.

**Pruebas:**
- Nueva, `tests/inventario/inv13-paso5d-historial-con-traspaso-runtime.mjs`. Ejecuta la sincronización
  real del motor contra un servidor falso que, como el de verdad, rechaza la consulta si lleva un
  identificador no válido.
  - Primero falló, igual que en QA-A2: venta sin cuenta, sin cobro, sin ticket y sin forma de pago.
  - Con el arreglo pasan sus 11 comprobaciones.
- La prueba antigua del historial tras cobrar (`h52`) usaba «ln1» como línea de pedido. Ahora usa un
  identificador válido, como en la base real. Comprueba lo mismo.
- La batería completa pasa 451 de 452. Solo falla `tests/netlify-publish-boundary.mjs`, que falla
  siempre.

**Prueba en QA-A2 con el arreglo:**
- El historial vuelve a enseñar «Efectivo» en las ventas.
- Venta rápida de un agua (0,99 €) con ticket: sale el aviso «Esta venta se cobró con ticket», con
  «Reembolso económico» y «Devolución de cliente», y sin «Anular venta».
- Una tostada con receta de la prueba anterior: sale el aviso con la explicación de las recetas y solo
  «Reembolso económico».
- «Reembolso económico» abre Devoluciones en ese apartado con el pago del agua ya elegido. Se reembolsó
  el importe entero (0,99 €) en efectivo y el servidor lo confirmó con un solo movimiento negativo de
  caja.
- Después, el historial marca el agua como «Reembolsada 0,99 €», con neto 0,00 € y sin aviso ni
  «Anular».
- El Resumen de almacén y el Historial de producto de la tostada y del queso enseñan las ventas con
  receta con sus etiquetas, sin códigos internos.
  - La tostada sale con «±0,00 Venta confirmada · con receta (bajan los ingredientes)».
  - El queso sale con «−0,05 Venta con receta · Tostada con tomate (QA)».
- En la ventana de «Anular» de una venta sin ticket no se pudo mirar: con el servidor, todas las ventas
  llevan ticket. Esa parte se comprobó en el paso 5b, en modo local.

**Cómo queda QA:**
- La caja de la prueba se cerró definitivamente:
  - esperado 50,00 € (fondo 50,00 € + venta 0,99 € − reembolso 0,99 €);
  - contado 50,00 €, diferencia 0.
- Quedan en QA-A2 la venta del agua y su reembolso confirmado, como en otras pruebas.
- Siguen abiertas 3 cuentas. «Cerrar cuentas sin actividad» no cerró ninguna:
  - dos son antiguas y tienen 73,15 € pendientes;
  - la tercera es la mesa de la prueba del paso 5, que se podrá cerrar cuando acabe el día operativo.
- La cuenta de pruebas queda desactivada (24/12/2026, con tu visto bueno, al tercer intento: en los dos
  primeros no llegó a tiempo la confirmación del servidor). Comprobado después:
  - bloqueada, con una contraseña nueva al azar que nadie conoce;
  - perfil y membresía inactivos;
  - sin sesiones ni accesos abiertos.
  La contraseña y la sesión de la prueba ya no se guardan en ningún sitio.
- Comprobado al terminar, contra la foto de partida:
  - QA-A1 sin cambios: la misma huella de stock, 1.588 movimientos y 157 líneas de pedido;
  - fichas y lista de productos con la misma huella que al empezar;
  - QA-A2 solo tiene lo de la prueba: un movimiento y una línea de pedido más (la venta del agua) y
    ninguna caja abierta.
- Producción: solo lecturas (recuentos), sin cambios.

### Paquete para producción (24/12/2026; migraciones aplicadas y programa publicado)

Detalle, orden y huellas en `supabase/production-migrations/inventario-fase4/README.md`, sección
«Entrega 4 · Paquete para producción». Aplicarlo necesita tu autorización.

**Qué lleva:**
- Las tres migraciones de la entrega (pasos 1, 3 y 4), idénticas a las aplicadas en QA.
- El programa con las pantallas de los pasos 2 a 5d (`fuente.js` `inv13p8-20261224`, motor
  `inv13p7-20261224`).
- **El interruptor de recetas queda apagado en todos los locales.** Hasta que el Propietario lo encienda
  en Fichas, vender funciona exactamente como hoy.

**Comprobación previa en producción (solo lectura):**
- la entrega 4 no está aplicada y están todas las piezas que necesita;
- las cuatro funciones de venta son exactamente las que espera el paso 3;
- no hay locales con stock por espacios: 9 operaciones, 9 movimientos y 8 líneas de stock;
- tampoco está nada de la entrega 3.

**Ensayo en una copia local de producción.** El esquema se sacó de producción solo leyendo y se montó en
un PostgreSQL 17 del equipo de trabajo, con datos ficticios.
- Es idéntico en tablas, columnas, políticas, disparadores y permisos.
- Las cuatro funciones de venta son idénticas byte a byte.
- Resultados:
  - las tres migraciones entran sin error;
  - con el interruptor apagado, vender, repetir, anular y repetir dejan el stock, las líneas, los
    movimientos y las operaciones **idénticos** a antes del paquete;
  - con el interruptor encendido (solo en la copia), vender dos platos baja los ingredientes y no el
    plato. Repetir no descuenta dos veces y anular lo devuelve todo;
  - instalar, deshacer y reinstalar deja la estructura y los datos idénticos en cada vuelta, también
    deshaciendo paso a paso;
  - repetir una migración, aplicarla fuera de orden o deshacer cuando no toca se rechaza sin cambiar nada.
    En total, 34 de 34 comprobaciones bien.

**Comprobaciones nuevas** (solo lectura): `PREFLIGHT_E4_recetas_solo_lectura.sql` y
`POSTFLIGHT_E4_recetas_solo_lectura.sql`.
- Previa: todo `true` en producción y en la copia sin el paquete; con el paquete puesto avisa.
- Posterior: 31 de 31 en la copia con el paquete. Comprueba las huellas y los permisos de las 12
  funciones, las tres tablas con solo lectura, el interruptor apagado y que no hay recetas, faltantes
  ni ventas con receta.
- En QA da 29 de 31: los dos «no» son los faltantes y las ventas de la prueba del paso 5, como debe ser.
- Nueva prueba sin base de datos, `tests/inventario/inv13-paquete-produccion-contract.mjs`. Ata el
  paquete a las migraciones: si cambia una línea de una migración o de un «deshacer», o la versión del
  programa, falla. Se comprobó cambiando una huella y una migración a propósito.
- La batería completa pasa 452 de 453. Solo falla `tests/netlify-publish-boundary.mjs`, que falla siempre.

**Hallazgo al preparar el paquete, arreglado (solo pantalla):**
- El programa lleva las pantallas de la entrega 3, cuyas migraciones no están en producción.
- Se cruzaron todas las funciones y tablas que llama el programa con las de producción. Solo faltan:
  - las de recetas, que llegan con este paquete;
  - cuatro de la entrega 3.
- Tres de esas cuatro ya se portaban bien sin servidor:
  - la lectura del catálogo y su comprobación doble vuelven a la lista de siempre y no enseñan nada;
  - «Eliminar proveedor» decide con lo que ve la pantalla.
- «Fusionar con otro…» habría dicho «vuelve a intentarlo», que es falso.
  - Ahora dice «Fusionar productos todavía no está disponible. No ha cambiado nada.» y deja de
    ofrecerse en esa sesión.
  - Lo cubren ocho comprobaciones nuevas en `tests/inventario/inv35-fusionar-ui-runtime.mjs`, que
    primero fallaron.
  - `index.html` pide `fuente.js?v=inv13p8-20261224`.

**Orden en producción, con tu autorización:**
1. la previa;
2. las tres migraciones;
3. la posterior;
4. publicar el programa (rama → `main` → `release`).

Primero la base: el programa de hoy vende igual con ella. Al revés, el programa nuevo daría error al
guardar una receta en Fichas.

Las migraciones de la entrega 3 no van en este paquete: necesitan el suyo y tu autorización.

### Aplicación en producción (24/12/2026)

Con tu autorización. Las tres migraciones de recetas, en orden, comprobando cada una antes de la siguiente.
Detalle en el README del paquete, sección «Aplicación en producción».
- Comprobación previa, justo antes: todo bien (9 operaciones, 9 movimientos, 8 líneas de stock).
- Las tres entraron a la primera:
  - `inv13_recetas_servidor`, versión `20261224210153`;
  - `inv13b_recetas_venta`, versión `20261224210354`;
  - `inv13c_recetas_venta_importe`, versión `20261224210505`.
- Comprobación posterior: **31 de 31**. Funciones y permisos iguales que en QA, interruptor apagado en todos
  los locales, sin recetas, faltantes ni ventas con receta, y los mismos recuentos que antes.
- Avisos de seguridad de Supabase: nada nuevo que preocupe. Las 3 funciones públicas de recetas salen en el
  aviso habitual de que se pueden llamar con sesión iniciada, como otras 314. Es a propósito.
- El programa se publicó después, con tu autorización aparte (ver «Publicación del programa»).

### Publicación del programa (24/12/2026)

Con tu autorización. **El interruptor de recetas sigue apagado en todos los locales**: hasta que el
Propietario lo encienda en Fichas, se vende exactamente como antes.

- PR 298 (rama → `main`): todas las comprobaciones en verde.
- PR 299 (`main` → `release`). Al ir a `release` corren 39 comprobaciones, y fallaron dos cosas, las dos
  de las pruebas y ninguna del programa:
  1. **`node-y-postgres`.** La prueba nueva `tests/inventario/inv13-paquete-produccion-contract.mjs`, del
     entorno node, tomaba `definicion()` del andamio PGlite de recetas. Ese andamio carga PGlite al
     importarse, y en la copia limpia de GitHub PGlite no está instalado cuando corre la batería sin base
     de datos. En el equipo de trabajo sí estaba, y por eso pasaba allí.
     - Reproducido en una copia limpia antes del arreglo.
     - Arreglo en la PR 300: `definicion()` pasa a `tests/helpers/sql-definicion.mjs`, sin dependencias;
       el andamio la reexporta.
     - Manifiesto: 568 archivos y 14 utilidades.
     - Batería sin base de datos en una copia limpia: 453 de 453. PGlite de recetas: 90/90 y 55/55.
  2. **`gate-final`.** Con todos los trabajos en verde (548 de 548), el paso de conteo exigía exactamente
     1 utilidad PGlite, escrito a mano. Desde la entrega 4 hay 2, y el manifiesto ya lo declaraba.
     `gate-final` solo corre en los PR hacia `release`, así que no saltó antes.
     - Reproducido sacando ese paso del flujo y ejecutándolo con los resultados reales.
     - Arreglo en la PR 301: la cifra sale de `expected_environment_counts.pglite.utility`, como las demás.
       Sigue siendo estricta: con 1 o con 3 falla.
- Con los dos arreglos, las 40 comprobaciones de la PR 299 en verde y fusionada.
- **La web de producción sirve `fuente.js?v=inv13p8-20261224` e
  `inventario-motor-stock-v1.js?v=inv13p7-20261224`.** Los dos archivos son idénticos a los de la
  construcción local. `index.html` solo se diferencia en el script que Netlify añade por su cuenta.
- Las migraciones de la entrega 3 viajan como archivos, pero siguen sin aplicar en producción. Las
  pantallas se portan bien sin ellas; necesitan su propio paquete y tu autorización. (Se aplicaron el
  25/12/2026: ver «Aplicación en producción (25/12/2026)» en la entrega 3.)
- `main` queda un commit por detrás de `release`: la fusión de la PR 299. Se iguala con la próxima PR de
  la rama a `main`.

## Entrega 5 — Lotes con saldo y retirada (INV-14)

Empezada el 25/12/2026. Plan en `19_PLAN_FASE_4.md`, «Entrega 5».

### Punto de partida (25/12/2026, solo lectura)

- El albarán guarda en cada línea el lote y la caducidad. El servidor no sabe nada de lotes: ninguna
  función los menciona y la entrada de stock (`registrar_entrada_stock`) suma las líneas por producto.
- Lo que hoy queda de cada lote lo calcula el programa en el equipo: resta las mermas apuntadas a ese
  lote y, si el stock es menor que la suma de los lotes, quita la diferencia al que caduca antes. Es una
  estimación: las ventas no dicen de qué lote salen y no hay forma de retirar un lote.
- Orden real al confirmar un albarán: primero se apunta la entrada de stock en el servidor
  (operación `pm10-recepcion-albaran:<albarán>`, o `…:r<n>` si se volvió a confirmar tras anularlo) y
  después llega el albarán a `albaranes_empresa`.
- Datos: QA tiene 3 líneas de albarán con lote o caducidad; producción, 1. Las 7 mermas por lote de QA
  llevan `datos.loteId` con la clave que usa hoy el programa (`<albarán>-<línea>-<código o descripción>`).

### Diseño

- **Lotes en el servidor.** Tabla `inv14_lotes`: un lote por línea de albarán confirmado que tenga lote
  o caducidad, con producto, proveedor, número y fecha del albarán, cantidad recibida, saldo, «estimado»
  y «bloqueado» (motivo, quién y cuándo). Se crea cuando el albarán llega confirmado y su entrada de
  stock existe y no está anulada. Si al crearlo ya no hay tanto stock, el saldo no pasa del stock.
- **Cada salida resta del lote que caduca antes.** Un disparador en `movimientos_stock` reparte cada
  salida (venta, producción, merma, traspaso, recuento a la baja, consumo interno, devolución al
  proveedor, fusión) entre los lotes del producto: primero el que caduca antes, los que no tienen fecha
  al final. Una merma que dice de qué lote es resta de ese lote primero. Los lotes bloqueados se saltan;
  si solo queda el bloqueado, se resta igual y queda marcado («se usó estando bloqueado»), porque el
  stock ya salió. Cada reparto queda apuntado en `inv14_lote_consumos`.
- **Anular devuelve al mismo lote.** Si se anula una venta (o cualquier salida), lo restado vuelve a los
  lotes de los que salió. Si se anula la entrada del albarán, sus lotes quedan anulados con saldo 0.
- **Nunca para una venta.** Si el reparto falla, la venta sigue y el fallo queda apuntado para revisarlo.
- **Buscar un lote.** `inv14_buscar_lote` devuelve, para un código de lote o número de albarán:
  producto, proveedor, fecha, recibido, lo que queda y en qué se usó (ventas, producciones, mermas,
  traspasos…), con fecha y cantidad de cada movimiento.
- **Bloquear un lote.** `inv14_bloquear_lote` (Propietario o Encargado del local, motivo obligatorio).
  En caja, al añadir un producto con un lote bloqueado que aún tiene saldo, sale un aviso; la venta no
  se bloquea, porque la caja no sabe qué unidad física se vende.
- **Lotes ya recibidos.** La migración crea los lotes de los albaranes confirmados con la misma cuenta
  que hace hoy el programa y los marca «estimado».
- **Lo que no cubre.** Las entradas que no son de albarán (devolución de cliente, recuento al alza,
  traspaso recibido, producción) no crean lote: el stock sin lote existe y los lotes nunca suman más que
  el stock. El traspaso entre locales apunta el lote de salida, pero el local de destino no recibe lote.

### Servidor (hecho, sin aplicar en QA ni en producción)

- Migración `supabase/migrations/20261229100000_inv14_lotes.sql` y su deshacer
  `supabase/production-migrations/inventario-fase4/R14_deshacer_inv14_lotes.sql` (se niega si hay algún
  lote bloqueado).
- Prueba `tests/inventario/inv14-lotes-pglite-contract.mjs`, con las funciones de venta reales: lotes de
  antes estimados, creación al confirmar, el que caduca antes primero, anular devuelve al lote, merma por
  lote, bloqueo y permisos, sin fecha al final, producción, traspaso, devolución, anulación de la entrada
  y nueva confirmación, búsqueda en menos de 1 s, reparto fallido que no para la venta y se corrige solo,
  los lotes nunca suman más que el stock, deshacer y volver a aplicar. Cinco averías hechas a propósito
  las detecta.

### Pantalla (hecho)

- **Sin servidor de lotes, todo sigue igual.** El programa pide los lotes del local abierto
  (`inv14_lotes_local`). Mientras la migración no esté aplicada (o sin conexión) no aparece nada nuevo y
  las caducidades siguen con la cuenta de siempre.
- **Caducidades.** En el local abierto, «Caducidades próximas» usa lo que queda de verdad en cada lote y
  marca «· bloqueado». Los demás locales siguen con la cuenta del equipo.
- **Buscar un lote.** Botón en Mermas y en «Caducidades próximas» (diseño clásico del inicio). Se escribe
  el código del lote o el número del albarán y cada lote sale con producto, proveedor, albarán y día de
  entrada, caducidad, recibido, lo que queda, «En qué se usó» (ventas, mermas, traspasos…) y la lista de
  movimientos con fecha y hora; lo devuelto por una anulación se ve como «Devuelto al lote». Los lotes de
  antes dicen «Cantidad estimada» y que lo anterior no aparece.
- **Bloquear.** Propietario o Encargado: «Bloquear lote» pide el motivo (sin motivo no deja y vuelve al
  campo), «Desbloquear» no lo pide. Un lote bloqueado con saldo ofrece «Apuntar lo que queda como merma»
  con confirmación; la merma va contra ese lote.
- **Caja.** Al añadir un producto con un lote bloqueado sale un aviso ámbar con el lote y el motivo, que
  se cierra con «Entendido». La venta no se para.
- Prueba `tests/inventario/inv14-lotes-ui-runtime.mjs` (59 comprobaciones): piezas iguales en `fuente.js`
  y en la copia legible, reglas, y el buscador real montado contra un servidor falso. Al romper a
  propósito el motivo obligatorio, el filtro de caducidades, la búsqueda vacía o el aviso de caja, falla.
- `index.html` pide `fuente.js?v=inv14l1-20261225`.
- Chromium (modo local con un servidor de lotes simulado): sin servidor no aparece el botón; con
  servidor aparece en Mermas, el simulacro de retirada (abrir, buscar «L-24», ver dos lotes con
  procedencia y destinos) tarda unos 250 ms con 120 ms de red simulada, sin desbordar a 1440, 820 y
  390 px y sin errores. Bloquear no se pudo mirar allí porque el modo local no tiene cargo; lo cubre la
  prueba anterior.
- Batería completa: 544 de 544 en verde.

### Aplicada en QA y probada en QA-A2 (25/12/2026)

Con el visto bueno del propietario.

**Comprobación previa.** QA estaba igual que en la foto de referencia de la fase 5 (productos, stock de QA-A1 y
QA-A2, movimientos, registros, albaranes, pagos de QA-A1 y datos de la empresa). Existían las tablas y las
funciones que pide la migración, y no había nada de INV-14.

**Aplicación.** `20261229100000_inv14_lotes.sql`, sin cambios respecto al repositorio. Comprobación posterior:
- ninguno de los valores de la foto cambió;
- 2 disparadores creados, 0 errores en `private.inv14_errores`;
- las tres funciones de pantalla solo las puede ejecutar un usuario con sesión (no `anon`) y nadie lee la
  tabla directamente;
- la carga inicial creó 2 lotes «estimados» de un albarán antiguo de QA-A1 que tenía lote y caducidad
  (6 + 6 recibidos; quedan 0 y 3, porque el stock de ese producto es 3). Solo están en la tabla nueva: el stock
  y los movimientos de QA-A1 no cambiaron.

**Prueba en QA-A2** (cuenta de pruebas reactivada para la prueba y desactivada al terminar; programa de esta
rama, `fuente.js?v=inv14l1-20261225`):

| Paso | Resultado |
|---|---|
| Albarán `QA14-L1`: 6 croissants, lote `QA14-L1`, caduca 29/12/2026 | Entrada sin aviso rojo. El servidor creó el lote solo: 6 recibidos, 6 en saldo, no estimado, con proveedor y número de albarán |
| Mermas → «Buscar un lote» → `QA14-L1` | 1 tarjeta en 0,4 s con producto, proveedor, albarán, fecha de entrada, caducidad, recibido y lo que queda |
| «Bloquear lote» sin motivo | Mensaje «Escribe el motivo del bloqueo.», campo marcado como erróneo y el foco en él |
| Bloquear con motivo | Marca «Bloqueado», motivo con fecha y hora, y el aviso «En caja saldrá un aviso al vender…» |
| «Apuntar lo que queda como merma» → «Confirmar merma» | Merma de 6 apuntada (`inv28_registrar_merma`). La tarjeta pasa a «Queda 0», «Mermas y salidas 6» y el movimiento «−6 · estando bloqueado» |
| «Desbloquear» | Desaparece la marca; el historial se conserva |
| Caja (segundo albarán `QA14-L2`, 2 croissants, bloqueado) | Al añadir el croissant sale el aviso ámbar «tiene un lote bloqueado (QA14-L2: …)»; «Entendido» lo cierra. No se cobró: se vació el carrito |
| Fin: merma de las 2 unidades de `QA14-L2` y desbloquear | Los dos lotes quedan con 0, sin bloquear |
| Buscar «QA14» a 1440, 820 y 390 px | 2 tarjetas en 0,33–0,36 s; sin desbordes, ninguna letra por debajo de 12 px, botones de 44 px o más |

El aviso de caja solo sale si el lote bloqueado **todavía tiene unidades**. Por eso, después de apuntar como
merma todo el `QA14-L1`, la caja no avisaba: es lo esperado y la prueba se repitió con `QA14-L2`.

Cada función respondió en 186–388 ms. No hubo errores en el navegador ni ninguna petición a producción.

**Cómo queda QA al terminar.**
- QA-A1, idéntico a la foto de partida (stock, 1588 movimientos, 899 registros y pagos).
- QA-A2: el stock coincide con la foto (los croissants vuelven a 92 + 50). Quedan los 2 albaranes de prueba y
  sus 4 movimientos (2 entradas y 2 mermas), y el coste medio de los croissants actualizado por los albaranes.
- Lotes en la tabla nueva: 4 (2 estimados de QA-A1 y 2 de la prueba). Consumos: 2. Errores: 0.
- La cuenta de pruebas está desactivada: bloqueada hasta 2100, sin membresía, sin perfil y con 0 sesiones.

### Paquete de producción (25/12/2026)

Detalle, orden y huellas en `supabase/production-migrations/inventario-fase4/README.md`, «Entrega 5 ·
Paquete para producción». Resumen:

- `PREFLIGHT_E5_lotes_solo_lectura.sql` y `POSTFLIGHT_E5_lotes_solo_lectura.sql`, solo lectura. La posterior
  fija las huellas de QA de las 14 funciones, sus permisos, las 3 tablas, los 2 disparadores y 0 errores
  (36 filas).
- Comprobación previa en producción (solo lectura): no aplicada, dependencias presentes; 1 albarán
  confirmado con 1 línea con lote, que al aplicar quedará como 1 lote «estimado»; 9 operaciones y 9
  movimientos.
- La copia local es fiel en lo que toca la migración: 30 de 32 huellas iguales y las 2 de venta solo cambian
  en espacios y comentarios.
- Ensayo con datos ficticios: aplicar (52 ms, sin cambiar movimientos, stock ni albaranes), posterior 36 de
  36, repetir rechazado, deshacer y volver a aplicar idéntico, deshacer rechazado sin el paquete o con un
  lote bloqueado, y el programa con las funciones de producción (albarán con lotes, venta del que caduca
  antes, bloquear con motivo, merma del lote, buscar, anular albarán) con 0 errores y el stock igual a la
  suma de los lotes.
- En QA la posterior da 35 de 36 (la de «estimado» no cuadra por los lotes de la prueba en QA-A2, como debe).
- Prueba que ata el paquete a la migración: `tests/inventario/inv14-paquete-produccion-contract.mjs`
  (74 comprobaciones; falla si cambia una huella o falta algo en el deshacer).

### Aplicada en producción (25/12/2026)

Con la autorización del propietario: comprobación previa igual que en el ensayo, `inv14_lotes` aplicada a la
primera (versión `20261225184557`) y comprobación posterior 36 de 36. La carga inicial creó 1 lote
«estimado» con el saldo ajustado al stock de hoy. Operaciones, movimientos, albaranes y stock sin cambios.
Avisos de seguridad: solo los esperados. Detalle en el README del paquete, «Aplicación en producción».

### Publicación del programa (25/12/2026)

Con la autorización del propietario:
- https://github.com/Plopezm1990/Almacen/pull/312 (rama → `main`), con las comprobaciones en verde, fusionada;
- https://github.com/Plopezm1990/Almacen/pull/313 (`main` → `release`), con todas las comprobaciones de `release` en
  verde, fusionada; `release` traído después a la rama.

Comprobado en la web de producción, sin entrar con ninguna cuenta: la página pide `fuente.js?v=inv14l1-20261225`
(200, 7,2 MB), que trae las 3 llamadas de lotes. Carga en unos 4,7 s. En la consola solo sale el aviso de
siempre: la política de seguridad bloquea un script en línea que inyecta Netlify.

La entrega 5 está terminada. Queda la entrega 6 de la fase 4 (comparador de proveedores, INV-27).

## Entrega 6 — Comparador de proveedores (INV-27)

Empezada el 26/12/2026. Plan en `19_PLAN_FASE_4.md`, «Entrega 6».

### Punto de partida (26/12/2026, solo lectura)

- Cada albarán confirmado (`albaranes_empresa`) ya guarda el proveedor, la fecha y, en cada línea, el
  producto, la cantidad, las unidades por caja, las unidades que entraron en stock, el importe sin IVA y el
  coste por unidad de stock (`costoUnitarioINV11`). El programa carga todos los albaranes al abrir.
- Ninguna pantalla junta esos datos por producto y proveedor. El historial de precios del Kardex enseña un
  producto cada vez y no dice qué proveedor es más barato.
- `inv11_costes_recepcion` guarda el coste de cada entrada, pero sin proveedor.
- Las entradas por pedido sin albarán no guardan importe por línea y no sirven para comparar.

### Diseño

- **Sin tabla nueva ni migración.** El plan pedía una tabla producto–proveedor–precio–fecha alimentada por
  cada recepción. Esa información ya está en los albaranes confirmados, así que se calcula en el navegador.
  Así no hay que aplicar nada en QA ni en producción, y no hay dos copias del mismo dato que puedan
  no coincidir.
- **Precio por unidad útil.** El precio de una unidad de stock es el coste de recepción guardado o, si
  falta, importe ÷ unidades entradas. Luego se pasa a €/kg (kg, g), €/l (litro, ml, cl) o, para productos
  por unidad, botella o caja, a €/kg o €/l con el contenido del envase de la línea o del producto. Si a algún
  albarán de ese producto le falta el contenido, todo el producto se compara por unidad y se avisa.
- **Por producto y proveedor:** último precio y fecha, cambio desde la compra anterior, número de compras,
  precio medio ponderado por cantidad, cuánto más caro que el más barato y aviso si el último precio tiene
  más de 3 meses. Primero los productos con dos o más proveedores, de mayor a menor diferencia.
- **Qué no cuenta:** albaranes anulados o en borrador, de otro local, productos de otro local y líneas sin
  producto, cantidad o importe. Si el proveedor ya no está en la lista, se usa el nombre guardado en el
  albarán.
- **Quién lo ve.** Proveedores tiene dos botones: «Lista de proveedores» y «Comparar precios». El segundo
  solo sale a quien puede ver Albaranes, porque los precios salen de ellos.

### Pantalla (hecha, 26/12/2026)

- Piezas nuevas en `fuente.js` y en la copia legible: `precioUtilINV27`, `compararProveedoresINV27`,
  `precioUtilTextoINV27`, `ComparadorProveedoresINV27` y `cssComparadorINV27`. Proveedores recibe los
  albaranes y productos del local abierto y `verPrecios`.
- Comparador: texto «Precios sin IVA por unidad útil (€/kg, €/l o €/unidad), sacados de los albaranes
  confirmados de este local», buscador, casilla «Solo productos con más de un proveedor» (marcada al
  entrar) y una tarjeta por producto. Cada fila dice proveedor, precio, «Más barato» o «+16,7 %», fecha de
  la última compra, número de compras, si subió o bajó desde la compra anterior y si el precio es antiguo.
  Tiene tres listas vacías distintas: sin albaranes, sin productos con dos proveedores y búsqueda sin
  resultado.
- Prueba `tests/inventario/inv27-comparador-proveedores-runtime.mjs` (39 comprobaciones). Cubre:
  - piezas iguales en las dos copias;
  - el cálculo: un saco de 25 kg frente a granel, una botella de 70 cl frente a una de 1 l, gramos a €/kg,
    un precio que cambia con el tiempo, el precio medio, el precio antiguo, el envase sin contenido y lo
    que no cuenta;
  - la pantalla real montada: textos, filtro, buscador, listas vacías, botones con y sin permiso, y que
    miden 44 px.

  Falló antes de escribir el código.
- `index.html` pide `fuente.js?v=inv27-20261226`; el puente de almacenamiento no cambia (`lst1-20261226`).
- Chromium, en modo local con datos inventados y la web construida:
  - a 390, 820 y 1440 px el comparador abre en unos 460 ms;
  - botones y controles de 44 px, letra mínima de 12 px, sin desbordar y sin errores;
  - los precios coinciden con la prueba: harina 0,60 €/kg frente a 0,70 €/kg (+16,7 %) y ron 9,00 €/l
    frente a 10,00 €/l (+11,1 %).
- Batería completa: 551 de 551 en verde.

### Prueba en QA-A2 (26/12/2026)

Con el visto bueno del propietario. Web de la rama construida en el equipo (`fuente.js?v=inv27-20261226`),
cuenta de pruebas reactivada solo durante la prueba, a 1440, 820 y 390 px. Las lecturas pasaban y cualquier
escritura se bloqueaba.

**Comprobación previa.** QA estaba igual que en la foto de referencia de la fase 5. QA-A2 tiene 8 albaranes
confirmados, todos del mismo proveedor, con 8 líneas de 5 productos.

| Qué se miró | Resultado en los tres anchos |
|---|---|
| Proveedores enseña «Lista de proveedores» (marcado) y «Comparar precios» | Sí, los dos de 44 px |
| Al abrir el comparador con el filtro puesto | «Ningún producto se compra todavía a dos proveedores» y cómo ver el resto |
| Al quitar el filtro | 5 tarjetas, cada una con «Solo se compra a un proveedor» |
| Precios frente a la base de datos (importe ÷ unidades y coste de recepción de cada línea) | Coinciden: 1,00 €/kg en los cuatro productos por kilo y 0,50 €/unidad en el de unidades; número de compras y «Mismo precio que la compra anterior» correctos |
| Buscar algo que no existe | «Ningún producto coincide con «…»» |
| Volver a «Lista de proveedores» | Vuelve la lista |
| Letra mínima, desborde, errores de página, peticiones a producción | 12 px, ninguno, ninguno, ninguna |

El comparador aparece al instante (unos 70 ms). Las escrituras bloqueadas fueron las del arranque en un
equipo nuevo, ya apuntadas para revisar aparte (`inv09_reconciliar_stock`, `enviar-notificacion`,
`abc_productos_guardar_lista` y `clientes_empresa`). El comparador no escribe nada. Al bloquear el guardado del
catálogo sale el aviso rojo «Un cambio no se ha podido guardar (catálogo de productos)». Es efecto de la prueba.

Con un solo proveedor en QA no se pudo ver una comparación entre dos proveedores con datos de QA. Eso lo cubren
la prueba automática y Chromium con datos inventados (apartado anterior).

**Cierre.** Cuenta desactivada otra vez: bloqueada, sin membresía ni perfil activos, contraseña aleatoria y 0
sesiones. Foto posterior idéntica a la previa: stock de QA-A1 y QA-A2, movimientos 1588/120, registro 899/7,
11 albaranes, último movimiento 1890, pagos de QA-A1, productos, almacenamiento de la empresa, listas, lotes y
mermas pendientes. La clave temporal y la web construida se borraron.

### Preparación de la publicación (26/12/2026)

Con el visto bueno del propietario se abrió el PR de la rama a `main`:
[Plopezm1990/Almacen#320](https://github.com/Plopezm1990/Almacen/pull/320). No hay migración que aplicar en
producción.

### Publicación (26/12/2026)

Con el visto bueno del propietario:

- PR [Plopezm1990/Almacen#320](https://github.com/Plopezm1990/Almacen/pull/320) (rama → `main`) fusionado
  con todas las comprobaciones en verde.
- PR [Plopezm1990/Almacen#321](https://github.com/Plopezm1990/Almacen/pull/321) (`main` → `release`)
  fusionado a las 07:56 UTC, con las 39 comprobaciones en verde, `node-y-postgres` incluida.
- A las 07:56 UTC producción ya pedía `fuente.js?v=inv27-20261226`; el puente sigue en `lst1-20261226`. El
  archivo publicado contiene el comparador.
- Chromium contra producción, sin entrar: carga `fuente.js?v=inv27-20261226`, enseña la pantalla de entrada y
  no da errores.
- Sin migración: nada se aplicó en la base de datos de producción.

**La entrega 6 está terminada y la fase 4 queda completa en producción.**
