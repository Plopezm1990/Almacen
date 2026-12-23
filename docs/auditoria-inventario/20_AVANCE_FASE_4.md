# Avance de la fase 4 del inventario

Empezada el 23/12/2026. La entrega 1 está publicada en producción (23/12/2026). Plan:
[19_PLAN_FASE_4.md](19_PLAN_FASE_4.md).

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
