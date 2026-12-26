# Avance de la fase 5 del inventario

Empezada el 25/12/2026. Plan: [21_PLAN_FASE_5.md](21_PLAN_FASE_5.md).

| Entrega | Tarea | Qué cambia | Estado |
|---|---|---|---|
| 1 | [INV-33](11_ERRORES_Y_RIESGOS.md#inv-33) (unidad), con el arreglo INV-37 | La unidad se elige de una lista; las formas equivalentes se tratan como la misma; aviso para revisar los productos antiguos. Sin aviso rojo al recibir un albarán | **Publicada en producción el 25/12/2026**: migración (16 de 16) y programa (PR 303 y 304) |
| 2 | [INV-24](11_ERRORES_Y_RIESGOS.md#inv-24), [INV-23](11_ERRORES_Y_RIESGOS.md#inv-23), [INV-32](11_ERRORES_Y_RIESGOS.md#inv-32) e [INV-21](11_ERRORES_Y_RIESGOS.md#inv-21) | Un solo glosario, nada por debajo de 12 px, listas vacías con explicación y botón, cabecera de Traspasos, casillas, cifras de dos en dos en el móvil, «Correcto» en verde y stock con coma decimal | **Publicada en producción el 25/12/2026** |
| 3 | [INV-33](11_ERRORES_Y_RIESGOS.md#inv-33) (encontrar un producto) | Un solo selector de producto: se escribe el nombre, el código o el EAN, se escanea o se elige entre los últimos usados; también con el teclado. En Mermas, Traspasos, Pedidos a proveedor, Albaranes, Recetas y costes, Devoluciones a proveedor, Ajuste entre productos y Fusionar | **Publicada en producción el 25/12/2026** (PR 308 y 309). Sin migración |
| 4 | [INV-22](11_ERRORES_Y_RIESGOS.md#inv-22) | Formularios cortos: en Nuevo y Editar producto, albarán y receta se ven solo los campos de cada día; el resto va en secciones que se abren y dicen lo que tienen. «Guardar y crear otro». La barra de guardar no tapa ningún campo | **Publicada el 25/12/2026** (PR 310 y 311). Sin migración |
| 5 | Portada «Hoy» (documento 12) | El Resumen de almacén abre con «Por hacer»: qué se acaba antes de la próxima entrega, qué caduca, qué pedidos llegan hoy o van con retraso, conteos, reposición, descuadres y mermas por aprobar, cada cosa con su botón. Debajo, valor del stock, merma de la semana y diferencia del último conteo | **Publicada el 25/12/2026** (PR 314 y 315). Sin migración |
| 6 | Contar, recibir y producir | Contar de uno en uno y por zona en el móvil, sin ver la cantidad esperada. Recibir lo pedido frente a lo que llega, con «Llega todo» y «Falta algo». Producir las recetas habituales con − y + | Publicada (26/12/2026). Sin migración |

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
   **Arreglado en la entrega 2.**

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

## Entrega 2 · Nombres, tamaños y detalles (INV-24, INV-23, INV-32, INV-21)

Solo cambia el programa. No hay migración ni cambio en la base de datos.

### Glosario (INV-24)

El propietario eligió los nombres el 25/12/2026: «Recetas y costes» y el resto de la tabla del plan tal cual.

| Se usa | Deja de usarse en pantalla |
|---|---|
| Coste | Costo |
| Recetas y costes | Fichas de costo, Fichas de coste y recetas |
| Pedidos a proveedor | Pedidos, Pedidos de compra |
| Traspasos | Traspasos de stock |
| Etiquetas | Etiquetas y catálogo, Etiquetas de producto |

- El título de cada pantalla coincide con su pestaña. También «Albaranes» y «Facturas de compra».
- Los nombres internos de los datos (`costo`, `fichasCosto`) no cambian, así que no hay nada que convertir.
- Cambia en el programa, en su copia de trabajo, en el panel de inicio y en las etiquetas que pone la hoja de estilos.

### Tamaños (INV-23)

- Ningún texto de pantalla por debajo de 12 px. El valor común pequeño pasa de 11 a 12 px.
- Las reglas escritas a mano que bajaban de 12 suben a 12, también las relativas (`0.8em` y parecidas).
- Afecta a la hoja de estilos, al TPV (pase), al panel de inicio, a la consola de la plataforma y a la entrada con
  doble factor.
- Los PDF y los tickets impresos no cambian.

### Detalles (INV-32) y por qué pasaban

| Detalle | Causa | Arreglo |
|---|---|---|
| Traspasos tenía otra cabecera | Su pantalla llevaba la marca de la pantalla de Caja (desde el rediseño), y el marco la pintaba como Caja | Marca propia. Ahora tiene la misma cabecera que Etiquetas |
| Las listas vacías parecían un error (caja marrón) | Toda zona marcada como «estado» tenía el fondo de aviso, y la lista vacía también lo es | La lista vacía queda fuera de esa regla: caja discontinua, sin fondo de aviso. En Proveedores, Productos, Pedidos, Recetas, Albaranes y Mermas añade una explicación y el botón para crear el primero |
| Casillas blancas y enormes en Etiquetas | Una regla general daba 44 px a toda casilla | Casilla común de 22 px con el borde y el fondo de la paleta, dentro de una fila de 44 px. La marca usa el color de acento |
| Una cifra por fila en el móvil | La regla del móvil de Inventario ponía en una columna toda rejilla de dos | Las rejillas de cifras (Resumen, Traspasos, Reconciliación, conteo y Mermas) van de dos en dos |
| «Correctos» en rojo | El estado correcto usaba el color de acento, que en Órbita es coral. El verde de la paleta no existía, y cuatro usos ya escritos no tenían color | Verde nuevo en la paleta y en los temas oscuros. «Correcto» y los verdes antiguos de Inventario lo usan |
| El stock salía con punto en Productos («5.5 kg») | La lista, el Kardex y el inventario por zonas escribían el número sin formato | Formato español de cantidades: «5,5 kg». Era el hallazgo 3 de la entrega 1 |
| Mermas enseñaba «CANCELACION_TRAS_PREPARACION» (visto en QA-A2) | El motivo de las mermas de cocina se escribía tal cual llega del servidor | El motivo pasa por la misma traducción que el Kardex: «Cancelado después de preparar». Lo escrito a mano no cambia |

- **+1 / −1** ya muestran signos distintos (+, −, ±) desde la fase 4.
- **Códigos internos (INV-21)**: la fase 4 ya los tradujo. El barrido de esta entrega no encontró ninguno.

### Medida en el navegador

Chromium, con la web montada como en Netlify y datos ficticios del modo «solo en este equipo»: 21 pantallas
(Compras, Inventario, TPV, Cocina y comandas, Arqueo de caja) a 1.440, 820 y 390 px. Son 63 medidas.

| Qué se cuenta | Programa publicado | Esta entrega |
|---|---|---|
| Textos de menos de 12 px | 1.452 | **0** |
| «Costo» en pantalla | 12 | **0** |
| Nombres retirados | 45 | **0** |
| Códigos internos (`PALABRA_PALABRA`) | 0 | **0** |
| Pantallas con desplazamiento lateral | 0 | **0** |

- **TPV, cocina y caja:** se compararon las capturas antes y después. Mismo orden, nada se monta ni se corta. En el
  móvil el nombre de la empresa de la cabecera se corta con «…».
- **Detalles:**
  - Traspasos tiene la cabecera de Etiquetas.
  - Las casillas miden 22 px con su marca.
  - Resumen va de dos en dos a 390 px.
  - «Correcto» sale en verde.
  - La lista vacía de Mermas sale en su caja discontinua, con explicación y «Registrar merma».
- **Aviso sobre la medida:** la primera vez se midió sin la hoja de Tailwind, que solo existe al montar la web para
  Netlify. Así salían un desplazamiento lateral a 390 px y las cifras en una columna, que en la web real no pasan.
  Las medidas de arriba se repitieron con la web montada como en Netlify.

### Pruebas

| Prueba | Qué comprueba |
|---|---|
| `inv24-glosario-static-contract` | Nombres del glosario en menús, títulos y pestañas; ningún nombre retirado ni «costo» en pantalla |
| `inv23-tamanos-static-contract` | Ningún tamaño de pantalla por debajo de 12 px en las hojas y archivos de pantalla; los PDF quedan fuera |
| `inv32-detalles-static-contract` | Cabecera de Traspasos, lista vacía con explicación y botón, casillas, cifras de dos en dos, verde, formato del stock y motivo de Mermas traducido, igual en el programa y en su copia |

- Las tres estuvieron en rojo antes del cambio y están en verde.
- Manifiesto: 577 pruebas, 557 contratos activos.
- Se ajustaron las pruebas que fijaban los nombres, versiones y huellas anteriores.

### Prueba en QA-A2 (25/12/2026)

Solo lectura: se abrieron pantallas y no se cambió ningún dato. La cuenta de pruebas se reactivó solo para la prueba y
se desactivó al terminar: bloqueada, sin sesiones, con el perfil y la membresía inactivos y con una contraseña nueva al
azar. La web se construyó desde esta rama y se entró como Propietario en QA-A2. No hubo peticiones a producción.

**Medida con los datos de QA-A2.** Las mismas 21 pantallas a 1.440, 820 y 390 px, 63 medidas:

| Qué se cuenta | Resultado |
|---|---|
| Textos de menos de 12 px | 0 |
| «Costo» en pantalla | 0 |
| Nombres retirados | 0 |
| Códigos internos | 5 en Mermas en la primera medida; **0** tras el arreglo |
| Pantallas con desplazamiento lateral | 0 |

- **Hallazgo:** Mermas enseñaba «CANCELACION_TRAS_PREPARACION» en las mermas de cocina de pedidos cancelados después
  de prepararlos. Con los datos inventados de la prueba local no había ninguna. Se arregló con la prueba primero
  (D7 en `inv32`, en rojo y después en verde) y se volvió a medir en QA-A2.
- **Capturas revisadas:**
  - Mermas: «Cancelado después de preparar».
  - Reconciliación: «25 Correctos» en verde.
  - Resumen a 390 px: cifras de dos en dos.
  - Traspasos: cabecera como Etiquetas, y «Todavía no hay traspasos» en caja discontinua.
  - Etiquetas: casillas de 22 px.
  - Productos: stock con coma.
  - TPV, cocina y caja: sin piezas montadas ni cortadas.
- **Error de servidor:** solo el aviso de notificaciones (`enviar-notificacion`, 400), que ya salía antes y no es de
  esta entrega.

**QA sin cambios.** Antes y después de la prueba son iguales:
- el stock de QA-A1 (`cabe32…`) y el de QA-A2 (`7780a6…`);
- 1.588 y 116 movimientos;
- los 899 y 5 registros;
- los 9 albaranes;
- los 98 pagos de QA-A1;
- la lista de productos y todos los datos guardados de la empresa.

### Preparación de la publicación (25/12/2026)

- **Sin migración.** Respecto a `release` cambian el programa, las pruebas y la documentación. No hay ningún archivo
  nuevo en `supabase/migrations`. El único cambio bajo `supabase/` es el README del paquete de la entrega 1, que
  apunta que ya se publicó.
- **El programa no llama a nada nuevo del servidor.** En el diff de `fuente.js` no se añade ni se quita ninguna
  llamada (`rpc`, `from`, `functions.invoke`). Funciona con la base de producción tal como está.
- **Versiones que pedirá la web:** `fuente.js`, `la-apariencia.css`, `la-pase.css`, `plataforma-panel.js` y
  `dashboard-premium-v2.js`, todos con `?v=inv24p1-20261225`.
- **Sin conflictos** al fusionar la rama con `main` ni con `release`.
- Pasos, como en la entrega 1: PR de la rama a `main` y, después, PR de `main` a `release`. Fusionar cualquiera de
  las dos necesita la autorización del propietario.

### Publicación del programa (25/12/2026)

Con la autorización del propietario. Sin migración.

- PR 305 (rama → `main`): 9 comprobaciones en verde. Fusionada.
- PR 306 (`main` → `release`): la primera vez falló `p2-p06`. **Causa:** la fusión de la PR 304 (`98f18b75`) solo
  estaba en `release`, y esa comprobación exige que `release` forme parte de la historia del candidato. Falló antes
  de ejecutar ninguna prueba. La previsión de la entrega 1 («`main` se iguala con la próxima PR») era incorrecta:
  la rama nunca había recibido esa fusión.
- **Arreglo:** se trajo `release` a la rama y se fusionó en `main` con la PR 307, como se hizo tras la PR 299. No
  cambia ningún archivo; solo une las dos historias.
- PR 306 de nuevo, con `main` al día: 39 comprobaciones en verde, incluidas `p2-p06`, `gate-final` y
  `node-y-postgres`. Fusionada.
- **La web de producción pide `fuente.js`, `la-apariencia.css`, `la-pase.css`, `plataforma-panel.js` y
  `dashboard-premium-v2.js` con `?v=inv24p1-20261225`.** Los cinco archivos son idénticos a los de `release`.
  `index.html` solo se diferencia en el script que Netlify añade por su cuenta.
- Carga en Chromium sin sesión: la pantalla de entrada sale bien, sin textos de menos de 12 px y sin errores HTTP. En
  la consola solo sale el aviso de siempre: la política de seguridad bloquea un script en línea de la barra que
  Netlify inyecta.
- Tras la fusión de la PR 306, `release` vuelve a tener una fusión que `main` no tiene. Ya se trajo a la rama (sin
  cambiar ningún archivo), y la próxima PR a `main` la llevará consigo. **Regla para cada publicación:** traer
  `release` a la rama justo después de fusionar en `release`. Así `p2-p06` no vuelve a fallar.

**Qué verá el Propietario:**
- Los nombres de siempre: Coste, Recetas y costes, Pedidos a proveedor, Traspasos y Etiquetas.
- Letra legible en todas partes.
- Listas vacías que dicen qué hacer.
- El stock con coma decimal.
- En Mermas, «Cancelado después de preparar» en lugar del código.

Nada cambia en sus datos.

### Siguiente paso

La entrega 3, abajo.

## Entrega 3 · Un solo selector de producto (INV-33)

Solo cambia el programa. No hay migración ni cambio en la base de datos. Se deshace volviendo a la versión anterior
del programa.

**Antes.** Cada pantalla elegía el producto en una lista desplegable sin buscador. Con 200 productos había que bajar y
bajar. No se podía buscar por código ni por EAN, ni escanear, ni ver los últimos usados, y cada pantalla lo hacía a su
manera.

**Ahora.** Una sola pieza, la misma en todas las pantallas:

- **Escribir para buscar.** Por nombre, código o EAN, sin contar acentos ni mayúsculas: «cafe» encuentra «Café con
  leche». Con varias palabras tienen que estar todas («tomate 3»). Primero salen el código o el EAN exactos, después
  los nombres que empiezan por lo escrito y luego los que lo contienen. Los números se ordenan como números (1, 2… 10).
- **Escanear.** El botón de al lado abre el escáner de siempre. Un código conocido elige su producto; uno desconocido
  no cambia nada y lo dice: «Ningún producto tiene el código …». Escribir el EAN entero y pulsar Intro hace lo mismo.
- **Últimos usados.** Sin escribir nada salen arriba los cinco últimos elegidos en ese equipo, y después todos por
  orden alfabético.
- **Lista corta.** Se pintan como mucho 50; debajo dice «Hay N más. Escribe para afinar». Si no hay nada: «Ningún
  producto coincide con «…»».
- **Teclado.** Flechas arriba y abajo, Intro para elegir, Escape para cerrar sin cambiar nada. El lector de pantalla lo
  anuncia como un cuadro de búsqueda con lista. El cuadro y los botones miden 44 px.
- **Cada pantalla conserva lo suyo.** Mermas y Pedidos enseñan lo que queda, el producto que sale en Traspasos enseña
  el stock del almacén, Albaranes mantiene «Se parece a…» arriba y «Es un producto nuevo, dar de alta», Recetas
  mantiene «Escribirlo a mano» y Pedidos mantiene «+ Es un producto nuevo, nunca ha entrado…». Con opción vacía hay un
  botón para quitar la elección.

**Dónde está:**

- Mermas;
- Traspasos (los tres selectores);
- Pedidos a proveedor;
- Albaranes;
- Recetas y costes (el ingrediente);
- Devoluciones a proveedor;
- Ajuste entre productos (los dos selectores);
- Fusionar.

La devolución de cliente sigue eligiendo una venta, no un producto, y no cambia.

**Arreglos que salieron al probarla:**

- En el móvil, dos archivos aparte (`pm11-compra-mobile-p10-v1.js` y `pm11-compra-mobile-layout-v1.js`) recolocan la
  línea de Pedidos a proveedor. La buscaban por su `select`. Con el selector nuevo solo quedaba el `select` del
  proveedor, y todo el formulario pasaba a dos columnas. Ahora reconocen también el selector.
- Si el cuadro queda al final de la pantalla del móvil, la lista se desplaza lo justo para verse entera.

### Medida en el navegador

Chromium, con la web montada como en Netlify y 200 productos ficticios del modo «solo en este equipo»: 7 pantallas a
1.440, 820 y 390 px. En cada una se escribe «tomate 3», se pulsa flecha abajo y después Intro.

| Qué se mide | Resultado |
|---|---|
| Selector presente | 21 de 21 |
| Tiempo hasta ver las opciones | 73 a 207 ms |
| Tiempo hasta tener el producto elegido con el teclado | 97 a 617 ms (el más lento, Ajuste entre productos, que abre una ventana) |
| Lista visible entera, sin cortes | 21 de 21 |
| Alto del cuadro y del botón de escanear | 44 px en todas |
| Desplazamiento lateral | 0 en todas |
| Errores en la página | 0 |

El plan pedía encontrar un producto en 3 segundos o menos con 200 productos; queda por debajo de 1 segundo.

### Pruebas

| Prueba | Qué comprueba |
|---|---|
| `inv33s-selector-producto-ui-runtime` | La pieza es igual en el programa y su copia, y la usan las ocho pantallas sin la lista vieja. Reglas de búsqueda con 200 productos (acentos, código, EAN, varias palabras, orden, últimos usados, tope, menos de 5 ms por búsqueda). La pieza montada con React: teclado, avisos para el lector de pantalla, escáner, opción vacía, sugeridos, «producto nuevo», lista que se desplaza y estado desactivado. Los dos archivos del móvil sobre un formulario de pedido |

- Estuvo en rojo antes de cada cambio y está en verde.
- `inv13-recetas-fichas-ui-runtime` elige ahora el ingrediente escribiendo su nombre y pulsando la opción.
- Manifiesto: 578 pruebas, 558 contratos activos. Batería completa: 541 de 541.
- `fuente.js` pasa a `?v=inv33s1-20261225`. Las hojas de estilo no cambian.

**Qué verá el Propietario:**

- En esas pantallas, un cuadro para buscar el producto en vez de una lista larga.
- Un botón para escanear al lado.
- Sus últimos productos arriba.

Nada cambia en sus datos.

### Prueba en QA-A2 (25/12/2026)

Con permiso del propietario, con la cuenta de pruebas como Propietario y la web montada desde la rama
(`fuente.js?v=inv33s1-20261225`). Solo se buscó y se eligió; no se guardó nada.

- **Foto de partida:** las once cifras de comprobación de QA (productos, stock de QA-A1 y QA-A2, movimientos,
  registros, albaranes, pagos de QA-A1 y datos de la empresa) coincidían con las del final de la entrega 2.
- **Prueba:** las 7 pantallas a 1.440, 820 y 390 px (21 casos), con los productos reales de QA. En cada una se abre la
  lista, se escribe una palabra de un producto de la lista, se pulsa flecha abajo y después Intro.

| Qué se mira | Resultado |
|---|---|
| Lista sin escribir | 15 a 26 opciones, con «Últimos usados» y «Todos los productos» |
| Al buscar, todas las opciones contienen lo escrito | 21 de 21 |
| Tiempo hasta ver las opciones | 14 a 27 ms |
| Tiempo hasta tener el producto elegido con el teclado | 61 a 198 ms |
| El producto elegido es el buscado y la lista se cierra | 21 de 21 |
| Lista visible, sin taparse | 21 de 21 |
| Alto del cuadro y del botón de escanear | 44 px en todas |
| Desplazamiento lateral, errores de la página y peticiones a producción | 0 |

- En el móvil, Pedidos a proveedor queda en una columna, con el buscador, el botón de escanear y
  «+ Es un producto nuevo, nunca ha entrado…» al final de la lista.
- Las peticiones al servidor fueron las mismas lecturas y la sincronización al arrancar de siempre.
- **Al terminar:** la cuenta de pruebas quedó desactivada, sin sesiones abiertas y con una contraseña nueva al azar
  que nadie conoce. Las once cifras de QA son iguales a las de partida, así que QA-A1 y QA-A2 quedan como estaban.

### Preparación de la publicación (25/12/2026)

- **Sin migración.** Respecto a `release` cambian `fuente.js` y su copia, `index.html`, los dos archivos del móvil
  de Pedidos a proveedor, el validador del manifiesto, las pruebas y la documentación. Nada bajo `supabase/`.
- **El programa no llama a nada nuevo del servidor.** En el diff de `fuente.js` no se añade ni se quita ninguna
  llamada (`rpc`, `from`, `functions.invoke`).
- **Versión que pedirá la web:** `fuente.js?v=inv33s1-20261225`. El resto de archivos con versión no cambia.
- **Los dos archivos del móvil** se cargan sin número de versión nuevo. La web de producción los sirve con
  `max-age=0, must-revalidate`, así que el navegador los vuelve a pedir en cada carga y recibirá los nuevos.
- `release` y `main` ya forman parte de la historia de la rama, y la fusión con las dos sale sin conflictos.
- PR 308 (rama → `main`). Después, PR de `main` a `release`. Fusionar cualquiera de las dos necesita la
  autorización del propietario.

### Publicación del programa (25/12/2026)

Con la autorización del propietario. Sin migración.

- PR 308 (rama → `main`): 9 comprobaciones en verde. Fusionada (`c20ec7db`).
- PR 309 (`main` → `release`): 39 comprobaciones, 35 en verde y 4 neutras, incluidas `p2-p06` y `gate-final`. Fusionada
  (`29e1d5ce`). Esta vez `p2-p06` pasó a la primera porque `release` ya estaba en la rama.
- `release` se trajo a la rama justo después, sin cambiar ningún archivo.
- **La web de producción pide `fuente.js?v=inv33s1-20261225`.** `fuente.js` y los dos archivos del móvil
  (`pm11-compra-mobile-p10-v1.js` y `pm11-compra-mobile-layout-v1.js`) son idénticos a los de `release`.
- Carga en Chromium sin sesión: la pantalla de entrada sale bien, se cargan los tres archivos nuevos y no hay errores
  de la página ni errores HTTP. En la consola solo sale el aviso de siempre: la política de seguridad bloquea un script
  en línea que Netlify inyecta.

### Siguiente paso

Entrega 4 de la fase 5, cuando el propietario la autorice.

## Entrega 4 · Formularios cortos (INV-22)

Solo cambia el programa. No hay migración ni cambio en la base de datos. Se deshace volviendo a la versión anterior
del programa.

**Antes.** «Nuevo producto» tenía 24 campos seguidos; a 1.440 px se veían 9 y había que bajar para llegar a «Stock
inicial». En «Editar producto» la barra de guardar tapaba 7 campos al pasar por ellos con el tabulador. El albarán y la
receta enseñaban todos sus apartados abiertos.

**Ahora.** Arriba, los campos de cada día. Lo demás va en secciones que se abren con un clic. Cada sección dice en su
cabecera lo que tiene sin abrirla, por ejemplo «IVA 10 % · Distribuciones Demo» o «Sin zona».

| Formulario | A la vista | En secciones que se abren |
|---|---|---|
| Nuevo producto | Nombre, tipo, unidad, si se cuenta con decimales, precio de venta, coste por unidad, stock inicial y stock mínimo (8) | Identificación, Alérgenos, Compra, Venta y Almacén |
| Editar producto | Los mismos, con el stock actual (que aquí no se cambia) | Foto, Identificación, Alérgenos, Compra, Venta y Almacén |
| Albarán | Proveedor, número, fecha, total del papel y las líneas | Cargos aparte de la mercancía; Facturación y pago |
| Receta | Nombre, sección de la carta, producto del catálogo, rendimiento, ingredientes y cálculo del precio | Otros costes; Alérgenos; Ficha técnica de elaboración |

**Reglas:**

- **Alérgenos.** La sección está cerrada, pero su cabecera lo dice siempre: «Contiene: Huevos» o «Sin revisar: ninguno
  marcado». El programa no guarda si alguien los revisó, así que una lista vacía se presenta como «sin revisar» y no
  como «no contiene». Si el nombre hace pensar en un alérgeno que no está marcado, la cabecera lo añade en ámbar:
  «Revisa: el nombre hace pensar en Cereales con gluten». En la receta cuenta lo que heredan los ingredientes del
  catálogo más lo añadido a mano.
- **Error en una sección cerrada.** Se abre, se pone en rojo con «Revisa este apartado» y el cursor va al campo. Pasa
  con el código de barras repetido en un producto y con el número de factura que el servidor pide al dar entrada a un
  albarán. El mensaje sigue saliendo donde salía.
- **«Guardar y crear otro».** Guarda, vacía el formulario y deja el cursor en «Nombre». Conserva tipo, unidad,
  decimales, categoría, departamento, IVA, preparación, proveedor y zona, que suelen repetirse. Dice, por ejemplo:
  «Napolitana» guardado. Escribe el siguiente producto. La protección contra el doble clic se mantiene.
- **La barra de guardar.** En los dos formularios de producto sigue fija abajo. Si el campo que recibe el foco queda
  debajo, sube a la vista. En el albarán y la receta los botones no son fijos y no pueden tapar nada.
- **Lo que no se ha escondido.** El coste y el stock mínimo siguen a la vista en «Nuevo producto» aunque el plan
  hablaba de cinco campos: hoy son obligatorios para dar de alta y el programa los pide. Esconderlos haría fallar el
  alta. Si se quiere que el coste sea opcional, es una decisión aparte. La calculadora por cajas de «Compra» escribe en
  el mismo coste. Las líneas del albarán siguen abiertas: son el albarán, y el lote y la caducidad son trazabilidad.
- **Mismo guardado.** Los datos guardados al crear un producto, editarlo, guardar un albarán como borrador y guardar
  una receta son idénticos campo a campo a los del programa publicado con los mismos datos.

**Arreglo que salió al medir.** En el móvil, al pulsar la cabecera de una sección que queda junto a la barra de
guardar, el botón recibía el foco, el formulario subía y el clic caía fuera: la sección no se abría. Ahora solo se
mueven los campos de escribir o elegir, no los botones.

### Medida en el navegador

Chromium, con la web montada como en Netlify y 200 productos ficticios del modo «solo en este equipo», a 1.440, 820 y
390 px.

| Qué se mide | Antes | Ahora |
|---|---|---|
| Campos en «Nuevo producto» al abrirlo | 24 (9 a la vista a 1.440 px) | 8, los 8 a la vista en los tres anchos |
| Campos en «Editar producto» al abrirlo | Todos abiertos | 7, los 7 a la vista en los tres anchos |
| Campos tapados por la barra con todas las secciones abiertas | 7 en «Editar» | 0 en «Nuevo» y «Editar», en los tres anchos |
| Campos tapados en albarán y receta con todo abierto | | 0 |
| Desplazamiento lateral | | 0 |
| Errores en la página | | 0 |
| Alta de un producto básico | | 24 segundos (23,9 a 24,3 según el ancho) |

El tiempo del alta se mide simulando a una persona: 0,28 s por tecla y 1,35 s para pensar cada campo, que son las
cifras clásicas del modelo de pulsaciones (Card, Moran y Newell) para alguien que escribe a velocidad media. Se escribe
el nombre, el precio, el coste, el stock inicial y el mínimo, y se pulsa «Guardar producto». Lo guardado es lo
escrito. El plan pide menos de 40 segundos. Falta la medida con personas reales, que el propietario tiene pendiente de
decidir quién la hace.

### Pruebas

| Prueba | Qué comprueba |
|---|---|
| `inv22-formularios-cortos-ui-runtime` | Monta las pantallas reales de Productos, Albaranes y Recetas y costes con React. Campos a la vista, secciones cerradas con su resumen, alérgenos «sin revisar», «Guardar y crear otro», error que abre su sección y lleva al campo (producto y albarán), barra que no tapa el campo con el foco y que no mueve el formulario al pulsar una cabecera, y que se guarda exactamente lo mismo que con el programa publicado |

- Estuvo en rojo antes de cada cambio y está en verde (60 comprobaciones).
- Se adaptaron las pruebas que fijaban el orden de los bloques de los formularios de producto, la foto y la versión.
  `inv13-recetas-fichas-ui-runtime` monta también las piezas nuevas.
- Manifiesto: 579 pruebas, 559 contratos activos. Batería completa: 542 de 542.
- `fuente.js` pasa a `?v=inv22f1-20261225`. Las hojas de estilo no cambian.

**Qué verá el Propietario:**

- Formularios más cortos, con lo de cada día arriba.
- Unas cabeceras que se abren con un clic y dicen lo que hay dentro.
- El aviso de alérgenos siempre a la vista.
- Un botón para dar de alta varios productos seguidos.

Nada cambia en sus datos.

### Prueba en QA-A2 (25/12/2026)

Con permiso del propietario, con la cuenta de pruebas como Propietario y la web montada desde la rama
(`fuente.js?v=inv22f1-20261225`). Solo se abrieron formularios y se pulsó guardar donde el programa rechaza antes de
escribir. El guion del navegador dejaba pasar solo las lecturas: cualquier otra petición al servidor se cortaba.

- **Foto de partida:** las once cifras de comprobación de QA coincidían con las del final de la entrega 3.
- **Prueba:** Nuevo producto, Editar producto (con los productos reales de QA-A2), Nuevo albarán y Nueva receta, a
  1.440, 820 y 390 px. Después de mirar cada formulario se salió con Escape o Cancelar.

| Qué se mira | Resultado en los tres anchos |
|---|---|
| Nuevo producto, campos a la vista | 8, los 8 en pantalla |
| Editar producto, campos a la vista | 7, los 7 en pantalla |
| Secciones cerradas con su resumen | Producto 5 (Nuevo) y 6 (Editar), albarán 2, receta 3 |
| Alérgenos | «Sin revisar: ninguno marcado». Con el nombre «Pan de prueba» o «Galletas de prueba» añade «Revisa: el nombre hace pensar en Cereales con gluten» |
| Botones de Nuevo producto | «Guardar producto», «Guardar y crear otro» y «Cancelar» |
| Campos tapados por la barra con todo abierto (25 en producto y albarán, 16 en receta) | 0 |
| Albarán marcado como factura sin número | El resumen dice «Es la factura · falta el número». Al pulsar «Dar entrada al almacén» sale «Indica el número de factura del proveedor», la sección se abre con «Revisa este apartado» y el cursor queda en el número de factura |
| Desplazamiento lateral, errores de la página y peticiones a producción | 0 |

- El error de código de barras repetido en Editar producto no se pudo provocar: ningún producto de QA tiene código de
  barras. Lo cubre la prueba automática; en QA lo sustituye el error del número de factura, que sigue el mismo camino.
- Al arrancar, la web intenta la sincronización de siempre (reconciliar stock, guardar la lista de productos, clientes
  y un aviso). El guion cortó esas cuatro peticiones, así que no llegó nada a QA.
- **Al terminar:** la cuenta de pruebas quedó desactivada, sin sesiones abiertas y con una contraseña nueva al azar
  que nadie conoce. Las once cifras de QA son iguales a las de partida, así que QA-A1 y QA-A2 quedan como estaban.

### Preparación de la publicación (25/12/2026)

- **Sin migración.** Respecto a `release` cambian `fuente.js` y su copia, `index.html`, el validador del manifiesto,
  las pruebas y la documentación. Nada bajo `supabase/`.
- **El programa no llama a nada nuevo del servidor.** En el diff de `fuente.js` no se añade ni se quita ninguna
  llamada (`rpc`, `from`, `functions.invoke`).
- **Versión que pedirá la web:** `fuente.js?v=inv22f1-20261225`. El resto de archivos con versión no cambia.
- `release` y `main` ya forman parte de la historia de la rama, así que la fusión sale sin conflictos.
- PR de la rama a `main`. Después, PR de `main` a `release`. Fusionar cualquiera de las dos necesita la autorización
  del propietario.

### Publicación del programa (25/12/2026)

Con la autorización del propietario. Sin migración.

- PR 310 (rama → `main`): 9 comprobaciones, 7 en verde y 2 neutras. Fusionada (`f3fc595e`).
- PR 311 (`main` → `release`): 39 comprobaciones, 35 en verde y 4 neutras, incluidas `p2-p06` y `gate-final`. Fusionada
  (`95ac5617`).
- `release` se trajo a la rama justo después, sin cambiar ningún archivo.
- **La web de producción pide `fuente.js?v=inv22f1-20261225`**, y el archivo que sirve es idéntico al de `release`.
- Carga en Chromium sin sesión: la pantalla de entrada sale bien, sin errores de la página ni errores HTTP. En la consola
  solo sale el aviso de siempre: la política de seguridad bloquea un script en línea que Netlify inyecta.

### Siguiente paso

Según el orden recomendado, INV-14 (lotes, entrega 5 de la fase 4) y después las entregas 5 y 6 de la fase 5. Antes de
la entrega 5 de la fase 5 hay que decidir quién hace las pruebas de tiempo con personas reales. Todo, cuando el
propietario lo autorice.

## Entrega 5 · Portada «Hoy»

Solo cambia el programa. No hay migración ni cambio en la base de datos. Se deshace volviendo a la versión anterior
del programa, y cada equipo puede volver a la vista de antes con un botón.

**Antes.** El Resumen de almacén enseñaba cifras y avisos sueltos («Requieren atención», «Movimiento reciente»), pero
no decía qué había que hacer hoy ni llevaba a la pantalla donde se hace.

**Ahora.** La pestaña sigue llamándose «Resumen de almacén» y está en el mismo sitio del menú. Al abrirla sale la
portada «Hoy en el almacén»:

1. **Por hacer.** Una lista con lo pendiente, de lo urgente a lo informativo. Cada línea dice cuántos hay, los
   primeros nombres y tiene un botón que lleva a la pantalla donde se resuelve.
2. **Aviso de recetas sin ingredientes**, el mismo que ya salía en la vista anterior (INV-13).
3. **Atajos:** «Recibir mercancía», «Contar», «Registrar producción» y «Registrar merma».
4. **Tres cifras:** valor del stock, merma de la semana (con la semana anterior al lado) y diferencia del último
   conteo.

| En «Por hacer» | Cuándo sale | Color | Botón |
|---|---|---|---|
| Productos que se acaban antes de la próxima entrega | El stock no llega a la próxima entrega del proveedor | Rojo («Urgente») | Pedir |
| Lotes que caducan en 3 días o menos | Hay lotes con unidades que caducan en 3 días o menos | Rojo si alguno caduca hoy o ya caducó; ámbar si no | Ver lotes (en Inicio, donde está el buscador de lotes), o Registrar merma para quien no tiene Inicio |
| Productos con descuadre de stock | La reconciliación encuentra existencias que no cuadran con los movimientos | Rojo | Revisar |
| Productos por debajo del mínimo | Están bajo el mínimo y no salen ya en «se acaban» ni van en un pedido pendiente | Ámbar | Pedir |
| Pedidos con retraso | La fecha esperada ya pasó y no se ha recibido | Ámbar | Ver pedidos |
| Conteos atrasados | Los mismos que ya avisaba el recordatorio de conteo | Ámbar | Contar |
| Piso de venta por reponer | Los mismos que ya avisaba el resumen | Ámbar | Reponer |
| Mermas que esperan aprobación | Hay mermas por encima del límite pendientes (INV-28). Solo el Propietario | Ámbar | Revisar |
| Pedidos que llegan hoy | Pedido pendiente con fecha esperada hoy | Informativo | Recibir |

Si no hay nada: «Nada pendiente ahora mismo. Revisado: existencias, caducidades, pedidos y conteos.»

**Reglas para no inventar datos:**

- **«Se acaba antes de la próxima entrega».** Días de stock = existencias ÷ consumo diario real (el resumen de
  consumo del servidor, INV-17, o las salidas del equipo). La próxima entrega sale de los «Días de entrega» del
  proveedor y de sus días de reparto: se cuentan los días de entrega (al menos uno) y se avanza hasta el siguiente día
  de reparto. Si el producto ya va en un pedido pendiente, no se repite como «se acaba».
- **Sin consumo suficiente.** Hacen falta 14 días con salidas. Si no los hay, el producto no se da por «se acaba» y
  debajo de la lista se dice: «De N productos no hay consumo suficiente para prever cuándo se acaban: hacen falta 14
  días de salidas.»
- **Sin datos del proveedor.** Si el proveedor no tiene días de entrega ni días de reparto, no se adivina: «N
  productos sin días de entrega ni días de reparto del proveedor: no se puede prever la próxima entrega.»
- No cuentan los productos elaborados ni los que no son mercancía (utillaje, limpieza).
- **Caducidades.** Salen de los lotes del servidor (INV-14). Si todavía no han llegado del servidor, o algún lote
  tiene el saldo repartido a estimación (los recibidos antes de INV-14), la línea añade «saldo estimado».
- **Merma de la semana.** Hoy y los 6 días anteriores, frente a los 7 de antes. Cuentan las mermas (también rotura);
  el autoconsumo no, porque no es una pérdida. Se valora con el coste guardado en cada merma.
- **Diferencia del último conteo.** El último conteo cerrado y no anulado: sus ajustes por el coste de cada producto.
  Si no hay ninguno, «Sin conteos cerrados». Los productos sin coste se cuentan aparte («1 producto sin coste») en vez
  de sumar 0 €.

**Cada cargo ve lo suyo.** Las líneas y los atajos salen solo si la persona tiene la pantalla a la que llevan: quien
no tiene Pedidos a proveedor no ve «Pedir», quien no tiene Producción no ve «Registrar producción», y así con las
demás. El dinero (las tres cifras en euros) solo lo ve quien ya veía costes: el Propietario, o quien tiene «Saldo de
almacén» o «Reportes». Los demás ven «N registros de merma esta semana» y «Último conteo: N productos con
diferencia», sin euros. «Mermas que esperan tu aprobación» solo le sale al Propietario.

**Volver a la vista de antes.** Arriba a la derecha, «Usar la vista anterior» enseña el resumen de siempre, con un
botón «Volver a la portada «Hoy»». Se recuerda en cada equipo (no en el servidor). El botón se ofrece hasta el
01/02/2027; después, todos ven la portada. La fecha está en una constante y se puede mover al publicar.

**Lo que no ha cambiado.** El almacén congelado sigue enseñando su aviso en lugar de la portada. La pestaña, su
nombre y su sitio en el menú son los mismos. La vista anterior es la de siempre, con el aviso de recetas, las cifras
y el movimiento reciente.

### Medida en el navegador

Chromium, con la web montada como en Netlify, en el modo «solo en este equipo» y con datos ficticios: 12 productos,
dos proveedores (uno sin días de reparto), 30 días de ventas de 5 productos, dos pedidos (uno llega hoy, otro con
retraso), un albarán con dos lotes que caducan hoy y mañana, y una merma de ayer.

| Qué se mira | 1.440 px | 820 px | 390 px |
|---|---|---|---|
| Líneas en «Por hacer» | 6 | 6 | 6 |
| Líneas visibles sin bajar | 6 | 6 | 5 |
| Alto mínimo de los botones | 44 px | 44 px | 44 px |
| Desplazamiento lateral | 0 | 0 | 0 |
| Errores en la página | 0 | 0 | 0 |

- Salieron, en este orden: 4 productos se acaban antes de la próxima entrega; 2 lotes caducan en 3 días o menos (1
  hoy, saldo estimado); 12 productos con descuadre (los datos ficticios no tienen movimientos de entrada); 1 pedido
  con retraso; 3 conteos atrasados; 1 pedido llega hoy.
- Las dos notas de debajo dijeron lo que tocaba: 7 productos sin 14 días de salidas y 1 producto con un proveedor
  sin días de reparto.
- Cifras: valor del stock 1.375,50 € con «1 producto con existencias y sin coste»; merma de la semana 7,00 €.
- «Usar la vista anterior» enseña el resumen de siempre, se mantiene al recargar la página y «Volver a la portada
  «Hoy»» la devuelve.
- En el móvil cada botón ocupa todo el ancho debajo de su línea.
- Los cargos distintos del Propietario no se pueden probar en el modo «solo en este equipo», que entra siempre como
  Propietario. Los cubre la prueba automática, que monta la pantalla real con cada cargo.

### Pruebas

| Prueba | Qué comprueba |
|---|---|
| `f5e5-portada-hoy-ui-runtime` | Las reglas (próxima entrega, consumo insuficiente, sin datos del proveedor, ya pedido, caducidades exactas o estimadas, pedidos de hoy y con retraso, cifras de la semana y del último conteo, quién ve costes, orden y textos de «Por hacer») y la pantalla real montada con React: Propietario, Encargado, perfil de cocina y Cajero/a, sin costes para quien no los ve, mermas por aprobar leídas del servidor solo para el Propietario, vista anterior y vuelta, almacén congelado, y que fuente.js y su copia son iguales |

- Estuvo en rojo antes del cambio y está en verde (58 comprobaciones). Se comprobó también que falla si se cambian
  los 14 días, se cuenta el autoconsumo como merma, la próxima entrega puede ser hoy o las aprobaciones salen a
  otros cargos.
- Las pruebas que fijan la versión de `fuente.js` aceptan la nueva. La del paquete de lotes fija ahora la versión que
  se publicó con él (`inv14l1-20261225`) en vez de leerla de `index.html`.
- Manifiesto: 583 pruebas, 563 contratos activos. Batería completa: 546 de 546.
- `fuente.js` pasa a `?v=f5e5h1-20261225`. Las hojas de estilo no cambian.
- **El programa no llama a nada nuevo del servidor que no exista.** La única lectura añadida es contar las mermas
  pendientes del local en `inv28_mermas_pendientes` (ya en producción desde la fase 3), solo para el Propietario y
  solo con conexión.

**Qué verá el Propietario:**

- Al abrir el Resumen de almacén, una lista de lo que hay que hacer hoy, con un botón en cada cosa.
- Avisos que explican por qué no se puede prever algo, en lugar de cifras inventadas.
- Las tres cifras de dinero de la semana.
- Un botón para volver a la vista de antes si la prefiere.

Nada cambia en sus datos.

### Prueba en QA-A2 (25/12/2026)

Con permiso del propietario, con la cuenta de pruebas como Propietario y la web montada desde la rama
(`fuente.js?v=f5e5h1-20261225`). Solo se miró y se pulsaron botones que cambian de pantalla. El guion del navegador
dejaba pasar solo las lecturas: cualquier otra petición al servidor se cortaba.

- **Foto de partida:** se tomaron las cifras de comprobación de QA (stock y movimientos de QA-A1 y QA-A2, registros,
  albaranes, pagos de QA-A1, catálogo, datos de la empresa, lotes y mermas pendientes).
- **Prueba:** Inventario → Resumen de almacén a 1.440, 820 y 390 px.

| Qué se mira | Resultado en los tres anchos |
|---|---|
| Portada | «Hoy en el almacén», con la fecha |
| «Por hacer» | 2 líneas: «2 productos están bajo el mínimo» (Pedir) y «3 conteos atrasados» (Contar), las dos a la vista sin bajar |
| Notas | «De 22 productos no hay consumo suficiente…» y «1 producto sin días de entrega ni días de reparto del proveedor…» |
| Atajos | Recibir mercancía, Contar, Registrar producción y Registrar merma |
| Cifras | Valor del stock 93,48 € (13 productos con existencias y sin coste); merma de la semana 12,40 €, semana anterior 0,00 €, 1 registro sin coste; último conteo «Sin conteos cerrados» |
| Mermas por aprobar | Se leyeron del servidor (una sola consulta de recuento): 0, así que la línea no sale |
| Botón más bajo, letra de menos de 12 px, desplazamiento lateral, errores de la página y peticiones a producción | 44 px, 0, 0, 0 y 0 |

- **Cada botón lleva a su pantalla:** «Pedir» a Pedidos a proveedor, «Contar» a Inventario ciego, «Recibir
  mercancía» a Recepción de mercancía, «Registrar producción» a Producción y «Registrar merma» a Mermas.
- **Vista anterior:** «Usar la vista anterior» enseña el resumen de siempre, se mantiene al recargar la página y
  «Volver a la portada «Hoy»» la devuelve.
- **Cotejo de las cifras con QA:**
  - Merma de la semana: el programa tiene 6 mermas de QA-A2 entre el 23 y el 25/12 (caducidad, rotura y dos salidas
    de lote). Sumadas con el coste de cada una dan 12,40 €; una no tiene coste. Coincide con la portada.
  - Caducidades: QA-A2 tiene dos lotes que caducan el 28 y el 29/12, pero los dos con saldo 0. La portada no los
    enseña, que es lo correcto.
  - No salen descuadres porque el guion cortó la reconciliación de stock que la web lanza al arrancar.
- **Lo que no se pudo ver en QA:** solo hay una cuenta de pruebas y es Propietario. Encargado, cocina y Cajero/a los
  cubre la prueba automática. Entrar con otras cuentas de QA exigiría tocar sus contraseñas, y no se hizo.
- Al arrancar, la web intenta la sincronización de siempre (reconciliar stock, guardar la lista de productos,
  clientes y un aviso). El guion cortó esas cuatro peticiones, así que no llegó nada a QA. Por eso sale arriba el
  aviso rojo «Un cambio no se ha podido guardar»: es de la prueba, no de la portada.
- **Al terminar:** la cuenta de pruebas quedó desactivada, sin sesiones abiertas y con una contraseña nueva al azar
  que nadie conoce. Las cifras de comprobación de QA son iguales a las de partida, así que QA-A1 y QA-A2 quedan como
  estaban.

### Preparación de la publicación (25/12/2026)

- **Sin migración.** Respecto a `release` cambian `fuente.js` y su copia, `index.html`, el validador del manifiesto,
  las pruebas y la documentación. Bajo `supabase/` solo cambia el README del paquete de lotes (la nota de que se
  publicó).
- **Llamadas al servidor:** en el diff de `fuente.js` solo se añade el recuento de `inv28_mermas_pendientes`, que ya
  está en producción. No se quita ninguna.
- **Versión que pedirá la web:** `fuente.js?v=f5e5h1-20261225`.
- `release` y `main` ya forman parte de la historia de la rama, así que la fusión sale sin conflictos.
- PR 314 de la rama a `main`. Después, PR de `main` a `release`. Fusionar cualquiera de las dos necesita la
  autorización del propietario.

### Publicación del programa (25/12/2026)

Con la autorización del propietario. Sin migración.

- PR 314 (rama → `main`): 9 comprobaciones, 7 en verde y 2 neutras. Fusionada (`3024e438`).
- PR 315 (`main` → `release`): 39 comprobaciones, 35 en verde y 4 neutras, incluida `gate-final`. Fusionada
  (`53fbbb06`).
- `release` se trajo a la rama justo después, sin cambiar ningún archivo.
- **La web de producción pide `fuente.js?v=f5e5h1-20261225`**, y el archivo que sirve es idéntico al de `release`.
- Carga en Chromium sin sesión: la pantalla de entrada sale bien, sin errores de la página. En la primera carga, justo
  tras el despliegue, el logotipo (`la-suite-logo.svg`) respondió una vez con un error 502. Pedido seis veces más
  respondió bien, y la segunda carga completa salió sin errores HTTP. En la consola solo queda el aviso de siempre: la
  política de seguridad bloquea un script en línea que Netlify inyecta.

### Siguiente paso

- El plan pide que cinco personas digan qué harían en menos de 10 segundos. Sigue pendiente decidir quién hace las
  pruebas con personas reales.
- Según el orden recomendado, la entrega 6 de la fase 5 (contar, recibir y producir) y después INV-27 (comparador de
  proveedores). Todo, cuando el propietario lo autorice.

## Entrega 6 · Contar, recibir y producir

Solo cambia la pantalla. Las tres partes usan las mismas funciones que ya hay: `actualizarConteoItem`, `recibirPedido`
y `producir`. No hay migración.

Se hace en tres partes, cada una con su prueba en rojo primero:

| Parte | Pantalla | Qué cambia |
|---|---|---|
| 6a | Inventario ciego | «Contar uno a uno» en un conteo abierto. Un producto cada vez, con la zona (su ubicación), la unidad, una casilla grande y el progreso («12 de 30»). Se elige la zona o todas. «Guardar y siguiente» (también con Intro) lleva al siguiente sin contar; «Saltar» lo deja pendiente; «Anterior» vuelve. Nunca enseña la cantidad esperada. Si el producto va en cajas, se puede contar en cajas |
| 6b | Recepción de mercancía | Cada línea dice lo pedido, lo que ya llegó y lo que falta. «Llega todo» en la línea o en el pedido entero; «Falta algo» deja escribir lo que llega. Antes de recibir, un resumen dice qué falta. Lo que falte sigue pendiente en el pedido, como hasta ahora |
| 6c | Producción | «Producción del día» arriba: las recetas habituales (las más hechas en los últimos 30 días; si no hay, todas las que tienen producto de venta) con − y + por tandas, y lo que gastan. Si falta stock de algún ingrediente, esa receta no se registra aquí: se abre en el formulario completo, que pide confirmarlo. Un botón registra todas, una tras otra; si una falla, se dice cuál y las demás no se repiten |

**Hecho cuando.** Contar 30 productos lleva menos de 10 minutos; registrar la producción del día, menos de 20 segundos.
Se mide en Chromium; la medida con personas reales sigue pendiente, como en la entrega 5.


### Cómo se probó

**Pruebas automáticas.** Cada parte tiene la suya, escrita antes que el código y vista en rojo. Montan la pantalla
real con React en jsdom:

- `tests/inventario/f5e6a-contar-uno-a-uno-ui-runtime.mjs`
- `tests/inventario/f5e6b-recibir-ui-runtime.mjs`
- `tests/inventario/f5e6c-producir-ui-runtime.mjs`

Para cada parte se rompió el código a propósito de 3 o 4 formas, y la prueba detectó todas. La batería completa salió
sin fallos.

**Chromium.** Programa construido, modo local y datos inventados: 30 productos en 4 zonas, un pedido a medias y 3
recetas, una sin stock. Se midió a 390, 820 y 1440 px.

| Qué | 390 px | 820 px | 1440 px |
|---|---|---|---|
| Contar 30 productos con el teclado (escribir e Intro) | 0,7 s | 0,8 s | 0,8 s |
| Producción del día: 4 pulsaciones de + y «Registrar» | 0,3 s | 0,4 s | 0,4 s |
| Altura de los botones de contar y producir | 48 px | 48 px | 48 px |
| Altura de los botones de recibir | 44 px | 44 px | 44 px |
| Letra más pequeña | 12 px | 12 px | 12 px |
| Se sale por los lados | No | No | No |
| Errores en la página | 0 | 0 | 0 |

- **Contar:** los 30 conteos quedaron guardados y la lista dice «30 de 30 productos contados». «Guardar y siguiente»
  siempre se ve sin quedar tapado.
- **Producción:** se registraron 2 recetas. El Croissant, sin stock, no se registró.
- **Recepción:** el resumen dice «Llegan 2 de 2 líneas pendientes. Falta: Leche entera (2 unidad)». En modo local no
  se da nada por recibido: sale «Conéctate al servidor para dar entrada a la mercancía» (regla INV-04 de la fase 1).

Los tiempos son de una máquina pulsando. Cumplen de sobra lo pedido (menos de 10 minutos y menos de 20 segundos),
pero no sustituyen la medida con personas reales.

**Lo que se corrigió al mirarlo en Chromium.**

1. Los botones de contar y producir medían 44 px, no 48. Órbita fija la altura de todos los controles con la variable
   `--la-control-height` (44 px) marcada como prioritaria. Ahora esos botones ponen la variable a 48 px y la regla
   general les da 48.
2. En Producción, «Abrir en el formulario completo» iba metido dentro del texto rojo de falta de stock. Ahora va en
   su propia línea.
3. En Recepción, «Completo» salía con el color de acento, que en Órbita es coral y parece un error. Ahora sale en
   verde, como se decidió en INV-32.

Cada arreglo tiene su comprobación en la prueba de su parte (R4 en 6a, R2b en 6b, R2 y R6b en 6c), vista en rojo
antes de corregir.

### Prueba en QA-A2 (25/12/2026)

Con permiso del propietario, con la cuenta de pruebas como Propietario y la web montada desde la rama
(`fuente.js?v=f5e6h1-20261225`). No se guardó nada en QA: el guion del navegador dejaba pasar solo las lecturas y
cortaba cualquier otra petición al servidor.

- **Foto de partida:** las cifras de comprobación de QA (stock y movimientos de QA-A1 y QA-A2, registros, albaranes,
  pagos de QA-A1, catálogo, datos de la empresa, lotes y mermas pendientes).
- **QA-A2 no tiene con qué probar las tres partes:** no hay pedidos pendientes, ni conteos abiertos, ni recetas con
  producto de venta. Por eso la prueba tuvo dos pasos:
  1. **Solo con lo que hay en QA.** Recepción dice «No hay pedidos pendientes de recibir» y Producción no enseña
     «Producción del día», que es lo correcto sin recetas. Sin errores en la página.
  2. **Con datos de prueba solo en el navegador.** El guion añadió a la respuesta del servidor, sin guardarlos, un
     pedido a medias, tres recetas y un conteo abierto. Usan los productos reales de QA-A2 (23 activos). Una receta
     gasta un producto con stock 0.

| Qué se mira | Resultado a 1.440, 820 y 390 px |
|---|---|
| Recepción: líneas del pedido | «Queso al corte: Pedido 10 kg · Ya llegó 4 kg · Faltan 6 kg», «Agua 50 cl: Pedido 24 · Ya llegó 0 · Faltan 24» y «Café con leche: Pedido 5 · Completo» (en verde) |
| Recepción: «Llega todo» en el queso y «Falta algo» con 20 en el agua | El resumen dice «Llegan 2 de 2 líneas pendientes. Falta: Agua 50 cl (QA) (4 unidad). Lo que falta sigue pendiente en el pedido.» |
| Producción del día | Salen las 3 recetas por nombre, porque no hay producciones recientes. Con + dos veces en una y una en otra: «Se registran 2 recetas: Bocadillo de tortilla (prueba) 6 uds, Tostada con queso (prueba) 20 uds.» No se pulsó «Registrar» |
| Receta con un ingrediente sin stock (390 px) | Texto rojo «Falta stock de … Esta receta no se registra aquí.», con «Abrir en el formulario completo» en su propia línea (48 px). El resumen añade «Flan (prueba) no: falta stock.» |
| Contar uno a uno (con «Ver» en el conteo abierto) | «0 de 23 contados», sin la cantidad esperada. Los 23 se contaron con el teclado en 2,7–2,8 s y salió «Has contado los 23 productos.» |
| Botón más bajo | Contar y producir 48 px; recibir 44 px |
| Letra más pequeña, desplazamiento lateral, errores de la página y peticiones a producción | 12 px, 0, 0 y 0 |

- **Lo que se cortó:** la sincronización de siempre al arrancar (reconciliar stock, lista de productos, clientes y
  avisos) y, al contar, cada guardado del conteo y su registro de error. Por eso sale arriba el aviso rojo «Un cambio
  no se ha podido guardar»: es de la prueba, no de la entrega.
- **Al terminar:** la cuenta de pruebas quedó desactivada, sin sesiones abiertas y con una contraseña nueva al azar
  que nadie conoce. Las cifras de comprobación de QA son iguales a las de partida, así que QA-A1 y QA-A2 quedan como
  estaban.

### Hallazgo que ya existía (no es de esta entrega)

**Un equipo nuevo no ve los pedidos, conteos ni recetas guardados en el servidor.** Al arrancar con el servidor, el
programa pide al servidor estas listas antes de saber de qué empresa es la cuenta. Las pide con una empresa de relleno
(`__contexto_empresa_pendiente__`) y recibe listas vacías. Después usa solo lo que guarda ese equipo y no vuelve a
pedirlas. Pasa también al recargar la página.

- **Listas afectadas:** pedidos a proveedor, conteos, recetas (`fichasCosto`), órdenes de producción, encargos,
  traspasos, turnos, nóminas, aceite, freidoras, entrevistas, apariencia, tema y los datos de la empresa y de los
  espacios. Los productos ya se corrigieron en F1-01: se vuelven a pedir cuando se conoce la empresa.
- **Cómo se vio:** QA-EMP-A tiene en el servidor 466 conteos, 15 traspasos, 10 encargos, 1 pedido y 1 receta. Un
  navegador nuevo no recibió ninguno.
- **Qué no pasa en las listas:** no se pierden datos. Al guardar, el programa vuelve a leer la lista con la empresa
  ya conocida y junta lo suyo con lo del servidor. En los datos que no son listas (empresa, apariencia, tema) no se
  ha comprobado todavía qué pasa al guardar desde un equipo nuevo; se mirará con el arreglo.
- **A quién afecta:** a cualquier negocio que use más de un equipo, o que cambie de equipo o borre el navegador. En el
  equipo donde se creó cada cosa se ve bien.
- **Arreglo propuesto, aparte de esta entrega:** pedir de nuevo esas listas cuando se conozca la empresa, sin pisar lo
  que el equipo tenga pendiente de subir. Como en F1-01, con su prueba en rojo primero.

Dos detalles menores vistos en el móvil, también anteriores: el aviso de guardado de los conteos dice «datos de la
aplicación» en vez de «conteos», y la etiqueta «Subiendo…» tapa en parte el botón «Más» de la barra de abajo.

### Preparación de la publicación (26/12/2026)

Con permiso del propietario se abrió la PR de la rama a `main`:
[PR 316](https://github.com/Plopezm1990/Almacen/pull/316). No lleva migración ni cambia nada bajo `supabase/`.
Después de fusionarla, otra PR de `main` a `release` publica la web, que debe pedir `fuente.js?v=f5e6h1-20261225`.
Fusionar las dos necesita la autorización del propietario.

### Publicación del programa (26/12/2026)

Con autorización del propietario:

1. [PR 316](https://github.com/Plopezm1990/Almacen/pull/316) (rama → `main`) fusionada con todas las comprobaciones
   en verde.
2. [PR 317](https://github.com/Plopezm1990/Almacen/pull/317) (`main` → `release`) fusionada después de sus 39
   comprobaciones: 35 bien y 4 neutras de Netlify. Entre ellas, las de Supabase completo y la de Node y Postgres.
3. La web de producción pide `fuente.js?v=f5e6h1-20261225` desde las 06:26 UTC. Ese archivo ya trae «Contar uno a
   uno» y «Producción del día».

No hubo migración ni cambios en la base de datos de producción.

## Arreglo: las listas de la empresa llegan a un equipo nuevo (26/12/2026)

Arregla el hallazgo de la prueba en QA-A2 de la entrega 6 (sección «Hallazgo que ya existía»). Sin migración: no
cambia nada en la base de datos.

### Por qué pasaba

Al arrancar, el programa pide las listas cuando todavía no sabe de qué empresa es la cuenta. La lectura va a la
empresa de relleno, el servidor no tiene nada para ella y el programa se queda con la copia del equipo: vacía en un
equipo nuevo y atrasada en uno antiguo. Solo el catálogo se volvía a pedir al conocer la empresa (F1-01).

### Qué hace ahora

- Cuando ya se sabe la empresa y el cargo de la cuenta, el programa vuelve a pedir 11 listas: pedidos a proveedor,
  conteos, recetas, órdenes de producción, encargos, traspasos, turnos, nóminas, freidoras, aceite y entrevistas.
  Lo hace después del catálogo y antes del stock y la caja.
- Junta lo que llega con lo que hay en pantalla con **la misma regla que ya se usa al guardar**:
  - lo que cambió este equipo después de cargar manda;
  - lo que este equipo no tocó lo da el servidor;
  - lo nuevo del servidor entra;
  - lo que se borró en este equipo no vuelve.
- Si la lista está pendiente de subir en este equipo, la lectura devuelve la copia del equipo y no se pisa nada.
- Lo que llega igual que en el servidor **no se vuelve a subir**. No hay escrituras de más al arrancar.
- Si una lectura falla o no trae una lista, esa lista se queda como estaba y se sigue con las demás. Si se cambia de
  local o de empresa a mitad, se para sin pintar nada.
- Cada cargo recibe lo mismo que ya recibía, porque la lectura pasa por los mismos filtros de permisos de siempre.
- Lo que un equipo antiguo tenía y otro equipo borró desaparece de la pantalla, igual que ya pasaba al guardar. La copia
  de seguridad automática del día, que el programa hace al arrancar, guarda lo que había antes.

**Fuera de este arreglo:** apariencia, tema y los datos de la empresa no son listas, y los espacios tienen su propia
lectura en el servidor. Se comprobarán en la prueba en QA.

### Archivos

- `index-storage-bootstrap.js` ofrece la regla de fusión a la pantalla (`window.fusionarConNubeAlmacen`).
- `fuente.js` y su espejo `source-recovery/fuente-recuperado.js`, con cambios idénticos:
  - `rehidratarListasEmpresaLST`;
  - el salto de una vez en `saveKey`;
  - las bases guardadas al terminar la carga;
  - la llamada al conocer la empresa.
- `index.html` pide las versiones nuevas: `fuente.js?v=lst1-20261226` e `index-storage-bootstrap.js?v=lst1-20261226`.

### Pruebas

- `tests/inventario/lst-listas-equipo-nuevo-runtime.mjs`, nueva, con 36 comprobaciones. Se escribió primero y falló en
  10 antes del arreglo. La comprobación A6 reproduce la causa: sin empresa no llegan los pedidos y con empresa sí.
- Se adaptaron las pruebas que miran la versión de `index.html` o la forma exacta del arranque. Siguen comprobando
  lo mismo; también aceptan la relectura.
- Manifiesto válido: 587 en total, 567 contratos activos y 469 de Node.
- Batería completa: **550 de 550 pruebas sin fallos**.
- Chromium con la web construida: arranca sin errores de página y carga la regla de fusión.

### Prueba en QA-A2 (26/12/2026)

Con autorización del propietario se reactivó la cuenta de pruebas (Propietario de QA-EMP-A). Se abrieron dos
navegadores nuevos, sin nada guardado, en QA-A2 a 1440 px:

- uno con la web publicada (`fuente.js?v=f5e6h1-20261225`);
- otro con la web construida desde la rama (`lst1-20261226`).

En los dos, las lecturas llegaban a QA y **cualquier escritura se bloqueaba en el navegador** y se apuntaba.

| | Web publicada | Rama |
|---|---|---|
| Listas pedidas con la empresa de relleno | 11, sin nada | 11, sin nada (igual que antes) |
| Listas pedidas con la empresa real (QA-EMP-A) | ninguna | las 11 |
| Lo que queda en el equipo | nada en ninguna lista | conteos 466, traspasos 15, encargos 10, entrevistas 2, pedidos 1, recetas 1, nóminas 1; freidoras, aceite y órdenes de producción 0 (igual que el servidor); turnos no existe en el servidor |
| Escrituras de listas al arrancar | ninguna | ninguna |
| Otras escrituras intentadas al arrancar | 11 | 10, de los mismos tipos |
| Errores de página / peticiones a producción | 0 / 0 | 0 / 0 |

En Inventario ciego, la rama muestra los conteos de QA-A2 con todos sus datos: cobertura, responsable, cierre,
ajustes y motivo de cancelación.

**Escrituras intentadas que ya existían:** al arrancar en un equipo nuevo, las dos versiones intentan lo mismo:

- conciliar el stock;
- enviar avisos;
- guardar el catálogo;
- guardar clientes.

En la prueba quedaron bloqueadas, y por eso sale el aviso rojo «Un cambio no se ha podido guardar (catálogo de
productos)». No las provoca este arreglo. Queda anotado para revisarlo aparte.

**Cierre:**

- Cuenta desactivada: bloqueada hasta 2100, membresía y perfil inactivos y 0 sesiones.
- Contraseña temporal borrada.
- La foto de QA después de la prueba es idéntica a la de partida:
  - stock de QA-A1 y QA-A2;
  - 1588/120 movimientos y 899/7 registros;
  - 11 albaranes; último movimiento 1890;
  - 98 pagos;
  - huellas de productos y de toda la empresa en `almacen_kv`;
  - mismas listas;
  - 4 lotes y 2 consumos.

### Preparación de la publicación (26/12/2026)

Con permiso del propietario se abrió la PR de la rama a `main`:
[PR 318](https://github.com/Plopezm1990/Almacen/pull/318). No lleva migración ni cambia nada bajo `supabase/`.
Después de fusionarla, otra PR de `main` a `release` publica la web, que debe pedir `fuente.js?v=lst1-20261226`.
Fusionar las dos necesita la autorización del propietario.

### Publicación (26/12/2026)

Con la autorización del propietario:

1. [PR 318](https://github.com/Plopezm1990/Almacen/pull/318) (rama → `main`) fusionada, con todas las comprobaciones
   en verde.
2. [PR 319](https://github.com/Plopezm1990/Almacen/pull/319) (`main` → `release`) fusionada a las 07:20 UTC, con
   todas las comprobaciones en verde.
3. A las 07:21 UTC la web de producción ya pedía `fuente.js?v=lst1-20261226` e
   `index-storage-bootstrap.js?v=lst1-20261226`. Los archivos servidos llevan el código nuevo.
4. En Chromium, sin iniciar sesión, la web de producción carga la pantalla de entrada sin errores y ofrece la regla
   de fusión. No se tocó la base de datos de producción (sin migración).

### Siguiente paso
- Revisar aparte las escrituras que la web intenta al arrancar en un equipo nuevo.
- Después, INV-27 (comparador de proveedores).

