# Tarjeta simulada QA-A2 · evidencia del PR #245

## Alcance

El PR #245 dirige su vista previa a `release` e incluye los cambios del selector del PR #244 para poder abrir una caja de ensayo. La función de tarjeta está versionada en `supabase/qa-only/qa-a2-card/`, fuera de `supabase/migrations`. No se ha aplicado en producción. La ruta existente de QA-A1 permanece intacta.

## Revisión y pruebas locales

Astra revisó el esquema vivo del proyecto `qjqorixtkilwsndqayyx` y detectó que la primera versión no comprobaba `private.la_usuario_activo()` ni excluía un efecto de pago reclamado. Ambas barreras se añadieron antes de la instalación. El contrato SQL ampliado pasó 65/65 casos en PGlite; PGlite no demuestra la ausencia de interbloqueos entre conexiones PostgreSQL.

El cliente llama a `abc_qa_a2_resolver_tarjeta` solo para `QA-EMP-A / QA-A2`, con importe exacto y resultado `CONFIRMADO` o `RECHAZADO`. Una aprobación envía motivo nulo; un rechazo, motivo explícito. Para A1 conserva las dos RPC anteriores. La interfaz A2 muestra solo intentos TARJETA. Pasaron el contrato específico, el contrato de selector, el de RPC conocidas, la paridad de las dos fuentes y el manifiesto CI de 433 entradas (416 activas).

## Instalación únicamente QA

Antes de instalar se confirmó en el conector Supabase el proyecto `qjqorixtkilwsndqayyx`, nombre «L&A Suite QA», estado `ACTIVE_HEALTHY`, sin RPC A2 previa, sin proveedores registrados, sin efectos `PROVIDER_COBRO` pendientes/en proceso en A2 y sin sesiones abiertas en A2. La huella de la RPC A1 era `7a82f1d25cfd5b28a3a374590f05d626`.

Se aplicó el archivo `instalar.sql` mediante migración manual **solo en ese proyecto QA** con nombre `qa_a2_card_simulator_pr245_20261211`; no se añadió a `supabase/migrations`. La respuesta fue `success=true`. La lectura posterior confirmó la RPC A2 instalada y sus permisos efectivos: `anon=false`, `authenticated=true`, `service_role=false`. La huella A1 permaneció igual. Los controles críticos de seguridad, rendimiento y salud del proyecto terminaron sin incidencias críticas.

La función bloquea el efecto correspondiente con `FOR UPDATE NOWAIT` y limita la espera posterior a 250 ms. Esta barrera aborta si el efecto ya fue reclamado. No se ha demostrado convivencia sin interbloqueos con trabajadores de pago activos; el ensayo se limita a este local QA sin proveedores registrados. No se envía dinero real.

## Ensayo remoto completado

El ensayo se realizó en el preview #245 con la sesión QA-A2
`5d64fa4b-c6f0-48e9-8e91-77684ff84e13`. Se usó el simulador de tarjeta de QA,
sin proveedores registrados y sin dinero real:

1. Aprobación de una venta de **0,99 €**. El intento pasó de pendiente a
   confirmado y su efecto de pago terminó en `COMPLETADO`.
2. Rechazo de una venta de **0,99 €**. El intento quedó rechazado, no se
   incluyó en el total cobrado y el saldo de la cuenta siguió siendo 0,99 €.
3. Reintento de esa cuenta por **0,99 €**, aprobado mediante un nuevo intento.
   La cuenta se cerró después de esta aprobación.

Se emitieron los documentos fiscales de QA **QA-A2-PR244 nº 2 y nº 3**. El
total confirmado por tarjeta en el día operativo fue **1,98 €**: la aprobación
inicial y el reintento aprobado; el rechazo de 0,99 € quedó excluido.

El arqueo de la sesión se guardó con efectivo esperado **0,00 €** y efectivo
contado **0,00 €**. La comprobación C12 terminó en `APTO_CIERRE` y la sesión
quedó en `CERRADA_FINAL`. Después del cierre no quedaron intentos de tarjeta
pendientes ni efectos abiertos en QA-A2. La caja QA-A1 permaneció intacta y en
su estado previo.

Durante el ensayo se observó que el resumen informativo de Tarjeta pasaba de
**1,98 €** a **0,00 €** cuando llegaba la respuesta de la sesión. La causa era
el filtro por sesión sobre movimientos históricos que no llevan ese vínculo.
Se corrigió el resumen visible para mantener los importes del día/local y
marcar su alcance informativo; el efectivo esperado y la aptitud de cierre
siguen siendo los que calcula el servidor. El contrato PM09 reproduce el caso
con dos ventas de 0,99 € sin sesión asociada y comprueba el importe mostrado.
También se corrigió el texto del arqueo cuando el navegador no tiene terminal
vinculado: ya no afirma que la sesión sigue abierta si no pudo consultar su
estado. El estado final se verificó directamente en QA.

Las dos comandas de estas ventas generaron efectos de cocina que se entregaron
de forma controlada al sink de fichero, limitando el procesamiento al efecto,
local, empresa, comanda, pedido y evento esperados. El recibo queda en
`output/qa-a2-card-kitchen-receipt-pr245.json` y su SHA-256 es
`5DFF88EACBE01AAD64E8ABF5A27C3950764BB1373BB5DF0392011ABE58628C45`.
Esta comprobación valida la entrega al sink de fichero; no se probó una
impresora física ni un KDS físico.

## Estado de entrega

La prueba remota y el cierre QA-A2 están completados. El PR se mantiene en
borrador y no se ha fusionado ni publicado en producción.
