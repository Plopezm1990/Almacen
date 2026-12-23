# 15 · Backlog priorizado

Misma lista que el documento 11, en orden de ejecución recomendado.

| Orden | Id | Prioridad | Tarea | Fase | Horas | Depende de | Hecho cuando… |
|---|---|---|---|---|---|---|---|
| 1 | INV-01 | 🔴 P0 | La producción no llega al servidor: ingredientes y elaborados vuelven a la cifra anterior | 1 | 24–32 | INV-02 (gramos y decimales) | Tras recargar y en otro dispositivo se ven −10 kg y +190; repetir el envío no duplica; anular devuelve ambos. |
| 2 | INV-02 | 🔴 P0 | No se pueden registrar cantidades con decimales (kg, litros) | 1 | 10–14 | Ninguna | 12,5 kg entra; 0,25 kg sale; «ud» sigue sin admitir 1,5; mensaje claro. |
| 3 | INV-03 | 🔴 P0 | Anular, eliminar o corregir un albarán no quita la mercancía del stock | 1 | 20–28 | Ninguna | Anular deja el stock anterior; corregir 48→24 deja 24; un albarán confirmado no desaparece. |
| 4 | INV-04 | 🔴 P0 | «Recibir sin albarán» marca el pedido como recibido, pero la mercancía no entra | 1 | 6–10 | INV-02 para kg | 71 tras recargar; si falla, el pedido sigue pendiente. |
| 5 | INV-05 | 🔴 P0 | Entregar un encargo no descuenta el stock | 1 | 12–18 | INV-01 comparte patrón | La entrega resta una sola vez; la devolución repone. |
| 6 | INV-06 | 🔴 P0 | Aplicar un conteo borra las ventas hechas después de contar | 1 | 14–20 | Ninguna | S24 da 152; el resultado no depende de cuándo se aplique. |
| 7 | INV-15 | 🟠 P1 | Permisos demasiado amplios en datos de compras y catálogo | 1 | 6–10 | Ninguna | Un cajero recibe rechazo del servidor. |
| 8 | INV-07 | 🟠 P1 | El cambio y el relleno de aceite no descuentan stock | 2 | 8–12 | INV-01, INV-02 | S08 en verde y eliminación del registro reponiendo. |
| 9 | INV-08 | 🟠 P1 | El ajuste entre productos se deshace, pero deja un gasto creado | 2 | 8–12 | INV-01 | Todo o nada; tras recargar se mantiene. |
| 10 | INV-09 | 🟠 P1 | La reconciliación siempre dice que todo está bien | 2 | 8–12 | INV-10 | Un descuadre provocado aparece con su importe. |
| 11 | INV-10 | 🟠 P1 | El stock inicial no deja movimiento | 2 | 8–10 | Ninguna | Suma de movimientos = stock en todos los productos. |
| 12 | INV-11 | 🟠 P1 | Si falla la conexión, el coste del producto cambia aunque la entrada no se confirme | 2 | 10–16 | INV-03 | Sin confirmación no cambia nada. |
| 13 | INV-12 | 🟠 P1 | Cambiar el stock mínimo no sirve: vuelve al anterior | 2 | 4–6 | Ninguna | El mínimo se conserva y dispara el aviso. |
| 14 | INV-17 | 🟠 P1 | Las estadísticas usan solo los últimos 2.000 movimientos | 2 | 12–16 | Ninguna | El consumo de 12 meses coincide con la suma del servidor. |
| 15 | INV-29 | 🟡 P2 | Sin conexión: comportamiento desigual | 2 | 12–16 (rechazo claro); 60–80 (cola completa) | Fases 1 y 2 | Ninguna acción dice «hecho» sin confirmación. |
| 16 | INV-18 | 🟡 P2 | Coste ausente mostrado como «€0,00» y salidas a 0 | 3 | 4–6 | Ninguna | Nunca aparece 0 € si falta el coste. |
| 17 | INV-19 | 🟡 P2 | Las mermas de cocina no aparecen en Mermas | 3 | 3–5 | Ninguna | La merma de cocina suma en el informe. |
| 18 | INV-20 | 🟡 P2 | Horas y fechas de movimientos en horario UTC | 3 | 3–5 | Ninguna | 00:30 local se muestra 00:30 y en su día. |
| 19 | INV-28 | 🟡 P2 | Merma sin responsable visible, sin autorización y con dos entradas | 3 | 12–18 | INV-19 | Merma > límite queda pendiente de aprobar. |
| 20 | INV-13 | 🟠 P1 | Vender no descuenta los ingredientes de la receta | 4 | 40–60 | INV-01, INV-02, fichas en servidor | Vender 1 desayuno baja sus ingredientes una vez; anular los repone; nunca se descuenta dos veces lo fabricado. |
| 21 | INV-14 | 🟠 P1 | Lotes y caducidades sin consumo real ni retirada de producto | 4 | 40–56 | INV-01 | Dado un lote: proveedor, fecha, saldo y destino en menos de 1 minuto. |
| 22 | INV-16 | 🟠 P1 | El catálogo es una única lista que se reescribe entera (máximo 2.000 productos) | 4 | 80–120 | Fases 1 y 2 | 5.000 productos; guardar uno no toca los demás. |
| 23 | INV-25 | 🟡 P2 | Sin importación ni exportación masiva de productos | 4 | 20–28 | INV-02 | 300 productos en menos de 10 min, repetible sin duplicar. |
| 24 | INV-27 | 🟡 P2 | No hay comparador de proveedores | 4 | 16–24 | INV-16 recomendable | Dos proveedores comparados en €/kg. |
| 25 | INV-30 | 🟡 P2 | Relaciones sin proteger en la base de datos | 4 | 8–12 | INV-16 | Sin huérfanos; consultas medidas. |
| 26 | INV-31 | 🟡 P2 | Toda la aplicación en un archivo de 140.640 líneas | 4 | 40–60 (solo stock) | Continuo | El motor de stock vive en su archivo con pruebas. |
| 27 | INV-35 | 🟢 P3 | Sin variantes ni fusión de duplicados | 4 | 16–24 | INV-16 | Aviso al crear un duplicado. |
| 28 | INV-21 | 🟡 P2 | Códigos internos a la vista | 5 | 1–2 | Ninguna | Ningún texto en mayúsculas con guion bajo. |
| 29 | INV-22 | 🟡 P2 | Formularios largos y sin orden de uso | 5 | 16–24 | INV-02 | Alta en menos de 40 s. |
| 30 | INV-23 | 🟡 P2 | Texto demasiado pequeño y KPI apilados en móvil | 5 | 6–10 | Ninguna | 0 textos < 12 px. |
| 31 | INV-24 | 🟡 P2 | Nombres distintos para lo mismo | 5 | 2–4 | Ninguna | Menú = título; siempre «coste». |
| 32 | INV-32 | 🟢 P3 | Detalles visuales | 5 | 8–12 | Ninguna | Verde = bien, rojo = problema. |
| 33 | INV-33 | 🟢 P3 | Selector de producto sin buscador y unidad en texto libre | 5 | 12–16 | INV-02 | Encontrar un producto en ≤ 3 s. |
| 34 | INV-26 | 🟡 P2 | Reposición simple: sin máximo, seguridad configurable ni cantidad ya pedida | 6 | 16–24 | INV-12, INV-17 | Resta lo pendiente y explica el cálculo. |
| 35 | INV-34 | 🟢 P3 | Lectura de códigos dependiente del navegador | 6 | 6–8 | Ninguna | Lee EAN-13 en iPhone y Android. |
| 36 | INV-36 | 🔵 P4 | Inteligencia: previsión, desviaciones y pedido automático | 7 | 60–100 | Fases 1–4 | Error de previsión medido y publicado. |

## Las 10 mejoras con mejor relación beneficio/esfuerzo

1. **INV-04** Recepción sin albarán: usar la función que ya existe (6–10 h).
2. **INV-02** Decimales en kg y litros (10–14 h).
3. **INV-12** Stock mínimo que se guarda (4–6 h).
4. **INV-15** Permisos por cargo en el servidor (6–10 h).
5. **INV-06** Conteo que respeta las ventas (14–20 h).
6. **INV-09 + INV-10** Reconciliación de verdad (16–22 h).
7. **INV-18** «Sin coste» en lugar de «€0,00» (4–6 h).
8. **INV-20** Hora local (3–5 h).
9. **INV-21 + INV-24** Textos claros y nombres únicos (3–6 h).
10. **INV-19** Mermas de cocina en el informe (3–5 h).

INV-01, INV-03 e INV-05 no entran en esta lista por su esfuerzo, pero son obligatorias antes de cualquier uso real.
