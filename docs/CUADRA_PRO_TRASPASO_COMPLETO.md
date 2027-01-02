# Traspaso completo del proyecto CUADRA PRO

**Fecha de corte:** 01/01/2027 · **Actualizado:** 02/01/2027 (P0 de aceptación cerrado en PostgreSQL desechable; ver sección 13)
**Repositorio:** `Almacen-cuadra-pro`
**Estado general:** primera base funcional de planificación y generación en desarrollo; no es una aplicación terminada ni desplegada.

## 1. Resumen para continuar

CUADRA PRO es el módulo de planificación de turnos que se está construyendo dentro de La Suite para una empresa con varios establecimientos. El primer escenario es una cafetería-churrería en Madrid. El producto debe permitir que cada local configure sus horarios, plantilla, cobertura y rotaciones de manera independiente, mientras comparte la identidad y los empleados de la empresa.

Ya existe una primera pantalla web integrada, migraciones de datos, RPC protegidas, fichas de disponibilidad y contrato, un cuadrante semanal editable y un servicio Python con OR-Tools CP-SAT que genera propuestas factibles. También están preparados el registro autenticado de propuestas, la aceptación idempotente como borrador y una vista semanal de autoservicio que solo consulta la versión publicada del propio empleado.

El proyecto aún no está listo para uso diario real. La publicación está deliberadamente bloqueada. **Actualización 02/01/2027:** la comprobación SQL de bloqueos y celdas fuera del alcance ya está en `cp_aceptar_propuesta` y la migración final se ha validado en PostgreSQL 16 y 17 desechables (sección 13). Sigue sin aplicarse nada a QA o producción y sin cargarse información real del establecimiento.

## 2. Contexto confirmado por el encargado

- El nombre provisional es **CUADRA PRO**.
- El primer local de referencia es una cafetería-churrería en Madrid.
- La empresa debe poder crear y gestionar muchos locales. Horarios, puestos, necesidades y organización se configuran por local.
- El equipo y los descansos rotan. Una persona puede trabajar de mañana un día y de tarde otro; la distribución semanal también puede rotar.
- Deben coexistir contratos y patrones distintos: por ejemplo, 40 horas semanales en cinco jornadas de ocho horas con dos días de descanso, y jornadas partidas con cuatro horas por la mañana y cuatro por la tarde. Debe ser configurable por persona.
- Las plantillas, turnos y reglas no se deben fijar como universales. Los datos reales de apertura, plantilla y cobertura todavía deben cargarse en el asistente.
- El encargado registrará manualmente las horas efectivas cuando corresponda.
- La persona usuaria pidió que el programa sea configurable y que se continúe hasta completar la aplicación.

No se han recibido todavía el horario real de apertura, número real de personas, nombres, categorías, contratos individuales, necesidades por franja, reglas de rotación exactas ni confirmación definitiva del convenio aplicable. Las respuestas breves de selección anteriores no permiten inferir esos datos.

## 3. Estructura actual del código

| Área | Ubicación | Contenido actual |
|---|---|---|
| Interfaz CUADRA PRO | `cuadra-pro/index.html`, `app.js`, `styles.css`, `rota.css` | Aplicación web en JavaScript y CSS, conectada al puente de cliente de La Suite. Incluye configuración, equipo, edición semanal, aceptación de propuesta y autoservicio. |
| Base de datos | `supabase/migrations/20261230*.sql` | Cinco migraciones CUADRA PRO para el núcleo, disponibilidad, contratos, índices de claves foráneas, propuestas y lectura del cuadrante propio publicado. |
| Solucionador | `services/cuadra-solver/cuadra_solver/engine.py` | Modelo CP-SAT para cobertura, máximo por persona/día y solapamientos, con estados factibles explícitos. |
| Preparación de candidatas | `services/cuadra-solver/cuadra_solver/candidate_builder.py` | Convierte plantillas con horas concretas, necesidades y disponibilidad en instantes y candidatas de turnos. |
| API del solucionador | `services/cuadra-solver/cuadra_solver/api.py` | Endpoints autenticados para generar propuestas y leer el cuadrante propio publicado. |
| Pruebas API y motor | `services/cuadra-solver/tests/` | Pruebas Python para motor, entrada, autenticación, propuesta, preservación de propiedades y API. |
| Contrato estático de interfaz y SQL | `tests/cuadra-pro-availability-contract.mjs` | Comprueba vínculos esperados entre UI, permisos, alcance, RPC y API. |
| Prueba de base | `tests/cuadra-pro-db/` | Fixture del subconjunto relevante de La Suite, aserciones de RLS y guía de ejecución local. |
| Diseño y estado | `docs/cuadra-pro-diseno-inicial.md` | Decisiones, límites, fases y estado funcional. |

La interfaz existente no es React ni TypeScript todavía. Tampoco se ha completado una PWA. El servicio usa Python 3.11 o posterior, FastAPI y OR-Tools.

## 4. Funcionalidad que ya está en el código

### Configuración del local

La pantalla permite configurar días y horarios del local, preparar horarios, puestos, plantillas y necesidades de cobertura. El modelo conserva la configuración por local. Incluye ejemplos editables de jornada continua de ocho horas y jornada partida de cuatro más cuatro. Falta completar el asistente profesional con festivos, temporadas, horarios especiales, presupuestos y reglas completas.

### Equipo y condiciones de cada persona

Se lee el equipo autorizado por local y se pueden abrir fichas de disponibilidad y contrato. La disponibilidad admite reglas recurrentes por día o reglas para fechas concretas, con tramos o día completo. Los contratos se guardan por vigencia, mantienen historial y rechazan periodos solapados. El servidor aplica permisos globales para editar información compartida por locales.

La interfaz aún no proporciona el ciclo completo de altas, edición y desactivación de trabajadores; el registro de empleados pertenece al módulo existente de La Suite y no se debe duplicar sin estudiar ese contrato.

### Cuadrante y guardado

Existe una vista semanal con trabajadores por fila y fechas por columna, edición de celdas, varios tramos por jornada, comentarios visibles de planificación, bloqueo manual, turnos libres y ausencias, navegación semanal y guardado de borrador versionado. El servidor recalcula horas efectivas y cobertura, comprueba algunos solapamientos, incompatibilidades y compromisos publicados que se solapan con otros locales.

El cálculo distingue tramos, pausas, horas efectivas y tiempo que aporta cobertura. Se rechazan horas locales inexistentes o ambiguas de los cambios de horario y tramos inválidos. Las zonas soportadas en esta fase son `Europe/Madrid` y `Atlantic/Canary`.

### Motor CP-SAT

El motor trabaja con candidatas que incluyen todos los tramos de una jornada y necesidades por intervalo y puesto. Comprueba cobertura mínima y máxima que se le entrega, una candidata por persona y fecha, solapamientos entre candidatas y algunas indisponibilidades obligatorias. Puede congelar turnos bloqueados, mantener celdas ajenas al alcance y regenerar fechas, personas o huecos.

Los estados `OPTIMAL` y `FEASIBLE` producen una propuesta, nunca un cuadrante publicable. `INFEASIBLE` devuelve cero asignaciones y diagnósticos; los datos incompletos generan un error distinto. El solver no inventa horas de entrada y salida.

La API guarda la propuesta con revisiones y caducidad. La credencial `CUADRA_SOLVER_SHARED_SECRET` se queda en el servicio y se compara con el secreto de `private.cp_solver_config`; el navegador no la recibe. La aceptación usa `proposalId` y un `operationId` idempotente y crea un borrador. El borrador conserva `validoParaPublicar=false`.

### Autoservicio del empleado

La ruta `?vista=mi-cuadrante` muestra una tabla semanal y permite navegar entre semanas. La API y la RPC resuelven al empleado mediante la sesión y `perfiles.empleado_id`; no reciben un identificador de empleado del navegador. La respuesta se limita a asignaciones propias de versiones con puntero de publicación y omite comentarios internos.

Esta vista puede mostrar «no hay turnos publicados» hasta que exista una publicación autorizada. Aún no hay una acción de publicar, ni se ha conectado esta vista al menú o acceso propio de empleados de La Suite.

## 5. Datos, seguridad y arquitectura

- Las tablas nuevas son aditivas y llevan RLS. El navegador no tiene SELECT directo general sobre tablas `cp_`; las operaciones se hacen por RPC.
- Se añadieron `cp_empleado_local`, `cp_contratos`, `cp_disponibilidades`, historiales, configuración por local, plantillas, cuadrantes, versiones, asignaciones y tramos.
- Los bloqueos de empleados y periodos se ordenan con cerrojos transaccionales para reducir carreras entre guardar cuadrantes, contratos y disponibilidad.
- Las propuestas se conservan en `cp_propuestas`, con estado, revisión, alcance, vencimiento e idempotencia de aceptación.
- El API valida la sesión Supabase y usa la clave anónima pública únicamente del lado del servicio. No usa service-role.
- En producción se exige HTTPS. Se permite HTTP solo para loopback de desarrollo con `CUADRA_ALLOW_LOCAL_HTTP=true`.
- La base de pruebas representa las dependencias reales consultadas por CUADRA PRO, pero no reconstruye las 90 migraciones ni toda la base de La Suite.

## 6. Convenio y cumplimiento laboral

Se leyó el PDF adjuntado por el usuario, **Convenio-Hosteleria-Madrid BOCM 2023 a 2025.pdf**, y Astra 6.0 revisó su aplicabilidad y las materias laborales relevantes. El resumen de trabajo menciona, condicionado a que el convenio corresponda realmente al centro y a que no haya acuerdos o mejores condiciones: jornada anual efectiva, descansos, flexibilidad distinta según plantilla del centro, pausas, rotación, vacaciones, festivos y complementos de nocturnidad.

No se deben activar esos límites solo porque el establecimiento sea una cafetería-churrería. Hay que confirmar convenio aplicable, clase/categoría del local, plantilla del centro, contratos, reducciones, acuerdos, condiciones más beneficiosas y normativa vigente. La continuidad del convenio requiere revisión por ultraactividad y de cualquier texto sucesor oficial. En la aplicación, las reglas legales y del convenio siguen como pendientes de revisión y no se utilizan como obligaciones universales verificadas.

El motor actual no certifica descanso entre jornadas, descanso semanal legal/de convenio, jornada anual, pausas aplicables, horas extra/complementarias, cualificación, ausencias aprobadas, preferencias positivas, equidad histórica, salarios ni todas las reglas de permisos.

## 7. Revisión de Astra 6.0

Astra revisó arquitectura, seguridad y código del bloque de propuesta y autoservicio. Sus hallazgos y resolución actual son:

1. **Registro falso como CP-SAT:** al principio la RPC aceptaba resultado del cliente autenticado. Se añadió el secreto compartido entre API y base de datos. Sigue pendiente provisionarlo en cada entorno. La última migración que lo incorpora aún necesita validación PostgreSQL después del cambio.
2. **Pérdida de propiedades de turnos:** se corrigió la conservación de pausa remunerada, zona, puesto y metadatos de los tramos cuando el solucionador fija celdas existentes.
3. **Bloqueo temporal convertido en bloqueo permanente:** se corrigió para persistir el bloqueo original del turno; estar fijo en el solver no implica marcar `bloqueado=true`.
4. **Semana incorrecta tras fallo de red:** se vacían asignaciones al iniciar consulta de otra semana y se descartan respuestas de solicitudes obsoletas.
5. **Alcance de regeneración sin comparación final en SQL:** **resuelto el 02/01/2027** (sección 13). `cp_aceptar_propuesta` compara ahora, dentro de la misma transacción, cada celda de la versión nueva con la versión base y deshace la aceptación ante cualquier cambio prohibido.

## 8. Verificaciones hechas y límites

### Verificaciones que pasaron

- `python -m pytest services/cuadra-solver/tests -q`: **34 pruebas superadas** en la última ejecución disponible. Incluyen motor CP-SAT, construcción de candidatas, fechas y DST, autenticación, propuestas, preservación de metadatos y política HTTPS/loopback.
- `node --check cuadra-pro/app.js`: sintaxis JavaScript válida.
- `node tests/cuadra-pro-availability-contract.mjs`: contrato estático de permisos, alcance, RPC y conexiones entre interfaz y API.
- `git diff --check`: sin errores de espacios; Git informó avisos normales de conversión LF/CRLF.
- En una iteración anterior, las cinco migraciones entonces existentes se aplicaron a PostgreSQL local sobre fixture relevante. Se probaron configuración, aceptación idempotente y lectura propia publicada. Esa prueba usó helpers del contrato de La Suite y stubs locales de `auth.uid()`/`auth.jwt()`.
- Por separado, una fixture mínima local con Auth y PostgREST reales confirmó una RPC autenticada de configuración.

### Lo que no está demostrado en la versión actual

- La migración `20261230190000_cuadra_pro_propuestas_y_mi_cuadrante.sql` se cambió después para agregar secreto privado y alcance. Esa versión final no se reejecutó ni compiló en PostgreSQL.
- El contenedor de Docker/PostgreSQL local devolvió `permission denied` al intentar consultar Docker. No se alteró una base alojada.
- No se ha validado la cadena completa del esquema de La Suite, ni se ha conectado el módulo a un entorno QA o producción.
- No se ha probado la interfaz en navegador, móvil real, publicación, PDF, Excel, CSV, PNG o ICS.
- Los recorridos estáticos no equivalen a pruebas end-to-end con usuarios y sesiones reales.

## 9. Pendientes priorizados

### P0. Cerrar seguridad y consistencia antes de aceptar regeneración parcial

Puntos 1 a 5: **hechos el 02/01/2027** (sección 13). Punto 6: pendiente, se hace al preparar cada entorno.

1. Ejecutar la migración final contra una base PostgreSQL local desechable y fixture relevante.
2. Añadir a `cp_aceptar_propuesta` comparación transaccional de cada celda fuera del alcance con la versión base, incluidas celdas vacías, y rechazo de cualquier modificación. Comparar contenido de asignación, tramos, estado, plantilla, pausas, zona y bloqueo.
3. Asegurar que `soloCeldasVacias=true` conserva todas las asignaciones existentes y solo permite introducir turnos en vacíos seleccionados.
4. Verificar de forma explícita que la aceptación no pueda desbloquear una celda bloqueada aunque se manipule el registro privado de propuesta.
5. Probar reintentos idempotentes, aceptación simultánea, propuesta caducada y revisiones obsoletas en PostgreSQL.
6. Aprovisionar el mismo secreto fuerte en el entorno del API y la fila privada de la base de datos, sin guardarlo en el repositorio. Añadir rotación y procedimiento de despliegue.

### P1. Integración y primer flujo real

1. Conectar CUADRA PRO desde la navegación de empleados y responsables de La Suite, incluido el acceso al autoservicio.
2. Proporcionar `window.__CUADRA_PRO_API_URL` por entorno y definir CORS con los orígenes reales.
3. Confirmar schema de empresa/local, roles y usuarios con preflight solo de lectura antes de desplegar.
4. Cargar configuración real del local y datos autorizados del equipo.
5. Ejecutar una semana real en borrador, revisar horas y cobertura con el encargado y registrar cualquier regla contractual faltante.

### P2. Validador completo y publicación

1. Modelar vigencias, contratos, ausencias, bajas, vacaciones, cualificaciones, puestos, descansos y reglas del convenio.
2. Resolver disponibilidad positiva, precedencia entre reglas recurrentes y excepciones de fecha.
3. Integrar historial y equidad de cierres, aperturas, fines de semana, festivos, noches y horas según jornada y disponibilidad.
4. Implementar validación autoritativa servidor para descansos entre jornadas, descanso semanal, jornadas máximas, cómputo mensual/anual, pausas y límites aplicables.
5. Crear `cp_publicar_cuadrante` con revisión esperada e idempotencia. Debe rechazar cualquier regla obligatoria pendiente, cambiar el puntero publicado en una transacción y auditar actor/fecha.
6. Notificar a trabajadores solo después de publicación; definir cómo se gestionan modificaciones posteriores.

### P3. Ampliar el producto solicitado

- Calendario diario, quincenal, mensual y anual.
- Arrastrar y soltar, copiar/pegar, intercambiar turnos, selección múltiple, duplicar semana/mes, deshacer/rehacer y versiones comparables.
- Regeneración parcial de día, fin de semana, persona, celdas vacías y sustituciones por ausencias, con vista previa y aceptación.
- Control separado de horas planificadas y reales, incidencias, bolsas y reglas de cómputo.
- Cobertura de 15/30/60 minutos con mapa de calor por puesto, local, evento y temporada.
- Gestión de vacaciones, permisos y bajas, con solicitudes, aprobaciones, coincidencias y propuestas de sustitución.
- Alertas rojas/naranjas/azules con causa y alternativa autorizable.
- Dashboard, estadísticas, historial y auditoría de cambios.
- Asistente de lenguaje natural que produzca propuestas y pase por el mismo validador; el sistema básico debe seguir funcionando sin API de IA de pago.
- Exportación PDF, Excel, CSV, PNG e ICS; formatos A4/A3, vistas individuales y equipo, y protección de información sensible.
- Roles administrador, encargado y trabajador; solicitudes de cambios e intercambios con aprobación.
- Diseño responsive completo, modo oscuro y PWA instalable con estrategia de persistencia/caché segura.
- Pruebas de 12 empleados ficticios, semana y mes, turnos nocturnos, partidos, verano/invierno, ausencias, vacaciones, festivos, cobertura insuficiente, persistencia, permisos y móvil/ordenador.

## 10. Plan de trabajo recomendado

| Fase | Entrega | Criterio de salida |
|---|---|---|
| 0. Integridad | Revisar y corregir aceptación de propuestas, alcance, bloqueos y secreto. | Migración final compilada; pruebas transaccionales de fuera de alcance, vacíos, bloqueos, concurrencia e idempotencia superadas. |
| 1. Entorno | Configurar y probar servicio/API, CORS, secreto y sesión de La Suite. | Un usuario de prueba autorizado genera propuesta y la ve persistida; usuario sin permisos falla. |
| 2. Operación básica | Completar datos reales, cuadrante semanal, horas/cobertura y exportación inicial. | Encargado revisa una semana de prueba y valida manualmente cada contador. |
| 3. Reglas y ausencias | Incorporar contrato, descansos, cualificación, vacaciones, bajas y validaciones legales aplicables. | Casos documentados pasan con convenio y condiciones reales revisadas. |
| 4. Publicación | Añadir publicación transaccional y autoservicio enlazado desde La Suite. | Solo versión validada y aprobada aparece a empleados. |
| 5. Producto completo | Añadir calendarios, parcial regeneration, informes, exportaciones, permisos y UX avanzada. | Suite de pruebas funcionales y de uso móvil/ordenador completa. |
| 6. Despliegue | Preflight, backups, migraciones aprobadas, despliegue y smoke test por entorno. | QA primero; producción solo después de revisión y autorización del responsable. |

## 11. Cómo retomar el trabajo

1. Abrir la carpeta `Almacen-cuadra-pro`, rama `codex/cuadra-pro-module` si sigue activa, y revisar `git status` antes de editar. Hay cambios sin commit y no se debe asumir una base limpia.
2. Leer este documento, `docs/cuadra-pro-diseno-inicial.md` y `services/cuadra-solver/README.md`.
3. Resolver primero el P0. No desplegar la migración ni declarar segura la regeneración parcial hasta que la comparación de celdas conservadas esté en SQL y cubierta por una prueba de PostgreSQL.
4. Verificar que Docker/PostgreSQL local esté accesible. Si no, usar un entorno de test PostgreSQL autorizado y aislado; nunca ejecutar la fixture en la base alojada.
5. Repetir:

```powershell
cd services/cuadra-solver
python -m pip install -e ".[api,test]"
python -m pytest -q
cd ../..
node --check cuadra-pro/app.js
node tests/cuadra-pro-availability-contract.mjs
git diff --check
```

6. Ejecutar la fixture `tests/cuadra-pro-db/la-suite-baseline-relevante.sql`, todas las cinco migraciones en orden y `assertions.sql` en una base desechable; agregar escenarios de aceptación del P0.
7. Solicitar y revisar datos reales de horario, personal, contratos, convenio y cobertura antes de activar reglas laborales.

## 12. Estado de entrega

No hay un despliegue de CUADRA PRO activo ni un entorno QA confirmado. No se migró ni modificó producción. No hay un cuadrante publicable en esta fase. Hay cambios locales sin commit dentro del subproyecto y un entorno virtual ignorado bajo `services/cuadra-solver/.venv`; ese entorno no forma parte del código que se debe distribuir.

La primera siguiente tarea concreta es cerrar P0, validar la migración final en PostgreSQL y actualizar las pruebas. Después se puede conectar la API y la vista de empleado al host de La Suite y empezar el piloto con datos reales autorizados.

## 13. P0 cerrado el 02/01/2027 (PostgreSQL desechable)

### Qué se cambió

Solo la función `public.cp_aceptar_propuesta` de `supabase/migrations/20261230190000_cuadra_pro_propuestas_y_mi_cuadrante.sql`. Esa migración no se ha aplicado en ningún entorno (sección 12), por eso se corrige en el mismo archivo.

1. Antes de escribir nada, la aceptación vuelve a validar el `alcance` guardado: fechas dentro del periodo y en orden, `empleados` como lista de textos, `soloCeldasVacias` y `regeneracionCompleta` booleanos y coherentes. Si no, `cuadra_alcance_invalido`.
2. Un mismo `operationId` usado en otra propuesta se rechaza con `cuadra_operation_id_reutilizado` (antes acababa en un error genérico de índice o de revisión).
3. Tras escribir el borrador, y dentro de la misma transacción, compara celda a celda la versión base con la nueva usando los datos ya normalizados por el servidor: estado, plantilla, bloqueo, comentario y, por tramo, orden, inicio, fin, minutos efectivos, minutos de pausa, pausa remunerada, aporta cobertura, puesto y zona. Una celda vacía es la falta de fila. Reglas:
   - turno **bloqueado** en la base que cambie en algo (también desbloquearlo): `cuadra_propuesta_bloqueo_modificado`, sea cual sea el alcance;
   - celda **fuera del alcance** (fecha o persona), o ya ocupada cuando `soloCeldasVacias=true`, que cambie, aparezca o desaparezca: `cuadra_propuesta_fuera_de_alcance`;
   - **vacaciones, ausencia, baja o formación** que cambien: `cuadra_propuesta_ausencia_modificada` (el motor ya las trata como fijas);
   - una celda que pase a bloqueada: `cuadra_propuesta_bloqueo_modificado` (aceptar no crea bloqueos).

   Cualquier rechazo deshace la aceptación entera: no queda versión nueva y la propuesta sigue pendiente.

La comprobación no depende de las asignaciones que trae la propuesta: aunque alguien manipule `cp_propuestas`, lo que se compara es lo escrito en la base.

### Evidencia

- `bash tests/cuadra-pro-db/run-postgres.sh` crea un clúster desechable (socket propio, sin red), aplica preludio, fixture, las cinco migraciones y `assertions.sql`, y ejecuta 51 casos secuenciales y 13 simultáneos (dos conexiones reales con `dblink`).
  - PostgreSQL 17.12: 64/64 en verde.
  - PostgreSQL 16.15: 64/64 en verde.
  - Con la función anterior: 37 de los 51 casos secuenciales fallan (rojo comprobado antes del arreglo).
- `node tests/cuadra-pro-db/cuadra-pro-aceptacion-pglite-contract.mjs`: los 51 casos secuenciales en PGlite, dentro de la batería.
- `node tests/cuadra-pro-db/cuadra-pro-postgres-contract.mjs`: envuelve el guion y exige los 64 casos.
- `python -m pytest services/cuadra-solver/tests -q`: 34 pruebas superadas.
- `node --check cuadra-pro/app.js` y `node tests/cuadra-pro-availability-contract.mjs`: correctos.

Casos cubiertos: regeneración de un día que conserva el resto, incluidas las vacías; cada campo de una celda fuera del alcance (estado, plantilla, comentario, hora, pausa, pausa remunerada, cobertura, puesto, zona, bloqueo, tramo añadido, celda borrada, celda vacía rellenada, libre convertido en turno, persona fuera de la lista); bloqueos con alcance completo, de un día y de una persona, y con la propuesta privada manipulada; `soloCeldasVacias` (no cambia ni borra lo existente, rellena solo vacíos del alcance); ausencias; alcance manipulado; primer cuadrante sin base; caducidad; configuración, disponibilidad y cuadrante obsoletos; idempotencia; y, con dos conexiones, dos propuestas a la vez, la misma propuesta con dos operaciones, el mismo reintento a la vez y un guardado manual simultáneo.

### Qué sigue pendiente del P0

- Punto 6: crear el secreto del servicio en cada entorno (API y `private.cp_solver_config`), su rotación y el procedimiento de despliegue. No se ha creado ningún secreto real.
- La fixture no reconstruye toda La Suite. Antes de QA hace falta la comprobación previa de solo lectura del esquema real (P1.3).
- Las cinco migraciones llevan fecha de 30/12/2026, anterior a las últimas aplicadas en QA y producción. Se aplicarán como paquete aparte, con autorización, sin `db push`. La comprobación F7 las excluye con su justificación (`tests/cfg/f7-preflight-static-contract.mjs`).
- El `.docx` del traspaso es la versión del 01/01/2027; este `.md` es el vigente.

## 14. P1.1 y P1.2 en el código (02/01/2027)

Solo código y pruebas. No se ha tocado QA, producción ni Netlify, y no se ha desplegado la API.

### Cómo se entra

- **Turnos → Cuadrante de turnos.** El propietario y el Encargado ven la tarjeta «CUADRA PRO» con el aviso de que está en pruebas y de que lo que preparen es un borrador que no cambia el cuadrante actual. «Abrir CUADRA PRO» muestra la planificación del local elegido y «Volver al cuadrante de turnos» regresa. No aparece en el equipo compartido (modo empleado), con otros cargos ni sin local elegido.
- **Registro horario → «Ver mi cuadrante».** Solo con cuenta propia y ficha unida (`vistaFichaje.modo = "propio"` y `origen = "cuenta"`) y con el servicio publicado. No aparece en el equipo compartido, en la lista del propietario ni sin ficha, porque allí la sesión no es la del trabajador.

### Por qué un marco `srcdoc`

La web publica `frame-ancestors 'none'` y `script-src 'self'`, así que abrir `cuadra-pro/index.html` en un marco por dirección queda bloqueado (comprobado en Chromium). El marco se genera con `srcdoc`: hereda el origen y la política del padre y solo carga `/cuadra-pro/app.js` y sus hojas de estilo. No hace falta relajar la política por ruta, algo que en Netlify se combina de forma poco clara. `app.js` lee empresa, local, vista y dirección del servicio de los `data-*` del marco, y solo si lleva la marca `data-cuadra-pro="1"`. Fuera de ese marco (banco de pruebas) sigue leyendo la dirección de la página.

### Cómo se enciende por entorno

Variables de Netlify, por contexto; las pone el propietario:

- `CUADRA_PRO_ACTIVO`: `1`/`true` enciende; vacío, `0` o `false` apaga. Cualquier otro valor para la build.
- `CUADRA_PRO_API_URL`: opcional. Solo `https://`, con nombre de dominio, sin usuario, parámetros, comodines, `localhost` ni IP. Si no es válida, la build se detiene (`CUADRA_PRO_API_URL_INVALIDA`).

La build escribe `cuadra-pro/config.json` (`{activo, apiUrl}`) y añade el origen del servicio a `connect-src`. Sin variables queda apagado. La carpeta `services/` (motor en Python) deja de publicarse en la web. La dirección del servicio es pública por naturaleza; el secreto `CUADRA_SOLVER_SHARED_SECRET` nunca pasa por la web.

### Evidencia

- `tests/cuadra-pro/p1-publicacion-config-contract.mjs`: 13 casos (valores válidos e inválidos, CSP, exclusión de `services/`). Rojo comprobado antes del cambio.
- `tests/cuadra-pro/p1-entrada-suite-runtime.mjs`: 51 casos con React y jsdom (fuente y espejo idénticos, quién ve cada entrada, marco sin `src`, datos del marco, volver, `app.js` dentro y fuera del marco, aviso en español sin conexión). Rojo comprobado antes del cambio.
- Build real con `CUADRA_PRO_ACTIVO=1` y un servicio de ejemplo, servida con su `Content-Security-Policy`, en Chromium a 1440 y 390 px: la planificación pide `cp_leer_config_local` y `cp_leer_equipo_planificacion` con la empresa y el local del marco, sin errores de política; «Mi cuadrante» llama a `/v1/mi-cuadrante` del servicio y, sin conexión, muestra «No se ha podido conectar con el servicio de cuadrantes…».
- Batería completa en paralelo y validador del manifiesto (661 entradas).

### Qué queda de P1

- **API**: desplegarla, definir `CUADRA_ALLOWED_ORIGINS` con los orígenes reales de La Suite y crear el secreto en la API y en `private.cp_solver_config`. Sin eso, «Mi cuadrante» no aparece y la propuesta del motor no funciona; la configuración y el borrador sí, porque van por la base.
- **P1.3**: comprobación previa de solo lectura del esquema real antes de aplicar las cinco migraciones. Se pedirá permiso antes de ejecutarla.
- **P1.4 y P1.5**: necesitan datos reales autorizados por el propietario.
- ~~A 390 px la pantalla de configuración de CUADRA PRO se sale por la derecha (666 px de ancho).~~ Resuelto en la fase 2 (§15).

## 15. Fase 2: validador completo en el código (02/01/2027)

Solo código y pruebas. No se ha tocado QA, producción ni Netlify. La migración nueva no está aplicada en ningún entorno. No se ha activado ninguna regla legal ni de convenio. El diseño y las decisiones están en `docs/cuadra-pro-fase2-validador.md`.

### Qué hace ahora

- **Un solo validador en el servidor**, `private.cp_validar_version`. Lo usan `cp_guardar_borrador` (al guardar) y `cp_validar_cuadrante` (botón «Comprobar de nuevo»). Cada aviso trae gravedad: **rojo** impide publicar, **naranja** pide revisar y **azul** informa.
- **Disponibilidad con precedencia.** Una regla de fecha concreta sustituye ese día a las semanales del mismo tipo. Las ventanas positivas obligatorias limitan el turno. Las preferencias solo avisan en azul.
- **Jornada del contrato** por semanas completas de lunes a domingo, con el contrato vigente. Si falta contrato o cambia a mitad de semana, lo dice y no inventa el objetivo.
- **Puestos que puede cubrir cada persona** (tabla `cp_cualificaciones_empleado` con historial y revisión). Un turno en un puesto que la persona no tiene es rojo. Si la persona o el local no tienen puestos indicados, se avisa en azul y queda pendiente.
- **El motor** (`services/cuadra-solver`) aplica la misma disponibilidad y los mismos puestos: no propone jornadas que el validador rechazaría.
- **La pantalla** agrupa los avisos en «Impiden publicar», «Revisar» e «Información», enseña la tabla de horas del servidor y la hora de la última comprobación, y tiene «Comprobar de nuevo» (no se puede pulsar con cambios sin guardar). La ficha del equipo tiene «Puestos». El mensaje al guardar cuenta solo lo que impide publicar y nombra lo pendiente. El editor de disponibilidad explica la precedencia. Ya no compara por su cuenta las horas con el contrato.
- Arreglado de paso: a 390 px ningún paso de la configuración se sale ya de ancho (la rejilla del móvil usaba `1fr` y el panel crecía con las tablas).

### Lo que sigue sin comprobarse

`validoParaPublicar` seguirá en falso mientras queden pendientes: **descansos** (fase 4), **reglas de convenio** (sin activar hasta confirmar convenio, categoría del centro, plantilla, contratos y vigencia) y, si faltan datos, la cobertura o los puestos. Las **ausencias y vacaciones** son la fase 3.

### Evidencia

- `tests/cuadra-pro-db/validador-fase2.sql`: 56 casos (37 de 2A y 19 de 2B) en PostgreSQL 17 desechable (`run-postgres.sh`, 120 casos en total con el P0) y en PGlite (`cuadra-pro-validador-pglite-contract.mjs`). Rojo comprobado antes de cada parte.
- `services/cuadra-solver/tests/test_fase2_disponibilidad_cualificacion.py`: 8 pruebas; el motor pasa 42.
- `tests/cuadra-pro/p2-validacion-pantalla-runtime.mjs`: la pantalla en jsdom con un cliente falso y datos inventados. Rojo comprobado antes del cambio.
- Chromium con el banco de pruebas (`tests/cuadra-pro-harness.html`) a 1440, 820 y 390 px: guardar puestos, semana con cambios sin guardar, guardar, «Comprobar de nuevo», sin errores en la consola y sin desbordes.
- `CUADRA_PRO_VERSION_P1` pasa a `p2d-20270102` (fuente y espejo) para que el navegador no use el `app.js` anterior.

### Para aplicarla

La migración `20261230200000_cuadra_pro_validador.sql` va después de las cinco del paquete CUADRA PRO y depende de ellas. Se aplicará con el resto del paquete, tras la comprobación previa P1.3 y con permiso del propietario.

## 16. Fase 3: ausencias y vacaciones en el código (02/01/2027)

Solo código y pruebas. No se ha tocado QA, producción ni Netlify. La migración nueva no está aplicada en ningún entorno. El diseño y las decisiones están en `docs/cuadra-pro-fase3-ausencias.md`.

### Qué hace ahora

- **Personal sigue siendo la fuente.** CUADRA PRO lee las ausencias de `empleados.datos->ausencias` y no crea un registro propio. El tipo (vacaciones, baja, otro) solo lo ve quien puede ver el personal del local de origen; a los demás les sale «Ausencia».
- **El validador** marca en rojo un turno o una formación en un día con ausencia registrada. Avisa en naranja si la celda no coincide con Personal, si marca una ausencia que Personal no tiene, si hay una solicitud sin responder o si las ausencias no se pueden leer. Las semanas con ausencia no se comparan con el contrato: su cómputo queda pendiente para la fase 4.
- **Solicitudes de ausencia.** La persona pide vacaciones u otra ausencia desde «Mi cuadrante» y puede retirarla mientras esté pendiente. Quien gestiona el personal de su local la aprueba o la rechaza con motivo. Aprobar registra la ausencia con `pm13_registrar_ausencia`, con los permisos, los solapes y la auditoría de Personal, y no cambia ningún borrador.
- **El motor** no propone trabajo en un día con ausencia registrada y dice «ausencias no recibidas» o «ausencias de Personal» si le faltan o no se pueden leer.
- **La pantalla** marca los días con ausencia y con solicitud pendiente, tiene «Pasar las ausencias de Personal al borrador», el panel «Solicitudes de ausencia» (con coincidencias, turnos afectados, Aprobar, Rechazar y «Buscar sustituto para esos días» si el motor está conectado) y, en «Mi cuadrante», el formulario, «Mis solicitudes» y las ausencias registradas.

### Lo que sigue sin comprobarse

`validoParaPublicar` sigue en falso mientras queden pendientes: **descansos y cómputo de las ausencias** (fase 4, solo con datos confirmados de convenio, categoría del centro, plantilla, contratos y vigencia) y **reglas de convenio**. Las bajas médicas no se piden desde CUADRA PRO: se registran en Personal por el cauce habitual.

### Evidencia

- `tests/cuadra-pro-db/ausencias-fase3.sql`: 61 casos en PostgreSQL 17 desechable (`run-postgres.sh`, 181 casos en total con el P0 y la fase 2) y en PGlite (`cuadra-pro-ausencias-pglite-contract.mjs`). Rojo comprobado antes de cada parte y tres roturas a propósito detectadas (tipo siempre visible, cómputo sin pendiente y aprobar sin registrar en Personal).
- `services/cuadra-solver/tests/test_fase3_ausencias.py`: 6 pruebas; el motor pasa 48.
- `tests/cuadra-pro/p3-ausencias-pantalla-runtime.mjs`: la pantalla en jsdom con un cliente falso y datos inventados (52 comprobaciones en rojo antes del cambio).
- Chromium con el banco de pruebas (`tests/cuadra-pro-harness.html`, y `?vista=mi-cuadrante` para «Mi cuadrante») a 1440, 820 y 390 px: pasar las ausencias, rechazar sin motivo, aprobar y pedir una ausencia, sin errores en la consola y sin desbordes.
- `CUADRA_PRO_VERSION_P1` pasa a `p3d-20270102` (fuente y espejo).

### Para aplicarla

La migración `20261230210000_cuadra_pro_ausencias.sql` va después de la del validador (`20261230200000`). Exige que existan `pm13_registrar_ausencia` (si no, `cuadra_fase3_requiere_ausencias_personal`) y el validador de la fase 2 (si no, `cuadra_fase3_requiere_validador_fase2`). La comprobación previa P1.3 tendrá que confirmarlo en el entorno real. Se aplicará con el resto del paquete y con permiso del propietario.

## 17. Fase 4: descansos y cómputo con datos confirmados en el código (02/01/2027)

Solo código y pruebas. No se ha tocado QA, producción ni Netlify. La migración nueva no está aplicada en ningún entorno. El diseño y las decisiones están en `docs/cuadra-pro-fase4-descansos.md`.

### Qué hace ahora

- **Nada legal se activa solo.** Una regla legal o de convenio solo cuenta en los días en que el Propietario ha confirmado el marco laboral del local (convenio, categoría del centro, plantilla, contratos y demás condiciones revisados, vigencia y fuente) y la propia regla, con valores, fuente y artículo. Las reglas internas del local no necesitan el marco, pero sí estar confirmadas. Solo el Propietario confirma; el Encargado solo consulta. Todo queda con historial y revisión.
- **El validador** aplica las reglas confirmadas: descanso entre jornadas, jornada diaria máxima, pausa en jornada continuada y descanso semanal (en la hora del local, con los cuadrantes publicados de al lado). Da el aviso rojo con sus cifras. Si un periodo semanal no cabe entero o hay ausencias, lo dice en azul («no se comprueba»). Con la regla de cómputo de ausencias confirmada, las semanas con vacaciones, bajas o ausencias se comparan con el contrato contando esos días.
- **El motor** recibe las mismas reglas (`cp_leer_reglas_aplicables`) y no propone turnos que las incumplan. No vuelve imposibles los turnos bloqueados: si ya incumplen, el validador lo avisa.
- **La pantalla** tiene la pestaña «Reglas laborales»: el marco laboral, una tarjeta por regla, «Usar la referencia del Estatuto» (rellena sin confirmar), solo consulta para quien no es Propietario y la lista de lo que CUADRA PRO no comprueba. En el cuadrante, los avisos nuevos llevan sus cifras, la tabla de horas dice cuánto cuentan las ausencias y lo pendiente lleva a «Reglas laborales».

### Lo que sigue sin comprobarse

`validoParaPublicar` solo será verdadero cuando no quede nada pendiente: el marco y las cinco reglas confirmados (o marcados como «No aplica» con motivo) para todas las fechas del cuadrante. CUADRA PRO **no comprueba** festivos y su compensación, jornada anual del convenio, nocturnidad, horas extraordinarias, menores de edad ni permisos retribuidos; la pantalla lo dice. Los valores del Estatuto del catálogo son una referencia: el convenio del local puede cambiarlos y hay que revisarlo con la asesoría laboral antes de confirmar.

### Evidencia

- `tests/cuadra-pro-db/descansos-fase4.sql`: 67 casos en PostgreSQL 17 desechable (`run-postgres.sh`) y en PGlite (`cuadra-pro-descansos-pglite-contract.mjs`). Rojo comprobado antes de cada parte y roturas a propósito detectadas (cómputo sin tope, descanso entre jornadas sin los cuadrantes publicados, pausa sin contar huecos y periodo semanal sin aviso).
- `services/cuadra-solver/tests/test_fase4_descansos.py`: 12 pruebas; el motor pasa 60. Siete roturas a propósito detectadas.
- `tests/cuadra-pro/p4-reglas-pantalla-runtime.mjs`: la pantalla en jsdom con un cliente falso y datos inventados (36 comprobaciones, en rojo antes del cambio). Cuatro roturas a propósito detectadas (la referencia confirma sola, el Encargado puede guardar, editar sin id y confirmar el marco sin las casillas).
- Chromium con el banco de pruebas (`tests/cuadra-pro-harness.html`, y `?solo-consulta=1` para ver la pestaña sin permiso) a 1440, 820 y 390 px: confirmar un marco, confirmar una regla con la referencia y el error de versión solapada, sin errores en la consola y sin desbordes.
- `CUADRA_PRO_VERSION_P1` pasa a `p4d-20270102` (fuente y espejo).

### Para aplicarla

La migración `20261230220000_cuadra_pro_descansos.sql` va después de la de ausencias (`20261230210000`). Exige la fase 3 (si no, `cuadra_fase4_requiere_fase3_ausencias`) y la tabla `cp_reglas_versiones` del núcleo vacía (si no, `cuadra_fase4_requiere_reglas_versiones` o `cuadra_fase4_reglas_versiones_con_datos`). La comprobación previa P1.3 tendrá que confirmarlo en el entorno real. Se aplicará con el resto del paquete y con permiso del propietario. Después, el Propietario tendrá que confirmar el marco y las reglas de cada local con sus datos reales: CUADRA PRO no los inventa.

## 18. Fase 5: publicación transaccional en el código (02/01/2027)

Solo código y pruebas. No se ha tocado QA, producción ni Netlify. La migración nueva no está aplicada en ningún entorno. El diseño y las decisiones están en `docs/cuadra-pro-fase5-publicacion.md`.

### Qué hace ahora

- **Publicar es una sola operación en el servidor** (`cp_publicar_cuadrante`). El Encargado del local o el Propietario publica la versión que tiene en pantalla. El servidor vuelve a comprobarla con los datos de ese momento; si hay algo rojo o pendiente, no publica y devuelve la comprobación. Si publica, en la misma transacción deja la versión publicada, archiva la anterior, guarda la auditoría y crea los avisos. Con la misma operación devuelve el mismo resultado (doble clic o red cortada); dos personas a la vez no pueden publicar dos veces.
- **Después de publicar** se puede seguir preparando un borrador nuevo. El equipo sigue viendo la versión publicada hasta que se publica otra.
- **Avisos al equipo**: «Se ha publicado tu cuadrante» la primera vez y «Ha cambiado tu cuadrante» solo para quien tiene cambios en una publicación nueva. Cada persona ve y marca solo los suyos.
- **La pantalla** tiene el botón «Publicar cuadrante» con confirmación, la insignia «Publicada» o «Borrador», la fecha de publicación y la sección de avisos en «Mi cuadrante».

### Evidencia

- `tests/cuadra-pro-db/publicacion-fase5.sql`: 32 casos en PostgreSQL 17 desechable y en PGlite (`cuadra-pro-publicacion-pglite-contract.mjs`). `tests/cuadra-pro-db/publicacion-concurrente.sql`: 7 casos con dos conexiones reales. `run-postgres.sh` pasa 287 casos en total. Rojo comprobado primero y seis roturas a propósito detectadas.
- `services/cuadra-solver/tests/test_api.py`: los avisos pasan por la API sin cambios; el motor pasa 61 pruebas.
- `tests/cuadra-pro/p5-publicacion-pantalla-runtime.mjs`: la pantalla en jsdom (en rojo antes del cambio).
- Chromium a 1440, 820 y 390 px: publicar con el teclado y marcar avisos, sin errores ni desbordes. axe solo encuentra dos fallos de contraste que ya existían (letra de 9 px en las celdas y nota del pie), apuntados para la fase 9.
- `CUADRA_PRO_VERSION_P1` pasa a `p5c-20270102` (fuente y espejo).

### Para aplicarla

La migración `20261230230000_cuadra_pro_publicacion.sql` va después de la de descansos (`20261230220000`). Se aplicará con el resto del paquete y con permiso del propietario, después de la comprobación previa P1.3. Publicar en un local real seguirá bloqueado mientras el Propietario no confirme el marco laboral y las reglas con sus datos reales.

## 19. Fase 6: control de horas, cobertura y alertas en el código (02/01/2027)

Solo código y pruebas. No se ha tocado QA, producción ni Netlify. La migración nueva no está aplicada en ningún entorno. El diseño y las decisiones están en `docs/cuadra-pro-fase6-horas-cobertura.md`.

### Qué hace ahora

- **Horas reales frente a lo publicado** (`cp_leer_control_horas`). Lee los fichajes no anulados de La Suite del local, los empareja en la hora del local y los compara con la versión publicada de cada día. Por día: planificado, fichado, diferencia e incidencias (sin fichaje, entrada sin salida, fichaje sin turno o en ausencia, entrada o salida fuera de la tolerancia). Por semana: totales y el contrato al lado. El saldo es informativo: CUADRA PRO no calcula bolsas de horas ni cómo se compensan.
- **Tolerancia de fichaje por local** (`cp_guardar_tolerancia_fichaje`), de 0 a 120 minutos. La fija quien puede cambiar Personal; es una norma interna, no legal.
- **Necesidades por día especial y por temporada**, con etiqueta. Para cada día vale solo lo más concreto: día especial, luego temporada y luego lo general. El validador y el motor usan la misma regla.
- **Alternativas** (`cp_alternativas_turno`). Para una franja con falta, o para sustituir a alguien, el servidor prueba a cada persona del local con el validador de siempre y deshace cada prueba. Devuelve quién puede cubrirla, por qué no puede el resto, cuánto cubre y cómo queda su semana. Elegir una solo la copia al borrador: al guardar se vuelve a comprobar todo y ninguna alerta roja se acepta.
- **La pantalla** tiene la pestaña «Control de horas» (semana a semana, alertas, filtro y tolerancia), el mapa de cobertura por hora y día con texto y filtro por puesto, los tipos de necesidad en la configuración, «Ver alternativas» en las franjas con falta y «Buscar sustituto» en cada tramo del editor.

### Evidencia

- `tests/cuadra-pro-db/control-horas-fase6.sql`: 57 casos (R, N y S) en PostgreSQL 17 desechable y en PGlite (`cuadra-pro-control-horas-pglite-contract.mjs`). El paquete entero pasa 344 casos en PostgreSQL. Rojo primero y roturas a propósito detectadas (comparar con el borrador, contar anulados, ignorar la tolerancia, avisar en días futuros, quitar la precedencia, no mirar las fechas de temporada, no deshacer la simulación y no quitar a la persona sustituida).
- `services/cuadra-solver/tests/test_fase6_necesidades.py`: 11 pruebas; el motor pasa 72.
- `tests/cuadra-pro/p6-horas-cobertura-pantalla-runtime.mjs`: la pantalla en jsdom con datos inventados (68 comprobaciones). Dos roturas a propósito detectadas.
- Chromium a 1440, 820 y 390 px: sin desbordes, foco dentro de la ventana de alternativas, letra mínima de 12 px y sin fallos graves de axe en lo nuevo. Siguen los dos fallos de contraste que ya existían (letra pequeña de las celdas y nota del pie), apuntados para la fase 9.
- Batería completa: 633 de 633.
- `CUADRA_PRO_VERSION_P1` pasa a `p6d-20270102` (fuente y espejo).

### Para aplicarla

La migración `20261230240000_cuadra_pro_control_horas.sql` va después de la de publicación (`20261230230000`). Se niega a aplicarse sin la fase 5 (`cuadra_fase6_requiere_fase5_publicacion`) o sin la tabla de fichajes de La Suite (`cuadra_fase6_requiere_fichajes`). También cambia en su sitio el validador (`20261230200000`), que sigue sin aplicar. Se aplicará con el resto del paquete y con permiso del propietario, después de la comprobación previa P1.3. Con datos reales habrá que revisar que los fichajes de cada local estén bien asociados a su ficha.
