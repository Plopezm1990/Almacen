# Corrección H-27b · reembolso con tarjeta simulado en QA-A2 · 13/12/2026

**Estado:**
- Hecho en QA y probado de punta a punta en la vista previa del PR #252 con el usuario de pruebas Propietario.
- El cambio de pantalla no está publicado.
- La función de servidor existe solo en QA. No es una migración y no se instala en producción.

## Problema

- Un reembolso con tarjeta aprobado encola un efecto `PROVIDER_REEMBOLSO`.
- Ese efecto solo lo puede resolver el proveedor de pagos. Lo hace con `public.abc_resolver_reembolso`, concedida únicamente a `service_role`.
- En QA no hay proveedor, así que el reembolso se quedaba PENDIENTE para siempre.
- Desde la migración de cocina (F2-03), ese efecto es una de las pocas cosas que siguen bloqueando el cierre de caja de todo el local (`EFECTOS_PENDIENTES`).
- Reproducido el 13/12: con dos reembolsos aprobados, `private.abc_c04_bloqueos_cierre('QA-EMP-A','QA-A2',null)` devolvía `["EFECTOS_PENDIENTES"]`.

## Corrección

### 1. Función de servidor solo de QA

`public.abc_qa_a2_resolver_reembolso` está en `supabase/qa-only/qa-a2-card/reembolso-instalar.sql` y se desinstala con `reembolso-desinstalar.sql`.

**Qué hace:**
- Hace el papel del proveedor: llama al resolvedor canónico `abc_resolver_reembolso` con el proveedor `QA_A2_SIMULADO_TARJETA` y una referencia fija por reembolso.
- Acepta CONFIRMADO, o RECHAZADO con motivo.
- No mueve dinero real.

**Barreras.** Son las mismas que las del simulador de cobro de QA-A2:
- JWT del proyecto QA;
- solo QA-EMP-A / QA-A2;
- Propietario activo con la política de MFA vigente;
- EUR, con un máximo de 5,00 € y el importe exacto del reembolso.

**Barreras propias:**
- solo reembolsos de cobros hechos por el simulador de tarjeta de QA-A2 (intento CONFIRMADO de `QA_A2_SIMULADO_TARJETA`);
- el reembolso tiene que estar aprobado;
- el efecto no puede haberlo tocado ningún trabajador.

**Repeticiones y errores:**
- Repetir con el mismo resultado devuelve lo mismo sin duplicar nada.
- Repetir con otro motivo da conflicto.
- Si algo falla, no queda nada a medias.
- Cada uso deja un evento de auditoría `QA_A2_REEMBOLSO_SIMULADO` con el usuario y el terminal.

**Permisos:** `authenticated` sí; ni `PUBLIC`, ni `anon`, ni `service_role`.

**Instalación en QA:** 13/12/2026. ACL `{postgres=X/postgres,authenticated=X/postgres}`. md5 de `pg_get_functiondef` sin retornos de carro: `55b4c9b86149c1e1debe00f13a527c6a`.

### 2. Pantalla de reembolsos (Devoluciones de clientes → Reembolso económico)

- Hay dos botones nuevos: «Aprobar reembolso simulado (QA)» y «Rechazar reembolso simulado (QA)».
- Solo aparecen en la vista previa de QA (`__modoPruebasQA`), en QA-A2, para el Propietario y en reembolsos de tarjeta aprobados y pendientes.
- Los errores del servidor se muestran como frases claras.

## Pruebas

**PGlite.** `supabase/qa-only/qa-a2-card/tests/reembolso-contract.mjs`: 53 de 53.
- Usa el resolvedor real de la migración `20260924003000`. Su cuerpo coincide con el de QA: md5 normalizado `b5f68fba…`.
- Cubre la confirmación, el rechazo, la repetición, las barreras y la ACL.
- También cubre que un fallo de auditoría no deja nada a medias.
- Se ejecuta con: `A09_PGLITE_PACKAGE_ROOT=tests/f3/a09/node_modules/@electric-sql/pglite node supabase/qa-only/qa-a2-card/tests/reembolso-contract.mjs`.

**Contratos:**
- `tests/rediseno/qa-a2-tarjeta-simulada-contract.mjs` cubre el reembolso; con el código anterior falla.
- `lo-que-el-cliente-llama-existe-en-migraciones` incluye la función como solo de QA, con su motivo.
- `tests/cfg/d13-ui-contract.mjs`: la pantalla hace 4 llamadas más el simulador de QA-A2.

**Batería sin base de datos:** 370 de 371. La única que falla, `netlify-publish-boundary`, falla solo en este contenedor porque falta Tailwind.

## Prueba en el navegador (vista previa del PR #252, QA-A2, 13/12/2026)

Hecha con el usuario de pruebas Propietario. Su contraseña fue temporal y aleatoria: solo se envió su hash a QA y después se sustituyó por otra desconocida.

1. Se solicitaron dos reembolsos de 0,99 € sobre los dos cobros con tarjeta simulada del 11/12.
   - Quedaron PENDIENTE y aprobados automáticamente por ser del Propietario.
   - El cierre de QA-A2 quedó bloqueado por `EFECTOS_PENDIENTES`.
   - Captura: `evidencias/h27b-reembolso-2026-12-13/1-pendientes.png`.
2. Se pulsó «Aprobar reembolso simulado (QA)» en el primero. La pantalla dijo «Reembolso simulado confirmado. No se ha movido dinero real.»
3. Se pulsó «Rechazar reembolso simulado (QA)» en el segundo. La pantalla dijo «Reembolso simulado rechazado. El saldo vuelve a estar disponible.» Ese pago vuelve a ofrecerse con 0,99 € disponibles.
   - Captura: `2-resueltos.png`.
4. Resultado en el servidor:
   - `a4f1c152…`: CONFIRMADO, efecto COMPLETADO, pago REEMBOLSADO.
   - `92edce49…`: RECHAZADO, efecto COMPLETADO, pago CONFIRMADO.
   - Eventos: 2 SOLICITADO, 2 APROBADO, 2 RESUELTO y 2 `QA_A2_REEMBOLSO_SIMULADO`.
   - **Bloqueos del cierre de QA-A2: `[]`.** QA-A1 también `[]`; no se tocó.
5. Móvil (390 px): sin desbordamiento horizontal. Captura: `3-movil-390.png`.

## Qué no cubre

- Un proveedor de pagos real, que no existe en ningún entorno.
- Los reembolsos con Bizum o de cobros que no hizo el simulador de QA-A2.
- QA-A1, que sigue con su propio simulador y no se ha ampliado.
