# Auditoría de la pantalla «Reportes y rotación» — 30/11/2026

- **Qué se revisa:** Informes → «Reportes y rotación». Componente `Reportes` de `fuente.js` (espejo `source-recovery/fuente-recuperado.js`) y los agregados que lo alimentan en `GestionAlmacen` (`margenPorProducto`, `rotacionPorProducto`, `gastoPorProveedorDelLocalActivo`, `productosSinMovimiento`, `valorInventario`, `patronesDesviacionConteo`).
- **Cómo:** se leyó el código y se montó la pantalla real con datos de ejemplo en una vista previa local (tema claro y oscuro, de 320 a 1280 px). Se aplicó la misma guía UI/UX Behaves que en Resultados (H-59).
- **Propuesta implementada:** rama `feat/reportes-propuesta-h60-20261130`, apilada sobre la de Resultados (#236), porque reutiliza `eurH59` y `fechaLargaH59`.

## Lo que ya estaba bien

1. El ranking ordena por beneficio en euros y no solo por porcentaje, y explica por qué.
2. La fórmula de los días de stock está explicada.
3. Cada bloque tiene su estado vacío.
4. Las desviaciones que se repiten en los conteos son una señal valiosa y bien explicada.
5. Se puede imprimir o guardar en PDF.

## Hallazgos

| # | Gravedad | Behave o principio | Dónde | Arreglo (hecho en H-60) |
|---|---|---|---|---|
| 1 | Alta | H1 visibilidad, H2 veracidad | Gasto por proveedor | Sumaba todo el histórico aunque la pantalla dijera «Últimos 90 días». Ahora son 90 días por defecto, con la opción «Todo», y una línea que dice qué periodo se ve. El agregado añade `total90` |
| 2 | Alta | Responsive (sin scroll horizontal), `table.*` | Tablas de beneficio y rotación | En el móvil la tabla se cortaba («BEN…») o desbordaba la tarjeta. Ahora es una lista en el móvil y una tabla con los números alineados a la derecha a partir de 768 px |
| 3 | Alta | H4, tema | Toda la zona | Forzaba los colores de papel también en pantalla, con el mismo bloque blanco que se vio en Resultados. Ahora esos colores solo se aplican al imprimir |
| 4 | Media | Nunca solo color (WCAG 1.4.1) | Margen y días de stock | Solo se distinguían por rojo, ámbar o verde. Ahora llevan una etiqueta con palabras («se acaba pronto», «vigilar», «sobra stock», «margen bajo», «margen medio») |
| 5 | Media | `chart.dashboard`, H6 | Arriba | No había cifras clave y `valorInventario` llegaba como dato pero no se mostraba. Ahora hay cuatro cifras: beneficio bruto, valor del inventario, se acaban pronto y sin ninguna salida |
| 6 | Media | H7 eficiencia, H8 | Rotación | Era una lista larga de todos los productos, sin forma de filtrar. Ahora tiene filtros con recuento: se acaban pronto, vigilar, sobra stock y todos. Si hay alguno que se acaba, el filtro empieza ahí |
| 7 | Media | H8 sin tartamudeo | Productos sin salida | La etiqueta «sin rotación» se repetía en cada fila. Ahora el recuento va en el título y cada fila muestra el stock; se ven 8 y el resto con «Ver los N» |
| 8 | Baja | Coherencia, accesibilidad | Primer puesto | Llevaba el emoji 🏆, que un lector de pantalla lee como «trofeo». Ahora el puesto es texto: «1.» |
| 9 | Baja | H2 formato local | Números | Salía «3420,00» unidades, «€6.820,40» y «62,10%». Ahora se ve «3.420 uds», «6.820,40 €» y «62,1 %» |
| 10 | Baja | H2 lenguaje | Cabeceras | «Unidades (90d)», «Beneficio (90d)», «Consumo diario 0,33 /día». Ahora: «Vendido», «Beneficio», «gasta 0,3 al día», y el periodo se dice una sola vez arriba |
| 11 | Baja | Legibilidad | Notas de 11–11,5 px | Ahora tienen 12–13 px como mínimo |
| 12 | Baja | H8 | Repetición del título y botón grande | El título solo se repite en la cabecera impresa. El botón queda en «PDF», con el nombre completo para lectores de pantalla |
| 13 | Baja | H8 | «margen bueno» en cada fila | Al montar la propuesta se vio que repetirlo era ruido. La etiqueta solo sale cuando el margen es medio o bajo |

## H1 a H10, uno a uno

- **H1 visibilidad del estado:** hallazgos 1 y 5 (periodo, local y hora a la vista).
- **H2 mundo real:** hallazgos 1, 9 y 10.
- **H3 control y libertad:** sin hallazgo; la pantalla solo consulta.
- **H4 coherencia y estándares:** hallazgo 3. Además usa el mismo patrón que Resultados: cifras, barras, PDF.
- **H5 prevención de errores:** sin hallazgo; no hay entradas de datos.
- **H6 reconocer mejor que recordar:** hallazgo 5 (lo importante, sin buscarlo en tablas).
- **H7 flexibilidad y eficiencia:** hallazgo 6 (filtros con recuento).
- **H8 diseño minimalista:** hallazgos 7, 10, 12 y 13.
- **H9 recuperarse de errores:** sin hallazgo; no hay errores propios. Los estados vacíos dicen qué hacer.
- **H10 ayuda:** «Cómo se calcula» desplegable en la rotación.

## Estados por contenedor

| Contenedor | Vacío | Listo | Aviso |
|---|---|---|---|
| Cifras clave | Cero, con su explicación | Sí | «Se acaban pronto» en rojo y con palabras |
| Beneficio | «Todavía no hay ventas en los últimos 90 días…» | Lista o tabla | Margen medio o bajo con etiqueta |
| Rotación | «Añade productos…» y «Ningún producto se acaba en los próximos días» | Lista o tabla filtrable | Estados con palabras |
| Proveedores | «Sin pedidos en los últimos 90 días» o «Aún no hay pedidos» | Barras | — |
| Sin salida | «Todos los productos han tenido alguna salida» | Lista | — |

La carga la cubre la aplicación entera: `if (!ready)` en `GestionAlmacen`.

## Pendiente (fuera de esta rama)

- Tocar un producto para abrir su ficha: necesita navegación entre pantallas.
- Ajustar los umbrales de rotación (7, 21 y 90 días) por tipo de producto: hoy son fijos.

## Criterios de aceptación (cubiertos por `tests/rediseno/h60-reportes-contract.mjs`)

1. En pantalla la zona sigue el tema; los colores de papel solo en `@media print`.
2. Arriba se ven el beneficio bruto, el valor del inventario, los que se acaban pronto (en rojo y con palabras) y los productos sin salida.
3. A 360 px no hay scroll horizontal y beneficio y rotación se ven como listas; a 768 px o más, como tablas con los números a la derecha.
4. El estado de rotación y el margen medio o bajo se dicen con palabras.
5. Los filtros de rotación muestran su recuento. Por defecto se ve «Se acaban pronto» si hay alguno, y si no, «Todos».
6. El gasto por proveedor enseña por defecto los últimos 90 días y con «Todo», el histórico; un proveedor sin compras en 90 días no aparece en la primera vista.
7. Los números se escriben a la española («3.420 uds», «6.820,40 €», «62,1 %»).
8. El puesto se escribe con texto («1.»), sin emoji.
