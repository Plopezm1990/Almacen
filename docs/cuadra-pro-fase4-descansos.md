# CUADRA PRO · Fase 4: descansos y cómputo con datos confirmados

Estado: código y pruebas terminados (4A a 4E). Sin aplicar en QA ni en producción.

## Punto de partida

- El validador (fases 2 y 3) deja siempre pendientes «descansos» y «reglas de convenio». Por eso `validoParaPublicar` nunca es verdadero.
- Las semanas con vacaciones, bajas, ausencias o formación no se comparan con el contrato. Quedan como «cómputo pendiente».
- El núcleo ya tiene la tabla `cp_reglas_versiones`, sin usar. Tiene ámbito (legal, convenio, contrato, interna), parámetros, fuente, artículo, aplicabilidad (`verificada`, `pendiente`, `no_aplicable`) y vigencia. Es de empresa, no de local.
- El motor no sabe nada de descansos.

## Regla principal

**Ninguna regla legal ni de convenio se aplica si el propietario no la ha confirmado.** Para que cuente, tienen que darse las dos cosas:

1. **Marco laboral del local confirmado para esas fechas**: convenio aplicable, categoría del centro, plantilla del centro, contratos revisados, vigencia y fuente. También hay que marcar que las demás condiciones del convenio (festivos, jornada anual, nocturnidad, horas extraordinarias y menores) se revisan fuera de CUADRA PRO.
2. **La regla confirmada** para esas fechas, con sus valores, su fuente y su artículo.

Las reglas internas del negocio (ámbito `interna`) no necesitan el marco, pero sí estar confirmadas.

Solo confirma el **Propietario** del local o de todos los locales. Es una decisión con responsabilidad legal. El Encargado puede leer las reglas, pero no cambiarlas. Cada confirmación guarda quién la hizo y cuándo, con historial.

## Reglas que entiende el validador

| Código | Qué comprueba | Valores |
|---|---|---|
| `descanso_entre_jornadas` | Tiempo entre el final de una jornada y el inicio de la siguiente | `minutosMinimos` |
| `jornada_diaria_maxima` | Minutos de trabajo efectivo en un día | `minutosMaximos` |
| `pausa_jornada_continuada` | Si un bloque seguido de trabajo supera el umbral, lleva la pausa mínima | `umbralMinutos`, `pausaMinutos` |
| `descanso_semanal` | Días libres y descanso seguido en cada periodo de referencia | `periodoDias` (7 o 14), `diasLibresMinimos`, `minutosContinuosMinimos` |
| `computo_ausencias` | Cuánto cuenta un día de ausencia frente al contrato | `diasLaborablesSemana`, `formacionComputa` |

La pantalla puede proponer la **referencia del Estatuto de los Trabajadores** (Real Decreto Legislativo 2/2015): 12 horas entre jornadas y 9 horas ordinarias al día (art. 34.3), pausa de 15 minutos si la jornada continuada pasa de 6 horas (art. 34.4), y día y medio de descanso semanal ininterrumpido, acumulable hasta 14 días (art. 37.1). **Es solo una propuesta.** El convenio, el Real Decreto 1561/1995 de jornadas especiales o el contrato pueden fijar otros valores. El propietario tiene que revisarla y confirmarla.

### Cómo se comprueba

- **Jornada**: todos los tramos de una persona en una fecha. Se suman los de este borrador y los publicados de otros cuadrantes de la empresa, para no perder lo que trabaja en otro local o la semana anterior.
- **Descanso entre jornadas**: del final de una jornada al inicio de la siguiente. Si es menor que el mínimo, rojo `descanso_entre_jornadas_insuficiente`. Solo se avisa si una de las dos jornadas es de este borrador.
- **Jornada diaria máxima**: suma de minutos efectivos del día. Si la supera, rojo `jornada_diaria_superada`.
- **Pausa**: los tramos del día se juntan en bloques cuando el hueco entre ellos es menor que la pausa mínima. Si un bloque dura más que el umbral y sus pausas (las del tramo más esos huecos cortos) no llegan al mínimo, rojo `pausa_insuficiente`. La duración se mide de entrada a salida, con la pausa dentro: es la lectura más prudente.
- **Descanso semanal**: por periodos de 7 días de lunes a domingo, o de 14 días contados desde el lunes de la semana en que empieza la regla. Se cuentan los días sin ningún tramo y el descanso seguido más largo dentro del periodo, medido en la hora del local. Un descanso que empieza antes del lunes o acaba después del domingo solo cuenta la parte de dentro: es la lectura más prudente. Si no llegan, rojo `descanso_semanal_insuficiente`. Si el periodo no cabe entero en este borrador ni en cuadrantes publicados del local, o la regla cambia dentro del periodo, azul `descanso_semanal_sin_comprobar` para todo el periodo (`motivo`: `periodo_incompleto` o `regla_parcial`). Se comprobará desde el cuadrante que complete el periodo, que cuenta los tramos publicados. Si la persona tiene días de ausencia en el periodo, esos días cuentan como días sin trabajo: si aun así falta descanso, el aviso es rojo; si no, azul `descanso_semanal_sin_comprobar` con `motivo` `ausencias`, porque no se puede asegurar que un día de baja o vacaciones valga como descanso semanal.
- **Cómputo de ausencias**: cada día de vacaciones, baja o ausencia (en la celda o registrado en Personal, si ese día no hay trabajo) cuenta el objetivo semanal del contrato dividido entre `diasLaborablesSemana`. La formación sin horas cuenta igual si `formacionComputa` es verdadero. Como mucho se cuentan `diasLaborablesSemana` días por semana. Con eso la semana se compara con el contrato: naranja `jornada_contrato_superada` si supera, azul `jornada_contrato_por_debajo` si queda por debajo, y en `horas` la semana trae `minutosAusencias`. Solo se computan semanas que la regla cubre enteras. Todos los tipos de ausencia cuentan igual, para que el resultado no revele si es una baja.

### Qué queda pendiente

Para cada regla del catálogo, si algún día del periodo no está cubierto por una regla confirmada o marcada «no aplicable» (con marco, si es legal o de convenio), queda pendiente con su nombre: «descanso entre jornadas», «jornada diaria máxima», «pausa en jornada continuada» o «descanso semanal». «Cómputo de ausencias» solo queda pendiente si hay semanas con ausencias sin computar. Si el marco no cubre todo el periodo, queda pendiente «marco laboral del local».

«Descansos» y «reglas de convenio», que las fases anteriores dejaban siempre pendientes, desaparecen: los sustituyen estos nombres. `reglasLegales` vale `sin_activar` (ninguna regla confirmada), `parciales` o `confirmadas` (todas las del catálogo cubiertas y marco completo).

El resultado trae `reglasLaborales` con el estado del marco, las reglas aplicadas, las pendientes y la lista de lo que **no se comprueba**: festivos, jornada anual, nocturnidad, horas extraordinarias y menores de edad.

## Motor

La API lee las reglas aplicables del periodo con `cp_leer_reglas_aplicables` y se las pasa al motor:

- descarta jornadas candidatas que superan la jornada diaria máxima o no tienen la pausa mínima;
- no elige dos jornadas de la misma persona con menos descanso entre ellas que el mínimo;
- en cada periodo de descanso semanal que cabe entero en las fechas, exige los días libres y un descanso seguido del mínimo.

Los turnos bloqueados por el usuario no se vuelven imposibles: si ya incumplen una regla, el motor no añade esa restricción y el validador lo avisa al guardar. Para declarar la pausa en una plantilla se parte el tramo y se deja el hueco (por ejemplo, 08:00–12:00 y 12:15–16:15).

Si no recibe reglas (la base aún no tiene la fase 4), sigue diciendo «descansos aplicables» en lo pendiente. Con reglas, lo pendiente nombra las reglas sin confirmar, «marco laboral del local», «descanso con los cuadrantes vecinos» (el motor no ve los cuadrantes de al lado) y «descanso semanal entre cuadrantes» si un periodo no cabe entero en las fechas.

## Pantalla

Una pestaña nueva, «Reglas laborales», junto a «Configuración» y «Cuadrante semanal». Lee `cp_leer_reglas_local` del local activo.

- **Aviso de arriba**: CUADRA PRO solo comprueba lo confirmado ahí, solo el Propietario confirma y CUADRA PRO no decide qué convenio aplica.
- **Marco laboral del local**: cada marco con su vigencia, convenio (y código), categoría del centro, personas en plantilla, fuente y estado. El Propietario tiene un formulario con todos los campos y las dos casillas («He revisado los contratos del equipo» y «He revisado las demás condiciones»). Sin las dos casillas, o sin fecha, convenio, categoría, plantilla o fuente, no se envía nada y lo dice dentro del formulario. «Retirar» reenvía el mismo marco con su id, su revisión y estado `retirado`.
- **Reglas**: una tarjeta por cada regla del catálogo, con sus versiones (estado, origen, valores en horas y minutos, vigencia, fuente y artículo) o «Sin confirmar todavía». El Propietario tiene en cada tarjeta un formulario con origen, estado, los valores que pide el catálogo, fuente, artículo, fechas y nota. «Editar» carga una versión con su id y su revisión.
- **«Usar la referencia del Estatuto»** rellena los valores, la fuente y el artículo del catálogo, deja el estado en «Pendiente» y pide revisarlo con el convenio. No llama al servidor ni confirma nada.
- **Mensajes**: los errores y las confirmaciones salen dentro de la tarjeta o del formulario que se ha usado, junto al botón, con `role="alert"` si es un error. Cada error del servidor tiene un texto propio (versión solapada, falta la fuente o el artículo, valor fuera de límites, falta el motivo, faltan las casillas, otra persona cambió los datos, sin permiso, marco no válido).
- **«No se comprueba»**: la lista `noSeComprueba` del servidor (festivos, jornada anual, nocturnidad, horas extraordinarias, menores…).
- **Quien no es Propietario** lo ve todo, con el aviso «Solo consulta» y sin formularios ni botones de guardar, retirar, editar o usar la referencia.
- **Sin la fase 4 en la base** dice «Las reglas laborales estarán disponibles cuando se active la fase 4 en la base de datos».

En el cuadrante semanal:

- los avisos nuevos llevan sus cifras: «10 h de descanso; mínimo 12 h», «10 h de trabajo; máximo 9 h», «bloque de 8 h con 0 min de pausa; mínimo 15 min», «1 día libre (mínimo 2) · 30 h 30 min seguidas (mínimo 36 h)» y, en la jornada de contrato, «incluye 8 h de ausencias»;
- la tabla de horas dice cuánto cuentan las ausencias en la semana;
- si lo pendiente incluye reglas laborales o el marco, el aviso «Todavía no se puede publicar» lleva el botón «Abrir reglas laborales».

## Entregas

| Entrega | Contenido | Pruebas |
|---|---|---|
| 4A | Marco laboral y reglas por local: tablas, lectura y guardado con permisos, historial y revisión | PostgreSQL desechable y PGlite, primero en rojo |
| 4B | Validador con las cinco reglas y lo pendiente | PostgreSQL y PGlite |
| 4C | Motor con las reglas confirmadas | pytest |
| 4D | Pantalla de reglas laborales | jsdom y Chromium |
| 4E | F7, manifiesto, documentación, batería y subida | batería completa |

Todo va en la migración `20261230220000_cuadra_pro_descansos.sql`, después de la de ausencias.
