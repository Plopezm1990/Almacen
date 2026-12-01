# Registro de avance · cierre de los PR #225 y #226

Protocolo obligatorio de documentación y coordinación entre sesiones (recibido el 28/11/2026). Aplica a #226 (`correccion/ola0-tpv-2026-11-26` → `rediseno/f0-base-qa`),
#225 (`rediseno/f0-base-qa` → `release`) y #228 (cargos y permisos personalizados, otra sesión). Cada entrada se publica también como comentario del PR correspondiente.

Reglas que esta sesión (Claude, cierre de #226/#225) adopta, tal como se pidieron:

1. Sin cambios silenciosos: fusiones, rebases, cambios de base, renumeración o aplicación de migraciones, cambios en `fuente.js` / `fuente-recuperado.js`, manifiestos o workflows de CI,
   reglas de seguridad o CSP, y cualquier cambio en QA o producción quedan registrados aquí.
2. Antes de aplicar una migración se documentan nombre, versión, proyecto, motivo, estado esperado, riesgo y quién la autorizó; después, resultado, registro generado, pruebas y diferencias.
   **No se aplica nada en QA (`qjqorixtkilwsndqayyx`) ni en producción sin coordinación previa.**
3. Esta sesión **no toca** la rama `codex/qa-suite-fixes-20261127`, el contenido del PR #228 ni sus tres migraciones renumeradas
   (`20261129100000_abc_f6_cargos_propietario_permisos_libres`, `20261129110000_abc_f6_cargos_nombres_navegacion_excepciones`, `20261129120000_abc_f6_cargos_estado_eliminacion`).
   La sesión de #228 no toca las migraciones de la franja `20261128xxxxxx` (de esta sesión).
4. **No se cambia la base de #228 ni se rebasa hasta que exista el comentario «#226 fusionado en rediseno/f0-base-qa»** con el formato acordado (commit resultante, fecha y hora, CI de #226,
   conflictos resueltos, estado de #225). Esta sesión no hará ese rebase.
5. Cuando se toque una fuente se ejecutan y se documentan: `node --check fuente.js`, `node --check source-recovery/fuente-recuperado.js`,
   `python -I source-recovery/recuperar_candidato.py --check` y `git diff --check`.
6. Esta sesión no recalcula ni edita los conteos de CI para incorporar los tests de cargos (P24, P25…): esa integración es de la sesión de #228 tras el rebase.

---

## Registro de avance — 2026-11-28 12:10

- Responsable: Claude (cierre de #226 / #225), por encargo del usuario (Plopezm1990)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #226
- Rama: `correccion/ola0-tpv-2026-11-26`
- Commit: `5e4d0972` (subido a origen)
- Objetivo: corregir los hallazgos 1 a 5 de la revisión de código independiente de #226 (nivel alto), según el plan `PLAN_CIERRE_PR225_PR226_2026-11-28.md`
- Estado anterior: `a2ae8953` más los commits del plan; 7 hallazgos abiertos (4 importantes)
- Cambio realizado:
  1. `abc_cerrar_cuentas_sin_actividad` autoriza con `abc_tiene_capacidad(empresa, local, 'ABC_PEDIDO_CANCELAR')` (cargo de la membresía de ese local) en vez de un rol global.
  2. El bloqueo de cierre `VENTAS_SIN_DOCUMENTO` solo rige si la emisión fiscal del local está en `VALIDADA` o `ACTIVA` (`private.abc_c07d_emision_config`); ruta de actualización para QA; falla explícita si falta la tabla.
  3. `20261126120000`: la marca de idempotencia es el texto exacto insertado, no cualquier mención de `ABC_COBRO_INICIAR`.
  4. H-15: la consulta de `movimientos_stock` se pagina por `id` hasta agotar (antes `limit(2e3)` sin orden).
  5. El aviso tras «Cerrar cuentas sin actividad» ya no atribuye a todas las omitidas un pedido sin cobrar.
- Archivos modificados: `fuente.js`, `source-recovery/fuente-recuperado.js`, `supabase/migrations/20261126120000_…`, `20261126140000_…`, `20261128140000_…`, contratos `c04-…`, `c07d-…`,
  `h15-…`, `h28-h29-…` (UI y PGlite) y `h50-…`, el doc de H-28/H-29 y el plan de cierre.
- Migraciones creadas, renombradas o eliminadas: ninguna creada ni renombrada. Se **modificaron** tres migraciones que aún no han salido a producción (`20261126120000`, `20261126140000`, `20261128140000`).
- Entorno afectado:
  - [x] Local
  - [x] QA
  - [ ] Producción
- Migraciones aplicadas (en QA `qjqorixtkilwsndqayyx`, con la autorización del usuario: «Sí, corrígelo» y «Si» del 28/11; **registradas a posteriori**, antes de que existiera este protocolo):
  - `abc_f6_cerrar_cuentas_capacidad_por_local` → versión de historial `20261128100255`. Motivo: hallazgo 1. Estado esperado: la función sin `pm06_puede_gestionar_finanzas`, con `ABC_PEDIDO_CANCELAR`. Riesgo: bajo (misma firma y permisos).
  - `abc_f5_c04_bloqueo_ventas_solo_con_emision_configurada` → `20261128100311`. Motivo: hallazgo 2. Estado esperado: `private.abc_c04_bloqueos_cierre` con la condición de emisión configurada. Riesgo: bajo.
  - Producción: nada aplicado.
- Pruebas ejecutadas: PGlite 17/17; batería sin base de datos 352/352 y árbol limpio; `node --check` de las dos fuentes; paridad (`PARIDAD_CUERPO_EXACTA=1`, `SOURCE_RECOVERY_CHECK=PASS`); `git diff --check`. En QA: las dos funciones tienen la corrección, `anon` sin ejecución, `authenticated` con ejecución; la función de limpieza, llamada como PM07 en una transacción deshecha, cierra y no deja cambios.
- Resultado: correcto. CI de #226 en `5e4d0972`: 40 comprobaciones correctas, 2 omitidas (Netlify), 0 fallos.
- Riesgos o incidencias: se aplicaron las dos migraciones a QA antes de este protocolo (queda registrado aquí). Quedan los hallazgos 6 y 7 (menores): permiso propio de «Deshacer reparto» y neto con reembolso económico independiente.
- Decisiones pendientes: D2 (copia con el esquema de producción), D3 (política de segundo factor por empresa), D5 (contraseña inicial), D6 (QR fiscal) y D8 (revisor), del plan.
- Siguiente acción: descripción de #226, guiones de producción y verificación por cargo con sesiones.
- Responsable de la siguiente acción: Claude (descripción y guiones); el usuario (restablecer contraseñas de QA para la verificación por cargo).

## Registro de avance — 2026-11-28 12:30

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #226 (y consulta de #228, solo lectura)
- Rama: `correccion/ola0-tpv-2026-11-26`
- Commit: el de este registro (documentación)
- Objetivo: adoptar el protocolo de coordinación y verificar el estado de #228 antes de seguir
- Estado anterior: #228 sin borrador, con tres migraciones en `20261128140000/150000/160000` que colisionaban con las de #226
- Cambio realizado: solo documentación (este archivo y el plan). Verificado en GitHub y en las ramas, **sin modificar nada de #228**:
  - #228 es borrador, `headRefOid` `2e7daf2a`, base `correccion/ola0-tpv-2026-11-26`, estado de fusión «DIRTY» (esperable: nuestra rama avanzó).
  - Sus migraciones de cargos están renumeradas a `20261129100000`, `20261129110000` y `20261129120000`; al sumar las dos ramas, la única versión duplicada es `20261029200000`, que ya estaba duplicada en `release`.
  - Su preflight F7 las marca como excluidas y registra `pm13_listar_pantallas_efectivas`.
- Archivos modificados: `docs/rediseno/REGISTRO_AVANCE_CIERRE_PR225_PR226.md`, `docs/rediseno/PLAN_CIERRE_PR225_PR226_2026-11-28.md`
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [x] Local
  - [ ] QA
  - [ ] Producción
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas: `node --check` de las dos fuentes, paridad y `git diff --check` (sin cambios de código en este registro); lectura de #228 con `gh` y `git`
- Resultado: correcto; el acuerdo de coordinación coincide con el estado real de #228
- Riesgos o incidencias:
  - la regla de QA ampliada en #228 (`reset-pruebas-preview.js`, hosts `algo--chic-entremet-9107cf.netlify.app`) debe revisarse al integrar #228; no entra en el lanzamiento de #225 según el acuerdo;
  - el cambio de cargos se mantiene fuera del cierre de #225.
- Decisiones pendientes: las de la entrada anterior.
- Siguiente acción: seguir con la descripción de #226; avisar con el comentario acordado cuando #226 se fusione en `rediseno/f0-base-qa`.
- Responsable de la siguiente acción: Claude (descripción); el usuario fusiona #226 y yo dejo el comentario de fusión.

## Registro de avance — 2026-11-28 12:47

- Responsable: Claude (cierre de #226 / #225), por encargo del usuario («has lo más recomendado, actúa como experto»)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #226 / #225 (solo documentación; no se tocó ningún PR)
- Rama: `correccion/ola0-tpv-2026-11-26`
- Commit: el de este registro (documentación)
- Objetivo: preparar los guiones de producción, la vuelta atrás y las descripciones de #225 y #226 (pasos 1.5 y 5 del plan)
- Estado anterior: sin guiones de lanzamiento; el token de GitHub no permite editar PR ni comentar
- Cambio realizado: solo documentación y guiones SQL (en `docs/`, no en `supabase/migrations`: ningún despliegue los aplica).
  `docs/rediseno/lanzamiento-produccion/` (README, informes 01, 02, 03, 04 y 05 de solo lectura, 02b que ESCRIBE y exige autorización, y VUELTA_ATRAS_POR_MIGRACION) y `docs/rediseno/DESCRIPCION_PR225_PR226_PARA_PEGAR.md`.
- Archivos modificados: los anteriores y este registro
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [x] Local
  - [x] QA (solo lectura: se validaron los guiones con consultas SELECT; no se cambió nada)
  - [ ] Producción
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas: los informes 01, 03 y 04 y las consultas de 02 y 05 se ejecutaron contra QA (solo lectura); el 01 además contra funciones sin parchear en PGlite (clasifica `LISTA_PARA_MIGRAR`, `DERIVA` y `FALTA_FUNCION`, y no da por aplicada una función que solo menciona la capacidad en un comentario). Sin cambios de código: no se tocaron las fuentes.
- Resultado: correcto. Hallazgos de la validación: 17 de las 20 migraciones constan en el historial de QA con su objeto; 3 (`rediseno_apariencia_empresa`, `rediseno_apariencia_delegaciones`, `rediseno_org33_tarifas_horario`) existen como objeto pero no en el historial; en QA-A1 hay 4 ventas cobradas en 30 días sin documento emitido; `m03_server_aal2_gate` está aplicada en QA.
- Riesgos o incidencias: el token de GitHub no permite publicar las descripciones ni los comentarios; hay que pegarlos a mano.
- Decisiones pendientes: reconciliar el historial de migraciones antes de `db push` (las 3 anteriores); D2, D3, D5, D6 y D8 del plan.
- Siguiente acción: el usuario pega las descripciones y los comentarios; verificación por cargo con sesiones; ensayo en la copia.
- Responsable de la siguiente acción: el usuario (pegar, restablecer contraseñas de QA, copia con el esquema de producción); Claude (verificación por cargo y ensayo cuando haya copia).

## Registro de avance — 2026-11-28 12:58

- Responsable: Claude (cierre de #226 / #225), por decisión del usuario
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #226 / #225 (solo documentación)
- Rama: `correccion/ola0-tpv-2026-11-26`
- Commit: el de este registro (documentación)
- Objetivo: dejar escrita la decisión sobre la verificación por cargo
- Estado anterior: pendiente de que el usuario restableciera las contraseñas iniciales de las cuentas de QA de Encargado, Cajero/a y Camarero/a (H-36)
- Cambio realizado: **el usuario decide seguir sin restablecer esas contraseñas** (28/11/2026). Se cierra #226 **sin** la verificación en vivo de los caminos negativos por cargo.
  Queda registrado como **riesgo aceptado**, con lo que sí cubre y lo que no:
  - Cubierto: los contratos (PGlite y estáticos) comprueban que el servidor rechaza lo que cada cargo no puede (H-34, H-41, H-04/H-18, H-47 en la función de servidor), y la auditoría del 26/11 ya verificó en vivo la matriz por cargo anterior (Encargado, Cajero/a y Camarero/a entran sin segundo factor y el servidor rechaza lo que su cargo no puede).
  - **No** verificado en vivo con sesión: el camino negativo en pantalla de H-34 (anular venta sin permiso) y H-41 (caja no autorizada), H-32 (mensaje sin red) y H-46, y «Deshacer reparto» con un cargo sin permiso; ni el efecto de la contraseña inicial obligatoria (H-36) en un alta real.
  Si más adelante se restablecen las contraseñas, se hace la verificación y se anota aquí.
- Archivos modificados: este registro y `DESCRIPCION_PR225_PR226_PARA_PEGAR.md` (apartado «Lo que NO incluye»)
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [x] Local
  - [ ] QA
  - [ ] Producción
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas: ninguna nueva (documentación)
- Resultado: decisión registrada
- Riesgos o incidencias: un fallo de presentación en el camino negativo por cargo no se vería hasta el uso real; mitigado porque la barrera real está en el servidor y tiene contrato.
- Decisiones pendientes: D2, D3, D5, D6 y D8; reconciliar el historial de migraciones.
- Siguiente acción: humo con sesión de Propietario (PM07) en la vista previa sobre los flujos críticos (cobro, cierre de caja, historial, encargos, cuentas), si el usuario la autoriza e inicia sesión.
- Responsable de la siguiente acción: el usuario (autorizar e iniciar sesión); Claude (medir y registrar).

## Registro de avance — 2026-11-28 13:08

- Responsable: Claude (cierre de #226 / #225), con la sesión del usuario (Propietario PM07) y su autorización
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #226 / #227 (vista previa `deploy-preview-227`, mismo código que #226)
- Rama: `correccion/ola0-tpv-2026-11-26`
- Commit: el de este registro (documentación); código bajo prueba `5e4d0972`
- Objetivo: humo con sesión de Propietario sobre los flujos críticos (criterio C6 del plan)
- Estado anterior: sin humo con las correcciones de la revisión de código desplegadas
- Cambio realizado: ninguno de código. Pruebas en QA con datos de prueba mínimos. Se reactivaron y se volvieron a apagar `QA-EMP-A`, `QA-A1` y la membresía 22; sesión cerrada al terminar.
- Archivos modificados: este registro
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [x] Local
  - [x] QA (operaciones de prueba: 2 ventas de 1,00 €, cierre de 2 cuentas de prueba; filas reactivadas y apagadas)
  - [ ] Producción
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas y resultado (todas medidas también en la base de datos):
  1. «Cerrar cuentas sin actividad» (autorización por capacidad y local + corrección de H-50): cerró **2 cuentas** (las de prueba de H-31 y H-47, con reparto sobre línea cancelada), motivo `DIA_OPERATIVO_CERRADO`, con su evento; quedaron 82 abiertas; el aviso nuevo («…las de hoy se pueden cerrar cuando acabe el día operativo») sale correcto.
  2. Venta rápida en **efectivo** (1,00 €): checkout COMPLETADO, pago CONFIRMADO EFECTIVO, venta fiscal CERRADA, documento EMITIDO, cuenta CERRADA. Avisa de que el piso de venta está a 0 y la venta sale del almacén (H-15).
  3. Venta rápida con **tarjeta simulada** (1,00 €): el pago queda PENDIENTE; «Aprobar tarjeta simulada» lo confirma; «Cerrar cuenta pagada» deja cuenta CERRADA y documento EMITIDO (TPV-56).
  4. **Caja**: «Efectivo esperado €16,87» calculado por el servidor (H-24); «Otras ventas €1,00» (la de tarjeta); «Ir al cierre de la sesión de caja» lleva al cierre (H-25).
  5. **Ensayo de cierre** (como PM07, transacción deshecha): BLOQUEADO por EFECTOS_PENDIENTES (cola fiscal pendiente, normal en QA) y CONTEO_FALTANTE; **sin** VENTAS_SIN_DOCUMENTO (la sesión no tiene ventas sin documento): el bloqueo condicionado funciona sin error.
  6. **Historial**: tras recargar muestra las dos ventas nuevas (Efectivo y Tarjeta).
- Resultado: correcto en los seis puntos. Datos que quedan: 2 ventas de 1,00 € cerradas y con documento; stock del agua del almacén −2 (la venta saldría del piso, a 0); 82 cuentas abiertas (81 con pedido sin cobrar de días anteriores y 1 de reparto, a resolver por una persona).
- Riesgos o incidencias — **observaciones nuevas** (no son regresión de este cierre; ver el punto 1):
  1. **H-51 (P3) · venta rápida con tarjeta pendiente dice «El cobro está confirmado».** Con tarjeta, el pago queda PENDIENTE hasta que se resuelve, pero la pantalla muestra «El cobro está confirmado, pero la cuenta no se ha cerrado formalmente» y el aviso se queda aunque luego se apruebe y se cierre. **Existe igual en `release`** (el texto es anterior a esta rama): no lo introduce #226. Corrección propuesta: mensaje según el estado real del pago y limpiar el aviso al completarse.
  2. **H-52 (P3, sin diagnosticar) · el historial no refresca tras vender hasta recargar:** justo después de las dos ventas mostraba una sola con medio «—», 133 ventas y 356,29 € de total vigente; tras recargar mostró las dos con su medio, 122 ventas y 352,14 €.
  3. Un aviso transitorio «Este dispositivo todavía no tiene un terminal TPV asignado de forma inequívoca» apareció al elegir el terminal y no impidió operar.
- Decisiones pendientes: si H-51 y H-52 entran en este cierre o se anotan para después; D2, D3, D5, D6 y D8.
- Siguiente acción: decidir H-51 y H-52; ensayo en copia; comentario de fusión cuando se fusione #226.
- Responsable de la siguiente acción: el usuario (decidir); Claude (corregir si se decide).

## Registro de avance — 2026-11-28 13:29

- Responsable: Claude (cierre de #226 / #225), por decisión del usuario («Corrige H-51 ahora»)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #226
- Rama: `correccion/ola0-tpv-2026-11-26`
- Commit: `3b13b7d0` (código y contrato); este registro va en el commit siguiente
- Objetivo: corregir H-51 (venta rápida con tarjeta pendiente decía «El cobro está confirmado»), hallado en el humo del 28/11
- Estado anterior: con tarjeta, el pago queda PENDIENTE hasta que se resuelve, pero la pantalla mostraba «El cobro está confirmado, pero la cuenta no se ha cerrado formalmente» y el aviso seguía aunque luego se aprobara y se cerrara la cuenta. El texto existe también en `release`.
- Cambio realizado: ayudante nuevo `avisoVentaRapidaSinCierreTpv(medio, cobro)` (solo la tarjeta con `cobroIncierto` o saldo pendiente cuenta como pendiente); la venta rápida lo usa para el error y para `paid`; el aviso y el estado «Venta rápida en curso» se limpian al aprobar o rechazar la tarjeta simulada y al cerrar la cuenta pagada desde el cobro.
- Archivos modificados: `fuente.js`, `source-recovery/fuente-recuperado.js`, `tests/rediseno/h51-venta-rapida-tarjeta-pendiente-contract.mjs` (nuevo), `tests/ci/manifiesto_clasificacion.json`, `.github/scripts/validar-manifiesto-ci.mjs`, `.github/workflows/puerta-ci-release.yml` (inventario 421 entradas, 404 activas, 353 en node)
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [x] Local
  - [ ] QA
  - [ ] Producción
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas: contrato H-51 (falla con el código anterior con 7 comprobaciones y pasa con el nuevo); `node --check fuente.js` y `node --check source-recovery/fuente-recuperado.js`; paridad (`PARIDAD_CUERPO_EXACTA=1`, `SOURCE_RECOVERY_CHECK=PASS`); `git diff --check`; batería sin base de datos 353/353 con el árbol limpio.
- Resultado: correcto en local. **No verificado todavía en pantalla** (hay que repetir una venta rápida con tarjeta en la vista previa cuando se despliegue este commit).
- Riesgos o incidencias: el cambio toca `fuente.js`; el criterio de pendiente depende de que el estado del cobro traiga `cobroIncierto` o `saldo` (lo trae: lo calcula `leerEstadoCobroF4`).
- Decisiones pendientes: H-52 (el historial no refresca tras vender hasta recargar; pista: el efectivo llama a `sincronizarStockPm07` tras cobrar y la tarjeta no); D2, D3, D5, D6 y D8.
- Siguiente acción: verificar H-51 en la vista previa con sesión; diagnosticar H-52 si se decide.
- Responsable de la siguiente acción: el usuario (iniciar sesión); Claude (medir).

## Registro de avance — 2026-11-29 00:06

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #226
- Rama: `correccion/ola0-tpv-2026-11-26`
- Commit: `31b0ed7f` (sin cambios de código; solo este registro)
- Objetivo: verificar H-51 en pantalla en la vista previa de #227 con la sesión de PM07 (iniciada por el usuario) y comprobar el CI del último commit
- Estado anterior: H-51 corregido y probado por contrato; sin verificar en pantalla
- Cambio realizado: ninguno en el código. Se reactivaron en QA tres filas (empresa `QA-EMP-A`, local `QA-A1`, membresía 22) y se desactivaron al terminar
- Archivos modificados: este registro
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [ ] Local
  - [x] QA
  - [ ] Producción
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas y resultado:
  1. La vista previa servía `fuente.js` con el ayudante `avisoVentaRapidaSinCierreTpv` (comprobado en el navegador).
  2. Venta rápida de 1,00 € con **tarjeta**: el aviso mostrado fue «El pago con tarjeta queda pendiente de confirmar: todavía no está cobrado. Resuélvelo en Sala (Cobro) y no vuelvas a cobrar.» (antes decía «El cobro está confirmado»).
  3. «Continuar en Sala» → «Aprobar tarjeta simulada» → «Cerrar cuenta pagada»: el aviso desapareció y la cuenta quedó `CERRADA` en la base de datos.
  4. CI de #226 en `31b0ed7f`: 40 comprobaciones correctas, 0 fallos, 2 omitidas (Netlify).
- Resultado: **H-51 verificado en pantalla y en la base de datos**.
- Riesgos o incidencias: **H-52 se repite**: justo después de la venta con tarjeta, «Ventas del día» seguía en 122 ventas y 352,14 € aunque ya existía la venta nueva (84 ventas fiscales en el local, 1 creada en las últimas 3 h). Sin diagnosticar; pista: el efectivo llama a `sincronizarStockPm07` tras cobrar y la tarjeta no. Datos que quedan en QA: una venta más de 1,00 € cerrada con documento y un hueco de stock del agua. La sesión del navegador se ha dejado abierta (no se cerró desde aquí).
- Decisiones pendientes: si H-52 entra en este cierre; D2, D3, D5, D6 y D8
- Siguiente acción: decidir H-52; ensayo en copia; comentario de fusión cuando se fusione #226
- Responsable de la siguiente acción: el usuario (decidir); Claude (diagnosticar si se decide)

## Registro de avance — 2026-11-29 00:30

- Responsable: Claude (cierre de #226 / #225), por decisión del usuario («Sí, H-52»)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #226
- Rama: `correccion/ola0-tpv-2026-11-26`
- Commit: `d4099b3b` (código y contrato); este registro va en el commit siguiente
- Objetivo: corregir H-52 (tras cobrar, el historial y «Ventas del día» no mostraban la venta nueva hasta recargar, y la que sí salía venía sin medio de pago y con totales de más)
- Estado anterior: observado dos veces en QA (28 y 29/11/2026). Causas encontradas leyendo el código: (1) «Cerrar cuenta pagada» (la tarjeta que se aprueba después) cerraba la cuenta y emitía el documento pero no refrescaba stock ni movimientos, de donde sale el historial, mientras que el camino del efectivo sí; (2) las llamadas al refresco desde el cobro no pasan `empresaId`, y las consultas que enlazan cada movimiento con su ticket, cobro y venta fiscal filtraban por `empresa_id = null` y no devolvían nada: la venta salía sin medio («—»), sin agrupar con su ticket y con totales de más.
- Cambio realizado: `sincronizarStockPm07` toma la empresa de los propios movimientos cuando no se la dan (`empresaTicketId`) y la usa en las cuatro consultas de enlace (`pedidos_tpv`, `checkouts`, `pagos`, `checkout_ventas`); el cierre de una cuenta ya pagada refresca ahora stock y movimientos tras emitir el documento (con `try/catch`, para que un fallo de refresco no haga parecer que el cierre falló).
- Archivos modificados: `fuente.js`, `source-recovery/fuente-recuperado.js`, `tests/rediseno/h52-historial-refresca-tras-cobrar-contract.mjs` (nuevo), `tests/ci/manifiesto_clasificacion.json`, `.github/scripts/validar-manifiesto-ci.mjs`, `.github/workflows/puerta-ci-release.yml` (inventario 422 entradas, 405 activas, 354 en node)
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [x] Local
  - [ ] QA
  - [ ] Producción
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas: contrato H-52 (ejecuta la función real contra un servidor falso que respeta los filtros por empresa: con el código anterior da 11 fallos, entre ellos medio de pago `null` y una consulta con empresa nula; con el nuevo pasa); `node --check` de las dos fuentes; paridad (`PARIDAD_CUERPO_EXACTA=1`); `git diff --check`; validador del manifiesto; batería sin base de datos 354/354 (`NODE_ACTIVE_FAIL=0`, `INFRA_FAIL=0`, `ARBOL_LIMPIO_TRAS_EJECUCION=1`).
- Resultado: correcto en local. **No verificado todavía en pantalla** (hay que repetir una venta con tarjeta en la vista previa cuando se despliegue este commit y mirar «Ventas del día» sin recargar).
- Riesgos o incidencias: la primera ejecución de la batería falló por entorno (faltaban `CFG6_UI_DEPS`, `CFG6E_UI_DEPS` y `CFG_SCOPE_DEPS`, que apuntan a las dependencias de react y jsdom), no por el cambio; con ellas puestas, 354/354. El cambio afecta a todas las llamadas al refresco que no pasan empresa (cobro en efectivo, venta rápida): ahora enlazan bien cada venta con su ticket, lo que antes solo ocurría tras recargar.
- Decisiones pendientes: D2, D3, D5, D6 y D8
- Siguiente acción: verificar H-52 en la vista previa con sesión; comentario de fusión cuando se fusione #226
- Responsable de la siguiente acción: el usuario (iniciar sesión); Claude (medir)

## Registro de avance — 2026-11-29 09:30

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #226
- Rama: `correccion/ola0-tpv-2026-11-26`
- Commit: `665fa604` (sin cambios de código; solo este registro)
- Objetivo: verificar H-52 en pantalla en la vista previa de #227 con la sesión de PM07 (iniciada por el usuario) y comprobar el CI del último commit de código
- Estado anterior: H-52 corregido y probado por contrato; sin verificar en pantalla
- Cambio realizado: ninguno en el código. Se reactivaron en QA tres filas (empresa `QA-EMP-A`, local `QA-A1`, membresía 22) y se desactivaron al terminar; la sesión del navegador se dejó abierta por indicación del usuario
- Archivos modificados: este registro y `DESCRIPCION_PR225_PR226_PARA_PEGAR.md`
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [ ] Local
  - [x] QA
  - [ ] Producción
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas y resultado:
  1. CI de #226 en `665fa604`: 45 comprobaciones correctas, 0 fallos, 2 neutrales; despliegue de la vista previa de #227 correcto en el mismo commit.
  2. Venta rápida de 1,00 € con tarjeta → «Continuar en Sala» → «Aprobar tarjeta simulada» → «Cerrar cuenta pagada»; cuenta comercial `Cerrada`, documento TPV-58 emitido.
  3. Sin recargar: «Ventas del día» pasó de 123 ventas / 353,14 € a 124 / 354,14 € (ticket medio 2,87 → 2,86).
  4. «Ver historial completo», sin recargar: la venta nueva `V-20261129-95EC6C` aparece la primera, con «Tarjeta» como medio y enlazada con su ticket (antes salía «—» o no salía).
- Resultado: **H-52 verificado en pantalla**
- Riesgos o incidencias: la venta de prueba deja otra venta de 1,00 € con tarjeta en QA y otra unidad de hueco de stock de «Agua 50 cl (QA)» (limpieza de QA en el acta §11). Se mantiene el aviso de cambiar la contraseña de PM07 que se pegó en el chat.
- Decisiones pendientes: D2, D3, D5, D6 y D8
- Siguiente acción: comentario de fusión cuando el usuario fusione #226 en `rediseno/f0-base-qa`
- Responsable de la siguiente acción: el usuario (fusionar); Claude (comentario)

## Registro de avance — 2026-11-29 09:55

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #226 (fusionada) y #225
- Rama: `rediseno/f0-base-qa`
- Commit: `6cfb55bf` (fusión de #226, hecha por el usuario en GitHub a las 09:50)
- Objetivo: registrar la fusión de #226 y comprobar el estado de #225, #227 y #228
- Estado anterior: #226 en borrador, limpia, CI verde en `94423155`; el token de esta sesión no puede marcar como lista ni fusionar
- Cambio realizado: ninguno en el código. Fusión con commit de fusión, sin squash y sin borrar la rama
- Archivos modificados: este registro y `COMENTARIO_FUSION_226_PARA_PEGAR.md` (solo locales; no empujados a `correccion/ola0-tpv-2026-11-26` porque es la base de #228)
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [ ] Local
  - [ ] QA
  - [ ] Producción
  - [x] Repositorio (solo GitHub)
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas y resultado:
  1. El árbol de `6cfb55bf` es idéntico al de `94423155` (`8c0bdaa5`): lo probado en #226 (batería 354/354, PGlite 17/17, H-51 y H-52 en pantalla) es lo que queda en la base.
  2. #225: cabeza `6cfb55bf`, sin conflictos, borrador, base `release`. CI en curso: 22 correctas, 0 fallos, 17 pendientes al registrar.
  3. #227 intacta en `94423155`; la rama de #226 sigue en el remoto; #228 sin tocar (sigue con conflictos, base `correccion/ola0-tpv-2026-11-26`).
- Resultado: #226 fusionada correctamente. Puerta completa de #225 pendiente de que termine su CI
- Riesgos o incidencias: #225 aparece como `BLOCKED` hasta que termine el CI y se marque como lista; es lo esperado
- Decisiones pendientes: D2, D3, D5, D6 y D8
- Siguiente acción: revisar el CI final de #225 sobre `6cfb55bf`; ensayo de migraciones cuando haya copia con esquema de producción (D2)
- Responsable de la siguiente acción: Claude (CI); el usuario (D2 y demás decisiones)

## Registro de avance — 2026-11-29 10:00

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #225 (preparación del lanzamiento)
- Rama: `correccion/ola0-tpv-2026-11-26` (solo documentación local)
- Commit: sin empujar
- Objetivo: D2, opción C: informes de solo lectura `01` y `04` y historial de migraciones sobre producción, con la autorización expresa del usuario en el chat
- Estado anterior: sin lectura alguna de producción; riesgo de deriva de las 12 funciones sin comprobar
- Cambio realizado: ninguno en producción ni en el código. Solo `SELECT`s sobre `flqercbgpgmmfaakrwkc`
- Archivos modificados: `docs/rediseno/lanzamiento-produccion/RESULTADO_LECTURA_PRODUCCION_2026-11-29.md` (nuevo) y este registro
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [ ] Local
  - [ ] QA
  - [x] Producción (solo lectura)
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas y resultado: ver el archivo de resultado. Resumen: 12/12 funciones `LISTA_PARA_MIGRAR` (sin deriva); ninguna de las 20 consta en el historial (183 migraciones, última `20261112111632`, sin duplicados); `m03_server_aal2_gate` consta aplicada; privilegios por quitar: 3 filas sobre `clientes_empresa`; migración 1 anterior a la última del historial (`--include-all`)
- Resultado: **sin bloqueos por deriva**; falta el ensayo de las 20 en orden sobre una copia
- Riesgos o incidencias: los guiones se ejecutaron sin `begin read only;`/`rollback;` porque el conector devuelve solo la última sentencia (son un único `SELECT` cada uno). Huellas `md5` de las definiciones vivas para la vuelta atrás: `abc_c04_bloqueos_cierre 1788bf91…`, `abc_transicionar_linea_operativa 3de83015…`, `abc_c07d_emitir_checkout e4f92656…`, `abc_c07d_estado_configuracion_emision 710157fb…`, `abc_c07d_registrar_documento_fiscal 7bbdccd2…`, `abc_cancelar_pedido d1b92245…`, `abc_cerrar_cuenta_pagada 1da3bcf6…`, `abc_ensayar_cierre_sesion_caja 47664b9d…`, `abc_reservar_numero_documental 1b70abe5…`, `abc_resolver_emision_documental 7d72444b…`, `pm11_finalizar_creacion_cuenta_empleado 354cd375…`
- Decisiones pendientes: D2 (opción B, copia para el ensayo), D3, D5, D6 y D8
- Siguiente acción: decidir si se hace el ensayo B; el CI final de #225
- Responsable de la siguiente acción: el usuario (decisión); Claude (CI y ensayo)

## Registro de avance — 2026-11-29 10:24

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #226 (fusionada); limpieza de QA de la acta §11
- Rama: `docs/cierre-226-registro` (solo documentación)
- Commit: este registro
- Objetivo: limpieza de QA recomendada en la acta de la auditoría (§11), autorizada por el usuario en el chat
- Estado anterior: 82 cuentas abiertas en QA-A1; stock de «Agua 50 cl (QA)» en 54 (la acta decía 73); 3 notebooks de solo lectura; 4 cuentas de prueba (membresías 222 a 225) ya desactivadas
- Cambio realizado:
  1. Cuentas de prueba (punto 1): ya estaban desactivadas; no se tocó ninguna otra.
  2. Cuentas abiertas (punto 2): «Cerrar cuentas sin actividad» desde la interfaz con la sesión del usuario. Resultado del servidor: **ninguna cuenta se podía cerrar con seguridad**; siguen 82 abiertas (267,53 €), todas con pedido sin cobrar, dinero pendiente o reparto. Resolverlas una a una es decisión de quien conoce cada caso.
  3. Stock del agua (punto 3): **no se repuso**. La interfaz solo permite entradas por pedido de compra con proveedor (Compras está vacío) y la función de recepción exige un usuario con sesión; crear un proveedor y un pedido ficticios o escribir movimientos por SQL ensuciaría más la trazabilidad de QA que lo que arregla para un producto de prueba.
  4. Notebooks (punto 4): **no borrados**; el conector exige una confirmación que este cliente no soporta. Los borra el usuario en el panel de Supabase (ids `d74a43f4-c389-45c1-b365-e6a0620d107e`, `932cd704-cf01-4ee8-9230-20dab2162975`, `1e60c649-ec59-471e-a491-afb3d4541ad3`).
  5. Sesión y pendientes locales (puntos 5 y 6): no se tocan; el usuario pidió dejar la sesión abierta.
- Archivos modificados: este registro
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [ ] Local
  - [x] QA
  - [ ] Producción
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas y resultado: comprobación previa de cuentas abiertas (82; 79 anteriores al 26/11), de membresías y del stock; resultado del cierre leído en pantalla («No había ninguna cuenta que cerrar de forma segura. 82 siguen abiertas»)
- Resultado: limpieza segura hecha; quedan 3 puntos que decide o hace el usuario (notebooks, cuentas con pedido sin cobrar, stock del agua)
- Riesgos o incidencias: las filas `QA-EMP-A`, `QA-A1` y la membresía 22 se **dejaron activas** para no cerrar la sesión del usuario (al desactivarlas la aplicación la cierra sola). Hay que desactivarlas cuando el usuario lo indique
- Decisiones pendientes: D2 (ensayo B), D3, D5, D6 y D8
- Siguiente acción: el usuario borra los 3 notebooks; decidir qué hacer con las 82 cuentas abiertas; ensayo de migraciones
- Responsable de la siguiente acción: el usuario; Claude (ensayo)

## Registro de avance — 2026-11-29 11:15

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #225 (preparación del lanzamiento)
- Rama: `docs/cierre-226-registro` (solo documentación)
- Commit: este registro
- Objetivo: ensayo B de las migraciones sobre una copia con el esquema de producción, con la autorización expresa del usuario (volcado de solo esquema de producción con la CLI ya autenticada)
- Estado anterior: lectura de solo lectura de producción hecha (12/12 sin deriva); ensayo en orden sin hacer
- Cambio realizado: ninguno en producción ni en el código. Volcado de solo esquema (sin datos); la CLI creó un rol de acceso temporal en el arranque del volcado. Ensayo en Docker local
- Archivos modificados: `docs/rediseno/lanzamiento-produccion/ENSAYO_MIGRACIONES_LOCAL_2026-11-29.md` (nuevo) y este registro
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [x] Local
  - [ ] QA
  - [x] Producción (solo lectura y volcado de esquema)
- Migraciones aplicadas: ninguna en producción; en la copia local, las 20 nuevas más 5 de release
- Pruebas ejecutadas y resultado: copia fiel (11 huellas md5 idénticas a producción); 19 de 20 migraciones aplican; la 1 falla por `abc_cobros_no_venta` ausente en producción; con las 4 b06 antes, la 1 pasa; informe 01 tras migrar 12/12 `YA_APLICADA`; privilegios sobrantes 0
- Resultado: **hay un bloqueo de lanzamiento** (la migración 1) y un alcance mayor que las 20 (34 migraciones de release sin registro en producción)
- Riesgos o incidencias: ver el archivo del ensayo. `release` no se puede reproducir desde cero; el ensayo dependió del volcado
- Decisiones pendientes: qué hacer con la migración 1 (aplicar b06 a mano o sacarla del lanzamiento); clasificar las 34 migraciones sin registro; D3, D5, D6 y D8
- Siguiente acción: decidir sobre la migración 1 y clasificar las 34
- Responsable de la siguiente acción: el usuario (decisión); Claude (clasificación y nuevo ensayo)

## Registro de avance — 2026-11-29 11:29

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #225 (preparación del lanzamiento)
- Rama: `docs/cierre-226-registro` (solo documentación)
- Commit: este registro
- Objetivo: decisión del usuario sobre la migración 1: «aplicar b06 antes»; ensayo ordenado y paso 0 documentado
- Estado anterior: la migración 1 fallaba en la copia de producción por `abc_cobros_no_venta` ausente
- Cambio realizado: ninguno en producción ni en el código. Solo documentación del paso 0 y ensayo local
- Archivos modificados: `lanzamiento-produccion/README.md` (paso 0 y orden de uso), `VUELTA_ATRAS_POR_MIGRACION.md` (b06) y este registro
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [x] Local
  - [ ] QA
  - [ ] Producción
- Migraciones aplicadas: ninguna en producción; en la copia local, 4 b06 a mano y las 20 con la CLI
- Pruebas ejecutadas y resultado: volcado de producción cargado sin errores; 4 b06 sin errores; sin `--include-all` la CLI se niega («migraciones locales anteriores a la última del remoto»); con `--include-all` las 20 aplican en orden (exit 0); informe 01 12/12 `YA_APLICADA`; privilegios sobrantes 0; reaplicar b06 falla en voz alta (`ABC_F4_B06_PREFLIGHT_FALLO: tabla ya existe`)
- Resultado: **bloqueo de la migración 1 resuelto en ensayo** con el paso 0
- Riesgos o incidencias: los privilegios de tabla de la copia antes de migrar no reproducen los de producción (la copia local concede por defecto más privilegios); tras migrar, 0 sobrantes. La vuelta atrás de b06 no se ensayó. Quedan las otras 34 migraciones de release sin registro
- Decisiones pendientes: clasificar las 34 migraciones sin registro (incluida `pm10_recepcion_stock_atomica`); D3, D5, D6 y D8
- Siguiente acción: clasificar las 34; después, ventana de lanzamiento con orden expresa del usuario
- Responsable de la siguiente acción: Claude (clasificación); el usuario (decisión y orden de lanzar)

## Registro de avance — 2026-11-29 12:17

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #225 (preparación del lanzamiento)
- Rama: `docs/cierre-226-registro` (solo documentación)
- Commit: este registro
- Objetivo: clasificar las 34 migraciones de release sin registro en producción y ensayar el lanzamiento completo
- Estado anterior: 34 migraciones sin registro y sin clasificar; no se sabía qué haría `db push --include-all`
- Cambio realizado: ninguno en producción ni en el código. Lecturas de solo lectura en producción y ensayo en Docker local
- Archivos modificados: `lanzamiento-produccion/CLASIFICACION_34_MIGRACIONES_SIN_REGISTRO_2026-11-29.md` (nuevo) y este registro
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [x] Local
  - [ ] QA
  - [x] Producción (solo lectura)
- Migraciones aplicadas: ninguna en producción; en la copia local, 4 b06 a mano y 25 con la CLI
- Pruebas ejecutadas y resultado: 19 con todos sus objetos ya en producción; 1 necesaria (recepción de stock); 4 de delegación fiscal ausentes y usadas por la interfaz; 9 descartables; 1 de seguridad aparte. Ensayo con 228 archivos e historial simulado: aplica 25 sin errores tras resolver la versión duplicada `20261029200000`; informe 01 12/12; privilegios 0; solo faltan las 3 funciones de QA
- Resultado: plan de lanzamiento cerrado en papel (b06, reparar 29 versiones, resolver la duplicada, db push --include-all)
- Riesgos o incidencias: `db push` sin reparar el historial intentaría aplicar las 34; la versión duplicada bloquea la CLI; los cuerpos de las funciones de la clase A no se compararon uno a uno
- Decisiones pendientes: C (aplicar la delegación fiscal), E (política de lectura de empleados), renombrar el archivo duplicado en el repositorio, D3, D5, D6 y D8
- Siguiente acción: decisiones C y E; cambio de repositorio para la versión duplicada
- Responsable de la siguiente acción: el usuario (decisión); Claude (cambio de repositorio y nuevo ensayo si cambia el alcance)

## Registro de avance — 2026-11-29 12:41

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #225 (preparación del lanzamiento)
- Rama: `docs/cierre-226-registro` (solo documentación)
- Commit: este registro
- Objetivo: registrar la decisión del usuario sobre la delegación fiscal multiempresa
- Estado anterior: clase C pendiente de decisión (recomendada: aplicar)
- Cambio realizado: ninguno en producción ni en el código. Decisión: **se aplica** la delegación fiscal (`20261027110000`, `20261027111500`, `20261027113000`, `20261027114500`); el lanzamiento aplica 25 migraciones
- Archivos modificados: `CLASIFICACION_34_MIGRACIONES_SIN_REGISTRO_2026-11-29.md`, `lanzamiento-produccion/README.md` y este registro
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [ ] Local
  - [ ] QA
  - [ ] Producción
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas y resultado: las ya registradas del ensayo del lanzamiento completo (25 sin errores)
- Resultado: alcance del lanzamiento cerrado en 25 migraciones
- Riesgos o incidencias: sigue pendiente renombrar en el repositorio el archivo con la versión duplicada `20261029200000` (cambia el contenido de #225 y obliga a repetir su puerta)
- Decisiones pendientes: E (política de lectura de empleados, recomendado no aplicar ahora), cambio de repositorio de la versión duplicada, D3, D5, D6 y D8
- Siguiente acción: decidir E y autorizar el cambio de repositorio de la versión duplicada
- Responsable de la siguiente acción: el usuario

## Registro de avance — 2026-11-29 13:05

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #225 (preparación del lanzamiento); cambio propuesto en rama aparte
- Rama: `fix/migracion-version-duplicada-20261029` (código y pruebas) y `docs/cierre-226-registro` (documentación)
- Commit: `eb988e59` (cambio de nombre) y este registro
- Objetivo: resolver la versión duplicada `20261029200000` que atascaba la CLI y corregir el plan de reparación del historial
- Estado anterior: dos archivos con la versión `20261029200000`; plan de reparación calculado por nombre (29 versiones)
- Cambio realizado: `abc_p3c_contexto_productos_production_fix` pasa a `20261029204415` (la versión que registró producción), sin cambios de contenido; dos referencias de pruebas actualizadas. Plan corregido: la CLI compara por versión, así que hay que reparar **77 versiones** (102 sin registro por versión, de las que 25 se aplican)
- Archivos modificados: `supabase/migrations/20261029204415_abc_p3c_contexto_productos_production_fix.sql` (renombrado), `tests/cfg/f7-preflight-static-contract.mjs`, `tests/p3/p3c-client-contract.mjs`, `CLASIFICACION_34_MIGRACIONES_SIN_REGISTRO_2026-11-29.md`, `lanzamiento-produccion/README.md` y este registro
- Migraciones creadas, renombradas o eliminadas: 1 renombrada (sin cambio de contenido)
- Entorno afectado:
  - [x] Local
  - [ ] QA
  - [x] Producción (solo lectura)
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas y resultado: `f7-preflight-static-contract` y `p3c-client-contract` pasan; sin versiones repetidas; batería sin base de datos 354/354 (`NODE_ACTIVE_FAIL=0`, `INFRA_FAIL=0`, `ARBOL_LIMPIO_TRAS_EJECUCION=1`); `git diff --check` limpio
- Resultado: versión duplicada resuelta en la rama; falta fusionarla
- Riesgos o incidencias: al fusionarse cambia la cabeza de #225 y obliga a repetir su puerta; la lista de 77 versiones se calculó hoy y hay que recalcularla el día del lanzamiento. El token no puede abrir PR: lo abre el usuario con el enlace de comparación
- Decisiones pendientes: E (política de lectura de empleados, recomendado no aplicar), D3, D5, D6 y D8
- Siguiente acción: el usuario abre y fusiona el PR del cambio de nombre en `rediseno/f0-base-qa`; después, puerta completa de #225 sobre el commit resultante
- Responsable de la siguiente acción: el usuario (PR y fusión); Claude (puerta de #225)

## Registro de avance — 2026-11-29 13:29

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #229 (fusionado por el usuario) y #225
- Rama: `rediseno/f0-base-qa`
- Commit: `7e45fd9e` (fusión de #229; la rama de #229 no se borró)
- Objetivo: registrar la fusión del cambio de versión duplicada y comprobar la cabeza de #225
- Estado anterior: dos archivos con la versión `20261029200000`
- Cambio realizado: ninguno nuevo; fusión con commit de fusión hecha por el usuario en GitHub
- Archivos modificados: este registro
- Migraciones creadas, renombradas o eliminadas: 1 renombrada (ya fusionada)
- Entorno afectado:
  - [ ] Local
  - [ ] QA
  - [ ] Producción
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas y resultado: el árbol de `7e45fd9e` es idéntico al de `eb988e59` (`28052901`), así que la batería 354/354 con árbol limpio sigue siendo válida; 0 versiones duplicadas en `supabase/migrations`. #225: cabeza `7e45fd9e`, borrador, base `release`; CI en curso al registrar: 26 correctas, 2 neutrales, 0 fallos, 12 pendientes
- Resultado: versión duplicada resuelta en `rediseno/f0-base-qa`; falta el CI final de #225 sobre `7e45fd9e`
- Riesgos o incidencias: #225 aparece como BLOCKED hasta que termine el CI y se marque como lista (esperado)
- Decisiones pendientes: E (política de lectura de empleados, recomendado no aplicar), D3, D5, D6 y D8
- Siguiente acción: leer el CI final de #225; después, repetir el ensayo del lanzamiento con la lista de 77 versiones recalculada el día del lanzamiento
- Responsable de la siguiente acción: Claude

## Registro de avance — 2026-11-29 13:43

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #225
- Rama: `rediseno/f0-base-qa`
- Commit: `7e45fd9e` (sin cambios; solo este registro)
- Objetivo: leer el CI final de #225 sobre la cabeza tras fusionar #229
- Estado anterior: CI en curso (37 correctas y `node-y-postgres` pendiente)
- Cambio realizado: ninguno
- Archivos modificados: este registro
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [ ] Local
  - [ ] QA
  - [ ] Producción
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas y resultado: CI de #225 sobre `7e45fd9e`: **40 comprobaciones correctas, 2 neutrales (Netlify), 0 fallos, nada pendiente**; estado `CLEAN` y `MERGEABLE`; sigue en borrador con base `release`. Árbol idéntico al probado en local (batería 354/354, árbol limpio)
- Resultado: **puerta técnica de #225 cerrada en verde sobre `7e45fd9e`**
- Riesgos o incidencias: ninguna nueva. Esta puerta debe repetirse sobre la cabeza final si cambia el contenido de #225 antes del lanzamiento
- Decisiones pendientes: E (política de lectura de empleados, recomendado no aplicar), D3, D5, D6 y D8; pasar #225 a listo y fusionarla es decisión del usuario
- Siguiente acción: decisiones pendientes y planificar la ventana de lanzamiento (repetir el ensayo con la lista de 77 versiones recalculada ese día)
- Responsable de la siguiente acción: el usuario

## Registro de avance — 2026-11-29 23:00

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #225 (fusionado por el usuario a las 13:53 en `release`, junto con #227 dos segundos después)
- Rama: `release` (sin cambios de código); documentación en `docs/cierre-226-registro`
- Commit: `3509d901` (cabeza de `release` migrada); este registro
- Objetivo: arreglar el error de producción al abrir, a petición expresa del usuario («arréglalo», «permiso y tú»)
- Estado anterior: el cliente de #225 estaba publicado por Netlify desde las 13:53 pero la base de datos de producción no tenía las migraciones: 404 en `abc_apariencia_leer` y `mfa_politica_leer` y `relation private.mfa_politica does not exist` en los registros
- Cambio realizado: **escrituras en producción (`flqercbgpgmmfaakrwkc`) con autorización del usuario**: (1) paso 0: las 4 migraciones b06 aplicadas con el conector, cada una en su transacción y con su comprobación previa; (2) `supabase db push --include-all` desde una carpeta temporal que solo contenía las 25 migraciones pendientes más marcadores vacíos para las 57 versiones que producción ya tenía (sin tocar el historial de producción). Antes, copia de seguridad del esquema (1,7 MB) y simulación que listaba exactamente 25
- Archivos modificados: este registro
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [ ] Local
  - [ ] QA
  - [x] Producción
- Migraciones aplicadas: 4 b06 (registradas ya en el historial) y 25 con `db push` (`20261024070000` a `20261128160000`, incluida la delegación fiscal y la recepción de stock)
- Pruebas ejecutadas y resultado: `supabase migration list`: 0 pendientes y las 25 registradas (historial 208); informe 01: 12/12 `YA_APLICADA`; privilegios sobrantes 0; existen las 12 funciones que llama el cliente (`abc_apariencia_leer`, `mfa_politica_leer`, `registrar_entrada_stock`, `abc_registrar_propina_efectivo` y demás) y `private.mfa_politica`; sin 404 nuevos en la API tras la migración (el último, a las 22:52)
- Resultado: **causa corregida en el servidor; falta que el usuario confirme que abre**
- Riesgos o incidencias: **efecto secundario pendiente de decisión**: con la política de segundo factor vacía (`private.mfa_politica` sin filas), el segundo factor ya no se exige a nadie; antes se exigía a Propietario, Encargado y Cajero/a. Producción tiene una sola empresa activa (CHOCOLATERIA SAN GINES), su Propietario tiene factor verificado y hay 1 Encargado o Cajero/a. El alta de la política es el script `02b` (escribe; pendiente de autorización, D3). La copia de seguridad del esquema y el paso 0 están en `output/LA-Suite-Traspaso-QA/respaldos_produccion/`. Codex tiene otra copia de trabajo sobre el mismo problema (`codex/fix-mfa-prod-recovery-20261129`); no se tocó
- Decisiones pendientes: D3 (alta de la política de segundo factor, recomendado ya), E (política de lectura de empleados), D5, D6 y D8
- Siguiente acción: el usuario comprueba que producción abre; decidir D3
- Responsable de la siguiente acción: el usuario

## Registro de avance — 2026-11-29 23:11

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: #225 (ya en `release`)
- Rama: `docs/cierre-226-registro` (solo documentación)
- Commit: este registro
- Objetivo: seguir el error de producción tras la migración: sigue apareciendo «Verificación adicional requerida / No se pudo comprobar el segundo factor en el servidor»
- Estado anterior: base de producción migrada (25 migraciones) y verificada
- Cambio realizado: ninguno. Diagnóstico con la sesión del usuario iniciada en el panel del navegador (producción)
- Archivos modificados: este registro
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [ ] Local
  - [ ] QA
  - [x] Producción (solo lectura)
- Migraciones aplicadas: ninguna nueva
- Pruebas ejecutadas y resultado: servidor sano: tras la migración 0 errores en 354 llamadas, `abc_apariencia_leer` devuelve 200 y `mfa_politica_leer` devuelve 200 con `exigida_para_mi: false` para el Propietario; la sesión es aal2 (TOTP) y el factor está verificado; ejecutando uno a uno los pasos de `comprobarMfa` en la consola todos pasan, y llamar a `window.__m03ComprobarMfa()` a mano **hace desaparecer el bloqueo**. Aun así, en cada carga completa el bloqueo reaparece y **no se envía ninguna petición a `mfa_politica_leer`**: tras leer el perfil (`perfiles?select=rol,activo`, 200) la comprobación termina sin pedir la política, así que la excepción ocurre en el navegador antes de enviar. El script servido por Netlify es idéntico al del repositorio (sha256 `6ee8d84a…`)
- Resultado: **causa del lado servidor corregida; el bloqueo del cliente al cargar sigue sin resolver**
- Riesgos o incidencias: Codex tiene una corrección sin commitear en `Almacen-mfa-prod-recovery` (`codex/fix-mfa-prod-recovery-20261129`): ve la puerta de React, añade «Reintentar verificación» y cierre de sesión local y registra `MFA_CHECK_FAILED`. Su nota parte de que la base no tenía `mfa_politica_leer`, que ya no es cierto. No se tocó su copia. Mientras no se publique, el usuario no puede abrir producción sin que alguien relance la comprobación
- Decisiones pendientes: publicar el hotfix del cliente; D3 (alta de la política de segundo factor), E, D5, D6 y D8
- Siguiente acción: que Codex termine y publique el hotfix con esta información, y comprobar con la sesión real
- Responsable de la siguiente acción: el usuario y Codex; Claude (comprobación en producción)

## Registro de avance — 2026-11-29 23:24

- Responsable: Claude (cierre de #226 / #225)
- Sesión/agente: Claude Code · Sonnet 5.5
- PR: pendiente de abrir por el usuario (base `release`)
- Rama: `fix/mfa-gate-arranque-20261129`
- Commit: `96159a8d`
- Objetivo: arreglar el bloqueo «No se pudo comprobar el segundo factor» que reaparece en cada carga de producción
- Estado anterior: servidor de producción migrado y sano; el aviso de bloqueo se quedaba colgado tras un fallo pasajero del arranque
- Cambio realizado: `edge-auth-patch.js`: la comprobación reintenta un fallo (600, 1500 y 3500 ms) manteniendo la aplicación bloqueada («Comprobando el segundo factor…»); si persiste, error con «Reintentar verificación»; una comprobación superada por otra más reciente ya no puede dejar su aviso; un error al leer el perfil también se reintenta; se registra solo el tipo de error (`MFA_CHECK_FAILED`). Sigue fallando cerrado
- Archivos modificados: `edge-auth-patch.js`, `tests/rediseno/h53-mfa-gate-reintenta-contract.mjs` (nuevo), `tests/ci/manifiesto_clasificacion.json`, `.github/scripts/validar-manifiesto-ci.mjs`, `.github/workflows/puerta-ci-release.yml` (inventario 423, 406 activas, 355 en node)
- Migraciones creadas, renombradas o eliminadas: ninguna
- Entorno afectado:
  - [x] Local
  - [ ] QA
  - [ ] Producción
- Migraciones aplicadas: ninguna
- Pruebas ejecutadas y resultado: contrato H-53 (ejecuta el código real con documento y servidor simulados): pasa con el nuevo y **falla con el anterior en 8 comprobaciones** (el bloqueo queda para siempre tras un fallo pasajero); contratos M03 existentes pasan; batería sin base de datos 355/355 (`NODE_ACTIVE_FAIL=0`, `INFRA_FAIL=0`, `ARBOL_LIMPIO_TRAS_EJECUCION=1`); `git diff --check` limpio. La primera ejecución dio 354/355 por entorno (la copia nueva no tenía `node_modules` para construir la publicación de Netlify)
- Resultado: hotfix listo y probado en local; **no verificado todavía en producción**
- Riesgos o incidencias: la causa exacta de la excepción del arranque no se pudo capturar; la corrección actúa sobre el síntoma demostrado (ejecutar de nuevo la comprobación lo resuelve). Codex tiene cambios sin commitear en el mismo `edge-auth-patch.js` (copia `Almacen-mfa-prod-recovery`): al fusionar este PR conviene que los descarte o rebasee para evitar conflicto. El segundo factor del Propietario sigue sin exigirse (política vacía, D3)
- Decisiones pendientes: fusionar el PR a `release`; D3; E, D5, D6 y D8
- Siguiente acción: abrir y fusionar el PR; recargar producción y comprobar
- Responsable de la siguiente acción: el usuario; Claude (comprobación)

## 2026-11-30 — Hotfix #230 fusionado; causa real del bloqueo MFA y arreglo H-54

- Hecho: PR #230 (H-53, reintento de la comprobación) fusionado a `release` a las 04:41 UTC; producción ya sirve ese código. Al recargar con la sesión del usuario el aviso **seguía saliendo**: el reintento se agotaba y la comprobación fallaba en cada intento
- Causa raíz (capturada instrumentando `fetch` en la página): la barrera temprana post-reset de `reset-pruebas-preview.js` rechaza con `POST_RESET_BARRIER_BLOCKED` todo POST hacia Supabase salvo dos RPC de lectura (`obtener_generacion_instalacion`, `obtener_contexto_operativo`) hasta validar la instalación. `mfa_politica_leer` es de solo lectura pero va por POST, así que se cortaba al arrancar. En Deploy Preview la barrera está desactivada (`esPreviewQA`), por eso QA nunca lo mostró. Esto corrige la hipótesis anterior («excepción no capturada»)
- Arreglo H-54: se añade `mfa_politica_leer` a `rpcLecturaPermitido`. Contrato nuevo `tests/rediseno/h54-barrera-permite-politica-mfa-contract.mjs` (ejecuta el código real de la barrera): falla con el código anterior (B1) y pasa con el nuevo; comprueba que escrituras, tablas, nombres parecidos y `mfa_politica_guardar` siguen bloqueados
- Validación: batería sin BD 356/356, `NODE_ACTIVE_FAIL=0`, `INFRA_FAIL=0`, árbol limpio; manifiesto 424/407/node 356. Rama `fix/mfa-barrera-rpc-lectura-20261130` subida
- Resultado: listo para PR; **no verificado todavía en producción**
- Riesgos o incidencias: el cambio solo amplía la lista de lecturas permitidas con un RPC SECURITY DEFINER que no escribe
- Decisiones pendientes: fusionar el PR; D3; E, D5, D6, D8
- Siguiente acción: abrir y fusionar el PR a `release`; recargar producción y comprobar
- Responsable de la siguiente acción: el usuario; Claude (comprobación)

## 2026-11-30 — PR #231 (H-54) fusionado; producción abre correctamente

- Hecho: el usuario fusionó el PR #231 (`fix/mfa-barrera-rpc-lectura-20261130` → `release`, merge commit); a los pocos segundos producción servía `reset-pruebas-preview.js` con `mfa_politica_leer` permitido
- Verificación: el usuario abrió producción desde su móvil con su sesión (captura de las 15:20): la aplicación carga («Inicio», CHOCOLOYOS S.L · CHOCOLATERIA SAN GINES, Producción) **sin** la pantalla «Verificación adicional requerida». El panel del navegador de Claude quedó en la pantalla de inicio de sesión (la sesión se perdió al reiniciarse el panel), por lo que **no** se pudo medir con instrumentación en el panel; la comprobación se apoya en la captura del usuario
- Resultado: incidencia de arranque en producción resuelta (H-53 + H-54); servidor migrado el 29/11 y cliente corregido
- Riesgos o incidencias: el segundo factor del Propietario sigue sin exigirse (política vacía, D3). Codex conserva cambios sin commitear en `edge-auth-patch.js` (copia `Almacen-mfa-prod-recovery`) que conviene descartar
- Decisiones pendientes: D3 (activar segundo factor del Propietario, escritura en producción con autorización explícita); E, D5, D6, D8
- Siguiente acción: decidir D3
- Responsable de la siguiente acción: el usuario

## 2026-11-30 — Plan «puerta única de arranque»: Tarea 1 (contrato H-55)

- Hecho: plan en `docs/superpowers/plans/2026-11-30-puerta-unica-de-arranque.md`. Tarea 1 ejecutada: contrato `tests/rediseno/h55-arranque-contrato.mjs` + `tests/rediseno/fixtures/arranque-rpc.json` en la rama `test/arranque-contrato-20261130` (sin cambios en código de producción)
- Qué fija: orden exacto de los 13 scripts previos a `fuente.js`; únicos escritores de `__instalacionSyncPermitida`, `__modoPruebasQA` y `__nubeActiva`; clasificación de las 20 llamadas `rpc()` del arranque (3 permitidas en la barrera, 5 tras validar, 10 por el canal bootstrap, 2 a verificar), comprobada contra la barrera real con la protección activa
- Detecta: orden cambiado, barrera anterior a H-54 (reproduce el incidente de hoy: falla `mfa_politica_leer`) y un RPC nuevo sin clasificar. Las tres mutaciones fallan; el código actual pasa
- Validación: batería sin BD 357/357, `NODE_ACTIVE_FAIL=0`, `INFRA_FAIL=0`, árbol limpio; manifiesto 425/408/node 357
- Hallazgo (sin verificar): `p2_server_authority_capabilities` y `obtener_contexto_instalacion_ui` podrían llamarse antes de validar y la barrera los bloquea hoy; un comentario de `ui-context-bridge.js` dice que su RPC de contexto está permitida antes de la barrera, pero no está en la lista. Se comprueban en la Tarea 3 (ejecución) y se corrigen en la Tarea 4 si es real
- Resultado: lista para PR; **no verificado en producción** (no cambia producción)
- Decisiones pendientes: fusionar el PR de la Tarea 1; D3; E, D5, D6, D8
- Siguiente acción: abrir y fusionar el PR; después Tarea 2
- Responsable de la siguiente acción: el usuario (PR); Claude (Tarea 2)

## 2026-11-30 — PR #232 (H-55) fusionado; Tarea 2 del plan (H-56) lista

- Hecho: el usuario fusionó #232 (contrato H-55) a las 15:13 UTC. Tarea 2 en la rama `refactor/arranque-lista-lecturas-20261130`: módulo nuevo `puerta-arranque.js` (primer script de `index.html`) con `window.LaArranque` congelado (`registrarLecturaPermitida`, `rpcLecturaPermitido`, `instalacionValidada`); la barrera de `reset-pruebas-preview.js` consulta esa lista en vez de llevarla en una expresión regular. Si el módulo no carga, la barrera no permite ningún RPC (falla cerrada)
- Cambio respecto al plan: el módulo se llamaba `la-arranque.js`; el contrato `p01` trata todo `la-*` como capa visual del rediseño, así que se renombró a `puerta-arranque.js` (plan actualizado)
- Validación: contratos h54, h55, h56, hotfix-barrera-reset-local y p01 en verde; negativas detectadas (sin módulo, barrera cerrada; barrera anterior a H-54, h54 falla). Batería sin BD 358/358, `INFRA_FAIL=0`, árbol limpio; manifiesto 426/409/node 358
- Incidencia: `gh pr create` sigue rechazado por el token (`Resource not accessible by personal access token`); el PR lo crea el usuario
- Resultado: rama subida; **no verificado en producción**
- Siguiente acción: crear y fusionar el PR; recargar producción con sesión y comprobar
- Responsable de la siguiente acción: el usuario (PR); Claude (comprobación)

## 2026-11-30 — PR #233 (H-56) fusionado y verificado en producción

- Hecho: el usuario fusionó #233 a las 15:54 UTC. Producción sirve `puerta-arranque.js` y `index.html` lo carga primero
- Verificación sin sesión (panel del navegador): `window.LaArranque` existe y está congelado; `mfa_politica_leer` permitido; `crear_venta` bloqueado; sin pantalla «Verificación adicional requerida» en más de 8 s
- Verificación con sesión del Propietario (el usuario inició sesión en el panel; recarga completa, 9 s): entra directo al panel «Operación en vivo»; sin pantalla del segundo factor; `__instalacionSyncPermitida === true`; `mfa_politica_leer` salió a la red; ningún mensaje `POST_RESET_BARRIER_BLOCKED` en consola; una sola navegación (sin bucle de recargas)
- RPC que salieron a la red en el arranque: `mfa_politica_leer`, `obtener_generacion_instalacion`, `plataforma_mi_estado_password`, `plataforma_estado`, `obtener_contexto_operativo`, `obtener_estado_instalacion`, `obtener_contexto_instalacion_ui`, `p2_server_authority_capabilities`, `abc_obtener_pantallas_rol`, `pm13_corte_dia_operativo`, `abc_obtener_dia_operativo_local`, `abc_apariencia_leer`, `abc_listar_comandas_estacion`, `abc_listar_mapa_sala`
- Pista para la Tarea 3: los dos RPC «a verificar» (`obtener_contexto_instalacion_ui`, `p2_server_authority_capabilities`) llegaron al servidor en esta carga, así que con sesión se llaman después de validar o reintentan. Falta confirmar en la prueba de arranque si hay un primer intento bloqueado
- Observación: la consola muestra 6 errores de CSP «inline script»; `index.html` no tiene scripts en línea, así que parecen venir de la inyección de las herramientas del panel, no de la aplicación (sin confirmar)
- Resultado: **verificado en producción**
- Siguiente acción: Tarea 3 (prueba de arranque en ejecución, H-57)
- Responsable de la siguiente acción: Claude

## 2026-11-30 — Plan «puerta única de arranque»: Tarea 3 (prueba de ejecución H-57)

- Hecho: `tests/rediseno/h57-arranque-produccion-runtime.mjs` en la rama `test/arranque-runtime-h57-20261130` (commit `d5126025`, subida). Arranca en jsdom, con el host de producción y la barrera activa, los scripts reales del arranque en el orden de `index.html`; el cliente de Supabase simulado manda cada llamada por `window.fetch` (atraviesa la barrera). Sin cambios en código de producción
- Comprueba: E1 el Propietario entra sin aviso del segundo factor, ninguna lectura permitida rechazada, `mfa_politica_leer` llega antes de validar, como mucho la recarga única prevista y 0 recargas en la página recargada; E2 escritura antes de validar rechazada y después no; E3 validación caída: app bloqueada con «Reintentar comprobación», sin bucle, escrituras cerradas; E4 los dos RPC «a_verificar»
- Detecta: con la barrera anterior a H-54 falla en 6 comprobaciones y reproduce la pantalla del incidente («Verificación adicional requerida — Comprobando el segundo factor…»)
- Aprendido: la recarga única tras validar es intencionada (la barrera recarga una vez si el primer render leyó la copia local antes de validar, y deja un permiso de un solo arranque en sessionStorage)
- Hallazgos para la Tarea 4: (1) `p2_server_authority_capabilities` se rechaza si se pide antes de validar y cae al almacén antiguo, pero tras validar se lee del servidor (riesgo bajo); (2) `obtener_contexto_instalacion_ui`, respaldo de `ui-context-bridge.js` cuando la validación tarda más de 10 s, se rechaza siempre: el respaldo nunca llega al servidor aunque el comentario del código dice que está permitido. Falla cerrado, no inventa datos
- Validación: 5 ejecuciones seguidas en verde (~6 s); batería sin BD 359/359, `NODE_ACTIVE_FAIL=0`, `INFRA_FAIL=0`, árbol limpio; manifiesto 427/410/node 359
- Incidencia: `gh pr create` sigue rechazado por el token; descripción para pegar en `output/LA-Suite-Traspaso-QA/DESCRIPCION_PR_H57_PARA_PEGAR.md`
- Resultado: rama subida; no cambia producción
- Siguiente acción: crear y fusionar el PR; después decidir la Tarea 4 (registrar `obtener_contexto_instalacion_ui` como lectura permitida)
- Responsable de la siguiente acción: el usuario (PR); Claude (Tarea 4)

## 2026-11-30 — PR #234 (H-57) fusionado

- Hecho: el usuario fusionó #234 (prueba de arranque con la barrera activa) a las 17:44 UTC, merge `93c6cdc1`. No cambia producción: no requiere verificación con sesión
- Estado del plan «puerta única de arranque»: Tareas 1, 2 y 3 fusionadas. La Tarea 4 es opcional: registrar `obtener_contexto_instalacion_ui` como lectura permitida (respaldo de `ui-context-bridge.js` que hoy nunca llega al servidor)
- Siguiente acción: decidir la Tarea 4
- Responsable de la siguiente acción: el usuario

## 2026-11-30 — Plan «puerta única de arranque»: Tarea 4 (H-58)

- Hecho: rama `fix/arranque-contexto-ui-lectura-20261130` (commit `9e99b7ba`, subida). `puerta-arranque.js` registra `obtener_contexto_instalacion_ui` como lectura permitida antes de validar: el respaldo de `ui-context-bridge.js` (validación de más de 10 s y sin copia local) ya llega al servidor
- Comprobación previa en producción (solo lectura): `obtener_contexto_instalacion_ui` y `obtener_estado_instalacion` no contienen escrituras
- Pruebas primero: fixture reclasificada a `permitida_en_barrera`; h56 (de serie + `guardar_contexto_instalacion_ui` sigue bloqueado) y h57 (E4d llega al servidor, E4e responde las empresas confirmadas, E4f no deja copia local sin validar, E4g falla cerrado si el servidor no confirma). Fallaron antes del cambio y pasan después
- Decisión: se registra en `puerta-arranque.js` (lista única) y no desde `ui-context-bridge.js` como decía el plan, para que toda la lista se audite en un solo sitio
- `p2_server_authority_capabilities` no se toca: tras validar funciona y el rechazo previo no deja la app en el camino antiguo (h57 E4c)
- Validación: batería sin BD 359/359, `NODE_ACTIVE_FAIL=0`, `INFRA_FAIL=0`, árbol limpio; manifiesto OK
- Resultado: rama subida; **no verificado en producción**
- Siguiente acción: crear y fusionar el PR (descripción en `output/LA-Suite-Traspaso-QA/DESCRIPCION_PR_H58_PARA_PEGAR.md`); recargar producción con sesión y comprobar
- Responsable de la siguiente acción: el usuario (PR); Claude (comprobación)

## 2026-11-30 — PR #235 (H-58) fusionado y verificado en producción

- Hecho: el usuario fusionó #235 a las 18:09 UTC (merge `c8c9f73e`). Producción sirve `puerta-arranque.js` con `obtener_contexto_instalacion_ui` registrado
- Verificación sin sesión (panel del navegador): `obtener_contexto_instalacion_ui` permitido; `guardar_contexto_instalacion_ui` y `crear_venta` no permitidos; `LaArranque` congelado; consola sin `POST_RESET_BARRIER_BLOCKED` ni `MFA_CHECK_FAILED`
- Verificación con sesión (el usuario, al iniciar sesión): entra sin la pantalla «Verificación adicional requerida»; solo pide el código del autenticador. Es lo esperado: la cuenta del Propietario tiene un factor TOTP verificado desde el 11-12/11/2026 (consulta de solo lectura a `auth.mfa_factors`), y quien tiene factor inscrito completa el desafío en cada inicio de sesión
- Estado del plan «puerta única de arranque»: Tareas 1-4 fusionadas (#232, #233, #234, #235). Plan cerrado
- Resultado: **verificado en producción**
- Pendiente fuera del plan: D3 (revisar si basta con el factor ya inscrito o hay que exigirlo por política en `private.mfa_politica`), E, D5, D6, D8
- Responsable de la siguiente acción: el usuario (decidir D3)

## 2026-11-30 — Decisiones pendientes explicadas y recomendación experta

El usuario pidió explicación de cada pendiente y delegó la recomendación («actúa como experto»). Ninguna se ejecuta sin su autorización expresa cuando escribe en producción.

| Id | Qué es | Estado hoy | Recomendación |
|---|---|---|---|
| D3 | Política de segundo factor en el servidor (`private.mfa_politica`) | Vacía: el servidor no lo exige a nadie. El Propietario lo usa porque tiene TOTP inscrito (11/11); 1 Encargado o Cajero/a entra sin él (antes del 29/11 sí se le exigía) | Alta de la política «Propietario exige 2.º factor» con el script `02b` (escribe en producción: requiere autorización expresa). Encargado/Cajero/a en un segundo paso, avisando antes a esa persona |
| E | Migración `20261017185011` (lectura de `empleados` por cargo `PM13_PERSONAL_CONSULTAR`) | No aplicada. La app ya aplica esa regla en su adaptador | No aplicar ahora; endurecimiento pendiente con prueba por cargo |
| D5 | Contraseña inicial obligatoria (H-36) | Activa en el flujo de alta | Listar las cuentas con contraseña provisional pendiente y avisarlas antes de su próximo turno |
| D6 | QR fiscal en el ticket | Solo existe en QA (`abc_preparar_ticket_fiscal_qa`); producción muestra «El QR fiscal solo se prepara en QA» | Confirmar con el usuario si sus tickets deben llevar QR; si sí, es una pieza nueva a construir |
| D8 | Revisión humana de #225 y #226 | 0 revisiones humanas | El usuario revisa y aprueba (basta un vistazo) |

- Siguiente acción: autorización del usuario para D3 (Propietario)
- Responsable de la siguiente acción: el usuario

## 2026-11-30 — Pantalla Resultados: auditoría y propuesta implementada (H-59)

- Auditoría: `docs/rediseno/auditoria-resultados/AUDITORIA_PANTALLA_RESULTADOS_2026-11-30.md` (16 hallazgos, H1-H10, 12 criterios). Corrección tras implementar: el hallazgo 4 («0,00 € mientras carga») no aplica, porque la aplicación entera muestra su pantalla de carga hasta tener los datos (`if (!ready)` en `GestionAlmacen`); queda solo la parte de «sin ventas en el periodo»
- Hecho: rama `feat/resultados-propuesta-h59-20261130` (commit `602136d8`, subida). Resultado neto arriba con comparación en texto, local y hora, accesos de periodo recordados, fechas al revés bloqueadas, estado sin ventas con «Ver mes anterior», formato español, «Dónde se va el dinero», punto de equilibrio en palabras, gastos fijos en «Gestionar gastos» con «Deshacer», y gastos fijos prorrateados por mes natural
- Sin cambiar fórmulas: contratos pm09 LA-007, P12 y pm13 P06 en verde (P06 solo adapta la comprobación del formato del importe)
- Pruebas: `tests/rediseno/h59-resultados-contract.mjs` 33/33 (falla con el `fuente.js` de `release`); batería sin BD 360/360, `INFRA_FAIL=0`, árbol limpio; manifiesto 428/411/node 360
- Vista previa local con datos de ejemplo y capturas antes/después en `output/LA-Suite-Traspaso-QA/capturas-resultados/`
- Pendiente fuera de esta rama: que tocar una cifra abra su listado (necesita navegación entre pantallas)
- Resultado: rama subida; **no fusionada ni verificada en QA ni en producción**
- Siguiente acción: el usuario revisa las capturas y decide abrir el PR (descripción en `output/LA-Suite-Traspaso-QA/DESCRIPCION_PR_H59_PARA_PEGAR.md`) para verla en el Deploy Preview con datos de QA
- Responsable de la siguiente acción: el usuario

## 2026-11-30 — PR #236 (H-59) abierto; acceso de QA reactivado

- Hecho: el usuario abrió #236 (Resultados rehecha). CI 34 en verde y 2 omitidas por Netlify; el Deploy Preview `deploy-preview-236` sirve el bloque H-59
- Incidencia al probar en el Deploy Preview: «Instalación bloqueada de forma segura · Contexto empresarial incompleto». Causa (lectura en QA): la membresía 216 de la cuenta de QA del usuario (Propietario, «QA Empresa A, S.L.») estaba desactivada desde el 26/11/2026 17:57 UTC, el mismo segundo que la última sesión de otra cuenta de prueba de QA; `obtener_contexto_instalacion_ui` no encuentra acceso activo y lanza ese error. No lo causa #236
- Cambio en QA (autorizado por el usuario: «Reactiva»): `update public.membresias_usuario set activo = true where id = 216` (19:41 UTC). Comprobado: empresa activa y local activo resolubles para esa membresía. Vuelta atrás: `activo = false`
- Entorno afectado: QA (escritura de una fila). Producción: no
- Siguiente acción: el usuario recarga el Deploy Preview, revisa Resultados y decide si fusionar #236
- Responsable de la siguiente acción: el usuario

## 2026-11-30 — PR #236 (H-59): 8 arreglos visuales tras verlo en el Deploy Preview

- Origen: capturas del usuario en el Deploy Preview #236 (tema oscuro, datos de QA): bloque blanco forzado, cifras partidas en dos líneas, punto de equilibrio ilegible, porcentajes absurdos («−8937 %»), «sobre ventas» confuso, fila de gastos descolgada, botón de imprimir grande y sin disposición para pantallas grandes
- Causa raíz de las cifras partidas: `la-apariencia.css` fija con `!important` las clases `text-[19..28px]` al tamaño de título del tema, que pisaba cualquier ajuste en línea
- Hecho (commit en la rama del PR, subido): colores de papel solo en `@media print`; cifras con clases propias, números de ancho fijo y tamaño según el ancho de la tarjeta (`cqi`) y la longitud del texto, con respaldo fijo; punto de equilibrio con colores del tema y «N % cubierto»; diferencia en euros si la variación pasa del 200 % o cambia de signo; «X € de margen»; gastos fijos en tarjeta; botón «PDF» con nombre completo accesible; en pantallas grandes, cuatro cifras en fila, desglose y equilibrio lado a lado y ancho máximo de 1120 px
- Validación: H-59 ampliada a 46 comprobaciones (P11, P12, V1-V9, V3b, V3c); medido en vista previa local sin desbordes ni scroll horizontal a 320, 360, 430, 768, 1024 y 1280 px en tema claro y oscuro; batería sin BD 360/360, `INFRA_FAIL=0`, árbol limpio. Capturas en `output/LA-Suite-Traspaso-QA/capturas-resultados/` (5 a 8)
- Resultado: PR #236 actualizado; **no fusionado**
- Siguiente acción: el usuario recarga el Deploy Preview #236 y decide si fusionar
- Responsable de la siguiente acción: el usuario

## 2026-11-30 — Pantalla «Reportes y rotación»: auditoría y propuesta implementada (H-60)

- Auditoría: `docs/rediseno/auditoria-reportes/AUDITORIA_PANTALLA_REPORTES_2026-11-30.md` (13 hallazgos, H1-H10, criterios de aceptación)
- Hallazgo de fondo: el gasto por proveedor sumaba todo el histórico aunque la pantalla dijera «Últimos 90 días»; ahora son 90 días por defecto (agregado con `total90`) y «Todo» a elección
- Hecho: rama `feat/reportes-propuesta-h60-20261130`, apilada sobre la de #236 porque reutiliza `eurH59` y `fechaLargaH59`. Incluye cifras clave, listas en el móvil y tablas en pantallas anchas, estados con palabras, filtros de rotación con recuento, colores del tema en pantalla y de papel solo al imprimir, y botón «PDF». Los cálculos de margen, rotación y desviaciones no cambian
- Pruebas: `tests/rediseno/h60-reportes-contract.mjs` 36/36 (falla con el `fuente.js` de `release`); H-59 sigue en verde; medido sin desbordes ni scroll horizontal a 320, 360, 430, 768, 1024 y 1280 px en claro y oscuro; batería sin BD 361/361, `INFRA_FAIL=0`, árbol limpio; manifiesto 429/412/node 361
- Capturas antes y después en `output/LA-Suite-Traspaso-QA/capturas-reportes/`
- Resultado: rama subida; **sin PR, no verificada en QA ni en producción**
- Orden recomendado: fusionar primero #236 (Resultados) y después abrir el PR de H-60 a `release`, para que su diff solo contenga Reportes
- Responsable de la siguiente acción: el usuario

## 2026-11-30 — Revisión visual de Reportes (H-60) y arreglo de barras en Resultados (#236)

- Petición del usuario: «acuérdate de la parte visual también»; se repite con Reportes la revisión visual que se hizo con Resultados tras verlo en el móvil
- Hallazgos y cambios:
  - (1) En tema claro el fondo de las barras (`--c-line`) casi igualaba al relleno y todas parecían llenas. Pasa a `--c-accent-soft` en «Dónde se va el dinero», en el punto de equilibrio (commit `ec3f95c3` en la rama de #236, subido) y en «Gasto por proveedor»
  - (2) Los días de stock solo van en rojo cuando el producto se acaba
  - (3) «bien» pasa a texto discreto en vez de etiqueta de color
- Rama de H-60: incorpora la de #236 con un merge y añade la revisión (commit `c726b796`, subido); H-60 39/39, H-59 en verde, batería sin BD 361/361, `INFRA_FAIL=0`, árbol limpio
- Capturas: `output/LA-Suite-Traspaso-QA/capturas-reportes/` (6 y 7)
- Pendiente: el usuario revisa y fusiona #236; después se abre el PR de H-60 y se revisa en su Deploy Preview con datos de QA y con el móvil del usuario
- Responsable de la siguiente acción: el usuario

## 2026-11-30 — Impresión y PDF de Resultados (#236) y Reportes (H-60)

- Origen: los dos PDF que generó el usuario desde QA. En los dos había un hueco en blanco arriba, el informe se cortaba en la primera hoja, las tarjetas salían con sombras de pantalla y lo plegado («Cómo se calcula», «Ver pérdidas por tipo») no aparecía. En Reportes, además, la tabla salía en fichas sueltas que ocupaban mucho
- Causas:
  - La regla global de impresión de la app (pensada para tickets) oculta todo con `visibility:hidden`, que sigue ocupando sitio, y pone `overflow:hidden` en html/body/#root
  - `la-tablas-fichas.js` convierte las tablas en fichas por debajo de 760 px, y eso incluye el papel del móvil
  - En Reportes, esa misma regla de fichas volvía a mostrar la tabla de pantalla y la tabla salía duplicada
- Hecho:
  - `cssImpresionInformeH59(raiz)`, común a los dos informes: con `:has`, los contenedores crecen y dejan de recortar, lo que no es el informe sale del flujo, las tarjetas van planas con borde beige y se parten sin cortar filas, y las tablas siguen siendo tablas
  - `useImpresionInformeH59` despliega lo plegado en `beforeprint` y lo deja como estaba en `afterprint`
  - Resultados: cabecera impresa con periodo, «hasta hoy» y hora, sin repetir el periodo
  - Reportes: tablas de papel con todos los productos, anchos fijos (`colgroup` + `table-layout:fixed`) y números a la derecha
- Comprobación: PDF reales generados con Chrome sin interfaz, sobre una réplica de la app (cabecera, contenido con scroll, menú inferior, regla global de impresión y `la-tablas-fichas.js`). Antes, 1 página cortada con hueco arriba, como en los PDF del usuario. Después, Resultados en 2 páginas y Reportes en 3, completos. Los PDF están en `output/LA-Suite-Traspaso-QA/pdf-informes/`
- Pruebas: H-59 51/51 y H-60 45/45. Batería sin BD: rama de #236 360/360 y rama de H-60 361/361, `INFRA_FAIL=0`, árbol limpio. Subidas: #236 (`896b1e0a`) y H-60 (`924f6c9b`)
- Pendiente: que el usuario vuelva a generar el PDF desde su móvil en el Deploy Preview. Nota: el PDF del usuario salió en tamaño Carta (612×792); la app pide A4 (`@page size: A4`), pero en el móvil manda el tamaño que se elija en el diálogo de impresión

## 2026-11-30 — H-61: impresión en PDF de todas las pantallas, sin tocar el ticket

- Petición del usuario: «arréglalo para todos los archivos del programa que se puedan imprimir en PDF»
- Inventario: 7 pantallas con `.zona-impresion`
  - Informes: Resultados, Reportes, Inventario ciego (3 hojas), Saldo de almacén, APPCC (registro y cartel), Etiquetas y catálogo
  - Ticket de venta: `VentaRapida`, que marca `html.ticket-printing` y fija su altura con `--ticket-print-height`
- Decisión: arreglar la regla global de impresión (la causa) en vez de pantalla por pantalla; cubre también futuras pantallas imprimibles. Rama independiente de `release`: `fix/impresion-pdf-global-h61-20261130` (subida)
- Cambio: reglas con `:has` y `:not(.ticket-printing)` añadidas a la regla global, más el bloque `abrirDesplegablesImpresionH61`
  - Contenedores que crecen y no recortan; lo que no es el informe, fuera del flujo
  - Tarjetas planas; tablas como tablas, con cabecera clara (`--c-chrome` redefinido) y números a la derecha
  - Rejillas con sus columnas: el tema ponía una columna por debajo de 760 px, y el papel cuenta como estrecho
  - Ni filas ni etiquetas partidas entre páginas; cajas con `overflow` visibles enteras
  - Lo plegado se despliega al imprimir
- Comprobación con PDF reales de Chrome: la página de prueba pasa de 1 hoja cortada a 3 completas. El PDF del ticket es idéntico antes y después (comparado sin fechas)
- Pruebas: H-61 32/32 (falla en 14 con `release`); batería sin BD 360/360, `INFRA_FAIL=0`, árbol limpio. Unión de prueba con la rama de H-60: código sin conflictos, con H-59, H-60, H-61, LA-007, P12 y P06 en verde; solo chocan los contadores del manifiesto de CI
- PDF en `output/LA-Suite-Traspaso-QA/pdf-informes/`; descripción del PR en `output/LA-Suite-Traspaso-QA/DESCRIPCION_PR_H61_PARA_PEGAR.md`
- Pendiente: el usuario abre el PR y lo prueba desde el móvil en su Deploy Preview (sobre todo Etiquetas e Inventario ciego, que no se generaron con datos reales)

## 2026-11-30 — PR #238 (H-61): hueco arriba en el PDF del móvil corregido

- El usuario abrió #237 (Reportes) y #238 (impresión global). Al imprimir Resultados desde el móvil en el Deploy Preview de #238, el informe ya salía entero en 2 hojas y plano, pero seguía el hueco blanco arriba
- Causa: la carcasa real (`.la-orbita-shell`, `la-apariencia.css:200`) es una rejilla `grid-template-rows: 150px minmax(0,1fr) auto` con el contenido en `grid-row: 2`. Al ocultar la cabecera, la fila 1 quedaba vacía. La réplica anterior usaba una carcasa simplificada y no lo mostraba; se rehízo con las clases reales y se reprodujo
- Arreglo: al imprimir, los contenedores del informe pasan a `display:block` con `grid-row/grid-column:auto`
  - En la regla global de H-61: #238, commit `d66ed053`
  - En la regla propia de Resultados: #236, commit `fd14c19b`, para que valga aunque #236 se fusione antes
  - Reportes (#237) lo hereda con un merge
- Comprobado con PDF de Chrome usando la carcasa real: sin hueco. El PDF del ticket sigue idéntico
- Pruebas: H-61 con A2b y H-59 con P13b. Batería sin BD 360/360 en #238 y en #236, `INFRA_FAIL=0`, árbol limpio
- Pendiente: el usuario vuelve a imprimir desde el móvil en el Deploy Preview de #238 (elegir A4 en el diálogo)

## 2026-11-30 — Orden de fusión: #236/#237/#238 antes que #228 (recomendación)

- Pregunta del usuario: ¿conviene fusionar antes #228, que hace Codex?
- Situación de #228, medida:
  - Borrador, con base `rediseno/f0-base-qa`, no `release`. 70 commits, 71 archivos y 8 migraciones (cargos y permisos, arqueo por denominaciones, autoridad del terminal). Codex lo actualizó por última vez a las 22:12 UTC
  - `f0-base-qa` va 14 commits por detrás de `release` y 0 por delante: le faltan los hotfixes de producción H-53 a H-58
  - Solapes con #236, #237 y #238:
    - No toca Resultados, Reportes, la regla global de impresión ni el agregado de proveedores
    - Sí comparte los contadores del manifiesto de CI y `fuente.js` en otras zonas
    - Añade una pantalla nueva con `.zona-impresion` (informe de caja/arqueo)
- Recomendación: **no esperar a #228**
  - Fusionar #236 → #237 → #238 en `release`, que son cambios acotados y probados
  - #228 sigue su propio camino: decisión D1, revisión aparte por cambiar el modelo de permisos y ventana de migraciones en producción
- Cuando #228 esté listo, Codex debe:
  - (1) Llevar `release` a su rama o retarget a `release`
  - (2) Resolver los contadores del manifiesto
  - (3) Añadir su pantalla imprimible nueva a `ESPERADAS` en `tests/rediseno/h61-impresion-global-contract.mjs` (C1 lo exigirá a propósito); esa pantalla ya se beneficia de la regla global de H-61
  - (4) Pasar la batería completa
- Responsable de la siguiente acción: el usuario (fusionar #236)

## 2026-11-30 — PR #236 (H-59, Resultados) fusionado

- Hecho: el usuario fusionó #236 a las 22:27 UTC (merge `50d56c46`). Producción sirve el bloque `RESULTADOS (H-59)` al primer intento
- Comprobación en el panel, sin sesión: la app carga, `LaArranque` presente, sin «Verificación adicional requerida». En consola solo sale el aviso de CSP «inline script», que viene de la inyección de las herramientas del panel, no de la app. La pantalla Resultados con sesión la revisó el usuario en el Deploy Preview de #236/#237
- #237 (Reportes) queda MERGEABLE/CLEAN y su diff se reduce a 8 archivos, solo de Reportes
- #238 (impresión) queda en conflicto por los contadores del manifiesto de CI, como se esperaba. Se resuelve después de fusionar #237, para hacerlo una sola vez
- Siguiente acción: el usuario fusiona #237; después Claude resuelve los contadores de #238

## 2026-12-01 — PR #237 (H-60, Reportes) fusionado; #238 puesto al día

- Hecho: el usuario fusionó #237 a las 22:29 UTC del 30/11 (merge `57706503`). Producción sirve el bloque `REPORTES (H-60)` al primer intento
- #238: merge de `release` en `fix/impresion-pdf-global-h61-20261130` (`0e3aa1e2`). Solo chocaban los contadores del manifiesto de CI y se resolvieron tomando los de `release` y sumando H-61: manifiesto 430/413/node 362. El código se unió sin conflictos
- Validación sobre el código unido: H-59, H-60 y H-61 en verde; batería sin BD en curso antes de subir
- Batería sin BD sobre `0e3aa1e2`: 362/362, `NODE_ACTIVE_FAIL=0`, `INFRA_FAIL=0`, árbol limpio; H-59, H-60 y H-61 PASS. Subido a #238
- Siguiente acción: el usuario fusiona #238; después Claude comprueba producción

## 2026-12-01 — PR #238 (H-61, impresión en PDF) fusionado

- Hecho: el usuario fusionó #238 a las 04:43 UTC (merge `b92732ef`). Producción sirve los tres bloques (`RESULTADOS (H-59)`, `REPORTES (H-60)` e `IMPRESION INFORMES (H-61)`), el último al segundo intento
- Con esto queda cerrada la mejora de Resultados, Reportes e impresión (#236, #237 y #238 en `release`) y el plan «puerta única de arranque» (#232 a #235)
- Verificación en el Deploy Preview de #238 (usuario, móvil): el PDF de Resultados sale en A4, sin hueco arriba, completo y con tarjetas planas. **No verificado en producción con sesión**: en el panel de Claude solo se llega a la pantalla de acceso
- Pendiente: que el usuario imprima en producción Resultados, Reportes, Etiquetas, Inventario ciego, APPCC y Saldo de almacén, y un ticket de venta, y confirme
- Pendientes de decisión, sin cambios: D3 (política de segundo factor), E, D5, D6 y D8
- Pendiente de Codex: #228 (nota en `output/LA-Suite-Traspaso-QA/NOTA_PARA_CODEX_PR228.md`)
