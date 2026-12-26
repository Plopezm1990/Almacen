# 01 · Resumen ejecutivo

Auditoría de apariencia de L&A Suite. 26/12/2026. Versión `2d36e4ef`. Hecha en local, con datos inventados.

## Estado general: 5,1 sobre 10

**La base es buena.** El programa cabe en todas las pantallas, se ve el foco y ningún botón es demasiado pequeño. Cada empresa puede tener su aspecto y casi siempre se lee.

**Lo que falla son las tareas con prisa.** Cobrar en el móvil, leer una comanda y cerrar la caja cuestan más de lo que deberían. Y al imprimir hay fallos serios.

Se encontraron **109 hallazgos**: 7 críticos, 36 altos, 52 medios y 14 bajos.

## Nota por área

La nota es un juicio nuestro, apoyado en las medidas.

| Área | Nota | Por qué |
|---|---|---|
| Motor y editor de apariencia | 7 | Potente y con vuelta atrás. No avisa de colores confusos |
| Accesibilidad | 6 | Buena base: foco, zoom y tamaños. Fallan nombres, contraste del menú y Facturas |
| TPV | 4 | Rápido con ratón. En el móvil, demasiado arriba y sin cuenta a la vista |
| Cocina | 3 | Letra pequeña, códigos y sin tiempos |
| Caja | 4 | El cierre está en Cocina |
| Inventario | 7 | «Hoy en el almacén» y el conteo uno a uno son un buen ejemplo |
| Móvil | 5 | Todo cabe, pero hay que bajar mucho |
| Tablet | 5 | El menú se lleva un tercio |
| Textos | 5 | Mezcla frases claras con jerga |
| Coherencia | 5 | Mismas piezas, distintos nombres, fechas e importes |
| Papel | 4 | Ticket en blanco, hoja en blanco y tabla repetida |
| Velocidad de carga | 7 | 2,7 s en un móvil barato con 4G |
| Código CSS | 4 | 839 `!important` |

## Los 10 problemas más graves

| | Problema | Id |
|---|---|---|
| 1 | El ticket reimpreso desde el historial sale cortado o en blanco | AP-01 |
| 2 | No se ven las cifras de «Total del mes» en siete diseños | AP-02 |
| 3 | En el móvil no se ve la cuenta al añadir productos | AP-04 |
| 4 | En el móvil solo caben dos productos en pantalla | AP-03 |
| 5 | La comanda enseña códigos y no dice mesa ni espera | AP-05 |
| 6 | La comanda va a 12 px | AP-06 |
| 7 | La caja se cierra desde Cocina | AP-07 |
| 8 | La barra del móvil marca una pantalla que no es | AP-10 |
| 9 | Sale un error en inglés en Caja y TPV | AP-12 |
| 10 | Sin conexión, TPV y Cocina no avisan | AP-28 |

## Las 10 mejoras que más dan por menos

| | Mejora | Horas | Id |
|---|---|---|---|
| 1 | La tablet gira | 0,5 | AP-18 |
| 2 | El cajero llega a Caja con un toque | 0,5 | AP-29 |
| 3 | Se ven las cifras del mes | 1 | AP-02 |
| 4 | Desaparece la falta de axe más repetida | 1 | AP-13 |
| 5 | Se ve el calendario en oscuro | 1 | AP-17 |
| 6 | Se lee el menú en cinco diseños | 1 | AP-14 |
| 7 | El móvil dice bien dónde estás | 2 | AP-10 |
| 8 | Fuera el error en inglés | 2 | AP-12 |
| 9 | Botones sin palabras partidas | 2 | AP-21 |
| 10 | El ticket sale siempre | 4 | AP-01 |
| | **Total** | **15** | |

## El plan, en corto

23 entregas pequeñas y 479,5 horas de una persona de desarrollo. La fase 1 son 49 horas y arregla lo que falla. Ver el documento 11.

## Lo que no se ha podido comprobar

- Cobrar una mesa y cerrar una caja de principio a fin. Hace falta la cuenta de pruebas de QA.
- La consola de la plataforma y el panel VERI*FACTU, por la misma razón.
- El QR en una impresora de 80 mm.
- Un lector de pantalla real y aparatos reales.
- Qué datos manda el servidor a cada cargo. Los cargos se simularon.
- Revo, Ágora, Glop y CoverManager: no hay documentación pública sobre su apariencia.

## Decisiones para el propietario

1. **¿Se hace ya la fase 1?** Recomendamos que sí.
2. **¿Se quedan los 9 diseños?** Ya se decidió que sí. Recomendamos mantenerlos, con una portada igual de útil en todos.
3. **¿El modo oscuro es de la empresa o de cada equipo?** Recomendamos por equipo, y que la empresa pueda apagarlo.
4. **¿Qué puede cambiar cada empresa?** Recomendamos seguir con los seis colores y el logo. Los colores de bien, ojo y mal, fijos.
5. **¿Pasa el cierre de caja a la pantalla Caja?** Recomendamos que sí.
6. **¿Se crea el cargo «Cocina»?** Recomendamos que sí.
7. **¿La app instalada lleva el nombre de cada empresa?** Recomendamos dejarlo para el final.
8. **¿Qué texto lleva el ticket mientras no haya factura oficial?** Lo tiene que decir el gestor.
