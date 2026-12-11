# Selector de caja para apertura · QA · 10 de diciembre de 2026

## Alcance y base

Rama `codex/qa-selector-caja-20261210`, creada desde `origin/release` en `12f8fac5`. Este cambio pasa un `cajaId` explícito a la apertura desde TPV, Arqueo y Cocina. Usa la RPC existente `abc_abrir_sesion_caja`; no altera migraciones, límites del local ni producción. El PR se dirige a `release` solo para revisión y preview. No debe fusionarse sin autorización.

## Comportamiento

- La aplicación consulta cajas físicas activas del local y el estado de sus sesiones. Con una única caja disponible la preselecciona. Con varias exige elegir; no sustituye silenciosamente la selección.
- Las cajas con sesión `PREPARANDO_APERTURA`, `ABIERTA`, `EN_CIERRE` o `CIERRE_PROVISIONAL` se muestran como ocupadas y no pueden seleccionarse.
- Al confirmar, `abrirSesionCajaA10` vuelve a consultar y valida caja activa, local, estado, terminal y fondo antes de enviar el ID a `abc_abrir_sesion_caja`. La RPC conserva la autoridad final ante carreras y límites.
- Al cambiar empresa/local se borra la elección previa. Hay un botón «Actualizar cajas» para recoger cambios de otros puestos. Tras abrir se refresca el listado.

## Pruebas ejecutadas

`node tests/f5/c01/c01-ui-contract.mjs` incluye ejecución de la lógica real de apertura con cliente simulado. Cubre varias cajas sin elección, selección explícita, caja ajena, desactivada u ocupada, error de consulta, fondo negativo, una caja válida y rechazo de cupo. Resultado: `ABC_F5_C01_UI_CONTRACT=PASS`, `S11_SELECTOR_APERTURA_CASOS_DINAMICOS=PASS`.

`python -I source-recovery/recuperar_candidato.py --check` confirma paridad exacta de ambas fuentes. `node --check fuente.js`, `node .github/scripts/validar-manifiesto-ci.mjs` y `git diff --check` pasan.

## Ensayo auténtico en QA compartido (10 de diciembre)

En `QA-EMP-A / QA-A1` el ajuste `cajas_abiertas_max` es 1. La sesión de la caja A1 permanece en `CIERRE_PROVISIONAL` y cuenta para ese límite, sin límite por día operativo. Por tanto, elegir una segunda caja mediante el selector **debe** recibir `caja_limite_sesiones_alcanzado`. Abrir A1, finalizar su sesión, desactivarla o elevar ese límite tocaría el estado ajeno y queda fuera de este encargo.

El deploy preview #244 quedó `ready` sobre `46d06eddfe217b0e0e02173ac9c6ae572dec4f7b`:
`https://deploy-preview-244--chic-entremet-9107cf.netlify.app/?qa=36fa2e2b`.
La caja temporal «QA Auditoría Servicio 20261205» sigue desactivada. No se modificaron A1, su límite ni producción. La consulta posterior mostró la misma sesión A1 `42a7063b-3b59-469d-babd-16b6d9991f4c` en `CIERRE_PROVISIONAL`.

Se utilizó `QA-EMP-A / QA-A2` («Local recuperado»), que antes del ensayo tenía una caja activa, un terminal activo y cero sesiones abiertas. En el preview, A1 mostró la caja ocupada y la apertura deshabilitada; QA-A2 preseleccionó su única caja disponible. Se abrió QA-A2 con fondo 0 €: sesión `174b0118-af33-4ced-a356-b9897dd7e5dd`. El selector cambió inmediatamente a «sesión abierta» e impidió abrir otra vez esa caja.

El terminal histórico de QA-A2 `c0000000-0000-0000-0000-0000000000a2` no supera la validación UUID vigente del cliente. El primer intento de venta abrió cuenta/pedido, pero no cobró: la pantalla bloqueó el contexto. Se creó mediante Configuración un terminal válido «QA PR244 terminal válido 20261210», únicamente en QA-A2, y se vinculó a esa misma sesión; se mantuvo el terminal histórico para no alterar sus referencias.

El catálogo QA-A2 tenía `requiere_preparacion=true` en todos sus productos y cero rutas. El siguiente intento de Agua 50 cl (0,99 €) se canceló antes del cobro por falta de ruta. Se creó una estación de barra `QA_PR244` y una ruta solo para Agua 50 cl en QA-A2. La comanda de cancelación antigua quedó bloqueada, conforme al aviso de la pantalla; la ruta solo afecta a nuevas comandas.

El tercer intento completó una venta rápida en efectivo: 0,99 € de total, 1,00 € recibido, 0,01 € de cambio, estado **PAGADA**. En PostgreSQL consta un intento `CONFIRMADO` por 0,99 € y una venta fiscal de 0,99 € en QA-A2. El servidor calculó **0,99 € de efectivo esperado** (fondo 0 + entradas 0,99 − salidas 0). Se tocaron las imágenes de monedas: 1×0,50 €, 2×0,20 €, 1×0,05 € y 2×0,02 €. La interfaz sumó 0,99 €, indicó «Cuadra exacto» y guardó el arqueo con nota QA. Se inició cierre y se confirmó `CIERRE_PROVISIONAL` con contado 0,99 €, esperado 0,99 € y diferencia cero.

**Bloqueo inicial de cierre definitivo:** la pantalla señaló una venta cobrada sin documento fiscal y efectos pendientes. La consulta de QA-A2 encontró un efecto `KITCHEN_COMANDA` en `PENDIENTE` (id `44b82cae-7ade-4c2d-8e10-a13d96ba2e68`). El propietario autorizó después la emisión del documento de prueba. La resolución del efecto y el cierre definitivo se documentan más abajo.

El simulador QA de tarjeta está acotado a `QA-EMP-A / QA-A1` en `supabase/qa-only/funciones/public.abc_qa_confirmar_pago_simulado.sql`. Un local distinto necesita un simulador aislado con la misma barrera de Propietario, validación de pertenencia e importe máximo de 5 € por caso, o un proyecto QA desechable separado. No ampliar la función compartida para todos los locales.

## Matriz de cierre

| Caso | Resultado |
| --- | --- |
| A1 ocupada no se puede abrir | PASS en preview; sin mutaciones en A1 |
| QA-A2 con caja única preseleccionada, apertura y refresco | PASS en preview y servidor |
| Dos cajas elegibles y rechazo de caja ajena/inactiva/ocupada | PASS en contrato dinámico local; selección múltiple y refresco PASS en preview QA-A2 |
| Cobro efectivo ≤5 €, cambio, esperado servidor y monedas | PASS en QA-A2, 0,99 € |
| Arqueo guardado y cierre provisional exacto | PASS en QA-A2 |
| Tarjeta simulada aprobada/rechazada/pendiente | PENDIENTE: el simulador compartido solo permite QA-A1 |
| Documento fiscal QA y cierre definitivo | PASS: documento EMITIDO, efecto de cocina completado y sesión QA-A2 `CERRADA_FINAL` |
| Ordenador, tablet y móvil | PARCIAL: selector visible, sin desbordamiento horizontal en 390, 834 y 1440 px; faltan capturas fiables con varias cajas elegibles |

Para completar la matriz: ensayar tarjeta aprobada, rechazada y pendiente mediante simulador aislado para QA-A2; verificar la interfaz en los tres tamaños con evidencia visual fiable. No fusionar este PR ni publicar en producción sin autorización.

La inspección adaptable se realizó con el preview autenticado y ancho de navegador de 390 px (móvil), 834 px (tablet) y 1440 px (ordenador). El selector permaneció dentro de cada viewport; los anchos de documento observados coincidieron con los tres viewports. La captura del navegador integrado se recortó a la derecha en tablet y ordenador aunque la geometría DOM cabía: por ello no se usa como prueba visual completa ni se adjuntan imágenes engañosas. Se restauró el tamaño normal al terminar.

Para comprobar la selección múltiple en el preview autenticado se crearon temporalmente en QA-A2 «QA PR244 caja selector B» (`16e679ea-4d03-4e5b-8ce3-2a8a0d95fa5c`) y «QA PR244 caja selector C» (`497b0751-f910-4406-bcd9-46439f4e9b45`). La caja A2 original aparecía ocupada por el cierre provisional y las dos temporales, disponibles. La apertura permanecía deshabilitada sin elección; al seleccionar B se habilitó y «Actualizar cajas» volvió a borrar la elección y a deshabilitarla. No se abrió sesión en B ni C. Ambas cajas temporales se desactivaron desde Configuración con motivo auditado; solo quedó activa la caja A2 original. La lectura DOM confirmó que las opciones B y C estaban habilitadas aunque el árbol de accesibilidad del navegador integrado las rotulase erróneamente como «disabled» al estar el desplegable cerrado.

## CI

En el primer commit del PR, los jobs especializados y Netlify pasaron. Falló la puerta general por dos contratos: `cfg6d-ui-contract` detectó que el cambio había admitido por error `PREPARANDO_APERTURA` en el contexto de cierre; se restauró la lista de estados original y el contrato que la protege. `h38b-h24-ui-runtime` usaba un mock de apertura sin la nueva interfaz `listarCajas`; se actualizó el mock conservando sus comprobaciones funcionales. Localmente pasan `cfg6d-ui-contract` y `H38B_H24_UI_RUNTIME: 67/67`, además del contrato C01 y la paridad de fuentes. Para el commit `98eb64c119869ebca4750d4a3e2aff1713eb837b` todos los 23 workflows, incluida la puerta general, terminaron en verde; el deploy preview `6b1aba1c5b3e3aecb977ef6b` está listo y apunta a ese mismo commit.

## Ensayo fiscal autorizado posteriormente

El propietario autorizó explícitamente emitir el documento de prueba de 0,99 € en QA-A2. El primer intento por la pantalla quedó bloqueado sin crear documento: no había serie ni configuración C07-D validada en ese local. Se configuró la serie FACTURA `QA-A2-PR244` mediante `abc_configurar_serie_documental` con identidad autenticada del propietario QA (serie `c8e6deab-3b90-4f28-9def-042daea85aa6`), y la configuración C07-D mediante `abc_c07d_guardar_emision_config` en estado VALIDADA, entorno QA, adaptador `SIMULADOR_C07D`, sin credencial ni transporte AEAT. Las RPC aplicaron sus verificaciones de permiso y guardaron auditoría.

La pantalla emitió después el documento `11a6cb88-71db-4e2a-af41-c89b63f0ac28`, serie `QA-A2-PR244` número 1, estado EMITIDO. El primer ensayo C12 posterior informó efectivo esperado 0,99 €, contado 0,99 €, diferencia 0,00 € y cero documentos pendientes; el único bloqueo restante era el efecto de cocina.

## Recepción de cocina y cierre definitivo (11 de diciembre)

Se guardó antes de actuar un recibo local de prueba de la línea Agua, el pedido, la comanda y el efecto pendientes, con SHA-256 `374A76D405C73B36A41EF3AD3F632C841CC96EA6AF3FFCF6F7636F393F8797E1`. Este recibo acredita lo recibido por el archivo de ensayo; **no acredita impresión ni entrega a un dispositivo físico**.

Una transacción limitada a empresa `QA-EMP-A`, local `QA-A2`, efecto `44b82cae-7ade-4c2d-8e10-a13d96ba2e68` y comanda `fccb1fbc-667d-4195-99da-c38e068aa2b0` comprobó estado, pedido, línea y lease; reclamó únicamente ese efecto y llamó a `abc_confirmar_entrega_comanda` como `service_role`, sin ejecutar el reclamador global. La RPC canónica devolvió `ok=true`. La lectura posterior confirmó efecto `COMPLETADO`, `attempt_count=1`, comanda `RECIBIDA`, `received_worker_ref=qa-a2-file-sink:pr244-20261211` y `last_error=null`. No se hizo un UPDATE directo de estado final.

Esta comanda antigua solo tenía el evento `PEDIDO_ENVIADO` (id 2714); faltaba el evento originario `COMANDA_PREPARACION_GENERADA`. Por el diseño de la RPC, no se generó `COMANDA_ENTREGA_CONFIRMADA`. Se conserva esta limitación en la evidencia, sin inventar historial. La prueba valida que el efecto ya no bloquea el cierre; no valida el circuito completo de entrega física de cocina.

En el preview se vinculó de nuevo el terminal válido de QA-A2, se ejecutó C12 y la pantalla mostró `APTO_CIERRE`: efectivo esperado y contado 0,99 €, diferencia 0,00 €, cero documentos pendientes y cero efectos bloqueantes. «Finalizar cierre» mostró confirmación del servidor. La consulta de `caja_sesiones` verificó la sesión `174b0118-af33-4ced-a356-b9897dd7e5dd` en `CERRADA_FINAL`, versión 4, `cerrada_at=2026-12-11 06:43:42.852826+00`. La sesión A1 `42a7063b-3b59-469d-babd-16b6d9991f4c` permaneció en `CIERRE_PROVISIONAL`, versión 3, sin `cerrada_at`.

## Decisiones de aislamiento de los pendientes

La revisión técnica detectó que el reclamador de efectos de cocina no recibe empresa, local ni efecto como filtro. Invocarlo con límite 1 podría reclamar un efecto de A1 antes de filtrarlo. Por eso se usó una transacción acotada al efecto conocido de A2, con validación de su comanda y lease, seguida de la confirmación canónica. No se usó la compensación QA-A1.

Los simuladores de tarjeta aprobada/rechazada están fijados a QA-A1. La vía recomendada es crear una función QA exclusiva para QA-A2, con Propietario, pertenencia, EUR, importe exacto y máximo de 5 € por caso, idempotencia y auditoría; después conectar explícitamente el cliente. Ese trabajo debe mantenerse separado del selector de caja y no aplicarse en producción. Para nuevos cobros con tarjeta será necesaria otra sesión válida de QA-A2; la sesión de 0,99 € quedó cerrada definitivamente.
