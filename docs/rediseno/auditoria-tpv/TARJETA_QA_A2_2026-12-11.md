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

## Ensayo remoto pendiente

Queda verificar el preview #245, abrir una nueva sesión de caja QA-A2, crear intentos de tarjeta de hasta 5 € por caso, resolver aprobación y rechazo, comprobar idempotencia, pago pendiente y aislamiento A1. Registrar IDs, importes, estado económico, efectos y cierre posterior. Mantener el PR en borrador y no fusionar sin autorización específica.
