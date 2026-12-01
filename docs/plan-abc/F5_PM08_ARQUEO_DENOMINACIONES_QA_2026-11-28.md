# F5 / PM08 — Arqueo por denominaciones en QA

**Fecha:** 2026-11-29
**Ámbito:** QA únicamente  
**Worktree:** `Almacen-qa-cargos-permisos`  
**Estado:** Fase D validada funcionalmente en QA el 2026-11-30; el cierre global del objetivo continúa abierto

## Objetivo de esta fase

Hacer fiable el conteo de efectivo por billetes y monedas antes de continuar con la integración completa del cierre de caja. El formulario debe distinguir un importe introducido manualmente de un importe calculado por denominaciones, permitir un cero explícito y enviar al registro el importe que corresponde al modo activo.

## Problema encontrado

La interfaz calculaba correctamente el total de las denominaciones, pero el guardado seguía exigiendo que el campo de importe manual tuviera contenido. Como ese campo se deshabilita al contar por denominaciones, un usuario podía ver, por ejemplo, `60,00 €` y recibir aun así el error de que debía escribir un efectivo contado.

También se identificaron estos casos relacionados:

- Al retirar la última unidad podía recuperarse un importe manual anterior en lugar de guardar `0,00 €`.
- El modo visual de mostrar u ocultar el panel no era un estado de conteo explícito.
- El formulario podía conservar datos de otra fecha cuando no existía un borrador para la fecha seleccionada.
- Las cantidades no estaban limitadas en la interfaz al máximo admitido por la RPC.
- El cálculo con decimales dependía de operaciones de coma flotante.

## Corrección aplicada en `fuente.js`

El commit `57b10b74` (`fix(qa): make denomination cash counts explicit`) aplica la corrección en la rama de QA:

- Añade el estado explícito `modoConteo`, con los valores `manual` y `denominaciones`.
- Calcula `contadoNumero` exclusivamente desde el modo activo.
- Permite guardar un conteo por denominaciones vacío como `0,00 €`, sin reutilizar el importe manual.
- Envía las denominaciones únicamente cuando el modo activo es `denominaciones`.
- Conserva `modoConteo` dentro del borrador/payload local para recuperar correctamente el modo al reabrirlo. Ese dato es metadato local: no se envía como argumento a la RPC ni se incorpora al snapshot económico que se compara para reintentos.
- Limpia importe, denominaciones, modo y notas cuando no existe borrador para la fecha seleccionada.
- Restablece el formulario al modo manual después de un guardado correcto.
- Calcula el total de denominaciones en céntimos antes de convertirlo a euros.
- Limita cada denominación a `100000` unidades y deshabilita `+` al alcanzar ese límite.
- Valida las claves de denominación admitidas y las cantidades enteras no negativas.
- Amplía a `44 × 44` píxeles mínimos los controles `+` y `−` del conteo.
- Mantiene el identificador y el payload económico de la operación sin añadir el modo de conteo al payload pendiente que se compara para reintentos; el modo solo acompaña al borrador local.

La corrección no cambia la firma de la RPC ni requiere una migración de base de datos.

## Correcciones de ámbito y conciliación aplicadas en QA

Además de la fiabilidad del conteo, esta fase corrige varios problemas de coherencia visibles en el arqueo:

- Se corrigió el duplicado de pagos mixtos cuando un mismo checkout aparece representado por varias líneas de producto. El desglose del pago se contabiliza una sola vez por pago, no una vez por cada línea, evitando inflar simultáneamente efectivo, tarjeta u otros medios.
- El arqueo muestra el contexto operativo que se está utilizando: local, caja, sesión, terminal, moneda y día operativo cuando están disponibles desde el servidor.
- La sesión observada en la previsualización queda asociada al borrador y se valida de nuevo antes de guardar. Si la sesión, la caja o su estado han cambiado entre ambos momentos, el guardado se detiene para que el usuario revise el contexto, en lugar de registrar un conteo sobre otra sesión.
- El detalle de movimientos de caja se filtra por `sessionId` además de los datos de empresa, local y moneda disponibles. De este modo, el detalle que acompaña al esperado no mezcla automáticamente operaciones de otras sesiones del mismo local.
- La interfaz separa las acciones y los estados del flujo: **Guardar arqueo** registra el conteo; **Cierre provisional** inicia o confirma el cierre provisional; y **Cierre definitivo** finaliza la sesión. Las dos últimas acciones utilizan las funciones C04 existentes y no se presentan como si fueran un simple guardado de arqueo.

Estas correcciones mejoran la coherencia del cliente y hacen explícito el ámbito del arqueo. El cálculo económico autoritativo y las transiciones de cierre continúan dependiendo del servidor.

## Canon y límites de denominaciones

Se mantienen las quince denominaciones existentes:

- Billetes: `500`, `200`, `100`, `50`, `20`, `10`, `5`.
- Monedas: `2`, `1`, `0.5`, `0.2`, `0.1`, `0.05`, `0.02`, `0.01`.

Las claves del objeto enviado al servidor deben ser canónicas. En particular, se conservan `"0.5"`, `"0.2"` y `"0.1"`; no deben sustituirse por `"0.50"`, `"0,50"` ni etiquetas con el símbolo `€`.

El contrato actual exige:

- Cantidades enteras.
- Cantidades entre `0` y `100000`, inclusive.
- Solo las quince claves reconocidas.
- Importe total finito, no negativo y con dos decimales.

La interfaz debe seguir reflejando estos límites, pero la validación del servidor continúa siendo la autoridad.

## Comportamiento de los modos

### Modo manual

El usuario introduce directamente el efectivo contado. Las denominaciones conservadas en memoria no participan en el cálculo ni se envían como desglose económico.

### Modo por denominaciones

El usuario activa «Contar por denominaciones». El campo total pasa a ser de solo lectura y se calcula a partir de las cantidades de billetes y monedas. Tocar `+` añade una unidad; `−` la retira sin permitir valores negativos. Si todas las cantidades están a cero, el valor válido es `0,00 €`.

Cambiar de modo no convierte silenciosamente el total de un modo en el otro. Ocultar o mostrar controles es una decisión de interfaz y no debe alterar el modo activo.

## Imágenes reales de euros

La investigación de Astra 6.0 se ha aplicado mediante recursos locales, sin depender de URLs externas ni generar imágenes artificiales.

- Se incorporaron **15 recursos oficiales locales** en `assets/euro`: 7 JPG de billetes y 8 PNG de monedas.
- Los billetes proceden de recursos digitales oficiales del Banco Central Europeo y conservan la marca `SPECIMEN`.
- Las monedas utilizan las caras comunes oficiales publicadas por la Comisión Europea.
- `assets/euro/README.md` documenta la atribución, las fuentes y las condiciones de reproducción.
- La interfaz mantiene el valor textual y un fallback textual si una imagen no carga; el conteo no depende de la disponibilidad de la imagen.
- Los recursos se sirven desde el propio proyecto para mantener un comportamiento estable y evitar dependencia de terceros en tiempo de ejecución.

## Mejora móvil y resguardo local

- Cada denominación admite ahora edición directa de unidades con teclado numérico, además de los controles `+` y `−` táctiles.
- El total contado queda en un bloque fijo durante el desplazamiento móvil para que el usuario no pierda el importe que va a guardar.
- Después de confirmar un arqueo se ofrece un resguardo local imprimible dentro de un modal de la aplicación. Muestra el contexto operativo, esperado, contado, diferencia, desglose de denominaciones y medios cargados; el botón «Imprimir / Guardar PDF» no depende de ventanas emergentes.
- El resguardo local es una ayuda operativa y no sustituye al resguardo autoritativo del cierre que debe persistir C04 con su identificador, actor, auditoría y estado definitivo.

## Verificación realizada

La corrección y los recursos ya cuentan con estas comprobaciones:

- Runtime de interacción añadido al test existente `tests/cfg/c03-arqueo-ui-runtime.mjs`: **17/17 comprobaciones superadas**.
- Runtime actualizado de arqueo responsive y pestañas: **21/21 comprobaciones superadas**.
- Runtime H38b/H24 de regresión: **67/67 comprobaciones superadas**.
- Contrato frontend PM08: **71 checks superados**.
- Contrato H-24 del esperado del arqueo desde el servidor: **OK**.
- Contrato de migración PM08: **51 checks superados**.
- Comprobación de sintaxis JavaScript superada.
- `python -I source-recovery/recuperar_candidato.py --check`: paridad exacta del cuerpo de aplicación superada.
- `git diff --check`: sin errores de espacios o formato.

### Evidencia de la Fase B — separación de estados

La corrección de QA cubre los dos fallos funcionales detectados en la revisión de
Astra 6.0:

- el contexto enviado al registrar un arqueo ya incluye `empresaId` y `localId`,
  por lo que la validación de contexto no puede rechazar un local válido por
  información incompleta;
- el importe devuelto por el guardado queda retenido para confirmar el cierre
  provisional después de limpiar el formulario, evitando que el botón use un
  valor vacío o `NaN`;
- el texto `Arqueo registrado` ya no afirma que el día esté cerrado; la pantalla
  informa por separado si la sesión está abierta, en cierre provisional o cerrada
  definitivamente;
- el arqueo visible se limita a la sesión actual cuando el servidor proporciona
  `sessionId`, evitando presentar como actual un arqueo histórico de otra sesión;
- los rechazos del guardado dejan un mensaje visible para permitir el reintento.

La implementación inicial de C añade además:

- rejillas específicas de contexto, medios y denominaciones para ordenador,
  tablet horizontal, tablet vertical y móvil;
- pestañas accesibles separadas para billetes y monedas, con conservación del
  conteo y navegación por flechas;
- barra sticky que mantiene juntos el total y la acción principal de guardado;
- controles de denominación de 48 px y reglas CSS acotadas al arqueo para no
  heredar la regla general de Caja que forzaba una sola columna.

La comprobación de `cfg6d-ui-contract.mjs` mantiene una aserción histórica fuera
de esta fase: espera que `contextoCierreA10` seleccione solo
`id,estado,version`, mientras la implementación actual también selecciona
`caja_id`. No se modifica en esta fase porque pertenece al contrato de C04 y no
al flujo de arqueo que se está cerrando aquí.

### Verificación estructural en Supabase QA

El 2026-11-29 se realizó una comprobación de solo lectura contra el proyecto QA
`qjqorixtkilwsndqayyx`. No se consultó ni modificó el proyecto de producción y no se
aplicó ninguna migración durante esta comprobación.

Resultado:

- Las tres migraciones de cargos que pertenecen a esta rama ya están presentes en QA
  con las versiones coordinadas `20261127162351`, `20261127171328` y `20261127232340`.
- La migración de configuración de sala ya está presente en QA como
  `20261128115857`; no se intentó aplicar de nuevo la migración con otra versión.
- Existen las tablas `arqueos_caja`, `caja_operaciones` y `caja_sesiones`, todas con
  RLS habilitado.
- La RPC `abc_registrar_arqueo_caja` existe con la firma que recibe contexto de
  local/caja/sesión/terminal, moneda, día operativo, efectivo contado y
  `denominaciones`.
- También existen las RPC de lectura de sala y de pantallas efectivas requeridas por
  el flujo de QA.
- Hay 6 arqueos históricos y los 6 conservan contexto completo y coherente de sesión,
  caja y terminal. Hay 94 operaciones de caja contextualizadas.
- Los dos arqueos históricos con importe cero tienen un desglose vacío explícito,
  que representa correctamente `0,00 €`. Los otros cuatro arqueos históricos no cero
  tienen `denominaciones = {}` y proceden del flujo manual anterior; no se han
  reescrito ni reinterpretado como si hubieran sido contados por denominaciones.
- Las funciones de servidor contienen las guardas de contexto, sesión abierta,
  terminal vinculado y validación del desglose. Los asesores de seguridad y salud de
  Supabase no devolvieron alertas.

Esta comprobación demuestra que la ruta servidor de persistencia de denominaciones y
su contexto está disponible en QA y que los datos históricos no presentan una
incoherencia de sesión/caja/terminal. No demuestra todavía una captura nueva desde la
interfaz autenticada ni convierte los cuatro históricos manuales en conteos por
denominaciones.

El runtime cubre, entre otros casos, guardar desde denominaciones sin introducir importe manual, cero explícito, cambio de modo, cálculo de céntimos, límites, edición directa de unidades, total fijo y recuperación del formulario. Estas comprobaciones son de contrato/runtime; no sustituyen todavía la prueba manual de la aplicación desplegada en el navegador de QA.

## Límites pendientes explícitos

La fase de fiabilidad del conteo, la incorporación local de imágenes, la mejora de contexto y la separación de acciones del flujo están realizadas en el código de QA. Siguen pendientes estos límites, que no deben darse por resueltos:

- Probar el flujo completo en el navegador desplegado de QA, incluyendo carga visual de las 15 imágenes, edición directa, resguardo y guardado contra el entorno compartido. La comprobación estructural del servidor ya está cerrada; la prueba interactiva no se pudo ejecutar en esta sesión porque el conector no tiene acceso al navegador local y no se introdujeron credenciales.
- Confirmar en QA el comportamiento ante timeout, reintento y doble pulsación con datos controlados.
- Los pagos no efectivos no tienen un `session_id` directo en el modelo actual. Por ello, tarjetas, transferencias, otros medios, pagos mixtos y sus reembolsos todavía no pueden presentarse como una conciliación completa y autoritativa por sesión únicamente desde el cliente.
- En C04 las denominaciones todavía no se persisten como el desglose real de billetes y monedas; el cierre conserva actualmente el dato compatible con el esquema existente, por lo que la persistencia completa requiere una decisión y cambio de servidor coordinados.
- La unicidad activa del arqueo continúa siendo por empresa/local/día, aunque el esperado económico se calcula por sesión. Esto limita tener varios arqueos activos independientes para distintas sesiones del mismo local y día.
- La sincronización del detalle de caja continúa limitada a `2000` operaciones; el filtro por `sessionId` mejora el ámbito de los datos cargados, pero no sustituye una lectura paginada o un agregado autoritativo para sesiones con más operaciones.
- No se han aplicado migraciones nuevas en esta verificación ni se ha consultado producción. La validación corresponde al código, a los contratos y a la lectura segura del proyecto QA compartido.
- Siguen pendientes las fases de diferencias, permisos de servidor, bloqueo tras cierre, resguardo autoritativo del cierre y persistencia coordinada del desglose. El resguardo imprimible del cliente ya está preparado, pero no se presenta como sustituto del registro de servidor.

No se marca como pendiente ningún test ya ejecutado ni la incorporación de imágenes, porque ambos trabajos están verificados en el estado actual.

### Verificación interactiva responsive posterior (2026-11-30)

La interfaz desplegada en QA se comprobó sin persistir ningún arqueo. La primera
medición detectó que la cascada heredada imponía 44 px a varios controles pequeños.
Se corrigió de forma localizada en `la-apariencia.css` y se publicó en el PR #228
como commit `49a1bf8b`.

Tras el nuevo deploy, las seis resoluciones `1440×900`, `1280×800`, `1024×768`,
`834×1194`, `390×844` y `320×568` pasaron sin overflow horizontal, con todos los
controles interactivos medidos en al menos `48×48` CSS px y con la barra de total y
guardado en posición sticky. La pasada estrecha equivalente al zoom del 200 %
también pasó.

Se verificaron además las pestañas de billetes/monedas, el incremento táctil de una
denominación, el recálculo del subtotal, el cambio de pestaña con teclado y la
restauración a importe manual `0,00 €`. No se pulsó `Guardar arqueo`, no se inició ni
cerró una sesión y no se modificó producción.

Por tanto, la evidencia responsive de la Fase C queda cerrada. La prueba con teclado
virtual real en un dispositivo físico sigue siendo una comprobación manual opcional,
separada de esta validación de viewport y geometría CSS.

## Restricciones y seguridad de despliegue

- El trabajo se limita a QA.
- Producción no se consulta ni se modifica para esta fase.
- No se aplican migraciones nuevas en Supabase QA sin coordinación expresa.
- Las migraciones compartidas de la otra sesión no se modifican.
- El PR #228 no se fusiona ni cambia de base mientras dure el cierre coordinado de #226 y #225.
- El servidor mantiene la autoridad sobre permisos, sesión abierta, terminal vinculado, día operativo y cálculo del esperado.
- Esta fase no resuelve todavía la restricción de un arqueo activo por día/local frente al cálculo esperado por sesión.
- La validación de motivo de descuadre en pantalla no equivale todavía a una garantía completa en servidor.
- Los pagos no efectivos siguen sin una vinculación directa a `session_id`; no deben interpretarse como conciliados por sesión hasta completar el modelo de servidor.
- C04 aún no guarda el desglose completo de denominaciones de billetes y monedas.
- La lectura de movimientos mantiene el límite de `2000` registros.

## Siguientes fases

1. Probar en el navegador de QA las imágenes locales, el conteo táctil, el guardado, el cero explícito y los reintentos.
2. Completar en servidor el vínculo de pagos no efectivos y reembolsos con la sesión/caja, diferenciando pagos únicos, pagos mixtos, tarjetas, transferencias, otros medios y propinas.
3. Revisar la unicidad del arqueo para permitir, si el modelo operativo lo exige, sesiones independientes del mismo local y día.
4. Completar diferencias, permisos, auditoría, reapertura controlada y bloqueo después del cierre definitivo.
5. Persistir el desglose de denominaciones en C04 sin romper históricos y ampliar la lectura de movimientos más allá del límite actual de `2000`.
6. Completar el resguardo autoritativo del arqueo/cierre en C04 y enlazarlo con el resguardo imprimible del cliente.
7. Ejecutar la validación completa en QA, documentar resultados y preparar el PR para revisión sin tocar producción.

## Actualización de Fase D — implementación local pendiente de SQL/QA (2026-11-30)

La implementación local del worktree deja documentado el siguiente alcance de
conteo, posteriormente validado mediante smoke autenticado en el Supabase QA
compartido:

- Catálogo completo de las 15 denominaciones, aunque la pestaña solo muestre una
  familia cada vez.
- Imágenes locales para los 7 billetes y las 8 monedas.
- Edición directa de cantidades y acciones táctiles `+` y `−`.
- Historial de edición para deshacer la última acción de suma, resta, edición o
  vaciado.
- Botón `Vaciar todo` con confirmación y recuperación mediante `Deshacer`.
- Subtotales independientes de billetes y monedas y total general calculado sobre
  todas las unidades.
- Clasificación canónica de billetes `>= 5 €` y monedas `< 5 €`, incluidos 1 € y
  2 € como monedas.
- Borrador aislado por local, caja, terminal, sesión, moneda y día operativo.
- Recuperación del borrador sin mezclar el importe ni las denominaciones de estados
  de conteo distintos.
- Modo manual conservado sin enviar denominaciones antiguas.
- Preparación del cierre provisional para recibir un objeto de conteo completo:
  `efectivoContado`, `denominaciones` y `modoConteo`.
- Candidato RPC v2 de C04 versionado localmente para la futura persistencia del
  desglose.
- Preflight estático y comprobaciones estáticas/UI ejecutadas en local.

### Segunda iteración de la implementación local

La segunda iteración añade o deja documentadas estas correcciones de Fase D:

- Normalización del modo del arqueo al recuperar registros C03, distinguiendo de
  forma estable el modo manual del modo por denominaciones.
- Validación SQL a céntimos exactos para el importe contado y sus comparaciones.
- EUR obligatorio cuando el registro contiene denominaciones.
- Lector C04 filtrado por moneda antes de recuperar el conteo o el cierre.
- Recuperación disponible también después del cierre final cuando el vínculo entre
  cierre y arqueo permite identificar el registro correcto.
- Persistencia del cierre provisional preparada para conservar el mismo
  `operation_id` y el mismo contexto de local, caja, terminal, sesión, moneda y
  día durante reintentos.
- Recuperación visible en la UI, incluyendo el botón `Abrir resguardo recuperado`
  cuando existe un arqueo recuperado.
- Fixture C04 corregido para usar JSONB y un terminal independiente.
- Las pruebas estáticas y UI continúan verdes en el estado local documentado.

### Limitación del entorno local y corte anterior

La prueba PostgreSQL **local** de esta fase no se pudo ejecutar porque el entorno
no dispone del cliente `pg` ni de un servidor PostgreSQL local disponible. Las
comprobaciones locales de sintaxis, preflight y UI no sustituyen el contrato SQL.

En el corte local anterior todavía no se había aplicado ninguna migración ni cambio
al proyecto Supabase QA compartido. Ese estado quedó superado por la evidencia QA
del 2026-11-30 documentada a continuación. El histórico de ese corte tenía como
pendientes:

1. Validación PostgreSQL en un entorno desechable o CI con el cliente y servidor
   disponibles.
2. Revisión del contrato, permisos, idempotencia y compatibilidad histórica.
3. Preflight sobre el estado real de QA.
4. Autorización expresa para desplegar en QA.
5. Smoke autenticado de captura, recuperación y cierre en el preview/QA.

La prueba PostgreSQL local sigue sin ejecutarse por falta del cliente `pg` y de un
servidor PostgreSQL disponible, pero la validación remota de QA sí se completó.

## Evidencia real de QA — 2026-11-30

**Proyecto:** `qjqorixtkilwsndqayyx`
**Migración:** `20261129140000` aplicada con éxito
**Entorno:** Supabase QA compartido
**Resultado:** smoke autenticado correcto tras recarga limpia del preview

El primer intento falló por caché: el preview seguía sirviendo una versión antigua
que llamó a la RPC legacy con `counted=0`. Ese intento se descartó como evidencia
del flujo v2. Se resolvió recargando el preview de forma limpia y repitiendo el
smoke sobre la versión actualizada.

La repetición confirmó:

- Conteo de `100,00 €` en la denominación de 100 €.
- Persistencia RPC v2 con `version=1`.
- `mode=denominaciones` persistido correctamente.
- `unidades={100:1}` persistido correctamente.
- Recuperación visible del arqueo tras la recarga.
- Botón de resguardo recuperado visible.
- Cierre provisional confirmado correctamente.
- Cierre definitivo confirmado correctamente.
- Sesión final en estado `CERRADA_FINAL`.
- `difference=0`.

La evidencia confirma la migración, la persistencia v2, la recuperación visible y
el flujo completo de cierre en QA. La limitación restante es únicamente que el
contrato PostgreSQL no pudo ejecutarse en el entorno local por falta de `pg` y de
servidor PostgreSQL local; no se modificó producción.

### Validación real en Supabase QA — 2026-11-30

La migración `20261129140000_abc_f5_c04_denominaciones_arqueo` se aplicó
únicamente al proyecto Supabase QA `qjqorixtkilwsndqayyx`. Producción no se
consultó ni modificó.

El primer intento interactivo se realizó con un preview/caché antiguo que llamó
la RPC legacy y registró `counted_amount=0`; ese intento se dejó identificado
como inválido para la evidencia v2. Después de recargar el preview de forma
limpia se repitió el smoke autenticado sobre el candidato del commit actual:

- Se contó un billete de `100 €` mediante la imagen de denominación.
- La UI mostró `Modo: denominaciones · Total: €100,00 · 100€ × 1` al recuperar
  el conteo desde el servidor.
- PostgreSQL conservó `version=1`, `modo=denominaciones`,
  `unidades={"100":1}`, `currency_code=EUR` y `counted_amount=100`.
- El cierre provisional se confirmó correctamente.
- El cierre definitivo se confirmó correctamente.
- La sesión quedó en `CERRADA_FINAL` y la diferencia fue `0`.
- El botón `Abrir resguardo recuperado` quedó visible tras la recuperación.

La validación del contrato automatizado local sigue sin ejecutarse porque este
entorno no dispone del cliente Node `pg` ni de un servidor PostgreSQL local.
La comprobación remota anterior acredita el flujo real desplegado en QA, pero
no sustituye la ejecución completa de ese script cuando exista un entorno de
contrato disponible.

### Contrato PostgreSQL automatizado — 2026-11-30 (actualización)

La limitación anterior quedó resuelta en un entorno local desechable y aislado:

- Se instaló temporalmente el cliente Node `pg`.
- Se levantó PostgreSQL 17 en un contenedor local sobre `127.0.0.1:54329`.
- El contrato `tests/f5/c04/c04-postgres-contract.mjs` ejecutó sus fixtures,
  baseline y migraciones C04 completas.
- Resultado: `ABC_F5_C04_POSTGRES_CONTRACT=PASS`.
- Se verificaron concurrencia, bloqueo por efectos pendientes, cierre definitivo,
  reapertura, validación EUR/precisión/desglose, recuperación e idempotencia.
- El contenedor temporal se eliminó al finalizar.

El contrato valida el baseline SQL seleccionado, la persistencia v2, la
idempotencia y las transiciones de cierre en una base privilegiada y desechable.
No sustituye la validación de permisos reales mediante PostgREST ni el recorrido
de la UI; esas partes están cubiertas por el smoke autenticado de QA y los
contratos UI separados. Tampoco pretende validar todas las migraciones históricas
posteriores al baseline del fixture.

La evidencia combinada QA remoto + contrato PostgreSQL automatizado permite cerrar
la validación técnica de Fase D. Producción no fue consultada ni modificada.

## Evidencia de Fase E — pagos y conciliación visual — 2026-11-30

La implementación del commit `c1404cd5` se desplegó en el preview QA y se revisó
visualmente en la pantalla de Caja. El resumen muestra las cinco categorías
operativas: `Efectivo`, `Tarjeta`, `Transferencia`, `Online` y `Vales / otros`.

Cada categoría expone `Registrado`, `Comprobado`, `Diferencia` y `Estado`. Los
medios no efectivos conservan `—` cuando no existe una comprobación autoritativa;
la UI no convierte esa ausencia en cero ni en una conciliación bancaria.

También se verificó que el alcance se presenta como `Sesión` solo cuando los
registros están atribuidos sin ambigüedad. Cuando no hay sesión abierta, hay
registros sin sesión o la carga no acredita exhaustividad, la pantalla muestra
`Resumen informativo` y no utiliza esos importes para aprobar el cierre.

Los contratos PM09, seguridad, robustez, PM08 y C03 UI pasan. En el smoke visual
QA no se crearon ventas artificiales: el proyecto no tenía una sesión abierta ni
ventas nuevas de tarjeta/online y por eso los importes se mostraron en `0,00 €`,
con el alcance informativo correctamente explicado.

## Avance de Fase F — diferencias, incidencias y C04 — 2026-11-30

Astra 6.0 revisó la fase y detectó siete riesgos. Este PR corrige los cuatro
riesgos de cliente que no necesitan migración: C04 ya exige un conteo confirmado
antes de avanzar; un esperado cambiado marca el arqueo para revisión; la pantalla
de Arqueo integra motivo, aprobación/rechazo y bloqueos de diferencia; la
reapertura pide un motivo real; los rechazos deterministas liberan el pendiente
sin perder la protección frente a timeouts; y la recuperación manual usa
`counted_amount` como total persistido.

Pruebas: `ABC_F5_C04_UI_CONTRACT=PASS`, contratos C04 de cierre,
implementación y seguridad en verde, runtime C03 24/24, runtime PM08 14/14,
PM09 P15/P16/P17, paridad de fuentes y `git diff --check`.

Fase F continúa en progreso. La migración aditiva
`20261129150000_abc_f5_c04_liberar_terminales_auxiliares.sql` ya está aplicada
únicamente en QA, con historial remoto `20261130155722`. C04 libera ahora todos
los vínculos activos de la sesión y registra `terminales_liberados` en el
resultado y en la auditoría. La verificación SQL confirmó que la firma activa
ya no filtra por el terminal ejecutor y que solo `authenticated` puede
ejecutarla.

El contrato estático de C04 incluye una sesión con terminal principal y
auxiliar. El contrato PostgreSQL local queda pendiente de un runner con el
paquete `pg`, ausente en este entorno. También queda pendiente la prueba
integrada de movimientos compensados y el smoke autenticado de la Fase G. La
migración `20261129160000_abc_f5_c04_bloquear_movimientos_post_conteo.sql` ya
está aplicada en QA y rechaza server-side los movimientos posteriores al
conteo provisional con `cierre_conteo_desactualizado`, incluidos los
compensatorios. La transacción aislada confirmó ese rechazo y el cierre
multi-terminal, y terminó con `ROLLBACK` sin dejar datos. No se ha modificado
producción.

### Smoke autenticado del Preview — 2026-11-30

Con una sesión de usuario introducida manualmente en el Preview, Caja consultó
el servidor y mostró el cierre definitivo bloqueando el arqueo. El registro
recuperado apareció como `Modo: denominaciones · Total: €100,00`, con la fila
`100€ × 1`. No se creó ni guardó ningún dato durante esta prueba.

El botón del resguardo recuperado quedó corregido: ahora abre un modal React
dentro de la aplicación y ya no llama a `window.open`. El contenido se renderiza
como texto y tablas estructuradas, conserva el desglose persistido y permite
«Imprimir / Guardar PDF» desde la vista interna. No afecta al cierre, al
historial ni al desglose persistido y no requiere cambios de base de datos.

### Validación visual post-deploy — 2026-11-30

El Preview correspondiente a `08967b8a` se recargó y se probó en Caja. El
resguardo apareció dentro del diálogo interno con `CERRADA_FINAL`, esperado y
contado de `€100,00`, diferencia `€0,00` y `100€ × 1`. Al pulsar
`Imprimir / Guardar PDF`, el navegador inició el flujo nativo de impresión y
no apareció el mensaje de ventana emergente bloqueada. No se guardó ningún
cambio durante la prueba.

## Cierre coordinado de Fase H / fase 8 — 2026-11-30

**Fase 8 terminada completamente.** Astra 6.0 decidió los bloqueos técnicos y
Luna 5.6 consolidó la trazabilidad documental. El estado final queda asociado
al commit `d6e63848`, publicado en la rama del PR #228, que permanece abierto y
en borrador sobre `rediseno/f0-base-qa`.

El preflight F7 pasa con las funciones C04 registradas y con las migraciones
QA `20261129150000` y `20261129160000` incluidas en `EXCLUIDAS` y
`JUSTIFICACION`. La fuente principal y `source-recovery/fuente-recuperado.js`
mantienen paridad exacta. Los contratos frontend PM08 y C04 de implementación,
cierre, concurrencia y seguridad pasan sobre el mismo commit.

La corrección final evita mezclar el contexto actual con un resguardo antiguo:
el local, la caja, la sesión y el día salen del cierre recuperado; el terminal
se muestra como `No disponible` si no está persistido históricamente. La tarjeta
de contexto y el modal muestran ya los mismos valores, y el documento se limpia
al cambiar de local, fecha o sesión.

El Preview autenticado de QA se verificó en ordenador (1280×900), tablet
(834×1112) y móvil (390×844). Se recuperó un cierre `CERRADA_FINAL` con
`€100,00`, diferencia `€0,00` y `100€ × 1`; el flujo de impresión interno no
usa ventanas emergentes. No se creó ni modificó ningún dato durante el smoke.

**Alcance:** QA únicamente, proyecto `qjqorixtkilwsndqayyx`; producción no se
consultó ni se modificó. No se aplicaron migraciones nuevas durante esta fase.
Las notas anteriores con pendientes se conservan como histórico de decisiones;
esta sección es el estado vigente de cierre. La limitación del `terminal_id`
histórico y la unicidad actual por empresa/local/día quedan registradas como
decisiones o extensiones posteriores, no como defectos ocultos de la fase 8.

## Cierre de Fase S — consolidación autoritativa del servidor — 2026-11-30

**Fase S terminada completamente para C04 en QA.** La persistencia del arqueo
no depende de la interfaz: el servidor valida contexto, capacidad, sesión,
terminal, moneda, día operativo y coherencia entre el total contado y las
denominaciones.

La migración fuente es
`20261130180000_abc_f5_s_c04_terminal_authority.sql`; al aplicarla al proyecto
QA `qjqorixtkilwsndqayyx` Supabase la registró con la versión
`20261130220605`. La producción no se consultó ni se modificó.

Se consolidó y verificó lo siguiente:

- finalización y reapertura solo desde un terminal activo de la sesión;
- persistencia e idempotencia mediante `operation_id`;
- cálculo de esperado, diferencia y estado final en PostgreSQL;
- liberación de todos los terminales auxiliares al cerrar;
- evento auditable de cierre y recuperación del conteo persistido;
- bloqueo de movimientos posteriores a un conteo provisional;
- RLS activo en las tablas de caja y ejecución de las RPC solo para
  `authenticated`, nunca para `anon` ni `service_role`;
- índices de unicidad para operaciones, cierres activos/finales, conteos y
  terminales activos.

Los contratos estáticos C04 de implementación, cierre, seguridad, concurrencia y
UI pasan. La prueba PostgreSQL local ampliada quedó actualizada para comprobar
también el rechazo de un terminal no vinculado, pero no se ejecutó porque el
entorno actual no dispone del cliente Node `pg`. La definición desplegada fue
inspeccionada directamente en QA después de aplicar la migración.

Queda fuera de esta fase, y se mantiene documentado como trabajo posterior, el
vínculo autoritativo por sesión de pagos no efectivos, tarjetas, transferencias,
reembolsos, propinas y comisiones, además de la reapertura de un cierre
`CERRADA_FINAL`.
