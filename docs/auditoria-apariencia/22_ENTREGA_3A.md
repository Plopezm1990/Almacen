# 22 · Entrega 3A · Nombres, dinero y fechas

Fecha: 26/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla. Cada paso necesita permiso.

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. No hay migraciones: solo cambia la pantalla (`fuente.js` y su copia legible).

Hallazgos: AP-31, AP-32, AP-33 y AP-64 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

## Resultado frente a lo pedido

El plan pedía: «Lista única de nombres. Buscar «€2», «2026-», «(s)» en 45 pantallas: 0 casos».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Lista única de nombres (AP-31) | Cada pantalla tenía hasta 4 nombres: uno en el menú, otro en Órbita, otro en los permisos por cargo y otro en el editor de pantallas | Una sola lista (`NOMBRES_PANTALLA_AP3A`, 46 pantallas). El menú, Órbita, los permisos y el editor leen de ella | Prueba nueva (N1 a N4) y la prueba del glosario |
| Importes con el € delante («€2,50») | 22 pantallas | 0 | Chromium, 45 pantallas, Órbita a 1440 y 390 px y Claro a 1440 px |
| Importes de 4 cifras o más sin punto de miles («1066,53») | 4 pantallas | 0 | Igual |
| Fechas como «2026-12-26» | 10 pantallas | 0 | Igual |
| Plurales con «(s)» o «(es)» | 13 pantallas | 0 | Igual |
| «3 unidad» o «2 unidad vendidas» | sí había | 0 | Igual |

En las tres pasadas no hubo errores en la consola.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-31 Nombres | Una lista única con el nombre de cada pantalla. Se usa en el menú, en las pestañas de Órbita, en los permisos por cargo, en el editor de pantallas y en los títulos. Dos títulos cambian para coincidir con el menú: «Recepción de mercancía» pasa a «Recepción» y «Resumen de almacén» pasa a «Hoy en el almacén», como pide el glosario ([06](06_TEXTOS_Y_GLOSARIO.md)). |
| AP-32 Importes | Todos los importes salen como en España: «2,50 €», «1.066,53 €» y «−2,00 €». El símbolo va detrás, con un espacio que no se parte. Hay punto de miles y el signo menos es el de verdad. Se cambiaron unos 300 sitios. |
| AP-33 Fechas | En las listas: «26 dic 2026». En papel (tickets): «26/12/2026». La semana de Turnos: «21-27 dic» o «29 dic - 4 ene». La hora de los datos guardados se lee en la hora de Madrid. |
| AP-64 Plurales y unidades | «1 producto ajustado», «3 productos ajustados» y «2 albaranes», sin «(s)». Unos 85 textos. La unidad también concuerda: «1 caja» y «3 cajas». Las unidades cortas («kg», «ud», «l») no cambian. |

Al arreglar los plurales salió otro fallo, y también se arregló. Con un solo proveedor, el aviso de proveedores por revisar decía «1 proveedor se dieron de alta…». Ahora dice «1 proveedor se dio de alta… y está pendiente de revisar».

## Cambios que se ven

- **Caja en el móvil (Órbita):** capturas `capturas/ap3a-caja_orbita_390_propietario.png`. El día operativo sale como «26 dic 2026».
- **Turnos en el ordenador (Claro):** captura `capturas/ap3a-turnos_claro_1440_propietario.png`. La semana sale como «21-27 dic» y en el menú se lee «Hoy en el almacén».

## Archivos

- `fuente.js` y `source-recovery/fuente-recuperado.js`: los mismos cambios en las dos.
  - Piezas nuevas: `milesAP3A`, `eurAP3A`, `mesCortoAP3A`, `partesFechaAP3A`, `fechaListaAP3A`, `fechaPapelAP3A`, `semanaAP3A`, `plAP3A`, `unidadAP3A`, `NOMBRES_PANTALLA_AP3A` y `nombrePantallaAP3A`.
  - Cambian los textos de importes, fechas y plurales de casi todas las pantallas.
- `index.html`: pide `fuente.js?v=ap3a-20261226`.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`:
  - 608 archivos en el inventario;
  - 587 pruebas activas;
  - 487 pruebas activas de Node;
  - 15 utilidades.

## Pruebas

- Prueba nueva: `tests/rediseno/ap3a-nombres-dinero-fechas-contract.mjs`. Se escribió primero y falló.
  - D: importes.
  - F: fechas.
  - P: plurales y unidades.
  - N: nombres.
  - También busca en todo el código si queda algún «€» delante de un importe o algún «(s)» en un texto. Ahora pasa entera.
- Utilidad nueva: `tests/helpers/ap3a-formatos-global.mjs`. Algunas pruebas antiguas copian trozos de `fuente.js` y los ejecutan aparte. Estos trozos ahora usan las piezas nuevas, y la utilidad se las da. La usan 16 pruebas.
- Pruebas antiguas actualizadas: 26 esperaban el texto viejo, como «€12,50», «€-2.00», «proveedor(es)» o el nombre de pantalla escrito a mano. Se cambió lo que esperan, no el programa, porque el cambio de texto es justo lo que pide esta entrega.
- Se actualizaron las pruebas que vigilan la versión de `fuente.js`.
- Batería: las 553 pruebas activas de Node y PGlite, en verde.

## Lo que no cubre

- Los textos que se guardan en la base de datos no cambian. Lo ya guardado se queda como estaba, por ejemplo el detalle de la auditoría de días anteriores. Lo nuevo se guarda con el formato nuevo.
- Los CSV y los archivos para la gestoría no cambian. Siguen con el punto decimal que leen los programas de contabilidad.
- Mensajes de error y ayudas: son la entrega 3B.
- Hay que mirarlo en QA-A2 con datos de verdad, sobre todo Caja, Libro de IVA y Resultados.

## Horas

Previstas: 18. Hechas: unas 17, con las pruebas. Queda 1 para la prueba en QA-A2.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar.

## Siguiente paso

1. Entrega 3B: mensajes y ayudas.
2. Probar en QA-A2 (con permiso), junto con lo que falta de la 1A a la 2F y el cargo «Cocina».
3. Publicar (con permiso).
