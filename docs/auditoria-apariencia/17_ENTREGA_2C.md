# 17 · Entrega 2C · Cocina y conexión

Fecha: 26/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla (cada paso con permiso).

Todo se midió en este equipo, en modo local, con datos inventados («Café Demo»). No se tocó QA ni producción. Las comandas de la Cocina se simularon dentro del navegador: el modo local no tiene comandas. Para ver la franja de conexión y la hora de los datos, se simuló una sesión en la nube y se cortó la red del navegador.

Hallazgos: AP-05 (la comanda no dice mesa ni minutos), AP-06 (el plato se lee mal de lejos), AP-26 (un «Reimprimir» por línea y «Recibida» pequeño), AP-27 (frase técnica y estados en mayúsculas), AP-28 (sin aviso al perder la red), AP-53 (platos sin estación sin salida) y AP-54 (no se sabe de cuándo son los datos).

## Resultado frente a lo pedido

El plan pedía: «Comanda con mesa y minutos. Plato a 20 px. Cortar la red y ver la franja».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Comanda con mesa y minutos | «NUEVA · Cocina» y debajo «Pedido 000000000031 · 2026-12-26T17:26:41.739Z» | «Mesa 4 · hace 6 min». La cabecera se pone ámbar a los 10 min y roja a los 15. El código del pedido pasa a «Detalle» | Cocina con 4 comandas de 2, 6, 12 y 17 min, en los 9 diseños a 1440, 820 y 390 px |
| Plato a 20 px | «Bocadillo de jamón ibérico con tomate · 2» a 13 px, y «Nota: Sin tomate» en gris pequeño | «2 × Bocadillo de jamón ibérico con tomate» a 20 px en negrita. La nota, a 18 px sobre fondo ámbar | Tamaño de letra calculado por Chromium: 20 px y 18 px en los 9 diseños. Con «Letra grande», 26 px y 22 px |
| Cortar la red y ver la franja | Nada cambiaba: se podía seguir pulsando sin saber que no se guardaba | Franja fija arriba: «Sin conexión. Puedes mirar, pero no se guarda.» Al volver la red: «Conexión recuperada.» durante 4 segundos | Red cortada y devuelta con Playwright en Claro, Órbita y Pase, a 1440 y 390 px |

Más medidas:
- «Recibida» mide 56 px de alto y ocupa todo el ancho de la comanda (antes, 44 px y pequeño a la derecha). En los 9 diseños.
- Un solo «Reimprimir» por comanda, dentro de «⋯». Antes había uno por cada línea.
- Los desplegables «⋯» y «Detalle» miden 44 px de alto: se tocan bien con el dedo.
- La franja no tapa la cabecera de la app. En el móvil el texto ocupa dos líneas (62 px) y el contenido baja esos 62 px.
- Ningún tamaño desborda en horizontal.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-05 Mesa y minutos | La cabecera de cada comanda dice la mesa y el tiempo: «Mesa 4 · hace 6 min», «Terraza 2 · hace 12 min» o «Sin mesa · hace 17 min». Los minutos avanzan solos cada 15 segundos. Ámbar a partir de 10 min y rojo a partir de 15. |
| AP-05 Avisos configurables | En «Mostrar gestión avanzada» hay una tarjeta nueva, «Avisos de tiempo», con «Ámbar a partir de (min)» y «Rojo a partir de (min)». Se guarda en este equipo y para este local. Acepta de 1 a 240 minutos, y el rojo tiene que ser mayor que el ámbar. |
| AP-05 Código del pedido | El código del pedido y la hora exacta pasan a «Detalle», un desplegable al final de la comanda. Ya no sale la fecha en formato técnico. |
| AP-06 Plato | Cada línea dice «2 × Bocadillo de jamón» a 20 px en negrita. La nota va debajo, a 18 px, sobre fondo ámbar. Un plato anulado sale tachado y con la marca «ANULADO». |
| AP-06 Letra grande | Botón «Letra grande» en la tarjeta de comandas: plato a 26 px, nota a 22 px y cabecera a 24 px. Se recuerda en este equipo. |
| AP-26 Reimprimir y Recibida | Un solo «Reimprimir» por comanda, dentro de «⋯» («Más acciones de la comanda»). «Recibida» va al final, ancho y de 56 px. |
| AP-27 Textos | Se quita la frase «La cocina enruta comandas por estación mediante el servidor. No mueve stock, no cobra ni emite fiscalidad.». Los estados se dicen con palabras: «Nueva», «En marcha» y «Sin estación». Ya no salen PENDIENTE, RECIBIDA, BLOQUEADA ni ALTA. Sale «ANULADO» en lo anulado y «Cambio» en las comandas de cambio. |
| AP-28 Sin conexión | Franja fija arriba, en toda la app: «Sin conexión. Puedes mirar, pero no se guarda.» (fondo marrón oscuro, letra blanca). Al volver la red, «Conexión recuperada.» (fondo verde oscuro) durante 4 segundos. Un lector de pantalla la anuncia sin cortar lo que esté leyendo. Solo sale con sesión en la nube: en el modo local todo se guarda en el equipo. |
| AP-53 Platos sin estación | Arriba de las comandas: «Hay platos sin estación: no se imprimen.». En la comanda: «Sin estación: esta comanda no se imprime.». El encargado o el propietario ven «Elegir estación», que abre la gestión y lleva a «Asignar producto a estación». El resto ve «Avisa al encargado: hay platos sin estación.». |
| AP-54 Hora de los datos | «Actualizado a las 13:19» en Inicio y en Caja (con sesión en la nube) y en la tarjeta de comandas. La Cocina vuelve a leer las comandas sola cada 30 segundos. Si pasan más de 2 minutos sin datos nuevos, avisa: «Hace más de 2 minutos que no llegan datos. Pulsa «Actualizar».». |

## Cambios que se ven

- **Cocina a 1440 px:** captura `capturas/ap2c-cocina-antes-y-ahora_claro_1440_propietario.png`.
- **Cocina a 820 px (tablet):** captura `capturas/ap2c-cocina-antes-y-ahora_orbita_820_propietario.png`.
- **Comparación píxel a píxel** con la versión anterior (Oliva, Claro, Órbita y Pase, a 1440 y 390 px; Inicio, TPV, Caja, Productos y Configuración): ninguna pantalla cambia. Solo hay diferencias de suavizado de letras, de 0 a 1 píxel. Un punto rojo en «Más» que salía en una foto de la versión anterior no salió al repetirla: depende del momento de la foto, no de esta entrega.

## Decisiones

- **La mesa se lee con los permisos que ya había.** La lista de comandas del servidor no trae la mesa. La pantalla la busca aparte: pedido → cuenta → mesa asignada (la última) → nombre de la mesa. Son 3 lecturas por cada carga, solo de las comandas a la vista. No hace falta ninguna migración. Si alguna lectura falla, las comandas siguen saliendo, pero dicen «Sin mesa».
- **No hay estado «Lista».** El plan pedía «Nueva / En marcha / Lista». El servidor solo guarda «pendiente», «recibida» y «bloqueada». No se inventa un estado que no existe. «Bloqueada» se dice «Sin estación». «Lista» pide un cambio en el servidor: queda para otra entrega.
- **Los avisos de tiempo y «Letra grande» se guardan en el equipo.** Así cada cocina puede tener los suyos sin cambiar el servidor. Si hace falta que valgan para toda la empresa, se pasa al servidor más adelante.
- **El aviso de 2 minutos solo en la Cocina.** Inicio y Caja dicen la hora de los datos, pero no se leen solos cada poco. Si tuvieran el aviso, saldría siempre a los 2 minutos.
- **La Cocina deja de leer** mientras la pestaña está escondida, sin red o en mitad de otra operación. Así no gasta datos ni pisa lo que se está haciendo.
- **En el modo local, «Elegir estación» lo ve quien usa el equipo.** En el modo local no hay cargo (no hay sesión). Es la misma regla que ya usa «Anular venta».
- **Pruebas antiguas al día:**
  - `dcocina-recibida-ui-contract.mjs` buscaba «Recibida» antes de las líneas. Ahora va al final de la comanda.
  - `a10-ui.test.mjs` pedía la frase técnica y los textos viejos del bloqueo. Ahora pide los textos nuevos. La regla «la cocina no mueve stock, no cobra ni emite fiscalidad» queda como comentario en el código.
  - `cfg6d-ui-runtime.mjs` pasaba, pero no terminaba: la Cocina montada tiene relojes (cada 15 y 30 segundos). Ahora termina con `process.exit(0)` al acabar.

## Fallo encontrado (no arreglado aquí)

La función del servidor que da las comandas (`abc_listar_comandas_estacion`) las ordena de la más vieja a la más nueva y corta en 100. Un local con más de 100 comandas en la lista dejaría de ver las nuevas. Arreglarlo pide una migración en el servidor, con su prueba y su permiso. Queda anotado para la entrega de servidor.

## Archivos

- `fuente.js` y su copia legible `source-recovery/fuente-recuperado.js`, con los mismos cambios:
  - la franja de conexión (`FranjaConexionAP28`);
  - la línea «Actualizado a las…» (`LineaActualizadoA54`);
  - las reglas de mesa, minutos, estados y hora;
  - la lectura de la mesa (`mesasDeComandasAP05`);
  - la comanda nueva;
  - los avisos de tiempo, «Letra grande» y «Elegir estación»;
  - la lectura cada 30 segundos.
- `la-apariencia.css`: bloque «AP-2C», al final. La franja, la cabecera con sus colores, plato y nota, «Letra grande», «Recibida» de 56 px y los desplegables de 44 px.
- `index.html`: versiones nuevas (`ap2c-20261226`) de `la-apariencia.css` y `fuente.js`.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`: 600 pruebas, 580 activas, 481 de Node.

## Pruebas

- Prueba nueva: `tests/rediseno/ap2c-cocina-conexion-contract.mjs`.
  - Se escribió primero y falló (40 comprobaciones en rojo).
  - Ejecuta de verdad las reglas de mesa, minutos, estados y hora.
  - Ejecuta la lectura de la mesa con un servidor falso: la asignación más reciente gana, son 3 lecturas, no lee nada sin comandas y no rompe si una lectura falla.
  - Cada ajuste posterior empezó con su comprobación en rojo: «Elegir estación» en modo local, y el hueco de la franja (que mida lo que mide y dure mientras se ve).
  - Ahora pasa entera.
- Se actualizaron las pruebas que vigilan versiones y huellas: 17 archivos con la versión, y `p01-capas-y-migraciones-contract.mjs` con la huella de `la-apariencia.css`.
- axe-core (WCAG 2.0, 2.1 y 2.2 A y AA) en la Cocina con 4 comandas: 0 avisos graves o críticos en los 9 diseños, a 1440 y a 390 px.
- Batería: las 546 pruebas activas de Node y PGlite, en verde. La primera vuelta dio 543. Faltaban 3 ajustes:
  - `d19c-aviso-modo-local-no-guarda-contract.mjs` quiere el aviso del modo local justo antes del aviso de cambios. La franja se puso delante de los dos, no en medio.
  - `a10-route-recovery-regression.mjs` pide la frase «Esta asignación no reenvía automáticamente la comanda existente.». Es cierta: asignar la estación no reenvía la comanda bloqueada. Ahora sale en la tarjeta «Asignar producto a estación», precedida de «Vale para las comandas nuevas.».
  - `componentes-orbita-contract.mjs` pide que cada variable `--la-*` esté declarada o anotada como variable que pone la app. Se anota `--la-franja-alto`.
- Dos de PGlite necesitan la variable `A09_PGLITE_PACKAGE_ROOT` apuntando a `tests/f3/a09/node_modules/@electric-sql/pglite`. La de Netlify necesita compilar antes (`node .github/scripts/build-netlify-publish.mjs`).

## Lo que no cubre

- Las comandas se simularon en el navegador. En QA hay que verlo con comandas de verdad: una con mesa, una sin mesa (venta en barra), una de cambio, una anulada y una sin estación.
- La mesa se lee con 3 lecturas al servidor. En QA hay que comprobar que llega también con un cargo que no sea el propietario (por ejemplo Camarero/a o Encargado).
- La franja se probó cortando la red del navegador. En QA hay que probarla quitando el wifi de una tablet de verdad.
- La lectura cada 30 segundos se probó en local. En QA hay que dejar la Cocina abierta unos minutos y ver que las comandas nuevas llegan solas.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar. Los avisos de tiempo y «Letra grande» guardados en los equipos dejan de usarse y no molestan.

## Siguiente paso

1. Probar en QA-A2 (con permiso), junto con la 1A, la 1B, la 2A y la 2B.
2. Publicar (con permiso).
3. Seguir con la entrega 2D (Caja, fichar y cargos).
