# F5 C04 · Revisión final experta Astra 6.0 en QA

Fecha: 30/11/2026
PR: #228 · `codex/qa-suite-fixes-20261127`
Base: `rediseno/f0-base-qa`
Proyecto Supabase QA: `qjqorixtkilwsndqayyx`
Producción: no consultada ni modificada.

## Dictamen de Astra 6.0

El agente Astra 6.0 (Erdos, razonamiento máximo) revisó el PR, las migraciones, las RPC, la interfaz, el modelo de permisos, la recuperación y los contratos. El dictamen inicial fue **no fusionar todavía**: la base C04 estaba avanzada, pero faltaban endurecimientos de seguridad/validación y seguían abiertas decisiones de conciliación no monetaria y de reapertura de cierres definitivos.

Este documento deja separado lo corregido de lo que necesita una decisión de negocio o una reparación controlada de datos QA.

## Correcciones aplicadas en esta revisión

### 1. Lectura económica limitada por permiso

Se añadió `private.abc_puede_leer_caja(empresa, local)` y se actualizaron las políticas de lectura de:

- `caja_operaciones`;
- `arqueos_caja`;
- `arqueos_caja_anulaciones`;
- `caja_cierres`;
- `caja_conteos`.

El Propietario conserva acceso completo. Los roles técnicos respetan la pantalla de caja y sus overrides. Un cargo personalizado solo obtiene lectura económica cuando tiene concedida `ABC_PANTALLA_CAJA_CONSULTAR`. La pertenencia al local, por sí sola, ya no basta.

### 2. Conteo manual con el mismo contrato estricto

`public.abc_confirmar_cierre_provisional(...)` conserva su firma legacy, pero delega en `abc_confirmar_cierre_provisional_v2(..., 'manual', '{}'::jsonb)`. Por tanto, ambos modos rechazan importes negativos, no finitos y con más de dos decimales, y el conteo manual queda persistido con el formato versionado de C04.

### 3. Recuperación histórica correcta

`abc_obtener_conteo_cierre` devuelve el `operating_day` persistido en el cierre. La interfaz ya no muestra claves de metadatos como si fueran billetes (`operating_day € × 2026-11-21`) y filtra las unidades a denominaciones EUR válidas. El resguardo recuperado usa el día real del cierre, no la fecha actualmente seleccionada.

### 4. Fallo de guardado en el navegador

La clave de borrador de cierre provisional ahora se declara fuera del `try`, por lo que un rechazo determinista ya no provoca `ReferenceError: clavePendiente is not defined`. La operación se limpia cuando el servidor rechaza la petición y se conserva cuando el error es recuperable por timeout/red.

`fuente.js` y `source-recovery/fuente-recuperado.js` mantienen paridad exacta.

### 5. Contrato de diferencias

El contrato PostgreSQL de C04 carga ahora la pieza de configuración de diferencias y prueba el flujo completo: una diferencia no nula se registra con motivo y se aprueba antes de finalizar. La prueba ya no acepta silenciosamente un cierre con `52,50 €` contados frente a `0 €` esperados.

## Aplicación QA y trazabilidad

Migración del repositorio:

`20261130190000_abc_f5_c04_final_hardening.sql`

Registro aplicado en QA:

`20261130224208 · abc_f5_c04_final_hardening`

La migración anterior de autoridad de terminales quedó registrada como `20261130220605 · abc_f5_s_c04_terminal_authority`. No se aplicó ninguna de estas migraciones en producción.

## Evidencia local

Pasaron:

- `tests/cfg/f7-preflight-static-contract.mjs` — 70 migraciones, 156 objetos, 13 huellas, 86 funciones reemplazadas, 28 tablas.
- `tests/f5/c04/c04-close-implementation.mjs`.
- `tests/f5/c04/c04-close-contract.mjs`.
- `tests/f5/c04/c04-security-contract.mjs`.
- `tests/f5/c04/c04-ui-contract.mjs`.
- `.github/scripts/validar-manifiesto-ci.mjs` — 424 entradas, 407 activas.
- `python -I source-recovery/recuperar_candidato.py --check`.
- `git diff --check`.

Además, el workflow de PostgreSQL efímero se ha ampliado para ejecutarse también cuando el PR apunta a `rediseno/f0-base-qa` y para reaccionar ante las dos migraciones C04 nuevas. Así el contrato que no puede ejecutarse en esta máquina queda obligado a pasar por CI del propio PR, no solo al llegar a `release`.

El contrato PostgreSQL no pudo ejecutarse localmente en esta máquina porque no hay servidor escuchando en `127.0.0.1:5432` (`ECONNREFUSED`). El cliente `pg` sí está disponible. Debe ejecutarse en el runner PostgreSQL de CI o contra una base efímera antes de quitar el bloqueo de fusión.

## Hallazgos pendientes que no se deben ocultar

### Reparación puntual de QA

La consulta de integridad encontró un vínculo de terminal activo dentro de una sesión `CERRADA_FINAL`:

- empresa `QA-EMP-A`;
- local `QA-A1`;
- sesión `b0255efb-664d-4e8e-9dd9-a0ae0c59e0c2`;
- terminal `6bdcc37f-cc48-460f-9afb-e5ca2942d3a0`;
- cierre de la sesión: 21/11/2026 21:11 UTC.

No se corrige automáticamente en esta revisión porque es una mutación de datos del servidor QA compartido. Requiere autorización explícita para cerrar ese vínculo con una operación de reparación auditada y verificar que el terminal queda reutilizable. No debe cambiarse ninguna fila de producción.

### Conciliación por sesión de medios no monetarios

Las tablas `pagos`, `pago_intentos`, `pago_aplicaciones`, `reembolsos` y las liquidaciones B09 no tienen una asociación directa obligatoria con `session_id`. La conciliación de tarjeta, transferencia, online, reembolsos no monetarios, propinas y comisiones no debe inventarse desde el día/local. Requiere definir y persistir la atribución por sesión, incluyendo pagos mixtos y liquidaciones bancarias posteriores.

### Reapertura de un cierre definitivo

La política recomendada es mantener `CERRADA_FINAL` inmutable y crear una corrección vinculada. Reabrir directamente un cierre definitivo exigiría autorización específica, motivo, doble aprobación y versionado de informes. El PR no adopta una política irreversible sin esa decisión.

### Idempotencia entre días y respuestas perdidas

La idempotencia dentro de la misma operación está cubierta. Queda una prueba de caja real para reintento tras respuesta perdida, recarga del navegador y cambio de día operativo; no se debe generar un nuevo `operation_id` para una acción cuyo resultado pueda recuperarse.

## Estado de fusión

El PR debe permanecer en borrador hasta:

1. ejecutar el contrato PostgreSQL en un runner con Postgres;
2. autorizar y realizar la reparación puntual del vínculo huérfano de QA, o documentar una decisión de conservarlo;
3. decidir el alcance de conciliación no monetaria y la política para cierres definitivos;
4. comprobar de nuevo CI y el despliegue preview.

Hasta entonces, el PR queda listo para revisión técnica, pero no se declara listo para fusionar ni se fusiona automáticamente.
