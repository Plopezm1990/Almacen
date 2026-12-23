# Avance de la fase 2 del inventario: integridad de la información

Empezada el 23/12/2026. Solo en QA. Nada de esta fase está en producción.

Objetivo: que cada cifra de stock se pueda explicar con sus movimientos
([13_PLAN_DE_IMPLEMENTACION.md](13_PLAN_DE_IMPLEMENTACION.md#fase-2--integridad-de-la-información)).

INV-12 (el stock mínimo se conserva) ya se resolvió en la fase 1 junto con INV-02.

| Tarea | Qué cambia | Estado | Pruebas |
|---|---|---|---|
| [INV-10](11_ERRORES_Y_RIESGOS.md#inv-10) | Un producto que nace con stock deja un movimiento «Saldo inicial». Para lo que ya existía, el Propietario o el Encargado puede registrar un asiento de apertura por local. | Migración `20261223100000_inv10_saldo_inicial` aplicada en QA el 23/12 | PGlite (32) y pantalla |
| [INV-09](11_ERRORES_Y_RIESGOS.md#inv-09) | La «Reconciliación» compara en el servidor el stock con la suma de sus movimientos y muestra cada descuadre con su importe. Desde ahí se puede registrar el asiento de apertura. | Migración `20261223110000_inv09_reconciliacion_servidor` aplicada en QA el 23/12 | PGlite (21) y pantalla |
| [INV-11](11_ERRORES_Y_RIESGOS.md#inv-11) | El coste medio lo calcula el servidor, y solo cuando la entrada de mercancía ya está confirmada. Repetir no vuelve a mezclar el precio. | Migración `20261223120000_inv11_coste_recepcion` aplicada en QA el 23/12 | PGlite (24) y pantalla |
| [INV-07](11_ERRORES_Y_RIESGOS.md#inv-07) | El cambio y el relleno de aceite descuentan el stock en el servidor. Al eliminar el registro, el aceite vuelve. | Migración `20261223130000_inv07_aceite_servidor` aplicada en QA el 23/12 | PGlite (28) y pantalla |
| [INV-08](11_ERRORES_Y_RIESGOS.md#inv-08) | El ajuste entre productos mueve los dos productos en una sola operación del servidor. El gasto por la diferencia se anota solo cuando el servidor lo confirma. | Migración `20261223140000_inv08_ajuste_entre_productos` aplicada en QA el 23/12 | PGlite (23) y pantalla |
| [INV-17](11_ERRORES_Y_RIESGOS.md#inv-17) | El ABC y la rotación usan el consumo de los últimos 12 meses calculado en el servidor, no los últimos 2.000 movimientos descargados. | Migración `20261223150000_inv17_resumen_consumo` aplicada en QA el 23/12 | PGlite (19) y pantalla |
| [INV-29](11_ERRORES_Y_RIESGOS.md#inv-29) | Regla única sin conexión: toda acción que mueve stock espera al servidor; si la red falla, se rechaza con «Sin conexión con el servidor.» y se dice en qué estado queda todo. La entrada de mercancía no confirmada se quita del equipo. | Solo pantalla, sin migración | Pantalla (con guardia de acciones) |

## INV-10: saldo inicial

**Antes.** El stock con el que se daba de alta un producto se escribía sin movimiento. En la
simulación S22, un producto creado con 6 unidades tenía 0 movimientos. El historial nunca
cuadraba con la cifra, y el Kardex mostraba una fila «Saldo inicial (sin movimiento registrado)».

**Ahora.**

- Nuevo tipo de movimiento `SALDO_INICIAL`. Los demás tipos no cambian.
- Un disparador en `stock_ubicacion` registra el movimiento cuando la fila nace con existencias y
  hay un usuario. Cubre las dos vías que crean la fila con stock (el catálogo y la lista heredada
  de productos) sin cambiar esas funciones. Las filas que nacen a cero, como las de una recepción,
  no dejan nada.
- `inv10_registrar_apertura(empresa, local)`: para cada producto cuyo stock no coincide con la suma
  de sus movimientos, un movimiento `SALDO_INICIAL` con la diferencia, marcado como apertura.
  - No cambia el stock. Repetirla no añade nada.
  - Solo Propietario o Encargado con acceso al local.
  - Los locales con stock por espacios tienen su propio libro y se rechazan
    (`stock_espacial_no_soportado`).
  - Conviene hacerla sin recuentos abiertos: un recuento abierto antes de la apertura, al
    aplicarse, se rechaza con «stock_base_obsoleto» y hay que repetirlo. No se pierde nada.
- En la pantalla, el movimiento se llama «Saldo inicial». No cuenta como entrada ni como salida,
  así que no infla las compras ni el consumo.

**En QA (23/12).** Migración aplicada. No se ha ejecutado ninguna apertura: QA-A1 no se toca, y
QA-A2 tiene el stock por espacios preparado. Comprobado tras aplicar: disparador presente, anon
sin permiso, authenticated con permiso, 0 movimientos `SALDO_INICIAL` y QA-A1 con la misma huella
(98 pagos).

**Marcha atrás.** `supabase/production-migrations/inventario-fase2/R10_deshacer_inv10_saldo_inicial.sql`
borra los movimientos `SALDO_INICIAL` (no cambian el stock), el disparador y la función, y deja
los tipos como estaban. Se ensaya en la prueba PGlite.

**Pruebas.**

- `tests/inventario/inv10-saldo-inicial-pglite-contract.mjs`: 32 comprobaciones (alta, casos sin
  movimiento, apertura positiva y negativa, repetición, permisos, espacios, deshacer).
- `tests/inventario/inv10-saldo-inicial-ui-runtime.mjs`: nombre en el Kardex, no es entrada ni
  salida, y el saldo cuadra sin fila extra.

## INV-09: reconciliación de verdad

**Antes.** Para los productos del servidor, la pantalla «Reconciliación» comparaba el stock
consigo mismo. Siempre decía «OK, diferencia 0», también con un movimiento discordante inyectado
(simulación S23). El indicador «Descuadres de stock» del resumen daba una falsa tranquilidad.

**Ahora.**

- `inv09_reconciliar_stock(empresa, local)` calcula en el servidor, producto a producto, el stock
  frente a la suma de todos sus movimientos, separado en almacén y piso. Es solo lectura y la puede
  consultar cualquier miembro con acceso al local.
  - En los locales con stock por espacios compara los saldos por espacio con su propio libro.
  - Marca los productos que ya tienen asiento de apertura (INV-10).
- La pantalla usa ese cálculo para los productos del servidor:
  - cada descuadre aparece con su cantidad y su importe aproximado (diferencia × coste);
  - si el servidor no responde, el producto queda «Sin comprobar»: ni se da por bueno ni cuenta
    como descuadre, y se explica por qué;
  - el botón «Corregir caché» ya no aparece en esos productos, porque no los arreglaba;
  - si hay descuadres, el Propietario o el Encargado pueden registrar el asiento de apertura desde
    la propia pantalla, con confirmación. No cambia ninguna cantidad; si no están seguros del
    stock, la pantalla les sugiere hacer antes un recuento.
- El cálculo se repite al cambiar de local, cuando llegan movimientos nuevos y tras registrar la
  apertura.

**En QA (23/12).** Migración aplicada. anon sin permiso, authenticated con permiso, función de
solo lectura. Hoy QA-A2 tiene 16 productos y los 16 descuadran: su stock se cargó antes de
INV-10. Es lo que la pantalla mostrará hasta que se registre la apertura. QA-A1 sigue igual.

**Marcha atrás.** `supabase/production-migrations/inventario-fase2/R09_deshacer_inv09_reconciliacion.sql`
quita la función. No hay datos que borrar.

**Pruebas.**

- `tests/inventario/inv09-reconciliacion-servidor-pglite-contract.mjs`: 21 comprobaciones (cuadra,
  descuadre provocado en almacén y piso, sin movimientos, apertura, espacios, permisos, solo
  lectura, deshacer).
- `tests/inventario/inv09-reconciliacion-ui-runtime.mjs`: descuadre con importe, «Sin comprobar»,
  llamada al servidor y conexión con la pantalla.

## INV-11: coste medio en el servidor

**Antes.** Al recibir mercancía, el navegador mezclaba el coste de compra con el coste anterior
*antes* de preguntar al servidor. Si el servidor rechazaba la entrada, el coste ya estaba
cambiado y no se deshacía (simulación S15: 0,25 € → 1,5075 € con la recepción rechazada). Un
reintento podía volver a mezclar el mismo precio.

**Ahora.**

- `inv11_aplicar_coste_recepcion(operación, empresa, local, costes)` solo acepta una recepción ya
  registrada en el servidor y no anulada, y solo los productos que entraron en ella. La pueden
  usar el Propietario o el Encargado con acceso al local.
- Para cada producto calcula el coste medio ponderado:
  (stock anterior × coste anterior + unidades recibidas × coste de compra) ÷ (stock anterior + unidades).
  - El stock anterior es el de justo antes de esa entrada. Si después hubo ventas, no cambian
    el cálculo.
  - Sin stock o sin coste anterior, el coste nuevo es el de la compra.
  - En los locales con stock por espacios, el stock anterior sale de los saldos por espacio.
- Guarda el coste en la lista de productos, así que el cambio queda en el historial de precios.
- Cada recepción se aplica una sola vez: repetir con los mismos costes devuelve lo ya aplicado, y
  con otros costes da error.
- La pantalla ya no toca el coste antes de tiempo:
  - primero confirma la entrada en el servidor y después pide el coste;
  - guarda el coste que devuelve el servidor;
  - si el coste falla, la mercancía queda recibida y la pantalla avisa de que hay que revisar el
    coste. En el albarán, el aviso también queda en la auditoría.
- Los productos creados en la propia recepción nacen con el coste de compra, como antes.

**Pendiente de decidir.** El aviso de «variación de precio» (±3 %) sigue saliendo del navegador,
porque solo informa. El coste de lo que se elabora en Producción tampoco ha cambiado: se revisará
aparte.

**En QA (23/12).** Migración aplicada. anon sin permiso, authenticated con permiso, registro de
costes sin acceso directo. No se ha recibido mercancía de prueba. QA-A1 sigue igual.

**Marcha atrás.** `supabase/production-migrations/inventario-fase2/R11_deshacer_inv11_coste_recepcion.sql`
quita la función y su registro. Los costes ya guardados se quedan como están.

**Pruebas.**

- `tests/inventario/inv11-coste-recepcion-pglite-contract.mjs`: 24 comprobaciones (cálculo con
  ventas posteriores, sin stock anterior, repetición, conflicto, recepción anulada o ajena,
  permisos, espacios, deshacer).
- `tests/inventario/inv11-coste-recepcion-ui-runtime.mjs`: costes por producto, llamada al
  servidor después de la entrada y aviso en las dos pantallas de recepción.

## INV-07: aceite de freidoras

**Antes.** El cambio y el relleno de aceite solo descontaban el stock en el equipo. Al recargar
volvía la cifra del servidor (simulación S08: de 5 a 6 garrafas), así que el aceite nunca bajaba
y no avisaba de reponer.

**Ahora.**

- Hay un tipo de movimiento nuevo, «Consumo interno», que en el Kardex aparece con ese nombre.
- `inv07_registrar_consumo_aceite` descuenta el aceite en el servidor: primero del almacén y
  después del piso.
  - La cantidad se pasa a unidades de stock: 25 L de una garrafa de 25 L es 1 garrafa, y 5 L
    son 0,2.
  - Cada registro se aplica una sola vez, aunque se repita la llamada.
- Pueden registrarlo el Propietario, el Encargado y Churrero/a, los cargos que ven por defecto
  la pantalla del aceite. Cajero/a no puede.
- `inv07_anular_consumo_aceite`: al eliminar un registro de aceite, el aceite vuelve tal como
  salió, con un movimiento de anulación enlazado. Solo se puede anular una vez.
- La pantalla espera al servidor:
  - si el servidor rechaza el registro, no se guarda y se explica por qué;
  - si falla la eliminación, el registro sigue guardado;
  - los registros anteriores a este cambio nunca descontaron en el servidor, así que se borran
    sin tocar el stock y la pantalla lo dice.
- En modo local, con un solo equipo y sin servidor, todo funciona como antes.

**Decisiones.**

- **No se puede registrar más aceite del que hay.** El servidor no admite stock negativo. Antes
  se podía forzar escribiendo «CONFIRMO»; ahora, con servidor, la pantalla pide registrar antes la
  entrada del aceite o hacer un recuento. En modo local, la opción de forzar sigue igual.
- **El aceite tiene que admitir decimales** para registrar rellenos parciales. Si no los admite,
  el mensaje indica que se marque «¿Se cuenta con decimales?» en Productos.
- **Locales con stock por espacios:** todavía no están soportados, igual que Producción
  (INV-01). Se avisa y no se guarda nada.

**En QA (23/12).** Migración aplicada. anon sin permiso, authenticated con permiso. No se ha
registrado aceite de prueba. QA-A1 sigue igual.

**Marcha atrás.** `supabase/production-migrations/inventario-fase2/R07_deshacer_inv07_aceite_servidor.sql`
quita las funciones. Los consumos ya registrados no se borran, porque el aceite se gastó de verdad
y explican el stock. Si hay alguno, también se conserva su tipo de movimiento.

**Pruebas.**

- `tests/inventario/inv07-aceite-servidor-pglite-contract.mjs`: 28 comprobaciones (cambio, relleno
  con decimales, repetición, falta de aceite, permisos por cargo, espacios, anulación, deshacer).
- `tests/inventario/inv07-aceite-ui-runtime.mjs`: llamada al servidor sin tocar el stock local,
  errores, eliminación, registros antiguos y modo local.
- Se ajustó `tests/pm19/p05-comportamiento-guardia-contract.mjs`: el relleno ahora es asíncrono y
  la prueba espera su resultado.

## INV-08: ajuste entre productos

**Antes.** El «Ajuste entre productos» hacía dos movimientos solo en el equipo y anotaba un gasto
por la diferencia de valor. Al recargar volvía el stock, pero el gasto se quedaba (simulación S09:
stock restaurado y gasto de 2 € creado). Si se repetía el ajuste, se acumulaban gastos.

**Ahora.**

- Hay un tipo de movimiento nuevo, «Ajuste entre productos», que en el Kardex aparece con ese nombre.
- `inv08_ajustar_entre_productos` hace el ajuste en el servidor, en una sola operación (todo o nada):
  - el producto que sale se descuenta primero del almacén y después del piso;
  - el que entra se suma al almacén;
  - si no hay bastante del que sale, no cambia nada;
  - repetir la misma operación no vuelve a mover el stock.
- El valor que sale, el que entra y la diferencia se calculan con los costes guardados en el
  servidor. Si a alguno de los dos productos le falta el coste, la diferencia no se calcula.
- Solo pueden hacerlo el Propietario y el Encargado, como el resto de ajustes de stock.
- La pantalla espera al servidor:
  - el gasto por la diferencia se anota solo después de que el servidor confirme el ajuste, con
    una identidad ligada a la operación;
  - si el servidor rechaza el ajuste, no se anota ningún gasto y se explica por qué;
  - si falta algún coste, el ajuste se hace, no se anota gasto y la pantalla lo avisa;
  - el botón se desactiva mientras se guarda, para no hacer el ajuste dos veces.
- En modo local, con un solo equipo y sin servidor, todo funciona como antes.

**Límites.**

- El gasto sigue guardándose en la lista de gastos generales, no en el servidor junto al ajuste.
  Si el equipo se cierra justo después de que el servidor confirme el ajuste, el stock queda bien
  pero el gasto podría no anotarse; el error es el contrario al de antes y no se duplica nada.
- Locales con stock por espacios: todavía no están soportados, igual que Producción y el aceite.

**En QA (23/12).** Migración aplicada. anon sin permiso, authenticated con permiso. No se ha hecho
ningún ajuste de prueba. QA-A1 sigue igual.

**Marcha atrás.** `supabase/production-migrations/inventario-fase2/R08_deshacer_inv08_ajuste_entre_productos.sql`
quita la función. Los ajustes ya registrados no se borran, porque explican el stock. Si hay alguno,
también se conserva su tipo de movimiento.

**Pruebas.**

- `tests/inventario/inv08-ajuste-entre-productos-pglite-contract.mjs`: 23 comprobaciones (ajuste,
  orden almacén y piso, valor, repetición, falta de stock sin cambios, permisos por cargo,
  decimales, espacios, producto sin coste, deshacer).
- `tests/inventario/inv08-ajuste-entre-productos-ui-runtime.mjs`: llamada al servidor sin tocar el
  stock local, gasto solo tras confirmar, errores, producto sin coste y modo local.

## INV-17: resumen de consumo en el servidor

**Antes.** El ABC, la rotación del inventario y las sugerencias de compra se calculaban con los
movimientos descargados, que son como mucho los últimos 2.000. Con 150 líneas al día, «12 meses»
acababan siendo unas dos semanas, y no se avisaba del corte.

**Ahora.**

- `inv17_resumen_consumo(empresa, local, días = 365)` calcula en el servidor, para cada producto
  del local, las unidades consumidas, la primera y la última fecha con consumo y cuántos días hubo
  consumo. Es solo de lectura y no guarda nada. Puede leerlo cualquier miembro con acceso al local.
- Qué cuenta como consumo:
  - las ventas, menos sus devoluciones y anulaciones;
  - las salidas de uso: salida manual, merma, ingredientes de producción, consumo interno (aceite)
    y pérdidas de recuento; si se anulan, se restan.
- No es consumo: recepciones, traslados, devoluciones a proveedor, ajustes entre productos, saldo
  inicial, lo que sale de producción y las sobras de recuento.
- Una devolución o anulación cuenta en la fecha de la venta o salida original. Así, devolver hoy una
  venta de hace más de un año no resta nada del último año.
- Las fechas son las de España peninsular (Europe/Madrid).
- La pantalla pide el resumen al abrir el local y, con un segundo y medio de margen, cada vez que
  cambian los movimientos. El ABC (en Productos) y la rotación (en Reportes) lo usan para los
  productos de ese local.
- Reportes dice de dónde sale el consumo: «Consumo calculado en el servidor: últimos 365 días,
  N movimientos». Si el servidor no responde y hay 2.000 movimientos descargados, avisa de que el
  cálculo puede quedarse corto.
- En modo local, con un solo equipo y sin servidor, todo funciona como antes: allí están todos los
  movimientos.

**Cambio de criterio.** La pantalla contaba como consumo cualquier salida, también los traslados a
otro local, las devoluciones a proveedor y las anulaciones de entradas. El servidor solo cuenta el
uso real. Por eso el consumo y la clase ABC de algún producto pueden bajar un poco respecto a antes.

**Límites.**

- La rotación cuenta ahora el consumo desde la primera salida de los últimos 12 meses; antes contaba
  desde la primera salida descargada.
- El margen por producto (90 días) sigue calculándose con los movimientos descargados: necesita el
  precio de cada venta y no forma parte de esta tarea.

**En QA (23/12).** Migración aplicada. anon sin permiso, authenticated con permiso. QA-A1 sigue
igual.

**Marcha atrás.** `supabase/production-migrations/inventario-fase2/R17_deshacer_inv17_resumen_consumo.sql`
quita la función. No hay datos que conservar: la pantalla vuelve a su cálculo y avisa del corte.

**Pruebas.**

- `tests/inventario/inv17-resumen-consumo-pglite-contract.mjs`: 19 comprobaciones (ventas con
  devolución y anulación, salidas de uso, lo que no es consumo, ventana de días, otro local, fechas,
  permisos, 10.000 movimientos cuya suma coincide con la de la base de datos, deshacer).
- `tests/inventario/inv17-resumen-consumo-ui-runtime.mjs`: carga del resumen, consumo y rotación con
  y sin servidor, aviso, y que el ABC, la rotación y Reportes lo usan.
- Se ajustó `tests/pm09/la008-rotation-margin-contract.mjs`: la rotación sigue usando la familia de
  venta cuando no hay servidor, ahora dentro del resumen del servidor.

## INV-29: sin conexión, rechazo claro

**Antes.** Unas acciones del inventario exigían conexión y otras la aceptaban en el equipo y se
perdían al recargar (producción, aceite, encargos, ajuste entre productos, recepción sin albarán).
Las fases 1 y 2 pasaron todas al servidor, pero quedaban dos huecos:

- los mensajes de error no distinguían un corte de red de cualquier otro fallo, y alguno enseñaba
  el error técnico tal cual («Failed to fetch»);
- al confirmar un albarán o recibir un pedido, la pantalla sumaba la mercancía al stock del equipo
  antes de que el servidor confirmara. Si el servidor fallaba, avisaba del error, pero la cifra
  subida y el movimiento se quedaban en pantalla hasta recargar.

**Regla (la alternativa recomendada a corto plazo: exigir conexión).**

- Ninguna acción que mueve stock dice «hecho» sin la confirmación del servidor. Con servidor
  configurado, si la red falla, se rechaza y no cambia nada.
- Cuando la causa es un corte (petición fallida, tiempo agotado o equipo sin red), el mensaje empieza
  por «Sin conexión con el servidor.» y sigue con en qué estado queda todo: «No se ha guardado», «El
  encargo sigue entregado», «El registro sigue guardado», etc. Un rechazo del propio servidor (sin
  permiso, sin stock) no se confunde con un corte.
- Se aplica a producción, aceite, encargos, ajuste entre productos, asiento de apertura,
  reconciliación, decimales y stock mínimo, y entrada de mercancía. Las devoluciones, las salidas,
  los traslados y el conteo ya rechazaban sin conexión y guardan su borrador; no cambian.
- **Entrada de mercancía no confirmada:** si el servidor no confirma un albarán o la recepción de un
  pedido, se quita del equipo lo que la pantalla había sumado: el stock (si una parte ya se había
  gastado en el equipo, vuelve como déficit) y los movimientos sin confirmar. Al reintentar no se
  vuelve a sumar en el equipo: se espera al servidor y luego se recarga su cifra.
- En modo local, con un solo equipo y sin servidor, todo funciona como antes.

**Guardia.** La prueba localiza cada acción que mueve stock en el equipo y comprueba que antes mira el
servidor (o que solo se usa sin servidor). Si alguien añade una acción nueva que mueva stock solo en el
equipo, la prueba falla hasta que se añada a la lista con su comprobación.

**Límite.** No hay cola sin conexión: lo rechazado hay que repetirlo cuando vuelva la red. La cola
completa con identificador visible es una tarea aparte (60–80 h según la auditoría).

**En QA.** No necesita migración. Producción no se ha tocado.

**Pruebas.**

- `tests/inventario/inv29-sin-conexion-ui-runtime.mjs`: detección del corte, mensaje de cada acción
  de servidor con la red cortada, marcha atrás de la entrada no confirmada, su uso en albarán y
  pedido, y la guardia de acciones que mueven stock.
- Se ajustaron `tests/inventario/inv02-decimales-producto-ui-runtime.mjs` y
  `tests/inventario/inv09-reconciliacion-ui-runtime.mjs`: cargan también la regla común sin conexión.

## Prueba en el navegador (QA-A2, 23/12/2026)

Con la cuenta de pruebas de QA reactivada solo durante la prueba y desactivada al terminar. Local QA-A2;
QA-A1 y producción no se han tocado (huella de QA-A1 igual antes y después).

| Qué | Resultado |
|---|---|
| INV-29 sin conexión | Con la llamada al servidor cortada, el asiento de apertura y el ajuste entre productos rechazan con «Sin conexión con el servidor. … No ha cambiado nada; vuelve a intentarlo.» El servidor no cambió (mismo stock y mismos movimientos). |
| INV-09 reconciliación | Antes: 15 productos con stock que sus movimientos no explicaban (stock cargado sin movimientos). |
| INV-10 asiento de apertura | Registrado: 16 saldos iniciales (uno por fila de stock del local; la pantalla lista 15 productos). Después: 15 correctos, 0 discrepancias. El stock no cambió. |
| INV-08 ajuste entre productos | 1 unidad de Agua (QA) pasa a Refresco (QA): 101→100 y 100→101, dos movimientos con su motivo. Los productos no tienen coste, así que no se anota gasto y la pantalla lo dice. La reconciliación sigue en 0 discrepancias. |
| INV-17 rotación | «Consumo calculado en el servidor: últimos 365 días, 64 movimientos.» |
| INV-07 aceite | La pantalla carga; QA-A2 no tiene freidoras, así que no se registró nada (cubierto por sus pruebas). |

**Dos fallos de pantalla encontrados y corregidos:**

- La vista previa del ajuste decía «✓ Mismo coste: el ajuste no genera ninguna diferencia de dinero»
  cuando a los dos productos les faltaba el coste. Ahora dice «Falta el coste de algún producto: se hará
  el ajuste de stock, pero la diferencia de valor no se anotará como gasto», con el mismo criterio que el
  servidor (coste mayor que 0).
- En el Kardex, la fila del ajuste mostraba solo el motivo escrito y no decía que era un ajuste. Ahora:
  «Ajuste entre productos · motivo».

Ambos con prueba en `tests/inventario/inv08-ajuste-entre-productos-ui-runtime.mjs` (vista previa y
Kardex), vistas fallar antes del cambio.

**No probado en el navegador:** la marcha atrás de la entrada de mercancía no confirmada (INV-29) y el
coste medio con la entrada (INV-11), porque exigen crear albaranes o pedidos de prueba; quedan cubiertos
por sus pruebas automáticas.

## Producción

Paquete preparado el 23/12/2026 en
[`supabase/production-migrations/inventario-fase2/`](../../supabase/production-migrations/inventario-fase2/README.md):
orden, huellas, comprobaciones de solo lectura antes y después y un «deshacer» ensayado para cada
migración.

**Migraciones aplicadas el 23/12/2026** con la autorización expresa del propietario, una a una y en
este orden, sin `db push` ni `migration repair`:

1. Comprobación previa (solo lectura): todo correcto; las siete dependencias y las columnas, iguales
   a QA. Producción tenía 9 operaciones y 9 movimientos de stock.
2. INV-10, INV-09, INV-11, INV-07, INV-08 e INV-17, cada una con el mismo nombre y el mismo texto que en QA.
3. Comprobación posterior (`POSTFLIGHT_solo_lectura.sql`): las 14 filas salen bien (huellas, permisos,
   lista de tipos, disparador y tabla, iguales a QA). Siguen 9 operaciones y 9 movimientos: no se tocó
   ningún dato.

**Programa publicado el 23/12/2026**, con la autorización expresa del propietario:

- PR 285 fusionado en `main`.
- PR 287 (sincronizar `release` en `main`, sin cambios de archivos), autorizado aparte: hacía falta
  para que la comprobación `p2-p06` del PR 286 pudiera verificar el historial.
- PR 286 (`main` → `release`) fusionado con todas las comprobaciones en verde (35 correctas, 4 neutras).
- La web de producción ya pide `fuente.js?v=inventario-f2-vis-20261223`.

