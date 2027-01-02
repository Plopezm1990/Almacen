# CUADRA PRO · Fase 2: validador completo

Fecha: 02/01/2027. Solo código y pruebas locales (PostgreSQL desechable, PGlite y Python). Nada se aplica en QA ni en producción.

## Las 10 fases

1. Integración y acceso desde La Suite (hecha en código, traspaso §14).
2. **Validador completo** (este documento).
3. Ausencias y vacaciones.
4. Descansos y cómputo (reglas legales y de convenio, solo con datos confirmados).
5. Publicación transaccional.
6. Control de horas, cobertura y alertas.
7. Historial y exportaciones.
8. Permisos.
9. Móvil y app instalable.
10. Pruebas funcionales.

## Qué había antes

`cp_guardar_borrador` ya comprobaba, al guardar: solapes de tramos, turnos publicados en otro local, cobertura mínima y máxima por franja, pausas sin posición, cambios de hora y la no disponibilidad obligatoria. Marcaba como pendientes la disponibilidad completa, la jornada del contrato, la cualificación por puesto y los descansos. La pantalla comparaba por su cuenta las horas con el contrato y el motor solo respetaba la no disponibilidad obligatoria.

## Reglas de la fase 2

Gravedad de cada aviso:

- **Rojo**: impide publicar (fase 5).
- **Naranja**: hay que revisarlo antes de publicar.
- **Azul**: información o dato que falta; no impide nada por sí solo.

### 1. Un único validador en el servidor

- `private.cp_validar_version(version)` calcula todo a partir de lo guardado y de los datos actuales (configuración, contratos, disponibilidad, puestos). Solo lee.
- `cp_guardar_borrador` lo usa al guardar y guarda el resultado en la versión.
- `cp_validar_cuadrante(empresa, local, inicio, fin)` lo vuelve a ejecutar sobre la versión actual sin crear otra ni escribir nada. La pantalla lo usa en «Comprobar de nuevo» cuando cambian la disponibilidad o los contratos.
- Los solapes y los turnos publicados en otro local pasan a ser rojos; antes no llevaban gravedad.

### 2. Disponibilidad con precedencia

Para cada persona y día (hora local del local):

1. Solo cuentan las reglas vigentes ese día.
2. **Una regla de fecha concreta sustituye a las reglas semanales del mismo tipo** (obligatoria o preferencia) ese día. Así «este lunes sí puede» anula «los lunes no puede».
3. Obligatoria «no disponible»: el turno no puede tocar ese intervalo → rojo `disponibilidad_obligatoria`.
4. Obligatoria «disponible» con horas: si el día tiene ventanas positivas, la jornada de ese día debe caber entera en ellas → rojo `fuera_de_disponibilidad`. Una regla positiva de día completo no limita horas.
5. Si en el mismo día hay ventana positiva y prohibición, manda la prohibición.
6. Preferencias: lo mismo, pero en azul (`preferencia_no_disponible`, `fuera_de_preferencia`).
7. Días con cambio de hora: no se certifican; aviso naranja como hasta ahora.

### 3. Jornada del contrato, por semana

- Semanas de lunes a domingo completas dentro del periodo. El equipo es el mismo que muestra la pantalla (activos y adscritos al local).
- Horas planificadas = minutos efectivos de los turnos asignados de esa semana.
- Sin contrato en CUADRA PRO → azul `contrato_sin_definir`, sin comparar.
- El contrato cambia dentro de la semana → azul `contrato_cambia_en_semana`, sin comparar.
- La semana tiene vacaciones, ausencia, baja o formación → azul `computo_ausencias_pendiente`, sin comparar (fases 3 y 4).
- Supera el objetivo semanal → naranja `jornada_contrato_superada`.
- Queda por debajo → azul `jornada_contrato_por_debajo`.
- El resultado incluye una tabla `horas` por persona y semana.
- No se aplica ningún límite legal ni de convenio; eso es la fase 4 y necesita el convenio confirmado.

### 4. Cualificación por puesto

- Nueva tabla `cp_cualificaciones_empleado` (una fila por empresa, local y persona, con la lista de puestos) y su historial `cp_cualificacion_historial`. Los puestos son los del local (`configuracion.puestos`).
- `cp_guardar_cualificaciones_empleado` con revisión esperada y el mismo permiso que el personal del local. `cp_leer_equipo_planificacion` devuelve los puestos de cada persona.
- En cada tramo, el puesto es el del tramo o, si no tiene, el de la ficha de la persona:
  - puesto que el local no tiene configurado → naranja `puesto_no_configurado`;
  - la persona tiene puestos configurados y ese no está → rojo `sin_cualificacion`;
  - la persona no tiene puestos configurados → azul `cualificacion_sin_configurar` y la cualificación sigue pendiente.
  - si el local no tiene lista de puestos → un solo azul `puestos_local_sin_configurar`, no se comprueba nada por tramo y la cualificación sigue pendiente.
- Una lista vacía deja a la persona «sin configurar». Los puestos se comparan sin espacios al principio ni al final y no se admiten repetidos.

### 5. Pendientes y «válido para publicar»

- Dejan de estar pendientes la disponibilidad y la jornada del contrato, porque ya se comprueban.
- Siguen pendientes los descansos, las reglas de convenio y, si falta, la cobertura o la cualificación.
- `validoParaPublicar` solo es verdadero sin rojos y sin pendientes. Mientras no esté la fase 4, seguirá siendo falso; es lo honesto.

### 6. El motor hace lo mismo

- Aplica la misma precedencia: ventanas positivas obligatorias (no propone fuera) y cualificación (no propone a alguien en un puesto que no tiene, si tiene puestos configurados).
- Las preferencias siguen sin usarse como restricción.
- Las jornadas que no se pueden proponer quedan en la instantánea con `eligible: false` y el motivo (`fuera_de_disponibilidad` o `sin_cualificacion`); el modelo las descarta. «cualificación» solo queda pendiente si alguien del equipo no tiene puestos indicados, y «disponibilidad positiva» deja de estar pendiente.

### 7. Pantalla

- Avisos del servidor agrupados: «Impiden publicar», «Revisar» e «Información».
- Botón «Comprobar de nuevo», con la hora de la última comprobación.
- Tabla de horas de la semana por persona: planificadas, contrato, diferencia y estado.
- En la ficha de cada persona, «Puestos que puede cubrir».
- La pantalla deja de calcular por su cuenta la comparación con el contrato (la hace el servidor). Mantiene el aviso inmediato de solapes mientras se edita.

## Entregas

| Entrega | Contenido | Pruebas | Estado (02/01/2027) |
|---|---|---|---|
| 2A | Validador único, precedencia de disponibilidad, jornada del contrato, gravedades, `cp_validar_cuadrante` | PostgreSQL desechable y PGlite, primero en rojo | Hecha: 37 casos |
| 2B | Cualificaciones: tabla, guardar, leer y validar | PostgreSQL y PGlite | Hecha: 19 casos |
| 2C | Motor con la misma disponibilidad y cualificación | pytest | Hecha: 8 pruebas (42 en total) |
| 2D | Pantalla: avisos, «Comprobar de nuevo», horas y puestos | jsdom y Chromium | Hecha |
| 2E | Comprobación F7, manifiesto, documentación, batería y subida | batería completa | Hecha |

Todo va en una migración nueva, `20261230200000_cuadra_pro_validador.sql`, dentro del paquete CUADRA PRO todavía sin aplicar.

La pantalla guarda los puestos con `cp_guardar_cualificaciones_empleado` y la revisión leída. Si otra persona los cambió, vuelve a leer el equipo y lo dice. Si el local no tiene puestos, la ficha lo explica y no ofrece guardar. Con cambios sin guardar, «Comprobar de nuevo» no se puede pulsar, porque el servidor comprueba la última versión guardada.
