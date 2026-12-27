# 26 · Entrega 4A · Colores con sentido

Fecha: 27/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla. Cada paso necesita permiso.

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. No hay migraciones: cambian la pantalla (`fuente.js` y su copia legible) e `index.html`.

Hallazgos: AP-37, AP-38, AP-39, AP-76 y AP-104 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

## Resultado frente a lo pedido

El plan pedía: «Color de empresa granate: 0 zonas en verde fijo. Cifras normales en color de texto».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| 0 zonas en verde fijo con la empresa en granate | 3 zonas en Claro, Oliva, Ascua y Pase: «Sala / restaurante» en el TPV, «A ingresar en Hacienda» en el Libro de IVA y el filtro «Todas» en Recetas. 1 en Órbita (el filtro «Todas») | 0 zonas en los 5 diseños medidos | Chromium a 1440 px, colores granate. Se cuentan los elementos del contenido con fondo o letra en el verde fijo `#123B2D` |
| Cifras normales en color de texto | «Margen» y «Margen del mes» en el color de la empresa. En Órbita, el coral de la marca se leía como un error | «Margen» en color de texto, y en rojo solo si es negativo | Chromium, Panel de dirección en Órbita a 390 px |
| Bien en verde, mal en rojo | 16 parejas «bien o mal» usaban el color de la empresa para «bien». Con una marca roja o coral, «bien» y «mal» se parecían | Bien en verde, vigilar en ámbar, mal en rojo, en todos los diseños | Prueba de contrato: no queda ninguna pareja con el color de la empresa |

El menú oscuro fijo (barra lateral y cabecera del móvil) no cambia: se decidió así en su día. Las cabeceras de las tablas que se imprimen siguen en verde oscuro hasta la entrega 4E (papel).

En las pasadas no hubo errores en la consola.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-37 Verde fijo | «Venta rápida» y «Sala / restaurante» en el TPV, y los filtros de Productos, Recetas («Todas») y Saldo de almacén, usan el aspecto «elegido» de la 3C: fondo suave del color de la empresa, borde de 2 px y negrita. Así sigue habiendo un solo botón principal por pantalla. Las tarjetas de total («Total del mes» en Facturas, «A ingresar en Hacienda» en el Libro de IVA y la de Producción) van en el color de la empresa, con su letra de contraste. Se quitó el gris verdoso `#9CB6A9` de esas tarjetas. |
| AP-38 Colores de estado | Las cifras con sentido usan verde para bien, ámbar para vigilar y rojo para mal: diferencias de conteo, entradas y salidas, efecto de un ajuste, «Trabajando» en el fichaje, albarán «Dado de entrada», producción completada, APPCC conforme, beneficio y caja a 30 días. «Margen» va en color de texto y en rojo solo si es negativo. Las chapas de error ya llevaban icono y palabra (1B). |
| AP-39 Resultados | La comparación con el periodo anterior lleva «▲» si sube y «▼» si baja. El color dice si es bueno: en gastos, subir es malo y sale en rojo. La flecha no se lee en voz alta; el lector de pantalla ya dice «+» o «−». |
| AP-76 Fondo de las chapas | El fondo se hacía pegando «22» detrás del color. Con los colores del tema («var(--c-red)22») eso no es un color, y la chapa salía sin fondo. Ahora cada color usa su pareja suave: rojo suave, ámbar suave, verde suave o el suave de la empresa. Reconciliación usa el fondo de cada estado. |
| AP-104 Sin nóminas | Si no hay nóminas en el mes, «Personal sobre ventas» (Panel de dirección) y «% sobre ventas del mes» (Nóminas) dicen «Sin nóminas este mes» en gris, no «0,00 %» en color de alerta. |

## Cambios que se ven

- **TPV en granate (Claro):** captura `capturas/ap4a-venta_claro-granate_1440_propietario.png`. «Sala / restaurante» elegido con el granate suave y borde. Antes, verde oscuro.
- **Libro de IVA en granate (Claro):** captura `capturas/ap4a-libroiva_claro-granate_1440_propietario.png`. «A ingresar en Hacienda» en granate. Antes, verde oscuro.
- **Resultados (Órbita, móvil):** captura `capturas/ap4a-resultados_orbita_390_propietario.png`. «▼ −370,95 € vs. 1–27 nov» en rojo y «▲ +791,05 €» en verde.
- **Panel de dirección (Órbita, móvil):** captura `capturas/ap4a-direccion_orbita_390_propietario.png`. «Sin nóminas este mes» en gris. «Beneficio estimado» negativo en rojo.

## Archivos

- `fuente.js` y `source-recovery/fuente-recuperado.js`: los mismos cambios en las dos.
  - Piezas nuevas: `estiloElegidoAP4A` (opción elegida), `fondoSuaveAP4A` (fondo de la chapa) y `flechaVariacionAP4A` (flecha de Resultados).
  - TPV, Productos, Recetas y Saldo de almacén: aspecto «elegido».
  - Facturas, Libro de IVA y Producción: tarjeta de total en el color de la empresa.
  - Colores de estado en Panel de dirección, Nóminas, Resultados, fichaje, albaranes, producción, APPCC, conteo, movimientos y ajustes.
  - Chapas (`Pill2`) y Reconciliación con fondo suave válido.
- `index.html`: pide `fuente.js?v=ap4a-20261227` y `la-apariencia.css?v=ap4a-20261227`. La hoja no cambia; solo su versión.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`:
  - 612 archivos en el inventario;
  - 591 pruebas activas;
  - 491 pruebas activas de Node.

## Pruebas

- Prueba nueva: `tests/rediseno/ap4a-colores-con-sentido-contract.mjs`. Se escribió primero y falló (21 fallos). Después se añadió la comprobación de «Margen», que también falló antes del arreglo.
  - E: piezas, copia legible igual y versión en `index.html`.
  - V: el verde fijo solo queda en el menú, la cabecera del móvil y las tablas que se imprimen; aspecto «elegido» en el TPV y los filtros; tarjetas de total en el color de la empresa.
  - S: ninguna pareja «bien o mal» con el color de la empresa; «Trabajando», confirmado, completado y conforme en verde; beneficio, caja y margen.
  - R: flecha «▲» o «▼» en Resultados, tono «bien» en verde.
  - P: chapa montada de verdad con fondo válido y fondo de Reconciliación.
  - N: «Sin nóminas este mes» en gris en las dos pantallas.
- Pruebas antiguas actualizadas: 3. Se cambió lo que esperan, no el programa, porque es justo lo que pide esta entrega.
  - Resultados (`tests/rediseno/h59-resultados-contract.mjs`) espera ahora «▲ +50 % vs. 1–31 oct».
  - Historial de producto (`tests/inventario/inv13-paso5b-pantallas-runtime.mjs`) espera la entrada en verde.
  - Fichas (`tests/inventario/inv13-recetas-fichas-ui-runtime.mjs`) monta también las piezas nuevas de la chapa y del filtro elegido.
- Se actualizaron las pruebas que vigilan la versión de `fuente.js` y de `la-apariencia.css`.
- Batería: las 557 pruebas activas de Node y PGlite, en verde. Dos pruebas de PGlite buscaban su librería en una carpeta temporal que ya no existía; se les indicó la copia que hay en el repositorio. No cambia nada de esas pruebas.

## Lo que no cubre

- Quedan cifras sueltas en el color de la empresa que no son de estado, como «IVA repercutido». Se leen bien porque no dicen «bien» ni «mal». Se pueden pasar a color de texto más adelante.
- Las cabeceras de las tablas que se imprimen siguen en verde oscuro. Las cambia la 4E (papel) con el color de papel de la empresa.
- Se midieron Claro, Oliva, Ascua, Pase y Órbita. Los otros cuatro diseños usan las mismas piezas.
- Hay que mirarlo en QA-A2 con datos de verdad, sobre todo Resultados con varios meses.

## Horas

Previstas: 14,5. Hechas: unas 12, con las pruebas. Quedan 2,5 para la prueba en QA-A2.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar.

## Siguiente paso

Entrega 4B · Editor más claro.
