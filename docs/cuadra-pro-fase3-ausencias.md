# CUADRA PRO · Fase 3: ausencias y vacaciones

Estado: terminada en código y pruebas (3A a 3E, 02/01/2027). Sin aplicar en QA ni en producción.

## Punto de partida

- **Personal ya registra las ausencias.** Están en `empleados.datos->ausencias` y se registran con `pm13_registrar_ausencia` y se anulan con `pm13_anular_ausencia`. Hay tres tipos: «Vacaciones», «Baja médica» y «Otro». Cada ausencia tiene fechas, estado (`ACTIVA` o `ANULADA`) y auditoría. Los permisos los decide `pm13_p05_accion_autorizada` (acciones `PM13_AUSENCIA_REGISTRAR` y `PM13_AUSENCIA_ANULAR`).
- **CUADRA PRO no lo leía.** El borrador admite celdas de vacaciones, ausencia, baja y formación, pero nadie comprobaba que coincidieran con Personal. El motor solo respetaba esas celdas como fijas. Nada impedía poner un turno a alguien que estaba de vacaciones.

**Decisión: no se crea un segundo registro de ausencias.** Personal sigue siendo la fuente. CUADRA PRO la lee y, cuando se aprueba una solicitud, registra la ausencia con la misma función de Personal, con sus mismos permisos y su misma auditoría.

## Reglas

Equivalencias entre Personal y la celda del cuadrante:

| Personal | Celda |
|---|---|
| Vacaciones | vacaciones |
| Baja médica | baja |
| Otro (o un tipo desconocido) | ausencia |

La formación no es una ausencia de Personal: es una actividad planificada y no se compara con Personal. Pero no puede coincidir con una ausencia registrada.

Avisos nuevos del validador:

- **Rojo `turno_en_ausencia`**: hay un turno o una formación en un día con ausencia registrada. Uno por persona y día.
- **Naranja `ausencia_sin_registrar`**: la celda marca vacaciones, ausencia o baja y Personal no tiene nada registrado. Uno por persona, con el primer y el último día.
- **Naranja `ausencia_tipo_distinto`**: la celda y Personal no dicen lo mismo, por ejemplo «vacaciones» frente a «baja». Solo lo ve quien puede ver el personal del local de origen de esa persona.
- **Naranja `solicitud_pendiente`**: una solicitud sin responder coincide con un turno. Una por solicitud.
- **Azul `ausencia_registrada`**: Personal tiene una ausencia en el periodo y el día está vacío o libre. Una por ausencia, con sus fechas dentro del periodo.
- **Naranja `ausencias_personal_ilegibles`**: los datos de ausencias de esa persona en Personal no se pueden leer. Queda pendiente «ausencias de Personal».
- **Cómputo**: una semana con ausencia registrada no se compara con el contrato. Se avisa con `computo_ausencias_pendiente`, igual que con las celdas de ausencia. Cuánto cuenta un día de vacaciones depende del convenio, y eso es la fase 4.

**Privacidad.** Una baja médica es un dato de salud. El tipo solo se enseña a quien puede ver el personal del local de origen de esa persona (`pm11_puede_ver_personal`). A los demás les sale «Ausencia», sin tipo. Los compañeros no ven el tipo ni la nota de las solicitudes de otros.

La validación que se guarda con cada versión (`cp_versiones.validacion`) se calcula con los permisos de quien guarda. Si esa persona no puede ver el tipo, el aviso dice que la celda no coincide con Personal, pero no cuál es el tipo registrado. Quien sí puede verlo lo ve al pulsar «Comprobar de nuevo».

## Solicitudes

La persona pide la ausencia desde «Mi cuadrante»: vacaciones o «otro motivo», fechas y una nota opcional. Quien gestiona el personal de su local la aprueba o la rechaza en CUADRA PRO.

- Tabla `cp_solicitudes_ausencia`, más `cp_solicitud_ausencia_eventos` con cada paso. Las dos tienen RLS y no se pueden leer directamente.
- `cp_solicitar_ausencia`: la persona se identifica por su sesión (`perfiles.empleado_id`), como en «Mi cuadrante». Se permiten hasta 61 días seguidos, sin fechas pasadas y con nota de hasta 300 caracteres. No se puede solapar con otra solicitud pendiente o aprobada ni con una ausencia ya registrada. Si se repite la misma operación, se devuelve la misma solicitud.
- `cp_retirar_solicitud_ausencia`: solo la propia persona y solo mientras esté pendiente, con la revisión leída.
- `cp_leer_mis_solicitudes_ausencia`: las solicitudes de la persona y sus ausencias registradas.
- `cp_leer_solicitudes_ausencia`: para quien planifica el local. Da las solicitudes del equipo con:
  - **coincidencias**: otras personas del equipo con ausencia o solicitud en esas fechas, sin el tipo;
  - **turnos afectados**: turnos de la persona en el borrador actual de este local;
  - **puedeResolver**.
- `cp_resolver_solicitud_ausencia`: aprobar o rechazar con la revisión leída. Rechazar exige un motivo.
  - Al aprobar se llama a `pm13_registrar_ausencia` con la identidad `cp-solicitud:<id>`. Así Personal aplica sus permisos, su comprobación de solapes y su auditoría, y repetir la llamada no crea otra ausencia.
  - Si Personal la rechaza, la solicitud sigue pendiente.
- Aprobar no cambia ningún borrador. El validador marcará en rojo los turnos que queden dentro de la ausencia, y la pantalla ofrece buscar un sustituto con el motor para esos días.

## Motor

`cp_leer_equipo_planificacion` devuelve por persona `ausencias` (las registradas que tocan el periodo) y `solicitudesAusencia` (las pendientes y aprobadas). El constructor de candidatas no propone trabajo en un día con ausencia registrada (`ineligibleReason: "ausencia_registrada"`). Las solicitudes pendientes no bloquean: solo avisan.

## Pantalla

- **Semana**: cada celda de un día con ausencia registrada lo dice debajo («Vacaciones en Personal», «Baja en Personal» o «Ausencia en Personal»; sin permiso para ver el tipo, siempre «Ausencia»). Los días con una solicitud pendiente dicen «Solicitud pendiente». Si hay personas con las ausencias ilegibles, un aviso las nombra.
- **«Pasar las ausencias de Personal al borrador»**: solo aparece si la semana tiene días con ausencia. Rellena los días vacíos o libres con el tipo de la celda. No toca los días con turno, formación o bloqueados, y dice cuántos ha dejado. No guarda: hay que pulsar «Guardar borrador», como con cualquier cambio.
- **Solicitudes de ausencia**: todas las pendientes del equipo y las respondidas que tocan la semana. Cada una muestra persona, tipo, fechas, días, nota, coincidencias y turnos afectados. «Aprobar» y «Rechazar» (en una ventana con motivo obligatorio) solo salen a quien puede resolverla; a los demás se les explica quién la resuelve. Aprobar no vuelve a leer ni cambia el borrador: solo relee el equipo y las solicitudes. Si otra persona la cambió antes, lo dice y vuelve a leer.
- **«Buscar sustituto para esos días»**: solo en las aprobadas con turnos en la semana y solo si el motor está conectado. Pide una propuesta que regenera esos días (`regenerar_desde` y `regenerar_hasta`). La propuesta se revisa y se acepta como cualquier otra.
- **Mi cuadrante**: formulario para pedir (Vacaciones u Otro, desde, hasta y nota), con el aviso «No escribas datos de salud». Comprueba antes de enviar que hay fechas, que el fin no va antes del inicio, que no son días pasados y que no pasan de 61 días. Si se corta la conexión, al reintentar se usa la misma operación y no se duplica. Debajo, «Mis solicitudes» con su estado, el motivo si se rechazó y «Retirar» en las pendientes, y las ausencias registradas a partir de hoy.

## Entregas

| Entrega | Contenido | Pruebas | Estado |
|---|---|---|---|
| 3A | Lectura de las ausencias de Personal y avisos del validador | PostgreSQL desechable y PGlite, primero en rojo | Hecha |
| 3B | Solicitudes: pedir, retirar, leer, aprobar y rechazar | PostgreSQL y PGlite | Hecha |
| 3C | Motor con las ausencias registradas | pytest | Hecha |
| 3D | Pantalla de planificación y «Mi cuadrante» | jsdom y Chromium | Hecha |
| 3E | F7, manifiesto, documentación, batería y subida | batería completa | Hecha |

Todo va en la migración `20261230210000_cuadra_pro_ausencias.sql`, dentro del paquete CUADRA PRO sin aplicar. Esa migración exige que exista `pm13_registrar_ausencia`. La comprobación previa P1.3 tendrá que confirmarlo en el entorno real.
