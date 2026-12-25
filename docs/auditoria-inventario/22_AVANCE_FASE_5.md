# Avance de la fase 5 del inventario

Empezada el 25/12/2026. Plan: [21_PLAN_FASE_5.md](21_PLAN_FASE_5.md).

| Entrega | Tarea | Qué cambia | Estado |
|---|---|---|---|
| 1 | [INV-33](11_ERRORES_Y_RIESGOS.md#inv-33) (unidad), con el arreglo INV-37 | La unidad se elige de una lista; las formas equivalentes se tratan como la misma; aviso para revisar los productos antiguos. Sin aviso rojo al recibir un albarán | **Publicada en producción el 25/12/2026**: migración (16 de 16) y programa (PR 303 y 304) |
| 2 a 6 | | | Sin empezar |

## Entrega 1 · INV-33: unidades

**Antes.** La unidad era texto libre. `KGR` no se reconocía como kilos, y los productos creados desde un pedido, un
conteo o un albarán nunca recibían decimales, ni siquiera con `kg`. «Fusionar» y los traspasos comparaban la unidad
letra a letra.

**Ahora, en el programa:**

- **Lista cerrada**: unidad, kg, g, litro, ml, caja, botella, paquete, saco y bote. «Otra…» permite escribir. Está en
  Nuevo producto, Editar, Pedidos, Inventario ciego y Albaranes. «Unidad del contenido» tiene su propia lista, con cl.
- **Equivalencias**: `ud`, `uds` y `unidad`; `KGR`, `kgs`, `kilo` y `kg`; `l`, `lt` y `litro`. Valen al importar CSV,
  leer albaranes, traspasar y fusionar.
- **Decimales**: un producto nuevo en kilos o litros los admite, venga de donde venga, salvo que se desmarque. Los gramos y ml siguen
  igual.
- **Lo antiguo no cambia solo.** Productos avisa: «2 productos en kilos o litros no admiten decimales · 1 producto con
  una unidad poco clara [Revisar]». La ventana enseña cada cambio («KGR → kg», «Decimales: No → Sí»). `CA → caja` sale
  sin marcar. «Dejar como está» lo recuerda y no vuelve a preguntar.
- **El stock no se convierte ni se toca.** El cambio se confirma en el servidor antes de verse como hecho.

**En la base**, la migración `20261228100000_inv33_unidades_equivalentes.sql` cambia «Fusionar»:

- compara las unidades por su equivalencia, así que `KGR` se fusiona con `kg` y `ud` con `unidad`;
- se niega con `destino_sin_decimales` si una cantidad con decimales fuese a entrar en un producto que no los admite.

Se deshace con `supabase/production-migrations/inventario-fase5/R33_deshacer_inv33_unidades_equivalentes.sql`.

### Orden y efectos al publicar

- El programa funciona sin la migración: solo «Fusionar» seguiría negándose entre formas distintas.
- Después de aplicarla, el POSTFLIGHT de la entrega 3 de la fase 4 dará una huella distinta en
  `inv35_fusionar_productos`. Es lo esperado.
- Paquete de producción preparado el 25/12/2026, junto con INV-37:
  `supabase/production-migrations/inventario-fase5/README.md`, sección «Entrega 1 · Paquete para producción».
  Lleva comprobación previa y posterior (solo lectura). Se ensayó en una copia local de producción: aplicar,
  comprobar 16 de 16, negarse a repetir, deshacer y volver a aplicar con la estructura idéntica. La comprobación
  previa en producción (solo lectura) da todo `true`.
- **Aplicado en producción el 25/12/2026** con la autorización del propietario: versión `20261225074924`,
  comprobación posterior 16 de 16, recuentos sin cambios y sin avisos de seguridad nuevos. Detalle en el README del
  paquete, «Aplicación en producción».

### Publicación del programa (25/12/2026)

Con la autorización del propietario, después de la migración.

- PR 303 (rama → `main`): 9 comprobaciones en verde. Fusionada.
- PR 304 (`main` → `release`): 40 comprobaciones en verde, incluidas `gate-final` y `node-y-postgres`. Fusionada.
- **La web de producción sirve `fuente.js?v=inv33p1-20261225` e `inventario-motor-stock-v1.js?v=inv37p1-20261225`.**
  Los dos archivos son idénticos a los de `release`. `index.html` solo se diferencia en el script que Netlify añade
  por su cuenta.
- Carga en Chromium sin sesión: la pantalla de entrada sale bien y el motor nuevo está cargado. Hay un solo error en
  la consola: la política de seguridad bloquea un script en línea dentro de un marco (`about:srcdoc`) de la barra que
  Netlify inyecta. No es del programa: ni `index.html` ni `fuente.js` crean ese marco.
- `main` queda un commit por detrás de `release`: la fusión de la PR 304. Se iguala con la próxima PR de la rama a
  `main`.

**Qué verá el Propietario:** al abrir Productos puede salir el aviso para revisar productos en kilos o litros sin
decimales, o con una unidad poco clara. Nada cambia hasta que lo confirma en la ventana de revisión. Al recibir un
albarán ya no debería salir el aviso rojo de «movimientos de stock». Los equipos que guardan apuntes provisionales de
versiones anteriores los limpian solos al sincronizar.

### Pruebas

- `tests/inventario/inv33-unidades-ui-runtime.mjs`: reglas, altas, CSV, albarán, selector y revisión.
- `tests/inventario/inv33-unidades-pglite-contract.mjs`: la fusión en la base, 110 formas de escribir la unidad con el
  mismo resultado en el programa y en el servidor, deshacer y volver a aplicar.
- Las dos se vieron fallar antes de programar.
- Navegador (Chromium, programa construido como en Netlify, sin conexión, datos inventados), a 1280 px; la ventana de
  revisión, también a 390 px. Se cambiaron dos productos, un tercero sin marcar quedó igual y el stock no varió.
  Al dar de alta desde un pedido aparece la lista.
- Batería completa de pruebas sin base real: 535 de 535 en verde.

### Aplicación y prueba en QA (25/12/2026)

**Aplicación.** Antes de aplicar, la huella de «Fusionar» en QA era la de INV-35b (`aa736e…`). La migración se aplicó
con su comprobación previa y posterior. QA la registró como `20261225063609 inv33_unidades_equivalentes`: el número
es la hora de aplicación, no el del fichero. Después:

- la huella de «Fusionar» es `a32e17242beae780be0c0baddc6c6a18`;
- `KGR` y ` Ud. ` dan `kg` y `unidad`; `CA` se queda igual, porque en la base no se cambia sola;
- la función nueva no la puede llamar nadie desde fuera; «Fusionar» la sigue llamando solo una cuenta con sesión.

**Prueba en el navegador.** Hecha en QA-A2 como Propietario. La cuenta de pruebas se reactivó solo para la prueba y se
desactivó al terminar: bloqueada, sin sesiones, con el perfil y la membresía inactivos. La web se construyó desde esta
rama y no hubo peticiones a producción.

Se dieron de alta desde la pantalla dos productos sin decimales: «QA33 Harina vieja» (kg) y «QA33 Aceite viejo»
(litro). A «Harina vieja» se le puso a mano la unidad `KGR` en la base, para que fuese como los productos de producción.

| # | Paso | Resultado |
|---|---|---|
| 1 | Albarán nuevo con un producto nuevo, «Precio por kilo», unidad escrita `KGR` en «Otra…» y 1,5 kilos | El campo pasó a `kg`. El servidor aceptó la entrada: producto en kg, con decimales y 1,5 kg en el almacén |
| 2 | Lo mismo con el programa publicado hoy (`inv13p8`) | El servidor rechazó la entrada con `precision_cantidad_excedida`: el producto nace sin decimales. Es el fallo que arregla esta entrega |
| 3 | Fusionar el producto de 1,5 kg dentro de «Harina vieja» (`KGR`, sin decimales) | El servidor respondió `destino_sin_decimales`, no `unidades_distintas`. Salió el mensaje «El producto que se queda no admite decimales…» y no cambió nada |
| 4 | Productos → aviso | «4 productos en kilos o litros no admiten decimales». La ventana enseñó «KGR → kg» y «Decimales: No → Sí» |
| 5 | Cambiar solo «Aceite viejo» | Confirmado en el servidor: decimales sí, 3 cifras. Los demás no cambiaron |
| 6 | «Dejar como está» en uno | Quedó guardado y no volvió a salir |
| 7 | Fusionar «Harina vieja» (`KGR`, sin stock) dentro del producto de 1,5 kg (`kg`) | Hecho. «Harina vieja» queda eliminada y apunta al otro. El stock sigue en 1,5 kg |
| 8 | Ventana de revisión a 390 px | Sin desbordes |

**QA-A1 sin cambios:** mismo stock (`cabe32…`), los mismos 1.588 movimientos y la misma lista de productos aparte de
los seis «QA33». QA-A2 tiene 3 movimientos más, las entradas de los albaranes de prueba.

**Datos de prueba que quedan en QA-A2:** seis productos «QA33 …», uno eliminado por la fusión, y tres albaranes
`QA33-ALB-…`. El albarán que rechazó el servidor no se guardó. Dos de los productos se crearon con el programa publicado, para comparar, y siguen sin decimales.

### Hallazgos que ya existían (no son de esta entrega)

Salieron igual con el programa publicado hoy. El primero ya tiene arreglo (INV-37, abajo); los otros dos siguen igual.

1. **Aviso rojo tras dar entrada a un albarán con un producto nuevo**: «Un cambio no se ha podido guardar (movimientos
   de stock)». La entrada sí queda registrada en el servidor. Pasa también en producción. **Arreglado (INV-37) y
   probado en QA-A2; sin publicar.**
2. **Error al guardar la lista de productos** en ese mismo momento: `abc_productos_conflicto_alta`. Se repite y luego
   se guarda bien.
3. **El stock de la lista sale con punto**: «1.5 kg» en lugar de «1,5 kg». La ventana de fusionar lo escribe bien.
   Encaja en la entrega 2 (detalles).

### INV-37: el aviso rojo al recibir un albarán (25/12/2026)

**Qué pasaba.** Al dar entrada a un albarán, el programa apunta primero la entrada en el equipo (un movimiento
provisional) y luego la confirma en el servidor, que guarda la suya. El apunte provisional se hacía sin la empresa.
Al subirlo al historial antiguo de movimientos, la subida lo rechazaba («movimiento sin empresa y local») y salía el
aviso rojo. Pasa con cualquier albarán o pedido recibido, tenga producto nuevo o no.

Había un segundo efecto: al sincronizar, el apunte provisional se quedaba junto al del servidor y el Kardex contaba la
entrada dos veces, con una fila negativa al principio para cuadrar. Es el mismo caso que INV-10b con las altas.

**Pruebas que lo confirman.** En QA-A2 no llegó al historial antiguo ninguno de los apuntes de los albaranes de la
prueba. Las altas de producto, que sí llevan la empresa, llegaron todas.

**Arreglo** (solo en `inventario-motor-stock-v1.js`, sin tocar la base de datos):

- El motor de stock pone en cada movimiento la empresa del producto, igual que ya ponía el local. Esto vale para todos
  los movimientos que hace el motor, no solo para los de los albaranes.
- Al sincronizar, el apunte provisional de una recepción se quita cuando el servidor ya tiene la suya, con el mismo
  identificador de operación. También se quitan los provisionales antiguos que se guardaron sin la empresa.
- `index.html` pide la versión nueva del motor (`inv37p1-20261225`).

**Prueba:** `tests/inventario/inv37-albaran-aviso-rojo-runtime.mjs`. Usa el motor, la subida y la sincronización
reales. Estaba en rojo con 7 fallos antes del arreglo y ahora pasa. La batería completa da 536 de 536.

**Prueba en QA-A2 (25/12/2026).** Se hizo en el navegador con la cuenta de pruebas, que se reactivó solo para esto.
No hacía falta tocar la base de datos.

| Paso | Versión | Resultado |
|---|---|---|
| Albarán `QA37-ALB-1`, producto nuevo «QA37 Azúcar nuevo», 1,5 kg | nueva | Sin aviso rojo en 20 s ni al recargar. El apunte provisional se cambia por el del servidor |
| Albarán `QA37-ALB-2`, el mismo producto (ya existe), 2 kg | nueva | Sin aviso rojo. Stock 3,5 kg en el servidor |
| Historial antiguo de movimientos | nueva | Los dos apuntes llegan con su empresa y su local. Antes no llegaba ninguno |
| Albarán `QA37-ALB-ANTES`, el mismo producto, 1 kg | publicada | El aviso rojo sale a los 2 s y se queda. Pasa con cualquier albarán, no solo con productos nuevos |
| Kardex del producto, abierto con la versión nueva en el mismo navegador | nueva | 3 entradas (+1,5, +2, +1) que suman los 4,5 kg del stock, sin fila negativa. Se quitó el provisional que dejó la versión publicada |

**Después:** la cuenta vuelve a estar bloqueada, con perfil y membresía inactivos y sin sesiones; su contraseña
temporal se borró. QA-A1 no ha cambiado: mismo stock, 1.588 movimientos y 899 apuntes en el historial antiguo. En
QA-A2 quedan como datos de prueba un producto «QA37 Azúcar nuevo» (4,5 kg) y tres albaranes `QA37-ALB-…`.

**Lo que queda:** publicarlo junto con INV-33. Los equipos que ya tengan apuntes provisionales antiguos dejan de ver
el aviso en cuanto sincronizan, siempre que el servidor tenga esas recepciones entre los últimos 1.000 movimientos del
local.
