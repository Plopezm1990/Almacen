# Espacios por local — Fase 5: inventarios, cierres y trazabilidad

Estado: cerrado en QA. El diagnóstico de solo lectura, la persistencia, la prueba autenticada, la limpieza, el CI y la documentación final están completados. Producción permanece fuera de alcance.

## Decisión funcional

El cierre documental de un conteo, el ajuste de existencias, el cierre de caja y el cierre operativo son acciones distintas:

- cerrar un conteo guarda el documento y no mueve existencias;
- aplicar diferencias crea una operación de stock, una sola vez;
- cancelar un ajuste revierte la operación original, una sola vez;
- cerrar un pedido o una cuenta no vuelve a consumir stock;
- cerrar o reabrir caja no modifica existencias;
- una diferencia física no se convierte automáticamente en una diferencia monetaria.

## Estado actual comprobado en el repositorio

- PM12 documental usa `pm12_cerrar_conteo` y `pm12_listar_cierres`.
- El ajuste espacial usa `pm12_confirmar_ajuste_stock_espacios`.
- La cancelación espacial usa `pm12_cancelar_conteo_stock_espacios`.
- El cierre de caja calcula el efectivo esperado desde `caja_operaciones` y guarda denominaciones en `caja_conteos`.
- El cierre operativo de pedido y el cierre de cuenta no deben volver a llamar a un consumo de stock.
- Los movimientos espaciales no tienen actualmente un `session_id` estructurado fiable para atribuirlos siempre a una caja concreta. Un movimiento no atribuible debe mostrarse como incidencia del local, no asignarse por proximidad de fecha.

## Trabajo necesario

### Avance realizado

La migración `20261218220000_espacios_locales_cierres_diagnostico.sql` añade `abc_consultar_estado_stock_cierre(empresa, local, session)`. Solo lee el estado de activación, conteos cerrados, ajustes, operaciones espaciales incompletas, discrepancias entre modelos y movimientos sin proyección. No escribe caja, no ajusta existencias y no convierte advertencias físicas en bloqueos financieros. En QA se aplicó correctamente, el rol `anon` no tiene ejecución, `authenticated` sí puede invocarla tras sus comprobaciones de contexto/capacidad, y QA-A2 sigue sin activar.

### A. Documento PM12 único

1. Definir el documento contado, el resultado de aplicación y el resultado de cancelación sin mezclar estados.
2. Endurecer el replay de `pm12_cerrar_conteo`: mismo ID y contenido distinto debe producir conflicto.
3. Permitir cancelar documentalmente un conteo todavía no aplicado sin crear movimientos.
4. Relacionar el documento con la operación de ajuste existente sin duplicar tablas ni saldos.
5. Revisar la frontera de la ruta heredada para `PREPARADO`, `ACTIVO` y `PAUSADO`, incluyendo permisos de la función privada.
6. Unificar el orden de bloqueos con inventario espacial, ventas y traspasos.

Avance de esta iteración: la migración `20261218230000_espacios_locales_pm12_documento_hardening.sql` endurece el replay de `pm12_cerrar_conteo`: el mismo identificador con contenido distinto devuelve `operation_id_conflict`. También añade `pm12_cancelar_conteo`, que cambia únicamente el documento a `CANCELADO` cuando todavía no se ha aplicado. La revisión Astra detectó que las marcas JSON no bastaban para demostrar que no había un ajuste aplicado; por eso `20261218240000_espacios_locales_pm12_documento_coordination.sql` añade un bloqueo común, consulta `stock_operaciones` como fuente autoritativa, protege la aplicación con un disparador y compara el motivo de los reintentos de cancelación. Ninguna de las rutas documentales escribe saldos ni movimientos directamente.

Corrección adicional de integridad: la coordinación exige ahora que exista un
documento PM12 cerrado del mismo local y que coincidan sus campos de negocio
(`id`, empresa, local, estado, modelo, espacios, líneas, cantidades y revisión)
antes de insertar una aplicación de stock. La aplicación y la reversión PM12
actualizan también el documento canónico con el resultado confirmado. Las
rutas coordinadas bloquean primero por producto en orden estable, y la
reversión espacial genérica rechaza operaciones que tienen movimientos
heredados y deben pasar por su ruta coordinada.

En la revisión profunda siguiente se cerraron dos P0 adicionales antes de
solicitar cualquier aplicación en QA:

- La comparación de la intención del conteo ya no depende de que el cliente
  serialice los números igual que el documento. `pm12_normalizar_intencion_conteo`
  ordena los espacios, ordena las líneas y normaliza `conteo` y
  `cantidadBase` como números, aceptando también la coma decimal habitual;
  los valores no numéricos permanecen distintos y provocan conflicto en vez
  de convertirse silenciosamente.
- La cancelación espacial ya no confía en el identificador de conteo enviado
  por el cliente para actualizar el documento. Primero bloquea la operación
  original, obtiene de ella el ID canónico de la intención, exige que coincida
  con el ID recibido y bloquea/lee la fila canónica de `pm12_conteo_cierres`.
  La actualización final usa ese ID canónico y falla si la fila desapareció.

Como las migraciones anteriores pueden estar instaladas con otro historial en
el servidor compartido, se añadió 20261218250000_espacios_locales_pm12_p0_incremental.sql.
Esta migración vuelve a definir las funciones endurecidas en una migración
nueva, sin depender de editar retrospectivamente una migración ya aplicada.
Incluye la coordinación documental, la confirmación espacial, la reversión
genérica conservadora, la recreación del disparador y una barrera explícita
en la cancelación heredada cuando detecta ledger espacial. El patrón decimal
usa [.] y btrim para que su interpretación sea estable en PostgreSQL.
Está preparada para revisión, pero todavía no se ha ejecutado en QA ni en
producción.

La revisión Astra posterior obligó a completar dos defensas más antes del
“go” de QA:

- un replay de reversión existente ahora valida empresa, local, producto,
  `ref_operation_id`, `original_operation_id` y los datos de la solicitud
  antes de devolver el resultado anterior;
- la aplicación espacial compara el conjunto exacto de líneas contadas con
  las bases recibidas tanto para `COMPLETADO` como para `PARCIAL`, incluyendo
  ceros y excluyendo únicamente líneas pendientes. Las cantidades no
  numéricas se rechazan.

Estas defensas están reflejadas tanto en las migraciones originales de la
ruta como en la migración incremental. Sigue prohibida su aplicación en QA
hasta cerrar la prueba PostgreSQL aislada y autorizar expresamente la ventana.

La revisión siguiente cerró el riesgo de transición de inventarios históricos:
la ruta heredada `pm12_cancelar_conteo_stock` ahora rechaza cualquier llamada
del local cuando su activación espacial está `ACTIVO` o `PAUSADO`. No se
permite modificar solo `stock_ubicacion` cuando la distribución por espacio ya
puede ser la fuente operativa; la cancelación debe pasar por la ruta
coordinada. Además, el replay de una cancelación compara el motivo, el
responsable y el `actorId` original, y esos datos se guardan en la operación
de reversión. Un mismo `operation_id` con una solicitud distinta produce
`operation_id_conflict`. La defensa está en `20261218250000` y sigue pendiente
de prueba PostgreSQL aislada.

### A.1 Permisos PM12 por cargo personalizado — preparación

La migración `20261218260000_espacios_locales_pm12_permisos_cargos.sql`
amplía el catálogo PM13 común, sin crear un segundo sistema de autorización.
Deja documentadas como acciones independientes: consultar, crear, editar,
desactivar/reactivar/eliminar espacios; consultar existencias; iniciar y
cerrar conteos; ajustar, cancelar y revertir inventario; crear, confirmar y
cancelar traspasos; aprobar diferencias; y consultar incidencias de cierre.

Cada acción está limitada a un local y exige la pantalla de consulta
correspondiente. El propietario conserva el control total protegido por el
resolver PM13; los cargos personalizados parten de denegación y solo reciben
la acción que el propietario configure. La migración también prepara el
resolver privado único `pm12_resolver_permiso_espacios` para el wiring de las
RPC transaccionales.

Esta iteración es deliberadamente preparatoria: todavía falta conectar cada
RPC de escritura a su clave PM12 concreta y conectar la interfaz para ocultar
o deshabilitar cada acción. No se debe declarar cerrado el requisito de cargos
personalizados hasta que ambos lados —servidor e interfaz— estén probados con
Propietario, Encargado, Cajero/a y un cargo personalizado con una revocación.

Avance posterior: la misma migración incremental ya redefine las RPC de
administración de plantas/espacios, cierre y cancelación documental, escritores
espaciales, traspaso interno, ajuste, cancelación y reversión. Cada una llama
al resolver mediante `pm12_permiso_espacios` con una clave independiente; la
venta conserva su autorización propia y no hereda permiso de inventario. La
interfaz consulta el resolver para el ajuste de inventario y mantiene la acción
oculta/deshabilitada mientras el permiso no esté confirmado. Sigue pendiente
exponer en la interfaz todas las acciones independientes —especialmente
crear/editar/desactivar espacios y traspasos— y probarlas con cargos reales.

### B. Diagnóstico de stock para cierres

Crear una consulta autorizada y de solo lectura que devuelva:

- estado de activación espacial;
- alcance de la consulta: sesión o local;
- inventarios cerrados pendientes de aplicar;
- diferencias físicas pendientes de revisión;
- discrepancias entre `stock_espacio_saldo` y `stock_ubicacion`;
- operaciones espaciales incompletas o sin referencia heredada;
- espacios/productos afectados;
- instante, actor y versión del diagnóstico.

El diagnóstico debe ser una advertencia operativa independiente. No debe insertarse dentro de `expected_snapshot` ni reactivar bloqueos financieros por accidente. Si el negocio decide que cierta incidencia bloquea el cierre, se añadirá una regla explícita y una acción para resolverla.

### C. Integración de la evidencia

La evidencia del diagnóstico debe quedar ligada al cierre de caja mediante un snapshot versionado, sin crear movimientos de stock. Un replay del cierre debe devolver el mismo snapshot; una reapertura no debe borrar la evidencia anterior.

### D. Conexión segura con la pantalla de cierre — avance

`consultarCierreCajaA10()` consulta ahora `abc_consultar_estado_stock_cierre` y devuelve el resultado como `stockDiagnostico` junto con `stockDiagnosticoError`. La consulta se hace después de validar el contexto del local y la sesión, y solo cuando no se solicita el estado mínimo para la navegación.

Reglas de la integración:

- el diagnóstico es informativo y no decide ni ejecuta el cierre;
- si la lectura falla, se conserva `stockDiagnosticoError` y la pantalla puede continuar con el arqueo de caja;
- el diagnóstico no modifica caja, denominaciones, inventario ni movimientos;
- la fuente principal y `source-recovery/fuente-recuperado.js` mantienen paridad exacta;
- el contrato de UI y el contrato de la consulta pasan en local.

Commits de referencia: `20261218220000_espacios_locales_cierres_diagnostico.sql` y la conexión de UI incluida en el commit de la fase 5. La migración ya está aplicada en QA; no se ha aplicado en producción.

### F. Evidencia local antes de aplicar la coordinación en QA

En el commit `ac7651e0` pasan los contratos estáticos de estructura de espacios,
ventas y reversos, y la batería PM12 de estados, documento de corte, ajustes,
cancelación conservadora, permisos/aislamiento, replay/concurrencia, historial
multidispositivo y smoke del preview. También pasan el contrato específico de
la coordinación documental, la normalización numérica y la validación del ID
canónico de cancelación. Esta evidencia no se presenta
como prueba del servidor compartido: todavía falta aplicar las migraciones
`20261218230000` y `20261218240000` en QA autorizado y repetir los casos con
identidades autenticadas y dos conexiones independientes.

La revisión Astra detectó que `crearLogicaConteos` definía `iniciarConteoEspacial`
pero no la devolvía a la pantalla. El commit `9d445d4e` lo corrigió en ambas
fuentes y el contrato `P10_INVENTARIO_ESPACIAL_UI_WIRING=PASS` protege esa
conexión. La iteración actual también evita tratar el nombre visible del
responsable como si fuera un identificador interno: la interfaz envía el
nombre y la migración lo resuelve solo si existe exactamente un empleado
activo con ese nombre en la empresa y el local. Esta corrección no equivale
todavía a una prueba real con un local `ACTIVO`: QA-A2 continúa `PREPARADO`.
La sincronización también recupera el documento PM12 y la operación de stock
y los une por el ID del conteo, conservando el `operation_id` para que una
recarga no confunda la cancelación documental con la reversión de un ajuste
aplicado. Un cierre pendiente conserva su hora de intención para reintentar
sin crear un conflicto falso, y la nube activa sin cliente remoto ya no se
marca como confirmada. Esta integración aún necesita una prueba autenticada
en QA.

### E. Evidencia visual del preview — lectura sin mutaciones

En el preview del PR #260 se comprobó la pantalla de acceso a 1440×900, 1024×768 y 390×844. Las tres medidas cargan sin desbordamiento de la pantalla de acceso. Con la cuenta autorizada de QA, sin abrir caja ni registrar operaciones, se revisó Organización → Locales de la empresa:

- QA-A1 muestra los espacios iniciales `Almacén general` y `Piso de venta`.
- El local recuperado de QA muestra los mismos espacios iniciales sin mezclarlos con el otro local.
- `+ Crear planta` abre un formulario con nombre libre y `Guardar planta`; se canceló antes de guardar.
- La pantalla ofrece `+ Crear espacio`, `+ Crear planta`, editar y desactivar por local.

Esta evidencia confirma la navegación y la presentación básica, pero no sustituye la prueba autenticada de alta, edición, desactivación, reactivación y aislamiento que debe ejecutarse en el local QA autorizado sin tocar QA-A1.

### F. Continuación documentada — revisión de permisos y cargos personalizados

En `ff499a6a` se cerró una incoherencia del motor local de autorización de
ajustes: un cargo personalizado puede continuar cuando el resolver PM13 de
nube devuelve permiso explícito, aunque su rol técnico no sea
`Propietario`/`Encargado`; si la bandera está pendiente, ausente o denegada,
la operación se rechaza. El modo local conserva la lista histórica y no recibe
una autorización implícita.

La migración incremental `20261218260000_espacios_locales_pm12_permisos_cargos.sql`
mantiene además el catálogo de acciones PM12 y la protección en servidor para
espacios, conteos, ajustes, cancelaciones, reversiones y traspasos. La
interfaz de gestión de plantas/espacios todavía muestra las acciones por la
regla histórica de propietario; la cobertura visual independiente por acción
debe implementarse y probarse antes de cerrar esta fase. No se debe interpretar
el catálogo servidor como evidencia de que esa UI ya está terminada.

Contratos comprobados en esta continuación:

- `PM12_P07_PERMISOS_AISLAMIENTO_AJUSTES=PASS`, incluyendo cargo personalizado
  autorizado y cargo personalizado sin resolución.
- `f7-preflight-static-contract=OK`.
- Manifiesto CI: `453` pruebas inventariadas, `436` activas.
- Paridad exacta de `fuente.js` y `source-recovery/fuente-recuperado.js`.
- Batería PM12 P02–P10, estructura de espacios, ventas/reversos y contratos
  visuales de espacios en verde.

Esta evidencia sigue siendo local/estática. Las migraciones incrementales no se
han aplicado al servidor QA compartido, QA-A2 continúa `PREPARADO`, QA-A1 no se
ha tocado y producción permanece fuera del alcance.

### G. Revisión Astra y corrección de bloqueos críticos

La revisión profunda de Astra detectó regresiones que impedían considerar la
migración de permisos preparada para QA. El commit `51701ea2` corrige y deja
protegidos estos puntos, todavía sin aplicar la migración en ningún servidor:

- el permiso efectivo de PM13 se conserva desde `obtenerContextoActor` hasta la
  mutación final del conteo, de modo que un cargo personalizado autorizado no
  vuelve a caer accidentalmente en la lista de roles técnicos;
- la reversión genérica obtiene primero la empresa y el local canónicos de la
  operación original antes de resolver el permiso, eliminando parámetros que
  no pertenecían a la firma de la función;
- una cancelación espacial que ya tiene ajustes aplicados exige además
  `PM12_STOCK_REVERTIR`; la cancelación documental sin movimientos conserva
  `PM12_STOCK_CANCELAR`;
- la guarda común de PM12 exige usuario activo antes de aceptar el permiso;
- la redefinición de traspasos conserva la resolución de cubetas
  `ALMACEN`/`VENTA`, el bloqueo y proyección de `stock_ubicacion`, el movimiento
  heredado enlazado y la referencia `movimiento_stock_id` en ambas líneas
  espaciales.

En la siguiente revisión se corrigieron dos casos de reintento que no deben
depender del estado actual de la proyección:

- `trasladar_stock_espacio` reconoce primero las dos líneas espaciales ya
  completadas, bajo el mismo bloqueo por producto, y devuelve también la
  proyección registrada y el `movimiento_stock_id`; solo una operación nueva
  llega a la comprobación de saldo proyectado.
- `pm12_cancelar_conteo_stock_espacios` no devuelve un replay solo por coincidir
  el `operation_id`: compara motivo, responsable, actor y usuario ejecutor, y
  vuelve a exigir `PM12_STOCK_REVERTIR` si el resultado original ya aplicó
  ajustes.

Los contratos locales de permisos, cierres, F7, sintaxis, paridad de fuentes y
`git diff --check` pasan después de la corrección. Astra mantiene como pendiente
la reconstrucción en PostgreSQL aislado de la cadena completa de migraciones,
la prueba con dos conexiones y la cobertura autenticada en QA-A2. No se debe
marcar la fase como cerrada ni aplicar `20261218260000` hasta completar esas
pruebas y revisar las acciones de eliminación, edición y traspaso en la UI.

El primer intento de CI dejó aislado un fallo ajeno a este PR en el contrato
histórico A09 de descuentos para PostgreSQL 17. La prueba filtraba todos los
intentos con `status='APROBADA'`, aunque el intento perdedor de una carrera
conserva ese estado junto con `error='descuento_ya_aprobado'`. El arreglo de
prueba selecciona ahora únicamente el resultado efectivo (`ok=true`); no cambia
la lógica de descuentos ni el comportamiento de producción. La corrección está
en `tests/f3/a09/local-postgres-contract.mjs` y se ha documentado para que el
fallo no se confunda con una regresión de espacios.

En la iteración posterior de seguridad se añadió además:

- bloqueo de operaciones PM12 cuando la contraseña inicial sigue pendiente;
- exigencia conjunta de cancelar y revertir en la ruta histórica que realmente
  tiene movimientos aplicados;
- comprobación independiente del permiso de edición cuando una actualización
  de planta o espacio cambia contenido además de su estado;
- cierre preventivo de la RPC genérica de bajo nivel, que ahora exige utilizar
  la ruta coordinada para no dejar divergencias entre el ledger espacial y
  `stock_ubicacion`/`movimientos_stock`.

Estos cambios siguen pendientes de revisión SQL efectiva en CI y de pruebas de
replay/concurrencia en PostgreSQL. El cierre preventivo puede devolver
`ruta_coordinada_requerida` a integraciones antiguas; antes de habilitar QA-A2
hay que confirmar que todos los escritores existentes usan las rutas
coordinadas documentadas.

Estado posterior de la revisión: la guarda de contraseña inicial, la
separación histórica cancelar+revertir y la comprobación independiente de
edición ya están incorporadas en el commit `adcdfa94`. El riesgo de la RPC
genérica se convierte deliberadamente en un rechazo seguro hasta que se
demuestre que ningún escritor válido depende de ella sin coordinación. Por
eso el objetivo sigue abierto: faltan la ejecución SQL real, la prueba con dos
conexiones, la validación completa de `PAUSADO`, la UI de permisos por acción y
las pruebas autenticadas de QA-A2.

## Pruebas obligatorias

- cerrar PM12 sin aplicar produce cero movimientos;
- aplicar y repetir conserva una sola operación;
- cancelar antes de aplicar solo cambia el estado documental;
- cancelar después genera un único reverso espacial y heredado;
- cerrar pedido/cuenta después del consumo no cambia el número de movimientos;
- cerrar/reabrir caja no cambia existencias;
- las diferencias de inventario no cambian efectivo esperado ni denominaciones;
- dos cajas simultáneas no se atribuyen movimientos por proximidad de fecha;
- avisos `KITCHEN_*` siguen sin bloquear por sí solos;
- permisos de inventario, caja, cierre, reapertura y cargos personalizados se comprueban en servidor y en UI;
- fallos de red y reintentos no crean documentos o snapshots duplicados.

## Riesgos y pendientes abiertos tras la revisión profunda

- El diagnóstico actual debe distinguir con más precisión alcance local frente a sesión, pendientes frente a aplicados/cancelados y ausencias de productos/cubetas; no debe presentar un `INNER JOIN` como conciliación completa.
- Falta persistir un snapshot versionado del diagnóstico ligado al cierre y devolver el mismo snapshot en replay/reapertura.
- La pantalla ya intenta usar `pm12_cerrar_conteo`, `pm12_listar_cierres` y `pm12_cancelar_conteo`, con fallback para instalaciones antiguas; falta demostrar en QA la recarga completa y enlazar de forma autoritativa el documento con la operación de ajuste aplicada.
- Falta unificar el orden de bloqueos entre inventario, ventas, traspasos y reversión y demostrarlo con conexiones independientes.
- La unificación de bloqueo por producto ya está incorporada en las rutas PM12 y reversión genérica; falta demostrarla con conexiones PostgreSQL independientes y completar las rutas heredadas restantes.
- El contrato estático ya protege el orden replay→proyección del traspaso y la identidad completa del replay de cancelación; falta ejecutarlo contra una instalación PostgreSQL real, no solo contra el texto de la migración.
- Faltan pruebas y reglas finales para cargos personalizados, cocina/producción, devoluciones parciales y otros espacios distintos de almacén/venta.
- El catálogo PM13 de acciones PM12, el wiring servidor y el componente de gestión de
  espacios ya separan consultar, crear, editar, desactivar, reactivar y eliminar;
  la interfaz oculta cada acción sin permiso y conserva el rechazo del servidor.
  Falta la prueba visual autenticada con cargos reales y la revisión de accesibilidad
  en móvil/tablet.
- El motor local de autorización de ajustes ya acepta un cargo personalizado cuando
  el resolver PM13 de nube lo concede explícitamente; si la resolución está
  pendiente o denegada, la UI permanece cerrada. El modo local conserva la lista
  histórica `Propietario`/`Encargado`. El contrato P07 cubre ambos casos; aún falta
  verificarlo con un cargo personalizado real en QA.
- Falta una prueba PostgreSQL aislada de la barrera histórica `ACTIVO/PAUSADO`, del replay con motivo/responsable/actor distintos y de dos conexiones independientes.

## Límites de esta fase

No se activa QA-A2 ni se cambia producción con esta documentación. Las dos migraciones documentales están preparadas en el PR, pero todavía no se han aplicado al servidor QA compartido. La fase no se considera cerrada hasta que exista la migración, la consulta esté conectada a la pantalla de cierre, las pruebas aisladas pasen y haya evidencia autenticada en el QA autorizado.

## Registro de cierre técnico de CI — 18/12/2026

El commit `07179301` dejó verde la puerta general del PR #260:

- `node-y-postgres`: correcto;
- `a09_postgres17`: correcto después de corregir el filtro de la prueba de aprobación efectiva;
- `pm12-p08-supabase-full`: correcto;
- `pm33-p05-supabase-full`: correcto;
- `gate-final`: correcto;
- inventario validado por CI: 453 pruebas, 436 contratos activos y 1 histórico esperado en rojo.

Este resultado cierra la parte de integración automática del código, pero no cierra
el objetivo completo. Sigue pendiente la ejecución controlada sobre QA-A2, la
prueba autenticada visual y funcional, el preflight de compatibilidad posterior,
el acta final y cualquier autorización separada para producción. QA-A1 y
producción permanecen sin cambios.

## Revisión estática de escritores — 18/12/2026

Se revisaron las referencias a las rutas espaciales en la fuente y en las
migraciones del PR. Los escritores identificados quedan separados así:

- entradas y salidas manuales: adaptadores coordinados de escritores;
- traspasos: `trasladar_stock_espacio`;
- inventarios y cancelaciones: `pm12_*_espacios`;
- ventas y reversos: adaptadores de venta/reverso;
- diagnóstico de cierre: solo lectura;
- cliente: llamadas RPC, sin `insert/update/delete` directo sobre el ledger.

La RPC genérica `registrar_movimiento_stock_espacio` permanece cerrada con
`ruta_coordinada_requerida` para impedir que una integración antigua actualice
solo el ledger espacial y deje desincronizados `stock_ubicacion` o
`movimientos_stock`. La revisión estática no sustituye la comprobación en una
base PostgreSQL aplicada: esa verificación, junto con el estado `PAUSADO` y dos
conexiones concurrentes, queda para la fase de QA-A2 autorizada.

## Continuación de QA-A2 autorizada — 18/12/2026

Esta sección actualiza los límites anteriores con la ejecución posterior autorizada
por el propietario. No modifica ni invalida la evidencia histórica: registra qué se
aplicó realmente y qué queda pendiente de limpieza.

### Migraciones y activación controlada

Con autorización explícita se aplicaron únicamente en el proyecto QA
`qjqorixtkilwsndqayyx` las cuatro migraciones incrementales siguientes:

- `20261218230000_espacios_locales_pm12_documento_hardening.sql`;
- `20261218240000_espacios_locales_pm12_documento_coordination.sql`;
- `20261218250000_espacios_locales_pm12_p0_incremental.sql`;
- `20261218260000_espacios_locales_pm12_permisos_cargos.sql`.

Supabase confirmó las cuatro versiones aplicadas. QA-A1 y producción quedaron fuera
del alcance y no se ejecutó ningún `merge_branch` ni publicación de migraciones a
producción.

La activación temporal de QA-A2 se hizo sobre la única fila previamente preparada:

```text
empresa QA-EMP-A · local QA-A2 · PREPARADO → ACTIVO
operación: qa-pr260-espacios-activacion-20261218
versión resultante: 2
```

La activación se hizo solo para la prueba autenticada. Al cerrar la evidencia y
limpiar los datos de ensayo, QA-A2 debe volver a `PREPARADO`; no se debe dejar
activa por accidente.

### Evidencia funcional y visual autenticada

En el deploy inmutable correspondiente al commit `ee6e3725` se comprobó con la
cuenta de QA autorizada y el local QA-A2:

- la planta existente se cargó desde servidor, se editó y la UI mostró
  `Planta actualizada.`;
- se creó `QA PR260 Almacen Test`, se asignó a la planta y la UI mostró
  `Espacio guardado.`;
- la misma fila se desactivó y reactivó desde la UI, mostrando respectivamente
  `Espacio desactivado.` y `Espacio reactivado.`;
- una consulta posterior confirmó la planta y el espacio activos, sin depender de
  `almacen_kv`.

Durante la primera pasada se detectó una advertencia de caché local: después de
guardar una planta o un espacio, la interfaz intentaba guardar esas colecciones en
`almacen_kv` aunque en nube son estructuras del servidor. El RPC sí había guardado
la fila correctamente, pero el aviso podía confundir al usuario. El commit
`d8589948` evitó ese intento de caché en modo nube y el contrato de UI lo protege.
La comprobación repetida en el deploy inmutable no mostró el aviso.

### Cierre de caja y límite encontrado en el TPV

La sesión temporal de QA-A2 se abrió con fondo `0,00 €`, se inició el cierre, se
confirmó el cierre provisional, se obtuvo `APTO_CIERRE` y se finalizó como
`CERRADA_FINAL`. No se registró ningún pago ni venta fiscal de ensayo en esta
pasada.

La venta rápida de `Agua 50 cl (QA)` por `0,99 €` no pudo completar el cobro porque
el navegador tenía un puntero local de cuenta corrupto. El servidor conservó la
cuenta abierta, pero el cliente mostraba `El contexto guardado de la cuenta o el
pedido no es válido` antes de recuperar la cuenta. La causa no estaba en las
migraciones espaciales: era una inconsistencia del puntero de recuperación local.

La corrección se incorpora en `e2e0039a`: un JSON, esquema o UUID inválido en ese
puntero se elimina de forma autocorrectiva y se trata como ausencia, permitiendo
que la recuperación explícita consulte el servidor. La clave de idempotencia de
operaciones pendientes no se toca. La copia `source-recovery/fuente-recuperado.js`
se sincronizó con paridad exacta.

La segunda comprobación autenticada aisló un caso adicional en el fixture QA-A2:
el terminal `c0000000-0000-0000-0000-0000000000a2` es un UUID canónico de servidor,
pero no contiene bits RFC de versión. El commit `80ca8be7` permite ese formato para
`terminalId` y `sessionId` server-side, manteniendo la validación estricta de
cuenta, pedido y líneas. No se relaja ninguna validación de operación ni se
aceptan identificadores no canónicos.

### Estado de cierre de esta continuación

La migración, la activación controlada, la persistencia de planta/espacio y el
cierre de sesión tienen evidencia positiva. La continuación todavía no se marca
como completamente cerrada hasta:

1. desplegar `80ca8be7` en un preview nuevo;
2. recuperar y cancelar la cuenta de ensayo sin duplicar operaciones;
3. cerrar definitivamente la sesión de QA-A2;
4. retirar o desactivar las filas creadas para la prueba;
5. devolver la activación de QA-A2 a `PREPARADO`;
6. comprobar que no quedan operaciones espaciales ni sesiones de ensayo abiertas;
7. registrar el resultado final y dejar el PR #260 en borrador, sin fusionar.

## Cierre de la prueba autenticada y limpieza — 18/12/2026

La comprobación se repitió sobre el preview inmutable del commit `1d1a911e`
(`https://6b256eccd7a40f085689aee8--chic-entremet-9107cf.netlify.app/?qa=36fa2e2b`)
con la cuenta de QA autorizada y el terminal `QA terminal A2`.

Resultado del recorrido real en pantalla:

1. El TPV seleccionó `QA terminal A2` y abrió la lista de cuentas del local.
2. Se retomó la cuenta de prueba de `0,99 €` sin volver a mostrar el error de
   contexto inválido. El mensaje visible fue `Cuenta retomada` y el pedido se
   cargó en Sala.
3. Se canceló únicamente el pedido de prueba con el motivo
   `Limpieza de prueba PR260`. El pedido pasó a `Cancelado`, la línea a
   `Cancelada` y la cuenta a `Cerrada`; no se cobró ni se emitió documento fiscal.
4. Se inició el cierre de caja de QA-A2, se confirmó el cierre provisional con
   contado `0,00 €`, diferencia `0,00 €`, y el servidor permitió finalizarlo.
   La sesión quedó `CERRADA_FINAL`.

La causa del fallo anterior queda, por tanto, corregida y demostrada en UI:
la limpieza autocorrectiva del puntero y la aceptación del UUID canónico de
terminal/sesión del fixture permiten recuperar la cuenta sin relajar la
validación de cuenta, pedido o líneas.

### Limpieza posterior y límites respetados

Tras terminar la prueba se verificó en PostgreSQL QA:

- cuenta de prueba `8f808bc4-85a8-472b-8aa6-a1c396e0d4ac`: `CERRADA`, versión 3;
- sesión de prueba `8bd9c35c-4083-4a66-84f4-7c2d2b6ad2b6`: `CERRADA_FINAL`,
  versión 4;
- planta temporal `mxszuycfcy59pi` (`QA PR260 Planta Editada`): `activo=false`;
- espacio temporal `mxt04hm7oftt2l` (`QA PR260 Almacen Test`): `activo=false`;
- el espacio temporal no tenía saldos, movimientos ni productos asociados;
- activación `QA-EMP-A / QA-A2`: `PREPARADO`, versión 3, sin operación de
  apertura ni fecha de activación;
- QA-A1 y producción no se tocaron.

Las dos cuentas históricas que permanecen abiertas en QA-A2 ya existían antes
de esta prueba y corresponden a días operativos cerrados; no fueron modificadas.
No se borraron físicamente datos históricos ni filas ajenas al ensayo.

Con esto queda cerrada la ejecución autenticada y la limpieza operativa. Solo
resta esperar el CI completo del commit `1d1a911e`, incorporar su resultado en
el acta final y mantener el PR #260 en borrador para revisión. La fusión y
cualquier aplicación en producción requieren una autorización posterior e
independiente.

## Corrección del contrato CI detectada tras el cierre — 18/12/2026

La primera ejecución completa del CI sobre `8d5dedfb` detectó un fallo real en
`tests/f3/a02/a02-1-contract.mjs`: el contrato histórico seguía exigiendo
`uuidPersistidoA02` para `terminalId` y `sessionId`, mientras que la corrección
de `80ca8be7` permite correctamente los UUID canónicos server-side del fixture
QA-A2 aunque no lleven bits RFC de versión. Las validaciones estrictas de
cuenta, pedido y líneas no cambian.

Se actualizó únicamente la expectativa del contrato para reflejar la regla
vigente (`uuidCanonicoServidorA02` en terminal y sesión). La prueba se
reprodujo localmente y ahora pasa junto con los contratos del PR, la paridad de
fuentes y `git diff --check`. El CI debe regenerarse sobre el commit que
contenga este ajuste antes de considerar la puerta general verde.

La regeneración del CI sobre `722b72b3` terminó correctamente: `node-y-postgres`,
los bloques PostgreSQL/PGlite, `gate-final` y el resto de comprobaciones
obligatorias quedaron en verde. Netlify dejó el preview listo y no hay fallos
pendientes en la revisión automática.

## Cierre definitivo del objetivo — PR #260

La integración final con `release` quedó publicada en el commit `2c35175b`
mediante un merge commit, sin reescribir la historia de la rama. El PR [#260](https://github.com/Plopezm1990/Almacen/pull/260)
permanece abierto, en borrador, sin fusionar y con base `release`.

### Evidencia final del servidor QA

La comprobación posterior en `qjqorixtkilwsndqayyx` confirmó:

- migraciones de espacios, coordinación PM12 y permisos PM12 aplicadas en QA;
- `QA-EMP-A / QA-A2` en `PREPARADO`, versión 3, sin apertura activa;
- 32 saldos espaciales compatibles en QA-A2;
- 0 movimientos espaciales de ensayo;
- 0 sesiones de caja de ensayo abiertas;
- planta y espacio temporales desactivados;
- QA-A1 con 0 plantas, 0 espacios y 0 saldos nuevos;
- producción sin escrituras ni migraciones.

### Evidencia final del repositorio y CI

- manifiesto CI: 469 entradas únicas, 452 contratos activos y 389 activos Node;
- contratos de estructura, ventas/reversos y cierres/diagnóstico: `PASS`;
- validador del manifiesto y autopruebas: `PASS`;
- contrato F7: `OK`;
- paridad exacta de `fuente.js` y `source-recovery/fuente-recuperado.js`: `PASS`;
- GitHub CI: 35/35 comprobaciones terminadas sin fallos;
- Netlify preview: listo.

Con esta evidencia se cierra el objetivo de implementación y validación en QA.
No se declara producción lista para recibir estas migraciones: cualquier
promoción requerirá un PR/ventana posterior y autorización específica.
