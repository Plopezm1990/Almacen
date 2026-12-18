# D6 · VERI*FACTU propio — Fase 3: envío al entorno de pruebas de la AEAT — 17/12/2026

**Estado:** código y pruebas terminados en la rama `claude/determined-noether-ezmebw`. **El 18/12 se aplicó la migración y se desplegó la función en QA (sección 6); la cola está vacía y no se ha enviado nada a la AEAT.** El primer envío real al entorno de pruebas necesita un certificado electrónico que Pedro guarde él mismo en el servidor (sección 5). No se ha tocado producción.
**Fase anterior:** [fase 2](D6_VERIFACTU_PROPIO_FASE2_2026-12-17.md) · **Hoja de ruta:** [plan de la fase 1](../superpowers/plans/2026-12-17-verifactu-fase1-nucleo.md)

## 1. Qué resuelve

La fase 2 deja en la base de datos cada registro VERI*FACTU con su huella oficial encadenada. La fase 3 los **envía a la AEAT** (solo al entorno de pruebas) y anota lo que responde, cumpliendo sus reglas:

- un envío lleva registros de **un solo obligado** y como máximo **1000**;
- se envían **en el orden de la cadena**;
- tras cada envío hay que esperar el **`TiempoEsperaEnvio`** que devuelve la AEAT (60 s si no lo da), salvo que ya haya 1000 registros pendientes;
- si no se sabe si un envío llegó, **se reintenta**: si la AEAT ya lo tenía, contesta «duplicado» y se da por aceptado.

## 2. Piezas

| Pieza | Qué hace |
|---|---|
| Migración `20261219120000_abc_verifactu_f3_cola_envio_qa.sql` | Cola por registro (`abc_verifactu_envio_estado`), envíos (`abc_verifactu_envios`) y control de flujo por obligado (`abc_verifactu_flujo`). Funciones para reclamar un lote, anotar el resultado y reanudar, **solo para `service_role`**. Función de permiso `abc_verifactu_qa_autorizar_envio` para personas con sesión y la capacidad `ABC_EMISOR_CAMBIAR`. |
| `fiscal/verifactu/trabajador.mjs` | Núcleo sin conexión: rehace el XML de cada registro con la fase 1, **comprueba que la huella es la misma que guardó la base de datos** (si no, no envía nada) y traduce la respuesta de la AEAT. |
| Función de servidor `verifactu-worker-qa` | Hace el envío con el certificado de cliente (mTLS, `Deno.createHttpClient`). Copias de los módulos en `supabase/functions/_shared/verifactu/`, que una prueba obliga a mantener idénticas. |

### Estados de cada registro

| Estado | Cuándo |
|---|---|
| `PENDIENTE` | Recién encadenado, o el envío no llegó a registrarse (fallo de red antes de enviar, HTTP 5xx, envío rechazado entero). |
| `EN_ENVIO` | Reclamado por el trabajador. |
| `ACEPTADO` / `ACEPTADO_CON_ERRORES` | La AEAT lo registró. Se guarda el CSV del envío. Un duplicado ya registrado como correcto cuenta como aceptado. |
| `RECHAZADO` | La AEAT rechazó ese registro (con su código). No se reenvía solo: la subsanación es la fase 5. |
| `DESCONOCIDO` | No se sabe si llegó (tiempo agotado, respuesta ilegible, línea que falta en la respuesta, 5 minutos sin respuesta del trabajador). Se reintenta. |

### Barreras de seguridad

- La función **solo funciona en el proyecto QA** (comprueba su propia URL) y **solo usa los endpoints de pruebas** del WSDL oficial. No contiene la palabra «PRODUCCION» ni los dominios de producción; una prueba lo vigila.
- Orden fijo: sesión → permiso `ABC_EMISOR_CAMBIAR` en el local → certificado presente → y solo entonces `service_role` y la cola. **Sin certificado no se reclama nada.**
- **El obligado lo decide el servidor** (entidad fiscal del local), nunca el navegador.
- El certificado no aparece en respuestas ni en registros de la función.
- Un rechazo del envío completo (error SOAP, certificado rechazado, HTTP 4xx) **detiene a ese obligado** hasta que una persona lo revise y lo reanude, para no repetir el mismo error cada minuto.

## 3. Pruebas

| Prueba | Resultado |
|---|---|
| `tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs` (PGlite) | 59 comprobaciones: entrada en la cola, orden, límite, un envío a la vez, tiempo de espera, 1000 pendientes, resultados por línea, duplicados, líneas que faltan, fallos del envío completo, detención y reanudación, envío abandonado, permisos, seguridad e idempotencia. Incluye una **integración real base de datos + trabajador** con una AEAT simulada: el XML enviado pasa el XSD oficial y lleva las huellas de la base de datos. |
| `tests/fiscal/verifactu-trabajador-contract.mjs` | 10 pruebas del núcleo con las respuestas de ejemplo (correcto, parcial, duplicado, SOAP Fault, HTML, truncado, errores de red). |
| `tests/fiscal/verifactu-worker-qa-static-contract.mjs` | 7 pruebas: copias idénticas, solo QA y solo pruebas, orden de las barreras, obligado decidido por el servidor, el certificado no sale. |
| `.github/scripts/p2-edge-security/contract.mjs` | Ampliado con la función nueva. |
| Deno 2.9 | `deno check` de la función sin errores; los módulos compartidos reproducen en Deno la huella oficial de la AEAT. |

## 4. Lo que no se ha podido comprobar todavía

- **Que el entorno de funciones de Supabase acepte el certificado de cliente.** Deno lo admite (`Deno.createHttpClient({ cert, key })`), pero no hay documentación de Supabase que lo confirme. Se comprobará con el primer envío. Si no funcionara, la alternativa es mover solo el transporte a una función de Netlify (Node), sin cambiar la cola ni el núcleo.
- **Qué NIF acepta la AEAT en pruebas.** Según la información pública de la AEAT para el SII y lo que cuentan otros desarrolladores, el NIF del obligado debe ser el del titular del certificado (o tener apoderamiento o colaboración social). En QA la entidad fiscal tiene `QA-A2-TEST`, que además la comparten QA-A1 y QA-A2.

## 5. Lo que tiene que hacer Pedro para el primer envío real (nada de esto pasa por el chat)

1. **Elegir el certificado:** el suyo de persona física o el de representante de una entidad (de la FNMT u otro prestador reconocido). Si es un sello de entidad, se usa el endpoint `prewww10` (se configura con `VERIFACTU_QA_TIPO_CERTIFICADO=sello`).
2. **Convertirlo a PEM en su ordenador** (el `.p12`/`.pfx` lleva certificado y clave):
   - `openssl pkcs12 -in certificado.p12 -clcerts -nokeys -out cert.pem`
   - `openssl pkcs12 -in certificado.p12 -nocerts -nodes -out key.pem`
   - Si OpenSSL protesta por el algoritmo del archivo, se añade `-legacy` a las dos órdenes.
3. **Guardarlo como secretos del proyecto QA** en Supabase (Edge Functions → Secrets): `VERIFACTU_QA_CERT_PEM` con el contenido de `cert.pem` y `VERIFACTU_QA_KEY_PEM` con el de `key.pem`. Después, borrar los `.pem` del ordenador.
4. **Decidir la entidad fiscal de pruebas** con el NIF del titular del certificado. Se recomienda una entidad nueva solo para estas pruebas, en lugar de cambiar la de QA-A1/QA-A2.

## 6. Aplicación en QA (18/12/2026, con autorización)

**Migración.** `20261219120000_abc_verifactu_f3_cola_envio_qa.sql` (sha256 `6de4f65c…2249`) aplicada con `apply_migration` tras aceptar la confirmación de Supabase. QA la registra como `20261218063236 abc_verifactu_f3_cola_envio_qa` (la versión la pone el servidor, igual que con la fase 2). Comprobado después:

| Comprobación | Resultado |
|---|---|
| Tablas `abc_verifactu_envios`, `abc_verifactu_envio_estado`, `abc_verifactu_flujo` | Existen, con RLS; 0 permisos para `anon`, `authenticated` y `PUBLIC` |
| Disparador `abc_verifactu_encolar` | Presente; cola vacía (0 registros), como se esperaba |
| Quién puede ejecutar cada función | `reclamar_lote`, `registrar_resultado` y `reanudar`: solo `service_role`. `autorizar_envio`: solo `authenticated`. `encolar` (privada): nadie desde la API |
| QA-A1 | `269370974a89161a8d59534938d4bae0` / 98, sin cambios |
| Avisos de seguridad | Solo los previstos: `rls_enabled_no_policy` (INFO) en las tres tablas nuevas, igual que en la fase 2, y `autorizar_envio` ejecutable por `authenticated`, que es intencionado (comprueba sesión y capacidad dentro) |

**Función.** `verifactu-worker-qa` desplegada en QA (versión 1, `verify_jwt` activo) con `index.ts` y los cinco módulos de `_shared/verifactu/`. El código leído de vuelta desde Supabase es el del repositorio. Comprobado desde fuera, sin ninguna sesión de usuario:

| Petición | Respuesta |
|---|---|
| `OPTIONS` desde el sitio de Netlify | 200 |
| `POST` sin cabecera de autorización | 401 (pasarela de Supabase) |
| `POST` con la clave pública y sin sesión de usuario | 401 «No se pudo verificar la sesión.» (la función arranca y encuentra sus módulos) |
| `POST` con la clave pública y cuerpo vacío | 400 «Se necesitan empresaId, localId y modo AEAT_PRUEBAS.» |
| `POST` desde otro origen | 403 «Origen no permitido.» |

No se ha enviado nada a la AEAT: no hay certificado guardado y la cola está vacía.

## 7. Primer envío real al entorno de pruebas de la AEAT (18/12/2026, con autorización)

**Preparación en QA.** El certificado de pruebas lo guardó Pedro como secretos del proyecto QA (nunca pasó por el chat). Se creó una entidad fiscal de pruebas `f6000000-…-0000000000a2` con el NIF del titular del certificado (no se escribe aquí), su moneda EUR, su serie `VF-PRUEBAS` y su configuración C07-D, todo en QA-A2. QA-A1 no se tocó.

**Venta.** Un agua de 0,99 € en QA-A2 (sesión de caja propia, cerrada después con cierre provisional y definitivo). Para que la venta saliera con la entidad nueva, el producto se cambió de entidad **solo dentro de la transacción** de la venta y se devolvió en la misma transacción. Registro `VF-PRUEBAS-000001`: ENCADENADO, secuencia 1, base 0,90, IVA 10 %, cuota 0,09.

**Entidad de QA-A2.** QA-A2 solo apunta a la entidad de pruebas durante el envío; el resto del tiempo vuelve a «QA Fiscal A2», porque con la entidad nueva las facturas normales del local fallarían (los productos siguen con la entidad antigua).

**Resultado del envío.**

| Comprobación | Resultado |
|---|---|
| Certificado de cliente (mTLS) desde Supabase Edge | **Funciona**: la AEAT aceptó la conexión y respondió en ~4 s |
| Respuesta | HTTP 200, `EstadoEnvio` Incorrecto, `TiempoEsperaEnvio` 60 s; se leyó por líneas |
| Registro | RECHAZADO, código **4109**: «Error en el bloque de SistemaInformatico. El formato del NIF es incorrecto» (NombreRazon «PENDIENTE FABRICANTE») |
| Cola | Envío RESPONDIDO/REJECTED; control de flujo con espera de 60 s; obligado no detenido |
| QA-A1 | `269370974a89161a8d59534938d4bae0` / 98, sin cambios |

**Conclusiones.** Las dos dudas de la sección 4 quedan resueltas a favor: Supabase admite el certificado de cliente, y la AEAT no se quejó del NIF del obligado. Lo único que rechazó es el NIF provisional del fabricante del programa (`00000000T`), que es un marcador. Falta:

1. Poner como fabricante, en pruebas, un NIF real (decisión de Pedro) sin tocarlo en el código ni en el repositorio.
2. Permitir reenviar un registro RECHAZADO cuando el fallo se ha corregido (hoy RECHAZADO es definitivo en la cola).

## 8. Pasos siguientes en QA (cada uno con autorización)

1. Pedro guarda el certificado de pruebas (sección 5) y se decide la entidad fiscal de pruebas con el NIF del titular.
2. Una venta en QA, envío al entorno de pruebas, y comprobar el CSV, el estado del registro y el tiempo de espera.

Producción no se toca en esta fase.
