# Auditoría de «Productos» (22/12/2026)

Revisión visual y funcional de Inventario → Productos en QA-A2, con la cuenta de pruebas (reactivada solo para esto y desactivada al terminar). Tamaños probados: móvil 390 y 360 px, tablet 820 px, portátil 1024 px y ordenador 1440 px. Se abrieron la lista, «Nuevo producto», «Editar», «Kardex», «Registrar salida» y «Ajuste entre productos», sin guardar nada. Sin errores en la consola y sin desbordes horizontales de la página.

Origen: capturas del propietario desde el móvil en las que el formulario «Editar producto» salía roto. Las capturas no se guardan en el repositorio.

## 1. Arreglado ya

| # | Qué pasaba | Arreglo |
|---|---|---|
| P1 | En móvil, «Editar producto» ponía los nombres de los campos letra a letra en una columna de 0 px y los campos de la izquierda casi sin ancho. **Causa:** en móvil, `la-apariencia.css` pasa a una sola columna las rejillas de 7 módulos (Caja, Clientes, Compras, Configuración, Inventario, Personal, Plataforma), pero los bloques que ocupan dos columnas (`col-span-2`) seguían pidiéndolas. El navegador creaba una columna oculta y la primera se quedaba en 0 px. Podía pasar en cualquier formulario de esos módulos | Regla nueva en `la-apariencia.css`: en esos módulos, en móvil, lo que ocupaba varias columnas ocupa la columna entera. Medido después: una sola columna de 292 px (390) y 262 px (360). Prueba: `tests/rediseno/movil-col-span-una-columna-contract.mjs`. Se sube la marca de versión del CSS y de `fuente.js` para que los móviles no sigan con la copia vieja |

## 2. Fallos de funcionamiento (propuestos, sin tocar)

| # | Qué pasa | Por qué importa | Propuesta |
|---|---|---|---|
| F1 | Al editar un producto sin departamento o sin tipo, el formulario pone «Obrador» y «Materia prima». Al guardar, se escriben aunque nadie los haya elegido. Ejemplo en QA: el agua, que se vende en el TPV, sale como materia prima del obrador | Cambia datos sin que el usuario lo sepa y estropea filtros, ABC y valor de mercancía | Mostrar «Sin asignar» (la opción ya existe) y no escribir lo que no se ha tocado |
| F2 | El «Stock actual» se puede cambiar dentro de «Editar producto». Queda un movimiento «Corrección manual de stock», pero sin motivo y sin un permiso propio | Es la vía más fácil para descuadrar el inventario sin explicación | Quitarlo del formulario y usar recuento/ajuste con motivo obligatorio, o al menos pedir motivo y permiso |
| F3 | «Registrar salida» permite el motivo **Venta**, con precio y medio de pago | Es una venta fuera del TPV: sin ticket ni registro VERI*FACTU | Quitar «Venta» de ese menú (las ventas, solo desde el TPV) o que lleve al TPV |
| F4 | Con el coste en 0 €, el margen sale «100,00 %» en rojo | Engaña: no es un margen real, es que falta el coste | Mostrar «Falta el coste» en vez de un porcentaje |
| F5 | En el Kardex del agua, el saldo de los movimientos sale negativo (−48, −47) mientras el stock actual es 102 | A simple vista no cuadra; hay que revisar cómo se calcula ese saldo | Revisar el cálculo (puede ser el saldo del piso de venta o que no cuente la carga inicial) y decir de qué es el saldo |
| F6 | Las categorías del formulario (Cacao y chocolate, Bebidas y licores…) no coinciden con las que usa el TPV (Bebidas, Cafés, Bollería…): el producto sale como «Otra…» con el texto aparte | Dos listas de categorías para lo mismo | Una sola lista de categorías de la empresa, editable |

## 3. Visual y facilidad de uso

| # | Qué se ve | Propuesta |
|---|---|---|
| V1 | El formulario de edición es muy largo y «Guardar cambios» queda al final; en móvil hay que bajar mucho | Botones Guardar/Cancelar fijos abajo y cabecera fija |
| V2 | «Nuevo producto» tiene secciones numeradas y 3 columnas; «Editar» es otro formulario de 2 columnas sin secciones | Usar el mismo formulario con las mismas secciones para crear y editar |
| V3 | «Nuevo producto» se abre dentro de la página, encima de la lista, y la empuja hacia abajo | Abrirlo en una ventana o panel, como «Editar» |
| V4 | En tablet (820 px) la tabla va muy justa: el stock se parte en 5 líneas y cada fila lleva 3 botones más la papelera | En tablet, tarjetas como en móvil o un menú «⋯» con las acciones |
| V5 | En móvil, cada producto es una tarjeta dentro de otra tarjeta (doble borde), y la lupa del buscador pisa el texto «Buscar…» | Quitar el borde de fuera y dejar sitio a la lupa |
| V6 | El Kardex en móvil muestra cada movimiento como una tarjeta grande, con la fecha en formato técnico (2026-12-21), sin hora y con códigos internos (INICIO_PREPARACION, CONFIRMACION_VENTA) | Lista compacta, con fecha y hora en formato español y textos claros («Venta», «Preparación») |
| V7 | «Registrar salida» no dice de qué producto es y escribe el precio con punto («0.90») | Título con el nombre del producto y coma decimal |
| V8 | «Hacer el ajuste» desactivado parece un botón activo un poco apagado | Estado desactivado más claro y un texto de qué falta |

## 4. Para añadir

- Archivar un producto (dejar de usarlo sin borrarlo ni perder su historial), en vez de solo la papelera.
- Duplicar un producto para crear variantes deprisa.
- Filtro «Stock bajo» y ordenar por columnas en la lista.
- Historial de cambios de precio y de coste.
- Foto del producto (útil en el TPV y en las etiquetas).

## 5. Estado

- P1 arreglado en la rama, con su prueba y las baterías en verde. Falta publicarlo.
- F1–F6, V1–V8 y la sección 4 esperan a que el propietario decida qué se hace y en qué orden.
