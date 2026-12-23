# Auditoría de «Productos» (22/12/2026)

Revisión visual y funcional de Inventario → Productos en QA-A2, con la cuenta de pruebas (reactivada solo para esto y desactivada al terminar). Tamaños probados: móvil 390 y 360 px, tablet 820 px, portátil 1024 px y ordenador 1440 px. Se abrieron la lista, «Nuevo producto», «Editar», «Kardex», «Registrar salida» y «Ajuste entre productos», sin guardar nada. Sin errores en la consola y sin desbordes horizontales de la página.

Origen: capturas del propietario desde el móvil en las que el formulario «Editar producto» salía roto. Las capturas no se guardan en el repositorio.

## 1. Arreglado ya

| # | Qué pasaba | Arreglo |
|---|---|---|
| P1 | En móvil, «Editar producto» ponía los nombres de los campos letra a letra en una columna de 0 px y los campos de la izquierda casi sin ancho. **Causa:** en móvil, `la-apariencia.css` pasa a una sola columna las rejillas de 7 módulos (Caja, Clientes, Compras, Configuración, Inventario, Personal, Plataforma), pero los bloques que ocupan dos columnas (`col-span-2`) seguían pidiéndolas. El navegador creaba una columna oculta y la primera se quedaba en 0 px. Podía pasar en cualquier formulario de esos módulos | Regla nueva en `la-apariencia.css`: en esos módulos, en móvil, lo que ocupaba varias columnas ocupa la columna entera. Medido después: una sola columna de 292 px (390) y 262 px (360). Prueba: `tests/rediseno/movil-col-span-una-columna-contract.mjs`. Se sube la marca de versión del CSS y de `fuente.js` para que los móviles no sigan con la copia vieja |
| F1 | Al editar un producto sin departamento, el formulario ponía «Obrador», y sin tipo ponía «Materia prima»; al guardar se escribían aunque nadie los hubiera elegido | Ahora muestra «Sin asignar» (departamento) y «Sin indicar» (tipo), y si no se toca el tipo no se escribe. El agua de QA sí tiene «Materia prima» guardado (de cuando se creó): eso lo corrige el propietario eligiendo el tipo. Prueba: `tests/rediseno/productos-f1-f3-contract.mjs`. Visto en el navegador a 390 px |
| F3 | «Registrar salida» permitía el motivo «Venta» con precio y medio de pago: apuntaba un ingreso sin cobro en caja, sin ticket y sin registro VERI*FACTU | Se quita «Venta» de la lista; la ventana se abre con «Merma» y avisa de que las ventas se cobran en el TPV. Misma prueba. Visto en el navegador |
| F4 | Con el coste en 0 €, el margen salía «100,00 %» en rojo, y así entraba en las medias de margen del Resumen, del Informe y del Panel | Sin coste no hay margen: la lista dice «Falta el coste» y las tres medias dejan fuera esos productos. Prueba: `tests/rediseno/productos-f4-f5-contract.mjs`. Visto en el navegador (15 productos de QA sin coste) |
| F5 | En el Kardex del agua el saldo salía negativo (−48, −47) con 102 en stock. **Causa:** el saldo se sumaba desde 0, y en QA había 150 unidades cargadas sin movimiento (los 60 movimientos suman −48) | El saldo se calcula hacia atrás desde el stock actual; lo que los movimientos no explican sale como «Saldo inicial (sin movimiento registrado)». Visto en el navegador: último saldo 102 y saldo inicial 150. Misma prueba |
| F2 | El «Stock actual» se podía cambiar dentro de «Editar producto»; al guardar se apuntaba la diferencia como «Corrección manual de stock», sin motivo ni permiso propio | Ahora se muestra en solo lectura, con cómo cambiarlo (salida con motivo, entrada de mercancía o recuento en Inventario ciego), y «Guardar cambios» nunca envía el stock. Decidido por el propietario el 22/12. Prueba: `tests/rediseno/productos-f2-stock-contract.mjs`. Visto en el navegador a 390 px |

## 2. Fallos de funcionamiento (propuestos, sin tocar)

| # | Qué pasa | Por qué importa | Propuesta |
|---|---|---|---|
| F6 | Las categorías del formulario (Cacao y chocolate, Bebidas y licores…) no coinciden con las que usa el TPV (Bebidas, Cafés, Bollería…): el producto sale como «Otra…» con el texto aparte | Dos listas de categorías para lo mismo | Una sola lista de categorías de la empresa, editable **Hecho (22/12):** el desplegable ofrece primero las categorías que ya usan los productos de la empresa (las mismas por las que agrupa el TPV) y después las sugeridas, sin repetidos; lo escrito a mano se ajusta a la que ya existe sin mirar mayúsculas, tildes ni espacios. Sin cambios en la base de datos. Las categorías de gastos no cambian. |

## 3. Visual y facilidad de uso

| # | Qué se ve | Propuesta |
|---|---|---|
| V1 | El formulario de edición es muy largo y «Guardar cambios» queda al final; en móvil hay que bajar mucho | Botones Guardar/Cancelar fijos abajo y cabecera fija **Hecho (22/12):** Guardar/Cancelar quedan fijos abajo; a 390 px se ven sin bajar. |
| V2 | «Nuevo producto» tiene secciones numeradas y 3 columnas; «Editar» es otro formulario de 2 columnas sin secciones | Usar el mismo formulario con las mismas secciones para crear y editar **Hecho (22/12):** «Editar» tiene ahora las mismas secciones numeradas que «Nuevo producto» (Identificación, Alérgenos, Compra, Venta, Almacén). Siguen siendo dos formularios en el código; unirlos en uno solo queda para más adelante. |
| V3 | «Nuevo producto» se abre dentro de la página, encima de la lista, y la empuja hacia abajo | Abrirlo en una ventana o panel, como «Editar» **Hecho (22/12):** se abre en una ventana como «Editar»; en móvil cabe sin salirse. |
| V4 | En tablet (820 px) la tabla va muy justa: el stock se parte en 5 líneas y cada fila lleva 3 botones más la papelera | En tablet, tarjetas como en móvil o un menú «⋯» con las acciones **Hecho (22/12):** entre 768 y 1199 px cada producto es una tarjeta, en dos columnas, con los botones enteros. |
| V5 | En móvil, cada producto es una tarjeta dentro de otra tarjeta (doble borde), y la lupa del buscador pisa el texto «Buscar…» | Quitar el borde de fuera y dejar sitio a la lupa **Hecho (22/12):** la lupa ya no pisa el texto (sirve para todos los buscadores con lupa) y en móvil desaparece la tarjeta que envolvía las tarjetas de producto. |
| V6 | El Kardex en móvil muestra cada movimiento como una tarjeta grande, con la fecha en formato técnico (2026-12-21), sin hora y con códigos internos (INICIO_PREPARACION, CONFIRMACION_VENTA) | Lista compacta, con fecha y hora en formato español y textos claros («Venta», «Preparación») **Hecho en parte (22/12):** fecha y hora en formato español y en hora de Madrid, y motivos legibles («Venta confirmada», «Preparación en cocina»…). **Completado (22/12):** en móvil cada movimiento son dos líneas (motivo y cantidad; fecha y saldo): caben unos 6 por pantalla en vez de 2. |
| V7 | «Registrar salida» no dice de qué producto es y escribe el precio con punto («0.90») | Título con el nombre del producto y coma decimal **Hecho (22/12):** el título dice el producto. El precio con punto desaparece con F3, porque ya no hay motivo «Venta». |
| V8 | «Hacer el ajuste» desactivado parece un botón activo un poco apagado | Estado desactivado más claro y un texto de qué falta **Hecho (22/12):** en toda la aplicación, un botón desactivado se ve gris. |

## 4. Para añadir

- Archivar un producto (dejar de usarlo sin borrarlo ni perder su historial), en vez de solo la papelera. **Hecho (22/12):** la papelera ya era un archivado (conserva el historial y se reactiva); ahora se llama «Archivar», el producto sale como «Archivado» y la lista «Ver archivados».
- Duplicar un producto para crear variantes deprisa. **Hecho (22/12):** botón «Duplicar» que abre «Nuevo producto» con sus datos y el nombre «(copia)», sin código, EAN ni stock.
- Filtro «Stock bajo» y ordenar por columnas en la lista. **Hecho (22/12):** botón «Solo stock bajo (N)» con la misma regla que los avisos y «Ordenar» por nombre, stock, precio o margen (también en móvil).
- Historial de cambios de precio y de coste. **Hecho en la rama y en QA (22/12), sin publicar:** migración `20261222200000_producto_precio_historial.sql`. Cada vez que cambia la lista de productos se apunta cualquier cambio de precio de venta, coste, IVA de venta o IVA de compra (valor anterior, valor nuevo, fecha y usuario), venga de «Productos» o del catálogo del TPV. La tabla no se lee directamente: solo con `abc_producto_precio_historial`, que exige el mismo permiso que leer la lista de productos y el acceso al local del producto. El Kardex muestra «Cambios de precio y coste»; si el servidor no tiene aún la función (producción), dice «El historial de precios aún no está activado en este servidor» y no rompe nada. Solo apunta desde que se activa: los cambios anteriores no existen. Pruebas: `producto-precio-historial-pglite-contract.mjs` (PGlite) y `productos-historial-precios-ui-contract.mjs`. Producción: necesita autorización expresa para la migración.
- Foto del producto (útil en el TPV y en las etiquetas). **Hecho en la rama y en QA (22/12), sin publicar.** Decidido por el propietario.
  - Servidor: migración `20261222220000_producto_fotos.sql`, aplicada solo en QA. Crea el espacio privado `productos-fotos` (512 KB por archivo, solo JPEG y WebP) y cuatro reglas en `storage.objects` que llaman a `private.producto_foto_ruta_permitida(ruta, acción)`:
    - la ruta tiene que ser exactamente `<empresa>/<local>/<archivo>.jpg|webp`;
    - el permiso es el mismo que el de la lista de productos de esa empresa y ese local (`private.plataforma_kv_permitido`): leer para ver, editar para subir, cambiar o quitar.
    - No toca las reglas de `qa-pruebas`. Si se aplica dos veces, falla en la comprobación previa.
  - Pantalla:
    - «Editar producto» empieza con el bloque «Foto» («Añadir foto», «Cambiar foto», «Quitar foto»), que guarda al momento sin esperar a «Guardar cambios».
    - La foto se reduce en el propio equipo (lado mayor 800 px, JPEG, ≤ 300 KB) y se sube reemplazando la anterior.
    - En el producto solo se guardan `fotoRuta` y `fotoVersion`; la función del servidor que mezcla los productos campo a campo los acepta sin cambios.
    - Se ve con un enlace firmado de una hora, guardado en memoria 50 minutos.
    - La lista enseña una miniatura de 32 px junto al nombre, también en las tarjetas del móvil.
    - El botón del producto en el TPV («Venta rápida») enseña la foto en 40 px encima del nombre; sin foto, el botón queda como antes. Probado en QA-A2 en ordenador y móvil (los botones mantienen su altura y el móvil no desborda).
    - Las etiquetas de vitrina («Etiquetas de producto») enseñan la foto en 56 px encima del nombre. Se carga en cuanto se pinta la etiqueta (no al bajar por la página), para que salga al imprimir. Probado en QA-A2 en pantalla y en modo impresión.
    - Sin conexión dice «Para añadir una foto, conéctate al servidor.».
  - Pruebas:
    - `tests/rediseno/producto-fotos-pglite-contract.mjs` (PGlite), 23 comprobaciones: editor, solo lectura, otra empresa, otro local, rutas mal formadas, `qa-pruebas` intacto, permisos de ejecución y reaplicación.
    - `tests/rediseno/producto-fotos-ui-contract.mjs` (pantalla).
  - Navegador (QA-A2, cuenta de pruebas, «Agua 50 cl»):
    - Se subió una imagen de 2400×1800: quedó en 800×600 y 55 KB, en `QA-EMP-A/QA-A2/…`. Subida y guardado del producto respondieron 200 y `fotoRuta` se guardó en el producto de QA-EMP-A.
    - Miniatura correcta en ordenador y móvil, sin desbordar (390 px).
    - «Quitar foto» borró el archivo y vació `fotoRuta`; cola de pendientes vacía y ningún aviso.
    - Al terminar: espacio vacío, agua a 0,99 €, cuenta desactivada y QA-A1 sin cambios.
  - Límites:
    - La miniatura descarga la foto de 800 px; con muchos productos con foto convendrá una versión pequeña aparte (las transformaciones de imagen de Supabase dependen del plan).
    - Al quitar la foto, el producto conserva `fotoRuta: null` (el guardado mezcla campos, no los borra).
  - Marca: `fuente.js?v=productos-fotos-etiquetas-20261222`. Producción: necesita autorización expresa para la migración.
- No enviar campos vacíos que el producto no tenía. **Hecho (22/12), sin publicar:** «Editar producto» carga como "" los campos que el producto no tiene (stock mínimo en piso, código de barras, zona…); al guardar ya no se añaden a la lista. Si se vacía un campo que sí tenía valor, se sigue guardando vacío. Prueba: `tests/rediseno/productos-campos-vacios-contract.mjs`. Marca: `fuente.js?v=productos-vacios-20261222`.

## 5. Estado

- P1 publicado en producción el 22/12 (PR 276 a main y PR 277 a release; antes, PR 278 sincronizó release en main sin cambiar archivos).
- F1 y F3 **publicados en producción** el 23/12 junto con D-28b (commit 953ba178; PR 279 a `main`, PR 280 de sincronización sin cambios de archivos y PR 281 a `release`). La web sirve `fuente.js?v=productos-f1f3-20261222`. Sin migraciones.
- F2, F4, F5, F6 y V1–V8 hechos en la rama, con pruebas (`productos-f2-stock`, `productos-f4-f5`, `productos-visual-v1-v8`, `productos-visual-v3-v5`, `productos-visual-v2-secciones`, `productos-visual-v4-tablet`, `productos-visual-v6-kardex-movil`, `productos-f6-categorias`, `productos-s4-lista`) y batería en verde; falta publicarlos.
- Sección 4: hechos archivar, duplicar, stock bajo, ordenar e historial de precios (este último con migración aplicada solo en QA); la foto, hecha en la rama y en QA (migración solo en QA).
- Guardado de productos: corregido el servidor (solo QA), aviso claro cuando el servidor rechaza un cambio, con «Descartar mi cambio», y el formulario ya no envía campos vacíos nuevos. Las partes de pantalla están en la rama, sin publicar.

## Hallazgo en la prueba del historial en el navegador (22/12)

En QA-A2, al cambiar el precio del agua de pruebas, el servidor **rechazó el guardado** con `abc_productos_conflicto_campo:QA-CAT-A2-AGUA:stockMinimoPisoVenta`. Por eso el historial no apuntó nada: el precio nunca llegó a guardarse. La pantalla, además, mostraba el precio nuevo como si se hubiera guardado, sin avisar del error.

Causa (reproducida en QA dentro de un bloque que siempre se deshace; no se escribió nada):
- `public.abc_productos_guardar_lista(text,jsonb,jsonb,jsonb,text,text)`, de la migración `20261030143000_abc_p3c_stock_only_fast_path.sql`, debe sustituir los campos de stock que envía el dispositivo por los que guarda el servidor antes de comparar.
- La subconsulta `left join lateral (select e from jsonb_array_elements(v_actual) e where e->>'id' = local_item.e->>'id' limit 1)` resuelve `e` como la columna exterior `local_item.e`, no como el elemento remoto. Así, el «remoto» es el propio producto enviado y la sustitución no hace nada.
- Cuando el formulario envía `stockMinimoPisoVenta: ""` en un producto que en el servidor no tiene ese campo, la comparación posterior lo toma como un conflicto.
- Con los mismos datos y sin ese campo vacío, el guardado funciona.

Alcance:
- En QA, 30 de los 40 productos de QA-EMP-A no tienen ese campo, así que no se puede editar ninguno de ellos.
- Producción tiene la misma función (md5 idéntico `2ffe5a0244ed39881c66ab1bc8825d33`). Hoy sus 11 productos tienen el campo, así que este caso concreto no salta. El mismo agujero deja pasar sin normalizar los demás campos de stock (`stock`, `stockPisoVenta`, `stockMinimo`…).

Pendiente de decisión del propietario:
- Corregir la subconsulta (QA primero, con prueba PGlite; producción solo con autorización).
- En la pantalla, avisar cuando el servidor rechaza un guardado y no enviar campos vacíos que el producto no tenía.

Corrección en el servidor (22/12, **aplicada solo en QA**):
- Migración `20261222210000_productos_guardar_lista_remoto_correcto.sql`. Solo reemplaza la función de 6 argumentos y antes comprueba la huella anterior `2ffe5a02…`. La huella nueva es `0a74d9ab…` (la misma en PGlite y en QA). Los permisos no cambian (solo `authenticated`).
- La subconsulta usa el alias `r` y compara con el producto del servidor. `stockMinimoPisoVenta` deja de sustituirse por el valor del servidor: lo escribe una persona y solo vive en la lista, así que su cambio se guarda.
- Prueba `tests/rediseno/productos-guardar-lista-remoto-pglite-contract.mjs`, con las funciones reales del repositorio:
  - antes de la corrección, el caso del agua se rechaza y el stock del dispositivo se cuela en la lista;
  - después, el guardado pasa con el stock del servidor, el mínimo en piso se guarda, la vía rápida sigue igual y los conflictos reales siguen saltando.
- En QA se repitió el caso real del agua dentro de un bloque que siempre se deshace:
  - el guardado devuelve ok y el precio pasa a 1 €;
  - el stock sigue siendo el del servidor;
  - el historial apunta `precioVenta 0,99 → 1`.

  Al deshacerse el bloque no quedó nada: el agua sigue a 0,99 €, el historial tiene 0 filas, la cuenta de pruebas sigue desactivada y la huella de QA-A1 no cambia.
- Producción: no se ha tocado. Tiene la función con la huella anterior, así que esta misma migración vale allí; aplicarla necesita autorización expresa.
- Aviso en la pantalla (22/12, hecho en la rama, sin publicar):
  - Antes, cuando el servidor rechazaba un guardado de productos por conflicto, la franja roja decía «Comprueba tu conexión o reintenta», aunque reintentar no lo arregla.
  - Ahora el puente de almacenamiento (`index-storage-bootstrap.js`) devuelve qué producto y qué dato rechazó el servidor. La franja lo dice con el nombre del producto, por ejemplo: «El servidor no ha aceptado tu cambio en «Agua 50 cl (QA)»: el precio de venta se cambió a la vez en otro equipo. Tu cambio solo está en este equipo: descártalo para ver lo guardado.»
  - El botón «Descartar mi cambio» (`window.__descartarCambiosProductos`) vuelve a la lista del servidor: quita el cambio de la cola, la base y la intención de venta pendientes, y recarga la página. Si no puede leer el servidor, no toca nada y lo dice.
  - Un corte de red o un rechazo por permisos siguen con su aviso de siempre.
  - Prueba: `tests/rediseno/productos-rechazo-aviso-contract.mjs`. Marcas de caché: `index-storage-bootstrap.js?v=productos-rechazo-20261222` y `fuente.js?v=productos-rechazo-20261222`.
  - Comprobado en el navegador con QA-A2 y la cuenta de pruebas, reactivada solo durante la prueba. El rechazo lo simuló el propio navegador, sin llegar a QA:
    - el aviso sale en el ordenador y en el móvil (390 px, sin desbordarse de lado);
    - al descartar, la cola queda vacía, el aviso desaparece y el agua vuelve a 0,99 €.

    En QA no se escribió nada: el agua sigue a 0,99 €, el historial tiene 0 filas y la huella de QA-A1 no cambia. La cuenta quedó desactivada.
  - Nota para la prueba: tras recargar, la aplicación vuelve a guardar la lista sin cambios; el servidor lo acepta por la vía rápida, sin escribir nada. Una simulación que rechace todos los guardados hace reaparecer el aviso, pero eso es efecto de la simulación.

En el navegador de pruebas se quitó la cola local del guardado fallido (se guardó copia), para que no se reintente durante la prueba de D-28b. El agua sigue a 0,99 € en QA.
