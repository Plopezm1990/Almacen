# CUADRA PRO · diseño inicial

## Decisiones confirmadas

- CUADRA PRO se integra como módulo de La Suite y comparte su sesión, empresas, locales y ficha de empleado.
- Una empresa puede tener muchos locales. El asistente crea la configuración de cada local y permite añadir otros después.
- El primer establecimiento de referencia es una cafetería-churrería en Madrid capital.
- Contratos, días, horarios, puestos, necesidades y rotaciones se configuran por local y persona; no se presuponen iguales para todo el equipo.
- El ejemplo de jornada completa indicado por el encargado es 40 horas semanales, hasta 8 horas al día y dos días de descanso. Debe quedar como condición del perfil aplicable, sujeta a convenio, contrato y condiciones individuales.
- Deben poder coexistir turnos continuos de ocho horas y jornadas partidas con cuatro horas por la mañana y cuatro por la tarde.
- La plantilla rota entre mañanas, tardes y descansos. El usuario introducirá los horarios reales del local y las necesidades por franja en el asistente.
- El encargado registrará manualmente las horas efectivas cuando corresponda.
- La publicación y la regeneración requieren validación y aprobación del encargado.

## Integración técnica

La entidad `empleados.local_id` sigue siendo el local de adscripción que ya usa La Suite. La relación `cp_empleado_local` permite asignar temporalmente a una persona a otros locales de la misma empresa sin duplicar la ficha ni mover el registro original.

Los datos nuevos son aditivos y versionables. Contratos y reglas llevan vigencias; el cuadrante conserva versiones. Las pausas, horas efectivas y horas de cobertura se representan por separado para que un descanso no incremente cobertura por error.

La migración `20261230110000_cuadra_pro_core.sql` crea la base inicial para configuración, asignaciones multi-local, contratos, disponibilidad, plantillas de turno, tramos, necesidades, perfiles de reglas, cuadrantes, versiones y asignaciones. Activa RLS sin conceder acceso directo desde el navegador. Añade RPC para configuración, lectura de equipo y cuadrantes. La migración `20261230130000_cuadra_pro_disponibilidad_empleado.sql` incorpora lectura y guardado transaccional de disponibilidad global, revisión optimista e historial de cambios. La migración `20261230150000_cuadra_pro_contratos_empleado.sql` incorpora lectura completa de vigencias, selección por revisión, guardado de contratos globales, historial y rechazo de solapamientos. La lectura se permite desde el local autorizado, pero muestra si la escritura global está permitida; omite la fuente contractual a usuarios con acceso de solo lectura. Contratos, disponibilidad y guardado de cuadrantes comparten un cerrojo transaccional por empleado para ordenar escrituras y cambios de adscripción. Los escritores de UPDATE o DELETE de adscripciones deberán tomar el cerrojo antes de bloquear filas. Las reglas globales se pueden cambiar solo si el usuario puede modificar personal en cada local al que está asignado el trabajador. El historial y las tablas de revisión no tienen acceso directo desde el navegador.

La pantalla integrada está en `cuadra-pro/` y se abre desde **Personal → CUADRA PRO**. El asistente configura horario del local, plantillas con horas concretas, puestos y necesidades. En el paso de cobertura incluye el equipo autorizado y abre las fichas de contrato y disponibilidad. La disponibilidad se edita como regla recurrente por día o por fecha concreta, con tramo o día completo; el contrato se versiona por vigencia, conserva historial, permite añadir tramos nuevos y bloquea periodos solapados. Ambas fichas indican que los datos son globales para la persona y que el servidor verifica permisos en todos sus locales. La propuesta CP-SAT se puede copiar al borrador conservando los bloqueos; guardarla vuelve a validar en el servidor y no publica automáticamente.

Las migraciones no están aplicadas a ningún entorno. La existencia de otras migraciones en el repositorio no demuestra por sí sola el estado remoto de QA o producción. Antes de desplegar habrá que ejecutar el preflight contra el esquema real y completar las RPC/APIs de escritura para equipo, validación completa y publicación.

El guardado de borradores calcula la cobertura desde `configuracion.necesidades`, que es la fuente usada por el asistente. Divide cada intervalo por los límites exactos de turnos, no cuenta una persona dos veces dentro del puesto, rechaza reglas semanales ambiguas que se solapan y conserva bloqueos. También comprueba incompatibilidades explícitas de disponibilidad obligatoria y compromisos publicados que se solapan en cualquier local de la empresa.

El cómputo efectivo de minutos se hace en servidor. La escritura rechaza tramos fuera de la fecha asignada, de más de 24 horas, con pausa superior a la duración, horas locales inexistentes o horas repetidas que no tengan desambiguación. Al editar se conservan los instantes originales cuando las horas no han cambiado; las pausas sin posición se excluyen conservadoramente de cobertura y los déficits que dependen de esas pausas se marcan como potenciales. En esta fase las zonas admitidas son `Europe/Madrid` y `Atlantic/Canary`; la cobertura y las prohibiciones de disponibilidad que afecten a un día de cambio horario quedan pendientes de revisión. Cada versión guarda la revisión global de disponibilidad de las personas asignadas y la lectura detecta cambios posteriores.

La cobertura solo confirma el recuento configurado por puesto. La cualificación individual aún no está modelada; la disponibilidad positiva y su precedencia frente a reglas coincidentes siguen pendientes, igual que descansos y reglas contractuales, horas objetivo, pausas con posición, validación transaccional final y publicación. Por eso cada versión continúa marcada como no publicable.

## Reglas y generación

Las reglas se etiquetan como legales, de convenio, contractuales o internas. Cada regla legal o de convenio guarda fuente, artículo, vigencia y estado de aplicabilidad. El valor «pendiente» bloquea el uso automático de esa regla como una obligación confirmada. La ficha de contrato permite guardar objetivos semanales y anuales, pero todavía no los usa el solucionador ni los presenta como límite. El formulario limita el cómputo a fracciones de 15 minutos y 8.736 horas anuales como tope técnico del almacenamiento, no legal.

La API de propuestas admite regeneración parcial por fechas, personas, o solo celdas vacías. Congela en el modelo las celdas fuera del alcance, incluidos los huecos, y conserva las asignaciones existentes cuando se pide completar vacíos, sin convertir su fijación temporal en un bloqueo permanente. La propuesta factible se persiste en `cp_propuestas` con alcance y revisiones. El endpoint de API es el único componente que recibe la credencial privada compartida con `private.cp_solver_config`; el navegador no la recibe. El encargado puede aceptarla por `proposalId` y `operationId`; la RPC compara de nuevo la configuración, versión del cuadrante y revisiones globales de disponibilidad que realmente usa el motor, y crea un borrador en una transacción. Los reintentos idénticos devuelven el resultado anterior. **Cerrado el 02/01/2027:** la RPC revalida el alcance guardado y, en la misma transacción, compara celda a celda la versión nueva con la base (incluidas las celdas vacías); rechaza cambios fuera del alcance, en turnos bloqueados, en ausencias y en celdas ya ocupadas cuando se piden solo vacíos. Probado en PostgreSQL 16 y 17 desechables con 64 casos, incluidos los simultáneos (`tests/cuadra-pro-db/run-postgres.sh`). El resultado sigue marcado como no publicable. Contratos, ausencias, cualificaciones e historial aún no participan en el vector del motor; por eso la aceptación no certifica esos dominios.

El autoservicio dispone de una RPC, un endpoint y una vista semanal navegable en `?vista=mi-cuadrante`. La identidad del trabajador se obtiene de `auth.uid()` y `perfiles.empleado_id`; no se admite un `empleadoId` desde el navegador. La respuesta contiene solo sus asignaciones desde el puntero de versión publicada y omite comentarios internos. El puntero se separa de la revisión actual del cuadrante para que un futuro borrador no sustituya la versión que ve el equipo. La aplicación todavía no tiene una acción para publicar; esa acción se añadirá junto con la validación completa. Para que la vista muestre datos, La Suite debe abrir el módulo con la sesión disponible y el host debe configurar `window.__CUADRA_PRO_API_URL`.

El texto de hostelería de Madrid revisado sirve de fuente inicial, pero la aplicación no debe activar reglas solo por elegir «cafetería-churrería». Hay que confirmar convenio aplicable, categoría del centro, tamaño del centro, contratos, acuerdos y mejoras individuales. La continuidad del convenio requiere revisión vigente por ultraactividad y posibles textos posteriores.

El motor debe crear propuestas verificables. Una propuesta guarda la revisión de entradas utilizada. Si contratos, ausencias, necesidades o turnos cambian antes de aplicarla, se vuelve a validar. `INFEASIBLE`, `UNKNOWN` y errores del modelo se muestran separados; nunca se etiquetan como cuadrantes válidos.

## Primeras fases

1. Añadida la API FastAPI autenticada, registro servidor de propuestas, aceptación idempotente a borrador mediante una RPC transaccional y vista semanal de autoservicio con lectura del cuadrante publicado propio. Falta configurar/desplegar el servicio por entorno y conectar el acceso desde la navegación de empleados de La Suite.
2. Construir el asistente de configuración del local y la ficha de planificación del equipo.
3. Implementar plantillas, turnos por tramos y cuadrante semanal editable. El borrador crea una versión nueva, detecta solapamientos locales y entre turnos ya publicados en otros locales, y permanece siempre pendiente de validación. La interfaz tiene cableado RPC; el recorrido de navegador automatizado todavía usa datos simulados. Aparte, una prueba HTTP autenticada confirmó el flujo Supabase Auth/PostgREST contra el servicio local.
4. Completar validación de cobertura, disponibilidad, descansos, jornada contractual y cambios de horario; después añadir publicación transaccional.
5. El núcleo CP-SAT, `candidate_builder` y API autenticada están en `services/cuadra-solver/`. La API reúne configuración, equipo y cuadrante mediante RPC, registra resultados factibles como propuestas y devuelve su identificador. La aceptación revisa en PostgreSQL el snapshot y bloqueos y guarda un borrador no publicable. Aún faltan contratos, descansos, cualificación, ausencias, historial y equidad completos, y desplegar el servicio con sus secretos de entorno.
6. Incorporar el objetivo de horas contractuales solo con periodos y reglas de cómputo suficientes; después añadir regeneración parcial, exportación e historial.

La configuración real empieza vacía. Los datos de 12 trabajadores solo se crean en un modo demostración separado y explícito.

## Verificación del bloque actual

- `node --check cuadra-pro/app.js`: sintaxis del cliente válida.
- `node tests/cuadra-pro-availability-contract.mjs`: contrato estático de permisos, alcance global, concurrencia, historial y cableado del cliente.
- `python -m pytest services/cuadra-solver/tests`: 34 pruebas del núcleo CP-SAT, constructor de candidatas y API; incluyen indisponibilidad en límites del periodo, vigencia de adscripciones, partidos tras medianoche, entradas inválidas, DST, preservación de propiedades y bloqueos, regeneración por alcance, diagnóstico por subfranjas, autenticación/RPC y política HTTPS/loopback.
- `pglast`: parseo previo de las cuatro migraciones iniciales. La quinta migración se aplicó y compiló en PostgreSQL local.
- Las cinco migraciones se aplicaron en una base PostgreSQL local desechable con una fixture versionada en `tests/cuadra-pro-db/la-suite-baseline-relevante.sql`. La fixture reproduce las columnas, restricciones, índices y helpers de autorización que CUADRA PRO consume, contrastados mediante consultas de solo lectura al esquema alojado; no contiene filas ni secretos.
- En esa base se comprobaron las RPC de guardado y lectura de configuración, registro y aceptación idempotente de propuestas, y lectura propia publicada usando el rol `authenticated`, incluidos los helpers reales de alcance de La Suite. La capa Auth de esa base aislada usó stubs locales de `auth.uid()`/`auth.jwt()` para la prueba SQL.
- En el proyecto Supabase local con Auth y PostgREST reales se probó por separado un usuario de prueba autenticado: guardó y leyó configuración mediante RPC. El cliente usó su token; no se usó una clave de servicio desde el cliente. Esa ejecución anterior utilizó la fixture mínima original.
- También se verificaron revisión obsoleta, usuario sin membresía, edición global sin permisos en todos los locales, MFA obligatorio y ocultación de fuente contractual para lectura de solo consulta en el proyecto local.
- Las 16 tablas `cp_` tienen RLS habilitado, `authenticated` no tiene SELECT directo y las RPC de escritura revisadas no son ejecutables por `anon`. `tests/cuadra-pro-db/assertions.sql` comprueba estas condiciones.
- Astra 6.0 revisó el alcance: el repositorio conserva 90 migraciones, pero no la cadena completa de creación de La Suite. Esta prueba confirma CUADRA PRO contra el contrato real de las tablas y helpers que consume, pero no contra una copia completa de todos los esquemas, políticas, triggers y módulos de La Suite. No se conectó ni migró ningún entorno alojado.

