# Auditoría de la pantalla «Resultados» — 30/11/2026

- **Qué se revisa:** Informes → «Resultados por periodo» (botón «Consultar resultados» del inicio). Componente `Resultados` en `fuente.js:122859-123024` de `release` (`c8c9f73e`, lo que sirve producción).
- **Cómo:** lectura del código que se publica, con la guía UI/UX Behaves (estados por contenedor, maestros, H1 a H10, cifras e informes).
- **Límite:** no se ha visto renderizada con datos. El panel de Claude no tiene sesión y Claude no escribe contraseñas. El aspecto exacto (capa visual del rediseño) y los datos reales se confirman con capturas del usuario.
- **Sin cambios:** auditoría y propuesta; no se ha tocado nada.

## Quién la usa

El Propietario (y quien tenga `ABC_PANTALLA_RESULTADOS_CONSULTAR`), mirando cuánto ha ganado en un periodo. En el local y desde el móvil. Tarea principal: «¿cuánto he ganado este mes y por qué?».

## Lo que ya está bien

1. **Honestidad con los números.** Dice «Resultado neto aproximado»; avisa de que el personal es estimado y cómo se estima; «No se han inventado importes»; avisa de las salidas antiguas sin motivo; el punto de equilibrio dice si usa margen real o del catálogo.
2. **Contabilidad correcta de correcciones.** Anulaciones y devoluciones restan en su propia fecha, con el coste histórico de la venta.
3. **Accesos rápidos de periodo.** «Este mes» y «Mes anterior», más Desde/Hasta.
4. **Margen bajo con icono y color.** Por debajo del 15 % sale un triángulo, no solo rojo.
5. **Imprimir o guardar PDF** con logo, periodo y fecha de generación.
6. **Botón de borrar con 44 × 44 px** y nombre accesible («Eliminar gasto»); estado vacío de gastos fijos con ejemplos.
7. **Punto de equilibrio explicado en lenguaje de negocio.**
8. **Errores del formulario de gasto en palabras claras.**

## Hallazgos

| # | Gravedad | Behave o principio | Dónde | Arreglo |
|---|---|---|---|---|
| 1 | Alta | H3 control y libertad, H5 prevención · `action.destructive` | Papelera de cada gasto fijo | Borrar con «Deshacer» durante unos segundos (o confirmación que nombre el gasto y su importe). Hoy un toque borra el alquiler y cambia el resultado sin aviso |
| 2 | Alta | H5 · `date.invalid` | Desde/Hasta | Si Desde > Hasta, hoy calcula 1 día y enseña cifras falsas. Impedirlo (Hasta no puede ser anterior) o avisar junto al campo y no calcular |
| 3 | Alta | H2 mundo real (contabilidad) | Gastos fijos prorrateados por días ÷ 30 | Un mes de 31 días cuenta 31/30 del alquiler (+3,3 %); febrero cuenta 28/30 (−6,7 %). Prorratear por mes natural: un mes completo cuenta 1 cuota |
| 4 | Alta | H1 estado del sistema · `page.loading`, `chart.empty` | Toda la pantalla | Mientras los datos no han cargado o sincronizado, todo sale «€0,00», igual que un mes sin ventas. Mostrar «Cargando…» y, sin ventas, una frase: «Aún no hay ventas en este periodo» con «Ver mes anterior» |
| 5 | Media | `chart.kpi` (referencia y hora), H1 | Cabecera | Falta de qué local/empresa es y «datos a las 18:40». Añadir local y hora de los datos |
| 6 | Media | `chart.dashboard` (lo más importante arriba), Gestalt contraste | Orden de bloques | El resultado neto está al final, tras la lista de gastos. Ponerlo arriba como cifra principal, con ingresos, margen y gastos debajo |
| 7 | Media | H2 · formato local | Fechas e importes | «Del 2026-11-01 al 2026-11-30» y «€1.234,56». Usar «1–30 nov 2026» y «1.234,56 €» |
| 8 | Media | Modelo conceptual, H8 | Alta y borrado de gastos dentro del informe | Mezcla informe y configuración. Mover «Gastos fijos» a su propia sección (o a un panel «Gestionar gastos») y dejar en el informe solo el total con enlace |
| 9 | Media | `chart.kpi` (lleva a la lista) | Tarjetas de cifras | Al tocar «Ingresos», «Mermas»… no pasa nada. Que lleve al listado de ventas o mermas del periodo |
| 10 | Media | H6 reconocimiento · comparación | Toda la pantalla | Sin comparación. Añadir «vs. mes anterior» (+/−) en las cifras principales |
| 11 | Baja | Similitud, `chart.color` (estado solo para estado) | Pérdidas | Cualquier importe > 0 sale en rojo: todo parece alarma. Rojo solo si supera un umbral o sube frente al periodo anterior |
| 12 | Baja | H8 sin tartamudeo | Títulos | «Resultados» aparece tres veces seguidas (pestaña, título y cabecera); «Gastos generales» tres veces en un bloque. Dejar un título y cabeceras que solo digan qué hacen |
| 13 | Baja | H2 lenguaje | «Mermas (caducidad, deterioro, roturas de proceso...)» junto a «Roturas» | Confunde roturas con roturas de proceso. Etiquetas cortas («Mermas», «Roturas», «Autoconsumo», «Aceite») y la explicación en una ayuda |
| 14 | Baja | H7 eficiencia | Periodo | Vuelve a «Este mes» cada vez. Recordar el último periodo; añadir «Hoy», «Esta semana», «Este año» |
| 15 | Baja | Legibilidad | Notas de 10,5 px | Subir a 12 px como mínimo; en el móvil no se leen |
| 16 | Baja | Accesibilidad (mensajes) | Error del formulario de gasto | Unir el error al campo (`aria-describedby`) y anunciarlo (región viva) |

## H1 a H10, uno a uno

- **H1 estado del sistema:** hallazgos 4 y 5.
- **H2 mundo real:** hallazgos 3, 7 y 13.
- **H3 control y libertad:** hallazgo 1.
- **H4 coherencia y estándares:** sin hallazgo propio en el código (usa `Card`, `Btn`, `Field`, `Modal` del sistema); confirmar con capturas que la capa visual del rediseño se aplica igual que en el resto de Informes.
- **H5 prevención de errores:** hallazgos 1 y 2.
- **H6 reconocer mejor que recordar:** hallazgo 10 (hay que recordar el mes anterior para comparar).
- **H7 flexibilidad y eficiencia:** hallazgo 14.
- **H8 diseño minimalista:** hallazgos 8 y 12.
- **H9 reconocer y recuperarse de errores:** sin hallazgo grave; los errores del formulario son claros (falta el 16, accesibilidad).
- **H10 ayuda:** las notas explican el cálculo, pero en letra pequeña al final. Añadir «Cómo se calcula» junto al resultado neto.

## Los seis grupos

- **Interacción (Norman):** hallazgos 1, 4 y 9 (sin respuesta al tocar las cifras).
- **Heurísticas (Nielsen):** ver arriba.
- **Percepción (Gestalt):** hallazgos 6 y 11.
- **Lenguaje:** hallazgos 7, 12 y 13. Comprobación de palabras repetidas hecha sobre el texto del código (sin renderizar).
- **Sonido:** sin hallazgo (no hay sonidos; correcto).
- **Respeto:** sin hallazgo (no hay patrones engañosos).

## Estados por contenedor

| Contenedor | Cargando | Vacío | Listo | Error | Aviso |
|---|---|---|---|---|---|
| Página | Falta (hallazgo 4) | Falta frase (hallazgo 4) | Sí | Falta (si los datos no cargan) | Sí (salidas antiguas, personal incompleto) |
| Cifras | Falta | Falta frase | Sí | Falta | Margen < 15 % sí |
| Lista de gastos fijos | — | Sí | Sí | — | Falta deshacer (hallazgo 1) |
| Formulario «Añadir gasto» (diálogo) | — | — | Sí | Sí (texto) | — |

## Propuesta (orden de la pantalla mejorada)

1. Periodo en una fila: «Hoy · Semana · Este mes · Mes anterior · Personalizado», con el local y «datos a las HH:MM».
2. Cifra principal: **Resultado neto** grande, con «vs. mes anterior» y «Cómo se calcula».
3. Cuatro cifras: Ingresos, Margen bruto (%), Gastos del periodo, Pérdidas sin venta, cada una con su comparación y tocable.
4. «Dónde se va el dinero»: barras de gastos por categoría y top 5 de mermas.
5. Punto de equilibrio: «Te faltan X € para cubrir gastos este mes» con barra de avance.
6. Gastos fijos: total y «Gestionar gastos» (fuera del informe, con deshacer).

## Criterios de aceptación

1. Dado un gasto fijo, cuando se toca su papelera, entonces el gasto desaparece y aparece «Gasto eliminado · Deshacer» durante al menos 5 s; al deshacer vuelve con el mismo importe y el resultado neto vuelve a su valor.
2. Dado Desde posterior a Hasta, cuando se cambia la fecha, entonces aparece junto al campo «La fecha final no puede ser anterior a la inicial» y no se muestran cifras.
3. Dado un alquiler de 1.000 €/mes, cuando el periodo es un mes natural completo (28, 30 o 31 días), entonces los gastos fijos del periodo son exactamente 1.000 €.
4. Dado que los datos aún no han cargado, cuando se abre Resultados, entonces se ve «Cargando resultados…» y ninguna cifra «0,00 €».
5. Dado un periodo sin ventas, cuando se abre, entonces se lee «Aún no hay ventas en este periodo» con el botón «Ver mes anterior».
6. Al abrir Resultados, la primera cifra que se ve (sin desplazarse en 375 px) es el resultado neto, con el local y la hora de los datos.
7. Las fechas se muestran como «1–30 nov 2026» y los importes como «1.234,56 €».
8. Dada la cifra «Ingresos», cuando se toca, entonces se abre el listado de ventas del mismo periodo.
9. Cada cifra principal muestra su diferencia con el periodo anterior en texto («+12 % vs. octubre»), no solo con color.
10. Con el teclado solo, se puede cambiar el periodo, abrir «Cómo se calcula» y añadir un gasto sin perder el foco; al cerrar el diálogo el foco vuelve a «Añadir gasto».
11. Un lector de pantalla anuncia el error del formulario de gasto en cuanto aparece.
12. A 375 px y con zoom del 200 %, todas las cifras y notas se leen sin desplazamiento horizontal y ninguna nota tiene menos de 12 px.

## Recorrido paso a paso (ofrecido)

La tarea «¿cuánto he ganado este mes?» es la principal de esta pantalla: conviene un recorrido paso a paso (`/ui-ux-behaves:walkthrough`) con capturas reales antes de implementar.
