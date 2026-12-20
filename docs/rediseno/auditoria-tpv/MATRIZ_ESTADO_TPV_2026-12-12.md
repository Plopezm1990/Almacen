# Matriz de estado de la auditoría de Servicio y TPV · 12/12/2026

**Qué es este documento.** El estado de cada hallazgo de la auditoría del TPV (H-01 a H-52) y de las comprobaciones que quedan, a partir de los documentos del repositorio. Sustituye como resumen a las tablas de estado de noviembre, pero no las corrige: esos documentos siguen siendo la evidencia.

**Actualización del 17/12/2026.** D6 decidido: adaptador VERI*FACTU propio; no se factura a negocios reales hasta completar el programa. Fase 1 (núcleo sin conexión: huella oficial, XML, SOAP y respuesta) terminada en la rama `claude/determined-noether-ezmebw` ([fase 1][d6f1]). Ni QA ni producción se han modificado.

**Actualización del 15/12/2026.** El PR #256 está fusionado en `release` (`fe1fefcd`) y publicado: el `fuente.js` de producción coincide con `release`. Las migraciones PM-2 ya estaban en producción desde el 13/12 (fila «Pago mixto»).

**Actualización del 14/12/2026.** Filas P-01, P-02, E-1, F1-01, F1-04/F1-05, H-24, H-35, H-47, pago mixto, C-04, H-39, H-44 y H-01/H-12 puestas al día con los documentos de cada fase, la web pública de producción y consultas de solo lectura a QA. No se ha consultado la base de producción.

**Cómo se ha hecho.** Solo lectura: documentos de la rama `release` en `fe58d221` y de la cabeza del PR #245 en `0b840af9`, y estado de los PR y del CI leído en GitHub el 12/12/2026. **No se ha consultado ningún servidor**, ni QA ni producción, y no se ha cambiado código ni datos.

## 1. Situación de partida (comprobada el 12/12/2026)

| Elemento | Estado |
|---|---|
| PR #226 (correcciones de la auditoría) | Fusionado en `rediseno/f0-base-qa` el 29/11 |
| PR #225 (`rediseno/f0-base-qa` → `release`) | Fusionado el 29/11 |
| PR #227 (solo vista previa) | Figura como fusionado el 29/11 (mismo head que #226) |
| PR #242 (cargos y permisos) y #243 (navegación) | Fusionados en `release` el 01/12 y el 05/12 |
| PR #244 (selector de caja física) | **Publicado con el PR #250** (13/12); cerrado sin fusionar porque su contenido ya estaba en `release`. Probado con varias cajas en 1440/1024/390 px ([Fase 2](FASE_2_SELECTOR_CAJAS_QA_A2_2026-12-13.md)) |
| PR #245 (tarjeta simulada QA-A2) | **Publicado con el PR #250** (13/12; GitHub lo marca como fusionado). Contiene #244 ([Fase A](FASE_A_REVISION_PR244_PR245_2026-12-13.md)) |
| Migraciones de las correcciones | Las 14 de la auditoría (`20261126120000` … `20261128160000`) están en `supabase/migrations` de `release` |
| `20261130190000_abc_f5_c04_final_hardening` | Excluida de `release` a propósito ([promoción F5][promo]). **Resuelto el 20/12:** su contenido entró en producción el 12/12 dentro de B1 con el permiso corregido, y la prueba `tests/rediseno/b3-lectura-caja-rls-pglite-contract.mjs` comprueba la lectura de caja como `authenticated` (punto B3 de la lista del 100 %) |

**Producción: comprobada en la Fase 0 (solo lectura, 12/12/2026; ver [cierre de la Fase 0][fase0]).** Las frases «producción no se ha tocado» de los documentos de noviembre **ya no describen el estado actual**:

- las 20 migraciones de #225/#226 están **aplicadas** en producción y todos los parches de las correcciones están puestos;
- la web de producción sirve `release` en `fe58d221` (publicada el 05/12);
- **pero la base de producción no tiene cuatro funciones de la promoción F5 que esa web llama**, ni la migración A-02;
- **no hay ninguna política de segundo factor** (D3) y el único Propietario no tiene factor inscrito;
- no hay emisión fiscal configurada (D6).

**QA-A1 debe permanecer intacta.** Todas las pruebas que quedan se planifican en QA-A2.

## 2. Leyenda

| Estado | Significado |
|---|---|
| **Corregido y probado** | Hay cambio de código o de servidor y una prueba en QA con sesión real (o en el navegador con el código real) que lo demuestra |
| **Corregido pero falta prueba** | El cambio existe y tiene contrato o prueba de ejecución, pero falta la prueba real que se indica |
| **Requiere corrección** | Falta el cambio, o el cambio deja un límite que hay que corregir |
| **Decisión de producto pendiente** | No se puede avanzar sin que decidas |

Los recuentos de cuentas de noviembre (85, 89, 90, 83, 82…) son históricos: **no son cifras actuales**.

## 3. Matriz

### 3.0 Producción y hallazgos nuevos (añadido tras las Fases 0 y 1)

| Id | Estado | Situación | Prueba que lo demuestra | Límite que queda | Siguiente paso |
|---|---|---|---|---|---|
| P-01 | **Resuelto** (12/12) | La web llamaba a funciones F5 que la base de producción no tenía | Bloques B1 y B2 aplicados en producción el 12/12 con autorización ([igualar QA y producción](igualar-qa-prod/LEEME_ENSAYO_IGUALAR_QA_PRODUCCION_2026-12-12.md)); revisión de salud del 13/12 sin errores ([revisión](igualar-qa-prod/REVISION_SALUD_PRODUCCION_2026-12-13.md)) | No se ha vuelto a consultar producción el 14/12 | — |
| P-02 | **Resuelto** (12–13/12) | `abc_cerrar_cuenta_pagada` no sellaba la venta fiscal en producción | Hoy la función de producción sella (`locked_at=now()`), aplicada con B1 sin borrar H-48; las 8 ventas antiguas se sellaron el 13/12 ([sellado](SELLADO_VENTAS_PRODUCCION_2026-12-13.md)) | — | — |
| E-1 | **Resuelto** | La reapertura de cierres podía quedar abierta a cualquier Cajero/a | Producción conserva `ABC_CIERRE_REABRIR` (decisión de B1); en QA, `abc_reabrir_cierre_provisional` exige `ABC_CIERRE_REABRIR` (comprobado el 14/12, solo lectura) | — | — |
| P-03 | **Decisión de producto pendiente** (D3) | Producción no tiene ninguna política de segundo factor; el único Propietario no tiene factor inscrito | Informe 02 ([Fase 0][fase0], §5) y **comprobación de solo lectura del 15/12**: `private.mfa_politica` sin filas; 2 membresías activas (Propietario y Encargado), ninguna con factor; 3 usuarios en total y **1 factor TOTP verificado de un usuario sin membresía** en ninguna empresa. Esto explica que la revisión del 13/12 dijera «la verificación en dos pasos ya está en uso»: hay un factor, pero no es del Propietario | Dar de alta la política antes de inscribir el factor dejaría fuera al Propietario | Inscribir primero el factor **en la cuenta que tiene la membresía de Propietario** y después ejecutar el 02b, con autorización |
| P-04 | **Decidido el 17/12** (D6): adaptador VERI*FACTU propio, con envío directo a la AEAT; no se factura a ningún negocio real hasta completar el programa | Producción comprobada el 17/12 (solo lectura): esquema C07-D presente, 0 configuraciones, 0 adaptadores, 0 series, 0 documentos, entidad fiscal simulada sin NIF | Informe 03 ([Fase 0][fase0], §6); [análisis y fase 1][d6f1] | H-38/H-38b no actúan en producción hasta la fase 6 | Fase 1 terminada; fase 2 (cadena oficial en la base de datos) escrita y probada en PGlite, **aplicada en QA el 17/12** (sin filas hasta la próxima venta; QA-A1 intacto) ([fase 2][d6f2]); fase 3 (envío al entorno de pruebas) escrita y probada, **aplicada y desplegada en QA el 18/12**; el mismo día la AEAT de pruebas registró la primera factura (CSV recibido, aceptada con el aviso 2004 de fecha) tras la fase 3b (fabricante de pruebas y reenvío); fase 3c: panel «VERI*FACTU (pruebas)» en Fiscalidad y AEAT, probado en el navegador (venta → panel → envío aceptado sin avisos, CSV recibido); fase 4: envío automático tras cada venta, **aplicado en QA el 18/12** y probado en el navegador (venta del TPV aceptada por la AEAT en ~1,5 s sin pulsar nada; queda desactivado); fase 5: subsanación y anulaciones, **aplicada en QA el 18/12** y probada en el navegador (la AEAT de pruebas aceptó una subsanación y una anulación); fase 5b: incidencias (marca, reintentos y avisos en el panel y en el TPV) y exportación en XML oficial, **aplicada en QA el 18/12** y probada en el navegador (reenvío tras un corte simulado aceptado con la marca de incidencia; XML exportado válido); paso 6a: QR tributario del ticket a partir del registro VERI*FACTU, **aplicado en QA el 18/12**; el QR leído del ticket lo encontró el cotejo de la AEAT de pruebas; paso 6b: declaración responsable (art. 15) por versión, inmutable y con PDF, **aplicada en QA el 18/12** (solo declaraciones de pruebas con datos ficticios; producción sin declarar); QA-A1 intacto ([fase 3][d6f3], [fase 4][d6f4], [fase 5][d6f5], [fase 5b][d6f5b], [6a][d6f6a], [6b][d6f6b]) |
| F1-06 | **Corregido y aplicado en QA y producción** (13/12) | Venta rápida sin cocina (12/12) y, desde el 13/12, **los avisos de cocina ya no bloquean el cierre** (migración `20261213110000`, opción 1) | QA-A2: sesión `e47042fe` bloqueada por 5 avisos de cocina y cerrada tras la limpieza ([Fase 2](FASE_2_SELECTOR_CAJAS_QA_A2_2026-12-13.md)); contrato PGlite 31/31; en QA la sesión de A1 ya no se bloquea por sus 17 avisos ([Fase 3](FASE_3_H29_H35_H47_2026-12-13.md)) | Los cobros pendientes siguen bloqueando en todo el local (criterio prudente) | — |
| F1-01 | **Corregido y publicado** (15/12, PR #256) | Catálogo filtrado por local y aviso que no tapa controles; además, la Cajero/a ya no ve el TPV vacío al entrar sin caché | Codex en el preview con la Cajero/a de QA-A2 (`213d9d15`) ([corrección](CORRECCION_PM5_F1-01_F1-04_F1-05_2026-12-13.md)) | La primera lectura con la empresa «pendiente» sigue para otras claves | — |
| F1-02 | Datos de QA (P3) | El terminal sembrado «QA terminal A2» no tiene un UUID estándar y el navegador bloquea las cuentas abiertas con él | Primer intento de H-37 ([Fase 1][fase1], §4) | Producción: UUID estándar | Incluir en la limpieza de QA (cambiar de terminal o desactivarlo) |
| F1-04 / F1-05 | **Corregidos y publicados** (15/12, PR #256; F1-04b incluido) | Textos comprensibles para la Cajero/a; «Cancelar pedido» solo con permiso efectivo | Codex en el preview (`213d9d15`, `231377e2`, `b5bca5db`) ([corrección](CORRECCION_PM5_F1-01_F1-04_F1-05_2026-12-13.md)) | **F1-04b** (historial del descuento con códigos internos): corregido en el PR #256 (ronda 6) y visto por Codex en `9f93f2be` | — |

### 3.1 Cobro, documento fiscal y caja

| Id | Estado | Corrección aplicada | Prueba que lo demuestra | Límite que queda | Siguiente paso |
|---|---|---|---|---|---|
| H-38 (P1) | Corregido y probado | Emisión por la capacidad de cobro, con marca de transacción; primitivos de numeración cerrados | Cajero/a real en QA: FACTURA TPV n.º 46 ([H-38][h38]) | Parche puesto en producción; allí no hay emisión configurada (fila P-04) | D6 |
| H-38b | Corregido y probado | Bloqueo `VENTAS_SIN_DOCUMENTO` en el cierre (solo con la emisión VALIDADA o ACTIVA) y botón «Emitir documento pendiente» | Botón en QA: FACTURA n.º 52 ([navegador][nav]); bloqueo en QA-A2 ([selector][sel]) | El botón no prepara el QR fiscal | D6: decidir el QR en producción |
| H-24 (P1) | Corregido y probado | El arqueo muestra el esperado de `abc_previsualizar_arqueo_caja` | 13,37 € en QA-A1 ([navegador][nav]); 0,99 € y 0,00 € en QA-A2 ([selector][sel], [tarjeta A2][a2]) | «Otras ventas» sigue siendo informativo. El resumen de tarjeta llegó con #245, publicado con #250 el 13/12 | — |
| H-23 / L-08 | Corregido y probado | «Cerrar cuenta pagada» emite el documento | Venta mixta en QA: FACTURA n.º 53 ([navegador][nav]); tarjeta en QA-A2: documentos n.º 2 y n.º 3 ([tarjeta A2][a2]) | La venta mixta de la auditoría y la venta `a4543959…` del 25/11 siguen sin documento | Incluirlas en la limpieza de QA (decisión) |
| H-27 cobro | Corregido y probado | Aprobar y rechazar la tarjeta simulada desde la pantalla (A1); simulador aislado para QA-A2 en #245 | QA-A1 ([navegador][nav]); QA-A2: aprobación, rechazo y reintento ([tarjeta A2][a2]) | Simulador A2 sin migración, solo QA; la convivencia con trabajadores de pago activos **no está demostrada** ([README del simulador][a2readme]) | No usar el simulador con trabajadores activos |
| H-27b reembolso con tarjeta | **Corregido y publicado** (13/12, PR #252) | Función solo de QA `abc_qa_a2_resolver_reembolso` (QA-A2, Propietario, solo cobros del simulador A2) y botones «Aprobar/Rechazar reembolso simulado (QA)» | PGlite 53/53; contrato `qa-a2-tarjeta-simulada`; navegador en QA-A2: un reembolso CONFIRMADO, otro RECHAZADO, bloqueos del cierre `[]` ([H-27b](CORRECCION_H-27b_REEMBOLSO_TARJETA_QA_A2_2026-12-13.md)) | QA-A1 y Bizum siguen sin simulador de reembolso | — |
| Pago mixto efectivo + tarjeta | **Probado y publicado** (13/12, PR #255) | — | **QA-A2 con sesión**: efectivo + tarjeta aprobada (2,97 €) y efectivo + tarjeta rechazada + efectivo con cambio (1,98 €); arqueo 2,98 € sin diferencia, C12 APTO y sesión CERRADA_FINAL ([pago mixto](PAGO_MIXTO_TARJETA_QA_A2_2026-12-13.md)). PM-1 a PM-4 publicados con el PR #255. **Migraciones `20261213120000` y `20261213130000` aplicadas en producción el 13/12** (20:48–20:49 UTC, con autorización); comprobado de nuevo el 15/12, solo con lectura: huellas iguales a las de QA (`ee991d31…`, `8ba3974b…`, `4eb14b86…`), 1196 zonas y la función nueva solo para usuarios con sesión | La venta rápida en efectivo de una sola operación aún no se ha usado en producción (0 operaciones el 15/12). PM-5 publicado con el PR #256 | — |
| H-48 | Corregido y probado | Los pagos RECHAZADO y CANCELADO dejan de impedir el cierre de la cuenta | QA-A1 ([navegador][nav]); reintento tras rechazo en QA-A2 ([tarjeta A2][a2]) | — | — |
| H-49 | Corregido y probado | Cancelar el último pedido cancela un cobro sin dinero y cierra la cuenta | PGlite (32); **desde la pantalla en QA-A2**: cobro preparado sin pagos (corte de red en `abc_iniciar_cobro`), el Encargado/a cancela y la cuenta queda CERRADA, el checkout CANCELADO y la venta provisional CANCELADA ([Fase 1][fase1]) | El Cajero/a ve «Cancelar pedido» sin poder usarlo (F1-05) | — |
| H-26 | Corregido y probado | Cada bloqueo del cierre se explica con una frase | La pantalla explicó «venta cobrada sin documento» y los efectos pendientes en QA-A2 ([selector][sel]) | — | — |
| H-25 | Corregido y probado | Acceso «Cerrar caja» desde el arqueo | QA-A1 ([olas 3-5][qa345]) | Es un acceso directo: el cierre sigue en Cocina y comandas | — |
| H-35 | **Corregido y publicado** (13/12, PR #250) | Neto con devolución **y** reembolso; sin «Anular venta» si está reembolsada del todo | Contrato H-35 (falla con el código anterior) ([Fase 3](FASE_3_H29_H35_H47_2026-12-13.md)) | El límite de 1000 filas no se aplica (una sola fila); `B8428C` es una venta nunca cerrada de QA | — |
| H-05 | Corregido y probado | «Devolver anticipo» sobre `revertir_pago_encargo` | QA-A1: un único reverso y repetición sin duplicar ([olas 3-5][qa345]) | Sin devolución parcial; las señales en efectivo no entran en el arqueo ([ola 4][ola4]) | Decisión D-05 (sección 4) |
| F2-01 | **Corregido y publicado** (13/12, PR #251) | Sin estado confirmado por el servidor, la cabecera del cierre dice «estado sin confirmar desde este terminal» en vez de «ABIERTA» | Prueba de pantalla H38B/H24: F2-01a a F2-01c (F2-01c falla con el código anterior) ([Fase 2](FASE_2_SELECTOR_CAJAS_QA_A2_2026-12-13.md)) | — | — |
| F2-02 | **Corregido y publicado** (13/12, PR #251) | El bloqueo `EFECTOS_PENDIENTES` dice «Hay un cobro o un reembolso con tarjeta pendiente de respuesta del proveedor de pagos.» Desde la migración de cocina solo lo causan `PROVIDER_COBRO` y `PROVIDER_REEMBOLSO` | Prueba de pantalla H38B/H24: C1, C3 y F2-02a | — | — |
| Aviso CSP en consola | **No es un fallo de la app; se deja así** (13/12) | Netlify añade a la página publicada, para los navegadores, su insignia (`/.netlify/scripts/hud?variant=public`). Esa insignia monta un marco `srcdoc` con un script en línea, y nuestra CSP (`script-src 'self'`) lo bloquea. Resultado: la insignia no aparece y la consola muestra el aviso | Playwright 13/12: el iframe lo crea `/.netlify/scripts/hud:478`; la infracción es `script-src-elem` en un documento `about:srcdoc`. Ningún archivo nuestro tiene scripts en línea | No relajar la CSP: dejaría pintar a un tercero sobre el TPV | Si molesta el aviso, ocultar la insignia desde Netlify (la cuenta no es gratuita, así que se puede ocultar) |
| Selector de caja (#244) | **Corregido, probado y publicado** (13/12, PR #250) | Apertura con `cajaId` explícito; cajas ocupadas no seleccionables | Contrato C01; QA-A2: apertura, cobro, arqueo y cierre definitivo; **varias cajas en ordenador, tablet y móvil** ([Fase 2](FASE_2_SELECTOR_CAJAS_QA_A2_2026-12-13.md)) | Tarjeta con otros cobros a la vez, sin probar (no bloquea) | — |
| Impresora y KDS físicos | Corregido pero falta prueba | Entrega a un archivo de ensayo (`file sink`) | Recibos con SHA-256 ([selector][sel], [tarjeta A2][a2]) | **No prueba ninguna impresora ni KDS físico**; la comanda antigua no tiene el evento `COMANDA_ENTREGA_CONFIRMADA` | Fase 1: prueba con un dispositivo real, si existe |

### 3.2 Venta rápida y cuentas

| Id | Estado | Corrección aplicada | Prueba que lo demuestra | Límite que queda | Siguiente paso |
|---|---|---|---|---|---|
| H-37 | Corregido y probado | `abc_completar_venta_rapida` con el permiso de cobro | **Cajero/a real en QA-A2**: «Venta rápida completada · PAGADA»; venta fiscal CERRADA y sellada; entrada de caja en la sesión ([Fase 1][fase1]) | Cada venta rápida deja un efecto de cocina que bloquea el cierre (F1-06) | Ver F1-06 |
| H-20 | Corregido y probado | Si el envío falla, se cancela el pedido y se conserva el carrito | En QA-A2, un pedido sin ruta se canceló antes del cobro ([selector][sel]) | No consta que se comprobara el carrito conservado | — |
| H-21 / H-42 | Corregido y probado | Cancelar el último pedido cierra la cuenta | QA-A1 ([navegador][nav], [H-22][h22]) | — | — |
| H-22 | Corregido y probado | `enviarPedidoA05` devuelve la cuenta; la venta rápida pasa a Sala | QA-A1 ([H-22][h22]) | Ir a Sala es una decisión de diseño | — |
| H-28 | Corregido y probado | «Cerrar cuentas sin actividad», solo Propietario y Encargado del local | Pantalla en QA ([H-28/H-29][h28]); después, 2 cuentas más ([registro][registro]) | Las cuentas con un pedido sin cobrar no se cierran solas | Decisión D-28 |
| H-29 | **Cerrado por decisión** (D-29, 13/12) | Guardado reanudable e idempotente; restos recogidos por H-28 | Lote L2 y revisión del código ([Fase 3](FASE_3_H29_H35_H47_2026-12-13.md)) | — | — |
| H-30 | Corregido y probado | «Mostrar operaciones de cuenta» se recuerda | Con recarga completa en QA ([olas 3-5][qa345]) | — | — |
| H-47 | **Corregido y publicado** (D-47 opción A, 13/12, PR #250) | «Deshacer reparto» para quien puede repartir (mismo criterio que «Mover producto») | Contrato H-47 (B3 y B3b fallan con el código anterior) ([Fase 3](FASE_3_H29_H35_H47_2026-12-13.md)) | — | — |
| H-50 | Corregido y probado | Un reparto sobre una línea cancelada deja de retener la cuenta | Transacción en QA ([H-50][h50]); desde la pantalla cerró la cuenta de prueba ([registro][registro]) | Las filas `ACTIVO` sobre líneas canceladas siguen existiendo | — |
| H-41 | Corregido y probado | Mensaje según el cargo | **Camarero/a real**: «Tu cargo no puede ver la lista de cuentas abiertas de este local. Las mesas con cuenta se abren desde «Sala y mesas»» ([Fase 1][fase1]) | — | — |
| H-51 | Corregido y probado | Mensaje según el estado real del pago | QA ([registro][registro]) | — | — |
| H-52 | Corregido y probado | El historial se refresca tras cobrar | QA ([registro][registro]) | — | — |
| Dos terminales (C-04) | Corregido y probado | Sin cambio (las versiones esperadas ya existían) | QA-A2: segundo terminal vinculado a la misma sesión y cobrando en ella ([Fase 1][fase1]) | — | — |

### 3.3 Descuentos y políticas

| Id | Estado | Corrección aplicada | Prueba que lo demuestra | Límite que queda | Siguiente paso |
|---|---|---|---|---|---|
| H-39 | Corregido y probado | «Máximo 0 %» significa «sin descuentos»; la pantalla avisa de las combinaciones que no funcionan | Prueba de ejecución (5) ([ola 1][ola1]) y **Codex con un Propietario/a en el preview del PR #256** ([corrección](CORRECCION_PM5_F1-01_F1-04_F1-05_2026-12-13.md)) | — | — |
| H-44 | **Corregido y probado** (14/12) | El valor se envía en su forma más corta | En el servidor con las identidades reales y **en pantalla por Codex** en el preview del PR #256: solicitud del 10 % de la Cajero/a con máximo 5 %, aprobación del Propietario y aplicación (0,09 €); política original restaurada ([corrección](CORRECCION_PM5_F1-01_F1-04_F1-05_2026-12-13.md), ronda 6) | — | — |
| H-43 | Corregido y probado | La pantalla avisa de las líneas en borrador | **QA-A2**: «Esta cuenta tiene 1 producto en borrador (sin enviar)…» en el panel de descuento ([Fase 1][fase1]) | El caso de la línea recibida por reparto no se repitió | — |
| H-45 | Corregido y probado | Solo se guardan las políticas que cambian | QA ([ola 2][ola2]) | — | — |

### 3.4 Datos locales y equipo compartido

| Id | Estado | Corrección aplicada | Prueba que lo demuestra | Límite que queda | Siguiente paso |
|---|---|---|---|---|---|
| H-19 (P1) | Corregido y probado | `historialRespaldos` pasa a ser solo del dispositivo | Sesión real: ninguna petición al servidor ([cierre de olas][olas]) | Causa probable, no demostrada; los datos del «modo local» de la misma cuenta se siguen sincronizando | Decisión D-19 |
| H-40 | Corregido y probado | Borrador y pendientes del TPV apartados por cuenta | Navegador con el código real y dos cuentas simuladas ([cierre de olas][olas]) | En `localhost`, no en la vista previa | — |
| H-31 | Corregido y probado | El pendiente se compara con la lista completa del servidor | QA ([cierre de olas][olas]) | — | — |
| H-46 | Corregido y probado | Reintento automático de la comprobación (4 intentos) | Contratos (41/41) y **navegador**: Cajero/a con pendiente local → cerrar sesión → Encargado/a, sin «Instalación bloqueada» ([Fase 1][fase1]) | El pendiente del usuario anterior sobrevive al cierre de sesión y se resuelve con el siguiente (raíz de H-19) | D-19 |
| H-32 | Corregido y probado (mensaje) | Mensaje comprensible sin red | **Corte real** (navegador sin conexión): mensaje claro a los 7,2 s; al volver la red el reintento cobra una sola vez ([Fase 1][fase1]) | La espera se puede acortar más | Fase 3 (tiempo de espera) |

### 3.5 Servidor, seguridad y entorno

| Id | Estado | Corrección aplicada | Prueba que lo demuestra | Límite que queda | Siguiente paso |
|---|---|---|---|---|---|
| H-04 / H-18 | Corregido y probado | Encargos y pagos de encargos solo de lectura; sin TRUNCATE ni escritura en `stock_estado` | QA: `42501` en escritura directa ([ola 2][ola2]); producción: 0 privilegios sobrantes ([Fase 0][fase0]) | — | — |
| H-06 | Corregido y probado | 15 funciones de QA volcadas en `supabase/qa-only` (md5 igual a QA) | Contrato ([H-06][h06]) | `qa-card-worker` sin volcar; vale regalo, ticket por correo y tipo de negocio solo existen en QA | Decisión D-06 |
| H-17 | Corregido y probado | Las empresas nuevas nacen con la política de Propietario | Transacción en QA ([ola 2][ola2]) | Producción sin ninguna política de segundo factor (fila P-03) | D3 |
| H-33 | Corregido y probado (configuración) | Las 11 llamadas Edge leen el origen configurado | Una llamada en QA ([ola 2][ola2]); **vista previa**: `NUBE_URL` es QA, una llamada a producción queda bloqueada (`QA_BLOCKED_PRODUCTION_SUPABASE`) y las cinco funciones existen en QA ([Fase 1][fase1]) | Las funciones no se ejecutaron una a una (envían notificaciones o analizan documentos) | Opcional: prueba con datos preparados |
| H-34 | Corregido y probado | «Anular venta» solo para Propietario y Encargado | **Cajero/a y Camarero/a reales**: sin botón y con el aviso; el Encargado/a sí lo ve ([Fase 1][fase1]) | Mismo patrón pendiente en «Cancelar pedido» (F1-05) | — |
| H-36 | Corregido y probado | Las cuentas nuevas quedan con la contraseña inicial pendiente | Alta real ([ola 2][ola2]) y **cambio completo en QA-A2**: «Elige tu contraseña», la marca desaparece y se entra con la nueva ([Fase 1][fase1]) | No marca cuentas existentes (D5) | D5 |
| H-14 | Descartado | — | Servidor de QA (hallazgos) | — | — |

### 3.6 Modo caja e interfaz (referencia «doble banda»)

| Id | Estado | Corrección aplicada | Prueba que lo demuestra | Límite que queda | Siguiente paso |
|---|---|---|---|---|---|
| H-01 / H-12 | Corregido y probado | Una sola acción naranja según el estado | QA: «Guardar pedido» naranja de 64 px ([olas 3-5][qa345]); **QA-A2 13/12**: «Cobrar» neutro con el ticket vacío y «F9 · Guardar pedido» como única acción naranja ([QA 13/12](VERIFICACION_MODO_CAJA_QA_H-07_2026-12-13.md)); **QA-A2 14/12**: «Cobrar» en naranja con una cuenta con saldo (Codex, ronda 6 de la [corrección](CORRECCION_PM5_F1-01_F1-04_F1-05_2026-12-13.md)) | — | — |
| H-02 | Corregido y probado | El aviso de sincronización no se solapa | QA ([olas 3-5][qa345]) | — | — |
| H-03 | Corregido y probado | Capas como diálogos; F2, F9 y el escáner se ignoran con una capa abierta | **QA-A2, modo caja**: `role="dialog"` y `aria-modal`; F2, F9 y un escaneo no añaden nada; Escape devuelve el foco ([Fase 1][fase1]) | «Escaneo + Intro» pulsa el botón enfocado de la capa y la cierra (sin añadir producto) | — |
| H-08, H-09, H-10, H-11, H-13 | Corregido y probado | Contraste, paginación de categorías, «Salir» visible en móvil, tarjetas compactas, sin botón de tema | Navegador en `localhost` a los cuatro tamaños ([ola 3][ola3]) y **QA-A2 con sesión a 1440, 1024, 390 y 320 px** ([QA 13/12](VERIFICACION_MODO_CAJA_QA_H-07_2026-12-13.md)): página sin desplazar, 4 productos por página en móvil, flechas de 44 × 44, «Salir» a la vista, texto oscuro sobre naranja, sin emoji | Sin comparación píxel a píxel con la [referencia][ref] (sí de estructura y medidas) | — |
| H-16 | Corregido y probado | Columnas por el ancho real; nombre en dos líneas | QA a 1440 y 390 px ([olas 3-5][qa345]) | — | — |
| H-15 | Corregido y probado | Avisos en la tarjeta y en el ticket; pendiente «Piso por reponer» | QA: cuadra con el libro de stock ([olas 3-5][qa345]) | El pendiente no se apaga al reponer; no se permite vender por encima del stock total | — |
| H-07 · aplicación | **Corregido y probado** | El modo caja sigue la [referencia oficial «doble banda»][ref] (decidida el 26/11; imágenes de [ordenador](../referencias/modo-caja-doble-banda/a-ordenador.png), [tablet](../referencias/modo-caja-doble-banda/a-tablet.png) y [móvil](../referencias/modo-caja-doble-banda/a-movil.png)). Las desviaciones que encontró la auditoría están corregidas: H-01/H-12, H-02, H-03, H-08 a H-11, H-13 y H-16 (filas de arriba) | Las de esas filas y la **comprobación en QA-A2 con sesión a los cuatro tamaños** ([QA 13/12](VERIFICACION_MODO_CAJA_QA_H-07_2026-12-13.md)); contrato `tests/rediseno/tpv-caja-orbita-contract.mjs` | **H07-V1**: el contador de unidades de la tarjeta salía recortado («1,0») en modo caja; corregido, visto en la vista previa con sesión de QA-A2 a los cuatro tamaños y **publicado (PR #253, 13/12)**. Diferencia visual D-H07-1 (modo y categoría activos en naranja): decidido gris, corregido y publicado (PR #254). Límite de H-01/H-12 | — (de H-07 solo queda la maqueta externa, T-DOC-01) |
| H-07 · maqueta externa | **Pendiente (solo documental)** | — | — | La maqueta Órbita (`LA-Suite-rediseno/dist`, pantalla `tpv-01`) está **fuera de este repositorio** y sigue mostrando catálogo a la izquierda y ticket a la derecha. **No afecta al funcionamiento del TPV**: no es código de la aplicación. Mientras tanto vale la regla escrita en [equivalencias](../EQUIVALENCIAS_PESTANAS_ORBITA_2026-11-25.md#modo-caja-del-tpv-decidido-el-26112026): `tpv-01` = TPV normal; modo caja = «doble banda» | Tarea documental **T-DOC-01** (sección 6), cuando haya acceso a la maqueta |

## 4. Decisiones de producto pendientes

| Id | Pregunta | Recomendación |
|---|---|---|
| D-47 | ¿Exigir `ABC_REPARTO_REVERTIR` también en el servidor? | Sí, si devolver un reparto debe ser más restringido que repartir. Requiere una función nueva y una migración (seguir el [criterio QA ↔ producción][p2sec]) |
| D-H07-1 | En modo caja, ¿el modo y la categoría activos van en naranja o en gris como en la [referencia][ref]? | **Decidido el 13/12: gris.** Aplicado solo en el modo caja de Órbita (regla de `la-apariencia.css`, marca `v101-20261213`, y categoría activa en `fuente.js`); la categoría conserva su franja de color. Contrato en `tpv-caja-orbita-contract`. **Visto en la vista previa del PR #254 con sesión de QA-A2** (1440, 1024 y 390 px: modo y categoría en gris con texto `rgb(241,243,246)`, ningún botón naranja con el ticket vacío y solo «Guardar pedido» con una línea; el TPV normal sigue con la categoría en naranja). **Publicado (PR #254, 13/12)** |
| D-PM-1 | Tras cobrar, si se cerraba la pantalla antes de emitir el documento fiscal, este quedaba pendiente hasta el cierre de caja. ¿Avisar o emitir en el servidor? | **Resuelta en la pantalla (13/12, PR #255):** aviso antes de salir, el pago se ve al confirmarse y el documento pendiente se emite solo al volver a abrir el TPV. Emitir en el servidor queda como mejora opcional, ya no imprescindible |
| D-05 | ¿Devolución parcial del anticipo? ¿Deben entrar las señales en efectivo en el arqueo? | Primero llevar al arqueo el cobro de la señal y su reverso; la devolución parcial, después |
| D-06 | ¿Vale regalo, ticket por correo y tipo de negocio pasan a migraciones reales? | Solo si van a producción; hasta entonces, mantenerlos en `qa-only` |
| D-19 | ¿Qué hacer con los datos del «modo local» al entrar con sesión? | Pedir confirmación antes de subirlos |
| D-28 | ¿Pantalla para resolver una a una las cuentas con un pedido sin cobrar? | Sí: cobrar o anular desde una lista; sin cierre automático |
| D3, D5 | Segundo factor de las empresas existentes y contraseña inicial | Adoptadas el 28/11; falta ejecutarlas o confirmarlas ([plan][plan]) |
| D6 | Emisión fiscal y QR en producción | **Decidida el 17/12: opción B** (VERI*FACTU propio); fases 1 a 5 de 6 hechas en la rama; la 2 aplicada y probada en QA el 17/12 (venta de prueba en QA-A2 deshecha al final; QA necesita un NIF válido para encadenar) ([fase 2][d6f2]); la 3 (envío al entorno de pruebas de la AEAT) aplicada en QA el 18/12 y probada de punta a punta: la AEAT de pruebas registró la primera factura con CSV; panel de pruebas en Fiscalidad y AEAT probado en el navegador ([fase 3][d6f3]); la 4 (envío automático tras cada venta) aplicada y probada en QA el 18/12 ([fase 4][d6f4]); la 5 (subsanación y anulaciones) aplicada y probada en QA el 18/12 ([fase 5][d6f5]); la 5b (incidencias y exportación) aplicada y probada en QA el 18/12 ([fase 5b][d6f5b]); fase 6: paso 6a (QR tributario del ticket desde el registro) aplicado en QA el 18/12 y cotejado con la AEAT de pruebas («Encontrada») ([6a][d6f6a]); paso 6b (declaración responsable versionada, con PDF) aplicado en QA el 18/12 y probado con datos ficticios ([6b][d6f6b]); paso 6c (identidad del sistema desde la configuración; productor persona física) aplicado en QA el 18/12 y aceptado por la AEAT de pruebas ([6c][d6f6c]); decisión 2 (opción A, certificado de cada negocio) el 19/12; paso 6d partes 1 a 5 (barreras de producción con el interruptor apagado, pantalla del administrador, QR y envío automático de producción, cadena solo para negocios activados y exportación) aplicadas y probadas en QA el 19/12 ([6d][d6f6d]); plan para llevar el motor a producción preparado y ensayado en una copia local; envío por un tercero investigado (apoderamiento, sin cambios en el programa); paquete del motor aplicado en producción el 19/12 con autorización, todo apagado y comprobado; trabajador `verifactu-worker` desplegado en producción el 19/12; dirección del trabajador y clave pública guardadas en Vault de producción el 19/12 (envío automático configurado, interruptor apagado); programa publicado en producción el 20/12 (`release` `220a4246`, interruptor apagado); en la comprobación del 20/12, el administrador real no tenía forma de llegar a la tarjeta de producción. Por eso la sección pasa a la consola de la plataforma: hecha, aplicada en QA y publicada en producción el 20/12 (`release` `8669c971`, interruptor apagado). El 20/12 el propietario la comprobó con el administrador real: todo apagado. El 20/12 se añadió la forma de escribir los datos fiscales reales de la entidad y marcarla como real (paso 6d, parte 7): hecha, aplicada en QA y publicada en producción el 20/12 (`release` `c861ee0e`, todo apagado). Lista de lo que falta: [pendiente](../../plan-maestro/PENDIENTE_PARA_EL_100_2026-12-20.md). Siguiente: decisión 3 (primer negocio real) |
| Limpieza de QA | Cuentas de prueba, cuentas abiertas, ventas sin documento, stock del agua y notebooks | Decidir qué se limpia, sin tocar QA-A1 hasta que lo autorices |

## 5. Fases

Cada fase termina con un documento `CIERRE_FASE_N_TPV_<fecha>.md` en esta carpeta, con lo hecho, la evidencia, lo que no se pudo hacer y el estado de QA al terminar. **Ninguna fase fusiona un PR ni publica en producción sin tu autorización específica.**

| Fase | Contenido | Necesita de ti | Salida |
|---|---|---|---|
| **0 · Estado real** (solo lectura) | **Cerrada el 12/12/2026** ([cierre][fase0]): informes 01, 02, 03 y 04 en producción, comparación de definiciones con QA, despliegue de Netlify y cifras actuales de QA | — | Filas P-01 a P-04 |
| **0b · Ensayo de F5 en una copia** | **Ensayo local hecho el 12/12/2026** ([ensayo][ensayo-f5]): 71/71 comprobaciones; hallazgos E-1 y E-2; P1 y P2 preparadas como migraciones `20261212110000` y `20261212100000`, con contratos; vuelta atrás comprobada. Queda opcional el ensayo general en un proyecto restaurado desde la copia de seguridad | Autorización para crear (y borrar después) el proyecto restaurado | Filas P-01, P-02 y E-1 |
| **1 · Pruebas reales en QA-A2** | **Cerrada el 12/12/2026** ([cierre][fase1]): 9 superadas (H-37, H-34, H-41, H-36, H-03, H-49, H-43, H-46 y dos terminales), 2 con límite (H-32 tiempo, H-33 llamada a llamada) y 2 pendientes de un Propietario/a (H-39, H-44). Hallazgos nuevos F1-01 a F1-06. Cuentas de prueba restauradas; la sesión de caja de QA-A2 queda en cierre provisional por F1-06 | Decidir F1-06; un Propietario/a para H-39 y H-44 | Filas actualizadas y filas F1-* |
| **2 · Capturas del selector y del modo caja** | Varias cajas elegibles en QA-A2; capturas a 1440 × 900, 1024 × 768 y 390 × 844 comparadas con la [referencia «doble banda»][ref] | Autorización para crear y desactivar cajas temporales en QA-A2 | Capturas fiables y comparación |
| **3 · Correcciones** | Causa de H-29; límites de H-35; resolvedor del reembolso con tarjeta (H-27b, solo QA-A2); tiempo de espera de H-32 | Revisión de cada propuesta antes de escribir migraciones | Cambios con contrato que falle con el código anterior |
| **4 · Decisiones** | D-47, D-05, D-06, D-19, D-28, D3, D5, D6, limpieza de QA | Tus decisiones | Decisiones escritas y, si procede, más trabajo para la Fase 3 |
| **5 · Publicación** | Fusionar #244 y #245, y aplicar en producción lo que corresponda | **Autorización específica en cada paso** | Acta de lanzamiento |

**Reglas para las migraciones.** Nada de `db push`, `migration repair` ni reaplicaciones automáticas para igualar historiales. Se compara la definición viva (md5 de `pg_get_functiondef` y permisos), no el nombre de la migración. Las diferencias más restrictivas de producción se conservan. No se crean en producción objetos que solo tienen sentido en QA ([criterio P2-SEC][p2sec]). El simulador de QA-A2 no va a `supabase/migrations`.

## 6. Tareas documentales independientes

No cambian la aplicación ni la base de datos. Se hacen cuando haya acceso a lo que necesitan.

| Id | Tarea | Necesita | Hecho cuando |
|---|---|---|---|
| T-DOC-01 (de H-07) | Actualizar la maqueta Órbita externa (`LA-Suite-rediseno/dist`): añadir una pantalla «modo caja» con la doble banda, partiendo de las imágenes de [ordenador](../referencias/modo-caja-doble-banda/a-ordenador.png), [tablet](../referencias/modo-caja-doble-banda/a-tablet.png) y [móvil](../referencias/modo-caja-doble-banda/a-movil.png), o como mínimo rotular `tpv-01` como «TPV normal, no modo caja». Decidido el 13/12/2026 seguir sin conectar el ordenador | Acceso al ordenador o la copia donde está la maqueta | La maqueta deja de contradecir la [referencia][ref]; se anota aquí y en la fila «H-07 · maqueta externa» |

[olas]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/CIERRE_OLAS_0_1_2_2026-11-27.md
[nav]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/VERIFICACION_NAVEGADOR_OLA1_Y_H-48_2026-11-27.md
[qa345]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/VERIFICACION_QA_OLAS_3_4_5_2026-11-27.md
[h38]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/CORRECCION_H-38_EMISION_DEL_COBRO_2026-11-26.md
[h27]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/CORRECCION_H-27_H-23_TARJETA_SIMULADA_Y_DOCUMENTO_2026-11-27.md
[h22]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/CORRECCION_H-22_ENVIAR_PEDIDO_Y_COBRO_2026-11-27.md
[ola1]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/CORRECCION_OLA1_COBRO_Y_VENTA_2026-11-27.md
[ola2]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/CORRECCION_OLA2_SEGURIDAD_2026-11-27.md
[ola3]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/CORRECCION_OLA3_MODO_CAJA_2026-11-27.md
[ola4]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/CORRECCION_OLA4_DECISIONES_2026-11-27.md
[ola5]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/CORRECCION_OLA5_RESTO_2026-11-27.md
[h06]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/CORRECCION_H-06_FUNCIONES_QA_VERSIONADAS_2026-11-27.md
[h28]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/CORRECCION_H-28_H-29_CUENTAS_SIN_ACTIVIDAD_2026-11-27.md
[h35]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/CORRECCION_H-35_HISTORIAL_REEMBOLSOS_2026-11-27.md
[h47]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/CORRECCION_H-47_DESHACER_REPARTO_2026-11-27.md
[h50]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/CORRECCION_H-50_REPARTOS_DE_LINEAS_CANCELADAS_2026-11-27.md
[sel]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/SELECTOR_CAJA_QA_2026-12-10.md
[a2]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/auditoria-tpv/TARJETA_QA_A2_2026-12-11.md
[a2readme]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/supabase/qa-only/qa-a2-card/README.md
[ref]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/rediseno/REFERENCIA_MODO_CAJA_DOBLE_BANDA_2026-11-26.md
[p2sec]: https://github.com/Plopezm1990/Almacen/blob/0b840af9886e8ddde662bee566c85cc6d763fffd/docs/plan-maestro/P2_EDGE_SECURITY_CANDIDATE.md
[plan]: https://github.com/Plopezm1990/Almacen/blob/fe58d221575d09d123f832e29d018702ff50dfd7/docs/rediseno/PLAN_CIERRE_PR225_PR226_2026-11-28.md
[registro]: https://github.com/Plopezm1990/Almacen/blob/fe58d221575d09d123f832e29d018702ff50dfd7/docs/rediseno/REGISTRO_AVANCE_CIERRE_PR225_PR226.md
[promo]: https://github.com/Plopezm1990/Almacen/blob/fe58d221575d09d123f832e29d018702ff50dfd7/docs/plan-abc/F5_PROMOCION_RELEASE_2026-12-01.md
[fase0]: CIERRE_FASE_0_TPV_2026-12-12.md
[lanz]: https://github.com/Plopezm1990/Almacen/tree/fe58d221575d09d123f832e29d018702ff50dfd7/docs/rediseno/lanzamiento-produccion
[ensayo-f5]: ENSAYO_MIGRACIONES_F5_2026-12-12.md
[fase1]: CIERRE_FASE_1_TPV_2026-12-12.md
[f106]: F1_06_VENTA_RAPIDA_SIN_COCINA_2026-12-12.md
[d6f1]: ../../plan-maestro/D6_VERIFACTU_PROPIO_FASE1_2026-12-17.md
[d6plan]: ../../superpowers/plans/2026-12-17-verifactu-fase1-nucleo.md
[d6f2]: ../../plan-maestro/D6_VERIFACTU_PROPIO_FASE2_2026-12-17.md
[d6f3]: ../../plan-maestro/D6_VERIFACTU_PROPIO_FASE3_2026-12-17.md
[d6f4]: ../../plan-maestro/D6_VERIFACTU_PROPIO_FASE4_2026-12-18.md
[d6f5]: ../../plan-maestro/D6_VERIFACTU_PROPIO_FASE5_2026-12-18.md
[d6f5b]: ../../plan-maestro/D6_VERIFACTU_PROPIO_FASE5B_2026-12-18.md
[d6f6a]: ../../plan-maestro/D6_VERIFACTU_PROPIO_FASE6A_2026-12-18.md
[d6f6b]: ../../plan-maestro/D6_VERIFACTU_PROPIO_FASE6B_2026-12-18.md
[d6f6c]: ../../plan-maestro/D6_VERIFACTU_PROPIO_FASE6C_2026-12-18.md
[d6f6d]: ../../plan-maestro/D6_VERIFACTU_PROPIO_FASE6D_2026-12-19.md
