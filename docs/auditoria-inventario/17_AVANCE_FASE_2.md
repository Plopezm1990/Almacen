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
| [INV-07](11_ERRORES_Y_RIESGOS.md#inv-07) | El aceite de freidoras descuenta stock en el servidor | Pendiente | |
| [INV-08](11_ERRORES_Y_RIESGOS.md#inv-08) | Ajuste entre productos en una sola operación | Pendiente | |
| [INV-17](11_ERRORES_Y_RIESGOS.md#inv-17) | Resumen de consumo calculado en el servidor | Pendiente | |
| [INV-29](11_ERRORES_Y_RIESGOS.md#inv-29) | Sin conexión: rechazo claro | Pendiente | |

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
