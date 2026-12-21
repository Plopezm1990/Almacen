# Espacios por local — fase 3: inventario de escritores de stock

Fecha: 17/12/2026  
Rama: `codex/espacios-locales-qa-20261217-v2`  
Base: PR #260 sobre `release`

## Objetivo

Identificar todas las rutas que escriben o revierten existencias antes de
activar `stock_espacio_activacion` en cualquier local. La fase no cambia
comportamiento por sí sola: sirve para que cada adaptación conserve una única
identidad `operation_id`, actualice el resumen heredado cuando corresponda y
escriba el ledger por espacio en la misma transacción.

## Inventario confirmado en el repositorio

| Área | RPC o ruta actual | Modelo actual | Adaptación requerida |
|---|---|---|---|
| Venta rápida | `abc_venta_rapida_efectivo`, `abc_completar_venta_rapida` | Cobro y venta rápida; el descuento de stock llega por las rutas existentes | Resolver espacio de origen, llamar al ledger por línea y conservar reversión/idempotencia |
| Venta TPV | `registrar_venta_stock_pm09`, `registrar_venta_stock_carrito_pm09`, `registrar_venta_stock_carrito` | `movimientos_stock`/`stock_ubicacion` | Distribución por espacio confirmada en servidor; no confiar en el navegador |
| Anulación de venta | `revertir_venta_stock_pm09`, `revertir_venta_stock_carrito_pm09`, `revertir_venta_stock_carrito` | Reversos del movimiento heredado | Crear reversos por cada tramo espacial y bloquear doble reversión |
| Traspaso local | `trasladar_stock_interno` | Almacén/piso heredados | Sustituir solo cuando el local esté `ACTIVO`; durante `PREPARADO` mantener ruta heredada |
| Traspaso entre locales | `trasladar_stock_entre_locales` | Operación entre dos locales | Añadir origen y destino espacial, permisos y bloqueo de ambos locales |
| Recepción | `registrar_entrada_stock` | Entrada al almacén heredado | Asignación de espacio principal o selección explícita; compatibilidad con recepción parcial |
| Salida manual | `registrar_salida_stock` | Salida del almacén heredado | Registrar espacio de salida, motivo, actor y reverso |
| Inventario/conteo | `pm12_confirmar_ajuste_stock`, `pm12_cancelar_conteo_stock` | Ajustes y cancelaciones por almacén/piso | Comparar por espacio, aplicar diferencias no negativas y revertir por tramo |
| Producción | lógica de producción y `traspasarStock` en `fuente.js` | Stock agregado y piso/almacén | Consumir ingredientes y producir resultado en espacios configurables |
| Cocina | `abc_resolver_merma_comanda_linea` y resoluciones A10 | Comandas y decisiones de merma | Conservar espacio de consumo o merma, sin doble descuento |
| Devolución cliente | `registrar_devolucion_venta_pm09` / `registrar_devolucion_venta` | Entrada o merma según reglas | Devolver al espacio elegido y enlazar con la venta original |
| Devolución proveedor | `registrar_devolucion_proveedor` | Salida del stock heredado | Salida espacial y reversión trazable |
| Catálogo | `abc_catalogo_guardar_productos`, `abc_productos_guardar_lista` | Inicialización/actualización de saldos | No crear stock fuera de espacios asignados; resolver compatibilidad de productos |

## Reglas de implementación

1. No se harán escrituras directas desde React en `stock_espacio_saldo`,
   `stock_espacio_movimientos` ni `stock_producto_espacios`.
2. Cada escritor debe seguir usando una sola fila de `stock_operaciones` como
   identidad global. El detalle por espacio debe referenciarla; no se crearán
   identificadores paralelos.
3. La asignación de espacio debe decidirse en servidor o validarse allí con
   `stock_producto_espacios`; el navegador solo propone una selección.
4. El resumen heredado y el ledger espacial deben quedar coordinados durante
   la transición. No se crearán triggers bidireccionales ni dos fuentes de
   verdad.
5. Las operaciones que no tengan adaptación completa deben encontrar el local
   en `PREPARADO` y usar la ruta heredada sin cambiar cantidades espaciales.
6. La activación a `ACTIVO` solo será posible después de adaptar y probar todos
   los escritores de la tabla anterior.
7. El resolver de cargos personalizados debe sustituir las comprobaciones
   genéricas de propietario/encargado donde el permiso sea configurable.

## Orden de adaptación

1. Recepción y salida manual: son las rutas más simples para probar saldo,
   fraccionabilidad, mínimos y reverso.
2. Traspaso interno: prueba origen/destino, bloqueo estable, parcial e
   idempotencia.
3. Inventario/conteo: prueba diferencias, cancelación y reconstrucción.
4. Venta rápida y venta TPV: prueba consumo real, múltiples líneas y cobro.
5. Anulación, devoluciones y mermas: prueba compensaciones y trazabilidad.
6. Cocina y producción: prueba consumo de ingredientes y resultados.
7. Traspaso entre locales y catálogo: cierra los casos multi-local.

## Criterios de cierre de la fase

- Cada escritor tiene una función de destino documentada y una prueba de
  servidor.
- Las rutas antiguas siguen funcionando cuando el local está `PREPARADO`.
- No se activa QA-A2 hasta que la matriz de escritores esté completa.
- No se aplica ninguna migración a producción.

## Primer adaptador aplicado en QA

Como primer paso de implementación se añadió `20261218100000_espacios_locales_writer_adapters.sql`,
registrado por Supabase QA como `20261217221147 / espacios_locales_writer_adapters`.

- `registrar_entrada_stock_espacio` coordina recepción, `stock_ubicacion`,
  `movimientos_stock` y `stock_espacio_movimientos` en una transacción.
- `registrar_salida_stock_espacio` coordina salida manual, espacio compatible,
  saldo espacial y resumen heredado en una transacción.
- Ambos adaptadores exigen `ACTIVO`, sesión autenticada, permisos de stock,
  asignación producto-espacio y una única identidad `operation_id`.
- La salida rechaza espacios sin cubeta heredada compatible (`ALMACEN` o
  `VENTA`) hasta que exista la tabla explícita de compatibilidad para zonas
  nuevas.
- En QA-A2 no se ejecutó ninguna operación: continúa `PREPARADO`, con 0
  movimientos espaciales y saldo agregado 2102. QA-A1 mantiene 0 movimientos.

La conexión de la interfaz y la activación del local quedan pendientes hasta
terminar los adaptadores de traspasos, inventario, ventas, devoluciones,
mermas, cocina y producción.

## Traspaso interno

El commit `44bc19ff` conecta el flujo existente almacén↔piso con
`trasladar_stock_espacio` cuando el estado del local es `ACTIVO`. Resuelve los
espacios activos de tipo `ALMACEN` y `VENTA`, conserva el mismo
`operation_id`, y traduce los errores de saldo insuficiente, incompatibilidad
de cubetas y conflicto de operación sin modificar el stock cuando falla.
Mientras el local está `PREPARADO`, conserva `trasladar_stock_interno` para
que el flujo actual siga funcionando durante la transición.

Los traspasos entre locales, las zonas de preparación y los inventarios por
espacio todavía no están adaptados; se mantienen en el inventario pendiente.

## Compatibilidad explícita de cubetas

La migración `20261218130000_espacios_locales_cubeta_compatibilidad.sql` se
aplicó únicamente en QA y quedó registrada como
`20261217224451 / espacios_locales_cubeta_compatibilidad`.

La tabla `stock_espacio_cubeta_compatibilidad` permite que el propietario
asigne de forma explícita un espacio a `ALMACEN`, `VENTA`, `PREPARACION`,
`COCINA` o `PRODUCCION`, con una sola asignación activa por cubeta y local.
Incluye lectura RLS por local, escrituras directas revocadas y la RPC
`configurar_espacio_cubeta`.

La aplicación se verificó sin insertar asignaciones: QA-A1 tiene 0 filas,
QA-A2 tiene 0 filas, QA-A1 continúa con 0 espacios y QA-A2 con sus 2 espacios.
La tabla queda preparada para sustituir las inferencias por tipo de espacio en
los escritores siguientes; no activa ningún flujo ni cambia saldos.

La implementación del núcleo y la preparación de QA-A2 están documentadas en
`ESPACIOS_LOCAL_QA_FASE2_STOCK_NUCLEO_2026-12-17.md`.

## Proyección heredada del traspaso

La migración `20261218150000_espacios_locales_traspaso_proyeccion.sql` corrige
la primera limitación detectada en la revisión profunda: cuando el local esté
`ACTIVO`, un traspaso `ALMACEN -> VENTA` o `VENTA -> ALMACEN` actualiza en la
misma transacción el saldo espacial y las columnas heredadas
`stock_ubicacion.almacen/piso`. El movimiento de `movimientos_stock` queda
enlazado desde los dos movimientos espaciales mediante `movimiento_stock_id`.

La ruta exige que ambos espacios tengan una asignación explícita de cubeta
`ALMACEN` o `VENTA`. Si uno pertenece solo a `PREPARACION`, `COCINA` o
`PRODUCCION`, o no tiene asignación, devuelve `traslado_proyeccion_ambigua` y
no cambia ningún saldo. Si ambos espacios pertenecen a la misma cubeta, el
traslado conserva la proyección heredada sin inventar un movimiento agregado.

La aplicación en QA se hizo solo como reemplazo de RPC, sin activar ningún
local ni ejecutar traspasos:

- QA-A2: estado `PREPARADO`, 0 movimientos espaciales y 0 asignaciones activas
  de cubeta.
- QA-A1: sin fila de activación, sin movimientos espaciales y sin cambios en
  las tablas nuevas.
- Producción: no se ejecutó ninguna escritura ni migración.

## Decisión para inventario por espacio

La revisión profunda de PM12 concluye que no es seguro añadir simplemente un
`espacioId` al ajuste heredado. El conteo actual calcula diferencias agregadas
y genera traspasos implícitos entre almacén y piso; esa semántica no representa
un conteo físico de un almacén concreto. La siguiente adaptación debe usar un
contrato explícito por pareja `(productoId, espacioId)`, conservar la base y
su revisión, y hacer que el servidor calcule el delta y guarde el resultado.

Se mantiene como requisito previo antes de activar QA-A2:

1. RPC específica de confirmación espacial PM12, con la misma identidad
   `pm12-ajuste-conteo:<id>:<cerradoEn>` y sin aceptar un plan ejecutable sin
   recalcularlo en servidor.
2. RPC hermana de cancelación que revierta el ledger espacial y la proyección
   heredada en la misma transacción.
3. Selector de espacio en la interfaz; no se reutilizarán los filtros
   agregados de «almacén», «piso» y «todo el local» como si fueran espacios.

## Contrato servidor PM12 por espacio

La migración `20261218170000_espacios_locales_inventario_pm12.sql` prepara la
primera parte de esa adaptación en QA mediante
`public.pm12_confirmar_ajuste_stock_espacios(text,text,text,jsonb,jsonb)`.
Todavía no conecta la interfaz ni permite operar en locales `PREPARADO` o
`PAUSADO`.

El contrato exige, en el servidor:

- identidad exacta `pm12-ajuste-conteo:<id>:<cerradoEn>`;
- contexto de empresa/local autorizado y activación `ACTIVO`;
- intención `modeloStock = ESPACIOS`, estado `PARCIAL` o `COMPLETADO` y lista
  explícita de `espaciosIds`;
- una base única por pareja `(productoId, espacioId)`, con `cantidadBase` y,
  opcionalmente, `revisionBase` para rechazar recuentos obsoletos;
- saldo espacial bloqueado en orden estable, cantidad no negativa y precisión
  validada por el producto;
- cálculo de los deltas en el servidor, sin confiar en un plan ejecutable
  enviado por el navegador;
- proyección heredada explícita mediante cubetas `ALMACEN` y `VENTA`, sin
  inventar traspasos entre espacios y rechazando proyecciones ambiguas;
- registro durable en `stock_operaciones`,
  `stock_espacio_operacion_detalle`, `stock_espacio_movimientos` y
  `movimientos_stock`, con replay idempotente y actor autenticado.

Evidencia de aplicación, solo QA (`qjqorixtkilwsndqayyx`):

- la RPC existe con la firma esperada;
- QA-A2 conserva estado `PREPARADO`;
- QA-A1 conserva 0 filas de activación;
- no se creó ningún detalle ni movimiento espacial por esta preparación;
- no se activó ningún local, no se ejecutó ningún conteo y producción no se
  tocó.

La cifra de movimientos heredados PM12 observada en QA es histórica y no se
atribuye a esta migración; la evidencia nueva de esta fase es 0 detalles PM12
y 0 movimientos espaciales nuevos. La prueba funcional autenticada queda
pendiente hasta preparar la activación controlada de QA-A2 y el contrato de
cancelación/reversión espacial.

## Conexión de la interfaz PM12 espacial

El commit `f1cf6e43` conecta la pantalla de inventario ciego con el contrato
espacial sin cambiar el comportamiento heredado:

- el selector de espacios activos solo se muestra cuando el servidor devuelve
  que el local está `ACTIVO` para stock espacial;
- al iniciar el conteo, la interfaz lee `stock_estado_espacio` y conserva por
  línea `productoId`, `espacioId`, `cantidadBase` y `revisionBase`;
- el botón de aplicar no construye un plan legado: el adaptador envía las
  bases al RPC PM12 espacial para que el servidor calcule los deltas;
- si el local está `PREPARADO`, si no hay sesión sincronizada o si falta la
  revisión de una base, la acción queda bloqueada y no se modifica stock;
- `fuente.js` y `source-recovery/fuente-recuperado.js` mantienen paridad exacta.

Pruebas locales de esta conexión: `P10_PM12_SPATIAL_ADAPTER=PASS`, contrato
estructural de espacios correcto, preflight F7 correcto, manifiesto CI válido
(451 entradas, 434 activas), comprobación de sintaxis y recuperación de fuente
con `SOURCE_RECOVERY_CHECK=PASS`.

Esto deja preparada la ruta de pantalla, pero no significa que el objetivo esté
cerrado: QA-A2 continúa `PREPARADO`, no se ha creado ninguna asignación de
cubeta ni se ha ejecutado un conteo espacial, y producción sigue sin cambios.

## Endurecimiento tras revisión Astra

La revisión profunda del commit `c13a366f` detectó cuatro riesgos antes de
activar QA-A2. Se corrigieron en la rama y se registraron en QA sin activar el
local:

- `pm12_confirmar_ajuste_stock_espacios` valida el recuento cero como cantidad
  válida; solo valida fraccionabilidad cuando la cantidad es positiva.
- `revisionBase` es obligatoria y se compara como `timestamptz`, evitando
  falsos conflictos por diferencias entre `+00:00` y el formato de PostgreSQL.
- El adaptador conserva todas las líneas de un conteo parcial; las bases
  enviadas al servidor solo representan las líneas contadas, sin borrar las
  pendientes de la intención.
- En locales `ACTIVO`, la RPC agregada antigua queda bloqueada con
  `stock_espacial_requiere_conteo_por_espacio`; la interfaz también oculta los
  botones agregados y deja el selector espacial como única entrada.
- La interfaz muestra el espacio seleccionado, rechaza catálogos incompletos
  y no permite crear productos sin asignación espacial dentro de un conteo.

La evidencia QA de estas correcciones es: el guard de la RPC antigua aplicado
como `espacios_locales_pm12_legacy_guard`, el endurecimiento del RPC espacial
aplicado como `espacios_locales_pm12_inventario_hardening`, `zero_guard` y
`typed_revision` presentes en la definición recuperada, QA-A2 aún `PREPARADO`,
0 movimientos espaciales nuevos y QA-A1 sin activación.

El siguiente paso sigue siendo una prueba funcional autenticada en un entorno
aislado o en una activación temporal autorizada de QA-A2; no se debe activar el
local hasta cerrar también ventas, devoluciones, mermas, cocina, producción,
traspasos entre locales, catálogo y permisos personalizados.

## Cancelación espacial PM12

La migración `20261218180000_espacios_locales_cancelacion_pm12.sql` añade
`public.pm12_cancelar_conteo_stock_espacios(text,text,jsonb,jsonb)`. La
cancelación exige el conteo original y su identidad de operación, bloquea el
conteo y la operación de reversión, comprueba cobertura tanto en
`stock_ubicacion` como en cada `stock_espacio_saldo`, y después crea los
reversos enlazados en `movimientos_stock` y `stock_espacio_movimientos`.

La operación de cancelación es idempotente, conserva el motivo, responsable y
actor, actualiza el resultado del conteo original y deja su detalle espacial
marcado como cancelado. Si falta cobertura, si ya existe un reverso o si el
conteo no tiene detalle espacial, la transacción falla completa y no deja
movimientos parciales.

La RPC se aplicó en QA después de pasar el contrato estático. La evidencia
observada es: RPC presente, QA-A2 en `PREPARADO`, QA-A1 sin activación, 0
movimientos espaciales y 0 detalles PM12. No se activa QA-A2 ni se ejecutan
cancelaciones en esta fase de preparación.
4. Revisión por saldo para detectar cambios que vuelven al mismo número y
   pruebas de doble clic, respuesta perdida, concurrencia, permisos y RLS.
5. Resolver de cargos personalizados en servidor para consultar, aplicar y
   revertir ajustes, separado de administrar espacios.
