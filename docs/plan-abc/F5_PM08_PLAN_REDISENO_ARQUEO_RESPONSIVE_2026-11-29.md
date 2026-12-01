# Plan técnico de rediseño del arqueo de caja

**Proyecto:** L&A Suite  
**Ámbito:** QA exclusivamente  
**PR relacionado:** [#228](https://github.com/Plopezm1990/Almacen/pull/228)  
**Estado:** Fases A, B y C terminadas completamente; Fases D y E validadas funcionalmente en QA el 2026-11-30; el cierre global del objetivo sigue abierto
**Base:** `rediseno/f0-base-qa`  
**Última actualización:** 2026-11-30

## 1. Objetivo

Rediseñar la experiencia de arqueo para que sea clara, rápida y segura en ordenador,
tablet y móvil, manteniendo separadas estas responsabilidades:

1. Consultar el estado de la caja.
2. Contar billetes y monedas.
3. Revisar diferencias e incidencias.
4. Guardar el arqueo.
5. Preparar y ejecutar el cierre de caja.

La propuesta conserva lo útil de las pantallas de referencia —cabecera con caja,
turno y fecha, resumen de cobros por medio de pago, acceso al efectivo, imágenes de
billetes y monedas y teclado numérico—, pero evita concentrar el conteo físico, la
conciliación y el cierre definitivo en una pantalla larga y confusa.

Este documento fue preparado a partir del análisis técnico de Astra 6.0 y redactado
como plan de trabajo por Luna 5.6. No implica todavía cambios de código, migraciones,
despliegues ni modificaciones de datos.

## 2. Dos entregas separadas

### [V] Primera entrega: rediseño visual y flujo existente

Es la entrega que se puede implementar y revisar primero sin ampliar todavía el
modelo financiero del servidor:

- Nuevo resumen de caja.
- Pantalla independiente para contar efectivo.
- Revisión de cierre.
- Diseño responsive para ordenador, tablet y móvil.
- Estados visuales claros.
- Conteo táctil por denominaciones.
- Edición de cantidades y deshacer.
- Diferencias visibles.
- Separación entre observaciones, incidencias y movimientos.
- Integración con el flujo C04 existente.
- Corrección de estados y de la clasificación de denominaciones.
- Pruebas automatizadas y smoke test controlado en QA.

### [S] Segunda entrega: ampliación del servidor

No es necesaria para aprobar la primera organización visual, pero sí para cerrar el
objetivo empresarial completo:

- Persistencia autoritativa del desglose de denominaciones dentro del cierre C04.
- Conciliación completa por sesión.
- Vinculación de tarjetas, transferencias, pagos mixtos, reembolsos y propinas.
- Historial de conteos.
- Varias sesiones del mismo local y día sin colisiones.
- Soporte para grandes volúmenes de operaciones.
- Resguardo definitivo generado desde datos persistidos.
- Auditoría completa de correcciones y reaperturas.

No se mezclará la primera entrega visual con migraciones financieras nuevas salvo que
una dependencia imprescindible lo exija y se documente antes.

## 3. Organización funcional aprobada como propuesta

El flujo recomendado es:

```text
Resumen de caja
      ↓
Contar efectivo
      ↓
Guardar arqueo
      ↓
Revisar cierre
      ↓
Cierre provisional
      ↓
Cierre definitivo
```

Guardar un arqueo no cierra la sesión.

### 3.1. Resumen de caja

Debe mostrar en primer nivel:

- Local, caja, terminal, turno/sesión y día operativo.
- Estado de la sesión.
- Efectivo esperado.
- Efectivo contado.
- Diferencia expresada como faltante, sobrante o sin diferencia.
- Cobros por medios de pago.
- Entradas y retiradas.
- Incidencias pendientes.
- Observaciones.
- Estado del arqueo.
- Acción `Contar efectivo`.
- Acción `Revisar cierre`.

Los identificadores técnicos completos quedarán dentro de un apartado secundario de
detalles.

### 3.2. Pantalla de contar efectivo

Debe mostrar:

- Billetes y monedas con imágenes locales.
- Valor textual de cada denominación.
- Cantidad de unidades.
- Subtotal de cada denominación.
- Total de billetes.
- Total de monedas.
- Total efectivo contado.
- Controles `−` y `+`.
- Edición directa de cantidad.
- Teclado numérico durante la edición.
- `Deshacer última acción`.
- `Revisar y guardar`.

Tocar una imagen añade una unidad. Editar una cantidad reemplaza la cantidad actual;
no suma silenciosamente el número escrito a la cantidad anterior.

### 3.3. Revisión de cierre

Debe mostrar:

- Arqueo guardado.
- Efectivo esperado, contado y diferencia.
- Incidencias y medios pendientes.
- Fondo que queda en caja.
- Dinero que se entrega.
- Observaciones.
- Cierre provisional.
- Cierre definitivo, solo si el permiso y el servidor lo permiten.

## 4. Fases de ejecución

Las fases se completarán una por una. No se considerará una fase terminada hasta
cumplir sus criterios de aceptación y ejecutar sus pruebas correspondientes.

### Fase A — Maqueta y aprobación visual [V]

**Objetivo:** definir la organización antes de editar la implementación.

**Entregables:**

- Resumen de caja en ordenador.
- Conteo de efectivo en ordenador.
- Resumen de caja en tablet.
- Conteo de efectivo en tablet.
- Resumen de caja en móvil.
- Conteo de efectivo en móvil.
- Estados de conteo pendiente, guardado, diferencia y cierre.
- Especificación de textos, acciones y jerarquía visual.

**Criterios de aceptación:**

- Se entiende en qué caja y sesión está el usuario.
- Se diferencia arqueo guardado de cierre definitivo.
- El conteo tiene una pantalla propia.
- Hay una acción principal clara en cada estado.
- Guardar y cerrar no aparecen como la misma acción.
- El local no se duplica en un selector inferior.

La maqueta de referencia ya preparada muestra las tres versiones responsive. Los
importes de esa imagen son datos ilustrativos, no datos reales de QA.

**Estado de la fase:** terminada completamente. La aprobación del usuario se
recibió antes de iniciar la implementación y la maqueta queda como referencia
visual del trabajo posterior.

### Fase B — Separación de responsabilidades y estados [V]

Se separarán cuatro dimensiones:

| Dimensión | Estados visuales |
|---|---|
| Conteo | Sin iniciar, editando, listo para revisar |
| Persistencia | Sin guardar, guardando, guardado, error, reintento |
| Arqueo | Sin registro, registrado, diferencia pendiente, anulado |
| Sesión | Abierta, en cierre, provisional, definitiva, consulta |

Correcciones obligatorias:

- Un formulario vacío no equivale automáticamente a cero.
- El cero debe confirmarse expresamente.
- Un arqueo guardado no significa que el día esté cerrado.
- `Día cerrado` no debe aparecer solo porque exista un arqueo.
- Un dato no disponible no debe mostrarse como `0,00 €`.
- Los datos informativos deben identificarse como informativos.
- Tras guardar correctamente, el resumen debe mostrar el resultado guardado.
- Si falla la conexión, el conteo debe conservarse para reintentar.

**Resultado de implementación:** terminado completamente en la rama de QA. El
contexto del arqueo conserva empresa, local, caja, terminal, sesión, moneda y día
operativo; el guardado muestra el resultado persistido, conserva el importe para
el cierre provisional aunque el formulario se limpie y muestra el error cuando el
servidor rechaza la operación. Un arqueo registrado se distingue de una sesión
cerrada y se filtra por la sesión activa cuando existe.

**Pruebas de la fase:** `tests/cfg/c03-arqueo-ui-runtime.mjs` pasa 17/17,
incluyendo guardar y confirmar el cierre provisional con el valor persistido y
la diferencia entre arqueo registrado y sesión abierta.

**Estado de la fase:** terminada completamente.

### Fase C — Diseño responsive [V]

#### Ordenador

Resoluciones de referencia: `1440 × 900` y `1280 × 800`.

A partir de unos 1.200 píxeles útiles se usarán dos columnas:

```text
┌──────────────────────────────┬──────────────────────────────┐
│ Resumen y conteo             │ Cobros y conciliación        │
│                              │ Incidencias y movimientos   │
└──────────────────────────────┴──────────────────────────────┘
```

#### Tablet

Resoluciones: `834 × 1194` en vertical y `1024 × 768` en horizontal.

- Dos columnas en horizontal.
- Resumen primero y conteo después en vertical.
- Controles táctiles grandes.
- Editor numérico visible o como panel temporal, sin reducir botones hasta hacerlos incómodos.

#### Móvil

Resoluciones: `390 × 844` y `320 × 568`.

- Una sola columna.
- Pestañas `Billetes` y `Monedas`.
- Dos tarjetas por fila cuando haya espacio.
- Una tarjeta por fila en pantallas estrechas.
- Total contado siempre visible.
- Barra de acción inferior fija.
- Sin desplazamiento horizontal.
- El teclado virtual no debe tapar la acción principal.

**Criterios responsive:** controles táctiles de al menos `48 × 48 px`, zoom al 200 %,
foco visible, navegación por teclado y ninguna acción importante oculta.

**Implementación actual de la Fase C:** en curso avanzado en QA. Se añadieron
breakpoints acotados al arqueo: una composición de dos columnas para tablet
horizontal y ordenador, una columna para tablet vertical y móvil, dos tarjetas
de denominación desde 361 px y una tarjeta por fila en móviles estrechos. El
total y `Guardar arqueo` forman ahora una barra de acción sticky; el selector
`Billetes/Monedas` conserva cantidades, tiene roles accesibles y responde a
flechas izquierda/derecha; el foco visible, los mensajes de error/éxito y los
controles táctiles de 48 px quedan cubiertos por contrato/runtime.

**Pendiente para cerrar la fase:** el navegador local no está disponible en esta
sesión, por lo que aún falta la comprobación geométrica en el preview con CSS
compilado en `1440×900`, `1280×800`, `1024×768`, `834×1194`, `390×844` y
`320×568`. Hasta ejecutar esas medidas no se marca C como terminada.

### Fase D — Conteo de denominaciones [V]

Se mantienen las 15 denominaciones actuales.

**Billetes:** 500, 200, 100, 50, 20, 10 y 5 €.  
**Monedas:** 2, 1, 0,50, 0,20, 0,10, 0,05, 0,02 y 0,01 €.

Reglas:

- Cálculo en céntimos.
- Cantidades enteras y no negativas.
- Tocar imagen: suma una unidad.
- `−`: resta una unidad.
- Edición: reemplaza la cantidad al confirmar.
- `Deshacer`: revierte la última acción.
- `Vaciar todo`: requiere confirmación.
- Total de billetes y monedas visible por separado.
- Total general actualizado inmediatamente.
- Modo manual conservado como alternativa.
- Borrador asociado a local, caja, sesión, moneda y día operativo.
- Un borrador de otra sesión nunca se aplica automáticamente.

Ejemplo de validación:

```text
2 × 50,00 € = 100,00 €
3 × 20,00 € =  60,00 €
4 ×  0,50 € =   2,00 €
Total contado = 162,00 €
```

El resultado debe coincidir en la interfaz, petición, registro recuperado y
resguardo.

También se corregirá la clasificación para que 1 € y 2 € sean monedas en pantalla,
cálculo, resguardo y cualquier exportación.

#### Estado de implementación local — no cierre completo

La implementación local de Fase D queda registrada con estos elementos:

- Catálogo completo de 15 denominaciones, independiente de la pestaña visible.
- Imágenes locales de billetes y monedas.
- Edición directa de unidades.
- Deshacer de la última acción para añadir, quitar, editar y vaciar.
- `Vaciar todo` con confirmación y posibilidad de deshacer.
- Subtotales separados de billetes y monedas, más total general calculado sobre
  todas las unidades.
- Clasificación canónica: billetes `>= 5 €` y monedas `< 5 €`.
- Borrador aislado por local, caja, terminal, sesión, moneda y día operativo.
- Recuperación del borrador sin mezclar estados de conteo distintos.
- Modo manual conservado sin arrastrar denominaciones antiguas.
- Preparación del cierre provisional para pasar un objeto de conteo completo.
- Candidato RPC v2 de C04 versionado localmente, pendiente de validación real.
- Preflight estático y comprobaciones estáticas/UI ejecutadas en el entorno local.

#### Segunda iteración documentada

La segunda iteración corrige y deja preparados estos puntos adicionales:

- Normalización del modo del arqueo al recuperar registros C03, para que los
  registros manuales y los registros por denominaciones vuelvan a la UI con un
  modo coherente.
- Validación SQL del importe a céntimos exactos, evitando comparaciones basadas
  en aritmética decimal aproximada.
- EUR obligatorio cuando existen denominaciones; no se acepta otro código de
  moneda para ese desglose.
- Lector de C04 filtrado por moneda antes de calcular o recuperar el conteo.
- Recuperación disponible también después del cierre final cuando el vínculo
  entre el cierre y el arqueo lo permite.
- Persistencia del cierre provisional preparada para conservar el mismo
  `operation_id` y el mismo contexto operativo durante reintentos.
- Recuperación visible en la UI y botón de `Abrir resguardo recuperado` cuando
  existe un arqueo recuperado.
- Fixture de C04 corregido para trabajar con JSONB y con un terminal
  independiente, evitando que el contrato confunda el terminal del fixture con
  otro contexto.
- Las pruebas estáticas y UI continúan en verde.

En el corte local anterior, la prueba PostgreSQL no pudo ejecutarse por falta del
cliente `pg` y de un servidor PostgreSQL local disponible. La evidencia QA del
2026-11-30, documentada más abajo, confirma posteriormente la aplicación remota
autorizada y el smoke funcional del candidato.

### Fase E — Pagos y conciliación visual [V]

El resumen separará:

- Efectivo.
- Tarjeta.
- Transferencia.
- Pago online.
- Vales u otros medios.

Cada medio mostrará, cuando exista información suficiente:

- Registrado.
- Comprobado.
- Diferencia.
- Estado.
- Ámbito de los datos.

Una venta mixta de 30 € con 10 € en efectivo y 20 € en tarjeta debe aparecer una sola
vez distribuida entre ambos medios. No se sumará de nuevo bajo una categoría genérica
`Mixto`.

Mientras el servidor no pueda vincular un medio de forma fiable a la sesión, se
mostrará:

> Resumen del día/local · informativo

No se presentará como conciliación definitiva por sesión.

**Implementación y cierre de Fase E — 2026-11-30:**

- El resumen visual distingue `Efectivo`, `Tarjeta`, `Transferencia`, `Online` y
  `Vales / otros`.
- Los pagos mixtos distribuyen cada parte una sola vez entre sus medios y no crean
  una categoría monetaria adicional `Mixto`.
- Pagos pendientes, rechazados o sin confirmación no se presentan como cobros
  confirmados en la reconstrucción histórica.
- El alcance se marca como `Sesión` únicamente cuando los registros están
  atribuidos sin ambigüedad; en caso contrario se muestra `Informativo`.
- Cada tarjeta expone `Registrado`, `Comprobado`, `Diferencia` y `Estado`; los
  campos no respaldados muestran `—` o una explicación textual, nunca un cero
  inventado.
- El efectivo esperado sigue siendo el valor autoritativo del servidor y no se
  mezcla con la conciliación visual de tarjeta, transferencia u online.
- No se añadieron migraciones ni cambios de servidor para esta fase.

### Fase F — Diferencias, incidencias y C04 [V]

La diferencia se calculará como:

```text
Efectivo contado − Efectivo esperado = Diferencia
```

Se mostrarán textos claros:

- `Sin diferencia`.
- `Faltan 2,00 €`.
- `Sobran 2,00 €`.

Se separarán tres conceptos:

- **Observación:** comentario libre sin efecto económico.
- **Incidencia:** problema que necesita seguimiento.
- **Entrada o retirada:** movimiento real que modifica el saldo esperado.

El flujo C04 existente se conservará:

```text
ABIERTA → EN_CIERRE → CIERRE_PROVISIONAL → CERRADA_FINAL
```

No se reconstruirá C04 desde cero: ya dispone de cierre provisional, definitivo,
reapertura controlada, permisos y bloqueos de servidor. La tarea es integrarlo con la
nueva organización sin debilitar sus garantías.

Reglas:

- Guardar arqueo no cierra la sesión.
- No se salta el cierre provisional.
- No se reabre un cierre definitivo.
- Los bloqueos muestran explicación comprensible.
- Movimientos posteriores al conteo fuerzan revisión.
- El cierre usa el arqueo confirmado, no un formulario vacío.
- El resguardo clasifica correctamente las 15 denominaciones.

### Fase G — Pruebas y smoke autenticado en QA [V]

Se ampliarán o mantendrán los contratos existentes de arqueo, caja, PM08, replay,
H-24, C04, Sala y Venta rápida antes de crear pruebas duplicadas.

Se cubrirán como mínimo:

- Conteo manual y por denominaciones.
- Cero explícito.
- Suma, resta, edición y deshacer.
- Vaciar con confirmación.
- Guardado, timeout, reintento y doble pulsación.
- Cambio de sesión.
- Entrada desde Sala y Venta rápida.
- Recuperación tras recarga.
- Resguardo.
- Diferencia positiva, negativa y cero.
- Cierre provisional y definitivo.
- Permisos insuficientes.
- Sesión cerrada y error de conexión.

Smoke autenticado controlado:

1. Entrar al preview con una cuenta autorizada.
2. Entrar desde Venta rápida y desde Sala.
3. Confirmar local, caja y sesión.
4. Abrir el arqueo y el conteo.
5. Contar, editar y deshacer.
6. Guardar.
7. Confirmar que el formulario se cierra.
8. Volver al resumen y recargar.
9. Verificar persistencia, diferencia y resguardo.
10. Probar el cierre sobre una sesión de prueba dedicada.

No se harán cierres ni cambios destructivos en sesiones operativas de otras personas.

### Fase H — Documentación, coordinación y cierre de la entrega visual [V]

En cada fase se documentarán:

- Decisión tomada.
- Archivos modificados.
- Commit.
- Pruebas ejecutadas.
- Resultado.
- Límites conocidos.
- Próxima dependencia.

Se mantendrá la paridad exacta entre:

- `fuente.js`.
- `source-recovery/fuente-recuperado.js`.

Si se añaden pruebas, se actualizarán conjuntamente el manifiesto, sus constantes,
el comentario del workflow y cualquier registro F7 requerido.

## 5. Ampliaciones posteriores del servidor [S]

El núcleo C04 de esta fase ya quedó consolidado en QA. Las ampliaciones de
conciliación no efectiva y las decisiones que cambien el modelo económico se
mantienen para un PR separado o dependiente:

### Persistencia de denominaciones y varias sesiones

- Vincular el cierre a un conteo identificado.
- Persistir el desglose en una instantánea versionada.
- Revisar la unicidad por empresa/local/día.
- Permitir sesiones independientes sin colisión.
- Conservar históricos sin inventar denominaciones.
- Mantener idempotencia y auditoría.

### Conciliación autoritativa

- Vincular pagos, devoluciones, propinas y efectos a sesión/caja.
- Diferenciar sesión de venta original y sesión de devolución posterior.
- Agregar por sesión, moneda y medio.
- Conservar pendientes y desconocidos.
- Separar comisiones y liquidaciones bancarias.
- Resolver el límite de 2.000 operaciones mediante agregados completos y detalle paginado.

### Cierre y resguardo persistentes

- Persistir denominaciones, conciliación e incidencias en el cierre.
- Revalidar bloqueos al finalizar.
- Evitar duplicar entregas o retiradas.
- Generar resguardo recuperable desde datos persistidos.
- Mantener el cierre definitivo inmutable.
- Registrar correcciones posteriores como operaciones autorizadas.

## 6. Coordinación con Claude y PR #228

- PR #228 permanece abierto y en borrador.
- La base sigue siendo `rediseno/f0-base-qa`.
- No se fusiona mientras dure la coordinación.
- No se toca producción.
- No se reaplican migraciones ya presentes en QA.
- No se crean versiones de migración duplicadas.
- No se modifican migraciones de Claude sin avisar.
- No se editan simultáneamente los dos espejos de fuente sin coordinación.
- Los archivos bajo `sources/` son solo referencia.
- Se actualizará la descripción del PR al completar cada fase relevante.

Archivos que requieren coordinación previa:

- `fuente.js`.
- `source-recovery/fuente-recuperado.js`.
- `supabase/migrations/`.
- Manifiesto de tests.
- Workflows CI.
- Configuración Netlify.
- Reglas de entorno QA y producción.

## 7. Lo que no se toca durante la primera entrega

- Producción y su proyecto Supabase.
- CSP de producción.
- `reset-pruebas-preview.js`.
- Migraciones de Claude.
- Migraciones ya aplicadas en QA.
- Datos históricos.
- Arqueos antiguos.
- Sesiones operativas de otros usuarios.
- Cierres definitivos existentes.
- Permisos no relacionados con el arqueo.
- La base del PR #228.
- Otros PR sin coordinación.

## 8. Checklist de cierre de la primera entrega visual

- [ ] Resumen, conteo y revisión de cierre definidos.
- [ ] Maqueta de ordenador aprobada.
- [ ] Maqueta de tablet aprobada.
- [ ] Maqueta de móvil aprobada.
- [ ] Selector de local únicamente en cabecera general.
- [ ] Estados de conteo, guardado, arqueo y sesión diferenciados.
- [ ] Billetes y monedas con imagen, cantidad y subtotal.
- [ ] Edición, `−`, `+`, deshacer y vaciado confirmado.
- [ ] Cero explícito diferenciado de vacío.
- [ ] Cálculo en céntimos.
- [ ] Monedas de 1 € y 2 € correctamente clasificadas.
- [ ] Pagos mixtos no duplicados.
- [ ] Datos sin ámbito de sesión marcados como informativos.
- [ ] Diferencias, observaciones e incidencias separadas.
- [ ] C04 integrado sin perder bloqueos.
- [ ] Resguardo correcto.
- [ ] Tests automatizados correctos.
- [ ] Smoke autenticado en QA correcto.
- [ ] Pruebas en ordenador, tablet y móvil.
- [ ] Paridad de fuentes comprobada.
- [ ] Documentación y PR actualizados.
- [ ] PR #228 continúa en borrador.

## 9. Checklist de cierre del objetivo completo

- [ ] Denominaciones persistidas autoritativamente en C04.
- [ ] Arqueo vinculado a local, caja, terminal, sesión, moneda y día.
- [ ] Conciliación por sesión implementada.
- [ ] Tarjetas, transferencias y pagos mixtos atribuidos correctamente.
- [ ] Reembolsos tratados según su sesión.
- [ ] Propinas diferenciadas.
- [ ] Comisiones y liquidaciones separadas.
- [ ] Varias sesiones del mismo local gestionadas.
- [ ] Historial de arqueos disponible.
- [ ] Cierre definitivo inmutable.
- [ ] Correcciones auditadas.
- [ ] Límite de operaciones resuelto.
- [ ] Resguardo generado desde datos persistidos.
- [ ] Permisos de cierre validados en servidor.
- [ ] Concurrencia e idempotencia probadas.
- [ ] QA completo aprobado.
- [ ] Revisión de seguridad aprobada.
- [ ] PR revisado y aprobado.
- [ ] Decisión explícita sobre la fusión posterior a `release`.

## 10. Criterio final de aceptación

La primera entrega visual estará lista cuando un usuario autorizado pueda entrar desde
Sala o Venta rápida, comprobar caja y sesión, consultar cobros, abrir el conteo,
contar billetes y monedas, editar cantidades, guardar, recargar, recuperar el
arqueo, entender la diferencia y revisar el cierre correctamente en ordenador,
tablet y móvil.

El objetivo completo solo se cerrará cuando, además, importes, denominaciones,
medios de pago, diferencias y cierre definitivo estén vinculados y persistidos
correctamente por sesión en el servidor.

## 11. Estado por fases

| Fase | Estado inicial | Criterio para marcarla terminada |
|---|---|---|
| A — Maqueta | Terminada completamente | Maquetas y estados aprobados |
| B — Responsabilidades | Terminada completamente | Estados y navegación definidos y probados |
| C — Responsive | Terminada completamente | Resoluciones, geometría y accesibilidad comprobadas |
| D — Denominaciones | Validada funcionalmente en QA (2026-11-30) | Conteo, edición, guardado, recuperación, validación PostgreSQL y despliegue QA correctos |
| E — Pagos | Terminada completamente en QA (2026-11-30) | Resumen honesto, cinco medios, alcance explícito y pagos mixtos sin duplicidad |
| F — Diferencias/C04 | Validada completamente en QA (2026-11-30) | Flujo integrado, bloqueo post-conteo, liberación multi-terminal y cierre sin confundir guardar y cerrar |
| G — QA | Validada completamente en este PR (2026-11-30) | Contratos, Preview autenticado y matriz responsive ejecutados sobre el commit final |
| H — Documentación | Terminada completamente (2026-11-30) | Evidencia, PR, coordinación y límites documentados; producción intacta |
| S — Servidor completo | Terminada en QA para C04 (2026-11-30) | Persistencia de arqueo/cierre, autoridad de servidor, idempotencia, auditoría, RLS, bloqueo post-conteo y liberación multi-terminal verificadas; conciliación no efectiva por sesión queda como ampliación posterior |

La comunicación de avance seguirá esta regla: cuando una fase cumpla completamente
sus criterios y pruebas, se informará explícitamente: **“Fase X terminada
completamente”**. Hasta entonces permanecerá abierta.

## 12. Cierre completo de Fase S — consolidación del servidor — 2026-11-30

**Fase S terminada completamente para el alcance C04 en QA.** El PR #228 sigue
abierto y en borrador, con base `rediseno/f0-base-qa`. Producción no se consultó
ni se modificó.

### Verificaciones realizadas

- `abc_confirmar_cierre_provisional_v2` persiste el conteo y el desglose de
  denominaciones en `caja_conteos`, con snapshot versionado, operación
  idempotente y evento auditable.
- `abc_obtener_conteo_cierre` recupera el último conteo persistido sin
  reinterpretar históricos.
- `abc_finalizar_cierre_sesion_caja` calcula esperado y diferencia en servidor,
  bloquea mientras existan incidencias, deja el cierre definitivo y libera todos
  los terminales activos de la sesión.
- Fase S añadió la guarda de `terminal_no_vinculado_sesion` para finalizar o
  reabrir: la identidad del terminal ejecutor debe pertenecer a la sesión y
  seguir activa.
- El trigger `abc_f5_c04_guard_movimiento_post_conteo` mantiene congelada una
  sesión provisional; un movimiento posterior exige reabrir con motivo y volver
  a contar.
- Las RPC de cierre son `SECURITY DEFINER` con `search_path` cerrado, ejecución
  solo para `authenticated` y sin ejecución para `anon` ni `service_role`.
  Las tablas operativas mantienen RLS y las mutaciones directas no forman parte
  del contrato del cliente.

### Evidencia

| Control | Resultado |
|---|---|
| Migración fuente | `20261130180000_abc_f5_s_c04_terminal_authority.sql` |
| Aplicación QA | Supabase `qjqorixtkilwsndqayyx`, versión aplicada `20261130220605` |
| Historial QA | 301 migraciones; PostgreSQL 17.6; última `20261130220605` |
| Funciones y permisos | Las dos RPC instaladas; `authenticated=true`, `anon=false`, `service_role=false` |
| Trigger post-conteo | Instalado en `public.caja_operaciones`, `BEFORE INSERT` |
| Índices | Unicidad de operación, cierre activo/final, conteo por cierre y terminal activo verificada |
| Contratos C04 | Implementación, cierre, seguridad, concurrencia y UI: PASS |
| Paridad y formato | `SOURCE_RECOVERY_CHECK=PASS`; `git diff --check`: PASS |

La prueba PostgreSQL local ampliada queda preparada en
`tests/f5/c04/c04-postgres-contract.mjs`, pero no se ejecutó en este entorno por
falta del paquete Node `pg`. La aplicación y la inspección de la función en QA sí
confirmaron la compilación, permisos y definición desplegada. La conciliación
autoritativa de tarjetas, transferencias, reembolsos, propinas y comisiones por
sesión, así como la reapertura de un cierre `CERRADA_FINAL`, no se declara parte
de esta Fase S y queda explícitamente para un PR posterior.

## Cierre completo de Fase H / fase 8 — 2026-11-30

**Estado: Fase 8 terminada completamente.** El cierre se hizo sobre el mismo
commit final `d6e63848` (`chore(f5): sync recovered source summary context`),
publicado en la rama del PR #228, que sigue abierto y en borrador sobre
`rediseno/f0-base-qa`.

### Decisiones técnicas de Astra 6.0 aplicadas

- Se corrigió el preflight F7: las funciones C04 que faltaban aparecen en P4,
  y las migraciones QA `20261129150000` y `20261129160000` aparecen en
  `EXCLUIDAS` y `JUSTIFICACION` con contratos verificables.
- El resguardo histórico ya no usa el terminal actual como sustituto del
  terminal que registró el conteo. Local, caja, sesión y día proceden del
  cierre recuperado; cuando el terminal no está persistido en la respuesta
  histórica se presenta `No disponible`.
- La vista de contexto y el resguardo comparten ahora los mismos identificadores
  y el resguardo se limpia al cambiar local, fecha o sesión, evitando enseñar
  un documento de otro contexto.

### Verificación sobre el commit final

| Control | Resultado |
|---|---|
| `python source-recovery/recuperar_candidato.py --check` | PASS; paridad exacta |
| `tests/cfg/f7-preflight-static-contract.mjs` | PASS; 70 migraciones, 156 objetos, 13 huellas, 83 funciones, 28 tablas |
| `tests/pm08/frontend-contract.mjs` | PASS; 76 comprobaciones |
| Contratos C04 de implementación, cierre, concurrencia y seguridad | PASS |
| `git diff --check` | PASS |
| Netlify Preview del PR | READY; deploy `6b0db407f5b886504780a71c`, commit `d6e63848` |

El smoke autenticado de QA recuperó `CERRADA_FINAL`, `€100,00`, diferencia
`€0,00` y `100€ × 1`. La vista se comprobó en ordenador (1280×900), tablet
(834×1112) y móvil (390×844); el diálogo se adapta, el contenido es legible y
no se observó desbordamiento horizontal. El terminal histórico desconocido se
mostró correctamente como `No disponible`.

La validación fue solo QA sobre `qjqorixtkilwsndqayyx`; no se aplicaron
migraciones nuevas durante esta fase y producción no fue consultada ni
modificada. Las notas históricas que indiquen “pendiente” se conservan para
trazabilidad y quedan supersedidas por esta sección cuando se refieren a
controles ya ejecutados.

### Límites globales que no bloquean el cierre documental

- La RPC histórica no devuelve el `terminal_id` que registró el conteo; por
  decisión de seguridad la interfaz no inventa ese dato.
- El modelo actual conserva la unicidad histórica del arqueo por empresa/local/
  día; permitir varias sesiones independientes del mismo local y día requiere
  una decisión de producto separada.
- La ejecución local del contrato PostgreSQL no se repitió en este último
  commit porque el runner local no tenía un servidor en `127.0.0.1:5432`.
  Se conserva la evidencia previa del runner PostgreSQL 17 desechable y de la
  transacción aislada en QA, documentadas en las secciones anteriores.

## 15. Evidencia de Fase E — pagos y conciliación visual (2026-11-30)

**Commit:** `c1404cd5`
**Preview:** `https://deploy-preview-228--chic-entremet-9107cf.netlify.app/`
**Deploy Netlify:** `6b0d875888ec083dd616630e` · `ready`
**Entorno:** QA; producción no fue consultada ni modificada.

### Cambios comprobados

- Clasificación separada de efectivo, tarjeta, transferencia, online y
  vales/otros.
- Desglose mixto extendido a transferencia, online y otros medios.
- Pagos históricos pendientes no se convierten en cobros confirmados.
- Ventas y cobros fuera de sesión o sin sesión dejan el alcance como
  `informativo`; no se afirma conciliación completa.
- La pantalla muestra por medio: importe registrado, comprobación, diferencia y
  estado de alcance.
- El fallback de efectivo mantiene la fuente autoritativa del servidor y no
  fabrica un esperado cuando la sesión no está abierta.

### Pruebas ejecutadas

- `node --check fuente.js`: OK.
- `python -I source-recovery/recuperar_candidato.py --check`: `SOURCE_RECOVERY_CHECK=PASS`.
- `tests/pm09/p10-caja-contract.mjs`: `PM09_P10_CAJA_CONTRACT_OK=1`, incluyendo
  online, mixtos con cinco medios, pendientes y alcance de sesión.
- `tests/pm09/p15-special-economic-contract.mjs`: OK.
- `tests/pm09/p16-isolation-context-contract.mjs`: OK.
- `tests/pm09/p17-robustness-contract.mjs`: OK.
- `tests/f5/pm09/pm09-security-hardening-contract.mjs`: OK.
- `tests/f5/pm09/pm09-security-hardening-negative-contract.mjs`: OK.
- `tests/cfg/pm08-caja-ui-runtime.mjs`: 14/14.
- `tests/cfg/c03-arqueo-ui-runtime.mjs`: 24/24.
- Validador de manifiesto CI: 424 entradas, 407 contratos activos.
- `git diff --check`: OK.

### Smoke visual QA

Tras recargar el deploy nuevo se verificó en `Caja` la presencia de las cinco
categorías y de los textos `Registrado`, `Comprobado`, `Diferencia` y `Estado`.
El proyecto QA no tenía en ese momento una sesión abierta ni ventas nuevas para
forzar importes de tarjeta/online; por ello los importes visibles fueron `0,00 €`
 y la propia UI mostró correctamente `Resumen informativo`, sin fabricar cifras ni
 alterar datos operativos.

La Fase E queda terminada completamente en su alcance visual y de clasificación.
La conciliación autoritativa externa de tarjetas/online, comisiones, liquidaciones
 y persistencia ampliada por sesión sigue perteneciendo a la ampliación de servidor
 posterior y no se presenta como resuelta por esta fase.

## 13. Evidencia local de Fase D — 2026-11-30

La evidencia local queda complementada por la evidencia QA del 2026-11-30,
documentada en la sección siguiente. El worktree contiene la implementación de
interfaz, recuperación de borradores, preflight y pruebas estáticas/UI; el smoke
autenticado confirma además el camino desplegado y persistido en QA.

| Área | Estado local | Límite pendiente |
|---|---|---|
| 15 denominaciones e imágenes | Implementado | Validación visual autenticada en QA |
| Edición, `+`, `−`, deshacer y vaciado confirmado | Implementado | Smoke interactivo en QA |
| Subtotales billetes/monedas y total general | Implementado | Comparación con persistencia SQL |
| Borrador aislado por sesión | Implementado localmente | Confirmación contra sesiones reales en QA |
| Recuperación | Cubierta por UI/runtime local | Confirmación tras recarga en preview |
| RPC v2 C04 | Versionado y aplicado en QA | Mantener compatibilidad y completar el cierre global |
| Preflight estático | Ejecutado localmente | Repetir sobre el candidato final antes de desplegar |
| Pruebas estáticas/UI | Verdes en local y QA | Mantener regresión en CI |

La prueba PostgreSQL **local** sigue sin ejecutarse porque el entorno no dispone
del cliente Node `pg` ni de un servidor PostgreSQL local. Esto no impidió la
validación remota documentada para QA, donde la migración fue aplicada y el smoke
autenticado terminó correctamente.

## 14. Evidencia QA real — 2026-11-30

**Proyecto:** `qjqorixtkilwsndqayyx`
**Entorno:** Supabase QA compartido
**Migración:** `20261129140000` aplicada con éxito
**Resultado:** smoke autenticado correcto tras recarga limpia del preview

El primer intento se ejecutó contra un preview/caché antiguo. Ese cliente llamó a
la RPC legacy y envió `counted=0`, por lo que no acredita el flujo v2. El problema
se resolvió recargando el preview de forma limpia y repitiendo la prueba sobre el
cliente actualizado.

Tras la recarga limpia se verificó:

- Conteo de `100,00 €` mediante la denominación de 100 €.
- Persistencia RPC v2 con `version=1`.
- Persistencia de `mode=denominaciones`.
- Persistencia de `unidades={100:1}`.
- Recuperación visible del arqueo en la UI.
- Botón de resguardo recuperado visible y operativo.
- Confirmación del cierre provisional correcta.
- Confirmación del cierre definitivo correcta.
- Estado final de la sesión: `CERRADA_FINAL`.
- Diferencia final: `0`.

La prueba confirma el camino desplegado de denominaciones, recuperación y cierre
en QA. La ausencia del cliente `pg` y del servidor PostgreSQL local sigue siendo
una limitación del entorno local, no un fallo de esta validación remota. No se
tocó producción.

### Actualización de cierre técnico de Fase D — 2026-11-30

La limitación local anterior quedó resuelta con un PostgreSQL 17 desechable y
aislado en `127.0.0.1:54329`, usando el cliente Node `pg` instalado de forma
temporal. El contrato `tests/f5/c04/c04-postgres-contract.mjs` pasó con:

`ABC_F5_C04_POSTGRES_CONTRACT=PASS`

El contrato cubrió concurrencia, efectos pendientes, cierre definitivo,
reapertura, validaciones de moneda/precisión/desglose, recuperación e
idempotencia. El contenedor fue eliminado al terminar. Sumado al smoke real en
Supabase QA, esto completa la validación técnica de Fase D. Producción no fue
consultada ni modificada.

El contrato ejecuta el baseline SQL definido por sus fixtures en una base
privilegiada y desechable; no sustituye la comprobación de permisos reales de
PostgREST, el recorrido de la UI ni la compatibilidad con migraciones históricas
posteriores al baseline. Esos límites quedan cubiertos por el smoke autenticado
de QA y los contratos UI/preflight documentados aparte.

## 12. Evidencia de Fase C en preview QA (2026-11-30)

La comprobación se ejecutó sobre el preview del PR #228, sin guardar arqueos,
abrir/cerrar sesiones, registrar movimientos ni modificar datos de caja:

- Preview: `https://deploy-preview-228--chic-entremet-9107cf.netlify.app/`
- Rama QA: `codex/qa-suite-fixes-20261127`
- Commit de la corrección táctil: `49a1bf8b`
- Entorno: QA; producción no fue consultada ni modificada.

Matriz ejecutada mediante viewport explícito y medición de geometría CSS:

| Viewport | Overflow horizontal | Controles mínimos | Barra total/guardar |
|---|---:|---:|---|
| 1440 × 900 | No | 48 × 48 | Sticky |
| 1280 × 800 | No | 48 × 48 | Sticky |
| 1024 × 768 | No | 48 × 48 | Sticky |
| 834 × 1194 | No | 48 × 48 | Sticky |
| 390 × 844 | No | 48 × 48 | Sticky |
| 320 × 568 | No | 48 × 48 | Sticky |

También se comprobó una pasada estrecha equivalente al estrés de zoom del 200 %:
sin overflow y con controles mínimos de 48 × 48 CSS px.

Comportamientos verificados sin persistencia:

- Billetes y monedas se exponen como pestañas accesibles con `aria-selected` y
  paneles `tabpanel` diferenciados.
- El toque sobre una denominación incrementa la unidad y recalcula subtotal y
  total; el cambio a monedas conserva el flujo correcto.
- La navegación lateral de pestañas con teclado cambia la selección y mantiene
  el foco visible.
- La barra de total y `Guardar arqueo` permanece accesible durante el scroll.
- El formulario se restauró a importe manual `0,00 €` y no se pulsó `Guardar arqueo`.

La cascada global de 44 px se corrigió únicamente dentro de
`[data-arqueo-responsive="1"]` para botones, campos, roles de botón y pestañas.
Los contratos C03 (21/21) y PM08 frontend (71/71) pasan después de la corrección.
La prueba de teclado físico/virtual de un dispositivo real queda como validación
manual opcional posterior; no bloquea la evidencia CSS responsive ejecutada aquí.

## 16. Avance de Fase F — diferencias, incidencias y C04 — 2026-11-30

La revisión profunda de Astra 6.0 encontró siete riesgos. Se corrigieron en este
PR los cuatro que no requieren modificar el esquema ni aplicar una migración:

- El cierre provisional ya no puede iniciarse si solo existe un importe o un
  desglose en edición. Requiere un arqueo confirmado del contexto actual.
- Si el esperado del servidor cambia después de un arqueo guardado, la pantalla
  lo marca como pendiente de revisión y no reutiliza ese conteo para C04.
- Arqueo integra el registro del motivo, la aprobación/rechazo por umbral y la
  lectura de bloqueos de diferencia mediante las RPC C04/F6 ya existentes.
- Una reapertura exige el motivo escrito por el usuario; «Anular arqueo» queda
  identificado como la anulación trazable de C03.
- Un rechazo determinista de validación libera el borrador pendiente del cierre;
  los timeouts y estados desconocidos conservan el mismo identificador para
  reintentar sin duplicar.
- La recuperación del conteo manual usa `counted_amount` como total y conserva
  el desglose cuando existe, incluyendo registros históricos sin unidades.

Commits de esta parte: `07ae1ce8` y `360c2111`. La paridad entre `fuente.js` y
`source-recovery/fuente-recuperado.js` queda verificada con
`SOURCE_RECOVERY_CHECK=PASS`.

### Limitaciones que siguen abiertas antes de cerrar F

- La liberación de todos los terminales auxiliares al finalizar una sesión
  requiere una migración SQL aditiva. No se ha aplicado ni desplegado porque el
  entorno QA es compartido y el cierre coordinado exige avisar antes de cambiar
  su base de datos.
- La detección en cliente de cambios posteriores cubre el cambio del esperado
  servido por la sesión. La prueba completa de movimientos compensados y la
  garantía multi-terminal deben quedar demostradas con el contrato SQL/QA
  específico, no con una inferencia del navegador.
- La lista completa de pagos, efectos y documentos pendientes continúa siendo
  autoritativa del servidor C04; la pantalla bloquea si no puede verificar la
  diferencia, pero la validación final la hace la RPC de cierre.

Pruebas ejecutadas después de los cambios: contratos C04 UI, cierre,
implementación y seguridad; runtime C03 (24/24); runtime PM08 (14/14); PM09
P15, P16 y P17; paridad de fuentes y `git diff --check`. Fase F queda en
**progreso técnico**, no se declara terminada hasta resolver la limitación
multi-terminal y completar el smoke integrado de la Fase G.

## 17. Corrección multi-terminal aplicada en QA — 2026-11-30

Se añadió `20261129150000_abc_f5_c04_liberar_terminales_auxiliares.sql`.
La función `public.abc_finalizar_cierre_sesion_caja` conserva sus guardas,
idempotencia, permisos y cálculo económico, pero al pasar a `CERRADA_FINAL`
marca `hasta=now()` en todos los vínculos activos de
`caja_sesion_terminales` de la sesión. El resultado y el evento
`CAJA_SESION_CERRADA` incluyen `terminales_liberados` para dejar la operación
auditable.

La migración se aplicó únicamente al proyecto QA
`qjqorixtkilwsndqayyx`, con versión de historial `20261130155722`.
La verificación directa confirmó una única firma de la función, ausencia del
filtro antiguo por `p_terminal_id`, ejecución permitida solo a
`authenticated`, y comentario actualizado. Producción no fue consultada ni
modificada.

El contrato C04 ahora crea dos terminales para la misma sesión y comprueba que
ambos quedan liberados al finalizar. La prueba estática pasa. El contrato
PostgreSQL local queda pendiente de ejecutar en un runner con `pg` instalado;
el entorno actual no contiene ese paquete.

También se añadió `20261129160000_abc_f5_c04_bloquear_movimientos_post_conteo.sql`.
El trigger server-side rechaza con `cierre_conteo_desactualizado` cualquier
movimiento de una sesión en `CIERRE_PROVISIONAL`, incluso si el movimiento
compensaría otro y dejaría el mismo importe neto. Para continuar hay que
reabrir con motivo, volver a contar y guardar un nuevo arqueo.

La transacción aislada en QA comprobó el flujo completo con dos terminales:
`CERRADA_FINAL`, `terminales_liberados=2`, `terminales_activos_despues=0` y
`movimiento_compensatorio_rechazado=true`. Todo el fixture se ejecutó dentro
de una transacción y terminó en `ROLLBACK`, por lo que no dejó datos de prueba.

El smoke autenticado visual con una sesión real de usuario quedó completado en
el Preview de QA; la prueba no creó ni modificó datos.

## 18. Smoke autenticado en Preview — 2026-11-30

Tras iniciar sesión manualmente en QA, la pestaña Caja consultó el estado real
del servidor y mostró `Sesión cerrada definitivamente. El arqueo queda
bloqueado.` También recuperó el conteo autoritativo guardado por servidor:
`Modo: denominaciones · Total: €100,00` y `100€ × 1`. Esto confirma la
recuperación del desglose y la guarda de bloqueo tras el cierre definitivo sin
crear ni modificar datos durante la prueba.

El botón `Abrir resguardo recuperado` ya no usa `window.open`: muestra el
resguardo dentro de un modal React accesible, con contenido estructurado y sin
HTML inyectado. El botón `Imprimir / Guardar PDF` imprime únicamente la zona
del resguardo y funciona en ordenador, tablet y móvil sin depender de permitir
ventanas emergentes. Se conserva la separación entre la vista imprimible y el
registro autoritativo del servidor.

La corrección quedó registrada en `18ff82f8` y su fuente recuperada se
sincronizó con paridad exacta. No requiere migraciones ni cambios en
producción.

### Validación visual post-deploy — 2026-11-30

Tras recargar el deploy Preview correspondiente a `08967b8a`, se abrió Caja y
se pulsó `Abrir resguardo recuperado`. El diálogo interno mostró `CERRADA_FINAL`,
esperado `€100,00`, contado `€100,00`, diferencia `€0,00` y `100€ × 1`.
También se pulsó `Imprimir / Guardar PDF`: el navegador inició su flujo nativo
de impresión sin crear una ventana emergente ni mostrar el error anterior. La
prueba fue solo de lectura y no guardó cambios.
