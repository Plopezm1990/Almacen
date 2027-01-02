# CUADRA PRO · Fase 6: control de horas, cobertura y alertas

Estado: hecha en el código y las pruebas (02/01/2027). Nada de esto está aplicado en QA ni en
producción.

## Qué pide el traspaso

- Control separado de horas planificadas y reales, con incidencias, bolsas y reglas de cómputo.
- Cobertura de 15, 30 o 60 minutos, con mapa de calor por puesto, local, evento y temporada.
- Alertas rojas, naranjas y azules con su causa y una alternativa que se pueda autorizar.

## Lo que ya existe

- El validador calcula la cobertura por tramos del intervalo del local (`intervalo_cobertura_min`,
  15, 30 o 60) y la devuelve en `validacion.cobertura`, con mínimo, máximo, asignados y estado.
- Las necesidades solo se pueden fijar por día de la semana (`diaSemana`). No hay días especiales
  ni temporadas.
- Las horas planificadas se comparan con el contrato por semanas completas (`validacion.horas`).
- La Suite guarda los fichajes en `fichajes_registro` (`datos`: empleadoId, localId, fecha, hora en
  hora local desde Q19, tipo `entrada` o `salida`, anulado). Quien puede verlos lo decide
  `private.pm11_puede_ver_personal`, igual que en Personal.
- Los avisos dicen la causa, pero no proponen ninguna alternativa.

## Decisiones

1. **Horas reales = fichajes de La Suite.** CUADRA PRO no crea otro registro horario. Lee los
   fichajes no anulados del local y los empareja (entrada → salida) en la hora del local. Una pareja
   puede pasar de medianoche.
2. **Lo planificado es lo publicado.** Se compara con la versión publicada de cada día
   (`version_publicada_id`), porque es lo que el equipo conocía. Si un día no tiene cuadrante
   publicado, se dice y no se compara.
3. **Dos cifras por separado.** Presencia planificada (de inicio a fin de los tramos, con pausas)
   frente a tiempo fichado. Las horas efectivas planificadas se muestran aparte. No se restan pausas
   que nadie ha fichado.
4. **Incidencias objetivas, sin juicios.** Día planificado ya terminado sin fichajes; fichaje sin
   salida; fichaje en un día sin turno o con ausencia; y entrada o salida con más diferencia que la
   tolerancia del local. La tolerancia la fija el Encargado o el Propietario (es una norma interna,
   no legal). Sin tolerancia guardada, se muestran todas las diferencias y la pantalla lo dice.
5. **Sin bolsa de horas legal.** El saldo del periodo (fichado menos planificado, y planificado
   menos contrato) es informativo. Cómo se compensa depende del convenio y CUADRA PRO no lo calcula.
6. **Quien fichó en otro establecimiento.** Los fichajes van con el local de la ficha. Si la persona
   está planificada en otro local, no se comparan y se avisa en azul.
7. **Necesidades especiales.** Una necesidad puede llevar `fecha` (día especial o evento) o
   `vigenteDesde`/`vigenteHasta` (temporada) y una `etiqueta`. Para cada día se usa solo el nivel
   más concreto que tenga alguna franja: día especial, luego temporada y luego general. El
   validador y el motor aplican la misma regla.
8. **Alternativas que no saltan el validador.** Para una falta de cobertura o un turno con un
   problema de la persona (cualificación, disponibilidad, ausencia) el servidor propone quién podría
   cubrirlo, con el motivo de cada descarte. «Autorizar» la alternativa solo la copia al borrador: al
   guardar, el servidor vuelve a comprobarlo todo. Ninguna alerta roja se puede marcar como aceptada.
9. **Permisos.** Leer horas reales y alternativas: quien ve Personal del local
   (`pm11_puede_ver_personal`). Guardar la tolerancia: quien puede cambiar Personal
   (`pm11_puede_mutar_personal`).

## Funciones

| Función | Quién | Qué hace |
|---|---|---|
| `cp_leer_control_horas(empresa, local, desde, hasta)` | Quien ve Personal | Por persona y día: presencia planificada, efectivas, fichado, diferencia e incidencias. Por persona y semana: totales, contrato y saldo informativo. Máximo 62 días |
| `cp_guardar_tolerancia_fichaje(empresa, local, entrada, salida, revision)` | Quien cambia Personal | Tolerancia en minutos (0 a 120) con revisión, quién la cambió y cuándo (sin historial aparte) |
| `cp_alternativas_turno(empresa, local, cuadrante, revision, fecha, desde, hasta, puesto, excluir)` | Quien ve Personal | Candidatos para cubrir un hueco o sustituir a alguien, con los descartes y su motivo |

## Entregas

- **6A · Horas reales (servidor).** Migración `20261230240000_cuadra_pro_control_horas.sql`,
  prueba `tests/cuadra-pro-db/control-horas-fase6.sql` (PostgreSQL) y su PGlite. Primero en rojo.
- **6B · Necesidades por día especial y temporada.** Validador (en su sitio, el paquete sigue sin
  aplicar) y motor (pytest) con la misma precedencia; cobertura para el mapa de calor.
- **6C · Alternativas (servidor).** `cp_alternativas_turno` con PostgreSQL y PGlite.
- **6D · Pantalla.** Pestaña «Control de horas»; intervalo 15/30/60 y necesidades especiales en la
  configuración; mapa de calor de la cobertura en la semana; «Ver alternativas» en los avisos.
  jsdom y Chromium a 1440, 820 y 390 px.
- **6E · Cierre.** F7, manifiesto, documentos, batería completa y push.

## Resultado de 6A (02/01/2027)

- Migración `20261230240000_cuadra_pro_control_horas.sql`: tabla `cp_tolerancia_fichaje` (sin
  acceso directo desde el navegador), `cp_guardar_tolerancia_fichaje` y `cp_leer_control_horas`.
  Se niega a aplicarse si falta `public.fichajes_registro` o la fase 5.
- Reglas comprobadas:
  - Cuentan los fichajes no anulados del local, de personas cuya ficha es de ese local. Los de
    otro local no cuentan.
  - Entrada y salida se emparejan en orden; una pareja que pasa de medianoche cuenta en el día de
    la entrada. Una entrada sin salida no suma horas.
  - Se compara con la versión publicada, no con un borrador posterior. Sin cuadrante publicado
    se avisa y no se compara.
  - Los días futuros muestran lo planificado sin incidencias.
  - No se devuelven datos internos del fichaje (operación ni motivo).
  - El saldo de la semana es informativo; el contrato se muestra al lado.
- Incidencias: naranja `sin_fichaje`, `fichaje_sin_salida`, `fichaje_sin_turno` y
  `fichaje_en_ausencia`; azul `sin_planificacion_publicada`, `entrada_diferente`,
  `salida_diferente` (con minutos y sentido) y `ficha_en_otro_local`.
- Pruebas: `tests/cuadra-pro-db/control-horas-fase6.sql`, 28 casos (R1 a R28), en PGlite y en
  PostgreSQL 17 real (en total 315 casos del paquete). Se comprobó con cuatro roturas a propósito
  (comparar con el borrador, contar anulados, ignorar la tolerancia y avisar en días futuros):
  todas las detecta.

## Resultado de 6B (02/01/2027)

- Cada necesidad es de uno de tres tipos:
  - **general**: `diaSemana` (1 a 7);
  - **temporada**: `diaSemana` con `vigenteDesde` y `vigenteHasta` (las dos, y la segunda no
    antes que la primera);
  - **día especial**: `fecha` (AAAA-MM-DD que exista), sin día de la semana ni temporada.
  - `etiqueta` opcional, de 60 caracteres como máximo (por ejemplo «Verano» o «Fiesta del
    barrio»).
- Precedencia por día, igual en el validador y en el motor: si hay algo de día especial para esa
  fecha, vale solo eso; si no, lo de temporada que cubra esa fecha; si no, lo general.
- Solapes ambiguos: solo entre necesidades del mismo tipo que pueden valer el mismo día (dos de
  temporada solo si sus fechas coinciden).
- La cobertura y los avisos llevan `origen` (general, temporada o especial) y `etiqueta`; el texto
  del aviso añade la etiqueta.
- El validador se cambió en su sitio (`20261230200000_cuadra_pro_validador.sql`, paquete sin
  aplicar), con la función auxiliar `private.cp_fecha_iso_valida`.
- Pruebas: casos N1 a N14 en `control-horas-fase6.sql` (PGlite y PostgreSQL 17 real, 329 casos
  del paquete) y `services/cuadra-solver/tests/test_fase6_necesidades.py` (11 pruebas; 72 en
  total). Roturas a propósito detectadas: quitar la precedencia y no mirar las fechas de las
  temporadas.

## Resultado de 6C (02/01/2027)

- `public.cp_alternativas_turno(empresa, local, cuadrante, revisión, fecha, desde, hasta, puesto,
  persona a sustituir)` devuelve, para una franja de un borrador, la lista de personas del local
  con:
  - `apto` y los `motivos` que la descartan (alertas rojas nuevas: ausencia, sin cualificación, no
    disponible, se solapa con otro turno, descansos o jornada confirmados…);
  - `avisos` (naranjas y azules nuevos, o «era su día libre»);
  - `mejoraCoberturaMinutos`: minutos sin cubrir que desaparecen ese día en ese puesto;
  - `horasSemana`: la semana con ese turno frente al objetivo del contrato.
- Primero van las aptas y, entre ellas, las que más cubren.
- Cómo lo calcula: simula el turno de cada persona en el borrador y pasa el validador de siempre
  (el mismo que bloquea la publicación). Cada simulación se deshace en el acto (subtransacción):
  el borrador no cambia (caso S14). Con «persona a sustituir», su turno en esa franja se quita en
  todas las simulaciones.
- Solo sobre el borrador en vigor (`cuadra_alternativas_requiere_borrador` si la versión está
  publicada) y con la revisión esperada. Pide poder ver Personal del local.
- No devuelve datos internos de las fichas (motivos de disponibilidad, identificadores de
  ausencias). Como mucho mira 60 personas por llamada.
- Es una propuesta: al elegir una persona, la pantalla la copia al borrador y se guarda y comprueba
  como cualquier cambio.
- Pruebas: casos S1 a S15 (57 en la fase 6; 344 en PostgreSQL 17 real). Roturas a propósito
  detectadas: no deshacer la simulación (S14) y no quitar a la persona sustituida (S13).

## Resultado de 6D (02/01/2027)

Pantalla de CUADRA PRO (`cuadra-pro/app.js` y `cuadra-pro/rota.css`). Todo se calcula en el
servidor; la pantalla solo muestra y pide.

- **Necesidades por franja** (Configuración, paso 2): cada fila tiene un tipo (Cada semana,
  Temporada o Día concreto) y solo enseña sus campos: día de la semana; día de la semana con
  «desde» y «hasta»; o la fecha. Etiqueta opcional de 60 caracteres. Antes de guardar se avisa si
  falta la fecha del día concreto o si la temporada está al revés. Al servidor solo van los campos
  del tipo elegido.
- **Mapa de cobertura** (Cuadrante semanal): una casilla por hora y día con «Falta N», «Bien»,
  «Sobra N» o «—» (sin necesidad). Colores con texto, nunca solo color. Filtro por puesto,
  leyenda y la etiqueta de la temporada o del día en el título de la casilla. La tabla de
  cobertura añade la columna Tipo.
- **Ver alternativas**: en cada franja con falta. Llama a `cp_alternativas_turno` y abre una
  ventana con las personas que pueden cubrirla («Puede cubrirlo» o «No puede cubrirlo» con el
  motivo), cuánto cubren y cómo queda su semana. «Añadir al borrador» copia el turno al
  borrador sin guardar: hay que guardar y se vuelve a comprobar. No se busca con cambios sin
  guardar ni sobre una versión publicada, y se explica por qué.
- **Buscar sustituto**: en el editor de un turno, cada tramo tiene «Buscar sustituto». La ventana
  busca sin contar a esa persona; al elegir, el tramo pasa a la otra persona.
- **Control de horas** (pestaña nueva): semana a semana, resumen de alertas, horas por persona
  (planificado, fichado, diferencia, jornada del contrato) y día a día con fichajes, fichajes
  manuales, entradas sin salida y alertas («Revisar» o «Información»). Filtro «Solo días para
  revisar». Tolerancia de fichaje editable (0 a 120 min) con `cp_guardar_tolerancia_fichaje`;
  si otra persona la cambió, se avisa y se vuelve a leer. Solo consulta: no cambia fichajes.
- Menos de una hora se escribe en minutos («−15 min», no «−0 h 15 min»).
- `CUADRA_PRO_VERSION_P1` pasa a `p6d-20270102` (fuente y espejo).
- Pruebas:
  - `tests/cuadra-pro/p6-horas-cobertura-pantalla-runtime.mjs` (jsdom, datos inventados, 68
    comprobaciones). Roturas a propósito detectadas: no quitar el día de la semana al pasar a día
    concreto y dejar buscar alternativas sobre una versión publicada.
  - Chromium a 1440, 820 y 390 px: sin desborde, foco dentro de la ventana, letra mínima 12 px y
    sin fallos graves de axe en lo nuevo. Se arregló un desborde de la página: el texto oculto de
    las cabeceras se salía de las tablas con desplazamiento.
- Queda para la fase 9: el contraste de la letra pequeña de las casillas de la cuadrícula semanal
  y del pie (`.footer-note`), que ya estaba antes de la fase 6.

## Resultado de 6E: cierre (02/01/2027)

Comprobaciones finales, todas en verde:

- PGlite: 51, 56, 61, 67, 32 y 57 casos (aceptación, validador, ausencias, descansos,
  publicación y control de horas).
- PostgreSQL 17 real, paquete entero: 344 casos.
- Motor (pytest): 72 pruebas.
- Pantallas en jsdom de las fases 1 a 6 y contrato de disponibilidad.
- F7 (70 migraciones, 156 objetos) y manifiesto (671 ficheros, 650 contratos activos).
- Batería completa: 633 de 633, sin fallos.

Lo que la fase 6 **no** hace, a propósito:

- No calcula bolsas de horas ni su compensación: el saldo es informativo y depende del convenio.
- No cambia ni corrige fichajes: solo los lee.
- No acepta una alerta roja: una alternativa elegida se guarda y se vuelve a comprobar.
- No se ha probado con fichajes reales: la migración no está aplicada en ningún entorno.
