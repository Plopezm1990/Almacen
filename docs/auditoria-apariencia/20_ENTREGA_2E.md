# 20 · Entrega 2E · Almacén en el móvil

Fecha: 26/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probar en QA y publicar (cada paso con permiso).

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. No hay migraciones: solo cambia la pantalla (`fuente.js` y su copia legible).

Hallazgos: AP-57, AP-58, AP-59, AP-60, AP-61 y AP-99 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

## Resultado frente a lo pedido

El plan pedía: «Empezar a contar en 2 toques. Merma con el formulario arriba».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Empezar a contar en 2 toques | Cuatro botones apilados y un texto largo. Después salía la lista larga y había que descubrir «Contar uno a uno» | 1 «Empezar a contar» → 2 «Todo el local». En el móvil se abre directo «Contar uno a uno» | Chromium a 390 px: 2 toques hasta la casilla de la cantidad |
| Merma con el formulario arriba | El formulario salía debajo del límite de aprobación y de un texto | El formulario sale lo primero, con el foco en «Producto» | Chromium a 390 px: la casilla «Producto» queda a 214 px de arriba (de 844) y tiene el foco |

Más medidas, a 390, 820 y 1440 px, en Órbita:
- Ninguna pantalla desborda en horizontal.
- «Empezar a contar», «−» y «+» miden 48 × 48 px.
- Sin errores en la consola.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-57 Empezar a contar | Sin conteo abierto hay un solo botón principal: «Empezar a contar». Al pulsarlo pregunta «¿Qué vas a contar?» con «Todo el local», «Solo el piso de venta», «Solo el almacén (trastienda)» y «Cancelar». El texto largo se acorta: «Mientras cuentas no ves el stock del sistema. Al terminar verás las diferencias en euros.» |
| AP-58 Uno a uno en el móvil | En el móvil (767 px o menos), al empezar o abrir un conteo sale directo «Contar uno a uno». En el ordenador y la tableta sigue saliendo la lista, con el botón «Contar uno a uno». |
| AP-58 Menos cosas arriba | Dentro de «uno a uno» ya no se repiten el título «Inventario ciego» ni sus botones. El aviso «Almacén congelado» sale la primera vez y luego no, en ese equipo. En la lista sigue saliendo siempre. |
| AP-58 Teclas − y + | Junto a la cantidad hay «−» («Quitar uno») y «+» («Añadir uno»). Suman o restan 1, nunca bajan de 0 y respetan los decimales (2,5 → 3,5). |
| AP-59 Merma arriba | «Registrar merma» abre el formulario lo primero de la pantalla, con el foco en «Producto». Debajo quedan el límite, las mermas por aprobar, la explicación y la lista. |
| AP-99 Límite en una línea | El límite ya no es una casilla arriba. Propietario: «Límite sin aprobación: 50,00 €.» y «Cambiar» (o «Sin límite de aprobación…» y «Fijar límite»). Al pulsar sale la casilla con «Guardar límite», «Quitar límite» y «Cancelar». Encargado: «Límite sin aprobación: 50,00 €. Por encima, la aprueba el Propietario.» El título «Mermas por aprobar» solo sale si hay alguna. |
| AP-60 Recepción | Por pedido hay un solo botón principal: «Recibir». Al pulsarlo pregunta «¿Tienes albarán?» con «Sí, escribir el albarán», «Sí, con una foto», «No, recibir sin albarán» y «Cancelar». El foco va a la primera respuesta. Se quita el párrafo que explicaba los tres botones. Cada respuesta hace lo mismo que el botón de antes. |
| AP-61 Producción | Si la receta no tiene producto de venta, el texto depende de quién mira. Quien puede abrir «Recetas y costes»: «Esta receta no tiene producto de venta. Créalo antes de producir.» y el botón «Crear producto de venta», que lleva allí. El resto (por ejemplo, Cocina): «Esta receta no está lista. Avisa al encargado.», sin botón. |

## Cambios que se ven

- **Empezar a contar en el móvil:** captura `capturas/ap2e-conteo-elegir_orbita_390_propietario.png`.
- **«¿Tienes albarán?» en el móvil:** captura `capturas/ap2e-recepcion-albaran_orbita_390_propietario.png`.

## Archivos

- `fuente.js` y `source-recovery/fuente-recuperado.js`: los mismos cambios en las dos.
  - Piezas nuevas: `esMovilAP2E` y `avisoVistoAP2E`.
  - Cambian: `ConteoUnoAUnoF5E6`, `InventarioCiego`, `Mermas`, `MermasPendientesINV28`, `Recepcion` y `Produccion`.
  - La aplicación pasa a Producción si se puede abrir «Recetas y costes» y cómo ir allí.
- `index.html`: pide `fuente.js?v=ap2e-20261226`.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`: 605 pruebas, 585 activas, 485 de Node.

## Pruebas

- Prueba nueva: `tests/rediseno/ap2e-almacen-movil-contract.mjs`.
  - Monta las piezas de verdad (React y jsdom) en el ordenador y en el móvil.
  - Se escribió primero y falló (36 comprobaciones en rojo). Ahora pasa entera.
- Se ajustaron dos pruebas antiguas al diseño nuevo:
  - `tests/inventario/inv28-merma-aprobacion-ui-runtime.mjs`: los textos del límite y pulsar «Fijar límite» o «Cambiar» antes de escribir.
  - `tests/inventario/f5e6b-recibir-ui-runtime.mjs`: pulsar «Recibir» y luego «No, recibir sin albarán».
- Se actualizaron las pruebas que vigilan la versión de `fuente.js` (17 archivos).
- Batería: las 551 pruebas activas de Node y PGlite, en verde.

## Lo que no cubre

- En QA-A2 hay que probar con una cuenta de verdad:
  - un conteo en un móvil, de principio a fin;
  - una merma por encima del límite (Encargado) y su aprobación (Propietario);
  - «Recibir» con las tres respuestas;
  - Producción con el cargo «Cocina» (sin botón) y con el Encargado (con botón).
- «Aviso visto» se guarda en el navegador. Si se borran los datos del navegador, vuelve a salir una vez.
- El plan decía llevar el límite de mermas a Configuración. Se hizo lo que pide AP-99: enseñar solo el valor y «Cambiar». Así no se esconde un ajuste que el Propietario usa en esta pantalla.

## Horas

Previstas: 18. Hechas: unas 12, con las pruebas. Quedan unas 2 para la prueba en QA-A2.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar.

## Siguiente paso

1. Probar en QA-A2 (con permiso), junto con lo que falta de la 1A a la 2D y el cargo «Cocina».
2. Publicar (con permiso).
3. Seguir con la 2F «Menú Más».
